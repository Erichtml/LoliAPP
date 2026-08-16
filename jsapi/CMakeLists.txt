cmake_minimum_required(VERSION 3.10)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)

# ==============================================
# 【CMake交叉编译铁则：所有核心配置必须放在project()之前！】
set(CMAKE_DEPEND_INFO_SKIP 1)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
# ==============================================
# 1. 读取环境变量，定位交叉编译器
if(NOT DEFINED ENV{CROSS_TOOLCHAIN_PREFIX})
    message(FATAL_ERROR "CROSS_TOOLCHAIN_PREFIX environment variable is not set.")
endif()
set(CMAKE_C_COMPILER "$ENV{CROSS_TOOLCHAIN_PREFIX}gcc")
set(CMAKE_CXX_COMPILER "$ENV{CROSS_TOOLCHAIN_PREFIX}g++")

# 2. 【核心！让编译器自己输出原生SYSROOT，100%匹配内置路径，彻底解决#include_next问题】
execute_process(
    COMMAND ${CMAKE_C_COMPILER} -print-sysroot
    OUTPUT_VARIABLE GCC_NATIVE_SYSROOT
    OUTPUT_STRIP_TRAILING_WHITESPACE
)
# 自动从编译器获取目标三元组（适配 x7/aarch64 和 s6/armv7，无需手动维护）
execute_process(
    COMMAND ${CMAKE_C_COMPILER} -dumpmachine
    OUTPUT_VARIABLE GCC_TARGET_TRIPLE
    OUTPUT_STRIP_TRAILING_WHITESPACE
)
if(GCC_TARGET_TRIPLE MATCHES "^aarch64")
    set(DETECTED_PROCESSOR "aarch64")
else()
    set(DETECTED_PROCESSOR "arm")
endif()

set(CMAKE_SYSTEM_NAME Linux)
set(CMAKE_SYSTEM_PROCESSOR "${DETECTED_PROCESSOR}")
set(CMAKE_SYSROOT "${GCC_NATIVE_SYSROOT}")
# 产物由 miniapp 在设备端加载，禁止把 macOS 工作区依赖路径写进 DT_RPATH。
set(CMAKE_SKIP_RPATH TRUE CACHE BOOL "Do not embed host paths in target ELF" FORCE)

# 3. 强制给编译器传递sysroot参数，和系统gcc行为完全一致
set(CMAKE_SYSROOT_FLAG "--sysroot=${CMAKE_SYSROOT}")
set(CMAKE_C_FLAGS "${CMAKE_C_FLAGS} ${CMAKE_SYSROOT_FLAG}")
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} ${CMAKE_SYSROOT_FLAG}")

# 4. 交叉编译搜索规则：只从工具链找系统库，不碰主机系统
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_PACKAGE ONLY)

# 额外库搜索路径（匹配工具链目录结构，TARGET_TRIPLE 自动检测）
get_filename_component(TOOLCHAIN_BIN_DIR "${CMAKE_C_COMPILER}" DIRECTORY)
get_filename_component(TOOLCHAIN_ROOT_DIR "${TOOLCHAIN_BIN_DIR}" DIRECTORY)
set(TARGET_TRIPLE "${GCC_TARGET_TRIPLE}")
set(TOOLCHAIN_TARGET_DIR "${TOOLCHAIN_ROOT_DIR}/${TARGET_TRIPLE}")

# DEPS_ROOT 由 build.sh 通过 -D 传入，指向 deps/x7 或 deps/s6
if(NOT DEFINED DEPS_ROOT)
    set(DEPS_ROOT "${CMAKE_SOURCE_DIR}/lib")
endif()

# librime and its dependencies are built reproducibly by
# tools/rime/build_rime_deps.sh.  Keep them outside the repository build tree
# and link them statically so X7/S6 do not gain new DT_NEEDED entries.
if(NOT DEFINED RIME_DEPS_ROOT)
    set(RIME_DEPS_ROOT "${DEPS_ROOT}/rime")
