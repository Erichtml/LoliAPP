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

# DEPS_ROOT 由 tools/build.sh 通过 -D 传入，指向 deps/x7、deps/s6 或 deps/a6
if(NOT DEFINED DEPS_ROOT)
    set(DEPS_ROOT "${CMAKE_SOURCE_DIR}/lib")
endif()

# Rime 依赖（librime/boost/leveldb/marisa/opencc/yaml-cpp/miniz）静态库
# 供 Spell 引擎内部调用 librime API
if(NOT DEFINED RIME_DEPS_ROOT)
    set(RIME_DEPS_ROOT "${DEPS_ROOT}/rime")
endif()

set(CMAKE_FIND_ROOT_PATH
    "${TOOLCHAIN_TARGET_DIR}/libc"
    "${TOOLCHAIN_TARGET_DIR}/sysroot"
    "${TOOLCHAIN_TARGET_DIR}"
    "${DEPS_ROOT}/lib"
    "${RIME_DEPS_ROOT}/lib"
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

option(LOLI_STATIC_LIBSTDCXX
    "Statically link libstdc++/libgcc for devices with an older runtime" ON)

set(IOT_UI_SDK_PATH "${CMAKE_SOURCE_DIR}/iot-miniapp-sdk")

# 公共代码位于 src/，平台目录只放真正的实现差异。
# PLATFORM 可显式指定 rk/cvi/rka；未指定时按工具链架构推断。
if(NOT DEFINED PLATFORM OR PLATFORM STREQUAL "")
    if(DETECTED_PROCESSOR STREQUAL "aarch64")
        set(PLATFORM "rk")
    else()
        set(PLATFORM "cvi")
    endif()
endif()
if(PLATFORM STREQUAL "rk")
    set(JSAPI_PLATFORM_DIR "${CMAKE_SOURCE_DIR}/src_rk")
elseif(PLATFORM STREQUAL "cvi")
    set(JSAPI_PLATFORM_DIR "${CMAKE_SOURCE_DIR}/src_cvi")
elseif(PLATFORM STREQUAL "rka" OR PLATFORM STREQUAL "cvia")
    set(JSAPI_PLATFORM_DIR "${CMAKE_SOURCE_DIR}/src_rka")
else()
    message(FATAL_ERROR "Unknown PLATFORM: ${PLATFORM} (expect rk / cvi / rka)")
endif()
set(JSAPI_BASE_DIR "${CMAKE_SOURCE_DIR}/src")
message("源码目录: src/ 公共 + ${JSAPI_PLATFORM_DIR} 平台差异 (PLATFORM=${PLATFORM})")
include_directories(${JSAPI_PLATFORM_DIR} ${JSAPI_BASE_DIR})

include_directories(${DEPS_ROOT}/include)
include_directories(${RIME_DEPS_ROOT}/include)

# 项目本地库，只在项目目录找，不碰工具链系统库
find_library(CURL_LIBRARY curl PATHS ${DEPS_ROOT}/lib NO_DEFAULT_PATH REQUIRED)
find_library(SQLITE_LIBRARY sqlite3 PATHS ${DEPS_ROOT}/lib NO_DEFAULT_PATH REQUIRED)
if(EXISTS "${RIME_DEPS_ROOT}/lib/librime.a")
    find_library(RIME_LIBRARY rime PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_BOOST_REGEX_LIBRARY boost_regex PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_LEVELDB_LIBRARY leveldb PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_MARISA_LIBRARY marisa PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_OPENCC_LIBRARY opencc PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_YAML_LIBRARY yaml-cpp PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_MINIZ_LIBRARY miniz PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)
    find_library(RIME_GLOG_LIBRARY glog PATHS ${RIME_DEPS_ROOT}/lib NO_DEFAULT_PATH NO_CMAKE_FIND_ROOT_PATH REQUIRED)

    # librime 必须与 bridge 用**同一套工具链/libc** 编译。
    # 曾经 rka（uclibc）误用了 s6 的 glibc 版 librime：两边 std::filesystem::path 的
    # 内联析构 ABI 不一致，键盘页初始化 rime（api->setup → rime::SetupDeployer）即 SIGSEGV，
    # 宿主被守护脚本拉起 → 表现为「键盘导致框架重启」。这里做个前置断言。
    if(EXISTS "${RIME_DEPS_ROOT}/RIME_TOOLCHAIN")
        file(READ "${RIME_DEPS_ROOT}/RIME_TOOLCHAIN" RIME_TOOLCHAIN_TRIPLE)
        string(STRIP "${RIME_TOOLCHAIN_TRIPLE}" RIME_TOOLCHAIN_TRIPLE)
        message("Rime 依赖工具链: ${RIME_TOOLCHAIN_TRIPLE} (bridge: ${GCC_TARGET_TRIPLE})")
        if(PLATFORM STREQUAL "rka" AND NOT RIME_TOOLCHAIN_TRIPLE MATCHES "uclibc")
            message(FATAL_ERROR
                "rka 的 librime 是用 '${RIME_TOOLCHAIN_TRIPLE}' 编的，不是 uclibc。\n"
                "  混用 libc/libstdc++ 会让 rime 初始化直接段错误（键盘页 → 框架重启）。\n"
                "  请重新生成： tools/rime/build_rime_deps.sh rka <work-dir> ${RIME_DEPS_ROOT}")
        endif()
    else()
        message(WARNING
            "缺少 ${RIME_DEPS_ROOT}/RIME_TOOLCHAIN 标记，无法确认 librime 与 bridge 工具链一致。\n"
            "  rka 上若出现『键盘页一开就重启框架』，先按 "
            "tools/rime/build_rime_deps.sh rka 重新生成 librime。")
    endif()
else()
    message(FATAL_ERROR "Stable Spell requires Rime dependencies. Set RIME_DEPS_ROOT to a target prefix containing librime.a.")
endif()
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
file(GLOB_RECURSE BASE_SOURCES "${JSAPI_BASE_DIR}/*.cpp")
file(GLOB_RECURSE PLATFORM_SOURCES "${JSAPI_PLATFORM_DIR}/*.cpp")
# 平台同名实现覆盖公共实现；RimeIme 是旧实现，统一使用 stable 的 Spell。
file(GLOB_RECURSE RIME_IME_SOURCES
    "${JSAPI_BASE_DIR}/RimeIme/*.cpp"
    "${JSAPI_PLATFORM_DIR}/RimeIme/*.cpp")
list(REMOVE_ITEM BASE_SOURCES ${RIME_IME_SOURCES})
list(REMOVE_ITEM PLATFORM_SOURCES ${RIME_IME_SOURCES})
foreach(PLATFORM_FILE ${PLATFORM_SOURCES})
    file(RELATIVE_PATH REL_PATH "${JSAPI_PLATFORM_DIR}" "${PLATFORM_FILE}")
    list(REMOVE_ITEM BASE_SOURCES "${JSAPI_BASE_DIR}/${REL_PATH}")
endforeach()
set(SOURCES ${BASE_SOURCES} ${PLATFORM_SOURCES})
add_library(${LIB_NAME} SHARED ${SOURCES})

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
    ${RIME_GLOG_LIBRARY}
    # <experimental/filesystem> 的实现在独立静态库里，必须排在目标文件之后才会被收录。
    # 放进 target_link_options 会被 CMake 排到 .o 之前，静态库被整体丢弃。
    stdc++fs
    pthread
    dl
    # ★ 关键：把本 .so 内部的函数调用绑定到**自己的**定义，禁止动态链接器插桩。
    # bridge 是 dlopen 的共享库，librime 的 std::filesystem 符号会被导出；宿主进程的全局
    # 作用域里还有设备自带的 libstdc++（GCC 9）的同名符号，默认会优先命中它 —— 而
    # librime/bridge 里的 path 对象是按我们工具链（GCC 8.2）的布局构造的，于是
    # rime::SetupDeployer 里析构 path 就拿到野指针（实测 r0/r8=0x1b）→ 键盘页一初始化
    # 就 SIGSEGV、宿主被守护脚本拉起。独立可执行程序不会有这个问题（自带一份实现），
    # 所以「同样的 librime，可执行文件能跑、桥接库崩」。
    -Wl,-Bsymbolic-functions
    -Wl,-unresolved-symbols=ignore-all
)

# 交叉编译链接器参数：禁用 LTO 插件 + 指定 sysroot（-Wl, 确保透传到 ld）
target_link_options(${LIB_NAME} PRIVATE
    -fno-use-linker-plugin
    -Wl,--sysroot=${CMAKE_SYSROOT}
)

if(LOLI_STATIC_LIBSTDCXX)
    target_link_options(${LIB_NAME} PRIVATE -static-libstdc++ -static-libgcc)
endif()
