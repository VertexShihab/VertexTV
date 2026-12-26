//! Livescore scores (Scores page football data, source-independent).
//!
//! Added v0.4.33 after Sofascore answered HTTP 403
//! `{"error":{"code":403,"reason":"challenge"}}` on 2026-12-23
//! (VM re-probe; the user's PC showed the same empty Scores page)
//! while ESPN's curated leagues had ~0 events that day, so the
//! Sofascore -> ESPN -> cached-ESPN chain landed on nothing.
//!
//! `GET https://prod-public-api.livescore.com/v1/api/app/date/soccer/{YYYYMMDD}/6?countryCode=BD&locale=en`
//! is the public JSON endpoint the Livescore web app itself calls
//! (no key, no signing). Probe 2026-12-23 (VM): HTTP 200, one
//! request returns every stage for the date (28 stages / 71
//! events that day, live minute in `Eps`, e.g. `"47'"`, `"FT"`,
//! `"NS"`, `"HT"`, `"Postp."`, `"AP"`). The trailing `/6` is the
//! UTC offset the `Esd` kickoff stamp (`YYYYMMDDHHMMSS`) is
//! expressed in, so kickoffs normalize to ISO with `+06:00` and
//! the requested date is used as-is. Team crests: `Img` is a
//! relative path (`enet/8636.png`) served from
//! `https://lsm-static-prod.livescore.com/medium/` (verified
//! HTTP 200 image/png 2026-12-23); a missing crest falls back to
//! the frontend's initials circle.
//!
//! Normalized Rust-side into the same shape espn.rs /
//! sofascore.rs return (teams/goals/league/status/kickoff), plus
//! `livescoreId`. Livescore rows carry no Sofascore id, so match
//! detail (pitch/ratings) is honestly unavailable for them —
//! same treatment as ESPN rows. Fallback order is driven by the
//! frontend: today = Sofascore -> Livescore -> ESPN -> cached
//! Sofascore -> cached Livescore -> cached ESPN; other dates =
//! Sofascore -> Livescore -> ESPN (cache allowed in Rust).

use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::State;

fn valid_date(date: &str) -> bool {
    date.len() == 8 && date.chars().all(|c| c.is_ascii_digit())
}

fn cache_file(date: &str) -> String {
    format!("livescore_scores_{date}.json")
}

fn read_cache(dir: &Path, date: &str) -> Option<Vec<Value>> {
    let text = std::fs::read_to_string(dir.join(cache_file(date))).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    match v {
        Value::Array(a) if !a.is_empty() => Some(a),
        _ => None,
    }
}

fn write_cache(dir: &Path, date: &str, data: &[Value]) {
    if data.is_empty() || std::fs::create_dir_all(dir).is_err() {
        return;
    }
    let Ok(text) = serde_json::to_string(data) else {
        return;
    };
    use sha2::{Digest, Sha256};
    static WRITTEN: OnceLock<Mutex<HashMap<(PathBuf, String), [u8; 32]>>> = OnceLock::new();
    let hash: [u8; 32] = Sha256::digest(text.as_bytes()).into();
    let slot = (dir.to_path_buf(), date.to_string());
    {
        let written = WRITTEN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
            .unwrap();
        if written.get(&slot) == Some(&hash) && dir.join(cache_file(date)).exists() {
            return;
        }
    }
    let tmp = dir.join(format!("{}.tmp", cache_file(date)));
    if std::fs::write(&tmp, text).is_ok()
        && std::fs::rename(&tmp, dir.join(cache_file(date))).is_ok()
    {
        WRITTEN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
            .unwrap()
            .insert(slot, hash);
    }
}

fn str_field<'a>(v: Option<&'a Value>, key: &str) -> &'a str {
    v.and_then(|v| v.get(key))
        .and_then(|x| x.as_str())
        .unwrap_or("")
}

/// `Img` relative path -> crest URL. Only plain relative paths
/// are trusted (no scheme, no `..`); anything else yields no
/// logo and the frontend paints initials instead.
fn logo_url(img: &str) -> String {
    let img = img.trim();
    if img.is_empty()
        || img.contains("://")
        || img.starts_with('/')
        || img.split('/').any(|part| part == "..")
    {
        return String::new();
    }
    format!("https://lsm-static-prod.livescore.com/medium/{img}")
}

