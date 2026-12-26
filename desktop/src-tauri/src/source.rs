//! Shared stream-server model and source selection for the live
//! sources (CrexiFy TV, MaxLIV, PlayZ TV, MEDA+, LivXow).
//!
//! A source's list build hands the resolver a [`FoundServer`]: the
//! playable URL plus request headers and optional ClearKey material.
//! The resolver in `resolve.rs` registers that as a loopback proxy
//! session, so the URL/keys never leave Rust memory.

// ---------------------------------------------------------------------------
// Source selection (shared by feeds.rs / resolve.rs / net.rs)
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum FeedSource {
    CrexiFy,
    MaxLiv,
    PlayZ,
    Meda,
    LivXow,
}

/// Parse a command's optional `source` argument. `None` / `""`
/// mean the PlayZ TV default; anything unknown is a
/// clear error rather than a silent fallback to the wrong source.
pub(crate) fn parse_source(source: Option<&str>) -> Result<FeedSource, String> {
    match source.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        // No source named: PlayZ TV, the app default since
        // v0.4.33 (the frontend always passes its saved source;
        // this only covers a missing/empty argument).
        None | Some("") | Some("playz") => Ok(FeedSource::PlayZ),
        Some("crexify") => Ok(FeedSource::CrexiFy),
        Some("maxliv") => Ok(FeedSource::MaxLiv),
        Some("meda") => Ok(FeedSource::Meda),
        Some("livxow") => Ok(FeedSource::LivXow),
        Some(other) => Err(format!(
            "unknown source \"{other}\" (expected \"crexify\", \"maxliv\", \"playz\", \"meda\" or \"livxow\")"
        )),
    }
}

/// One playable server entry from a source list. `url`, `kid` and
/// `key` are secrets in the same sense as resolved stream URLs:
/// never logged, never serialized to the frontend.
#[derive(Clone)]
#[allow(dead_code)]
pub(crate) struct StreamServer {
    pub id: String,
    pub name: String,
    pub url: String,
    /// Raw source `type`: `hls` | `mpd` | `direct` (kept verbatim;
    /// mapped for the frontend by [`StreamServer::stream_type`]).
    pub kind_raw: String,
    /// Raw source `drmType`: `none` | `clearkey`.
    pub drm_type: String,
    pub kid: String,
    pub key: String,
    pub user_agent: String,
    pub referer: String,
    /// Optional `Cookie` header carried in the source link suffix
    /// (LivXow's Hotstar links carry an `hdntl` token this way).
    pub cookie: String,
}

impl StreamServer {
    /// Frontend stream type: `mpd` becomes `dash`; `hls` / `direct`
    /// pass through; an unknown/missing type is inferred from the
    /// URL extension, defaulting to `direct`.
    pub(crate) fn stream_type(&self) -> String {
        match self.kind_raw.trim().to_ascii_lowercase().as_str() {
            "hls" | "m3u8" => "hls".to_string(),
            "mpd" | "dash" => "dash".to_string(),
            "direct" => "direct".to_string(),
            _ => match url_extension(&self.url).as_deref() {
                Some("m3u8") => "hls".to_string(),
                Some("mpd") => "dash".to_string(),
                _ => "direct".to_string(),
            },
        }
    }

    /// Hint handed to `resolve::sniff_kind`. For `direct` servers the
    /// URL extension refines the hint (`mp4` / `ts` / manifest
    /// extensions), so an inconclusive sniff still lands on the
    /// right engine; the sniffed body always wins over the hint.
    pub(crate) fn resolve_hint(&self) -> String {
        let stream_type = self.stream_type();
        if stream_type != "direct" {
            return stream_type;
        }
        match url_extension(&self.url).as_deref() {
            Some("mp4") | Some("m4v") | Some("mov") => "mp4".to_string(),
            Some("ts") => "ts".to_string(),
            Some("m3u8") => "hls".to_string(),
            Some("mpd") => "dash".to_string(),
            _ => "direct".to_string(),
        }
    }

    /// Request headers for playback/probing: `Referer` and
    /// `User-Agent` when the source provides them, plus `Origin`
    /// derived from the referer (header-gated hosts commonly check
    /// it). Values that are not valid header values are dropped
    /// rather than sent — payloads are untrusted input.
    pub(crate) fn headers(&self) -> std::collections::HashMap<String, String> {
        let mut headers = std::collections::HashMap::new();
        let explicit_referer = self.referer.trim();
        // Fallback chain: Tapmad's site referer when its CDN is detected,
        // else the stream URL's own origin. A plain browser UA with no
        // Referer is a 403 on several hotlink-protected CDNs; a same-origin
        // Referer/Origin is what their own player sends. An explicit link
        // referer always wins.
        let fallback_referer = if explicit_referer.is_empty() {
            default_referer_for_url(&self.url)
                .map(str::to_string)
                .or_else(|| origin_for_url(&self.url))
        } else {
            None
        };
        let referer = fallback_referer.as_deref().unwrap_or(explicit_referer);
        if !referer.is_empty() && is_valid_header_value(referer) {
            headers.insert("Referer".to_string(), referer.to_string());
            if let Some(origin) = origin_of(referer) {
                headers.insert("Origin".to_string(), origin);
            }
        }
        let user_agent = self.user_agent.trim();
        if !user_agent.is_empty() && is_valid_header_value(user_agent) {
            headers.insert("User-Agent".to_string(), user_agent.to_string());
        }
        let cookie = self.cookie.trim();
        if !cookie.is_empty() && is_valid_header_value(cookie) {
            headers.insert("Cookie".to_string(), cookie.to_string());
        }
        headers
    }

