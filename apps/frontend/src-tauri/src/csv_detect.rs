//! Works out how to read a CSV file: which of the user's presets fits it or,
//! if none does, its delimiter, header row, columns and formats.

use serde::Serialize;

use crate::csv_import::{self, grouped_number, parse_number, ImportConfig};
use crate::dates::parse_with_date_fns_format;
use chrono::Datelike;

/// How far down the header row is looked for.
const MAX_HEADER_ROW: usize = 40;
/// A date, a description and an amount.
const MIN_COLUMNS: usize = 3;
/// Enough lines to judge a file by.
const SAMPLE_LINES: usize = 200;
const DELIMITERS: [&str; 4] = [";", ",", "\\t", "|"];
/// Of formats that fit equally well, the first one is used.
const DATE_FORMATS: [&str; 9] = [
    "dd.MM.yyyy",
    "dd.MM.yy",
    "yyyy-MM-dd",
    "dd/MM/yyyy",
    "MM/dd/yyyy",
    "dd-MM-yyyy",
    "yyyy/MM/dd",
    "yyyy-MM-dd HH:mm:ss",
    "yyyyMMdd",
];

// Parts of column names, in German, English, French and Italian.
const VALUE_DATE: &[&str] = &["valuta", "value date", "valeur"];
const CREDIT: &[&str] = &[
    "gutschrift",
    "credit",
    "crédit",
    "haben",
    "einzahlung",
    "eingang",
    "paid in",
    "money in",
    "deposit",
    "accredit",
];
const DEBIT: &[&str] = &[
    "belastung",
    "lastschrift",
    "debit",
    "débit",
    "soll",
    "auszahlung",
    "ausgang",
    "paid out",
    "money out",
    "withdraw",
    "addebit",
];
const AMOUNT: &[&str] = &["betrag", "amount", "montant", "importo", "umsatz"];
/// Numbers that are not the amount of a transaction.
const OTHER_NUMBER: &[&str] = &[
    "saldo",
    "balance",
    "kontostand",
    "solde",
    "kurs",
    "rate",
    "nummer",
    "number",
    "iban",
    "konto",
    "account",
    "referen",
    "gebühr",
    "fee",
];
const DESCRIPTION: &[&str] = &[
    "notification text",
    "avisierungstext",
    "buchungstext",
    "buchungsdetail",
    "beschreibung",
    "verwendungszweck",
    "description",
    "descrizione",
    "libellé",
    "mitteilung",
    "details",
    "text",
    "memo",
    "payee",
    "merchant",
    "empfänger",
    "name",
];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detection {
    /// The position of the preset that fits, if there is one.
    pub preset: Option<usize>,
    /// Otherwise the settings read from the file, if they are clear.
    pub config: Option<ImportConfig>,
}

/// How many transactions a file has when read like this; `None` if it isn't
/// made for it: a column is missing, or most rows can't be read.
fn fit(content: &str, config: &ImportConfig) -> Option<usize> {
    let columns = csv_import::columns(
        content,
        config.delimiter.as_deref(),
        config.header_row_index.unwrap_or(0),
    )
    .ok()?;
    let amounts = match &config.amount_column {
        Some(amount) if !amount.trim().is_empty() => vec![amount],
        _ => vec![
            config.credit_column.as_ref()?,
            config.debit_column.as_ref()?,
        ],
    };
    let used = [&config.date_column, &config.description_column];
    if !used.into_iter().chain(amounts).all(|c| columns.contains(c)) {
        return None;
    }
    let result = csv_import::parse(content, config).ok()?;
    let read = result.transactions.len();
    (read > 0 && read >= result.skipped_rows.len()).then_some(read)
}

