//! In-app update check + download + install: compare the running
//! version against the latest GitHub release of
//! `VertexShihab/VertexTV`, download this platform's
//! update (NSIS setup on Windows, APK on Android) in-app, verify it, and launch it (Windows).
//!
//! Ported from AniFam's proven implementation
//! (`anifam-core/src/update.rs` + the update commands in its
//! `src-tauri/src/main.rs`, round 27), which fixed the original
//! failure mode: a sync Tauri command driving a blocking download
//! on the main thread froze the window ("Not Responding") for the
//! whole transfer, and a network death mid-download hung for up to
//! the old 300 s total timeout. The protections carried over:
//!
//! * the download command is `async` end to end — it never blocks
//!   the main/UI thread, so the window stays responsive;
//! * connect + read-idle timeouts (no total-body deadline, so a
//!   slow-but-flowing connection still finishes) bound a dead
//!   network to the read timeout instead of hanging;
//! * a cancel flag is polled while waiting for bytes, so Cancel
//!   works even on a stalled connection, and a cancel that lands
//!   after the last byte still wins;
//! * single-flight (`busy` + drop-reset): a Retry can never race
//!   an attempt that is still winding down;
//! * bytes land in a unique `.part` sibling and are renamed to the
//!   installer name only after verification — a partial file can
//!   never be launched by mistake, and a retry never collides
//!   with a previous attempt's leftovers;
//! * the byte count must match the release asset's advertised
//!   size (AniFam checked the response length; VertexTV also
//!   checks the SHA-256 digest when the API provides one);
//! * progress events are throttled (256 KiB / 250 ms, final state
//!   always) so the renderer is not flooded;
//! * the download URL must be a release asset of this repo and
//!   the filename is kept inside the updates dir.
//!
//! No auth, no secrets. A bad tag or a network failure never
//! counts as an update: the check fails closed with a friendly
//! error and the user is not nagged.
//!
//! Rate-limit root fix (AniFam round 50, ported 2026-12-27):
//! VertexTV used to ask ONLY the unauthenticated REST API
//! (`api.github.com/.../releases/latest`, 60 requests/hour per
//! public IP) on every launch, with no cache — frequent restarts
//! and shared NAT/CGNAT addresses exhausted the quota and GitHub
//! answered 403 "rate limit", while AniFam/YouTube (redirect-first
//! + 6 h frontend cache) kept working on the same network. The
//! check now asks the rate-limit-free web endpoint first —
//! `github.com/<repo>/releases/latest` answers 302 with the
//! latest tag in `Location` — and spends an API call only to
//! enrich a genuinely newer release (exact asset size/digest) or
//! when the web endpoint itself fails. Enrichment failing (rate
//! limit included) never fails the check: the well-known asset
//! URL is constructed from the tag and the download verifies
//! against Content-Length instead of the API size/digest.
//!
//! The API leg goes through the shared `ApiClient` (`client()`,
//! so the user's proxy settings apply); the redirect leg needs a
//! no-redirect client (the `Location` header is the answer), so
//! it is built per check with the same proxy settings applied.
//! Both legs use a per-request 10 s timeout (5 s for enrichment). The download deliberately does NOT use that client:
//! it carries a 30 s total timeout that would kill a slow
//! installer download. It uses the loopback-proxy upstream client
//! (`state.proxy.client()`, the same client the highlight
//! downloader streams through): proxy settings apply, connect
//! 10 s + read-idle 20 s, and no total-body deadline.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering as AtomicOrdering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Emitter, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// The public releases API for this repo. `/releases/latest` returns
/// the newest non-prerelease, non-draft release.
pub const RELEASES_LATEST_URL: &str =
    "https://api.github.com/repos/VertexShihab/VertexTV/releases/latest";

/// The web "latest release" page: GETting it without following
/// the redirect returns `302 Location: .../releases/tag/vX.Y.Z`
/// for the newest non-prerelease, non-draft release — the same
/// release the REST API returns, but with no API rate limit.
/// Also the fallback destination when a release payload carries
/// no usable `html_url`.
pub const RELEASES_PAGE_URL: &str = "https://github.com/VertexShihab/VertexTV/releases/latest";

/// Pause before the one retry of the redirect endpoint on a
/// transient failure (AniFam round 50).
pub const UPDATE_RETRY_DELAY: Duration = Duration::from_millis(800);

/// API enrichment (asset size/digest) is best-effort and must not
/// delay the update dialog when the API is slow or rate-limited.
pub const UPDATE_ENRICH_TIMEOUT: Duration = Duration::from_secs(5);

/// The check must never stall the app: 10 s, then it fails quietly.
pub const UPDATE_CHECK_TIMEOUT: Duration = Duration::from_secs(10);

/// Only release assets of this repo may be downloaded as an update
/// (AniFam's URL allowlist, adapted to this repo).
pub const DOWNLOAD_URL_PREFIX: &str = "https://github.com/VertexShihab/VertexTV/releases/download/";

/// Event emitted while `download_update` runs. Payload is
/// [`UpdateProgress`]; the frontend listens with
/// `window.__TAURI__.event.listen('update:progress', …)`.
pub const UPDATE_PROGRESS_EVENT: &str = "update:progress";

/// How often the download loop polls the cancel flag while waiting
/// for bytes (AniFam round 27): on a stalled connection `chunk()`
/// would otherwise sit until the read timeout, and Cancel must
/// stay responsive.
const CANCEL_POLL: Duration = Duration::from_millis(200);

/// Progress-event throttle: at most one event per 256 KiB or
/// 250 ms, plus the final state always (AniFam throttled by bytes;
/// the time leg keeps a slow drip visibly moving).
const PROGRESS_MIN_BYTES: u64 = 256 * 1024;
const PROGRESS_MIN_INTERVAL: Duration = Duration::from_millis(250);

/// Sanity cap on the advertised installer size. The real NSIS
/// setup is a few MB; anything near this is not our installer and
/// is refused before a byte is downloaded.
const MAX_INSTALLER_BYTES: u64 = 512 * 1024 * 1024;

/// The NSIS installer asset of a release, camelCase:
/// `{ name, size, downloadUrl, sha256 }`. `sha256` is the hex
/// digest from the API's `digest` field (`"sha256:<hex>"`) when
/// GitHub provides one, else `null`. The frontend hands this back
/// to `download_update`, which re-validates every field — nothing
/// here is trusted just because the frontend sent it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAsset {
    pub name: String,
    pub size: u64,
    pub download_url: String,
    pub sha256: Option<String>,
}

/// Result of `check_update`, camelCase on the JS side:
/// `{ current, latest, available, url, asset, os }`. `latest` is
/// the newest release version without its leading `v` (e.g.
/// `"0.5.0"`); `url` is the GitHub release page; `asset` is the
/// NSIS installer asset when the release carries one (the
/// frontend offers the in-app download only then, and only on
/// Windows — `os`); `latest`/`url` are `null` only when the
/// payload had no parseable tag — transport/HTTP failures are
/// `Err(String)` instead, so the manual check can report them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: Option<String>,
    pub available: bool,
    pub url: Option<String>,
    pub asset: Option<UpdateAsset>,
    pub os: String,
}

/// `update:progress` payload, camelCase: `{ downloaded, total }`
/// (bytes so far / the asset's advertised size).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub downloaded: u64,
    pub total: u64,
}

/// What `download_update` resolves to once the installer is
/// downloaded AND verified, camelCase: `{ version, name, size }`.
/// The on-disk path never reaches the frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedUpdate {
    pub version: String,
    pub name: String,
    pub size: u64,
}

/// A `MAJOR.MINOR.PATCH` version, optionally with a pre-release
/// suffix. Parsed from tags like `v0.5.0` or plain `0.5.0`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SemVer {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
    /// `Some("beta.1")` for `0.5.0-beta.1`; `None` for a plain
    /// release. A release outranks its own pre-release.
    pub pre: Option<String>,
}

