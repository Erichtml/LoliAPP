#!/bin/bash

# pack-docs.sh — 将 docs/pen/ 打包进 newproject.sh，生成单文件分发脚本
#
# 用法: ./tools/pack-docs.sh [output-path]
#
# 输出: dist/newproject-full.sh
# 分享这一个文件即可创建完整项目（含文档）

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PEN_DIR="$REPO_ROOT/docs/pen"
GENERATOR="$SCRIPT_DIR/newproject.sh"
OUTPUT="${1:-$REPO_ROOT/dist/newproject-full.sh}"

if [ ! -d "$PEN_DIR" ]; then
    echo "[ERROR] docs/pen/ not found" >&2
    exit 1
fi
if [ ! -f "$GENERATOR" ]; then
    echo "[ERROR] tools/newproject.sh not found" >&2
    exit 1
fi

mkdir -p "$(dirname "$OUTPUT")"

# ---- 收集 base64 数据 ----
FILE_COUNT=0
B64_LINES=""
for filepath in "$PEN_DIR"/*; do
    [ -f "$filepath" ] || continue
    filename="$(basename "$filepath")"
    FILE_COUNT=$((FILE_COUNT + 1))
    b64=$(base64 -w0 "$filepath")
    B64_LINES="${B64_LINES}${filename}|${b64}\n"
done

# ---- 生成单文件 ----
{
# Part 1: 文档数据和解压函数
cat << 'PART1'
#!/bin/bash
# ============================================================
# newproject-full.sh — 单文件项目生成器 + 设计文档包
#
# 用法:
#   ./newproject-full.sh <project-name> [OPTIONS]
#   ./newproject-full.sh myapp --output ./myapp --data-root /userdisk/myapp
#   ./newproject-full.sh myapp --no-git
# ============================================================

_PART1_DONE=1

_extract_pen_docs() {
    local dest="$1/docs/pen"
    mkdir -p "$dest"
    local count=0
    local line
PART1

# 写入解码循环
echo '    while IFS= read -r line; do'
echo '        local fname="${line%%|*}"'
echo '        local b64="${line#*|}"'
echo '        if [ -n "$fname" ] && [ -n "$b64" ]; then'
echo '            echo "$b64" | base64 -d > "$dest/$fname"'
echo '            count=$((count + 1))'
echo '        fi'
echo "    done << 'DOCS_DATA_EOF'"
printf "$B64_LINES"
echo 'DOCS_DATA_EOF'
echo "    echo \"[INFO] 已解压 docs/pen/ (\${count} 个文件)\""
echo '}'
echo ''

# Part 2: 注入 newproject.sh 主体
# 跳过 shebang，在末尾加文档解压调用
echo '# ---- 项目生成器 ----'
sed '1s|^#!/bin/bash||' "$GENERATOR"

# Part 3: 在 main 逻辑中插入文档解压
cat << 'PART3'

# ---- 解压内嵌文档 ----
if [ -n "$OUTPUT_DIR" ] && type _extract_pen_docs &>/dev/null; then
    _extract_pen_docs "$OUTPUT_DIR"
fi
PART3
} > "$OUTPUT"

# ---- 注入 app_icon.png base64 数据 ----
ICON_B64=$(base64 -w0 "$REPO_ROOT/ui/app_icon.png" 2>/dev/null || echo '')
if [ -n "$ICON_B64" ]; then
    sed -i "s|__APP_ICON_DATA__|${ICON_B64}|" "$OUTPUT"
fi

chmod +x "$OUTPUT"

# 统计
TOTAL_LINES=$(wc -l < "$OUTPUT")
TOTAL_SIZE=$(du -h "$OUTPUT" | cut -f1)

echo "[OK] 已生成单文件分发脚本: $OUTPUT"
echo "  内容: newproject.sh + docs/pen/ ($FILE_COUNT 个文件)"
echo "  大小: $TOTAL_SIZE ($TOTAL_LINES 行)"
echo ""
echo "  分享此文件即可，用法:"
echo "    ./newproject-full.sh <project-name>"
