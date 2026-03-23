# Build Scripts

`tools/build.sh` is the shared build entrypoint for local use and GitHub Actions.

## Required toolchain config

Use one of these approaches before running `build.sh`:

- Set `CROSS_TOOLCHAIN_PREFIX` directly.
- Or set both `TARGET_TRIPLE` and `LOLIAPP_TOOLCHAIN_DIR`.
- Set `LOLIAPP_DEVICE` to choose `jsapi/deps/<device>`; defaults to `s6`.

Example:

```bash
export CROSS_TOOLCHAIN_PREFIX="$HOME/toolchain/arm-unknown-linux-gnueabihf/bin/arm-unknown-linux-gnueabihf-"
export LOLIAPP_DEVICE="s6"
bash tools/build.sh
```

Or:

```bash
export TARGET_TRIPLE="arm-unknown-linux-gnueabihf"
export LOLIAPP_TOOLCHAIN_DIR="$HOME/toolchain/$TARGET_TRIPLE"
export TOOLCHAIN_DOWNLOAD_URL="https://github.com/SkySight-666/arm-buildroot-linux-gnueabihf/releases/download/1.0.0/arm-unknown-linux-gnueabihf.xz"
export LOLIAPP_DEVICE="s6"
bash tools/build.sh
```

## Optional variables

- `LOLIAPP_UI_BUILD_CMD`: overrides the UI packaging command. Default is `npm run build:prod`.
- `LOLIAPP_DEVICE`: selects `jsapi/deps/<device>`. Default is `s6`.
- `LOLIAPP_JSAPI_DEPS_DIR`: overrides the selected JSAPI dependency directory directly.
- `TOOLCHAIN_DOWNLOAD_URL`: only used in error output when the toolchain is missing.

## Local wrappers

`tools/build_s6.sh` is intentionally ignored by git. Keep local device-specific wrappers there if you want shortcuts for personal development, but CI and shared docs should call `tools/build.sh`.
