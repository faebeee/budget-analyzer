//! Tauri commands invoked from the frontend (`src/lib/api-client.ts`).
//! Data commands run off the main thread and fail with `Locked` until a
//! database file has been unlocked.

use tauri::State;

use crate::analytics::{self, MonthlyAnalytics, YearlyAnalytics};
use crate::backup::{self, BackupInfo, BackupStatus, UpdateBackupSettingsInput};
use crate::categories;
use crate::csv_import::{self, ImportConfig, ImportResult, PersistResult};
use crate::db;
use crate::demo::{self, Language};
use crate::error::{AppError, AppResult};
use crate::goals::{self, CreateGoalInput, Goal, UpdateGoalInput};
use crate::insights::{self, MonthInsights, Subscription};
use crate::models::{
    Category, CreateCategoryInput, CreateTransactionInput, SuggestedCategory, Transaction,
    TransactionSearch, TransactionSearchResult, UpdateCategoryInput, UpdateTransactionInput,
};
use crate::pg_import::{self, PostgresConfig, PostgresImportResult};
use crate::settings::{self, Settings, UpdateSettingsInput};
use crate::transactions;
use crate::vault::{self, DatabaseStatus, OpenDatabase, RecentFile, UnlockInput, Vault};

// ---------------------------------------------------------------------------
// Database file / password management
// ---------------------------------------------------------------------------

fn status(vault: &Vault) -> AppResult<DatabaseStatus> {
    let guard = vault
        .db
        .lock()
        .map_err(|_| AppError::Other("State poisoned".into()))?;
    Ok(match guard.as_ref() {
        Some(db) => DatabaseStatus {
            open: true,
            demo: db.path.is_none(),
            path: db
                .path
                .as_ref()
                .map(|path| path.to_string_lossy().into_owned()),
            has_saved_password: db
                .path
                .as_ref()
                .is_some_and(|path| vault.has_saved_password(path)),
        },
        None => DatabaseStatus {
            open: false,
            demo: false,
            path: None,
            has_saved_password: false,
        },
    })
}

fn set_open(vault: &Vault, db: OpenDatabase) -> AppResult<()> {
    *vault
        .db
        .lock()
        .map_err(|_| AppError::Other("State poisoned".into()))? = Some(db);
    Ok(())
}

/// Stores or removes the keychain entry and records the choice in the recent list.
fn apply_remember(
    vault: &Vault,
    path: &std::path::Path,
    password: &str,
    remember: bool,
) -> AppResult<()> {
    if remember {
        vault::keychain_set(path, password)?;
    } else {
        // Best effort: a missing keychain (e.g. no Secret Service on Linux)
        // must not stop the user from unlocking without "remember".
        let _ = vault::keychain_delete(path);
    }
    vault.remember_recent(path, remember)
}

#[tauri::command(async)]
pub fn database_status(vault: State<Vault>) -> AppResult<DatabaseStatus> {
    status(&vault)
}

#[tauri::command(async)]
pub fn list_recent_files(vault: State<Vault>) -> Vec<RecentFile> {
    vault.read_recent().iter().map(vault::recent_file).collect()
}

#[tauri::command(async)]
pub fn forget_recent_file(vault: State<Vault>, path: String) -> AppResult<()> {
    let path = std::path::PathBuf::from(path);
    let _ = vault::keychain_delete(&path);
    vault.forget_recent(&path)
}

#[tauri::command(async)]
pub fn create_database(
    vault: State<Vault>,
    path: String,
    password: String,
    remember: bool,
) -> AppResult<DatabaseStatus> {
    let path = vault::canonical(&path)?;
    let conn = db::create(&path, &password)?;
    apply_remember(&vault, &path, &password, remember)?;
    set_open(
        &vault,
        OpenDatabase {
            path: Some(path),
            conn,
        },
    )?;
    status(&vault)
}

