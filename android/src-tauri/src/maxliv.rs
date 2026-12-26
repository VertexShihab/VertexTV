//! MaxLIV source stub (public repo).
//!
//! The real MaxLIV module lives in the private VertexTV-Sources repo
//! (source endpoints and keys are not public). CI checks that repo out
//! with a read-only deploy key and copies the real module over this
//! stub before building, so shipped builds behave exactly as before.
//! A build from this public tree alone compiles, but this source
//! reports itself unavailable.

use crate::feeds::LiveEventsResult;
use crate::source::FoundServer;
use serde_json::Value;
use std::path::Path;

pub(crate) const ID_PREFIX: &str = "maxliv:";
#[allow(dead_code)]
pub(crate) const API_BASE: &str = "";

fn unavailable<T>() -> Result<T, String> {
    Err("This source is not included in this build".to_string())
}

#[allow(dead_code)]
pub(crate) fn api_base(_cache_dir: &Path) -> String {
    String::new()
}

pub(crate) fn clear_cache() {}

pub(crate) async fn live_events(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _force: bool,
) -> Result<LiveEventsResult, String> {
    unavailable()
}

pub(crate) async fn channels(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _force: bool,
) -> Result<Value, String> {
    unavailable()
}

pub(crate) async fn category_channels(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _list: &str,
    _cat_idx: usize,
) -> Result<Value, String> {
    unavailable()
}

pub(crate) async fn highlights(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _force: bool,
) -> Result<Value, String> {
    unavailable()
}

pub(crate) async fn refresh(
    _client: &reqwest::Client,
    _cache_dir: &Path,
) -> Result<Value, String> {
    unavailable()
}

pub(crate) async fn find_event_server(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _event_id: &str,
    _stream_id: &str,
) -> Result<FoundServer, String> {
    unavailable()
}

pub(crate) async fn find_channel_server(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _channel_id: &str,
    _stream_index: u32,
) -> Result<FoundServer, String> {
    unavailable()
}

pub(crate) async fn find_highlight_server(
    _client: &reqwest::Client,
    _cache_dir: &Path,
    _highlight_id: &str,
) -> Result<FoundServer, String> {
    unavailable()
}
