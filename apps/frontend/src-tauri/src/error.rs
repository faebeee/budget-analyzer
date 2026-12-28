use serde::{Serialize, Serializer};

/// Errors returned from Tauri commands. They serialize to `{ kind, message }`
/// so the frontend can branch on `kind` (e.g. show "wrong password" inline)
/// and display `message` otherwise.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    BadRequest(String),
    #[error("No database is open")]
    Locked,
    #[error("This isn't available in the demo, which has no database file")]
    Demo,
    #[error("The operating system denied access to {0}. On macOS, allow Budget Analyzer (or the terminal running it) to access this folder in System Settings → Privacy & Security → Files & Folders.")]
    PermissionDenied(String),
    #[error("Wrong password, or the file is not a Budget Analyzer database")]
    WrongPassword,
    /// The file is from an older version of the app. Nothing was changed: the
    /// user has to confirm the update first.
    #[error("This database has to be updated before this version of the app can open it")]
    MigrationRequired,
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Keychain error: {0}")]
    #[cfg_attr(test, allow(dead_code))] // tests have a keychain in memory
    Keychain(String),
    #[error("Postgres error: {0}")]
    Postgres(#[from] postgres::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Other(String),
}

impl AppError {
    fn kind(&self) -> &'static str {
        match self {
            AppError::NotFound(_) => "notFound",
            AppError::BadRequest(_) => "badRequest",
            AppError::Locked => "locked",
            AppError::Demo => "demo",
            AppError::PermissionDenied(_) => "permissionDenied",
            AppError::WrongPassword => "wrongPassword",
            AppError::MigrationRequired => "migrationRequired",
            AppError::Database(_) => "database",
            AppError::Keychain(_) => "keychain",
            AppError::Postgres(_) => "postgres",
            AppError::Io(_) => "io",
            AppError::Other(_) => "other",
        }
    }
}

impl AppError {
    /// A code for the cause. It ends up in public problem reports, so unlike
    /// the message it must never contain user data.
    fn detail(&self) -> Option<String> {
        match self {
            AppError::Database(e) => e
                .sqlite_error()
                .map(|e| format!("SQLite {}", e.extended_code)),
            AppError::Io(e) => Some(format!("{:?}", e.kind())),
            _ => None,
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = serializer.serialize_struct("AppError", 3)?;
        s.serialize_field("kind", self.kind())?;
        s.serialize_field("message", &self.to_string())?;
        match self.detail() {
            Some(detail) => s.serialize_field("detail", &detail)?,
            None => s.skip_field("detail")?,
        }
        s.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_reach_the_frontend_as_kind_and_message() {
        let json = |error: AppError| serde_json::to_value(error).unwrap();
        assert_eq!(
            json(AppError::NotFound("Gone".into())),
            serde_json::json!({ "kind": "notFound", "message": "Gone" })
        );
        // The frontend acts on these kinds (see src/lib/api-client.ts).
        assert_eq!(json(AppError::WrongPassword)["kind"], "wrongPassword");
        assert_eq!(
            json(AppError::MigrationRequired)["kind"],
            "migrationRequired"
        );
        assert_eq!(
            json(AppError::PermissionDenied("x".into()))["kind"],
            "permissionDenied"
        );
    }

    #[test]
    fn the_detail_is_a_code_without_user_data() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        let error = conn.execute("SELECT * FROM rent_1500", []).unwrap_err();
        let json = serde_json::to_value(AppError::from(error)).unwrap();
        assert!(json["message"].as_str().unwrap().contains("rent_1500"));
        assert_eq!(json["detail"], "SQLite 1");

        let error = std::io::Error::other("/Users/me/budget.sqlite");
        let json = serde_json::to_value(AppError::from(error)).unwrap();
        assert_eq!(json["detail"], "Other");
    }
}