fn team(v: Option<&Value>) -> Value {
    let name = str_field(v, "Nm");
    let abr = str_field(v, "Abr");
    json!({
        "name": name,
        "shortName": if abr.is_empty() { name } else { abr },
        "altName": name,
        "logo": logo_url(str_field(v, "Img")),
    })
}

fn goal(v: Option<&Value>, started: bool) -> Value {
    if !started {
        return Value::Null;
    }
    match v.and_then(|x| {
        x.as_str()
            .and_then(|s| s.trim().parse::<i64>().ok())
            .or_else(|| x.as_i64())
    }) {
        Some(n) => json!(n),
        None => Value::Null,
    }
}

/// Livescore `Eps` -> API-Sports-ish {short,long,elapsed} the
/// Scores UI already classifies, plus whether the match has
/// started (goals are shown only then). Probed values:
/// `"47'"` live minute, `"FT"`, `"NS"`, `"HT"`, `"Postp."`,
/// `"AP"` (after penalties); `AET` / `Canc.` handled the same
/// way, anything unknown passes through as its own label.
fn status(eps: &str) -> (Value, bool) {
    let eps = eps.trim();
    let low = eps.to_ascii_lowercase();
    // "47'" -> 47, "45+2'" -> 47.
    let elapsed: Option<i64> = {
        let base = eps.trim_end_matches('\'');
        let mut parts = base.split('+');
        match (
            parts.next().and_then(|s| s.trim().parse::<i64>().ok()),
            parts.next().and_then(|s| s.trim().parse::<i64>().ok()),
        ) {
            (Some(b), Some(a)) if eps.ends_with('\'') => Some(b + a),
            (Some(b), None) if b > 0 && eps.ends_with('\'') => Some(b),
            _ => None,
        }
    };
    let (short, long, el, started) = if eps == "NS" || low == "not started" {
        ("NS", "Not Started".to_string(), None, false)
    } else if low.starts_with("postp") {
        ("PST", "Postponed".to_string(), None, false)
    } else if low.starts_with("canc") {
        ("CANC", "Cancelled".to_string(), None, false)
    } else if eps == "HT" || low.contains("half time") || low.contains("halftime") {
        ("HT", "Halftime".to_string(), Some(45), true)
    } else if eps == "FT" {
        ("FT", "Match Finished".to_string(), None, true)
    } else if eps == "AP" {
        ("PEN", "Match Finished".to_string(), None, true)
    } else if eps == "AET" {
        ("AET", "Match Finished".to_string(), None, true)
    } else if let Some(minute) = elapsed {
        let half = if minute > 45 { "2H" } else { "1H" };
        (half, eps.to_string(), Some(minute), true)
    } else if low.contains("1st") || low.contains("first") {
        ("1H", eps.to_string(), None, true)
    } else if low.contains("2nd") || low.contains("second") {
        ("2H", eps.to_string(), None, true)
    } else if eps.is_empty() {
        ("NS", "Not Started".to_string(), None, false)
    } else {
        // Unknown label (e.g. a break/interruption note): show it
        // as-is, goals only if a score is actually present is
        // decided by the caller via Tr1/Tr2 presence below.
        ("LIVE", eps.to_string(), None, true)
    };
    (
        json!({ "short": short, "long": long, "elapsed": el }),
        started,
    )
}

/// `Esd` (`YYYYMMDDHHMMSS`, expressed at UTC+6 per the `/6`
/// path segment) -> ISO 8601 with offset, the kickoff format
/// the frontend `new Date(...)` already parses. Empty when the
/// stamp is missing or out of range.
fn kickoff_iso(esd: Option<&Value>) -> String {
    let raw = match esd {
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::String(s)) => s.trim().to_string(),
        _ => return String::new(),
    };
    if raw.len() != 14 || !raw.chars().all(|c| c.is_ascii_digit()) {
        return String::new();
    }
    let part = |from: usize, to: usize| raw[from..to].parse::<i64>().unwrap_or(-1);
    let (y, mo, d, h, mi, s) = (
        part(0, 4),
        part(4, 6),
        part(6, 8),
        part(8, 10),
        part(10, 12),
        part(12, 14),
    );
    if !(1..=12).contains(&mo)
        || !(1..=31).contains(&d)
        || !(0..=23).contains(&h)
        || !(0..=59).contains(&mi)
        || !(0..=59).contains(&s)
    {
        return String::new();
    }
    format!("{y:04}-{mo:02}-{d:02}T{h:02}:{mi:02}:{s:02}+06:00")
}

