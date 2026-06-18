#!/bin/bash

# ============================================================
# newproject.sh — PulseBox / Falcon miniapp 项目生成器
#
# 交互式创建项目，逐步询问参数并提供默认值。
# 自动生成目录结构、下载工具链、获取 MD3 图标。
#
# 用法:
#   ./tools/newproject.sh                    # 全程交互
#   ./tools/newproject.sh myapp              # 指定项目名，其余交互
#   ./tools/newproject.sh myapp --device a6p # 指定设备，跳过询问
# ============================================================

set -e

# 使用 $'...' 语法确保转义码在所有环境下正确
RED=$'\033[0;31m'
GREEN=$'\033[0;32m'
YELLOW=$'\033[1;33m'
BLUE=$'\033[0;34m'
CYAN=$'\033[0;36m'
BOLD=$'\033[1m'
NC=$'\033[0m'

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# 输出辅助函数 - 用 echo -e 配合变量扩展
log_info()    { echo -e "  ${CYAN}▸${NC} $1"; }
log_ok()      { echo -e "  ${GREEN}✓${NC} $1"; }
log_warn()    { echo -e "  ${YELLOW}⚠${NC} $1"; }
log_error()   { echo -e "  ${RED}✗${NC} $1" >&2; }
log_step()    { echo -e "\n${BOLD}${BLUE}[$1]${NC} ${BOLD}$2${NC}"; }

# ============================================================
# 设备目标定义
# ============================================================
declare -A DEVICE_NAMES=(
    [a6p]="有道词典笔 A6 Pro (armv7-eabihf, uclibc)"
    [p5]="有道词典笔 P5 (aarch64, glibc)"
    [s6p]="有道词典笔 S6 Pro (armv7-eabihf, glibc)"
    [x5]="有道词典笔 X5 (armv7-eabihf, glibc)"
    [x7]="有道词典笔 X7 (aarch64, glibc)"
)
declare -A TOOLCHAIN_URLS=(
    [a6p]="https://github.com/penosext/Cloudpan/releases/download/toolchains/armv7-eabihf--uclibc--bleeding-edge-2018.11-1.tar.bz2"
    [p5]="https://github.com/penosext/Cloudpan/releases/download/toolchains/aarch64--glibc--stable-2018.11-1.tar.bz2"
    [s6p]="https://github.com/penosext/Cloudpan/releases/download/toolchains/armv7-eabihf--glibc--stable-2018.11-1.tar.bz2"
    [x5]="https://github.com/penosext/Cloudpan/releases/download/toolchains/armv7-eabihf--glibc--stable-2018.11-1.tar.bz2"
    [x7]="https://github.com/penosext/Cloudpan/releases/download/toolchains/aarch64--glibc--stable-2018.11-1.tar.bz2"
)
declare -A VERSION_URLS=(
    [a6p]="https://github.com/penosext/Cloudpan/releases/download/PenA6Pro/A6PversionInfo.tar.gz"
    [p5]="https://github.com/penosext/Cloudpan/releases/download/PenP5/versionInfo_p5.tar.gz"
    [s6p]="https://github.com/penosext/Cloudpan/releases/download/PenS6Pro/S6PversionInfo.tar.gz"
    [x5]="https://github.com/penosext/Cloudpan/releases/download/PenX5/X5versionInfo.tar.gz"
    [x7]="https://github.com/penosext/Cloudpan/releases/download/PenX7/X7versionInfo.tar.gz"
)
DEVICE_KEYS=(a6p p5 s6p x5 x7)
declare -A TOOLCHAIN_DIRS=(
    [a6p]="armv7-eabihf--uclibc--bleeding-edge-2018.11-1"
    [p5]="aarch64--glibc--stable-2018.11-1"
    [s6p]="armv7-eabihf--glibc--stable-2018.11-1"
    [x5]="armv7-eabihf--glibc--stable-2018.11-1"
    [x7]="aarch64--glibc--stable-2018.11-1"
)
declare -A GCC_PREFIXES=(
    [a6p]="armv7-buildroot-linux-uclibcgnueabihf"
    [p5]="aarch64-buildroot-linux-gnu"
    [s6p]="armv7-buildroot-linux-gnueabihf"
    [x5]="armv7-buildroot-linux-gnueabihf"
    [x7]="aarch64-buildroot-linux-gnu"
)

# ============================================================
# 辅助函数
# ============================================================
ask() {
    local prompt="$1" default="$2" value
    if [ -n "$default" ]; then
        echo -ne "  ${CYAN}?${NC} ${prompt} ${YELLOW}[${default}]${NC}: " >&2
    else
        echo -ne "  ${CYAN}?${NC} ${prompt}: " >&2
    fi
    read -r value
    echo "${value:-$default}"
}

ask_yn() {
    local prompt="$1" default="${2:-y}" value
    if [ "$default" = "y" ]; then
        echo -ne "  ${CYAN}?${NC} ${prompt} ${YELLOW}[Y/n]${NC}: " >&2
    else
        echo -ne "  ${CYAN}?${NC} ${prompt} ${YELLOW}[y/N]${NC}: " >&2
    fi
    read -r value
    value="${value:-$default}"
    [[ "$value" =~ ^[Yy] ]]
}

