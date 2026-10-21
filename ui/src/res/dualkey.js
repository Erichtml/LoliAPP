// 双键截屏守护（v2.0.54）：HOME+电源键同按截屏，图存图库，桌面灵动岛弹图。
// 设备侧 sh 脚本源码在 docs/dualkey_loli.sh（v2.0.54 双设备兼容探测，改脚本须重新生成下面的 base64 并同步存档）。
// 脚本本体由 dualkeyStart 写到 /data/loli_dualkey.sh 再 setsid 拉起（脱离应用进程，
// 应用退出后按键照常工作）；截图直落 /userdisk/Pictures/shot_MMDD_HHMMSS.png 后
// curl 127.0.0.1:18090/shot 即时上报应用弹层（同键盘 /kb 通道），desktop.vue 的
// 2s 文件名轮询保留兜底，两通道按 _dualkeyLastShot 去重。
// 幂等：pidfile 判活 + 版本门卫（v2.0.47：旧逻辑只认路径，脚本更新后老守护占坑
// 新行为永不生效——现按 /data/loli_dualkey.ver 版本号顶掉旧版）+ 启动前清独立版
// 旧脚本与失联 evtest grab。
// v2.0.47 长按 HOME 到 1.2s 立即亮多任务：按下即起看门狗（不等松开），提前松开
// 杀看门狗走短按，双键同按取消看门狗保截屏；握手信道 /data/loli_dk_hold。
var DUALKEY_SH_PATH = '/data/loli_dualkey.sh';
var DUALKEY_SCRIPT_B64 = [
  'IyEvYmluL3NoCiMgTG9saUFQUCDlj4zplK7miKrlsY/lrojmiqTvvIh2Mi4wLjU077yJCiMg6YC7',
  '6L6R5rqQ6Ieq6K6+5aSH5a6e5rWL5a6a5qGI55qEIC9kYXRhL2R1YWxrZXlfZmluYWwuc2jvvIjm',
  'lofmoaMgL2RhdGEvZHVhbGtleV9zY3JlZW5zaG90Lm1k77yJ77yaCiMgICBldnRlc3QgLS1ncmFi',
  'IOeLrOWNoCBIT01FIOS4jiBQT1dFUu+8jEgvUC9DIOeKtuaAgeacuuivhuWIq+WPjOmUruWQjOaM',
  'ie+8m+WNlemUrui/mOWOn+i1sOezu+e7n+WRveS7pO+8mgojICAgSE9NRSAtPiBtaW5pYXBwX2Ns',
  'aSBzdGFydCDmoYzpnaLlupTnlKggLyBQT1dFUiAtPiBoYWwtc2NyZWVuIHN3aXRjaCDmga/kuq7l',
  'sY/liIfmjaLjgIIKIyB2Mi4wLjQ1IOaWsOWinumVv+aMiSBIT01F77yaY3VybCAxODA5MCAvbXQg',
  '6YCa55+l5qGM6Z2i6aG15Lqu566A5piT5aSa5Lu75Yqh6aG144CCCiMgdjIuMC40N++8muKRoOmV',
  'v+aMiSAxLjJzIOWIsOeCueeri+WNs+S6ru+8iOaMieS4i+WNs+i1t+eci+mXqOeLl++8ie+8m+KR',
  'oeeJiOacrOmXqOWNq+aMiSAvZGF0YS9sb2xpX2R1YWxrZXkudmVyIOmhtuaXp+eJiOOAggojIHYy',
  'LjAuNjEg55u45py65YmN5Y+w5Y+M6ZSu5ouN54Wn77yaL2RhdGEvbG9saV9jYW1fZmc9Me+8iOeb',
  'uOacuumhtSBvblNob3cg5YaZ44CB6YCA5Ye65riF6Zu277yJ5pe2CiMg5Y+M6ZSu5Y+q5YaZIC9k',
  'YXRhL2xvbGlfY2FtX3Nob3Qg6Kem5Y+R5paH5Lu277yM55Sx55u45py66aG16L2u6K+i5raI6LS5',
  '6LWw5Y6f55Sf5ouN54Wn77yb5ZCm5YiZ54Wn5pen5YWo5bGA5oiq5Zu+44CCCiMgdjIuMC41NCDl',
  'j4zorr7lpIflhbzlrrnvvJrkuI3lho3lhpnmrbsgZXZlbnQg5Y+34oCU4oCU5oyJIEtFWV9IT01F',
  'KDEwMikvS0VZX1BPV0VSKDExNikgY2FwYWJpbGl0eSArCiMg6K6+5aSH5ZCN6Ieq5Yqo5o6i5rWL',
  '77yIeDcgZXZlbnQyPWdwaW8ta2V5cyDmnIkgMTAy77ybeDdwIGV2ZW50Mz1ncGlvLWtleXMg5pyJ',
  'IDEwMuOAgWV2ZW50Mj1sZWRfY29udHJvbAojIOaYr+aJq+aPj+WOi+aEn+inpuWktOiiq+ivryBn',
  'cmFiIOiHtOatu++8m3g3cCBldmVudDQ9c2l0cm9uaXhfdHNfc3BpIOS5n+aKpSBLRVlfUE9XRVIg',
  '5L2G5o6S6Zmk6Ziy5q276Kem5pG477yJ44CCCiMg5om+5LiN5Yiw5Yy56YWN6K6+5aSH5pe26Z2Z',
  '6buY6YCA5Ye677yI5LiN5Ye65LqL77yJ77yM5pel5b+X6JC9IC9kYXRhL2tleWxvZy9sb2xpX2R1',
  'YWxrZXkubG9n44CCClZFUj01NQpWRVJGPS9kYXRhL2xvbGlfZHVhbGtleS52ZXIKUElERj0vZGF0',
  'YS9sb2xpX2R1YWxrZXkucGlkCmlmIFsgLWYgIiRQSURGIiBdOyB0aGVuCiAgT1A9JChjYXQgIiRQ',
  'SURGIiAyPi9kZXYvbnVsbCkKICBpZiBbIC1uICIkT1AiIF0gJiYgZ3JlcCAtcSAnbG9saV9kdWFs',
  'a2VbeV0nICIvcHJvYy8kT1AvY21kbGluZSIgMj4vZGV2L251bGw7IHRoZW4KICAgIGlmIFsgIiQo',
  'Y2F0ICIkVkVSRiIgMj4vZGV2L251bGwpIiA9ICIkVkVSIiBdOyB0aGVuIGV4aXQgMDsgZmkKICAg',
  'IGtpbGwgLTkgIiRPUCIgMj4vZGV2L251bGwKICAgIHNsZWVwIDAuMgogIGZpCiAgcm0gLWYgIiRQ',
  'SURGIgpmaQplY2hvICIkVkVSIiA+ICIkVkVSRiIKcGtpbGwgLWYgJ2R1YWxrZXlfZmluYWwuc2gn',
  'IDI+L2Rldi9udWxsCnBraWxsIC1mICdkdWFsa2V5X3Rlc3Quc2gnIDI+L2Rldi9udWxsCnBraWxs',
  'IC05IC1mICdldnRlc3QgLS1ncmFiJyAyPi9kZXYvbnVsbApta2RpciAtcCAvdXNlcmRpc2svUGlj',
  'dHVyZXMgL2RhdGEva2V5bG9nCkxPRz0vZGF0YS9rZXlsb2cvbG9saV9kdWFsa2V5LmxvZwpGSUZP',
  'PS9kYXRhL2tleWxvZy9sb2xpLmZpZm8KREVTSz04MDgwMjIyNDM3NjY0NDUxCkhPTERGPS9kYXRh',
  'L2xvbGlfZGtfaG9sZApIPTAKUD0wCkM9MApIUD0wCkhSPTAKV1A9MApbIC1wICIkRklGTyIgXSB8',
  'fCBta2ZpZm8gIiRGSUZPIgo6ID4gIiRMT0ciCmVjaG8gJCQgPiAiJFBJREYiCkUxPQpFMj0KCiMg',
  'djIuMC41NO+8muaMiSBjYXBhYmlsaXR5IOaOoua1iyBIT01FL1BPV0VSIOaJgOWcqOeahCBldmVu',
  'dCDoioLngrkKIyDov5Tlm57ljLnphY0gZXZlbnQg6Lev5b6E77yM5om+5LiN5Yiw6L+U5Zue56m6',
  'CmZpbmRfZGV2X2J5X2tleSgpIHsKICBrZXk9IiQxIjsgbmFtZV9wYXQ9IiQyIgogIGZvciBldiBp',
  'biAvZGV2L2lucHV0L2V2ZW50KjsgZG8KICAgIGluZm89JCh0aW1lb3V0IDAuMiBldnRlc3QgIiRl',
  'diIgMj4vZGV2L251bGwgfCBoZWFkIC0xMikKICAgIGVjaG8gIiRpbmZvIiB8IGdyZXAgLXEgIiRu',
  'YW1lX3BhdCIgfHwgY29udGludWUKICAgIGVjaG8gIiRpbmZvIiB8IGdyZXAgLXEgIkV2ZW50IGNv',
  'ZGUgJGtleSAiIHx8IGNvbnRpbnVlCiAgICBlY2hvICIkZXYiOyByZXR1cm4gMAogIGRvbmUKICBy',
  'ZXR1cm4gMQp9CgpIREVWPSQoZmluZF9kZXZfYnlfa2V5IDEwMiAnZ3Bpby1rZXlzJykKUERFVj0k',
  'KGZpbmRfZGV2X2J5X2tleSAxMTYgJ3B3cmtleScpClsgLXogIiRIREVWIiBdICYmIEhERVY9JChm',
  'aW5kX2Rldl9ieV9rZXkgMTAyICdrZXlzJykKWyAteiAiJFBERVYiIF0gJiYgUERFVj0kKGZpbmRf',
  'ZGV2X2J5X2tleSAxMTYgJ3B3cmtleScpCmlmIFsgLXogIiRIREVWIiBdIHx8IFsgLXogIiRQREVW',
  'IiBdOyB0aGVuCiAgZWNobyAiJChkYXRlICslbSVkXyVIJU0lUykgbm8taG9tZS1vci1wb3dlci1k',
  'ZXYiID4+ICIkTE9HIgogIHJtIC1mICIkUElERiIgIiRWRVJGIgogIGV4aXQgMQpmaQplY2hvICIk',
  'KGRhdGUgKyVtJWRfJUglTSVTKSBob21lPSRIREVWIHBvd2VyPSRQREVWIiA+PiAiJExPRyIKCmNs',
  'ZWFudXAoKSB7CiAgWyAtbiAiJEUxIiBdICYmIGtpbGwgLTkgJEUxIDI+L2Rldi9udWxsCiAgWyAt',
  'biAiJEUyIiBdICYmIGtpbGwgLTkgJEUyIDI+L2Rldi9udWxsCiAgWyAiJFdQIiAhPSAwIF0gJiYg',
  'a2lsbCAtOSAkV1AgMj4vZGV2L251bGwKICBlY2hvIHVwID4gIiRIT0xERiIgMj4vZGV2L251bGwK',
  'ICBybSAtZiAiJFBJREYiCn0KdHJhcCBjbGVhbnVwIEVYSVQKZXZ0ZXN0IC0tZ3JhYiAiJEhERVYi',
  'ID4gIiRGSUZPIiAyPi9kZXYvbnVsbCAmCkUxPSQhCmV2dGVzdCAtLWdyYWIgIiRQREVWIiA+ICIk',
  'RklGTyIgMj4vZGV2L251bGwgJgpFMj0kIQp3aGlsZSByZWFkIGxpbmU7IGRvCiAgY2FzZSAkbGlu',
  'ZSBpbgogICAgKmNvZGUqMTAyKnZhbHVlKlsxMl0qKQogICAgICBpZiBbICRIID0gMCBdOyB0aGVu',
  'IEhQPSQoZGF0ZSArJXMlTiAyPi9kZXYvbnVsbCk7IFsgLXogIiRIUCIgXSAmJiBIUD0kKGRhdGUg',
  'KyVzKTAwMDAwMDAwMDsgSFI9MAogICAgICAgIGVjaG8gZG93biA+ICIkSE9MREYiCiAgICAgICAg',
  'KCBzbGVlcCAxLjIKICAgICAgICAgIGlmIFsgIiQoY2F0ICIkSE9MREYiIDI+L2Rldi9udWxsKSIg',
  'PSBkb3duIF07IHRoZW4KICAgICAgICAgICAgZWNobyBmaXJlZCA+ICIkSE9MREYiCiAgICAgICAg',
  'ICAgIGN1cmwgLXMgLW0gMiAiaHR0cDovLzEyNy4wLjAuMToxODA5MC9tdCIgPC9kZXYvbnVsbCA+',
  'PiAiJExPRyIgMj4mMSAmCiAgICAgICAgICBmaQogICAgICAgICkgPC9kZXYvbnVsbCA+L2Rldi9u',
  'dWxsIDI+JjEgJgogICAgICAgIFdQPSQhCiAgICAgIGZpCiAgICAgIEg9MSA7OwogICAgKmNvZGUq',
  'MTE2KnZhbHVlKjEqKSBQPTEgOzsKICAgICpjb2RlKjEwMip2YWx1ZSowKikKICAgICAgaWYgWyAk',
  'SCA9IDEgXTsgdGhlbgogICAgICAgIGlmIFsgIiRXUCIgIT0gMCBdOyB0aGVuIGtpbGwgLTkgIiRX',
  'UCIgMj4vZGV2L251bGw7IFdQPTA7IGZpCiAgICAgICAgSE9MRD0kKGNhdCAiJEhPTERGIiAyPi9k',
  'ZXYvbnVsbCkKICAgICAgICBlY2hvIHVwID4gIiRIT0xERiIKICAgICAgICBOT1c9JChkYXRlICsl',
  'cyVOIDI+L2Rldi9udWxsKTsgWyAteiAiJE5PVyIgXSAmJiBOT1c9JChkYXRlICslcykwMDAwMDAw',
  'MDAKICAgICAgICBpZiBbICIkSE9MRCIgPSBmaXJlZCBdIHx8IFsgJEhSID0gMSBdOyB0aGVuCiAg',
  'ICAgICAgICA6CiAgICAgICAgZWxpZiBbICRDID0gMCBdICYmIFsgJCgoTk9XIC0gSFApKSAtZ2Ug',
  'MTIwMDAwMDAwMCBdOyB0aGVuCiAgICAgICAgICBjdXJsIC1zIC1tIDIgImh0dHA6Ly8xMjcuMC4w',
  'LjE6MTgwOTAvbXQiIDwvZGV2L251bGwgPj4gIiRMT0ciIDI+JjEgJgogICAgICAgICAgSFI9MQog',
  'ICAgICAgIGVsaWYgWyAkQyA9IDAgXTsgdGhlbgogICAgICAgICAgbWluaWFwcF9jbGkgc3RhcnQg',
  'JERFU0sgPj4gIiRMT0ciIDI+JjEKICAgICAgICBmaQogICAgICBmaQogICAgICBIPTA7IFsgJFAg',
  'PSAwIF0gJiYgQz0wIDs7CiAgICAqY29kZSoxMTYqdmFsdWUqMCopCiAgICAgIFsgJEMgPSAwIF0g',
  'JiYgaGFsLXNjcmVlbiBzd2l0Y2ggPj4gIiRMT0ciIDI+JjEKICAgICAgUD0wOyBbICRIID0gMCBd',
  'ICYmIEM9MCA7OwogIGVzYWMKICBpZiBbICRIID0gMSBdICYmIFsgJFAgPSAxIF0gJiYgWyAkQyA9',
  'IDAgXTsgdGhlbgogICAgQz0xCiAgICBpZiBbICIkV1AiICE9IDAgXTsgdGhlbiBraWxsIC05ICIk',
  'V1AiIDI+L2Rldi9udWxsOyBXUD0wOyBmaQogICAgZWNobyB1cCA+ICIkSE9MREYiCiAgICAjIHYy',
  'LjAuNjHvvJrnm7jmnLrpobXliY3lj7Ag4oaSIOWGmeinpuWPkeaWh+S7tueUseebuOacuumhteiH',
  'quW3seaLjeeFp++8m+WQpuWImeWFqOWxgOaIquWbvgogICAgaWYgWyAiJChjYXQgL2RhdGEvbG9s',
  'aV9jYW1fZmcgMj4vZGV2L251bGwpIiA9IDEgXTsgdGhlbgogICAgICBlY2hvIDEgPiAvZGF0YS9s',
  'b2xpX2NhbV9zaG90CiAgICBlbHNlCiAgICAgIFNIT1Q9L3VzZXJkaXNrL1BpY3R1cmVzL3Nob3Rf',
  'JChkYXRlICslWSVtJWRfJUglTSVTKV8wMDEucG5nCiAgICAgIG1pbmlhcHBfY2xpIGNhcHR1cmUg',
  'IiRTSE9UIiA+PiAiJExPRyIgMj4mMQogICAgICBbIC1mICIkU0hPVCIgXSAmJiBjdXJsIC1zIC1t',
  'IDMgImh0dHA6Ly8xMjcuMC4wLjE6MTgwOTAvc2hvdD9wPSRTSE9UIiA8L2Rldi9udWxsID4+ICIk',
  'TE9HIiAyPiYxICYKICAgIGZpCiAgZmkKZG9uZSA8ICIkRklGTyIK'
].join('');

