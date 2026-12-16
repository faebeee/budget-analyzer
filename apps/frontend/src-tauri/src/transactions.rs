use std::collections::BTreeSet;

use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::categories;
use crate::dates::{self, now_storage, parse_input_date, to_storage};
use crate::error::{AppError, AppResult};
use crate::models::{
    from_cents, to_cents, CreateTransactionInput, SuggestedCategory, Transaction,
    UpdateTransactionInput,
};
use crate::trigram;

/// Minimum trigram similarity (0-1) a historical transaction's description must
/// reach before it is considered for a category suggestion.
const SUGGESTION_SIMILARITY_THRESHOLD: f64 = 0.25;

/// How many of the most similar historical transactions to consider.
const SUGGESTION_CANDIDATE_LIMIT: usize = 5;

const SELECT: &str = r#"
SELECT t.id, t.date, t.amount_cents, t.description, t.is_yearly, t.created_at, t.updated_at,
       c.id, c.name, c.monthly_limit_cents, c.type, c.created_at, c.updated_at
FROM "transaction" t
LEFT JOIN category c ON c.id = t.category_id
"#;

pub fn from_row(row: &Row) -> rusqlite::Result<Transaction> {
    let category_id: Option<i64> = row.get(7)?;
    let category = match category_id {
        Some(_) => Some(categories::from_row(row, 7)?),
        None => None,
    };
    Ok(Transaction {
        id: row.get(0)?,
        date: row.get(1)?,
        amount: from_cents(row.get(2)?),
        description: row.get(3)?,
        is_yearly: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
        category,
    })
}

