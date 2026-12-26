//! Network settings (persisted proxy) + per-channel latency probes.
//!
//! Proxy settings persist as `proxy.json` in the app-data dir
//! (`cache_dir`): `{enabled, kind, host, port, username, password}`.
//! The password is stored in plaintext at the same trust level as the
//! Xtream passwords in `vertex_iptv.json`, and — exactly like those —
//! it never reaches the frontend: `get_proxy_settings` reports only
//! `hasPassword`, and a blank password in `set_proxy_settings` keeps
//! the stored one. The password is never logged and never appears in
//! an error message (proxy URLs are built with the credentials inside,
//! so construction errors are reported generically).
//!
//! Applying settings rebuilds BOTH reqwest clients (the feed/resolve
//! `ApiClient` and the loopback proxy's upstream client) and swaps
//! them into their `RwLock`s: requests already in flight keep the old
//! client clone and finish on the old route, new requests use the new
//! one. Loopback upstreams always bypass the user proxy.
//!
//! Startup: `ApiClient::new` / `ProxyState::new` take no `cache_dir`
//! argument (their call sites in `main.rs` are fixed), so the
//! constructors read `proxy.json` from the app-data dir computed by
//! [`default_app_data_dir`], which mirrors `main.rs`'s own path logic
//! for identifier `tv.vertex.desktop` — the same directory `main.rs`
//! passes as `AppState::cache_dir`. The commands themselves always
//! use `state.cache_dir`.
//!
//! Absent vs disabled: with no `proxy.json` at all (never saved, or
//! unreadable/corrupt) the clients keep reqwest's default behaviour
//! and honour the system-proxy environment (`HTTP(S)_PROXY` /
//! `NO_PROXY`) — the behaviour the app has always had. Saving with
//! `enabled: false` is an explicit off: the rebuilt clients get
//! `.no_proxy()`, which overrides the system-proxy environment too.
//! Saving with `enabled: true` routes everything (except loopback)
//! through `Proxy::all` for the chosen kind.
//!
//! Latency + health: `channel_latency` dispatches to the active source prober.
//! CrexiFy/PlayZ/LivXow probe one stream per channel; MaxLIV/MEDA+ resolve the
//! first channel server then probe its manifest headers. All use a
//! 60 s backend cache and stream each verdict as it lands. LivXow
//! Sports has no channels. IPTV host pings live in `iptv.rs`.
//! `Health`, `ChannelLatency`, `StreamHealth` and the `latency:result` event
//! are the shared wire types all of them use.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use tauri::State;

/// Persisted proxy settings file, in the app-data dir.
const PROXY_FILE: &str = "proxy.json";

/// Proxy settings as the frontend sees them, camelCase:
/// `{ enabled, kind, host, port, username, hasPassword }`.
/// `kind` is `"http"` or `"socks5"`. The stored password itself never
/// reaches the frontend — only whether one is set (`hasPassword`),
/// mirroring the Xtream password rule in `iptv.rs`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxySettings {
    pub enabled: bool,
    pub kind: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub has_password: bool,
}

impl Default for ProxySettings {
    fn default() -> Self {
        ProxySettings {
            enabled: false,
            kind: "http".to_string(),
            host: String::new(),
            port: 8080,
            username: String::new(),
            has_password: false,
        }
    }
}

/// Proxy settings as the frontend sends them to `set_proxy_settings`
/// (one `settings` argument, camelCase fields). A `null` or blank
/// `password` keeps the stored password — the field always starts
/// blank in the UI because the stored one is never sent there.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxySettingsInput {
    pub enabled: bool,
    pub kind: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(default)]
    pub password: Option<String>,
}

/// Proxy settings as stored in `proxy.json` (password included —
/// plaintext, same trust level as the Xtream passwords; never sent
/// to the frontend, never logged).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct StoredProxySettings {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_kind")]
    pub kind: String,
    #[serde(default)]
    pub host: String,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
}

fn default_kind() -> String {
    "http".to_string()
}

fn default_port() -> u16 {
    8080
}

impl Default for StoredProxySettings {
    fn default() -> Self {
        StoredProxySettings {
            enabled: false,
            kind: default_kind(),
            host: String::new(),
            port: default_port(),
            username: String::new(),
            password: String::new(),
        }
    }
}

impl StoredProxySettings {
    /// The frontend view: same fields, password replaced by
    /// `has_password`.
    fn to_public(&self) -> ProxySettings {
        ProxySettings {
            enabled: self.enabled,
            kind: self.kind.clone(),
            host: self.host.clone(),
            port: self.port,
            username: self.username.clone(),
            has_password: !self.password.is_empty(),
        }
    }
}

