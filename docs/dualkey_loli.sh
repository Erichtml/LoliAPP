#!/bin/sh
# LoliAPP 双键截屏守护（v2.0.47）
# 逻辑源自设备实测定案的 /data/dualkey_final.sh（文档 /data/dualkey_screenshot.md）：
#   evtest --grab 独占 HOME(/dev/input/event2, code 102) 与 POWER(/dev/input/event0, code 116)，
#   H/P/C 状态机识别双键同按；单键还原走系统命令：
#   HOME -> miniapp_cli start 桌面应用 / POWER -> hal-screen switch 息亮屏切换。
# v2.0.45 新增长按 HOME：curl 18090 /mt 通知桌面页亮简易多任务页（LoliMedia 在播→
# navTo 回 media 保会话；否则回 LoliAPP 已驻留桌面），长按不触发短按 HOME 的原地
# start（防切走再被拉回来）。
# v2.0.47 两改：①长按 1.2s 到点立即亮（按下即起看门狗，不再等松开；提前松开杀
# 看门狗走短按，双键同按取消看门狗保截屏）；②版本门卫——旧逻辑只认路径，脚本
# 更新后老守护一直占坑新行为永不生效，现按 /data/loli_dualkey.ver 版本号顶掉旧版。
# 截图直落图库 /userdisk/Pictures/shot_YYYYMMDD_HHMMSS_001.png（文件名即时间戳）；落地后
# curl 127.0.0.1:18090/shot 即时通知应用弹灵动岛（桌面页另有 2s 按名轮询兜底）。
# 由 app.js onLaunch 经 res/dualkey.js 写入 /data/loli_dualkey.sh 并 setsid 拉起；
# 本文件是源码存档——改脚本请同步重新生成 dualkey.js 里的 base64 常量。
VER=47
VERF=/data/loli_dualkey.ver
PIDF=/data/loli_dualkey.pid
if [ -f "$PIDF" ]; then
  OP=$(cat "$PIDF" 2>/dev/null)
  if [ -n "$OP" ] && grep -q 'loli_dualke[y]' "/proc/$OP/cmdline" 2>/dev/null; then
    if [ "$(cat "$VERF" 2>/dev/null)" = "$VER" ]; then exit 0; fi
    kill -9 "$OP" 2>/dev/null
    sleep 0.2
  fi
  rm -f "$PIDF"
fi
echo "$VER" > "$VERF"
# 清旧：独立版双键脚本一族与失联的 grab evtest（孤儿 evtest 会让单键还原失效）
pkill -f 'dualkey_final.sh' 2>/dev/null
pkill -f 'dualkey_test.sh' 2>/dev/null
pkill -9 -f 'evtest --grab' 2>/dev/null
mkdir -p /userdisk/Pictures /data/keylog
LOG=/data/keylog/loli_dualkey.log
FIFO=/data/keylog/loli.fifo
DESK=8080222437664451
HOLDF=/data/loli_dk_hold
H=0
P=0
C=0
HP=0
HR=0
WP=0
[ -p "$FIFO" ] || mkfifo "$FIFO"
: > "$LOG"
echo $$ > "$PIDF"
E1=
E2=
cleanup() {
  [ -n "$E1" ] && kill -9 $E1 2>/dev/null
  [ -n "$E2" ] && kill -9 $E2 2>/dev/null
  # 守护退场别留悬空看门狗再补一发 /mt
  [ "$WP" != 0 ] && kill -9 $WP 2>/dev/null
  echo up > "$HOLDF" 2>/dev/null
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
      if [ $H = 0 ]; then HP=$(date +%s%N 2>/dev/null); [ -z "$HP" ] && HP=$(date +%s)000000000; HR=0
        # v2.0.47：按下即起 1.2s 看门狗——按住到点直接亮多任务，不再等松开。
        # 状态文件是看门狗与主循环的握手信道（子进程改不了父 shell 变量）：
        # down=按住中 / fired=已亮过 / up=已松开。提前松开由主循环杀掉看门狗。
        echo down > "$HOLDF"
        ( sleep 1.2
          if [ "$(cat "$HOLDF" 2>/dev/null)" = down ]; then
            echo fired > "$HOLDF"
            curl -s -m 2 "http://127.0.0.1:18090/mt" </dev/null >> "$LOG" 2>&1 &
          fi
        ) </dev/null >/dev/null 2>&1 &
        WP=$!
      fi
      H=1 ;;
    *code*116*value*1*) P=1 ;;
    *code*102*value*0*)
      if [ $H = 1 ]; then
        # 收看门狗：还在跑就杀掉（睡满 1.2s 前松开=短按）
        if [ "$WP" != 0 ]; then kill -9 "$WP" 2>/dev/null; WP=0; fi
        HOLD=$(cat "$HOLDF" 2>/dev/null)
        echo up > "$HOLDF"
        NOW=$(date +%s%N 2>/dev/null); [ -z "$NOW" ] && NOW=$(date +%s)000000000
        if [ "$HOLD" = fired ] || [ $HR = 1 ]; then
          # 看门狗已亮过多任务：什么都不做（也不走短按 start）
          :
        elif [ $C = 0 ] && [ $((NOW - HP)) -ge 1200000000 ]; then
          # 兜底：看门狗丢失（极端调度延迟被杀等）按老逻辑松开判定补触发
          curl -s -m 2 "http://127.0.0.1:18090/mt" </dev/null >> "$LOG" 2>&1 &
          HR=1
        elif [ $C = 0 ]; then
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
    # 双键截屏优先：取消长按看门狗（截屏时不亮多任务）
    if [ "$WP" != 0 ]; then kill -9 "$WP" 2>/dev/null; WP=0; fi
    echo up > "$HOLDF"
    # 文件名带完整年月日（shot_YYYYMMDD_HHMMSS_001.png）：匹配图库页的时间戳正则
    # \d{8}_\d{6}_\d{3}，新截图排图库最前（旧 MMDD 格式不匹配会被压到列表末尾看不见）
    SHOT=/userdisk/Pictures/shot_$(date +%Y%m%d_%H%M%S)_001.png
    miniapp_cli capture "$SHOT" >> "$LOG" 2>&1
    # v2.0.18：落地即 HTTP 上报应用（18090 /shot，同键盘 /kb 通道），失败静默；
    # 桌面页 2s 文件轮询保留兜底。</dev/null 防占 FIFO 读端，& 后台防 curl 挂起堵按键
    [ -f "$SHOT" ] && curl -s -m 3 "http://127.0.0.1:18090/shot?p=$SHOT" </dev/null >> "$LOG" 2>&1 &
  fi
done < "$FIFO"
