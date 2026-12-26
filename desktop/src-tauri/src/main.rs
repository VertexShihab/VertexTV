//! VertexTV — Tauri v2 app.
//!
//! A Windows/Linux desktop live-sports client (identifier
//! `tv.vertex.desktop`). Live events, channels, highlights and scores
//! come from the configured sources (`feeds.rs`, `crexify.rs`,
//! `maxliv.rs`, `playz.rs`, `meda.rs`, `livxow.rs`); stream tokens resolve through the
//! chain in `resolve.rs`; playback goes through the loopback proxy in
//! `hls.rs`, which holds resolved URLs server-side keyed by opaque
//! tokens so the frontend only ever sees `http://127.0.0.1:<port>/hls?token=…`.
//!
//! Resolved stream URLs never reach the frontend, logs or errors.
//! Loaded matches/channels/servers/stream links (every source)
//! and IPTV catalogs are never deleted by a refresh: they union
//! over encrypted-at-rest last-good stores (`last_good.rs`, with
//! `.bak` recovery) so an upstream removal, partial/empty refresh
//! or outage still plays/shows what loaded before. The only
//! exception is the user-initiated backup export, whose file
//! contains stream links and must be kept private; import merges
//! and never deletes. The disk cache additionally holds decrypted
//! feed JSON.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod espn;
mod feeds;
mod fotmob;
mod highlight;
mod hls;
mod iptv;
mod last_good;
mod livescore;
mod net;
// Endpoint/key obfuscation: build.rs rewrites the feed-source
// modules (crexify, livxow, maxliv, meda, playz, source) into
// OUT_DIR with sensitive literals encoded; obf decodes once.
mod obf;
include!(concat!(env!("OUT_DIR"), "/obf_mods.rs"));
mod resolve;
mod sofascore;
mod update;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

use feeds::ApiClient;
use hls::ProxyState;
use iptv::IptvCatalog;
use resolve::ResolverState;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::sync::Mutex;

/// Shared state: the API client, the loopback proxy, the resolver
/// state (device ids, tv_link pass, in-memory M3U/securelive caches)
/// and the app data dir used for the feed cache + device file.
pub struct AppState {
    pub api: ApiClient,
    pub proxy: Arc<ProxyState>,
    pub resolver: Mutex<ResolverState>,
    pub cache_dir: PathBuf,
    /// Imported-IPTV catalog cache (v0.3.3): playlist id ->
    /// (channels/movies/series, fetched unix). The in-memory copy is
    /// warmed from the encrypted last-good catalog on disk
    /// (`last_good.rs`) so a refresh failure still shows channels.
    pub iptv_catalogs: std::sync::Mutex<HashMap<String, (Arc<IptvCatalog>, u64)>>,
}

/// Current app identifier (tauri.conf.json `identifier`).
const APP_IDENTIFIER: &str = "tv.vertex.desktop";
/// Pre-rename identifier (v0.3.3 and earlier, as VertexTV TV Desktop).
/// Only used to find the old app-data dir for state migration.
const LEGACY_IDENTIFIER: &str = "tv.krira.desktop";