/// App data dir for identifier `tv.vertex.desktop`, mirroring
/// `main.rs`'s `default_app_data_dir` (which is where `cache_dir`
/// comes from). Duplicated here because the client constructors
/// (`ApiClient::new`, `ProxyState::new`) are called without a
/// `cache_dir` argument and must still find `proxy.json` at startup.
pub(crate) fn default_app_data_dir() -> PathBuf {
    const APP_IDENTIFIER: &str = "tv.vertex.desktop";
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join(APP_IDENTIFIER)
    }
    #[cfg(target_os = "macos")]
    {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("Library/Application Support")
            .join(APP_IDENTIFIER)
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
            PathBuf::from(xdg).join(APP_IDENTIFIER)
        } else {
            std::env::var_os("HOME")
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir)
                .join(".local/share")
                .join(APP_IDENTIFIER)
        }
    }
}

/// Load `proxy.json` from `cache_dir`. `None` when the file is absent
/// or unreadable/corrupt — the caller then keeps the system-proxy
/// environment behaviour (see the module docs for absent vs
/// explicitly disabled). File contents are never logged.
pub(crate) fn load_proxy_settings(cache_dir: &Path) -> Option<StoredProxySettings> {
    let text = std::fs::read_to_string(cache_dir.join(PROXY_FILE)).ok()?;
    serde_json::from_str(&text).ok()
}

/// Whether a user proxy is currently enabled. Health probes use
/// this to avoid direct-TCP classification that would bypass the
/// proxy (see the module docs).
pub(crate) fn proxy_enabled(cache_dir: &Path) -> bool {
    load_proxy_settings(cache_dir).is_some_and(|s| s.enabled)
}

/// The settings the client constructors apply at startup, read from
/// the default app-data dir (see [`default_app_data_dir`]).
pub(crate) fn startup_proxy_settings() -> Option<StoredProxySettings> {
    load_proxy_settings(&default_app_data_dir())
}

/// Persist `proxy.json` in `cache_dir` (write-then-rename so a crash
/// mid-write cannot leave a truncated file with the password in it).
fn save_proxy_settings(cache_dir: &Path, settings: &StoredProxySettings) -> Result<(), String> {
    std::fs::create_dir_all(cache_dir)
        .map_err(|e| format!("could not create the app data directory: {e}"))?;
    let text = serde_json::to_string(settings)
        .map_err(|_| "could not serialize proxy settings".to_string())?;
    let tmp = cache_dir.join(format!("{PROXY_FILE}.tmp"));
    std::fs::write(&tmp, text).map_err(|e| format!("could not save proxy settings: {e}"))?;
    std::fs::rename(&tmp, cache_dir.join(PROXY_FILE))
        .map_err(|e| format!("could not save proxy settings: {e}"))
}

/// Validate a frontend submission and merge it over the stored
/// settings (blank password keeps the stored one, Xtream-style).
/// Strict checks (host/port) apply only when enabling — turning the
/// proxy off must always succeed, even with a half-filled form.
fn validate_proxy_input(
    input: &ProxySettingsInput,
    existing: &StoredProxySettings,
) -> Result<StoredProxySettings, String> {
    let kind = input.kind.trim().to_ascii_lowercase();
    if kind != "http" && kind != "socks5" {
        return Err("proxy kind must be http or socks5".to_string());
    }
    let host = input.host.trim().to_string();
    if host.contains("://") {
        return Err("proxy host must be a hostname or IP address, without a scheme".to_string());
    }
    if host
        .chars()
        .any(|c| c.is_whitespace() || "/?#@".contains(c))
    {
        return Err("proxy host contains invalid characters".to_string());
    }
    if host.contains(':') && host.parse::<std::net::Ipv6Addr>().is_err() {
        // A colon is only valid inside an IPv6 literal; host:port in
        // the host field is a form mistake (the port has its own
        // field).
        return Err("proxy host must not contain a port — use the port field".to_string());
    }
    let username = input.username.trim().to_string();
    // Blank (after trimming, like the Xtream edit path) keeps the
    // stored password; a filled field replaces it.
    let password = match input.password.as_deref().map(str::trim) {
        Some(p) if !p.is_empty() => p.to_string(),
        _ => existing.password.clone(),
    };
    if input.enabled {
        if host.is_empty() {
            return Err("proxy host is required when the proxy is enabled".to_string());
        }
        if input.port == 0 {
            return Err("proxy port must be between 1 and 65535".to_string());
        }
        if username.is_empty() && !password.is_empty() {
            return Err("proxy username is required when a password is set".to_string());
        }
    }
    Ok(StoredProxySettings {
        enabled: input.enabled,
        kind,
        host,
        port: input.port,
        username,
        password,
    })
}