impl SemVer {
    /// Parse a version string. A leading `v`/`V` is stripped, build
    /// metadata (`+...`) is ignored, missing minor/patch parts
    /// default to `0`, and anything non-numeric fails.
    pub fn parse(s: &str) -> Option<Self> {
        let s = s.trim();
        let s = s
            .strip_prefix('v')
            .or_else(|| s.strip_prefix('V'))
            .unwrap_or(s);
        let s = s.split('+').next().unwrap_or(s);
        let (core, pre) = match s.split_once('-') {
            Some((core, pre)) if !pre.is_empty() => (core, Some(pre.to_string())),
            _ => (s, None),
        };
        let mut parts = core.split('.');
        let num = |p: Option<&str>| -> Option<u64> {
            match p {
                None => Some(0),
                Some("") => None,
                Some(x) => x.parse::<u64>().ok(),
            }
        };
        let major = num(parts.next())?;
        let minor = num(parts.next())?;
        let patch = num(parts.next())?;
        // A fourth numeric part is not a version we ship.
        if parts.next().is_some() {
            return None;
        }
        Some(Self {
            major,
            minor,
            patch,
            pre,
        })
    }

    /// Semver ordering: numbers first, then a release outranks its
    /// pre-release, then pre-release identifiers compare segment by
    /// segment (numeric segments numerically, the rest lexically).
    pub fn cmp_semver(&self, other: &Self) -> Ordering {
        self.major
            .cmp(&other.major)
            .then(self.minor.cmp(&other.minor))
            .then(self.patch.cmp(&other.patch))
            .then(match (&self.pre, &other.pre) {
                (None, None) => Ordering::Equal,
                (None, Some(_)) => Ordering::Greater,
                (Some(_), None) => Ordering::Less,
                (Some(a), Some(b)) => cmp_prerelease(a, b),
            })
    }
}

fn cmp_prerelease(a: &str, b: &str) -> Ordering {
    let mut ai = a.split('.');
    let mut bi = b.split('.');
    loop {
        match (ai.next(), bi.next()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(x), Some(y)) => {
                let ord = match (x.parse::<u64>(), y.parse::<u64>()) {
                    (Ok(nx), Ok(ny)) => nx.cmp(&ny),
                    _ => x.cmp(y),
                };
                if ord != Ordering::Equal {
                    return ord;
                }
            }
        }
    }
}

/// Whether `latest` is a newer version than `current`. Unparseable
/// tags never count as an update.
pub fn is_newer(current: &str, latest: &str) -> bool {
    match (SemVer::parse(current), SemVer::parse(latest)) {
        (Some(c), Some(l)) => l.cmp_semver(&c) == Ordering::Greater,
        _ => false,
    }
}

/// Build the `UpdateInfo` for one GitHub release payload. Returns
/// `None` when the payload has no usable `tag_name`. A missing or
/// non-github `html_url` falls back to the releases page, so the
/// frontend's "View release" button always has somewhere to go.
pub fn update_info_from_release(current: &str, json: &serde_json::Value) -> Option<UpdateInfo> {
    let tag = json.get("tag_name")?.as_str()?;
    let latest = tag
        .strip_prefix('v')
        .or_else(|| tag.strip_prefix('V'))
        .unwrap_or(tag)
        .trim()
        .to_string();
    SemVer::parse(&latest)?;
    let url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .filter(|u| u.starts_with("https://github.com/"))
        .map(String::from)
        .unwrap_or_else(|| RELEASES_PAGE_URL.to_string());
    let asset = pick_update_asset(json, &latest, cfg!(target_os = "android"));
    Some(UpdateInfo {
        current: current.to_string(),
        available: is_newer(current, &latest),
        latest: Some(latest),
        url: Some(url),
        asset,
        os: std::env::consts::OS.to_string(),
    })
}

/// The Windows installer asset name for a release version (Tauri's
/// NSIS naming: `<productName>_<version>_x64-setup.exe`).
pub fn setup_asset_name(version: &str) -> String {
    format!("VertexTV_{version}_x64-setup.exe")
}

/// The Android APK asset name for a release version (the unified
/// VertexTV repo publishes both in one release).
pub fn apk_asset_name(version: &str) -> String {
    format!("VertexTV-Android-v{version}.apk")
}

/// Exact update asset this platform installs.
pub fn expected_asset_name(version: &str, android: bool) -> String {
    if android {
        apk_asset_name(version)
    } else {
        setup_asset_name(version)
    }
}

/// Parse the API's asset `digest` (`"sha256:<hex>"`) into the bare
/// lowercase hex digest. Anything else — absent, another
/// algorithm, wrong length, non-hex — is `None`: verification
/// then falls back to the byte count alone, never to a guess.
pub fn parse_sha256_digest(digest: Option<&str>) -> Option<String> {
    let hex = digest?.strip_prefix("sha256:")?.trim().to_ascii_lowercase();
    if hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex)
    } else {
        None
    }
}

/// Pick the NSIS installer out of a parsed GitHub release payload:
/// the exact `VertexTV_<version>_x64-setup.exe` asset (AniFam
/// matched its setup name exactly too — a release without it gets
/// the "View release" fallback, never a guessed asset). The
/// download URL must be a release asset of this repo and the size
/// must be sane, or the asset is not offered at all.
pub fn pick_update_asset(
    json: &serde_json::Value,
    version: &str,
    android: bool,
) -> Option<UpdateAsset> {
    let wanted = expected_asset_name(version, android);
    let assets = json.get("assets")?.as_array()?;
    assets.iter().find_map(|asset| {
        if asset.get("name")?.as_str()? != wanted {
            return None;
        }
        let download_url = asset.get("browser_download_url")?.as_str()?;
        let size = asset.get("size")?.as_u64()?;
        if size == 0 {
            // An API asset with no size is not offered; size 0 is
            // reserved for the redirect-only constructed asset
            // (unknown size, verified by Content-Length).
            return None;
        }
        let candidate = UpdateAsset {
            name: wanted.clone(),
            size,
            download_url: download_url.to_string(),
            sha256: parse_sha256_digest(asset.get("digest").and_then(|d| d.as_str())),
        };
        validate_asset_for(&candidate, version, android)
            .ok()
            .map(|()| candidate)
    })
}

/// Re-validate an asset handed back by the frontend before any
/// download: exact installer name for the version, this repo's
/// release-download URL ending in that name, a sane size
/// (0 = unknown, redirect-only path; the download then verifies
/// against Content-Length and the sanity cap), and a
/// well-formed digest when present.
pub fn validate_asset(asset: &UpdateAsset, version: &str) -> Result<(), String> {
    validate_asset_for(asset, version, cfg!(target_os = "android"))
}

pub fn validate_asset_for(asset: &UpdateAsset, version: &str, android: bool) -> Result<(), String> {
    if SemVer::parse(version).is_none() || asset.name != expected_asset_name(version, android) {
        return Err("unexpected installer name".to_string());
    }
    if !asset.download_url.starts_with(DOWNLOAD_URL_PREFIX)
        || !asset.download_url.ends_with(&format!("/{}", asset.name))
    {
        return Err("unexpected download url".to_string());
    }
    if asset.size > MAX_INSTALLER_BYTES {
        return Err("unexpected installer size".to_string());
    }
    if let Some(sha) = &asset.sha256 {
        if parse_sha256_digest(Some(&format!("sha256:{sha}"))).as_deref() != Some(sha.as_str()) {
            return Err("unexpected installer digest".to_string());
        }
    }
    Ok(())
}

