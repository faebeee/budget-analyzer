//! Insights for one month: day-by-day spending (for the pace chart and the
//! calendar), recurring payments found in the transaction history, categories
//! spending faster than usual, and charges that look like duplicates.
//!
//! "Spending" here follows the analytics rules: only categorized transactions
//! count, and money out is a negative amount. Yearly transactions are left out
//! of the daily figures because analytics spreads them over the whole year.

use std::collections::HashMap;

use chrono::{Datelike, Days, Local, Months, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;

use crate::dates;
use crate::error::{AppError, AppResult};
use crate::models::{to_cents, CategoryType, Transaction};
use crate::transactions;

/// How far back the history is searched for recurring payments.
const RECURRING_LOOKBACK_DAYS: u64 = 400;
/// Months compared with the selected one to find spending spikes.
const SPIKE_BASELINE_MONTHS: u32 = 3;
/// A category is "spiking" once it is this much above its usual pace…
const SPIKE_MIN_RATIO: f64 = 1.25;
/// …and at least this many currency units above it.
const SPIKE_MIN_DIFFERENCE: f64 = 10.0;
/// Share of a payment's occurrences that must be close to its typical amount.
const RECURRING_STABLE_SHARE: f64 = 0.75;
/// How far an amount may stray from the typical amount and still count.
const RECURRING_AMOUNT_TOLERANCE: f64 = 0.3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Cadence {
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Debug, Default, Clone, Serialize)]
pub struct DaySpend {
    pub expense: f64,
    pub income: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecurringPayment {
    /// Normalized description that groups the occurrences.
    pub key: String,
    /// Description of the latest occurrence, as imported.
    pub description: String,
    pub category_id: Option<i64>,
    pub category_name: Option<String>,
    pub cadence: Cadence,
    pub occurrences: usize,
    pub last_date: String,
    /// Expected date of the next charge (`YYYY-MM-DD`).
    pub next_date: String,
    /// Latest amount, as a positive number.
    pub last_amount: f64,
    /// The amount charged before the latest price change, if it ever changed.
    pub previous_amount: Option<f64>,
    pub yearly_cost: f64,
    /// The next charge is well past due: the payment may have stopped.
    pub overdue: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpendingSpike {
    pub category_id: i64,
    pub category_name: String,
    /// Spent in the selected month up to the reference day.
    pub spent: f64,
    /// Average spent by the same day in the previous months.
    pub baseline: f64,
    /// Average spent in a whole month over the previous months.
    pub monthly_average: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateCharge {
    pub description: String,
    pub date: String,
    /// The charged amount, as a positive number.
    pub amount: f64,
    pub transaction_ids: Vec<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthInsights {
    pub month: String,
    pub previous_month: String,
    pub days_in_month: u32,
    /// The last day with data: today in the current month, the month's last
    /// day in a past month, and 0 for a month that has not started.
    pub reference_day: u32,
    /// Spending per day of the selected month (index 0 is the 1st).
    pub daily: Vec<DaySpend>,
    /// Expense per day of the previous month.
    pub previous_daily: Vec<f64>,
    pub recurring: Vec<RecurringPayment>,
    pub spikes: Vec<SpendingSpike>,
    pub duplicates: Vec<DuplicateCharge>,
}

fn invalid_month(month: &str) -> AppError {
    AppError::BadRequest(format!("Invalid month: {month}"))
}

fn first_of(month: &str) -> AppResult<NaiveDate> {
    let (year, mon) = month.split_once('-').ok_or_else(|| invalid_month(month))?;
    let year: i32 = year.parse().map_err(|_| invalid_month(month))?;
    let mon: u32 = mon.parse().map_err(|_| invalid_month(month))?;
    NaiveDate::from_ymd_opt(year, mon, 1).ok_or_else(|| invalid_month(month))
}

fn month_key(date: NaiveDate) -> String {
    date.format("%Y-%m").to_string()
}

fn days_in(first: NaiveDate) -> u32 {
    let next = first + Months::new(1);
    (next - first).num_days() as u32
}

fn date_of(t: &Transaction) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(t.date.get(..10)?, "%Y-%m-%d").ok()
}

/// Money out of a categorized expense, as a positive number.
fn spending(t: &Transaction) -> Option<f64> {
    (t.category.is_some() && t.amount < 0.0).then(|| t.amount.abs())
}

/// Groups descriptions that differ only in reference numbers, dates or case:
/// "NETFLIX.COM 4412" and "Netflix.com 9921" both become "netflix com".
pub fn normalize_description(description: &str) -> String {
    description
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphabetic() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .filter(|word| word.chars().count() > 1)
        .collect::<Vec<_>>()
        .join(" ")
}

fn median(values: &mut [f64]) -> f64 {
    values.sort_by(|a, b| a.total_cmp(b));
    let mid = values.len() / 2;
    if values.len().is_multiple_of(2) {
        (values[mid - 1] + values[mid]) / 2.0
    } else {
        values[mid]
    }
}

/// Transactions between two dates (inclusive), newest first.
fn between(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<Vec<Transaction>> {
    let start = dates::to_storage(from.and_hms_opt(0, 0, 0).expect("midnight is valid"));
    let end = dates::to_storage(
        (to + Days::new(1))
            .and_hms_opt(0, 0, 0)
            .expect("midnight is valid"),
    );
    transactions::list_between(conn, &start, &end, None)
}

fn daily_spend(list: &[Transaction], first: NaiveDate) -> Vec<DaySpend> {
    let mut days = vec![DaySpend::default(); days_in(first) as usize];
    for t in list.iter().filter(|t| !t.is_yearly && t.category.is_some()) {
        let Some(date) = date_of(t) else { continue };
        if date.year() != first.year() || date.month() != first.month() {
            continue;
        }
        let day = &mut days[date.day0() as usize];
        if t.amount < 0.0 {
            day.expense += t.amount.abs();
        } else {
            day.income += t.amount;
        }
    }
    days
}

fn detect_recurring(list: &[Transaction], reference: NaiveDate) -> Vec<RecurringPayment> {
    let mut groups: HashMap<String, Vec<&Transaction>> = HashMap::new();
    for t in list.iter().filter(|t| t.amount < 0.0) {
        let key = normalize_description(&t.description);
        if !key.is_empty() {
            groups.entry(key).or_default().push(t);
        }
    }

    let mut found = Vec::new();
    for (key, mut items) in groups {
        items.sort_by(|a, b| a.date.cmp(&b.date));
        let dated: Vec<(NaiveDate, &Transaction)> = items
            .iter()
            .filter_map(|t| date_of(t).map(|d| (d, *t)))
            .collect();
        let Some(&(last_date, last)) = dated.last() else {
            continue;
        };

        let cadence = if dated.len() == 1 {
            // A single charge only counts when it is marked as yearly.
            if !last.is_yearly {
                continue;
            }
            Cadence::Yearly
        } else {
            let mut gaps: Vec<f64> = dated
                .windows(2)
                .map(|w| (w[1].0 - w[0].0).num_days() as f64)
                .collect();
            let gap = median(&mut gaps);
            match gap {
                g if (5.0..=9.0).contains(&g) && dated.len() >= 4 => Cadence::Weekly,
                g if (26.0..=35.0).contains(&g) && dated.len() >= 3 => Cadence::Monthly,
                g if (350.0..=380.0).contains(&g) => Cadence::Yearly,
                _ => continue,
            }
        };

        let mut amounts: Vec<f64> = dated.iter().map(|(_, t)| t.amount.abs()).collect();
        let typical = median(&mut amounts.clone());
        let stable = amounts
            .iter()
            .filter(|a| (*a - typical).abs() <= typical * RECURRING_AMOUNT_TOLERANCE)
            .count();
        if (stable as f64) < amounts.len() as f64 * RECURRING_STABLE_SHARE {
            continue;
        }

        let (next, grace) = match cadence {
            Cadence::Weekly => (last_date + Days::new(7), 4),
            Cadence::Monthly => (last_date + Months::new(1), 10),
            Cadence::Yearly => (last_date + Months::new(12), 30),
        };
        let last_amount = amounts.pop().unwrap_or_default();
        // The amount before the latest price change, if the price ever changed.
        let previous_amount = amounts
            .iter()
            .rev()
            .find(|a| to_cents(**a) != to_cents(last_amount))
            .copied();
        let yearly_cost = match cadence {
            Cadence::Weekly => last_amount * 52.0,
            Cadence::Monthly => last_amount * 12.0,
            Cadence::Yearly => last_amount,
        };

        found.push(RecurringPayment {
            key,
            description: last.description.clone(),
            category_id: last.category.as_ref().map(|c| c.id),
            category_name: last.category.as_ref().map(|c| c.name.clone()),
            cadence,
            occurrences: dated.len(),
            last_date: last_date.format("%Y-%m-%d").to_string(),
            next_date: next.format("%Y-%m-%d").to_string(),
            last_amount,
            previous_amount,
            yearly_cost: (yearly_cost * 100.0).round() / 100.0,
            overdue: reference > next + Days::new(grace),
        });
    }

    found.sort_by(|a, b| b.yearly_cost.total_cmp(&a.yearly_cost));
    found
}

/// Expense categories spending faster than in the previous months, compared
/// day for day: by the 16th, against what was spent by the 16th before.
fn detect_spikes(
    list: &[Transaction],
    first: NaiveDate,
    reference_day: u32,
) -> Vec<SpendingSpike> {
    if reference_day == 0 {
        return Vec::new();
    }
    struct Sums {
        name: String,
        spent: f64,
        by_day: f64,
        whole: f64,
    }
    let mut sums: HashMap<i64, Sums> = HashMap::new();
    let baseline_start = first - Months::new(SPIKE_BASELINE_MONTHS);
    let mut baseline_months = std::collections::BTreeSet::new();

    for t in list.iter().filter(|t| !t.is_yearly) {
        let (Some(amount), Some(date), Some(category)) = (spending(t), date_of(t), &t.category)
        else {
            continue;
        };
        if category.category_type != CategoryType::Expense {
            continue;
        }
        let entry = sums.entry(category.id).or_insert_with(|| Sums {
            name: category.name.clone(),
            spent: 0.0,
            by_day: 0.0,
            whole: 0.0,
        });
        if date >= first {
            if date.month() == first.month() && date.day() <= reference_day {
                entry.spent += amount;
            }
        } else if date >= baseline_start {
            baseline_months.insert(month_key(date));
            entry.whole += amount;
            let month_first = date.with_day(1).expect("day 1 exists");
            if date.day() <= reference_day.min(days_in(month_first)) {
                entry.by_day += amount;
            }
        }
    }

    let months = baseline_months.len() as f64;
    if months == 0.0 {
        return Vec::new();
    }
    let mut spikes: Vec<SpendingSpike> = sums
        .into_iter()
        .filter_map(|(id, s)| {
            let baseline = s.by_day / months;
            (baseline > 0.0
                && s.spent >= baseline * SPIKE_MIN_RATIO
                && s.spent - baseline >= SPIKE_MIN_DIFFERENCE)
                .then(|| SpendingSpike {
                    category_id: id,
                    category_name: s.name,
                    spent: s.spent,
                    baseline,
                    monthly_average: s.whole / months,
                })
        })
        .collect();
    spikes.sort_by(|a, b| (b.spent - b.baseline).total_cmp(&(a.spent - a.baseline)));
    spikes
}

/// Same description, same amount, same day: probably charged twice.
fn detect_duplicates(list: &[Transaction], first: NaiveDate) -> Vec<DuplicateCharge> {
    let mut groups: HashMap<(NaiveDate, String, i64), Vec<&Transaction>> = HashMap::new();
    for t in list.iter().filter(|t| t.amount < 0.0) {
        let Some(date) = date_of(t) else { continue };
        if date < first || date.month() != first.month() {
            continue;
        }
        let key = normalize_description(&t.description);
        groups
            .entry((date, key, to_cents(t.amount)))
            .or_default()
            .push(t);
    }
    let mut duplicates: Vec<DuplicateCharge> = groups
        .into_iter()
        .filter(|(_, items)| items.len() > 1)
        .map(|((date, _, _), items)| DuplicateCharge {
            description: items[0].description.clone(),
            date: date.format("%Y-%m-%d").to_string(),
            amount: items[0].amount.abs(),
            transaction_ids: items.iter().map(|t| t.id).collect(),
        })
        .collect();
    duplicates.sort_by(|a, b| b.date.cmp(&a.date));
    duplicates
}

pub fn month(conn: &Connection, month: Option<String>) -> AppResult<MonthInsights> {
    month_at(conn, month, Local::now().date_naive())
}

/// `month`, with `today` passed in so tests can pin the date.
pub fn month_at(
    conn: &Connection,
    month: Option<String>,
    today: NaiveDate,
) -> AppResult<MonthInsights> {
    let month = month.unwrap_or_else(dates::current_month);
    let first = first_of(&month)?;
    let length = days_in(first);
    let last = first + Days::new(u64::from(length - 1));
    let previous_first = first - Months::new(1);

    let (reference, reference_day) = if today < first {
        (first, 0)
    } else if today > last {
        (last, length)
    } else {
        (today, today.day())
    };

    let history_start = (reference - Days::new(RECURRING_LOOKBACK_DAYS))
        .min(first - Months::new(SPIKE_BASELINE_MONTHS));
    let history = between(conn, history_start, last)?;
    let up_to_reference: Vec<Transaction> = history
        .iter()
        .filter(|t| date_of(t).is_some_and(|d| d <= reference))
        .cloned()
        .collect();

    Ok(MonthInsights {
        previous_month: month_key(previous_first),
        days_in_month: length,
        reference_day,
        daily: daily_spend(&history, first),
        previous_daily: daily_spend(&history, previous_first)
            .into_iter()
            .map(|d| d.expense)
            .collect(),
        recurring: detect_recurring(&up_to_reference, reference),
        spikes: detect_spikes(&history, first, reference_day),
        duplicates: detect_duplicates(&history, first),
        month,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::categories;
    use crate::db::open_in_memory;
    use crate::models::{CreateCategoryInput, CreateTransactionInput};

    fn category(conn: &Connection, name: &str) -> i64 {
        categories::create(
            conn,
            CreateCategoryInput {
                name: name.into(),
                monthly_limit: 0.0,
                category_type: CategoryType::Expense,
            },
        )
        .unwrap()
        .id
    }

    fn add(conn: &Connection, date: &str, amount: f64, description: &str, category: Option<i64>) {
        transactions::create(
            conn,
            CreateTransactionInput {
                date: date.into(),
                amount,
                description: description.into(),
                category_id: category,
                is_yearly: Some(false),
            },
        )
        .unwrap();
    }

    fn day(value: &str) -> NaiveDate {
        NaiveDate::parse_from_str(value, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn normalizes_descriptions() {
        assert_eq!(normalize_description("NETFLIX.COM 4412"), "netflix com");
        assert_eq!(normalize_description("Netflix.com  #9921 x"), "netflix com");
        assert_eq!(normalize_description("1234"), "");
    }

    #[test]
    fn finds_monthly_payments_and_price_changes() {
        let conn = open_in_memory();
        let subs = category(&conn, "Subscriptions");
        add(&conn, "2026-09-05", -30.0, "Mobile plan 0911", Some(subs));
        add(&conn, "2026-10-05", -30.0, "MOBILE PLAN 1011", Some(subs));
        add(&conn, "2026-11-05", -36.0, "Mobile plan 1111", Some(subs));
        add(&conn, "2026-12-05", -36.0, "Mobile plan 1211", Some(subs));
        // Irregular amounts and dates: not a subscription.
        add(&conn, "2026-11-02", -12.0, "Bakery", Some(subs));
        add(&conn, "2026-11-20", -80.0, "Bakery", Some(subs));
        add(&conn, "2026-12-13", -9.0, "Bakery", Some(subs));

        let insights = month_at(&conn, Some("2026-12".into()), day("2026-12-16")).unwrap();
        assert_eq!(insights.recurring.len(), 1);
        let plan = &insights.recurring[0];
        assert_eq!(plan.key, "mobile plan");
        assert_eq!(plan.cadence, Cadence::Monthly);
        assert_eq!(plan.last_amount, 36.0);
        assert_eq!(plan.previous_amount, Some(30.0));
        assert_eq!(plan.next_date, "2027-01-05");
        assert_eq!(plan.yearly_cost, 432.0);
        assert!(!plan.overdue);
    }

    #[test]
    fn flags_payments_that_stopped() {
        let conn = open_in_memory();
        let gym = category(&conn, "Health");
        for date in ["2026-06-02", "2026-07-02", "2026-08-02", "2026-09-02"] {
            add(&conn, date, -19.0, "FitPass gym", Some(gym));
        }
        let insights = month_at(&conn, Some("2026-12".into()), day("2026-12-16")).unwrap();
        assert!(insights.recurring[0].overdue);
    }

    #[test]
    fn daily_spend_spikes_and_duplicates() {
        let conn = open_in_memory();
        let dining = category(&conn, "Dining out");
        for month in ["09", "10", "11"] {
            add(&conn, &format!("2026-{month}-03"), -40.0, "Lunch", Some(dining));
            add(&conn, &format!("2026-{month}-25"), -60.0, "Dinner", Some(dining));
        }
        add(&conn, "2026-12-02", -45.0, "Lunch", Some(dining));
        add(&conn, "2026-12-10", -50.0, "Lunch", Some(dining));
        add(&conn, "2026-12-13", -64.3, "Hardware Depot", Some(dining));
        add(&conn, "2026-12-13", -64.3, "HARDWARE DEPOT", Some(dining));
        // Uncategorized spending is left out of the daily figures.
        add(&conn, "2026-12-02", -999.0, "Unknown", None);

        let insights = month_at(&conn, Some("2026-12".into()), day("2026-12-16")).unwrap();
        assert_eq!(insights.days_in_month, 31);
        assert_eq!(insights.reference_day, 16);
        assert_eq!(insights.previous_month, "2026-11");
        assert_eq!(insights.daily[1].expense, 45.0);
        assert_eq!(insights.previous_daily[24], 60.0);

        let spike = &insights.spikes[0];
        assert_eq!(spike.category_name, "Dining out");
        assert_eq!(spike.baseline, 40.0);
        assert!((spike.spent - 223.6).abs() < 1e-9);
        assert_eq!(spike.monthly_average, 100.0);

        assert_eq!(insights.duplicates.len(), 1);
        assert_eq!(insights.duplicates[0].amount, 64.3);
        assert_eq!(insights.duplicates[0].transaction_ids.len(), 2);
    }

    #[test]
    fn future_month_has_no_reference_day() {
        let conn = open_in_memory();
        let insights = month_at(&conn, Some("2027-02".into()), day("2026-12-16")).unwrap();
        assert_eq!(insights.reference_day, 0);
        assert_eq!(insights.days_in_month, 28);
        assert!(insights.spikes.is_empty());
    }
}
