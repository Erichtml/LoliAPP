# AGENTS.md

Guidance for coding agents working in `miniapp` / PulseBox.

## Scope and trust hierarchy

- Active product code is in `ui/`, `jsapi/`, `tools/`, and `worker/`.
- Prefer executable sources over prose when they disagree. In this repo, `tools/build.sh`, `ui/src/app.js`, `ui/src/app.json`, `ui/src/pages/update/update.ts`, `ui/src/@types/sixi.d.ts`, `jsapi/src/JSAPI.cpp`, and `worker/src/index.js` are the most reliable sources for build/runtime behavior.
- `README.md` is useful for product context, but it lags behind executable files in several places.
- `docs/knowledge.md` is the HaaS UI (Falcon) framework reference — CSS modules, native components, and `$falcon` API.
- No `.cursor/rules/*.md`, `.cursorrules`, `.github/copilot-instructions.md`, `claude.md`, or lowercase `agents.md` files were present when this file was updated.

## Project shape

- `ui/`: Falcon miniapp frontend using Vue 3 + TypeScript (`ui/package.json`, `ui/src/`).
- `jsapi/`: native QuickJS extension module built with CMake/C++ (`jsapi/CMakeLists.txt`, `jsapi/src/`).
- `tools/`: build and asset helper scripts (`tools/build.sh`, `tools/fetch-md3-icons.js`).
- `worker/`: Cloudflare Worker backend for license/auth management (`worker/src/index.js`, deployed to `pen.sixi.cc`).
- `server/`: Go rewrite of the worker backend with JSON file database (`server/main.go`).
- `docs/`: retained reference material. `docs/knowledge.md` is the HaaS UI (Falcon) framework reference.
- There is no root `package.json` and no top-level Makefile.

## Resolution and layout model

- The app uses Falcon runtime viewport scaling, not build-time screen profiles.
- `ui/src/app.js` calls `this.setViewPort(840)` during `onLaunch()`.
- `ui/src/styles/common.less` defines the current design-space dimensions:
  - `@screen-width: 840px`
  - `@screen-height: 234px`
- Write Less/CSS dimensions directly against the 840px-wide design draft; Falcon scales at runtime.
- Do not reintroduce `config/build-profiles.json`, `tools/apply-profile.js`, or marker-based rewrites of `ui/src/styles/common.less`.

## Application architecture

### Frontend shell

- App pages are registered in `ui/src/app.json`:
  - Core/settings: `index`, `page`, `softKeyboard`, `settingsPage`, `aboutPage`, `deviceInfo`
  - AI: `aiChat`
  - Music/media: `onlineMusic`, `localPlayer`, `fullscreenPlayer`
  - Netease music: `neteaseLogin`, `neteaseSearch`, `neteaseSearchHistory`, `neteasePlaylist`, `neteasePlaylistList`, `neteaseSongDetail`
  - Bilibili: `bilibiliHome`, `bilibiliLogin`, `bilibiliSearch`, `bilibiliVideoDetail`, `bilibiliComments`, `bilibiliHistory`, `bilibiliUpVideos`, `bilibiliFavorites`
  - File management: `fileManager`, `imageViewer`, `textEditor`
- App entry is `ui/src/app.js`.
  - Calls `this.setViewPort(840)` for runtime scaling.
  - Sets the default page base class with `$falcon.useDefaultBasePageClass(BasePage)`.
  - Starts Bilibili video cache cleanup on launch via `startBilibiliVideoCacheCleanup()`.
  - Adds `globalThis.window` shims for `requestAnimationFrame`/`cancelAnimationFrame`.
  - Adds a minimal `globalThis.process.env.NODE_ENV = 'production'` shim.
- `ui/src/base-page.js` is infrastructure, not boilerplate.
  - It wraps `$falcon.on`, `setTimeout`, and `setInterval` so pages can clean them up automatically.
  - `onUnload()` always calls `release()` in a `finally` block.
  - Prefer the base-page helpers over raw timers/events when lifecycle cleanup matters.

### Native bridge (`sixi`)

