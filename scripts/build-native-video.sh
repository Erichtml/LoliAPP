#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "$0")/.." && pwd)"
video_deps="${FALCON_VIDEO_DEPS_ROOT:-$FALCON_SDK_ROOT/..}"
mkdir -p "$project_dir/ui/libs"
"$FALCON_CXX" -std=c++17 -O2 -fPIC -shared -fvisibility=hidden -ffunction-sections -fdata-sections -Wl,-Bsymbolic,--gc-sections \
 -I"$FALCON_SDK_ROOT/include" -I"$video_deps/include" -I"$project_dir/amr-native" \
 "$project_dir/amr-native/labvideo.cpp" "$project_dir/amr-native/Video/Video.cpp" \
 "$FALCON_SDK_ROOT"/src/jqutil_v2/*.cpp \
 -L"$video_deps/lib" -lcurl -lpthread -ldl \
 -o "$project_dir/ui/libs/libjsapi_labvideo.so"
"$FALCON_STRIP" "$project_dir/ui/libs/libjsapi_labvideo.so"
