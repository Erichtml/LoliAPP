#!/bin/bash

# Copyright (C) 2025 xiongzhuosen
#
# This file is part of miniapp.
#
# miniapp is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# miniapp is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with miniapp. If not, see <https://www.gnu.org/licenses/>.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

: "${LOLIAPP_UI_BUILD_CMD:=npm run build:prod}"
: "${LOLIAPP_DEVICE:=${DEVICE:-s6}}"

resolve_jsapi_deps() {
  local device="${LOLIAPP_DEVICE:-s6}"
  local deps_dir="${LOLIAPP_JSAPI_DEPS_DIR:-$REPO_ROOT/jsapi/deps/$device}"

  if [ ! -d "$deps_dir/include" ] || [ ! -d "$deps_dir/lib" ]; then
    echo "JSAPI deps not found for device '$device': $deps_dir" >&2
    echo "Expected directories: $deps_dir/include and $deps_dir/lib" >&2
    exit 1
  fi

  export LOLIAPP_DEVICE="$device"
  export LOLIAPP_JSAPI_DEPS_DIR="$deps_dir"
  export LOLIAPP_JSAPI_LIBDIR="$deps_dir/lib"
  export LOLIAPP_JSAPI_BUILD_DIR="$REPO_ROOT/jsapi/build/$device"
}

resolve_toolchain_prefix() {
  if [ -n "${CROSS_TOOLCHAIN_PREFIX:-}" ]; then
    return 0
  fi

  if [ -z "${LOLIAPP_TOOLCHAIN_DIR:-}" ] || [ -z "${TARGET_TRIPLE:-}" ]; then
    echo "CROSS_TOOLCHAIN_PREFIX is not set." >&2
    echo "Set CROSS_TOOLCHAIN_PREFIX directly, or set both LOLIAPP_TOOLCHAIN_DIR and TARGET_TRIPLE." >&2
    if [ -n "${TOOLCHAIN_DOWNLOAD_URL:-}" ]; then
      echo "Download: $TOOLCHAIN_DOWNLOAD_URL" >&2
    fi
    exit 1
  fi

  local toolchain_dir="$LOLIAPP_TOOLCHAIN_DIR"
  local toolchain_gcc="$toolchain_dir/bin/$TARGET_TRIPLE-gcc"

  if [ ! -x "$toolchain_gcc" ]; then
    echo "Toolchain not found: $toolchain_dir" >&2
    echo "Expected compiler: $toolchain_gcc" >&2
    if [ -n "${TOOLCHAIN_DOWNLOAD_URL:-}" ]; then
      echo "Download: $TOOLCHAIN_DOWNLOAD_URL" >&2
    fi
    exit 1
  fi

  export CROSS_TOOLCHAIN_PREFIX="$toolchain_dir/bin/$TARGET_TRIPLE-"
}

patch_ui_toolchain() {
  mkdir -p libs
  sed -i "s/compiler.parseComponent(content, { pad: 'line' })/compiler.parse(content, { pad: 'line' }).descriptor/g" ./node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js
  sed -i "s/path.resolve(__dirname, '.\/vue\/packages\/vue-template-compiler\/index.js')/'@vue\/compiler-sfc'/g" ./node_modules/aiot-vue-cli/cli-libs/index.js
  sed -i "s/compiler.parseComponent(content, { pad: true })/compiler.parse(content, { pad: true }).descriptor/g" ./node_modules/aiot-vue-cli/src/libs/parser.js
  sed -i "s/compiler.compile/compiler.compileTemplate/g" ./node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js
  sed -i "s/const replaceValues = {}/const replaceValues = { 'defineComponent': '' }/g" ./node_modules/aiot-vue-cli/src/libs/rollup.config.js
}

build_native() {
  cmake -S "$REPO_ROOT/jsapi" -B "$LOLIAPP_JSAPI_BUILD_DIR" -DCMAKE_BUILD_TYPE=Release
  make -C "$LOLIAPP_JSAPI_BUILD_DIR" -j"$(nproc)"
  mkdir -p "$REPO_ROOT/ui/libs"
  cp "$LOLIAPP_JSAPI_BUILD_DIR/libjsapi_bridge.so" "$LOLIAPP_JSAPI_LIBDIR"/*.so "$REPO_ROOT/ui/libs/"
}

build_ui() {
  mkdir -p "$REPO_ROOT/dist"
  cd "$REPO_ROOT/ui"
  npm install --no-package-lock
  patch_ui_toolchain
  bash -c "$LOLIAPP_UI_BUILD_CMD"
  cd "$REPO_ROOT"
}

create_distribution() {
  local output_name
  output_name="$(basename "$CROSS_TOOLCHAIN_PREFIX" | sed 's/-$//')"
  cp "$REPO_ROOT"/ui/800*.amr "$REPO_ROOT"/dist/miniapp-"$output_name".amr
}

resolve_jsapi_deps
resolve_toolchain_prefix
build_native
build_ui
create_distribution

echo "Build completed!"
