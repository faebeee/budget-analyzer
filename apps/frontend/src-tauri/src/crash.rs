//! Remembers a crash (a Rust panic) of this app, so the frontend can offer to
//! report it: right away if the app is still running, or at the next launch.
//!
//! Reports are published as GitHub issues. So only the place in the code is
//! kept, never the panic message, which can contain the user's data.

use std::fs::{self, OpenOptions};
use std::panic::{self, PanicHookInfo};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppResult;

const FILE_NAME: &str = "crash.json";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Crash {
    /// The app version that crashed; it may have been updated since.
    pub version: String,
    /// `file:line:column`, without folders of the machine that built it.
    pub location: String,
}

/// Records every panic in `dir` from now on, then calls `notify`.
pub fn install(dir: PathBuf, version: String, notify: impl Fn() + Send + Sync + 'static) {
    let previous = panic::take_hook();
    panic::set_hook(Box::new(move |info| {
        previous(info);
        let crash = Crash {
            version: version.clone(),
            location: location(info),
        };
        // Nothing more can be done about a failure while crashing.
        let _ = record(&dir, &crash);
        notify();
    }));
}

fn location(info: &PanicHookInfo) -> String {
    match info.location() {
        Some(at) => format!("{}:{}:{}", shorten(at.file()), at.line(), at.column()),
        None => "unknown".into(),
    }
}

/// `/home/me/.cargo/registry/src/index-1/csv-1.4.0/src/x.rs` → `csv-1.4.0/src/x.rs`
fn shorten(file: &str) -> String {
    let file = file.replace('\\', "/");
    if let Some((_, rest)) = file.split_once("/registry/src/") {
        return rest.split_once('/').map_or(rest, |(_, path)| path).into();
    }
    if let Some((_, rest)) = file.rsplit_once("/library/") {
        return format!("library/{rest}");
    }
    let absolute = file.starts_with('/') || file.contains(':');
    if !absolute {
        return file;
    }
    match file.rsplit_once("/src/") {
        Some((_, rest)) => format!("src/{rest}"),
        None => file.rsplit('/').next().unwrap_or_default().into(),
    }
}

/// Keeps the first crash: later ones are often only its consequences.
fn record(dir: &Path, crash: &Crash) -> AppResult<()> {
    fs::create_dir_all(dir)?;
    let file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(dir.join(FILE_NAME))?;
    serde_json::to_writer(file, crash).map_err(std::io::Error::from)?;
    Ok(())
}

/// The crash that was neither reported nor dismissed yet, if any.
pub fn last(dir: &Path) -> Option<Crash> {
    let json = fs::read(dir.join(FILE_NAME)).ok()?;
    let crash = serde_json::from_slice(&json).ok();
    if crash.is_none() {
        // Cut off while writing: make room for the next one.
        let _ = clear(dir);
    }
    crash
}

pub fn clear(dir: &Path) -> AppResult<()> {
    match fs::remove_file(dir.join(FILE_NAME)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;

    use super::*;

    fn crash(location: &str) -> Crash {
        Crash {
            version: "1.2.3".into(),
            location: location.into(),
        }
    }

    #[test]
    fn a_panic_is_recorded_without_its_message() {
        let dir = tempfile::tempdir().unwrap();
        let (sender, receiver) = mpsc::channel();
        let folder = dir.path().to_path_buf();
        install(folder.clone(), "1.2.3".into(), move || {
            let _ = sender.send(());
        });
        let result = std::thread::spawn(|| panic!("Rent -1500.00")).join();
        let _ = panic::take_hook();
        assert!(result.is_err());
        receiver.try_recv().unwrap();

        let json = fs::read_to_string(folder.join(FILE_NAME)).unwrap();
        assert!(!json.contains("Rent") && !json.contains("1500"), "{json}");
        let crash = last(&folder).unwrap();
        assert_eq!(crash.version, "1.2.3");
        assert!(crash.location.starts_with("src/crash.rs:"), "{crash:?}");
    }

    #[test]
    fn keeps_the_first_crash_until_it_is_cleared() {
        let dir = tempfile::tempdir().unwrap();
        let dir = dir.path();
        assert_eq!(last(dir), None);
        clear(dir).unwrap();
        record(dir, &crash("a.rs:1:1")).unwrap();
        assert!(record(dir, &crash("b.rs:1:1")).is_err());
        assert_eq!(last(dir), Some(crash("a.rs:1:1")));
        clear(dir).unwrap();
        assert_eq!(last(dir), None);
    }

    #[test]
    fn an_unreadable_record_makes_room_for_the_next() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(FILE_NAME), "{\"ver").unwrap();
        assert_eq!(last(dir.path()), None);
        record(dir.path(), &crash("a.rs:1:1")).unwrap();
    }

    #[test]
    fn locations_name_no_folders_of_the_computer() {
        for (file, short) in [
            ("src/db.rs", "src/db.rs"),
            ("src\\db.rs", "src/db.rs"),
            ("/Users/me/app/src/db.rs", "src/db.rs"),
            ("C:\\Users\\me\\app\\src\\db.rs", "src/db.rs"),
            ("/Users/me/build.rs", "build.rs"),
            (
                "/Users/me/.cargo/registry/src/index.crates.io-1/csv-1.4.0/src/x.rs",
                "csv-1.4.0/src/x.rs",
            ),
            (
                "/rustc/abc/library/core/src/option.rs",
                "library/core/src/option.rs",
            ),
        ] {
            assert_eq!(shorten(file), short);
        }
    }
}