- JS module name is `sixi` (`jsapi/src/JSAPI.cpp`).
- The native module actually exports only:
  - `Shell`
  - `AudioBridge`
- `ui/src/@types/sixi.d.ts` is the fastest frontend-facing API map, but it can overstate native reality.
  - It declares `ScanInput`, but `jsapi/src/JSAPI.cpp` does not export it.
  - Check `jsapi/src/JSAPI.cpp`, `jsapi/src/Shell/JSShell.hpp`, and `jsapi/src/Shell/JSShell.cpp` before assuming a typed API is truly wired.
- Observed `Shell` surface includes:
  - process/network: `exec`, `httpGet`, `httpRequest`, `httpDownload`, `httpStream`
  - file/data: `readFile`, `writeFile`, `fileExists`, `removeFile`, `makeDirs`, `listDirectory`, `readConversationIndex`
  - app features: `getMusicLibrary`, `parseLyrics`, `getDeviceInfo`
  - local HTTP server: `startLocalHttpServer`, `stopLocalHttpServer`, `getLocalHttpServerInfo`, `getLocalFileUrl`, `getAbsoluteFileUrl`
- `AudioBridge` is the native playback fallback used by the frontend player service.

### Feature wiring

- Music search/download flow:
  - UI pages such as `ui/src/pages/onlineMusic.ts` and the Netease pages.
  - API utilities in `ui/src/utils/musicApi.ts`.
  - Netease API base URL is configurable via `ui/src/utils/musicConfig.ts` (default: `https://wy.sixi.cc`), persisted under `music_config` key.
  - Download/file operations in `ui/src/utils/musicService.ts`.
  - Saved under `/userdisk/Music`.
- Local/fullscreen playback and streaming:
  - `ui/src/pages/localPlayer.ts`, `ui/src/pages/fullscreenPlayer.ts`, `ui/src/pages/index/index.ts`.
  - Central state/service in `ui/src/utils/musicPlayer.ts`.
  - Uses `$falcon.soundPlayer` first, then `AudioBridge` fallback.
  - Stream tracks use `netease:<songId>` pseudo-paths until playback URLs are resolved.
  - Next streaming track is prefetched when the current track is near the end.
- Bilibili flow:
  - Pages live in `ui/src/pages/bilibili*.{vue,ts,less}`.
  - API facade is `ui/src/utils/bilibiliApi.ts`.
  - Config/cookie persistence is `ui/src/utils/bilibiliConfig.ts`, stored through `ui/src/utils/db.ts` under key `bilibili_config`.
  - Bilibili API requests go through `Shell.httpRequest(...)` with manual headers (User-Agent, Referer, Origin, Cookie). There is no separate `Shell.bilibiliRequest` export.
  - WBI signature signing is done in the frontend (`signWbiParams` in `bilibiliApi.ts`), not in native code.
  - Bilibili API logs are appended to `/userdisk/Favorite/logs/bilibili-api.log`; playback attempts are logged to `/userdisk/Favorite/logs/bilibili-play.log`.
  - Video playback currently navigates to external Falcon app `falcon://8001661999525016/index` with `url` and `title`.
  - Video cache is auto-cleaned from `/userdisk/Video` to stay under 1 GB (`ui/src/utils/bilibiliCache.ts`).
  - `bilibiliHistory` page has a dual-source pattern: prefers API results, falls back to local storage under `bilibili_history` key.
  - `bilibiliComments` page supports nested reply expansion, like/reply actions (requires CSRF via `bili_jct` cookie).
- File management:
  - Main browser: `ui/src/pages/fileManager.ts` using `Shell.listDirectory` plus shell commands for copy/move/delete/install.
  - Viewers: `ui/src/pages/imageViewer.ts`, `ui/src/pages/textEditor.ts`.
- AI chat flow:
  - Page: `ui/src/pages/aiChat/aiChat.ts`.
  - Settings: `ui/src/utils/aiConfig.ts`.
  - Network/persistence: `ui/src/utils/aiService.ts`.
  - Conversation data is stored under `/userdisk/Favorite/conversations`.
