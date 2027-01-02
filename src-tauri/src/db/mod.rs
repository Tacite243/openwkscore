use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const CURRENT_DB_VERSION: i32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreSummaryRow {
    pub id: String,
    pub title: String,
    pub composer: String,
    pub part_count: i64,
    pub measure_count: i64,
    pub is_favorite: bool,
    pub tags: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveScorePayload {
    pub id: String,
    pub title: String,
    pub composer: String,
    pub part_count: i64,
    pub measure_count: i64,
    pub updated_at: String,
    pub raw_json: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreFilterPayload {
    pub search: Option<String>,
    pub favorites_only: Option<bool>,
    pub tag: Option<String>,
}

pub struct Database {
    conn: Mutex<Connection>,
    scores_dir: PathBuf,
}

// Empeche toute injection de chemin (path traversal) via un ID de partition
fn validate_score_id(id: &str) -> AppResult<()> {
    let valid = !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');

    if !valid {
        return Err(AppError::Validation(format!("Invalid score id: {id}")));
    }
    Ok(())
}

// Ecriture atomique : ecrit dans un .tmp, flush disque (sync_all), puis renomme
fn write_file_atomic(target: &Path, content: &[u8]) -> AppResult<()> {
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| AppError::Io("Invalid target file path".into()))?;
    let tmp_path = target.with_file_name(format!(".{file_name}.tmp"));

    {
        let mut file = File::create(&tmp_path)?;
        file.write_all(content)?;
        file.sync_all()?;
    }

    fs::rename(&tmp_path, target)?;
    Ok(())
}

impl Database {
    pub fn open_in_dir(base_dir: &Path) -> AppResult<Self> {
        fs::create_dir_all(base_dir)?;
        let scores_dir = base_dir.join("scores");
        fs::create_dir_all(&scores_dir)?;

        let db_path = base_dir.join("openwkscore.db");
        let conn = Connection::open(db_path)?;

        // Configuration SQLite WAL fiable pour desktop offline
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            ",
        )?;

        Self::run_migrations(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
            scores_dir,
        })
    }

    fn run_migrations(conn: &Connection) -> AppResult<()> {
        let version: i32 = conn.query_row("PRAGMA user_version;", [], |row| row.get(0))?;

        if version < CURRENT_DB_VERSION {
            conn.execute_batch(
                "
                BEGIN;

                CREATE TABLE IF NOT EXISTS scores (
                    id TEXT PRIMARY KEY NOT NULL,
                    title TEXT NOT NULL,
                    composer TEXT NOT NULL DEFAULT '',
                    part_count INTEGER NOT NULL DEFAULT 1,
                    measure_count INTEGER NOT NULL DEFAULT 1,
                    file_name TEXT NOT NULL,
                    is_favorite INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_scores_updated_at ON scores(updated_at DESC);
                CREATE INDEX IF NOT EXISTS idx_scores_title ON scores(title);

                CREATE TABLE IF NOT EXISTS tags (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE
                );

                CREATE TABLE IF NOT EXISTS score_tags (
                    score_id TEXT NOT NULL,
                    tag_id INTEGER NOT NULL,
                    PRIMARY KEY (score_id, tag_id),
                    FOREIGN KEY (score_id) REFERENCES scores(id) ON DELETE CASCADE,
                    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS autosave_snapshots (
                    score_id TEXT PRIMARY KEY NOT NULL,
                    raw_json TEXT NOT NULL,
                    saved_at TEXT NOT NULL DEFAULT (datetime('now')),
                    FOREIGN KEY (score_id) REFERENCES scores(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS application_settings (
                    key TEXT PRIMARY KEY NOT NULL,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
                );

                CREATE TABLE IF NOT EXISTS soundfonts (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    added_at TEXT NOT NULL DEFAULT (datetime('now'))
                );

                PRAGMA user_version = 1;
                COMMIT;
                ",
            )?;
        }

        Ok(())
    }

    fn lock_conn(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".into()))
    }

    fn score_file_path(&self, id: &str) -> AppResult<PathBuf> {
        validate_score_id(id)?;
        Ok(self.scores_dir.join(format!("{id}.owks.json")))
    }

    pub fn list_scores(&self, filter: &ScoreFilterPayload) -> AppResult<Vec<ScoreSummaryRow>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "
            SELECT s.id, s.title, s.composer, s.part_count, s.measure_count,
                   s.is_favorite, s.updated_at
            FROM scores s
            ORDER BY s.updated_at DESC
            ",
        )?;

        let search_lower = filter
            .search
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);
        let favorites_only = filter.favorites_only.unwrap_or(false);
        let tag_filter = filter
            .tag
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);

        let rows = stmt.query_map([], |row| {
            let is_fav_int: i64 = row.get(5)?;
            Ok(ScoreSummaryRow {
                id: row.get(0)?,
                title: row.get(1)?,
                composer: row.get(2)?,
                part_count: row.get(3)?,
                measure_count: row.get(4)?,
                is_favorite: is_fav_int != 0,
                tags: Vec::new(),
                updated_at: row.get(6)?,
            })
        })?;

        let mut tag_stmt = conn.prepare(
            "
            SELECT t.name
            FROM tags t
            INNER JOIN score_tags st ON st.tag_id = t.id
            WHERE st.score_id = ?1
            ORDER BY t.name ASC
            ",
        )?;

        let mut result = Vec::new();
        for row_res in rows {
            let mut summary = row_res?;
            if favorites_only && !summary.is_favorite {
                continue;
            }
            if let Some(ref needle) = search_lower {
                let in_title = summary.title.to_lowercase().contains(needle);
                let in_composer = summary.composer.to_lowercase().contains(needle);
                if !in_title && !in_composer {
                    continue;
                }
            }

            let tags: Vec<String> = tag_stmt
                .query_map([&summary.id], |r| r.get(0))?
                .collect::<Result<Vec<String>, _>>()?;

            if let Some(ref wanted_tag) = tag_filter
                && !tags.iter().any(|t| t.to_lowercase() == *wanted_tag)
            {
                continue;
            }

            summary.tags = tags;
            result.push(summary);
        }

        Ok(result)
    }

    pub fn save_score(&self, payload: &SaveScorePayload) -> AppResult<ScoreSummaryRow> {
        let file_path = self.score_file_path(&payload.id)?;
        let file_name = format!("{}.owks.json", payload.id);

        // 1. Ecriture atomique du fichier JSON sur disque avant mise a jour index SQLite
        write_file_atomic(&file_path, payload.raw_json.as_bytes())?;

        // 2. Upsert atomique dans SQLite
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction()?;

        tx.execute(
            "
            INSERT INTO scores (id, title, composer, part_count, measure_count, file_name, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                composer = excluded.composer,
                part_count = excluded.part_count,
                measure_count = excluded.measure_count,
                file_name = excluded.file_name,
                updated_at = excluded.updated_at
            ",
            params![
                payload.id,
                payload.title,
                payload.composer,
                payload.part_count,
                payload.measure_count,
                file_name,
                payload.updated_at,
            ],
        )?;

        let is_favorite_int: i64 = tx.query_row(
            "SELECT is_favorite FROM scores WHERE id = ?1",
            [&payload.id],
            |row| row.get(0),
        )?;

        tx.commit()?;

        Ok(ScoreSummaryRow {
            id: payload.id.clone(),
            title: payload.title.clone(),
            composer: payload.composer.clone(),
            part_count: payload.part_count,
            measure_count: payload.measure_count,
            is_favorite: is_favorite_int != 0,
            tags: Vec::new(),
            updated_at: payload.updated_at.clone(),
        })
    }

    pub fn get_score_json(&self, id: &str) -> AppResult<Option<String>> {
        let file_path = self.score_file_path(id)?;
        if !file_path.exists() {
            return Ok(None);
        }
        let content = fs::read_to_string(file_path)?;
        Ok(Some(content))
    }

    pub fn delete_score(&self, id: &str) -> AppResult<()> {
        let file_path = self.score_file_path(id)?;
        {
            let conn = self.lock_conn()?;
            conn.execute("DELETE FROM scores WHERE id = ?1", [id])?;
        }
        if file_path.exists() {
            fs::remove_file(file_path)?;
        }
        Ok(())
    }

    pub fn toggle_favorite(&self, id: &str) -> AppResult<bool> {
        validate_score_id(id)?;
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction()?;

        let current: Option<i64> = tx
            .query_row(
                "SELECT is_favorite FROM scores WHERE id = ?1",
                [id],
                |row| row.get(0),
            )
            .optional()?;

        let Some(current_val) = current else {
            return Ok(false);
        };

        let next_val = if current_val == 0 { 1 } else { 0 };
        tx.execute(
            "UPDATE scores SET is_favorite = ?1 WHERE id = ?2",
            params![next_val, id],
        )?;
        tx.commit()?;

        Ok(next_val != 0)
    }

    pub fn save_autosave_snapshot(&self, score_id: &str, raw_json: &str) -> AppResult<()> {
        validate_score_id(score_id)?;
        let conn = self.lock_conn()?;

        // Enregistre le snapshot uniquement si la partition est deja indexee
        let exists: Option<String> = conn
            .query_row("SELECT id FROM scores WHERE id = ?1", [score_id], |r| {
                r.get(0)
            })
            .optional()?;

        if exists.is_some() {
            conn.execute(
                "
                INSERT INTO autosave_snapshots (score_id, raw_json, saved_at)
                VALUES (?1, ?2, datetime('now'))
                ON CONFLICT(score_id) DO UPDATE SET
                    raw_json = excluded.raw_json,
                    saved_at = excluded.saved_at
                ",
                params![score_id, raw_json],
            )?;
        }

        Ok(())
    }

    pub fn get_latest_autosave(&self, score_id: &str) -> AppResult<Option<String>> {
        validate_score_id(score_id)?;
        let conn = self.lock_conn()?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT raw_json FROM autosave_snapshots WHERE score_id = ?1",
                [score_id],
                |row| row.get(0),
            )
            .optional()?;
        Ok(raw)
    }

    pub fn clear_autosave(&self, score_id: &str) -> AppResult<()> {
        validate_score_id(score_id)?;
        let conn = self.lock_conn()?;
        conn.execute(
            "DELETE FROM autosave_snapshots WHERE score_id = ?1",
            [score_id],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("openwkscore_test_{name}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn initializes_wal_mode_and_tables() -> AppResult<()> {
        let dir = temp_test_dir("wal");
        let db = Database::open_in_dir(&dir)?;
        let mode: String = {
            let conn = db.lock_conn()?;
            conn.query_row("PRAGMA journal_mode;", [], |r| r.get(0))?
        };
        assert_eq!(mode.to_lowercase(), "wal");
        let _ = fs::remove_dir_all(&dir);
        Ok(())
    }

    #[test]
    fn saves_lists_reads_favorites_and_deletes_score_atomically() -> AppResult<()> {
        let dir = temp_test_dir("crud");
        let db = Database::open_in_dir(&dir)?;

        let payload = SaveScorePayload {
            id: "score_satb_1".into(),
            title: "Nzambe Malamu".into(),
            composer: "Chorale".into(),
            part_count: 4,
            measure_count: 8,
            updated_at: "2027-01-02T17:00:00.000Z".into(),
            raw_json: r#"{"schemaVersion":1,"id":"score_satb_1"}"#.into(),
        };

        let saved = db.save_score(&payload)?;
        assert_eq!(saved.title, "Nzambe Malamu");
        assert!(!saved.is_favorite);

        let loaded = db.get_score_json("score_satb_1")?;
        assert_eq!(loaded, Some(payload.raw_json.clone()));

        let fav = db.toggle_favorite("score_satb_1")?;
        assert!(fav);

        let only_favs = db.list_scores(&ScoreFilterPayload {
            search: Some("nzambe".into()),
            favorites_only: Some(true),
            tag: None,
        })?;
        assert_eq!(only_favs.len(), 1);

        db.save_autosave_snapshot("score_satb_1", r#"{"draft":true}"#)?;
        assert_eq!(
            db.get_latest_autosave("score_satb_1")?,
            Some(r#"{"draft":true}"#.into())
        );
        db.clear_autosave("score_satb_1")?;
        assert_eq!(db.get_latest_autosave("score_satb_1")?, None);

        db.delete_score("score_satb_1")?;
        assert_eq!(db.get_score_json("score_satb_1")?, None);

        let _ = fs::remove_dir_all(&dir);
        Ok(())
    }

    #[test]
    fn rejects_path_traversal_score_ids() -> AppResult<()> {
        let dir = temp_test_dir("security");
        let db = Database::open_in_dir(&dir)?;

        let res = db.get_score_json("../etc/passwd");
        assert!(res.is_err());

        let _ = fs::remove_dir_all(&dir);
        Ok(())
    }
}
