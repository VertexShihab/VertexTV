<div align="center">

<img src="desktop/src-tauri/icons/128x128.png" width="96" alt="VertexTV icon">

# VertexTV

Live sports, channels, highlights and scores for Windows and Android.

**[Download the latest release](https://github.com/VertexShihab/VertexTV/releases/latest)**

Windows setup (.exe) and MSI, plus the Android APK, are on the release page.

</div>

## Screenshots

| Home (dark) | Home (light) |
| --- | --- |
| ![VertexTV home, dark theme](docs/images/home-dark.png) | ![VertexTV home, light theme](docs/images/home-light.png) |

| Watch (dark) | Watch (light) |
| --- | --- |
| ![VertexTV watch page, dark theme](docs/images/watch-dark.jpg) | ![VertexTV watch page, light theme](docs/images/watch-light.jpg) |

| Scores | Channels |
| --- | --- |
| ![VertexTV scores page](docs/images/scores-dark.png) | ![VertexTV channels page](docs/images/channels-dark.png) |

## What it does

- Live, upcoming and ended matches, grouped by sport and competition
- Five built-in sources: CrexiFy TV, MaxLIV, PlayZ TV, MEDA+ and LivXow
- Server list for every match, with ping times, so you can pick the one
  that works best on your connection
- Live channels, highlights and favourites
- Your own IPTV playlists: M3U links and Xtream Codes accounts
- Scores with live minutes, lineups, match events, statistics, standings,
  team and player pages
- Player with quality and buffer settings, aspect ratio modes, mini
  player, picture in picture, cinema mode and multi-view on Windows
- Dark and light themes, theme presets and a choice of fonts
- In-app updates on Windows and Android

## Download

Get the latest build from the
[releases page](https://github.com/VertexShihab/VertexTV/releases/latest):

- `VertexTV_<version>_x64-setup.exe` — Windows installer
- `VertexTV_<version>_x64_en-US.msi` — Windows MSI
- `VertexTV-Android-v<version>.apk` — Android

New versions install over the old one. Your settings, favourites and
playlists stay.

## Project layout

- `desktop/` — Windows app (Tauri v2)
- `android/` — Android app (Tauri v2)

Both apps share one version number. A `vX.Y.Z` tag builds the setup exe,
MSI and APK and publishes all three to one GitHub Release.

The feed-source modules in this tree are stubs. The real modules live in
a private repo and are added during the release build, so a local build
from this tree alone runs with the built-in sources unavailable. IPTV,
scores and the rest of the app work the same.

## Build

You need Rust and the Tauri v2 prerequisites for your platform.

Windows:

```powershell
cd desktop/src-tauri
cargo tauri build
```

Android:

```bash
cd android/src-tauri
cargo tauri android build --apk
```