    /// ClearKey `(kid, key)` when `drmType` is `clearkey` (or
    /// missing with the pair present) and both halves are exactly
    /// 32 hex chars (normalized to lowercase). Anything else yields
    /// `None` — a malformed pair behaves like no DRM instead of
    /// feeding garbage to the player.
    pub(crate) fn clearkey_pair(&self) -> Option<(String, String)> {
        let drm_type = self.drm_type.trim();
        if !drm_type.is_empty() && !drm_type.eq_ignore_ascii_case("clearkey") {
            return None;
        }
        let kid = self.kid.trim().to_ascii_lowercase();
        let key = self.key.trim().to_ascii_lowercase();
        if is_hex32(&kid) && is_hex32(&key) {
            Some((kid, key))
        } else {
            None
        }
    }

    /// True when the server carries a playable http(s) URL.
    pub(crate) fn has_url(&self) -> bool {
        let url = self.url.trim();
        url.len() > 7
            && (url[..7].eq_ignore_ascii_case("http://")
                || (url.len() > 8 && url[..8].eq_ignore_ascii_case("https://")))
    }
}

/// A server found for resolve, with the title the resolve result
/// should carry (server name for events, channel name for channels).
pub(crate) struct FoundServer {
    pub server: StreamServer,
    pub title: String,
}

fn is_hex32(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

fn is_valid_header_value(value: &str) -> bool {
    reqwest::header::HeaderValue::from_str(value).is_ok()
}

/// Host-gated CDN referer fallback. The real host rules live in the
/// private VertexTV-Sources overlay; this public stub has none.
pub(crate) fn default_referer_for_url(_url: &str) -> Option<&'static str> {
    None
}

/// `scheme://host[:port]` for a stream URL, used as the last-resort
/// Referer/Origin fallback for hotlink-protected CDNs.
pub(crate) fn origin_for_url(url: &str) -> Option<String> {
    let parsed = url::Url::parse(url.trim()).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return None;
    }
    Some(parsed.origin().ascii_serialization())
}

/// `scheme://host[:port]` for an http(s) referer, else `None`.
fn origin_of(referer: &str) -> Option<String> {
    let parsed = url::Url::parse(referer).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return None;
    }
    Some(parsed.origin().ascii_serialization())
}

/// Lowercase file extension of a URL's last path segment, ignoring
/// query/fragment and any `|drm...` player-directive suffix.
pub(crate) fn url_extension(url: &str) -> Option<String> {
    let head = url
        .split(['?', '#', '|'])
        .next()
        .unwrap_or("")
        .trim_end_matches('/');
    let segment = head.rsplit('/').next()?;
    let (_, ext) = segment.rsplit_once('.')?;
    if ext.is_empty() || ext.len() > 8 || !ext.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return None;
    }
    Some(ext.to_ascii_lowercase())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(url: &str, referer: &str) -> StreamServer {
        StreamServer {
            id: String::new(),
            name: String::new(),
            url: url.to_string(),
            kind_raw: "hls".to_string(),
            drm_type: "none".to_string(),
            kid: String::new(),
            key: String::new(),
            user_agent: String::new(),
            referer: referer.to_string(),
            cookie: String::new(),
        }
    }

    #[test]
    fn referer_fallbacks() {
        // Explicit link Referer wins; otherwise same-origin fallback.
        let h = server("https://example.com/x.m3u8", "https://referer.example/").headers();
        assert_eq!(h.get("Referer").map(String::as_str), Some("https://referer.example/"));
        let h = server("https://example.com/x.m3u8", "").headers();
        assert_eq!(h.get("Referer").map(String::as_str), Some("https://example.com"));
        assert_eq!(h.get("Origin").map(String::as_str), Some("https://example.com"));
        assert_eq!(default_referer_for_url("https://example.com/x.m3u8"), None);
        let mut h = server("https://example.com/x.m3u8", "");
        h.cookie = "session=abc=def".to_string();
        assert_eq!(h.headers().get("Cookie").map(String::as_str), Some("session=abc=def"));
    }

    #[test]
    fn parse_source_values() {
        assert_eq!(parse_source(None).unwrap(), FeedSource::PlayZ);
        assert_eq!(parse_source(Some("")).unwrap(), FeedSource::PlayZ);
        assert_eq!(parse_source(Some("crexify")).unwrap(), FeedSource::CrexiFy);
        assert_eq!(parse_source(Some("maxliv")).unwrap(), FeedSource::MaxLiv);
        assert_eq!(parse_source(Some("playz")).unwrap(), FeedSource::PlayZ);
        assert_eq!(parse_source(Some("meda")).unwrap(), FeedSource::Meda);
        assert_eq!(parse_source(Some(" LivXow ")).unwrap(), FeedSource::LivXow);
        assert!(parse_source(Some("vertex")).is_err());
        assert!(parse_source(Some("unknown-source")).is_err());
    }
}