/// Normalize one Livescore date payload (`{Stages: [...]}`).
/// Stage order is upstream's (roughly by importance) and is
/// kept; the frontend re-groups by league priority anyway.
pub fn normalize(payload: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    let Some(stages) = payload.get("Stages").and_then(|x| x.as_array()) else {
        return out;
    };
    for stage in stages {
        let country = str_field(Some(stage), "Cnm");
        let league = str_field(Some(stage), "Snm");
        let Some(events) = stage.get("Events").and_then(|x| x.as_array()) else {
            continue;
        };
        for e in events {
            let home = e
                .get("T1")
                .and_then(|x| x.as_array())
                .and_then(|a| a.first());
            let away = e
                .get("T2")
                .and_then(|x| x.as_array())
                .and_then(|a| a.first());
            if str_field(home, "Nm").is_empty() || str_field(away, "Nm").is_empty() {
                continue;
            }
            let (status, started) = status(str_field(Some(e), "Eps"));
            // A started match with no score fields yet (rare
            // label-only rows) keeps null goals, never a fake 0.
            let round = match str_field(Some(e), "ErnInf").trim().parse::<i64>() {
                Ok(n) if n > 0 => format!("Round {n}"),
                _ => String::new(),
            };
            out.push(json!({
                "teams": { "home": team(home), "away": team(away) },
                "goals": {
                    "home": goal(e.get("Tr1"), started),
                    "away": goal(e.get("Tr2"), started),
                },
                "league": { "name": league, "country": country, "round": round },
                "status": status,
                "kickoff": kickoff_iso(e.get("Esd")),
                "livescoreId": e.get("Eid").cloned().unwrap_or(Value::Null),
                "venue": "",
            }));
        }
    }
    out
}

/// Last-good cached Livescore rows for a date, no network. The
/// frontend asks for these only after every fresh source (and
/// cached Sofascore) has failed on today, so stale rows never
/// shadow a live source.
#[tauri::command]
pub fn get_livescore_scores_cached(
    state: State<'_, crate::AppState>,
    date: String,
) -> Result<Value, String> {
    let date = date.trim().to_string();
    if !valid_date(&date) {
        return Err("invalid date (expected YYYYMMDD)".to_string());
    }
    match read_cache(&state.cache_dir, &date) {
        Some(cached) => Ok(Value::Array(cached)),
        None => Err("no cached Livescore scores for that date".to_string()),
    }
}

/// Memory cache + single-flight, mirroring espn.rs: 40 s TTL
/// (shorter than the frontend's 45 s poll, so every poll still
/// fetches fresh; this only dedupes concurrent calls), and the
/// allow_cache flag is part of the key so fresh-only rows never
/// leak into cache-allowed mode or the reverse.
const MEM_TTL: Duration = Duration::from_secs(40);
type MemKey = (PathBuf, String, bool);

fn mem_cache() -> &'static Mutex<HashMap<MemKey, (Arc<Vec<Value>>, Instant)>> {
    static CACHE: OnceLock<Mutex<HashMap<MemKey, (Arc<Vec<Value>>, Instant)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn mem_get(key: &MemKey) -> Option<Arc<Vec<Value>>> {
    let cache = mem_cache().lock().unwrap();
    match cache.get(key) {
        Some((rows, at)) if at.elapsed() < MEM_TTL => Some(Arc::clone(rows)),
        _ => None,
    }
}

fn mem_put(key: MemKey, rows: Arc<Vec<Value>>) {
    let mut cache = mem_cache().lock().unwrap();
    cache.retain(|_, (_, at)| at.elapsed() < MEM_TTL);
    cache.insert(key, (rows, Instant::now()));
}

fn flight_lock(key: &MemKey) -> Arc<tokio::sync::Mutex<()>> {
    static FLIGHTS: OnceLock<Mutex<HashMap<MemKey, Arc<tokio::sync::Mutex<()>>>>> = OnceLock::new();
    let mut flights = FLIGHTS
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
        .unwrap();
    if flights.len() > 64 {
        flights.retain(|_, lock| Arc::strong_count(lock) > 1);
    }
    Arc::clone(flights.entry(key.clone()).or_default())
}

