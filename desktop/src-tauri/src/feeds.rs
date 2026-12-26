//! VertexTV data layer: shared event contract, HTTP client and
//! source-dispatch commands.
//!
//! The five feed sources are CrexiFy TV, MaxLIV, PlayZ TV, MEDA+
//! and LivXow (one module each); this module only routes
//! the frontend commands to the selected source and carries the
//! shared `Event` / `LiveEventsResult` shapes every source maps
//! into. Stream URLs never reach the frontend: list payloads carry
//! metadata only and playback resolves in Rust (`resolve.rs`).

use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use std::sync::atomic::{AtomicBool, Ordering};

/// jsDelivr GitHub CDN base, used by the loopback proxy's host
/// allowlist tests.
#[cfg(test)]
pub const CDN_BASE: &str = "https://cdn.jsdelivr.net/gh/";
/// Browser user agent used for source / API requests.
pub const CHROME_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

/// One HTTP client shared by feeds + resolve (30 s timeout). Held in
/// an `RwLock` so the proxy settings (`net.rs`) can rebuild and swap
/// it at runtime: [`ApiClient::client`] clones the current client
/// (cheap — reqwest clients are `Arc`-backed), and a request already
/// in flight keeps the clone it started with.
pub struct ApiClient {
    client: std::sync::RwLock<reqwest::Client>,
}

impl ApiClient {
    /// Build with the persisted proxy settings applied. The
    /// constructor takes no `cache_dir` (its `main.rs` call site is
    /// fixed), so `proxy.json` is read from the default app-data dir
    /// — the same directory `main.rs` uses as `cache_dir` (see
    /// `net::default_app_data_dir`). No saved settings = the
    /// system-proxy environment is honoured, as before; a saved
    /// disabled setting = explicit `.no_proxy()`; a saved enabled
    /// setting routes through that proxy. A stored configuration
    /// that cannot build falls back to the system-proxy behaviour
    /// rather than panicking on a hand-edited file.
    pub fn new() -> Self {
        let settings = crate::net::startup_proxy_settings();
        let client = build_api_client(settings.as_ref()).unwrap_or_else(|_| {
            eprintln!("[vertex] stored proxy settings are invalid, using system proxy");
            build_api_client(None).expect("reqwest client builds")
        });
        Self {
            client: std::sync::RwLock::new(client),
        }
    }

    /// The current client (a clone; see the struct docs).
    pub fn client(&self) -> reqwest::Client {
        self.client.read().unwrap().clone()
    }

    /// Swap in a rebuilt client (proxy settings changed). Requests
    /// already holding a clone finish on the old route.
    pub fn swap_client(&self, client: reqwest::Client) {
        *self.client.write().unwrap() = client;
    }
}

/// Build the feed/resolve client with the given proxy settings
/// applied (`None` = no saved settings, system proxy honoured; see
/// `net::apply_proxy_settings`). Split out of `ApiClient::new` so
/// `set_proxy_settings` can build the replacement before swapping.
pub(crate) fn build_api_client(
    settings: Option<&crate::net::StoredProxySettings>,
) -> Result<reqwest::Client, String> {
    crate::net::apply_proxy_settings(
        reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(30))
            // Connection reuse for feed/resolve/ping bursts: pooled
            // keep-alive + HTTP/2 adaptive window + no Nagle delay
            // (Android proven fix, PC adapted 2026-12-24).
            .tcp_nodelay(true)
            .pool_max_idle_per_host(8)
            .pool_idle_timeout(std::time::Duration::from_secs(90))
            .http2_adaptive_window(true)
            .user_agent(CHROME_UA),
        settings,
    )?
    .build()
    .map_err(|_| "could not build the HTTP client".to_string())
}

static SOURCE_HOSTS_WARMED: AtomicBool = AtomicBool::new(false);