- Device/system info flow:
  - `ui/src/pages/deviceInfo/deviceInfo.ts` uses `Shell` directly from `sixi`.
  - `appVersion` is hardcoded in the default data and must be bumped together with `ui/package.json` and `CURRENT_VERSION`.
- License/auth flow:
  - Worker backend: `worker/src/index.js` — single-file Cloudflare Worker with inlined HTML portal.
  - Client-side: `ui/src/utils/licenseService.ts` — device fingerprinting, trial period, license verification.
  - UI page: `ui/src/pages/licensePage/licensePage.ts` (`.vue`, `.less`).
  - Device fingerprint: SHA-256 hash of hardware identifiers (`/proc/cmdline` serial, `/sys/class/net/wlan0/address` MAC, or `Shell.getDeviceId()`), truncated to 32 hex chars.
  - Short device IDs: full hex hash compressed to 6-char uppercase base-36 via `hexToShortId()` — same algorithm on client and worker.
  - 2-day trial period per device, persisted to `/userdisk/Favorite/pulsebox_trial_start_{deviceId}`.
  - License cache: signed with SHA-256 (`pulsebox-license-sign-salt|...`), stored in `/userdisk/Favorite/pulsebox_license_cache`, valid for 1 hour.
  - Worker uses KV storage (`AUTH_KV`) for devices, licenses, nonces, and short-ID mappings.
  - Challenge-response auth: client gets nonce+timestamp+HMAC signature, server validates before mutating state.
  - 2-hour grace period after license expiry.
  - Admin endpoints (`/api/admin/*`) protected by `X-Admin-Token` header.
  - Portal hosted at `pen.sixi.cc` — users activate devices there, not in-app.
  - `isFeatureAllowed()` gates Online Music, Bilibili, and AI Chat behind active/trial/grace status; Local Player, Device Info, Settings, and File Manager remain free.
  - Deploy: `./tools/deploy-worker.sh` (runs `npx wrangler deploy` in `worker/`).

## Essential commands

### Project scaffolding

Generate a new project skeleton that mirrors this repo's layout:

```bash
./tools/newproject.sh <name>                    # create ./<name>
./tools/newproject.sh <name> --output /path     # custom output dir
./tools/newproject.sh <name> --appid 800xxx     # custom miniapp ID
./tools/newproject.sh <name> --data-root /path  # custom runtime data root
./tools/newproject.sh <name> --no-git           # skip git init
```

The generated project includes: `jsapi/` (C++ source + CMake), `ui/` (Falcon UI shell), `tools/build.sh`, `docs/`, `AGENTS.md`. All runtime data defaults to `/userdisk/<name>/`.

### Main build flow

Run from repo root:

```bash
./tools/build.sh
```

Useful variants from `tools/build.sh`:

```bash
./tools/build.sh -c              # only check version consistency
./tools/build.sh -a              # auto-sync update.ts version to ui/package.json
./tools/build.sh -f              # force build even on version mismatch
./tools/build.sh -v              # verbose logging
./tools/build.sh -h              # help
```

### Component-level commands

```bash
pnpm -C ui build
pnpm -C ui package
cmake -S jsapi -B jsapi/build
make -C jsapi/build -j $(nproc)
node tools/fetch-md3-icons.js
```

### Worker commands

```bash
cd worker && npm install          # install worker deps
cd worker && npx wrangler dev     # local dev server
./tools/deploy-worker.sh          # deploy to Cloudflare (pen.sixi.cc)
```

### Go server commands

```bash
cd server && go build -o pulsebox-server .   # build Go server
./tools/run-server.sh                         # build (if needed) and run
HMAC_SECRET=x ADMIN_TOKEN=y ./tools/run-server.sh  # with env vars
```

Observed package scripts:

- `ui/package.json`
  - `build`: `aiot-cli -p`
  - `package`: `aiot-cli -c -q -p`
  - package manager: `pnpm@10.12.4`
- `tools/package.json`
  - `test`: placeholder script that exits with error; do not treat it as a real test suite.
  - package manager: `pnpm@10.33.0`

No dedicated project test/lint/typecheck scripts were found in the inspected manifests.

