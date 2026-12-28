//! Sample data for the demo: an in-memory database that never touches the
//! disk and is gone once it is closed.
//!
//! Everything is dated relative to today, from January of last year on, so
//! the current month is always in progress and both yearly views have data.
//! Amounts and days are pseudo-random but depend only on the month, so the
//! demo looks the same every time it is opened. A few things are planted so
//! that every feature has something to show: a price increase, a subscription
//! that stopped, a duplicate charge, a category spending faster than usual
//! and a handful of uncategorized transactions to sort.

use chrono::{Datelike, Days, Months, NaiveDate};
use rusqlite::{params, Connection};
use serde::Deserialize;

use crate::categories;
use crate::dates::{now_storage, to_storage};
use crate::db;
use crate::error::AppResult;
use crate::goals::{self, CreateGoalInput};
use crate::models::{from_cents, CategoryType, CreateCategoryInput};
use crate::rules::{self, CategoryRuleInput};
use crate::settings::{self, UpdateSettingsInput};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    En,
    De,
}

/// The same text in English and German.
type Text = (&'static str, &'static str);

impl Language {
    fn pick(self, text: Text) -> &'static str {
        match self {
            Language::En => text.0,
            Language::De => text.1,
        }
    }
}

#[derive(Clone, Copy)]
enum Cat {
    Salary,
    OtherIncome,
    Home,
    Groceries,
    EatingOut,
    Transport,
    Subscriptions,
    Health,
    Shopping,
    Leisure,
    Travel,
    Insurance,
    Savings,
}

/// In the order of `Cat`: name, type and monthly limit.
const CATEGORIES: &[(Text, CategoryType, f64)] = &[
    (("Salary", "Lohn"), CategoryType::Income, 4200.0),
    (
        ("Other income", "Weitere Einnahmen"),
        CategoryType::Income,
        0.0,
    ),
    (
        ("Home & utilities", "Wohnen & Nebenkosten"),
        CategoryType::Expense,
        1700.0,
    ),
    (("Groceries", "Lebensmittel"), CategoryType::Expense, 420.0),
    (
        ("Eating out", "Auswärts essen"),
        CategoryType::Expense,
        280.0,
    ),
    (("Transport", "Mobilität"), CategoryType::Expense, 280.0),
    (("Subscriptions", "Abos"), CategoryType::Expense, 45.0),
    (
        ("Health & fitness", "Gesundheit & Fitness"),
        CategoryType::Expense,
        120.0,
    ),
    (("Shopping", "Shopping"), CategoryType::Expense, 220.0),
    (("Leisure", "Freizeit"), CategoryType::Expense, 120.0),
    (("Travel", "Reisen"), CategoryType::Expense, 150.0),
    (("Insurance", "Versicherungen"), CategoryType::Expense, 40.0),
    (("Savings", "Sparen"), CategoryType::Expense, 400.0),
];

/// Money moved to savings each month: the day, and the cents in turn. The
/// description alternates, as one standing order would be taken for a
/// subscription.
const SAVINGS_DAY: u32 = 25;
const SAVINGS: [Text; 2] = [
    ("Transfer to savings account", "Übertrag aufs Sparkonto"),
    ("Savings top-up", "Sparkonto aufstocken"),
];
const SAVINGS_CENTS: [i64; 3] = [-35_000, -30_000, -40_000];

/// Sample goals: name, target and starting cents, whether the savings
/// category tracks it, and its start and length in months, counted from
/// January of last year (tracked) or from this month (not tracked).
const GOALS: &[(Text, i64, i64, bool, u32)] = &[
    (
        ("Emergency fund", "Notgroschen"),
        1_500_000,
        200_000,
        true,
        36,
    ),
    (("New laptop", "Neuer Laptop"), 240_000, 60_000, false, 10),
];

