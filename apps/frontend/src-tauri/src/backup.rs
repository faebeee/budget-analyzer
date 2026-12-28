//! Automatic backups of the open database file.
//!
//! A backup is a byte-for-byte copy of the encrypted `.sqlite` file, so it
//! stays encrypted with the password the database had at that moment. Copies
//! are made while holding the database lock, when no write is in progress
//! (the rollback journal is gone once a write commits), so every copy is a
//! consistent database.
//!
//! Backup settings are per device and per database file (the folder is a
//! local path), so they live in `backups.json` in the app config directory,
//! not inside the database.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDateTime};
use serde::{Deserialize, Deserializer, Serialize};

use crate::error::{AppError, AppResult};

const SETTINGS_FILE: &str = "backups.json";
const DEFAULT_KEEP: usize = 10;
const MAX_KEEP: usize = 100;
/// An automatic backup is due once the newest one is older than this.
const BACKUP_INTERVAL_HOURS: i64 = 23;
const NAME_TIME_FORMAT: &str = "%Y-%m-%d %H%M%S";
const EXTENSION: &str = "sqlite";
/// `backup_<file>-<app version>-<time>.sqlite`: made before the database is
/// updated, to go back to that version of the app. Never deleted by the app.
const UPDATE_PREFIX: &str = "backup_";
const UPDATE_TIME_FORMAT: &str = "%Y-%m-%d_%H%M%S";
const UPDATE_TIME_LENGTH: usize = "2026-01-31_235959".len();

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSettings {
    /// `None`: the default folder in the app's own data directory.
    #[serde(default)]
    pub folder: Option<PathBuf>,
    #[serde(default = "default_keep")]
    pub keep: usize,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
}

fn default_keep() -> usize {
    DEFAULT_KEEP
}

fn default_enabled() -> bool {
    true
}

impl Default for BackupSettings {
    fn default() -> Self {
        Self {
            folder: None,
            keep: DEFAULT_KEEP,
            enabled: true,
        }
    }
}