endif()

set(CMAKE_FIND_ROOT_PATH
    "${TOOLCHAIN_TARGET_DIR}/libc"
    "${TOOLCHAIN_TARGET_DIR}/sysroot"
    "${TOOLCHAIN_TARGET_DIR}"
    "${DEPS_ROOT}/lib"
)

# 5. 【修复红色高亮：用系统shell的echo -e，兼容所有cmake版本，无命令报错】
execute_process(COMMAND echo -e "\\033[31m==================================================\\033[0m")
execute_process(COMMAND echo -e "\\033[31m【交叉编译关键变量排查（红色高亮）】\\033[0m")
execute_process(COMMAND echo -e "\\033[31m==================================================\\033[0m")
execute_process(COMMAND echo -e "\\033[31m1. 交叉编译器前缀: $ENV{CROSS_TOOLCHAIN_PREFIX}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m2. C编译器路径: ${CMAKE_C_COMPILER}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m3. C++编译器路径: ${CMAKE_CXX_COMPILER}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m4. 编译器原生SYSROOT: ${GCC_NATIVE_SYSROOT}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m5. 目标三元组(自动): ${GCC_TARGET_TRIPLE}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m6. 处理器架构(自动): ${DETECTED_PROCESSOR}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m7. 工具链目标目录: ${TOOLCHAIN_TARGET_DIR}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m8. 系统库搜索根路径: ${CMAKE_FIND_ROOT_PATH}\\033[0m")
execute_process(COMMAND echo -e "\\033[31m==================================================\\033[0m")

# ==============================================
# 项目定义
# ==============================================
project(jsapi_langningchen C CXX)
set(CMAKE_DEPEND_INFO_SKIP 1)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
set(CMAKE_DEPEND_INFO_SKIP 1)
set(CMAKE_LINK_DEPENDS_USE_LINKER 0)
set(LIB_NAME jsapi_bridge)
set(MID_LIB_NAME iot_sdk_lib)

set(LOLIAPP_NATIVE_TARGET "$ENV{LOLIAPP_NATIVE_TARGET}")
string(TOLOWER "${LOLIAPP_NATIVE_TARGET}" LOLIAPP_NATIVE_TARGET)
if(LOLIAPP_NATIVE_TARGET STREQUAL "y07")
    if(NOT DETECTED_PROCESSOR STREQUAL "aarch64")
        message(FATAL_ERROR "Y07 target requires the AArch64 toolchain")
    endif()
    add_compile_definitions(LOLI_PLATFORM_RK3562_Y07=1)
elseif(LOLIAPP_NATIVE_TARGET STREQUAL "s6")
    add_compile_definitions(LOLI_PLATFORM_CVI_S6=1)
else()
    add_compile_definitions(LOLI_PLATFORM_RK3562_X7=1)
endif()
message("Target platform: ${LOLIAPP_NATIVE_TARGET}")

set(IOT_UI_SDK_PATH "${CMAKE_SOURCE_DIR}/iot-miniapp-sdk")

# 根据目标架构选择源码/头文件目录
#   aarch64 (x7/rk)  → src/
#   arm     (a6/s6)  → src/ 打底 + src_s6/ 同名覆盖/追加
if(DETECTED_PROCESSOR STREQUAL "aarch64")
    set(JSAPI_SRC_DIR "${CMAKE_SOURCE_DIR}/src")
    message("📁 源码目录: src/ (x7/rk, aarch64)")
    include_directories(${JSAPI_SRC_DIR})
else()
    set(JSAPI_BASE_DIR "${CMAKE_SOURCE_DIR}/src")
    set(JSAPI_S6_DIR   "${CMAKE_SOURCE_DIR}/src_s6")
    message("📁 源码目录: src/ 打底 + src_s6/ 覆盖 (a6/s6, arm)")
    # s6 头文件优先，确保 Video.h/Fetch.hpp 等覆盖 x7 版本
    include_directories(${JSAPI_S6_DIR} ${JSAPI_BASE_DIR})