#[tauri::command]
pub async fn get_livescore_scores(
    state: State<'_, crate::AppState>,
    date: String,
    allow_cache: Option<bool>,
) -> Result<Value, String> {
    // allow_cache=false (today): fresh only — on failure error
    // out so the frontend tries the next source before any
    // last-good cache. Default true keeps other dates on
    // fresh -> that date's cache.
    let allow_cache = allow_cache.unwrap_or(true);
    let date = date.trim().to_string();
    if !valid_date(&date) {
        return Err("invalid date (expected YYYYMMDD)".to_string());
    }
    let key: MemKey = (state.cache_dir.clone(), date.clone(), allow_cache);
    if let Some(rows) = mem_get(&key) {
        return Ok(Value::Array((*rows).clone()));
    }
    let flight = flight_lock(&key);
    let _guard = flight.lock().await;
    if let Some(rows) = mem_get(&key) {
        return Ok(Value::Array((*rows).clone()));
    }
    let rows =
        fetch_livescore_scores(&state.api.client(), &state.cache_dir, &date, allow_cache).await?;
    mem_put(key, Arc::clone(&rows));
    Ok(Value::Array((*rows).clone()))
}

/// One Livescore fetch for a date: a single request carries
/// every stage. The disk write lands on the background persist
/// queue (last-good per date, like espn.rs).
async fn fetch_livescore_scores(
    client: &reqwest::Client,
    cache_dir: &Path,
    date: &str,
    allow_cache: bool,
) -> Result<Arc<Vec<Value>>, String> {
    let url = format!(
        "https://prod-public-api.livescore.com/v1/api/app/date/soccer/{date}/6?countryCode=BD&locale=en"
    );
    let fetched = async {
        let resp = client
            .get(&url)
            .header("Accept", "application/json")
            .header("Accept-Language", "en-US,en;q=0.9")
            .header("Referer", "https://www.livescore.com/")
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| crate::net::reqwest_error_detail(&e))?;
        if !resp.status().is_success() {
            return Err(format!("Livescore HTTP {}", resp.status()));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| crate::net::reqwest_error_detail(&e))?;
        Ok::<Vec<Value>, String>(normalize(&payload))
    }
    .await;
    match fetched {
        Ok(rows) => {
            let out = Arc::new(rows);
            if !out.is_empty() {
                let (dir, date, rows) =
                    (cache_dir.to_path_buf(), date.to_string(), Arc::clone(&out));
                crate::last_good::spawn_persist(move || write_cache(&dir, &date, &rows));
            }
            Ok(out)
        }
        Err(e) => {
            if allow_cache {
                if let Some(cached) = read_cache(cache_dir, date) {
                    return Ok(Arc::new(cached));
                }
            }
            Err(format!("Livescore request failed: {e}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payload() -> Value {
        json!({ "Stages": [
            { "Cnm": "Italy", "Snm": "Super Cup", "Events": [{
                "Eid": "1903921", "Eps": "47'", "Tr1": "0", "Tr2": "1",
                "Esd": 20261223010000i64,
                "T1": [{ "Nm": "Inter", "Img": "enet/8636.png", "Abr": "INT" }],
                "T2": [{ "Nm": "Lazio", "Img": "enet/8543.png", "Abr": "LAZ" }]
            }]},
            { "Cnm": "Portugal", "Snm": "Primeira Liga", "Events": [
                { "Eid": "1816486", "Eps": "FT", "Tr1": "3", "Tr2": "2",
                  "ErnInf": "15", "Esd": 20261223004500i64,
                  "T1": [{ "Nm": "SC Braga", "Img": "enet/10264.png", "Abr": "SBR" }],
                  "T2": [{ "Nm": "Academico Viseu", "Img": "", "Abr": "ACA" }] },
                { "Eid": "1816500", "Eps": "NS", "Esd": 20261223220000i64,
                  "T1": [{ "Nm": "Al Nassr", "Abr": "NAS" }],
                  "T2": [{ "Nm": "Al Ahli", "Abr": "AHL" }] },
                { "Eid": "1816501", "Eps": "Postp.",
                  "T1": [{ "Nm": "A", "Abr": "A" }],
                  "T2": [{ "Nm": "B", "Abr": "B" }] },
                { "Eid": "1816502", "Eps": "AP", "Tr1": "2", "Tr2": "2",
                  "T1": [{ "Nm": "C", "Abr": "C" }],
                  "T2": [{ "Nm": "D", "Abr": "D" }] },
                { "Eid": "1816503", "Eps": "HT", "Tr1": "1", "Tr2": "0",
                  "T1": [{ "Nm": "E", "Abr": "E" }],
                  "T2": [{ "Nm": "F", "Abr": "F" }] },
                { "Eid": "1816504", "Eps": "45+2'", "Tr1": "1", "Tr2": "1",
                  "T1": [{ "Nm": "G", "Abr": "G" }],
                  "T2": [{ "Nm": "H", "Abr": "H" }] }
            ]}
        ]})
    }

    #[test]
    fn normalizes_live_ft_ns_postponed_penalties_ht() {
        let rows = normalize(&payload());
        assert_eq!(rows.len(), 7);
        // Live minute + crest host + ids.
        assert_eq!(rows[0]["status"]["short"], "2H");
        assert_eq!(rows[0]["status"]["elapsed"], 47);
        assert_eq!(rows[0]["goals"]["away"], 1);
        assert_eq!(rows[0]["teams"]["home"]["shortName"], "INT");
        assert_eq!(
            rows[0]["teams"]["home"]["logo"],
            "https://lsm-static-prod.livescore.com/medium/enet/8636.png"
        );
        assert_eq!(rows[0]["league"]["name"], "Super Cup");
        assert_eq!(rows[0]["league"]["country"], "Italy");
        assert_eq!(rows[0]["livescoreId"], "1903921");
        assert_eq!(rows[0]["kickoff"], "2026-12-23T01:00:00+06:00");
        // FT + round, missing crest stays empty (initials fallback).
        assert_eq!(rows[1]["status"]["short"], "FT");
        assert_eq!(rows[1]["league"]["round"], "Round 15");
        assert_eq!(rows[1]["teams"]["away"]["logo"], "");
        // NS: no goals invented.
        assert_eq!(rows[2]["status"]["short"], "NS");
        assert!(rows[2]["goals"]["home"].is_null());
        assert_eq!(rows[2]["kickoff"], "2026-12-23T22:00:00+06:00");
        assert_eq!(rows[3]["status"]["short"], "PST");
        assert_eq!(rows[4]["status"]["short"], "PEN");
        assert_eq!(rows[5]["status"]["short"], "HT");
        // Stoppage minute sums like ESPN's displayClock.
        assert_eq!(rows[6]["status"]["elapsed"], 47);
    }

    #[test]
    fn logo_and_kickoff_reject_junk() {
        assert_eq!(logo_url(""), "");
        assert_eq!(logo_url("https://evil.example/x.png"), "");
        assert_eq!(logo_url("../secret.png"), "");
        assert_eq!(logo_url("/abs.png"), "");
        assert_eq!(kickoff_iso(None), "");
        assert_eq!(kickoff_iso(Some(&json!(20261345000000i64))), "");
        assert_eq!(
            kickoff_iso(Some(&json!("20261223153000"))),
            "2026-12-23T15:30:00+06:00"
        );
    }

    #[test]
    fn mem_cache_keys_separate_allow_cache_modes() {
        let dir = std::env::temp_dir().join("vertex-livescore-mem-test");
        let fresh_key: MemKey = (dir.clone(), "20261223".to_string(), false);
        let cached_key: MemKey = (dir, "20261223".to_string(), true);
        mem_put(fresh_key.clone(), Arc::new(vec![json!({"n": 1})]));
        assert!(mem_get(&cached_key).is_none());
        assert_eq!(mem_get(&fresh_key).expect("fresh hit")[0]["n"], 1);
        assert!(Arc::ptr_eq(
            &flight_lock(&fresh_key),
            &flight_lock(&fresh_key)
        ));
        assert!(!Arc::ptr_eq(
            &flight_lock(&fresh_key),
            &flight_lock(&cached_key)
        ));
    }

    #[test]
    fn date_validation() {
        assert!(valid_date("20261223"));
        assert!(!valid_date("2026-12-23"));
        assert!(!valid_date("../../etc"));
    }
}