#[tauri::command(async)]
pub fn open_database(vault: State<Vault>, input: UnlockInput) -> AppResult<DatabaseStatus> {
    let path = vault::canonical(&input.path)?;
    match input.password {
        Some(password) => {
            let conn = db::open(&path, &password)?;
            apply_remember(&vault, &path, &password, input.remember)?;
            set_open(
                &vault,
                OpenDatabase {
                    path: Some(path),
                    conn,
                },
            )?;
        }
        None => {
            let password = vault::keychain_get(&path).ok_or(AppError::WrongPassword)?;
            match db::open(&path, &password) {
                Ok(conn) => {
                    vault.remember_recent(&path, true)?;
                    set_open(
                        &vault,
                        OpenDatabase {
                            path: Some(path),
                            conn,
                        },
                    )?;
                }
                Err(AppError::WrongPassword) => {
                    // Password was changed elsewhere (e.g. on another device):
                    // drop the stale entry so the user is asked again.
                    let _ = vault::keychain_delete(&path);
                    vault.remember_recent(&path, false)?;
                    return Err(AppError::WrongPassword);
                }
                Err(e) => return Err(e),
            }
        }
    }
    status(&vault)
}

/// Opens the demo: sample data in memory. It is not added to the recent files
/// and is gone once it is closed.
#[tauri::command(async)]
pub fn open_demo(vault: State<Vault>, language: Language) -> AppResult<DatabaseStatus> {
    let conn = demo::open(chrono::Local::now().date_naive(), language)?;
    set_open(&vault, OpenDatabase { path: None, conn })?;
    status(&vault)
}

#[tauri::command(async)]
pub fn close_database(vault: State<Vault>) -> AppResult<()> {
    *vault
        .db
        .lock()
        .map_err(|_| AppError::Other("State poisoned".into()))? = None;
    Ok(())
}

