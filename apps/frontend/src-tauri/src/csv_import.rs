//! Bank CSV import: parse with a user-provided column mapping, preview, and
//! persist while skipping duplicates.

use std::collections::{HashMap, HashSet};

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::dates::{parse_with_date_fns_format, to_storage};
use crate::error::{AppError, AppResult};
use crate::models::to_cents;
use crate::rules::Matcher;
use crate::transactions;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportConfig {
    pub delimiter: Option<String>,
    pub header_row_index: Option<usize>,
    pub date_column: String,
    pub date_format: Option<String>,
    pub description_column: String,
    pub amount_column: Option<String>,
    pub credit_column: Option<String>,
    pub debit_column: Option<String>,
    pub decimal_separator: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedTransaction {
    /// `yyyy-MM-dd`
    pub date: String,
    pub description: String,
    pub amount: f64,
    /// Already in the database: importing skips it.
    pub duplicate: bool,
    /// The category a rule gives it when it is imported.
    pub category_name: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SkippedRow {
    pub line: u64,
    pub reason: String,
    pub raw: Map<String, Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub transactions: Vec<ParsedTransaction>,
    pub skipped_rows: Vec<SkippedRow>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistResult {
    pub created: usize,
    pub duplicates: usize,
    pub skipped_rows: Vec<SkippedRow>,
}

fn non_empty(value: &Option<String>) -> Option<&str> {
    value.as_deref().filter(|v| !v.trim().is_empty())
}

fn validate(config: &ImportConfig) -> AppResult<()> {
    if config.date_column.trim().is_empty() || config.description_column.trim().is_empty() {
        return Err(AppError::BadRequest(
            "dateColumn and descriptionColumn must be provided.".into(),
        ));
    }
    let single = non_empty(&config.amount_column).is_some();
    let split =
        non_empty(&config.credit_column).is_some() && non_empty(&config.debit_column).is_some();
    if !single && !split {
        return Err(AppError::BadRequest(
            "Either amountColumn, or both creditColumn and debitColumn, must be provided.".into(),
        ));
    }
    Ok(())
}

/// Removes the first `lines` lines without tokenizing them, so non-CSV
/// preamble rows (account info, export dates, ...) can't break parsing.
fn skip_preamble(content: &str, lines: usize) -> &str {
    let mut rest = content.strip_prefix('\u{feff}').unwrap_or(content);
    for _ in 0..lines {
        match rest.find('\n') {
            Some(i) => rest = &rest[i + 1..],
            None => return "",
        }
    }
    rest
}

/// Reads "-1'234.50" and the like: the value and how many decimals it has.
/// Digits may be grouped by apostrophes, spaces, commas or points, but only
/// in threes: with "." as the decimal separator, "12,50" is no number rather
/// than 1250.
pub fn grouped_number(raw: &str, decimal_separator: &str) -> Option<(f64, usize)> {
    let raw = raw.trim();
    let (sign, digits) = match raw.strip_prefix(['-', '\u{2212}']) {
        Some(rest) => (-1.0, rest),
        None => (1.0, raw.strip_prefix('+').unwrap_or(raw)),
    };
    let digits = digits.trim_start();
    let (whole, decimals) = digits.split_once(decimal_separator).unwrap_or((digits, ""));
    let all_digits = |s: &str| s.bytes().all(|b| b.is_ascii_digit());
    let is_group = |c: char| {
        matches!(c, '\'' | '\u{2019}' | ',' | '.') || (c.is_whitespace() && !c.is_control())
    };

    let mut groups = vec![whole];
    if let Some(separator) = whole.chars().find(|c| !c.is_ascii_digit()) {
        if !is_group(separator) {
            return None;
        }
        groups = whole.split(separator).collect();
        if !(1..=3).contains(&groups[0].len()) || groups[1..].iter().any(|g| g.len() != 3) {
            return None;
        }
    }
    if !all_digits(decimals)
        || !groups.iter().all(|g| all_digits(g))
        || (whole.is_empty() && decimals.is_empty())
    {
        return None;
    }
    let value: f64 = format!("0{}.{decimals}0", groups.concat()).parse().ok()?;
    let value = if value == 0.0 { 0.0 } else { sign * value };
    value.is_finite().then_some((value, decimals.len()))
}

pub fn parse_number(raw: Option<&str>, decimal_separator: &str) -> Option<f64> {
    grouped_number(raw?, decimal_separator).map(|(value, _)| value)
}

fn reader<'a>(data: &'a str, delimiter: Option<&str>) -> AppResult<csv::Reader<&'a [u8]>> {
    let delimiter = delimiter.filter(|d| !d.is_empty()).unwrap_or(";");
    let delimiter = match delimiter.as_bytes() {
        [byte] => *byte,
        b"\\t" => b'\t',
        _ => {
            return Err(AppError::BadRequest(
                "The delimiter must be a single character.".into(),
            ))
        }
    };
    Ok(csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .flexible(true)
        .trim(csv::Trim::All)
        .has_headers(true)
        .from_reader(data.as_bytes()))
}

fn read_headers(reader: &mut csv::Reader<&[u8]>) -> AppResult<csv::StringRecord> {
    let headers = reader
        .headers()
        .map_err(|e| AppError::BadRequest(format!("Failed to parse CSV file: {e}")))?;
    Ok(headers.clone())
}

/// The header row and all rows below it.
pub fn table(
    content: &str,
    delimiter: Option<&str>,
    header_row_index: usize,
) -> AppResult<(csv::StringRecord, Vec<csv::StringRecord>)> {
    let mut reader = reader(skip_preamble(content, header_row_index), delimiter)?;
    let headers = read_headers(&mut reader)?;
    let rows = reader
        .records()
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::BadRequest(format!("Failed to parse CSV file: {e}")))?;
    Ok((headers, rows))
}