ask_choice() {
    local prompt="$1" default="$2"
    shift 2
    local options=("$@")
    echo -e "  ${CYAN}?${NC} ${prompt}" >&2
    local i=1
    for opt in "${options[@]}"; do
        if [ "$opt" = "$default" ]; then
            echo -e "     ${GREEN}${i})${NC} ${opt} ${YELLOW}(默认)${NC}" >&2
        else
            echo -e "     ${GREEN}${i})${NC} ${opt}" >&2
        fi
        i=$((i + 1))
    done
    echo -ne "  选择 [1-${#options[@]}]: " >&2
    read -r choice
    choice="${choice:-1}"
    if [[ "$choice" =~ ^[0-9]+$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le "${#options[@]}" ]; then
        echo "${options[$((choice - 1))]}"
    else
        echo "$default"
    fi
}

download_file() {
    local url="$1" output="$2" desc="$3"
    log_info "下载 ${desc}..."
    if command -v wget &>/dev/null; then
        wget -q --show-progress -O "$output" "$url" 2>&1 | tail -1
    elif command -v curl &>/dev/null; then
        curl -L --progress-bar -o "$output" "$url"
    else
        log_error "需要 wget 或 curl"
        return 1
    fi
    if [ ! -f "$output" ] || [ ! -s "$output" ]; then
        log_error "下载失败: $desc"
        return 1
    fi
    log_ok "下载完成: $(du -h "$output" | cut -f1)"
}

# ============================================================
# 解析命令行参数（预设值，跳过对应询问）
# ============================================================
PRESET_NAME=""
PRESET_DEVICE=""
PRESET_APPID=""
PRESET_OUTPUT=""
PRESET_DATA_ROOT=""
PRESET_ICONS=""
PRESET_GIT=""
PRESET_DEPS=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        -h|--help)
            echo "用法: newproject.sh <项目名> [选项]"
            echo ""
            echo "选项:"
            echo "  --device <型号>    设备目标 (a6p/p5/s6p/x5/x7)"
            echo "  --appid <id>       miniapp ID"
            echo "  --output <dir>     输出目录"
            echo "  --data-root <path> 数据目录"
            echo "  --icons            获取 MD3 图标"
            echo "  --no-icons         跳过图标"
            echo "  --no-deps          跳过 pnpm install + Vue 3 补丁"
            echo "  --no-git           跳过 git init"
            echo "  -h, --help         帮助"
            exit 0
            ;;
        --device)      PRESET_DEVICE="$2"; shift 2 ;;
        --appid)       PRESET_APPID="$2"; shift 2 ;;
        --output)      PRESET_OUTPUT="$2"; shift 2 ;;
        --data-root)   PRESET_DATA_ROOT="$2"; shift 2 ;;
        --icons)       PRESET_ICONS="y"; shift ;;
        --no-icons)    PRESET_ICONS="n"; shift ;;
        --no-deps)     PRESET_DEPS="n"; shift ;;
        --no-git)      PRESET_GIT="n"; shift ;;
        -*)            log_error "未知选项: $1"; exit 1 ;;
        *)
            if [ -z "$PRESET_NAME" ]; then
                PRESET_NAME="$1"
            else
                log_error "多余参数: $1"
                exit 1
            fi
            shift
            ;;
    esac
done

# ============================================================
# 判断是否全自动模式
# ============================================================
AUTO_MODE=false
if [ -n "$PRESET_NAME" ] && [ -n "$PRESET_DEVICE" ] && [ -n "$PRESET_OUTPUT" ] && [ -n "$PRESET_DATA_ROOT" ] && [ -n "$PRESET_ICONS" ] && [ -n "$PRESET_GIT" ]; then
    AUTO_MODE=true
fi

# ============================================================
# 交互式询问
# ============================================================
if [ "$AUTO_MODE" = false ]; then
clear 2>/dev/null || true
echo ""
echo -e "${BOLD}${BLUE}╔══════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${BLUE}║     PulseBox 项目生成器                      ║${NC}"
echo -e "${BOLD}${BLUE}║     Falcon miniapp / 原生 C++ 脚手架         ║${NC}"
echo -e "${BOLD}${BLUE}╚══════════════════════════════════════════════╝${NC}"
echo ""

# ---- 1. 项目名 ----
log_step "1/9" "项目基本信息"
PROJECT_NAME=$(ask "项目名称" "$PRESET_NAME")
if [ -z "$PROJECT_NAME" ]; then
    log_error "项目名称不能为空"
    exit 1
fi

SAFE_NAME=$(echo "$PROJECT_NAME" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | sed 's/__*/_/g' | sed 's/^_//;s/_$//')
log_info "标识符: ${CYAN}${SAFE_NAME}${NC}"

# ---- 2. 设备目标 ----
echo ""
DEVICE_DISPLAY=()
for _dk in "${DEVICE_KEYS[@]}"; do
    DEVICE_DISPLAY+=("${_dk} — ${DEVICE_NAMES[$_dk]}")
done
DEFAULT_DEVICE_KEY="${PRESET_DEVICE:-a6p}"
DEFAULT_DEVICE_DISP="${DEFAULT_DEVICE_KEY} — ${DEVICE_NAMES[$DEFAULT_DEVICE_KEY]}"
DEVICE_CHOICE=$(ask_choice "目标设备型号" "$DEFAULT_DEVICE_DISP" "${DEVICE_DISPLAY[@]}")
DEVICE=$(echo "$DEVICE_CHOICE" | cut -d' ' -f1)
DEVICE_NAME="${DEVICE_NAMES[$DEVICE]}"
log_info "已选: ${CYAN}${DEVICE}${NC} — ${DEVICE_NAME}"

# ---- 3. App ID ----
echo ""
DEFAULT_APPID="${PRESET_APPID:-800$(printf '%013d' $((RANDOM * RANDOM % 10000000000000)))}"
APPID=$(ask "miniapp App ID" "$DEFAULT_APPID")

# ---- 4. 输出目录 ----
echo ""
DEFAULT_OUTPUT="${PRESET_OUTPUT:-./${PROJECT_NAME}}"
OUTPUT_DIR=$(ask "输出目录" "$DEFAULT_OUTPUT")

# ---- 5. 数据目录 ----
echo ""
DEFAULT_DATA="${PRESET_DATA_ROOT:-/userdisk/${SAFE_NAME}}"
DATA_ROOT=$(ask "运行时数据目录" "$DEFAULT_DATA")

# ---- 6. 工具链 ----
echo ""
log_step "2/9" "工具链与依赖库"
DOWNLOAD_TOOLCHAIN=true
if [ -d "$OUTPUT_DIR/jsapi/toolchains" ]; then
    log_warn "工具链目录已存在"
    DOWNLOAD_TOOLCHAIN=false
fi
if [ "$DOWNLOAD_TOOLCHAIN" = true ]; then
    ask_yn "自动下载 ${DEVICE} 交叉编译工具链 + libcurl + libsqlite3？" "y" && DOWNLOAD_TOOLCHAIN=true || DOWNLOAD_TOOLCHAIN=false
fi

# ---- 7. MD3 图标 ----
echo ""
log_step "3/9" "Material Design 3 图标"
if [ "${PRESET_ICONS:-y}" = "y" ]; then
    ask_yn "从 Google Fonts 获取 43 个 MD3 图标（需联网 + node）？" "y" && FETCH_ICONS=true || FETCH_ICONS=false
else
    FETCH_ICONS=false
fi

