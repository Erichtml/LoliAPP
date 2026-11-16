# Desktop direction and pagination

0.5.15 candidate adds a saved desktop direction setting under Settings → General → Desktop direction. Portrait mode applies to the desktop and app library; calculator, task overview, and application pages retain their existing landscape layouts.

The desktop uses horizontal pages with page dots and a centered floating dock. Membership and installation filters still determine visible entries; dock entries stay fixed while pages move. Swipes snap using the existing render loop, with no independent timer. Disabling animations makes page snapping immediate.

The native transport still starts with the exact dimensions from cfg.json and returns the same byte count. Render command x=-2 selects a portrait drawing surface (physical height × physical width), followed by a clockwise pixel permutation into the original framebuffer. Text is rendered at the destination resolution, without bitmap scaling. The UI applies the inverse coordinate mapping for input. Switching direction recreates only the native rendering surface and its caches; it does not restart the host or change system orientation. Application pages use the ordinary x=-1 drawing path.

Verified with native repeated orientation changes, fixed frame size, pixel mapping, Canvas protocol, text/clipping, portrait touch/page gestures, home filtering, responsive geometry, and bounded startup presentation tests. Device behavior has not yet been validated; this candidate is not published.

## 0.5.16

Portrait output now rotates counterclockwise (180° from 0.5.15), and touch mapping uses the inverse transform. Bilibili and novel have portrait layouts, including video details/comments, account login, book shelf/chapter list and reading. Existing business methods and membership checks are reused. Native video playback retains its existing orientation.

Task previews now capture the last presented framebuffer on leaving an app or opening overview. Native command x=-3 captures it into a bounded RAM-only store (10 entries, longest side at most 640 pixels); x=-4 deletes one/all. `task://id?revision` creates a cached image texture independent of animation dimensions. Overview never replays the source display list. Capture failures fall back to the application icon; hiding/stopping the renderer drops JS snapshot references. Task removal/clear/lock releases captures. No extra timers and no image files are written.

Novel line wrapping is cached per chapter so scrolling only builds visible rows. Native tests exercise direction, screenshot retention across orientation changes and source replacement, and explicit screenshot deletion; portrait tests exercise all main views, bounded rows, chapter index dispatch and membership rejection.

## 0.5.17

Portrait settings includes all four settings groups. Portrait overview uses a vertically scrolling, two-column grid of cached screenshot cards, with fixed clear-all/home controls. Landscape overview retains the stacked-card layout. Both scroll modes share bounded recent-task storage and the existing frame scheduler.

Swipe down from the top 24 logical pixels of an unlocked page to open Control Center; swipe up to close it. Slider gestures capture the pointer and cannot trigger navigation or page scrolling. The background is captured once into a 64px RAM snapshot and linearly enlarged for blur; no per-frame blur computation is used. A separate control snapshot slot does not evict any of the ten task screenshots.

Controls: application brightness (0.25–1, saved locally), system Master volume via the existing amixer interface (committed only at release), orientation, animation, settings, account refresh, lock and music. Network opens the original application's real system settings; no fictional connectivity toggles are shown. Control Center remains undimmed so the user can always restore application brightness.

## 0.5.18

All application routes now use the shared native Page wrapper. `setSupportBack(false)` and `setSupportTopPanel(false)` run on page creation and each foreground entry, including the native video routes. The policy is scoped to this application; the OS and other applications are unchanged.

Control Center now prefers the firmware `volume.Volume` service (also used by the stock desktop's volume manager), reads its actual 0–100 value and verifies it after setting. Direct ALSA is only a compatibility fallback when the firmware service is absent. Failed reads disable the slider rather than showing a fabricated 50%; failed writes restore the actual reading. One bounded 100ms readback retry handles delayed application without an idle polling timer.


### 0.5.50 桌面手势回归修正
0.5.49 为恢复桌面多任务错误复用了应用退出截图动画，用户报告桌面缩小后又回桌面。修正：touchStart 固定 desktopEdge 标记（仅 loli workspace 的 desktop/apps、无对话框或照片）；touchMove 对 desktopEdge 只更新停顿判定，禁止 beginNavigationMotion/follow；touchEnd 仅停顿松手 openTasks，短滑无导航。普通应用退出动画保持。切勿再通过禁用桌面底边 edge 来规避动画，否则多任务也失效。横竖屏桌面短滑不截图、不缩放、停顿松手进多任务及完整 JS 回归均通过。系统应用动态入口继续仅收录明确 supportUnInstall=true 的包，LoliAPP 显式入口例外。

0.5.50 已经 Chaty 安装至 9377641：SHA256 校验通过、install/start ret=0，实机 manifest 确认0.5.50。手势行为由横竖屏自动回归验证，未模拟实机滑动；未发布商店。