/// Extract the tag from a `releases/latest` redirect `Location`
/// header, e.g.
/// `https://github.com/VertexShihab/VertexTV/releases/tag/v2.0.5`.
/// Relative locations and percent-escaped tags are handled;
/// anything that does not end in `/releases/tag/<semver-ish>`
/// is rejected (AniFam round 50).
pub fn tag_from_location(location: &str) -> Option<String> {
    let path = location.trim().split(['?', '#']).next()?;
    let tag = path.rsplit("/releases/tag/").next()?;
    if tag == path || tag.is_empty() || tag.contains('/') {
        return None;
    }
    let tag = percent_decode(tag);
    SemVer::parse(&tag)?;
    Some(tag)
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(n) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(n);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Build the `UpdateInfo` for a tag learned from the redirect
/// endpoint, with no API call: the asset URL is the well-known
/// release-download URL for this platform's exact asset name,
/// size 0 (unknown — the download verifies Content-Length) and
/// no digest. Only used when API enrichment is unavailable.
pub fn update_info_for_tag(current: &str, tag: &str) -> Option<UpdateInfo> {
    let latest = tag
        .strip_prefix('v')
        .or_else(|| tag.strip_prefix('V'))
        .unwrap_or(tag)
        .trim()
        .to_string();
    SemVer::parse(&latest)?;
    let name = expected_asset_name(&latest, cfg!(target_os = "android"));
    Some(UpdateInfo {
        current: current.to_string(),
        available: is_newer(current, &latest),
        url: Some(format!(
            "https://github.com/VertexShihab/VertexTV/releases/tag/{tag}"
        )),
        asset: Some(UpdateAsset {
            download_url: format!("{DOWNLOAD_URL_PREFIX}{tag}/{name}"),
            name,
            size: 0,
            sha256: None,
        }),
        latest: Some(latest),
        os: std::env::consts::OS.to_string(),
    })
}

/// Why a check leg failed, classified so retry/fallback/reporting
/// can tell a rate limit from a dead connection (AniFam round 50).
struct CheckError {
    kind: &'static str,
    message: String,
}

fn check_err(kind: &'static str, message: impl Into<String>) -> CheckError {
    CheckError {
        kind,
        message: message.into(),
    }
}

fn classify_status(resp: &reqwest::Response) -> CheckError {
    let code = resp.status().as_u16();
    match code {
        403 | 429 => {
            // Say when the quota resets when GitHub tells us
            // (Retry-After, else x-ratelimit-reset).
            let header_u64 = |name: &str| {
                resp.headers()
                    .get(name)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.trim().parse::<u64>().ok())
            };
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let wait = header_u64("retry-after")
                .or_else(|| header_u64("x-ratelimit-reset").map(|reset| reset.saturating_sub(now)))
                .filter(|w| *w > 0);
            let message = match wait {
                Some(secs) => format!(
                    "GitHub is rate-limiting update checks from your network — try again in about {} minute{}.",
                    (secs + 59) / 60,
                    if secs <= 60 { "" } else { "s" }
                ),
                None => {
                    "GitHub is rate-limiting update checks from your network — try again later."
                        .to_string()
                }
            };
            check_err("rate_limited", message)
        }
        404 => check_err("not_found", "No VertexTV releases found on GitHub yet."),
        500..=599 => check_err(
            "server",
            format!("GitHub is having problems right now (HTTP {code}). Please try again later."),
        ),
        _ => check_err(
            "http",
            format!("Update check failed (GitHub returned HTTP {code})."),
        ),
    }
}

fn classify_transport(e: &reqwest::Error) -> CheckError {
    if e.is_timeout() {
        check_err(
            "offline",
            "Update check timed out — check your connection and try again.",
        )
    } else if e.is_connect() {
        check_err(
            "offline",
            "Could not reach GitHub — check your connection and try again.",
        )
    } else {
        check_err("offline", "Could not check for updates — are you online?")
    }
}

/// When both legs fail, report the most informative error: a rate
/// limit or server error proves the network works, so it
/// outranks an "offline" from the other leg.
fn prefer_check_error(a: CheckError, b: CheckError) -> CheckError {
    fn rank(kind: &str) -> u8 {
        match kind {
            "rate_limited" => 5,
            "server" => 4,
            "not_found" => 3,
            "http" => 2,
            "bad_payload" => 1,
            _ => 0,
        }
    }
    if rank(b.kind) > rank(a.kind) {
        b
    } else {
        a
    }
}

/// Primary check: the rate-limit-free redirect endpoint. The
/// client must NOT follow redirects — `Location` is the answer.
async fn check_via_page(client: &reqwest::Client, current: &str) -> Result<UpdateInfo, CheckError> {
    let resp = client
        .get(RELEASES_PAGE_URL)
        .header(
            reqwest::header::USER_AGENT,
            concat!("VertexTV/", env!("CARGO_PKG_VERSION")),
        )
        .timeout(UPDATE_CHECK_TIMEOUT)
        .send()
        .await
        .map_err(|e| classify_transport(&e))?;
    let status = resp.status();
    if status.is_redirection() {
        let location = resp
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        return tag_from_location(location)
            .and_then(|tag| update_info_for_tag(current, &tag))
            .ok_or_else(|| {
                check_err(
                    "bad_payload",
                    "Update check failed: unexpected reply from GitHub.",
                )
            });
    }
    if status.is_success() {
        // 200 instead of a redirect: endpoint changed shape (or a
        // proxy served a page). Not an update.
        return Err(check_err(
            "bad_payload",
            "Update check failed: unexpected reply from GitHub.",
        ));
    }
    Err(classify_status(&resp))
}

/// Fallback / enrichment check: the REST API (rate-limited, but
/// carries the asset list, exact size and SHA-256 digest).
async fn check_via_api(
    client: &reqwest::Client,
    current: &str,
    timeout: Duration,
) -> Result<UpdateInfo, CheckError> {
    let resp = client
        .get(RELEASES_LATEST_URL)
        .header(
            reqwest::header::USER_AGENT,
            concat!("VertexTV/", env!("CARGO_PKG_VERSION")),
        )
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .header("x-github-api-version", "2022-11-28")
        .timeout(timeout)
        .send()
        .await
        .map_err(|e| classify_transport(&e))?;
    if !resp.status().is_success() {
        return Err(classify_status(&resp));
    }
    let json: serde_json::Value = resp.json().await.map_err(|_| {
        check_err(
            "bad_payload",
            "Update check failed: unexpected reply from GitHub.",
        )
    })?;
    update_info_from_release(current, &json).ok_or_else(|| {
        check_err(
            "bad_payload",
            "Update check failed: unexpected reply from GitHub.",
        )
    })
}

/// Ask GitHub for the latest release and compare it with the
/// running version, redirect-first so the unauthenticated API
/// quota (60/hour/IP) is not spent on every launch:
///
/// 1. `github.com/.../releases/latest` 302 — no quota. Up to
///    date (or ahead): done, zero API calls. One retry on a
///    transient failure (transport drop / GitHub 5xx).
/// 2. A newer release exists: one best-effort API call enriches
///    it with the exact asset size/digest. Enrichment failing
///    (rate limit included) never fails the check — the
///    constructed asset URL still downloads.
/// 3. Redirect leg failed: the API is the fallback; both
///    failing reports the most informative error.
///
/// A transport failure, a non-2xx status, or an unexpected
/// payload is a friendly `Err(String)`, never a panic and never
/// an update.
#[tauri::command]
pub async fn check_update(state: State<'_, crate::AppState>) -> Result<UpdateInfo, String> {
    let current = crate::APP_VERSION;
    let api_client = state.api.client();
    // No-redirect client for the page leg, same proxy settings.
    let page_client = crate::net::load_proxy_settings(&state.cache_dir);
    let page_client = crate::net::apply_proxy_settings(
        reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .pool_max_idle_per_host(0),
        page_client.as_ref(),
    )
    .and_then(|b| {
        b.build()
            .map_err(|_| "could not build the HTTP client".to_string())
    });
    let page_result = match page_client {
        Ok(client) => match check_via_page(&client, current).await {
            Err(e) if e.kind == "offline" || e.kind == "server" => {
                tokio::time::sleep(UPDATE_RETRY_DELAY).await;
                match check_via_page(&client, current).await {
                    Ok(info) => Ok(info),
                    Err(retry_err) => Err(prefer_check_error(e, retry_err)),
                }
            }
            other => other,
        },
        Err(e) => Err(check_err("http", e)),
    };
    match page_result {
        Ok(info) => {
            if !info.available {
                return Ok(info);
            }
            match check_via_api(&api_client, current, UPDATE_ENRICH_TIMEOUT).await {
                Ok(mut enriched)
                    if enriched.latest == info.latest
                        || enriched
                            .latest
                            .as_deref()
                            .is_some_and(|l| is_newer(info.latest.as_deref().unwrap_or(""), l)) =>
                {
                    if enriched.asset.is_none() {
                        // Asset not uploaded yet (or renamed): keep
                        // the well-known URL; the download reports
                        // a clear HTTP error if it truly is missing.
                        enriched.asset = info.asset;
                    }
                    Ok(enriched)
                }
                // Enrichment failed (rate limit included) or
                // disagreed: the redirect answer stands.
                _ => Ok(info),
            }
        }
        Err(page_err) => match check_via_api(&api_client, current, UPDATE_CHECK_TIMEOUT).await {
            Ok(info) => Ok(info),
            Err(api_err) => Err(prefer_check_error(page_err, api_err).message),
        },
    }
}

