//! Sofascore scores (Scores page football data, source-independent).
//!
//! Probe 2026-12-23 (VM, Dhaka): FotMob's matches endpoint answers
//! 403 TURNSTILE_SILENT (see fotmob.rs — we do not bypass that),
//! while Sofascore's public JSON endpoints answer plain requests:
//! `GET {SOFASCORE_API_BASE}/api/v1/category/{id}/scheduled-events/{YYYY-MM-DD}`
//! (21 essential club + national categories only; the whole-sport endpoint is a
//! proven 404 and is never called), `GET /api/v1/sport/football/events/live`
//! for the live set, and `/api/v1/event/{id}/incidents` +
//! `/statistics` + `/lineups` for match detail (lineups carry
//! per-player `statistics.rating`, formation and substitutes;
//! pre-match lineups are predicted, `confirmed:false`, with no
//! ratings yet — probed live 2026-12-23). Team crests load from
//! `https://img.sofascore.com/api/v1/team/{id}/image` and player
//! photos from `.../player/{id}/image` on the same image host
//! (both verified HTTP 200 on 2026-12-23; a missing photo 404s
//! and the frontend falls back to an initials circle). The app
//! calls these JSON/image endpoints directly from Rust — it
//! never loads the Sofascore website, so a website Cloudflare
//! robot check cannot appear in the app. That 403 did happen
//! on 2026-12-23 (`{"error":{"code":403,"reason":"challenge"}}`,
//! VM re-probe + the user's PC empty Scores page), so get_json
//! now sits behind a circuit breaker (see below): a challenge
//! answer cools Sofascore down for 15 minutes (persisted across restarts) with no further
//! network calls, the scores fetch probes with ONE request
//! before any category burst, and the frontend falls back to
//! Livescore -> ESPN -> last-good caches. No captcha is shown
//! or bypassed; search/detail/tables/team/player share the
//! breaker gate and serve their last-good cache (or an honest
//! error) while it is open, then probe again naturally once
//! the cooldown expires (a user retry after cooldown is that
//! probe).
//!
//! Normalized Rust-side into the API-Sports scores shape the
//! frontend already renders (teams/goals/league/status/kickoff,
//! same as espn.rs), plus `sofascoreId`, `categoryId` and `venue`.
//! Fallback order mirrors ESPN: `allow_cache=false` (today) is
//! fresh-only and errors on total failure so the frontend can try
//! the next source before last-good cache
//! (`get_sofascore_scores_cached`); other dates merge/serve the
//! per-date last-good disk cache.

use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::State;
use tokio::sync::Semaphore;

/// Sofascore API base. The official Android app (com.sofascore.results)
/// carries `api.sofascore.com` plus the `api.sofascore1.com` mirror in
/// its host list; `api.sofascore.com` frequently answers 403 Forbidden on
/// the user's PC, while `api.sofascore1.com` answers the same `/api/v1`
/// paths with 200 (probed live 2026-12-25).
const SOFASCORE_API_BASE: &str = "https://api.sofascore1.com";

/// Curated Sofascore categories in display priority order:
/// (category id, country/region name). Ids verified against the
/// live/scheduled payloads on 2026-12-23 (England 1 scheduled
/// events + the live set's category ids).
const CATEGORIES: &[(i64, &str)] = &[
    // National-team competitions live under the regional
    // categories (World Cup/friendlies, AFCON, Asian Cup, Copa
    // America, Gold Cup, OFC) — never filtered out (round23).
    (1468, "World"),
    (1465, "Europe"),
    (1466, "Africa"),
    (1467, "Asia"),
    (1470, "South America"),
    (1469, "North & Central America"),
    (1471, "Oceania"),
    (1, "England"),
    (32, "Spain"),
    (30, "Germany"),
    (31, "Italy"),
    (7, "France"),
    (44, "Portugal"),
    (35, "Netherlands"),
    (46, "Turkey"),
    (22, "Scotland"),
    (33, "Belgium"),
    (17, "Austria"),
    (25, "Switzerland"),
    (67, "Greece"),
    (47, "Poland"),
    (14, "Croatia"),
    (8, "Denmark"),
    (5, "Norway"),
    (9, "Sweden"),
    (352, "India"),
    (1088, "Bangladesh"),
    (310, "Saudi Arabia"),
    (52, "Japan"),
    (291, "South Korea"),
    (34, "Australia"),
    (13, "Brazil"),
    (48, "Argentina"),
    (26, "USA"),
    (12, "Mexico"),
];

/// Scheduled-fixture fetch subset (2026-12-24, 403 still frequent):
/// whole-sport scheduled-events 404s, so fixtures cost one request
/// per category. 29 categories + cricket + team fan-out tripped the
/// challenge despite pacing. Fixtures fetch only these 21 essential
/// categories (national regions + Europe, top-5 +
/// Portugal/Netherlands/Turkey, India, Bangladesh, Saudi, Brazil,
/// Argentina, USA); the live endpoint
/// (1 request) still merges live rows from all 35 curated
/// categories, and Livescore covers the long tail in fallback.
/// Tradeoff: scheduled (not-yet-live) fixtures from Scotland,
/// Belgium, Austria, Switzerland, Greece, Poland, Croatia, Denmark,
/// Norway, Sweden, Japan, South Korea, Australia and Mexico no
/// longer come from Sofascore; they appear live, or via fallback.
const SCHED_CATEGORY_IDS: &[i64] = &[
    1468, 1465, 1466, 1467, 1470, 1469, 1471,
    1, 32, 30, 31, 7, 44, 35, 46, 352, 1088, 310, 13, 48, 26,
];

fn category_priority(id: i64) -> usize {
    CATEGORIES
        .iter()
        .position(|(cid, _)| *cid == id)
        .unwrap_or(usize::MAX)
}

fn is_curated(id: i64) -> bool {
    CATEGORIES.iter().any(|(cid, _)| *cid == id)
}

// --- dates -----------------------------------------------------------

/// Days since 1970-01-01 for a civil date (Howard Hinnant's
/// algorithm); inverse of `civil_from_days`.
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// Parse + validate a `YYYYMMDD` date (real calendar day, leap
/// years included). Returns (year, month, day).
fn parse_date(date: &str) -> Option<(i64, i64, i64)> {
    if date.len() != 8 || !date.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let y: i64 = date[0..4].parse().ok()?;
    let m: i64 = date[4..6].parse().ok()?;
    let d: i64 = date[6..8].parse().ok()?;
    if !(1..=12).contains(&m) || d < 1 {
        return None;
    }
    // Round-trip through the civil conversion rejects 20260230 etc.
    if civil_from_days(days_from_civil(y, m, d)) != (y, m, d) {
        return None;
    }
    Some((y, m, d))
}

fn valid_date(date: &str) -> bool {
    parse_date(date).is_some()
}

/// `YYYYMMDD` -> `YYYY-MM-DD` for the scheduled-events path.
fn dashed_date(date: &str) -> Option<String> {
    let (y, m, d) = parse_date(date)?;
    Some(format!("{y:04}-{m:02}-{d:02}"))
}

/// Unix seconds -> ISO 8601 UTC (`2026-12-22T19:25:00Z`), the
/// kickoff format the frontend `new Date(...)` already parses.
fn iso_from_unix(ts: i64) -> String {
    let days = ts.div_euclid(86400);
    let secs = ts.rem_euclid(86400);
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        secs / 3600,
        (secs % 3600) / 60,
        secs % 60
    )
}

/// ISO 8601 UTC (`2026-12-28T01:00:00Z`, iso_from_unix output)
/// back to unix seconds; None on anything else.
fn iso_to_unix(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 20 || b[4] != b'-' || b[7] != b'-' || b[10] != b'T'
        || b[13] != b':' || b[16] != b':' || b[19] != b'Z' {
        return None;
    }
    let num = |a: usize, z: usize| s[a..z].parse::<i64>().ok();
    let (y, mo, d) = (num(0, 4)?, num(5, 7)?, num(8, 10)?);
    let (h, mi, sec) = (num(11, 13)?, num(14, 16)?, num(17, 19)?);
    if !(1..=12).contains(&mo) || !(1..=31).contains(&d)
        || h > 23 || mi > 59 || sec > 60 {
        return None;
    }
    Some(days_from_civil(y, mo, d) * 86400 + h * 3600 + mi * 60 + sec)
}

fn now_unix() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// The live endpoint only makes sense for today; the frontend
/// passes its local (Dhaka, UTC+6) date while Sofascore dates are
/// UTC-ish, so "today-ish" allows one day either side of UTC
/// today. A live match that kicked off late yesterday is then
/// still merged into today's page (and vice versa).
fn is_todayish(date: &str, now: i64) -> bool {
    let Some((y, m, d)) = parse_date(date) else {
        return false;
    };
    let requested = days_from_civil(y, m, d);
    let today = now.div_euclid(86400);
    (requested - today).abs() <= 1
}

// --- last-good disk cache (per date, like espn.rs) -------------------

fn cache_file(date: &str) -> String {
    format!("sofascore_scores_{date}.json")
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

// --- normalization ---------------------------------------------------

fn str_field<'a>(v: Option<&'a Value>, key: &str) -> &'a str {
    v.and_then(|v| v.get(key))
        .and_then(|x| x.as_str())
        .unwrap_or("")
}

/// Sofascore team -> {name, shortName, altName, logo}.
/// `shortName` is the name code (SCB, like ESPN's abbreviation),
/// `altName` the short display name (Braga); each falls back to
/// the other, then to the full name.
fn team(v: &Value) -> Value {
    let name = str_field(Some(v), "name");
    let code = str_field(Some(v), "nameCode");
    let short = str_field(Some(v), "shortName");
    let short_name = if !code.is_empty() {
        code
    } else if !short.is_empty() {
        short
    } else {
        name
    };
    let alt_name = if !short.is_empty() { short } else { name };
    let logo = match v.get("id").and_then(|x| x.as_i64()) {
        Some(id) if id > 0 => format!("https://img.sofascore.com/api/v1/team/{id}/image"),
        _ => String::new(),
    };
    json!({
        "id": v.get("id").cloned().unwrap_or(Value::Null),
        "name": name,
        "shortName": short_name,
        "altName": alt_name,
        "logo": logo,
    })
}

fn goal(score: Option<&Value>, started: bool) -> Value {
    if !started {
        return Value::Null;
    }
    match score.and_then(|s| {
        s.get("current")
            .and_then(|x| x.as_i64())
            .or_else(|| s.get("display").and_then(|x| x.as_i64()))
    }) {
        Some(n) => json!(n),
        None => Value::Null,
    }
}

/// Live minute from the period clock: `time.initial` is the
/// period's start offset in seconds (0 first half, 2700 second,
/// 5400/6300 extra time) and `currentPeriodStartTimestamp` when
/// that period actually kicked off, so the displayed minute is
/// initial/60 + elapsed-in-period minutes + 1 (kickoff shows 1').
/// Stoppage time keeps counting (45+2 shows 47, like ESPN's
/// summed displayClock). None when Sofascore sends no period
/// clock.
fn live_minute(e: &Value, now: i64) -> Option<i64> {
    let time = e.get("time");
    let status_time = e.get("statusTime");
    let initial = time
        .and_then(|t| t.get("initial"))
        .and_then(|x| x.as_i64())
        .or_else(|| {
            status_time
                .and_then(|t| t.get("initial"))
                .and_then(|x| x.as_i64())
        })?;
    let period_start = time
        .and_then(|t| t.get("currentPeriodStartTimestamp"))
        .and_then(|x| x.as_i64())
        .or_else(|| {
            status_time
                .and_then(|t| t.get("timestamp"))
                .and_then(|x| x.as_i64())
        })?;
    let in_period = (now - period_start).max(0) / 60;
    Some((initial / 60 + in_period + 1).clamp(1, 130))
}

/// Sofascore status {code,type,description} -> API-Sports-ish
/// {short,long,elapsed} the Scores UI already classifies, plus
/// whether the match has started (goals are shown only then).
/// Type/description lead; the numeric code is the fallback
/// (6/7 halves, 31 halftime, 50 penalties, 60 postponed,
/// 70 cancelled, 80 interrupted, 90 abandoned, 100 ended,
/// 110 after extra time, 120 after penalties).
fn status(e: &Value, now: i64) -> (Value, bool) {
    let st = e.get("status");
    let code = st
        .and_then(|s| s.get("code"))
        .and_then(|x| x.as_i64())
        .unwrap_or(-1);
    let ty = str_field(st, "type").to_ascii_lowercase();
    let desc = str_field(st, "description").to_string();
    let low = desc.to_ascii_lowercase();
    let minute = live_minute(e, now);
    let clock = |fallback: &str| match minute {
        Some(m) => format!("{m}'"),
        None if !desc.is_empty() => desc.clone(),
        None => fallback.to_string(),
    };
    let (short, long, elapsed, started) =
        if ty == "postponed" || low.contains("postponed") || code == 60 {
            ("PST", "Postponed".to_string(), None, false)
        } else if ty == "canceled" || ty == "cancelled" || low.contains("cancel") || code == 70 {
            ("CANC", "Cancelled".to_string(), None, false)
        } else if low.contains("abandoned") || code == 90 {
            ("ABD", "Abandoned".to_string(), None, true)
        } else if ty == "interrupted" || low.contains("interrupted") || code == 80 {
            ("INT", "Interrupted".to_string(), None, true)
        } else if ty == "finished"
            || low.contains("ended")
            || low.starts_with("after ")
            || matches!(code, 100 | 110 | 120)
        {
            let short = if low.contains("penalt") || code == 120 {
                "PEN"
            } else if low.contains("extra") || code == 110 {
                "AET"
            } else if low.contains("awarded") {
                "AWD"
            } else if low.contains("walkover") {
                "WO"
            } else {
                "FT"
            };
            (short, "Match Finished".to_string(), None, true)
        } else if ty == "inprogress" || matches!(code, 6 | 7 | 31 | 41 | 42 | 50) {
            if low.contains("halftime") || low.contains("half time") || code == 31 {
                ("HT", "Halftime".to_string(), Some(45), true)
            } else if low.contains("penalt") || code == 50 {
                ("P", "Penalties".to_string(), None, true)
            } else if low.contains("extra") || matches!(code, 41 | 42) {
                ("ET", clock("Extra Time"), minute, true)
            } else if low.contains("2nd") || low.contains("second") || code == 7 {
                ("2H", clock("Live"), minute, true)
            } else if low.contains("1st") || low.contains("first") || code == 6 {
                ("1H", clock("Live"), minute, true)
            } else {
                let half = if minute.unwrap_or(0) > 45 { "2H" } else { "1H" };
                (half, clock("Live"), minute, true)
            }
        } else {
            ("NS", "Not Started".to_string(), None, false)
        };
    (
        json!({ "short": short, "long": long, "elapsed": elapsed }),
        started,
    )
}

fn round(e: &Value) -> String {
    let info = e.get("roundInfo");
    let name = str_field(info, "name");
    if !name.is_empty() {
        return name.to_string();
    }
    match info.and_then(|i| i.get("round")) {
        Some(Value::Number(n)) => format!("Round {n}"),
        Some(Value::String(s)) if !s.is_empty() => s.clone(),
        _ => String::new(),
    }
}

fn venue(e: &Value) -> String {
    match e.get("venue") {
        Some(Value::String(s)) => s.clone(),
        Some(v) => {
            let name = str_field(Some(v), "name");
            if !name.is_empty() {
                return name.to_string();
            }
            let stadium = str_field(v.get("stadium"), "name");
            if !stadium.is_empty() {
                return stadium.to_string();
            }
            str_field(v.get("city"), "name").to_string()
        }
        None => String::new(),
    }
}

/// Cricket innings text ("169/5 (16.3 ov) – 168/8 (20 ov)")
/// from homeScore/awayScore innings; empty for football and
/// for matches that have not started. Probed 2026-12-23:
/// category/1343 scheduled-events carries innings.inning1
/// {score, wickets, overs}.
fn cricket_score_text(e: &Value, started: bool) -> String {
    if !started {
        return String::new();
    }
    let side = |key: &str| -> String {
        let innings = e.get(key).and_then(|s| s.get("innings"));
        let first = innings.and_then(|i| i.get("inning1"));
        let Some(first) = first else { return String::new() };
        let score = first.get("score").and_then(|x| x.as_i64());
        let Some(score) = score else { return String::new() };
        let wickets = first.get("wickets").and_then(|x| x.as_i64());
        let overs = first.get("overs").and_then(|x| x.as_f64());
        let mut text = match wickets {
            Some(w) => format!("{score}/{w}"),
            None => format!("{score}"),
        };
        if let Some(overs) = overs {
            text.push_str(&format!(" ({overs} ov)"));
        }
        text
    };
    let (home, away) = (side("homeScore"), side("awayScore"));
    if home.is_empty() && away.is_empty() {
        String::new()
    } else {
        format!("{home} – {away}")
    }
}