/// Charged once a month: description, category, day and cents.
const MONTHLY: &[(Text, Cat, u32, i64)] = &[
    (("Monthly salary", "Monatslohn"), Cat::Salary, 1, 420_000),
    (("Rent", "Miete"), Cat::Home, 1, -148_000),
    (
        ("Public transport pass", "ÖV-Abo"),
        Cat::Transport,
        3,
        -7_900,
    ),
    (
        ("Electricity and heating", "Strom und Heizung"),
        Cat::Home,
        5,
        -8_600,
    ),
    (
        ("Fitness Studio Pulse", "Fitnessstudio Puls"),
        Cat::Health,
        6,
        -5_900,
    ),
    (("Mobile plan", "Handy-Abo"), Cat::Home, 8, -2_900),
    (
        ("Fibre internet", "Glasfaser-Internet"),
        Cat::Home,
        12,
        -4_900,
    ),
    (
        ("Tunely Music", "Tunely Music"),
        Cat::Subscriptions,
        19,
        -1_099,
    ),
    (
        ("Skybox Cloud Storage", "Skybox Cloud-Speicher"),
        Cat::Subscriptions,
        22,
        -299,
    ),
];

/// The streaming service that got more expensive this many months ago.
const STREAMING: Text = ("Filmwelt Streaming", "Filmwelt Streaming");
const STREAMING_DAY: u32 = 14;
const STREAMING_OLD_PRICE: i64 = -1_399;
const STREAMING_NEW_PRICE: i64 = -1_699;
const STREAMING_INCREASE_MONTHS_AGO: u32 = 2;

/// The subscription whose charges stopped.
const STOPPED: Text = ("The Weekend Magazine", "Das Wochenend-Magazin");
const STOPPED_DAY: u32 = 10;
const STOPPED_PRICE: i64 = -890;
const STOPPED_DAYS_AGO: u64 = 45;

/// Paid once a year and spread over its months: month, day and cents.
const YEARLY: &[(Text, Cat, u32, u32, i64)] = &[
    (
        ("Household insurance", "Hausratversicherung"),
        Cat::Insurance,
        1,
        15,
        -28_800,
    ),
    (
        ("Liability insurance", "Haftpflichtversicherung"),
        Cat::Insurance,
        3,
        4,
        -13_200,
    ),
];

/// Irregular everyday spending: times per month and the range of the amount
/// in cents.
const EVERYDAY: &[(Text, Cat, u32, i64, i64)] = &[
    (
        ("Greenleaf Supermarket", "Supermarkt Grünblatt"),
        Cat::Groceries,
        4,
        1_800,
        11_000,
    ),
    (
        ("Corner Bakery", "Bäckerei am Eck"),
        Cat::Groceries,
        4,
        380,
        1_900,
    ),
    (
        ("Farmers market", "Wochenmarkt"),
        Cat::Groceries,
        2,
        1_200,
        4_800,
    ),
    (
        ("Trattoria Luna", "Trattoria Luna"),
        Cat::EatingOut,
        3,
        1_800,
        7_200,
    ),
    (
        ("Kiosk Coffee Bar", "Kaffeebar Kiosk"),
        Cat::EatingOut,
        6,
        350,
        1_300,
    ),
    (
        ("Golden Wok Takeaway", "Golden Wok Takeaway"),
        Cat::EatingOut,
        2,
        1_400,
        3_900,
    ),
    (
        ("Fuel station Westside", "Tankstelle West"),
        Cat::Transport,
        2,
        2_500,
        8_800,
    ),
    (
        ("Train tickets", "Zugbillette"),
        Cat::Transport,
        2,
        800,
        4_900,
    ),
    (
        ("City Pharmacy", "Stadtapotheke"),
        Cat::Health,
        1,
        600,
        5_400,
    ),
    (
        ("Fjord Clothing", "Fjord Mode"),
        Cat::Shopping,
        1,
        2_400,
        14_500,
    ),
    (
        ("Home and Garden Store", "Haus und Garten Markt"),
        Cat::Shopping,
        2,
        700,
        6_800,
    ),
    (
        ("Paper Moon Books", "Buchhandlung Papiermond"),
        Cat::Shopping,
        1,
        800,
        4_200,
    ),
    (("Cinema Rex", "Kino Rex"), Cat::Leisure, 1, 1_200, 4_600),
    (
        ("Concert and museum tickets", "Konzert- und Museumstickets"),
        Cat::Leisure,
        1,
        1_500,
        9_500,
    ),
];

