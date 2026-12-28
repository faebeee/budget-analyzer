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
/// have run. Append new entries; never edit existing ones. Existing files are
/// only migrated once the user confirms it (see `open_and_migrate`).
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
    r#"
CREATE TABLE category_rule (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    text        TEXT    NOT NULL,
    category_id INTEGER NOT NULL REFERENCES category (id) ON DELETE CASCADE,
    created_at  TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL
);

CREATE INDEX idx_category_rule_category ON category_rule (category_id);
"#,
];

/// For each migration but the last: the newest release of the app that opens
/// a file with only the migrations up to it. Names the backup made before an
/// update. When you append a migration, add the latest release here.
const LAST_APP_VERSIONS: [&str; MIGRATIONS.len() - 1] = ["0.4.1", "0.4.1", "0.5.0", "0.8.0"];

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

/// How many of `MIGRATIONS` have run. Fails for files from a newer app.
fn applied_migrations(conn: &Connection) -> AppResult<usize> {
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    let version = version as usize;
    if version > MIGRATIONS.len() {
        return Err(AppError::Other(
            "This database was created by a newer version of Budget Analyzer".into(),
        ));
    }
    Ok(version)
}

/// Runs the pending migrations in one transaction: all of them, or none.
fn migrate(conn: &mut Connection) -> AppResult<()> {
    let applied = applied_migrations(conn)?;
    if applied == MIGRATIONS.len() {
        return Ok(());
    }
    let tx = conn.transaction()?;
    for sql in &MIGRATIONS[applied..] {
        tx.execute_batch(sql)?;
    }
    tx.pragma_update(None, "user_version", MIGRATIONS.len() as i64)?;
    tx.commit()?;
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
/// does not decrypt it (or it isn't one of our files). Never migrates.
fn unlock(path: &Path, password: &str) -> AppResult<Connection> {
    check_access(path, true)?;
    let conn = Connection::open(path)?;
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
    Ok(conn)
}

/// Opens an existing database that is up to date. One from an older version
/// of the app is left as it is and reported as `MigrationRequired`.
pub fn open(path: &Path, password: &str) -> AppResult<Connection> {
    let conn = unlock(path, password)?;
    if applied_migrations(&conn)? < MIGRATIONS.len() {
        return Err(AppError::MigrationRequired);
    }
    Ok(conn)
}

/// Opens a database and migrates it. Call it only after the user confirmed.
/// `before` runs first if there is something to migrate, to make a backup. It
/// gets the newest app version that opens the file as it is now. If it fails,
/// the file stays as it is.
pub fn open_and_migrate(
    path: &Path,
    password: &str,
    before: impl FnOnce(&str) -> AppResult<()>,
) -> AppResult<Connection> {
    let mut conn = unlock(path, password)?;
    let applied = applied_migrations(&conn)?;
    if applied < MIGRATIONS.len() {
        before(LAST_APP_VERSIONS[applied.saturating_sub(1)])?;
        migrate(&mut conn)?;
    }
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
pub(crate) mod tests {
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
    fn files_from_0_8_get_category_rules_and_keep_their_data() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("budget.sqlite");
        let conn = Connection::open(&path).unwrap();
        apply_key(&conn, "correct horse").unwrap();
        configure(&conn).unwrap();
        conn.pragma_update(None, "application_id", APPLICATION_ID)
            .unwrap();
        for sql in &MIGRATIONS[..4] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 4).unwrap();
        conn.execute_batch(
            r#"INSERT INTO category
                 (name, monthly_limit_cents, type, description, created_at, updated_at)
               VALUES ('Food', 1000, 'expense', 'Weekly shop', 'x', 'x');
               INSERT INTO "transaction"
                 (date, amount_cents, description, category_id, created_at, updated_at)
               VALUES ('2026-12-01T00:00:00', -500, 'Migros', 1, 'x', 'x'),
                      ('2026-12-02T00:00:00', -700, 'Migros', NULL, 'x', 'x');"#,
        )
        .unwrap();
        drop(conn);

        assert!(matches!(
            open(&path, "correct horse"),
            Err(AppError::MigrationRequired)
        ));
        let mut conn = open_and_migrate(&path, "correct horse", |version| {
            assert_eq!(version, "0.8.0");
            Ok(())
        })
        .unwrap();
        assert_eq!(
            crate::categories::get(&conn, 1).unwrap().description,
            "Weekly shop"
        );
        assert_eq!(crate::transactions::get(&conn, 1).unwrap().amount, -5.0);
        assert!(crate::rules::list(&conn).unwrap().is_empty());
        let input = crate::rules::CategoryRuleInput {
            text: "Migros".into(),
            category_id: 1,
        };
        crate::rules::create(&conn, input).unwrap();
        assert_eq!(crate::rules::apply(&mut conn).unwrap(), 1);
    }

    /// A file as the app left it when only the first 3 migrations existed.
    pub(crate) fn create_old_file(path: &Path, password: &str) {
        let conn = Connection::open(path).unwrap();
        apply_key(&conn, password).unwrap();
        configure(&conn).unwrap();
        conn.pragma_update(None, "application_id", APPLICATION_ID)
            .unwrap();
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
    }

    #[test]
    fn old_files_are_only_migrated_on_request() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("old.sqlite");
        let copy = dir.path().join("copy.sqlite");
        create_old_file(&path, "correct horse");
        let original = std::fs::read(&path).unwrap();

        assert!(matches!(
            open(&path, "correct horse"),
            Err(AppError::MigrationRequired)
        ));
        // A wrong password is reported as such, not as an old file.
        assert!(matches!(
            open(&path, "wrong password"),
            Err(AppError::WrongPassword)
        ));
        // Without the backup, there is no migration either.
        let failed = open_and_migrate(&path, "correct horse", |_| {
            Err(AppError::Other("disk full".into()))
        });
        assert!(failed.is_err());
        assert_eq!(std::fs::read(&path).unwrap(), original);

        let conn = open_and_migrate(&path, "correct horse", |version| {
            assert_eq!(version, "0.5.0");
            std::fs::copy(&path, &copy)?;
            Ok(())
        })
        .unwrap();
        assert_eq!(crate::categories::list(&conn).unwrap()[0].name, "Food");
        drop(conn);
        assert_eq!(std::fs::read(&copy).unwrap(), original);

        // Up to date now: opens as usual and asks for no backup again.
        drop(open(&path, "correct horse").unwrap());
        open_and_migrate(&path, "correct horse", |_| panic!("nothing to migrate")).unwrap();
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