/// Normalize one Sofascore event. `fallback_country` /
/// `fallback_category` are the curated category the event was
/// fetched under (the payload's own category wins when present).
pub fn normalize_event(
    e: &Value,
    fallback_country: &str,
    fallback_category: i64,
    now: i64,
) -> Option<Value> {
    let home = e.get("homeTeam")?;
    let away = e.get("awayTeam")?;
    if str_field(Some(home), "name").is_empty() || str_field(Some(away), "name").is_empty() {
        return None;
    }
    let tournament = e.get("tournament");
    let category = tournament.and_then(|t| t.get("category"));
    let category_id = category
        .and_then(|c| c.get("id"))
        .and_then(|x| x.as_i64())
        .unwrap_or(fallback_category);
    let country = {
        let name = str_field(category, "name");
        if !name.is_empty() {
            name
        } else if !fallback_country.is_empty() {
            fallback_country
        } else {
            str_field(category.and_then(|c| c.get("country")), "name")
        }
    };
    let league_name = {
        let name = str_field(tournament, "name");
        if !name.is_empty() {
            name
        } else {
            str_field(tournament.and_then(|t| t.get("uniqueTournament")), "name")
        }
    };
    let tournament_id = tournament
        .and_then(|t| t.get("uniqueTournament"))
        .and_then(|u| u.get("id"))
        .and_then(|x| x.as_i64());
    let league_logo = tournament_id
        .filter(|id| *id > 0)
        .map(|id| format!("https://img.sofascore.com/api/v1/unique-tournament/{id}/image"))
        .unwrap_or_default();
    let sport = str_field(category.and_then(|c| c.get("sport")), "name")
        .to_ascii_lowercase();
    let (status, started) = status(e, now);
    let kickoff = e
        .get("startTimestamp")
        .and_then(|x| x.as_i64())
        .map(iso_from_unix)
        .unwrap_or_default();
    Some(json!({
        "teams": { "home": team(home), "away": team(away) },
        "goals": {
            "home": goal(e.get("homeScore"), started),
            "away": goal(e.get("awayScore"), started),
        },
        "league": { "name": league_name, "country": country, "round": round(e),
                    "tournamentId": tournament_id, "logo": league_logo },
        "sport": sport,
        "scoreText": cricket_score_text(e, started),
        "status": status,
        "kickoff": kickoff,
        "sofascoreId": e.get("id").cloned().unwrap_or(Value::Null),
        "categoryId": category_id,
        "venue": venue(e),
    }))
}

/// Normalize a scheduled-events / live payload (`{events: [...]}`).
pub fn normalize(
    payload: &Value,
    fallback_country: &str,
    fallback_category: i64,
    now: i64,
) -> Vec<Value> {
    payload
        .get("events")
        .and_then(|x| x.as_array())
        .map(|events| {
            events
                .iter()
                .filter_map(|e| normalize_event(e, fallback_country, fallback_category, now))
                .collect()
        })
        .unwrap_or_default()
}

// --- match detail ----------------------------------------------------

fn player_name(v: Option<&Value>) -> String {
    str_field(v, "name").to_string()
}

fn player_id(v: Option<&Value>) -> Value {
    v.and_then(|x| x.get("id")).cloned().unwrap_or(Value::Null)
}

/// Incidents -> chronological timeline rows. Sofascore returns
/// newest first; goals/cards/substitutions/period markers (plus
/// VAR decisions and shootout kicks when present) are kept,
/// injury-time announcements are dropped. For substitutions
/// `player` is the player coming on and `assist` the player
/// going off; for goals `assist` is the assister.
fn normalize_incidents(payload: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    let Some(incidents) = payload.get("incidents").and_then(|x| x.as_array()) else {
        return out;
    };
    for inc in incidents {
        let incident_type = str_field(Some(inc), "incidentType");
        let class = str_field(Some(inc), "incidentClass");
        let (kind, player, assist, text, player_id, assist_id) = match incident_type {
            "goal" => (
                "goal",
                player_name(inc.get("player")),
                player_name(inc.get("assist1")),
                // "regular" needs no label; penalty / ownGoal do.
                if class.is_empty() || class == "regular" {
                    String::new()
                } else {
                    class.to_string()
                },
                player_id(inc.get("player")),
                player_id(inc.get("assist1")),
            ),
            "card" => {
                let kind = match class {
                    "yellow" => "yellow_card",
                    "red" => "red_card",
                    "yellowRed" => "second_yellow_card",
                    _ => "card",
                };
                (
                    kind,
                    player_name(inc.get("player")),
                    String::new(),
                    str_field(Some(inc), "reason").to_string(),
                    player_id(inc.get("player")),
                    Value::Null,
                )
            }
            "substitution" => {
                let player_in = player_name(inc.get("playerIn"));
                let player_out = player_name(inc.get("playerOut"));
                let text = if player_in.is_empty() || player_out.is_empty() {
                    String::new()
                } else {
                    format!("{player_in} on for {player_out}")
                };
                ("substitution", player_in, player_out, text,
                 player_id(inc.get("playerIn")), player_id(inc.get("playerOut")))
            }
            "period" => (
                "period",
                String::new(),
                String::new(),
                str_field(Some(inc), "text").to_string(),
                Value::Null,
                Value::Null,
            ),
            "varDecision" => ("var", player_name(inc.get("player")), String::new(), {
                let text = str_field(Some(inc), "text");
                if text.is_empty() {
                    class.to_string()
                } else {
                    text.to_string()
                }
            }, player_id(inc.get("player")), Value::Null),
            "penaltyShootout" => (
                "penalty_shootout",
                player_name(inc.get("player")),
                String::new(),
                class.to_string(),
                player_id(inc.get("player")),
                Value::Null,
            ),
            // injuryTime and anything unknown: not timeline rows.
            _ => continue,
        };
        // Period markers carry addedTime 999 as a sentinel.
        let added = inc
            .get("addedTime")
            .and_then(|x| x.as_i64())
            .filter(|a| (1..90).contains(a));
        out.push(json!({
            "minute": inc.get("time").and_then(|x| x.as_i64()),
            "added": added,
            "type": kind,
            "team": match inc.get("isHome").and_then(|x| x.as_bool()) {
                Some(true) => json!("home"),
                Some(false) => json!("away"),
                None => Value::Null,
            },
            "player": player,
            "playerId": player_id,
            "assist": assist,
            "assistId": assist_id,
            "text": text,
            "homeScore": inc.get("homeScore").and_then(|x| x.as_i64()),
            "awayScore": inc.get("awayScore").and_then(|x| x.as_i64()),
        }));
    }
    // Newest-first upstream -> chronological for the UI. A period
    // marker closes its minute (HT at 45' after a 45+2' card, FT
    // at 90' after 90+3'), so it sorts after every added-time row
    // of the same minute; the stable sort keeps upstream order
    // for true ties.
    out.sort_by_key(|row| {
        let added = if row.get("type").and_then(|x| x.as_str()) == Some("period") {
            99
        } else {
            row.get("added").and_then(|x| x.as_i64()).unwrap_or(0)
        };
        (
            row.get("minute").and_then(|x| x.as_i64()).unwrap_or(0),
            added,
        )
    });
    out
}

/// Statistics -> flat rows from the ALL period (first period as
/// fallback), first three groups only, de-duplicated by stat
/// name (Match overview repeats items from the Shots group),
/// capped at 20 rows. Home/away keep Sofascore's display strings
/// ("63%", "11", "289/323 (89%)").
fn normalize_stats(payload: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    let Some(periods) = payload.get("statistics").and_then(|x| x.as_array()) else {
        return out;
    };
    let period = periods
        .iter()
        .find(|p| str_field(Some(p), "period") == "ALL")
        .or_else(|| periods.first());
    let Some(groups) = period
        .and_then(|p| p.get("groups"))
        .and_then(|x| x.as_array())
    else {
        return out;
    };
    let display = |item: &Value, key: &str, value_key: &str| -> String {
        let s = str_field(Some(item), key);
        if !s.is_empty() {
            return s.to_string();
        }
        match item.get(value_key) {
            Some(Value::Number(n)) => n.to_string(),
            _ => String::new(),
        }
    };
    let mut seen: HashSet<String> = HashSet::new();
    for group in groups.iter().take(3) {
        let Some(items) = group.get("statisticsItems").and_then(|x| x.as_array()) else {
            continue;
        };
        for item in items {
            if out.len() >= 20 {
                return out;
            }
            let name = str_field(Some(item), "name");
            if name.is_empty() || !seen.insert(name.to_ascii_lowercase()) {
                continue;
            }
            out.push(json!({
                "name": name,
                "home": display(item, "home", "homeValue"),
                "away": display(item, "away", "awayValue"),
            }));
        }
    }
    out
}

/// Manager photo URL from a manager object: Sofascore serves
/// coach photos at manager/{id}/image (probed 2026-12-24:
/// Hans-Dieter Flick id 793676 -> 200 webp 150x150; the
/// player/{id}/image route 404s for manager ids). Empty when
/// the payload carries no manager id — UI falls back to
/// initials, never a fake photo.
fn manager_photo(manager: Option<&Value>) -> String {
    manager
        .and_then(|m| m.get("id"))
        .and_then(|x| x.as_i64())
        .filter(|id| *id > 0)
        .map(|id| format!(
            "https://img.sofascore.com/api/v1/manager/{id}/image"
        ))
        .unwrap_or_default()
}

/// One side of a lineups payload -> {formation, players[]}.
/// Rating comes from `statistics.rating` (absent pre-match and
/// for unused substitutes; a sub who just came on may have
/// minutes but no rating yet). Position prefers the lineup slot
/// position over the player's registered position.
fn normalize_lineup_side(side: Option<&Value>, coach: &str, coach_photo: &str) -> Value {
    let players = side
        .and_then(|s| s.get("players"))
        .and_then(|x| x.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|entry| {
                    let player = entry.get("player")?;
                    let name = str_field(Some(player), "name");
                    if name.is_empty() {
                        return None;
                    }
                    let short = str_field(Some(player), "shortName");
                    let stats = entry.get("statistics");
                    let rating = stats
                        .and_then(|st| st.get("rating"))
                        .and_then(|x| x.as_f64())
                        .filter(|r| (0.0..=10.0).contains(r));
                    let position = {
                        let slot = str_field(Some(entry), "position");
                        if !slot.is_empty() {
                            slot
                        } else {
                            str_field(Some(player), "position")
                        }
                    };
                    let photo = player.get("id")
                        .and_then(|x| x.as_i64())
                        .filter(|id| *id > 0)
                        .map(|id| format!(
                            "https://img.sofascore.com/api/v1/player/{id}/image"
                        ))
                        .unwrap_or_default();
                    Some(json!({
                        "id": player.get("id").cloned().unwrap_or(Value::Null),
                        "name": name,
                        "photo": photo,
                        "captain": entry.get("captain")
                            .and_then(|x| x.as_bool()).unwrap_or(false),
                        "shortName": if short.is_empty() { name } else { short },
                        "number": entry.get("shirtNumber")
                            .and_then(|x| x.as_i64())
                            .or_else(|| entry.get("jerseyNumber")
                                .and_then(|x| x.as_str())
                                .and_then(|s| s.parse::<i64>().ok())),
                        "position": position,
                        "substitute": entry.get("substitute")
                            .and_then(|x| x.as_bool()).unwrap_or(false),
                        "rating": rating,
                        "minutes": stats
                            .and_then(|st| st.get("minutesPlayed"))
                            .and_then(|x| x.as_i64()),
                    }))
                })
                .collect::<Vec<Value>>()
        })
        .unwrap_or_default();
    // Coach: event payload manager name wins; lineups
    // supportStaff (often empty, probed 2026-12-23) is fallback.
    let staff = side
        .and_then(|x| x.get("supportStaff"))
        .and_then(|x| x.as_array())
        .and_then(|list| list.first());
    let staff_coach = staff
        .map(|m| {
            let n = str_field(Some(m), "name");
            if n.is_empty() {
                str_field(m.get("manager"), "name")
            } else { n }
        })
        .unwrap_or_default();
    let staff_photo = staff
        .map(|m| {
            let direct = manager_photo(Some(m));
            if direct.is_empty() {
                manager_photo(m.get("manager"))
            } else { direct }
        })
        .unwrap_or_default();
    json!({
        "formation": str_field(side, "formation"),
        "coach": if coach.is_empty() { staff_coach.to_string() } else { coach.to_string() },
        "coachPhoto": if coach_photo.is_empty() { staff_photo } else { coach_photo.to_string() },
        "players": players,
    })
}

/// Lineups payload -> {confirmed, home, away}, or Null when the
/// payload carries no players at all (detail then shows no
/// lineup section rather than an empty one).
fn normalize_lineups(payload: &Value, event: &Value) -> Value {
    let ev = event.get("event").unwrap_or(event);
    let manager = |key: &str| {
        ev.get(key)
            .and_then(|t| t.get("manager"))
            .map(|m| str_field(Some(m), "name"))
            .unwrap_or_default()
    };
    let manager_img = |key: &str| {
        manager_photo(ev.get(key).and_then(|t| t.get("manager")))
    };
    let home = normalize_lineup_side(payload.get("home"),
        &manager("homeTeam"), &manager_img("homeTeam"));
    let away = normalize_lineup_side(payload.get("away"),
        &manager("awayTeam"), &manager_img("awayTeam"));
    let count = |side: &Value| {
        side.get("players")
            .and_then(|x| x.as_array())
            .map(|a| a.len())
            .unwrap_or(0)
    };
    if count(&home) == 0 && count(&away) == 0 {
        return Value::Null;
    }
    json!({
        "confirmed": payload.get("confirmed")
            .and_then(|x| x.as_bool()).unwrap_or(false),
        "home": home,
        "away": away,
    })
}

/// Normalize an incidents + statistics + lineups triple into
/// the detail shape.
pub fn normalize_detail(
    incidents: &Value,
    statistics: &Value,
    lineups: &Value,
    event: &Value,
) -> Value {
    // Header truth (2026-12-28): the match page header came from
    // the list row, whose scheduled cache can be hours stale
    // (Not Started over a finished match, goals below). The
    // event payload is already fetched here; carry its fresh
    // status/score so the header paints from detail, not cache.
    let ev = event.get("event").unwrap_or(event);
    json!({
        "events": normalize_incidents(incidents),
        "stats": normalize_stats(statistics),
        "lineups": normalize_lineups(lineups, event),
        "event": normalize_event(ev, "", 0, now_unix())
            .unwrap_or(Value::Null),
        "h2h": Value::Null,
    })
}

/// H2H summary + previous meetings. The summary comes from
/// `/event/{id}/h2h` (teamDuel wins/draws, probed 2026-12-23);
/// that endpoint carries no meeting list (…/h2h/events 404s),
/// so meetings are the home team's recent events filtered to
/// this opponent, current match excluded.
pub fn normalize_h2h(summary: &Value, meetings: Vec<Value>) -> Value {
    let duel = summary.get("teamDuel");
    let num = |key: &str| duel.and_then(|d| d.get(key)).and_then(|x| x.as_i64());
    if num("homeWins").is_none() && meetings.is_empty() {
        return Value::Null;
    }
    json!({
        "homeWins": num("homeWins"),
        "draws": num("draws"),
        "awayWins": num("awayWins"),
        "meetings": meetings,
    })
}

// --- fetching --------------------------------------------------------

// --- challenge circuit breaker ---------------------------------------
//
// 2026-12-23: every Sofascore endpoint answered HTTP 403
// {"error":{"code":403,"reason":"challenge"}} after a day of
// 29-category bursts on a 45 s poll. Hammering through a
// challenge only keeps it alive, so: the first 403 challenge
// opens the breaker for 15 minutes; while open, get_json
// errors immediately with NO network call (scores, search,
// detail, tables, team and player all share the gate and fall
// back to their last-good caches). After the cooldown the next
// call is the single probe — the scores fetch probes first
// before its burst (fetch_sofascore_scores), the other
// surfaces are single requests already — and a fresh challenge
// re-opens the breaker for another 15 minutes. Persisted to
// disk: a restart during cooldown probes nothing.
const CHALLENGE_COOLDOWN: Duration = Duration::from_secs(15 * 60);

fn breaker_until() -> &'static Mutex<Option<Instant>> {
    static UNTIL: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    UNTIL.get_or_init(|| Mutex::new(None))
}

/// Pure breaker decision (unit-tested): blocked while `until`
/// is in the future; allowed with no deadline or once it passes.
fn breaker_blocked(until: Option<Instant>, now: Instant) -> bool {
    matches!(until, Some(deadline) if deadline > now)
}

