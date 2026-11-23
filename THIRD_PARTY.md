# Dependencies

- SDL2 release-2.30.11 — zlib license — https://github.com/libsdl-org/SDL
- Yoga v3.2.1 — MIT — https://github.com/facebook/yoga
- LunaSVG v3.2.1 — MIT — https://github.com/sammycage/lunasvg
- PlutoVG — LunaSVG dependency, see fetched upstream LICENSE.
- FreeType — system dependency, FreeType License / GPLv2 dual license.
- DejaVu Sans — bundled font, see assets/FONT-LICENSE.txt.

Upstream source/license files are retained under build/_deps when configuring. No LoliAPP source, native library or branded assets are bundled.

- Linux DRM UAPI headers — original dual-license notices preserved in `vendor/drm/`.
- Bundled FreeType build uses the FreeType License (`assets/FREETYPE-LICENSE.txt`).

## Canvas QQ experiment

- stb_image (stb repository commit f0569113c93ad095470c54bf34a17b36646bbbb5), MIT/public-domain dual license embedded in `vendor/stb/stb_image.h`.
- Droid Sans Fallback: Apache 2.0, bundled `assets/CJK-LICENSE.txt`.
- QQ business modules and the compact JSON parser are independent copies from this user's LoliQQ project, with storage-path isolation adaptations. The imported QQ native bridge remains separate from the renderer.

## Noto Sans SC

The development fallback asset `assets/NotoSansSC-UI.ttf` is a static medium-weight subset of Noto Sans SC. Production AMR packages omit it and fetch the original Noto Sans SC variable font on first launch into persistent user storage; its SHA256 is pinned in `ui/src/framework/persistent-font.js`. The cached complete font is selected before the optional bundled fallback. It retains the upstream Adobe copyright; SIL Open Font License 1.1 is included in assets/NOTO-OFL.txt. DejaVu Sans and Droid Sans Fallback remain bundled Latin and CJK fallbacks.

## Reused LoliAPP desktop icons

`assets/desktop/` contains the existing PNG app icons copied from the user's original LoliAPP `ui/src/res/desktop/`, at the user's request. They retain the original app branding; no new ownership or license is asserted.

The desktop wallpapers in `assets/wallpapers/` adapt SethByrd's *Starry Night Background* (CC0 on https://opengameart.org/content/starry-night-background). The sky and rooftop layers are composited, cropped for each orientation, and color-graded for desktop text contrast.

## GPU API declarations

`vendor/gpu/{EGL,GLES2,KHR}` contains Khronos EGL/OpenGL ES API headers. The upstream permissive license notices are retained in each file. GPU drivers are loaded from the device and are not bundled.

AI/CC ports: business scripts and independent C++ parser cores are vendored from the local LoliAI/LoliCC projects. Original applications are not edited. Host UI and native transport remain supplied through the existing framework/HTTP bridge. See scripts/vendor-assistant-ports.py for provenance.

## Project-owned native bridge snapshot

`native-bridge/src/` is an independent snapshot of this user's LoliQQ native bridge, adapted for private database/log/index/Rime paths. Original source hashes and provenance are in `native-bridge/upstream.json`; original projects are not modified. Falcon SDK, curl/sqlite and Rime static dependencies remain external build inputs. Rime data licenses are retained under `rime/licenses/` and `rime/THIRD_PARTY_NOTICES.md`. The bridge is now built from this snapshot rather than copied from another application.