## Build and packaging gotchas

- For packaging requests, run `./tools/build.sh` rather than stopping at `pnpm -C ui package`; the script is the canonical full packaging flow.
- `./tools/build.sh -c` is the lightest repo-provided verification command.
- `tools/build.sh` creates `ui/libs` and `dist` automatically.
- Toolchain selection is implicit and order-dependent:
  - it picks the first directory under `jsapi/toolchains/`
  - then finds the first `*buildroot*gcc` under that toolchain's `bin/`
- If `CROSS_TOOLCHAIN_PREFIX` is not set, `jsapi/CMakeLists.txt` hardcodes a default compiler path under `jsapi/toolchains/aarch64--glibc--stable-2018.11-1/...`.
- During native build, `tools/build.sh` edits generated linker command files in `jsapi/build/CMakeFiles/.../link.txt` to strip `-Wl,--dependency-file=...` before running `make`.
- `tools/build.sh` also injects `CMAKE_DEPEND_INFO_SKIP` and `CMAKE_LINK_DEPENDS_USE_LINKER` into `jsapi/CMakeLists.txt` via `sed` — **this is not idempotent**; every build run appends duplicate lines. The duplicates are harmless but pollute the file. If cleaning up, keep exactly one pair after the `project()` line.
- After native build, the script strips symbols (`${CROSS_TOOLCHAIN_PREFIX}strip` or `strip`) and optionally compresses with UPX (best-effort, `|| true`).
- `obfuscate_ui()` is a no-op stub — Falcon outputs bytecode `.js.bin` files, so JS obfuscation is skipped.
- UI packaging runs with `NODE_OPTIONS="--max-old-space-size=3072"` (3 GB heap).
- After packaging, the final artifact is copied from the newest `ui/800*.amr` file into `dist/miniapp-<toolchain>.amr`.
- `tools/build.sh` checks `ui/package.json` version against `CURRENT_VERSION` in `ui/src/pages/update/update.ts`; a mismatch blocks the build unless `-a` or `-f` is used. Without those flags it prompts interactively.
- `tools/newproject.sh` and `newproject-full.sh` are both project scaffolding generators; `newproject-full.sh` is more comprehensive (interactive wizard, device-specific toolchain download, Vue 3 patches, embedded docs).

## Non-obvious runtime behavior

### Local HTTP server assumptions

- Settings UI persists local server host/port/root under storage keys `http_server_host`, `http_server_port`, and `http_server_root`.
- `ui/src/pages/fileManager.ts` does not reuse those settings when auto-starting video playback; it hardcodes `rootPath: '/root'`, `host: '0.0.0.0'`, and `port: 18080` before calling `Shell.getAbsoluteFileUrl(...)`.
- Native HTTP server base URLs are returned as `http://127.0.0.1:<port>` even when binding to another host.
- Paths prefixed with `/@file/` in the native HTTP server bypass the configured root, but must still be absolute local paths.
- If debugging video/file-serving issues, inspect both settings-page behavior and file-manager behavior.

### Streaming AI uses native event callbacks

- `ui/src/utils/aiService.ts` uses `Shell.httpStream(...)` plus `Shell.on('httpStreamData' | 'httpStreamError', ...)` callbacks.
- Each stream is keyed by a generated `requestId`, and listeners are removed in `finally`.
- Preserve request-scoped listener cleanup when editing streaming code.

### Bilibili request behavior

- `ui/src/utils/bilibiliApi.ts` uses `Shell.httpRequest(...)`, not a separate `Shell.bilibiliRequest` method. There is no `bilibiliRequest` export in the native code.
- The internal `requestRaw(path, options)` function constructs full URLs against `bilibiliConfig.apiBase` (default: `https://api.bilibili.com`) and attaches standard browser headers (User-Agent, Referer, Origin).
- WBI signature signing is done entirely in the frontend via `signWbiParams()`; the native HTTP layer has `bilibiliParams`/`bilibiliUseWbi` options but they are unused by the frontend.
- Login stores cookies from response headers; `includeResponseHeaders` is required where `Set-Cookie` values are needed.
- Cookie input normalization accepts raw cookie strings and multiple JSON shapes in `ui/src/utils/bilibiliConfig.ts`.
- CSRF-dependent actions parse `bili_jct` from the saved cookie; missing CSRF intentionally makes like/coin/favorite/reply actions return `false`.

