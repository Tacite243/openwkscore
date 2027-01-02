use serde::Serialize;
use tauri::State;

use crate::db::{Database, SaveScorePayload, ScoreFilterPayload, ScoreSummaryRow};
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

#[tauri::command]
pub fn db_list_scores(
    db: State<'_, Database>,
    filter: Option<ScoreFilterPayload>,
) -> AppResult<Vec<ScoreSummaryRow>> {
    db.list_scores(&filter.unwrap_or_default())
}

#[tauri::command]
pub fn db_get_score(db: State<'_, Database>, id: String) -> AppResult<Option<String>> {
    db.get_score_json(&id)
}

#[tauri::command]
pub fn db_save_score(
    db: State<'_, Database>,
    payload: SaveScorePayload,
) -> AppResult<ScoreSummaryRow> {
    db.save_score(&payload)
}

#[tauri::command]
pub fn db_delete_score(db: State<'_, Database>, id: String) -> AppResult<()> {
    db.delete_score(&id)
}

#[tauri::command]
pub fn db_toggle_favorite(db: State<'_, Database>, id: String) -> AppResult<bool> {
    db.toggle_favorite(&id)
}

#[tauri::command]
pub fn db_save_autosave(
    db: State<'_, Database>,
    score_id: String,
    raw_json: String,
) -> AppResult<()> {
    db.save_autosave_snapshot(&score_id, &raw_json)
}

#[tauri::command]
pub fn db_get_autosave(db: State<'_, Database>, score_id: String) -> AppResult<Option<String>> {
    db.get_latest_autosave(&score_id)
}

#[tauri::command]
pub fn db_clear_autosave(db: State<'_, Database>, score_id: String) -> AppResult<()> {
    db.clear_autosave(&score_id)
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