# ---- 8. Git ----
echo ""
if [ "${PRESET_GIT:-y}" = "y" ]; then
    ask_yn "初始化 Git 仓库？" "y" && INIT_GIT=true || INIT_GIT=false
else
    INIT_GIT=false
fi

# ---- 9. 安装依赖 ----
echo ""
INSTALL_DEPS=true
if [ "${PRESET_DEPS:-y}" = "n" ]; then
    INSTALL_DEPS=false
else
    ask_yn "安装前端依赖 + 应用 Vue 3 补丁？" "y" || INSTALL_DEPS=false
fi

# ============================================================
# 确认
# ============================================================
echo ""
log_step "4/9" "确认配置"
echo ""
echo -e "  项目名称:    ${BOLD}${PROJECT_NAME}${NC}"
echo -e "  标识符:      ${CYAN}${SAFE_NAME}${NC}"
echo -e "  设备目标:    ${CYAN}${DEVICE}${NC} — ${DEVICE_NAME}"
echo -e "  App ID:      ${CYAN}${APPID}${NC}"
echo -e "  输出目录:    ${CYAN}${OUTPUT_DIR}${NC}"
echo -e "  数据目录:    ${CYAN}${DATA_ROOT}${NC}"

if $DOWNLOAD_TOOLCHAIN; then
    echo -e "  下载工具链:  ${GREEN}是${NC}"
else
    echo -e "  下载工具链:  ${YELLOW}否${NC}"
fi

if $FETCH_ICONS; then
    echo -e "  获取图标:    ${GREEN}是${NC}"
else
    echo -e "  获取图标:    ${YELLOW}否${NC}"
fi

if $INIT_GIT; then
    echo -e "  初始化 Git:  ${GREEN}是${NC}"
else
    echo -e "  初始化 Git:  ${YELLOW}否${NC}"
fi

if $INSTALL_DEPS; then
    echo -e "  安装依赖:    ${GREEN}是${NC}"
else
    echo -e "  安装依赖:    ${YELLOW}否${NC}"
fi

echo ""

if ! ask_yn "确认以上配置，开始创建项目？" "y"; then
    log_warn "已取消"
    exit 0
fi

else
# ---- AUTO_MODE: 直接赋值 ----
PROJECT_NAME="$PRESET_NAME"
SAFE_NAME=$(echo "$PROJECT_NAME" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | sed 's/__*/_/g' | sed 's/^_//;s/_$//')
DEVICE="$PRESET_DEVICE"
DEVICE_NAME="${DEVICE_NAMES[$DEVICE]}"
APPID="${PRESET_APPID:-800$(printf '%013d' $((RANDOM * RANDOM % 10000000000000)))}"
OUTPUT_DIR="$PRESET_OUTPUT"
DATA_ROOT="$PRESET_DATA_ROOT"
DOWNLOAD_TOOLCHAIN=true
[ "$PRESET_ICONS" = "n" ] && FETCH_ICONS=false || FETCH_ICONS=true
[ "$PRESET_GIT" = "n" ] && INIT_GIT=false || INIT_GIT=true
[ "$PRESET_DEPS" = "n" ] && INSTALL_DEPS=false || INSTALL_DEPS=true
fi

# ============================================================
# 5/7 — 生成项目文件
# ============================================================
echo ""
log_step "5/9" "生成项目文件"

mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
mkdir -p "$OUTPUT_DIR"/{jsapi/src,tools,docs,ui/src/{pages/{index,update},styles,@types,images/icons}}