### Shell command escaping pattern

Several frontend and native paths still construct shell commands manually and escape apostrophes with:

```text
'\''
```

Observed in `ui/src/pages/fileManager.ts`, `ui/src/utils/bilibiliApi.ts`, and native directory listing helpers. Preserve that exact single-quote escaping style when editing shell command construction.

### AI defaults are intentionally blank

- `ui/src/utils/aiConfig.ts` defaults `baseUrl`, `apiKey`, and `defaultModel` to empty strings.
- The built-in system prompt explicitly requires plain Chinese text with no emoji and no Markdown formatting.
- Repository docs and code indicate users are expected to configure AI inside the app; do not reintroduce baked-in service credentials.

### Lyrics behavior

- `ui/src/utils/musicApi.ts` merges original and translated Netease lyrics into alternating timestamped LRC lines.
- `ui/src/utils/lyricParser.ts` and native `parseLyricsContent(...)` both treat same-timestamp lyric lines as original/translation pairs.
- Keep original text and translation as the same timestamp pair so fullscreen and local playback show translation as secondary text.

### Index page license gate

- `ui/src/pages/index/index.ts` checks license on mount via `checkLicense()` from `licenseService.ts`.
- `checkingAuth` flag blocks all navigation while the license check is in-flight.
- `hasFeatureAccess()` delegates to `isFeatureAllowed(licenseStatus)` — returns `true` for `active`, `trial`, or `grace` status.
- On error, status degrades to `'expired'`; the page shows "基础模式" (basic mode) with limited navigation.
- Online Music, Bilibili, and AI Chat are gated; Local Player, Device Info, Settings, and File Manager are always accessible.
- Previous auth was an HTTP check to `test.sixi.cc` — that endpoint is no longer used.

### Bilibili video cache cleanup

- `ui/src/utils/bilibiliCache.ts` runs automatically on app launch (started in `app.js`).
- Checks `/userdisk/Video` every ~100 seconds and deletes oldest files first when total exceeds 1 GB.
- Uses `ls -1tr` for oldest-first ordering and `Shell.removeFile()` for deletion.
- Singleton guard prevents multiple timers; exports `startBilibiliVideoCacheCleanup()` and `stopBilibiliVideoCacheCleanup()`.

### QR code generation

- `ui/src/utils/bilibiliQr.ts` is a self-contained QR code generator (no external library).
- Generates Version 2, Error Correction M QR codes (25×25 modules, alphanumeric mode, max 38 chars).
- Despite the function name `createQrPng(path, text)`, it outputs SVG content (not PNG).
- Used by `settingsPage.ts` to generate QR codes for the local HTTP server LAN URL.

### Lyric display mode

- Settings page offers a `lyricDisplayMode` toggle: "stable" vs "animated".
- Animated mode may cause slight timing offset in lyric display.
- Stored under `lyric_display_mode` key via `db.ts`.

### Native directory listing quirk

- `jsapi/src/Shell/JSShell.cpp` currently prints `directory`/`file` labels in the shell command used by `listDirectoryEntries(...)`, but the parser maps only `parts[0] == "d"` to directory.
- `ui/src/pages/fileManager.ts` contains defensive logic that reclassifies zero-size extensionless entries as directories.
- If changing directory listing behavior, update native output/parser and the frontend normalization together.

### Simple persistence is file-backed, not database-backed

- `ui/src/utils/db.ts` stores each logical key as a separate file under `/userdisk/Favorite`.
- Keys are sanitized with `encodeKey()` rather than using a single SQLite/JSON database file.
- Config and app data changes often involve both typed config managers and raw files in `/userdisk/Favorite`.

### Worker backend (Cloudflare Worker)

