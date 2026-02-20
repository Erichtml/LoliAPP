#!/bin/bash

# 获取第一个参数作为架构，默认为 aarch64
TARGET_ARCH=${1:-aarch64}

echo "---------------------------------------"
echo "⚙️  正在配置构建环境: $TARGET_ARCH"
echo "---------------------------------------"

# 根据架构配置工具链路径和前缀
if [ "$TARGET_ARCH" == "aarch64" ]; then
    TOOLCHAIN_PATH="/home/killerz/miniapp/jsapi/toolchains/aarch64--glibc--stable-2022.08-1"
    # aarch64 通常前缀
    export CROSS_TOOLCHAIN_PREFIX="$TOOLCHAIN_PATH/bin/aarch64-linux-"
    CMAKE_PROCESSOR_FLAG="aarch64"
    
elif [ "$TARGET_ARCH" == "armv7" ]; then
    TOOLCHAIN_PATH="/mnt/n/tc/armv7"
    # Buildroot生成的工具链，bin目录下的前缀通常与那个文件夹同名
    export CROSS_TOOLCHAIN_PREFIX="$TOOLCHAIN_PATH/bin/arm-buildroot-linux-gnueabihf-"
    CMAKE_PROCESSOR_FLAG="arm"
    
else
    echo "❌ 错误: 不支持的架构 '$TARGET_ARCH'"
    echo "用法: $0 [aarch64 | armv7]"
    exit 1
fi

# 获取脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
JSAPI_DIR="$PROJECT_ROOT/jsapi"
# 将产物分目录存放，例如 libs/aarch64/ 和 libs/armv7/
LIB_DIR="$PROJECT_ROOT/ui/libs"
# 使用独立的 build 目录，避免缓存冲突
BUILD_DIR="$JSAPI_DIR/build_$TARGET_ARCH"

# 创建构建目录
mkdir -p "$BUILD_DIR"
cd "$BUILD_DIR"

echo "项目根目录: $PROJECT_ROOT"
echo "构建目录: $BUILD_DIR"
echo "输出目录: $LIB_DIR"
echo "编译器前缀: $CROSS_TOOLCHAIN_PREFIX"

# 运行 CMake
# 注意：我们显式指定了 C 和 CXX 编译器，这是最保险的做法，防止 CMake 找不到编译器
cmake .. \
    -DCMAKE_SYSTEM_NAME=Linux \
    -DCMAKE_SYSTEM_PROCESSOR="$CMAKE_PROCESSOR_FLAG" \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_COMPILER="${CROSS_TOOLCHAIN_PREFIX}gcc" \
    -DCMAKE_CXX_COMPILER="${CROSS_TOOLCHAIN_PREFIX}g++" \
    -DCMAKE_AR="${CROSS_TOOLCHAIN_PREFIX}ar" \
    -DCMAKE_RANLIB="${CROSS_TOOLCHAIN_PREFIX}ranlib"

# 检查 CMake 是否成功
if [ $? -ne 0 ]; then
    echo "❌ CMake 配置失败"
    exit 1
fi

# 执行编译
echo "🔨 开始编译 [$TARGET_ARCH]..."
make -j$(nproc)

# 检查编译结果
if [ $? -eq 0 ] && [ -f "libjsapi_bridge.so" ]; then
    echo "✅ 编译成功!"
    
    # 确保 libs 目录存在
    mkdir -p "$LIB_DIR"
    
    # 复制并处理产物
    echo "📁 移动产物到 $LIB_DIR/ 目录..."
    cp libjsapi_bridge.so "$LIB_DIR/"
    
    # 执行 strip 优化
    echo "🔧 优化二进制文件..."
    ${CROSS_TOOLCHAIN_PREFIX}strip "$LIB_DIR/libjsapi_bridge.so"
    
    echo "---------------------------------------"
    echo "🎉 构建完成!"
    echo "产物信息:"
    file "$LIB_DIR/libjsapi_bridge.so"
    echo "---------------------------------------"
else
    echo "❌ 编译失败，请检查错误信息"
    exit 1
fi