//! Last-good persistence: resolved stream links and IPTV
//! playlists/catalogs, kept on disk so an upstream removal, change
//! or outage does not blank playback or lists that worked before.
//! Never-delete rule (ported from the Android app's `lastgood.rs`):
//! a refresh/import only ADDS — fresh entries lead, older different
//! links stay behind them under `#lastgood` keys, and catalog unions
//! never drop items. The only removals left are the stream-store
//! safety cap (oldest first) and the user's own manual playlist
//! delete. This module also owns the user-initiated backup
//! export/import bundle (see the export section below).
//!
//! Exposure design (this deliberately supersedes the old
//! "resolved URLs are never written to disk" rule, at the user's
//! direction, with the exposure kept as small as that allows):
//!
//! * Everything saved here that can contain a stream URL or key
//!   material (resolved stream links + headers + ClearKey pairs,
//!   IPTV catalogs) is encrypted at rest with
//!   AES-256-GCM under a random per-install key. The key lives in
//!   its own file (`vertex_last_good.key`) in the app-data dir; the
//!   ciphertext files carry no plaintext URL, header or key, so
//!   casually reading / syncing / backing up one file exposes
//!   nothing. This is not protection against an attacker who can
//!   read the whole app-data dir as the user (the key is there too,
//!   exactly like the Xtream passwords in `vertex_iptv.json`) — it
//!   keeps secrets out of plaintext at rest, nothing more is
//!   claimed.
//! * Files are written atomically (temp file in the same dir,
//!   fsync, rename) so a crash mid-write can never corrupt the
//!   previous last-good copy, and restricted to owner-only
//!   permissions on Unix (`0600`); on Windows they inherit the
//!   per-user `%APPDATA%` profile ACL, the same trust level as the
//!   existing playlist/device files.
//! * Nothing here is ever returned to the frontend, logged, or put
//!   in an error message. Callers hand a loaded stream link straight
//!   to the loopback proxy registration, so the frontend still only
//!   ever sees `http://127.0.0.1:<port>/hls?token=…`.
//! * Every encrypted blob has a `.bak` mirror refreshed on each
//!   save, so a corrupt/truncated main file recovers from the
//!   backup instead of starting empty (which the next refresh
//!   would then persist over the loss).
//! * Entries are safety-capped only (see the constants below):
//!   no age expiry — an ended match or an old stream link stays
//!   until new data for it arrives or a cap trims the tail. A
//!   saved link whose upstream token has since expired simply
//!   fails playback the same way a fresh resolve failure would
//!   have — trying it beats giving up.

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

/// Per-install encryption key file (32 random bytes, owner-only).
const KEY_FILE: &str = "vertex_last_good.key";
/// Encrypted stream-link store (one JSON map, see [`StreamEntry`]).
const STREAMS_FILE: &str = "vertex_last_good_streams.lg";
/// Blob format magic + version: `VLG1` || 12-byte nonce || GCM ct.
const MAGIC: &[u8; 4] = b"VLG1";
/// Refuse to read/write a blob larger than this (a real IPTV
/// catalog is a few MB; this only guards against a corrupt or
/// hostile file exhausting memory).
const MAX_BLOB_BYTES: usize = 64 * 1024 * 1024;
/// Most stream links kept; beyond this safety cap the oldest are
/// trimmed. There is deliberately no age expiry: a loaded link is
/// never deleted by time, only superseded by a newer link for the
/// same channel/match (the old one is kept behind it, see
/// `upsert_stream`) or trimmed by this cap.
pub(crate) const MAX_STREAM_ENTRIES: usize = 2000;
/// A re-save of identical content younger than this is skipped, so
/// replaying the same channel does not rewrite the store each time
/// (the entry's age still refreshes on the first play after it).
const RESAVE_SKIP_SECS: u64 = 6 * 3600;
const MAX_URL_LEN: usize = 8192;
const MAX_TITLE_LEN: usize = 512;
const MAX_HEADERS: usize = 16;

pub(crate) fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

// ---------------------------------------------------------------------------
// Atomic, owner-only file writes
// ---------------------------------------------------------------------------

/// Write `bytes` to `path` atomically (temp file + fsync + rename)
/// with owner-only permissions on Unix. Used for every last-good
/// file and for the pre-existing state files that carry secrets or
/// last-good data (feed caches, playlists, device state), so a
/// crash or power loss mid-write leaves the previous copy intact
/// instead of a truncated file that parses as "nothing saved".
pub(crate) fn atomic_write_restricted(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    std::fs::create_dir_all(dir)?;
    // Unique temp name in the same directory (rename must stay on
    // one filesystem); the pid + random suffix keep concurrent
    // writers from clobbering each other's temp file.
    let mut suffix = [0u8; 6];
    rand::thread_rng().fill_bytes(&mut suffix);
    let tmp = dir.join(format!(
        ".{}.tmp-{}-{}",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("state"),
        std::process::id(),
        hex::encode(suffix)
    ));
    let write = (|| -> std::io::Result<()> {
        let mut opts = std::fs::OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut file = opts.open(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&tmp, path)?;
        // The rename replaced any previous file; re-assert owner-only
        // in case the temp file somehow landed with wider mode.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(())
    })();
    if write.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    write
}

/// Read a whole file, refusing anything over `max` bytes. `None` on
/// any failure (missing, unreadable, too large) — last-good data is
/// a fallback, never a reason to error.
fn read_capped(path: &Path, max: usize) -> Option<Vec<u8>> {
    let meta = std::fs::metadata(path).ok()?;
    if meta.len() > max as u64 {
        return None;
    }
    std::fs::read(path).ok().filter(|b| b.len() <= max)
}

// ---------------------------------------------------------------------------
// Encrypted JSON blobs
// ---------------------------------------------------------------------------

