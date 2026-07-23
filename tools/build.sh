#!/usr/bin/env bash
set -euo pipefail

# ============================================
# LoliAPP JSAPI 构建脚本
# 用法:
#   tools/build.sh --glibc32        # armv7 + glibc  (s6)
#   tools/build.sh --uclibc32       # armv7 + uclibc (a6)
#   tools/build.sh --glibc64        # aarch64 + glibc (x7)
#   tools/build.sh --all            # 三个全编译
#   tools/build.sh                  # 交互式菜单
# ============================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/config.sh"

# ---- 自动检测项目根目录 ----
PROJECT="$(cd "$SCRIPT_DIR/.." && pwd)"
DEPS_DIR="$PROJECT/jsapi/deps"
TMP_DIR="$PROJECT/tmp"
BUILD_TYPE="Release"
JOBS="$(nproc)"
# ---- 参数解析 ----
MODE=""
IS_RELEASE=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --glibc32)  MODE="glibc32";  shift ;;
    --uclibc32) MODE="uclibc32"; shift ;;
    --glibc64)  MODE="glibc64";  shift ;;
    --all)      MODE="all";      shift ;;
    --release)  IS_RELEASE=1;    shift ;;
    --help|-h)
      echo "用法: $0 [选项]"
      echo "  --glibc32    armv7 + glibc  (s6)"
      echo "  --uclibc32   armv7 + uclibc (a6)"
      echo "  --glibc64    aarch64 + glibc (x7)"
      echo "  --all        三个全编译"
      echo "  --release    自动增加 package.json 的最小版本号"
      echo "  (无参数)     交互式菜单"
      exit 0 ;;
    *) echo "未知参数: $1"; exit 1 ;;
  esac
done

if [ "$IS_RELEASE" -eq 1 ]; then
  echo "=> 启用 --release: 正在自动升级前端 UI 版本号..."
  pushd "$PROJECT/ui" > /dev/null
  npm version patch --no-git-tag-version
  popd > /dev/null
fi