/// The column names in the header row, to choose from. Each name once, as
/// `parse` uses the first column with a name.
pub fn columns(
    content: &str,
    delimiter: Option<&str>,
    header_row_index: usize,
) -> AppResult<Vec<String>> {
    let mut reader = reader(skip_preamble(content, header_row_index), delimiter)?;
    let mut names: Vec<String> = Vec::new();
    for name in &read_headers(&mut reader)? {
        if !name.is_empty() && !names.iter().any(|n| n == name) {
            names.push(name.into());
        }
    }
    Ok(names)
}

pub fn parse(content: &str, config: &ImportConfig) -> AppResult<ImportResult> {
    validate(config)?;
    let header_row_index = config.header_row_index.unwrap_or(0);
    let date_format = config
        .date_format
        .as_deref()
        .filter(|f| !f.is_empty())
        .unwrap_or("yyyy-MM-dd");
    let decimal_separator = config
        .decimal_separator
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or(".");

    let data = skip_preamble(content, header_row_index);
    let mut reader = reader(data, config.delimiter.as_deref())?;
    let headers = read_headers(&mut reader)?;

    let mut transactions = Vec::new();
    let mut skipped_rows = Vec::new();
    /// Money out, if the debit column has a value: its position and size.
    struct Debit(usize, f64);
    let mut debits: Vec<Debit> = Vec::new();

    for record in reader.records() {
        let record =
            record.map_err(|e| AppError::BadRequest(format!("Failed to parse CSV file: {e}")))?;
        if record.iter().all(|field| field.is_empty()) {
            continue;
        }
        // 1-based line in the original file. Derived from the byte offset
        // because the csv crate's own line counter ignores blank lines.
        // The position of a record that follows blank lines points at those
        // blank lines, so skip past them first.
        let bytes = data.as_bytes();
        let mut byte = record.position().map(|p| p.byte() as usize).unwrap_or(0);
        while byte < bytes.len() && matches!(bytes[byte], b'\n' | b'\r') {
            byte += 1;
        }
        let line = data.as_bytes()[..byte.min(data.len())]
            .iter()
            .filter(|b| **b == b'\n')
            .count() as u64
            + 1
            + header_row_index as u64;

        let mut raw = Map::new();
        for (header, value) in headers.iter().zip(record.iter()) {
            raw.insert(header.to_string(), Value::String(value.to_string()));
        }
        let field = |name: &str| -> Option<&str> {
            headers
                .iter()
                .position(|h| h == name)
                .and_then(|i| record.get(i))
        };

        let raw_date = field(&config.date_column)
            .map(str::trim)
            .filter(|d| !d.is_empty());
        let date = raw_date.and_then(|d| parse_with_date_fns_format(d, date_format));
        let description = field(&config.description_column)
            .map(str::trim)
            .filter(|d| !d.is_empty());
        let mut debit = None;
        let amount = match non_empty(&config.amount_column) {
            Some(column) => parse_number(field(column), decimal_separator),
            None => {
                let value = |column: &Option<String>| {
                    let column = column.as_deref().unwrap_or_default();
                    parse_number(field(column), decimal_separator)
                };
                let credit = value(&config.credit_column);
                debit = value(&config.debit_column);
                // Some banks fill the side that isn't used with 0.00.
                if credit.is_some_and(|v| v != 0.0) || debit.is_none() {
                    debit = None;
                    credit
                } else {
                    debit
                }
            }
        };

        let reason = match (date, description, amount) {
            (None, _, _) => Some("invalid date"),
            (_, None, _) => Some("missing description"),
            (_, _, None) => Some("invalid amount"),
            _ => None,
        };
        if let Some(reason) = reason {
            skipped_rows.push(SkippedRow {
                line,
                reason: reason.into(),
                raw,
            });
            continue;
        }

        if let Some(debit) = debit {
            debits.push(Debit(transactions.len(), debit));
        }
        transactions.push(ParsedTransaction {
            date: date.unwrap().format("%Y-%m-%d").to_string(),
            description: description.unwrap().to_string(),
            amount: amount.unwrap(),
            duplicate: false,
            category_name: None,
        });
    }

    // Some banks write money out as "-45.50", others as "45.50" and leave the
    // sign to the name of the column.
    if debits.iter().all(|Debit(_, value)| *value >= 0.0) {
        for Debit(index, value) in debits.into_iter().filter(|d| d.1 != 0.0) {
            transactions[index].amount = -value;
        }
    }

    Ok(ImportResult {
        transactions,
        skipped_rows,
    })
}