/// App data dir, mirroring what Tauri's `app_data_dir()` returns for
/// identifier `tv.vertex.desktop` (computed here so the state can be
/// built before the app handle exists).
fn default_app_data_dir() -> PathBuf {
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

/// State files carried across the v0.4.0 rename: (legacy name in the
/// old app-data dir, current name in the new one). The feed disk
/// caches are deliberately not migrated — they are regenerable
/// (1 h TTL, refetched on launch) and carry no user data.
const MIGRATED_STATE_FILES: [(&str, &str); 2] = [
    ("krira_iptv.json", "vertex_iptv.json"),
    ("krira_device.json", "vertex_device.json"),
];

/// One-time state migration after the rename: the identifier change
/// moved the app-data dir, so copy the user's IPTV playlists (with
/// their Xtream credentials — file contents are never logged) and the
/// device/resolver state from the legacy sibling dir
/// (`tv.krira.desktop` next to `tv.vertex.desktop`) into the new dir.
/// Existing files in the new dir are never overwritten, and the
/// legacy dir is left untouched. Runs on every launch but is a no-op
/// once the new files exist. Webview localStorage (favourites, theme,
/// quality, player prefs) cannot migrate this way — the new
/// identifier gets a fresh webview profile and the old profile's
/// storage is not reliably readable from Rust.
fn migrate_legacy_state(app_data_dir: &std::path::Path) {
    let Some(legacy_dir) = app_data_dir.parent().map(|p| p.join(LEGACY_IDENTIFIER)) else {
        return;
    };
    if legacy_dir == app_data_dir {
        return;
    }
    for (legacy_name, current_name) in MIGRATED_STATE_FILES {
        let dest = app_data_dir.join(current_name);
        if dest.exists() {
            continue;
        }
        let src = legacy_dir.join(legacy_name);
        if !src.is_file() {
            continue;
        }
        if std::fs::create_dir_all(app_data_dir).is_err() {
            return;
        }
        match std::fs::copy(&src, &dest) {
            Ok(_) => println!("[vertex] migrated legacy state file {legacy_name}"),
            Err(e) => eprintln!("[vertex] could not migrate {legacy_name}: {e}"),
        }
    }
}

/// Show a native OS notification (match reminders). Fully implemented
/// in Phase 0 via the notification plugin; the frontend calls
/// `invoke('send_notification', { title, body })`.
#[tauri::command]
fn send_notification(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// Open an external URL in the system browser (update download page).
/// Only `https://github.com/` URLs are allowed — anything else is
/// refused here, so a compromised feed or playlist can never turn
/// this into an arbitrary-URL opener.
#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if !url.starts_with("https://github.com/") {
        return Err("only https://github.com/ URLs can be opened".to_string());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

// --- Window placement (2026-12-10) ----------------------------------
// The window used to open wherever the OS put it (bottom of the
// screen on the user's PC). Now: first launch opens centred
// (tauri.conf.json `center: true`), later launches restore the
// remembered position/size, clamped fully on-screen; a saved
// position that is off-screen (monitor unplugged, resolution
// change) falls back to centred. The window starts hidden
// (`visible: false`) and is shown only after placement, so it
// never flashes in the wrong spot first.
const WINDOW_STATE_FILE: &str = "window_state.json";

#[derive(serde::Serialize, serde::Deserialize, Default)]
struct WindowState {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    #[serde(default)]
    maximized: bool,
}

/// Clamp a saved rect into the monitor it overlaps most.
/// Returns None when the rect is (nearly) off-screen, meaning
/// the caller should centre the window instead.
fn clamp_window_rect(
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    monitors: &[(i32, i32, u32, u32)],
) -> Option<(i32, i32, u32, u32)> {
    if w == 0 || h == 0 {
        return None;
    }
    let mut best: Option<((i32, i32, u32, u32), i64)> = None;
    for &(mx, my, mw, mh) in monitors {
        let ox = (x + w as i32).min(mx + mw as i32) - x.max(mx);
        let oy = (y + h as i32).min(my + mh as i32) - y.max(my);
        if ox <= 0 || oy <= 0 {
            continue;
        }
        let area = ox as i64 * oy as i64;
        if best.map(|(_, a)| area > a).unwrap_or(true) {
            best = Some(((mx, my, mw, mh), area));
        }
    }
    let ((mx, my, mw, mh), _) = best?;
    // Less than a usable strip on-screen: treat as lost.
    let vis_w = (x + w as i32).min(mx + mw as i32) - x.max(mx);
    let vis_h = (y + h as i32).min(my + mh as i32) - y.max(my);
    if vis_w < 160 || vis_h < 120 {
        return None;
    }
    let w = w.min(mw);
    let h = h.min(mh);
    let x = x.clamp(mx, mx + (mw - w) as i32);
    let y = y.clamp(my, my + (mh - h) as i32);
    Some((x, y, w, h))
}

fn load_window_state(dir: &std::path::Path) -> Option<WindowState> {
    let raw = std::fs::read_to_string(dir.join(WINDOW_STATE_FILE)).ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_window_state(dir: &std::path::Path, st: &WindowState) {
    if std::fs::create_dir_all(dir).is_err() {
        return;
    }
    if let Ok(raw) = serde_json::to_string(st) {
        let tmp = dir.join("window_state.json.tmp");
        if std::fs::write(&tmp, raw).is_ok() {
            let _ = std::fs::rename(&tmp, dir.join(WINDOW_STATE_FILE));
        }
    }
}


fn monitors_of<W>(win: &W) -> Vec<(i32, i32, u32, u32)>
where
    W: MonitorList,
{
    win.monitor_rects()
}

trait MonitorList {
    fn monitor_rects(&self) -> Vec<(i32, i32, u32, u32)>;
}

macro_rules! monitor_list {
    ($t:ty) => {
        impl MonitorList for $t {
            fn monitor_rects(&self) -> Vec<(i32, i32, u32, u32)> {
                self.available_monitors()
                    .map(|ms| {
                        ms.iter()
                            .map(|m| {
                                let p = m.position();
                                let s = m.size();
                                (p.x, p.y, s.width, s.height)
                            })
                            .collect()
                    })
                    .unwrap_or_default()
            }
        }
    };
}
monitor_list!(tauri::Window);
monitor_list!(tauri::WebviewWindow);

/// Maximise/restore guard (2026-12-24, user video): the OS restore
/// rect can sit partly off the left edge (full-size window at
/// x=-352 on a 1920 screen), so the sidebar is cut off in the
/// restored window and the whole layout appears to jump sideways
/// on maximise. Launch placement already clamped the saved rect;
/// the in-session restore rect was never checked. For a short
/// window after leaving maximised/fullscreen, pull the rect fully
/// onto the monitor it overlaps most (same policy as launch).
/// Normal dragging outside that window is untouched.
fn clamp_after_restore(window: &tauri::Window) {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    static WAS_MAXIMIZED: AtomicBool = AtomicBool::new(false);
    static WAS_FULLSCREEN: AtomicBool = AtomicBool::new(false);
    static CLAMP_UNTIL_MS: AtomicU64 = AtomicU64::new(0);
    if window.label() != "main" || window.is_minimized().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let fullscreen = window.is_fullscreen().unwrap_or(false);
    let was_maximized = WAS_MAXIMIZED.swap(maximized, Ordering::Relaxed);
    let was_fullscreen = WAS_FULLSCREEN.swap(fullscreen, Ordering::Relaxed);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    if (was_maximized && !maximized) || (was_fullscreen && !fullscreen) {
        CLAMP_UNTIL_MS.store(now + 900, Ordering::Relaxed);
    }
    if maximized || fullscreen || now > CLAMP_UNTIL_MS.load(Ordering::Relaxed) {
        return;
    }
    if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) {
        let monitors = monitors_of(window);
        if let Some((x, y, w, h)) =
            clamp_window_rect(pos.x, pos.y, size.width, size.height, &monitors)
        {
            if (x, y, w, h) != (pos.x, pos.y, size.width, size.height) {
                let _ = window.set_size(tauri::PhysicalSize::new(w, h));
                let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
            }
        }
    }
}

/// Place the main window (restore clamped, else centre), then show.
fn place_main_window(app: &tauri::App, dir: &std::path::Path) {
    use tauri::Manager;
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    // Round 12: set the taskbar/Alt-Tab icon explicitly from the
    // embedded dark logo A PNG, so the running window never falls
    // back to a stale cached exe icon after an in-place upgrade.
    if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128@2x.png")) {
        let _ = win.set_icon(icon);
    }
    let monitors = monitors_of(&win);
    let restored = load_window_state(dir).and_then(|st| {
        clamp_window_rect(st.x, st.y, st.width, st.height, &monitors)
            .map(|rect| (rect, st.maximized))
    });
    match restored {
        Some(((x, y, w, h), maximized)) => {
            let _ = win.set_size(tauri::PhysicalSize::new(w, h));
            let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
            if maximized {
                let _ = win.maximize();
            }
        }
        None => {
            let _ = win.center();
        }
    }
    let _ = win.show();
    let _ = win.set_focus();
}

/// Remember placement on move/resize (throttled) and on close.
fn remember_window(window: &tauri::Window, dir: &std::path::Path, force: bool) {
    use std::sync::atomic::{AtomicU64, Ordering};
    static LAST_SAVE_MS: AtomicU64 = AtomicU64::new(0);
    if window.label() != "main" {
        return;
    }
    if window.is_minimized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    if !force && now.saturating_sub(LAST_SAVE_MS.load(Ordering::Relaxed)) < 500 {
        return;
    }
    LAST_SAVE_MS.store(now, Ordering::Relaxed);
    let maximized = window.is_maximized().unwrap_or(false);
    let mut st = load_window_state(dir).unwrap_or_default();
    st.maximized = maximized;
    if !maximized {
        if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) {
            if size.width > 0 && size.height > 0 {
                let monitors = monitors_of(window);
                let (x, y, w, h) = clamp_window_rect(
                    pos.x,
                    pos.y,
                    size.width,
                    size.height,
                    &monitors,
                )
                .unwrap_or((pos.x, pos.y, size.width, size.height));
                st.x = x;
                st.y = y;
                st.width = w;
                st.height = h;
            }
        }
    }
    if st.width > 0 && st.height > 0 {
        save_window_state(dir, &st);
    }
}