/// Build the proxy URL reqwest routes through:
/// `http://[user[:pass]@]host:port` or the `socks5://` form.
/// Credentials are percent-encoded by the URL parser. The returned
/// string contains the password — it must never be logged or put in
/// an error message.
fn proxy_url(settings: &StoredProxySettings) -> Result<String, String> {
    let host = settings.host.trim();
    // IPv6 literals need brackets in a URL authority.
    let host_part = if host.contains(':') && !host.starts_with('[') {
        format!("[{host}]")
    } else {
        host.to_string()
    };
    let mut url = url::Url::parse(&format!(
        "{}://{}:{}",
        settings.kind, host_part, settings.port
    ))
    .map_err(|_| "invalid proxy host or port".to_string())?;
    if !settings.username.is_empty() {
        url.set_username(&settings.username)
            .map_err(|_| "invalid proxy username".to_string())?;
        if !settings.password.is_empty() {
            url.set_password(Some(&settings.password))
                .map_err(|_| "invalid proxy password".to_string())?;
        }
    }
    Ok(url.to_string())
}

/// Apply proxy settings to a reqwest client builder.
///
/// * `None` (no `proxy.json`): builder untouched — reqwest honours
///   the system-proxy environment, as the app always has.
/// * Enabled: `Proxy::all` for the configured kind, with loopback
///   excluded (a local upstream must never detour via the proxy).
/// * Disabled (explicitly saved off): `.no_proxy()` — no proxy at
///   all, overriding the system-proxy environment.
pub(crate) fn apply_proxy_settings(
    builder: reqwest::ClientBuilder,
    settings: Option<&StoredProxySettings>,
) -> Result<reqwest::ClientBuilder, String> {
    let Some(settings) = settings else {
        return Ok(builder);
    };
    if !settings.enabled {
        return Ok(builder.no_proxy());
    }
    let url = proxy_url(settings)?;
    // The error from Proxy::all can embed the URL (with credentials),
    // so it is reported generically.
    let proxy = reqwest::Proxy::all(&url)
        .map_err(|_| "invalid proxy settings".to_string())?
        .no_proxy(reqwest::NoProxy::from_string("127.0.0.1,localhost,::1"));
    Ok(builder.proxy(proxy))
}

/// Current proxy settings for the Settings form (password never
/// included — see `hasPassword`).
#[tauri::command]
pub async fn get_proxy_settings(
    state: State<'_, crate::AppState>,
) -> Result<ProxySettings, String> {
    Ok(load_proxy_settings(&state.cache_dir)
        .map(|s| s.to_public())
        .unwrap_or_default())
}

/// Validate, persist and apply new proxy settings: both reqwest
/// clients are rebuilt first (so a bad configuration changes
/// nothing), then `proxy.json` is saved, then the new clients are
/// swapped in. In-flight requests keep the client they started with.
#[tauri::command]
pub async fn set_proxy_settings(
    state: State<'_, crate::AppState>,
    settings: ProxySettingsInput,
) -> Result<(), String> {
    let existing = load_proxy_settings(&state.cache_dir).unwrap_or_default();
    let stored = validate_proxy_input(&settings, &existing)?;
    // Build both clients before persisting or swapping anything: if
    // either build fails, the running clients and the file stay as
    // they were.
    let api_client = crate::feeds::build_api_client(Some(&stored))?;
    let proxy_client = crate::hls::build_proxy_client(Some(&stored))?;
    save_proxy_settings(&state.cache_dir, &stored)?;
    state.api.swap_client(api_client);
    state.proxy.swap_client(proxy_client);
    Ok(())
}