/// Occasional larger amounts: month, day and cents. The description differs
/// between odd and even years, as the same one a year apart would count as a
/// yearly payment.
const OCCASIONAL: &[([Text; 2], Cat, u32, u32, i64)] = &[
    (
        [
            ("Ski weekend", "Skiwochenende"),
            ("Spa weekend", "Wellness-Wochenende"),
        ],
        Cat::Travel,
        2,
        13,
        -31_000,
    ),
    (
        [
            ("Tax refund", "Steuerrückerstattung"),
            ("Sold old bicycle", "Velo verkauft"),
        ],
        Cat::OtherIncome,
        4,
        18,
        38_500,
    ),
    (
        [
            ("Flights to Lisbon", "Flüge nach Lissabon"),
            ("Night train to Rome", "Nachtzug nach Rom"),
        ],
        Cat::Travel,
        6,
        9,
        -36_400,
    ),
    (
        [
            ("Holiday apartment Alfama", "Ferienwohnung Alfama"),
            ("Hotel Trastevere", "Hotel Trastevere"),
        ],
        Cat::Travel,
        7,
        11,
        -78_000,
    ),
    (
        [
            ("Freelance project", "Freelance-Projekt"),
            ("Workshop fee", "Honorar Workshop"),
        ],
        Cat::OtherIncome,
        9,
        21,
        65_000,
    ),
    (
        [
            ("Christmas presents", "Weihnachtsgeschenke"),
            ("Gifts for the family", "Geschenke für die Familie"),
        ],
        Cat::Shopping,
        12,
        8,
        -9_800,
    ),
];

/// Recent transactions without a category: days ago and cents. Most resemble
/// earlier ones, so the app can suggest a category.
const UNCATEGORIZED: &[(Text, u64, i64)] = &[
    (
        (
            "Greenleaf Supermarket Station",
            "Supermarkt Grünblatt Bahnhof",
        ),
        0,
        -2_345,
    ),
    (
        ("Kiosk Coffee Bar Airport", "Kaffeebar Kiosk Flughafen"),
        1,
        -780,
    ),
    (("Train tickets app", "Zugbillette App"), 2, -1_860),
    (
        ("Paper Moon Books Online", "Buchhandlung Papiermond Online"),
        3,
        -2_690,
    ),
    (("Old Town Parking", "Parkhaus Altstadt"), 4, -1_200),
];

/// Small deterministic generator (SplitMix64).
struct Random(u64);

impl Random {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    /// A number from `min` up to and including `max`.
    fn between(&mut self, min: i64, max: i64) -> i64 {
        min + (self.next() % (max - min + 1) as u64) as i64
    }
}

struct Entry {
    date: NaiveDate,
    description: &'static str,
    category: Option<Cat>,
    cents: i64,
    is_yearly: bool,
}