fn storage_date(date: &str) -> AppResult<String> {
    let date = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
        .map_err(|e| AppError::Other(e.to_string()))?
        .and_hms_opt(0, 0, 0)
        .expect("midnight is valid");
    Ok(to_storage(date))
}

/// Marks the rows that are already in the database (same date, description
/// and amount). Rows are matched one to one: if the file has the same coffee
/// twice on one day and the database has it once, one of them is new.
pub fn mark_duplicates(conn: &Connection, parsed: &mut [ParsedTransaction]) -> AppResult<()> {
    let mut seen: HashMap<(String, String, i64), i64> = HashMap::new();
    for t in parsed.iter_mut() {
        let key = (
            storage_date(&t.date)?,
            t.description.clone(),
            to_cents(t.amount),
        );
        let in_db = transactions::count_by_composite(conn, &key.0, &key.1, key.2)?;
        let used = seen.entry(key).or_insert(0);
        t.duplicate = *used < in_db;
        *used += 1;
    }
    Ok(())
}

/// Parses the CSV, marks the rows that are already imported and shows which
/// category the others get.
pub fn preview(conn: &Connection, content: &str, config: &ImportConfig) -> AppResult<ImportResult> {
    let mut result = parse(content, config)?;
    mark_duplicates(conn, &mut result.transactions)?;
    let rules = Matcher::load(conn)?;
    for t in result.transactions.iter_mut().filter(|t| !t.duplicate) {
        t.category_name = rules.find(&t.description).map(|r| r.category_name.clone());
    }
    Ok(result)
}