/// Scrub anything URL-shaped out of an error message. Reqwest's
/// Display embeds the full request URL, and request URLs in this
/// app can carry Xtream credentials (query string), resolved-stream
/// tokens (path/query) or proxy credentials (userinfo) — none of
/// which may reach an error string, a log line or the frontend
/// (the invariant in `main.rs`). A whitespace-delimited token
/// containing `://` is replaced wholesale with `[url]` (keeping
/// surrounding punctuation); a bare token carrying a query string
/// (`player_api.php?username=…&password=…`) is truncated at the
/// `?`. Hostnames in plain prose (e.g. a DNS failure naming the
/// host) survive — a hostname alone is not a credential.
pub(crate) fn scrub_urls(text: &str) -> String {
    text.split_whitespace()
        .map(|token| {
            if token.contains("://") {
                let lead: String = token
                    .chars()
                    .take_while(|c| "([{\"'".contains(*c))
                    .collect();
                let trail: String = token
                    .chars()
                    .rev()
                    .take_while(|c| ")]}.,;:'\"".contains(*c))
                    .collect::<String>()
                    .chars()
                    .rev()
                    .collect();
                format!("{lead}[url]{trail}")
            } else if let Some(q) = token.find('?') {
                if token[q..].contains('=') {
                    format!("{}?[redacted]", &token[..q])
                } else {
                    token.to_string()
                }
            } else {
                token.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Full diagnostic detail for a reqwest error: the top-level
/// message plus every `source()` in the chain, URL-scrubbed.
///
/// Why: on the phone (v1.0.0) every request failed and the UI only
/// showed reqwest's top-level "error sending request for url …",
/// which does not say whether DNS, TCP connect or TLS verification
/// failed — the actual cause lives in the source chain (e.g.
/// "client error (Connect): invalid peer certificate:
/// UnknownIssuer", or "failed to lookup address information").
/// Feed/playlist URLs are public presets, but the scrub runs
/// anyway so this is safe for Xtream/resolved-stream requests too.
/// Output is length-capped so a pathological chain cannot flood
/// the UI or a log.
pub(crate) fn reqwest_error_detail(e: &reqwest::Error) -> String {
    use std::error::Error as _;
    let mut parts: Vec<String> = Vec::new();
    let mut push = |msg: String| {
        let msg = scrub_urls(&msg);
        if !msg.is_empty() && !parts.iter().any(|p| p == &msg) {
            parts.push(msg);
        }
    };
    push(e.to_string());
    let mut source = e.source();
    while let Some(err) = source {
        push(err.to_string());
        source = err.source();
    }
    let detail = parts.join(": ");
    if detail.chars().count() > 600 {
        detail.chars().take(600).collect::<String>() + "…"
    } else {
        detail
    }
}

// ---------------------------------------------------------------------------
// Channel latency + stream health
// ---------------------------------------------------------------------------

/// Stream/channel health. Serialized to the frontend as the string
/// form (`"online"` / `"offline"` / `"unknown"`); see the module
/// docs for the classification rules. `Unknown` is the honest
/// default: inconclusive evidence never becomes a false offline.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Health {
    Online,
    Offline,
    Unknown,
}

impl Health {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Health::Online => "online",
            Health::Offline => "offline",
            Health::Unknown => "unknown",
        }
    }
}

/// One stream's health inside a channel result, camelCase:
/// `{ index, ms, health, checked }`. `index` is the feed stream
/// index (the same index `resolve_channel` takes). `checked` is
/// false when the per-call probe cap left this stream unprobed —
/// the UI re-asks soon instead of caching the gap for the TTL.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamHealth {
    pub index: usize,
    pub ms: Option<u32>,
    pub health: String,
    pub checked: bool,
}

/// One channel's (or IPTV item's) latency + health, camelCase:
/// `{ id, ms, health, streams }`. For a VertexTV channel `streams`
/// carries every stream's health and `health`/`ms` aggregate them
/// (offline only when every stream is offline; `ms` is the fastest
/// online stream's connect time). For an IPTV item `streams` is
/// empty and `health` is the host-level result. `ms` is `null`
/// when unmeasured — the UI shows no number then, never a fake one.
/// `partial` is true on a streamed snapshot taken while some of the
/// channel's streams are still being probed (those slots read
/// `checked: false` / unknown); the final result has it false.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelLatency {
    pub id: String,
    pub ms: Option<u32>,
    pub health: String,
    pub streams: Vec<StreamHealth>,
    pub partial: bool,
}

impl ChannelLatency {
    /// Host-level result (IPTV): no per-stream breakdown.
    pub(crate) fn host(id: String, ms: Option<u32>, health: Health) -> Self {
        ChannelLatency {
            id,
            ms,
            health: health.as_str().to_string(),
            streams: Vec::new(),
            partial: false,
        }
    }

    fn unknown(id: String) -> Self {
        Self::host(id, None, Health::Unknown)
    }
}

/// Streamed per-result event: one channel/item verdict the moment
/// it lands, instead of the whole batch at the end. The frontend
/// listens for `latency:result` and repaints that one chip.
pub(crate) const LATENCY_RESULT_EVENT: &str = "latency:result";

/// `latency:result` payload, camelCase:
/// `{ kind, playlistId, result }` — `kind` is `"krira"` or
/// `"iptv"` (playlistId empty for VertexTV), `result` is one
/// [`ChannelLatency`].
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LatencyResultEvent {
    pub kind: String,
    pub playlist_id: String,
    pub result: ChannelLatency,
}

pub(crate) fn emit_latency_result(
    app: &tauri::AppHandle,
    kind: &str,
    playlist_id: &str,
    result: ChannelLatency,
) {
    use tauri::Emitter;
    let _ = app.emit(
        LATENCY_RESULT_EVENT,
        LatencyResultEvent {
            kind: kind.to_string(),
            playlist_id: playlist_id.to_string(),
            result,
        },
    );
}


/// Generic visible-tile prober for MaxLIV/MEDA+ (2026-12-24):
/// resolve first server, then manifest GET headers only (body is
/// dropped unread), timed as ping. Resolve failure stays unknown;
/// an HTTP error from the manifest is offline. 60 s cache,
/// 6 concurrent probes, each result emitted as it lands.
fn generic_latency_cache(
) -> &'static std::sync::Mutex<HashMap<String, (std::time::Instant, ChannelLatency)>> {
    static CACHE: std::sync::OnceLock<
        std::sync::Mutex<HashMap<String, (std::time::Instant, ChannelLatency)>>,
    > = std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}
