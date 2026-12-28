use serde::Serialize;

use crate::error::AppResult;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppHealth {
    pub name: &'static str,
    pub version: &'static str,
    pub os: &'static str,
}

#[tauri::command]
pub fn get_app_health() -> AppResult<AppHealth> {
    Ok(AppHealth {
        name: "OPENWKSCORE",
        version: env!("CARGO_PKG_VERSION"),
        os: std::env::consts::OS,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_health_returns_expected_metadata() {
        let result = get_app_health();
        assert!(result.is_ok());
        if let Ok(health) = result {
            assert_eq!(health.name, "OPENWKSCORE");
            assert!(!health.version.is_empty());
        }
    }
}
