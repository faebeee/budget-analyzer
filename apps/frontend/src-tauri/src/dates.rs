//! Date helpers. Transaction dates are stored as naive local date-times in the
//! `YYYY-MM-DDTHH:MM:SS` form, which sorts lexically and is parsed as local
//! time by `new Date(...)` in the frontend.

use chrono::{DateTime, Datelike, Local, NaiveDate, NaiveDateTime};

use crate::error::{AppError, AppResult};

pub const STORAGE_FORMAT: &str = "%Y-%m-%dT%H:%M:%S";

pub fn to_storage(value: NaiveDateTime) -> String {
    value.format(STORAGE_FORMAT).to_string()
}

pub fn now_storage() -> String {
    to_storage(Local::now().naive_local())
}

pub fn current_month() -> String {
    Local::now().format("%Y-%m").to_string()
}

pub fn current_year() -> String {
    Local::now().year().to_string()
}

/// Parses a date sent by the frontend: `YYYY-MM-DD`, a naive date-time, or an
/// RFC 3339 timestamp (converted to local time).
pub fn parse_input_date(value: &str) -> AppResult<NaiveDateTime> {
    let value = value.trim();
    if let Ok(date) = NaiveDate::parse_from_str(value, "%Y-%m-%d") {
        return Ok(date.and_hms_opt(0, 0, 0).expect("midnight is valid"));
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(value) {
        return Ok(dt.with_timezone(&Local).naive_local());
    }
    for format in [
        STORAGE_FORMAT,
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M:%S%.f",
    ] {
        if let Ok(dt) = NaiveDateTime::parse_from_str(value, format) {
            return Ok(dt);
        }
    }
    Err(AppError::BadRequest(format!("Invalid date: {value}")))
}

/// Half-open `[start, end)` storage-string bounds of a `YYYY-MM` month.
pub fn month_bounds(month: &str) -> AppResult<(String, String)> {
    let invalid = || AppError::BadRequest(format!("Invalid month: {month}"));
    let (year, mon) = month.split_once('-').ok_or_else(invalid)?;
    let year: i32 = year.parse().map_err(|_| invalid())?;
    let mon: u32 = mon.parse().map_err(|_| invalid())?;
    let start = NaiveDate::from_ymd_opt(year, mon, 1).ok_or_else(invalid)?;
    let end = if mon == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(year, mon + 1, 1)
    }
    .ok_or_else(invalid)?;
    Ok((midnight(start), midnight(end)))
}

/// Half-open `[start, end)` storage-string bounds of a `YYYY` year.
pub fn year_bounds(year: &str) -> AppResult<(String, String)> {
    let invalid = || AppError::BadRequest(format!("Invalid year: {year}"));
    let y: i32 = year.parse().map_err(|_| invalid())?;
    let start = NaiveDate::from_ymd_opt(y, 1, 1).ok_or_else(invalid)?;
    let end = NaiveDate::from_ymd_opt(y + 1, 1, 1).ok_or_else(invalid)?;
    Ok((midnight(start), midnight(end)))
}

fn midnight(date: NaiveDate) -> String {
    to_storage(date.and_hms_opt(0, 0, 0).expect("midnight is valid"))
}

/// Zero-based month index of a stored date string (`YYYY-MM-...`).
pub fn month_index(stored: &str) -> usize {
    stored
        .get(5..7)
        .and_then(|m| m.parse::<usize>().ok())
        .map(|m| m.saturating_sub(1).min(11))
        .unwrap_or(0)
}

/// Converts a date-fns format string (as typed in the import form, e.g.
/// `dd.MM.yyyy`) into a chrono strftime format.
pub fn date_fns_to_strftime(format: &str) -> String {
    let chars: Vec<char> = format.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c == '\'' {
            // Quoted literal; '' is an escaped quote.
            i += 1;
            while i < chars.len() {
                if chars[i] == '\'' {
                    if chars.get(i + 1) == Some(&'\'') {
                        out.push('\'');
                        i += 2;
                        continue;
                    }
                    break;
                }
                push_literal(&mut out, chars[i]);
                i += 1;
            }
            i += 1;
            continue;
        }
        let mut run = 1;
        while i + run < chars.len() && chars[i + run] == c {
            run += 1;
        }
        let token = match (c, run) {
            ('y', 2) => Some("%y"),
            ('y', _) => Some("%Y"),
            ('M', 1 | 2) => Some("%m"),
            ('M', 3) => Some("%b"),
            ('M', _) => Some("%B"),
            ('d', _) => Some("%d"),
            ('H', _) => Some("%H"),
            ('h', _) => Some("%I"),
            ('m', _) => Some("%M"),
            ('s', _) => Some("%S"),
            ('a', _) => Some("%p"),
            _ => None,
        };
        match token {
            Some(t) => out.push_str(t),
            None => (0..run).for_each(|_| push_literal(&mut out, c)),
        }
        i += run;
    }
    out
}

fn push_literal(out: &mut String, c: char) {
    if c == '%' {
        out.push_str("%%");
    } else {
        out.push(c);
    }
}

/// Parses `value` with a date-fns style format, returning the calendar date.
/// Missing year defaults to the current year, like date-fns' reference date.
pub fn parse_with_date_fns_format(value: &str, format: &str) -> Option<NaiveDate> {
    use chrono::format::{parse, Parsed, StrftimeItems};
    let strftime = date_fns_to_strftime(format);
    let mut parsed = Parsed::new();
    parse(&mut parsed, value, StrftimeItems::new(&strftime)).ok()?;
    if parsed.year().is_none() && parsed.year_mod_100().is_none() {
        parsed.set_year(Local::now().year() as i64).ok()?;
    }
    if parsed.day().is_none() {
        parsed.set_day(1).ok()?;
    }
    parsed.to_naive_date().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_common_formats() {
        assert_eq!(date_fns_to_strftime("dd.MM.yyyy"), "%d.%m.%Y");
        assert_eq!(date_fns_to_strftime("yyyy-MM-dd"), "%Y-%m-%d");
        assert_eq!(date_fns_to_strftime("d/M/yy"), "%d/%m/%y");
        assert_eq!(date_fns_to_strftime("dd 'of' MMMM"), "%d of %B");
    }

    #[test]
    fn parses_bank_dates() {
        let d = parse_with_date_fns_format("05.03.2026", "dd.MM.yyyy").unwrap();
        assert_eq!(d, NaiveDate::from_ymd_opt(2026, 3, 5).unwrap());
        let d = parse_with_date_fns_format("5/3/26", "d/M/yy").unwrap();
        assert_eq!(d, NaiveDate::from_ymd_opt(2026, 3, 5).unwrap());
        assert!(parse_with_date_fns_format("2026-13-01", "yyyy-MM-dd").is_none());
        assert!(parse_with_date_fns_format("05.03.2026 extra", "dd.MM.yyyy").is_none());
    }

    #[test]
    fn month_bounds_wrap_december() {
        let (start, end) = month_bounds("2025-12").unwrap();
        assert_eq!(start, "2025-12-01T00:00:00");
        assert_eq!(end, "2026-01-01T00:00:00");
        assert!(month_bounds("nope").is_err());
    }

    #[test]
    fn parses_input_dates() {
        assert_eq!(
            to_storage(parse_input_date("2026-02-03").unwrap()),
            "2026-02-03T00:00:00"
        );
        assert_eq!(
            to_storage(parse_input_date("2026-02-03T10:11:12").unwrap()),
            "2026-02-03T10:11:12"
        );
    }
}
