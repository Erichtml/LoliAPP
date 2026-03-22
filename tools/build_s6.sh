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
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
# 
# You should have received a copy of the GNU General Public License
# along with miniapp.  If not, see <https://www.gnu.org/licenses/>.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

# Variables
AUTO_UPDATE=false
TARGET_TRIPLE=arm-unknown-linux-gnueabihf
DEFAULT_TOOLCHAIN_DIR="$HOME/toolchain/$TARGET_TRIPLE"
TOOLCHAIN_DOWNLOAD_URL="https://github.com/SkySight-666/arm-buildroot-linux-gnueabihf/releases/download/1.0.0/arm-unknown-linux-gnueabihf.xz"

# Parse args (only -a)
[ "$1" = "-a" ] && AUTO_UPDATE=true

# Setup toolchain prefix (CMakeLists.txt 会读取这个环境变量)
if [ -z "${CROSS_TOOLCHAIN_PREFIX:-}" ]; then
  TOOLCHAIN_DIR="${LOLIAPP_TOOLCHAIN_DIR:-$DEFAULT_TOOLCHAIN_DIR}"
  TOOLCHAIN_GCC="$TOOLCHAIN_DIR/bin/$TARGET_TRIPLE-gcc"

  if [ ! -x "$TOOLCHAIN_GCC" ]; then
    echo "Toolchain not found: $TOOLCHAIN_DIR" >&2
    echo "Expected compiler: $TOOLCHAIN_GCC" >&2
    echo "Please install the toolchain to $DEFAULT_TOOLCHAIN_DIR" >&2
    echo "Download: $TOOLCHAIN_DOWNLOAD_URL" >&2
    exit 1
  fi

  export CROSS_TOOLCHAIN_PREFIX="$TOOLCHAIN_DIR/bin/$TARGET_TRIPLE-"
fi

# Build native library
cmake -S "$REPO_ROOT/jsapi" -B "$REPO_ROOT/jsapi/build" -DCMAKE_BUILD_TYPE=Release
make -C "$REPO_ROOT/jsapi/build" -j"$(nproc)"
mkdir -p "$REPO_ROOT/ui/libs"
cp "$REPO_ROOT/jsapi/build/libjsapi_bridge.so" "$REPO_ROOT"/jsapi/lib/*.so "$REPO_ROOT/ui/libs/"

# Package UI
mkdir -p "$REPO_ROOT/dist"
cd "$REPO_ROOT/ui"
npm install --no-package-lock
mkdir -p libs
sed -i "s/compiler.parseComponent(content, { pad: 'line' })/compiler.parse(content, { pad: 'line' }).descriptor/g" ./node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js
sed -i "s/path.resolve(__dirname, '.\/vue\/packages\/vue-template-compiler\/index.js')/'@vue\/compiler-sfc'/g" ./node_modules/aiot-vue-cli/cli-libs/index.js
sed -i "s/compiler.parseComponent(content, { pad: true })/compiler.parse(content, { pad: true }).descriptor/g" ./node_modules/aiot-vue-cli/src/libs/parser.js
sed -i "s/compiler.compile/compiler.compileTemplate/g" ./node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js
sed -i "s/const replaceValues = {}/const replaceValues = { 'defineComponent': '' }/g" ./node_modules/aiot-vue-cli/src/libs/rollup.config.js
npm run build:prod
cd ..

# Create distribution
cp "$REPO_ROOT"/ui/800*.amr "$REPO_ROOT"/dist/miniapp-"$(basename "$CROSS_TOOLCHAIN_PREFIX" | sed 's/-$//')".amr

echo "Build completed!"