/// The per-install key, created on first use. An existing key file
/// that is not exactly 32 bytes disables persistence (`None`)
/// rather than being overwritten: overwriting would silently make
/// every saved blob unreadable, while `None` just means "no
/// last-good" until the user removes the bad file. Never logged.
fn load_or_create_key(cache_dir: &Path) -> Option<[u8; 32]> {
    // Serialized: two concurrent first saves (matches +
    // channels land together) must not each generate a key and
    // have one blob encrypted under the losing one.
    static KEY_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    let _guard = KEY_LOCK.get_or_init(|| Mutex::new(())).lock().unwrap();
    let path = cache_dir.join(KEY_FILE);
    match read_capped(&path, 64) {
        Some(bytes) => bytes.try_into().ok(),
        None => {
            if path.exists() {
                return None;
            }
            let mut key = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut key);
            atomic_write_restricted(&path, &key).ok()?;
            Some(key)
        }
    }
}

/// Encrypt one JSON value into the blob format. The file name is
/// the GCM additional authenticated data, so a blob cannot be
/// swapped into another slot (e.g. a catalog over the stream
/// store) and still decrypt. Pure given key + nonce (unit-tested).
fn encrypt_blob(key: &[u8; 32], aad: &str, nonce: &[u8; 12], plain: &[u8]) -> Option<Vec<u8>> {
    let cipher = Aes256Gcm::new_from_slice(key).ok()?;
    let ct = cipher
        .encrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: plain,
                aad: aad.as_bytes(),
            },
        )
        .ok()?;
    let mut out = Vec::with_capacity(MAGIC.len() + nonce.len() + ct.len());
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(nonce);
    out.extend_from_slice(&ct);
    Some(out)
}

/// Inverse of [`encrypt_blob`]. Any tampering, wrong key, wrong
/// slot or truncation yields `None`, never partial plaintext.
fn decrypt_blob(key: &[u8; 32], aad: &str, blob: &[u8]) -> Option<Vec<u8>> {
    if blob.len() <= MAGIC.len() + 12 || &blob[..MAGIC.len()] != MAGIC {
        return None;
    }
    let (nonce, ct) = blob[MAGIC.len()..].split_at(12);
    let cipher = Aes256Gcm::new_from_slice(key).ok()?;
    cipher
        .decrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: ct,
                aad: aad.as_bytes(),
            },
        )
        .ok()
}

// ---------------------------------------------------------------------------
// Background persistence queue
// ---------------------------------------------------------------------------
//
// Disk persistence (encrypt + fsync + rename of multi-MB payloads)
// must not sit on the async load path. Jobs run on one dedicated
// thread in enqueue (FIFO) order, so two saves of the same slot can
// never land out of order and an older copy can never overwrite a
// newer one. Callers update their in-memory state synchronously
// before enqueueing, so in-process semantics are unchanged; only
// the disk landing is deferred (by milliseconds in practice).

type PersistJob = Box<dyn FnOnce() + Send>;

fn persist_sender() -> &'static Mutex<std::sync::mpsc::Sender<PersistJob>> {
    static SENDER: OnceLock<Mutex<std::sync::mpsc::Sender<PersistJob>>> = OnceLock::new();
    SENDER.get_or_init(|| {
        let (tx, rx) = std::sync::mpsc::channel::<PersistJob>();
        std::thread::Builder::new()
            .name("vertex-persist".to_string())
            .spawn(move || {
                while let Ok(job) = rx.recv() {
                    job();
                }
            })
            .expect("persist thread spawns");
        Mutex::new(tx)
    })
}

/// Enqueue one persistence job on the background writer thread.
/// Never blocks on disk I/O; the job runs after every job enqueued
/// before it.
pub(crate) fn spawn_persist(job: impl FnOnce() + Send + 'static) {
    let _ = persist_sender().lock().unwrap().send(Box::new(job));
}

/// Wait until every persistence job enqueued so far has landed.
/// Barrier for the background writer (backup export/import flush
/// first so queued last-good writes are on disk before reading).
pub(crate) fn flush_persist_queue() {
    let (tx, rx) = std::sync::mpsc::sync_channel::<()>(0);
    spawn_persist(move || {
        let _ = tx.send(());
    });
    let _ = rx.recv();
}

/// Content hash of the last copy known to be on disk per slot, so
/// re-persisting an unchanged payload (the common feed / IPTV
/// catalog refresh outcome) skips the encrypt + fsync entirely.
/// Seeded by `get_json`, updated by a successful `put_json`,
/// dropped by `delete_blob`. The saved-at time of the on-disk copy
/// then stays at when that content first landed, which is the age
/// a stale fallback honestly reports.
fn persisted_hashes() -> &'static Mutex<HashMap<(PathBuf, String), [u8; 32]>> {
    static HASHES: OnceLock<Mutex<HashMap<(PathBuf, String), [u8; 32]>>> = OnceLock::new();
    HASHES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Per-slot generation, bumped by `delete_blob`: a background
/// persist enqueued before a delete (e.g. a playlist removed while
/// its catalog write was queued) must not resurrect the slot.
fn slot_generations() -> &'static Mutex<HashMap<(PathBuf, String), u64>> {
    static GENS: OnceLock<Mutex<HashMap<(PathBuf, String), u64>>> = OnceLock::new();
    GENS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Current generation of a slot (see `slot_generations`). Capture
/// it when enqueueing background work that will call
/// `put_json_at_generation`, so a delete in between cancels it.
pub(crate) fn slot_generation(cache_dir: &Path, name: &str) -> u64 {
    slot_generations()
        .lock()
        .unwrap()
        .get(&(cache_dir.to_path_buf(), name.to_string()))
        .copied()
        .unwrap_or(0)
}

