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
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Keychain error: {0}")]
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
            AppError::Database(_) => "database",
            AppError::Keychain(_) => "keychain",
            AppError::Postgres(_) => "postgres",
            AppError::Io(_) => "io",
            AppError::Other(_) => "other",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = serializer.serialize_struct("AppError", 2)?;
        s.serialize_field("kind", self.kind())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;
