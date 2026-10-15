#!/bin/sh
# LoliAPP 双键截屏守护（v2.0.45）
# 逻辑源自设备实测定案的 /data/dualkey_final.sh（文档 /data/dualkey_screenshot.md）：
#   evtest --grab 独占 HOME(/dev/input/event2, code 102) 与 POWER(/dev/input/event0, code 116)，
#   H/P/C 状态机识别双键同按；单键还原走系统命令：
#   HOME -> miniapp_cli start 桌面应用 / POWER -> hal-screen switch 息亮屏切换。
# v2.0.45 新增长按 HOME（>=1.2s 松开，键偶发 2 键也计）：curl 18090 /mt 通知桌面页
# 亮简易多任务页（LoliMedia 在播→navTo 回 media 保会话；否则回 LoliAPP 已驻留桌面），
# 长按不触发短按 HOME 的原地 start（防切走再被拉回来）。
# 截图直落图库 /userdisk/Pictures/shot_YYYYMMDD_HHMMSS_001.png（文件名即时间戳）；落地后
# curl 127.0.0.1:18090/shot 即时通知应用弹灵动岛（桌面页另有 2s 按名轮询兜底）。
# 由 app.js onLaunch 经 res/dualkey.js 写入 /data/loli_dualkey.sh 并 setsid 拉起；
# 本文件是源码存档——改脚本请同步重新生成 dualkey.js 里的 base64 常量。
PIDF=/data/loli_dualkey.pid
if [ -f "$PIDF" ]; then
  OP=$(cat "$PIDF" 2>/dev/null)
  if [ -n "$OP" ] && grep -q 'loli_dualke[y]' "/proc/$OP/cmdline" 2>/dev/null; then exit 0; fi
  rm -f "$PIDF"
fi
# 清旧：独立版双键脚本一族与失联的 grab evtest（孤儿 evtest 会让单键还原失效）
pkill -f 'dualkey_final.sh' 2>/dev/null
pkill -f 'dualkey_test.sh' 2>/dev/null
pkill -9 -f 'evtest --grab' 2>/dev/null
mkdir -p /userdisk/Pictures /data/keylog
LOG=/data/keylog/loli_dualkey.log
FIFO=/data/keylog/loli.fifo
DESK=8080222437664451
H=0
P=0
C=0
HP=0
HR=0
[ -p "$FIFO" ] || mkfifo "$FIFO"
: > "$LOG"
echo $$ > "$PIDF"
E1=
E2=
cleanup() {
  [ -n "$E1" ] && kill -9 $E1 2>/dev/null
  [ -n "$E2" ] && kill -9 $E2 2>/dev/null
  rm -f "$PIDF"
}
trap cleanup EXIT
evtest --grab /dev/input/event2 > "$FIFO" 2>/dev/null &
E1=$!
evtest --grab /dev/input/event0 > "$FIFO" 2>/dev/null &
E2=$!
while read line; do
  case $line in
    *code*102*value*[12]*)
      # HOME 按下（value 1=press, 2=autorepeat 均重锚长按起点）
      if [ $H = 0 ]; then HP=$(date +%s%N 2>/dev/null); [ -z "$HP" ] && HP=$(date +%s)000000000; HR=0; fi
      H=1 ;;
    *code*116*value*1*) P=1 ;;
    *code*102*value*0*)
      if [ $H = 1 ]; then
        NOW=$(date +%s%N 2>/dev/null); [ -z "$NOW" ] && NOW=$(date +%s)000000000
        if [ $HR = 0 ] && [ $C = 0 ] && [ $((NOW - HP)) -ge 1200000000 ]; then
          # 长按 HOME：通知桌面页亮多任务（后台静默，不堵按键循环）
          curl -s -m 2 "http://127.0.0.1:18090/mt" </dev/null >> "$LOG" 2>&1 &
          HR=1
        elif [ $HR = 0 ] && [ $C = 0 ]; then
          miniapp_cli start $DESK >> "$LOG" 2>&1
        fi
      fi
      H=0; [ $P = 0 ] && C=0 ;;
    *code*116*value*0*)
      [ $C = 0 ] && hal-screen switch >> "$LOG" 2>&1
      P=0; [ $H = 0 ] && C=0 ;;
  esac
  if [ $H = 1 ] && [ $P = 1 ] && [ $C = 0 ]; then
    C=1
    # 文件名带完整年月日（shot_YYYYMMDD_HHMMSS_001.png）：匹配图库页的时间戳正则
    # \d{8}_\d{6}_\d{3}，新截图排图库最前（旧 MMDD 格式不匹配会被压到列表末尾看不见）
    SHOT=/userdisk/Pictures/shot_$(date +%Y%m%d_%H%M%S)_001.png
    miniapp_cli capture "$SHOT" >> "$LOG" 2>&1
    # v2.0.18：落地即 HTTP 上报应用（18090 /shot，同键盘 /kb 通道），失败静默；
    # 桌面页 2s 文件轮询保留兜底。</dev/null 防占 FIFO 读端，& 后台防 curl 挂起堵按键
    [ -f "$SHOT" ] && curl -s -m 3 "http://127.0.0.1:18090/shot?p=$SHOT" </dev/null >> "$LOG" 2>&1 &
  fi
done < "$FIFO"
