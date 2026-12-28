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
}