function _dualkeyExec(shell, cmd) {
  if (!shell || typeof shell.exec !== 'function') return '';
  try {
    var res = shell.exec(cmd);
    return String((res && typeof res === 'object' ? res.output : res) || '');
  } catch (e) { return ''; }
}

// 启动步骤标记（v2.0.18）：2026-10-10 真机出现过 onLaunch 里本函数整个静默未执行
// （脚本 mtime 停在上一次手动部署），cat /data/loli_dk_launch.log 一步定位死在哪步
function _dualkeyMark(shell, step) {
  _dualkeyExec(shell, 'echo $(date +%m%d_%H%M%S) ' + step + ' >> /data/loli_dk_launch.log');
}

// 写脚本并拉起守护（幂等，重复调用安全；设备 base64 通道与 assis 图片上传同款）
export function dualkeyStart(shell) {
  if (!shell || typeof shell.exec !== 'function') { _dualkeyMark(shell, 'no-shell'); return false; }
  _dualkeyMark(shell, 'begin');
  _dualkeyExec(shell, "echo '" + DUALKEY_SCRIPT_B64 + "' | base64 -d > " + DUALKEY_SH_PATH);
  _dualkeyMark(shell, 'written:' + _dualkeyExec(shell, 'wc -c < ' + DUALKEY_SH_PATH).trim());
  _dualkeyExec(shell, "setsid sh " + DUALKEY_SH_PATH + " >/dev/null 2>&1 &");
  _dualkeyMark(shell, 'launched');
  return true;
}

// 停守护并释放按键 grab（kill 主循环触发 trap 清理；evtest 双保险再扫一遍）
export function dualkeyStop(shell) {
  _dualkeyExec(shell, "if [ -f /data/loli_dualkey.pid ]; then kill $(cat /data/loli_dualkey.pid) 2>/dev/null; fi; pkill -9 -f 'evtest --grab' 2>/dev/null; true");
}
