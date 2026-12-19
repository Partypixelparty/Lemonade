use serde::Serialize;

/// Error type returned by every Tauri command.
///
/// Serialized to the WebView as `{ code, message }` so the React layer can make
/// routing decisions (locked / unauthenticated / invalid credentials) without
/// string-matching on prose.
#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }

}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

impl From<tauri::Error> for AppError {
    fn from(e: tauri::Error) -> Self {
        AppError::new("tauri_error", e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::new("serialization_error", e.to_string())
    }
}

impl From<reqwest::Error> for AppError {
    fn from(e: reqwest::Error) -> Self {
        AppError::new("http_error", e.to_string())
    }
}

impl From<tauri_plugin_shell::Error> for AppError {
    fn from(e: tauri_plugin_shell::Error) -> Self {
        AppError::new("shell_error", e.to_string())
    }
}
