//! Savings goals: an amount to reach by a date, optionally tracked through a
//! category whose transactions count as money put toward it.
//!
//! The backend stores goals and sums each goal's contributions per month;
//! the plan, pace and projection are worked out in the frontend
//! (`src/lib/goals.ts`) so the form can preview them while typing.

use chrono::NaiveDate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

use crate::categories;
use crate::dates::now_storage;
use crate::error::{AppError, AppResult};
use crate::models::{from_cents, to_cents, Category};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthAmount {
    /// `YYYY-MM`.
    pub month: String,
    pub amount: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: i64,
    pub name: String,
    pub target: f64,
    /// Saved before the goal started, outside the tracked transactions.
    pub starting_amount: f64,
    pub category: Option<Category>,
    /// `YYYY-MM-DD`.
    pub start_date: String,
    /// `YYYY-MM-DD`.
    pub target_date: String,
    /// When it was marked as reached by hand.
    pub achieved_at: Option<String>,
    /// Money put toward the goal per month since the start date (months
    /// without any are left out), from the category's transactions: money
    /// out of an expense category, money in to an income category.
    pub contributions: Vec<MonthAmount>,
    /// The category's first transaction before the start date, if any, so
    /// the goal can offer to count from there.
    pub earlier_transaction_date: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateGoalInput {
    pub name: String,
    pub target: f64,
    #[serde(default)]
    pub starting_amount: f64,
    #[serde(default)]
    pub category_id: Option<i64>,
    pub start_date: String,
    pub target_date: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGoalInput {
    pub name: Option<String>,
    pub target: Option<f64>,
    pub starting_amount: Option<f64>,
    #[serde(default, deserialize_with = "crate::models::double_option")]
    pub category_id: Option<Option<i64>>,
    pub start_date: Option<String>,
    pub target_date: Option<String>,
    /// Marks the goal as reached (now) or not.
    pub achieved: Option<bool>,
}

const COLUMNS: &str = "g.id, g.name, g.target_cents, g.starting_cents, g.start_date, \
     g.target_date, g.achieved_at, g.created_at, g.updated_at";

fn select(filter: &str) -> String {
    let category_columns = categories::COLUMNS
        .split(", ")
        .map(|column| format!("c.{column}"))
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "SELECT {COLUMNS}, g.category_id, {category_columns}
         FROM goal g LEFT JOIN category c ON c.id = g.category_id
         {filter}"
    )
}

/// The goal's own columns; contributions are filled in afterwards.
fn from_row(row: &Row) -> rusqlite::Result<Goal> {
    let category_id: Option<i64> = row.get(9)?;
    let category = match category_id {
        Some(_) => Some(categories::from_row(row, 10)?),
        None => None,
    };
    Ok(Goal {
        id: row.get(0)?,
        name: row.get(1)?,
        target: from_cents(row.get(2)?),
        starting_amount: from_cents(row.get(3)?),
        category,
        start_date: row.get(4)?,
        target_date: row.get(5)?,
        achieved_at: row.get(6)?,
        contributions: Vec::new(),
        earlier_transaction_date: None,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

/// Fills in the contributions from the goal's category.
fn with_progress(conn: &Connection, mut goal: Goal) -> AppResult<Goal> {
    let Some(category) = &goal.category else {
        return Ok(goal);
    };
    // Expense categories hold money moved out to savings (negative
    // amounts); income categories hold money coming in.
    let sign = match category.category_type {
        crate::models::CategoryType::Income => 1,
        crate::models::CategoryType::Expense => -1,
    };
    let mut stmt = conn.prepare(
        r#"SELECT substr(date, 1, 7) AS month, sum(amount_cents)
           FROM "transaction"
           WHERE category_id = ?1 AND date >= ?2
           GROUP BY month
           ORDER BY month"#,
    )?;
    goal.contributions = stmt
        .query_map(params![category.id, goal.start_date], |r| {
            Ok(MonthAmount {
                month: r.get(0)?,
                amount: from_cents(sign * r.get::<_, i64>(1)?),
            })
        })?
        .collect::<Result<_, _>>()?;
    goal.earlier_transaction_date = conn
        .query_row(
            r#"SELECT substr(min(date), 1, 10) FROM "transaction"
               WHERE category_id = ?1 AND date < ?2"#,
            params![category.id, goal.start_date],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    Ok(goal)
}

fn validate_name(name: &str) -> AppResult<String> {
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("name should not be empty".into()));
    }
    Ok(name.to_string())
}

fn validate_amount(value: f64, field: &str, allow_zero: bool) -> AppResult<f64> {
    if !value.is_finite() || value < 0.0 || (!allow_zero && value == 0.0) {
        let rule = if allow_zero {
            "zero or more"
        } else {
            "more than zero"
        };
        return Err(AppError::BadRequest(format!("{field} must be {rule}")));
    }
    Ok(value)
}

fn validate_date(value: &str, field: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(value.trim(), "%Y-%m-%d")
        .map_err(|_| AppError::BadRequest(format!("{field} must be a date (YYYY-MM-DD)")))
}

fn validate_dates(start: &str, target: &str) -> AppResult<(String, String)> {
    let start = validate_date(start, "startDate")?;
    let target = validate_date(target, "targetDate")?;
    if target <= start {
        return Err(AppError::BadRequest(
            "The target date must be after the start date".into(),
        ));
    }
    Ok((start.to_string(), target.to_string()))
}

fn validate_category(conn: &Connection, id: Option<i64>) -> AppResult<Option<i64>> {
    if let Some(id) = id {
        categories::get(conn, id)?;
    }
    Ok(id)
}

/// Every goal: open ones by target date, then the ones marked as reached.
pub fn list(conn: &Connection) -> AppResult<Vec<Goal>> {
    let mut stmt = conn.prepare(&select(
        "ORDER BY g.achieved_at IS NOT NULL, g.target_date, g.id",
    ))?;
    let goals = stmt
        .query_map([], from_row)?
        .collect::<Result<Vec<_>, _>>()?;
    goals
        .into_iter()
        .map(|goal| with_progress(conn, goal))
        .collect()
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Goal> {
    let goal = conn
        .query_row(&select("WHERE g.id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Goal #{id} not found")))?;
    with_progress(conn, goal)
}

pub fn create(conn: &Connection, input: CreateGoalInput) -> AppResult<Goal> {
    let name = validate_name(&input.name)?;
    let target = validate_amount(input.target, "target", false)?;
    let starting = validate_amount(input.starting_amount, "startingAmount", true)?;
    let (start_date, target_date) = validate_dates(&input.start_date, &input.target_date)?;
    let category_id = validate_category(conn, input.category_id)?;
    let now = now_storage();
    conn.execute(
        "INSERT INTO goal (name, target_cents, starting_cents, category_id, start_date,
                           target_date, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![
            name,
            to_cents(target),
            to_cents(starting),
            category_id,
            start_date,
            target_date,
            now
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: UpdateGoalInput) -> AppResult<Goal> {
    let goal = get(conn, id)?;
    let name = match input.name {
        Some(name) => validate_name(&name)?,
        None => goal.name,
    };
    let target = validate_amount(input.target.unwrap_or(goal.target), "target", false)?;
    let starting = validate_amount(
        input.starting_amount.unwrap_or(goal.starting_amount),
        "startingAmount",
        true,
    )?;
    let (start_date, target_date) = validate_dates(
        input.start_date.as_deref().unwrap_or(&goal.start_date),
        input.target_date.as_deref().unwrap_or(&goal.target_date),
    )?;
    let category_id = match input.category_id {
        Some(id) => validate_category(conn, id)?,
        None => goal.category.map(|c| c.id),
    };
    let achieved_at = match input.achieved {
        Some(true) => goal.achieved_at.or_else(|| Some(now_storage())),
        Some(false) => None,
        None => goal.achieved_at,
    };
    conn.execute(
        "UPDATE goal SET name = ?1, target_cents = ?2, starting_cents = ?3, category_id = ?4,
                         start_date = ?5, target_date = ?6, achieved_at = ?7, updated_at = ?8
         WHERE id = ?9",
        params![
            name,
            to_cents(target),
            to_cents(starting),
            category_id,
            start_date,
            target_date,
            achieved_at,
            now_storage(),
            id
        ],
    )?;
    get(conn, id)
}

pub fn remove(conn: &Connection, id: i64) -> AppResult<Goal> {
    let goal = get(conn, id)?;
    conn.execute("DELETE FROM goal WHERE id = ?1", [id])?;
    Ok(goal)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::models::{CategoryType, CreateCategoryInput};

    fn category(conn: &Connection, name: &str, category_type: CategoryType) -> i64 {
        categories::create(
            conn,
            CreateCategoryInput {
                name: name.into(),
                monthly_limit: 0.0,
                category_type,
                description: String::new(),
            },
        )
        .unwrap()
        .id
    }

    fn transaction(conn: &Connection, date: &str, cents: i64, category_id: i64) {
        conn.execute(
            r#"INSERT INTO "transaction"
                   (date, amount_cents, description, category_id, is_yearly, created_at, updated_at)
               VALUES (?1, ?2, 'x', ?3, 0, ?1, ?1)"#,
            params![format!("{date}T00:00:00"), cents, category_id],
        )
        .unwrap();
    }

    fn input(category_id: Option<i64>) -> CreateGoalInput {
        CreateGoalInput {
            name: " New car ".into(),
            target: 20_000.0,
            starting_amount: 2_000.0,
            category_id,
            start_date: "2026-03-15".into(),
            target_date: "2028-03-15".into(),
        }
    }

    #[test]
    fn sums_contributions_per_month_from_the_start_date() {
        let conn = db::open_in_memory().unwrap();
        let savings = category(&conn, "Savings", CategoryType::Expense);
        transaction(&conn, "2026-01-20", -10_000, savings);
        transaction(&conn, "2026-03-14", -5_000, savings);
        transaction(&conn, "2026-03-15", -75_000, savings);
        transaction(&conn, "2026-04-25", -75_000, savings);
        // Taken back out.
        transaction(&conn, "2026-04-28", 20_000, savings);
        transaction(&conn, "2026-06-25", -80_000, savings);

        let goal = create(&conn, input(Some(savings))).unwrap();
        assert_eq!(goal.name, "New car");
        let months: Vec<(&str, f64)> = goal
            .contributions
            .iter()
            .map(|c| (c.month.as_str(), c.amount))
            .collect();
        assert_eq!(
            months,
            [("2026-03", 750.0), ("2026-04", 550.0), ("2026-06", 800.0)]
        );
        assert_eq!(goal.earlier_transaction_date.as_deref(), Some("2026-01-20"));
    }

    #[test]
    fn income_categories_count_money_in() {
        let conn = db::open_in_memory().unwrap();
        let side = category(&conn, "Side income", CategoryType::Income);
        transaction(&conn, "2026-05-02", 30_000, side);
        let goal = create(&conn, input(Some(side))).unwrap();
        assert_eq!(goal.contributions[0].amount, 300.0);
        assert_eq!(goal.earlier_transaction_date, None);
    }

    #[test]
    fn deleting_the_category_keeps_the_goal() {
        let conn = db::open_in_memory().unwrap();
        let savings = category(&conn, "Savings", CategoryType::Expense);
        transaction(&conn, "2026-04-25", -75_000, savings);
        let goal = create(&conn, input(Some(savings))).unwrap();
        categories::remove(&conn, savings).unwrap();
        let goal = get(&conn, goal.id).unwrap();
        assert!(goal.category.is_none());
        assert!(goal.contributions.is_empty());
    }

    #[test]
    fn updates_and_marks_as_reached() {
        let conn = db::open_in_memory().unwrap();
        let savings = category(&conn, "Savings", CategoryType::Expense);
        let goal = create(&conn, input(Some(savings))).unwrap();

        let unlinked: UpdateGoalInput =
            serde_json::from_str(r#"{"categoryId":null,"achieved":true}"#).unwrap();
        let goal = update(&conn, goal.id, unlinked).unwrap();
        assert!(goal.category.is_none());
        assert!(goal.achieved_at.is_some());

        let reopened: UpdateGoalInput =
            serde_json::from_str(r#"{"achieved":false,"target":25000}"#).unwrap();
        let goal = update(&conn, goal.id, reopened).unwrap();
        assert!(goal.achieved_at.is_none());
        assert_eq!(goal.target, 25_000.0);
        assert_eq!(goal.starting_amount, 2_000.0);
    }

    #[test]
    fn rejects_invalid_input() {
        let conn = db::open_in_memory().unwrap();
        let bad = |change: fn(&mut CreateGoalInput)| {
            let mut value = input(None);
            change(&mut value);
            assert!(matches!(create(&conn, value), Err(AppError::BadRequest(_))));
        };
        bad(|i| i.name = "  ".into());
        bad(|i| i.target = 0.0);
        bad(|i| i.starting_amount = -1.0);
        bad(|i| i.target_date = i.start_date.clone());
        bad(|i| i.start_date = "15.03.2026".into());
        assert!(matches!(
            create(&conn, input(Some(99))),
            Err(AppError::NotFound(_))
        ));
    }

    #[test]
    fn lists_open_goals_by_deadline_then_reached_ones() {
        let conn = db::open_in_memory().unwrap();
        let later = create(&conn, input(None)).unwrap();
        let mut sooner = input(None);
        sooner.target_date = "2027-01-01".into();
        let sooner = create(&conn, sooner).unwrap();
        let mut done = input(None);
        done.target_date = "2026-06-01".into();
        let done = create(&conn, done).unwrap();
        update(
            &conn,
            done.id,
            UpdateGoalInput {
                achieved: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        let ids: Vec<i64> = list(&conn).unwrap().iter().map(|g| g.id).collect();
        assert_eq!(ids, [sooner.id, later.id, done.id]);
    }
}
