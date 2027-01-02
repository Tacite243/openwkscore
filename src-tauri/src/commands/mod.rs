use crate::audio::{
    AudioEngineStateDto, AudioLoopRangePayload, AudioManager, AudioTrackMixPayload,
    CompiledTimelinePayload, find_system_default_soundfont,
};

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

#[tauri::command]
pub fn audio_initialize(audio: State<'_, AudioManager>) -> AppResult<Option<String>> {
    audio.initialize()?;
    let state = audio.get_state()?;
    if state.sound_font_name.is_none()
        && let Some(sys_sf2) = find_system_default_soundfont()
        && let Some(path_str) = sys_sf2.to_str()
    {
        let loaded = audio.load_sound_font(path_str)?;
        return Ok(Some(loaded));
    }
    Ok(state.sound_font_name)
}

#[tauri::command]
pub fn audio_load_soundfont(
    audio: State<'_, AudioManager>,
    file_path: String,
) -> AppResult<String> {
    audio.load_sound_font(&file_path)
}

#[tauri::command]
pub fn audio_unload_soundfont(audio: State<'_, AudioManager>) -> AppResult<()> {
    audio.unload_sound_font()
}

#[tauri::command]
pub fn audio_load_timeline(
    audio: State<'_, AudioManager>,
    timeline: CompiledTimelinePayload,
) -> AppResult<()> {
    audio.load_timeline(timeline)
}

#[tauri::command]
pub fn audio_play(audio: State<'_, AudioManager>, from_tick: Option<u64>) -> AppResult<()> {
    audio.play(from_tick)
}

#[tauri::command]
pub fn audio_pause(audio: State<'_, AudioManager>) -> AppResult<()> {
    audio.pause()
}

#[tauri::command]
pub fn audio_stop(audio: State<'_, AudioManager>) -> AppResult<()> {
    audio.stop()
}

#[tauri::command]
pub fn audio_seek(audio: State<'_, AudioManager>, tick: u64) -> AppResult<()> {
    audio.seek(tick)
}

#[tauri::command]
pub fn audio_set_tempo(audio: State<'_, AudioManager>, bpm: f64) -> AppResult<()> {
    audio.set_tempo(bpm)
}

#[tauri::command]
pub fn audio_set_master_volume(audio: State<'_, AudioManager>, volume: f32) -> AppResult<()> {
    audio.set_master_volume(volume)
}

#[tauri::command]
pub fn audio_set_track_mix(
    audio: State<'_, AudioManager>,
    part_id: String,
    mix: AudioTrackMixPayload,
) -> AppResult<()> {
    audio.set_track_mix(part_id, mix)
}

#[tauri::command]
pub fn audio_set_loop_range(
    audio: State<'_, AudioManager>,
    range: Option<AudioLoopRangePayload>,
) -> AppResult<()> {
    audio.set_loop_range(range)
}

#[tauri::command]
pub fn audio_set_metronome(audio: State<'_, AudioManager>, enabled: bool) -> AppResult<()> {
    audio.set_metronome(enabled)
}

#[tauri::command]
pub fn audio_get_state(audio: State<'_, AudioManager>) -> AppResult<AudioEngineStateDto> {
    audio.get_state()
}

#[tauri::command]
pub fn audio_export_wav(
    audio: State<'_, AudioManager>,
    timeline: CompiledTimelinePayload,
    output_path: String,
) -> AppResult<()> {
    audio.export_wav(timeline, &output_path)
}
