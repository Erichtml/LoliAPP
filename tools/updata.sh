#!/bin/bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PRODUCE_DIR="$PROJECT_ROOT/jsapi/produce"
LIBS_DIR="$PROJECT_ROOT/ui/libs"
VERSION_FILE="$PROJECT_ROOT/ui/src/res/version.js"
PACKAGE_FILE="$PROJECT_ROOT/ui/package.json"
UI_DIR="$PROJECT_ROOT/ui"
ADB_PATH="${ADB_PATH:-/mnt/h/Tools/ADB}"
ITERATE_VERSION=""
PACKAGE_TARGET=""
INSTALL_DEVICE=true
KEEP_CACHE=false

usage() {
    cat <<EOF
用法: $0 [选项]

选项:
  -h, --help          显示帮助
  -i, --iterate       版本号末位加一
  -n, --no-iterate    保持当前版本号
  -t, --target NAME   构建目标: rk（X）、cvi（S）、rka（A）；cva 为旧别名
  --no-install        构建并生成 AMR，但不安装设备
  --keep-cache        保留 ui/node_modules/.cache

默认行为保持兼容：交互询问是否迭代版本和构建目标，并尝试安装设备。
EOF
}

log_info() { printf '[INFO] %s\n' "$*"; }
log_warn() { printf '[WARN] %s\n' "$*"; }
log_error() { printf '[ERROR] %s\n' "$*" >&2; }

read_version() {
    if [ ! -f "$VERSION_FILE" ]; then
        log_error "未找到版本文件: $VERSION_FILE"
        exit 1
    fi
    local version
    version=$(sed -n "s/.*nowVersion = '\([^']*\)'.*/\1/p" "$VERSION_FILE" | head -n 1)
    if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
        log_error "版本号格式无效: ${version:-空}"
        exit 1
    fi
    printf '%s' "$version"
}

update_version() {
    local current="$1"
    local next
    next=$(awk -F. -v OFS=. '{$NF++; print}' <<< "$current")
    sed -i "s/nowVersion = '$current'/nowVersion = '$next'/" "$VERSION_FILE"
    # 同步更新 ui/package.json 的 version，保证打包产物内置版本号一致（构建时以 package.json 为准）
    if [ -f "$PACKAGE_FILE" ]; then
        sed -i "s/\"version\": \"$current\"/\"version\": \"$next\"/" "$PACKAGE_FILE"
    fi
    if [ "$(read_version)" != "$next" ]; then
        log_error "版本更新失败"
        exit 1
    fi
    printf '%s' "$next"
}

choose_target() {
    if [ -n "$PACKAGE_TARGET" ]; then
        return
    fi
    echo "请选择打包目标："
    echo "  1. rk  (x7，默认)"
    echo "  2. cvi"
    echo "  3. rka (A 系列，旧名 cva)"
    read -r -p "请输入选项 [1-3]: " choice
    choice=${choice:-1}
    case "$choice" in
        1) PACKAGE_TARGET=rk ;;
        2) PACKAGE_TARGET=cvi ;;
        3) PACKAGE_TARGET=rka ;;
        *) log_error "无效构建目标: $choice"; exit 1 ;;
    esac
}

configure_target() {
    local prefix="$1"
    local source_so
    local source_label
    case "$prefix" in
        rk)
            source_so="$PRODUCE_DIR/libjsapi_bridge_x7.so"
            source_label=x7
            ;;
        cvi)
            source_so="$PRODUCE_DIR/libjsapi_bridge_cvi.so"
            source_label=cvi
            ;;
        rka)
            source_so="$PRODUCE_DIR/libjsapi_bridge_cva.so"
            source_label=rka
            ;;
        *) log_error "未知构建目标: $prefix"; exit 1 ;;
    esac
    if [ ! -s "$source_so" ]; then
        log_error "未找到 $prefix 桥接库: $source_so"
        exit 1
    fi
    sed -i "s/export const deviceType = '[^']*';/export const deviceType = '$prefix';/" "$VERSION_FILE"
    cp "$source_so" "$LIBS_DIR/libjsapi_bridge.so"
    log_info "已选择 $prefix，复制 $source_label 架构桥接库"
}

clean_cache() {
    if [ "$KEEP_CACHE" = false ]; then
        rm -rf "$UI_DIR/node_modules/.cache"
        log_info "已清理 UI 构建缓存"
    else
        log_info "保留 UI 构建缓存"
    fi
}

