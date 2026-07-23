#!/usr/bin/env bash
# ============================================
# 构建配置：工具链下载 & deps 映射
#
# 格式: PROFILES["arch:clib:version"]="url|prefix|extract_cmd|deps_dir"
#   url        下载链接 (空=系统工具链)
#   prefix     编译器前缀
#   extract_cmd 解压命令 (如 tar -xf)
#   deps_dir   deps 子目录名
# ============================================

declare -A PROFILES

# armv7 + glibc (s6)
PROFILES["armv7:glibc:stable"]="\
https://github.com/penosext/Cloudpan/releases/download/toolchains/arm-unknown-linux-gnueabihf.tar.xz|\
arm-unknown-linux-gnueabihf-|\
tar -xf|\
s6"

# armv7 + uclibc (a6)
PROFILES["armv7:uclibc:2018.11"]="\
https://github.com/penosext/Cloudpan/releases/download/toolchains/armv7-eabihf--uclibc--bleeding-edge-2018.11-1.tar.bz2|\
arm-buildroot-linux-uclibcgnueabihf-|\
tar -xf|\
a6"

# aarch64 + glibc (x7)
PROFILES["aarch64:glibc:2018.11"]="\
https://github.com/penosext/Cloudpan/releases/download/toolchains/aarch64--glibc--stable-2018.11-1.tar.bz2|\
aarch64-linux-|\
tar -xf|\
x7"
