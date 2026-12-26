//! Stream resolution for VertexTV.
//!
//! Each of the five sources (CrexiFy TV, MaxLIV, PlayZ TV, MEDA+,
//! LivXow) hands the resolver a found server; this module
//! registers it as a loopback proxy session so stream URLs never
//! reach the frontend, parses ClearKey material out of URLs, and
//! keeps the last successfully resolved link per match/channel
//! encrypted at rest (`last_good.rs`) so a later upstream removal
//! still plays from the saved copy. Nothing here writes a stream
//! URL to a log or an error message.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use tauri::State;

use crate::hls::{self, StreamKind};

/// Device state kept for compatibility with the persisted
/// `vertex_device.json` (device ids only, never a stream URL).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ResolverState {
    #[serde(default)]
    pub device_id: String,
    #[serde(default)]
    pub install_id: String,
}

pub fn new_uuid() -> String {
    uuid::Uuid::new_v4().to_string()
}

const DEVICE_FILE: &str = "vertex_device.json";
/// Pre-rename device file name, read as a fallback only.
const LEGACY_DEVICE_FILE: &str = "krira_device.json";

pub fn load_device_state(cache_dir: &Path) -> ResolverState {
    let text = std::fs::read_to_string(cache_dir.join(DEVICE_FILE))
        .or_else(|_| std::fs::read_to_string(cache_dir.join(LEGACY_DEVICE_FILE)));
    let mut state: ResolverState = text
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if state.device_id.is_empty() {
        state.device_id = new_uuid();
    }
    if state.install_id.is_empty() {
        state.install_id = new_uuid();
    }
    state
}

// ---------------------------------------------------------------------------
// DRM params carried in resolved stream URLs (ClearKey, Phase 2)
// ---------------------------------------------------------------------------

/// One ClearKey kid:key pair, lowercase hex, 32 chars each. Key
/// material travels to the frontend with the resolve result
/// (Tauri invoke, in-memory) and to the loopback proxy session;
/// at rest it exists only inside the encrypted last-good store,
/// and it never reaches a log or an error message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DrmKeyPair {
    pub kid: String,
    pub key: String,
}

/// DRM material parsed out of a resolved stream URL. `scheme` is the
/// lowercase `drmScheme` value (`clearkey`, `widevine`, ...); `keys`
/// holds the `drmLicense` kid:key pairs for clearkey and is empty for
/// anything else — the desktop has no Widevine CDM, so the frontend
/// surfaces any non-clearkey scheme as an unsupported-stream state
/// instead of attempting a license flow.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DrmInfo {
    pub scheme: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub keys: Vec<DrmKeyPair>,
}