/// Persist `data` as the last-good copy in slot `name` (a plain
/// file name inside the app-data dir). Best-effort: returns whether
/// it landed (or was already on disk unchanged); failure never
/// breaks the load that produced `data`.
pub(crate) fn put_json(cache_dir: &Path, name: &str, data: &serde_json::Value) -> bool {
    let Ok(data_bytes) = serde_json::to_vec(data) else {
        return false;
    };
    let hash: [u8; 32] = Sha256::digest(&data_bytes).into();
    let slot = (cache_dir.to_path_buf(), name.to_string());
    if persisted_hashes().lock().unwrap().get(&slot) == Some(&hash)
        && cache_dir.join(name).exists()
        && cache_dir.join(backup_name(name)).exists()
    {
        return true;
    }
    // Same envelope shape as before, built around the already
    // serialized data so the payload is serialized once.
    let mut plain = Vec::with_capacity(data_bytes.len() + 32);
    plain.extend_from_slice(format!("{{\"saved_at\":{},\"data\":", now_secs()).as_bytes());
    plain.extend_from_slice(&data_bytes);
    plain.push(b'}');
    if plain.len() > MAX_BLOB_BYTES {
        eprintln!("[vertex] last-good {name} too large to persist, skipped");
        return false;
    }
    let Some(key) = load_or_create_key(cache_dir) else {
        return false;
    };
    let mut nonce = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce);
    let Some(blob) = encrypt_blob(&key, name, &nonce, &plain) else {
        return false;
    };
    let landed = atomic_write_restricted(&cache_dir.join(name), &blob).is_ok();
    if landed {
        // `.bak` mirror of the just-saved good state (same blob;
        // the AAD is the slot name, so it decrypts under `name`
        // regardless of which file it is read from).
        let _ = atomic_write_restricted(&cache_dir.join(backup_name(name)), &blob);
        persisted_hashes().lock().unwrap().insert(slot, hash);
    }
    landed
}

/// `put_json` on the background writer thread (see the queue docs
/// above). Takes ownership so no payload clone is needed. A delete
/// of the slot after enqueueing cancels the write.
pub(crate) fn put_json_background(cache_dir: PathBuf, name: String, data: serde_json::Value) {
    let generation = slot_generation(&cache_dir, &name);
    spawn_persist(move || {
        put_json_at_generation(&cache_dir, &name, &data, generation);
    });
}

/// `put_json_background` for an already-`Arc`-shared payload (the
/// merged feeds): no payload clone to enqueue.
#[allow(dead_code)]
pub(crate) fn put_json_background_arc(
    cache_dir: PathBuf,
    name: String,
    data: std::sync::Arc<serde_json::Value>,
) {
    let generation = slot_generation(&cache_dir, &name);
    spawn_persist(move || {
        put_json_at_generation(&cache_dir, &name, &data, generation);
    });
}

/// `put_json` that lands only if the slot has not been deleted
/// since `generation` was captured (see `slot_generation`).
pub(crate) fn put_json_at_generation(
    cache_dir: &Path,
    name: &str,
    data: &serde_json::Value,
    generation: u64,
) -> bool {
    slot_generation(cache_dir, name) == generation && put_json(cache_dir, name, data)
}

/// The `.bak` mirror file for a slot.
fn backup_name(name: &str) -> String {
    format!("{name}.bak")
}

/// The last-good copy in slot `name` and when it was saved, or
/// `None` when nothing usable is stored. The caller decides how
/// old is too old for its data; this only guarantees the copy was
/// written by this app under this install's key.
pub(crate) fn get_json(cache_dir: &Path, name: &str) -> Option<(serde_json::Value, u64)> {
    // Main file first, then the `.bak` mirror (main corrupt,
    // truncated, or missing after a crash mid-rename).
    let key = load_or_create_key(cache_dir)?;
    let plain = [name.to_string(), backup_name(name)]
        .iter()
        .find_map(|file| {
            let blob = read_capped(&cache_dir.join(file), MAX_BLOB_BYTES)?;
            decrypt_blob(&key, name, &blob)
        })?;
    let mut envelope: serde_json::Value = serde_json::from_slice(&plain).ok()?;
    let saved_at = envelope.get("saved_at")?.as_u64()?;
    // Take the data out of the envelope instead of cloning it.
    let data = envelope.as_object_mut()?.remove("data")?;
    // Seed the unchanged-content hash so the next refresh of the
    // same payload skips re-persisting it.
    if let Ok(data_bytes) = serde_json::to_vec(&data) {
        let hash: [u8; 32] = Sha256::digest(&data_bytes).into();
        persisted_hashes()
            .lock()
            .unwrap()
            .insert((cache_dir.to_path_buf(), name.to_string()), hash);
    }
    Some((data, saved_at))
}

/// Drop the last-good copy in slot `name` (playlist deleted).
/// Also cancels any background persist of the slot still queued,
/// and queues a removal behind any persist already in flight so
/// its rename cannot resurrect the slot after this returns. A
/// persist enqueued after the delete runs after that removal
/// (FIFO), so a re-added playlist's copy still lands.
pub(crate) fn delete_blob(cache_dir: &Path, name: &str) {
    let slot = (cache_dir.to_path_buf(), name.to_string());
    persisted_hashes().lock().unwrap().remove(&slot);
    *slot_generations().lock().unwrap().entry(slot).or_insert(0) += 1;
    let _ = std::fs::remove_file(cache_dir.join(name));
    let _ = std::fs::remove_file(cache_dir.join(backup_name(name)));
    let (dir, name) = (cache_dir.to_path_buf(), name.to_string());
    spawn_persist(move || {
        let _ = std::fs::remove_file(dir.join(&name));
        let _ = std::fs::remove_file(dir.join(backup_name(&name)));
    });
}

// ---------------------------------------------------------------------------
// Stream-link store
// ---------------------------------------------------------------------------

