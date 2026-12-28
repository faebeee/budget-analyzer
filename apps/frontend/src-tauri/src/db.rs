//! Opening, creating and migrating the SQLCipher-encrypted database file.
//!
//! The whole file (schema, data and indexes) is encrypted with a key derived
//! from the user's password, so the `.sqlite` file can be copied, backed up or
//! synced as-is. We use the rollback journal (not WAL) so that, while the app
//! is idle, everything lives in that single file.

use std::path::Path;

use rusqlite::Connection;

use crate::error::{AppError, AppResult};

/// `PRAGMA application_id` marker ("BUDG") identifying our database files.
const APPLICATION_ID: i32 = 0x4255_4447;

/// Schema migrations, applied in order; `PRAGMA user_version` stores how many
/// have run. Append new entries; never edit existing ones.
const MIGRATIONS: &[&str] = &[
    r#"
CREATE TABLE category (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT    NOT NULL,
    monthly_limit_cents INTEGER NOT NULL,
    type                TEXT    NOT NULL CHECK (type IN ('expense', 'income')),
    created_at          TEXT    NOT NULL,
    updated_at          TEXT    NOT NULL
);

CREATE TABLE "transaction" (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    date         TEXT    NOT NULL,
    amount_cents INTEGER NOT NULL,
    description  TEXT    NOT NULL,
    category_id  INTEGER REFERENCES category (id) ON DELETE SET NULL,
    is_yearly    INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL
);

CREATE INDEX idx_transaction_date ON "transaction" (date);
CREATE INDEX idx_transaction_category ON "transaction" (category_id);
"#,
    r#"
CREATE TABLE setting (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"#,
    r#"
CREATE TABLE goal (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT    NOT NULL,
    target_cents   INTEGER NOT NULL,
    starting_cents INTEGER NOT NULL DEFAULT 0,
    category_id    INTEGER REFERENCES category (id) ON DELETE SET NULL,
    start_date     TEXT    NOT NULL,
    target_date    TEXT    NOT NULL,
    achieved_at    TEXT,
    created_at     TEXT    NOT NULL,
    updated_at     TEXT    NOT NULL
);

CREATE INDEX idx_goal_category ON goal (category_id);
"#,
    r#"
ALTER TABLE category ADD COLUMN description TEXT NOT NULL DEFAULT '';
"#,
];

pub(crate) fn is_permission_denied(error: &std::io::Error) -> bool {
    // EACCES maps to PermissionDenied; macOS privacy protection (TCC) on
    // folders like ~/Library/CloudStorage returns EPERM, which Rust doesn't map.
    error.kind() == std::io::ErrorKind::PermissionDenied || error.raw_os_error() == Some(1)
}

/// Checks that the OS lets us read and write the database file and its
/// directory (SQLite creates a journal file next to it), so a blocked folder
/// gets an actionable error instead of SQLite's generic "unable to open".
fn check_access(path: &Path, must_exist: bool) -> AppResult<()> {
    let denied = |p: &Path| AppError::PermissionDenied(p.display().to_string());
    let dir = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    if let Err(e) = std::fs::read_dir(dir) {
        if is_permission_denied(&e) {
            return Err(denied(dir));
        }
        if must_exist {
            return Err(e.into());
        }
    }
    if must_exist {
        if let Err(e) = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(path)
        {
            return Err(if is_permission_denied(&e) {
                denied(path)
            } else if e.kind() == std::io::ErrorKind::NotFound {
                AppError::NotFound(format!("File not found: {}", path.display()))
            } else {
                e.into()
            });
        }
    }
    Ok(())
}

fn validate_password(password: &str) -> AppResult<()> {
    if password.chars().count() < 8 {
        return Err(AppError::BadRequest(
            "The password must be at least 8 characters long".into(),
        ));
    }
    Ok(())
}

fn apply_key(conn: &Connection, password: &str) -> AppResult<()> {
    // Must be the first statement on the connection.
    conn.pragma_update(None, "key", password)?;
    Ok(())
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "journal_mode", "DELETE")?;
    conn.pragma_update(None, "secure_delete", "ON")?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> AppResult<()> {
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    let version = version as usize;
    if version > MIGRATIONS.len() {
        return Err(AppError::Other(
            "This database was created by a newer version of Budget Analyzer".into(),
        ));
    }
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(version) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (index + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

/// Creates a new encrypted database at `path`. Refuses to touch an existing,
/// non-empty file so a mis-click can never overwrite someone's data.
pub fn create(path: &Path, password: &str) -> AppResult<Connection> {
    validate_password(password)?;
    if path.exists() && std::fs::metadata(path)?.len() > 0 {
        return Err(AppError::BadRequest(
            "A file already exists at this location. Choose another name, or open it instead."
                .into(),
        ));
    }
    check_access(path, false)?;
    let mut conn = Connection::open(path)?;
    apply_key(&conn, password)?;
    configure(&conn)?;
    conn.pragma_update(None, "application_id", APPLICATION_ID)?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// Opens an existing encrypted database, returning `WrongPassword` if the key
/// does not decrypt it (or it isn't one of our files).
pub fn open(path: &Path, password: &str) -> AppResult<Connection> {
    check_access(path, true)?;
    let mut conn = Connection::open(path)?;
    apply_key(&conn, password)?;
    // Reading the schema fails with SQLITE_NOTADB when the key is wrong.
    let check: Result<i64, _> =
        conn.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get(0));
    if check.is_err() {
        return Err(AppError::WrongPassword);
    }
    let app_id: i32 = conn.pragma_query_value(None, "application_id", |r| r.get(0))?;
    if app_id != APPLICATION_ID {
        return Err(AppError::WrongPassword);
    }
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// Re-encrypts the open database with a new password.
pub fn change_password(conn: &Connection, new_password: &str) -> AppResult<()> {
    validate_password(new_password)?;
    conn.pragma_update(None, "rekey", new_password)?;
    Ok(())
}

/// An empty database that exists only in memory, for the demo and tests.
pub fn open_in_memory() -> AppResult<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    // Temporary files would write the data to disk.
    conn.pragma_update(None, "temp_store", "MEMORY")?;
    migrate(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_reports_missing_and_unreadable_files() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("missing.sqlite");
        assert!(matches!(
            open(&missing, "whatever1"),
            Err(AppError::NotFound(_))
        ));

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let path = dir.path().join("locked.sqlite");
            drop(create(&path, "correct horse").unwrap());
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o000)).unwrap();
            let result = open(&path, "correct horse");
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).unwrap();
            assert!(
                matches!(result, Err(AppError::PermissionDenied(_))),
                "{result:?}"
            );
        }
    }

    #[test]
    fn create_open_and_rekey() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("budget.sqlite");

        let conn = create(&path, "correct horse").unwrap();
        conn.execute(
            "INSERT INTO category (name, monthly_limit_cents, type, created_at, updated_at)
             VALUES ('Food', 1000, 'expense', 'x', 'x')",
            [],
        )
        .unwrap();
        drop(conn);

        // The file on disk must not contain plaintext.
        let bytes = std::fs::read(&path).unwrap();
        assert!(!bytes.windows(4).any(|w| w == b"Food"));
        assert!(!bytes.starts_with(b"SQLite format 3"));

        assert!(matches!(
            open(&path, "wrong password"),
            Err(AppError::WrongPassword)
        ));

        let conn = open(&path, "correct horse").unwrap();
        change_password(&conn, "battery staple").unwrap();
        drop(conn);

        assert!(matches!(
            open(&path, "correct horse"),
            Err(AppError::WrongPassword)
        ));
        let conn = open(&path, "battery staple").unwrap();
        let name: String = conn
            .query_row("SELECT name FROM category", [], |r| r.get(0))
            .unwrap();
        assert_eq!(name, "Food");
    }

    #[test]
    fn existing_categories_get_an_empty_description() {
        let mut conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..3] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 3).unwrap();
        conn.execute(
            "INSERT INTO category (name, monthly_limit_cents, type, created_at, updated_at)
             VALUES ('Food', 1000, 'expense', 'x', 'x')",
            [],
        )
        .unwrap();

        migrate(&mut conn).unwrap();
        let categories = crate::categories::list(&conn).unwrap();
        assert_eq!(categories[0].name, "Food");
        assert_eq!(categories[0].description, "");
    }

    #[test]
    fn create_refuses_existing_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("existing.sqlite");
        std::fs::write(&path, b"precious").unwrap();
        assert!(create(&path, "correct horse").is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"precious");
    }

    #[test]
    fn rejects_short_password() {
        let dir = tempfile::tempdir().unwrap();
        assert!(create(&dir.path().join("a.sqlite"), "short").is_err());
    }
}