/// Minimal percent-decoding for URL param parsing (no external crate).
/// `+` decodes to a space (form decoding), matching the probe helper.
pub fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(hex) = std::str::from_utf8(&b[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        if b[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Param names (lowercase, after percent-decoding and stripping a
/// leading `|`) that carry DRM directives in a resolved URL. They are
/// player-side (ExoPlayer `|k=v&...` block, `%7C`-encoded in the raw
/// query) and must be stripped before the URL is fetched — the
/// upstream server ignores them, and the player must never see them
/// as query params.
const DRM_PARAM_NAMES: [&str; 4] = ["drmscheme", "drmlicense", "drmkey", "drmkeyid"];

fn is_hex32(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Parse one `drmLicense` value (comma-separated `kid:key` pairs, hex)
/// into key pairs. `None` when the shape is wrong.
fn parse_drm_license(value: &str) -> Option<Vec<DrmKeyPair>> {
    let mut out = Vec::new();
    for pair in value.split(',') {
        let pair = pair.trim();
        let (kid, key) = pair.split_once(':')?;
        let kid = kid.trim().to_ascii_lowercase();
        let key = key.trim().to_ascii_lowercase();
        if !is_hex32(&kid) || !is_hex32(&key) {
            return None;
        }
        out.push(DrmKeyPair { kid, key });
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

/// Split at the first `|` separator (literal, or `%7C` percent-encoded,
/// either case). Returns (before, after).
fn split_first_pipe(s: &str) -> Option<(&str, &str)> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'|' {
            return Some((&s[..i], &s[i + 1..]));
        }
        if bytes[i] == b'%' && i + 2 < bytes.len() && s[i + 1..i + 3].eq_ignore_ascii_case("7c") {
            return Some((&s[..i], &s[i + 3..]));
        }
        i += 1;
    }
    None
}

/// Whether a `&`-separated param block contains a DRM param name
/// (percent-decoded, leading `|` stripped, case-insensitive).
fn block_has_drm_params(block: &str) -> bool {
    block.split('&').any(|pair| {
        let k = pair.split_once('=').map(|(k, _)| k).unwrap_or(pair);
        let norm = percent_decode(k)
            .trim_start_matches('|')
            .to_ascii_lowercase();
        DRM_PARAM_NAMES.contains(&norm.as_str())
    })
}

/// Find the first `|` separator in a query-less URL whose tail parses
/// as a param block containing a DRM param name. Returns (base, tail).
/// A `|` that does not introduce DRM params is left alone — it may be
/// data, not a separator.
fn find_drm_pipe(s: &str) -> Option<(String, String)> {
    let mut rest = s;
    let mut offset = 0usize;
    loop {
        let (before, after) = split_first_pipe(rest)?;
        let abs_idx = offset + before.len();
        if block_has_drm_params(after) {
            return Some((s[..abs_idx].to_string(), after.to_string()));
        }
        let sep_len = if rest[before.len()..].starts_with('|') {
            1
        } else {
            3
        };
        offset = abs_idx + sep_len;
        rest = &s[offset..];
    }
}

/// Split a resolved stream URL into (clean URL, DRM info).
///
/// The DRM block arrives as an ExoPlayer-style `|k=v&k=v` suffix: on
/// the observed streams it is the query string itself,
/// `?%7CdrmScheme=clearkey&drmLicense=<kid:key>&User-Agent=...`
/// (the `|` is `%7C`-encoded), but the parser also accepts the `|...`
/// suffix on a bare URL and a `|` embedded in a param value, and
/// matches param names case-insensitively with or without the leading
/// `|`. Only the DRM params are removed; every other param (e.g.
/// `User-Agent`) is kept byte-for-byte, so the cleaned URL fetches
/// exactly what the raw URL fetched, minus player directives.
///
/// Returns `(url, None)` with the URL untouched when there is no DRM
/// scheme, or when the scheme is `clearkey` but the license value does
/// not parse as `hex(32):hex(32)` pairs — a malformed license behaves
/// exactly like today's no-DRM path instead of changing the fetch.
/// Keys are returned to the caller only, never logged.
pub fn extract_drm(url: &str) -> (String, Option<DrmInfo>) {
    // Split off any fragment (kept verbatim on the cleaned URL).
    let (head, frag) = match url.split_once('#') {
        Some((u, f)) => (u, Some(format!("#{f}"))),
        None => (url, None),
    };
    // (base, raw query pairs): the query is the text after the first
    // `?`; without a `?`, the `|...` suffix (if any) is the param block.
    let (base, raw_pairs): (String, Vec<String>) = match head.split_once('?') {
        Some((b, q)) => (b.to_string(), q.split('&').map(|s| s.to_string()).collect()),
        None => match find_drm_pipe(head) {
            Some((b, block)) => (b, block.split('&').map(|s| s.to_string()).collect()),
            None => return (url.to_string(), None),
        },
    };
    // Walk the pairs (a queue: a value embedding a `|` separator
    // re-queues its tail as fresh params), consuming DRM params and
    // keeping everything else byte-for-byte.
    let mut kept: Vec<String> = Vec::new();
    let mut scheme: Option<String> = None;
    let mut license: Option<String> = None;
    let mut drm_key: Option<String> = None;
    let mut drm_key_id: Option<String> = None;
    let mut queue: std::collections::VecDeque<String> = raw_pairs.into();
    while let Some(pair) = queue.pop_front() {
        if pair.is_empty() {
            continue;
        }
        let (raw_key, raw_val) = match pair.split_once('=') {
            Some((k, v)) => (k, Some(v)),
            None => (pair.as_str(), None),
        };
        let key_norm = percent_decode(raw_key)
            .trim_start_matches('|')
            .to_ascii_lowercase();
        if DRM_PARAM_NAMES.contains(&key_norm.as_str()) {
            let val = raw_val.map(percent_decode).unwrap_or_default();
            match key_norm.as_str() {
                "drmscheme" => scheme = Some(val.trim().to_ascii_lowercase()),
                "drmlicense" => license = Some(val.trim().to_string()),
                "drmkey" => drm_key = Some(val.trim().to_string()),
                "drmkeyid" => drm_key_id = Some(val.trim().to_string()),
                _ => unreachable!(),
            }
            continue;
        }
        // A non-DRM pair whose value embeds a `|` separator
        // (`token=abc|drmScheme=...`): keep the head as this pair's
        // value and re-queue the tail as fresh params — but only when
        // the tail actually carries DRM params, or a data `|` in an
        // unrelated value would be mangled.
        if let Some(v) = raw_val {
            if let Some((h, t)) = split_first_pipe(v) {
                if block_has_drm_params(t) {
                    // Re-queue the tail params ahead of the rest, in
                    // original order (push_front in reverse).
                    for p in t
                        .split('&')
                        .map(|s| s.to_string())
                        .collect::<Vec<_>>()
                        .into_iter()
                        .rev()
                    {
                        queue.push_front(p);
                    }
                    if h.is_empty() {
                        continue;
                    }
                    kept.push(format!("{raw_key}={h}"));
                    continue;
                }
            }
        }
        kept.push(pair);
    }
    let Some(scheme) = scheme.filter(|s| !s.is_empty()) else {
        return (url.to_string(), None);
    };
    let drm = match scheme.as_str() {
        "clearkey" => {
            let lic = license.or(drm_key);
            let keys = match lic {
                Some(l) => match parse_drm_license(&l).or_else(|| {
                    // Bare key + explicit key id (`drmKey=<key>` with
                    // `drmKeyId=<kid>`): the only other shape VertexTV's
                    // reader accepts for a ClearKey pair.
                    let kid = drm_key_id.as_deref().filter(|k| is_hex32(k))?;
                    let key = l.trim().to_ascii_lowercase();
                    if is_hex32(&key) {
                        Some(vec![DrmKeyPair {
                            kid: kid.to_string(),
                            key,
                        }])
                    } else {
                        None
                    }
                }) {
                    Some(keys) => keys,
                    None => return (url.to_string(), None),
                },
                None => return (url.to_string(), None),
            };
            DrmInfo { scheme, keys }
        }
        // Any other scheme (widevine, ...): the license value, if any,
        // is a license URI, not key material — record the scheme only.
        // The frontend surfaces this as an unsupported-stream state.
        _ => DrmInfo {
            scheme,
            keys: Vec::new(),
        },
    };
    let mut clean = base;
    if !kept.is_empty() {
        clean.push('?');
        clean.push_str(&kept.join("&"));
    }
    if let Some(f) = frag {
        clean.push_str(&f);
    }
    (clean, Some(drm))
}

/// Stream kind from a response Content-Type, when it names one
/// (parameters such as `; charset=utf-8` are ignored).
fn kind_from_content_type(content_type: &str) -> Option<StreamKind> {
    let mime = content_type
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    match mime.as_str() {
        "application/vnd.apple.mpegurl"
        | "application/x-mpegurl"
        | "audio/mpegurl"
        | "audio/x-mpegurl" => Some(StreamKind::Hls),
        "application/dash+xml" => Some(StreamKind::Dash),
        "video/mp4" => Some(StreamKind::Mp4),
        "video/mp2t" => Some(StreamKind::Ts),
        _ => None,
    }
}

/// Stream kind from the feed `stream_type` hint (last resort — see
/// `sniff_kind` for when the hint is and is not trusted).
/// Stream kind when the URL's own extension already settles it. Manifests
/// (`.mpd` / `.m3u8`) do not need a network sniff: a sniff is a second
/// full manifest fetch that races the frontend's own probe through the
/// proxy, and on slow / 403 hosts it can eat the whole race budget before
/// the proxy ever gets a request (seen on PlayZ streams).
fn kind_from_url_extension(url: &str) -> Option<StreamKind> {
    match crate::source::url_extension(url).as_deref() {
        Some("mpd") => Some(StreamKind::Dash),
        Some("m3u8") => Some(StreamKind::Hls),
        _ => None,
    }
}

fn kind_from_hint(stream_type_hint: &str) -> StreamKind {
    let hint = stream_type_hint.to_ascii_lowercase();
    if hint.contains("dash") || hint.contains("mpd") {
        StreamKind::Dash
    } else if hint.contains("hls") || hint.contains("m3u8") {
        StreamKind::Hls
    } else if hint.contains("mp4") {
        StreamKind::Mp4
    } else if hint == "ts" || hint.ends_with(".ts") {
        StreamKind::Ts
    } else {
        StreamKind::Unknown
    }
}

/// One sniff fetch: GET (ranged when `range`), status checked, body
/// read capped at 8 KiB (a server ignoring Range must not make the
/// sniff download a whole MP4 / live TS). `Ok((body_kind,
/// content_type_kind))` on a successful response; `Err(())` on any
/// transport failure, non-success status, or body read failure —
/// the caller decides whether that is fatal. The URL is never
/// logged.
async fn sniff_attempt(
    client: &reqwest::Client,
    url: &str,
    headers: &HashMap<String, String>,
    range: bool,
) -> Result<(StreamKind, Option<StreamKind>), ()> {
    let mut req = client.get(url).timeout(std::time::Duration::from_secs(15));
    if range {
        req = req.header("Range", "bytes=0-8191");
    }
    for (k, v) in headers {
        req = req.header(k.as_str(), v.as_str());
    }
    let mut resp = req.send().await.map_err(|_| ())?;
    if !resp.status().is_success() {
        return Err(());
    }
    let content_type_kind = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(kind_from_content_type);
    let mut body: Vec<u8> = Vec::new();
    while body.len() < 8192 {
        match resp.chunk().await {
            Ok(Some(chunk)) => {
                let take = (8192 - body.len()).min(chunk.len());
                body.extend_from_slice(&chunk[..take]);
            }
            Ok(None) => break,
            Err(_) => return Err(()),
        }
    }
    Ok((hls::sniff_kind(&body), content_type_kind))
}

/// Sniff a resolved URL's kind: `#EXTM3U` -> HLS, `<MPD` -> DASH,
/// `ftyp` box -> MP4, `0x47` sync byte -> raw MPEG-TS.
///
/// Order of evidence: ranged GET body, then (when the ranged fetch
/// itself fails — transport error or non-success status, e.g. a
/// host that 403s Range requests) a plain GET retry, then the
/// response Content-Type, then the feed `stream_type` hint. The
/// hint is only trusted when a fetch actually succeeded but was
/// inconclusive: when both fetches fail the result is `Unknown`,
/// never the hint — channels carry a default `"hls"` hint, and
/// reporting HLS for a stream that could not even be fetched sent
/// the player down the wrong engine path with no signal anything
/// was wrong.
pub async fn sniff_kind(
    client: &reqwest::Client,
    url: &str,
    headers: &HashMap<String, String>,
    stream_type_hint: &str,
) -> StreamKind {
    let attempt = match sniff_attempt(client, url, headers, true).await {
        Ok(a) => Some(a),
        Err(()) => sniff_attempt(client, url, headers, false).await.ok(),
    };
    let Some((body_kind, content_type_kind)) = attempt else {
        return StreamKind::Unknown;
    };
    if body_kind != StreamKind::Unknown {
        return body_kind;
    }
    if let Some(kind) = content_type_kind {
        return kind;
    }
    kind_from_hint(stream_type_hint)
}

/// What a resolve command returns to the frontend. `proxy_url` is the
/// loopback token URL only — the resolved URL never leaves Rust.
/// `drm` carries the ClearKey material parsed out of the resolved URL
/// so the player can feed it to EME;
/// it is absent for clear streams, whose shape is unchanged.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolveResult {
    pub proxy_url: String,
    pub title: String,
    pub stream_type: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drm: Option<DrmInfo>,
}

async fn register_resolved(
    state: &crate::AppState,
    url: String,
    headers: HashMap<String, String>,
    kind: StreamKind,
    title: String,
    stream_type: String,
    drm: Option<DrmInfo>,
) -> ResolveResult {
    let (proxy_url, _token) =
        hls::register_session(&state.proxy, url, headers, kind.clone(), drm.clone());
    ResolveResult {
        proxy_url,
        title,
        stream_type,
        kind: kind.as_str().to_string(),
        drm,
    }
}

// ---------------------------------------------------------------------------
// Last-good stream links (see last_good.rs)
// ---------------------------------------------------------------------------
//
// Every successful playback resolve saves its link under a
// source-namespaced key (`<source>:event:<event>:<stream>`,
// `<source>:channel:<id>:<index>`, `<source>:highlight:<id>`);
// every failed one falls back to the saved link for that
// channel/match.

/// Persist a just-resolved link (cleaned URL + headers + DRM) as
/// the last-good copy for `key`. The new link leads; an older
/// different link is kept behind it (never-delete).
fn save_last_good(
    state: &crate::AppState,
    key: &str,
    url: &str,
    headers: &HashMap<String, String>,
    title: &str,
    stream_type: &str,
    drm: &Option<DrmInfo>,
) {
    crate::last_good::save_stream(
        &state.cache_dir,
        key,
        crate::last_good::StreamEntry {
            url: url.to_string(),
            headers: headers.clone(),
            title: title.to_string(),
            stream_type: stream_type.to_string(),
            drm: drm.as_ref().and_then(|d| serde_json::to_value(d).ok()),
            saved_at: crate::last_good::now_secs(),
        },
    );
}

/// Save the link as last-good, then register it with the proxy —
/// the single exit every successful playback resolve takes.
async fn register_and_save(
    state: &crate::AppState,
    key: &str,
    url: String,
    headers: HashMap<String, String>,
    kind: StreamKind,
    title: String,
    stream_type: String,
    drm: Option<DrmInfo>,
) -> ResolveResult {
    save_last_good(state, key, &url, &headers, &title, &stream_type, &drm);
    register_resolved(state, url, headers, kind, title, stream_type, drm).await
}

/// A fresh resolve failed: play the saved last-good link for the
/// first of `keys` that has one, through the same sniff + proxy
/// registration as a fresh resolve (the frontend still only sees
/// the proxy token URL). With nothing saved, the original error
/// surfaces unchanged.
async fn last_good_result(
    state: &crate::AppState,
    keys: &[String],
    err: String,
) -> Result<ResolveResult, String> {
    // Newest saved link first, then each superseded `#lastgood`
    // link behind it (never-delete chain).
    let mut candidates: Vec<crate::last_good::StreamEntry> = Vec::new();
    for key in keys {
        candidates.extend(crate::last_good::load_stream_variants(
            &state.cache_dir,
            key,
        ));
    }
    for entry in candidates {
        {
            let entry = entry;
            eprintln!("[vertex] resolve failed, playing last-good stream link");
            let drm = entry
                .drm
                .as_ref()
                .and_then(|d| serde_json::from_value::<DrmInfo>(d.clone()).ok());
            let stream_type = if entry.stream_type.is_empty() {
                "hls".to_string()
            } else {
                entry.stream_type.clone()
            };
            let kind = sniff_kind(
                &state.api.client(),
                &entry.url,
                &entry.headers,
                &stream_type,
            )
            .await;
            return Ok(register_resolved(
                state,
                entry.url,
                entry.headers,
                kind,
                entry.title,
                stream_type,
                drm,
            )
            .await);
        }
    }
    Err(err)
}

/// Resolve one found server (handed over by a source module as a
/// `StreamServer`) to a loopback proxy URL. The server URL stays
/// in Rust memory; its Referer/User-Agent/Origin headers ride the
/// proxy session, a ClearKey pair from the source fields becomes
/// the `DrmInfo`, and a DRM block embedded in the URL itself is
/// also parsed out via `extract_drm` (the explicit pair wins).
/// `stream_type` keeps the frontend-facing type (`hls`/`dash`/
/// `direct`); `kind` is the sniffed engine kind.
async fn resolve_found_server(
    state: &crate::AppState,
    found: crate::source::FoundServer,
    last_good_key: &str,
) -> Result<ResolveResult, String> {
    let server = found.server;
    if !server.has_url() {
        // Covers both an empty URL and the non-URL placeholder some
        // direct-type servers carry: neither is playable, and the
        // placeholder value itself is never echoed back.
        return Err("server has no playable http(s) stream URL".to_string());
    }
    let headers = server.headers();
    let stream_type = server.stream_type();
    let hint = server.resolve_hint();
    let (url, drm_from_url) = extract_drm(server.url.trim());
    let drm = server
        .clearkey_pair()
        .map(|(kid, key)| DrmInfo {
            scheme: "clearkey".to_string(),
            keys: vec![DrmKeyPair { kid, key }],
        })
        .or(drm_from_url);
    let kind = match kind_from_url_extension(&url) {
        Some(kind) => kind,
        None => sniff_kind(&state.api.client(), &url, &headers, &hint).await,
    };
    Ok(register_and_save(
        state,
        last_good_key,
        url,
        headers,
        kind,
        found.title,
        stream_type,
        drm,
    )
    .await)
}

/// Which source a resolve call targets: an explicit `source`, or
/// — when the frontend omits it — the id prefix (`livxow:` ids
/// only ever come from that list, so they cannot collide with
/// CrexiFy ids).
fn resolve_source(source: Option<&str>, id: &str) -> Result<crate::source::FeedSource, String> {
    if source.is_some() {
        return crate::source::parse_source(source);
    }
    if id.starts_with(crate::livxow::ID_PREFIX) {
        Ok(crate::source::FeedSource::LivXow)
    } else if id.starts_with(crate::maxliv::ID_PREFIX) {
        Ok(crate::source::FeedSource::MaxLiv)
    } else if id.starts_with(crate::playz::ID_PREFIX) {
        Ok(crate::source::FeedSource::PlayZ)
    } else if id.starts_with(crate::meda::ID_PREFIX) {
        Ok(crate::source::FeedSource::Meda)
    } else {
        Ok(crate::source::FeedSource::CrexiFy)
    }
}


/// Resolve one event stream from the selected source to a
/// loopback proxy URL. Any failure falls back to the last-good
/// link saved for this event stream, when one exists.
#[tauri::command]
pub async fn resolve_stream(
    state: State<'_, crate::AppState>,
    event_id: String,
    stream_id: String,
    source: Option<String>,
    force: Option<bool>,
) -> Result<ResolveResult, String> {
    let feed_source = resolve_source(source.as_deref(), &event_id)?;
    // Recovery re-resolve: drop the source list cache so the
    // server link is fetched fresh, not the same signed URL the
    // stall just proved dead.
    if force.unwrap_or(false) {
        clear_source_cache(feed_source);
    }
    let key = format!("{}:event:{event_id}:{stream_id}", source_key(feed_source));
    match resolve_stream_fresh(&state, &event_id, &stream_id, feed_source, &key).await {
        Ok(result) => Ok(result),
        Err(e) => last_good_result(&state, &[key], e).await,
    }
}

fn clear_source_cache(source: crate::source::FeedSource) {
    match source {
        crate::source::FeedSource::CrexiFy => crate::crexify::clear_cache(),
        crate::source::FeedSource::MaxLiv => crate::maxliv::clear_cache(),
        crate::source::FeedSource::PlayZ => crate::playz::clear_cache(),
        crate::source::FeedSource::Meda => crate::meda::clear_cache(),
        crate::source::FeedSource::LivXow => crate::livxow::clear_cache(),
    }
}

fn source_key(source: crate::source::FeedSource) -> &'static str {
    match source {
        crate::source::FeedSource::CrexiFy => "crexify",
        crate::source::FeedSource::MaxLiv => "maxliv",
        crate::source::FeedSource::PlayZ => "playz",
        crate::source::FeedSource::Meda => "meda",
        crate::source::FeedSource::LivXow => "livxow",
    }
}

async fn resolve_stream_fresh(
    state: &crate::AppState,
    event_id: &str,
    stream_id: &str,
    feed_source: crate::source::FeedSource,
    last_good_key: &str,
) -> Result<ResolveResult, String> {
    let client = state.api.client();
    let found = match feed_source {
        crate::source::FeedSource::CrexiFy => {
            crate::crexify::find_event_server(&client, &state.cache_dir, event_id, stream_id)
                .await?
        }
        crate::source::FeedSource::MaxLiv => {
            crate::maxliv::find_event_server(&client, &state.cache_dir, event_id, stream_id)
                .await?
        }
        crate::source::FeedSource::PlayZ => {
            crate::playz::find_event_server(&client, &state.cache_dir, event_id, stream_id)
                .await?
        }
        crate::source::FeedSource::Meda => {
            crate::meda::find_event_server(&client, &state.cache_dir, event_id, stream_id)
                .await?
        }
        crate::source::FeedSource::LivXow => {
            crate::livxow::find_event_server(&client, &state.cache_dir, event_id, stream_id)
                .await?
        }
    };
    resolve_found_server(state, found, last_good_key).await
}

/// Resolve one channel from the selected source to a loopback
/// proxy URL. Any failure falls back to the last-good link saved
/// for this channel, when one exists.
#[tauri::command]
pub async fn resolve_channel(
    state: State<'_, crate::AppState>,
    channel_id: String,
    stream_index: u32,
    source: Option<String>,
    force: Option<bool>,
) -> Result<ResolveResult, String> {
    let feed_source = resolve_source(source.as_deref(), &channel_id)?;
    if force.unwrap_or(false) {
        clear_source_cache(feed_source);
    }
    let key = format!(
        "{}:channel:{channel_id}:{stream_index}",
        source_key(feed_source)
    );
    match resolve_channel_fresh(&state, &channel_id, stream_index, feed_source, &key).await {
        Ok(result) => Ok(result),
        Err(e) => last_good_result(&state, &[key], e).await,
    }
}

async fn resolve_channel_fresh(
    state: &crate::AppState,
    channel_id: &str,
    stream_index: u32,
    feed_source: crate::source::FeedSource,
    last_good_key: &str,
) -> Result<ResolveResult, String> {
    let client = state.api.client();
    let found = match feed_source {
        crate::source::FeedSource::CrexiFy => {
            crate::crexify::find_channel_server(
                &client,
                &state.cache_dir,
                channel_id,
                stream_index,
            )
            .await?
        }
        crate::source::FeedSource::MaxLiv => {
            crate::maxliv::find_channel_server(
                &client,
                &state.cache_dir,
                channel_id,
                stream_index,
            )
            .await?
        }
        crate::source::FeedSource::PlayZ => {
            crate::playz::find_channel_server(&client, &state.cache_dir, channel_id, stream_index)
                .await?
        }
        crate::source::FeedSource::Meda => {
            crate::meda::find_channel_server(&client, &state.cache_dir, channel_id, stream_index)
                .await?
        }
        crate::source::FeedSource::LivXow => {
            crate::livxow::find_channel_server(&client, &state.cache_dir, channel_id, stream_index)
                .await?
        }
    };
    resolve_found_server(state, found, last_good_key).await
}

/// Which source a highlight id belongs to, by id prefix.
fn highlight_source(highlight_id: &str) -> Option<crate::source::FeedSource> {
    if highlight_id.starts_with(crate::crexify::ID_PREFIX) {
        Some(crate::source::FeedSource::CrexiFy)
    } else if highlight_id.starts_with(crate::maxliv::ID_PREFIX) {
        Some(crate::source::FeedSource::MaxLiv)
    } else if highlight_id.starts_with(crate::playz::ID_PREFIX) {
        Some(crate::source::FeedSource::PlayZ)
    } else if highlight_id.starts_with(crate::meda::ID_PREFIX) {
        Some(crate::source::FeedSource::Meda)
    } else if highlight_id.starts_with(crate::livxow::ID_PREFIX) {
        Some(crate::source::FeedSource::LivXow)
    } else {
        None
    }
}

async fn find_highlight_server(
    state: &crate::AppState,
    highlight_id: &str,
) -> Result<crate::source::FoundServer, String> {
    let client = state.api.client();
    match highlight_source(highlight_id) {
        Some(crate::source::FeedSource::CrexiFy) => {
            crate::crexify::find_highlight_server(&client, &state.cache_dir, highlight_id).await
        }
        Some(crate::source::FeedSource::MaxLiv) => {
            crate::maxliv::find_highlight_server(&client, &state.cache_dir, highlight_id).await
        }
        Some(crate::source::FeedSource::PlayZ) => {
            crate::playz::find_highlight_server(&client, &state.cache_dir, highlight_id).await
        }
        Some(crate::source::FeedSource::Meda) => {
            crate::meda::find_highlight_server(&client, &state.cache_dir, highlight_id).await
        }
        Some(crate::source::FeedSource::LivXow) => {
            crate::livxow::find_highlight_server(&client, &state.cache_dir, highlight_id).await
        }
        _ => Err(format!("unknown highlight id {highlight_id}")),
    }
}

/// Resolve one highlight to its playable URL + headers for the
/// downloader (`highlight::download_highlight`), without
/// registering a proxy session. The URL and headers are never
/// logged; a successful resolve refreshes the last-good link and
/// a failed one falls back to it, exactly like playback.
pub(crate) async fn resolve_highlight_url_detached(
    state: &crate::AppState,
    highlight_id: &str,
) -> Result<(String, HashMap<String, String>), String> {
    let source = highlight_source(highlight_id)
        .ok_or_else(|| format!("unknown highlight id {highlight_id}"))?;
    let key = format!("{}:highlight:{highlight_id}", source_key(source));
    let attempt = async {
        let found = find_highlight_server(state, highlight_id).await?;
        if !found.server.has_url() {
            return Err("highlight has no playable http(s) URL".to_string());
        }
        let headers = found.server.headers();
        let (url, drm) = extract_drm(found.server.url.trim());
        save_last_good(state, &key, &url, &headers, &found.title, "mp4", &drm);
        Ok::<_, String>((url, headers))
    }
    .await;
    match attempt {
        Ok(pair) => Ok(pair),
        Err(e) => match crate::last_good::load_stream(&state.cache_dir, &key) {
            Some(entry) => Ok((entry.url, entry.headers)),
            None => Err(e),
        },
    }
}

/// Resolve one highlight to a loopback proxy URL. A downloaded
/// highlight (see `highlight.rs`) plays from local disk through
/// the proxy's `/file` route; otherwise the selected source's
/// server streams, with the last-good link as fallback.
#[tauri::command]
pub async fn resolve_highlight(
    state: State<'_, crate::AppState>,
    highlight_id: String,
) -> Result<ResolveResult, String> {
    if let Some(path) = crate::highlight::cached_highlight_path(&state.cache_dir, &highlight_id) {
        crate::highlight::touch_highlight(&path);
        let (proxy_url, _token) = hls::register_file_session(&state.proxy, path);
        return Ok(ResolveResult {
            proxy_url,
            title: String::new(),
            stream_type: "mp4".to_string(),
            kind: StreamKind::Mp4.as_str().to_string(),
            drm: None,
        });
    }
    let source = highlight_source(&highlight_id)
        .ok_or_else(|| format!("unknown highlight id {highlight_id}"))?;
    let key = format!("{}:highlight:{highlight_id}", source_key(source));
    let fresh = async {
        let found = find_highlight_server(&state, &highlight_id).await?;
        resolve_found_server(&state, found, &key).await
    }
    .await;
    match fresh {
        Ok(result) => Ok(result),
        Err(e) => last_good_result(&state, &[key], e).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drm_url_extraction() {
        // Synthetic fixtures only (fake hex kid/key, fake host).
        let kid = "0123456789abcdef0123456789abcdef";
        let key = "fedcba9876543210fedcba9876543210";
        let pair = DrmKeyPair {
            kid: kid.to_string(),
            key: key.to_string(),
        };
        // Observed form: the query IS the `|...` block (`|` = %7C),
        // plus an unrelated User-Agent param that must survive.
        let url = format!(
            "https://example.invalid/live/manifest.mpd?%7CdrmScheme=clearkey&drmLicense={kid}:{key}&User-Agent=Chrome%2F120"
        );
        let (clean, drm) = extract_drm(&url);
        assert_eq!(
            clean,
            "https://example.invalid/live/manifest.mpd?User-Agent=Chrome%2F120"
        );
        assert_eq!(
            drm,
            Some(DrmInfo {
                scheme: "clearkey".to_string(),
                keys: vec![pair.clone()],
            })
        );
        // No DRM params: untouched, None.
        let plain = "https://example.invalid/live/manifest.mpd?token=abc&x=1";
        assert_eq!(extract_drm(plain), (plain.to_string(), None));
        // Widevine: scheme recorded, no keys, params stripped.
        let wv = "https://example.invalid/live/manifest.mpd?%7CdrmScheme=widevine&drmLicense=https%3A%2F%2Fexample.invalid%2Flicense";
        let (clean, drm) = extract_drm(wv);
        assert_eq!(clean, "https://example.invalid/live/manifest.mpd");
        assert_eq!(
            drm,
            Some(DrmInfo {
                scheme: "widevine".to_string(),
                keys: vec![],
            })
        );
        // Bare `|...` suffix on a URL with no query string.
        let bare = format!(
            "https://example.invalid/live/manifest.mpd|drmScheme=clearkey&drmLicense={kid}:{key}"
        );
        let (clean, drm) = extract_drm(&bare);
        assert_eq!(clean, "https://example.invalid/live/manifest.mpd");
        assert_eq!(
            drm,
            Some(DrmInfo {
                scheme: "clearkey".to_string(),
                keys: vec![pair.clone()],
            })
        );
        // `|` embedded in a param value.
        let emb = format!(
            "https://example.invalid/live/manifest.mpd?token=abc%7CdrmScheme=clearkey&drmLicense={kid}:{key}"
        );
        let (clean, drm) = extract_drm(&emb);
        assert_eq!(clean, "https://example.invalid/live/manifest.mpd?token=abc");
        assert_eq!(drm.as_ref().map(|d| d.keys.len()), Some(1));
        // A `|` in an unrelated value, with no DRM tail, is data:
        // the URL must survive byte-for-byte.
        let data_pipe = "https://example.invalid/live/manifest.mpd?token=ab%7Ccd";
        assert_eq!(extract_drm(data_pipe), (data_pipe.to_string(), None));
        // Multiple comma-separated pairs, and case-insensitive
        // scheme/keys (upper-case hex normalises to lower-case).
        let kid2 = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        let key2 = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
        let multi = format!(
            "https://example.invalid/x.mpd?%7CDRMSCHEME=ClearKey&DRMLICENSE={}:{}%2C{}:{}",
            kid.to_ascii_uppercase(),
            key.to_ascii_uppercase(),
            kid2,
            key2
        );
        let (clean, drm) = extract_drm(&multi);
        assert_eq!(clean, "https://example.invalid/x.mpd");
        assert_eq!(
            drm,
            Some(DrmInfo {
                scheme: "clearkey".to_string(),
                keys: vec![
                    pair.clone(),
                    DrmKeyPair {
                        kid: kid2.to_string(),
                        key: key2.to_string(),
                    }
                ],
            })
        );
        // Malformed license: URL untouched, no DRM (same as today's
        // no-DRM path, never a changed fetch).
        let badlic = "https://example.invalid/x.mpd?%7CdrmScheme=clearkey&drmLicense=nothex";
        assert_eq!(extract_drm(badlic), (badlic.to_string(), None));
        // Blank scheme: plain source, untouched.
        let blanks = "https://example.invalid/x.mpd?%7CdrmScheme=&drmLicense=abc";
        assert_eq!(extract_drm(blanks), (blanks.to_string(), None));
        // Fragment is preserved on the cleaned URL.
        let frag = format!(
            "https://example.invalid/x.mpd?%7CdrmScheme=clearkey&drmLicense={kid}:{key}#frag"
        );
        let (clean, drm) = extract_drm(&frag);
        assert_eq!(clean, "https://example.invalid/x.mpd#frag");
        assert!(drm.is_some());
        // Bare key + explicit key id fallback.
        let bare_key = format!(
            "https://example.invalid/x.mpd?%7CdrmScheme=clearkey&drmKey={key}&drmKeyId={kid}"
        );
        let (clean, drm) = extract_drm(&bare_key);
        assert_eq!(clean, "https://example.invalid/x.mpd");
        assert_eq!(
            drm,
            Some(DrmInfo {
                scheme: "clearkey".to_string(),
                keys: vec![pair],
            })
        );
    }

    #[test]
    fn sniff_evidence_helpers() {
        assert_eq!(
            kind_from_content_type("application/dash+xml; charset=utf-8"),
            Some(StreamKind::Dash)
        );
        assert_eq!(
            kind_from_content_type("application/vnd.apple.mpegurl"),
            Some(StreamKind::Hls)
        );
        assert_eq!(kind_from_content_type("video/mp4"), Some(StreamKind::Mp4));
        assert_eq!(kind_from_content_type("video/mp2t"), Some(StreamKind::Ts));
        assert_eq!(kind_from_content_type("application/octet-stream"), None);
        assert_eq!(kind_from_hint("dash"), StreamKind::Dash);
        assert_eq!(kind_from_hint("hls"), StreamKind::Hls);
        assert_eq!(kind_from_hint(""), StreamKind::Unknown);
    }

    async fn sniff_fixture(
        ranged: (u16, &'static str, &'static str),
        plain: (u16, &'static str, &'static str),
    ) -> String {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else {
                    break;
                };
                tokio::spawn(async move {
                    let mut buf = [0u8; 4096];
                    let n = sock.read(&mut buf).await.unwrap_or(0);
                    let head = String::from_utf8_lossy(&buf[..n]).to_ascii_lowercase();
                    let (status, ctype, body) = if head.contains("range:") {
                        ranged
                    } else {
                        plain
                    };
                    let reason = if status == 200 { "OK" } else { "Error" };
                    let resp = format!(
                        "HTTP/1.1 {status} {reason}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                });
            }
        });
        format!("http://127.0.0.1:{port}/stream")
    }

    fn sniff_test_client() -> reqwest::Client {
        reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("test client builds")
    }

    #[tokio::test]
    async fn sniff_retries_without_range_and_uses_body() {
        // Host 403s Range requests; the plain retry serves an MPD.
        // The "hls" channel hint must not win over the real body.
        let url = sniff_fixture(
            (403, "text/plain", "no ranges"),
            (
                200,
                "application/octet-stream",
                "<?xml version=\"1.0\"?>\n<MPD></MPD>",
            ),
        )
        .await;
        let kind = sniff_kind(&sniff_test_client(), &url, &HashMap::new(), "hls").await;
        assert_eq!(kind, StreamKind::Dash);
    }

    #[tokio::test]
    async fn sniff_fetch_failure_is_unknown_not_the_hint() {
        // Both fetches fail: Unknown, never the default "hls" hint.
        let url = sniff_fixture((404, "text/plain", "gone"), (404, "text/plain", "gone")).await;
        let kind = sniff_kind(&sniff_test_client(), &url, &HashMap::new(), "hls").await;
        assert_eq!(kind, StreamKind::Unknown);
    }

    #[tokio::test]
    async fn sniff_uses_content_type_when_body_inconclusive() {
        let url = sniff_fixture(
            (200, "application/dash+xml", "not a manifest body"),
            (200, "application/dash+xml", "not a manifest body"),
        )
        .await;
        let kind = sniff_kind(&sniff_test_client(), &url, &HashMap::new(), "hls").await;
        assert_eq!(kind, StreamKind::Dash);
        // Successful but fully inconclusive: the hint is the last
        // resort, as before.
        let url = sniff_fixture(
            (200, "application/octet-stream", "???"),
            (200, "application/octet-stream", "???"),
        )
        .await;
        let kind = sniff_kind(&sniff_test_client(), &url, &HashMap::new(), "mp4").await;
        assert_eq!(kind, StreamKind::Mp4);
    }

}