/// Transactions with a date in `[start, end)`, optionally filtered by `is_yearly`.
pub fn list_between(
    conn: &Connection,
    start: &str,
    end: &str,
    is_yearly: Option<bool>,
) -> AppResult<Vec<Transaction>> {
    let mut stmt = conn.prepare(&format!(
        "{SELECT} WHERE t.date >= ?1 AND t.date < ?2 AND (?3 IS NULL OR t.is_yearly = ?3)
         ORDER BY t.date DESC, t.id DESC"
    ))?;
    let rows = stmt.query_map(params![start, end, is_yearly], from_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn list(conn: &Connection, month: Option<String>) -> AppResult<Vec<Transaction>> {
    let month = month.unwrap_or_else(dates::current_month);
    let (start, end) = dates::month_bounds(&month)?;
    list_between(conn, &start, &end, None)
}

fn distinct_prefixes(conn: &Connection, len: usize, current: String) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare(r#"SELECT DISTINCT substr(date, 1, ?1) FROM "transaction""#)?;
    let mut values: BTreeSet<String> = stmt
        .query_map([len as i64], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    values.insert(current);
    Ok(values.into_iter().rev().collect())
}

pub fn available_months(conn: &Connection) -> AppResult<Vec<String>> {
    distinct_prefixes(conn, 7, dates::current_month())
}

pub fn available_years(conn: &Connection) -> AppResult<Vec<String>> {
    distinct_prefixes(conn, 4, dates::current_year())
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Transaction> {
    conn.query_row(&format!("{SELECT} WHERE t.id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Transaction #{id} not found")))
}

fn validate_description(description: &str) -> AppResult<String> {
    let description = description.trim();
    if description.is_empty() {
        return Err(AppError::BadRequest(
            "description should not be empty".into(),
        ));
    }
    Ok(description.to_string())
}

fn validate_amount(amount: f64) -> AppResult<i64> {
    if !amount.is_finite() {
        return Err(AppError::BadRequest("amount must be a number".into()));
    }
    Ok(to_cents(amount))
}

pub fn create(conn: &Connection, input: CreateTransactionInput) -> AppResult<Transaction> {
    let date = to_storage(parse_input_date(&input.date)?);
    let description = validate_description(&input.description)?;
    let cents = validate_amount(input.amount)?;
    if let Some(category_id) = input.category_id {
        categories::get(conn, category_id)?;
    }
    let now = now_storage();
    conn.execute(
        r#"INSERT INTO "transaction"
           (date, amount_cents, description, category_id, is_yearly, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)"#,
        params![
            date,
            cents,
            description,
            input.category_id,
            input.is_yearly.unwrap_or(false),
            now
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: UpdateTransactionInput) -> AppResult<Transaction> {
    let existing = get(conn, id)?;
    let date = match input.date {
        Some(date) => to_storage(parse_input_date(&date)?),
        None => existing.date,
    };
    let description = match input.description {
        Some(d) => validate_description(&d)?,
        None => existing.description,
    };
    let cents = match input.amount {
        Some(a) => validate_amount(a)?,
        None => to_cents(existing.amount),
    };
    let category_id = match input.category_id {
        Some(Some(category_id)) => Some(categories::get(conn, category_id)?.id),
        Some(None) => None,
        None => existing.category.map(|c| c.id),
    };
    let is_yearly = input.is_yearly.unwrap_or(existing.is_yearly);
    conn.execute(
        r#"UPDATE "transaction"
           SET date = ?1, amount_cents = ?2, description = ?3, category_id = ?4,
               is_yearly = ?5, updated_at = ?6
           WHERE id = ?7"#,
        params![
            date,
            cents,
            description,
            category_id,
            is_yearly,
            now_storage(),
            id
        ],
    )?;
    get(conn, id)
}

pub fn remove(conn: &Connection, id: i64) -> AppResult<Transaction> {
    let transaction = get(conn, id)?;
    conn.execute(r#"DELETE FROM "transaction" WHERE id = ?1"#, [id])?;
    Ok(transaction)
}

pub fn exists_by_composite(
    conn: &Connection,
    date: &str,
    description: &str,
    amount_cents: i64,
) -> AppResult<bool> {
    let found: Option<i64> = conn
        .query_row(
            r#"SELECT 1 FROM "transaction"
               WHERE date = ?1 AND description = ?2 AND amount_cents = ?3 LIMIT 1"#,
            params![date, description, amount_cents],
            |r| r.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

/// Inserts an uncategorized transaction from a CSV import.
pub fn insert_imported(
    conn: &Connection,
    date: &str,
    description: &str,
    amount_cents: i64,
) -> AppResult<()> {
    let now = now_storage();
    conn.execute(
        r#"INSERT INTO "transaction"
           (date, amount_cents, description, category_id, is_yearly, created_at, updated_at)
           VALUES (?1, ?2, ?3, NULL, 0, ?4, ?4)"#,
        params![date, amount_cents, description, now],
    )?;
    Ok(())
}

/// Suggests a category by comparing this transaction's description (digits
/// stripped) with every categorized transaction using pg_trgm-style trigram
/// similarity, then picking the category with the highest summed score among
/// the closest matches.
pub fn suggest_category(conn: &Connection, id: i64) -> AppResult<Option<SuggestedCategory>> {
    let transaction = get(conn, id)?;
    let normalized = trigram::normalize(&transaction.description);
    if normalized.is_empty() {
        return Ok(None);
    }
    let target = trigram::trigrams(&normalized);

    let mut stmt = conn.prepare(
        r#"SELECT category_id, description FROM "transaction"
           WHERE category_id IS NOT NULL AND id != ?1"#,
    )?;
    let mut candidates: Vec<(i64, f64)> = stmt
        .query_map([id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?
        .map(|row| {
            row.map(|(category_id, description)| {
                let other = trigram::trigrams(&trigram::strip_digits(&description));
                (category_id, trigram::similarity(&target, &other))
            })
        })
        .collect::<Result<_, _>>()?;

    candidates.sort_by(|a, b| b.1.total_cmp(&a.1));
    candidates.truncate(SUGGESTION_CANDIDATE_LIMIT);
    candidates.retain(|(_, s)| *s >= SUGGESTION_SIMILARITY_THRESHOLD);
    if candidates.is_empty() {
        return Ok(None);
    }

    // Sum scores per category, keeping first-seen order for ties.
    let mut scores: Vec<(i64, f64)> = Vec::new();
    for (category_id, similarity) in &candidates {
        match scores.iter_mut().find(|(id, _)| id == category_id) {
            Some(entry) => entry.1 += similarity,
            None => scores.push((*category_id, *similarity)),
        }
    }
    let (best_category_id, _) =
        scores
            .iter()
            .copied()
            .fold((candidates[0].0, f64::NEG_INFINITY), |best, current| {
                if current.1 > best.1 {
                    current
                } else {
                    best
                }
            });
    let confidence = candidates
        .iter()
        .find(|(id, _)| *id == best_category_id)
        .map(|(_, s)| *s)
        .unwrap_or(0.0);
    let category = categories::get(conn, best_category_id)?;
    Ok(Some(SuggestedCategory {
        category_id: category.id,
        category_name: category.name,
        confidence,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::models::{CategoryType, CreateCategoryInput};

    fn tx(
        conn: &Connection,
        date: &str,
        amount: f64,
        description: &str,
        category_id: Option<i64>,
    ) -> Transaction {
        create(
            conn,
            CreateTransactionInput {
                date: date.into(),
                amount,
                description: description.into(),
                category_id,
                is_yearly: None,
            },
        )
        .unwrap()
    }

    fn category(conn: &Connection, name: &str) -> i64 {
        categories::create(
            conn,
            CreateCategoryInput {
                name: name.into(),
                monthly_limit: 100.0,
                category_type: CategoryType::Expense,
            },
        )
        .unwrap()
        .id
    }

    #[test]
    fn crud_and_month_filter() {
        let conn = open_in_memory();
        let food = category(&conn, "Food");
        let a = tx(&conn, "2026-01-31", -12.5, "Migros", Some(food));
        tx(&conn, "2026-02-01", -3.0, "Coop", None);

        let jan = list(&conn, Some("2026-01".into())).unwrap();
        assert_eq!(jan.len(), 1);
        assert_eq!(jan[0].category.as_ref().unwrap().name, "Food");
        assert_eq!(jan[0].amount, -12.5);
        assert_eq!(jan[0].date, "2026-01-31T00:00:00");

        let cleared = update(
            &conn,
            a.id,
            UpdateTransactionInput {
                category_id: Some(None),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(cleared.category.is_none());
        assert_eq!(cleared.description, "Migros");

        let months = available_months(&conn).unwrap();
        assert!(months.contains(&"2026-01".to_string()));
        assert!(months.windows(2).all(|w| w[0] > w[1]));

        remove(&conn, a.id).unwrap();
        assert!(matches!(get(&conn, a.id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn deleting_category_uncategorizes_transactions() {
        let conn = open_in_memory();
        let food = category(&conn, "Food");
        let t = tx(&conn, "2026-01-02", -1.0, "Bakery", Some(food));
        categories::remove(&conn, food).unwrap();
        assert!(get(&conn, t.id).unwrap().category.is_none());
    }

    #[test]
    fn suggests_category_from_similar_descriptions() {
        let conn = open_in_memory();
        let food = category(&conn, "Groceries");
        let fun = category(&conn, "Fun");
        tx(
            &conn,
            "2026-01-02",
            -20.0,
            "MIGROS ZUERICH 1234",
            Some(food),
        );
        tx(
            &conn,
            "2026-01-09",
            -25.0,
            "MIGROS ZUERICH 5678",
            Some(food),
        );
        tx(&conn, "2026-01-03", -15.0, "Cinema Pathe", Some(fun));
        let target = tx(&conn, "2026-02-02", -18.0, "Migros Zuerich 9999", None);

        let suggestion = suggest_category(&conn, target.id).unwrap().unwrap();
        assert_eq!(suggestion.category_id, food);
        assert!(suggestion.confidence > 0.9);

        let unrelated = tx(&conn, "2026-02-03", -1.0, "Xylophone repair", None);
        assert!(suggest_category(&conn, unrelated.id).unwrap().is_none());
    }
}