/// Distinguishes a missing field from an explicit `null`.
fn double_option<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateBackupSettingsInput {
    /// `null` resets to the default folder.
    #[serde(default, deserialize_with = "double_option")]
    pub folder: Option<Option<String>>,
    pub keep: Option<usize>,
    pub enabled: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub path: String,
    pub name: String,
    /// Local time the backup was made, `YYYY-MM-DDTHH:MM:SS`.
    pub created_at: String,
    pub size: u64,
    /// For one made before an update: the newest app version that opens it.
    pub app_version: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupStatus {
    pub enabled: bool,
    pub folder: String,
    pub is_default_folder: bool,
    pub keep: usize,
    /// Newest first.
    pub backups: Vec<BackupInfo>,
}

fn settings_path(config_dir: &Path) -> PathBuf {
    config_dir.join(SETTINGS_FILE)
}

fn read_all(config_dir: &Path) -> HashMap<String, BackupSettings> {
    std::fs::read(settings_path(config_dir))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn settings_for(config_dir: &Path, db_path: &Path) -> BackupSettings {
    read_all(config_dir)
        .remove(&db_path.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn write_settings(config_dir: &Path, db_path: &Path, settings: &BackupSettings) -> AppResult<()> {
    let mut all = read_all(config_dir);
    all.insert(db_path.to_string_lossy().into_owned(), settings.clone());
    std::fs::create_dir_all(config_dir)?;
    let json = serde_json::to_vec_pretty(&all).map_err(|e| AppError::Other(e.to_string()))?;
    std::fs::write(settings_path(config_dir), json)?;
    Ok(())
}

/// FNV-1a: a hash that stays the same across Rust versions, so the default
/// folder of a database never moves.
fn stable_hash(value: &str) -> u64 {
    value.bytes().fold(0xcbf2_9ce4_8422_2325, |hash, byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3)
    })
}

fn stem(db_path: &Path) -> String {
    db_path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "budget".into())
}

/// `<app data>/backups/<file name>-<hash of its path>`: one folder per
/// database, so two files called `budget.sqlite` never share backups.
pub fn default_folder(data_dir: &Path, db_path: &Path) -> PathBuf {
    let hash = stable_hash(&db_path.to_string_lossy()) & 0xffff_ffff;
    data_dir
        .join("backups")
        .join(format!("{}-{hash:08x}", stem(db_path)))
}

pub fn resolve_folder(data_dir: &Path, db_path: &Path, settings: &BackupSettings) -> PathBuf {
    settings
        .folder
        .clone()
        .unwrap_or_else(|| default_folder(data_dir, db_path))
}

fn io_error(error: std::io::Error, path: &Path) -> AppError {
    if crate::db::is_permission_denied(&error) {
        AppError::PermissionDenied(path.display().to_string())
    } else {
        AppError::Io(error)
    }
}

/// When a backup with this file name was made and, if it was made before an
/// update, for which version. `None` if it is no backup of `stem`.
fn parse_name(name: &str, stem: &str) -> Option<(NaiveDateTime, Option<String>)> {
    let name = name.strip_suffix(&format!(".{EXTENSION}"))?;
    if let Some(time) = name.strip_prefix(&format!("{stem} ")) {
        let time = NaiveDateTime::parse_from_str(time, NAME_TIME_FORMAT).ok()?;
        return Some((time, None));
    }
    let rest = name.strip_prefix(&format!("{UPDATE_PREFIX}{stem}-"))?;
    let (version, time) = rest.split_at_checked(rest.len().checked_sub(UPDATE_TIME_LENGTH)?)?;
    let version = version.strip_suffix('-')?;
    // Or it belongs to another database, whose name starts like this one.
    let numbers: Vec<_> = version.split('.').collect();
    if numbers.len() != 3 || numbers.iter().any(|n| n.parse::<u32>().is_err()) {
        return None;
    }
    let time = NaiveDateTime::parse_from_str(time, UPDATE_TIME_FORMAT).ok()?;
    Some((time, Some(version.to_string())))
}

/// Backups of `db_path` in `folder`, newest first. Only files named like our
/// backups count, so other files in a shared folder are never touched.
pub fn list(folder: &Path, db_path: &Path) -> AppResult<Vec<BackupInfo>> {
    let stem = stem(db_path);
    let entries = match std::fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(io_error(e, folder)),
    };
    let mut backups: Vec<(NaiveDateTime, BackupInfo)> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let (created, app_version) = parse_name(&name, &stem)?;
            let metadata = entry.metadata().ok().filter(|m| m.is_file())?;
            Some((
                created,
                BackupInfo {
                    path: entry.path().to_string_lossy().into_owned(),
                    name,
                    created_at: created.format("%Y-%m-%dT%H:%M:%S").to_string(),
                    size: metadata.len(),
                    app_version,
                },
            ))
        })
        .collect();
    backups.sort_by_key(|b| std::cmp::Reverse(b.0));
    Ok(backups.into_iter().map(|(_, info)| info).collect())
}

/// Copies the database into `folder` as `name`.
fn copy(
    db_path: &Path,
    folder: &Path,
    name: String,
    now: NaiveDateTime,
    app_version: Option<&str>,
) -> AppResult<BackupInfo> {
    std::fs::create_dir_all(folder).map_err(|e| io_error(e, folder))?;
    let target = folder.join(&name);
    if !target.exists() {
        // Copy under a name that doesn't look like a backup, then rename, so
        // an interrupted copy never shows up as a (broken) backup.
        let partial = folder.join(format!("{name}.partial"));
        std::fs::copy(db_path, &partial).map_err(|e| io_error(e, folder))?;
        std::fs::rename(&partial, &target).map_err(|e| io_error(e, folder))?;
    }
    let size = std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
    Ok(BackupInfo {
        path: target.to_string_lossy().into_owned(),
        name,
        created_at: now.format("%Y-%m-%dT%H:%M:%S").to_string(),
        size,
        app_version: app_version.map(Into::into),
    })
}

/// Copies the database into `folder` and deletes the oldest backups beyond
/// `keep`. Must be called while no write is in progress.
pub fn create(
    db_path: &Path,
    folder: &Path,
    keep: usize,
    now: NaiveDateTime,
) -> AppResult<BackupInfo> {
    let time = now.format(NAME_TIME_FORMAT);
    let name = format!("{} {time}.{EXTENSION}", stem(db_path));
    let info = copy(db_path, folder, name, now, None)?;
    let backups = list(folder, db_path)?;
    let regular = backups.iter().filter(|b| b.app_version.is_none());
    for old in regular.skip(keep.max(1)) {
        let _ = std::fs::remove_file(&old.path);
    }
    Ok(info)
}

