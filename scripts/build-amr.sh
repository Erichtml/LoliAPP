#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "$0")/.." && pwd)"
: "${FALCON_SDK_ROOT:?Set FALCON_SDK_ROOT to the directory containing include/}"
: "${FALCON_CXX:?Set FALCON_CXX to the ARM64 glibc cross compiler}"
: "${FALCON_STRIP:?Set FALCON_STRIP to the ARM64 glibc strip tool}"
: "${LOLI_MUSL_PREFIX:?Set the ARM64 musl cross compiler prefix}"
if [[ ! -x "$project_dir/ui/node_modules/.bin/aiot-cli" ]]; then
  echo 'Install ui dependencies using npm --prefix ui install first.' >&2
  exit 1
fi
# QQ business logic uses a pinned, independent native bridge from LoliQQ.
if [[ -n "${QQ_NATIVE_LIBRARY:-}" ]]; then
  mkdir -p "$project_dir/ui/libs"
  cp "$QQ_NATIVE_LIBRARY" "$project_dir/ui/libs/libjsapi_bridge.so"
fi
if [[ ! -f "$project_dir/ui/libs/libjsapi_bridge.so" ]]; then
  echo 'Set QQ_NATIVE_LIBRARY to the ARM64 LoliQQ libjsapi_bridge.so.' >&2
  exit 1
fi
"$project_dir/scripts/build-pen.sh"
"$project_dir/scripts/build-native-video.sh"
mkdir -p "$project_dir/ui/libs" "$project_dir/ui/assets/runtime/assets" "$project_dir/out"
"$FALCON_CXX" -std=c++17 -fPIC -shared -O2 -fvisibility=hidden \
  -I"$FALCON_SDK_ROOT/include" "$project_dir/amr-native/framelab.cpp" -ldl \
  -o "$project_dir/ui/libs/libjsapi_framelab.so"
"$FALCON_CXX" -std=c++17 -fPIC -shared -O2 -fvisibility=hidden \
  -I"$FALCON_SDK_ROOT/include" "$project_dir/amr-native/featurecores.cpp" \
  -o "$project_dir/ui/libs/libjsapi_labcores.so"
"$FALCON_STRIP" "$project_dir/ui/libs/libjsapi_labcores.so"
cp "$project_dir/build-pen/loli-frame-lab" "$project_dir/ui/assets/runtime/loli-frame-lab"
"${LOLI_MUSL_PREFIX}strip" "$project_dir/ui/assets/runtime/loli-frame-lab"
"$FALCON_STRIP" "$project_dir/ui/libs/libjsapi_framelab.so"
# GPU driver libraries are glibc; isolate EGL/GLES in a matching helper, keeping
# the main software renderer statically linked with musl and independently usable.
"$FALCON_CXX" -std=c++14 -O2 -static-libstdc++ -static-libgcc \
  -I"$project_dir/vendor/gpu" "$project_dir/src/gpu_helper.cpp" -ldl -pthread \
  -o "$project_dir/ui/assets/runtime/loli-frame-gpu"
"$FALCON_STRIP" "$project_dir/ui/assets/runtime/loli-frame-gpu"

cp -R "$project_dir"/assets/. "$project_dir/ui/assets/runtime/assets/"
rm -f "$project_dir/ui/assets/runtime/assets/NotoSansSC-UI.ttf"
node - "$project_dir" <<'VERSION'
const fs=require('fs'),path=require('path'),root=process.argv[2];
const v=JSON.parse(fs.readFileSync(path.join(root,'ui/package.json'),'utf8')).version;
fs.writeFileSync(path.join(root,'ui/src/framework/app-version.js'), 'export const APP_VERSION='+JSON.stringify(v)+';\n');
VERSION
npm --prefix "$project_dir/ui" run build
node - "$project_dir" <<'JS'
const fs=require('fs'),path=require('path');const root=process.argv[2];
const p=require(path.join(root,'ui/package.json'));
const name=p.appid+'.'+p.version.replace(/\./g,'_')+'.amr';
fs.copyFileSync(path.join(root,'ui',name),path.join(root,'out',name));
console.log(path.join(root,'out',name));
JS