/* --------------------- picture-in-picture window ---------------------- */
/// Real PiP (AniFam Feature 8 pattern): separate frameless
/// always-on-top window over other apps/games. Created focused(false)
/// + focusable(false): opening and clicking controls must not steal
/// focus from a game (mouse-only controls; no global shortcut is
/// registered, so game keys are never intercepted). A stream cannot
/// move between webviews, so state hands off: PiP restarts the same
/// resolved proxy URL, main suspends, return resumes main.
#[derive(Default)]
struct PipState {
    handoff: std::sync::Mutex<Option<serde_json::Value>>,
    last: std::sync::Mutex<Option<serde_json::Value>>,
    clean_close: AtomicBool,
}
const PIP_LABEL: &str = "pip";
const PIP_WIDTH: f64 = 420.0;
const PIP_HEIGHT: f64 = 236.0;
fn pip_payload_ok(payload: &serde_json::Value) -> bool {
    payload.is_object() && payload.to_string().len() <= 256 * 1024
}
fn show_main_window(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}
/// MUST stay async: sync window creation deadlocks WebView2 on
/// Windows (AniFam v2.3.47-52 lesson, wry#583).
#[tauri::command]
async fn pip_open(app: tauri::AppHandle, state: tauri::State<'_, PipState>, payload: serde_json::Value) -> Result<(), String> {
    use tauri::Manager;
    if !pip_payload_ok(&payload) { return Err("invalid PiP state".to_string()); }
    *state.handoff.lock().unwrap() = Some(payload.clone());
    *state.last.lock().unwrap() = Some(payload.clone());
    state.clean_close.store(false, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window(PIP_LABEL) {
        use tauri::Emitter;
        let _ = app.emit("pip:handoff", payload);
        let _ = win.show(); // no set_focus: never steal from a game
        return Ok(());
    }
    let mut builder = tauri::WebviewWindowBuilder::new(&app, PIP_LABEL, tauri::WebviewUrl::App("pip.html".into()))
        .title("VertexTV — Picture in picture")
        .inner_size(PIP_WIDTH, PIP_HEIGHT)
        .min_inner_size(320.0, 180.0)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true)
        .maximizable(false)
        .minimizable(false)
        .focused(false)
        .focusable(false)
        .transparent(true)
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .additional_browser_args("--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --enable-gpu-rasterization");
    if let Some(main) = app.get_webview_window("main") {
        if let (Ok(pos), Ok(size), Ok(scale)) = (main.outer_position(), main.inner_size(), main.scale_factor()) {
            if scale > 0.0 {
                let x = pos.x as f64 / scale + size.width as f64 / scale - PIP_WIDTH - 24.0;
                let y = pos.y as f64 / scale + size.height as f64 / scale - PIP_HEIGHT - 24.0;
                builder = builder.position(x.max(8.0), y.max(8.0));
            }
        }
    }
    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
fn pip_get_handoff(state: tauri::State<'_, PipState>) -> Option<serde_json::Value> {
    state.handoff.lock().unwrap().clone()
}
#[tauri::command]
fn pip_report(app: tauri::AppHandle, state: tauri::State<'_, PipState>, payload: serde_json::Value) {
    use tauri::Emitter;
    if !pip_payload_ok(&payload) { return; }
    *state.last.lock().unwrap() = Some(payload.clone());
    let _ = app.emit("pip:state", payload);
}
#[tauri::command]
fn pip_return(app: tauri::AppHandle, state: tauri::State<'_, PipState>, payload: serde_json::Value, focus: bool) {
    use tauri::{Emitter, Manager};
    if pip_payload_ok(&payload) { *state.last.lock().unwrap() = Some(payload); }
    state.clean_close.store(true, Ordering::SeqCst);
    let last = state.last.lock().unwrap().clone();
    let _ = app.emit("pip:return", serde_json::json!({ "state": last, "focus": focus }));
    if let Some(win) = app.get_webview_window(PIP_LABEL) { let _ = win.close(); }
    if focus { show_main_window(&app); }
}
#[tauri::command]
fn pip_request_return(app: tauri::AppHandle, state: tauri::State<'_, PipState>) {
    use tauri::{Emitter, Manager};
    if app.get_webview_window(PIP_LABEL).is_some() {
        let _ = app.emit("pip:return-request", true);
    } else {
        state.clean_close.store(true, Ordering::SeqCst);
        let last = state.last.lock().unwrap().clone();
        let _ = app.emit("pip:return", serde_json::json!({ "state": last, "focus": true }));
        show_main_window(&app);
    }
}
#[tauri::command]
fn pip_close(window: tauri::Window, app: tauri::AppHandle, state: tauri::State<'_, PipState>) {
    use tauri::{Emitter, Manager};
    state.clean_close.store(true, Ordering::SeqCst);
    if window.label() == PIP_LABEL {
        let last = state.last.lock().unwrap().clone();
        let _ = app.emit("pip:closed", serde_json::json!({ "state": last }));
    }
    if let Some(win) = app.get_webview_window(PIP_LABEL) { let _ = win.close(); }
}
#[tauri::command]
fn pip_toggle_fullscreen(app: tauri::AppHandle) {
    use tauri::Manager;
    if let Some(win) = app.get_webview_window(PIP_LABEL) {
        let on = win.is_fullscreen().unwrap_or(false);
        let _ = win.set_fullscreen(!on);
    }
}

fn main() {
    let cache_dir = default_app_data_dir();
    // Did any playlist state exist before this launch? Checked
    // before migration (which creates the current file): a current
    // file, or a legacy file in the pre-rename sibling dir, means
    // this is not a fresh install and the preset seed must not
    // treat it as one (see iptv::ensure_preset_seeds).
    let had_prior_iptv_state = cache_dir.join("vertex_iptv.json").exists()
        || cache_dir
            .parent()
            .map(|p| p.join(LEGACY_IDENTIFIER).join("krira_iptv.json").exists())
            .unwrap_or(false);
    // Before any state is read: carry IPTV playlists + device state
    // across the v0.4.0 rename (no-op once migrated).
    migrate_legacy_state(&cache_dir);
    // Seed the free public sports presets once: a fresh install
    // gets all three so the IPTV section is not empty; existing
    // users get the two newer ones appended exactly once. The flag
    // files make a user deletion permanent either way.
    match iptv::ensure_preset_seeds(&cache_dir, had_prior_iptv_state) {
        iptv::SeedAction::Seed => println!("[vertex] seeded the sports preset playlists"),
        iptv::SeedAction::AppendPresets(n) => {
            println!("[vertex] appended {n} sports preset playlist(s)")
        }
        _ => {}
    }
    let proxy = Arc::new(ProxyState::new());
    let proxy_for_setup = Arc::clone(&proxy);
    let window_dir = cache_dir.clone();
    let window_dir_events = cache_dir.clone();
    let resolver_state = resolve::load_device_state(&cache_dir);

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            api: ApiClient::new(),
            proxy,
            resolver: Mutex::new(resolver_state),
            cache_dir,
            iptv_catalogs: std::sync::Mutex::new(HashMap::new()),
        })
        .manage(update::UpdateDownloadState::default())
        .manage(PipState::default())
        .on_window_event(move |window, event| match event {
            tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                clamp_after_restore(window);
                remember_window(window, &window_dir_events, false);
            }
            tauri::WindowEvent::CloseRequested { .. } => {
                remember_window(window, &window_dir_events, true);
                if window.label() == "main" {
                    use tauri::Manager;
                    if let Some(pip) = window.app_handle().get_webview_window(PIP_LABEL) {
                        let _ = pip.close();
                    }
                }
            }
            tauri::WindowEvent::Destroyed => {
                if window.label() == PIP_LABEL {
                    use tauri::{Emitter, Manager};
                    let app = window.app_handle();
                    if let Some(state) = app.try_state::<PipState>() {
                        if !state.clean_close.load(Ordering::SeqCst) {
                            let last = state.last.lock().unwrap().clone();
                            let _ = app.emit("pip:return", serde_json::json!({ "state": last, "focus": false }));
                        }
                    }
                }
            }
            _ => {}
        })
        .setup(move |app| {
            place_main_window(app, &window_dir);
            // Start the loopback proxy before the window is created, so
            // the renderer can play through it from the first paint.
            let proxy = Arc::clone(&proxy_for_setup);
            tauri::async_runtime::spawn(async move {
                match hls::start_proxy(proxy).await {
                    Ok(port) => println!("[vertex] loopback proxy on 127.0.0.1:{port}"),
                    Err(e) => eprintln!("[vertex] loopback proxy failed to start: {e}"),
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            feeds::warm_source_hosts,
            feeds::get_live_events,
            feeds::get_channels,
            feeds::get_crexify_category_channels,
            feeds::get_playz_category_channels,
            feeds::get_livxow_category_channels,
            feeds::get_maxliv_category_channels,
            feeds::get_highlights,
            fotmob::get_fotmob_scores,
            espn::get_espn_scores,
            espn::get_espn_scores_cached,
            livescore::get_livescore_scores,
            livescore::get_livescore_scores_cached,
            sofascore::get_sofascore_scores,
            sofascore::reset_sofascore_breaker,
            sofascore::get_sofascore_scores_cached,
            sofascore::get_sofascore_match_detail,
            sofascore::get_sofascore_match_detail_cached,
            sofascore::get_sofascore_team_cached,
            sofascore::get_sofascore_player_cached,
            sofascore::get_sofascore_search,
            sofascore::get_sofascore_team,
            sofascore::get_sofascore_player,
            sofascore::get_sofascore_table,
            sofascore::get_sofascore_popular,
            sofascore::get_sofascore_competition,
            sofascore::get_sofascore_country,
            sofascore::get_sofascore_team_matches,
            sofascore::get_sofascore_team_top_players,
            sofascore::get_sofascore_team_standings,
            sofascore::get_sofascore_cricket,
            feeds::refresh_feeds,
            feeds::app_version,
            resolve::resolve_stream,
            resolve::resolve_channel,
            resolve::resolve_highlight,
            iptv::iptv_list_playlists,
            iptv::iptv_add_m3u,
            iptv::iptv_add_m3u_text,
            iptv::iptv_missing_presets,
            iptv::iptv_restore_preset,
            iptv::iptv_add_xtream,
            iptv::iptv_update_m3u,
            iptv::iptv_update_xtream,
            iptv::iptv_delete_playlist,
            iptv::iptv_set_playlist_enabled,
            iptv::iptv_refresh_playlist,
            iptv::iptv_browse,
            iptv::iptv_series_episodes,
            iptv::iptv_epg,
            iptv::iptv_resolve_channel,
            // Phase-0 contracts (stubs in update.rs / net.rs /
            // highlight.rs / iptv.rs) + the two fully implemented
            // helpers above.
            update::check_update,
            update::download_update,
            update::cancel_update_download,
            update::install_update,
            net::get_proxy_settings,
            net::set_proxy_settings,
            net::channel_latency,
            highlight::highlight_cache_info,
            highlight::download_highlight,
            highlight::clear_highlight_cache,
            highlight::highlight_cached,
            iptv::iptv_catchup_programs,
            iptv::iptv_resolve_catchup,
            iptv::iptv_ping,
            iptv::search_iptv,
            last_good::export_loaded_data,
            last_good::import_loaded_data,
            send_notification,
            open_external,
            pip_open,
            pip_get_handoff,
            pip_report,
            pip_return,
            pip_request_return,
            pip_close,
            pip_toggle_fullscreen,
        ])
        .run(tauri::generate_context!())
        .expect("error while running VertexTV");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sibling_dirs(tag: &str) -> (PathBuf, PathBuf, PathBuf) {
        let root = std::env::temp_dir().join(format!("vertex-migrate-test-{tag}"));
        let _ = std::fs::remove_dir_all(&root);
        let legacy = root.join(LEGACY_IDENTIFIER);
        let current = root.join(APP_IDENTIFIER);
        std::fs::create_dir_all(&legacy).expect("legacy dir");
        (root, legacy, current)
    }

    #[test]
    fn window_rect_clamps_on_screen_and_rejects_lost() {
        let mons = [(0, 0, 1920, 1080), (1920, 0, 1280, 1024)];
        // Fully on-screen: unchanged.
        assert_eq!(
            clamp_window_rect(100, 80, 1360, 860, &mons),
            Some((100, 80, 1360, 860))
        );
        // Hanging off the bottom-right: pulled back inside.
        assert_eq!(
            clamp_window_rect(1500, 700, 1360, 860, &mons),
            Some((1920, 164, 1280, 860))
        );
        // Second monitor position kept.
        assert_eq!(
            clamp_window_rect(2000, 50, 1000, 700, &mons),
            Some((2000, 50, 1000, 700))
        );
        // Restore rect hanging off the left edge (user video
        // 2026-12-24): pulled fully on-screen, sidebar visible.
        assert_eq!(
            clamp_window_rect(-352, 0, 1920, 1080, &mons),
            Some((0, 0, 1920, 1080))
        );
        assert_eq!(
            clamp_window_rect(-200, 40, 1360, 860, &mons),
            Some((0, 40, 1360, 860))
        );
        // Lost off-screen (monitor unplugged): centre instead.
        assert_eq!(clamp_window_rect(5000, 3000, 1360, 860, &mons), None);
        assert_eq!(clamp_window_rect(-4000, 0, 1360, 860, &mons), None);
        assert_eq!(clamp_window_rect(0, 0, 0, 860, &mons), None);
    }

    #[test]
    fn migration_copies_state_from_legacy_sibling() {
        let (root, legacy, current) = sibling_dirs("copy");
        std::fs::write(legacy.join("krira_iptv.json"), "[{\"id\":\"pl-1\"}]").unwrap();
        std::fs::write(legacy.join("krira_device.json"), "{\"device_id\":\"d1\"}").unwrap();
        migrate_legacy_state(&current);
        assert_eq!(
            std::fs::read_to_string(current.join("vertex_iptv.json")).unwrap(),
            "[{\"id\":\"pl-1\"}]"
        );
        assert_eq!(
            std::fs::read_to_string(current.join("vertex_device.json")).unwrap(),
            "{\"device_id\":\"d1\"}"
        );
        // Legacy files are left in place.
        assert!(legacy.join("krira_iptv.json").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn migration_never_overwrites_current_state() {
        let (root, legacy, current) = sibling_dirs("keep");
        std::fs::create_dir_all(&current).unwrap();
        std::fs::write(legacy.join("krira_iptv.json"), "[{\"id\":\"old\"}]").unwrap();
        std::fs::write(current.join("vertex_iptv.json"), "[]").unwrap();
        migrate_legacy_state(&current);
        assert_eq!(
            std::fs::read_to_string(current.join("vertex_iptv.json")).unwrap(),
            "[]"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn migration_is_noop_without_legacy_dir() {
        let root = std::env::temp_dir().join("vertex-migrate-test-none");
        let _ = std::fs::remove_dir_all(&root);
        let current = root.join(APP_IDENTIFIER);
        migrate_legacy_state(&current);
        assert!(!current.join("vertex_iptv.json").exists());
        assert!(!current.join("vertex_device.json").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
