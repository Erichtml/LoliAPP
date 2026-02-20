cmake_minimum_required(VERSION 3.10)
project(jsapi_bridge C CXX)

set(LIB_NAME jsapi_bridge)
# 必须定义这个，否则 C++ 里的 JQUTIL_NS 可能无法正确识别
add_definitions(-DJQUTIL_V2)



set(CMAKE_CXX_FLAGS "${CMAKE_C_FLAGS} -Ofast  -Wall")
set(CMAKE_C_FLAGS "${CMAKE_C_FLAGS} -Ofast  -Wall")
set(CMAKE_INTERPROCEDURAL_OPTIMIZATION TRUE) 
# ===================== 交叉编译工具链 (参考成功案例) =====================
if(NOT DEFINED ENV{CROSS_TOOLCHAIN_PREFIX})
    message(WARNING "CROSS_TOOLCHAIN_PREFIX not set, using default gcc/g++")
else()
    set(CMAKE_C_COMPILER "$ENV{CROSS_TOOLCHAIN_PREFIX}gcc")
    set(CMAKE_CXX_COMPILER "$ENV{CROSS_TOOLCHAIN_PREFIX}g++")
    set(CMAKE_AR "$ENV{CROSS_TOOLCHAIN_PREFIX}ar" CACHE FILEPATH "Archiver")
    set(CMAKE_RANLIB "$ENV{CROSS_TOOLCHAIN_PREFIX}ranlib" CACHE FILEPATH "Ranlib")
endif()

set(CMAKE_CXX_STANDARD 17) # 建议跟成功案例保持一致用 17，适配 nlohmann_json 等

# ===================== 路径配置 =====================
set(IOT_UI_SDK_PATH "${CMAKE_SOURCE_DIR}/iot-miniapp-sdk")

include_directories(
    ${CMAKE_SOURCE_DIR}/src
    ${IOT_UI_SDK_PATH}/include
    ${IOT_UI_SDK_PATH}/include/quickjs
)

# ===================== 核心补丁：编译 SDK 静态库 =====================
# 成功案例中必须要这一步，因为 JSAPI 的底层实现（JQModuleEnv等）都在这些源码里
file(GLOB_RECURSE SDK_SOURCES ${IOT_UI_SDK_PATH}/src/*.cpp)
add_library(iot_sdk_lib STATIC ${SDK_SOURCES})
target_compile_options(iot_sdk_lib PRIVATE -w -fPIC) # -w 屏蔽 SDK 所有警告
target_include_directories(iot_sdk_lib PUBLIC ${IOT_UI_SDK_PATH}/include)
set_target_properties(iot_sdk_lib PROPERTIES POSITION_INDEPENDENT_CODE ON)

# ===================== 编译主共享库 =====================
# 确保包含所有需要的源文件
file(GLOB_RECURSE SOURCES src/*.cpp)
add_library(${LIB_NAME} SHARED ${SOURCES})

# ===================== 链接配置 (极其重要) =====================
target_link_libraries(${LIB_NAME} PRIVATE
    iot_sdk_lib   # 必须链接这个静态库，否则 JSAPI 无法运行
    pthread 
    dl 
    # 成功案例中的关键参数：忽略未解析符号，因为很多符号在词典笔系统进程里
    -Wl,-unresolved-symbols=ignore-all
)

# ===================== 添加缺失的库配置 =====================
set(CMAKE_FIND_ROOT_PATH "${CMAKE_SOURCE_DIR}/lib")
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)

# 查找必要的库
find_library(CURL_LIBRARY curl PATHS ${CMAKE_SOURCE_DIR}/lib REQUIRED)
find_library(SQLITE_LIBRARY sqlite3 PATHS ${CMAKE_SOURCE_DIR}/lib REQUIRED)

# 扩展头文件包含路径
include_directories(
    ${CMAKE_SOURCE_DIR}/src
    ${CMAKE_SOURCE_DIR}/include
    ${CMAKE_SOURCE_DIR}/lib/nlohmann/include
    ${IOT_UI_SDK_PATH}/include
    ${IOT_UI_SDK_PATH}/include/quickjs
)

# ===================== 更新链接库 =====================
target_link_libraries(${LIB_NAME} PRIVATE
    iot_sdk_lib
    ${CURL_LIBRARY}      # ← 添加curl
    ${SQLITE_LIBRARY}    # ← 添加sqlite3
    pthread 
    dl 
    -Wl,-unresolved-symbols=ignore-all
)

# ===================== 编译选项 =====================
target_compile_options(${LIB_NAME} PRIVATE
    -fPIC
    -fpermissive
    -Wno-psabi
    -Ofast 
)