/// Warm DNS + TLS + pooled connections for all five source API
/// hosts once per launch. HEAD only, short timeout, every result
/// ignored: this is connection preconnect, never a data load and
/// never Sofascore (its paced path stays untouched).
#[tauri::command]
pub async fn warm_source_hosts(state: State<'_, crate::AppState>) -> Result<(), String> {
    if SOURCE_HOSTS_WARMED.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let client = state.api.client();
    let bases = [
        crate::crexify::api_base(&state.cache_dir),
        crate::maxliv::API_BASE.to_string(),
        crate::playz::api_base(&state.cache_dir),
        crate::meda::API_BASE.to_string(),
        crate::livxow::api_base(&state.cache_dir),
    ];
    let mut joins = Vec::new();
    for base in bases {
        let client = client.clone();
        joins.push(tokio::spawn(async move {
            let _ = client
                .head(base)
                .timeout(std::time::Duration::from_millis(2500))
                .send()
                .await;
        }));
    }
    for join in joins {
        let _ = join.await;
    }
    Ok(())
}

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TeamRef {
    pub id: String,
    pub name: String,
    pub logo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TournamentRef {
    pub id: String,
    pub name: String,
    pub logo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SportRef {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MatchTypeRef {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventStreamRef {
    pub id: String,
    pub title: String,
    pub stream_type: String,
    pub position: i64,
    /// True when the source carries a playable server for this
    /// stream. The picker shows this; the resolver is the authority
    /// on whether it actually plays.
    pub has_token: bool,
    /// Where the server came from (source-defined label, or
    /// `"none"` when the source carries no playable server).
    pub token_source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Event {
    pub id: String,
    pub status: String,
    pub start_time_utc: String,
    pub start_timestamp: i64,
    pub tournament: TournamentRef,
    pub sport: SportRef,
    pub team1: TeamRef,
    pub team2: TeamRef,
    pub match_type: MatchTypeRef,
    /// Live/final score when the source itself carries one; absent
    /// otherwise, where row scores come from the ESPN Scores join instead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub score1: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub score2: Option<String>,
    /// Stream metadata only — stream URLs never leave Rust memory.
    pub streams: Vec<EventStreamRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveEventsResult {
    pub status: bool,
    pub server_time_utc: String,
    /// Secondary timestamp kept for frontend compatibility
    /// ("" when the source has none).
    pub mirror_server_time_utc: String,
    /// True when this is the last-good copy served after a failed
    /// or emptied refetch (additive; older frontends ignore it).
    #[serde(default)]
    pub stale: bool,
    pub live: Vec<Event>,
    pub upcoming: Vec<Event>,
    pub ended: Vec<Event>,
}

/// Live/upcoming/ended events from the selected source. `force`
/// bypasses the source cache — the frontend passes it when
/// entering the Live tab so newly live matches and newly added
/// servers appear without waiting out the cache.
#[tauri::command]
pub async fn get_live_events(
    state: State<'_, crate::AppState>,
    force: bool,
    source: Option<String>,
) -> Result<LiveEventsResult, String> {
    match crate::source::parse_source(source.as_deref())? {
        crate::source::FeedSource::CrexiFy => {
            return crate::crexify::live_events(&state.api.client(), &state.cache_dir, force).await;
        }
        crate::source::FeedSource::MaxLiv => {
            return crate::maxliv::live_events(&state.api.client(), &state.cache_dir, force).await;
        }
        crate::source::FeedSource::PlayZ => {
            return crate::playz::live_events(&state.api.client(), &state.cache_dir, force).await;
        }
        crate::source::FeedSource::Meda => {
            return crate::meda::live_events(&state.api.client(), &state.cache_dir, force).await;
        }
        crate::source::FeedSource::LivXow => {
            return crate::livxow::live_events(&state.api.client(), &state.cache_dir, force)
                .await;
        }
    }
}

/// Channels from the selected source.
#[tauri::command]
pub async fn get_channels(
    state: State<'_, crate::AppState>,
    source: Option<String>,
    force: Option<bool>,
) -> Result<serde_json::Value, String> {
    match crate::source::parse_source(source.as_deref())? {
        crate::source::FeedSource::CrexiFy => {
            return crate::crexify::channels(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::MaxLiv => {
            return crate::maxliv::channels(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::PlayZ => {
            return crate::playz::channels(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::Meda => {
            return crate::meda::channels(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::LivXow => {
            return crate::livxow::channels(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
    }
}

/// Lazily load one CrexiFy channel category (the `m3u` categories in
/// `get_channels` come back empty with `lazy: true`; this fetches the
/// selected playlist).
#[tauri::command]
pub async fn get_crexify_category_channels(
    state: State<'_, crate::AppState>,
    list: String,
    index: usize,
) -> Result<serde_json::Value, String> {
    crate::crexify::category_channels(
        &state.api.client(),
        &state.cache_dir,
        list.trim(),
        index,
    )
    .await
}

/// Lazily load one PlayZ channel category (external M3U playlist).
#[tauri::command]
pub async fn get_playz_category_channels(
    state: State<'_, crate::AppState>,
    list: String,
    index: usize,
) -> Result<serde_json::Value, String> {
    crate::playz::category_channels(
        &state.api.client(),
        &state.cache_dir,
        list.trim(),
        index,
    )
    .await
}

/// Lazily load one LivXow channel category (external M3U playlist).
#[tauri::command]
pub async fn get_livxow_category_channels(
    state: State<'_, crate::AppState>,
    list: String,
    index: usize,
) -> Result<serde_json::Value, String> {
    crate::livxow::category_channels(
        &state.api.client(),
        &state.cache_dir,
        list.trim(),
        index,
    )
    .await
}

/// Lazily load one MaxLIV channel category.
#[tauri::command]
pub async fn get_maxliv_category_channels(
    state: State<'_, crate::AppState>,
    list: String,
    index: usize,
) -> Result<serde_json::Value, String> {
    crate::maxliv::category_channels(
        &state.api.client(),
        &state.cache_dir,
        list.trim(),
        index,
    )
    .await
}

/// Highlights from the selected source.
#[tauri::command]
pub async fn get_highlights(
    state: State<'_, crate::AppState>,
    source: Option<String>,
    force: Option<bool>,
) -> Result<serde_json::Value, String> {
    match crate::source::parse_source(source.as_deref())? {
        crate::source::FeedSource::CrexiFy => {
            return crate::crexify::highlights(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::MaxLiv => {
            return crate::maxliv::highlights(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::PlayZ => {
            return crate::playz::highlights(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::Meda => {
            return crate::meda::highlights(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
        crate::source::FeedSource::LivXow => {
            return crate::livxow::highlights(
                &state.api.client(),
                &state.cache_dir,
                force.unwrap_or(false),
            )
            .await;
        }
    }
}

/// Refetch the selected source, bypassing its caches.
#[tauri::command]
pub async fn refresh_feeds(
    state: State<'_, crate::AppState>,
    source: Option<String>,
) -> Result<serde_json::Value, String> {
    match crate::source::parse_source(source.as_deref())? {
        crate::source::FeedSource::CrexiFy => {
            return crate::crexify::refresh(&state.api.client(), &state.cache_dir).await;
        }
        crate::source::FeedSource::MaxLiv => {
            return crate::maxliv::refresh(&state.api.client(), &state.cache_dir).await;
        }
        crate::source::FeedSource::PlayZ => {
            return crate::playz::refresh(&state.api.client(), &state.cache_dir).await;
        }
        crate::source::FeedSource::Meda => {
            return crate::meda::refresh(&state.api.client(), &state.cache_dir).await;
        }
        crate::source::FeedSource::LivXow => {
            return crate::livxow::refresh(&state.api.client(), &state.cache_dir).await;
        }
    }
}

/// App version.
#[tauri::command]
pub fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
