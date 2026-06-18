#!/bin/bash

# Copyright (C) 2025 Langning Chen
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

VERBOSE=false
FORCE_BUILD=false
AUTO_UPDATE=false

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

function log_info() {
    echo -e "[INFO] $*"
}

function log_error() {
    echo -e "${RED}[ERROR] $*${NC}" >&2
}

function log_success() {
    echo -e "${GREEN}[SUCCESS] $*${NC}"
}

function log_warning() {
    echo -e "${YELLOW}[WARNING] $*${NC}"
}

function log_verbose() {
    if [ "$VERBOSE" = true ]; then
        echo "[VERBOSE] $*" >&2
    fi
}

function show_help() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Build script for miniapp with version consistency check"
    echo ""
    echo "Options:"
    echo "  -h, --help          Display this help message"
    echo "  -v, --verbose       Enable verbose output"
    echo "  -f, --force         Force build even if version mismatch"
    echo "  -a, --auto          Auto update version in update.ts if mismatch"
    echo "  -c, --check-only    Only check version, don't build"
    echo ""
    echo "Examples:"
    echo "  $0                  Normal full build with version check"
    echo "  $0 -f               Force build ignoring version mismatch"
    echo "  $0 -a               Auto update version if needed"
    echo "  $0 -c               Only check version consistency"
}

function check_version_consistency() {
    log_info "Checking version consistency..."
    local package_file="./ui/package.json"
    local ts_file="./ui/src/pages/update/update.ts"

    if [ ! -f "$package_file" ]; then
        log_error "Package.json not found: $package_file"
        return 1
    fi

    if [ ! -f "$ts_file" ]; then
        log_error "update.ts not found: $ts_file"
        return 1
    fi

    local package_version=$(grep '"version"' "$package_file" | head -1 | sed 's/.*"version": "\([^"]*\).*/\1/')
    if [ -z "$package_version" ]; then
        log_error "Failed to extract version from package.json"
        return 1
    fi

    local ts_version=$(grep -E "CURRENT_VERSION\s*=\s*['\"][^'\"]+" "$ts_file" | head -1 | sed -E "s/.*CURRENT_VERSION\s*=\s*['\"]([^'\"]+).*/\1/")
    if [ -z "$ts_version" ]; then
        ts_version=$(grep -E "const\s+CURRENT_VERSION\s*=\s*['\"][^'\"]+" "$ts_file" | head -1 | sed -E "s/.*const\s+CURRENT_VERSION\s*=\s*['\"]([^'\"]+).*/\1/")
    fi

    if [ -z "$ts_version" ]; then
        log_error "Failed to extract version from update.ts"
        return 1
    fi

    echo ""
    echo "========================================"
    echo -e "  package.json version: ${BLUE}v$package_version${NC}"
    echo -e "  update.ts version:    ${BLUE}v$ts_version${NC}"
    echo "========================================"
    echo ""

    if [ "$package_version" = "$ts_version" ]; then
        log_success "Version consistency check passed!"
        return 0
    fi

    log_error "Version mismatch detected!"
    if [ "$AUTO_UPDATE" = true ]; then
        log_info "Auto-updating version in update.ts..."
        update_ts_version "$ts_file" "$package_version"
        return 0
    fi
    if [ "$FORCE_BUILD" = true ]; then
        log_warning "Force build enabled, ignoring version mismatch"
        return 0
    fi

    echo ""
    log_warning "Please choose an option:"
    echo "  1) Auto update update.ts to v$package_version"
    echo "  2) Manually fix and run again"
    echo "  3) Force build (not recommended)"
    echo "  4) Exit"
    echo ""
    read -p "Enter choice (1-4): " choice
    case $choice in
        1)
            update_ts_version "$ts_file" "$package_version"
            log_success "Version updated, continuing build..."
            return 0
            ;;
        2)
            log_info "Please manually fix the version and run the script again"
            return 1
            ;;
        3)
            log_warning "Force build enabled, continuing..."
            return 0
            ;;
        4)
            log_info "Build cancelled"
            return 1
            ;;
        *)
            log_error "Invalid choice"
            return 1
            ;;
    esac
}

