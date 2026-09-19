#!/bin/bash

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
JSAPI_DIR="$PROJECT_ROOT/jsapi"
LIBS_DIR="$PROJECT_ROOT/ui/libs"

# ==============================================
# 交互式选择构建目标
# ==============================================
echo "========================================"
echo "  选择构建目标平台"
echo "========================================"
echo "  1. rk   (x7)  - aarch64 glibc   → jsapi/produce/libjsapi_bridge_x7.so"
echo "  2. cvi        - armv7  glibc    → jsapi/produce/libjsapi_bridge_cvi.so"
echo "  3. rka  (A 系列) - armv7 uclibc → jsapi/produce/libjsapi_bridge_cva.so"
echo "  4. 全部"
echo "  5. 取消"
echo "========================================"
case "${1:-}" in
    rk) CHOICE=1 ;;
    cvi) CHOICE=2 ;;
    rka|cva) CHOICE=3 ;;
    all) CHOICE=4 ;;
    '') read -p "请输入选项 [1-5]: " CHOICE; CHOICE=${CHOICE:-1} ;;
    *) echo "❌ 未知目标: $1 (rk/cvi/rka/all)"; exit 1 ;;
esac

# ==============================================
# 单平台构建函数
# $1: 平台标识 (x7 / cvi / cva)
# $2: 工具链前缀路径
# $3: 处理器架构 (aarch64 / armv7)
# $4: 输出子目录 (arm64 / arm) (不再用于存放最终产物，但保留参数兼容性)
# $5: DEPS_TARGET (x7 / s6 / a6)
# $6: 输出文件名 (默认 libjsapi_bridge.so)
# ==============================================
build_target() {
    local PLATFORM="$1"
    case "$PLATFORM" in x7|cvi|cva) ;; *) echo "❌ 未知原生平台: $PLATFORM"; return 1 ;; esac
    local TOOLCHAIN_PREFIX="$2"
    local PROCESSOR="$3"
    local OUT_DIR="$4"
    local DEPS_TARGET="$5"
    local DEPS_DIR="$JSAPI_DIR/deps/$DEPS_TARGET"
    local BUILD_DIR="$JSAPI_DIR/build_$PLATFORM"
    
    # 修改输出目录为 jsapi/produce
    local PRODUCE_DIR="$JSAPI_DIR/produce"
    # 修改输出文件名为带平台后缀的名称
    local TARGET_SO_NAME="libjsapi_bridge_${PLATFORM}.so"

    echo ""
    echo "========================================"
    echo "  构建目标: $PLATFORM ($PROCESSOR)"
    echo "========================================"
    echo "工具链:       $TOOLCHAIN_PREFIX"
    echo "依赖目录:     $DEPS_DIR"
    echo "输出:         $PRODUCE_DIR/$TARGET_SO_NAME"
    echo "源码:         $( [ "$PROCESSOR" = "aarch64" ] && echo "src/" || echo "src/ + src_s6/" )"

    export CROSS_TOOLCHAIN_PREFIX="$TOOLCHAIN_PREFIX"

    if [ ! -d "$DEPS_DIR" ]; then
        echo "❌ 依赖目录不存在: $DEPS_DIR"
        return 1
    fi

    # 检查交叉编译器是否存在
    if [ ! -x "${CROSS_TOOLCHAIN_PREFIX}gcc" ]; then
        echo "❌ 交叉编译器不存在: ${CROSS_TOOLCHAIN_PREFIX}gcc"
        return 1
    fi

    # trap 保证无论如何退出都会清理 build 目录
    trap "cd '$PROJECT_ROOT'; rm -rf '$BUILD_DIR'" EXIT

    rm -rf "$BUILD_DIR"
    mkdir -p "$BUILD_DIR"
    cd "$BUILD_DIR"

    cmake .. \
        -DDEPS_ROOT="$DEPS_DIR" \
        -DCMAKE_SYSTEM_NAME=Linux \
        -DCMAKE_SYSTEM_PROCESSOR="$PROCESSOR" \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_C_COMPILER="${CROSS_TOOLCHAIN_PREFIX}gcc" \
        -DCMAKE_CXX_COMPILER="${CROSS_TOOLCHAIN_PREFIX}g++" \
        -DCMAKE_AR="${CROSS_TOOLCHAIN_PREFIX}ar" \
        -DCMAKE_RANLIB="${CROSS_TOOLCHAIN_PREFIX}ranlib"

    if [ $? -ne 0 ]; then
        echo "❌ CMake 配置失败 [$PLATFORM]"
        return 1
    fi

    echo "🔨 编译中 [$PLATFORM]..."
    make -j"${BUILD_JOBS:-$(nproc)}"

    if [ $? -eq 0 ] && [ -f "libjsapi_bridge.so" ]; then
        mkdir -p "$PRODUCE_DIR"
        # DrvFs 上直接覆盖已有 .so 可能返回 EINVAL；先写新文件再原子替换。
        local TEMP_SO="$PRODUCE_DIR/.${TARGET_SO_NAME}.new.$$"
        cp libjsapi_bridge.so "$TEMP_SO"
        ${CROSS_TOOLCHAIN_PREFIX}strip "$TEMP_SO"
        mv -f "$TEMP_SO" "$PRODUCE_DIR/$TARGET_SO_NAME"

        echo "✅ [$PLATFORM] 编译成功 → jsapi/produce/$TARGET_SO_NAME"
        file "$PRODUCE_DIR/$TARGET_SO_NAME"
        echo ""
        cd "$PROJECT_ROOT"
        rm -rf "$BUILD_DIR"
    else
        echo "❌ 编译失败 [$PLATFORM]"
        return 1
    fi
}