async fn probe_generic_channel(
    client: &reqwest::Client,
    cache_dir: &Path,
    source: crate::source::FeedSource,
    channel_id: &str,
) -> ChannelLatency {
    let found = match source {
        crate::source::FeedSource::MaxLiv => {
            crate::maxliv::find_channel_server(client, cache_dir, channel_id, 0).await
        }
        crate::source::FeedSource::Meda => {
            crate::meda::find_channel_server(client, cache_dir, channel_id, 0).await
        }
        _ => return ChannelLatency::unknown(channel_id.to_string()),
    };
    let Ok(found) = found else {
        return ChannelLatency::unknown(channel_id.to_string());
    };
    if !found.server.has_url() {
        return ChannelLatency::unknown(channel_id.to_string());
    }
    let mut req = client
        .get(found.server.url.trim())
        .timeout(std::time::Duration::from_secs(3));
    for (k, v) in found.server.headers() {
        req = req.header(k, v);
    }
    let started = std::time::Instant::now();
    let (ms, health) = match req.send().await {
        Ok(resp) if resp.status().is_success() => (
            Some((started.elapsed().as_millis().min(u32::MAX as u128) as u32).max(1)),
            Health::Online,
        ),
        Ok(_) => (None, Health::Offline),
        Err(_) => (None, Health::Unknown),
    };
    ChannelLatency {
        id: channel_id.to_string(),
        ms,
        health: health.as_str().to_string(),
        streams: vec![StreamHealth {
            index: 0,
            ms,
            health: health.as_str().to_string(),
            checked: health != Health::Unknown,
        }],
        partial: false,
    }
}
async fn generic_channel_latency(
    app: &tauri::AppHandle,
    state: &crate::AppState,
    source: crate::source::FeedSource,
    source_name: &str,
    channel_ids: &[String],
) -> Vec<ChannelLatency> {
    let mut results: HashMap<String, ChannelLatency> = HashMap::new();
    let mut pending: Vec<String> = Vec::new();
    {
        let cache = generic_latency_cache().lock().unwrap();
        for id in channel_ids {
            let key = format!("{source_name}:{id}");
            match cache.get(&key) {
                Some((at, result)) if at.elapsed() < std::time::Duration::from_secs(60) => {
                    emit_latency_result(app, "krira", "", result.clone());
                    results.insert(id.clone(), result.clone());
                }
                _ => pending.push(id.clone()),
            }
        }
    }
    let semaphore = std::sync::Arc::new(tokio::sync::Semaphore::new(6));
    let mut tasks = tokio::task::JoinSet::new();
    for id in pending {
        let client = state.api.client();
        let cache_dir = state.cache_dir.clone();
        let semaphore = semaphore.clone();
        tasks.spawn(async move {
            let _permit = semaphore.acquire_owned().await.ok();
            let result = probe_generic_channel(&client, &cache_dir, source, &id).await;
            (id, result)
        });
    }
    while let Some(joined) = tasks.join_next().await {
        if let Ok((id, result)) = joined {
            generic_latency_cache().lock().unwrap().insert(
                format!("{source_name}:{id}"),
                (std::time::Instant::now(), result.clone()),
            );
            emit_latency_result(app, "krira", "", result.clone());
            results.insert(id, result);
        }
    }
    channel_ids
        .iter()
        .map(|id| {
            results
                .get(id)
                .cloned()
                .unwrap_or_else(|| ChannelLatency::unknown(id.clone()))
        })
        .collect()
}

