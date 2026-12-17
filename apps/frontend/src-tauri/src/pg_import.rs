//! One-time import of categories and transactions from the legacy Postgres
//! database (the former NestJS backend) into the open, empty SQLite file.

use std::time::Duration;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::dates::now_storage;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostgresConfig {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub password: String,
    pub database: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PostgresImportResult {
    pub categories: usize,
    pub transactions: usize,
}

pub struct LegacyCategory {
    id: i64,
    name: String,
    monthly_limit: String,
    category_type: String,
    created_at: Option<String>,
    updated_at: Option<String>,
}

pub struct LegacyTransaction {
    id: i64,
    date: String,
    amount: String,
    description: String,
    category_id: Option<i64>,
    is_yearly: bool,
    created_at: Option<String>,
    updated_at: Option<String>,
}

pub struct LegacyData {
    categories: Vec<LegacyCategory>,
    transactions: Vec<LegacyTransaction>,
}

const TS: &str = r#"'YYYY-MM-DD"T"HH24:MI:SS'"#;

/// Reads everything from Postgres. Blocking: call off the async runtime.
pub fn fetch(config: &PostgresConfig) -> AppResult<LegacyData> {
    let mut client = postgres::Config::new()
        .host(&config.host)
        .port(config.port)
        .user(&config.user)
        .password(&config.password)
        .dbname(&config.database)
        .connect_timeout(Duration::from_secs(5))
        .connect(postgres::NoTls)?;

    // `isYearly` was added by a later migration; older databases lack it.
    let has_is_yearly = client
        .query_opt(
            "SELECT 1 FROM information_schema.columns
             WHERE table_name = 'transaction' AND column_name = 'isYearly'",
            &[],
        )?
        .is_some();

    let categories = client
        .query(
            &format!(
                r#"SELECT id::int8, name, "monthlyLimit"::text, type::text,
                          to_char("createdAt", {TS}), to_char("updatedAt", {TS})
                   FROM category WHERE "deletedAt" IS NULL ORDER BY id"#
            ),
            &[],
        )?
        .into_iter()
        .map(|r| LegacyCategory {
            id: r.get(0),
            name: r.get(1),
            monthly_limit: r.get(2),
            category_type: r.get(3),
            created_at: r.get(4),
            updated_at: r.get(5),
        })
        .collect();

    let is_yearly = if has_is_yearly {
        r#""isYearly""#
    } else {
        "false"
    };
    let transactions = client
        .query(
            &format!(
                r#"SELECT id::int8, to_char(date, {TS}), amount::text, description,
                          "categoryId"::int8, {is_yearly},
                          to_char("createdAt", {TS}), to_char("updatedAt", {TS})
                   FROM "transaction" WHERE "deletedAt" IS NULL ORDER BY id"#
            ),
            &[],
        )?
        .into_iter()
        .map(|r| LegacyTransaction {
            id: r.get(0),
            date: r.get(1),
            amount: r.get(2),
            description: r.get(3),
            category_id: r.get(4),
            is_yearly: r.get(5),
            created_at: r.get(6),
            updated_at: r.get(7),
        })
        .collect();

    Ok(LegacyData {
        categories,
        transactions,
    })
}

/// Exact decimal string ("-12.5", "100.00") to cents, without float rounding.
fn decimal_to_cents(value: &str) -> AppResult<i64> {
    let invalid = || AppError::Other(format!("Invalid amount in Postgres data: {value}"));
    let value = value.trim();
    let (negative, digits) = match value.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, value),
    };
    let (whole, fraction) = digits.split_once('.').unwrap_or((digits, ""));
    let mut fraction = fraction.to_string();
    if fraction.len() > 2 || !fraction.chars().all(|c| c.is_ascii_digit()) {
        return Err(invalid());
    }
    while fraction.len() < 2 {
        fraction.push('0');
    }
    let cents = whole.parse::<i64>().map_err(|_| invalid())? * 100
        + fraction.parse::<i64>().map_err(|_| invalid())?;
    Ok(if negative { -cents } else { cents })
}

/// Writes the legacy data, keeping the original ids. Refuses to run unless the
/// SQLite database is empty, so it can't create duplicates.
pub fn store(conn: &mut Connection, data: LegacyData) -> AppResult<PostgresImportResult> {
    let existing: i64 = conn.query_row(
        r#"SELECT (SELECT count(*) FROM category) + (SELECT count(*) FROM "transaction")"#,
        [],
        |r| r.get(0),
    )?;
    if existing > 0 {
        return Err(AppError::BadRequest(
            "The import only works into an empty database. Create a new database file and import into that.".into(),
        ));
    }

    let now = now_storage();
    let tx = conn.transaction()?;
    for c in &data.categories {
        tx.execute(
            "INSERT INTO category (id, name, monthly_limit_cents, type, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                c.id,
                c.name,
                decimal_to_cents(&c.monthly_limit)?,
                c.category_type,
                c.created_at.as_deref().unwrap_or(&now),
                c.updated_at.as_deref().unwrap_or(&now),
            ],
        )?;
    }
    for t in &data.transactions {
        tx.execute(
            r#"INSERT INTO "transaction"
               (id, date, amount_cents, description, category_id, is_yearly, created_at, updated_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)"#,
            params![
                t.id,
                t.date,
                decimal_to_cents(&t.amount)?,
                t.description,
                t.category_id,
                t.is_yearly,
                t.created_at.as_deref().unwrap_or(&now),
                t.updated_at.as_deref().unwrap_or(&now),
            ],
        )?;
    }
    tx.commit()?;
    Ok(PostgresImportResult {
        categories: data.categories.len(),
        transactions: data.transactions.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn converts_decimals_exactly() {
        assert_eq!(decimal_to_cents("12.34").unwrap(), 1234);
        assert_eq!(decimal_to_cents("-0.5").unwrap(), -50);
        assert_eq!(decimal_to_cents("100").unwrap(), 10000);
        assert!(decimal_to_cents("1.234").is_err());
    }

    #[test]
    fn stores_with_original_ids_and_refuses_non_empty() {
        let mut conn = open_in_memory().unwrap();
        let data = || LegacyData {
            categories: vec![LegacyCategory {
                id: 7,
                name: "Food".into(),
                monthly_limit: "300.00".into(),
                category_type: "expense".into(),
                created_at: None,
                updated_at: None,
            }],
            transactions: vec![LegacyTransaction {
                id: 42,
                date: "2025-11-03T01:00:00".into(),
                amount: "-12.30".into(),
                description: "Bakery".into(),
                category_id: Some(7),
                is_yearly: false,
                created_at: Some("2025-11-03T09:00:00".into()),
                updated_at: None,
            }],
        };
        let result = store(&mut conn, data()).unwrap();
        assert_eq!((result.categories, result.transactions), (1, 1));
        let t = crate::transactions::get(&conn, 42).unwrap();
        assert_eq!(t.amount, -12.3);
        assert_eq!(t.category.unwrap().id, 7);
        assert!(store(&mut conn, data()).is_err());
    }
}