# ---- .gitignore ----
cat > "${OUTPUT_DIR}/.gitignore" <<'GITIGNORE'
**/node_modules
ui/.*
ui/libs
**/*.amr
dist/
.venv/
.crush/
.bg-shell/
jsapi/lib
jsapi/include
jsapi/build
jsapi/toolchains
tmp/
ui/pnpm-lock.yaml
*.bak
GITIGNORE
log_ok ".gitignore"

# ---- README.md ----
cat > "${OUTPUT_DIR}/README.md" <<README
# ${PROJECT_NAME}

Falcon miniapp for ${DEVICE_NAME}.

## Build

\`\`\`bash
./tools/build.sh
\`\`\`

## Data

All runtime data: \`${DATA_ROOT}/\`
README
log_ok "README.md"

# ---- AGENTS.md ----
cat > "${OUTPUT_DIR}/AGENTS.md" <<AGENTS
# AGENTS.md

Project: ${PROJECT_NAME} | Device: ${DEVICE} | Data: ${DATA_ROOT}

## Commands

\`\`\`bash
./tools/build.sh              # full build
./tools/build.sh -c           # version check only
./tools/build.sh -a           # auto-sync version
cmake -S jsapi -B jsapi/build && make -C jsapi/build -j \$(nproc)
\`\`\`

## Structure

- \`jsapi/\`: C++ native module (CMake, cross-compiled)
- \`ui/\`: Falcon miniapp (Vue 3 + TypeScript)
- \`tools/\`: Build scripts
- \`docs/pen/\`: Design spec + API reference
AGENTS
log_ok "AGENTS.md"

# ---- docs/ ----
cat > "${OUTPUT_DIR}/docs/project-overview.md" <<DOCS
# ${PROJECT_NAME}

## 设备

${DEVICE_NAME}

## 数据目录

\`${DATA_ROOT}/\`
DOCS
log_ok "docs/project-overview.md"

# ---- jsapi/ ----
TC_DIR_NAME="${TOOLCHAIN_DIRS[$DEVICE]}"
GCC_PREFIX="${GCC_PREFIXES[$DEVICE]}"
cat > "${OUTPUT_DIR}/jsapi/CMakeLists.txt" <<CMAKE
cmake_minimum_required(VERSION 3.10)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
project(jsapi_${SAFE_NAME} C CXX)
set(LIB_NAME jsapi_${SAFE_NAME})

if(NOT DEFINED ENV{CROSS_TOOLCHAIN_PREFIX})
    set(CMAKE_C_COMPILER   "\${CMAKE_SOURCE_DIR}/toolchains/${TC_DIR_NAME}/bin/${GCC_PREFIX}-gcc")
    set(CMAKE_CXX_COMPILER "\${CMAKE_SOURCE_DIR}/toolchains/${TC_DIR_NAME}/bin/${GCC_PREFIX}-g++")
else()
    set(CMAKE_C_COMPILER   "\$ENV{CROSS_TOOLCHAIN_PREFIX}gcc")
    set(CMAKE_CXX_COMPILER "\$ENV{CROSS_TOOLCHAIN_PREFIX}g++")
endif()

set(CMAKE_FIND_ROOT_PATH "\${CMAKE_SOURCE_DIR}/lib")
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)

include_directories(
    \${CMAKE_SOURCE_DIR}/src/
    \${CMAKE_SOURCE_DIR}/include
)

set(CMAKE_CXX_STANDARD 17)
add_compile_options(-Wall -Werror=return-type -Wno-psabi)
if(CMAKE_BUILD_TYPE STREQUAL "Release")
    add_compile_options(-Os)
else()
    add_compile_options(-g -O0 -Wformat -Wformat-security -fstack-protector --param ssp-buffer-size=4)
endif()

set(SOURCES src/main.cpp)

# 生成可执行文件（hello world 测试用）
add_executable(\${LIB_NAME} \${SOURCES})

# 如果要生成 QuickJS 原生模块，改用：
# add_library(\${LIB_NAME} SHARED \${SOURCES})
# target_link_libraries(\${LIB_NAME} PRIVATE -Wl,-unresolved-symbols=ignore-all)
CMAKE
log_ok "jsapi/CMakeLists.txt"

cat > "${OUTPUT_DIR}/jsapi/src/main.cpp" <<CPP
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>

static const char* DATA_ROOT = "${DATA_ROOT}";

static void ensure_data_dir() {
    char cmd[512];
    snprintf(cmd, sizeof(cmd), "mkdir -p %s", DATA_ROOT);
    system(cmd);
}

int main(int argc, char* argv[]) {
    printf("=== ${PROJECT_NAME} ===\n");
    printf("Device: ${DEVICE} (${DEVICE_NAME})\n");
    printf("Data:   %s\n", DATA_ROOT);

    ensure_data_dir();

    char path[512];
    snprintf(path, sizeof(path), "%s/greeting.txt", DATA_ROOT);

    FILE* f = fopen(path, "w");
    if (f) {
        time_t now = time(NULL);
        char ts[64];
        strftime(ts, sizeof(ts), "%Y-%m-%d %H:%M:%S", localtime(&now));
        fprintf(f, "Hello from ${PROJECT_NAME}!\n");
        fprintf(f, "Built: %s\n", ts);
        fclose(f);
        printf("[OK] Written to %s\n", path);
    }

    printf("Done.\n");
    return 0;
}
CPP
log_ok "jsapi/src/main.cpp"

# ---- tools/build.sh ----
cat > "${OUTPUT_DIR}/tools/build.sh" <<'BUILDSCRIPT'
#!/bin/bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

log_info()    { echo "[INFO] $1"; }
log_error()   { echo -e "\033[0;31m[ERROR]\033[0m $1" >&2; }
log_success() { echo -e "\033[0;32m[SUCCESS]\033[0m $1"; }

setup_toolchain() {
    local toolchain
    toolchain=$(find "$REPO_ROOT/jsapi/toolchains" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | head -n 1)
    if [ -z "$toolchain" ]; then
        log_error "No toolchain in jsapi/toolchains/"; return 1
    fi
    export CROSS_TOOLCHAIN_PREFIX
    CROSS_TOOLCHAIN_PREFIX=$(find "$toolchain/bin" -name "*buildroot*gcc" | head -n 1 | sed 's/gcc$//')
    if [ -z "$CROSS_TOOLCHAIN_PREFIX" ]; then
        log_error "No gcc in toolchain"; return 1
    fi
    log_info "Toolchain: $CROSS_TOOLCHAIN_PREFIX"
}

build_native() {
    log_info "Building native..."
    cmake -S "$REPO_ROOT/jsapi" -B "$REPO_ROOT/jsapi/build"
    sed -i "s/-Wl,--dependency-file=[^ ]*//g" "$REPO_ROOT/jsapi/build/CMakeFiles/"*"/link.txt" 2>/dev/null || true
    make -C "$REPO_ROOT/jsapi/build" -j "$(nproc)"
    mkdir -p "$REPO_ROOT/ui/libs"
    # 复制可执行文件或 .so 到 ui/libs/
    cp "$REPO_ROOT/jsapi/build/jsapi_"*".so" "$REPO_ROOT/ui/libs/" 2>/dev/null || \
    cp "$REPO_ROOT/jsapi/build/jsapi_"* "$REPO_ROOT/ui/libs/" 2>/dev/null || true
    log_success "Native build done"
}

package_ui() {
    if [ ! -f "$REPO_ROOT/ui/package.json" ]; then return 0; fi
    log_info "Packaging UI..."
    pnpm -C "$REPO_ROOT/ui" package
    log_success "UI packaged"
}

create_dist() {
    mkdir -p "$REPO_ROOT/dist"
    local amr
    amr=$(find "$REPO_ROOT/ui" -maxdepth 1 -name "800*.amr" -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 1 | cut -d' ' -f2-)
    if [ -n "$amr" ]; then
        cp "$amr" "$REPO_ROOT/dist/"
        log_success "Distribution: dist/$(basename "$amr")"
    fi
}

mkdir -p "$REPO_ROOT/ui/libs" "$REPO_ROOT/dist"
setup_toolchain
build_native
package_ui
create_dist
log_success "Build complete!"
BUILDSCRIPT
chmod +x "${OUTPUT_DIR}/tools/build.sh"
log_ok "tools/build.sh"

# ---- tools/package.json + fetch-md3-icons.js ----
cat > "${OUTPUT_DIR}/tools/package.json" <<TOOLSJSON
{
  "name": "${SAFE_NAME}-tools",
  "version": "1.0.0",
  "private": true,
  "scripts": { "fetch-icons": "node fetch-md3-icons.js" },
  "dependencies": { "sharp": "^0.34.5" },
  "packageManager": "pnpm@10.12.4"
}
TOOLSJSON

cat > "${OUTPUT_DIR}/tools/fetch-md3-icons.js" << 'ICONJS'
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const https = require('https');

const iconsDir = path.resolve(__dirname, '../ui/src/images/icons');
const RESOLUTION = 256;

