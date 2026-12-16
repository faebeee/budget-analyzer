use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::dates::now_storage;
use crate::error::{AppError, AppResult};
use crate::models::{
    from_cents, to_cents, Category, CategoryType, CreateCategoryInput, UpdateCategoryInput,
};

pub const COLUMNS: &str = "id, name, monthly_limit_cents, type, created_at, updated_at";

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
        "INSERT INTO category (name, monthly_limit_cents, type, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?4)",
        params![name, to_cents(limit), input.category_type.as_str(), now],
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
    conn.execute(
        "UPDATE category SET name = ?1, monthly_limit_cents = ?2, type = ?3, updated_at = ?4
         WHERE id = ?5",
        params![
            category.name,
            to_cents(category.monthly_limit),
            category.category_type.as_str(),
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