function update_ts_version() {
    local ts_file="$1"
    local new_version="$2"
    cp "$ts_file" "${ts_file}.bak"
    sed -i -E "s/(CURRENT_VERSION\s*=\s*['\"])[^'\"]*(['\"])/\1$new_version\2/" "$ts_file"
    local updated_version=$(grep -E "CURRENT_VERSION\s*=\s*['\"][^'\"]+" "$ts_file" | head -1 | sed -E "s/.*CURRENT_VERSION\s*=\s*['\"]([^'\"]+).*/\1/")

    if [ "$updated_version" = "$new_version" ]; then
        log_success "Updated version in $ts_file to v$new_version"
        rm -f "${ts_file}.bak"
        return 0
    fi

    mv "${ts_file}.bak" "$ts_file"
    sed -i -E "s/(const\s+CURRENT_VERSION\s*=\s*['\"])[^'\"]*(['\"])/\1$new_version\2/" "$ts_file"
    updated_version=$(grep -E "const\s+CURRENT_VERSION\s*=\s*['\"][^'\"]+" "$ts_file" | head -1 | sed -E "s/.*const\s+CURRENT_VERSION\s*=\s*['\"]([^'\"]+).*/\1/")
    if [ "$updated_version" = "$new_version" ]; then
        log_success "Updated version in $ts_file to v$new_version"
        rm -f "${ts_file}.bak"
        return 0
    fi

    log_error "Failed to update version in $ts_file"
    mv "${ts_file}.bak" "$ts_file"
    return 1
}

function create_directories() {
    log_info "Creating necessary directories..."
    mkdir -p ui/libs dist
    log_verbose "Directories created successfully"
}

function setup_toolchain() {
    log_info "Setting up toolchain..."
    local toolchain=$(find jsapi/toolchains -mindepth 1 -maxdepth 1 -type d | head -n 1)
    if [ -z "$toolchain" ]; then
        log_error "No toolchain found in jsapi/toolchains/"
        return 1
    fi
    log_info "Using toolchain: $toolchain"
    export CROSS_TOOLCHAIN_PREFIX=$(find $(pwd)/$toolchain/bin -name "*buildroot*gcc" | head -n 1 | sed 's/gcc$//')
    if [ -z "$CROSS_TOOLCHAIN_PREFIX" ]; then
        log_error "No suitable gcc compiler found in toolchain"
        return 1
    fi
    log_info "Using cross compiler prefix: $CROSS_TOOLCHAIN_PREFIX"
}

function build_native() {
    log_info "Building native library..."
    if ! cmake -S jsapi -B jsapi/build; then
        log_error "CMake configuration failed"
        return 1
    fi
    sed -i "s/-Wl,--dependency-file=[^ ]*//g" jsapi/build/CMakeFiles/jsapi_sixi.dir/link.txt 2>/dev/null || true
    sed -i "s/-Wl,--dependency-file=[^ ]*//g" jsapi/build/CMakeFiles/jsapi_langningchen.dir/link.txt 2>/dev/null || true
    if ! make -C jsapi/build -j $(nproc); then
        log_error "Make build failed"
        return 1
    fi
    rm -f ui/libs/libjsapi_langningchen.so
    if ! cp jsapi/build/libjsapi_sixi.so ui/libs/; then
        log_error "Failed to copy libjsapi_sixi.so to ui/libs/"
        return 1
    fi
    rm -f ui/libs/image

    log_info "Keeping native library unstripped for maximum runtime compatibility"

    log_info "Native library build completed successfully"
}

function clean_build_cache() {
    log_info "Cleaning build cache..."
    rm -rf ui/.falcon_ ui/.falcon_tmp jsapi/build
    rm -f ui/800*.amr ui/libs/libjsapi_sixi*.so
}