- `worker/src/index.js` is a single-file monolith: inlined HTML portal, CORS handling, API routing, KV storage.
- KV namespace (`AUTH_KV`) stores devices (`device:*`), licenses (`license:*`), nonces (`nonce:*`), short-ID mappings (`sid:*`).
- CORS on `/api/*` checks Origin/Referer against `https://pen.sixi.cc`; admin routes skip this check.
- Nonce replay protection: nonces are single-use, deleted after validation, 5-minute TTL.
- `handleUnbind` now resolves short IDs via `resolveDeviceId()` (same as `handleBind` and `handleRedeem`).
- Debug logging for device `0L5Y9N` writes request log to KV key `debug:log` with 24h TTL.
- `wrangler.toml` contains `HMAC_SECRET` and `ADMIN_TOKEN` in plaintext `[vars]` — these are not secrets; real secrets should use `wrangler secret put`.
- `worker/public/index.html` is the source HTML; `scripts/build.cjs` embeds it into the worker JS before deploy.
- `worker/package.json` has `embed`, `dev`, `deploy` scripts plus `generate-keys`/`seed-keys` utilities.

### Go server (`server/`)

- Go rewrite of the Cloudflare Worker with identical API surface.
- JSON file database: `server/data/devices.json`, `licenses.json`, `sid_map.json` (created at runtime).
- Nonces stored in-memory with automatic TTL cleanup (no persistence needed — they're single-use).
- Environment variables: `HMAC_SECRET`, `ADMIN_TOKEN`, `DATA_DIR` (default `./data`), `LISTEN` (default `:8787`), `ALLOWED_ORIGIN`.
- Portal HTML embedded via `//go:embed portal.html`.
- Zero external dependencies — standard library only.
- `tools/run-server.sh` builds (if needed) and runs the server.

### License device fingerprinting

- `licenseService.ts` uses `Shell.exec` to run `sha256sum` via shell — there is no native crypto API.
- Falls back to time-based fingerprint (`fb_${Date.now()}`) if hardware IDs are unavailable — device identity is unstable in fallback mode.
- `apiPost` goes through `Shell.httpRequest` (native HTTP bridge), not browser `fetch`.
- Trial expiry check can "revive" an expired status back to trial if the trial window hasn't elapsed.
- `sixi.d.ts` declares `getDeviceId()` returning `{ sn: string; mac: string }`, but `jsapi/src/JSAPI.cpp` does not export it — verify before relying on this API.

## Code organization and conventions

### Frontend patterns

- TypeScript in `ui/src` uses 4-space indentation, semicolons, and single quotes in representative files.
- Pages are commonly split into a `.vue` template file and sibling `.ts` logic file; several pages also have sibling `.less` files.
- Navigation uses `$falcon.navTo('<pageName>', options)` with page names from `ui/src/app.json`; external Falcon app navigation is also used for Bilibili playback.
- Services often use singleton exports with internal listener maps, for example in `musicService.ts`, `musicPlayer.ts`, `aiConfig.ts`, and `bilibiliConfig.ts`.
- Status/error UX is usually transient `statusText` plus a short `setTimeout()` clear.
- `ui/tsconfig.json` has `strict: true`, `target: ES2020`, `module: esnext`, and type roots at `ui/src/@types`.

### Input handling

There are two keyboard patterns in the repo:

1. `ui/src/utils/keyboard.ts`
   - wraps navigation to `softKeyboard`
   - exposes `openSystemKeyboard()` returning a Promise
2. direct `global` module usage in pages such as `ui/src/pages/settingsPage.ts` and `ui/src/pages/fileManager.ts`
   - `startTextEdit(...)`
   - `textEditFinished.on(...)`
   - `textEditFinished.off(...)`
   - `closeTextEdit(...)`

When using the direct event-driven pattern, pages track `inputTaskUuid` and clear listeners / close the edit session in `beforeDestroy()`.

### File manager behavior

- Directory entries come from `Shell.listDirectory(path)` and are then normalized/sorted in the page layer.
- `fileManager.ts` treats zero-size extensionless entries as directories as a defensive fix for source-data misclassification.
- File operations such as delete/copy/move/install are still implemented via `Shell.exec(...)` shell commands rather than dedicated native APIs.

### Native code notes

- `jsapi` builds a static `iot_sdk_lib` from `iot-miniapp-sdk/src/*.cpp` and links it into shared library `libjsapi_sixi.so`.
- `jsapi/src/Shell/JSShell.cpp` contains most file/network/device helpers and local HTTP server implementation.
- Native async methods commonly capture `JQAsyncInfo`, perform work on a detached `std::thread`, then call `info.post(...)` or `info.postError(...)`.
- `parseRequestOptions(...)` accepts headers either as an array of strings or an object and converts object headers to `Name: Value` strings for libcurl.
- Current LSP diagnostics for native code are noisy because local QuickJS/JQ headers and toolchain paths are unresolved in this environment; do not assume those diagnostics mean the native build is broken.

## Data locations

Observed hardcoded paths that matter during development:

- music downloads: `/userdisk/Music`
- Bilibili video cache: `/userdisk/Video` (auto-cleaned to stay under 1 GB)
- app data root: `/userdisk/Favorite`
- conversation directory: `/userdisk/Favorite/conversations`
- conversation index: `/userdisk/Favorite/conversations/index.json`
- Bilibili config (cookie/apiBase): `/userdisk/Favorite/bilibili_config`
- music config (neteaseApiBase): `/userdisk/Favorite/music_config`
- license cache: `/userdisk/Favorite/pulsebox_license_cache`
- trial start: `/userdisk/Favorite/pulsebox_trial_start_{deviceId}`
- directory source log: `/userdisk/Favorite/logs/directory-source.log`
- local HTTP server log: `/userdisk/Favorite/logs/http-server.log`
- Bilibili API log: `/userdisk/Favorite/logs/bilibili-api.log`
- Bilibili playback log: `/userdisk/Favorite/logs/bilibili-play.log`

## Version and release metadata

- App ID is declared in both `ui/package.json` and `ui/src/pages/update/update.ts` as `8001749691786666`.
- The build script compares `ui/package.json` `version` to `CURRENT_VERSION` in `ui/src/pages/update/update.ts`.
- For every functional update, bump the patch version by one in `ui/package.json`, `CURRENT_VERSION`, settings page display, device info `appVersion`, and server update defaults/config.
- Keep `UPDATE_LOG` in `ui/src/pages/update/update.ts` to the current version only; remove older entries when adding a new release note.
- Write the current release note in Chinese, briefly covering the user-visible changes.
- The server update API fetches the latest GitHub Release tag/body through `github_proxy` (default `https://proxy.sixi.cc`) and uses them as app update version/notes.
- Server update syncing defaults to all configured device packages (`sync_all: true`), not only the requesting device.

## CI/CD

- `.github/workflows/release.yml` is the canonical automatic release pipeline.
- On push to `main`/`master`, `release.yml` reads `ui/package.json` + `UPDATE_LOG`, force-updates tag `v<version>`, creates/updates the latest GitHub Release, builds AMR packages for `p5`/`a6p`/`s6p`/`x5`/`x7`, and uploads `PulseBox-<device>.amr` assets.
- Per-device workflows (`build-a6p.yml`, `build-p5.yml`, `build-s6p.yml`, `build-x5.yml`, `build-x7.yml`) are manual fallback workflows only (`workflow_dispatch`).
- Each device build downloads its specific toolchain and version info from GitHub releases, patches `aiot-vue-cli` internals for Vue 3 compatibility, and runs `./tools/build.sh -a`.
- The per-device workflows apply `sed` patches to `node_modules/aiot-vue-cli` at build time to fix Vue 3 SFC parsing; these are fragile and may break on `aiot-vue-cli` version bumps.
- `ui/package.json` `quickjs.version` must be `20200705` for CI packaging (was briefly set to `114514` and broke builds).

## Verification guidance

Because no dedicated automated test/lint commands were found, use the narrowest relevant verification that matches the files changed:

- docs/config/process changes: `./tools/build.sh -c`
- frontend packaging changes: `pnpm -C ui package`
- native bridge changes: `cmake -S jsapi -B jsapi/build && make -C jsapi/build -j $(nproc)`
- final package verification: `./tools/build.sh`

Start with the most targeted command before escalating to the full build script.

## Files worth reading first for common tasks

- `tools/build.sh`: canonical build flow and release/version checks
- `tools/newproject.sh`: project scaffolding generator (creates new projects mirroring this repo's layout)
- `newproject-full.sh`: comprehensive scaffolding with interactive wizard, device-specific toolchain download, and Vue 3 patches
- `ui/src/app.js`: app bootstrap, viewport scaling, global shims, and cache cleanup startup
- `ui/src/app.json`: page registry (includes all 27 pages)
- `ui/src/base-page.js`: lifecycle cleanup expectations
- `ui/src/styles/common.less`: global design tokens and viewport dimensions
- `ui/src/utils/musicService.ts`: download/file-management conventions
- `ui/src/utils/musicPlayer.ts`: playback state/event model
- `ui/src/utils/musicApi.ts`: Netease API integration and lyric merging
- `ui/src/utils/musicConfig.ts`: Netease API base URL configuration (singleton with change listeners)
- `ui/src/utils/lyricParser.ts`: frontend LRC parser for original/translated lyric pairs
- `ui/src/utils/aiService.ts`: AI request, streaming, and persistence patterns
- `ui/src/utils/aiConfig.ts`: blank-default AI configuration contract
- `ui/src/utils/bilibiliApi.ts`: Bilibili API facade using `Shell.httpRequest`, WBI signing, login cookie extraction
- `ui/src/utils/bilibiliConfig.ts`: Bilibili cookie/config normalization and persistence
- `ui/src/utils/bilibiliCache.ts`: automatic video cache cleanup (1 GB limit on `/userdisk/Video`)
- `ui/src/utils/bilibiliQr.ts`: self-contained QR code generator (outputs SVG despite name)
- `ui/src/utils/timeUtils.ts`: relative time formatting (Chinese locale)
- `ui/src/utils/db.ts`: file-backed persistence layer under `/userdisk/Favorite`
- `ui/src/utils/licenseService.ts`: device fingerprinting, trial period, license verification, feature gating
- `ui/src/pages/fileManager.ts`: directory/file actions, shell escaping, local video opening
- `ui/src/pages/settingsPage.ts`: persisted server settings, direct keyboard pattern, QR code generation, reboot
- `ui/src/pages/index/index.ts`: home page with license gate and navigation map
- `ui/src/pages/licensePage/licensePage.ts`: license status display and activation redirect
- `ui/src/pages/bilibiliComments.ts`: nested comment/reply UI with direct keyboard pattern
- `ui/src/pages/bilibiliHistory.ts`: dual-source history (API + local fallback)
- `ui/src/pages/deviceInfo/deviceInfo.ts`: device info display (note: hardcoded `appVersion`)
- `ui/src/@types/sixi.d.ts`: quickest frontend-facing map of native APIs (can overstate native reality)
- `ui/src/@types/falcon.d.ts`: Falcon framework types (includes `closeApp`, `ServiceProvider`, `env`)
- `jsapi/src/JSAPI.cpp`: actual native exports
- `jsapi/src/Shell/JSShell.hpp`: declared native shell surface area
- `jsapi/src/Shell/JSShell.cpp`: async HTTP/file/device behavior, local media server
- `jsapi/src/Shell/JSShellHttp.cpp`: HTTP request implementation with bilibili-specific param handling
- `ui/src/pages/update/update.ts`: app ID, current version, and release log used by build/about flows
- `worker/src/index.js`: Cloudflare Worker backend — license management, KV storage, portal HTML
- `worker/wrangler.toml`: Worker deployment config, KV binding, routes
- `server/main.go`: Go server rewrite — identical API, JSON file database, embedded portal
- `server/portal.html`: Web portal HTML (shared between worker and Go server)
- `tools/run-server.sh`: Go server build and run script
- `docs/knowledge.md`: HaaS UI (Falcon) framework reference — CSS, components, `$falcon` API
