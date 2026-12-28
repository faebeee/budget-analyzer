//! Which database file is open, the recently used files list, and the
//! optional "remember password on this device" OS keychain entries.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use crate::backup::BackupInfo;
use crate::error::{AppError, AppResult};

#[cfg(not(test))]
const KEYCHAIN_SERVICE: &str = "Budget Analyzer";
const MAX_RECENT_FILES: usize = 8;

pub struct OpenDatabase {
    /// `None`: the demo, which exists only in memory.
    pub path: Option<PathBuf>,
    pub conn: Connection,
}

impl OpenDatabase {
    /// The database file, or an error in the demo.
    pub fn file(&self) -> AppResult<&Path> {
        self.path.as_deref().ok_or(AppError::Demo)
    }
}

/// Tauri-managed state. `None` means locked: no file open. The connection
/// (and with it the decryption key) is dropped when the app quits.
#[derive(Default)]
pub struct Vault {
    pub db: Mutex<Option<OpenDatabase>>,
    /// Location of `recent-files.json` and `backups.json`.
    pub config_dir: Mutex<Option<PathBuf>>,
    /// Holds the default backup folders.
    pub data_dir: Mutex<Option<PathBuf>>,
}

impl Vault {
    pub fn with_conn<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let mut guard = self
            .db
            .lock()
            .map_err(|_| AppError::Other("State poisoned".into()))?;
        let db = guard.as_mut().ok_or(AppError::Locked)?;
        f(&mut db.conn)
    }

    fn dir(slot: &Mutex<Option<PathBuf>>, what: &str) -> AppResult<PathBuf> {
        slot.lock()
            .map_err(|_| AppError::Other("State poisoned".into()))?
            .clone()
            .ok_or_else(|| AppError::Other(format!("App {what} directory unavailable")))
    }

    pub fn config_dir(&self) -> AppResult<PathBuf> {
        Self::dir(&self.config_dir, "config")
    }

    pub fn data_dir(&self) -> AppResult<PathBuf> {
        Self::dir(&self.data_dir, "data")
    }

    fn recent_path(&self) -> AppResult<PathBuf> {
        self.config_dir
            .lock()
            .map_err(|_| AppError::Other("State poisoned".into()))?
            .as_ref()
            .map(|dir| dir.join("recent-files.json"))
            .ok_or_else(|| AppError::Other("App config directory unavailable".into()))
    }

    pub fn read_recent(&self) -> Vec<RecentEntry> {
        self.recent_path()
            .ok()
            .and_then(|p| std::fs::read(p).ok())
            .and_then(|bytes| serde_json::from_slice::<Vec<RecentEntry>>(&bytes).ok())
            .unwrap_or_default()
    }

    pub fn has_saved_password(&self, file: &Path) -> bool {
        self.read_recent()
            .iter()
            .any(|e| e.path == file && e.saved_password)
    }

    fn write_recent(&self, paths: &[RecentEntry]) -> AppResult<()> {
        let path = self.recent_path()?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_vec_pretty(paths).map_err(|e| AppError::Other(e.to_string()))?;
        std::fs::write(path, json)?;
        Ok(())
    }

    /// Moves `file` to the top of the recent list, recording whether its
    /// password is saved in the keychain.
    pub fn remember_recent(&self, file: &Path, saved_password: bool) -> AppResult<()> {
        let mut recent = self.read_recent();
        recent.retain(|e| e.path != file);
        recent.insert(
            0,
            RecentEntry {
                path: file.to_path_buf(),
                saved_password,
            },
        );
        recent.truncate(MAX_RECENT_FILES);
        self.write_recent(&recent)
    }

    pub fn forget_recent(&self, file: &Path) -> AppResult<()> {
        let mut recent = self.read_recent();
        recent.retain(|e| e.path != file);
        self.write_recent(&recent)
    }
}

/// Entry in `recent-files.json`. `saved_password` mirrors whether we stored
/// the password in the keychain, so listing files never touches the keychain
/// (which can trigger an OS access prompt).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: PathBuf,
    #[serde(default)]
    pub saved_password: bool,
}

/// Canonical absolute path, so the same file always maps to the same recent
/// entry and keychain account.
pub fn canonical(path: &str) -> AppResult<PathBuf> {
    let path = PathBuf::from(path);
    if path.exists() {
        return Ok(std::fs::canonicalize(&path)?);
    }
    // Not created yet: canonicalize the parent directory instead.
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let name = path
        .file_name()
        .ok_or_else(|| AppError::BadRequest("Invalid file path".into()))?;
    Ok(std::fs::canonicalize(parent)?.join(name))
}

#[cfg(not(test))]
mod keychain {
    use super::*;

    fn keychain_entry(path: &Path) -> AppResult<keyring::Entry> {
        keyring::Entry::new(KEYCHAIN_SERVICE, &path.to_string_lossy())
            .map_err(|e| AppError::Keychain(e.to_string()))
    }

    pub fn keychain_get(path: &Path) -> Option<String> {
        keychain_entry(path).ok()?.get_password().ok()
    }

    pub fn keychain_set(path: &Path, password: &str) -> AppResult<()> {
        keychain_entry(path)?
            .set_password(password)
            .map_err(|e| AppError::Keychain(e.to_string()))
    }

