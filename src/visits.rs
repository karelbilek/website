use rusqlite::{Connection, params};
use std::sync::Mutex;

/// Visit log in SQLite. Same file and schema as the old Go version.
pub struct Visits(Mutex<Connection>);

impl Visits {
    pub fn open() -> rusqlite::Result<Self> {
        let path = if std::path::Path::new("/app/data").is_dir() {
            "/app/data/data.db"
        } else {
            "data/data.db"
        };
        Self::open_path(path)
    }

    fn open_path(path: &str) -> rusqlite::Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS visits (url STRING NOT NULL, gemini INTEGER, time INTEGER);
             CREATE INDEX IF NOT EXISTS visits_time ON visits(time);",
        )?;
        Ok(Self(Mutex::new(db)))
    }

    pub fn mark(&self, url: &str, gemini: bool) {
        let res = self.0.lock().unwrap().execute(
            "INSERT INTO visits(url, gemini, time) VALUES(?1, ?2, unixepoch('now'))",
            params![url, gemini as i32],
        );
        if let Err(e) = res {
            tracing::error!("cannot log to sql: {e}");
        }
    }

    /// Last 50 visits, one per line, skipping urls containing any of `exclude`.
    pub fn latest_text(&self, exclude: &[String]) -> rusqlite::Result<String> {
        // substrings are bound as parameters, never spliced into SQL
        let mut sql = String::from("SELECT datetime(time, 'unixepoch'), url, gemini FROM visits");
        let patterns: Vec<String> = exclude
            .iter()
            .map(|e| e.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"))
            .map(|e| format!("%{e}%"))
            .collect();
        for i in 1..=patterns.len() {
            sql += if i == 1 { " WHERE " } else { " AND " };
            sql += &format!("url NOT LIKE ?{i} ESCAPE '\\'");
        }
        sql += " ORDER BY time DESC LIMIT 50";

        let db = self.0.lock().unwrap();
        let mut stmt = db.prepare(&sql)?;
        let rows = stmt.query_map(rusqlite::params_from_iter(&patterns), |r| {
            let proto = if r.get::<_, i32>(2)? == 1 { "gemini" } else { "http" };
            Ok(format!("{} {} {}\n", r.get::<_, String>(0)?, r.get::<_, String>(1)?, proto))
        })?;
        rows.collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exclude_filters_substrings() {
        let v = Visits::open_path(":memory:").unwrap();
        v.mark("/index.php", false);
        v.mark("/img/x_y.png", true);
        v.mark("/post", false);
        let all = v.latest_text(&[]).unwrap();
        assert_eq!(all.lines().count(), 3);
        let out = v.latest_text(&["php".into(), "_y".into()]).unwrap();
        assert_eq!(out.lines().count(), 1);
        assert!(out.contains("/post http"));
        // LIKE wildcards in input are literal
        assert_eq!(v.latest_text(&["%".into()]).unwrap().lines().count(), 3);
    }
}
