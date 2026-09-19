#!/bin/sh
# A7(Y09P) 键盘页验证：确认 uclibc librime 修好后宿主不再重启
my_pid() {
  for p in /proc/[0-9]*; do
    c=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
    case "$c" in
      /usr/bin/miniapp*) echo "${p#/proc/}"; return;;
    esac
  done
}

LOG=$(ls -t /userdata/applog/DictPen_*.log 2>/dev/null | head -1)
rm -f /userdisk/kbd_verify.log
[ -n "$LOG" ] && nohup tail -f -n +1 "$LOG" > /userdisk/kbd_verify.log 2>&1 &
TP=$!

P0=$(my_pid)
echo "=== 起始宿主 PID=$P0  $(date +%H:%M:%S) ==="
miniapp_cli start 8001687764241342 desktop >/dev/null 2>&1
sleep 3
echo ">>> 全新进入键盘页 $(date +%H:%M:%S)"
miniapp_cli start 8001687764241342 tools_keyboard >/dev/null 2>&1

i=0
while [ $i -lt 36 ]; do
  sleep 5
  i=$((i+1))
  P=$(my_pid)
  A=$(awk '/MemAvailable/{print $2}' /proc/meminfo)
  F=""
  [ "$P" != "$P0" ] && F="   <<<<<< 宿主 PID 变了（框架重启）"
  echo "t=$((i*5))s PID=$P avail=${A}kB$F"
  [ -n "$F" ] && P0=$P
done

kill $TP 2>/dev/null
echo "=== $(date +%H:%M:%S) rime 日志 ==="
grep -hE "Rime|Spell" /userdisk/kbd_verify.log 2>/dev/null | tail -12
echo "=== 是否出现段错误 ==="
grep -iE "segmentation|core dumped" /userdisk/kbd_verify.log 2>/dev/null | tail -3 || echo "(无)"
echo "=== rime 资源 ==="
du -sh /userdisk/loliapp/rime/resources 2>/dev/null