function ensure_cmake_link_options() {
    python3 - <<'PY'
from pathlib import Path
path = Path('jsapi/CMakeLists.txt')
text = path.read_text()
text = text.replace('set(CMAKE_DEPEND_INFO_SKIP 1)\n', '')
text = text.replace('set(CMAKE_LINK_DEPENDS_USE_LINKER 0)\n', '')
marker = 'project(jsapi_sixi C CXX)\n'
text = text.replace(marker, marker + 'set(CMAKE_DEPEND_INFO_SKIP 1)\nset(CMAKE_LINK_DEPENDS_USE_LINKER 0)\n', 1)
path.write_text(text)
PY
}

function patch_aiot_vue_cli() {
    log_info "Patching aiot-vue-cli for Vue 3 SFC parsing..."
    local rollup_config="./ui/node_modules/aiot-vue-cli/src/libs/rollup.config.js"
    sed -i -E "s/commonjs\(\)(,require\('@rollup\/plugin-typescript'\)\(\))*?,/commonjs(),require('@rollup\/plugin-typescript')(),/g" "$rollup_config" || true
    sed -i "s/compiler.parseComponent(content, { pad: 'line' })/compiler.parse(content, { pad: 'line' }).descriptor/g" ./ui/node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js || true
    sed -i "s/path.resolve(__dirname, '.\/vue\/packages\/vue-template-compiler\/index.js')/'@vue\/compiler-sfc'/g" ./ui/node_modules/aiot-vue-cli/cli-libs/index.js || true
    sed -i "s/compiler.parseComponent(content, { pad: true })/compiler.parse(content, { pad: true }).descriptor/g" ./ui/node_modules/aiot-vue-cli/src/libs/parser.js || true
    sed -i "s/compiler.compile/compiler.compileTemplate/g" ./ui/node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js || true
    sed -i "s/const replaceValues = {}/const replaceValues = { 'defineComponent': '' }/g" "$rollup_config" || true
}

function obfuscate_ui() {
    log_info "Skipping JS artifact obfuscation: Falcon outputs bytecode .js.bin files"
}

function package_ui() {
    log_info "Packaging UI..."
    patch_aiot_vue_cli
    export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}"
    log_info "Using NODE_OPTIONS: $NODE_OPTIONS"
    if ! pnpm -C ui package; then
        log_error "UI packaging failed"
        return 1
    fi
    obfuscate_ui
}

function create_distribution() {
    log_info "Creating final distribution..."
    local amr_file=$(find ui -maxdepth 1 -name "800*.amr" -printf '%T@ %p\n' | sort -nr | head -n 1 | cut -d' ' -f2-)
    if [ -z "$amr_file" ]; then
        log_error "No AMR file found matching pattern '800*.amr' in ui directory"
        return 1
    fi
    local target_name="miniapp-$(basename $CROSS_TOOLCHAIN_PREFIX | sed 's/-$//').amr"
    if ! cp "$amr_file" "dist/$target_name"; then
        log_error "Failed to copy AMR file to distribution directory"
        return 1
    fi
    log_info "Distribution created successfully: dist/$target_name"
}

function main() {
    log_info "Starting miniapp build process..."
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -v|--verbose)
                VERBOSE=true
                shift
                ;;
            -f|--force)
                FORCE_BUILD=true
                shift
                ;;
            -a|--auto)
                AUTO_UPDATE=true
                shift
                ;;
            -c|--check-only)
                log_info "Running version check only..."
                check_version_consistency
                exit $?
                ;;
            *)
                log_error "Unknown option: $1"
                show_help
                exit 1
                ;;
        esac
    done

    create_directories
    clean_build_cache
    if ! check_version_consistency; then
        log_error "Version check failed, build aborted"
        exit 1
    fi
    setup_toolchain
    ensure_cmake_link_options
    build_native
    package_ui
    create_distribution
    log_success "Build process completed successfully!"
}

main "$@"