/// `presets` come in the order in which they are preferred.
pub fn detect(content: &str, presets: &[ImportConfig]) -> Detection {
    let mut best: Option<(usize, usize)> = None;
    for (index, preset) in presets.iter().enumerate() {
        if let Some(read) = fit(content, preset) {
            if best.is_none_or(|(_, most)| read > most) {
                best = Some((index, read));
            }
        }
    }
    let preset = best.map(|(index, _)| index);
    Detection {
        preset,
        config: if preset.is_none() {
            guess(content)
        } else {
            None
        },
    }
}

/// The settings that read the most transactions.
fn guess(content: &str) -> Option<ImportConfig> {
    let end = content
        .match_indices('\n')
        .nth(SAMPLE_LINES)
        .map_or(content.len(), |(i, _)| i);
    let sample = &content[..end];
    let mut best: Option<(usize, ImportConfig)> = None;
    for (header_row, line) in sample.lines().enumerate().take(MAX_HEADER_ROW) {
        // The reader would skip it and use the next line.
        if line.trim().is_empty() {
            continue;
        }
        for delimiter in DELIMITERS {
            let Some(config) = guess_columns(sample, delimiter, header_row) else {
                continue;
            };
            let Some(read) = fit(sample, &config) else {
                continue;
            };
            if best.as_ref().is_none_or(|(most, _)| read > *most) {
                best = Some((read, config));
            }
        }
    }
    best.map(|(_, config)| config)
}

struct Column {
    name: String,
    lower_name: String,
    /// Without the empty ones.
    values: Vec<String>,
}

impl Column {
    fn is_named(&self, parts: &[&str]) -> bool {
        parts.iter().any(|part| self.lower_name.contains(part))
    }

    /// Whether nearly all values pass; the rest may be footers.
    fn mostly(&self, test: impl Fn(&str) -> bool) -> bool {
        let passed = self.values.iter().filter(|v| test(v)).count();
        passed > 0 && passed * 10 >= self.values.len() * 8
    }

    fn date_format(&self) -> Option<&'static str> {
        let count = |format: &str| self.values.iter().filter(|v| is_date(v, format)).count();
        // max_by_key returns the last of equals.
        let format = DATE_FORMATS.into_iter().rev().max_by_key(|f| count(f))?;
        self.mostly(|v| is_date(v, format)).then_some(format)
    }

    fn is_number(&self) -> bool {
        self.mostly(is_number)
    }
}

fn is_date(value: &str, format: &str) -> bool {
    // "yyyy" also accepts the 26 of "01.02.26".
    parse_with_date_fns_format(value, format).is_some_and(|d| (1970..2100).contains(&d.year()))
}

fn is_number(value: &str) -> bool {
    [".", ","]
        .iter()
        .any(|s| parse_number(Some(value), s).is_some())
}

/// "," or ".", whichever reads more values as amounts of money. "1,234" could
/// be both, but amounts have at most two decimals.
fn decimal_separator(columns: &[&Column]) -> &'static str {
    let count = |separator: &str| {
        let values = columns.iter().flat_map(|c| &c.values);
        values
            .filter(|v| grouped_number(v, separator).is_some_and(|(_, decimals)| decimals <= 2))
            .count()
    };
    if count(",") > count(".") {
        ","
    } else {
        "."
    }
}

