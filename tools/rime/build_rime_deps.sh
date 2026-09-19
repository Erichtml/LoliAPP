#!/usr/bin/env bash
set -euo pipefail

# Reproducible librime 1.16.1 dependency builder for LoliAPP.
# Usage: build_rime_deps.sh host|x7|s6|rka [work-dir] [install-prefix]

target="${1:-}"
work_dir="${2:-/tmp/loliapp-rime-${target}}"
install_prefix="${3:-/tmp/rime-${target}-prefix}"
repo_root="$(cd "$(dirname "$0")/../.." && pwd)"

case "$target" in
  host)
    cc_bin="cc"
    cxx_bin="c++"
    processor="$(uname -m)"
    cross_prefix=""
    ;;
  x7)
    cross_prefix="${X7_CROSS_PREFIX:-/mnt/d/Doc/youdao/Toolchains/aarch64/bin/aarch64-buildroot-linux-gnu-}"
    cc_bin="${cross_prefix}gcc"
    cxx_bin="${cross_prefix}g++"
    processor="aarch64"
    ;;
  s6)
    # s6 / cvi 是 glibc（arm-unknown-linux-gnueabihf）
    cross_prefix="${S6_CROSS_PREFIX:-/mnt/d/Doc/youdao/Toolchains/armv7/bin/arm-unknown-linux-gnueabihf-}"
    cc_bin="${cross_prefix}gcc"
    cxx_bin="${cross_prefix}g++"
    processor="arm"
    ;;
  rka)
    # ⚠️ rka 是 **uclibc**（arm-buildroot-linux-uclibcgnueabihf），绝不能和 s6 共用工具链。
    # 混用会出人命：librime 用 s6 的 glibc libstdc++ 头编译，而 bridge 用 uclibc 工具链，
    # 两边 std::filesystem::path 的内联析构 ABI 不一致 —— 键盘页一初始化 rime（api->setup
    # → rime::SetupDeployer）就 SIGSEGV，宿主被 runDictPen 拉起 = 「键盘导致框架重启」。
    # 默认指向仓库内 build.sh 下载好的 rka 工具链，可用 RKA_CROSS_PREFIX 覆盖。
    cross_prefix="${RKA_CROSS_PREFIX:-$repo_root/toolchains/rka/armv7-eabihf--uclibc--bleeding-edge-2018.11-1/bin/arm-buildroot-linux-uclibcgnueabihf-}"
    cc_bin="${cross_prefix}gcc"
    cxx_bin="${cross_prefix}g++"
    processor="arm"
    ;;
  *)
    echo "usage: $0 host|x7|s6|rka [work-dir] [install-prefix]" >&2
    exit 2
    ;;
esac

for tool in git cmake curl shasum tar; do
  command -v "$tool" >/dev/null || { echo "missing tool: $tool" >&2; exit 1; }
done

# work_dir / install_prefix 必须转成绝对路径：
# boost 的 b2 是 `cd $boost_source && ./b2 --user-config=$work_dir/user-config.jam`，
# 相对路径会被解析成 $boost_source/$work_dir/... 而报 "Configuration file not found"。
mkdir -p "$work_dir" "$install_prefix"
work_dir="$(cd "$work_dir" && pwd)"
install_prefix="$(cd "$install_prefix" && pwd)"
if command -v ninja >/dev/null 2>&1; then
  cmake_generator="-G Ninja"
else
  cmake_generator="-G Unix Makefiles"
fi
command -v "$cc_bin" >/dev/null || { echo "missing compiler: $cc_bin" >&2; exit 1; }
command -v "$cxx_bin" >/dev/null || { echo "missing compiler: $cxx_bin" >&2; exit 1; }

# 记录构建用的目标三元组 + GCC 版本：CMake 侧据此断言 librime 与 bridge 完全同源。
# 只比 libc 不够 —— rka 曾出现「librime 与 bridge 同为 uclibc，但设备自带 libstdc++ 是
# GCC 9(6.0.28)、工具链是 GCC 8.2」：std::filesystem::path 的对象布局在 GCC 8→9 之间
# 变过，键盘页一初始化 rime（rime::SetupDeployer）就 SIGSEGV、宿主被守护脚本拉起。
mkdir -p "$install_prefix"
{
  "$cxx_bin" -dumpmachine
  "$cxx_bin" -dumpversion
} > "$install_prefix/RIME_TOOLCHAIN"
echo "Rime deps toolchain: $(tr '\n' ' ' < "$install_prefix/RIME_TOOLCHAIN")→ $install_prefix"