const MD3_MAP = {
    search: 'search', player: 'play_circle', play: 'play_arrow',
    pause_circle: 'pause_circle', ai: 'smart_toy', device: 'smartphone',
    settings: 'settings', download: 'download', info: 'info',
    folder: 'folder', close: 'close', skip_previous: 'skip_previous',
    skip_next: 'skip_next', repeat: 'repeat', repeat_one: 'repeat_one',
    shuffle: 'shuffle', music: 'library_music', file: 'insert_drive_file',
    file_text: 'description', file_code: 'code', file_image: 'image',
    file_archive: 'folder_zip', file_app: 'android', file_video: 'movie',
    file_audio: 'audio_file', fast_rewind: 'fast_rewind',
    fast_forward: 'fast_forward', list_seq: 'low_priority',
    open_in_new: 'open_in_new', edit: 'edit', delete: 'delete',
    history: 'history', comment: 'comment', refresh: 'refresh',
    timer: 'timer', headphone: 'headphones', thumb_up: 'thumb_up',
    monetization_on: 'monetization_on', favorite: 'favorite',
    bookmark: 'bookmark', account_circle: 'account_circle',
    menu: 'menu', queue_music: 'queue_music'
};

function fetchSvg(name) {
    return new Promise((resolve, reject) => {
        const url = 'https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsoutlined/' + name + '/default/24px.svg';
        https.get(url, (res) => {
            if (res.statusCode !== 200) {
                const fb = 'https://fonts.gstatic.com/s/i/materialicons/' + name + '/v15/24px.svg';
                https.get(fb, (r2) => {
                    if (r2.statusCode !== 200) return reject(new Error(name + ': ' + r2.statusCode));
                    let d = ''; r2.on('data', c => d += c); r2.on('end', () => resolve(d));
                }).on('error', reject);
                return;
            }
            let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(d));
        }).on('error', reject);
    });
}

async function main() {
    if (!fs.existsSync(iconsDir)) fs.mkdirSync(iconsDir, { recursive: true });
    const entries = Object.entries(MD3_MAP);
    for (let i = 0; i < entries.length; i++) {
        const target = entries[i][0];
        const md3 = entries[i][1];
        try {
            process.stdout.write('  ' + md3 + ' -> ' + target + '.png ...');
            let svg = await fetchSvg(md3);
            svg = svg.replace(/fill="[^"]*"/g, '').replace('<svg', '<svg fill="#ffffff"');
            await sharp(Buffer.from(svg)).resize(RESOLUTION, RESOLUTION).png().toFile(path.join(iconsDir, target + '.png'));
            console.log(' OK');
        } catch (e) {
            console.log(' FAIL: ' + e.message);
        }
    }
    console.log('Done.');
}
main();
ICONJS
log_ok "tools/fetch-md3-icons.js"

# ---- ui/ ----
cat > "${OUTPUT_DIR}/ui/package.json" <<UIPKG
{
  "name": "${PROJECT_NAME}",
  "appid": "${APPID}",
  "version": "0.1.0",
  "description": "${PROJECT_NAME} miniapp",
  "icon": "app_icon.png",
  "quickjs": { "version": "20200705", "bigNum": false },
  "single-js-bundle": false,
  "scripts": { "build": "aiot-cli -p", "package": "aiot-cli -c -q -p" },
  "keywords": ["iot", "miniapp"],
  "dependencies": { "falcon-ui": "^2.0.2" },
  "devDependencies": {
    "@rollup/plugin-typescript": "^12.1.3",
    "@vue/compiler-sfc": "^3.5.17",
    "aiot-vue-cli": "^1.0.32",
    "vue": "^3.5.17"
  },
  "packageManager": "pnpm@10.12.4"
}
UIPKG

cat > "${OUTPUT_DIR}/ui/tsconfig.json" <<'TSCONFIG'
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "dom"],
    "module": "esnext",
    "strict": true,
    "moduleResolution": "node",
    "typeRoots": ["./src/@types"]
  }
}
TSCONFIG


cat > "${OUTPUT_DIR}/ui/src/app.json" <<APPJSON
{ "pages": { "index": "pages/index/index.vue" }, "options": { "style": { "lessPaths": ["styles"] } } }
APPJSON

cat > "${OUTPUT_DIR}/ui/src/app.js" <<APPJS
import { BasePage } from './base-page.js'
class App extends \$falcon.App {
    onLaunch(options) {
        super.onLaunch(options);
        this.setViewPort(840);
        \$falcon.useDefaultBasePageClass(BasePage);
    }
}
try { globalThis['window'] = { requestAnimationFrame, cancelAnimationFrame }; } catch (e) {}
try { globalThis['process'] = { env: { NODE_ENV: 'production' } }; } catch (e) {}
export default App
APPJS

cat > "${OUTPUT_DIR}/ui/src/base-page.js" <<'BASEPAGE'
export class BasePage extends $falcon.Page {
    constructor() {
        super();
        this._cleanups = [];
        this._timers = [];
        this._intervals = [];
    }

    $on(event, handler) {
        $falcon.on(event, handler);
        this._cleanups.push(() => $falcon.off(event, handler));
    }

    $setTimeout(fn, ms) {
        const id = setTimeout(fn, ms);
        this._timers.push(id);
        return id;
    }

    $setInterval(fn, ms) {
        const id = setInterval(fn, ms);
        this._intervals.push(id);
        return id;
    }

    release() {
        for (const fn of this._cleanups) try { fn(); } catch (_) {}
        for (const id of this._timers) try { clearTimeout(id); } catch (_) {}
        for (const id of this._intervals) try { clearInterval(id); } catch (_) {}
        this._cleanups = [];
        this._timers = [];
        this._intervals = [];
    }

    onLoad(options) {
        super.onLoad(options);
        this.options = options;
    }

    onNewOptions(options) {
        super.onNewOptions(options);
        this.options = options;
    }

    onShow() { super.onShow(); }
    onHide() { super.onHide(); }

    onUnload() {
        try {
            super.onUnload();
        } finally {
            this.release();
        }
    }
}
BASEPAGE

cat > "${OUTPUT_DIR}/ui/src/pages/update/update.ts" <<UPDATETS
export const APP_ID = '${APPID}';
export const CURRENT_VERSION = '0.1.0';
export const UPDATE_LOG = ['0.1.0: Initial release.'];
UPDATETS

cat > "${OUTPUT_DIR}/ui/src/pages/index/index.vue" <<'IDXVUE'
<template>
<view class="page">
    <text class="title">{{ title }}</text>
    <text class="sub">{{ sub }}</text>
