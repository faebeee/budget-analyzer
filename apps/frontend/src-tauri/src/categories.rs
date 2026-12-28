use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::dates::now_storage;
use crate::error::{AppError, AppResult};
use crate::models::{
    from_cents, to_cents, Category, CategoryType, CreateCategoryInput, UpdateCategoryInput,
};

pub const COLUMNS: &str =
    "id, name, monthly_limit_cents, type, created_at, updated_at, description";

/// Maps a row selected with `COLUMNS` (starting at `offset`).
pub fn from_row(row: &Row, offset: usize) -> rusqlite::Result<Category> {
    let type_str: String = row.get(offset + 3)?;
    Ok(Category {
        id: row.get(offset)?,
        name: row.get(offset + 1)?,
        monthly_limit: from_cents(row.get(offset + 2)?),
        category_type: CategoryType::parse(&type_str).unwrap_or(CategoryType::Expense),
        created_at: row.get(offset + 4)?,
        updated_at: row.get(offset + 5)?,
        description: row.get(offset + 6)?,
    })
}

fn validate_name(name: &str) -> AppResult<String> {
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("name should not be empty".into()));
    }
    Ok(name.to_string())
}

fn validate_limit(limit: f64) -> AppResult<f64> {
    if !limit.is_finite() {
        return Err(AppError::BadRequest("monthlyLimit must be a number".into()));
    }
    Ok(limit)
}

pub fn list(conn: &Connection) -> AppResult<Vec<Category>> {
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM category ORDER BY id"))?;
    let rows = stmt.query_map([], |r| from_row(r, 0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn list_by_name(conn: &Connection) -> AppResult<Vec<Category>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM category ORDER BY name COLLATE NOCASE, id"
    ))?;
    let rows = stmt.query_map([], |r| from_row(r, 0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Category> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM category WHERE id = ?1"),
        [id],
        |r| from_row(r, 0),
    )
    .optional()?
    .ok_or_else(|| AppError::NotFound(format!("Category #{id} not found")))
}

pub fn create(conn: &Connection, input: CreateCategoryInput) -> AppResult<Category> {
    let name = validate_name(&input.name)?;
    let limit = validate_limit(input.monthly_limit)?;
    let now = now_storage();
    conn.execute(
        "INSERT INTO category (name, monthly_limit_cents, type, description, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![
            name,
            to_cents(limit),
            input.category_type.as_str(),
            input.description.trim(),
            now
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: UpdateCategoryInput) -> AppResult<Category> {
    let mut category = get(conn, id)?;
    if let Some(name) = input.name {
        category.name = validate_name(&name)?;
    }
    if let Some(limit) = input.monthly_limit {
        category.monthly_limit = validate_limit(limit)?;
    }
    if let Some(category_type) = input.category_type {
        category.category_type = category_type;
    }
    if let Some(description) = input.description {
        category.description = description.trim().to_string();
    }
    conn.execute(
        "UPDATE category SET name = ?1, monthly_limit_cents = ?2, type = ?3, description = ?4,
           updated_at = ?5
         WHERE id = ?6",
        params![
            category.name,
            to_cents(category.monthly_limit),
            category.category_type.as_str(),
            category.description,
            now_storage(),
            id
        ],
    )?;
    get(conn, id)
}

/// Deletes a category; its transactions become uncategorized (FK `ON DELETE SET NULL`).
pub fn remove(conn: &Connection, id: i64) -> AppResult<Category> {
    let category = get(conn, id)?;
    conn.execute("DELETE FROM category WHERE id = ?1", [id])?;
    Ok(category)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn description_is_optional_and_can_be_changed_and_cleared() {
        let conn = open_in_memory().unwrap();
        let input = serde_json::from_str(r#"{"name":"Food","monthlyLimit":100,"type":"expense"}"#);
        let food = create(&conn, input.unwrap()).unwrap();
        assert_eq!(food.description, "");

        let set = |json: &str| update(&conn, food.id, serde_json::from_str(json).unwrap()).unwrap();
        assert_eq!(
            set(r#"{"description":" Groceries "}"#).description,
            "Groceries"
        );
        // Other edits leave it alone.
        assert_eq!(set(r#"{"monthlyLimit":50}"#).description, "Groceries");
        assert_eq!(set(r#"{"description":""}"#).description, "");
    }

    fn input(name: &str, monthly_limit: f64) -> CreateCategoryInput {
        CreateCategoryInput {
            name: name.into(),
            monthly_limit,
            category_type: CategoryType::Expense,
            description: String::new(),
        }
    }

    #[test]
    fn names_are_trimmed_and_required() {
        let conn = open_in_memory().unwrap();
        let food = create(&conn, input("  Food ", 0.0)).unwrap();
        assert_eq!(food.name, "Food");
        assert!(create(&conn, input("  ", 0.0)).is_err());
        let blank = UpdateCategoryInput {
            name: Some(" ".into()),
            ..Default::default()
        };
        assert!(update(&conn, food.id, blank).is_err());
        assert_eq!(get(&conn, food.id).unwrap().name, "Food");
    }

    #[test]
    fn limits_are_stored_in_cents() {
        let conn = open_in_memory().unwrap();
        let food = create(&conn, input("Food", 19.999)).unwrap();
        assert_eq!(food.monthly_limit, 20.0);
        assert!(create(&conn, input("Bad", f64::NAN)).is_err());
        assert!(create(&conn, input("Bad", f64::INFINITY)).is_err());
    }

    #[test]
    fn lists_by_id_or_by_name_ignoring_case() {
        let conn = open_in_memory().unwrap();
        for name in ["rent", "Books", "apples"] {
            create(&conn, input(name, 0.0)).unwrap();
        }
        let names = |list: Vec<Category>| list.into_iter().map(|c| c.name).collect::<Vec<_>>();
        assert_eq!(names(list(&conn).unwrap()), ["rent", "Books", "apples"]);
        assert_eq!(
            names(list_by_name(&conn).unwrap()),
            ["apples", "Books", "rent"]
        );
    }

    #[test]
    fn missing_categories_are_reported() {
        let conn = open_in_memory().unwrap();
        let food = create(&conn, input("Food", 0.0)).unwrap();
        remove(&conn, food.id).unwrap();
        assert!(matches!(get(&conn, food.id), Err(AppError::NotFound(_))));
        assert!(matches!(remove(&conn, food.id), Err(AppError::NotFound(_))));
        assert!(matches!(
            update(&conn, food.id, UpdateCategoryInput::default()),
            Err(AppError::NotFound(_))
        ));
    }
}
