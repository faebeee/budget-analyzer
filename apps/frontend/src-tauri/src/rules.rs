//! Category rules: a transaction whose description contains a rule's text gets
//! its category when it is imported.

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::categories;
use crate::dates::now_storage;
use crate::error::{AppError, AppResult};

const MAX_TEXT_CHARS: usize = 100;

const SELECT: &str = "SELECT r.id, r.text, r.category_id, c.name
FROM category_rule r JOIN category c ON c.id = r.category_id";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryRule {
    pub id: i64,
    pub text: String,
    pub category_id: i64,
    pub category_name: String,
    /// Uncategorized transactions that `apply` would give this category.
    pub pending: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryRuleInput {
    pub text: String,
    pub category_id: i64,
}

fn from_row(row: &Row) -> rusqlite::Result<CategoryRule> {
    Ok(CategoryRule {
        id: row.get(0)?,
        text: row.get(1)?,
        category_id: row.get(2)?,
        category_name: row.get(3)?,
        pending: 0,
    })
}

/// Case and the amount of white space make no difference.
fn normalize(text: &str) -> String {
    let words: Vec<_> = text.split_whitespace().collect();
    words.join(" ").to_lowercase()
}

/// The rules, ready to look up many descriptions.
pub struct Matcher {
    /// With their normalized texts, the longest first.
    rules: Vec<(String, CategoryRule)>,
}

impl Matcher {
    pub fn load(conn: &Connection) -> AppResult<Self> {
        let mut stmt = conn.prepare(&format!("{SELECT} ORDER BY r.id"))?;
        let mut rules = stmt
            .query_map([], from_row)?
            .map(|rule| rule.map(|rule| (normalize(&rule.text), rule)))
            .collect::<Result<Vec<_>, _>>()?;
        rules.sort_by_key(|(text, _)| std::cmp::Reverse(text.chars().count()));
        Ok(Self { rules })
    }

    /// If several rules match, the one with the longest text wins: it is the
    /// most specific. Of equally long ones, it is the oldest.
    pub fn find(&self, description: &str) -> Option<&CategoryRule> {
        let description = normalize(description);
        self.rules
            .iter()
            .find(|(text, _)| description.contains(text.as_str()))
            .map(|(_, rule)| rule)
    }
}