librime_commit="de4700e9f6b75b109910613df907965e3cbe0567"
boost_version="1.89.0"
boost_archive="boost_1_89_0.tar.gz"
boost_sha256="9de758db755e8330a01d995b0a24d09798048400ac25c03fc5ea9be364b13c93"

mkdir -p "$work_dir" "$install_prefix"
source_dir="$work_dir/librime"
if [[ ! -d "$source_dir/.git" ]]; then
  git clone --recursive https://github.com/rime/librime.git "$source_dir"
fi
# 源码已在外部（如 Windows 侧经代理）锁定到目标 commit 时跳过需要网络的 fetch
if [[ "$(git -C "$source_dir" rev-parse HEAD)" != "$librime_commit" ]]; then
  git -C "$source_dir" fetch --tags --force
  git -C "$source_dir" checkout --detach "$librime_commit"
  git -C "$source_dir" submodule update --init --recursive
fi

verify_commit() {
  local path="$1" expected="$2"
  local actual
  actual="$(git -C "$path" rev-parse HEAD)"
  [[ "$actual" == "$expected" ]] || {
    echo "commit mismatch: $path expected=$expected actual=$actual" >&2
    exit 1
  }
}

verify_commit "$source_dir" "$librime_commit"
verify_commit "$source_dir/deps/glog" "7b134a5c82c0c0b5698bb6bf7a835b230c5638e4"
verify_commit "$source_dir/deps/googletest" "f8d7d77c06936315286eb55f8de22cd23c188571"
verify_commit "$source_dir/deps/leveldb" "99b3c03b3284f5886f9ef9a4ef703d57373e61be"
verify_commit "$source_dir/deps/marisa-trie" "3e87d53b78e15f2f43783d5e376561a8c9722051"
verify_commit "$source_dir/deps/opencc" "556ed22496d650bd0b13b6c163be9814637970ae"
verify_commit "$source_dir/deps/yaml-cpp" "2f86d13775d119edbb69af52e5f566fd65c6953b"

miniz_commit="77d0dce8627735138c51770d1799a1ef48f2117d"
miniz_source="$work_dir/miniz"
if [[ ! -d "$miniz_source/.git" ]]; then
  git clone https://github.com/richgel999/miniz.git "$miniz_source"
fi
if [[ "$(git -C "$miniz_source" rev-parse HEAD)" != "$miniz_commit" ]]; then
  git -C "$miniz_source" fetch --tags --force
  git -C "$miniz_source" checkout --detach "$miniz_commit"
fi
verify_commit "$miniz_source" "$miniz_commit"

boost_tar="$work_dir/$boost_archive"
if [[ ! -f "$boost_tar" ]]; then
  curl -fL "https://archives.boost.io/release/${boost_version}/source/${boost_archive}" -o "$boost_tar"
fi
echo "$boost_sha256  $boost_tar" | shasum -a 256 -c -
boost_source="$work_dir/boost_1_89_0"
if [[ ! -d "$boost_source" ]]; then
  tar -xzf "$boost_tar" -C "$work_dir"
fi

if [[ "$target" == "host" ]]; then
  boost_toolset="gcc-loli"
  printf 'using gcc : loli : %s ;\n' "$cxx_bin" > "$work_dir/user-config.jam"
  boost_args=(toolset="$boost_toolset" target-os=linux architecture=x86 address-model=64)
else
  boost_toolset="gcc-loli"
  printf 'using gcc : loli : %s ;\n' "$cxx_bin" > "$work_dir/user-config.jam"
  if [[ "$target" == "x7" ]]; then
    boost_args=(toolset="$boost_toolset" target-os=linux architecture=arm address-model=64 abi=aapcs)
  else
    boost_args=(toolset="$boost_toolset" target-os=linux architecture=arm address-model=32 abi=aapcs)
  fi
fi

(cd "$boost_source" && ./bootstrap.sh --with-libraries=regex)
(cd "$boost_source" && ./b2 -q --user-config="$work_dir/user-config.jam" \
  "${boost_args[@]}" link=static runtime-link=static threading=multi variant=release \
  cxxflags=-fPIC --prefix="$install_prefix" install)

