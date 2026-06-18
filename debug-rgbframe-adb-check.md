# [OPEN] rgbframe adb check

## Context
- Goal: inspect the adb-connected Linux device and compare actual runtime environment with the rgbframe miniapp document.
- Scope: runtime evidence only, no business logic change before evidence collection.

## Hypotheses
1. The connected device does not fully match the documented Android-like filesystem and CLI layout.
2. `miniapp_cli` or `miniapp` is missing, unavailable in `PATH`, or behaves differently on this firmware.
3. The `rgbframe` native module is not installed in the framework-loadable flat `libs/` path.
4. The issue is earlier in the stack (miniapp runtime / JSAPI loading) rather than the chroot frame bridge itself.
5. Canvas size or lifecycle assumptions from the document do not match the actual device runtime.

## Evidence Plan
- Confirm adb target identity and shell environment.
- Check for `miniapp_cli`, `miniapp`, `pidof`, and key filesystem paths.
- Inspect running processes, app logs, installed package layout, and `rgbframe` artifacts if present.
- Compare findings against the document and propose next actions.

## Status
- Session opened. Initial evidence collected.

## Evidence
- `adb devices -l` shows one connected target: `MG12000010101716`, reported as `Nexus_4`, but shell identifies itself as `YoudaoDictionaryPen-716`.
- `uname -a` on device: `Linux YoudaoDictionaryPen-716 5.10.160 ... aarch64 GNU/Linux`.
- `getprop` is not available, so this is not a standard Android userspace even though it is reachable through `adb`.
- `/bin/miniapp_cli`, `/bin/miniapp`, and `/bin/pidof` exist.
- `/tmp`, `/userdata`, and `/userdisk` exist and are readable.
- `miniapp_cli --help` confirms document syntax like `miniapp_cli start {appId} --{page}`, `install`, and `capture`.
- `pidof miniapp` returned `213`, so the miniapp container is alive.
- `miniapp_cli capture /tmp/trae-rgbframe-check.png` returned `{"ret": 0}` and created the screenshot file successfully.
- No `rgbframe` files were found under `/userdisk`, `/userdata`, or `/tmp`.
- No installed package directory named `8001779290443383` was found under `/userdisk/secondary/miniapp/data/mini_app/pkg`.
- No `rgbframe` mapping was found in `/proc/$pid/maps` for the current `miniapp` process.
- Installed JSAPI shared objects exist for many other apps in flattened `a/libs` or `b/libs` paths, which supports the document's packaging expectation.
- Recent app log contains a generic `TypeError: not a function`, but no `rgbframe`, `dynamic_load_jsapi`, or module-load evidence yet.

## Interim Conclusion
- Hypothesis 1: confirmed in part. The device is Linux-first, so Android-only probes like `getprop` must be replaced, but the miniapp runtime layout still matches the document closely.
- Hypothesis 2: rejected. `miniapp_cli` and `miniapp` are present and working.
- Hypothesis 3: currently supported. There is no runtime evidence that `rgbframe` or app `8001779290443383` is installed.
- Hypothesis 4: currently supported. Failure is more likely before chroot frame bridging, because the target package/module is absent from runtime evidence.
- Hypothesis 5: not testable yet. The target page is not installed/running, so canvas-size assumptions cannot yet be verified.
