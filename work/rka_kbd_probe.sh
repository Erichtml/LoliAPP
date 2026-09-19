#!/bin/sh
# 键盘页 / rime 复现监控：采样宿主 PID 与可用内存，捕获重启
my_pid() {
  for p in /proc/[0-9]*; do
    c=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
    case "$c" in
      /usr/bin/miniapp*) echo "${p#/proc/}"; return;;
    esac
  done
}

P0=$(my_pid)
echo "=== 起始宿主 PID=$P0 ==="
date
echo "--- 启动键盘页 ---"
miniapp_cli start 8001687764241342 tools_keyboard 2>&1 | tail -1

i=0
while [ $i -lt 30 ]; do
  sleep 6
  i=$((i+1))
  P=$(my_pid)
  A=$(awk '/MemAvailable/{print $2}' /proc/meminfo)
  S=$(awk '/SwapFree/{print $2}' /proc/meminfo)
  FLAG=""
  [ "$P" != "$P0" ] && FLAG="  <<<< 宿主 PID 变了！"
  echo "t=$((i*6))s PID=$P avail=${A}kB swapfree=${S}kB$FLAG"
  [ -n "$FLAG" ] && P0=$P
done

echo "=== 结束 ==="
date
echo "--- rime 目录 ---"
ls -la /userdisk/loliapp/rime/work 2>/dev/null | head -6
du -sh /userdisk/loliapp/rime/resources 2>/dev/null
echo "--- rime/spell 日志 ---"
grep -ihE "RimeDBG|Spell/Rime|watchdog|Looper" /userdata/applog/DictPen_*.log 2>/dev/null | tail -12