    pub fn keychain_delete(path: &Path) -> AppResult<()> {
        match keychain_entry(path)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(AppError::Keychain(e.to_string())),
        }
    }
}

/// Tests must never touch the real keychain, so theirs lives in memory.
#[cfg(test)]
mod keychain {
    use std::collections::HashMap;

    use super::*;

    static ENTRIES: Mutex<Option<HashMap<PathBuf, String>>> = Mutex::new(None);

    pub fn keychain_get(path: &Path) -> Option<String> {
        ENTRIES.lock().unwrap().as_ref()?.get(path).cloned()
    }

    pub fn keychain_set(path: &Path, password: &str) -> AppResult<()> {
        ENTRIES
            .lock()
            .unwrap()
            .get_or_insert_default()
            .insert(path.to_path_buf(), password.to_string());
        Ok(())
    }

    pub fn keychain_delete(path: &Path) -> AppResult<()> {
        if let Some(entries) = ENTRIES.lock().unwrap().as_mut() {
            entries.remove(path);
        }
        Ok(())
    }
}

pub use keychain::{keychain_delete, keychain_get, keychain_set};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFile {
    pub path: String,
    pub name: String,
    pub exists: bool,
    pub has_saved_password: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseStatus {
    pub open: bool,
    /// Sample data in memory, without a file.
    pub demo: bool,
    pub path: Option<String>,
    pub has_saved_password: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlockResult {
    #[serde(flatten)]
    pub status: DatabaseStatus,
    /// The copy that was made because the file had to be updated.
    pub backup: Option<BackupInfo>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlockInput {
    pub path: String,
    /// `None` = use the password saved in the keychain.
    pub password: Option<String>,
    #[serde(default)]
    pub remember: bool,
    /// Set once the user confirmed updating a file from an older version.
    pub migrate: Option<MigrationChoice>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MigrationChoice {
    Backup,
    /// Only offered once a backup has failed.
    SkipBackup,
}

pub fn recent_file(entry: &RecentEntry) -> RecentFile {
    RecentFile {
        path: entry.path.to_string_lossy().into_owned(),
        name: entry
            .path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        exists: entry.path.is_file(),
        has_saved_password: entry.saved_password,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault(dir: &Path) -> Vault {
        let vault = Vault::default();
        *vault.config_dir.lock().unwrap() = Some(dir.join("config"));
        vault
    }

    fn recent(vault: &Vault) -> Vec<(String, bool)> {
        vault
            .read_recent()
            .iter()
            .map(|e| (e.path.to_string_lossy().into_owned(), e.saved_password))
            .collect()
    }

    #[test]
    fn recent_files_are_newest_first_without_repeats() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault(dir.path());
        assert!(vault.read_recent().is_empty());

        vault.remember_recent(Path::new("a"), false).unwrap();
        vault.remember_recent(Path::new("b"), false).unwrap();
        vault.remember_recent(Path::new("a"), true).unwrap();
        assert_eq!(recent(&vault), [("a".into(), true), ("b".into(), false)]);
        assert!(vault.has_saved_password(Path::new("a")));
        assert!(!vault.has_saved_password(Path::new("b")));

        vault.forget_recent(Path::new("a")).unwrap();
        assert_eq!(recent(&vault), [("b".into(), false)]);

        for i in 0..20 {
            vault
                .remember_recent(Path::new(&format!("{i}")), false)
                .unwrap();
        }
        assert_eq!(vault.read_recent().len(), MAX_RECENT_FILES);
        assert_eq!(recent(&vault)[0].0, "19");
    }

    #[test]
    fn an_unreadable_recent_list_counts_as_empty() {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault(dir.path());
        std::fs::create_dir_all(dir.path().join("config")).unwrap();
        std::fs::write(dir.path().join("config/recent-files.json"), "{broken").unwrap();
        assert!(vault.read_recent().is_empty());
        vault.remember_recent(Path::new("a"), false).unwrap();
        assert_eq!(vault.read_recent().len(), 1);
    }

    #[test]
    fn recent_files_tell_whether_they_still_exist() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("budget.sqlite");
        let entry = RecentEntry {
            path: path.clone(),
            saved_password: true,
        };
        assert!(!recent_file(&entry).exists);
        std::fs::write(&path, "x").unwrap();
        let file = recent_file(&entry);
        assert!(file.exists && file.has_saved_password);
        assert_eq!(file.name, "budget.sqlite");
    }

    #[test]
    fn a_file_has_one_canonical_path_before_and_after_it_exists() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("sub")).unwrap();
        let roundabout = dir.path().join("sub/../budget.sqlite");
        let roundabout = roundabout.to_str().unwrap();
        let before = canonical(roundabout).unwrap();
        std::fs::write(&before, "x").unwrap();
        assert_eq!(canonical(roundabout).unwrap(), before);
        assert!(canonical(dir.path().join("no/such.sqlite").to_str().unwrap()).is_err());
    }

    #[test]
    fn data_needs_an_open_database() {
        let result = Vault::default().with_conn(|_| Ok(()));
        assert!(matches!(result, Err(AppError::Locked)));
    }
}
