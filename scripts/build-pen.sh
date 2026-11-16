#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "$0")/.." && pwd)"
: "${LOLI_MUSL_PREFIX:?Set the full path prefix ending in aarch64-linux-musl-}"
cmake -S "$project_dir" -B "$project_dir/build-pen" \
  -DCMAKE_TOOLCHAIN_FILE="$project_dir/cmake/aarch64-musl.cmake" \
  -DCMAKE_BUILD_TYPE=Release -DLFL_BUNDLED_FREETYPE=ON
cmake --build "$project_dir/build-pen" --target loli-frame-lab -j "${BUILD_JOBS:-4}"