fn breaker_open() -> Option<Duration> {
    if breaker_until().lock().unwrap().is_none() {
        if let Some(dir) = breaker_dir() {
            if let Ok(text) = std::fs::read_to_string(dir.join("sofascore_breaker.txt")) {
                if let Ok(deadline) = text.trim().parse::<i64>() {
                    let left = deadline - now_unix();
                    if left > 0 {
                        *breaker_until().lock().unwrap() =
                            Some(Instant::now() + Duration::from_secs(left as u64));
                    }
                }
            }
        }
    }
    let until = *breaker_until().lock().unwrap();
    let now = Instant::now();
    if breaker_blocked(until, now) {
        until.map(|deadline| deadline - now)
    } else {
        None
    }
}

fn breaker_trip() {
    *breaker_until().lock().unwrap() = Some(Instant::now() + CHALLENGE_COOLDOWN);
    if let Some(dir) = breaker_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let _ = std::fs::write(dir.join("sofascore_breaker.txt"),
            (now_unix() + CHALLENGE_COOLDOWN.as_secs() as i64).to_string());
    }
}
fn breaker_dir() -> Option<PathBuf> { breaker_dir_cell().lock().unwrap().clone() }
fn init_breaker_dir(dir: &Path) {
    *breaker_dir_cell().lock().unwrap() = Some(dir.to_path_buf());
}
fn breaker_dir_cell() -> &'static Mutex<Option<PathBuf>> {
    static CELL: OnceLock<Mutex<Option<PathBuf>>> = OnceLock::new();
    CELL.get_or_init(|| Mutex::new(None))
}

/// A 403 whose body carries Sofascore's challenge reason (the
/// probed shape is {"error":{"code":403,"reason":"challenge"}}).
/// A plain 403 without that reason does not trip the breaker.
fn is_challenge(status: u16, body: &str) -> bool {
    status == 403 && body.to_ascii_lowercase().contains("challenge")
}

/// Error-string marker the scores fetch uses to abort its burst
/// (the probe already proved Sofascore is challenging us).
fn is_challenge_error(err: &str) -> bool {
    err.contains("403") && err.to_ascii_lowercase().contains("challenge")
}

/// Connection-level failure (TLS, DNS, refused): every following
/// call to the same host fails identically, so stop after the
/// probe instead of repeating the same error per section
/// (PC 2026-12-23: five copies of UnknownIssuer on one page).
fn is_connect_error(err: &str) -> bool {
    let e = err.to_ascii_lowercase();
    e.contains("error sending request")
        || e.contains("invalid peer certificate")
        || e.contains("dns error")
        || e.contains("connection refused")
}

/// "label: error" lines with identical errors collapsed to one
/// line naming every affected section.
fn dedupe_warnings(warnings: &[String]) -> String {
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    for w in warnings {
        let (label, err) = match w.split_once(": ") {
            Some((l, e)) => (l.to_string(), e.to_string()),
            None => (String::new(), w.clone()),
        };
        match groups.iter_mut().find(|(e, _)| *e == err) {
            Some((_, labels)) => labels.push(label),
            None => groups.push((err, vec![label])),
        }
    }
    groups
        .iter()
        .map(|(err, labels)| {
            let labels: Vec<&str> =
                labels.iter().map(|l| l.as_str()).filter(|l| !l.is_empty()).collect();
            if labels.is_empty() { err.clone() }
            else { format!("{}: {err}", labels.join(", ")) }
        })
        .collect::<Vec<_>>()
        .join("; ")
}

// Manual retry (Shihab 2026-12-23): user may clear the
// breaker once instead of waiting out the cooldown. Guarded
// to one manual clear per 30 s so it cannot hammer.
fn manual_reset_at() -> &'static Mutex<Option<Instant>> {
    static AT: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    AT.get_or_init(|| Mutex::new(None))
}
fn manual_reset_allowed(last: Option<Instant>, now: Instant) -> bool {
    matches!(last, None) || last.map(|t| now.duration_since(t)
        >= Duration::from_secs(120)).unwrap_or(true)
}
#[tauri::command]
pub fn reset_sofascore_breaker() -> Result<bool, String> {
    let now = Instant::now();
    let mut last = manual_reset_at().lock().unwrap();
    if !manual_reset_allowed(*last, now) {
        return Err("Retry already used — wait 2 minutes".into());
    }
    *last = Some(now);
    *breaker_until().lock().unwrap() = None;
    if let Some(dir) = breaker_dir() {
        let _ = std::fs::remove_file(dir.join("sofascore_breaker.txt"));
    }
    Ok(true)
}

// Permanent 403 prevention (Shihab 2026-12-23): the block was
// volume-shaped — whole-sport scheduled-events 404s, so every
// scores cycle fell into a 29-category burst, plus +-1 day
// prefetch (58 more), cricket categories, team-page fan-out
// and a 45 s poll, all unpaced. Every Sofascore GET now goes
// through one paced, coalescing cache: request starts are
// spaced, identical URLs are served from memory inside their
// TTL, so bursts become a slow trickle and repeats are free.
const PACE: Duration = Duration::from_millis(400);
fn pace_slot() -> &'static Mutex<Option<Instant>> {
    static SLOT: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    SLOT.get_or_init(|| Mutex::new(None))
}
async fn pace() {
    let wait = {
        let mut slot = pace_slot().lock().unwrap();
        let now = Instant::now();
        let start = match *slot {
            Some(t) if t > now => t,
            _ => now,
        };
        *slot = Some(start + PACE);
        start.duration_since(now)
    };
    if !wait.is_zero() {
        tokio::time::sleep(wait).await;
    }
}
fn url_ttl(url: &str) -> Duration {
    if url.contains("/incidents") || url.contains("/statistics")
        || url.contains("/lineups")
        || (url.contains("/api/v1/event/") && !url.contains("/h2h")) {
        // Match detail (2026-12-28): event/incidents/stats/lineups
        // were on the 5-minute default, so a finished match kept
        // painting Not Started with goals below. Detail is live
        // data: 30 s, same as the live set.
        Duration::from_secs(30)
    } else if url.contains("/events/live") {
        Duration::from_secs(30)
    } else if url.contains("scheduled-events")
        || url.contains("/categories")
        || url.contains("/seasons")
        || url.contains("standings")
        || url.contains("unique-tournaments")
        || url.contains("/achievements")
        || url.contains("/players")
        || url.contains("top-players")
        || url.contains("statistics/overall") {
        Duration::from_secs(6 * 60 * 60)
    } else if url.contains("/events/next/") || url.contains("/events/last/") {
        Duration::from_secs(2 * 60 * 60)
    } else if url.contains("/search/") {
        Duration::from_secs(30 * 60)
    } else {
        Duration::from_secs(5 * 60)
    }
}
fn url_cache() -> &'static Mutex<HashMap<String, (Value, Instant)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Value, Instant)>>> =
        OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}
fn url_cache_get(url: &str) -> Option<Value> {
    let cache = url_cache().lock().unwrap();
    match cache.get(url) {
        Some((v, at)) if at.elapsed() < url_ttl(url) => Some(v.clone()),
        _ => None,
    }
}
fn url_cache_put(url: &str, value: &Value) {
    let mut cache = url_cache().lock().unwrap();
    cache.retain(|u, (_, at)| at.elapsed() < url_ttl(u));
    cache.insert(url.to_string(), (value.clone(), Instant::now()));
}

async fn get_json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    if let Some(left) = breaker_open() {
        return Err(format!(
            "Sofascore HTTP 403 (challenge) — cooling down, retry in {} min",
            (left.as_secs() / 60).max(1)
        ));
    }
    if let Some(hit) = url_cache_get(url) {
        return Ok(hit);
    }
    pace().await;
    // A twin request may have filled the cache while pacing.
    if let Some(hit) = url_cache_get(url) {
        return Ok(hit);
    }
    // 2026-12-25 APK probe (official Sofascore app
    // com.sofascore.results 26.12.14): the app uses its native API
    // client with no WebView/cookie warm-up; the official host
    // api.sofascore.com frequently answers HTTP 403 Forbidden, while
    // the app's mirror host api.sofascore1.com answers the same
    // /api/v1 paths with 200. Identify as ourselves with a plain app
    // UA; no Referer/Origin/Sec-Fetch either.
    let resp = client
        .get(url)
        .header("User-Agent", "VertexTV Windows")
        .header("Accept", "application/json")
        .header("Accept-Language", "en-US,en;q=0.9")
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| crate::net::reqwest_error_detail(&e))?;
    if !resp.status().is_success() {
        let status = resp.status();
        // Read the (small) error body so a challenge answer is
        // named honestly and trips the breaker.
        let body = resp.text().await.unwrap_or_default();
        if is_challenge(status.as_u16(), &body) {
            breaker_trip();
            return Err("Sofascore HTTP 403 (challenge)".to_string());
        }
        return Err(format!("Sofascore HTTP {status}"));
    }
    let value: Value = resp.json()
        .await
        .map_err(|e| crate::net::reqwest_error_detail(&e))?;
    url_cache_put(url, &value);
    Ok(value)
}

/// Memory cache: shorter than the frontend's 45 s visible-page
/// poll, so every poll still fetches fresh; this only dedupes
/// duplicate/concurrent calls inside the window. The allow_cache
/// flag is part of the key so fresh-only rows never leak into
/// cache-allowed mode or the reverse (same as espn.rs).
const MEM_TTL: Duration = Duration::from_secs(25);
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

/// One in-flight fetch lock per memory key (single-flight):
/// concurrent callers for the same date + mode share one
/// 31-category fetch instead of stampeding Sofascore.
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

/// Last-good cached Sofascore rows for a date, no network. The
/// frontend asks for these only after fresh Sofascore (and any
/// other fallback source) has failed, so stale rows never shadow
/// a live source.
#[tauri::command]
pub fn get_sofascore_scores_cached(
    state: State<'_, crate::AppState>,
    date: String,
) -> Result<Value, String> {
    let date = date.trim().to_string();
    if !valid_date(&date) {
        return Err("invalid date (expected YYYYMMDD)".to_string());
    }
    match read_cache(&state.cache_dir, &date) {
        Some(cached) => Ok(Value::Array(cached)),
        None => Err("no cached Sofascore scores for that date".to_string()),
    }
}

#[tauri::command]
pub async fn get_sofascore_scores(
    state: State<'_, crate::AppState>,
    date: String,
    allow_cache: Option<bool>,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    // allow_cache=false (today): fresh only — on total failure
    // error out so the frontend shows the next source, not stale
    // cached Sofascore. Default true keeps other dates on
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
        fetch_sofascore_scores(&state.api.client(), &state.cache_dir, &date, allow_cache).await?;
    if !rows.is_empty() {
        mem_put(key, Arc::clone(&rows));
    }
    Ok(Value::Array((*rows).clone()))
}

/// Scheduled-rows memory cache per date. Fixtures for a date
/// barely change inside ten minutes, and the live set (fetched
/// fresh every poll) carries the moving scores, so the big
/// scheduled payload is fetched at most once per window.
const SCHED_TTL: Duration = Duration::from_secs(6 * 60 * 60);

fn sched_cache() -> &'static Mutex<HashMap<String, (Arc<Vec<Value>>, Instant)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Arc<Vec<Value>>, Instant)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn sched_get(date: &str) -> Option<Arc<Vec<Value>>> {
    let cache = sched_cache().lock().unwrap();
    match cache.get(date) {
        Some((rows, at)) if at.elapsed() < SCHED_TTL => Some(Arc::clone(rows)),
        _ => None,
    }
}

fn sched_put(date: &str, rows: Arc<Vec<Value>>) {
    let mut cache = sched_cache().lock().unwrap();
    cache.retain(|_, (_, at)| at.elapsed() < SCHED_TTL);
    cache.insert(date.to_string(), (rows, Instant::now()));
}

// Persistent scheduled cache: survives restarts, fresh SCHED_TTL;
// live rows still merge fresh over it.
fn sched_disk_read(dir: &Path, date: &str) -> Option<Arc<Vec<Value>>> {
    let text = std::fs::read_to_string(dir.join(format!("sofascore_sched_{date}.json"))).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    let at = v.get("at").and_then(|x| x.as_i64())?;
    if now_unix() - at > SCHED_TTL.as_secs() as i64 { return None; }
    let rows = v.get("rows").and_then(|x| x.as_array())?.clone();
    if rows.is_empty() { None } else { Some(Arc::new(rows)) }
}
fn sched_disk_write(dir: &Path, date: &str, rows: &[Value]) {
    if rows.is_empty() || std::fs::create_dir_all(dir).is_err() { return; }
    let v = json!({"at": now_unix(), "rows": rows});
    if let Ok(text) = serde_json::to_string(&v) {
        let tmp = dir.join(format!("sofascore_sched_{date}.json.tmp"));
        if std::fs::write(&tmp, text).is_ok() {
            let _ = std::fs::rename(&tmp, dir.join(format!("sofascore_sched_{date}.json")));
        }
    }
}

/// Keep only curated-category rows (live set).
fn curated_only(rows: Vec<Value>) -> Vec<Value> {
    rows.into_iter()
        .filter(|row| {
            row.get("categoryId")
                .and_then(|x| x.as_i64())
                .map(is_curated)
                .unwrap_or(false)
        })
        .collect()
}