/// Parses and stores the CSV, skipping rows that are already in the database
/// (see `mark_duplicates`) and those the user removed from the preview:
/// `excluded` holds their positions in the previewed transactions. Runs in a
/// single SQL transaction.
pub fn persist(
    conn: &mut Connection,
    content: &str,
    config: &ImportConfig,
    excluded: &[usize],
) -> AppResult<PersistResult> {
    let ImportResult {
        transactions: mut parsed,
        skipped_rows,
    } = parse(content, config)?;
    let excluded: HashSet<usize> = excluded.iter().copied().collect();
    let tx = conn.transaction()?;
    // Before leaving anything out, so the marks match the preview.
    mark_duplicates(&tx, &mut parsed)?;
    let rules = Matcher::load(&tx)?;
    let mut created = 0;
    let mut duplicates = 0;
    for (index, t) in parsed.into_iter().enumerate() {
        if t.duplicate {
            duplicates += 1;
            continue;
        }
        if excluded.contains(&index) {
            continue;
        }
        let date = storage_date(&t.date)?;
        let category = rules.find(&t.description).map(|r| r.category_id);
        transactions::insert_imported(&tx, &date, &t.description, to_cents(t.amount), category)?;
        created += 1;
    }
    tx.commit()?;
    Ok(PersistResult {
        created,
        duplicates,
        skipped_rows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn config() -> ImportConfig {
        ImportConfig {
            delimiter: Some(";".into()),
            header_row_index: Some(2),
            date_column: "Datum".into(),
            date_format: Some("dd.MM.yyyy".into()),
            description_column: "Text".into(),
            amount_column: None,
            credit_column: Some("Gutschrift".into()),
            debit_column: Some("Belastung".into()),
            decimal_separator: Some(",".into()),
        }
    }

    const CSV: &str = "\u{feff}Konto: CH12 3456\nExport: 2026-03-01\nDatum;Text;Gutschrift;Belastung\n01.02.2026;Lohn;5.000,00;\n03.02.2026; Migros 123 ;;-45,50\n\nxx.02.2026;Broken;;-1\n04.02.2026;;;-1\n05.02.2026;No amount;;\n";

    #[test]
    fn parses_preamble_credit_debit_and_skips() {
        let result = parse(CSV, &config()).unwrap();
        assert_eq!(result.transactions.len(), 2);
        assert_eq!(result.transactions[0].date, "2026-02-01");
        assert_eq!(result.transactions[0].amount, 5000.0);
        assert_eq!(result.transactions[1].description, "Migros 123");
        assert_eq!(result.transactions[1].amount, -45.5);
        let reasons: Vec<_> = result
            .skipped_rows
            .iter()
            .map(|s| (s.line, s.reason.as_str()))
            .collect();
        assert_eq!(
            reasons,
            vec![
                (7, "invalid date"),
                (8, "missing description"),
                (9, "invalid amount")
            ]
        );
        assert_eq!(result.skipped_rows[0].raw["Text"], "Broken");
    }

    #[test]
    fn persist_skips_duplicates() {
        let mut conn = open_in_memory().unwrap();
        let first = persist(&mut conn, CSV, &config(), &[]).unwrap();
        assert_eq!((first.created, first.duplicates), (2, 0));
        let second = persist(&mut conn, CSV, &config(), &[]).unwrap();
        assert_eq!((second.created, second.duplicates), (0, 2));
    }

    #[test]
    fn identical_rows_in_one_file_are_all_imported_once() {
        let mut conn = open_in_memory().unwrap();
        let csv = "x\nx\nDatum;Text;Gutschrift;Belastung\n03.02.2026;Coffee;;-4,50\n03.02.2026;Coffee;;-4,50\n";
        let preview_first = preview(&conn, csv, &config()).unwrap();
        assert!(preview_first.transactions.iter().all(|t| !t.duplicate));
        let first = persist(&mut conn, csv, &config(), &[]).unwrap();
        assert_eq!((first.created, first.duplicates), (2, 0));

        let preview_again = preview(&conn, csv, &config()).unwrap();
        assert!(preview_again.transactions.iter().all(|t| t.duplicate));
        // One more coffee that day in a later export: only that one is new.
        let more = format!("{csv}03.02.2026;Coffee;;-4,50\n");
        let marks: Vec<bool> = preview(&conn, &more, &config())
            .unwrap()
            .transactions
            .iter()
            .map(|t| t.duplicate)
            .collect();
        assert_eq!(marks, vec![true, true, false]);
        let third = persist(&mut conn, &more, &config(), &[]).unwrap();
        assert_eq!((third.created, third.duplicates), (1, 2));
    }

    #[test]
    fn persist_leaves_out_excluded_rows() {
        let mut conn = open_in_memory().unwrap();
        let first = persist(&mut conn, CSV, &config(), &[0]).unwrap();
        assert_eq!((first.created, first.duplicates), (1, 0));
        // The removed row wasn't stored, so it is still new.
        let marks: Vec<bool> = preview(&conn, CSV, &config())
            .unwrap()
            .transactions
            .iter()
            .map(|t| t.duplicate)
            .collect();
        assert_eq!(marks, vec![false, true]);
    }

    #[test]
    fn excluding_one_of_two_identical_rows_keeps_the_other() {
        let mut conn = open_in_memory().unwrap();
        let csv = "x\nx\nDatum;Text;Gutschrift;Belastung\n03.02.2026;Coffee;;-4,50\n03.02.2026;Coffee;;-4,50\n";
        let result = persist(&mut conn, csv, &config(), &[1]).unwrap();
        assert_eq!((result.created, result.duplicates), (1, 0));
    }

    #[test]
    fn lists_the_columns_of_the_header_row() {
        let names = columns(CSV, Some(";"), 2).unwrap();
        assert_eq!(names, ["Datum", "Text", "Gutschrift", "Belastung"]);
        // What is listed is found when importing, quotes and spaces included.
        let csv = "\u{feff}\"Datum\", Text ,Betrag,,Text\n01.02.2026,Lohn,5,,x\n";
        let names = columns(csv, Some(","), 0).unwrap();
        assert_eq!(names, ["Datum", "Text", "Betrag"]);
        let config = ImportConfig {
            delimiter: Some(",".into()),
            header_row_index: Some(0),
            date_column: names[0].clone(),
            description_column: names[1].clone(),
            amount_column: Some(names[2].clone()),
            ..config()
        };
        let transactions = parse(csv, &config).unwrap().transactions;
        assert_eq!(transactions[0].description, "Lohn");
    }

    #[test]
    fn a_header_row_past_the_end_has_no_columns() {
        assert!(columns(CSV, Some(";"), 99).unwrap().is_empty());
        assert!(columns("", None, 0).unwrap().is_empty());
        assert!(columns(CSV, Some(";;"), 2).is_err());
    }

    #[test]
    fn reads_grouped_numbers() {
        let point = |raw| parse_number(Some(raw), ".");
        assert_eq!(point("1'234.50"), Some(1234.5));
        assert_eq!(point("-1\u{2019}234\u{2019}567.05"), Some(-1234567.05));
        assert_eq!(point("1,234.50"), Some(1234.5));
        assert_eq!(point("1\u{a0}234.50"), Some(1234.5));
        assert_eq!(point("\u{2212} 45.5"), Some(-45.5));
        assert_eq!(point("+.5"), Some(0.5));
        assert_eq!(point("1234"), Some(1234.0));
        // Not 1250, and nothing else that only looks like a number.
        for raw in [
            "12,50",
            "1'23.40",
            "1,234'567",
            "12.345.678",
            "",
            "-",
            ".",
            "CHF 5",
            "1e5",
        ] {
            assert_eq!(point(raw), None, "{raw}");
        }
        let comma = |raw| parse_number(Some(raw), ",");
        assert_eq!(comma("1.234,50"), Some(1234.5));
        assert_eq!(comma("1 234,50"), Some(1234.5));
        assert_eq!(comma("1.234"), Some(1234.0));
        assert_eq!(comma("12.50"), None);
    }

    #[test]
    fn debits_without_a_sign_are_money_out() {
        let read = |rows: &str| -> Vec<f64> {
            let csv = format!("x\nx\nDatum;Text;Gutschrift;Belastung\n{rows}");
            let result = parse(&csv, &config()).unwrap();
            result.transactions.iter().map(|t| t.amount).collect()
        };
        assert_eq!(
            read("01.02.2026;Rent;0,00;45,50\n02.02.2026;Pay;10,00;0,00\n"),
            [-45.5, 10.0]
        );
        // With signs in the file, a positive one is a correction.
        assert_eq!(
            read("01.02.2026;Rent;;-45,50\n02.02.2026;Correction;;45,50\n"),
            [-45.5, 45.5]
        );
    }

    #[test]
    fn rules_set_the_category_of_new_rows() {
        use crate::{categories, rules};
        let mut conn = open_in_memory().unwrap();
        let input = r#"{"name":"Food","monthlyLimit":100,"type":"expense"}"#;
        let food = categories::create(&conn, serde_json::from_str(input).unwrap()).unwrap();
        let input = rules::CategoryRuleInput {
            text: "migros".into(),
            category_id: food.id,
        };
        rules::create(&conn, input).unwrap();

        let shown = |conn: &Connection| -> Vec<Option<String>> {
            let result = preview(conn, CSV, &config()).unwrap();
            let names = result.transactions.into_iter().map(|t| t.category_name);
            names.collect()
        };
        assert_eq!(shown(&conn), [None, Some("Food".into())]);
        persist(&mut conn, CSV, &config(), &[]).unwrap();
        let stored: Vec<(String, Option<i64>)> = conn
            .prepare(r#"SELECT description, category_id FROM "transaction" ORDER BY id"#)
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            stored,
            [("Lohn".into(), None), ("Migros 123".into(), Some(food.id))]
        );
        // Already imported rows are skipped, so no category is announced.
        assert_eq!(shown(&conn), [None, None]);
    }

    #[test]
    fn requires_amount_mapping() {
        let mut c = config();
        c.credit_column = None;
        assert!(parse(CSV, &c).is_err());
    }
}