fn entries(today: NaiveDate, language: Language) -> Vec<Entry> {
    let this_month = today.with_day(1).expect("day 1 exists");
    let mut entries = Vec::new();
    let mut add = |date: Option<NaiveDate>, text: Text, category: Option<Cat>, cents, is_yearly| {
        if let Some(date) = date.filter(|d| *d <= today) {
            entries.push(Entry {
                date,
                description: language.pick(text),
                category,
                cents,
                is_yearly,
            });
        }
    };

    let price_increase = this_month - Months::new(STREAMING_INCREASE_MONTHS_AGO);
    let stopped_after = today - Days::new(STOPPED_DAYS_AGO);
    let mut first = NaiveDate::from_ymd_opt(today.year() - 1, 1, 1).expect("January 1 exists");
    while first <= today {
        let length = i64::from(first.num_days_in_month());
        let month = first.month();

        for &(text, category, day, cents) in MONTHLY {
            add(first.with_day(day), text, Some(category), cents, false);
        }
        let streaming_price = if first < price_increase {
            STREAMING_OLD_PRICE
        } else {
            STREAMING_NEW_PRICE
        };
        add(
            first.with_day(STREAMING_DAY),
            STREAMING,
            Some(Cat::Subscriptions),
            streaming_price,
            false,
        );
        add(
            first.with_day(STOPPED_DAY).filter(|d| *d <= stopped_after),
            STOPPED,
            Some(Cat::Subscriptions),
            STOPPED_PRICE,
            false,
        );
        for &(text, category, in_month, day, cents) in YEARLY {
            if in_month == month {
                add(first.with_day(day), text, Some(category), cents, true);
            }
        }
        for &(texts, category, in_month, day, cents) in OCCASIONAL {
            if in_month == month {
                let text = texts[first.year().rem_euclid(2) as usize];
                add(first.with_day(day), text, Some(category), cents, false);
            }
        }

        let index = (first.year() * 12 + month as i32) as usize;
        add(
            first.with_day(SAVINGS_DAY),
            SAVINGS[index % 2],
            Some(Cat::Savings),
            SAVINGS_CENTS[index % 3],
            false,
        );

        let mut random = Random(first.year() as u64 * 12 + u64::from(month));
        for &(text, category, times, min, max) in EVERYDAY {
            // One purchase at a random day in each equal part of the month.
            let times = i64::from(times);
            for i in 0..times {
                let from = i * length / times + 1;
                let to = (i + 1) * length / times;
                let day = random.between(from, to) as u32;
                // Alternately a small and a large one: with steady amounts,
                // regular purchases would be taken for a subscription.
                let quarter = (max - min) / 4;
                let cents = if (i + i64::from(month)) % 2 == 0 {
                    -random.between(min, min + quarter)
                } else {
                    -random.between(max - quarter, max)
                };
                add(first.with_day(day), text, Some(category), cents, false);
            }
        }
        first = first + Months::new(1);
    }

    // Planted in the current month, however young it is.
    let days_ago = |days: u64| Some((today - Days::new(days)).max(this_month));
    add(
        days_ago(6),
        ("Birthday dinner Casa Verde", "Geburtstagsessen Casa Verde"),
        Some(Cat::EatingOut),
        -11_840,
        false,
    );
    for _ in 0..2 {
        add(
            days_ago(2),
            ("Noodle House", "Nudelhaus"),
            Some(Cat::EatingOut),
            -2_490,
            false,
        );
    }
    for &(text, days, cents) in UNCATEGORIZED {
        add(days_ago(days), text, None, cents, false);
    }

    // Like an imported bank statement: ids grow with the date.
    entries.sort_by_key(|e| e.date);
    entries
}

/// Two match transactions in `UNCATEGORIZED`.
const RULES: &[(Text, Cat)] = &[
    (
        ("Greenleaf Supermarket", "Supermarkt Grünblatt"),
        Cat::Groceries,
    ),
    (("Train tickets", "Zugbillette"), Cat::Transport),
];

fn seed(conn: &mut Connection, today: NaiveDate, language: Language) -> AppResult<()> {
    let tx = conn.transaction()?;
    let category_ids = CATEGORIES
        .iter()
        .map(|&(name, category_type, monthly_limit)| {
            let input = CreateCategoryInput {
                name: language.pick(name).to_string(),
                monthly_limit,
                category_type,
                description: String::new(),
            };
            Ok(categories::create(&tx, input)?.id)
        })
        .collect::<AppResult<Vec<i64>>>()?;
    {
        let mut insert = tx.prepare(
            r#"INSERT INTO "transaction"
                   (date, amount_cents, description, category_id, is_yearly, created_at, updated_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)"#,
        )?;
        let now = now_storage();
        for entry in entries(today, language) {
            insert.execute(params![
                to_storage(entry.date.and_hms_opt(0, 0, 0).expect("midnight is valid")),
                entry.cents,
                entry.description,
                entry.category.map(|c| category_ids[c as usize]),
                entry.is_yearly,
                now,
            ])?;
        }
    }
    let first_tracked = NaiveDate::from_ymd_opt(today.year() - 1, 1, 1).expect("January 1 exists");
    let this_month = today.with_day(1).expect("day 1 exists");
    for &(name, target, starting, tracked, months) in GOALS {
        let start = if tracked { first_tracked } else { this_month };
        goals::create(
            &tx,
            CreateGoalInput {
                name: language.pick(name).to_string(),
                target: from_cents(target),
                starting_amount: from_cents(starting),
                category_id: tracked.then(|| category_ids[Cat::Savings as usize]),
                start_date: start.to_string(),
                target_date: (start + Months::new(months)).to_string(),
            },
        )?;
    }
    for &(text, category) in RULES {
        rules::create(
            &tx,
            CategoryRuleInput {
                text: language.pick(text).to_string(),
                category_id: category_ids[category as usize],
            },
        )?;
    }
    settings::update(
        &tx,
        UpdateSettingsInput {
            currency: Some(language.pick(("€", "CHF")).to_string()),
        },
    )?;
    tx.commit()?;
    Ok(())
}