/// One full Sofascore fetch cycle for a date, in at most two
/// requests: the whole-sport scheduled-events payload for the
/// date (one call, curated categories filtered client-side,
/// memory-cached ten minutes) plus, for today-ish dates, the
/// live set merged over it (live wins on duplicate event id).
///
/// Why not one call per category (the pre-2026-12-23 shape):
/// 29 category calls + live on every 45 s visible-page poll is
/// ~2,400 requests/hour from one IP, and Sofascore answered
/// that volume with HTTP 403 {"reason":"challenge"} on the
/// user's PC and the VM alike, while single spaced requests
/// answered 200. The per-category burst survives only as a
/// fallback for a non-challenge failure of the whole-sport
/// endpoint (shape change, 5xx), throttled to 2 in flight; a
/// challenge answer never falls through to it — hammering a
/// challenge only keeps it alive, so the breaker governs and
/// the frontend's Livescore/ESPN/cache chain is the safety net,
/// not the everyday path.
async fn fetch_sofascore_scores(
    client: &reqwest::Client,
    cache_dir: &Path,
    date: &str,
    allow_cache: bool,
) -> Result<Arc<Vec<Value>>, String> {
    let client = client.clone();
    let dashed = dashed_date(date).ok_or("invalid date (expected YYYYMMDD)")?;
    let now = now_unix();
    let want_live = is_todayish(date, now);
    let mut scheduled: Option<Arc<Vec<Value>>> = sched_get(date)
        .or_else(|| sched_disk_read(cache_dir, date));
    if let Some(rows) = &scheduled { sched_put(date, Arc::clone(rows)); }
    let mut ok_categories: HashSet<i64> = HashSet::new();
    let mut last_err = String::new();
    if scheduled.is_some() {
        ok_categories = SCHED_CATEGORY_IDS.iter().copied().collect();
    }
    // Whole-sport scheduled-events is a proven 404: never call it.
    if scheduled.is_none() {
        // Essential categories only, 1 in flight, 400ms paced.
        let sem = Arc::new(Semaphore::new(1));
        let mut set = tokio::task::JoinSet::new();
        for (category_id, country) in CATEGORIES.iter()
            .filter(|(id, _)| SCHED_CATEGORY_IDS.contains(id)) {
            let (client, sem, dashed) = (client.clone(), Arc::clone(&sem), dashed.clone());
            let (category_id, country) = (*category_id, *country);
            set.spawn(async move {
                let _permit = sem.acquire_owned().await.ok();
                let url = format!(
                    "{SOFASCORE_API_BASE}/api/v1/category/{category_id}/scheduled-events/{dashed}"
                );
                let fetched = get_json(&client, &url)
                    .await
                    .map(|payload| normalize(&payload, country, category_id, now));
                (category_id, fetched)
            });
        }
        let mut rows: Vec<Value> = Vec::new();
        while let Some(joined) = set.join_next().await {
            if let Ok((category_id, fetched)) = joined {
                match fetched {
                    Ok(cat_rows) => {
                        ok_categories.insert(category_id);
                        rows.extend(cat_rows);
                    }
                    Err(e) => last_err = e,
                }
            }
        }
        if !ok_categories.is_empty() {
            let rows = Arc::new(rows);
            if ok_categories.len() == SCHED_CATEGORY_IDS.len() && !rows.is_empty() {
                sched_put(date, Arc::clone(&rows));
                sched_disk_write(cache_dir, date, &rows);
            }
            scheduled = Some(rows);
        }
    }
    // Live set for today-ish dates, one request, merged over
    // the scheduled rows. A challenge here (breaker just
    // tripped) still serves the fresh scheduled rows rather
    // than dropping to a fallback source.
    let mut live_rows: Option<Vec<Value>> = None;
    if want_live {
        match get_json(&client, &format!("{SOFASCORE_API_BASE}/api/v1/sport/football/events/live"))
            .await
        {
            Ok(payload) => live_rows = Some(curated_only(normalize(&payload, "", 0, now))),
            Err(e) => {
                if scheduled.is_none() && is_challenge_error(&e) {
                    if allow_cache {
                        if let Some(cached) = read_cache(cache_dir, date) {
                            return Ok(Arc::new(cached));
                        }
                    }
                    return Err(format!("Sofascore request failed: {e}"));
                }
                last_err = e;
            }
        }
    }
    if scheduled.is_none() && live_rows.is_none() {
        if allow_cache {
            if let Some(cached) = read_cache(cache_dir, date) {
                return Ok(Arc::new(cached));
            }
        }
        return Err(if last_err.is_empty() {
            "Sofascore scores unavailable".to_string()
        } else {
            format!("Sofascore request failed: {last_err}")
        });
    }
    // Merge scheduled rows, then the live set over them: a live
    // row replaces its scheduled twin in place (fresher
    // score/minute), live-only rows append.
    let mut out: Vec<Value> = Vec::new();
    let mut slot_by_id: HashMap<i64, usize> = HashMap::new();
    let mut push_row = |out: &mut Vec<Value>, row: Value, replace: bool| {
        let id = row.get("sofascoreId").and_then(|x| x.as_i64());
        match id {
            Some(id) if id > 0 => match slot_by_id.get(&id) {
                Some(&slot) => {
                    if replace {
                        out[slot] = row;
                    }
                }
                None => {
                    slot_by_id.insert(id, out.len());
                    out.push(row);
                }
            },
            _ => out.push(row),
        }
    };
    if let Some(rows) = &scheduled {
        for row in rows.iter() {
            push_row(&mut out, row.clone(), false);
        }
    }
    if let Some(rows) = live_rows {
        // Ended fix (2026-12-28): scheduled rows are cached up to
        // 6 h, so a match that was live when they were fetched
        // resurfaced as live after FT once it left the live set.
        // A scheduled row still marked in-play (or Not Started
        // long past kickoff: cached pre-kickoff, finished since,
        // Crystal Palace-Arsenal 2026-12-28) but absent from
        // the fresh live set has finished: mark FT (score kept).
        let live_ids: std::collections::HashSet<i64> = rows.iter()
            .filter_map(|r| r.get("sofascoreId").and_then(|x| x.as_i64()))
            .collect();
        for row in out.iter_mut() {
            let id = row.get("sofascoreId").and_then(|x| x.as_i64()).unwrap_or(0);
            let short = row.get("status").and_then(|st| st.get("short"))
                .and_then(|x| x.as_str()).unwrap_or("");
            let kickoff_past = row.get("kickoff").and_then(|x| x.as_str())
                .and_then(iso_to_unix)
                .map(|ko| now - ko > 100 * 60).unwrap_or(false);
            if id > 0 && !live_ids.contains(&id)
                && (matches!(short, "1H" | "2H" | "HT" | "ET" | "P")
                    || (short == "NS" && kickoff_past)) {
                row["status"] = json!({"short": "FT", "long": "Match Finished", "elapsed": null});
            }
        }
        for row in rows {
            push_row(&mut out, row, true);
        }
    }
    // Partial failure: keep last-good rows for categories that
    // failed this cycle instead of dropping their matches.
    // Fresh-only mode skips this too — no cached rows at all
    // until the next fallback source has had its turn.
    if allow_cache && ok_categories.len() < SCHED_CATEGORY_IDS.len() {
        if let Some(cached) = read_cache(cache_dir, date) {
            for row in cached {
                let category_id = row.get("categoryId").and_then(|x| x.as_i64()).unwrap_or(0);
                if !ok_categories.contains(&category_id) {
                    push_row(&mut out, row, false);
                }
            }
        }
    }
    out.sort_by(|a, b| {
        let key = |row: &Value| {
            (
                category_priority(row.get("categoryId").and_then(|x| x.as_i64()).unwrap_or(0)),
                row.get("kickoff")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string(),
                row.get("sofascoreId").and_then(|x| x.as_i64()).unwrap_or(0),
            )
        };
        key(a).cmp(&key(b))
    });
    let out = Arc::new(out);
    if !out.is_empty() {
        let (dir, date, rows) = (cache_dir.to_path_buf(), date.to_string(), Arc::clone(&out));
        crate::last_good::spawn_persist(move || write_cache(&dir, &date, &rows));
    }
    Ok(out)
}

/// Detail memory cache (30 s): opening/refreshing a match sheet
/// inside the window reuses the last incidents+statistics pair.
const DETAIL_TTL: Duration = Duration::from_secs(60);

fn detail_cache() -> &'static Mutex<HashMap<i64, (Value, Instant)>> {
    static CACHE: OnceLock<Mutex<HashMap<i64, (Value, Instant)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Match detail for one Sofascore event id (number, or numeric
/// string from a DOM dataset): incidents + statistics fetched in
/// parallel. One side failing still returns the other; both
/// failing errors.
#[tauri::command]
pub async fn get_sofascore_match_detail(
    state: State<'_, crate::AppState>,
    id: Value,
    home_id: Option<Value>,
    away_id: Option<Value>,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = match &id {
        Value::Number(n) => n.as_i64(),
        Value::String(s) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
    .filter(|id| *id > 0)
    .ok_or("invalid Sofascore event id")?;
    {
        let cache = detail_cache().lock().unwrap();
        if let Some((detail, at)) = cache.get(&id) {
            if at.elapsed() < DETAIL_TTL {
                return Ok(detail.clone());
            }
        }
    }
    let client = state.api.client();
    let incidents_url = format!("{SOFASCORE_API_BASE}/api/v1/event/{id}/incidents");
    let statistics_url = format!("{SOFASCORE_API_BASE}/api/v1/event/{id}/statistics");
    let lineups_url = format!("{SOFASCORE_API_BASE}/api/v1/event/{id}/lineups");
    let event_url = format!("{SOFASCORE_API_BASE}/api/v1/event/{id}");
    // v0.4.50 instant detail: the caller already knows both team
    // ids from the list row, so H2H + previous meetings join the
    // same paced wave instead of waiting for the event payload
    // and starting a second wave (~1.5-2 s later on the mirror).
    // get_json's global 400 ms pace still spaces every start.
    let known_home = home_id.as_ref().and_then(id_arg);
    let known_away = away_id.as_ref().and_then(id_arg);
    let summary_url = format!("{SOFASCORE_API_BASE}/api/v1/event/{id}/h2h");
    let last0_url = known_home.map(|h| {
        format!("{SOFASCORE_API_BASE}/api/v1/team/{h}/events/last/0")
    });
    let (incidents, statistics, lineups, event, summary, page0) = tokio::join!(
        get_json(&client, &incidents_url),
        get_json(&client, &statistics_url),
        get_json(&client, &lineups_url),
        get_json(&client, &event_url),
        get_json(&client, &summary_url),
        async {
            match &last0_url {
                Some(url) => get_json(&client, url).await,
                None => Err("skipped".to_string()),
            }
        }
    );
    // Any one side failing still returns the rest (pre-match
    // statistics/incidents may 404 while lineups answer); only a
    // total failure errors.
    if incidents.is_err() && statistics.is_err() && lineups.is_err() {
        if let Some(cached) =
            read_extra_cache(&state.cache_dir, &format!("detail-{id}"))
        {
            return Ok(cached);
        }
        let e = incidents.err().unwrap();
        return Err(format!("Sofascore match detail failed: {e}"));
    }
    let event = event.unwrap_or_else(|_| json!({}));
    let mut detail = normalize_detail(
        &incidents.unwrap_or_else(|_| json!({})),
        &statistics.unwrap_or_else(|_| json!({})),
        &lineups.unwrap_or_else(|_| json!({})),
        &event,
    );
    // H2H: summary + previous meetings (home team's last two
    // pages filtered to this opponent). Best-effort: failure
    // leaves h2h null, the rest of the detail still shows.
    {
        let ev = event.get("event").unwrap_or(&event);
        let home_id = known_home.or_else(|| {
            ev.get("homeTeam").and_then(|t| t.get("id")).and_then(|x| x.as_i64())
        });
        let away_id = known_away.or_else(|| {
            ev.get("awayTeam").and_then(|t| t.get("id")).and_then(|x| x.as_i64())
        });
        if let (Some(home_id), Some(away_id)) = (home_id, away_id) {
            // Caller gave no team ids: meetings page was skipped
            // in the wave above; fetch it now (old two-wave path).
            let page0 = if known_home.is_some() {
                page0
            } else {
                let last0 =
                    format!("{SOFASCORE_API_BASE}/api/v1/team/{home_id}/events/last/0");
                get_json(&client, &last0).await
            };
            let page1: Result<Value, String> = Err("skipped".into());
            let now = now_unix();
            let mut meetings: Vec<Value> = Vec::new();
            for page in [page0, page1].into_iter().flatten() {
                for row in normalize(&page, "", 0, now) {
                    let h = row.pointer("/teams/home/id").and_then(|x| x.as_i64());
                    let a = row.pointer("/teams/away/id").and_then(|x| x.as_i64());
                    let eid = row.get("sofascoreId").and_then(|x| x.as_i64());
                    if eid != Some(id)
                        && ((h == Some(home_id) && a == Some(away_id))
                            || (h == Some(away_id) && a == Some(home_id)))
                    {
                        meetings.push(row);
                    }
                }
            }
            meetings.truncate(8);
            detail["h2h"] = normalize_h2h(&summary.unwrap_or_else(|_| json!({})), meetings);
        }
    }
    detail["_cachedAt"] = json!(now_unix());
    {
        let mut cache = detail_cache().lock().unwrap();
        cache.retain(|_, (_, at)| at.elapsed() < DETAIL_TTL);
        cache.insert(id, (detail.clone(), Instant::now()));
    }
    // Disk copy for cache-first paint after a restart.
    write_extra_cache(&state.cache_dir, &format!("detail-{id}"), &detail);
    Ok(detail)
}


/// Cache-first paint (v0.4.50): last-good disk copy, no network.
/// The frontend paints this instantly, then the fresh command
/// replaces it. Null when nothing was ever cached.
#[tauri::command]
pub fn get_sofascore_match_detail_cached(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    let id = id_arg(&id).ok_or("invalid Sofascore event id")?;
    Ok(read_extra_cache(&state.cache_dir, &format!("detail-{id}"))
        .unwrap_or(Value::Null))
}

#[tauri::command]
pub fn get_sofascore_team_cached(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    let id = id_arg(&id).ok_or("invalid Sofascore team id")?;
    Ok(read_extra_cache(&state.cache_dir, &format!("team-{id}"))
        .unwrap_or(Value::Null))
}

#[tauri::command]
pub fn get_sofascore_player_cached(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    let id = id_arg(&id).ok_or("invalid Sofascore player id")?;
    Ok(read_extra_cache(&state.cache_dir, &format!("player-{id}"))
        .unwrap_or(Value::Null))
}

// --- search / team / player / tables ---------------------------------
//
// Probed 2026-12-23 (VM): `search/all?q=` returns team+player
// results; `team/{id}` (+ events/next/0, events/last/0, players),
// `player/{id}` (+ statistics/seasons, then
// unique-tournament/{ut}/season/{sid}/statistics/overall) and
// `unique-tournament/{ut}/seasons` +
// `unique-tournament/{ut}/season/{sid}/standings/total` all
// answer 200 JSON. Standings rows carry no form string, so the
// table shows P/W/D/L/GD/Pts only — no invented form. Every
// payload is last-good disk cached; a blocked/failed fetch
// serves the cached copy instead of an empty page.

fn extra_cache_file(key: &str) -> String {
    let safe: String = key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    format!("sofascore_extra_{safe}.json")
}

fn read_extra_cache(dir: &Path, key: &str) -> Option<Value> {
    let text = std::fs::read_to_string(dir.join(extra_cache_file(key))).ok()?;
    serde_json::from_str(&text).ok()
}

fn write_extra_cache(dir: &Path, key: &str, value: &Value) {
    if std::fs::create_dir_all(dir).is_err() {
        return;
    }
    if let Ok(text) = serde_json::to_string(value) {
        let tmp = dir.join(format!("{}.tmp", extra_cache_file(key)));
        if std::fs::write(&tmp, text).is_ok() {
            let _ = std::fs::rename(&tmp, dir.join(extra_cache_file(key)));
        }
    }
}

fn id_arg(id: &Value) -> Option<i64> {
    match id {
        Value::Number(n) => n.as_i64(),
        Value::String(s) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
    .filter(|id| *id > 0)
}

fn team_logo(id: Option<i64>) -> String {
    id.filter(|id| *id > 0)
        .map(|id| format!("https://img.sofascore.com/api/v1/team/{id}/image"))
        .unwrap_or_default()
}

fn player_photo(id: Option<i64>) -> String {
    id.filter(|id| *id > 0)
        .map(|id| format!("https://img.sofascore.com/api/v1/player/{id}/image"))
        .unwrap_or_default()
}

pub fn normalize_search(payload: &Value) -> Value {
    let mut teams = Vec::new();
    let mut players = Vec::new();
    let mut competitions = Vec::new();
    let mut countries = Vec::new();
    for result in payload
        .get("results")
        .and_then(|x| x.as_array())
        .map(|a| a.as_slice())
        .unwrap_or(&[])
    {
        let entity = result.get("entity").unwrap_or(&Value::Null);
        let id = entity.get("id").and_then(|x| x.as_i64());
        let name = str_field(Some(entity), "name");
        if id.is_none() || name.is_empty() {
            continue;
        }
        match str_field(Some(result), "type") {
            "team" => {
                // Football teams only: a sport field, when present,
                // must be football (search mixes cricket etc.).
                let sport = str_field(entity.get("sport"), "name");
                if !sport.is_empty() && !sport.eq_ignore_ascii_case("football") {
                    continue;
                }
                teams.push(json!({
                    "id": id,
                    "name": name,
                    "logo": team_logo(id),
                    "country": str_field(entity.get("country"), "name"),
                }));
            }
            "player" => players.push(json!({
                "id": id,
                "name": name,
                "photo": player_photo(id),
                "team": str_field(entity.get("team"), "name"),
                "teamId": entity.get("team").and_then(|t| t.get("id")).cloned().unwrap_or(Value::Null),
                "position": str_field(Some(entity), "position"),
            })),
            "uniqueTournament" => {
                let sport = str_field(entity.get("category").and_then(|c| c.get("sport")), "name");
                if !sport.is_empty() && !sport.eq_ignore_ascii_case("football") {
                    continue;
                }
                competitions.push(json!({
                    "id": id,
                    "name": name,
                    "logo": format!("https://img.sofascore.com/api/v1/unique-tournament/{}/image", id.unwrap_or_default()),
                    "country": str_field(entity.get("category"), "name"),
                    "userCount": entity.get("userCount").cloned().unwrap_or(Value::Null),
                }));
            }
            // Country = football category (Android v1.1.11 mirror).
            // Search may return it as type "category"; when it does
            // not, popular countries (curated category ids) cover it.
            "category" => {
                let sport = str_field(entity.get("sport"), "name");
                if !sport.is_empty() && !sport.eq_ignore_ascii_case("football") {
                    continue;
                }
                countries.push(json!({
                    "id": id,
                    "name": name,
                    "code": str_field(entity.get("country"), "alpha2"),
                }));
            }
            _ => {}
        }
    }
    teams.truncate(12);
    players.truncate(12);
    competitions.truncate(8);
    countries.truncate(6);
    json!({ "teams": teams, "players": players,
            "competitions": competitions, "countries": countries })
}

#[tauri::command]
pub async fn get_sofascore_search(
    state: State<'_, crate::AppState>,
    query: String,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let query = query.trim().to_string();
    if query.chars().count() < 2 {
        return Ok(json!({ "teams": [], "players": [],
                          "competitions": [], "countries": [] }));
    }
    let encoded: String = query
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect();
    let url = format!("{SOFASCORE_API_BASE}/api/v1/search/all?q={encoded}&page=0");
    let cache_key = format!("search-{}", query.to_ascii_lowercase());
    match get_json(&state.api.client(), &url).await {
        Ok(payload) => {
            let out = normalize_search(&payload);
            write_extra_cache(&state.cache_dir, &cache_key, &out);
            Ok(out)
        }
        Err(e) => read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!("Sofascore search failed: {e}")),
    }
}


/// Popular preload (ids + follower counts verified live
/// 2026-12-23 via search/all; /search/popular is a literal
/// "popular" text search, not a popularity list, so it is not
/// used). No network: names/logos are stable, clicking fetches
/// the real page.
#[tauri::command]
pub fn get_sofascore_popular() -> Value {
    let teams: Vec<Value> = [
        (2817, "FC Barcelona", "Spain"), (2829, "Real Madrid", "Spain"),
        (17, "Manchester City", "England"), (42, "Arsenal", "England"),
        (44, "Liverpool FC", "England"), (1644, "Paris Saint-Germain", "France"),
        (2672, "FC Bayern München", "Germany"), (2697, "Inter", "Italy"),
    ].iter().map(|(id, name, country)| json!({
        "id": id, "name": name, "logo": team_logo(Some(*id)), "country": country,
    })).collect();
    let players: Vec<Value> = [
        (1402912, "Lamine Yamal", "FC Barcelona"), (826643, "Kylian Mbappé", "Real Madrid"),
        (991011, "Jude Bellingham", "Real Madrid"), (839956, "Erling Haaland", "Manchester City"),
        (159665, "Mohamed Salah", "Liverpool FC"), (108579, "Harry Kane", "FC Bayern München"),
        (934235, "Bukayo Saka", "Arsenal"),
    ].iter().map(|(id, name, team)| json!({
        "id": id, "name": name, "photo": player_photo(Some(*id)), "team": team,
    })).collect();
    json!({ "teams": teams, "players": players, "competitions": [
        { "id": 8, "name": "LaLiga", "country": "Spain",
          "logo": "https://img.sofascore.com/api/v1/unique-tournament/8/image" },
        { "id": 17, "name": "Premier League", "country": "England",
          "logo": "https://img.sofascore.com/api/v1/unique-tournament/17/image" },
        { "id": 7, "name": "UEFA Champions League", "country": "Europe",
          "logo": "https://img.sofascore.com/api/v1/unique-tournament/7/image" },
    ] })
}

/// Standings for a unique tournament: try the newest seasons
/// until one actually has rows (the newest listed season can
/// be next year's, still empty). Returns (season name, rows,
/// season id).
async fn fetch_standings(
    client: &reqwest::Client,
    ut: i64,
) -> Option<(String, Vec<Value>, i64)> {
    fetch_standings_detailed(client, ut).await.ok().flatten()
}

/// Same lookup, but a challenge/connect failure stays an error
/// instead of looking like a cup with no table. A standings
/// 404 (Supercopa probed 2026-12-24: every season 404) is the
/// honest no-table answer.
async fn fetch_standings_detailed(
    client: &reqwest::Client,
    ut: i64,
) -> Result<Option<(String, Vec<Value>, i64)>, String> {
    let seasons_url =
        format!("{SOFASCORE_API_BASE}/api/v1/unique-tournament/{ut}/seasons");
    let seasons = get_json(client, &seasons_url).await?;
    let list = seasons.get("seasons").and_then(|x| x.as_array())
        .cloned().unwrap_or_default();
    for season in list.iter().take(3) {
        let Some(season_id) = season.get("id").and_then(|x| x.as_i64()) else { continue };
        let url = format!(
            "{SOFASCORE_API_BASE}/api/v1/unique-tournament/{ut}/season/{season_id}/standings/total"
        );
        match get_json(client, &url).await {
            Ok(payload) => {
                let rows = normalize_table(&payload);
                if !rows.is_empty() {
                    return Ok(Some((str_field(Some(season), "name").to_string(), rows, season_id)));
                }
            }
            Err(e) if is_challenge_error(&e) || is_connect_error(&e) => return Err(e),
            Err(_) => continue,
        }
    }
    Ok(None)
}

/// Competition page: info + standings + recent/upcoming
/// matches of the current season (probed 2026-12-23:
/// unique-tournament/{id}, .../season/{sid}/events/last/0 and
/// standings/total 200; events/next/0 404s at season end, so
/// it is best-effort).
#[tauri::command]
pub async fn get_sofascore_competition(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore competition id")?;
    let client = state.api.client();
    let cache_key = format!("competition-{id}");
    let info_url = format!("{SOFASCORE_API_BASE}/api/v1/unique-tournament/{id}");
    let (info, standings) = tokio::join!(
        get_json(&client, &info_url),
        fetch_standings(&client, id)
    );
    if info.is_err() && standings.is_none() {
        let detail = info.as_ref().err().cloned().unwrap_or_default();
        return read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!("Sofascore competition failed: {detail}"));
    }
    let info = info.unwrap_or_else(|_| json!({}));
    let ut = info.get("uniqueTournament").unwrap_or(&Value::Null);
    let (season_name, rows, season_id) = standings.unwrap_or_default();
    let now = now_unix();
    let mut last_rows = Vec::new();
    let mut next_rows = Vec::new();
    if season_id > 0 {
        let last_url = format!(
            "{SOFASCORE_API_BASE}/api/v1/unique-tournament/{id}/season/{season_id}/events/last/0"
        );
        let next_url = format!(
            "{SOFASCORE_API_BASE}/api/v1/unique-tournament/{id}/season/{season_id}/events/next/0"
        );
        let (last, next) = tokio::join!(
            get_json(&client, &last_url),
            get_json(&client, &next_url)
        );
        last_rows = normalize(&last.unwrap_or_else(|_| json!({})), "", 0, now);
        last_rows.truncate(10);
        next_rows = normalize(&next.unwrap_or_else(|_| json!({})), "", 0, now);
        next_rows.truncate(10);
    }
    let out = json!({
        "competition": {
            "id": id,
            "name": str_field(Some(ut), "name"),
            "logo": format!("https://img.sofascore.com/api/v1/unique-tournament/{id}/image"),
            "country": str_field(ut.get("category"), "name"),
            "season": season_name,
        },
        "rows": rows,
        "last": last_rows,
        "next": next_rows,
    });
    write_extra_cache(&state.cache_dir, &cache_key, &out);
    Ok(out)
}

/// Country page payload: leagues (unique tournaments in the
/// category), today's matches in it, and the teams playing
/// today (deduped from those matches — Sofascore has no plain
/// "teams in country" list, so this is derived, not invented).
fn country_payload(
    id: i64,
    name: &str,
    leagues_payload: &Value,
    matches_payload: &Value,
    now: i64,
) -> Value {
    let mut leagues: Vec<Value> = leagues_payload
        .get("uniqueTournaments")
        .and_then(|x| x.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|ut| {
                    let ut_id = ut.get("id").and_then(|x| x.as_i64())?;
                    let ut_name = str_field(Some(ut), "name");
                    if ut_name.is_empty() {
                        return None;
                    }
                    Some(json!({ "id": ut_id, "name": ut_name,
                        "userCount": ut.get("userCount").cloned()
                            .unwrap_or(Value::Null) }))
                })
                .collect()
        })
        .unwrap_or_default();
    leagues.sort_by(|a, b| {
        b.get("userCount").and_then(|x| x.as_i64()).unwrap_or(0)
            .cmp(&a.get("userCount").and_then(|x| x.as_i64()).unwrap_or(0))
    });
    leagues.truncate(24);
    let mut match_rows = normalize(matches_payload, name, id, now);
    match_rows.truncate(30);
    let mut teams: Vec<Value> = Vec::new();
    for row in &match_rows {
        for side in ["home", "away"] {
            let team = row.pointer(&format!("/teams/{side}"));
            let team_id = team.and_then(|t| t.get("id")).and_then(|x| x.as_i64());
            let team_name = team
                .map(|t| str_field(Some(t), "name"))
                .unwrap_or("");
            if let (Some(team_id), false) = (team_id, team_name.is_empty()) {
                if !teams.iter().any(|t: &Value| {
                    t.get("id").and_then(|x| x.as_i64()) == Some(team_id)
                }) {
                    teams.push(json!({ "id": team_id, "name": team_name,
                        "logo": team_logo(Some(team_id)) }));
                }
            }
        }
    }
    teams.sort_by(|a, b| {
        str_field(Some(a), "name").cmp(str_field(Some(b), "name"))
    });
    json!({
        "country": { "id": id, "name": name },
        "leagues": leagues,
        "matches": match_rows,
        "teams": teams,
    })
}

