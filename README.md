# VertexTV

One repo for VertexTV on Windows and Android.

- `desktop/` — Windows app (Tauri v2, NSIS setup + MSI)
- `android/` — Android app (Tauri v2, signed APK)

One version for both platforms. One tag (`vX.Y.Z`) builds the APK,
setup exe and MSI and publishes all three to a single GitHub Release.
No Actions artifacts. Non-tag builds verify only and upload nothing.

Sources: CrexiFy TV, MaxLIV, PlayZ TV (default), MEDA+, LivXow.

Feed-source modules in this public tree are stubs: the real modules
(endpoints and keys) live in the private VertexTV-Sources repo. CI
checks that repo out with a read-only deploy key and overlays the real
modules before building, so release builds include all five sources.
A local build from this tree alone compiles, with sources unavailable.
