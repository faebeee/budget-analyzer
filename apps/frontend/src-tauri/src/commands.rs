//! Tauri commands invoked from the frontend (`src/lib/api-client.ts`).
//! Data commands run off the main thread and fail with `Locked` until a
//! database file has been unlocked.

use serde::Serialize;
use tauri::State;

use crate::analytics::{self, MonthlyAnalytics, YearlyAnalytics};
use crate::backup::{self, BackupInfo, BackupStatus, UpdateBackupSettingsInput};
use crate::categories;
use crate::crash;
use crate::csv_detect::{self, Detection};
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
use crate::rules::{self, CategoryRule, CategoryRuleInput};
use crate::settings::{self, Settings, UpdateSettingsInput};
use crate::transactions;
use crate::vault::{
    self, DatabaseStatus, MigrationChoice, OpenDatabase, RecentFile, UnlockInput, UnlockResult,
    Vault,
};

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

/// Opens the file; one from an older version of the app is only migrated if
/// the user confirmed it, after a backup, which is returned.
fn open_file(
    vault: &Vault,
    path: &std::path::Path,
    password: &str,
    migrate: Option<MigrationChoice>,
) -> AppResult<(rusqlite::Connection, Option<BackupInfo>)> {
    let Some(choice) = migrate else {
        return Ok((db::open(path, password)?, None));
    };
    let mut made = None;
    let conn = db::open_and_migrate(path, password, |app_version| {
        if choice == MigrationChoice::Backup {
            let (folder, _, _) = backup_folder(vault, path)?;
            let info = backup::create_before_update(path, &folder, app_version, backup::now())?;
            made = Some(info);
        }
        Ok(())
    })?;
    Ok((conn, made))
}