fn country_has_data(out: &Value) -> bool {
    ["leagues", "matches"].iter().any(|key| {
        out.get(key)
            .and_then(|x| x.as_array())
            .map(|a| !a.is_empty())
            .unwrap_or(false)
    })
}

/// Country page for one football category id (curated list /
/// search category): its leagues + today's matches + teams
/// playing today. Endpoints: category/{id}/unique-tournaments
/// and category/{id}/scheduled-events/{date}. Requests are
/// paced (leagues first as the probe, 200ms, then matches) so
/// a rate-limit challenge costs one request, never a burst —
/// same lesson as the team page. Last-good cached; a partial
/// page never overwrites a fuller cached copy.
#[tauri::command]
pub async fn get_sofascore_country(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore country id")?;
    let client = state.api.client();
    let cache_key = format!("country-{id}");
    let name = CATEGORIES
        .iter()
        .find(|(cid, _)| *cid == id)
        .map(|(_, n)| *n)
        .unwrap_or("");
    let (y, m, d) = civil_from_days(now_unix().div_euclid(86400));
    let today = format!("{y:04}-{m:02}-{d:02}");
    let leagues_url =
        format!("{SOFASCORE_API_BASE}/api/v1/category/{id}/unique-tournaments");
    let matches_url = format!(
        "{SOFASCORE_API_BASE}/api/v1/category/{id}/scheduled-events/{today}");
    let leagues = get_json(&client, &leagues_url).await;
    if let Err(e) = &leagues {
        if is_challenge_error(e) {
            return read_extra_cache(&state.cache_dir, &cache_key)
                .ok_or_else(|| format!("Sofascore country failed: {e}"));
        }
    }
    tokio::time::sleep(Duration::from_millis(400)).await;
    let matches = get_json(&client, &matches_url).await;
    if leagues.is_err() && matches.is_err() {
        let detail = leagues.as_ref().err().cloned().unwrap_or_default();
        return read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!("Sofascore country failed: {detail}"));
    }
    let partial = leagues.is_err() || matches.is_err();
    let leagues_payload = leagues.unwrap_or_else(|_| json!({}));
    let found_name;
    let name = if name.is_empty() {
        found_name = leagues_payload
            .get("uniqueTournaments")
            .and_then(|x| x.as_array())
            .and_then(|list| list.first())
            .map(|ut| str_field(ut.get("category"), "name").to_string())
            .unwrap_or_default();
        found_name.as_str()
    } else {
        name
    };
    let mut out = country_payload(
        id,
        name,
        &leagues_payload,
        &matches.unwrap_or_else(|_| json!({})),
        now_unix(),
    );
    if let Some(obj) = out.as_object_mut() {
        obj.insert("partial".to_string(), json!(partial));
    }
    if country_has_data(&out) {
        if !partial {
            write_extra_cache(&state.cache_dir, &cache_key, &out);
        }
        Ok(out)
    } else {
        Ok(read_extra_cache(&state.cache_dir, &cache_key).unwrap_or(out))
    }
}

pub fn normalize_squad(payload: &Value) -> Vec<Value> {
    payload
        .get("players")
        .and_then(|x| x.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|entry| {
                    let player = entry.get("player")?;
                    let name = str_field(Some(player), "name");
                    if name.is_empty() {
                        return None;
                    }
                    let id = player.get("id").and_then(|x| x.as_i64());
                    Some(json!({
                        "id": id,
                        "name": name,
                        "photo": player_photo(id),
                        "position": str_field(Some(player), "position"),
                        "number": player.get("jerseyNumber")
                            .and_then(|x| x.as_str())
                            .and_then(|s| s.parse::<i64>().ok())
                            .or_else(|| player.get("jerseyNumber").and_then(|x| x.as_i64())),
                        "country": str_field(player.get("country"), "name"),
                    }))
                })
                .collect()
        })
        .unwrap_or_default()
}

#[tauri::command]
pub async fn get_sofascore_team(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore team id")?;
    let client = state.api.client();
    let base = format!("{SOFASCORE_API_BASE}/api/v1/team/{id}");
    let next_url = format!("{base}/events/next/0");
    let last_url = format!("{base}/events/last/0");
    let players_url = format!("{base}/players");
    // Info first, alone: it is the probe. The old shape fired
    // info+next+last+players in one 4-wide burst (then up to
    // three lineups + standings), and a rate-limit challenge
    // answered all of them — the user just saw "Could not load
    // this" (PC verdict 2026-12-23, preloaded Barcelona click).
    // One request first means a challenge costs one request and
    // the real reason reaches the UI; the rest are paced.
    let cache_key = format!("team-{id}");
    let info = get_json(&client, &base).await;
    if let Err(e) = &info {
        if is_challenge_error(e) || is_connect_error(e) {
            return read_extra_cache(&state.cache_dir, &cache_key)
                .ok_or_else(|| format!("Sofascore team failed: {e}"));
        }
    }
    // v0.4.50: info probe passed, so the rest run in one wave.
    // get_json's global 400 ms pace spaces the starts (no burst,
    // no 403 shape change); the old shape also slept 400 ms
    // between sequential awaits, doubling the pace and summing
    // every latency (live probe 2026-12-26: team core 12.3 s
    // sequential vs 3.6 s one paced wave on the mirror).
    let tournaments_url = format!("{base}/unique-tournaments");
    let (next, last, players, tournaments) = tokio::join!(
        get_json(&client, &next_url),
        get_json(&client, &last_url),
        get_json(&client, &players_url),
        get_json(&client, &tournaments_url)
    );
    let mut warnings: Vec<String> = Vec::new();
    for (label, res) in [("team info", &info), ("next matches", &next),
                         ("last matches", &last), ("squad", &players),
                         ("competitions", &tournaments)] {
        if let Err(e) = res {
            warnings.push(format!("{label}: {e}"));
        }
    }
    if info.is_err() && next.is_err() && last.is_err() {
        return read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!(
                "Sofascore team failed: {}",
                dedupe_warnings(&warnings)
            ));
    }
    let info = info.unwrap_or_else(|_| json!({}));
    let team = info.get("team").unwrap_or(&Value::Null);
    let now = now_unix();
    let last_payload = last.unwrap_or_else(|_| json!({}));
    let next_payload = next.unwrap_or_else(|_| json!({}));
    let next_has_next = next_payload.get("hasNextPage")
        .and_then(|x| x.as_bool()).unwrap_or(false);
    let last_has_next = last_payload.get("hasNextPage")
        .and_then(|x| x.as_bool()).unwrap_or(false);
    let next_rows = normalize(&next_payload, "", 0, now);
    let last_rows = normalize(&last_payload, "", 0, now);
    // Form: W/D/L of the last five finished matches, oldest
    // first, from the real last-events payload.
    let mut form: Vec<String> = Vec::new();
    for row in last_rows.iter().take(10) {
        let short = row.pointer("/status/short").and_then(|x| x.as_str()).unwrap_or("");
        if !matches!(short, "FT" | "AET" | "PEN") { continue; }
        let home_id = row.pointer("/teams/home/id").and_then(|x| x.as_i64());
        let gh = row.pointer("/goals/home").and_then(|x| x.as_i64());
        let ga = row.pointer("/goals/away").and_then(|x| x.as_i64());
        if let (Some(gh), Some(ga)) = (gh, ga) {
            let (mine, theirs) = if home_id == Some(id) { (gh, ga) } else { (ga, gh) };
            form.push(if mine > theirs { "W" } else if mine < theirs { "L" } else { "D" }.to_string());
        }
        if form.len() >= 5 { break; }
    }
    form.reverse();
    // Regular starters: aggregate the starting XIs of the last
    // three finished matches (lineups endpoint), most starts
    // first. Honest label in UI: based on last matches played.
    let mut starter_ids: Vec<(i64, bool)> = Vec::new();
    if let Some(events) = last_payload.get("events").and_then(|x| x.as_array()) {
        for e in events {
            let finished = e.pointer("/status/type").and_then(|x| x.as_str()) == Some("finished");
            let eid = e.get("id").and_then(|x| x.as_i64());
            let is_home = e.pointer("/homeTeam/id").and_then(|x| x.as_i64()) == Some(id);
            if finished {
                if let Some(eid) = eid { starter_ids.push((eid, is_home)); }
            }
            if starter_ids.len() >= 3 { break; }
        }
    }
    let mut starters: Vec<Value> = Vec::new();
    if !starter_ids.is_empty() {
        // Up to three lineups calls in one paced wave (starts
        // still spaced 400 ms by get_json).
        let mut set = tokio::task::JoinSet::new();
        for (idx, (eid, is_home)) in starter_ids.iter().enumerate() {
            let client = client.clone();
            let url = format!("{SOFASCORE_API_BASE}/api/v1/event/{eid}/lineups");
            let is_home = *is_home;
            set.spawn(async move {
                (idx, get_json(&client, &url).await, is_home)
            });
        }
        let mut fetched: Vec<(Result<Value, String>, bool)> =
            (0..starter_ids.len()).map(|_| (Err("skipped".into()), false)).collect();
        while let Some(joined) = set.join_next().await {
            if let Ok((idx, res, is_home)) = joined {
                fetched[idx] = (res, is_home);
            }
        }
        // (player, starts, first-seen lineup slot): slot order
        // is Sofascore's right-to-left line order, kept so the
        // starters pitch can place left/right correctly.
        let mut counts: std::collections::HashMap<i64, (Value, i64, usize)> =
            std::collections::HashMap::new();
        for (payload, is_home) in fetched {
            let Ok(payload) = payload else { continue };
            let side = if is_home { "home" } else { "away" };
            let players = payload.pointer(&format!("/{side}/players"))
                .and_then(|x| x.as_array()).cloned().unwrap_or_default();
            for (slot_idx, entry) in players.iter().enumerate() {
                if entry.get("substitute").and_then(|x| x.as_bool()).unwrap_or(false) {
                    continue;
                }
                let player = entry.get("player").unwrap_or(&Value::Null);
                let pid = player.get("id").and_then(|x| x.as_i64());
                let name = str_field(Some(player), "name");
                if pid.is_none() || name.is_empty() { continue; }
                let pid = pid.unwrap();
                let slot = counts.entry(pid).or_insert_with(|| (json!({
                    "id": pid,
                    "name": name,
                    "shortName": str_field(Some(player), "shortName"),
                    "photo": player_photo(Some(pid)),
                    "position": str_field(Some(player), "position"),
                    "number": player.get("jerseyNumber").cloned().unwrap_or(Value::Null),
                }), 0, slot_idx));
                slot.1 += 1;
            }
        }
        let mut ranked: Vec<(Value, i64, usize)> = counts.into_values().collect();
        ranked.sort_by(|a, b| b.1.cmp(&a.1).then(a.2.cmp(&b.2)));
        // Keep a real XI shape: 1 GK, then most-started others.
        let mut picked: Vec<Value> = Vec::new();
        if let Some((gk, _, _)) = ranked.iter()
            .find(|(pl, _, _)| pl.get("position").and_then(|x| x.as_str()) == Some("G")) {
            picked.push(gk.clone());
        }
        for (pl, starts, _) in ranked {
            if picked.len() >= 11 { break; }
            if picked.iter().any(|x| x.get("id") == pl.get("id")) { continue; }
            let mut pl = pl;
            pl["starts"] = json!(starts);
            picked.push(pl);
        }
        // Pitch lines read slot order; picked was starts-ranked.
        starters = picked;
    }
    // Standings box: primary tournament table around this team.
    let primary_ut = team.pointer("/primaryUniqueTournament/id")
        .and_then(|x| x.as_i64());
    let mut standings = Value::Null;
    if let Some(ut) = primary_ut {
        if let Some((season_name, rows, _)) = fetch_standings(&client, ut).await {
            if let Some(pos) = rows.iter().position(|r|
                r.get("teamId").and_then(|x| x.as_i64()) == Some(id)) {
                let from = pos.saturating_sub(2);
                let to = (pos + 3).min(rows.len());
                standings = json!({
                    "league": str_field(team.get("primaryUniqueTournament"), "name"),
                    "competitionId": ut,
                    "season": season_name,
                    "rows": rows[from..to].to_vec(),
                });
            }
        }
    }
    let squad = normalize_squad(&players.unwrap_or_else(|_| json!({})));
    let competitions = normalize_team_competitions(
        &tournaments.unwrap_or_else(|_| json!({})));
    let partial = !warnings.is_empty();
    let mut out = json!({
        "team": {
            "id": id,
            "name": str_field(Some(team), "name"),
            "logo": team_logo(Some(id)),
            "country": str_field(team.get("country"), "name"),
            "league": str_field(team.get("primaryUniqueTournament"), "name"),
            "manager": str_field(team.get("manager"), "name"),
            "managerPhoto": manager_photo(team.get("manager")),
            "venue": str_field(team.get("venue"), "name"),
        },
        "next": next_rows,
        "last": last_rows,
        "nextHasNext": next_has_next,
        "lastHasNext": last_has_next,
        "competitions": competitions,
        "form": form,
        "standings": standings,
        "starters": starters,
        "squad": squad,
        "partial": partial,
        "warnings": warnings,
    });
    // A partial page never overwrites a fuller last-good copy.
    let has_data = !next_rows.is_empty() || !last_rows.is_empty()
        || out.get("squad").and_then(|x| x.as_array())
            .map(|a| !a.is_empty()).unwrap_or(false);
    out["_cachedAt"] = json!(now_unix());
    if has_data {
        write_extra_cache(&state.cache_dir, &cache_key, &out);
    }
    Ok(out)
}