/// Copies the database before it is updated. `app_version` is the one to go
/// back to with this copy.
pub fn create_before_update(
    db_path: &Path,
    folder: &Path,
    app_version: &str,
    now: NaiveDateTime,
) -> AppResult<BackupInfo> {
    let time = now.format(UPDATE_TIME_FORMAT);
    let name = format!(
        "{UPDATE_PREFIX}{}-{app_version}-{time}.{EXTENSION}",
        stem(db_path)
    );
    copy(db_path, folder, name, now, Some(app_version))
}

/// Whether an automatic backup should run: the newest one is old. Those made
/// before an update don't count, as they hold the data from before it.
pub fn is_due(backups: &[BackupInfo], now: NaiveDateTime) -> bool {
    match backups.iter().find(|b| b.app_version.is_none()) {
        None => true,
        Some(newest) => NaiveDateTime::parse_from_str(&newest.created_at, "%Y-%m-%dT%H:%M:%S")
            .map(|created| (now - created).num_hours() >= BACKUP_INTERVAL_HOURS)
            .unwrap_or(true),
    }
}

pub fn now() -> NaiveDateTime {
    Local::now().naive_local()
}

pub fn status(data_dir: &Path, config_dir: &Path, db_path: &Path) -> AppResult<BackupStatus> {
    let settings = settings_for(config_dir, db_path);
    let folder = resolve_folder(data_dir, db_path, &settings);
    Ok(BackupStatus {
        enabled: settings.enabled,
        is_default_folder: settings.folder.is_none(),
        keep: settings.keep,
        backups: list(&folder, db_path)?,
        folder: folder.to_string_lossy().into_owned(),
    })
}

pub fn update_settings(
    config_dir: &Path,
    db_path: &Path,
    input: UpdateBackupSettingsInput,
) -> AppResult<BackupSettings> {
    let mut settings = settings_for(config_dir, db_path);
    if let Some(folder) = input.folder {
        settings.folder = match folder {
            Some(folder) if !folder.trim().is_empty() => {
                let folder = PathBuf::from(folder.trim());
                if !folder.is_absolute() {
                    return Err(AppError::BadRequest(
                        "Choose a folder with a full path".into(),
                    ));
                }
                Some(folder)
            }
            _ => None,
        };
    }
    if let Some(keep) = input.keep {
        if keep == 0 || keep > MAX_KEEP {
            return Err(AppError::BadRequest(format!(
                "Keep between 1 and {MAX_KEEP} backups"
            )));
        }
        settings.keep = keep;
    }
    if let Some(enabled) = input.enabled {
        settings.enabled = enabled;
    }
    write_settings(config_dir, db_path, &settings)?;
    Ok(settings)
}

