#!/bin/bash
set -euo pipefail

# ==========================================
# 项目根目录（脚本位于 tools/）
# ==========================================
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# ==========================================
# 颜色定义
# ==========================================
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# ==========================================
# 平台 → 工具链下载地址（内置默认 URL）
#
# 平台命名（2026-09-11 纠偏）：
#   rk  = RK 通用（GStreamer kmssink 硬件图层），**未指定时的默认**
#   cvi = CVITEK，X5 / S6 / S7p（glibc）
#   rka = Rockchip A 系列，A6 / A7（uclibc）；旧名 cvia 仅作兼容别名
# 依赖目录 jsapi/deps/<内部平台名>：rk→x7，cvi→s6，rka→a6。
# ==========================================
declare -A TOOLCHAIN_URLS
# X5/S6/S7p: GCC 9.5.0 + glibc 2.23 release toolchain.
TOOLCHAIN_URLS[cvi]="https://github.com/SkySight-666/arm-buildroot-linux-gnueabihf/releases/download/1.0.0/arm-unknown-linux-gnueabihf.xz"
TOOLCHAIN_URLS[rka]="https://github.com/penosext/Cloudpan/releases/download/toolchains/armv7-eabihf--uclibc--bleeding-edge-2018.11-1.tar.bz2"
TOOLCHAIN_URLS[cvia]="https://github.com/penosext/Cloudpan/releases/download/toolchains/armv7-eabihf--uclibc--bleeding-edge-2018.11-1.tar.bz2"
TOOLCHAIN_URLS[rk]="https://github.com/penosext/Cloudpan/releases/download/toolchains/aarch64--glibc--stable-2018.11-1.tar.bz2"

platform_impl() {
    case "$1" in
        rk) echo x7 ;;
        cvi) echo s6 ;;
        rka|cvia) echo a6 ;;
        *) return 1 ;;
    esac
}

# ==========================================
# 默认配置
# ==========================================
PLATFORMS=()
TOOLCHAIN_OVERRIDE=""   # --toolchain 指定的 URL 或本地压缩包
SKIP_FRONTEND=false
SKIP_NATIVE=false
CLEAN=false
FORCE_DOWNLOAD=false

usage() {
    cat <<EOF
用法: $(basename "$0") [选项]

选项:
  -p, --platform <rk|cvi|rka>   指定要构建的平台（可多次传入；默认 rk）
                                rk=RK 通用 / cvi=X5、S6、S7p / rka=A6、A7（旧名 cvia）
  --toolchain <URL|本地文件>     覆盖工具链来源（URL 或本地压缩包路径）
  --skip-frontend               跳过前端打包（阶段 2-4）
  --frontend                    只打包前端（跳过 native 编译，阶段 1-2）
  --clean                       清理旧构建产物
  --force-download              强制重新下载/解压工具链
  -h, --help                    显示帮助

说明:
  - 不传 -p 时默认构建 rk（前端 isCvi=false、isRkA=false）
  - X5 / S6 / S7p 请显式 "-p cvi"；A6 / A7 请 "-p rka"
  - 旧平台名 cvia 等价于 rka（会提示改名）
  - 未提供工具链时自动使用内置 URL，若无法获取则跳过该平台
  - 已设置环境变量 CROSS_TOOLCHAIN_PREFIX 时直接使用，跳过下载/解压

示例:
  ./tools/build.sh                      # 默认构建 rk
  ./tools/build.sh -p cvi               # X5 / S6 / S7p
  ./tools/build.sh -p rka               # A6 / A7
  ./tools/build.sh -p cvi -p rk         # 多平台（各自自动拉取工具链）
EOF
    exit 0
}

# ==========================================
# 解析参数
# ==========================================
while [[ $# -gt 0 ]]; do
    case "$1" in
        -p|--platform)
            PLATFORMS+=("$2")
            shift 2
            ;;
        --toolchain)
            TOOLCHAIN_OVERRIDE="$2"
            shift 2
            ;;
        --skip-frontend)
            SKIP_FRONTEND=true
            shift
            ;;
        --frontend)
            SKIP_NATIVE=true
            shift
            ;;
        --clean)
            CLEAN=true
            shift
            ;;
        --force-download)
            FORCE_DOWNLOAD=true
            shift
            ;;
        -h|--help)
            usage
            ;;
        *)
            echo -e "${RED}❌ 未知参数: $1${NC}"
            usage
            ;;
    esac
done

