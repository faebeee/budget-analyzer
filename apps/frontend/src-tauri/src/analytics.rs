//! Monthly and yearly budget analytics. Yearly transactions (`is_yearly`) are
//! amortized evenly over the 12 months of the calendar year they belong to.

use std::collections::HashMap;

use rusqlite::Connection;
use serde::Serialize;

use crate::categories;
use crate::dates::{self, month_index};
use crate::error::AppResult;
use crate::models::CategoryType;
use crate::transactions;

const YEARLY_PRORATION_MONTHS: f64 = 12.0;

fn prorated_monthly_amount(amount: f64) -> f64 {
    amount / YEARLY_PRORATION_MONTHS
}

#[derive(Debug, Default, Serialize)]
pub struct Totals {
    pub income: f64,
    pub expense: f64,
    pub net: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyCategory {
    pub id: i64,
    pub name: String,
    #[serde(rename = "type")]
    pub category_type: CategoryType,
    pub monthly_limit: f64,
    pub spent: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearlyContribution {
    pub id: i64,
    pub description: String,
    pub category_id: Option<i64>,
    pub category_name: Option<String>,
    pub original_amount: f64,
    pub original_date: String,
    pub prorated_amount: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyAnalytics {
    pub month: String,
    pub categories: Vec<MonthlyCategory>,
    pub totals: Totals,
    pub yearly_contributions: Vec<YearlyContribution>,
}

#[derive(Debug, Default, Serialize)]
pub struct YearlyMonth {
    pub month: String,
    pub income: f64,
    pub expense: f64,
    pub net: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearlyCategory {
    pub id: i64,
    pub name: String,
    #[serde(rename = "type")]
    pub category_type: CategoryType,
    pub monthly_limit: f64,
    pub spent_by_month: Vec<f64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearlyAnalytics {
    pub year: String,
    pub months: Vec<YearlyMonth>,
    pub categories: Vec<YearlyCategory>,
    pub totals: Totals,
}

/// Adds `amount` to the totals. Uncategorized amounts only affect `net`.
fn apply(totals: &mut Totals, amount: f64, categorized: bool) {
    totals.net += amount;
    if !categorized {
        return;
    }
    if amount >= 0.0 {
        totals.income += amount;
    } else {
        totals.expense += amount.abs();
    }
}

pub fn monthly(conn: &Connection, month: Option<String>) -> AppResult<MonthlyAnalytics> {
    let month = month.unwrap_or_else(dates::current_month);
    let (start, end) = dates::month_bounds(&month)?;
    let year = month.split('-').next().unwrap_or_default().to_string();
    let (year_start, year_end) = dates::year_bounds(&year)?;

    let categories = categories::list_by_name(conn)?;
    let regular = transactions::list_between(conn, &start, &end, Some(false))?;
    let yearly = transactions::list_between(conn, &year_start, &year_end, Some(true))?;

    let mut totals = Totals::default();
    let mut spent: HashMap<i64, f64> = HashMap::new();
    let mut add = |amount: f64, category_id: Option<i64>| {
        apply(&mut totals, amount, category_id.is_some());
        if let Some(id) = category_id {
            *spent.entry(id).or_default() += amount;
        }
    };

    for t in &regular {
        add(t.amount, t.category.as_ref().map(|c| c.id));
    }

    let mut yearly_contributions = Vec::with_capacity(yearly.len());
    // `list_between` returns newest first; list contributions oldest first.
    for t in yearly.iter().rev() {
        let prorated = prorated_monthly_amount(t.amount);
        add(prorated, t.category.as_ref().map(|c| c.id));
        yearly_contributions.push(YearlyContribution {
            id: t.id,
            description: t.description.clone(),
            category_id: t.category.as_ref().map(|c| c.id),
            category_name: t.category.as_ref().map(|c| c.name.clone()),
            original_amount: t.amount,
            original_date: t.date.clone(),
            prorated_amount: prorated,
        });
    }

    let categories = categories
        .into_iter()
        .map(|c| MonthlyCategory {
            spent: spent.get(&c.id).copied().unwrap_or(0.0).abs(),
            id: c.id,
            name: c.name,
            category_type: c.category_type,
            monthly_limit: c.monthly_limit,
        })
        .collect();

    Ok(MonthlyAnalytics {
        month,
        categories,
        totals,
        yearly_contributions,
    })
}

pub fn yearly(conn: &Connection, year: Option<String>) -> AppResult<YearlyAnalytics> {
    let year = year.unwrap_or_else(dates::current_year);
    let (start, end) = dates::year_bounds(&year)?;

    let categories = categories::list_by_name(conn)?;
    let regular = transactions::list_between(conn, &start, &end, Some(false))?;
    let yearly = transactions::list_between(conn, &start, &end, Some(true))?;

    let mut months: Vec<YearlyMonth> = (1..=12)
        .map(|m| YearlyMonth {
            month: format!("{year}-{m:02}"),
            ..Default::default()
        })
        .collect();
    let mut totals = Totals::default();
    let mut spent: HashMap<i64, [f64; 12]> = HashMap::new();

    let mut add = |amount: f64, index: usize, category_id: Option<i64>| {
        let entry = &mut months[index];
        entry.net += amount;
        apply(&mut totals, amount, category_id.is_some());
        let Some(id) = category_id else { return };
        if amount >= 0.0 {
            entry.income += amount;
        } else {
            entry.expense += amount.abs();
        }
        spent.entry(id).or_insert([0.0; 12])[index] += amount;
    };

    for t in &regular {
        add(
            t.amount,
            month_index(&t.date),
            t.category.as_ref().map(|c| c.id),
        );
    }
    for t in &yearly {
        let prorated = prorated_monthly_amount(t.amount);
        for index in 0..12 {
            add(prorated, index, t.category.as_ref().map(|c| c.id));
        }
    }

    let categories = categories
        .into_iter()
        .map(|c| YearlyCategory {
            spent_by_month: spent
                .get(&c.id)
                .copied()
                .unwrap_or([0.0; 12])
                .iter()
                .map(|v| v.abs())
                .collect(),
            id: c.id,
            name: c.name,
            category_type: c.category_type,
            monthly_limit: c.monthly_limit,
        })
        .collect();

    Ok(YearlyAnalytics {
        year,
        months,
        categories,
        totals,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::models::{CreateCategoryInput, CreateTransactionInput};

    #[test]
    fn monthly_and_yearly_totals_with_proration() {
        let conn = open_in_memory().unwrap();
        let food = categories::create(
            &conn,
            CreateCategoryInput {
                name: "Food".into(),
                monthly_limit: 300.0,
                category_type: CategoryType::Expense,
                description: String::new(),
            },
        )
        .unwrap()
        .id;
        let salary = categories::create(
            &conn,
            CreateCategoryInput {
                name: "Salary".into(),
                monthly_limit: 5000.0,
                category_type: CategoryType::Income,
                description: String::new(),
            },
        )
        .unwrap()
        .id;
        let mk = |date: &str, amount: f64, category_id: Option<i64>, is_yearly: bool| {
            transactions::create(
                &conn,
                CreateTransactionInput {
                    date: date.into(),
                    amount,
                    description: "x".into(),
                    category_id,
                    is_yearly: Some(is_yearly),
                },
            )
            .unwrap();
        };
        mk("2026-03-05", -100.0, Some(food), false);
        mk("2026-03-25", 5000.0, Some(salary), false);
        mk("2026-03-26", -40.0, None, false);
        mk("2026-01-10", -1200.0, Some(food), true);
        mk("2026-04-01", -999.0, Some(food), false);

        let m = monthly(&conn, Some("2026-03".into())).unwrap();
        assert_eq!(m.totals.income, 5000.0);
        assert_eq!(m.totals.expense, 200.0);
        assert_eq!(m.totals.net, 5000.0 - 100.0 - 40.0 - 100.0);
        let food_row = m.categories.iter().find(|c| c.id == food).unwrap();
        assert_eq!(food_row.spent, 200.0);
        assert_eq!(m.yearly_contributions.len(), 1);
        assert_eq!(m.yearly_contributions[0].prorated_amount, -100.0);

        let y = yearly(&conn, Some("2026".into())).unwrap();
        assert_eq!(y.months.len(), 12);
        assert_eq!(y.months[2].expense, 200.0);
        assert_eq!(y.months[0].expense, 100.0);
        assert_eq!(y.months[3].expense, 1099.0);
        let food_row = y.categories.iter().find(|c| c.id == food).unwrap();
        assert_eq!(food_row.spent_by_month[2], 200.0);
        assert_eq!(y.totals.expense, 100.0 + 1200.0 + 999.0);
        // Categories are ordered by name.
        assert_eq!(y.categories[0].name, "Food");
    }

    fn category(conn: &Connection, name: &str) -> i64 {
        let input = CreateCategoryInput {
            name: name.into(),
            monthly_limit: 100.0,
            category_type: CategoryType::Expense,
            description: String::new(),
        };
        categories::create(conn, input).unwrap().id
    }

    fn add(conn: &Connection, date: &str, amount: f64, category_id: Option<i64>, yearly: bool) {
        let input = CreateTransactionInput {
            date: date.into(),
            amount,
            description: "x".into(),
            category_id,
            is_yearly: Some(yearly),
        };
        transactions::create(conn, input).unwrap();
    }

    fn month(conn: &Connection, month: &str) -> MonthlyAnalytics {
        monthly(conn, Some(month.into())).unwrap()
    }

    #[test]
    fn an_empty_month_lists_every_category_at_zero() {
        let conn = open_in_memory().unwrap();
        category(&conn, "Food");
        let m = month(&conn, "2026-03");
        assert_eq!(m.categories.len(), 1);
        assert_eq!(m.categories[0].spent, 0.0);
        assert_eq!((m.totals.income, m.totals.expense), (0.0, 0.0));
        let y = yearly(&conn, Some("2026".into())).unwrap();
        assert_eq!(y.categories[0].spent_by_month, [0.0; 12]);
    }

    #[test]
    fn months_include_their_first_and_last_day_only() {
        let conn = open_in_memory().unwrap();
        let food = Some(category(&conn, "Food"));
        add(&conn, "2026-11-30", -1.0, food, false);
        add(&conn, "2026-12-01", -10.0, food, false);
        add(&conn, "2026-12-31T23:59:59", -20.0, food, false);
        add(&conn, "2027-01-01", -100.0, food, false);
        assert_eq!(month(&conn, "2026-12").totals.expense, 30.0);
        let y = yearly(&conn, Some("2026".into())).unwrap();
        assert_eq!((y.months[10].expense, y.months[11].expense), (1.0, 30.0));
        assert_eq!(y.totals.expense, 31.0);
    }

    #[test]
    fn a_refund_lowers_what_was_spent_in_its_category() {
        let conn = open_in_memory().unwrap();
        let food = Some(category(&conn, "Food"));
        add(&conn, "2026-03-01", -80.0, food, false);
        add(&conn, "2026-03-02", 30.0, food, false);
        let m = month(&conn, "2026-03");
        assert_eq!(m.categories[0].spent, 50.0);
        assert_eq!(m.totals.net, -50.0);
    }

    #[test]
    fn uncategorized_amounts_only_count_toward_the_net() {
        let conn = open_in_memory().unwrap();
        add(&conn, "2026-03-01", -40.0, None, false);
        let m = month(&conn, "2026-03");
        assert_eq!((m.totals.expense, m.totals.net), (0.0, -40.0));
        let y = yearly(&conn, Some("2026".into())).unwrap();
        assert_eq!((y.months[2].expense, y.months[2].net), (0.0, -40.0));
    }

    #[test]
    fn yearly_payments_spread_over_their_calendar_year_only() {
        let conn = open_in_memory().unwrap();
        let food = Some(category(&conn, "Insurance"));
        add(&conn, "2026-06-15", -1200.0, food, true);
        // Also in the months before it was paid, but not in the next year.
        for name in ["2026-01", "2026-06", "2026-12"] {
            assert_eq!(month(&conn, name).totals.expense, 100.0, "{name}");
        }
        assert_eq!(month(&conn, "2027-01").totals.expense, 0.0);
        assert!(month(&conn, "2027-01").yearly_contributions.is_empty());
    }

    #[test]
    fn invalid_periods_are_rejected() {
        let conn = open_in_memory().unwrap();
        for value in ["2026-13", "2026", "x"] {
            assert!(monthly(&conn, Some(value.into())).is_err(), "{value}");
        }
        assert!(yearly(&conn, Some("x".into())).is_err());
    }
}
