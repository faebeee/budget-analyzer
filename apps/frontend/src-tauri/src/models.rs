//! Data shapes shared with the frontend (serialized as camelCase JSON, matching
//! the interfaces in `src/api/*.ts`).

use serde::{Deserialize, Deserializer, Serialize};

pub fn to_cents(amount: f64) -> i64 {
    (amount * 100.0).round() as i64
}

pub fn from_cents(cents: i64) -> f64 {
    cents as f64 / 100.0
}

/// Distinguishes a missing field (`None`) from an explicit `null`
/// (`Some(None)`) in partial-update payloads.
pub(crate) fn double_option<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CategoryType {
    Expense,
    Income,
}

impl CategoryType {
    pub fn as_str(self) -> &'static str {
        match self {
            CategoryType::Expense => "expense",
            CategoryType::Income => "income",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "expense" => Some(CategoryType::Expense),
            "income" => Some(CategoryType::Income),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub name: String,
    pub monthly_limit: f64,
    #[serde(rename = "type")]
    pub category_type: CategoryType,
    /// Empty if there is none.
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCategoryInput {
    pub name: String,
    pub monthly_limit: f64,
    #[serde(rename = "type")]
    pub category_type: CategoryType,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCategoryInput {
    pub name: Option<String>,
    pub monthly_limit: Option<f64>,
    #[serde(rename = "type")]
    pub category_type: Option<CategoryType>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Transaction {
    pub id: i64,
    pub date: String,
    pub amount: f64,
    pub description: String,
    pub category: Option<Category>,
    pub is_yearly: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTransactionInput {
    pub date: String,
    pub amount: f64,
    pub description: String,
    #[serde(default)]
    pub category_id: Option<i64>,
    #[serde(default)]
    pub is_yearly: Option<bool>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTransactionInput {
    pub date: Option<String>,
    pub amount: Option<f64>,
    pub description: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub category_id: Option<Option<i64>>,
    pub is_yearly: Option<bool>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionSearch {
    /// Words that must all appear in the description or category name (or
    /// the amount, e.g. "12.50").
    pub text: Option<String>,
    /// Any of these categories…
    #[serde(default)]
    pub category_ids: Vec<i64>,
    /// …or no category.
    #[serde(default)]
    pub uncategorized: bool,
    /// "out" (negative amounts) or "in" (positive); anything else: both.
    pub direction: Option<String>,
    /// Bounds on the amount's size, ignoring its sign.
    pub min_amount: Option<f64>,
    pub max_amount: Option<f64>,
    /// `YYYY-MM-DD`, both inclusive.
    pub from: Option<String>,
    pub to: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionSearchResult {
    /// The newest matches, up to the limit.
    pub transactions: Vec<Transaction>,
    /// How many transactions match in all.
    pub total: usize,
    /// Sums over all matches (money out as a positive number).
    pub money_out: f64,
    pub money_in: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedCategory {
    pub category_id: i64,
    pub category_name: String,
    pub confidence: f64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_input_distinguishes_null_from_missing() {
        let missing: UpdateTransactionInput = serde_json::from_str("{}").unwrap();
        assert_eq!(missing.category_id, None);
        let null: UpdateTransactionInput = serde_json::from_str(r#"{"categoryId":null}"#).unwrap();
        assert_eq!(null.category_id, Some(None));
        let set: UpdateTransactionInput = serde_json::from_str(r#"{"categoryId":3}"#).unwrap();
        assert_eq!(set.category_id, Some(Some(3)));
    }

    #[test]
    fn cents_round_trip() {
        assert_eq!(to_cents(12.34), 1234);
        assert_eq!(to_cents(-0.1 - 0.2), -30);
        assert_eq!(from_cents(-1999), -19.99);
    }
}
