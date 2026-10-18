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
  'LjAuNTQg5Y+M6K6+5aSH5YW85a6577ya5LiN5YaN5YaZ5q27IGV2ZW50IOWPt+KAlOKAlOaMiSBL',
  'RVlfSE9NRSgxMDIpL0tFWV9QT1dFUigxMTYpIGNhcGFiaWxpdHkgKwojIOiuvuWkh+WQjeiHquWK',
  'qOaOoua1i++8iHg3IGV2ZW50Mj1ncGlvLWtleXMg5pyJIDEwMu+8m3g3cCBldmVudDM9Z3Bpby1r',
  'ZXlzIOaciSAxMDLjgIFldmVudDI9bGVkX2NvbnRyb2wKIyDmmK/miavmj4/ljovmhJ/op6blpLTo',
  'oqvor68gZ3JhYiDoh7TmrbvvvJt4N3AgZXZlbnQ0PXNpdHJvbml4X3RzX3NwaSDkuZ/miqUgS0VZ',
  'X1BPV0VSIOS9huaOkumZpOmYsuatu+inpuaRuO+8ieOAggojIOaJvuS4jeWIsOWMuemFjeiuvuWk',
  'h+aXtumdmem7mOmAgOWHuu+8iOS4jeWHuuS6i++8ie+8jOaXpeW/l+iQvSAvZGF0YS9rZXlsb2cv',
  'bG9saV9kdWFsa2V5LmxvZ+OAggpWRVI9NTQKVkVSRj0vZGF0YS9sb2xpX2R1YWxrZXkudmVyClBJ',
  'REY9L2RhdGEvbG9saV9kdWFsa2V5LnBpZAppZiBbIC1mICIkUElERiIgXTsgdGhlbgogIE9QPSQo',
  'Y2F0ICIkUElERiIgMj4vZGV2L251bGwpCiAgaWYgWyAtbiAiJE9QIiBdICYmIGdyZXAgLXEgJ2xv',
  'bGlfZHVhbGtlW3ldJyAiL3Byb2MvJE9QL2NtZGxpbmUiIDI+L2Rldi9udWxsOyB0aGVuCiAgICBp',
  'ZiBbICIkKGNhdCAiJFZFUkYiIDI+L2Rldi9udWxsKSIgPSAiJFZFUiIgXTsgdGhlbiBleGl0IDA7',
  'IGZpCiAgICBraWxsIC05ICIkT1AiIDI+L2Rldi9udWxsCiAgICBzbGVlcCAwLjIKICBmaQogIHJt',
  'IC1mICIkUElERiIKZmkKZWNobyAiJFZFUiIgPiAiJFZFUkYiCnBraWxsIC1mICdkdWFsa2V5X2Zp',
  'bmFsLnNoJyAyPi9kZXYvbnVsbApwa2lsbCAtZiAnZHVhbGtleV90ZXN0LnNoJyAyPi9kZXYvbnVs',
  'bApwa2lsbCAtOSAtZiAnZXZ0ZXN0IC0tZ3JhYicgMj4vZGV2L251bGwKbWtkaXIgLXAgL3VzZXJk',
  'aXNrL1BpY3R1cmVzIC9kYXRhL2tleWxvZwpMT0c9L2RhdGEva2V5bG9nL2xvbGlfZHVhbGtleS5s',
  'b2cKRklGTz0vZGF0YS9rZXlsb2cvbG9saS5maWZvCkRFU0s9ODA4MDIyMjQzNzY2NDQ1MQpIT0xE',
  'Rj0vZGF0YS9sb2xpX2RrX2hvbGQKSD0wClA9MApDPTAKSFA9MApIUj0wCldQPTAKWyAtcCAiJEZJ',
  'Rk8iIF0gfHwgbWtmaWZvICIkRklGTyIKOiA+ICIkTE9HIgplY2hvICQkID4gIiRQSURGIgpFMT0K',
  'RTI9CgojIHYyLjAuNTTvvJrmjIkgY2FwYWJpbGl0eSDmjqLmtYsgSE9NRS9QT1dFUiDmiYDlnKjn',
  'moQgZXZlbnQg6IqC54K5CiMg6L+U5Zue5Yy56YWNIGV2ZW50IOi3r+W+hO+8jOaJvuS4jeWIsOi/',
  'lOWbnuepugpmaW5kX2Rldl9ieV9rZXkoKSB7CiAga2V5PSIkMSI7IG5hbWVfcGF0PSIkMiIKICBm',
  'b3IgZXYgaW4gL2Rldi9pbnB1dC9ldmVudCo7IGRvCiAgICBpbmZvPSQodGltZW91dCAwLjIgZXZ0',
  'ZXN0ICIkZXYiIDI+L2Rldi9udWxsIHwgaGVhZCAtMTIpCiAgICBlY2hvICIkaW5mbyIgfCBncmVw',
  'IC1xICIkbmFtZV9wYXQiIHx8IGNvbnRpbnVlCiAgICBlY2hvICIkaW5mbyIgfCBncmVwIC1xICJF',
  'dmVudCBjb2RlICRrZXkgIiB8fCBjb250aW51ZQogICAgZWNobyAiJGV2IjsgcmV0dXJuIDAKICBk',
  'b25lCiAgcmV0dXJuIDEKfQoKSERFVj0kKGZpbmRfZGV2X2J5X2tleSAxMDIgJ2dwaW8ta2V5cycp',
  'ClBERVY9JChmaW5kX2Rldl9ieV9rZXkgMTE2ICdwd3JrZXknKQpbIC16ICIkSERFViIgXSAmJiBI',
  'REVWPSQoZmluZF9kZXZfYnlfa2V5IDEwMiAna2V5cycpClsgLXogIiRQREVWIiBdICYmIFBERVY9',
  'JChmaW5kX2Rldl9ieV9rZXkgMTE2ICdwd3JrZXknKQppZiBbIC16ICIkSERFViIgXSB8fCBbIC16',
  'ICIkUERFViIgXTsgdGhlbgogIGVjaG8gIiQoZGF0ZSArJW0lZF8lSCVNJVMpIG5vLWhvbWUtb3It',
  'cG93ZXItZGV2IiA+PiAiJExPRyIKICBybSAtZiAiJFBJREYiICIkVkVSRiIKICBleGl0IDEKZmkK',
  'ZWNobyAiJChkYXRlICslbSVkXyVIJU0lUykgaG9tZT0kSERFViBwb3dlcj0kUERFViIgPj4gIiRM',
  'T0ciCgpjbGVhbnVwKCkgewogIFsgLW4gIiRFMSIgXSAmJiBraWxsIC05ICRFMSAyPi9kZXYvbnVs',
  'bAogIFsgLW4gIiRFMiIgXSAmJiBraWxsIC05ICRFMiAyPi9kZXYvbnVsbAogIFsgIiRXUCIgIT0g',
  'MCBdICYmIGtpbGwgLTkgJFdQIDI+L2Rldi9udWxsCiAgZWNobyB1cCA+ICIkSE9MREYiIDI+L2Rl',
  'di9udWxsCiAgcm0gLWYgIiRQSURGIgp9CnRyYXAgY2xlYW51cCBFWElUCmV2dGVzdCAtLWdyYWIg',
  'IiRIREVWIiA+ICIkRklGTyIgMj4vZGV2L251bGwgJgpFMT0kIQpldnRlc3QgLS1ncmFiICIkUERF',
  'ViIgPiAiJEZJRk8iIDI+L2Rldi9udWxsICYKRTI9JCEKd2hpbGUgcmVhZCBsaW5lOyBkbwogIGNh',
  'c2UgJGxpbmUgaW4KICAgICpjb2RlKjEwMip2YWx1ZSpbMTJdKikKICAgICAgaWYgWyAkSCA9IDAg',
  'XTsgdGhlbiBIUD0kKGRhdGUgKyVzJU4gMj4vZGV2L251bGwpOyBbIC16ICIkSFAiIF0gJiYgSFA9',
  'JChkYXRlICslcykwMDAwMDAwMDA7IEhSPTAKICAgICAgICBlY2hvIGRvd24gPiAiJEhPTERGIgog',
  'ICAgICAgICggc2xlZXAgMS4yCiAgICAgICAgICBpZiBbICIkKGNhdCAiJEhPTERGIiAyPi9kZXYv',
  'bnVsbCkiID0gZG93biBdOyB0aGVuCiAgICAgICAgICAgIGVjaG8gZmlyZWQgPiAiJEhPTERGIgog',
  'ICAgICAgICAgICBjdXJsIC1zIC1tIDIgImh0dHA6Ly8xMjcuMC4wLjE6MTgwOTAvbXQiIDwvZGV2',
  'L251bGwgPj4gIiRMT0ciIDI+JjEgJgogICAgICAgICAgZmkKICAgICAgICApIDwvZGV2L251bGwg',
  'Pi9kZXYvbnVsbCAyPiYxICYKICAgICAgICBXUD0kIQogICAgICBmaQogICAgICBIPTEgOzsKICAg',
  'ICpjb2RlKjExNip2YWx1ZSoxKikgUD0xIDs7CiAgICAqY29kZSoxMDIqdmFsdWUqMCopCiAgICAg',
  'IGlmIFsgJEggPSAxIF07IHRoZW4KICAgICAgICBpZiBbICIkV1AiICE9IDAgXTsgdGhlbiBraWxs',
  'IC05ICIkV1AiIDI+L2Rldi9udWxsOyBXUD0wOyBmaQogICAgICAgIEhPTEQ9JChjYXQgIiRIT0xE',
  'RiIgMj4vZGV2L251bGwpCiAgICAgICAgZWNobyB1cCA+ICIkSE9MREYiCiAgICAgICAgTk9XPSQo',
  'ZGF0ZSArJXMlTiAyPi9kZXYvbnVsbCk7IFsgLXogIiROT1ciIF0gJiYgTk9XPSQoZGF0ZSArJXMp',
  'MDAwMDAwMDAwCiAgICAgICAgaWYgWyAiJEhPTEQiID0gZmlyZWQgXSB8fCBbICRIUiA9IDEgXTsg',
  'dGhlbgogICAgICAgICAgOgogICAgICAgIGVsaWYgWyAkQyA9IDAgXSAmJiBbICQoKE5PVyAtIEhQ',
  'KSkgLWdlIDEyMDAwMDAwMDAgXTsgdGhlbgogICAgICAgICAgY3VybCAtcyAtbSAyICJodHRwOi8v',
  'MTI3LjAuMC4xOjE4MDkwL210IiA8L2Rldi9udWxsID4+ICIkTE9HIiAyPiYxICYKICAgICAgICAg',
  'IEhSPTEKICAgICAgICBlbGlmIFsgJEMgPSAwIF07IHRoZW4KICAgICAgICAgIG1pbmlhcHBfY2xp',
  'IHN0YXJ0ICRERVNLID4+ICIkTE9HIiAyPiYxCiAgICAgICAgZmkKICAgICAgZmkKICAgICAgSD0w',
  'OyBbICRQID0gMCBdICYmIEM9MCA7OwogICAgKmNvZGUqMTE2KnZhbHVlKjAqKQogICAgICBbICRD',
  'ID0gMCBdICYmIGhhbC1zY3JlZW4gc3dpdGNoID4+ICIkTE9HIiAyPiYxCiAgICAgIFA9MDsgWyAk',
  'SCA9IDAgXSAmJiBDPTAgOzsKICBlc2FjCiAgaWYgWyAkSCA9IDEgXSAmJiBbICRQID0gMSBdICYm',
  'IFsgJEMgPSAwIF07IHRoZW4KICAgIEM9MQogICAgaWYgWyAiJFdQIiAhPSAwIF07IHRoZW4ga2ls',
  'bCAtOSAiJFdQIiAyPi9kZXYvbnVsbDsgV1A9MDsgZmkKICAgIGVjaG8gdXAgPiAiJEhPTERGIgog',
  'ICAgU0hPVD0vdXNlcmRpc2svUGljdHVyZXMvc2hvdF8kKGRhdGUgKyVZJW0lZF8lSCVNJVMpXzAw',
  'MS5wbmcKICAgIG1pbmlhcHBfY2xpIGNhcHR1cmUgIiRTSE9UIiA+PiAiJExPRyIgMj4mMQogICAg',
  'WyAtZiAiJFNIT1QiIF0gJiYgY3VybCAtcyAtbSAzICJodHRwOi8vMTI3LjAuMC4xOjE4MDkwL3No',
  'b3Q/cD0kU0hPVCIgPC9kZXYvbnVsbCA+PiAiJExPRyIgMj4mMSAmCiAgZmkKZG9uZSA8ICIkRklG',
  'TyIK',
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