// ---------------------------------------------------------------------------
// Download + install (AniFam round 27 protections; see module docs)
// ---------------------------------------------------------------------------

/// Update-installer download state: `cancel` is the flag the
/// download loop polls (set by `cancel_update_download`); `busy`
/// makes the download single-flight, so a Retry can never race an
/// attempt that is still winding down; `ready` holds the verified
/// installer waiting for `install_update` (path stays in Rust,
/// never reaches the frontend).
#[derive(Default)]
pub struct UpdateDownloadState {
    cancel: Arc<AtomicBool>,
    busy: Arc<AtomicBool>,
    ready: Mutex<Option<ReadyUpdate>>,
}

/// A downloaded, verified installer ready to launch.
struct ReadyUpdate {
    path: PathBuf,
    size: u64,
    sha256: Option<String>,
}

/// Resets the update-download `busy` flag on drop, whichever way
/// the command returns.
struct UpdateBusyReset(Arc<AtomicBool>);

impl Drop for UpdateBusyReset {
    fn drop(&mut self) {
        self.0.store(false, AtomicOrdering::SeqCst);
    }
}

/// Why an installer download did not produce a verified file.
/// `Cancelled` is the user asking to stop (Cancel button /
/// closing the dialog), never an error worth alarming them about
/// — it serialises to the frontend as the sentinel `"cancelled"`,
/// exactly like AniFam. Everything else is `Failed` with a
/// friendly, diagnostic message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DownloadError {
    Cancelled,
    Failed(String),
}

impl std::fmt::Display for DownloadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DownloadError::Cancelled => write!(f, "cancelled"),
            DownloadError::Failed(msg) => write!(f, "{msg}"),
        }
    }
}

/// Unique sibling temp path for one download attempt, e.g.
/// `VertexTV_0.5.0_x64-setup.exe.1234-7.part`. The installer only
/// appears under its real name once complete and verified
/// (renamed at the end), so a partial file can never be launched
/// by mistake, and a retry never collides with a previous
/// attempt's leftovers.
fn part_path(dest: &Path) -> PathBuf {
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let seq = SEQ.fetch_add(1, AtomicOrdering::Relaxed);
    let name = dest
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "installer".to_string());
    dest.with_file_name(format!("{name}.{}-{seq}.part", std::process::id()))
}

/// The verification gate: the downloaded byte count must equal
/// the asset's advertised size, and the SHA-256 must match when
/// the API provided a digest. Pure, so the refusal logic is
/// unit-tested without a network.
pub fn verify_downloaded(
    done: u64,
    expected_size: u64,
    sha256_hex: &str,
    expected_sha256: Option<&str>,
) -> Result<(), DownloadError> {
    if done != expected_size {
        return Err(DownloadError::Failed(format!(
            "The download was incomplete ({done} of {expected_size} bytes). Check your connection and try again."
        )));
    }
    if let Some(expected) = expected_sha256 {
        if !sha256_hex.eq_ignore_ascii_case(expected) {
            return Err(DownloadError::Failed(
                "The downloaded installer failed its integrity check and was deleted. Try again."
                    .to_string(),
            ));
        }
    }
    Ok(())
}

/// Re-verify a file already on disk (size + SHA-256 when known),
/// streaming it so a large file never loads into memory. Used by
/// `install_update`: what launches is checked again at launch
/// time, not just at download time.
async fn verify_file(
    path: &Path,
    expected_size: u64,
    expected_sha256: Option<&str>,
) -> Result<(), DownloadError> {
    let mut file = tokio::fs::File::open(path).await.map_err(|_| {
        DownloadError::Failed("The downloaded installer is missing. Download it again.".to_string())
    })?;
    let mut hasher = Sha256::new();
    let mut done: u64 = 0;
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).await.map_err(|_| {
            DownloadError::Failed("Could not read the downloaded installer.".to_string())
        })?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        done += n as u64;
    }
    verify_downloaded(
        done,
        expected_size,
        &hex::encode(hasher.finalize()),
        expected_sha256,
    )
}

/// Stream a release asset to `dest`, calling `on_progress` with
/// `(downloaded_bytes, total_bytes)` as bytes land (throttled;
/// see module docs). Async end to end, so the caller (an async
/// Tauri command) never blocks the window; `cancel` is polled
/// while waiting for bytes, so cancelling works even on a stalled
/// connection; the client's connect/read-idle timeouts bound
/// every network failure (no total deadline — a slow connection
/// still finishes); the body lands in a `.part` sibling and is
/// renamed to `dest` only after the byte count and SHA-256
/// verify — a failed, stalled, truncated, corrupt or cancelled
/// download leaves no installer behind.
async fn download_asset_with_client<F: FnMut(u64, u64)>(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    expected_size: u64,
    expected_sha256: Option<&str>,
    cancel: &AtomicBool,
    mut on_progress: F,
) -> Result<(PathBuf, u64), DownloadError> {
    if cancel.load(AtomicOrdering::Relaxed) {
        return Err(DownloadError::Cancelled);
    }
    let mut resp = client.get(url).send().await.map_err(|e| {
        DownloadError::Failed(if e.is_timeout() || e.is_connect() {
            "Could not reach GitHub to download the update. Check your connection and try again."
                .to_string()
        } else {
            "The update download failed. Check your connection and try again.".to_string()
        })
    })?;
    if !resp.status().is_success() {
        return Err(DownloadError::Failed(format!(
            "The update download failed (GitHub returned HTTP {}). Try again, or use View release.",
            resp.status().as_u16()
        )));
    }
    // Redirect-only path: size unknown (0). Content-Length is
    // then the expected size (AniFam round 50); without one, the
    // sanity cap bounds the stream and a non-empty body that
    // reaches clean EOF is accepted (digest still checked when
    // the API provided one).
    let content_length = resp.content_length().filter(|n| *n > 0);
    if let Some(len) = content_length {
        if len > MAX_INSTALLER_BYTES || (expected_size > 0 && len != expected_size) {
            return Err(DownloadError::Failed(
                "The downloaded installer did not match the expected size and was deleted. Try again."
                    .to_string(),
            ));
        }
    }
    let expected_size = if expected_size > 0 {
        expected_size
    } else {
        content_length.unwrap_or(0)
    };
    let stream_total = if expected_size > 0 {
        expected_size
    } else {
        MAX_INSTALLER_BYTES
    };
    let part = part_path(dest);
    // Progress total is the real size when known, else 0
    // (unknown) — never the sanity cap.
    let progress_total = if expected_size > 0 { expected_size } else { 0 };
    let mut report = |done: u64, _total: u64| on_progress(done, progress_total);
    let outcome = stream_to_part(&mut resp, &part, stream_total, cancel, &mut report).await;
    match outcome {
        Ok((done, sha256_hex)) => {
            // A cancel that landed after the last byte still wins:
            // the user asked to stop, so no installer is produced.
            if cancel.load(AtomicOrdering::Relaxed) {
                let _ = tokio::fs::remove_file(&part).await;
                return Err(DownloadError::Cancelled);
            }
            let verify_size = if expected_size > 0 {
                expected_size
            } else {
                done
            };
            if done == 0 {
                let _ = tokio::fs::remove_file(&part).await;
                return Err(DownloadError::Failed(
                    "The download was empty. Please try again.".to_string(),
                ));
            }
            if let Err(e) = verify_downloaded(done, verify_size, &sha256_hex, expected_sha256) {
                let _ = tokio::fs::remove_file(&part).await;
                return Err(e);
            }
            tokio::fs::rename(&part, dest).await.map_err(|_| {
                DownloadError::Failed(
                    "Could not save the downloaded installer. Try again.".to_string(),
                )
            })?;
            Ok((dest.to_path_buf(), done))
        }
        Err(e) => {
            let _ = tokio::fs::remove_file(&part).await;
            Err(e)
        }
    }
}

