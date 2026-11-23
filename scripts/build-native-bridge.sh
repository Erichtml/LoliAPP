#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "$0")/.." && pwd)"
: "${FALCON_CROSS_PREFIX:?Set the ARM64 glibc compiler prefix}"
: "${FALCON_SDK_ROOT:?Set the Falcon SDK directory}"
: "${NATIVE_DEPS_ROOT:?Set the curl/sqlite dependency directory}"
: "${NATIVE_RIME_ROOT:?Set the ARM64 Rime static dependency directory}"
cmake -S "$project_dir/native-bridge" -B "$project_dir/build-native-bridge" -DCMAKE_BUILD_TYPE=Release
cmake --build "$project_dir/build-native-bridge" -j "${BUILD_JOBS:-4}"
mkdir -p "$project_dir/ui/libs"
cp "$project_dir/build-native-bridge/libjsapi_bridge.so" "$project_dir/ui/libs/libjsapi_bridge.so"
"${FALCON_CROSS_PREFIX}strip" --strip-unneeded "$project_dir/ui/libs/libjsapi_bridge.so"
