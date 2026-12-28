//! User preferences stored inside the database file, so they travel with it
//! to other devices.

use std::collections::BTreeSet;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const CURRENCY: &str = "currency";
/// JSON array of recurring-payment keys marked "not a subscription".
const IGNORED_RECURRING: &str = "ignored_recurring";
const MAX_CURRENCY_CHARS: usize = 10;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Label shown next to amounts, e.g. "CHF" or "€". Empty = none.
    pub currency: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettingsInput {
    pub currency: Option<String>,
}

fn read(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM setting WHERE key = ?1", [key], |r| {
            r.get(0)
        })
        .optional()?)
}

fn write(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO setting (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn get(conn: &Connection) -> AppResult<Settings> {
    Ok(Settings {
        currency: read(conn, CURRENCY)?.unwrap_or_default(),
    })
}

/// Recurring-payment keys the user marked as "not a subscription". Stored in
/// the database, so the choice travels with the file.
pub fn ignored_recurring(conn: &Connection) -> AppResult<BTreeSet<String>> {
    Ok(read(conn, IGNORED_RECURRING)?
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default())
}

pub fn set_recurring_ignored(conn: &Connection, key: &str, ignored: bool) -> AppResult<()> {
    let mut keys = ignored_recurring(conn)?;
    if ignored {
        keys.insert(key.to_string());
    } else {
        keys.remove(key);
    }
    let json = serde_json::to_string(&keys).map_err(|e| AppError::Other(e.to_string()))?;
    write(conn, IGNORED_RECURRING, &json)
}

pub fn update(conn: &Connection, input: UpdateSettingsInput) -> AppResult<Settings> {
    if let Some(currency) = input.currency {
        let currency = currency.trim();
        if currency.chars().count() > MAX_CURRENCY_CHARS {
            return Err(AppError::BadRequest(format!(
                "The currency can be at most {MAX_CURRENCY_CHARS} characters long"
            )));
        }
        write(conn, CURRENCY, currency)?;
    }
    get(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn defaults_updates_and_clears_currency() {
        let conn = open_in_memory().unwrap();
        assert_eq!(get(&conn).unwrap().currency, "");

        let s = update(
            &conn,
            UpdateSettingsInput {
                currency: Some(" CHF ".into()),
            },
        )
        .unwrap();
        assert_eq!(s.currency, "CHF");

        // Missing field leaves the value alone.
        assert_eq!(
            update(&conn, UpdateSettingsInput::default())
                .unwrap()
                .currency,
            "CHF"
        );

        let s = update(
            &conn,
            UpdateSettingsInput {
                currency: Some(String::new()),
            },
        )
        .unwrap();
        assert_eq!(s.currency, "");

        assert!(update(
            &conn,
            UpdateSettingsInput {
                currency: Some("x".repeat(11))
            }
        )
        .is_err());
    }

    #[test]
    fn the_currency_length_counts_characters_not_bytes() {
        let conn = open_in_memory().unwrap();
        let input = UpdateSettingsInput {
            currency: Some("€".repeat(MAX_CURRENCY_CHARS)),
        };
        assert!(update(&conn, input).is_ok());
    }

    #[test]
    fn ignored_payments_can_be_set_and_undone() {
        let conn = open_in_memory().unwrap();
        let ignored = || Vec::from_iter(ignored_recurring(&conn).unwrap());
        assert!(ignored().is_empty());
        set_recurring_ignored(&conn, "netflix", true).unwrap();
        set_recurring_ignored(&conn, "netflix", true).unwrap();
        set_recurring_ignored(&conn, "gym", true).unwrap();
        assert_eq!(ignored(), ["gym", "netflix"]);
        set_recurring_ignored(&conn, "netflix", false).unwrap();
        assert_eq!(ignored(), ["gym"]);

        write(&conn, IGNORED_RECURRING, "not json").unwrap();
        assert!(ignored().is_empty());
    }
}