/// The byte-moving loop: response body → `.part` file, hashing as
/// it goes, with progress reporting and cancellation. Returns
/// `(byte_count, sha256_hex)` on a clean EOF. More bytes than the
/// asset advertised aborts immediately — that is not our
/// installer, whatever it is.
async fn stream_to_part<F: FnMut(u64, u64)>(
    resp: &mut reqwest::Response,
    part: &Path,
    total: u64,
    cancel: &AtomicBool,
    on_progress: &mut F,
) -> Result<(u64, String), DownloadError> {
    let mut file = tokio::fs::File::create(part).await.map_err(|_| {
        DownloadError::Failed("Could not save the downloaded installer. Try again.".to_string())
    })?;
    let mut hasher = Sha256::new();
    let mut done: u64 = 0;
    let mut reported: u64 = 0;
    let mut last_report = Instant::now();
    loop {
        if cancel.load(AtomicOrdering::Relaxed) {
            return Err(DownloadError::Cancelled);
        }
        // Poll the cancel flag while waiting for bytes: on a
        // stalled connection `chunk()` would otherwise sit until
        // the read timeout, and Cancel must stay responsive.
        // Dropping and recreating the chunk future is safe — bytes
        // are only consumed when it resolves.
        let chunk = match tokio::time::timeout(CANCEL_POLL, resp.chunk()).await {
            Ok(result) => result,
            Err(_) => continue,
        };
        match chunk {
            Ok(Some(bytes)) => {
                done += bytes.len() as u64;
                if done > total {
                    return Err(DownloadError::Failed(
                        "The downloaded file was larger than expected and was deleted. Try again."
                            .to_string(),
                    ));
                }
                hasher.update(&bytes);
                file.write_all(&bytes).await.map_err(|_| {
                    DownloadError::Failed(
                        "Could not save the downloaded installer. Try again.".to_string(),
                    )
                })?;
                if done - reported >= PROGRESS_MIN_BYTES
                    || last_report.elapsed() >= PROGRESS_MIN_INTERVAL
                    || done == total
                {
                    reported = done;
                    last_report = Instant::now();
                    on_progress(done, total);
                }
            }
            Ok(None) => break,
            Err(e) => {
                // Network death mid-download (or the read-idle
                // timeout firing on a stall): fail promptly with a
                // retryable error instead of hanging.
                return Err(DownloadError::Failed(if e.is_timeout() {
                    "The download stalled and was stopped. Check your connection and try again."
                        .to_string()
                } else {
                    "The connection was lost during the download. Check your connection and try again."
                        .to_string()
                }));
            }
        }
    }
    file.sync_all().await.map_err(|_| {
        DownloadError::Failed("Could not save the downloaded installer. Try again.".to_string())
    })?;
    // Final state always reported.
    if reported != done {
        on_progress(done, total);
    }
    Ok((done, hex::encode(hasher.finalize())))
}

/// The updates directory inside the app-data dir. Installers land
/// here (not Downloads): the app owns the file, verifies it, and
/// launches it — the user never has to find it.
fn updates_dir(cache_dir: &Path) -> PathBuf {
    cache_dir.join("updates")
}

/// Download the verified-ready installer for `version` into the
/// updates dir, emitting `update:progress` events. Async (never
/// blocks the window), single-flight, cancellable via
/// `cancel_update_download`, proxy-aware through the shared
/// proxy client (connect/read-idle timeouts, no total deadline —
/// see module docs). Resolves only once the file is complete and
/// verified; launching is the separate `install_update` step, so
/// the user chooses when the app closes. A failure or cancel
/// leaves no installer and no `.part` behind.
#[tauri::command]
pub async fn download_update(
    app: tauri::AppHandle,
    state: State<'_, crate::AppState>,
    upd: State<'_, UpdateDownloadState>,
    asset: UpdateAsset,
    version: String,
) -> Result<DownloadedUpdate, String> {
    validate_asset(&asset, &version)?;
    if upd.busy.swap(true, AtomicOrdering::SeqCst) {
        return Err("an update download is already in progress".to_string());
    }
    let _busy = UpdateBusyReset(upd.busy.clone());
    upd.cancel.store(false, AtomicOrdering::SeqCst);
    // A new download supersedes any previously verified installer:
    // a stale file must never be launchable for the wrong version.
    if let Some(old) = upd.ready.lock().unwrap().take() {
        let _ = std::fs::remove_file(&old.path);
    }
    let dir = updates_dir(&state.cache_dir);
    std::fs::create_dir_all(&dir).map_err(|_| "could not create the updates folder".to_string())?;
    // Sweep `.part` leftovers from a download interrupted by an
    // app exit (single-flight means none is active now).
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if entry.path().to_string_lossy().ends_with(".part") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    // The filename is the validated exact asset name; keep it
    // inside the updates dir regardless (defence in depth, as
    // AniFam did with `Path::file_name`).
    let file = Path::new(&asset.name)
        .file_name()
        .ok_or_else(|| "bad installer filename".to_string())?;
    let dest = dir.join(file);
    let client = state.proxy.client();
    let app_emit = app.clone();
    let (path, downloaded_size) = download_asset_with_client(
        &client,
        &asset.download_url,
        &dest,
        asset.size,
        asset.sha256.as_deref(),
        &upd.cancel,
        |done, total| {
            let _ = app_emit.emit(
                UPDATE_PROGRESS_EVENT,
                UpdateProgress {
                    downloaded: done,
                    total,
                },
            );
        },
    )
    .await
    .map_err(|e| e.to_string())?;
    *upd.ready.lock().unwrap() = Some(ReadyUpdate {
        path,
        // Actual verified size (asset.size is 0/unknown on the
        // redirect-only path); install re-verifies against this.
        size: downloaded_size,
        sha256: asset.sha256.clone(),
    });
    Ok(DownloadedUpdate {
        version,
        name: asset.name,
        size: downloaded_size,
    })
}

/// Cancel an in-flight update download: the download loop polls
/// this flag and stops promptly, removing its partial file. A
/// no-op when nothing is downloading.
#[tauri::command]
pub fn cancel_update_download(upd: State<'_, UpdateDownloadState>) {
    upd.cancel.store(true, AtomicOrdering::SeqCst);
}

