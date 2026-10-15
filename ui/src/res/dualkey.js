// 双键截屏守护（v2.0.18）：HOME+电源键同按截屏，图存图库，桌面灵动岛弹图。
// 设备侧 sh 脚本源码在 docs/dualkey_loli.sh（改脚本须重新生成下面的 base64 并同步存档）。
// 脚本本体由 dualkeyStart 写到 /data/loli_dualkey.sh 再 setsid 拉起（脱离应用进程，
// 应用退出后按键照常工作）；截图直落 /userdisk/Pictures/shot_MMDD_HHMMSS.png 后
// curl 127.0.0.1:18090/shot 即时上报应用弹层（同键盘 /kb 通道），desktop.vue 的
// 2s 文件名轮询保留兜底，两通道按 _dualkeyLastShot 去重。
// 幂等：脚本自带 pidfile 判活 + 启动前清独立版旧脚本与失联 evtest grab。
var DUALKEY_SH_PATH = '/data/loli_dualkey.sh';
var DUALKEY_SCRIPT_B64 = [
  'IyEvYmluL3NoCiMgTG9saUFQUCDlj4zplK7miKrlsY/lrojmiqTvvIh2Mi4wLjQ177yJCiMg6YC76L6R5rqQ6I',
  'eq6K6+5aSH5a6e5rWL5a6a5qGI55qEIC9kYXRhL2R1YWxrZXlfZmluYWwuc2jvvIjmlofmoaMgL2RhdGEvZHVh',
  'bGtleV9zY3JlZW5zaG90Lm1k77yJ77yaCiMgICBldnRlc3QgLS1ncmFiIOeLrOWNoCBIT01FKC9kZXYvaW5wdX',
  'QvZXZlbnQyLCBjb2RlIDEwMikg5LiOIFBPV0VSKC9kZXYvaW5wdXQvZXZlbnQwLCBjb2RlIDExNinvvIwKIyAg',
  'IEgvUC9DIOeKtuaAgeacuuivhuWIq+WPjOmUruWQjOaMie+8m+WNlemUrui/mOWOn+i1sOezu+e7n+WRveS7pO',
  '+8mgojICAgSE9NRSAtPiBtaW5pYXBwX2NsaSBzdGFydCDmoYzpnaLlupTnlKggLyBQT1dFUiAtPiBoYWwtc2Ny',
  'ZWVuIHN3aXRjaCDmga/kuq7lsY/liIfmjaLjgIIKIyB2Mi4wLjQ1IOaWsOWinumVv+aMiSBIT01F77yIPj0xLj',
  'JzIOadvuW8gO+8jOmUruWBtuWPkSAyIOmUruS5n+iuoe+8ie+8mmN1cmwgMTgwOTAgL210IOmAmuefpeahjOmd',
  'oumhtQojIOS6rueugOaYk+WkmuS7u+WKoemhte+8iExvbGlNZWRpYSDlnKjmkq3ihpJuYXZUbyDlm54gbWVkaW',
  'Eg5L+d5Lya6K+d77yb5ZCm5YiZ5ZueIExvbGlBUFAg5bey6am755WZ5qGM6Z2i77yJ77yMCiMg6ZW/5oyJ5LiN',
  '6Kem5Y+R55+t5oyJIEhPTUUg55qE5Y6f5ZywIHN0YXJ077yI6Ziy5YiH6LWw5YaN6KKr5ouJ5Zue5p2l77yJ44',
  'CCCiMg5oiq5Zu+55u06JC95Zu+5bqTIC91c2VyZGlzay9QaWN0dXJlcy9zaG90X1lZWVlNTUREX0hITU1TU18w',
  'MDEucG5n77yI5paH5Lu25ZCN5Y2z5pe26Ze05oiz77yJ77yb6JC95Zyw5ZCOCiMgY3VybCAxMjcuMC4wLjE6MT',
  'gwOTAvc2hvdCDljbPml7bpgJrnn6XlupTnlKjlvLnngbXliqjlspvvvIjmoYzpnaLpobXlj6bmnIkgMnMg5oyJ',
  '5ZCN6L2u6K+i5YWc5bqV77yJ44CCCiMg55SxIGFwcC5qcyBvbkxhdW5jaCDnu48gcmVzL2R1YWxrZXkuanMg5Y',
  'aZ5YWlIC9kYXRhL2xvbGlfZHVhbGtleS5zaCDlubYgc2V0c2lkIOaLiei1t++8mwojIOacrOaWh+S7tuaYr+a6',
  'kOeggeWtmOaho+KAlOKAlOaUueiEmuacrOivt+WQjOatpemHjeaWsOeUn+aIkCBkdWFsa2V5LmpzIOmHjOeahC',
  'BiYXNlNjQg5bi46YeP44CCClBJREY9L2RhdGEvbG9saV9kdWFsa2V5LnBpZAppZiBbIC1mICIkUElERiIgXTsg',
  'dGhlbgogIE9QPSQoY2F0ICIkUElERiIgMj4vZGV2L251bGwpCiAgaWYgWyAtbiAiJE9QIiBdICYmIGdyZXAgLX',
  'EgJ2xvbGlfZHVhbGtlW3ldJyAiL3Byb2MvJE9QL2NtZGxpbmUiIDI+L2Rldi9udWxsOyB0aGVuIGV4aXQgMDsg',
  'ZmkKICBybSAtZiAiJFBJREYiCmZpCiMg5riF5pen77ya54us56uL54mI5Y+M6ZSu6ISa5pys5LiA5peP5LiO5a',
  'Sx6IGU55qEIGdyYWIgZXZ0ZXN077yI5a2k5YS/IGV2dGVzdCDkvJrorqnljZXplK7ov5jljp/lpLHmlYjvvIkK',
  'cGtpbGwgLWYgJ2R1YWxrZXlfZmluYWwuc2gnIDI+L2Rldi9udWxsCnBraWxsIC1mICdkdWFsa2V5X3Rlc3Quc2',
  'gnIDI+L2Rldi9udWxsCnBraWxsIC05IC1mICdldnRlc3QgLS1ncmFiJyAyPi9kZXYvbnVsbApta2RpciAtcCAv',
  'dXNlcmRpc2svUGljdHVyZXMgL2RhdGEva2V5bG9nCkxPRz0vZGF0YS9rZXlsb2cvbG9saV9kdWFsa2V5LmxvZw',
  'pGSUZPPS9kYXRhL2tleWxvZy9sb2xpLmZpZm8KREVTSz04MDgwMjIyNDM3NjY0NDUxCkg9MApQPTAKQz0wCkhQ',
  'PTAKSFI9MApbIC1wICIkRklGTyIgXSB8fCBta2ZpZm8gIiRGSUZPIgo6ID4gIiRMT0ciCmVjaG8gJCQgPiAiJF',
  'BJREYiCkUxPQpFMj0KY2xlYW51cCgpIHsKICBbIC1uICIkRTEiIF0gJiYga2lsbCAtOSAkRTEgMj4vZGV2L251',
  'bGwKICBbIC1uICIkRTIiIF0gJiYga2lsbCAtOSAkRTIgMj4vZGV2L251bGwKICBybSAtZiAiJFBJREYiCn0KdH',
  'JhcCBjbGVhbnVwIEVYSVQKZXZ0ZXN0IC0tZ3JhYiAvZGV2L2lucHV0L2V2ZW50MiA+ICIkRklGTyIgMj4vZGV2',
  'L251bGwgJgpFMT0kIQpldnRlc3QgLS1ncmFiIC9kZXYvaW5wdXQvZXZlbnQwID4gIiRGSUZPIiAyPi9kZXYvbn',
  'VsbCAmCkUyPSQhCndoaWxlIHJlYWQgbGluZTsgZG8KICBjYXNlICRsaW5lIGluCiAgICAqY29kZSoxMDIqdmFs',
  'dWUqWzEyXSopCiAgICAgICMgSE9NRSDmjInkuIvvvIh2YWx1ZSAxPXByZXNzLCAyPWF1dG9yZXBlYXQg5Z2H6Y',
  'eN6ZSa6ZW/5oyJ6LW354K577yJCiAgICAgIGlmIFsgJEggPSAwIF07IHRoZW4gSFA9JChkYXRlICslcyVOIDI+',
  'L2Rldi9udWxsKTsgWyAteiAiJEhQIiBdICYmIEhQPSQoZGF0ZSArJXMpMDAwMDAwMDAwOyBIUj0wOyBmaQogIC',
  'AgICBIPTEgOzsKICAgICpjb2RlKjExNip2YWx1ZSoxKikgUD0xIDs7CiAgICAqY29kZSoxMDIqdmFsdWUqMCop',
  'CiAgICAgIGlmIFsgJEggPSAxIF07IHRoZW4KICAgICAgICBOT1c9JChkYXRlICslcyVOIDI+L2Rldi9udWxsKT',
  'sgWyAteiAiJE5PVyIgXSAmJiBOT1c9JChkYXRlICslcykwMDAwMDAwMDAKICAgICAgICBpZiBbICRIUiA9IDAg',
  'XSAmJiBbICRDID0gMCBdICYmIFsgJCgoTk9XIC0gSFApKSAtZ2UgMTIwMDAwMDAwMCBdOyB0aGVuCiAgICAgIC',
  'AgICAjIOmVv+aMiSBIT01F77ya6YCa55+l5qGM6Z2i6aG15Lqu5aSa5Lu75Yqh77yI5ZCO5Y+w6Z2Z6buY77yM',
  '5LiN5aC15oyJ6ZSu5b6q546v77yJCiAgICAgICAgICBjdXJsIC1zIC1tIDIgImh0dHA6Ly8xMjcuMC4wLjE6MT',
  'gwOTAvbXQiIDwvZGV2L251bGwgPj4gIiRMT0ciIDI+JjEgJgogICAgICAgICAgSFI9MQogICAgICAgIGVsaWYg',
  'WyAkSFIgPSAwIF0gJiYgWyAkQyA9IDAgXTsgdGhlbgogICAgICAgICAgbWluaWFwcF9jbGkgc3RhcnQgJERFU0',
  'sgPj4gIiRMT0ciIDI+JjEKICAgICAgICBmaQogICAgICBmaQogICAgICBIPTA7IFsgJFAgPSAwIF0gJiYgQz0w',
  'IDs7CiAgICAqY29kZSoxMTYqdmFsdWUqMCopCiAgICAgIFsgJEMgPSAwIF0gJiYgaGFsLXNjcmVlbiBzd2l0Y2',
  'ggPj4gIiRMT0ciIDI+JjEKICAgICAgUD0wOyBbICRIID0gMCBdICYmIEM9MCA7OwogIGVzYWMKICBpZiBbICRI',
  'ID0gMSBdICYmIFsgJFAgPSAxIF0gJiYgWyAkQyA9IDAgXTsgdGhlbgogICAgQz0xCiAgICAjIOaWh+S7tuWQje',
  'W4puWujOaVtOW5tOaciOaXpe+8iHNob3RfWVlZWU1NRERfSEhNTVNTXzAwMS5wbmfvvInvvJrljLnphY3lm77l',
  'upPpobXnmoTml7bpl7TmiLPmraPliJkKICAgICMgXGR7OH1fXGR7Nn1fXGR7M33vvIzmlrDmiKrlm77mjpLlm7',
  '7lupPmnIDliY3vvIjml6cgTU1ERCDmoLzlvI/kuI3ljLnphY3kvJrooqvljovliLDliJfooajmnKvlsL7nnIvk',
  'uI3op4HvvIkKICAgIFNIT1Q9L3VzZXJkaXNrL1BpY3R1cmVzL3Nob3RfJChkYXRlICslWSVtJWRfJUglTSVTKV',
  '8wMDEucG5nCiAgICBtaW5pYXBwX2NsaSBjYXB0dXJlICIkU0hPVCIgPj4gIiRMT0ciIDI+JjEKICAgICMgdjIu',
  'MC4xOO+8muiQveWcsOWNsyBIVFRQIOS4iuaKpeW6lOeUqO+8iDE4MDkwIC9zaG9077yM5ZCM6ZSu55uYIC9rYi',
  'DpgJrpgZPvvInvvIzlpLHotKXpnZnpu5jvvJsKICAgICMg5qGM6Z2i6aG1IDJzIOaWh+S7tui9ruivouS/neeV',
  'meWFnOW6leOAgjwvZGV2L251bGwg6Ziy5Y2gIEZJRk8g6K+756uv77yMJiDlkI7lj7DpmLIgY3VybCDmjILotb',
  'floLXmjInplK4KICAgIFsgLWYgIiRTSE9UIiBdICYmIGN1cmwgLXMgLW0gMyAiaHR0cDovLzEyNy4wLjAuMTox',
  'ODA5MC9zaG90P3A9JFNIT1QiIDwvZGV2L251bGwgPj4gIiRMT0ciIDI+JjEgJgogIGZpCmRvbmUgPCAiJEZJRk',
  '8iCg=='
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