# ==============================================
# 工具链路径配置 (自动适配 WSL /mnt/d/ 和 MSYS2 /d/)
# ==============================================
if [ -d "/mnt/d" ]; then
    TOOLCHAIN_BASE="/mnt/d/Doc/youdao/Toolchains"
elif [ -d "/d" ]; then
    TOOLCHAIN_BASE="/d/Doc/youdao/Toolchains"
else
    echo "❌ 找不到工具链根目录 (D盘未挂载)"
    exit 1
fi

TOOLCHAIN_X7="$TOOLCHAIN_BASE/aarch64"
TOOLCHAIN_CVI="$TOOLCHAIN_BASE/armv7"
TOOLCHAIN_CVA="$TOOLCHAIN_BASE/armv7-uclibc"

PREFIX_X7="$TOOLCHAIN_X7/bin/aarch64-buildroot-linux-gnu-"
PREFIX_CVI="$TOOLCHAIN_CVI/bin/arm-unknown-linux-gnueabihf-"
PREFIX_CVA="$TOOLCHAIN_CVA/bin/arm-buildroot-linux-uclibcgnueabihf-"

# ==============================================
# 根据选择执行构建
# ==============================================
case "$CHOICE" in
    1)
        build_target "x7" "$PREFIX_X7" "aarch64" "arm64" "x7" "libjsapi_bridge.so"
        ;;
    2)
        build_target "cvi" "$PREFIX_CVI" "armv7" "arm" "s6"
        ;;
    3)
        build_target "cva" "$PREFIX_CVA" "armv7" "arm" "a6"
        ;;
    4)
        echo ""
        echo "🚀 构建全部平台 (rk + cvi + rka)..."

        FAILED=""
        build_target "x7" "$PREFIX_X7" "aarch64" "arm64" "x7"    || FAILED="$FAILED rk"
        build_target "cvi" "$PREFIX_CVI" "armv7" "arm" "s6"      || FAILED="$FAILED cvi"
        build_target "cva" "$PREFIX_CVA" "armv7" "arm" "a6"      || FAILED="$FAILED rka"

        if [ -n "$FAILED" ]; then
            echo ""
            echo "⚠️  以下平台编译失败: $FAILED"
            exit 1
        fi

        echo ""
        echo "========================================"
        echo "🎉 全部构建完成!"
        echo "  jsapi/produce/libjsapi_bridge_x7.so   (rk)"
        echo "  jsapi/produce/libjsapi_bridge_cvi.so  (cvi)"
        echo "  jsapi/produce/libjsapi_bridge_cva.so  (rka)"
        echo "========================================"
        ;;
    5)
        echo "已取消"
        exit 0
        ;;
    *)
        echo "❌ 无效选项 '$CHOICE'"
        exit 1
        ;;
esac
