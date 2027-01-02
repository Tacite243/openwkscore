#![cfg_attr(
    not(test),
    deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)
)]

use tauri::Manager;

pub mod commands;
pub mod db;
pub mod error;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder_result = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database = db::Database::open_in_dir(&app_data_dir)?;
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_health,
            commands::db_list_scores,
            commands::db_get_score,
            commands::db_save_score,
            commands::db_delete_score,
            commands::db_toggle_favorite,
            commands::db_save_autosave,
            commands::db_get_autosave,
            commands::db_clear_autosave,
        ])
        .run(tauri::generate_context!());

    if let Err(err) = builder_result {
        eprintln!("Fatal error while running OPENWKSCORE: {err}");
        std::process::exit(1);
    }
}