# 默认构建 rk（RK 通用路径）；X5/S6/S7p 请显式 -p cvi，A6/A7 请 -p rka
if [ ${#PLATFORMS[@]} -eq 0 ]; then
    PLATFORMS=(rk)
    echo -e "${YELLOW}⚠ 未指定 -p 平台 → 默认构建 rk（前端 isCvi=false / isRkA=false）${NC}"
    echo -e "${YELLOW}  X5/S6/S7p 请用 -p cvi；A6/A7 请用 -p rka${NC}"
fi

# 旧平台名兼容：cvia → rka（A6/A7 芯片实为 RK，2026-09-11 纠偏）
for _i in "${!PLATFORMS[@]}"; do
    if [ "${PLATFORMS[$_i]}" = "cvia" ]; then
        echo -e "${YELLOW}⚠ 平台名 cvia 已更名为 rka（A6/A7），按 rka 处理${NC}"
        PLATFORMS[$_i]="rka"
    fi
done

# ==========================================
# 下载工具链到 toolchains/<platform>.tar.bz2
# 输出下载后的本地路径
# ==========================================
download_toolchain() {
    local platform="$1"
    local url="$2"
    local dest="$PROJECT_ROOT/toolchains/$platform.tar.bz2"

    if [ -f "$dest" ] && [ "$FORCE_DOWNLOAD" = false ]; then
        echo -e "${GREEN}✅ $platform 工具链已存在: $dest${NC}" >&2
        echo "$dest"
        return 0
    fi

    echo -e "${YELLOW}⬇ 下载 $platform 工具链...${NC}" >&2
    echo "   $url" >&2
    mkdir -p "$PROJECT_ROOT/toolchains"
    if ! curl -L --fail --retry 3 --retry-delay 5 -o "$dest.tmp" "$url"; then
        rm -f "$dest.tmp"
        echo -e "${RED}❌ 下载失败: $url${NC}" >&2
        return 1
    fi
    mv "$dest.tmp" "$dest"
    echo -e "${GREEN}✅ 下载完成: $(du -h "$dest" | cut -f1)${NC}" >&2
    echo "$dest"
}

# ==========================================
# 解压工具链到 toolchains/<platform>/，输出编译器前缀
# ==========================================
prepare_toolchain() {
    local platform="$1"
    local source="$2"
    local cache="$PROJECT_ROOT/toolchains/$platform"
    local marker="$cache/.ready"

    if [ ! -f "$marker" ] || [ "$FORCE_DOWNLOAD" = true ]; then
        echo -e "${YELLOW}解压工具链 $source → $cache ...${NC}" >&2
        mkdir -p "$cache"
        if ! tar -xf "$source" -C "$cache"; then
            echo -e "${RED}❌ 工具链解压失败: $source${NC}" >&2
            return 1
        fi
        touch "$marker"
        echo -e "${GREEN}✅ 工具链解压完成${NC}" >&2
    else
        echo -e "${GREEN}✅ 工具链缓存已存在，跳过解压${NC}" >&2
    fi

    local gcc_bin
    gcc_bin="$(find "$cache" \( -type f -o -type l \) -path '*/bin/*-gcc' 2>/dev/null | head -1 || true)"
    if [ -z "$gcc_bin" ]; then
        echo -e "${RED}❌ 工具链中未找到 bin/*-gcc: $source${NC}" >&2
        return 1
    fi
    echo "${gcc_bin%-gcc}-"
}

# ==========================================
# 解析某平台的工具链来源，输出编译器前缀
# 无法获取工具链时返回 1（调用方决定跳过）
# ==========================================
resolve_prefix() {
    local platform="$1"

    # 1. 环境变量直接指定编译器前缀
    if [ -n "${CROSS_TOOLCHAIN_PREFIX:-}" ]; then
        echo "$CROSS_TOOLCHAIN_PREFIX"
        return 0
    fi

    # 2. --toolchain 覆盖源（URL 或本地文件）
    local source="$TOOLCHAIN_OVERRIDE"
    if [ -z "$source" ]; then
        # 3. 平台内置默认 URL
        if [ -n "${TOOLCHAIN_URLS[$platform]:-}" ]; then
            source="$(download_toolchain "$platform" "${TOOLCHAIN_URLS[$platform]}")" || return 1
        else
            echo -e "${YELLOW}⚠ $platform 无内置工具链 URL 且未指定工具链${NC}"
            return 1
        fi
    else
        if [[ "$source" =~ ^https?:// ]]; then
            source="$(download_toolchain "$platform" "$source")" || return 1
        fi
        if [ ! -f "$source" ]; then
            echo -e "${RED}❌ 工具链文件不存在: $source${NC}"
            return 1
        fi
    fi

    prepare_toolchain "$platform" "$source"
}

# ==========================================
# 阶段 0: Rime 输入法依赖（librime 静态库，预编译产物随仓库分发）
# ==========================================
prepare_rime_deps() {
    local platform="$1"
    local rime_dir="${RIME_DEPS_ROOT:-$PROJECT_ROOT/jsapi/deps/$platform/rime}"
    if [ -f "$rime_dir/lib/librime.a" ]; then
        echo -e "${GREEN}✅ $platform Rime 依赖已存在，跳过构建${NC}"
        return 0
    fi
    echo -e "${RED}❌ $platform Rime 依赖缺失: $rime_dir/lib/librime.a${NC}"
    echo -e "${RED}   请先运行 tools/rime/build_rime_deps.sh，为该平台生成 librime 静态库${NC}"
    exit 1
}

# ==========================================
# 阶段 1: 编译 native 桥接库（jsapi）
# ==========================================
if [ "$SKIP_NATIVE" = true ]; then
    echo -e "${YELLOW}--frontend 模式：跳过 native 编译（阶段 1-2）${NC}"
else
echo "=========================================="
echo -e "${BLUE}[阶段 1/4]${NC} 编译 native 桥接库"
echo "------------------------------------------"

BUILT_ANY=false
for platform in "${PLATFORMS[@]}"; do
    echo ""
    echo -e "${YELLOW}>>> 平台: $platform${NC}"

    impl="$(platform_impl "$platform")"

    # deps 目录按工具链内部平台名：rk=x7、cvi=s6、rka=a6
    deps="$impl"
    if [ ! -d "$PROJECT_ROOT/jsapi/deps/$deps" ]; then
        echo -e "${RED}❌ 未知平台: $platform（支持 rk/cvi/rka，旧名 cvia）${NC}"
        exit 1
    fi

    prefix=""
    prefix="$(resolve_prefix "$platform")" || {
        echo -e "${YELLOW}⊘ 跳过 $platform（无可用工具链）${NC}"
        continue
    }

    prepare_rime_deps "$impl"

    build_dir="$PROJECT_ROOT/jsapi/build_$impl"
    # 每次构建前强制清理 cmake 缓存和旧产物，防止增量编译缓存错误
    if [ -d "$build_dir" ]; then
        echo -e "${YELLOW}清理旧构建缓存 $build_dir ...${NC}"
        rm -rf "$build_dir"
    fi
    mkdir -p "$build_dir" "$PROJECT_ROOT/jsapi/dist"

    # 清理 dist 目录旧 .so 产物，防止旧版本被混入 amr
    rm -f "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so"

    # rka（A6/A7）必须动态链设备自带的 libstdc++（6.0.28）：静态链版本实测在第一次
    # 网络请求之后 SIGABRT，PC 落在 /lib/libc.so.0（uClibc malloc 校验报堆损坏）；
    # 原因是我们的工具链是 uClibc-ng 1.0.30、设备是 1.0.43，而 uClibc 不做符号版本化，
    # 不匹配只在运行期炸。完整说明见 jsapi/CMakeLists.txt 的 LOLI_STATIC_LIBSTDCXX 处。
    static_stdcxx=ON
    [ "$platform" = "rka" ] && static_stdcxx=OFF
    echo -e "${YELLOW}cmake configure (PLATFORM=$impl, deps=$deps, static_libstdc++=$static_stdcxx)...${NC}"
    (
        cd "$PROJECT_ROOT"
        CROSS_TOOLCHAIN_PREFIX="$prefix" \
            cmake -S jsapi -B "$build_dir" \
            -DPLATFORM="$platform" \
            -DDEPS_ROOT="$PROJECT_ROOT/jsapi/deps/$deps" \
            -DLOLI_STATIC_LIBSTDCXX="$static_stdcxx" \
            ${RIME_DEPS_ROOT:+-DRIME_DEPS_ROOT="$RIME_DEPS_ROOT"} \
            -DCMAKE_BUILD_TYPE=Release
    )

    echo -e "${YELLOW}编译 (make -j)...${NC}"
    cmake --build "$build_dir" -j"$(nproc 2>/dev/null || echo 4)"

    if [ ! -f "$build_dir/libjsapi_bridge.so" ]; then
        echo -e "${RED}❌ $platform 编译失败: 未生成 libjsapi_bridge.so${NC}"
        exit 1
    fi
    cp -f "$build_dir/libjsapi_bridge.so" "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so"
    echo -e "${GREEN}✅ $platform 编译成功: $(du -h "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so" | cut -f1)${NC}"
    BUILT_ANY=true
done

if [ "$BUILT_ANY" = false ]; then
    echo -e "${RED}❌ 没有任何平台编译成功，请检查工具链配置${NC}"
    exit 1
fi

echo ""

# ==========================================
# 阶段 2: 复制 .so 到前端
# ==========================================
echo -e "${BLUE}[阶段 2/4]${NC} 同步 native 库到前端"
echo "------------------------------------------"

# 创建 libs 目录
mkdir -p "$PROJECT_ROOT/ui/libs"

# 复制 .so 文件
if [ -f "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so" ]; then
    cp -f "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so" "$PROJECT_ROOT/ui/libs/"
    echo -e "${GREEN}✅ 已同步 libjsapi_bridge.so 到 ui/libs/${NC}"
    ls -lh "$PROJECT_ROOT/ui/libs/libjsapi_bridge.so"
else
    echo -e "${RED}❌ 错误: libjsapi_bridge.so 不存在，请先构建后端${NC}"
    exit 1
fi
echo ""

# 跳过前端时提前结束
if [ "$SKIP_FRONTEND" = true ]; then
    echo -e "${YELLOW}⊘ 跳过前端构建${NC}"
    echo ""
    echo "=========================================="
    echo -e "${GREEN}🎉 native 构建完成!${NC}"
    echo "=========================================="
    exit 0
fi

fi

# ==========================================
# 阶段 3: 安装前端依赖
# ==========================================
echo -e "${BLUE}[阶段 3/4]${NC} 安装前端依赖"
echo "------------------------------------------"

cd "$PROJECT_ROOT/ui"

# 选择 Node：HaaS UI 前端要求 Node >= 18，20 / 18 / 当前版本均可。
# 优先切到 20；没有 20 再试 18；都没有则沿用 PATH 上的 node，不再中断构建。
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
    . "$NVM_DIR/nvm.sh"
    nvm use 20 >/dev/null 2>&1 || nvm use 18 >/dev/null 2>&1 || nvm use default >/dev/null 2>&1 || true
    echo -e "${GREEN}✅ 当前 Node: $(node -v)${NC}"
else
    echo -e "${YELLOW}⚠ 未找到 nvm（$NVM_DIR/nvm.sh），沿用当前 Node: $(node -v)${NC}"
fi

# 检查 node_modules
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}安装 npm 依赖...${NC}"
    npm install --no-package-lock 2>&1 | tail -5
else
    echo -e "${GREEN}✅ node_modules 已存在，跳过安装${NC}"
fi

# 检查 aiot-cli：优先使用本地依赖，其次全局
if [ -x "node_modules/.bin/aiot-cli" ]; then
    echo -e "${GREEN}✅ aiot-cli 已安装(本地): $(node_modules/.bin/aiot-cli --version 2>&1 || echo 'ok')${NC}"
    export PATH="$PROJECT_ROOT/ui/node_modules/.bin:$PATH"
elif command -v aiot-cli &> /dev/null; then
    echo -e "${GREEN}✅ aiot-cli 已安装: $(aiot-cli --version 2>&1 || echo 'ok')${NC}"
else
    echo -e "${YELLOW}安装 aiot-vue-cli...${NC}"
    npm install -g aiot-vue-cli@1.0.32 2>&1 | tail -3
fi

cd "$PROJECT_ROOT"
echo ""

# ==========================================
# 阶段 4: 前端打包（patch 与版本注入内联，不依赖外部脚本）
# ==========================================
echo -e "${BLUE}[阶段 4/4]${NC} 打包前端 .amr"
echo "------------------------------------------"

cd "$PROJECT_ROOT/ui"

# 清理旧产物
if [ "$CLEAN" = true ]; then
    echo -e "${YELLOW}清理旧构建产物...${NC}"
    rm -rf .falcon_ *.amr
fi

# 修补 aiot-vue-cli 兼容性 + 注入 Rime 归档到 dist/rime
echo -e "${YELLOW}修补 aiot-vue-cli 并注入 Rime 归档...${NC}"
node - "$PROJECT_ROOT" <<'NODE'
const fs = require('fs');
const path = require('path');
const repoRoot = process.argv[2];
const uiRoot = path.join(repoRoot, 'ui');
function patch(relativePath, transform) {
  const file = path.join(uiRoot, relativePath);
  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);
  if (after !== before) fs.writeFileSync(file, after, 'utf8');
}
patch('node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js', source =>
  source.replace("compiler.parseComponent(content, { pad: 'line' })", "compiler.parse(content, { pad: 'line' }).descriptor")
);
patch('node_modules/aiot-vue-cli/cli-libs/index.js', source =>
  source.replace(/path\.resolve\(__dirname, '\.\/vue\/packages\/vue-template-compiler\/(?:index|build)\.js'\)/g, "'@vue/compiler-sfc'")
);
patch('node_modules/aiot-vue-cli/src/libs/parser.js', source =>
  source.replace('compiler.parseComponent(content, { pad: true })', 'compiler.parse(content, { pad: true }).descriptor')
);
patch('node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js', source =>
  source.replace(/compiler\.compile(?:Template)?(?=\s*$)/gm, 'compiler.compileTemplate')
);
patch('node_modules/aiot-vue-cli/src/libs/rollup.config.js', source =>
  source.replace('const replaceValues = {}', "const replaceValues = { 'defineComponent': '' }")
);
patch('node_modules/aiot-vue-cli/src/steps/manifest.js', source => {
  const marker = '  let files = await helper.walk(DIST_DIR)';
  const injectBlock = [
    '  // LOLIAPP_RIME_RUNTIME: ship one verified archive before manifest hashing.',
    "  const rimeProject = path.resolve(appInfo.getAppRoot(), 'asset', 'rime');",
    "  const rimeTarget = path.resolve(DIST_DIR, 'rime');",
    "  const rimePackage = JSON.parse(fs.readFileSync(path.resolve(rimeProject, 'package.json'), 'utf8'));",
    "  const rimeArchive = path.resolve(rimeProject, rimePackage.archive.path);",
    "  if (!fs.existsSync(rimeArchive)) throw new Error('Missing packaged Rime archive: ' + rimeArchive);",
    '  fs.rmSync(rimeTarget, { recursive: true, force: true });',
    "  fs.mkdirSync(path.resolve(rimeTarget, 'packages'), { recursive: true });",
    "  fs.copyFileSync(path.resolve(rimeProject, 'package.json'), path.resolve(rimeTarget, 'package.json'));",
    "  fs.copyFileSync(rimeArchive, path.resolve(rimeTarget, rimePackage.archive.path));",
    '  // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the archive.',
    "  fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
    "  fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
  ];
  const blockStart = source.indexOf('  // LOLIAPP_RIME_RUNTIME:');
  if (blockStart >= 0) {
    const blockEnd = source.indexOf(marker, blockStart);
    if (blockEnd < 0) throw new Error('Unable to replace Rime packaging step');
    return source.slice(0, blockStart) + injectBlock.join('\n') + '\n' + source.slice(blockEnd);
  }
  if (!source.includes(marker)) throw new Error('Unable to patch Rime runtime packaging step');
  return source.replace(marker, injectBlock.join('\n') + '\n' + marker);
});
console.log('aiot-vue-cli patched');
NODE
[ $? -eq 0 ] || { echo -e "${RED}❌ aiot-vue-cli 修补失败${NC}"; exit 1; }
echo -e "${GREEN}✅ aiot-vue-cli 修补完成${NC}"

# 注入版本号并打包（打包后恢复 version.js）
echo -e "${YELLOW}执行 aiot-cli -c -q -p（版本号构建期注入）...${NC}"
VERSION_FILE="$PROJECT_ROOT/ui/src/res/version.js"
# 前端平台标志由 -p 推导（三条路径）：
#   rk  → isCvi=false, isRkA=false   （未指定时的默认）
#   cvi → isCvi=true,  isRkA=false   （X5 / S6 / S7p）
#   rka → isCvi=false, isRkA=true    （A6 / A7，旧名 cvia）
# 显式设置 ISCVI/ISRKA 时以环境变量为准。漏传会让前端自称 rk，
# 历史实测后果：视频矩形按 RK 坐标换算 → 画面被夹成 254x90 一小条、CVI 控件布局失效。
if [ -z "${ISCVI:-}" ] && [ -z "${ISRKA:-}" ]; then
    # 前端只打一份包，平台标志只能有一个值：多平台时直接失败，避免"最后一个平台赢"
    # 静默产出串包的前端（native 多平台请配 --skip-frontend）。
    if [ ${#PLATFORMS[@]} -gt 1 ]; then
        echo -e "${RED}❌ 前端只能为一个平台打包，但指定了多个平台: ${PLATFORMS[*]}${NC}"
        echo -e "${YELLOW}   请分别构建，例如: ./tool/build.sh -p cvi   /   ./tool/build.sh -p rka${NC}"
        echo -e "${YELLOW}   只需编译多个平台的 native: ./tool/build.sh -p cvi -p rk --skip-frontend${NC}"
        exit 1
    fi
    export ISCVI=false ISRKA=false
    for _p in "${PLATFORMS[@]}"; do
        case "$_p" in
            cvi)      export ISCVI=true ;;
            rka|cvia) export ISRKA=true ;;
        esac
    done
fi
: "${ISCVI:=false}"
: "${ISRKA:=false}"
export ISCVI ISRKA
echo -e "${BLUE}  注入 isCvi=${ISCVI} isRkA=${ISRKA}（平台: ${PLATFORMS[*]}）${NC}"
VERSION_ORIGINAL="$(cat "$VERSION_FILE")"
node - "$PROJECT_ROOT" > "$VERSION_FILE" <<'NODE'
const fs = require('fs');
const path = require('path');
const repoRoot = process.argv[2];
const versionFile = path.join(repoRoot, 'ui', 'src', 'res', 'version.js');
const packageFile = path.join(repoRoot, 'ui', 'package.json');
const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
function readValue(filePath, pattern, fallback) {
  try {
    const match = fs.readFileSync(filePath, 'utf8').match(pattern);
    return match ? match[1] : fallback;
  } catch (error) { return fallback; }
}
function pad2(value) { return String(value).padStart(2, '0'); }
const buildCode = (date => `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}${pad2(date.getHours())}${pad2(date.getMinutes())}`)(new Date());
const clib = process.env.LOLIAPP_CLIB || process.env.CLIB || readValue(versionFile, /export const clib = '([^']+)'/, 'glibc');
const isCvi = process.env.ISCVI !== undefined
  ? process.env.ISCVI === 'true'
  : readValue(versionFile, /export const isCvi = (true|false)/, 'false') === 'true';
const isRkA = process.env.ISRKA !== undefined
  ? process.env.ISRKA === 'true'
  : readValue(versionFile, /export const isRkA = (true|false)/, 'false') === 'true';
process.stdout.write(
  `export const nowVersion = '${pkg.version}';\n` +
  `export const buildCode = '${buildCode}';\n` +
  `export const clib = '${clib}';\n` +
  `export const updateDir = 'toolchains/${clib}';\n` +
  `export const appid = '${pkg.appid}';\n` +
  `export const pstoreBaseUrl = 'https://store.posc.net';\n` +
  `export const isCvi = ${isCvi};\n` +
  `export const isRkA = ${isRkA};\n`
);
NODE
PACK_STATUS=0
node "$PROJECT_ROOT/ui/node_modules/.bin/aiot-cli" -c -q -p 2>&1 || PACK_STATUS=$?
printf '%s' "$VERSION_ORIGINAL" > "$VERSION_FILE"
if [ "$PACK_STATUS" -ne 0 ]; then
    echo -e "${RED}❌ aiot-cli 打包失败${NC}"
    exit 1
fi

# 验证产物
AMR_FILE=$(ls -1 *.amr 2>/dev/null | head -1)
if [ -n "$AMR_FILE" ]; then
    echo -e "${GREEN}✅ 前端打包成功!${NC}"
    echo "  产物: $AMR_FILE"
    ls -lh "$AMR_FILE"
else
    echo -e "${RED}❌ 前端打包失败: 未找到 .amr 产物${NC}"
    exit 1
fi

cd "$PROJECT_ROOT"
echo ""

# ==========================================
# 完成
# ==========================================
echo "=========================================="
echo -e "${GREEN}🎉 构建完成!${NC}"
echo "=========================================="
echo ""
echo "产物汇总:"
echo "  后端: jsapi/dist/libjsapi_bridge.so"
echo "  前端: ui/*.amr"
echo ""

# 显示最终产物
if [ -f "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so" ]; then
    echo -e "  ${GREEN}✓${NC} libjsapi_bridge.so: $(du -h "$PROJECT_ROOT/jsapi/dist/libjsapi_bridge.so" | cut -f1)"
fi

AMR_FILES=$(ls -1 "$PROJECT_ROOT"/ui/*.amr 2>/dev/null || true)
if [ -n "$AMR_FILES" ]; then
    for f in $AMR_FILES; do
        echo -e "  ${GREEN}✓${NC} $(basename "$f"): $(du -h "$f" | cut -f1)"
    done
fi

echo ""