# ---- 解析 profile ----
resolve_profile() {
  local arch="$1" clib="$2" ver="$3"
  local key="$arch:$clib:$ver"
  local val="${PROFILES[$key]:-}"
  if [ -z "$val" ]; then
    # 版本未指定，选可用的最新版
    local candidates=()
    for k in "${!PROFILES[@]}"; do
      [[ "$k" == "$arch:$clib:"* ]] && candidates+=("${k#$arch:$clib:}")
    done
    if [ ${#candidates[@]} -eq 0 ]; then
      echo "ERROR: 未找到 arch=$arch clib=$clib 的工具链配置"
      exit 1
    fi
    ver="$(printf '%s\n' "${candidates[@]}" | sort -ruV | head -1)"
    key="$arch:$clib:$ver"
    val="${PROFILES[$key]}"
  fi

  IFS='|' read -r TC_URL TC_PREFIX TC_EXTRACT DEPS_DEVICE <<< "$val"

  TC_NAME="${arch}-${clib}-${ver}"
  TOOLCHAIN_DIR="$TMP_DIR/toolchains/$TC_NAME"
  CROSS_TOOLCHAIN_PREFIX="$TOOLCHAIN_DIR/bin/$TC_PREFIX"
}

# ---- 工具链下载 & 解压 ----
ensure_toolchain() {
  if [ -f "$TOOLCHAIN_DIR/.extracted" ]; then
    echo "  工具链: 已缓存 $TOOLCHAIN_DIR"
    return
  fi

  if [ -z "$TC_URL" ]; then
    # 系统工具链
    if ! which "${TC_PREFIX}gcc" >/dev/null 2>&1; then
      echo "ERROR: 系统工具链 ${TC_PREFIX}gcc 未安装"
      echo "  sudo apt-get install gcc-${TC_PREFIX%-} g++-${TC_PREFIX%-}"
      exit 1
    fi
    CROSS_TOOLCHAIN_PREFIX="$(which "${TC_PREFIX}gcc" | sed 's/gcc$//')"
    echo "  工具链: 系统 ($CROSS_TOOLCHAIN_PREFIX)"
    return
  fi

  echo "  下载 $TC_NAME ..."
  mkdir -p "$TOOLCHAIN_DIR"
  local archive="${TC_URL##*/}"
  local archive_path="$TMP_DIR/$archive"

  if [ ! -f "$archive_path" ]; then
    wget -q --show-progress "$TC_URL" -O "$archive_path"
  fi

  echo "  解压 → $TOOLCHAIN_DIR"
  $TC_EXTRACT "$archive_path" -C "$TOOLCHAIN_DIR" --strip-components=1 2>/dev/null || \
    $TC_EXTRACT "$archive_path" -C "$TOOLCHAIN_DIR" 2>/dev/null || {
    echo "ERROR: 解压失败"; exit 1
  }
  touch "$TOOLCHAIN_DIR/.extracted"

  local gcc_path="$TOOLCHAIN_DIR/bin/${TC_PREFIX}gcc"
  [ ! -x "$gcc_path" ] && { echo "ERROR: 未找到编译器: $gcc_path"; exit 1; }
  echo "  工具链: $TOOLCHAIN_DIR"
}

# ---- 选择 deps 目录 ----
resolve_deps() {
  if [ -d "$DEPS_DIR/$DEPS_DEVICE/lib" ]; then
    DEPS_TARGET="$DEPS_DIR/$DEPS_DEVICE"
    echo "  deps: $DEPS_TARGET"
  else
    echo "WARN: deps 目录不存在: $DEPS_DIR/$DEPS_DEVICE/lib"
    DEPS_TARGET=""
  fi
}

# ---- 构建单个目标 ----
build_target() {
  local label="$1" arch="$2" clib="$3" ver="$4"

  echo ""
  echo "========================================"
  echo "  构建: $label  ($arch/$clib/$ver)"
  echo "========================================"

  resolve_profile "$arch" "$clib" "$ver"
  ensure_toolchain
  resolve_deps

  export CROSS_TOOLCHAIN_PREFIX
  export LOLIAPP_CLIB="$clib"
  if [ "$arch" = "aarch64" ]; then
    export ISCVI=false
  else
    export ISCVI=true
  fi

  local BUILD_DIR="$PROJECT/jsapi/build_$DEPS_DEVICE"
  rm -rf "$BUILD_DIR"
  mkdir -p "$BUILD_DIR"

  pushd "$BUILD_DIR" > /dev/null

  cmake .. \
    -DCMAKE_BUILD_TYPE="$BUILD_TYPE" \
    -DDEPS_ROOT="$DEPS_TARGET"

  make -j"$JOBS"

  local PRODUCE_DIR="$PROJECT/jsapi/produce"
  mkdir -p "$PRODUCE_DIR"
  local OUTPUT="loli-${label}-native.amr"
  cp libjsapi_bridge.so "$PRODUCE_DIR/$OUTPUT"
  ${CROSS_TOOLCHAIN_PREFIX}strip "$PRODUCE_DIR/$OUTPUT"

  popd > /dev/null

  echo "=> 正在同步构建前端 UI..."
  pushd "$PROJECT/ui" > /dev/null
  if [ ! -d "node_modules" ]; then
    npm install
  fi
  mkdir -p libs
  # 将编译好的 C++ 动态库放进 ui/libs，供打包机打包进最终 amr
  cp "$PRODUCE_DIR/$OUTPUT" libs/libjsapi_bridge.so
  
  # 清理旧的 .amr 包，防止拿到缓存
  rm -f *.amr
  
  npm run build:prod
  
  local ui_amr=""
  local candidate
  for candidate in *.amr; do
    [ -e "$candidate" ] || continue
    ui_amr="$candidate"
    break
  done
  if [ -n "$ui_amr" ]; then
    mkdir -p "$PROJECT/dist"
    mv "$ui_amr" "$PROJECT/dist/miniapp-${label}.amr"
    echo "✅ 完整构建完成 → $PROJECT/dist/miniapp-${label}.amr"
  else
    echo "❌ 前端构建失败"
    popd > /dev/null
    return 1
  fi
  popd > /dev/null
}

build_all() {
  build_target "glibc32"  "armv7"   "glibc"  ""
  build_target "uclibc32" "armv7"   "uclibc" ""
  build_target "glibc64"  "aarch64" "glibc"  ""
  echo "✅ 全部构建完成"
}

# ---- 交互式菜单 ----
interactive_menu() {
  echo ""
  echo "========================================"
  echo "  选择构建目标"
  echo "========================================"
  echo "  1. glibc32  - armv7+glibc  (s6)"
  echo "  2. uclibc32 - armv7+uclibc (a6)"
  echo "  3. glibc64  - aarch64+glibc (x7)"
  echo "  4. 全部"
  echo "  5. 取消"
  echo "========================================"
  read -p "请输入选项 [1-5]: " CHOICE
  CHOICE=${CHOICE:-5}

  if [[ "$CHOICE" =~ ^[1-4]$ ]]; then
    read -p "是否自动发布新版本 (最小版本号+1)? [y/N]: " RELEASE_CHOICE
    if [[ "$RELEASE_CHOICE" =~ ^[Yy]$ ]]; then
      echo "=> 交互模式: 正在自动升级前端 UI 版本号..."
      pushd "$PROJECT/ui" > /dev/null
      npm version patch --no-git-tag-version
      popd > /dev/null
    fi
  fi

  case "$CHOICE" in
    1) build_target "glibc32"  "armv7" "glibc"   "" ;;
    2) build_target "uclibc32" "armv7" "uclibc"  "" ;;
    3) build_target "glibc64"  "aarch64" "glibc" "" ;;
    4) build_all ;;
    5) echo "已取消"; exit 0 ;;
    *) echo "无效选项"; exit 1 ;;
  esac
}

# ---- 入口 ----
case "$MODE" in
  glibc32)  build_target "glibc32"  "armv7"   "glibc"  "" ;;
  uclibc32) build_target "uclibc32" "armv7"   "uclibc" "" ;;
  glibc64)  build_target "glibc64"  "aarch64" "glibc"  "" ;;
  all) build_all ;;
  "") interactive_menu ;;
esac