/// Opens a new in-memory database filled with sample data.
pub fn open(today: NaiveDate, language: Language) -> AppResult<Connection> {
    let mut conn = db::open_in_memory()?;
    seed(&mut conn, today, language)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{analytics, insights, transactions};

    fn day(y: i32, m: u32, d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, d).unwrap()
    }

    #[test]
    fn categories_line_up_with_the_enum() {
        assert_eq!(CATEGORIES.len(), Cat::Savings as usize + 1);
        assert_eq!(CATEGORIES[Cat::Groceries as usize].0 .0, "Groceries");
        assert_eq!(CATEGORIES[Cat::Travel as usize].0 .0, "Travel");
    }

    /// Whatever the day, every feature has something to show and nothing is
    /// flagged that was not planted.
    fn check_year(year: i32, language: Language) {
        let mut today = day(year, 1, 1);
        while today.year() == year {
            let conn = open(today, language).unwrap();
            let month = today.format("%Y-%m").to_string();

            let subscriptions = insights::subscriptions_at(&conn, today).unwrap();
            let names: Vec<&str> = subscriptions
                .iter()
                .map(|s| s.payment.description.as_str())
                .collect();
            // Monthly ones without the salary, streaming, the stopped
            // one, and the yearly ones.
            assert_eq!(
                names.len(),
                MONTHLY.len() - 1 + 2 + YEARLY.len(),
                "{today}: {names:?}"
            );
            for s in &subscriptions {
                let p = &s.payment;
                assert_eq!(
                    p.overdue,
                    p.description == language.pick(STOPPED),
                    "{today}"
                );
                assert_eq!(
                    p.previous_amount,
                    (p.description == language.pick(STREAMING))
                        .then(|| from_cents(-STREAMING_OLD_PRICE)),
                    "{today}: {}",
                    p.description
                );
            }

            let found = insights::month_at(&conn, Some(month.clone()), today).unwrap();
            assert_eq!(found.duplicates.len(), 1, "{today}");
            if today.day() >= 7 {
                let eating_out = language.pick(CATEGORIES[Cat::EatingOut as usize].0);
                assert!(
                    found.spikes.iter().any(|s| s.category_name == eating_out),
                    "{today}"
                );
            }
            let savings = language.pick(CATEGORIES[Cat::Savings as usize].0);
            assert!(
                found.spikes.iter().all(|s| s.category_name != savings),
                "{today}"
            );

            let goals = goals::list(&conn).unwrap();
            assert_eq!(goals.len(), GOALS.len(), "{today}");
            assert!(goals.iter().any(|g| !g.contributions.is_empty()), "{today}");

            let current = transactions::list(&conn, Some(month.clone())).unwrap();
            let unsorted: Vec<_> = current.iter().filter(|t| t.category.is_none()).collect();
            assert_eq!(unsorted.len(), UNCATEGORIZED.len(), "{today}");
            let suggested = unsorted
                .iter()
                .filter(|t| {
                    transactions::suggest_category(&conn, t.id)
                        .unwrap()
                        .is_some()
                })
                .count();
            assert!(suggested >= 4, "{today}: {suggested} suggestions");

            let newest: String = conn
                .query_row(r#"SELECT max(date) FROM "transaction""#, [], |r| r.get(0))
                .unwrap();
            assert_eq!(newest[..10], today.to_string(), "{today}");
            let last_year = analytics::yearly(&conn, Some((today.year() - 1).to_string())).unwrap();
            assert!(last_year.totals.net > 0.0, "{today}");
            today = today + Days::new(13);
        }
    }

    /// One test per year and language, so that they run in parallel.
    macro_rules! shows_every_feature {
        ($($name:ident: $year:literal, $language:ident;)*) => {
            $(#[test]
            fn $name() {
                check_year($year, Language::$language);
            })*
        };
    }

    shows_every_feature! {
        shows_every_feature_2026_en: 2026, En;
        shows_every_feature_2026_de: 2026, De;
        shows_every_feature_2027_en: 2027, En;
        shows_every_feature_2027_de: 2027, De;
        shows_every_feature_2028_en: 2028, En;
        shows_every_feature_2028_de: 2028, De;
        shows_every_feature_2029_en: 2029, En;
        shows_every_feature_2029_de: 2029, De;
    }
}