install_device() {
    if [ "$INSTALL_DEVICE" = false ]; then
        log_info "已跳过设备安装（--no-install）"
        return
    fi
    local adb="$ADB_PATH/adb.exe"
    if [ ! -x "$adb" ] && [ ! -f "$adb" ]; then
        log_warn "未找到 adb，跳过设备安装: $adb"
        return
    fi
    if ! "$adb" get-state >/dev/null 2>&1; then
        log_warn "未检测到设备，跳过设备安装"
        return
    fi
    local host_path
    if command -v wslpath >/dev/null 2>&1; then
        host_path=$(wslpath -w "$1")
    else
        host_path="$1"
    fi
    "$adb" push "$host_path" /userdisk/Favorite/miniapp.amr
    "$adb" shell "miniapp_cli uninstall 8001687764241342" || true
    "$adb" shell "miniapp_cli install /userdisk/Favorite/miniapp.amr"
}

while [ "$#" -gt 0 ]; do
    case "$1" in
        -h|--help) usage; exit 0 ;;
        -i|--iterate) ITERATE_VERSION=y ;;
        -n|--no-iterate) ITERATE_VERSION=n ;;
        -t|--target) shift; PACKAGE_TARGET="${1:-}" ;;
        --no-install) INSTALL_DEVICE=false ;;
        --keep-cache) KEEP_CACHE=true ;;
        *) log_error "未知选项: $1"; usage; exit 1 ;;
    esac
    shift
done

if [ "$PACKAGE_TARGET" = cva ]; then PACKAGE_TARGET=rka; fi
if [ -n "$PACKAGE_TARGET" ] && [[ ! "$PACKAGE_TARGET" =~ ^(rk|cvi|rka)$ ]]; then
    log_error "未知构建目标: $PACKAGE_TARGET"
    exit 1
fi

current_version=$(read_version)
echo "当前版本: $current_version"
if [ -z "$ITERATE_VERSION" ]; then
    read -r -p "是否迭代版本 (版本号末位+1)？[y/N]: " ITERATE_VERSION
fi
if [[ "$ITERATE_VERSION" =~ ^[Yy]$ ]]; then
    final_version=$(update_version "$current_version")
    echo "版本已更新为: $final_version"
else
    final_version="$current_version"
    echo "保持当前版本: $final_version"
fi

choose_target
original_device_type=$(sed -n "s/.*deviceType = '\([^']*\)'.*/\1/p" "$VERSION_FILE" | head -n 1)
if [[ ! "$original_device_type" =~ ^(rk|cvi|rka)$ ]]; then
    log_error "版本文件缺少有效 deviceType"
    exit 1
fi
bridge_backup=$(mktemp)
cp "$LIBS_DIR/libjsapi_bridge.so" "$bridge_backup"
restore_target() {
    sed -i "s/export const deviceType = '[^']*';/export const deviceType = '$original_device_type';/" "$VERSION_FILE"
    cp "$bridge_backup" "$LIBS_DIR/libjsapi_bridge.so"
    rm -f "$bridge_backup"
}
trap restore_target EXIT
configure_target "$PACKAGE_TARGET"
clean_cache

cd "$UI_DIR"
log_info "开始生产构建"
build_started=$(date +%s)
LOLIAPP_DEVICE_TYPE="$PACKAGE_TARGET" npm run build:prod

app_id=$(node -p "require('./package.json').appid")
amr_file="$UI_DIR/${app_id}.${final_version//./_}.amr"
if [ ! -s "$amr_file" ] || [ "$(stat -c %Y "$amr_file")" -lt "$build_started" ]; then
    log_error "未找到本次生产构建产物"
    exit 1
fi
output="$PROJECT_ROOT/${PACKAGE_TARGET}_v${final_version}.amr"
cp "$amr_file" "$output"
log_info "产物已生成: $output"
if [ "$PACKAGE_TARGET" = rk ]; then
    cp "$amr_file" "$PROJECT_ROOT/loli_v${final_version}.amr"
    log_info "兼容旧更新地址: $PROJECT_ROOT/loli_v${final_version}.amr"
elif [ "$PACKAGE_TARGET" = rka ]; then
    cp "$amr_file" "$PROJECT_ROOT/cva_v${final_version}.amr"
    log_info "兼容旧 A 系列地址: $PROJECT_ROOT/cva_v${final_version}.amr"
fi
install_device "$output"
log_info "构建流程完成"
