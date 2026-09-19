#!/bin/sh
# 全新进入键盘页 → 触发完整 rime 初始化（sha256 34MB + 解包 73MB + librime init）
# 监控：宿主 PID / 可用内存 / swap / rime 日志
my_pid() {
  for p in /proc/[0-9]*; do
    c=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
    case "$c" in
      /usr/bin/miniapp*) echo "${p#/proc/}"; return;;
    esac
  done
}

echo "=== 先切到桌面页，离开键盘 ==="
miniapp_cli start 8001687764241342 desktop 2>&1 | tail -1
sleep 3

P0=$(my_pid)
echo "=== 起始宿主 PID=$P0 ==="
date
echo "--- 全新进入键盘页 ---"
miniapp_cli start 8001687764241342 tools_keyboard 2>&1 | tail -1

i=0
while [ $i -lt 40 ]; do
  sleep 5
  i=$((i+1))
  P=$(my_pid)
  A=$(awk '/MemAvailable/{print $2}' /proc/meminfo)
  S=$(awk '/SwapFree/{print $2}' /proc/meminfo)
  FLAG=""
  [ "$P" != "$P0" ] && FLAG="  <<<<<< 宿主 PID 变了！框架重启！"
  echo "t=$((i*5))s PID=$P avail=${A}kB swapfree=${S}kB$FLAG"
  [ -n "$FLAG" ] && P0=$P
done

echo "=== 结束 ==="
date
echo "--- rime 资源 ---"
ls -la --time-style=+%H:%M:%S /userdisk/loliapp/rime/resources/ 2>/dev/null
du -sh /userdisk/loliapp/rime/resources /userdisk/loliapp/rime/work 2>/dev/null
echo "--- rime/spell 日志（最近 25 条） ---"
grep -hE "RimeDBG|Spell/Rime" /userdata/applog/DictPen_*.log 2>/dev/null | tail -25