fn guess_columns(content: &str, delimiter: &str, header_row: usize) -> Option<ImportConfig> {
    let (headers, mut rows) = csv_import::table(content, Some(delimiter), header_row).ok()?;
    // Shorter ones are notes below the transactions.
    rows.retain(|row| row.iter().filter(|v| !v.is_empty()).count() >= MIN_COLUMNS);
    // A row of data or a line of text is no header.
    if headers.iter().filter(|h| !h.is_empty()).count() < MIN_COLUMNS
        || headers
            .iter()
            .any(|h| is_number(h) || DATE_FORMATS.iter().any(|f| is_date(h, f)))
    {
        return None;
    }
    let mut columns: Vec<Column> = Vec::new();
    for (i, name) in headers.iter().enumerate() {
        // The import only finds the first column with a name.
        if name.is_empty() || columns.iter().any(|c| c.name == name) {
            continue;
        }
        let values = rows.iter().filter_map(|row| row.get(i));
        columns.push(Column {
            name: name.into(),
            lower_name: name.to_lowercase(),
            values: values.filter(|v| !v.is_empty()).map(Into::into).collect(),
        });
    }
    let full = |c: &Column| c.values.len() * 2 >= rows.len();

    let dates: Vec<(&Column, &str)> = columns
        .iter()
        .filter(|c| full(c))
        .filter_map(|c| Some((c, c.date_format()?)))
        .collect();
    let (date, date_format) = *dates
        .iter()
        .find(|(c, _)| !c.is_named(VALUE_DATE))
        .or(dates.first())?;

    let is_date_column = |c: &Column| dates.iter().any(|(d, _)| d.name == c.name);
    let numbers: Vec<&Column> = columns
        .iter()
        .filter(|c| !is_date_column(c) && c.is_number() && !c.is_named(OTHER_NUMBER))
        .collect();
    // A file may have only money in, or only money out.
    let side = |parts: &[&str], others: &[&str]| {
        columns.iter().find(|c| {
            c.is_named(parts)
                && !c.is_named(others)
                && !c.is_named(OTHER_NUMBER)
                && !is_date_column(c)
                && (c.values.is_empty() || c.is_number())
        })
    };
    let split = side(CREDIT, DEBIT).zip(side(DEBIT, CREDIT));
    let single = numbers
        .iter()
        .find(|c| full(c) && c.is_named(AMOUNT))
        .or_else(|| {
            let mut signed = numbers.iter().filter(|c| full(c));
            signed.find(|c| c.values.iter().any(|v| v.starts_with(['-', '−'])))
        })
        .copied();
    let amounts = match (split, single) {
        (Some((credit, debit)), _) => vec![credit, debit],
        (None, Some(amount)) => vec![amount],
        _ => return None,
    };

    let texts: Vec<&Column> = columns
        .iter()
        .filter(|c| full(c) && !is_date_column(c) && !c.is_number())
        .collect();
    let description = DESCRIPTION
        .iter()
        .find_map(|part| texts.iter().find(|c| c.is_named(&[part])))
        // The one with the most to say.
        .or_else(|| {
            let length = |c: &Column| c.values.iter().map(|v| v.chars().count()).sum::<usize>();
            texts.iter().max_by_key(|c| length(c))
        })?;

    let name = |c: &Column| Some(c.name.clone());
    Some(ImportConfig {
        delimiter: Some(delimiter.into()),
        header_row_index: Some(header_row),
        date_column: date.name.clone(),
        date_format: Some(date_format.into()),
        description_column: description.name.clone(),
        amount_column: split.is_none().then(|| amounts[0].name.clone()),
        credit_column: split.and_then(|(credit, _)| name(credit)),
        debit_column: split.and_then(|(_, debit)| name(debit)),
        decimal_separator: Some(decimal_separator(&amounts).into()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const POSTFINANCE: &str = "\u{feff}Date from:;=\"01.12.2026\"\nDate to:;=\"28.12.2026\"\nEntry type:;=\"All entries\"\nAccount:;=\"CH0000000000000000000\"\nCurrency:;=\"CHF\"\n\nDate;Type of transaction;Notification text;Credit in CHF;Debit in CHF;Label;Category\n24.12.2026;Payment;\"Purchase, Migros Bern\";;-1'045.50;;Food\n23.12.2026;Credit;Salary;5000;;;Income\n22.12.2026;Payment;Train ticket;;-12.80;;Travel\n\nDisclaimer:\nThis is not a document.\n";

    fn detected(content: &str) -> ImportConfig {
        let detection = detect(content, &[]);
        assert!(detection.preset.is_none());
        detection.config.expect("the settings are detected")
    }

    fn amounts(content: &str, config: &ImportConfig) -> Vec<f64> {
        let result = csv_import::parse(content, config).unwrap();
        result.transactions.iter().map(|t| t.amount).collect()
    }

    #[test]
    fn reads_a_file_with_a_preamble_and_two_amount_columns() {
        let config = detected(POSTFINANCE);
        assert_eq!(config.header_row_index, Some(6));
        assert_eq!(config.delimiter.as_deref(), Some(";"));
        assert_eq!(config.date_column, "Date");
        assert_eq!(config.date_format.as_deref(), Some("dd.MM.yyyy"));
        assert_eq!(config.description_column, "Notification text");
        assert_eq!(config.amount_column, None);
        assert_eq!(config.credit_column.as_deref(), Some("Credit in CHF"));
        assert_eq!(config.debit_column.as_deref(), Some("Debit in CHF"));
        assert_eq!(config.decimal_separator.as_deref(), Some("."));
        assert_eq!(amounts(POSTFINANCE, &config), [-1045.5, 5000.0, -12.8]);
    }

    #[test]
    fn reads_a_german_file_with_one_amount_column() {
        let csv = "Valutadatum;Buchungstag;Kontonummer;Verwendungszweck;Betrag;Saldo\n\
                   02.12.26;01.12.26;12345;Miete;-1.200,00;3.000,00\n\
                   04.12.26;03.12.26;12345;Lohn;4.000;7.000,00\n";
        let config = detected(csv);
        assert_eq!(config.date_column, "Buchungstag");
        assert_eq!(config.date_format.as_deref(), Some("dd.MM.yy"));
        assert_eq!(config.description_column, "Verwendungszweck");
        assert_eq!(config.amount_column.as_deref(), Some("Betrag"));
        assert_eq!(config.decimal_separator.as_deref(), Some(","));
        assert_eq!(amounts(csv, &config), [-1200.0, 4000.0]);
    }

    #[test]
    fn reads_comma_and_tab_files_with_unknown_names() {
        let csv = "When,What,Sum,Balance\n2026-12-01,\"Shoes, black\",-80.00,\"1,020.00\"\n2026-12-02,Refund,20.00,\"1,040.00\"\n";
        let config = detected(csv);
        assert_eq!(config.delimiter.as_deref(), Some(","));
        assert_eq!(config.date_format.as_deref(), Some("yyyy-MM-dd"));
        assert_eq!(config.description_column, "What");
        assert_eq!(config.amount_column.as_deref(), Some("Sum"));

        let config = detected("Date\tPayee\tAmount\n12/24/2026\tShop\t-5.00\n");
        assert_eq!(config.delimiter.as_deref(), Some("\\t"));
        assert_eq!(config.date_format.as_deref(), Some("MM/dd/yyyy"));
    }

    #[test]
    fn unclear_files_are_left_to_the_user() {
        for csv in [
            "",
            "Hello\nworld\n",
            // No header row.
            "01.12.2026;Shop;-5.00\n02.12.2026;Shop;-6.00\n",
            // Nothing says which way the money went, or which column it is.
            "Date;Text;Points\n01.12.2026;Shop;5\n",
            "Date;Text;Amount\n",
        ] {
            let detection = detect(csv, &[]);
            assert!(detection.config.is_none(), "{csv:?}: {detection:?}");
        }
    }

    #[test]
    fn prefers_a_preset_that_fits() {
        let fits = ImportConfig {
            description_column: "Type of transaction".into(),
            ..detected(POSTFINANCE)
        };
        let other_columns = ImportConfig {
            date_column: "Buchungstag".into(),
            ..fits.clone()
        };
        let other_dates = ImportConfig {
            date_format: Some("yyyy-MM-dd".into()),
            ..fits.clone()
        };
        let presets = [other_columns.clone(), other_dates, fits.clone(), fits];
        let detection = detect(POSTFINANCE, &presets);
        assert_eq!(detection.preset, Some(2));
        assert!(detection.config.is_none());

        let detection = detect(POSTFINANCE, &[other_columns]);
        assert_eq!(detection.preset, None);
        assert!(detection.config.is_some());
    }
}