</view>
</template>

<style lang="less" scoped>
@import './index.less';
</style>
IDXVUE

cat > "${OUTPUT_DIR}/ui/src/pages/index/index.ts" <<IDXTS
export default { data() { return { title: '${PROJECT_NAME}', sub: '${DEVICE_NAME}' }; } }
IDXTS

cat > "${OUTPUT_DIR}/ui/src/pages/index/index.less" <<'IDXLESS'
@import '../../styles/common.less';
.page { display: flex; flex-direction: column; align-items: center; justify-content: center; width: @screen-width; height: @screen-height; background-color: @bg-deep; }
.title { font-size: @font-xxl; color: @text-primary; margin-bottom: @spacing-md; }
.sub { font-size: @font-md; color: @text-secondary; }
IDXLESS

cat > "${OUTPUT_DIR}/ui/src/styles/common.less" <<'TOKENS'
@screen-width: 840px; @screen-height: 234px;
@bg-deep: #101418; @bg-primary: #141218; @bg-secondary: #1d1b20; @bg-tertiary: #2b2930;
@bg-card: #211f26; @bg-elevated: #2f2d35; @bg-mask: rgba(16,20,24,0.72);
@text-primary: #e6e0e9; @text-secondary: #cac4d0; @text-tertiary: #b0a7b8; @text-muted: #938f99;
@accent-primary: #d0bcff; @accent-primary-soft: rgba(208,188,255,0.18); @accent-primary-glow: rgba(208,188,255,0.30);
@accent-success: #b7f397; @accent-danger: #f2b8b5; @accent-warning: #ffd8a8; @accent-info: #a8d9ff;
@border-color: rgba(202,196,208,0.14); @border-light: rgba(202,196,208,0.10); @border-glow: #d0bcff;
@header-height: 39px; @spacing-xs: 4px; @spacing-sm: 7px; @spacing-md: 10px; @spacing-lg: 15px; @spacing-xl: 20px;
@radius-sm: 8px; @radius-md: 11px; @radius-lg: 15px; @radius-xl: 18px; @radius-pill: 999px;
@font-xs: 10px; @font-sm: 12px; @font-md: 14px; @font-lg: 16px; @font-xl: 19px; @font-xxl: 24px;
TOKENS

cat > "${OUTPUT_DIR}/ui/src/styles/section.less" <<'SECLESS'
@import './common.less';
.section { margin-bottom: @spacing-lg; }
.section-title { font-size: @font-lg; color: @text-primary; margin-bottom: @spacing-sm; }
SECLESS

cat > "${OUTPUT_DIR}/ui/src/@types/falcon.d.ts" <<'FDTS'
declare namespace $falcon {
    class App { onLaunch(options?: any): void; onShow(): void; onHide(): void; onDestroy(): void; setViewPort(w: number): void; }
    function navTo(page: string, options?: any): void;
    function useDefaultBasePageClass(cls: any): void;
    function on(event: string, handler: Function): void;
    function off(event: string, handler: Function): void;
    function closeApp(): void;
    const env: { screenWidth: number; screenHeight: number };
    const soundPlayer: any;
}
FDTS

cat > "${OUTPUT_DIR}/ui/src/@types/vue-shim.d.ts" <<'VS'
declare module '*.vue' { import { DefineComponent } from 'vue'; const component: DefineComponent<{}, {}, any>; export default component; }
VS

# ---- app_icon.png (embedded) ----
_APP_ICON_B64="__APP_ICON_DATA__"
if [ -n "$_APP_ICON_B64" ] && [ "${#_APP_ICON_B64}" -gt 100 ]; then
    echo "$_APP_ICON_B64" | base64 -d > "${OUTPUT_DIR}/ui/app_icon.png" 2>/dev/null || true
fi

log_ok "ui/ 文件已生成"

# ============================================================
# 6/7 — 安装前端依赖 + Vue 3 兼容补丁
# ============================================================
echo ""
log_step "6/9" "安装前端依赖"

if $INSTALL_DEPS && command -v pnpm &>/dev/null; then
    log_info "pnpm install (ui/)..."
    (cd "$OUTPUT_DIR/ui" && pnpm install 2>&1) || log_warn "pnpm install 失败，稍后手动运行: cd ui && pnpm install"
    log_ok "前端依赖已安装"

    # ---- Vue 3 兼容补丁 (aiot-vue-cli) ----
    log_info "应用 Vue 3 兼容补丁..."
    UI_DIR="$OUTPUT_DIR/ui"

    # 1. 注入 @rollup/plugin-typescript
    ROLLUP_CFG="$UI_DIR/node_modules/aiot-vue-cli/src/libs/rollup.config.js"
    if [ -f "$ROLLUP_CFG" ]; then
        sed -i "s/commonjs(),/commonjs(),require('@rollup\/plugin-typescript')(),/g" "$ROLLUP_CFG" 2>/dev/null || true
        sed -i "s/const replaceValues = {}/const replaceValues = { 'defineComponent': '' }/g" "$ROLLUP_CFG" 2>/dev/null || true
        log_ok "rollup.config.js 补丁"
    fi

    # 2. parser.js: parseComponent -> parse().descriptor
    PARSER1="$UI_DIR/node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js"
    if [ -f "$PARSER1" ]; then
        sed -i "s/compiler.parseComponent(content, { pad: 'line' })/compiler.parse(content, { pad: 'line' }).descriptor/g" "$PARSER1" 2>/dev/null || true
        log_ok "web parser.js 补丁"
    fi

    # 3. cli-libs/index.js
    CLI_LIBS="$UI_DIR/node_modules/aiot-vue-cli/cli-libs/index.js"
    if [ -f "$CLI_LIBS" ]; then
        sed -i "s/path.resolve(__dirname, '.\/vue\/packages\/vue-template-compiler\/index.js')/'@vue\/compiler-sfc'/g" "$CLI_LIBS" 2>/dev/null || true
        log_ok "cli-libs/index.js 补丁"
    fi

    # 4. src/libs/parser.js
    PARSER2="$UI_DIR/node_modules/aiot-vue-cli/src/libs/parser.js"
    if [ -f "$PARSER2" ]; then
        sed -i "s/compiler.parseComponent(content, { pad: true })/compiler.parse(content, { pad: true }).descriptor/g" "$PARSER2" 2>/dev/null || true
        log_ok "src parser.js 补丁"
    fi

    # 5. template-compiler
    TMPL_CMP="$UI_DIR/node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js"
    if [ -f "$TMPL_CMP" ]; then
        sed -i "s/compiler.compile/compiler.compileTemplate/g" "$TMPL_CMP" 2>/dev/null || true
        log_ok "template-compiler 补丁"
    fi

    # 6. http-deceiver.js 修复 (Node.js v24+ 兼容)
    HTTP_DEC=$(find "$OUTPUT_DIR/node_modules" "$UI_DIR/node_modules" -path "*/http-deceiver/lib/deceiver.js" 2>/dev/null | head -1)
    if [ -n "$HTTP_DEC" ] && [ -f "$HTTP_DEC" ]; then
        cat > "$HTTP_DEC" << 'HTTP_DECIVER_FIX'