endif()

include_directories(${DEPS_ROOT}/include)
include_directories(${RIME_DEPS_ROOT}/include)

# The X7 danmaku renderer loads FreeType dynamically on-device so the bridge
# does not gain a new DT_NEEDED dependency.  Only the portable declarations
# are needed while cross compiling.  Homebrew exposes them in this location on
# macOS; regular Linux development machines are covered by the default search.
execute_process(COMMAND brew --prefix freetype OUTPUT_VARIABLE FREETYPE_BREW_PREFIX OUTPUT_STRIP_TRAILING_WHITESPACE ERROR_QUIET)
find_path(FREETYPE2_INCLUDE_DIR ft2build.h
    PATH_SUFFIXES freetype2
    PATHS "${FREETYPE_BREW_PREFIX}/include" /opt/homebrew/include /usr/local/include /usr/include
    NO_CMAKE_FIND_ROOT_PATH)
if(FREETYPE2_INCLUDE_DIR)
    include_directories(${FREETYPE2_INCLUDE_DIR})
    add_compile_definitions(LOLI_HAVE_FREETYPE_HEADERS=1)
endif()

# 项目本地库，只在项目目录找，不碰工具链系统库
find_library(CURL_LIBRARY curl PATHS ${DEPS_ROOT}/lib NO_DEFAULT_PATH REQUIRED)
find_library(SQLITE_LIBRARY sqlite3 PATHS ${DEPS_ROOT}/lib NO_DEFAULT_PATH REQUIRED)
find_library(RIME_LIBRARY rime PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
find_library(RIME_BOOST_REGEX_LIBRARY boost_regex PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
find_library(RIME_LEVELDB_LIBRARY leveldb PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
find_library(RIME_MARISA_LIBRARY marisa PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
find_library(RIME_OPENCC_LIBRARY opencc PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
find_library(RIME_YAML_LIBRARY yaml-cpp PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
find_library(RIME_MINIZ_LIBRARY miniz PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
link_directories(${IOT_UI_SDK_PATH}/lib)

message("CURL_LIBRARY: ${CURL_LIBRARY}")
message("SQLITE_LIBRARY: ${SQLITE_LIBRARY}")
message("RIME_LIBRARY: ${RIME_LIBRARY}")

set(CMAKE_CXX_STANDARD 17)
add_compile_options(-Wall -Werror=return-type -Wno-psabi)

if(CMAKE_BUILD_TYPE STREQUAL "Release")
    add_compile_options(-Ofast)
else()
    add_compile_options(-g -Ofast)
    add_compile_options(-Wformat -Wformat-security -fstack-protector --param ssp-buffer-size=4)
endif()

# ==============================================
# 中间库
# ==============================================
file(GLOB_RECURSE LIB_SOURCES iot-miniapp-sdk/src/*.cpp)
add_library(${MID_LIB_NAME} STATIC ${LIB_SOURCES})
target_compile_options(${MID_LIB_NAME} PRIVATE -w)
target_include_directories(${MID_LIB_NAME} PUBLIC ${IOT_UI_SDK_PATH}/include)
set_target_properties(${MID_LIB_NAME} PROPERTIES POSITION_INDEPENDENT_CODE ON)

# ==============================================
# 最终动态库
# ==============================================
if(DETECTED_PROCESSOR STREQUAL "aarch64")
    file(GLOB_RECURSE SOURCES "${JSAPI_SRC_DIR}/*.cpp")
    file(GLOB_RECURSE LEGACY_SPELL_SOURCES "${JSAPI_SRC_DIR}/Spell/*.cpp")
    list(REMOVE_ITEM SOURCES ${LEGACY_SPELL_SOURCES})
else()
    file(GLOB_RECURSE BASE_SOURCES "${JSAPI_BASE_DIR}/*.cpp")
    file(GLOB_RECURSE S6_SOURCES  "${JSAPI_S6_DIR}/*.cpp")
    # S6 exposes compatibility stubs from src_s6/Video/Video.cpp and must not
    # pull in the X7 DRM overlay backend.
    list(REMOVE_ITEM BASE_SOURCES "${JSAPI_BASE_DIR}/Video/DanmakuOverlay.cpp")
    file(GLOB_RECURSE LEGACY_SPELL_SOURCES "${JSAPI_BASE_DIR}/Spell/*.cpp")
    list(REMOVE_ITEM BASE_SOURCES ${LEGACY_SPELL_SOURCES})
    # src_s6 同名文件覆盖 src 版本
    foreach(S6_FILE ${S6_SOURCES})
        file(RELATIVE_PATH REL_PATH "${JSAPI_S6_DIR}" "${S6_FILE}")
        list(REMOVE_ITEM BASE_SOURCES "${JSAPI_BASE_DIR}/${REL_PATH}")
    endforeach()
    set(SOURCES ${BASE_SOURCES} ${S6_SOURCES})
endif()
add_library(${LIB_NAME} SHARED ${SOURCES})

# S6-only isolated CV1826 VDEC worker.  It deliberately stays outside the
# miniapp/Falcon process and resolves the device vendor MPI libraries at
# runtime, so a firmware-specific decoder failure cannot corrupt QuickJS.
if(DETECTED_PROCESSOR STREQUAL "arm")
    add_executable(loli_s6_vdec_worker
        "${CMAKE_SOURCE_DIR}/../tools/s6_vpu/s6_vdec_worker.cpp"
        "${CMAKE_SOURCE_DIR}/../tools/s6_vpu/cvi_sys_guard.cpp"
    )
    target_include_directories(loli_s6_vdec_worker PRIVATE
        "${CMAKE_SOURCE_DIR}/../tools/s6_vpu"
    )
    target_link_libraries(loli_s6_vdec_worker PRIVATE pthread dl)
    target_link_options(loli_s6_vdec_worker PRIVATE
        -Wl,--export-dynamic
        -static-libstdc++
        -static-libgcc
        -Wl,--sysroot=${CMAKE_SYSROOT}
    )
endif()

# 包含所有依赖库头文件
target_include_directories(${LIB_NAME} PRIVATE)

# 链接所有库
target_link_libraries(${LIB_NAME} PRIVATE
    ${MID_LIB_NAME}
    ${CURL_LIBRARY}
    ${SQLITE_LIBRARY}
    ${RIME_LIBRARY}
    ${RIME_BOOST_REGEX_LIBRARY}
    ${RIME_LEVELDB_LIBRARY}
    ${RIME_MARISA_LIBRARY}
    ${RIME_OPENCC_LIBRARY}
    ${RIME_YAML_LIBRARY}
    ${RIME_MINIZ_LIBRARY}
    pthread
    dl
    -Wl,-unresolved-symbols=ignore-all
)

# 交叉编译链接器参数：禁用 LTO 插件 + 指定 sysroot（-Wl, 确保透传到 ld）
target_link_options(${LIB_NAME} PRIVATE
    -fno-use-linker-plugin
    -Wl,--sysroot=${CMAKE_SYSROOT}
)

# S6 ships libstdc++.so.6.0.22 (GLIBCXX <= 3.4.22), while the pinned
# macOS cross-toolchain is GCC 11 and emits newer GLIBCXX references for
# the Fetch thread-delivery implementation. Carry the C++ runtime inside
# the S6 bridge so the plugin does not depend on a newer device libstdc++.
# curl/sqlite/SDK and libc remain dynamically linked and are still checked
# against the device ABI.
if(DETECTED_PROCESSOR STREQUAL "arm")
    target_link_options(${LIB_NAME} PRIVATE
        -static-libstdc++
        -static-libgcc
    )
endif()