/// Launch the verified installer and close the app so it can
/// replace the running files. The file is re-verified (size +
/// SHA-256) immediately before launch; a mismatch deletes it and
/// refuses — a partial or tampered installer never launches.
/// Windows only: on any other OS this refuses without running
/// anything (the frontend only offers the flow on Windows, and
/// offers View release elsewhere). A launch failure keeps the
/// verified file so the user can retry, and the frontend offers
/// the release page as a fallback.
#[tauri::command]
pub async fn install_update(
    app: tauri::AppHandle,
    upd: State<'_, UpdateDownloadState>,
) -> Result<Option<String>, String> {
    let (path, size, sha256) = {
        let ready = upd.ready.lock().unwrap();
        let ready = ready
            .as_ref()
            .ok_or_else(|| "No downloaded update is ready to install.".to_string())?;
        (ready.path.clone(), ready.size, ready.sha256.clone())
    };
    if let Err(e) = verify_file(&path, size, sha256.as_deref()).await {
        // Whatever is on disk now is not the verified installer:
        // delete it and forget it, so it can never launch later.
        let _ = tokio::fs::remove_file(&path).await;
        *upd.ready.lock().unwrap() = None;
        return Err(e.to_string());
    }
    // Android: the verified APK path goes back to the frontend,
    // which hands it to the native bridge (FileProvider +
    // package-installer intent + unknown-apps permission).
    if cfg!(target_os = "android") {
        return Ok(Some(path.to_string_lossy().into_owned()));
    }
    if !cfg!(windows) {
        return Err(
            "The installer can only run on Windows. Use View release to download it manually."
                .to_string(),
        );
    }
    // Launch the installer detached, then close the app — the
    // NSIS installer runs per-user, so no elevation prompt is
    // expected (unsigned build: SmartScreen may still prompt).
    std::process::Command::new(&path)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not launch the installer: {e}"))?;
    tokio::time::sleep(Duration::from_millis(500)).await;
    app.exit(0);
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_versions() {
        assert_eq!(
            SemVer::parse("v0.4.2"),
            Some(SemVer {
                major: 0,
                minor: 4,
                patch: 2,
                pre: None
            })
        );
        assert_eq!(SemVer::parse("0.4.2"), SemVer::parse("v0.4.2"));
        assert_eq!(SemVer::parse("V0.4.2"), SemVer::parse("v0.4.2"));
        assert_eq!(
            SemVer::parse("v0.5"),
            Some(SemVer {
                major: 0,
                minor: 5,
                patch: 0,
                pre: None
            })
        );
        assert_eq!(
            SemVer::parse("v0.5.0-beta.1").unwrap().pre,
            Some("beta.1".to_string())
        );
        // Build metadata does not affect the version.
        assert_eq!(SemVer::parse("v0.5.0+build7"), SemVer::parse("0.5.0"));
        assert_eq!(SemVer::parse("garbage"), None);
        assert_eq!(SemVer::parse("v0.4.x"), None);
        assert_eq!(SemVer::parse("v0.4.2.1"), None);
        assert_eq!(SemVer::parse(""), None);
        assert_eq!(SemVer::parse("v"), None);
    }

    #[test]
    fn version_ordering() {
        let cmp = |a: &str, b: &str| {
            SemVer::parse(a)
                .unwrap()
                .cmp_semver(&SemVer::parse(b).unwrap())
        };
        assert_eq!(cmp("v0.4.3", "0.4.2"), Ordering::Greater);
        assert_eq!(cmp("v0.5.0", "0.4.2"), Ordering::Greater);
        assert_eq!(cmp("v1.0.0", "0.9.9"), Ordering::Greater);
        // 10 > 9 numerically, not lexically.
        assert_eq!(cmp("v0.4.10", "0.4.9"), Ordering::Greater);
        assert_eq!(cmp("v0.4.2", "0.4.2"), Ordering::Equal);
        assert_eq!(cmp("0.4.2", "v0.4.2"), Ordering::Equal);
        assert_eq!(cmp("v0.4.2", "0.4.3"), Ordering::Less);
        // A release outranks its own pre-release.
        assert_eq!(cmp("v0.5.0", "v0.5.0-beta.1"), Ordering::Greater);
        assert_eq!(cmp("v0.5.0-beta.2", "v0.5.0-beta.1"), Ordering::Greater);
        assert_eq!(cmp("v0.5.0-beta.10", "v0.5.0-beta.9"), Ordering::Greater);
    }

    #[test]
    fn newer_detection() {
        assert!(is_newer("0.4.2", "v0.4.3"));
        assert!(is_newer("0.4.2", "v0.5.0"));
        assert!(is_newer("0.4.9", "v0.4.10"));
        assert!(!is_newer("0.4.2", "v0.4.2"));
        assert!(!is_newer("0.4.2", "0.4.2"));
        assert!(!is_newer("0.4.2", "v0.4.1"));
        assert!(!is_newer("0.4.2", "not-a-version"));
        // A pre-release of a newer version still counts as an update;
        // the same version's pre-release does not.
        assert!(is_newer("0.4.2", "v0.5.0-beta.1"));
        assert!(!is_newer("0.5.0", "v0.5.0-beta.1"));
    }

    fn fake_release_json() -> serde_json::Value {
        serde_json::json!({
            "tag_name": "v0.5.0",
            "html_url": "https://github.com/VertexShihab/VertexTV/releases/tag/v0.5.0",
            "assets": [
                { "name": "VertexTV_0.5.0_x64_en-US.msi", "size": 6000000, "browser_download_url": "https://github.com/VertexShihab/VertexTV/releases/download/v0.5.0/VertexTV_0.5.0_x64_en-US.msi" },
                { "name": "VertexTV_0.5.0_x64-setup.exe", "size": 4400000, "digest": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "browser_download_url": "https://github.com/VertexShihab/VertexTV/releases/download/v0.5.0/VertexTV_0.5.0_x64-setup.exe" },
                { "name": "VertexTV-Android-v0.5.0.apk", "size": 15000000, "digest": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "browser_download_url": "https://github.com/VertexShihab/VertexTV/releases/download/v0.5.0/VertexTV-Android-v0.5.0.apk" }
            ]
        })
    }

    #[test]
    fn release_parsing_reports_available_update() {
        let info = update_info_from_release("0.4.2", &fake_release_json()).expect("parse");
        assert_eq!(info.current, "0.4.2");
        assert_eq!(info.latest.as_deref(), Some("0.5.0"));
        assert!(info.available);
        assert_eq!(
            info.url.as_deref(),
            Some("https://github.com/VertexShihab/VertexTV/releases/tag/v0.5.0")
        );
        // The NSIS asset (not the MSI) is resolved, with size and
        // the bare hex digest.
        let asset = info.asset.expect("installer asset");
        assert_eq!(asset.name, "VertexTV_0.5.0_x64-setup.exe");
        assert_eq!(asset.size, 4_400_000);
        assert_eq!(
            asset.download_url,
            "https://github.com/VertexShihab/VertexTV/releases/download/v0.5.0/VertexTV_0.5.0_x64-setup.exe"
        );
        assert_eq!(asset.sha256.as_deref(), Some("a".repeat(64).as_str()));
    }

    #[test]
    fn release_without_setup_exe_has_no_asset() {
        let mut json = fake_release_json();
        json["assets"] = serde_json::json!([
            { "name": "VertexTV_0.5.0_x64_en-US.msi", "size": 6000000, "browser_download_url": "https://github.com/VertexShihab/VertexTV/releases/download/v0.5.0/VertexTV_0.5.0_x64_en-US.msi" }
        ]);
        let info = update_info_from_release("0.4.4", &json).expect("parse");
        assert!(info.available);
        assert_eq!(info.asset, None);
    }

    #[test]
    fn asset_with_foreign_url_or_bad_size_is_not_offered() {
        let mut json = fake_release_json();
        json["assets"][1]["browser_download_url"] =
            serde_json::json!("https://example.invalid/VertexTV_0.5.0_x64-setup.exe");
        assert_eq!(pick_update_asset(&json, "0.5.0", false), None);

        let mut json = fake_release_json();
        json["assets"][1]["size"] = serde_json::json!(0);
        assert_eq!(pick_update_asset(&json, "0.5.0", false), None);
    }

    #[test]
    fn digest_parsing() {
        let hex = "b".repeat(64);
        assert_eq!(
            parse_sha256_digest(Some(&format!("sha256:{hex}"))),
            Some(hex.clone())
        );
        // Uppercase hex normalises to lowercase.
        assert_eq!(
            parse_sha256_digest(Some(&format!("sha256:{}", hex.to_uppercase()))),
            Some(hex)
        );
        assert_eq!(parse_sha256_digest(None), None);
        assert_eq!(parse_sha256_digest(Some("sha256:xyz")), None);
        assert_eq!(parse_sha256_digest(Some(&"b".repeat(64))), None);
        assert_eq!(
            parse_sha256_digest(Some(&format!("md5:{}", "b".repeat(32)))),
            None
        );
    }

    #[test]
    fn validate_asset_rejects_tampering() {
        let good = UpdateAsset {
            name: "VertexTV_0.5.0_x64-setup.exe".to_string(),
            size: 4_400_000,
            download_url: "https://github.com/VertexShihab/VertexTV/releases/download/v0.5.0/VertexTV_0.5.0_x64-setup.exe".to_string(),
            sha256: Some("a".repeat(64)),
        };
        assert!(validate_asset(&good, "0.5.0").is_ok());
        // Wrong version for the name, foreign host, traversal-ish
        // name, zero/huge size, malformed digest: all refused.
        assert!(validate_asset(&good, "0.5.1").is_err());
        let mut bad = good.clone();
        bad.download_url = "https://example.invalid/VertexTV_0.5.0_x64-setup.exe".to_string();
        assert!(validate_asset(&bad, "0.5.0").is_err());
        let mut bad = good.clone();
        bad.name = "../VertexTV_0.5.0_x64-setup.exe".to_string();
        assert!(validate_asset(&bad, "0.5.0").is_err());
        // Size 0 = unknown (redirect-only path): allowed, the
        // download verifies Content-Length + the sanity cap.
        let mut unknown = good.clone();
        unknown.size = 0;
        unknown.sha256 = None;
        assert!(validate_asset(&unknown, "0.5.0").is_ok());
        let mut bad = good.clone();
        bad.size = MAX_INSTALLER_BYTES + 1;
        assert!(validate_asset(&bad, "0.5.0").is_err());
        let mut bad = good;
        bad.sha256 = Some("not-hex".to_string());
        assert!(validate_asset(&bad, "0.5.0").is_err());
    }

    #[test]
    fn redirect_tag_parsing_and_constructed_asset() {
        assert_eq!(
            tag_from_location("https://github.com/VertexShihab/VertexTV/releases/tag/v2.0.6")
                .as_deref(),
            Some("v2.0.6")
        );
        assert_eq!(tag_from_location("https://github.com/login"), None);
        assert_eq!(
            tag_from_location(
                "https://github.com/VertexShihab/VertexTV/releases/tag/not-a-version"
            ),
            None
        );
        // Rate-limited enrichment path: constructed asset, size
        // unknown, exact platform name + repo download URL.
        let info = update_info_for_tag("2.0.5", "v2.0.6").expect("info");
        assert!(info.available);
        assert_eq!(info.latest.as_deref(), Some("2.0.6"));
        let asset = info.asset.expect("constructed asset");
        assert_eq!(asset.size, 0);
        assert_eq!(asset.sha256, None);
        assert!(asset
            .download_url
            .starts_with("https://github.com/VertexShihab/VertexTV/releases/download/v2.0.6/"));
        assert!(asset.download_url.ends_with(&asset.name));
        assert!(validate_asset(&asset, "2.0.6").is_ok());
        // Up to date via redirect: not available, no API needed.
        assert!(!update_info_for_tag("2.0.6", "v2.0.6").unwrap().available);
    }

    #[test]
    fn verify_downloaded_gate() {
        let sha = "c".repeat(64);
        assert!(verify_downloaded(100, 100, &sha, Some(&sha)).is_ok());
        assert!(verify_downloaded(100, 100, &sha, None).is_ok());
        // Truncated and oversized both refuse.
        assert!(verify_downloaded(99, 100, &sha, None).is_err());
        assert!(verify_downloaded(101, 100, &sha, None).is_err());
        // Same size, wrong digest: refuse.
        assert!(verify_downloaded(100, 100, &"d".repeat(64), Some(&sha)).is_err());
    }

    #[test]
    fn release_parsing_reports_up_to_date() {
        let info = update_info_from_release("0.5.0", &fake_release_json()).expect("parse");
        assert_eq!(info.latest.as_deref(), Some("0.5.0"));
        assert!(!info.available);
        // A newer local build than the latest release is not an update.
        let info = update_info_from_release("0.6.0", &fake_release_json()).expect("parse");
        assert!(!info.available);
    }

    #[test]
    fn release_with_bad_or_missing_tag_is_rejected() {
        let mut json = fake_release_json();
        json["tag_name"] = serde_json::json!("not-a-version");
        assert_eq!(update_info_from_release("0.4.2", &json), None);
        let json = serde_json::json!({ "html_url": "https://github.com/x" });
        assert_eq!(update_info_from_release("0.4.2", &json), None);
    }

    #[test]
    fn release_without_github_url_falls_back_to_releases_page() {
        let mut json = fake_release_json();
        json["html_url"] = serde_json::json!("https://example.invalid/release");
        let info = update_info_from_release("0.4.2", &json).expect("parse");
        assert_eq!(info.url.as_deref(), Some(RELEASES_PAGE_URL));

        let mut json = fake_release_json();
        json.as_object_mut().unwrap().remove("html_url");
        let info = update_info_from_release("0.4.2", &json).expect("parse");
        assert_eq!(info.url.as_deref(), Some(RELEASES_PAGE_URL));
    }

    /* ---- installer download against a local fixture server ----
    Adapted from AniFam's round-27 tests (same one-shot loopback
    server shape), extended with size/SHA-256 verification. */

    use std::io::{Read as _, Write as _};
    use std::net::{TcpListener, TcpStream};

    /// One-shot HTTP server on loopback: accepts one connection,
    /// drains the request headers, then hands the socket to
    /// `handler` to write whatever response the test wants (slow
    /// drip, stall, truncation…).
    fn serve_once<F>(handler: F) -> String
    where
        F: FnOnce(&mut TcpStream) + Send + 'static,
    {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = listener.local_addr().expect("addr");
        std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buf = [0u8; 4096];
                let mut seen = Vec::new();
                loop {
                    match stream.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => {
                            seen.extend_from_slice(&buf[..n]);
                            if seen.windows(4).any(|w| w == b"\r\n\r\n") {
                                break;
                            }
                        }
                        Err(_) => break,
                    }
                }
                handler(&mut stream);
            }
        });
        format!("http://{addr}/VertexTV_9.9.9_x64-setup.exe")
    }

    fn test_client(read_timeout: Duration) -> reqwest::Client {
        reqwest::Client::builder()
            .no_proxy()
            .connect_timeout(Duration::from_secs(5))
            .read_timeout(read_timeout)
            // No total timeout, like the real download client.
            .build()
            .expect("client")
    }

    fn temp_dest(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("vertextv-update-test-{}-{tag}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        dir.join("VertexTV_9.9.9_x64-setup.exe")
    }

    fn part_leftovers(dest: &Path) -> Vec<PathBuf> {
        let dir = dest.parent().expect("parent");
        std::fs::read_dir(dir)
            .expect("read dir")
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.to_string_lossy().ends_with(".part"))
            .collect()
    }

    fn sha256_hex(bytes: &[u8]) -> String {
        hex::encode(Sha256::digest(bytes))
    }

    #[tokio::test]
    async fn download_success_verifies_renames_and_reports_progress() {
        let body = vec![7u8; 600_000];
        let sha = sha256_hex(&body);
        let url = serve_once(move |stream| {
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(head.as_bytes());
            for chunk in body.chunks(100_000) {
                let _ = stream.write_all(chunk);
                std::thread::sleep(Duration::from_millis(20));
            }
        });
        let dest = temp_dest("ok");
        let cancel = AtomicBool::new(false);
        let mut progress: Vec<(u64, u64)> = Vec::new();
        let out = download_asset_with_client(
            &test_client(Duration::from_secs(10)),
            &url,
            &dest,
            600_000,
            Some(&sha),
            &cancel,
            |done, total| progress.push((done, total)),
        )
        .await
        .expect("download");
        assert_eq!(out, (dest.clone(), 600_000));
        assert_eq!(std::fs::read(&dest).expect("file").len(), 600_000);
        assert!(part_leftovers(&dest).is_empty(), "no .part left behind");
        assert_eq!(progress.last(), Some(&(600_000, 600_000)));
        assert!(
            progress.len() >= 2,
            "progress reported in steps: {progress:?}"
        );
        // And the on-disk re-verification (install gate) passes.
        verify_file(&dest, 600_000, Some(&sha))
            .await
            .expect("verify_file");
    }

    #[tokio::test]
    async fn download_slow_drip_still_finishes() {
        // No total deadline: a drip slower than any plausible
        // total timeout for its size still completes as long as
        // bytes keep arriving inside the read-idle window.
        let body = vec![9u8; 60_000];
        let url = serve_once(move |stream| {
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(head.as_bytes());
            for chunk in body.chunks(10_000) {
                let _ = stream.write_all(chunk);
                std::thread::sleep(Duration::from_millis(150));
            }
        });
        let dest = temp_dest("drip");
        let cancel = AtomicBool::new(false);
        let mut progress: Vec<(u64, u64)> = Vec::new();
        download_asset_with_client(
            &test_client(Duration::from_secs(2)),
            &url,
            &dest,
            60_000,
            None,
            &cancel,
            |done, total| progress.push((done, total)),
        )
        .await
        .expect("slow drip download");
        assert_eq!(std::fs::read(&dest).expect("file").len(), 60_000);
        assert!(
            progress.len() >= 2,
            "progress moves during the drip: {progress:?}"
        );
    }

    #[tokio::test]
    async fn download_killed_midway_fails_promptly_and_leaves_nothing() {
        let url = serve_once(|stream| {
            // Advertises 600 KB, sends 10 KB, then the connection
            // dies (socket drop = network kill).
            let _ = stream.write_all(
                b"HTTP/1.1 200 OK\r\nContent-Length: 600000\r\nConnection: close\r\n\r\n",
            );
            let _ = stream.write_all(&vec![1u8; 10_000]);
        });
        let dest = temp_dest("killed");
        let cancel = AtomicBool::new(false);
        let started = Instant::now();
        let err = download_asset_with_client(
            &test_client(Duration::from_secs(10)),
            &url,
            &dest,
            600_000,
            None,
            &cancel,
            |_, _| {},
        )
        .await
        .expect_err("killed download must fail");
        assert!(matches!(err, DownloadError::Failed(_)), "{err:?}");
        assert!(
            started.elapsed() < Duration::from_secs(5),
            "kill is prompt, took {:?}",
            started.elapsed()
        );
        assert!(!dest.exists(), "no corrupt installer left behind");
        assert!(part_leftovers(&dest).is_empty(), "no .part left behind");
    }

    #[tokio::test]
    async fn download_stall_fails_within_read_timeout() {
        let url = serve_once(|stream| {
            let _ = stream.write_all(
                b"HTTP/1.1 200 OK\r\nContent-Length: 600000\r\nConnection: close\r\n\r\n",
            );
            let _ = stream.write_all(&vec![1u8; 1_000]);
            // Network dies silently: socket stays open, no bytes.
            std::thread::sleep(Duration::from_secs(10));
        });
        let dest = temp_dest("stall");
        let cancel = AtomicBool::new(false);
        let started = Instant::now();
        let err = download_asset_with_client(
            &test_client(Duration::from_millis(400)),
            &url,
            &dest,
            600_000,
            None,
            &cancel,
            |_, _| {},
        )
        .await
        .expect_err("stalled download must fail");
        assert!(matches!(err, DownloadError::Failed(_)), "{err:?}");
        assert!(
            started.elapsed() < Duration::from_secs(5),
            "stall bounded by read timeout, took {:?}",
            started.elapsed()
        );
        assert!(!dest.exists());
        assert!(part_leftovers(&dest).is_empty());
    }

    #[tokio::test]
    async fn download_cancel_stops_promptly_and_cleans_up() {
        let url = serve_once(|stream| {
            let _ = stream.write_all(
                b"HTTP/1.1 200 OK\r\nContent-Length: 6000000\r\nConnection: close\r\n\r\n",
            );
            for _ in 0..60 {
                if stream.write_all(&vec![2u8; 100_000]).is_err() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        });
        let dest = temp_dest("cancel");
        let cancel = Arc::new(AtomicBool::new(false));
        let flag = cancel.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(350)).await;
            flag.store(true, AtomicOrdering::Relaxed);
        });
        let started = Instant::now();
        let err = download_asset_with_client(
            &test_client(Duration::from_secs(30)),
            &url,
            &dest,
            6_000_000,
            None,
            &cancel,
            |_, _| {},
        )
        .await
        .expect_err("cancelled download must not succeed");
        assert_eq!(err, DownloadError::Cancelled);
        assert_eq!(err.to_string(), "cancelled");
        assert!(
            started.elapsed() < Duration::from_secs(3),
            "cancel is prompt, took {:?}",
            started.elapsed()
        );
        assert!(!dest.exists());
        assert!(part_leftovers(&dest).is_empty());
    }

    #[tokio::test]
    async fn download_corrupt_same_size_fails_sha_and_is_deleted() {
        // Right size, wrong bytes: only the digest catches this.
        let body = vec![5u8; 200_000];
        let wrong_sha = sha256_hex(&vec![6u8; 200_000]);
        let url = serve_once(move |stream| {
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(head.as_bytes());
            let _ = stream.write_all(&body);
        });
        let dest = temp_dest("corrupt");
        let cancel = AtomicBool::new(false);
        let err = download_asset_with_client(
            &test_client(Duration::from_secs(10)),
            &url,
            &dest,
            200_000,
            Some(&wrong_sha),
            &cancel,
            |_, _| {},
        )
        .await
        .expect_err("corrupt download must fail verification");
        assert!(matches!(err, DownloadError::Failed(_)), "{err:?}");
        assert!(!dest.exists(), "corrupt installer deleted, never ready");
        assert!(part_leftovers(&dest).is_empty());
    }

    #[tokio::test]
    async fn download_short_clean_eof_fails_size_check() {
        // Clean EOF but fewer bytes than the asset advertised
        // (content-length agrees with the short body, so only the
        // asset-size check catches it).
        let body = vec![3u8; 50_000];
        let url = serve_once(move |stream| {
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(head.as_bytes());
            let _ = stream.write_all(&body);
        });
        let dest = temp_dest("short");
        let cancel = AtomicBool::new(false);
        let err = download_asset_with_client(
            &test_client(Duration::from_secs(10)),
            &url,
            &dest,
            600_000,
            None,
            &cancel,
            |_, _| {},
        )
        .await
        .expect_err("short download must fail verification");
        assert!(matches!(err, DownloadError::Failed(_)), "{err:?}");
        assert!(!dest.exists());
        assert!(part_leftovers(&dest).is_empty());
    }

    #[tokio::test]
    async fn download_http_error_fails_and_leaves_no_installer() {
        let url = serve_once(|stream| {
            let _ = stream.write_all(
                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
        });
        let dest = temp_dest("http404");
        let cancel = AtomicBool::new(false);
        let err = download_asset_with_client(
            &test_client(Duration::from_secs(10)),
            &url,
            &dest,
            600_000,
            None,
            &cancel,
            |_, _| {},
        )
        .await
        .expect_err("404 must fail");
        assert!(matches!(err, DownloadError::Failed(_)), "{err:?}");
        assert!(!dest.exists());
        assert!(part_leftovers(&dest).is_empty());
    }

    #[tokio::test]
    async fn verify_file_refuses_tampered_installer() {
        let dest = temp_dest("tamper");
        let body = vec![8u8; 10_000];
        let sha = sha256_hex(&body);
        std::fs::write(&dest, &body).expect("write");
        verify_file(&dest, 10_000, Some(&sha))
            .await
            .expect("untampered verifies");
        // Same size, one byte flipped after download: refused.
        let mut tampered = body.clone();
        tampered[0] = 9;
        std::fs::write(&dest, &tampered).expect("write tampered");
        assert!(verify_file(&dest, 10_000, Some(&sha)).await.is_err());
        // Truncated after download: refused on size alone.
        std::fs::write(&dest, &body[..5_000]).expect("write truncated");
        assert!(verify_file(&dest, 10_000, None).await.is_err());
        // Missing file: refused.
        let _ = std::fs::remove_file(&dest);
        assert!(verify_file(&dest, 10_000, None).await.is_err());
    }

    /// The round-27 core property: while a slow download is in
    /// flight, other work on the same runtime keeps running — the
    /// download does not block the thread the way the old sync
    /// command blocked the window's main thread.
    #[tokio::test]
    async fn slow_download_does_not_block_other_tasks() {
        let body = vec![3u8; 600_000];
        let url = serve_once(move |stream| {
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(head.as_bytes());
            for chunk in body.chunks(100_000) {
                let _ = stream.write_all(chunk);
                std::thread::sleep(Duration::from_millis(200));
            }
        });
        let dest = temp_dest("nonblocking");
        let cancel = AtomicBool::new(false);
        let ticks = Arc::new(AtomicU64::new(0));
        let ticker = {
            let ticks = ticks.clone();
            tokio::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_millis(50)).await;
                    ticks.fetch_add(1, AtomicOrdering::Relaxed);
                }
            })
        };
        download_asset_with_client(
            &test_client(Duration::from_secs(10)),
            &url,
            &dest,
            600_000,
            None,
            &cancel,
            |_, _| {},
        )
        .await
        .expect("download");
        ticker.abort();
        assert!(
            ticks.load(AtomicOrdering::Relaxed) >= 10,
            "ticker kept running during the ~1.2 s download"
        );
    }
    #[test]
    fn apk_asset_picked_on_android_setup_on_windows() {
        let json = fake_release_json();
        let apk = pick_update_asset(&json, "0.5.0", true).expect("apk");
        assert_eq!(apk.name, "VertexTV-Android-v0.5.0.apk");
        assert!(validate_asset_for(&apk, "0.5.0", true).is_ok());
        assert!(validate_asset_for(&apk, "0.5.0", false).is_err());
        let exe = pick_update_asset(&json, "0.5.0", false).expect("setup");
        assert_eq!(exe.name, "VertexTV_0.5.0_x64-setup.exe");
        assert!(RELEASES_LATEST_URL.contains("/VertexShihab/VertexTV/"));
        assert!(!RELEASES_LATEST_URL.contains("VertexTV-Desktop"));
    }
}