/// Checks that `path` is one of the listed backups of this database.
pub fn find(folder: &Path, db_path: &Path, path: &str) -> AppResult<BackupInfo> {
    list(folder, db_path)?
        .into_iter()
        .find(|b| b.path == path)
        .ok_or_else(|| AppError::NotFound("This backup no longer exists".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(value: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(value, "%Y-%m-%d %H:%M:%S").unwrap()
    }

    #[test]
    fn creates_lists_and_rotates_backups() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("budget.sqlite");
        std::fs::write(&db, b"encrypted bytes").unwrap();
        let folder = dir.path().join("backups");
        // Unrelated files in the folder are left alone.
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("notes.txt"), b"keep me").unwrap();
        std::fs::write(folder.join("other 2026-01-01 000000.sqlite"), b"x").unwrap();

        for day in 1..=4 {
            create(&db, &folder, 3, at(&format!("2026-01-0{day} 10:00:00"))).unwrap();
        }
        let backups = list(&folder, &db).unwrap();
        let names: Vec<_> = backups.iter().map(|b| b.name.as_str()).collect();
        assert_eq!(
            names,
            vec![
                "budget 2026-01-04 100000.sqlite",
                "budget 2026-01-03 100000.sqlite",
                "budget 2026-01-02 100000.sqlite",
            ]
        );
        assert_eq!(std::fs::read(&backups[0].path).unwrap(), b"encrypted bytes");
        assert!(folder.join("notes.txt").exists());
        assert!(folder.join("other 2026-01-01 000000.sqlite").exists());
    }

    #[test]
    fn backup_of_an_encrypted_database_opens_with_its_password() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("budget.sqlite");
        let conn = crate::db::create(&db, "correct horse").unwrap();
        conn.execute(
            "INSERT INTO setting (key, value) VALUES ('currency', 'CHF')",
            [],
        )
        .unwrap();
        let folder = dir.path().join("backups");
        let info = create(&db, &folder, 5, at("2026-01-01 10:00:00")).unwrap();
        drop(conn);

        let copy = crate::db::open(Path::new(&info.path), "correct horse").unwrap();
        let currency: String = copy
            .query_row(
                "SELECT value FROM setting WHERE key = 'currency'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(currency, "CHF");
        assert!(matches!(
            crate::db::open(Path::new(&info.path), "wrong password"),
            Err(AppError::WrongPassword)
        ));
    }

    #[test]
    fn due_after_a_day() {
        assert!(is_due(&[], at("2026-01-01 10:00:00")));
        let backup = BackupInfo {
            path: String::new(),
            name: String::new(),
            created_at: "2026-01-01T10:00:00".into(),
            size: 1,
            app_version: None,
        };
        assert!(!is_due(
            std::slice::from_ref(&backup),
            at("2026-01-02 08:00:00")
        ));
        assert!(is_due(&[backup], at("2026-01-02 09:00:00")));
    }

    #[test]
    fn copies_from_before_an_update_are_listed_and_kept() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("budget.sqlite");
        std::fs::write(&db, b"old format").unwrap();
        let folder = dir.path().join("backups");
        let info = create_before_update(&db, &folder, "0.8.0", at("2025-12-28 14:05:09")).unwrap();
        assert_eq!(info.name, "backup_budget-0.8.0-2025-12-28_140509.sqlite");
        assert!(is_due(
            &list(&folder, &db).unwrap(),
            at("2025-12-28 14:06:00")
        ));

        // More regular backups than are kept: only those are deleted.
        for day in 1..=4 {
            create(&db, &folder, 2, at(&format!("2026-01-0{day} 10:00:00"))).unwrap();
        }
        // Databases whose names start alike don't share them.
        let other = dir.path().join("budget-2.sqlite");
        std::fs::write(&other, b"other").unwrap();
        create_before_update(&other, &folder, "0.8.0", at("2026-02-01 10:00:00")).unwrap();
        std::fs::write(folder.join("backup_budget-é.sqlite"), b"x").unwrap();

        let backups = list(&folder, &db).unwrap();
        assert_eq!(backups.len(), 3);
        assert_eq!(backups[2].name, info.name);
        assert_eq!(backups[2].app_version.as_deref(), Some("0.8.0"));
        assert_eq!(backups[2].created_at, "2025-12-28T14:05:09");
        assert_eq!(std::fs::read(&backups[2].path).unwrap(), b"old format");
        assert_eq!(list(&folder, &other).unwrap().len(), 1);
    }

    #[test]
    fn settings_round_trip_per_database() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("a.sqlite");
        let b = dir.path().join("b.sqlite");
        let folder = dir.path().join("elsewhere").to_string_lossy().into_owned();
        update_settings(
            dir.path(),
            &a,
            UpdateBackupSettingsInput {
                folder: Some(Some(folder.clone())),
                keep: Some(5),
                enabled: Some(false),
            },
        )
        .unwrap();
        let s = settings_for(dir.path(), &a);
        assert_eq!(s.folder, Some(PathBuf::from(&folder)));
        assert_eq!((s.keep, s.enabled), (5, false));
        assert_eq!(settings_for(dir.path(), &b).keep, DEFAULT_KEEP);

        let reset: UpdateBackupSettingsInput = serde_json::from_str(r#"{"folder":null}"#).unwrap();
        update_settings(dir.path(), &a, reset).unwrap();
        assert_eq!(settings_for(dir.path(), &a).folder, None);
        assert!(update_settings(
            dir.path(),
            &a,
            UpdateBackupSettingsInput {
                keep: Some(0),
                ..Default::default()
            }
        )
        .is_err());
    }

    #[test]
    fn default_folder_is_stable_and_per_file() {
        let data = Path::new("/data");
        let one = default_folder(data, Path::new("/x/budget.sqlite"));
        assert_eq!(one, default_folder(data, Path::new("/x/budget.sqlite")));
        assert_ne!(one, default_folder(data, Path::new("/y/budget.sqlite")));
        assert!(one.starts_with("/data/backups"));
    }
}