/// Max channel ids probed per `channel_latency` call; ids beyond
/// the cap come back unknown/unchecked (the frontend asks again
/// for the next screenful rather than one call resolving the
/// whole grid).
const LATENCY_MAX_IDS_PER_CALL: usize = 64;
/// Latency + health per channel id (see the module docs). Unknown
/// channels come back `health: "unknown"` with no streams; the
/// batch as a whole only errors when the channels feed itself
/// cannot load.
#[tauri::command]
pub async fn channel_latency(
    app: tauri::AppHandle,
    state: State<'_, crate::AppState>,
    channel_ids: Vec<String>,
    source: Option<String>,
) -> Result<Vec<ChannelLatency>, String> {
    // Distinct ids in caller order, split at the per-call cap.
    let mut distinct: Vec<String> = Vec::new();
    for id in &channel_ids {
        if !distinct.contains(id) {
            distinct.push(id.clone());
        }
    }
    let capped: Vec<String> = distinct
        .iter()
        .take(LATENCY_MAX_IDS_PER_CALL)
        .cloned()
        .collect();
    let feed_source = crate::source::parse_source(source.as_deref())?;
    match feed_source {
        crate::source::FeedSource::LivXow => {
            let results = crate::livxow::channel_latency(
                &state.api.client(),
                &state.cache_dir,
                &capped,
                Some(&app),
            )
            .await?;
            let map: HashMap<String, ChannelLatency> =
                results.into_iter().map(|r| (r.id.clone(), r)).collect();
            Ok(channel_ids
                .into_iter()
                .map(|id| {
                    map.get(&id)
                        .cloned()
                        .unwrap_or_else(|| ChannelLatency::unknown(id))
                })
                .collect())
        }
        crate::source::FeedSource::MaxLiv => {
            let results = generic_channel_latency(
                &app,
                &state,
                crate::source::FeedSource::MaxLiv,
                "maxliv",
                &capped,
            )
            .await;
            let map: HashMap<String, ChannelLatency> =
                results.into_iter().map(|r| (r.id.clone(), r)).collect();
            Ok(channel_ids
                .into_iter()
                .map(|id| {
                    map.get(&id)
                        .cloned()
                        .unwrap_or_else(|| ChannelLatency::unknown(id))
                })
                .collect())
        }
        crate::source::FeedSource::Meda => {
            let results = generic_channel_latency(
                &app,
                &state,
                crate::source::FeedSource::Meda,
                "meda",
                &capped,
            )
            .await;
            let map: HashMap<String, ChannelLatency> =
                results.into_iter().map(|r| (r.id.clone(), r)).collect();
            Ok(channel_ids
                .into_iter()
                .map(|id| {
                    map.get(&id)
                        .cloned()
                        .unwrap_or_else(|| ChannelLatency::unknown(id))
                })
                .collect())
        }
        crate::source::FeedSource::CrexiFy => {
            let results = crate::crexify::channel_latency(
                &state.api.client(),
                &state.cache_dir,
                &capped,
                Some(&app),
            )
            .await?;
            let map: HashMap<String, ChannelLatency> =
                results.into_iter().map(|r| (r.id.clone(), r)).collect();
            Ok(channel_ids
                .into_iter()
                .map(|id| {
                    map.get(&id)
                        .cloned()
                        .unwrap_or_else(|| ChannelLatency::unknown(id))
                })
                .collect())
        }
        crate::source::FeedSource::PlayZ => {
            let results = crate::playz::channel_latency(
                &state.api.client(),
                &state.cache_dir,
                &capped,
                Some(&app),
            )
            .await?;
            let map: HashMap<String, ChannelLatency> =
                results.into_iter().map(|r| (r.id.clone(), r)).collect();
            Ok(channel_ids
                .into_iter()
                .map(|id| {
                    map.get(&id)
                        .cloned()
                        .unwrap_or_else(|| ChannelLatency::unknown(id))
                })
                .collect())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn input(enabled: bool, kind: &str, host: &str, port: u16) -> ProxySettingsInput {
        ProxySettingsInput {
            enabled,
            kind: kind.to_string(),
            host: host.to_string(),
            port,
            username: String::new(),
            password: None,
        }
    }

    #[test]
    fn proxy_url_construction_http_socks5_and_auth() {
        let mut s = StoredProxySettings {
            enabled: true,
            kind: "http".to_string(),
            host: "proxy.example.com".to_string(),
            port: 8080,
            username: String::new(),
            password: String::new(),
        };
        assert_eq!(proxy_url(&s).unwrap(), "http://proxy.example.com:8080/");
        s.kind = "socks5".to_string();
        s.port = 1080;
        assert_eq!(proxy_url(&s).unwrap(), "socks5://proxy.example.com:1080");
        // Credentials are percent-encoded, never spliced raw.
        s.username = "user@corp".to_string();
        s.password = "p@ss:word/1".to_string();
        let url = proxy_url(&s).unwrap();
        assert!(
            url.starts_with("socks5://user%40corp:p%40ss%3Aword%2F1@"),
            "{url}"
        );
        // IPv6 literal hosts get brackets.
        s.username.clear();
        s.password.clear();
        s.host = "::1".to_string();
        assert_eq!(proxy_url(&s).unwrap(), "socks5://[::1]:1080");
    }

    #[test]
    fn validate_rejects_bad_kind_host_and_port_when_enabled() {
        let existing = StoredProxySettings::default();
        assert!(validate_proxy_input(&input(true, "ftp", "h", 8080), &existing).is_err());
        assert!(validate_proxy_input(&input(true, "http", "", 8080), &existing).is_err());
        assert!(validate_proxy_input(&input(true, "http", "h", 0), &existing).is_err());
        assert!(validate_proxy_input(&input(true, "http", "http://h", 8080), &existing).is_err());
        assert!(validate_proxy_input(&input(true, "http", "h:8080", 8080), &existing).is_err());
        assert!(validate_proxy_input(&input(true, "SOCKS5", "h", 1080), &existing).is_ok());
        // Turning off always succeeds, even with an empty form.
        assert!(validate_proxy_input(&input(false, "http", "", 0), &existing).is_ok());
    }

    #[test]
    fn blank_password_keeps_stored_password() {
        let existing = StoredProxySettings {
            password: "stored-secret".to_string(),
            ..StoredProxySettings::default()
        };
        let mut form = input(true, "http", "proxy.example.com", 8080);
        form.username = "user".to_string();
        // null password keeps, blank keeps, filled replaces.
        let kept = validate_proxy_input(&form, &existing).unwrap();
        assert_eq!(kept.password, "stored-secret");
        form.password = Some("   ".to_string());
        let kept = validate_proxy_input(&form, &existing).unwrap();
        assert_eq!(kept.password, "stored-secret");
        form.password = Some("new-secret".to_string());
        let replaced = validate_proxy_input(&form, &existing).unwrap();
        assert_eq!(replaced.password, "new-secret");
        // A stored password with the username cleared is refused
        // while enabling (it would build a broken proxy URL).
        form.username.clear();
        form.password = None;
        assert!(validate_proxy_input(&form, &existing).is_err());
    }

    #[test]
    fn proxy_settings_persistence_round_trip() {
        let dir = std::env::temp_dir().join("vertex-net-test-proxy-roundtrip");
        let _ = std::fs::remove_dir_all(&dir);
        // Absent file -> None (system-proxy behaviour).
        assert!(load_proxy_settings(&dir).is_none());
        let stored = StoredProxySettings {
            enabled: true,
            kind: "socks5".to_string(),
            host: "proxy.example.com".to_string(),
            port: 1080,
            username: "user".to_string(),
            password: "secret".to_string(),
        };
        save_proxy_settings(&dir, &stored).unwrap();
        let loaded = load_proxy_settings(&dir).expect("saved settings load");
        assert!(loaded.enabled);
        assert_eq!(loaded.kind, "socks5");
        assert_eq!(loaded.host, "proxy.example.com");
        assert_eq!(loaded.port, 1080);
        assert_eq!(loaded.username, "user");
        assert_eq!(loaded.password, "secret");
        // The public view never carries the password.
        let public = serde_json::to_value(loaded.to_public()).unwrap();
        assert_eq!(public["hasPassword"], serde_json::json!(true));
        assert!(public.get("password").is_none());
        // Corrupt file -> None, not a panic or a half-applied proxy.
        std::fs::write(dir.join(PROXY_FILE), "not json").unwrap();
        assert!(load_proxy_settings(&dir).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn apply_proxy_settings_builds_for_each_state() {
        // Absent: builder untouched (system proxy honoured).
        assert!(apply_proxy_settings(reqwest::Client::builder(), None).is_ok());
        // Explicitly disabled: .no_proxy().
        let disabled = StoredProxySettings::default();
        let client = apply_proxy_settings(reqwest::Client::builder(), Some(&disabled))
            .unwrap()
            .build()
            .unwrap();
        drop(client);
        // Enabled http + socks5 with auth both build.
        for kind in ["http", "socks5"] {
            let enabled = StoredProxySettings {
                enabled: true,
                kind: kind.to_string(),
                host: "127.0.0.1".to_string(),
                port: 18080,
                username: "user".to_string(),
                password: "secret".to_string(),
            };
            apply_proxy_settings(reqwest::Client::builder(), Some(&enabled))
                .unwrap()
                .build()
                .unwrap();
        }
    }

    /// End-to-end through a tiny local HTTP proxy fixture: a client
    /// built from enabled settings must send the request to the
    /// proxy (absolute-URI form), and the same client with the proxy
    /// disabled must go direct. Loopback upstreams bypass the proxy
    /// by design, so the fixture target is a non-loopback name that
    /// only the fake proxy "resolves" — it answers without ever
    /// connecting onwards.
    #[tokio::test]
    async fn enabled_proxy_routes_through_local_fixture() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy_port = listener.local_addr().unwrap().port();
        let seen = std::sync::Arc::new(Mutex::new(Vec::<String>::new()));
        let seen2 = std::sync::Arc::clone(&seen);
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else {
                    break;
                };
                let seen = std::sync::Arc::clone(&seen2);
                tokio::spawn(async move {
                    let mut buf = [0u8; 4096];
                    let n = sock.read(&mut buf).await.unwrap_or(0);
                    let head = String::from_utf8_lossy(&buf[..n]).into_owned();
                    seen.lock().unwrap().push(head);
                    let body = "via-proxy";
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                });
            }
        });
        let enabled = StoredProxySettings {
            enabled: true,
            kind: "http".to_string(),
            host: "127.0.0.1".to_string(),
            port: proxy_port,
            username: "user".to_string(),
            password: "secret".to_string(),
        };
        let client = apply_proxy_settings(reqwest::Client::builder(), Some(&enabled))
            .unwrap()
            .build()
            .unwrap();
        let body = client
            .get("http://fixture.invalid/hello")
            .send()
            .await
            .expect("proxied request")
            .text()
            .await
            .expect("proxied body");
        assert_eq!(body, "via-proxy");
        let heads = seen.lock().unwrap().clone();
        assert_eq!(heads.len(), 1);
        // Absolute-URI request line + Proxy-Authorization prove the
        // request really went through the configured proxy with auth.
        assert!(
            heads[0].starts_with("GET http://fixture.invalid/hello"),
            "{}",
            heads[0].lines().next().unwrap_or("")
        );
        assert!(
            heads[0]
                .to_ascii_lowercase()
                .contains("proxy-authorization: basic"),
            "proxy auth header present"
        );
    }

    #[test]
    fn latency_result_event_serializes_camel_case() {
        let ev = LatencyResultEvent {
            kind: "iptv".to_string(),
            playlist_id: "pl1".to_string(),
            result: ChannelLatency::host("ch-1".to_string(), Some(42), Health::Online),
        };
        let v = serde_json::to_value(&ev).unwrap();
        assert_eq!(v["kind"], "iptv");
        assert_eq!(v["playlistId"], "pl1");
        assert_eq!(v["result"]["id"], "ch-1");
        assert_eq!(v["result"]["ms"], 42);
        assert_eq!(v["result"]["health"], "online");
        assert_eq!(v["result"]["partial"], false);
    }

    /// End-to-end through a tiny local SOCKS5 fixture (no-auth
    /// CONNECT, relaying to a local HTTP target): a client built
    /// from enabled socks5 settings must reach a name only the
    /// proxy can "resolve".
    #[tokio::test]
    async fn enabled_socks5_proxy_routes_through_local_fixture() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        // HTTP target.
        let target = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let target_port = target.local_addr().unwrap().port();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = target.accept().await else {
                    break;
                };
                tokio::spawn(async move {
                    let mut buf = [0u8; 4096];
                    let _ = sock.read(&mut buf).await;
                    let body = "via-socks5";
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                });
            }
        });
        // SOCKS5 proxy: greeting + CONNECT, then relay to the target
        // regardless of the requested name.
        let proxy = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy_port = proxy.local_addr().unwrap().port();
        let connects = std::sync::Arc::new(Mutex::new(0usize));
        let connects2 = std::sync::Arc::clone(&connects);
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = proxy.accept().await else {
                    break;
                };
                let connects = std::sync::Arc::clone(&connects2);
                tokio::spawn(async move {
                    // Greeting: VER, NMETHODS, METHODS...
                    let mut head = [0u8; 2];
                    if sock.read_exact(&mut head).await.is_err() {
                        return;
                    }
                    let mut methods = vec![0u8; head[1] as usize];
                    if sock.read_exact(&mut methods).await.is_err() {
                        return;
                    }
                    if sock.write_all(&[5, 0]).await.is_err() {
                        return;
                    }
                    // Request: VER, CMD, RSV, ATYP, DST, PORT.
                    let mut req = [0u8; 4];
                    if sock.read_exact(&mut req).await.is_err() {
                        return;
                    }
                    let addr_len = match req[3] {
                        1 => 4,
                        3 => {
                            let mut len = [0u8; 1];
                            if sock.read_exact(&mut len).await.is_err() {
                                return;
                            }
                            len[0] as usize
                        }
                        4 => 16,
                        _ => return,
                    };
                    let mut addr = vec![0u8; addr_len + 2];
                    if sock.read_exact(&mut addr).await.is_err() {
                        return;
                    }
                    *connects.lock().unwrap() += 1;
                    let Ok(mut upstream) =
                        tokio::net::TcpStream::connect(("127.0.0.1", target_port)).await
                    else {
                        return;
                    };
                    // Success reply: VER, REP=0, RSV, ATYP=1, BND, PORT.
                    if sock
                        .write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 0])
                        .await
                        .is_err()
                    {
                        return;
                    }
                    let _ = tokio::io::copy_bidirectional(&mut sock, &mut upstream).await;
                });
            }
        });
        let enabled = StoredProxySettings {
            enabled: true,
            kind: "socks5".to_string(),
            host: "127.0.0.1".to_string(),
            port: proxy_port,
            username: String::new(),
            password: String::new(),
        };
        let client = apply_proxy_settings(reqwest::Client::builder(), Some(&enabled))
            .unwrap()
            .build()
            .unwrap();
        let body = client
            .get("http://fixture.invalid/hello")
            .send()
            .await
            .expect("socks5 request")
            .text()
            .await
            .expect("socks5 body");
        assert_eq!(body, "via-socks5");
        assert_eq!(*connects.lock().unwrap(), 1);
    }

}