/// One saved stream link. `url` is the cleaned playable URL (DRM
/// directives already stripped into `drm`, the same split the
/// player path uses); `headers` are the request headers playback
/// needs; `title` / `stream_type` let a fallback resolve answer
/// with the same shape as a fresh one. Serialized only inside the
/// encrypted store — never sent to the frontend.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(crate) struct StreamEntry {
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub stream_type: String,
    /// ClearKey material as JSON (`resolve::DrmInfo` shape), kept
    /// opaque here so this module does not depend on resolve types.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drm: Option<serde_json::Value>,
    pub saved_at: u64,
}

/// A playable http(s) URL we are willing to persist and later hand
/// to the proxy: length-capped, no whitespace/control characters
/// (a saved value is untrusted input on the way back in).
fn valid_stream_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    url.len() <= MAX_URL_LEN
        && (lower.starts_with("http://") || lower.starts_with("https://"))
        && !url.chars().any(|c| c.is_control() || c == ' ')
}

/// Header name/value safe to replay through reqwest later (no
/// CR/LF injection, token-char names only). Applied on save and
/// again on load.
fn valid_header(name: &str, value: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b))
        && value.len() <= 2048
        && !value.chars().any(|c| c.is_control())
}

fn sanitize_entry(mut entry: StreamEntry) -> Option<StreamEntry> {
    if !valid_stream_url(&entry.url) {
        return None;
    }
    entry.headers.retain(|k, v| valid_header(k, v));
    if entry.headers.len() > MAX_HEADERS {
        entry.headers = entry.headers.into_iter().take(MAX_HEADERS).collect();
    }
    entry.title.truncate(MAX_TITLE_LEN);
    entry.stream_type.truncate(32);
    Some(entry)
}

/// Trim oldest-first until within the safety cap. No age expiry
/// (never-delete). Pure (unit-tested).
fn prune_streams(map: &mut BTreeMap<String, StreamEntry>, _now: u64) {
    while map.len() > MAX_STREAM_ENTRIES {
        let Some(oldest) = map
            .iter()
            .min_by_key(|(_, e)| e.saved_at)
            .map(|(k, _)| k.clone())
        else {
            break;
        };
        map.remove(&oldest);
    }
}

/// Insert/replace one entry. Returns true when the store changed
/// enough to be worth writing back (new key, different content, or
/// the same content re-saved after [`RESAVE_SKIP_SECS`]). Pure
/// (unit-tested).
fn upsert_stream(
    map: &mut BTreeMap<String, StreamEntry>,
    key: &str,
    entry: StreamEntry,
    now: u64,
) -> bool {
    if let Some(existing) = map.get(key) {
        let same_content = existing.url == entry.url
            && existing.headers == entry.headers
            && existing.title == entry.title
            && existing.stream_type == entry.stream_type
            && existing.drm == entry.drm;
        if same_content && now.saturating_sub(existing.saved_at) < RESAVE_SKIP_SECS {
            return false;
        }
        if existing.url != entry.url {
            // Never-delete: the superseded link stays behind the
            // new one under a `#lastgood` suffix key, so a later
            // resolve failure can still fall back to it.
            let old = existing.clone();
            let mut suffix = "#lastgood".to_string();
            let mut n = 2;
            loop {
                let candidate = format!("{key}{suffix}");
                match map.get(&candidate) {
                    None => {
                        map.insert(candidate, old);
                        break;
                    }
                    Some(prev) if prev.url == old.url => break,
                    Some(_) => {
                        suffix = format!("#lastgood-{n}");
                        n += 1;
                        if n > 8 {
                            break; // bounded chain; cap trims anyway
                        }
                    }
                }
            }
        }
    }
    map.insert(key.to_string(), entry);
    prune_streams(map, now);
    true
}

