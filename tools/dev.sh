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

# Variables
AUTO_UPDATE=false

# Parse args (only -a)
[ "$1" = "-a" ] && AUTO_UPDATE=true

# Setup toolchain prefix (CMakeLists.txt 会读取这个环境变量)
toolchain=$(find toolchain -mindepth 1 -maxdepth 1 -type d | head -n 1)
export CROSS_TOOLCHAIN_PREFIX=$(find $(pwd)/$toolchain/bin -name "*linux*gcc" | head -n 1 | sed 's/gcc$//')

# Build native library
cmake -S jsapi -B jsapi/build -DCMAKE_BUILD_TYPE=Release
make -C jsapi/build -j$(nproc)
cp jsapi/build/libjsapi_bridge.so ui/libs/

# Package UI
cd ui && pnpm install && export PNPM_HOME="/home/kali/.local/share/pnpm"
case ":$PATH:" in                                                                               *":$PNPM_HOME:"*) ;;
  *) export PATH="$PNPM_HOME:$PATH" ;;                                                        esac && aiot-cli -p && cd ..

# Create distribution
cp ui/800*.amr dist/miniapp-$(basename $CROSS_TOOLCHAIN_PREFIX | sed 's/-$//').amr

echo "Build completed!"