/// Where backups of this file go. Works while it is still locked.
#[tauri::command(async)]
pub fn locate_backup_folder(vault: State<Vault>, path: String) -> AppResult<String> {
    let path = vault::canonical(&path)?;
    let (folder, _, _) = backup_folder(&vault, &path)?;
    Ok(folder.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn open_database(vault: State<Vault>, input: UnlockInput) -> AppResult<UnlockResult> {
    let path = vault::canonical(&input.path)?;
    let backup = match input.password {
        Some(password) => {
            let (conn, backup) = open_file(&vault, &path, &password, input.migrate)?;
            apply_remember(&vault, &path, &password, input.remember)?;
            set_open(
                &vault,
                OpenDatabase {
                    path: Some(path),
                    conn,
                },
            )?;
            backup
        }
        None => {
            let password = vault::keychain_get(&path).ok_or(AppError::WrongPassword)?;
            match open_file(&vault, &path, &password, input.migrate) {
                Ok((conn, backup)) => {
                    vault.remember_recent(&path, true)?;
                    set_open(
                        &vault,
                        OpenDatabase {
                            path: Some(path),
                            conn,
                        },
                    )?;
                    backup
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
    };
    Ok(UnlockResult {
        status: status(&vault)?,
        backup,
    })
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
pub fn list_category_rules(vault: State<Vault>) -> AppResult<Vec<CategoryRule>> {
    vault.with_conn(|c| rules::list(c))
}

#[tauri::command(async)]
pub fn create_category_rule(
    vault: State<Vault>,
    input: CategoryRuleInput,
) -> AppResult<CategoryRule> {
    vault.with_conn(|c| rules::create(c, input))
}

#[tauri::command(async)]
pub fn update_category_rule(
    vault: State<Vault>,
    id: i64,
    input: CategoryRuleInput,
) -> AppResult<CategoryRule> {
    vault.with_conn(|c| rules::update(c, id, input))
}

#[tauri::command(async)]
pub fn delete_category_rule(vault: State<Vault>, id: i64) -> AppResult<CategoryRule> {
    vault.with_conn(|c| rules::remove(c, id))
}

/// Gives transactions without a category the one of the rule that matches.
#[tauri::command(async)]
pub fn apply_category_rules(vault: State<Vault>) -> AppResult<usize> {
    vault.with_conn(rules::apply)
}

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

/// Which preset fits a CSV file or, if none does, the settings to read it.
#[tauri::command(async)]
pub fn import_detect(content: String, presets: Vec<ImportConfig>) -> Detection {
    csv_detect::detect(&content, &presets)
}

/// The column names of a CSV file, without importing anything.
#[tauri::command(async)]
pub fn import_columns(
    content: String,
    delimiter: String,
    header_row_index: usize,
) -> AppResult<Vec<String>> {
    csv_import::columns(&content, Some(&delimiter), header_row_index)
}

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

// ---------------------------------------------------------------------------
// Problem reports
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    version: String,
    os: &'static str,
    arch: &'static str,
    webview: Option<String>,
}

#[tauri::command]
pub fn system_info<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> SystemInfo {
    SystemInfo {
        version: app.package_info().version.to_string(),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        webview: tauri::webview_version().ok(),
    }
}

/// The crash the user has neither reported nor dismissed yet, if any.
#[tauri::command(async)]
pub fn last_crash(vault: State<Vault>) -> AppResult<Option<crash::Crash>> {
    Ok(crash::last(&vault.data_dir()?))
}

#[tauri::command(async)]
pub fn clear_crash(vault: State<Vault>) -> AppResult<()> {
    crash::clear(&vault.data_dir()?)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use tauri::test::{mock_app, MockRuntime};
    use tauri::{App, Manager};
    use tempfile::TempDir;

    use super::*;

    const PASSWORD: &str = "correct horse";

    /// The commands of an app with its own folders and no window.
    struct Fixture {
        app: App<MockRuntime>,
        dir: TempDir,
    }

    impl Fixture {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let vault = Vault::default();
            *vault.config_dir.lock().unwrap() = Some(dir.path().join("config"));
            *vault.data_dir.lock().unwrap() = Some(dir.path().join("data"));
            let app = mock_app();
            app.manage(vault);
            Self { app, dir }
        }

        /// With a new, open database.
        fn with_database(remember: bool) -> Self {
            let fixture = Self::new();
            create_database(
                fixture.vault(),
                fixture.path_string(),
                PASSWORD.into(),
                remember,
            )
            .unwrap();
            fixture
        }

        fn vault(&self) -> State<'_, Vault> {
            self.app.state()
        }

        fn path(&self) -> PathBuf {
            let dir = std::fs::canonicalize(self.dir.path()).unwrap();
            dir.join("budget.sqlite")
        }

        fn path_string(&self) -> String {
            self.path().to_string_lossy().into_owned()
        }

        fn open(
            &self,
            password: Option<&str>,
            migrate: Option<MigrationChoice>,
        ) -> AppResult<UnlockResult> {
            let input = UnlockInput {
                path: self.path_string(),
                password: password.map(Into::into),
                remember: false,
                migrate,
            };
            open_database(self.vault(), input)
        }

        fn is_open(&self) -> bool {
            database_status(self.vault()).unwrap().open
        }

        fn backup_dir(&self) -> PathBuf {
            locate_backup_folder(self.vault(), self.path_string())
                .unwrap()
                .into()
        }

        fn backups(&self) -> Vec<BackupInfo> {
            backup::list(&self.backup_dir(), &self.path()).unwrap()
        }

        fn add_category(&self, name: &str) {
            let input = serde_json::json!({ "name": name, "monthlyLimit": 1, "type": "expense" });
            create_category(self.vault(), serde_json::from_value(input).unwrap()).unwrap();
        }

        fn category_names(&self) -> Vec<String> {
            let categories = list_categories(self.vault()).unwrap();
            categories.into_iter().map(|c| c.name).collect()
        }
    }

    #[test]
    fn create_lock_and_unlock() {
        let f = Fixture::with_database(false);
        let status = database_status(f.vault()).unwrap();
        assert!(status.open && !status.demo && !status.has_saved_password);
        assert_eq!(status.path, Some(f.path_string()));
        assert_eq!(list_recent_files(f.vault())[0].name, "budget.sqlite");
        f.add_category("Food");

        close_database(f.vault()).unwrap();
        assert!(!f.is_open());
        assert!(matches!(list_categories(f.vault()), Err(AppError::Locked)));

        assert!(matches!(
            f.open(Some("wrong password"), None),
            Err(AppError::WrongPassword)
        ));
        assert!(!f.is_open());
        f.open(Some(PASSWORD), None).unwrap();
        assert_eq!(f.category_names(), ["Food"]);
    }

    #[test]
    fn an_old_file_is_backed_up_and_updated_only_after_confirming() {
        let f = Fixture::new();
        db::tests::create_old_file(&f.path(), PASSWORD);
        let original = std::fs::read(f.path()).unwrap();

        assert!(matches!(
            f.open(Some(PASSWORD), None),
            Err(AppError::MigrationRequired)
        ));
        assert!(!f.is_open());
        assert_eq!(std::fs::read(f.path()).unwrap(), original);
        assert!(f.backups().is_empty());

        let made = f
            .open(Some(PASSWORD), Some(MigrationChoice::Backup))
            .unwrap()
            .backup
            .unwrap();
        assert_eq!(f.category_names(), ["Food"]);
        let backups = f.backups();
        assert_eq!(backups.len(), 1);
        assert_eq!(backups[0].path, made.path);
        assert!(made.name.starts_with("backup_budget-0.5.0-"));
        assert_eq!(std::fs::read(&backups[0].path).unwrap(), original);
    }

    #[test]
    fn restoring_the_copy_from_before_an_update_brings_the_old_file_back() {
        let f = Fixture::new();
        db::tests::create_old_file(&f.path(), PASSWORD);
        let original = std::fs::read(f.path()).unwrap();
        let result = f.open(Some(PASSWORD), Some(MigrationChoice::Backup));
        let made = result.unwrap().backup.unwrap();
        f.add_category("After");

        restore_backup(f.vault(), made.path).unwrap();
        assert_eq!(std::fs::read(f.path()).unwrap(), original);
        // Left as it is, for the older version of the app.
        assert!(matches!(
            f.open(Some(PASSWORD), None),
            Err(AppError::MigrationRequired)
        ));
        assert_eq!(std::fs::read(f.path()).unwrap(), original);
        assert_eq!(f.backups().len(), 2);
    }

    #[test]
    fn a_failing_backup_stops_the_update() {
        let f = Fixture::new();
        db::tests::create_old_file(&f.path(), PASSWORD);
        let original = std::fs::read(f.path()).unwrap();
        // A file where the backup folder should be.
        let folder = f.backup_dir();
        std::fs::create_dir_all(folder.parent().unwrap()).unwrap();
        std::fs::write(&folder, "in the way").unwrap();

        assert!(f
            .open(Some(PASSWORD), Some(MigrationChoice::Backup))
            .is_err());
        assert!(!f.is_open());
        assert_eq!(std::fs::read(f.path()).unwrap(), original);

        f.open(Some(PASSWORD), Some(MigrationChoice::SkipBackup))
            .unwrap();
        assert_eq!(f.category_names(), ["Food"]);
    }

    #[test]
    fn a_remembered_password_unlocks_and_follows_password_changes() {
        let f = Fixture::with_database(true);
        close_database(f.vault()).unwrap();
        assert!(f.open(None, None).unwrap().status.has_saved_password);

        assert!(matches!(
            change_password(f.vault(), "wrong password".into(), "battery staple".into()),
            Err(AppError::WrongPassword)
        ));
        change_password(f.vault(), PASSWORD.into(), "battery staple".into()).unwrap();
        close_database(f.vault()).unwrap();
        f.open(None, None).unwrap();

        // Turned off, it is gone.
        let status = set_remember_password(f.vault(), false, None).unwrap();
        assert!(!status.has_saved_password);
        close_database(f.vault()).unwrap();
        assert!(matches!(f.open(None, None), Err(AppError::WrongPassword)));
    }

    #[test]
    fn an_outdated_saved_password_is_dropped() {
        let f = Fixture::with_database(true);
        close_database(f.vault()).unwrap();
        // The password was changed on another device.
        vault::keychain_set(&f.path(), "an older one").unwrap();
        assert!(matches!(f.open(None, None), Err(AppError::WrongPassword)));
        assert_eq!(vault::keychain_get(&f.path()), None);
        assert!(!list_recent_files(f.vault())[0].has_saved_password);
    }

    #[test]
    fn remembering_needs_the_right_password() {
        let f = Fixture::with_database(false);
        assert!(set_remember_password(f.vault(), true, None).is_err());
        assert!(set_remember_password(f.vault(), true, Some("wrong password".into())).is_err());
        assert_eq!(vault::keychain_get(&f.path()), None);
        let status = set_remember_password(f.vault(), true, Some(PASSWORD.into())).unwrap();
        assert!(status.has_saved_password);

        forget_recent_file(f.vault(), f.path_string()).unwrap();
        assert_eq!(vault::keychain_get(&f.path()), None);
        assert!(list_recent_files(f.vault()).is_empty());
    }

    #[test]
    fn the_demo_has_data_but_no_file() {
        let f = Fixture::new();
        let status = open_demo(f.vault(), Language::En).unwrap();
        assert!(status.open && status.demo && status.path.is_none());
        assert!(!f.category_names().is_empty());
        assert!(matches!(backup_now(f.vault()), Err(AppError::Demo)));
        assert!(matches!(
            change_password(f.vault(), PASSWORD.into(), "battery staple".into()),
            Err(AppError::Demo)
        ));
        assert!(list_recent_files(f.vault()).is_empty());
    }

    #[test]
    fn automatic_backups_run_once_a_day_when_enabled() {
        let f = Fixture::with_database(false);
        let off = UpdateBackupSettingsInput {
            enabled: Some(false),
            ..Default::default()
        };
        assert!(!update_backup_settings(f.vault(), off).unwrap().enabled);
        assert!(backup_if_due(f.vault()).unwrap().is_none());

        let on = UpdateBackupSettingsInput {
            enabled: Some(true),
            ..Default::default()
        };
        update_backup_settings(f.vault(), on).unwrap();
        assert!(backup_if_due(f.vault()).unwrap().is_some());
        assert!(backup_if_due(f.vault()).unwrap().is_none());
        assert_eq!(backup_status(f.vault()).unwrap().backups.len(), 1);
    }

    #[test]
    fn restoring_keeps_the_current_data_as_a_backup_and_locks() {
        let f = Fixture::with_database(false);
        f.add_category("Before");
        let yesterday = backup::now() - chrono::Duration::days(1);
        let old = backup::create(&f.path(), &f.backup_dir(), 10, yesterday).unwrap();
        f.add_category("After");
        let current = std::fs::read(f.path()).unwrap();

        let elsewhere = f.dir.path().join("other.sqlite");
        assert!(matches!(
            restore_backup(f.vault(), elsewhere.to_string_lossy().into_owned()),
            Err(AppError::NotFound(_))
        ));
        assert!(f.is_open());

        assert!(!restore_backup(f.vault(), old.path).unwrap().open);
        assert_eq!(std::fs::read(&f.backups()[0].path).unwrap(), current);
        f.open(Some(PASSWORD), None).unwrap();
        assert_eq!(f.category_names(), ["Before"]);
    }
}