/// The ids and descriptions of the transactions without a category.
fn uncategorized(conn: &Connection) -> AppResult<Vec<(i64, String)>> {
    let mut stmt =
        conn.prepare(r#"SELECT id, description FROM "transaction" WHERE category_id IS NULL"#)?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// All rules in order of their text.
pub fn list(conn: &Connection) -> AppResult<Vec<CategoryRule>> {
    let matcher = Matcher::load(conn)?;
    let mut pending = std::collections::HashMap::<i64, usize>::new();
    for (_, description) in uncategorized(conn)? {
        if let Some(rule) = matcher.find(&description) {
            *pending.entry(rule.id).or_default() += 1;
        }
    }
    let mut rules = matcher.rules;
    rules.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(rules
        .into_iter()
        .map(|(_, rule)| CategoryRule {
            pending: pending.get(&rule.id).copied().unwrap_or(0),
            ..rule
        })
        .collect())
}

fn get(conn: &Connection, id: i64) -> AppResult<CategoryRule> {
    conn.query_row(&format!("{SELECT} WHERE r.id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Rule #{id} not found")))
}

/// Returns the text to store. `id` is the rule being changed, if any.
fn validate(conn: &Connection, id: Option<i64>, input: &CategoryRuleInput) -> AppResult<String> {
    let text = input.text.trim();
    if text.is_empty() {
        return Err(AppError::BadRequest("text should not be empty".into()));
    }
    if text.chars().count() > MAX_TEXT_CHARS {
        return Err(AppError::BadRequest(format!(
            "The text can be at most {MAX_TEXT_CHARS} characters long"
        )));
    }
    categories::get(conn, input.category_id)?;
    let taken = Matcher::load(conn)?
        .rules
        .iter()
        .any(|(other, rule)| Some(rule.id) != id && *other == normalize(text));
    if taken {
        return Err(AppError::BadRequest(
            "There is already a rule for this text".into(),
        ));
    }
    Ok(text.to_string())
}

pub fn create(conn: &Connection, input: CategoryRuleInput) -> AppResult<CategoryRule> {
    let text = validate(conn, None, &input)?;
    conn.execute(
        "INSERT INTO category_rule (text, category_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?3)",
        params![text, input.category_id, now_storage()],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: CategoryRuleInput) -> AppResult<CategoryRule> {
    get(conn, id)?;
    let text = validate(conn, Some(id), &input)?;
    conn.execute(
        "UPDATE category_rule SET text = ?1, category_id = ?2, updated_at = ?3 WHERE id = ?4",
        params![text, input.category_id, now_storage(), id],
    )?;
    get(conn, id)
}

pub fn remove(conn: &Connection, id: i64) -> AppResult<CategoryRule> {
    let rule = get(conn, id)?;
    conn.execute("DELETE FROM category_rule WHERE id = ?1", [id])?;
    Ok(rule)
}

/// Applies the rules to the transactions without a category, and returns how
/// many got one. Categories that are already set never change.
pub fn apply(conn: &mut Connection) -> AppResult<usize> {
    let tx = conn.transaction()?;
    let matcher = Matcher::load(&tx)?;
    let now = now_storage();
    let mut changed = 0;
    for (id, description) in uncategorized(&tx)? {
        if let Some(rule) = matcher.find(&description) {
            changed += tx.execute(
                r#"UPDATE "transaction" SET category_id = ?1, updated_at = ?2 WHERE id = ?3"#,
                params![rule.category_id, now, id],
            )?;
        }
    }
    tx.commit()?;
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::transactions;

    fn category(conn: &Connection, name: &str) -> i64 {
        let json = format!(r#"{{"name":"{name}","monthlyLimit":100,"type":"expense"}}"#);
        categories::create(conn, serde_json::from_str(&json).unwrap())
            .unwrap()
            .id
    }

    fn input(text: &str, category_id: i64) -> CategoryRuleInput {
        CategoryRuleInput {
            text: text.into(),
            category_id,
        }
    }

    fn transaction(conn: &Connection, description: &str, category_id: Option<i64>) -> i64 {
        let json = serde_json::json!({
            "date": "2026-02-03", "amount": -5, "description": description,
            "categoryId": category_id,
        });
        transactions::create(conn, serde_json::from_value(json).unwrap())
            .unwrap()
            .id
    }

    #[test]
    fn the_longest_matching_text_wins() {
        let conn = open_in_memory().unwrap();
        let food = category(&conn, "Food");
        let travel = category(&conn, "Travel");
        create(&conn, input("migros", food)).unwrap();
        create(&conn, input(" Migros  Reisen ", travel)).unwrap();
        create(&conn, input("ZÜRICH HB", travel)).unwrap();
        let matcher = Matcher::load(&conn).unwrap();
        let find = |text| matcher.find(text).map(|rule| rule.category_id);
        assert_eq!(find("MIGROS 123 Bern"), Some(food));
        assert_eq!(find("Migros Reisen AG"), Some(travel));
        assert_eq!(find("Kiosk Zürich   HB"), Some(travel));
        assert_eq!(find("Coop"), None);
    }

    #[test]
    fn rejects_empty_and_repeated_texts_and_unknown_categories() {
        let conn = open_in_memory().unwrap();
        let food = category(&conn, "Food");
        let rule = create(&conn, input("Migros", food)).unwrap();
        assert!(create(&conn, input("  ", food)).is_err());
        assert!(create(&conn, input("x".repeat(101).as_str(), food)).is_err());
        assert!(create(&conn, input(" MIGROS", food)).is_err());
        assert!(create(&conn, input("Coop", 99)).is_err());
        // A rule may keep its own text.
        let renamed = update(&conn, rule.id, input("MIGROS", food)).unwrap();
        assert_eq!(renamed.text, "MIGROS");
        remove(&conn, rule.id).unwrap();
        assert!(remove(&conn, rule.id).is_err());
        assert!(list(&conn).unwrap().is_empty());
    }

    #[test]
    fn applies_only_to_transactions_without_a_category() {
        let mut conn = open_in_memory().unwrap();
        let food = category(&conn, "Food");
        let gifts = category(&conn, "Gifts");
        let open = transaction(&conn, "Migros 1", None);
        let set = transaction(&conn, "Migros 2", Some(gifts));
        let other = transaction(&conn, "Coop", None);
        create(&conn, input("Migros", food)).unwrap();
        assert_eq!(list(&conn).unwrap()[0].pending, 1);

        assert_eq!(apply(&mut conn).unwrap(), 1);
        let of = |id| {
            let transaction = transactions::get(&conn, id).unwrap();
            transaction.category.map(|c| c.id)
        };
        assert_eq!(
            (of(open), of(set), of(other)),
            (Some(food), Some(gifts), None)
        );
        assert_eq!(list(&conn).unwrap()[0].pending, 0);
        assert_eq!(apply(&mut conn).unwrap(), 0);
    }

    #[test]
    fn rules_go_with_their_category() {
        let conn = open_in_memory().unwrap();
        let food = category(&conn, "Food");
        create(&conn, input("Migros", food)).unwrap();
        categories::remove(&conn, food).unwrap();
        assert!(list(&conn).unwrap().is_empty());
    }
}