var assert = require('assert');
var util = require('util');
var Buffer = require('buffer').Buffer;

var mode = /^v0\.8\./.test(process.version) ? 'rusty' :
           /^v0\.(9|10)\./.test(process.version) ? 'old' :
           /^v0\.12\./.test(process.version) ? 'normal' :
           'modern';

var HTTPParser;
var methods;
var reverseMethods;
var kOnHeaders;
var kOnHeadersComplete;
var kOnMessageComplete;
var kOnBody;

// Node.js v24+ removed process.binding('http_parser')
try {
  if (mode === 'normal' || mode === 'modern') {
    HTTPParser = process.binding('http_parser').HTTPParser;
    methods = HTTPParser.methods;
    if (!methods) methods = process.binding('http_parser').methods;
    reverseMethods = {};
    methods.forEach(function(method, index) { reverseMethods[method] = index; });
    kOnHeaders = HTTPParser.kOnHeaders | 0;
    kOnHeadersComplete = HTTPParser.kOnHeadersComplete | 0;
    kOnMessageComplete = HTTPParser.kOnMessageComplete | 0;
    kOnBody = HTTPParser.kOnBody | 0;
  }
} catch (e) {
  // Node.js v24+: http_parser binding removed, try internal module
  try {
    HTTPParser = require('_http_common').HTTPParser;
    if (HTTPParser) {
      reverseMethods = {};
      if (HTTPParser.methods) {
        HTTPParser.methods.forEach(function(method, index) { reverseMethods[method] = index; });
      }
      kOnHeaders = HTTPParser.kOnHeaders | 0;
      kOnHeadersComplete = HTTPParser.kOnHeadersComplete | 0;
      kOnMessageComplete = HTTPParser.kOnMessageComplete | 0;
      kOnBody = HTTPParser.kOnBody | 0;
    }
  } catch (e2) {
    // No HTTP parser available — Deceiver will be a no-op
    HTTPParser = null;
  }
}

if (!HTTPParser) {
  kOnHeaders = 'onHeaders';
  kOnHeadersComplete = 'onHeadersComplete';
  kOnMessageComplete = 'onMessageComplete';
  kOnBody = 'onBody';
}

function Deceiver(socket, options) {
  this.socket = socket;
  this.options = options || {};
  this.isClient = this.options.isClient;
}
module.exports = Deceiver;

Deceiver.create = function create(stream, options) {
  return new Deceiver(stream, options);
};

Deceiver.prototype._toHeaderList = function _toHeaderList(object) {
  var out = [];
  var keys = Object.keys(object);
  for (var i = 0; i < keys.length; i++) out.push(keys[i], object[keys[i]]);
  return out;
};

Deceiver.prototype._isUpgrade = function _isUpgrade(request) {
  return request.method === 'CONNECT' ||
         request.headers.upgrade ||
         request.headers.connection && /(^|\W)upgrade(\W|$)/i.test(request.headers.connection);
};

if (mode === 'modern') {
  Deceiver.prototype.emitRequest = function emitRequest(request) {
    var parser = this.socket.parser;
    assert(parser, 'No parser present');
    parser.execute = null;
    var self = this;
    var method = reverseMethods[request.method];
    parser.execute = function execute() {
      self._skipExecute(this);
      this[kOnHeadersComplete](1, 1, self._toHeaderList(request.headers), method, request.path, 0, '', self._isUpgrade(request), true);
      return 0;
    };
    this._emitEmpty();
  };

  Deceiver.prototype.emitResponse = function emitResponse(response) {
    var parser = this.socket.parser;
    assert(parser, 'No parser present');
    parser.execute = null;
    var self = this;
    parser.execute = function execute() {
      self._skipExecute(this);
      this[kOnHeadersComplete](1, 1, self._toHeaderList(response.headers), response.path, response.code, response.status, response.reason || '', self._isUpgrade(response), true);
      return 0;
    };
    this._emitEmpty();
  };
} else {
  Deceiver.prototype.emitRequest = function emitRequest(request) {
    var parser = this.socket.parser;
    assert(parser, 'No parser present');
    var method = request.method;
    if (reverseMethods) method = reverseMethods[method];
    var info = { versionMajor: 1, versionMinor: 1, url: request.path, headers: this._toHeaderList(request.headers), method: method, statusCode: 0, statusMessage: '', upgrade: this._isUpgrade(request), shouldKeepAlive: true };
    var self = this;
    parser.execute = function execute() { self._skipExecute(this); this[kOnHeadersComplete](info); return 0; };
    this._emitEmpty();
  };

  Deceiver.prototype.emitResponse = function emitResponse(response) {
    var parser = this.socket.parser;
    assert(parser, 'No parser present');
    var info = { versionMajor: 1, versionMinor: 1, url: response.path, headers: this._toHeaderList(response.headers), method: false, statusCode: response.status, statusMessage: response.reason || '', upgrade: this._isUpgrade(response), shouldKeepAlive: true };
    var self = this;
    parser.execute = function execute() { self._skipExecute(this); this[kOnHeadersComplete](info); return 0; };
    this._emitEmpty();
  };
}

Deceiver.prototype._skipExecute = function _skipExecute(parser) {
  var self = this;
  var oldExecute = parser.constructor.prototype.execute;
  var oldFinish = parser.constructor.prototype.finish;

  parser.execute = null;
  parser.finish = null;

  parser.execute = function execute(buffer, start, len) {
    if (this.socket !== self.socket) {
      this.execute = oldExecute;
      this.finish = oldFinish;
      return this.execute(buffer, start, len);
    }
    if (start !== undefined) buffer = buffer.slice(start, start + len);
    self.emitBody(buffer);
    return len;
  };

  parser.finish = function finish() {
    if (this.socket !== self.socket) {
      this.execute = oldExecute;
      this.finish = oldFinish;
      return this.finish();
    }
    this.execute = oldExecute;
    this.finish = oldFinish;
    self.emitMessageComplete();
  };
};