/// team/{id}/unique-tournaments -> [{id, name, logo, country}]
/// in Sofascore's own order (primary competitions first).
pub fn normalize_team_competitions(payload: &Value) -> Vec<Value> {
    payload
        .get("uniqueTournaments")
        .and_then(|x| x.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|ut| {
                    let ut_id = ut.get("id").and_then(|x| x.as_i64())?;
                    let name = str_field(Some(ut), "name");
                    if name.is_empty() {
                        return None;
                    }
                    Some(json!({
                        "id": ut_id,
                        "name": name,
                        "logo": format!(
                            "https://img.sofascore.com/api/v1/unique-tournament/{ut_id}/image"),
                        "country": str_field(ut.get("category"), "name"),
                    }))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Team Standings tab: EVERY competition the team is in, each
/// as its own box. Dedicated command because the old frontend
/// path called the full competition page per box (info +
/// seasons + standings + last/next events = up to 7 requests
/// each) and capped the list at six, so tables often never
/// arrived. Here: unique-tournaments only when the caller has
/// no list, then seasons+standings per competition, paced and
/// URL-cached inside get_json, last-good disk cache per team.
#[tauri::command]
pub async fn get_sofascore_team_standings(
    state: State<'_, crate::AppState>,
    id: Value,
    competitions: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore team id")?;
    let client = state.api.client();
    let cache_key = format!("team-standings-{id}");
    let mut comps: Vec<Value> = competitions.as_array().cloned().unwrap_or_default()
        .into_iter()
        .filter(|c| c.get("id").and_then(|x| x.as_i64()).is_some())
        .collect();
    if comps.is_empty() {
        let url = format!("{SOFASCORE_API_BASE}/api/v1/team/{id}/unique-tournaments");
        match get_json(&client, &url).await {
            Ok(payload) => comps = normalize_team_competitions(&payload),
            Err(e) => {
                return read_extra_cache(&state.cache_dir, &cache_key)
                    .ok_or_else(|| format!("Sofascore standings failed: {e}"));
            }
        }
    }
    let mut boxes: Vec<Value> = Vec::new();
    let mut any_rows = false;
    for comp in &comps {
        let ut = comp.get("id").and_then(|x| x.as_i64()).unwrap_or(0);
        let name = str_field(Some(comp), "name").to_string();
        let (season, rows, note) = match fetch_standings_detailed(&client, ut).await {
            Ok(Some((season, rows, _))) => {
                any_rows = true;
                (season, rows, String::new())
            }
            Ok(None) => (String::new(), Vec::new(), if is_cup_name(&name) {
                "No standings table for this competition (cup format).".to_string()
            } else {
                "No standings table for this competition.".to_string()
            }),
            Err(e) => (String::new(), Vec::new(),
                format!("Standings could not load just now. {e}")),
        };
        boxes.push(json!({
            "competition": comp,
            "season": season,
            "rows": rows,
            "note": note,
        }));
    }
    let out = json!({ "boxes": boxes });
    if any_rows {
        write_extra_cache(&state.cache_dir, &cache_key, &out);
        Ok(out)
    } else if let Some(cached) = read_extra_cache(&state.cache_dir, &cache_key) {
        Ok(cached)
    } else {
        Ok(out)
    }
}

pub fn is_cup_name(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    ["cup", "copa", "supercopa", "trophy", "friendly"]
        .iter().any(|w| n.contains(w))
}

/// One more page of a team's fixtures/results for the Matches
/// tab Load more (events/next|last/{page}; page 0 ships with
/// the team payload). Single paced-by-the-UI request, last-good
/// disk cached per team/kind/page. A 404 is an honest empty
/// page (season end), not an error.
#[tauri::command]
pub async fn get_sofascore_team_matches(
    state: State<'_, crate::AppState>,
    id: Value,
    kind: String,
    page: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore team id")?;
    let kind = match kind.trim() {
        "next" => "next",
        "last" => "last",
        _ => return Err("invalid matches kind (expected next or last)".to_string()),
    };
    let page = id_arg(&page).filter(|p| *p <= 10)
        .ok_or("invalid matches page")?;
    let cache_key = format!("team-matches-{id}-{kind}-{page}");
    let url = format!(
        "{SOFASCORE_API_BASE}/api/v1/team/{id}/events/{kind}/{page}");
    match get_json(&state.api.client(), &url).await {
        Ok(payload) => {
            let out = json!({
                "rows": normalize(&payload, "", 0, now_unix()),
                "hasNextPage": payload.get("hasNextPage")
                    .and_then(|x| x.as_bool()).unwrap_or(false),
                "page": page,
                "kind": kind,
            });
            write_extra_cache(&state.cache_dir, &cache_key, &out);
            Ok(out)
        }
        Err(e) if e.contains("404") => Ok(json!({
            "rows": [], "hasNextPage": false, "page": page, "kind": kind,
        })),
        Err(e) => read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!("Sofascore team matches failed: {e}")),
    }
}

/// Merge the rating/goals/assists top lists of a competition
/// season down to one team's players, rating first. The
/// payload lists only the competition top 50 per category
/// (probed 2026-12-23, ~2 MB), so a team with nobody in those
/// lists honestly gets an empty list.
pub fn normalize_top_players(payload: &Value, team_id: i64) -> Vec<Value> {
    let top = payload.get("topPlayers");
    let mut by_id: HashMap<i64, Value> = HashMap::new();
    let mut order: Vec<i64> = Vec::new();
    for (list_key, stat_key) in
        [("rating", "rating"), ("goals", "goals"), ("assists", "assists")]
    {
        let Some(list) = top.and_then(|t| t.get(list_key))
            .and_then(|x| x.as_array()) else { continue };
        for entry in list {
            if entry.pointer("/team/id").and_then(|x| x.as_i64()) != Some(team_id) {
                continue;
            }
            let player = entry.get("player").unwrap_or(&Value::Null);
            let Some(pid) = player.get("id").and_then(|x| x.as_i64()) else {
                continue;
            };
            if !by_id.contains_key(&pid) {
                order.push(pid);
                by_id.insert(pid, json!({
                    "id": pid,
                    "name": str_field(Some(player), "name"),
                    "photo": player_photo(Some(pid)),
                    "position": str_field(Some(player), "position"),
                    "rating": Value::Null,
                    "goals": Value::Null,
                    "assists": Value::Null,
                    "appearances": entry.pointer("/statistics/appearances")
                        .cloned().unwrap_or(Value::Null),
                }));
            }
            if let Some(row) = by_id.get_mut(&pid) {
                if let Some(value) = entry.pointer(&format!("/statistics/{stat_key}")) {
                    row[stat_key] = if stat_key == "rating" {
                        value.as_f64()
                            .map(|r| json!((r * 100.0).round() / 100.0))
                            .unwrap_or_else(|| value.clone())
                    } else {
                        value.clone()
                    };
                }
            }
        }
    }
    let mut rows: Vec<Value> = order.into_iter()
        .filter_map(|pid| by_id.remove(&pid)).collect();
    rows.sort_by(|a, b| {
        let key = |row: &Value| {
            row.get("rating").and_then(|x| x.as_f64()).unwrap_or(0.0)
        };
        key(b).partial_cmp(&key(a)).unwrap_or(std::cmp::Ordering::Equal)
    });
    rows.truncate(12);
    rows
}

/// Team Top players tab: the team's players from its primary
/// competition's season top lists. Lazy (tab open only) because
/// the top-players payload is ~2 MB; the normalized result is
/// memory-cached 30 minutes and last-good disk cached, so
/// repeat opens cost no network. Seasons are tried newest
/// first until one has a rating list at all (a just-started
/// season can be empty); a team absent from a real list stays
/// honestly empty.
#[tauri::command]
pub async fn get_sofascore_team_top_players(
    state: State<'_, crate::AppState>,
    id: Value,
    competition_id: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore team id")?;
    let ut = id_arg(&competition_id)
        .ok_or("invalid Sofascore competition id")?;
    let cache_key = format!("top-players-{id}-{ut}");
    if let Some(hit) = extra_mem_get(&cache_key, 30 * 60) {
        return Ok(hit);
    }
    let client = state.api.client();
    let seasons_url =
        format!("{SOFASCORE_API_BASE}/api/v1/unique-tournament/{ut}/seasons");
    let seasons = match get_json(&client, &seasons_url).await {
        Ok(payload) => payload,
        Err(e) => {
            return read_extra_cache(&state.cache_dir, &cache_key)
                .ok_or_else(|| format!("Sofascore top players failed: {e}"));
        }
    };
    let list = seasons.get("seasons").and_then(|x| x.as_array())
        .cloned().unwrap_or_default();
    let mut last_err = String::new();
    for season in list.iter().take(2) {
        let Some(season_id) = season.get("id").and_then(|x| x.as_i64())
        else { continue };
        tokio::time::sleep(Duration::from_millis(400)).await;
        let url = format!(
            "{SOFASCORE_API_BASE}/api/v1/unique-tournament/{ut}/season/{season_id}/top-players/overall");
        match get_json(&client, &url).await {
            Ok(payload) => {
                let has_rating = payload.pointer("/topPlayers/rating")
                    .and_then(|x| x.as_array())
                    .map(|a| !a.is_empty()).unwrap_or(false);
                if !has_rating {
                    continue;
                }
                let out = json!({
                    "competitionId": ut,
                    "season": str_field(Some(season), "name"),
                    "players": normalize_top_players(&payload, id),
                });
                write_extra_cache(&state.cache_dir, &cache_key, &out);
                extra_mem_put(&cache_key, out.clone());
                return Ok(out);
            }
            Err(e) => last_err = e,
        }
    }
    read_extra_cache(&state.cache_dir, &cache_key).ok_or_else(|| {
        if last_err.is_empty() {
            "Sofascore top players unavailable".to_string()
        } else {
            format!("Sofascore top players failed: {last_err}")
        }
    })
}

fn extra_mem() -> &'static Mutex<HashMap<String, (Value, Instant)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Value, Instant)>>> =
        OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn extra_mem_get(key: &str, ttl_secs: u64) -> Option<Value> {
    let cache = extra_mem().lock().unwrap();
    match cache.get(key) {
        Some((value, at)) if at.elapsed() < Duration::from_secs(ttl_secs) => {
            Some(value.clone())
        }
        _ => None,
    }
}

fn extra_mem_put(key: &str, value: Value) {
    let mut cache = extra_mem().lock().unwrap();
    cache.retain(|_, (_, at)| at.elapsed() < Duration::from_secs(30 * 60));
    cache.insert(key.to_string(), (value, Instant::now()));
}

/// Curated cricket categories in display order (ids probed
/// 2026-12-23 via sport/cricket/categories). The whole-sport
/// scheduled-events endpoint 404s for cricket, so the Cricket
/// chip reads these categories' scheduled-events for the date
/// (each verified 200) plus the live set on today.
const CRICKET_CATEGORIES: &[(i64, &str)] = &[
    (1343, "World"),
    (1350, "India"),
    (1348, "Bangladesh"),
    (1352, "Pakistan"),
    (1347, "Australia"),
    (1349, "United Kingdom"),
];

/// Cricket rows for one date, same normalized shape as
/// football (sport: "cricket", innings scoreText). Fetched
/// only when the Cricket chip is opened: live set first on
/// today (the probe — a challenge costs one request), then
/// the curated categories sequentially paced. Memory-cached
/// five minutes, last-good disk cached per date; a partial
/// answer is flagged, never silently completed.
#[tauri::command]
pub async fn get_sofascore_cricket(
    state: State<'_, crate::AppState>,
    date: String,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let date = date.trim().to_string();
    let Some(dashed) = dashed_date(&date) else {
        return Err("invalid date (expected YYYYMMDD)".to_string());
    };
    let cache_key = format!("cricket-{date}");
    if let Some(hit) = extra_mem_get(&cache_key, 30 * 60) {
        return Ok(hit);
    }
    let client = state.api.client();
    let now = now_unix();
    let mut rows: Vec<Value> = Vec::new();
    let mut seen: HashSet<i64> = HashSet::new();
    let push_rows = |rows: &mut Vec<Value>, seen: &mut HashSet<i64>,
                         incoming: Vec<Value>| {
        for row in incoming {
            match row.get("sofascoreId").and_then(|x| x.as_i64()) {
                Some(eid) if eid > 0 => {
                    if seen.insert(eid) {
                        rows.push(row);
                    }
                }
                _ => rows.push(row),
            }
        }
    };
    let mut failures = 0usize;
    let mut last_err = String::new();
    if is_todayish(&date, now) {
        match get_json(&client,
            &format!("{SOFASCORE_API_BASE}/api/v1/sport/cricket/events/live")).await {
            Ok(payload) => {
                let live = normalize(&payload, "", 0, now);
                push_rows(&mut rows, &mut seen, live);
            }
            Err(e) => {
                if is_challenge_error(&e) {
                    return read_extra_cache(&state.cache_dir, &cache_key)
                        .ok_or_else(|| format!("Sofascore cricket failed: {e}"));
                }
                failures += 1;
                last_err = e;
            }
        }
    }
    for (category_id, country) in CRICKET_CATEGORIES {
        tokio::time::sleep(Duration::from_millis(400)).await;
        let url = format!(
            "{SOFASCORE_API_BASE}/api/v1/category/{category_id}/scheduled-events/{dashed}");
        match get_json(&client, &url).await {
            Ok(payload) => {
                let cat_rows = normalize(&payload, country, *category_id, now);
                push_rows(&mut rows, &mut seen, cat_rows);
            }
            Err(e) => {
                failures += 1;
                last_err = e;
                if is_challenge_error(&last_err) {
                    break;
                }
            }
        }
    }
    if rows.is_empty() && failures > 0 {
        if let Some(cached) = read_extra_cache(&state.cache_dir, &cache_key) {
            return Ok(cached);
        }
        if failures >= CRICKET_CATEGORIES.len() {
            return Err(format!("Sofascore cricket failed: {last_err}"));
        }
    }
    rows.sort_by(|a, b| {
        let key = |row: &Value| {
            let priority = CRICKET_CATEGORIES.iter()
                .position(|(cid, _)| Some(*cid)
                    == row.get("categoryId").and_then(|x| x.as_i64()))
                .unwrap_or(usize::MAX);
            (priority,
             row.get("kickoff").and_then(|x| x.as_str())
                 .unwrap_or("").to_string())
        };
        key(a).cmp(&key(b))
    });
    let out = json!({ "rows": rows, "partial": failures > 0 });
    if !rows.is_empty() && failures == 0 {
        write_extra_cache(&state.cache_dir, &cache_key, &out);
    }
    // Short memory cache even for an honest empty day, so chip
    // toggling does not refetch six categories every click.
    extra_mem_put(&cache_key, out.clone());
    Ok(out)
}

#[tauri::command]
pub async fn get_sofascore_player(
    state: State<'_, crate::AppState>,
    id: Value,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let id = id_arg(&id).ok_or("invalid Sofascore player id")?;
    let client = state.api.client();
    let base = format!("{SOFASCORE_API_BASE}/api/v1/player/{id}");
    let seasons_url = format!("{base}/statistics/seasons");
    let matches_url = format!("{base}/events/last/0");
    let (info, seasons, matches) = tokio::join!(
        get_json(&client, &base),
        get_json(&client, &seasons_url),
        get_json(&client, &matches_url)
    );
    let cache_key = format!("player-{id}");
    if let Err(e) = &info {
        return read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!("Sofascore player failed: {e}"));
    }
    let info = info.unwrap_or_else(|_| json!({}));
    let player = info.get("player").unwrap_or(&Value::Null);
    // Season stats: first tournament/season pair the seasons
    // payload lists (current league season for most players).
    let mut stats = Value::Null;
    if let Ok(seasons) = seasons {
        let first = seasons
            .get("uniqueTournamentSeasons")
            .and_then(|x| x.as_array())
            .and_then(|list| list.first());
        if let Some(first) = first {
            let ut = first.get("uniqueTournament");
            let ut_id = ut.and_then(|u| u.get("id")).and_then(|x| x.as_i64());
            let season = first
                .get("seasons")
                .and_then(|x| x.as_array())
                .and_then(|list| list.first());
            let season_id = season.and_then(|s| s.get("id")).and_then(|x| x.as_i64());
            if let (Some(ut_id), Some(season_id)) = (ut_id, season_id) {
                let url = format!(
                    "{base}/unique-tournament/{ut_id}/season/{season_id}/statistics/overall"
                );
                if let Ok(payload) = get_json(&client, &url).await {
                    let st = payload.get("statistics").unwrap_or(&Value::Null);
                    let num = |key: &str| st.get(key).cloned().unwrap_or(Value::Null);
                    stats = json!({
                        "tournament": str_field(ut, "name"),
                        "season": str_field(season, "name"),
                        "rating": st.get("rating").and_then(|x| x.as_f64())
                            .map(|r| (r * 100.0).round() / 100.0),
                        "goals": num("goals"),
                        "assists": num("assists"),
                        "appearances": num("appearances"),
                        "minutes": num("minutesPlayed"),
                        "yellowCards": num("yellowCards"),
                        "redCards": num("redCards"),
                    });
                }
            }
        }
    }
    let dob = player
        .get("dateOfBirthTimestamp")
        .and_then(|x| x.as_i64())
        .filter(|ts| *ts > 0);
    let age = dob.map(|ts| ((now_unix() - ts) / (365 * 86400)).max(0));
    let mut matches_rows = normalize(&matches.unwrap_or_else(|_| json!({})), "", 0, now_unix());
    matches_rows.truncate(10);
    let out = json!({
        "player": {
            "id": id,
            "name": str_field(Some(player), "name"),
            "photo": player_photo(Some(id)),
            "team": str_field(player.get("team"), "name"),
            "teamId": player.get("team").and_then(|t| t.get("id")).cloned().unwrap_or(Value::Null),
            "teamLogo": team_logo(player.get("team").and_then(|t| t.get("id")).and_then(|x| x.as_i64())),
            "position": str_field(Some(player), "position"),
            "number": player.get("jerseyNumber").cloned().unwrap_or(Value::Null),
            "country": str_field(player.get("country"), "name"),
            "age": age,
            "height": player.get("height").cloned().unwrap_or(Value::Null),
            "foot": str_field(Some(player), "preferredFoot"),
        },
        "stats": stats,
        "matches": matches_rows,
    });
    let mut out = out;
    out["_cachedAt"] = json!(now_unix());
    write_extra_cache(&state.cache_dir, &cache_key, &out);
    Ok(out)
}

/// League tables picker: (key, label, uniqueTournament id).
/// Ids probed 2026-12-23. Bangladesh has no Sofascore top-flight
/// football table (search returns only local leagues), so it is
/// not listed rather than shown empty; India ISL (1900) is.
const TABLES: &[(&str, &str, i64)] = &[
    ("laliga", "LaLiga", 8),
    ("ucl", "Champions League", 7),
    ("epl", "Premier League", 17),
    ("seriea", "Serie A", 23),
    ("bundesliga", "Bundesliga", 35),
    ("ligue1", "Ligue 1", 34),
    ("isl", "Indian Super League", 1900),
];

pub fn normalize_table(payload: &Value) -> Vec<Value> {
    let mut rows = Vec::new();
    for table in payload
        .get("standings")
        .and_then(|x| x.as_array())
        .map(|a| a.as_slice())
        .unwrap_or(&[])
    {
        for row in table
            .get("rows")
            .and_then(|x| x.as_array())
            .map(|a| a.as_slice())
            .unwrap_or(&[])
        {
            let team = row.get("team").unwrap_or(&Value::Null);
            let team_id = team.get("id").and_then(|x| x.as_i64());
            let num = |key: &str| row.get(key).cloned().unwrap_or(Value::Null);
            rows.push(json!({
                "position": num("position"),
                "teamId": team_id,
                "team": str_field(Some(team), "name"),
                "logo": team_logo(team_id),
                "played": num("matches"),
                "wins": num("wins"),
                "draws": num("draws"),
                "losses": num("losses"),
                "gf": num("scoresFor"),
                "ga": num("scoresAgainst"),
                "gd": row.get("scoreDiffFormatted").cloned().unwrap_or(Value::Null),
                "points": num("points"),
            }));
        }
    }
    rows
}

#[tauri::command]
pub async fn get_sofascore_table(
    state: State<'_, crate::AppState>,
    league: String,
) -> Result<Value, String> {
    init_breaker_dir(&state.cache_dir);
    let league = league.trim().to_ascii_lowercase();
    let (_, label, ut) = TABLES
        .iter()
        .find(|(key, _, _)| *key == league)
        .ok_or("unknown league table")?;
    let client = state.api.client();
    let cache_key = format!("table-{league}");
    let seasons_url = format!("{SOFASCORE_API_BASE}/api/v1/unique-tournament/{ut}/seasons");
    let fetched = async {
        let seasons = get_json(&client, &seasons_url).await?;
        let season = seasons
            .get("seasons")
            .and_then(|x| x.as_array())
            .and_then(|list| list.first())
            .ok_or_else(|| "no season".to_string())?;
        let season_id = season
            .get("id")
            .and_then(|x| x.as_i64())
            .ok_or_else(|| "no season id".to_string())?;
        let season_name = str_field(Some(season), "name").to_string();
        let url = format!(
            "{SOFASCORE_API_BASE}/api/v1/unique-tournament/{ut}/season/{season_id}/standings/total"
        );
        let payload = get_json(&client, &url).await?;
        Ok::<Value, String>(json!({
            "league": label,
            "season": season_name,
            "rows": normalize_table(&payload),
        }))
    }
    .await;
    match fetched {
        Ok(out) if out.get("rows").and_then(|x| x.as_array()).map(|a| !a.is_empty()).unwrap_or(false) => {
            write_extra_cache(&state.cache_dir, &cache_key, &out);
            Ok(out)
        }
        Ok(out) => Ok(read_extra_cache(&state.cache_dir, &cache_key).unwrap_or(out)),
        Err(e) => read_extra_cache(&state.cache_dir, &cache_key)
            .ok_or_else(|| format!("Sofascore table failed: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manual_reset_once_per_2min() {
        let now = Instant::now();
        assert!(manual_reset_allowed(None, now));
        assert!(!manual_reset_allowed(Some(now), now));
        assert!(manual_reset_allowed(
            Some(now - Duration::from_secs(121)), now));
    }

    #[test]
    fn cup_names_get_honest_no_table_note() {
        assert!(is_cup_name("Copa del Rey"));
        assert!(is_cup_name("Supercopa de España"));
        assert!(!is_cup_name("LaLiga"));
        assert!(!is_cup_name("UEFA Champions League"));
    }

    #[test]
    fn url_ttl_classes() {
        assert_eq!(url_ttl("https://api.sofascore1.com/api/v1/sport/football/events/live"),
            Duration::from_secs(30));
        assert_eq!(url_ttl("https://api.sofascore1.com/api/v1/category/1/scheduled-events/2026-12-24"),
            Duration::from_secs(6 * 60 * 60));
        assert_eq!(url_ttl("https://api.sofascore1.com/api/v1/search/all?q=real"),
            Duration::from_secs(30 * 60));
    }

    #[test]
    fn connect_errors_dedupe_to_one_line() {
        let e = "error sending request for url ([url]): client error (Connect): invalid peer certificate: UnknownIssuer";
        assert!(is_connect_error(e));
        let w: Vec<String> = ["team info", "next matches", "squad"]
            .iter().map(|l| format!("{l}: {e}")).collect();
        let out = dedupe_warnings(&w);
        assert_eq!(out.matches("UnknownIssuer").count(), 1);
        assert!(out.starts_with("team info, next matches, squad: "));
    }

    // 2026-12-22T19:51:00Z, around the live probe.
    const NOW: i64 = 1797969060;

    fn event(status: Value, time: Value, home: i64, away: i64) -> Value {
        json!({
            "id": 16450959,
            "startTimestamp": 1797965100,
            "tournament": {
                "name": "Liga Portugal Betclic",
                "category": { "id": 44, "name": "Portugal" }
            },
            "season": { "name": "Liga Portugal 26/27" },
            "roundInfo": { "round": 15 },
            "status": status,
            "homeTeam": { "id": 2999, "name": "Sporting Braga",
                          "shortName": "Braga", "nameCode": "SCB" },
            "awayTeam": { "id": 3022, "name": "Academico Viseu FC",
                          "shortName": "Academico Viseu", "nameCode": "ACV" },
            "homeScore": { "current": home, "display": home },
            "awayScore": { "current": away, "display": away },
            "time": time,
            "venue": { "name": "Estadio Municipal de Braga" }
        })
    }

    #[test]
    fn normalizes_live_ht_ft_ns_postponed_pen() {
        // 2nd half: period started 202 s ago at offset 2700 ->
        // 45 + 3 + 1 = 49'.
        let live = normalize_event(
            &event(
                json!({ "code": 7, "type": "inprogress", "description": "2nd half" }),
                json!({ "initial": 2700, "currentPeriodStartTimestamp": NOW - 202 }),
                1,
                0,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(live["status"]["short"], "2H");
        assert_eq!(live["status"]["elapsed"], 49);
        assert_eq!(live["status"]["long"], "49'");
        assert_eq!(live["goals"]["home"], 1);
        assert_eq!(live["teams"]["home"]["name"], "Sporting Braga");
        assert_eq!(live["teams"]["home"]["shortName"], "SCB");
        assert_eq!(live["teams"]["home"]["altName"], "Braga");
        assert_eq!(
            live["teams"]["home"]["logo"],
            "https://img.sofascore.com/api/v1/team/2999/image"
        );
        assert_eq!(live["league"]["name"], "Liga Portugal Betclic");
        assert_eq!(live["league"]["country"], "Portugal");
        assert_eq!(live["league"]["round"], "Round 15");
        assert_eq!(live["kickoff"], "2026-12-22T18:45:00Z");
        assert_eq!(live["sofascoreId"], 16450959);
        assert_eq!(live["categoryId"], 44);
        assert_eq!(live["venue"], "Estadio Municipal de Braga");

        // 1st half stoppage keeps counting: 44 min in -> 45'.
        let first = normalize_event(
            &event(
                json!({ "code": 6, "type": "inprogress", "description": "1st half" }),
                json!({ "initial": 0, "currentPeriodStartTimestamp": NOW - 44 * 60 }),
                0,
                0,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(first["status"]["short"], "1H");
        assert_eq!(first["status"]["elapsed"], 45);

        let ht = normalize_event(
            &event(
                json!({ "code": 31, "type": "inprogress", "description": "Halftime" }),
                json!({}),
                1,
                0,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(ht["status"]["short"], "HT");
        assert_eq!(ht["status"]["elapsed"], 45);
        assert_eq!(ht["goals"]["away"], 0);

        let ft = normalize_event(
            &event(
                json!({ "code": 100, "type": "finished", "description": "Ended" }),
                json!({}),
                2,
                1,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(ft["status"]["short"], "FT");
        assert!(ft["status"]["elapsed"].is_null());
        assert_eq!(ft["goals"]["home"], 2);

        let pen = normalize_event(
            &event(
                json!({ "code": 120, "type": "finished", "description": "After penalties" }),
                json!({}),
                1,
                1,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(pen["status"]["short"], "PEN");

        let ns = normalize_event(
            &event(
                json!({ "code": 0, "type": "notstarted", "description": "Not started" }),
                json!({}),
                0,
                0,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(ns["status"]["short"], "NS");
        assert!(ns["goals"]["home"].is_null());
        assert!(ns["status"]["elapsed"].is_null());

        let pst = normalize_event(
            &event(
                json!({ "code": 60, "type": "postponed", "description": "Postponed" }),
                json!({}),
                0,
                0,
            ),
            "Portugal",
            44,
            NOW,
        )
        .unwrap();
        assert_eq!(pst["status"]["short"], "PST");
        assert!(pst["goals"]["home"].is_null());
    }

    #[test]
    fn normalize_payload_and_fallbacks() {
        let payload = json!({ "events": [
            event(
                json!({ "code": 0, "type": "notstarted", "description": "Not started" }),
                json!({}),
                0,
                0,
            ),
            // No team names: dropped, not rendered blank.
            { "id": 1, "homeTeam": {}, "awayTeam": {} }
        ]});
        let rows = normalize(&payload, "Portugal", 44, NOW);
        assert_eq!(rows.len(), 1);
        assert!(normalize(&json!({}), "England", 1, NOW).is_empty());
        // Team without id/nameCode: empty logo, shortName falls back.
        let bare = team(&json!({ "name": "Arsenal", "shortName": "Arsenal" }));
        assert_eq!(bare["logo"], "");
        assert_eq!(bare["shortName"], "Arsenal");
        assert_eq!(bare["altName"], "Arsenal");
    }

    #[test]
    fn detail_normalizes_incidents_and_stats() {
        // Newest-first, as Sofascore returns them.
        let incidents = json!({ "incidents": [
            { "text": "Second half", "homeScore": 1, "awayScore": 0,
              "time": 90, "addedTime": 999, "incidentType": "period" },
            { "playerIn": { "name": "Sub On" }, "playerOut": { "name": "Starter Off" },
              "time": 60, "isHome": false, "incidentType": "substitution" },
            { "text": "HT", "homeScore": 1, "awayScore": 0,
              "time": 45, "addedTime": 999, "incidentType": "period" },
            { "length": 2, "time": 45, "addedTime": 0, "incidentType": "injuryTime" },
            { "player": { "name": "Carded Player" }, "time": 45, "addedTime": 2,
              "isHome": true, "incidentClass": "yellow", "incidentType": "card",
              "reason": "Foul" },
            { "homeScore": 1, "awayScore": 0,
              "player": { "name": "Gabriel Silva" },
              "assist1": { "name": "Joao Moutinho" },
              "time": 44, "isHome": true,
              "incidentClass": "regular", "incidentType": "goal" },
            { "player": { "name": "Sent Off" }, "time": 30,
              "isHome": false, "incidentClass": "yellowRed", "incidentType": "card" }
        ]});
        let statistics = json!({ "statistics": [
            { "period": "1ST", "groups": [
                { "groupName": "Match overview", "statisticsItems": [
                    { "name": "Ball possession", "home": "50%", "away": "50%" }
                ]}
            ]},
            { "period": "ALL", "groups": [
                { "groupName": "Match overview", "statisticsItems": [
                    { "name": "Ball possession", "home": "63%", "away": "37%",
                      "homeValue": 63, "awayValue": 37 },
                    { "name": "Total shots", "home": "11", "away": "2" },
                    { "name": "Corner kicks", "home": "7", "away": "0" }
                ]},
                { "groupName": "Shots", "statisticsItems": [
                    { "name": "Total shots", "home": "11", "away": "2" },
                    { "name": "Shots on target", "home": "4", "away": "0" }
                ]},
                { "groupName": "Attack", "statisticsItems": [
                    { "name": "Offsides", "home": "1", "away": "0" }
                ]},
                { "groupName": "Passes", "statisticsItems": [
                    { "name": "Accurate passes", "home": "289", "away": "159" }
                ]}
            ]}
        ]});
        let detail = normalize_detail(&incidents, &statistics, &json!({}), &json!({}));
        let events = detail["events"].as_array().unwrap();
        // injuryTime dropped; chronological order.
        assert_eq!(events.len(), 6);
        assert_eq!(events[0]["type"], "second_yellow_card");
        assert_eq!(events[0]["minute"], 30);
        assert_eq!(events[0]["team"], "away");
        assert_eq!(events[1]["type"], "goal");
        assert_eq!(events[1]["player"], "Gabriel Silva");
        assert_eq!(events[1]["assist"], "Joao Moutinho");
        assert_eq!(events[1]["text"], "");
        assert_eq!(events[1]["homeScore"], 1);
        assert_eq!(events[1]["awayScore"], 0);
        assert_eq!(events[2]["type"], "yellow_card");
        assert_eq!(events[2]["minute"], 45);
        assert_eq!(events[2]["added"], 2);
        assert_eq!(events[2]["text"], "Foul");
        assert!(events[2]["homeScore"].is_null());
        assert_eq!(events[3]["type"], "period");
        assert_eq!(events[3]["text"], "HT");
        assert!(events[3]["added"].is_null());
        assert!(events[3]["team"].is_null());
        assert_eq!(events[4]["type"], "substitution");
        assert_eq!(events[4]["player"], "Sub On");
        assert_eq!(events[4]["assist"], "Starter Off");
        assert_eq!(events[4]["text"], "Sub On on for Starter Off");
        assert_eq!(events[5]["type"], "period");
        assert_eq!(events[5]["text"], "Second half");

        let stats = detail["stats"].as_array().unwrap();
        // ALL period (not 1ST), first 3 groups, Total shots deduped.
        assert_eq!(stats.len(), 5);
        assert_eq!(stats[0]["name"], "Ball possession");
        assert_eq!(stats[0]["home"], "63%");
        assert_eq!(stats[0]["away"], "37%");
        assert_eq!(stats[3]["name"], "Shots on target");
        assert_eq!(stats[4]["name"], "Offsides");
    }

    #[test]
    fn detail_normalizes_lineups_and_ratings() {
        // Shape probed live 2026-12-23 (Braga vs Academico Viseu):
        // XI carry statistics.rating, unused subs have no
        // statistics at all, a fresh sub may have minutes only.
        let lineups = json!({
            "confirmed": true,
            "home": { "formation": "4-2-3-1", "players": [
                { "player": { "name": "Bernardo Fontes", "shortName": "B. Fontes",
                              "position": "G", "id": 1394935 },
                  "shirtNumber": 31, "position": "G", "substitute": false,
                  "statistics": { "rating": 6.5, "minutesPlayed": 58 } },
                { "player": { "name": "Gabriel Silva", "shortName": "Gabriel Silva",
                              "position": "M", "id": 1046794 },
                  "shirtNumber": 11, "position": "M", "substitute": false,
                  "captain": true,
                  "statistics": { "rating": 7.8, "minutesPlayed": 58 } },
                { "player": { "name": "Unused Sub", "shortName": "U. Sub",
                              "position": "F" },
                  "shirtNumber": 98, "position": "F", "substitute": true }
            ]},
            "away": { "formation": "4-2-3-1", "players": [
                { "player": { "name": "Fresh Sub", "shortName": "F. Sub",
                              "position": "F" },
                  "jerseyNumber": "22", "position": "F", "substitute": true,
                  "statistics": { "minutesPlayed": 2 } }
            ]}
        });
        let event = json!({ "event": {
            "homeTeam": { "manager": { "name": "Franclim Carvalho", "id": 793676 } },
            "awayTeam": { "manager": { "name": "Bruno Pinheiro" } }
        }});
        let detail = normalize_detail(&json!({}), &json!({}), &lineups, &event);
        let lu = &detail["lineups"];
        assert_eq!(lu["confirmed"], true);
        assert_eq!(lu["home"]["formation"], "4-2-3-1");
        let home = lu["home"]["players"].as_array().unwrap();
        assert_eq!(home.len(), 3);
        assert_eq!(home[0]["rating"], 6.5);
        assert_eq!(home[0]["number"], 31);
        assert_eq!(home[1]["rating"], 7.8);
        assert_eq!(home[0]["photo"],
            "https://img.sofascore.com/api/v1/player/1394935/image");
        assert_eq!(home[1]["captain"], true);
        assert_eq!(home[0]["captain"], false);
        assert_eq!(lu["home"]["coach"], "Franclim Carvalho");
        assert_eq!(lu["home"]["coachPhoto"],
            "https://img.sofascore.com/api/v1/manager/793676/image");
        assert_eq!(lu["away"]["coachPhoto"], "");
        assert_eq!(lu["away"]["coach"], "Bruno Pinheiro");
        assert_eq!(home[2]["substitute"], true);
        assert!(home[2]["rating"].is_null());
        assert!(home[2]["minutes"].is_null());
        let away = lu["away"]["players"].as_array().unwrap();
        assert_eq!(away[0]["number"], 22);
        assert_eq!(away[0]["minutes"], 2);
        assert!(away[0]["rating"].is_null());
        // No players anywhere -> Null, no empty section.
        let empty = normalize_detail(&json!({}), &json!({}), &json!({}), &json!({}));
        assert!(empty["lineups"].is_null());
    }

    #[test]
    fn national_categories_never_filtered() {
        // World/Africa/Asia/South/North/Oceania carry national-team
        // competitions; club categories sit alongside them.
        for id in [1468, 1466, 1467, 1470, 1469, 1471, 1465, 1, 32] {
            assert!(is_curated(id), "category {id} curated");
            assert!(SCHED_CATEGORY_IDS.contains(&id),
                "category {id} scheduled");
        }
        let rows = curated_only(vec![
            json!({"categoryId": 1468}), json!({"categoryId": 1466}),
            json!({"categoryId": 1}), json!({"categoryId": 999999}),
        ]);
        assert_eq!(rows.len(), 3);
    }

    #[test]
    fn date_validation_and_todayish() {
        assert!(valid_date("20261222"));
        assert!(valid_date("20240229"));
        assert!(!valid_date("20260229"));
        assert!(!valid_date("20260230"));
        assert!(!valid_date("2026-12-22"));
        assert!(!valid_date("../../etc"));
        assert_eq!(dashed_date("20261222").unwrap(), "2026-12-22");
        assert_eq!(iso_from_unix(1797965100), "2026-12-22T18:45:00Z");
        // NOW is 2026-12-22 UTC: +-1 day counts as today-ish.
        assert!(is_todayish("20261221", NOW));
        assert!(is_todayish("20261222", NOW));
        assert!(is_todayish("20261223", NOW));
        assert!(!is_todayish("20261220", NOW));
        assert!(!is_todayish("20261224", NOW));
    }

    #[test]
    fn mem_cache_keys_separate_allow_cache_modes() {
        let dir = std::env::temp_dir().join("vertex-sofascore-mem-test");
        let fresh_key: MemKey = (dir.clone(), "20261222".to_string(), false);
        let cached_key: MemKey = (dir, "20261222".to_string(), true);
        mem_put(fresh_key.clone(), Arc::new(vec![json!({"n": 1})]));
        assert!(mem_get(&cached_key).is_none());
        let hit = mem_get(&fresh_key).expect("fresh-mode hit");
        assert_eq!(hit[0]["n"], 1);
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
    fn search_team_player_table_h2h_normalize() {
        let search = normalize_search(&json!({"results": [
            {"type": "team", "entity": {"id": 2829, "name": "Real Madrid",
                "country": {"name": "Spain"}}},
            {"type": "team", "entity": {"id": 1, "name": "Cricket XI",
                "sport": {"name": "Cricket"}}},
            {"type": "player", "entity": {"id": 1402912, "name": "Lamine Yamal",
                "position": "M", "team": {"id": 2817, "name": "FC Barcelona"}}},
            {"type": "uniqueTournament", "entity": {"id": 8, "name": "LaLiga"}},
        ]}));
        assert_eq!(search["teams"].as_array().unwrap().len(), 1);
        assert_eq!(search["teams"][0]["name"], "Real Madrid");
        assert_eq!(search["players"][0]["team"], "FC Barcelona");
        let squad = normalize_squad(&json!({"players": [
            {"player": {"id": 9, "name": "Kylian Mbappe", "position": "F",
                "jerseyNumber": "9", "country": {"name": "France"}}},
        ]}));
        assert_eq!(squad[0]["number"], 9);
        let rows = normalize_table(&json!({"standings": [{"rows": [
            {"position": 1, "team": {"id": 2817, "name": "FC Barcelona"},
             "matches": 18, "wins": 17, "draws": 0, "losses": 1,
             "scoresFor": 50, "scoresAgainst": 10,
             "scoreDiffFormatted": "+40", "points": 51},
        ]}]}));
        assert_eq!(rows[0]["points"], 51);
        assert_eq!(rows[0]["gd"], "+40");
        let h2h = normalize_h2h(
            &json!({"teamDuel": {"homeWins": 7, "draws": 2, "awayWins": 1}}),
            vec![json!({"sofascoreId": 1})],
        );
        assert_eq!(h2h["homeWins"], 7);
        assert!(normalize_h2h(&json!({}), vec![]).is_null());
    }
    #[test]
    fn challenge_breaker_logic() {
        let now = Instant::now();
        assert!(!breaker_blocked(None, now));
        assert!(breaker_blocked(
            Some(now + Duration::from_secs(30)),
            now
        ));
        assert!(!breaker_blocked(
            Some(now - Duration::from_secs(1)),
            now
        ));
        assert_eq!(CHALLENGE_COOLDOWN, Duration::from_secs(15 * 60));
        // Only a 403 carrying the challenge reason trips it.
        assert!(is_challenge(
            403,
            "{\"error\":{\"code\":403,\"reason\":\"challenge\"}}"
        ));
        assert!(!is_challenge(403, "forbidden"));
        assert!(!is_challenge(404, "challenge"));
        assert!(is_challenge_error("Sofascore HTTP 403 (challenge)"));
        assert!(!is_challenge_error("Sofascore HTTP 404 Not Found"));
    }

    #[test]
    fn search_category_becomes_country() {
        let payload = json!({ "results": [
            { "type": "category", "entity": { "id": 32, "name": "Spain",
                "sport": { "name": "Football" },
                "country": { "alpha2": "ES" } } },
            { "type": "category", "entity": { "id": 99, "name": "Cricketland",
                "sport": { "name": "Cricket" } } },
        ]});
        let out = normalize_search(&payload);
        let countries = out["countries"].as_array().unwrap();
        assert_eq!(countries.len(), 1);
        assert_eq!(countries[0]["name"], "Spain");
        assert_eq!(countries[0]["code"], "ES");
    }

    #[test]
    fn country_payload_leagues_matches_teams() {
        let leagues = json!({ "uniqueTournaments": [
            { "id": 54, "name": "LaLiga2", "userCount": 10 },
            { "id": 8, "name": "LaLiga", "userCount": 999 },
        ]});
        let matches = json!({ "events": [{
            "id": 1, "startTimestamp": NOW + 3600,
            "homeTeam": { "id": 2817, "name": "FC Barcelona" },
            "awayTeam": { "id": 2829, "name": "Real Madrid" },
            "tournament": { "name": "LaLiga",
                "category": { "id": 32, "name": "Spain" } },
            "status": { "code": 0, "type": "notstarted",
                "description": "Not started" },
        }]});
        let out = country_payload(32, "Spain", &leagues, &matches, NOW);
        assert_eq!(out["country"]["name"], "Spain");
        assert_eq!(out["leagues"][0]["name"], "LaLiga");
        assert_eq!(out["matches"].as_array().unwrap().len(), 1);
        assert_eq!(out["teams"].as_array().unwrap().len(), 2);
        assert!(country_has_data(&out));
    }

    #[test]
    fn cricket_event_innings_and_league_icon() {
        // Shape probed 2026-12-23 (category/1343 scheduled).
        let payload = json!({ "events": [{
            "id": 42, "startTimestamp": NOW - 7200,
            "homeTeam": { "id": 1, "name": "India" },
            "awayTeam": { "id": 2, "name": "Sri Lanka" },
            "homeScore": { "current": 169, "display": 169, "innings": {
                "inning1": { "score": 169, "wickets": 5, "overs": 16.3 } } },
            "awayScore": { "current": 168, "display": 168, "innings": {
                "inning1": { "score": 168, "wickets": 8, "overs": 20 } } },
            "tournament": { "name": "Sri Lanka in India, 3 T20I Series",
                "category": { "id": 1343, "name": "World",
                    "sport": { "name": "Cricket" } },
                "uniqueTournament": { "id": 11191, "name": "T20 International" } },
            "status": { "code": 100, "type": "finished",
                "description": "Ended" },
        }]});
        let rows = normalize(&payload, "World", 1343, NOW);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["sport"], "cricket");
        assert_eq!(rows[0]["scoreText"], "169/5 (16.3 ov) – 168/8 (20 ov)");
        assert_eq!(rows[0]["league"]["tournamentId"], 11191);
        assert_eq!(rows[0]["league"]["logo"],
            "https://img.sofascore.com/api/v1/unique-tournament/11191/image");
        assert_eq!(rows[0]["status"]["short"], "FT");
    }

    #[test]
    fn team_competitions_and_top_players() {
        let comps = normalize_team_competitions(&json!({
            "uniqueTournaments": [
                { "id": 7, "name": "UEFA Champions League",
                    "category": { "name": "Europe" } },
                { "id": 213, "name": "Supercopa de España",
                    "category": { "name": "Spain" } },
            ]}));
        assert_eq!(comps.len(), 2);
        assert_eq!(comps[1]["name"], "Supercopa de España");
        assert!(comps[0]["logo"].as_str().unwrap().contains("/7/image"));

        let payload = json!({ "topPlayers": {
            "rating": [
                { "player": { "id": 10, "name": "Lamine Yamal",
                        "position": "M" },
                    "team": { "id": 2817 },
                    "statistics": { "rating": 8.4066, "appearances": 15 } },
                { "player": { "id": 11, "name": "Other", "position": "F" },
                    "team": { "id": 2829 },
                    "statistics": { "rating": 7.9, "appearances": 14 } },
            ],
            "goals": [
                { "player": { "id": 10, "name": "Lamine Yamal" },
                    "team": { "id": 2817 },
                    "statistics": { "goals": 9, "appearances": 15 } },
            ],
            "assists": [
                { "player": { "id": 10, "name": "Lamine Yamal" },
                    "team": { "id": 2817 },
                    "statistics": { "assists": 11, "appearances": 15 } },
            ],
        }});
        let rows = normalize_top_players(&payload, 2817);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["name"], "Lamine Yamal");
        assert_eq!(rows[0]["rating"], 8.41);
        assert_eq!(rows[0]["goals"], 9);
        assert_eq!(rows[0]["assists"], 11);
        assert!(normalize_top_players(&payload, 9999).is_empty());
    }
}