cmake_common=(
  "$cmake_generator"
  -DCMAKE_BUILD_TYPE=Release
  -DCMAKE_INSTALL_PREFIX="$install_prefix"
  -DCMAKE_C_COMPILER="$cc_bin"
  -DCMAKE_CXX_COMPILER="$cxx_bin"
  -DCMAKE_POSITION_INDEPENDENT_CODE=ON
  -DBUILD_SHARED_LIBS=OFF
)
if [[ "$target" != "host" ]]; then
  sysroot="$($cc_bin -print-sysroot)"
  cmake_common+=(
    -DCMAKE_SYSTEM_NAME=Linux
    -DCMAKE_SYSTEM_PROCESSOR="$processor"
    -DCMAKE_SYSROOT="$sysroot"
    -DCMAKE_FIND_ROOT_PATH="$install_prefix;$sysroot"
    -DCMAKE_FIND_ROOT_PATH_MODE_PROGRAM=NEVER
    -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=ONLY
    -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=ONLY
    -DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=ONLY
  )
fi

build_install() {
  local name="$1" source="$2"
  shift 2
  local build="$work_dir/build-$name"
  cmake -S "$source" -B "$build" "${cmake_common[@]}" "$@"
  # OpenCC generates dictionaries by invoking its freshly built host tools.
  # During a cross build those tools are not installed yet, so expose them
  # from the build tree while running the build step.
  if [[ "$name" == "opencc" ]]; then
    opencc_tools="${OPENCC_HOST_TOOLS:-$build/src/tools}"
    PATH="$opencc_tools:$PATH" cmake --build "$build" --parallel 2
  else
    cmake --build "$build" --parallel 2
  fi
  cmake --install "$build"
}

build_install leveldb "$source_dir/deps/leveldb" \
  -DLEVELDB_BUILD_TESTS=OFF -DLEVELDB_BUILD_BENCHMARKS=OFF -DLEVELDB_INSTALL=ON
build_install yaml-cpp "$source_dir/deps/yaml-cpp" \
  -DYAML_CPP_BUILD_TESTS=OFF -DYAML_CPP_BUILD_TOOLS=OFF -DYAML_BUILD_SHARED_LIBS=OFF
build_install opencc "$source_dir/deps/opencc" \
  -DUSE_SYSTEM_MARISA=OFF -DENABLE_GTEST=OFF -DENABLE_BENCHMARK=OFF \
  -DBUILD_DOCUMENTATION=OFF -DBUILD_PYTHON=OFF
build_install miniz "$miniz_source" \
  -DBUILD_EXAMPLES=OFF -DBUILD_FUZZERS=OFF -DBUILD_TESTS=OFF \
  -DBUILD_SHARED_LIBS=OFF -DINSTALL_PROJECT=ON
build_install glog "$source_dir/deps/glog" \
  -DBUILD_TESTING=OFF -DWITH_GFLAGS=OFF -DWITH_UNWIND=OFF
build_install marisa "$source_dir/deps/marisa-trie" \
  -DCMAKE_DISABLE_FIND_PACKAGE_GoogleTest=TRUE

rime_build="$work_dir/build-librime"
# tools/（含 rime_deployer）只在 BUILD_SHARED_LIBS=ON 时构建；host 需要 deployer 预构建 schema
if [[ "$target" == "host" ]]; then
  rime_shared=ON
else
  rime_shared=OFF
fi
cmake -S "$source_dir" -B "$rime_build" "${cmake_common[@]}" \
  -DCMAKE_PREFIX_PATH="$install_prefix" -DBOOST_ROOT="$install_prefix" \
  -DBoost_USE_STATIC_LIBS=ON -DBoost_USE_STATIC_RUNTIME=ON \
  -DBUILD_SHARED_LIBS="$rime_shared" \
  -DBUILD_STATIC=ON -DBUILD_TEST=OFF -DBUILD_SAMPLE=OFF -DBUILD_DATA=OFF \
  -DBUILD_MERGED_PLUGINS=ON -DBUILD_SEPARATE_LIBS=OFF
cmake --build "$rime_build" --parallel 2
cmake --install "$rime_build"

for library in librime.a libboost_regex.a libleveldb.a libmarisa.a libopencc.a libyaml-cpp.a libminiz.a; do
  test -s "$install_prefix/lib/$library" || { echo "missing output: $library" >&2; exit 1; }
done

if [[ "$target" == "host" ]]; then
  test -x "$install_prefix/bin/rime_deployer" || {
    echo "host rime_deployer was not built" >&2
    exit 1
  }
fi

echo "Rime dependencies ready: target=$target prefix=$install_prefix"
echo "Lock manifest: $repo_root/rime/dependency-lock.json"
