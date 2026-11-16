#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "$0")/.." && pwd)"
cmake -S "$project_dir" -B "$project_dir/build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$project_dir/build" --target loli-frame-lab -j "${BUILD_JOBS:-4}"
ctest --test-dir "$project_dir/build" --output-on-failure
mkdir -p "$project_dir/out"
for size in 800x240 960x280 1024x320; do
  "$project_dir/build/loli-frame-lab" --width "${size%x*}" --height "${size#*x}" --self-test --snapshot "$project_dir/out/light-$size.bmp"
done
"$project_dir/build/loli-frame-lab" --snapshot "$project_dir/out/dark-960x280.bmp"