Deceiver.prototype.emitBody = function emitBody(buffer) {
  var parser = this.socket.parser;
  assert(parser, 'No parser present');
  parser[kOnBody](buffer, 0, buffer.length);
};

Deceiver.prototype._emitEmpty = function _emitEmpty() {
  var empty = new Buffer(0);
  if (this.socket.ondata) this.socket.ondata(empty, 0, 0);
  else this.socket.emit('data', empty);
};

Deceiver.prototype.emitMessageComplete = function emitMessageComplete() {
  var parser = this.socket.parser;
  assert(parser, 'No parser present');
  parser[kOnMessageComplete]();
};
HTTP_DECIVER_FIX
        log_ok "http-deceiver.js 已修复"
    fi
else
    if ! $INSTALL_DEPS; then
        log_info "跳过依赖安装 (--no-deps)"
    else
        log_warn "pnpm 未安装，跳过依赖安装。稍后手动: cd ui && pnpm install"
    fi
fi

# ============================================================
# 7/7 — 下载工具链
# ============================================================
if $DOWNLOAD_TOOLCHAIN; then
    echo ""
    log_step "7/9" "下载工具链与依赖库"

    TC_URL="${TOOLCHAIN_URLS[$DEVICE]}"
    VER_URL="${VERSION_URLS[$DEVICE]}"
    TC_FILE="$OUTPUT_DIR/jsapi/toolchain.tar.bz2"
    VER_FILE="$OUTPUT_DIR/jsapi/versionInfo.tar.gz"

    mkdir -p "$OUTPUT_DIR/jsapi/toolchains"

    download_file "$TC_URL" "$TC_FILE" "工具链 (${DEVICE})" || true
    download_file "$VER_URL" "$VER_FILE" "libcurl + libsqlite3 + 头文件" || true

    if [ -f "$TC_FILE" ]; then
        log_info "解压工具链..."
        tar -xjf "$TC_FILE" -C "$OUTPUT_DIR/jsapi/toolchains" && rm -f "$TC_FILE"
        log_ok "工具链已就绪"
    fi

    if [ -f "$VER_FILE" ]; then
        log_info "解压依赖库..."
        mkdir -p "$OUTPUT_DIR/jsapi/lib" "$OUTPUT_DIR/jsapi/include"
        TMPVER="$OUTPUT_DIR/jsapi/tmp-ver"
        rm -rf "$TMPVER" && mkdir -p "$TMPVER"
        tar -xzf "$VER_FILE" -C "$TMPVER" 2>/dev/null || true
        LIB_SRC=$(find "$TMPVER" -maxdepth 2 -type d -name "lib" | head -1)
        INC_SRC=$(find "$TMPVER" -maxdepth 2 -type d -name "include" | head -1)
        if [ -n "$LIB_SRC" ]; then
            cp -r "$LIB_SRC/"* "$OUTPUT_DIR/jsapi/lib/" 2>/dev/null || true
        fi
        if [ -n "$INC_SRC" ]; then
            cp -r "$INC_SRC/"* "$OUTPUT_DIR/jsapi/include/" 2>/dev/null || true
        fi
        find "$TMPVER" -maxdepth 1 -name "*.so" -exec cp {} "$OUTPUT_DIR/jsapi/lib/" \; 2>/dev/null || true
        rm -rf "$TMPVER" "$VER_FILE"
        SO_COUNT=$(find "$OUTPUT_DIR/jsapi/lib" -name "*.so" 2>/dev/null | wc -l)
        log_ok "依赖库就绪 (${SO_COUNT} 个 .so 文件)"
    fi
fi

# ============================================================
# 图标下载（如果选择）
# ============================================================
if $FETCH_ICONS; then
    echo ""
    log_step "8/9" "获取 MD3 图标"

    log_info "安装 sharp..."
    if command -v pnpm &>/dev/null; then
        (cd "$OUTPUT_DIR/tools" && pnpm install --no-lockfile 2>&1) || true
    elif command -v npm &>/dev/null; then
        (cd "$OUTPUT_DIR/tools" && npm install 2>&1) || true
    else
        log_warn "pnpm/npm 未安装"
    fi

    log_info "下载 43 个图标..."
    (cd "$OUTPUT_DIR" && node tools/fetch-md3-icons.js) || log_warn "部分图标下载失败"
fi

# ============================================================
# 9/9 — Git init
# ============================================================
echo ""
if $INIT_GIT; then
    log_step "9/9" "初始化 Git 仓库"
    if command -v git &>/dev/null; then
        (cd "$OUTPUT_DIR" && git init -q && git add -A && git commit -q -m "initial scaffold from newproject.sh")
        log_ok "Git 仓库已初始化"
    else
        log_warn "git 未安装"
    fi
fi

# ============================================================
# 完成
# ============================================================
echo ""
echo -e "${BOLD}${GREEN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${GREEN}║  ✓ 项目创建完成！                            ║${NC}"
echo -e "${BOLD}${GREEN}╚══════════════════════════════════════════════╝${NC}"
echo ""
echo -e "  目录:    ${BOLD}${OUTPUT_DIR}${NC}"
echo -e "  设备:    ${CYAN}${DEVICE}${NC} — ${DEVICE_NAME}"
echo -e "  数据:    ${CYAN}${DATA_ROOT}${NC}"
echo ""
echo -e "  ${BOLD}下一步:${NC}"
if ! $DOWNLOAD_TOOLCHAIN || [ ! -d "$OUTPUT_DIR/jsapi/toolchains" ]; then
    echo -e "    1. 下载工具链到 ${CYAN}jsapi/toolchains/${NC}"
    echo -e "    2. 下载 libcurl.so + libsqlite3.so 到 ${CYAN}jsapi/lib/${NC}"
    echo -e "    3. ${BOLD}cd ${OUTPUT_DIR} && ./tools/build.sh${NC}"
else
    echo -e "    ${BOLD}cd ${OUTPUT_DIR} && ./tools/build.sh${NC}"
fi
echo ""