//! Trigram similarity compatible with PostgreSQL's `pg_trgm` `similarity()`:
//! the text is lower-cased and split into words of alphanumeric characters;
//! each word is padded with two leading spaces and one trailing space, and the
//! similarity is |shared trigrams| / |all distinct trigrams|.

use std::collections::HashSet;

pub type Trigrams = HashSet<[char; 3]>;

/// Lower-cases, strips digits and collapses whitespace, so that recurring
/// transactions with changing reference numbers still compare as equal.
pub fn normalize(description: &str) -> String {
    strip_digits(description)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Lower-cases and removes ASCII digits (like `regexp_replace(lower(x), '[0-9]+', '', 'g')`).
pub fn strip_digits(description: &str) -> String {
    description
        .to_lowercase()
        .chars()
        .filter(|c| !c.is_ascii_digit())
        .collect()
}

pub fn trigrams(text: &str) -> Trigrams {
    let mut set = Trigrams::new();
    for word in text
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
    {
        let padded: Vec<char> = "  "
            .chars()
            .chain(word.chars())
            .chain(" ".chars())
            .collect();
        for window in padded.windows(3) {
            set.insert([window[0], window[1], window[2]]);
        }
    }
    set
}

pub fn similarity(a: &Trigrams, b: &Trigrams) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let shared = a.intersection(b).count();
    let total = a.len() + b.len() - shared;
    shared as f64 / total as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_pg_trgm_examples() {
        // SELECT show_trgm('cat') => {"  c"," ca","at ","cat"}
        assert_eq!(trigrams("cat").len(), 4);
        // SELECT similarity('word', 'two words') => 0.36363637
        let s = similarity(&trigrams("word"), &trigrams("two words"));
        assert!((s - 0.363_636_37).abs() < 1e-6, "{s}");
        assert_eq!(similarity(&trigrams("abc"), &trigrams("abc")), 1.0);
        assert_eq!(similarity(&trigrams(""), &trigrams("abc")), 0.0);
    }

    #[test]
    fn normalizes_reference_numbers() {
        assert_eq!(
            normalize("  PAYPAL *SPOTIFY 12345  REF 99 "),
            "paypal *spotify ref"
        );
    }
}
