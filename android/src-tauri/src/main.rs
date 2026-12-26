#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Thin desktop entry point; the app itself lives in lib.rs so the
// Android activity can load it as a library (mobile_entry_point).
fn main() {
    vertextv_lib::run()
}