#[tauri::command(async)]
pub fn change_password(
    vault: State<Vault>,
    current_password: String,
    new_password: String,
) -> AppResult<()> {
    let mut guard = vault
        .db
        .lock()
        .map_err(|_| AppError::Other("State poisoned".into()))?;
    let db = guard.as_mut().ok_or(AppError::Locked)?;
    let path = db.file()?;
    // Verify the current password independently of the open connection.
    drop(db::open(path, &current_password)?);
    db::change_password(&db.conn, &new_password)?;
    if vault.has_saved_password(path) {
        vault::keychain_set(path, &new_password)?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn set_remember_password(
    vault: State<Vault>,
    remember: bool,
    password: Option<String>,
) -> AppResult<DatabaseStatus> {
    let path = {
        let guard = vault
            .db
            .lock()
            .map_err(|_| AppError::Other("State poisoned".into()))?;
        guard
            .as_ref()
            .ok_or(AppError::Locked)?
            .file()?
            .to_path_buf()
    };
    if remember {
        let password = password
            .ok_or_else(|| AppError::BadRequest("The current password is required".into()))?;
        drop(db::open(&path, &password)?);
        apply_remember(&vault, &path, &password, true)?;
    } else {
        apply_remember(&vault, &path, "", false)?;
    }
    status(&vault)
}

#[tauri::command]
pub async fn import_from_postgres(
    vault: State<'_, Vault>,
    config: PostgresConfig,
) -> AppResult<PostgresImportResult> {
    // The postgres client runs its own Tokio runtime, so it must not run on ours.
    let data = tauri::async_runtime::spawn_blocking(move || pg_import::fetch(&config))
        .await
        .map_err(|e| AppError::Other(e.to_string()))??;
    vault.with_conn(|conn| pg_import::store(conn, data))
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn list_categories(vault: State<Vault>) -> AppResult<Vec<Category>> {
    vault.with_conn(|c| categories::list(c))
}

#[tauri::command(async)]
pub fn get_category(vault: State<Vault>, id: i64) -> AppResult<Category> {
    vault.with_conn(|c| categories::get(c, id))
}

#[tauri::command(async)]
pub fn create_category(vault: State<Vault>, input: CreateCategoryInput) -> AppResult<Category> {
    vault.with_conn(|c| categories::create(c, input))
}

#[tauri::command(async)]
pub fn update_category(
    vault: State<Vault>,
    id: i64,
    input: UpdateCategoryInput,
) -> AppResult<Category> {
    vault.with_conn(|c| categories::update(c, id, input))
}

#[tauri::command(async)]
pub fn delete_category(vault: State<Vault>, id: i64) -> AppResult<Category> {
    vault.with_conn(|c| categories::remove(c, id))
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn list_goals(vault: State<Vault>) -> AppResult<Vec<Goal>> {
    vault.with_conn(|c| goals::list(c))
}

#[tauri::command(async)]
pub fn get_goal(vault: State<Vault>, id: i64) -> AppResult<Goal> {
    vault.with_conn(|c| goals::get(c, id))
}

#[tauri::command(async)]
pub fn create_goal(vault: State<Vault>, input: CreateGoalInput) -> AppResult<Goal> {
    vault.with_conn(|c| goals::create(c, input))
}

#[tauri::command(async)]
pub fn update_goal(vault: State<Vault>, id: i64, input: UpdateGoalInput) -> AppResult<Goal> {
    vault.with_conn(|c| goals::update(c, id, input))
}

#[tauri::command(async)]
pub fn delete_goal(vault: State<Vault>, id: i64) -> AppResult<Goal> {
    vault.with_conn(|c| goals::remove(c, id))
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn list_transactions(
    vault: State<Vault>,
    month: Option<String>,
) -> AppResult<Vec<Transaction>> {
    vault.with_conn(|c| transactions::list(c, month))
}

#[tauri::command(async)]
pub fn search_transactions(
    vault: State<Vault>,
    filter: TransactionSearch,
) -> AppResult<TransactionSearchResult> {
    vault.with_conn(|c| transactions::search(c, filter))
}

#[tauri::command(async)]
pub fn list_transaction_months(vault: State<Vault>) -> AppResult<Vec<String>> {
    vault.with_conn(|c| transactions::available_months(c))
}

#[tauri::command(async)]
pub fn list_transaction_years(vault: State<Vault>) -> AppResult<Vec<String>> {
    vault.with_conn(|c| transactions::available_years(c))
}

#[tauri::command(async)]
pub fn get_transaction(vault: State<Vault>, id: i64) -> AppResult<Transaction> {
    vault.with_conn(|c| transactions::get(c, id))
}

#[tauri::command(async)]
pub fn create_transaction(
    vault: State<Vault>,
    input: CreateTransactionInput,
) -> AppResult<Transaction> {
    vault.with_conn(|c| transactions::create(c, input))
}

#[tauri::command(async)]
pub fn update_transaction(
    vault: State<Vault>,
    id: i64,
    input: UpdateTransactionInput,
) -> AppResult<Transaction> {
    vault.with_conn(|c| transactions::update(c, id, input))
}

#[tauri::command(async)]
pub fn delete_transaction(vault: State<Vault>, id: i64) -> AppResult<Transaction> {
    vault.with_conn(|c| transactions::remove(c, id))
}

#[tauri::command(async)]
pub fn suggest_category(vault: State<Vault>, id: i64) -> AppResult<Option<SuggestedCategory>> {
    vault.with_conn(|c| transactions::suggest_category(c, id))
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn monthly_analytics(
    vault: State<Vault>,
    month: Option<String>,
) -> AppResult<MonthlyAnalytics> {
    vault.with_conn(|c| analytics::monthly(c, month))
}

#[tauri::command(async)]
pub fn yearly_analytics(vault: State<Vault>, year: Option<String>) -> AppResult<YearlyAnalytics> {
    vault.with_conn(|c| analytics::yearly(c, year))
}

#[tauri::command(async)]
pub fn month_insights(vault: State<Vault>, month: Option<String>) -> AppResult<MonthInsights> {
    vault.with_conn(|c| insights::month(c, month))
}

#[tauri::command(async)]
pub fn list_subscriptions(vault: State<Vault>) -> AppResult<Vec<Subscription>> {
    vault.with_conn(|c| insights::subscriptions(c))
}

/// Marks a recurring payment as "not a subscription" (or undoes that).
#[tauri::command(async)]
pub fn set_recurring_ignored(vault: State<Vault>, key: String, ignored: bool) -> AppResult<()> {
    vault.with_conn(|c| settings::set_recurring_ignored(c, &key, ignored))
}

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn import_preview(
    vault: State<Vault>,
    content: String,
    config: ImportConfig,
) -> AppResult<ImportResult> {
    vault.with_conn(|c| csv_import::preview(c, &content, &config))
}

#[tauri::command(async)]
pub fn import_persist(
    vault: State<Vault>,
    content: String,
    config: ImportConfig,
    excluded: Vec<usize>,
) -> AppResult<PersistResult> {
    vault.with_conn(|c| csv_import::persist(c, &content, &config, &excluded))
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn get_settings(vault: State<Vault>) -> AppResult<Settings> {
    vault.with_conn(|c| settings::get(c))
}

#[tauri::command(async)]
pub fn update_settings(vault: State<Vault>, input: UpdateSettingsInput) -> AppResult<Settings> {
    vault.with_conn(|c| settings::update(c, input))
}

// ---------------------------------------------------------------------------
// Backups
// ---------------------------------------------------------------------------

/// Runs `f` with the open database's path while holding the database lock,
/// so no write can happen during a backup or restore.
fn with_open_path<T>(
    vault: &Vault,
    f: impl FnOnce(&mut Option<OpenDatabase>, std::path::PathBuf) -> AppResult<T>,
) -> AppResult<T> {
    let mut guard = vault
        .db
        .lock()
        .map_err(|_| AppError::Other("State poisoned".into()))?;
    let path = guard
        .as_ref()
        .ok_or(AppError::Locked)?
        .file()?
        .to_path_buf();
    f(&mut guard, path)
}

fn backup_folder(
    vault: &Vault,
    path: &std::path::Path,
) -> AppResult<(std::path::PathBuf, usize, bool)> {
    let settings = backup::settings_for(&vault.config_dir()?, path);
    let folder = backup::resolve_folder(&vault.data_dir()?, path, &settings);
    Ok((folder, settings.keep, settings.enabled))
}

#[tauri::command(async)]
pub fn backup_status(vault: State<Vault>) -> AppResult<BackupStatus> {
    with_open_path(&vault, |_, path| {
        backup::status(&vault.data_dir()?, &vault.config_dir()?, &path)
    })
}

#[tauri::command(async)]
pub fn backup_now(vault: State<Vault>) -> AppResult<BackupInfo> {
    with_open_path(&vault, |_, path| {
        let (folder, keep, _) = backup_folder(&vault, &path)?;
        backup::create(&path, &folder, keep, backup::now())
    })
}

/// Makes the daily automatic backup, if it is on and due.
#[tauri::command(async)]
pub fn backup_if_due(vault: State<Vault>) -> AppResult<Option<BackupInfo>> {
    with_open_path(&vault, |_, path| {
        let (folder, keep, enabled) = backup_folder(&vault, &path)?;
        let now = backup::now();
        if !enabled || !backup::is_due(&backup::list(&folder, &path)?, now) {
            return Ok(None);
        }
        backup::create(&path, &folder, keep, now).map(Some)
    })
}

#[tauri::command(async)]
pub fn update_backup_settings(
    vault: State<Vault>,
    input: UpdateBackupSettingsInput,
) -> AppResult<BackupStatus> {
    with_open_path(&vault, |_, path| {
        let config_dir = vault.config_dir()?;
        backup::update_settings(&config_dir, &path, input)?;
        backup::status(&vault.data_dir()?, &config_dir, &path)
    })
}

/// Replaces the database file with a backup. The current file is backed up
/// first, then the database is locked: the restored file opens with the
/// password it had when the backup was made.
#[tauri::command(async)]
pub fn restore_backup(vault: State<Vault>, backup_path: String) -> AppResult<DatabaseStatus> {
    with_open_path(&vault, |db, path| {
        let (folder, keep, _) = backup_folder(&vault, &path)?;
        let source = backup::find(&folder, &path, &backup_path)?;
        let file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        // Copy first: the safety backup below may rotate the chosen one away.
        let staged = path.with_file_name(format!("{file_name}.restoring"));
        std::fs::copy(&source.path, &staged)?;
        if let Err(e) = backup::create(&path, &folder, keep.max(2), backup::now()) {
            let _ = std::fs::remove_file(&staged);
            return Err(e);
        }
        // Close the connection before replacing the file under it.
        *db = None;
        if let Err(e) = std::fs::rename(&staged, &path) {
            let _ = std::fs::remove_file(&staged);
            return Err(e.into());
        }
        Ok(())
    })?;
    status(&vault)
}