/// In-memory copy of the stream store per app-data dir (the app
/// uses one; tests use temp dirs). Loaded lazily from disk on
/// first use, written through on change. `Arc`-shared so a lookup
/// clones the pointer, not up to 2000 entries.
fn stream_cache() -> &'static Mutex<HashMap<PathBuf, std::sync::Arc<BTreeMap<String, StreamEntry>>>>
{
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, std::sync::Arc<BTreeMap<String, StreamEntry>>>>> =
        OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn load_streams(cache_dir: &Path) -> std::sync::Arc<BTreeMap<String, StreamEntry>> {
    let mut cache = stream_cache().lock().unwrap();
    if let Some(map) = cache.get(cache_dir) {
        return std::sync::Arc::clone(map);
    }
    let mut map: BTreeMap<String, StreamEntry> = get_json(cache_dir, STREAMS_FILE)
        .and_then(|(data, _)| serde_json::from_value(data).ok())
        .unwrap_or_default();
    // A hand-edited or partially corrupt store must not replay
    // anything the save path would have refused.
    map.retain(|_, e| sanitize_entry(e.clone()).is_some());
    prune_streams(&mut map, now_secs());
    let map = std::sync::Arc::new(map);
    cache.insert(cache_dir.to_path_buf(), std::sync::Arc::clone(&map));
    map
}

/// Save a successfully resolved stream link under `key`
/// (namespaced by the caller, e.g. `crexify:event:<id>:<stream>`).
/// The new link leads; any older different link for that
/// channel/match is kept behind it (`#lastgood` suffix keys).
/// Best-effort and silent about content: a failed save never
/// fails playback.
pub(crate) fn save_stream(cache_dir: &Path, key: &str, entry: StreamEntry) {
    let Some(entry) = sanitize_entry(entry) else {
        return;
    };
    let now = now_secs();
    // The in-memory store updates synchronously under the lock and
    // the disk write is enqueued (still under the lock) on the
    // FIFO persist queue, so two concurrent saves cannot land out
    // of order or drop each other's entry, and playback never
    // waits on encrypt + fsync.
    {
        let mut cache = stream_cache().lock().unwrap();
        let map = cache.entry(cache_dir.to_path_buf()).or_insert_with(|| {
            // First save before any load in this process: start
            // from disk so other entries are not lost. (The
            // entry API holds the lock; read the file directly
            // instead of via load_streams, which would deadlock.)
            let mut map: BTreeMap<String, StreamEntry> = get_json(cache_dir, STREAMS_FILE)
                .and_then(|(data, _)| serde_json::from_value(data).ok())
                .unwrap_or_default();
            map.retain(|_, e| sanitize_entry(e.clone()).is_some());
            std::sync::Arc::new(map)
        });
        // Copy-on-write: clones the map only if a lookup still
        // holds the previous Arc.
        if !upsert_stream(std::sync::Arc::make_mut(map), key, entry, now) {
            return;
        }
        if let Ok(data) = serde_json::to_value(&**map) {
            put_json_background(cache_dir.to_path_buf(), STREAMS_FILE.to_string(), data);
        }
    }
}

/// The saved link for `key`, if one exists. No age expiry.
pub(crate) fn load_stream(cache_dir: &Path, key: &str) -> Option<StreamEntry> {
    let map = load_streams(cache_dir);
    sanitize_entry(map.get(key)?.clone())
}

/// Every saved link for `key`, newest first: the current link,
/// then each superseded `#lastgood` link behind it. Resolve
/// fallback walks this list.
pub(crate) fn load_stream_variants(cache_dir: &Path, key: &str) -> Vec<StreamEntry> {
    let map = load_streams(cache_dir);
    let mut out = Vec::new();
    let mut seen_urls = std::collections::HashSet::new();
    let mut keys = vec![key.to_string(), format!("{key}#lastgood")];
    for n in 2..=8 {
        keys.push(format!("{key}#lastgood-{n}"));
    }
    for k in keys {
        if let Some(entry) = map.get(&k) {
            if seen_urls.insert(entry.url.clone()) {
                if let Some(entry) = sanitize_entry(entry.clone()) {
                    out.push(entry);
                }
            }
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Backup export / import of all loaded data
//
// Bundle shape (version 1, same as Android):
// {
//   "format": "vertextv-loaded-data",
//   "version": 1,
//   "exported_at": <unix seconds>,
//   "iptv_playlists": [ <stored playlist>, ... ],
//   "catalogs": { "<playlist_id>": { "fetched_at": n, "catalog": {...} } },
//   "stream_links": { "<key>": <saved stream entry>, ... }
// }
//
// SECRET WARNING: a bundle contains Xtream passwords, stream URLs,
// stream tokens and ClearKey material — everything the app normally
// never shows. It exists so the user can back up / move their loaded
// data; it must be treated like a password file: never logged,
// never shared publicly, never uploaded anywhere by the app. Export
// is user-initiated only. Import is merge-only (union everywhere):
// importing can add loaded data but can never delete or overwrite
// what is already on this computer.
// ---------------------------------------------------------------------------

const EXPORT_FORMAT: &str = "vertextv-loaded-data";
const EXPORT_VERSION: u64 = 1;
const MAX_IMPORT_BYTES: usize = 128 * 1024 * 1024;
const MAX_IMPORT_PLAYLISTS: usize = 1_000;
const MAX_IMPORT_CATALOGS: usize = 1_000;

fn build_export_bundle(
    cache_dir: &Path,
    now: u64,
    memory_catalogs: &[(String, std::sync::Arc<crate::iptv::IptvCatalog>, u64)],
) -> Value {
    json!({
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "exported_at": now,
        "iptv_playlists": crate::iptv::export_playlists_value(cache_dir),
        "catalogs": crate::iptv::export_catalogs_value(cache_dir, memory_catalogs),
        "stream_links": export_stream_links_value(cache_dir),
    })
}

/// Export every loaded datum as one JSON bundle string.
///
/// SECRET WARNING: the returned text contains playlist passwords,
/// stream URLs and tokens. The frontend must hand it straight to a
/// user-chosen file and never log, display, or transmit it.
#[tauri::command]
pub fn export_loaded_data(state: tauri::State<'_, crate::AppState>) -> Result<String, String> {
    // Land queued background last-good writes first, so the bundle
    // carries everything loaded in this session too.
    flush_persist_queue();
    let memory_catalogs: Vec<(String, std::sync::Arc<crate::iptv::IptvCatalog>, u64)> = state
        .iptv_catalogs
        .lock()
        .map(|cache| {
            cache
                .iter()
                .map(|(id, (catalog, at))| (id.clone(), std::sync::Arc::clone(catalog), *at))
                .collect()
        })
        .unwrap_or_default();
    let bundle = build_export_bundle(&state.cache_dir, now_secs(), &memory_catalogs);
    serde_json::to_string(&bundle).map_err(|_| "could not build the export".to_string())
}

/// Saved stream links as a JSON map (secret-bearing, bundle only).
fn export_stream_links_value(cache_dir: &Path) -> Value {
    let map = load_streams(cache_dir);
    serde_json::to_value(&*map).unwrap_or_else(|_| json!({}))
}

struct ImportOutcome {
    counts: Value,
    catalogs: Vec<(String, std::sync::Arc<crate::iptv::IptvCatalog>, u64)>,
}

/// Validate a bundle fully BEFORE writing anything, so a bad file
/// changes nothing. Error messages name the problem only — never
/// any bundle content.
fn validate_bundle(bundle: &Value) -> Result<(), String> {
    let obj = bundle
        .as_object()
        .ok_or_else(|| "the import file is not a VertexTV data bundle".to_string())?;
    if obj.get("format").and_then(|v| v.as_str()) != Some(EXPORT_FORMAT) {
        return Err("the import file is not a VertexTV data bundle".to_string());
    }
    match obj.get("version").and_then(|v| v.as_u64()) {
        Some(v) if v >= 1 && v <= EXPORT_VERSION => {}
        _ => return Err("the import file version is not supported".to_string()),
    }
    if let Some(playlists) = obj.get("iptv_playlists") {
        let list = playlists
            .as_array()
            .ok_or_else(|| "the import file has an invalid playlists section".to_string())?;
        if list.len() > MAX_IMPORT_PLAYLISTS {
            return Err("the import file has too many playlists".to_string());
        }
        for entry in list {
            let _: crate::iptv::IptvPlaylist = serde_json::from_value(entry.clone())
                .map_err(|_| "the import file contains an invalid playlist".to_string())?;
        }
    }
    if let Some(catalogs) = obj.get("catalogs") {
        let map = catalogs
            .as_object()
            .ok_or_else(|| "the import file has an invalid catalogs section".to_string())?;
        if map.len() > MAX_IMPORT_CATALOGS {
            return Err("the import file has too many catalogs".to_string());
        }
        crate::iptv::validate_catalogs_value(map)?;
    }
    if let Some(links) = obj.get("stream_links") {
        let map = links
            .as_object()
            .ok_or_else(|| "the import file has an invalid stream links section".to_string())?;
        if map.len() > MAX_STREAM_ENTRIES * 4 {
            return Err("the import file has too many stream links".to_string());
        }
        for value in map.values() {
            let _: StreamEntry = serde_json::from_value(value.clone())
                .map_err(|_| "the import file contains an invalid stream link".to_string())?;
        }
    }
    Ok(())
}

/// Merge imported stream links into the store: current links lead,
/// an imported link for a key that already holds a different link
/// is kept behind it under a `#lastgood` suffix. Never deletes.
fn import_stream_links_merge(
    cache_dir: &Path,
    imported: BTreeMap<String, StreamEntry>,
) -> (usize, usize) {
    let mut added = 0usize;
    let total;
    {
        let mut cache = stream_cache().lock().unwrap();
        let map = cache.entry(cache_dir.to_path_buf()).or_insert_with(|| {
            let mut map: BTreeMap<String, StreamEntry> = get_json(cache_dir, STREAMS_FILE)
                .and_then(|(data, _)| serde_json::from_value(data).ok())
                .unwrap_or_default();
            map.retain(|_, e| sanitize_entry(e.clone()).is_some());
            std::sync::Arc::new(map)
        });
        let map = std::sync::Arc::make_mut(map);
        for (key, entry) in imported {
            let Some(entry) = sanitize_entry(entry) else {
                continue;
            };
            match map.get(&key) {
                None => {
                    map.insert(key, entry);
                    added += 1;
                }
                Some(existing) if existing.url == entry.url => {}
                Some(_) => {
                    let mut suffix = "#lastgood".to_string();
                    let mut n = 2;
                    loop {
                        let candidate = format!("{key}{suffix}");
                        match map.get(&candidate) {
                            None => {
                                map.insert(candidate, entry);
                                added += 1;
                                break;
                            }
                            Some(prev) if prev.url == entry.url => break,
                            Some(_) => {
                                suffix = format!("#lastgood-{n}");
                                n += 1;
                                if n > 8 {
                                    break;
                                }
                            }
                        }
                    }
                }
            }
        }
        prune_streams(map, now_secs());
        total = map.len();
        if added > 0 {
            if let Ok(data) = serde_json::to_value(&*map) {
                put_json(cache_dir, STREAMS_FILE, &data);
            }
        }
    }
    (added, total)
}

fn apply_import_bundle(
    cache_dir: &Path,
    bundle: &Value,
    _now: u64,
) -> Result<ImportOutcome, String> {
    validate_bundle(bundle)?;

    let mut playlist_counts = json!({ "added": 0, "merged": 0, "total": 0 });
    if let Some(list) = bundle.get("iptv_playlists").and_then(|v| v.as_array()) {
        if !list.is_empty() {
            let imported: Vec<crate::iptv::IptvPlaylist> = list
                .iter()
                .map(|entry| serde_json::from_value(entry.clone()))
                .collect::<Result<_, _>>()
                .map_err(|_| "the import file contains an invalid playlist".to_string())?;
            let counts = crate::iptv::import_playlists_merge(cache_dir, imported)?;
            playlist_counts = json!({
                "added": counts.added,
                "merged": counts.merged,
                "total": counts.total,
            });
        }
    }

    let mut catalog_counts =
        json!({ "catalogs": 0, "items_added": 0, "items_total": 0, "skipped_empty": 0 });
    let mut merged_catalogs = Vec::new();
    if let Some(map) = bundle.get("catalogs").and_then(|v| v.as_object()) {
        if !map.is_empty() {
            let (counts, merged) = crate::iptv::import_catalogs_merge(cache_dir, map)?;
            catalog_counts = json!({
                "catalogs": counts.catalogs,
                "items_added": counts.items_added,
                "items_total": counts.items_total,
                "skipped_empty": counts.skipped_empty,
            });
            merged_catalogs = merged;
        }
    }

    let mut stream_counts = json!({ "added": 0, "total": 0 });
    if let Some(links) = bundle.get("stream_links") {
        let imported: BTreeMap<String, StreamEntry> = serde_json::from_value(links.clone())
            .map_err(|_| "the import file contains an invalid stream link".to_string())?;
        if !imported.is_empty() {
            let (added, total) = import_stream_links_merge(cache_dir, imported);
            stream_counts = json!({ "added": added, "total": total });
        }
    }

    Ok(ImportOutcome {
        counts: json!({
            "iptv_playlists": playlist_counts,
            "catalogs": catalog_counts,
            "stream_links": stream_counts,
        }),
        catalogs: merged_catalogs,
    })
}

/// Import a bundle produced by `export_loaded_data`, merging it
/// into the loaded data — import never deletes or overwrites.
/// Returns merge counts only (no bundle content is echoed back).
///
/// SECRET WARNING: `content` contains passwords/stream URLs/tokens;
/// it is parsed in Rust and never logged or returned.
#[tauri::command]
pub fn import_loaded_data(
    state: tauri::State<'_, crate::AppState>,
    content: String,
) -> Result<Value, String> {
    if content.len() > MAX_IMPORT_BYTES {
        return Err("the import file is too large".to_string());
    }
    flush_persist_queue();
    let bundle: Value = serde_json::from_str(&content)
        .map_err(|_| "the import file is not valid JSON".to_string())?;
    let outcome = apply_import_bundle(&state.cache_dir, &bundle, now_secs())?;
    if let Ok(mut cache) = state.iptv_catalogs.lock() {
        for (id, catalog, fetched_at) in outcome.catalogs {
            cache.insert(id, (catalog, fetched_at));
        }
    }
    // Imported data must show without a restart: drop the in-memory
    // source caches so the next list load picks up the imported
    // stores (stream links + playlists).
    crate::crexify::clear_cache();
    crate::maxliv::clear_cache();
    crate::playz::clear_cache();
    crate::meda::clear_cache();
    crate::livxow::clear_cache();
    Ok(outcome.counts)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn entry(url: &str, saved_at: u64) -> StreamEntry {
        StreamEntry {
            url: url.to_string(),
            headers: HashMap::new(),
            title: "Chan".to_string(),
            stream_type: "hls".to_string(),
            drm: None,
            saved_at,
        }
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vertex-last-good-test-{tag}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn blob_round_trip_and_tamper_rejection() {
        let key = [7u8; 32];
        let nonce = [3u8; 12];
        let plain = br#"{"url":"https://example.invalid/secret.m3u8"}"#;
        let blob = encrypt_blob(&key, "slot.lg", &nonce, plain).unwrap();
        // Ciphertext carries no plaintext.
        assert!(!blob.windows(7).any(|w| w == b"secret."));
        assert_eq!(
            decrypt_blob(&key, "slot.lg", &blob).as_deref(),
            Some(&plain[..])
        );
        // Wrong slot (AAD), wrong key, tampered byte, truncation.
        assert!(decrypt_blob(&key, "other.lg", &blob).is_none());
        assert!(decrypt_blob(&[8u8; 32], "slot.lg", &blob).is_none());
        let mut tampered = blob.clone();
        *tampered.last_mut().unwrap() ^= 1;
        assert!(decrypt_blob(&key, "slot.lg", &tampered).is_none());
        assert!(decrypt_blob(&key, "slot.lg", &blob[..blob.len() - 4]).is_none());
        assert!(decrypt_blob(&key, "slot.lg", b"not a blob").is_none());
    }

    #[test]
    fn json_blob_persists_encrypted_and_deletes() {
        let dir = temp_dir("json");
        let data = serde_json::json!({"channels": [{"url": "https://example.invalid/x.m3u8"}]});
        assert!(put_json(&dir, "catalog.lg", &data));
        // On disk: encrypted, no URL visible.
        let raw = std::fs::read(dir.join("catalog.lg")).unwrap();
        assert!(!raw.windows(7).any(|w| w == b"example"));
        let (loaded, saved_at) = get_json(&dir, "catalog.lg").unwrap();
        assert_eq!(loaded, data);
        assert!(saved_at > 0);
        // A blob copied into another slot does not decrypt there.
        std::fs::copy(dir.join("catalog.lg"), dir.join("other.lg")).unwrap();
        assert!(get_json(&dir, "other.lg").is_none());
        delete_blob(&dir, "catalog.lg");
        assert!(get_json(&dir, "catalog.lg").is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn unchanged_payload_skips_rewrite_and_delete_cancels_queued_write() {
        let dir = temp_dir("hashskip");
        let data = serde_json::json!({"n": 1});
        assert!(put_json(&dir, "slot.lg", &data));
        let first = std::fs::read(dir.join("slot.lg")).unwrap();
        // Identical content: no rewrite (a fresh nonce would change
        // the ciphertext bytes), still reported as landed.
        assert!(put_json(&dir, "slot.lg", &data));
        assert_eq!(std::fs::read(dir.join("slot.lg")).unwrap(), first);
        // Changed content rewrites.
        assert!(put_json(&dir, "slot.lg", &serde_json::json!({"n": 2})));
        assert_ne!(std::fs::read(dir.join("slot.lg")).unwrap(), first);
        // A queued background write cancelled by a delete must not
        // resurrect the slot; a write queued after the delete lands.
        put_json_background(
            dir.clone(),
            "slot.lg".to_string(),
            serde_json::json!({"n": 3}),
        );
        delete_blob(&dir, "slot.lg");
        flush_persist_queue();
        assert!(get_json(&dir, "slot.lg").is_none());
        put_json_background(
            dir.clone(),
            "slot.lg".to_string(),
            serde_json::json!({"n": 4}),
        );
        flush_persist_queue();
        assert_eq!(
            get_json(&dir, "slot.lg").unwrap().0,
            serde_json::json!({"n": 4})
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn written_files_are_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("perms");
        assert!(put_json(&dir, "catalog.lg", &serde_json::json!({})));
        for name in ["catalog.lg", KEY_FILE] {
            let mode = std::fs::metadata(dir.join(name))
                .unwrap()
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(mode, 0o600, "{name} mode {mode:o}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn stream_store_round_trip_update_never_delete() {
        let dir = temp_dir("streams");
        let now = now_secs();
        save_stream(
            &dir,
            "crexify:channel:1:0",
            entry("https://example.invalid/old.m3u8", now),
        );
        let loaded = load_stream(&dir, "crexify:channel:1:0").unwrap();
        assert_eq!(loaded.url, "https://example.invalid/old.m3u8");
        // A newer link leads; the old link is kept behind it.
        save_stream(
            &dir,
            "crexify:channel:1:0",
            entry("https://example.invalid/new.m3u8", now),
        );
        assert_eq!(
            load_stream(&dir, "crexify:channel:1:0").unwrap().url,
            "https://example.invalid/new.m3u8"
        );
        let variants = load_stream_variants(&dir, "crexify:channel:1:0");
        assert_eq!(variants.len(), 2);
        assert_eq!(variants[1].url, "https://example.invalid/old.m3u8");
        // Non-http(s) and header-injection content is refused.
        save_stream(&dir, "crexify:channel:2:0", entry("file:///etc/passwd", now));
        assert!(load_stream(&dir, "crexify:channel:2:0").is_none());
        let mut bad = entry("https://example.invalid/a.m3u8", now);
        bad.headers
            .insert("X-Test".to_string(), "ok\r\nInjected: 1".to_string());
        save_stream(&dir, "crexify:channel:3:0", bad);
        assert!(load_stream(&dir, "crexify:channel:3:0")
            .unwrap()
            .headers
            .is_empty());
        // No age expiry: an old link is still served (never-delete).
        save_stream(
            &dir,
            "crexify:channel:4:0",
            entry("https://example.invalid/stale.m3u8", 1),
        );
        assert!(load_stream(&dir, "crexify:channel:4:0").is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn prune_and_upsert_rules() {
        let now = 1_000_000_000u64;
        let mut map = BTreeMap::new();
        // No age expiry: old and fresh both kept under the cap.
        map.insert("old".to_string(), entry("https://e.invalid/a", 1));
        map.insert("fresh".to_string(), entry("https://e.invalid/b", now));
        prune_streams(&mut map, now);
        assert!(map.contains_key("old"));
        assert!(map.contains_key("fresh"));
        // Identical re-save inside the skip window writes nothing;
        // changed content and aged identical content do.
        let same = entry("https://e.invalid/b", now);
        assert!(!upsert_stream(&mut map, "fresh", same, now + 60));
        let changed = entry("https://e.invalid/c", now + 60);
        assert!(upsert_stream(&mut map, "fresh", changed, now + 60));
        let aged = entry("https://e.invalid/c", now + RESAVE_SKIP_SECS + 120);
        assert!(upsert_stream(
            &mut map,
            "fresh",
            aged,
            now + RESAVE_SKIP_SECS + 120
        ));
        // Cap: oldest first out.
        let mut big = BTreeMap::new();
        for i in 0..(MAX_STREAM_ENTRIES + 5) {
            big.insert(
                format!("k{i}"),
                entry("https://e.invalid/x", now + i as u64),
            );
        }
        prune_streams(&mut big, now + MAX_STREAM_ENTRIES as u64 + 5);
        assert_eq!(big.len(), MAX_STREAM_ENTRIES);
        assert!(!big.contains_key("k0"));
        assert!(big.contains_key(&format!("k{}", MAX_STREAM_ENTRIES + 4)));
    }

    #[test]
    fn atomic_write_replaces_without_temp_leftovers() {
        let dir = temp_dir("atomic");
        let path = dir.join("state.json");
        atomic_write_restricted(&path, b"one").unwrap();
        atomic_write_restricted(&path, b"two").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "two");
        let names: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(names, vec!["state.json".to_string()]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    // --- Backup export/import (Android port) ---------------------------
    // Synthetic fixtures only — no real URLs/tokens/keys.

    const NOW: u64 = 1_796_900_000;

    #[test]
    fn export_import_merge_never_deletes() {
        let dir_a = temp_dir("export-a");
        save_stream(
            &dir_a,
            "crexify:channel:c1:0",
            entry("https://example.invalid/link-a.m3u8", NOW),
        );
        std::fs::write(
            dir_a.join("vertex_iptv.json"),
            serde_json::to_string(&json!([{
                "id": "pl-1", "kind": "xtream", "title": "Panel",
                "url": "https://panel.example.invalid", "username": "user1",
                "password": "secret-a"
            }]))
            .unwrap(),
        )
        .unwrap();
        flush_persist_queue();
        let bundle = build_export_bundle(&dir_a, NOW, &[]);
        assert_eq!(bundle["format"], EXPORT_FORMAT);
        assert_eq!(bundle["version"], 1);
        assert!(bundle.get("lastgood").is_none());
        assert_eq!(bundle["iptv_playlists"][0]["id"], "pl-1");
        assert!(bundle["stream_links"].get("crexify:channel:c1:0").is_some());

        // Device B: different loaded data; import unions, re-import
        // does not duplicate, and current links stay in front.
        let dir_b = temp_dir("import-b");
        save_stream(
            &dir_b,
            "crexify:channel:c1:0",
            entry("https://example.invalid/link-b.m3u8", NOW),
        );
        flush_persist_queue();
        let outcome = apply_import_bundle(&dir_b, &bundle, NOW).expect("import");
        assert_eq!(outcome.counts["iptv_playlists"]["added"], 1);
        assert_eq!(
            load_stream(&dir_b, "crexify:channel:c1:0").unwrap().url,
            "https://example.invalid/link-b.m3u8"
        );
        assert_eq!(
            load_stream_variants(&dir_b, "crexify:channel:c1:0").len(),
            2
        );

        let outcome = apply_import_bundle(&dir_b, &bundle, NOW).expect("re-import");
        assert_eq!(outcome.counts["iptv_playlists"]["added"], 0);
        assert_eq!(outcome.counts["iptv_playlists"]["merged"], 1);

        // Invalid bundles change nothing.
        let before = load_stream_variants(&dir_b, "crexify:channel:c1:0").len();
        assert!(apply_import_bundle(&dir_b, &json!({ "format": "nope" }), NOW).is_err());
        assert!(apply_import_bundle(
            &dir_b,
            &json!({ "format": EXPORT_FORMAT, "version": 99 }),
            NOW
        )
        .is_err());
        assert_eq!(load_stream_variants(&dir_b, "crexify:channel:c1:0").len(), before);
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
    }
}