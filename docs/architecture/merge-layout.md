# LoliAPP Merge Layout

The merge target follows the stable repository layout. Shared code stays in the
shared directory; platform-specific implementations live in an explicit
platform directory.

```text
LoliAPP/
├── ui/                         # shared Falcon/Vue application
├── jsapi/
│   ├── src/                    # common native source
│   ├── src_rk/                 # RK-specific native source
│   ├── src_cvi/                # CVI-specific native source
│   ├── src_rka/                # RKA-specific native source
│   └── deps/{x7,s6,a6}/        # toolchain dependencies (rk/cvi/rka)
├── rime/                       # canonical Rime source and packages
├── tools/                      # build and packaging tools
├── docs/architecture/          # repository architecture
├── docs/device-debug/          # selected device-debug documentation
└── toolchains/                 # local, ignored build caches
```

`jsapi/CMakeLists.txt` will compile `jsapi/src` together with exactly one
`jsapi/src_<platform>` directory. A platform file replaces a shared file only
when the platform implementation is intentionally different. Build outputs,
prebuilt shared objects, debug environments, backups, and dependency caches are
not source directories and are excluded from the merge.

The staging checkout is based on stable commit `a5fcbe8862e266c04320c9206d2685b1355fd388`.
`rk` maps to `x7`, `cvi` to `s6`, and `rka` to `a6` for native dependencies.
Rime/Spell and Fetch are shared; Audio and video backends remain platform
overlays. `tools/build.sh` is the single entry point for native and frontend
builds, with `isCvi`/`isRkA` injected at packaging time.
