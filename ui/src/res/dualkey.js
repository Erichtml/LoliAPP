// 双键截屏守护（v2.0.18）：HOME+电源键同按截屏，图存图库，桌面灵动岛弹图。
// 设备侧 sh 脚本源码在 docs/dualkey_loli.sh（改脚本须重新生成下面的 base64 并同步存档）。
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
  'IyEvYmluL3NoCiMgTG9saUFQUCDlj4zplK7miKrlsY/lrojmiqTvvIh2Mi4wLjQ377yJCiMg6YC7',
  '6L6R5rqQ6Ieq6K6+5aSH5a6e5rWL5a6a5qGI55qEIC9kYXRhL2R1YWxrZXlfZmluYWwuc2jvvIjm',
  'lofmoaMgL2RhdGEvZHVhbGtleV9zY3JlZW5zaG90Lm1k77yJ77yaCiMgICBldnRlc3QgLS1ncmFi',
  'IOeLrOWNoCBIT01FKC9kZXYvaW5wdXQvZXZlbnQyLCBjb2RlIDEwMikg5LiOIFBPV0VSKC9kZXYv',
  'aW5wdXQvZXZlbnQwLCBjb2RlIDExNinvvIwKIyAgIEgvUC9DIOeKtuaAgeacuuivhuWIq+WPjOmU',
  'ruWQjOaMie+8m+WNlemUrui/mOWOn+i1sOezu+e7n+WRveS7pO+8mgojICAgSE9NRSAtPiBtaW5p',
  'YXBwX2NsaSBzdGFydCDmoYzpnaLlupTnlKggLyBQT1dFUiAtPiBoYWwtc2NyZWVuIHN3aXRjaCDm',
  'ga/kuq7lsY/liIfmjaLjgIIKIyB2Mi4wLjQ1IOaWsOWinumVv+aMiSBIT01F77yaY3VybCAxODA5',
  'MCAvbXQg6YCa55+l5qGM6Z2i6aG15Lqu566A5piT5aSa5Lu75Yqh6aG177yITG9saU1lZGlhIOWc',
  'qOaSreKGkgojIG5hdlRvIOWbniBtZWRpYSDkv53kvJror53vvJvlkKbliJnlm54gTG9saUFQUCDl',
  't7LpqbvnlZnmoYzpnaLvvInvvIzplb/mjInkuI3op6blj5Hnn63mjIkgSE9NRSDnmoTljp/lnLAK',
  'IyBzdGFydO+8iOmYsuWIh+i1sOWGjeiiq+aLieWbnuadpe+8ieOAggojIHYyLjAuNDcg5Lik5pS5',
  '77ya4pGg6ZW/5oyJIDEuMnMg5Yiw54K556uL5Y2z5Lqu77yI5oyJ5LiL5Y2z6LW355yL6Zeo54uX',
  '77yM5LiN5YaN562J5p2+5byA77yb5o+Q5YmN5p2+5byA5p2ACiMg55yL6Zeo54uX6LWw55+t5oyJ',
  '77yM5Y+M6ZSu5ZCM5oyJ5Y+W5raI55yL6Zeo54uX5L+d5oiq5bGP77yJ77yb4pGh54mI5pys6Zeo',
  '5Y2r4oCU4oCU5pen6YC76L6R5Y+q6K6k6Lev5b6E77yM6ISa5pysCiMg5pu05paw5ZCO6ICB5a6I',
  '5oqk5LiA55u05Y2g5Z2R5paw6KGM5Li65rC45LiN55Sf5pWI77yM546w5oyJIC9kYXRhL2xvbGlf',
  'ZHVhbGtleS52ZXIg54mI5pys5Y+36aG25o6J5pen54mI44CCCiMg5oiq5Zu+55u06JC95Zu+5bqT',
  'IC91c2VyZGlzay9QaWN0dXJlcy9zaG90X1lZWVlNTUREX0hITU1TU18wMDEucG5n77yI5paH5Lu2',
  '5ZCN5Y2z5pe26Ze05oiz77yJ77yb6JC95Zyw5ZCOCiMgY3VybCAxMjcuMC4wLjE6MTgwOTAvc2hv',
  'dCDljbPml7bpgJrnn6XlupTnlKjlvLnngbXliqjlspvvvIjmoYzpnaLpobXlj6bmnIkgMnMg5oyJ',
  '5ZCN6L2u6K+i5YWc5bqV77yJ44CCCiMg55SxIGFwcC5qcyBvbkxhdW5jaCDnu48gcmVzL2R1YWxr',
  'ZXkuanMg5YaZ5YWlIC9kYXRhL2xvbGlfZHVhbGtleS5zaCDlubYgc2V0c2lkIOaLiei1t++8mwoj',
  'IOacrOaWh+S7tuaYr+a6kOeggeWtmOaho+KAlOKAlOaUueiEmuacrOivt+WQjOatpemHjeaWsOeU',
  'n+aIkCBkdWFsa2V5LmpzIOmHjOeahCBiYXNlNjQg5bi46YeP44CCClZFUj00NwpWRVJGPS9kYXRh',
  'L2xvbGlfZHVhbGtleS52ZXIKUElERj0vZGF0YS9sb2xpX2R1YWxrZXkucGlkCmlmIFsgLWYgIiRQ',
  'SURGIiBdOyB0aGVuCiAgT1A9JChjYXQgIiRQSURGIiAyPi9kZXYvbnVsbCkKICBpZiBbIC1uICIk',
  'T1AiIF0gJiYgZ3JlcCAtcSAnbG9saV9kdWFsa2VbeV0nICIvcHJvYy8kT1AvY21kbGluZSIgMj4v',
  'ZGV2L251bGw7IHRoZW4KICAgIGlmIFsgIiQoY2F0ICIkVkVSRiIgMj4vZGV2L251bGwpIiA9ICIk',
  'VkVSIiBdOyB0aGVuIGV4aXQgMDsgZmkKICAgIGtpbGwgLTkgIiRPUCIgMj4vZGV2L251bGwKICAg',
  'IHNsZWVwIDAuMgogIGZpCiAgcm0gLWYgIiRQSURGIgpmaQplY2hvICIkVkVSIiA+ICIkVkVSRiIK',
  'IyDmuIXml6fvvJrni6znq4vniYjlj4zplK7ohJrmnKzkuIDml4/kuI7lpLHogZTnmoQgZ3JhYiBl',
  'dnRlc3TvvIjlraTlhL8gZXZ0ZXN0IOS8muiuqeWNlemUrui/mOWOn+WkseaViO+8iQpwa2lsbCAt',
  'ZiAnZHVhbGtleV9maW5hbC5zaCcgMj4vZGV2L251bGwKcGtpbGwgLWYgJ2R1YWxrZXlfdGVzdC5z',
  'aCcgMj4vZGV2L251bGwKcGtpbGwgLTkgLWYgJ2V2dGVzdCAtLWdyYWInIDI+L2Rldi9udWxsCm1r',
  'ZGlyIC1wIC91c2VyZGlzay9QaWN0dXJlcyAvZGF0YS9rZXlsb2cKTE9HPS9kYXRhL2tleWxvZy9s',
  'b2xpX2R1YWxrZXkubG9nCkZJRk89L2RhdGEva2V5bG9nL2xvbGkuZmlmbwpERVNLPTgwODAyMjI0',
  'Mzc2NjQ0NTEKSE9MREY9L2RhdGEvbG9saV9ka19ob2xkCkg9MApQPTAKQz0wCkhQPTAKSFI9MApX',
  'UD0wClsgLXAgIiRGSUZPIiBdIHx8IG1rZmlmbyAiJEZJRk8iCjogPiAiJExPRyIKZWNobyAkJCA+',
  'ICIkUElERiIKRTE9CkUyPQpjbGVhbnVwKCkgewogIFsgLW4gIiRFMSIgXSAmJiBraWxsIC05ICRF',
  'MSAyPi9kZXYvbnVsbAogIFsgLW4gIiRFMiIgXSAmJiBraWxsIC05ICRFMiAyPi9kZXYvbnVsbAog',
  'ICMg5a6I5oqk6YCA5Zy65Yir55WZ5oKs56m655yL6Zeo54uX5YaN6KGl5LiA5Y+RIC9tdAogIFsg',
  'IiRXUCIgIT0gMCBdICYmIGtpbGwgLTkgJFdQIDI+L2Rldi9udWxsCiAgZWNobyB1cCA+ICIkSE9M',
  'REYiIDI+L2Rldi9udWxsCiAgcm0gLWYgIiRQSURGIgp9CnRyYXAgY2xlYW51cCBFWElUCmV2dGVz',
  'dCAtLWdyYWIgL2Rldi9pbnB1dC9ldmVudDIgPiAiJEZJRk8iIDI+L2Rldi9udWxsICYKRTE9JCEK',
  'ZXZ0ZXN0IC0tZ3JhYiAvZGV2L2lucHV0L2V2ZW50MCA+ICIkRklGTyIgMj4vZGV2L251bGwgJgpF',
  'Mj0kIQp3aGlsZSByZWFkIGxpbmU7IGRvCiAgY2FzZSAkbGluZSBpbgogICAgKmNvZGUqMTAyKnZh',
  'bHVlKlsxMl0qKQogICAgICAjIEhPTUUg5oyJ5LiL77yIdmFsdWUgMT1wcmVzcywgMj1hdXRvcmVw',
  'ZWF0IOWdh+mHjemUmumVv+aMiei1t+eCue+8iQogICAgICBpZiBbICRIID0gMCBdOyB0aGVuIEhQ',
  'PSQoZGF0ZSArJXMlTiAyPi9kZXYvbnVsbCk7IFsgLXogIiRIUCIgXSAmJiBIUD0kKGRhdGUgKyVz',
  'KTAwMDAwMDAwMDsgSFI9MAogICAgICAgICMgdjIuMC40N++8muaMieS4i+WNs+i1tyAxLjJzIOec',
  'i+mXqOeLl+KAlOKAlOaMieS9j+WIsOeCueebtOaOpeS6ruWkmuS7u+WKoe+8jOS4jeWGjeetiead',
  'vuW8gOOAggogICAgICAgICMg54q25oCB5paH5Lu25piv55yL6Zeo54uX5LiO5Li75b6q546v55qE',
  '5o+h5omL5L+h6YGT77yI5a2Q6L+b56iL5pS55LiN5LqG54i2IHNoZWxsIOWPmOmHj++8ie+8mgog',
  'ICAgICAgICMgZG93bj3mjInkvY/kuK0gLyBmaXJlZD3lt7Lkuq7ov4cgLyB1cD3lt7Lmnb7lvIDj',
  'gILmj5DliY3mnb7lvIDnlLHkuLvlvqrnjq/mnYDmjonnnIvpl6jni5fjgIIKICAgICAgICBlY2hv',
  'IGRvd24gPiAiJEhPTERGIgogICAgICAgICggc2xlZXAgMS4yCiAgICAgICAgICBpZiBbICIkKGNh',
  'dCAiJEhPTERGIiAyPi9kZXYvbnVsbCkiID0gZG93biBdOyB0aGVuCiAgICAgICAgICAgIGVjaG8g',
  'ZmlyZWQgPiAiJEhPTERGIgogICAgICAgICAgICBjdXJsIC1zIC1tIDIgImh0dHA6Ly8xMjcuMC4w',
  'LjE6MTgwOTAvbXQiIDwvZGV2L251bGwgPj4gIiRMT0ciIDI+JjEgJgogICAgICAgICAgZmkKICAg',
  'ICAgICApIDwvZGV2L251bGwgPi9kZXYvbnVsbCAyPiYxICYKICAgICAgICBXUD0kIQogICAgICBm',
  'aQogICAgICBIPTEgOzsKICAgICpjb2RlKjExNip2YWx1ZSoxKikgUD0xIDs7CiAgICAqY29kZSox',
  'MDIqdmFsdWUqMCopCiAgICAgIGlmIFsgJEggPSAxIF07IHRoZW4KICAgICAgICAjIOaUtueci+mX',
  'qOeLl++8mui/mOWcqOi3keWwseadgOaOie+8iOedoea7oSAxLjJzIOWJjeadvuW8gD3nn63mjInv',
  'vIkKICAgICAgICBpZiBbICIkV1AiICE9IDAgXTsgdGhlbiBraWxsIC05ICIkV1AiIDI+L2Rldi9u',
  'dWxsOyBXUD0wOyBmaQogICAgICAgIEhPTEQ9JChjYXQgIiRIT0xERiIgMj4vZGV2L251bGwpCiAg',
  'ICAgICAgZWNobyB1cCA+ICIkSE9MREYiCiAgICAgICAgTk9XPSQoZGF0ZSArJXMlTiAyPi9kZXYv',
  'bnVsbCk7IFsgLXogIiROT1ciIF0gJiYgTk9XPSQoZGF0ZSArJXMpMDAwMDAwMDAwCiAgICAgICAg',
  'aWYgWyAiJEhPTEQiID0gZmlyZWQgXSB8fCBbICRIUiA9IDEgXTsgdGhlbgogICAgICAgICAgIyDn',
  'nIvpl6jni5flt7Lkuq7ov4flpJrku7vliqHvvJrku4DkuYjpg73kuI3lgZrvvIjkuZ/kuI3otbDn',
  'n63mjIkgc3RhcnTvvIkKICAgICAgICAgIDoKICAgICAgICBlbGlmIFsgJEMgPSAwIF0gJiYgWyAk',
  'KChOT1cgLSBIUCkpIC1nZSAxMjAwMDAwMDAwIF07IHRoZW4KICAgICAgICAgICMg5YWc5bqV77ya',
  '55yL6Zeo54uX5Lii5aSx77yI5p6B56uv6LCD5bqm5bu26L+f6KKr5p2A562J77yJ5oyJ6ICB6YC7',
  '6L6R5p2+5byA5Yik5a6a6KGl6Kem5Y+RCiAgICAgICAgICBjdXJsIC1zIC1tIDIgImh0dHA6Ly8x',
  'MjcuMC4wLjE6MTgwOTAvbXQiIDwvZGV2L251bGwgPj4gIiRMT0ciIDI+JjEgJgogICAgICAgICAg',
  'SFI9MQogICAgICAgIGVsaWYgWyAkQyA9IDAgXTsgdGhlbgogICAgICAgICAgbWluaWFwcF9jbGkg',
  'c3RhcnQgJERFU0sgPj4gIiRMT0ciIDI+JjEKICAgICAgICBmaQogICAgICBmaQogICAgICBIPTA7',
  'IFsgJFAgPSAwIF0gJiYgQz0wIDs7CiAgICAqY29kZSoxMTYqdmFsdWUqMCopCiAgICAgIFsgJEMg',
  'PSAwIF0gJiYgaGFsLXNjcmVlbiBzd2l0Y2ggPj4gIiRMT0ciIDI+JjEKICAgICAgUD0wOyBbICRI',
  'ID0gMCBdICYmIEM9MCA7OwogIGVzYWMKICBpZiBbICRIID0gMSBdICYmIFsgJFAgPSAxIF0gJiYg',
  'WyAkQyA9IDAgXTsgdGhlbgogICAgQz0xCiAgICAjIOWPjOmUruaIquWxj+S8mOWFiO+8muWPlua2',
  'iOmVv+aMieeci+mXqOeLl++8iOaIquWxj+aXtuS4jeS6ruWkmuS7u+WKoe+8iQogICAgaWYgWyAi',
  'JFdQIiAhPSAwIF07IHRoZW4ga2lsbCAtOSAiJFdQIiAyPi9kZXYvbnVsbDsgV1A9MDsgZmkKICAg',
  'IGVjaG8gdXAgPiAiJEhPTERGIgogICAgIyDmlofku7blkI3luKblrozmlbTlubTmnIjml6XvvIhz',
  'aG90X1lZWVlNTUREX0hITU1TU18wMDEucG5n77yJ77ya5Yy56YWN5Zu+5bqT6aG155qE5pe26Ze0',
  '5oiz5q2j5YiZCiAgICAjIFxkezh9X1xkezZ9X1xkezN977yM5paw5oiq5Zu+5o6S5Zu+5bqT5pyA',
  '5YmN77yI5penIE1NREQg5qC85byP5LiN5Yy56YWN5Lya6KKr5Y6L5Yiw5YiX6KGo5pyr5bC+55yL',
  '5LiN6KeB77yJCiAgICBTSE9UPS91c2VyZGlzay9QaWN0dXJlcy9zaG90XyQoZGF0ZSArJVklbSVk',
  'XyVIJU0lUylfMDAxLnBuZwogICAgbWluaWFwcF9jbGkgY2FwdHVyZSAiJFNIT1QiID4+ICIkTE9H',
  'IiAyPiYxCiAgICAjIHYyLjAuMTjvvJrokL3lnLDljbMgSFRUUCDkuIrmiqXlupTnlKjvvIgxODA5',
  'MCAvc2hvdO+8jOWQjOmUruebmCAva2Ig6YCa6YGT77yJ77yM5aSx6LSl6Z2Z6buY77ybCiAgICAj',
  'IOahjOmdoumhtSAycyDmlofku7bova7or6Lkv53nlZnlhZzlupXjgII8L2Rldi9udWxsIOmYsuWN',
  'oCBGSUZPIOivu+err++8jCYg5ZCO5Y+w6ZiyIGN1cmwg5oyC6LW35aC15oyJ6ZSuCiAgICBbIC1m',
  'ICIkU0hPVCIgXSAmJiBjdXJsIC1zIC1tIDMgImh0dHA6Ly8xMjcuMC4wLjE6MTgwOTAvc2hvdD9w',
  'PSRTSE9UIiA8L2Rldi9udWxsID4+ICIkTE9HIiAyPiYxICYKICBmaQpkb25lIDwgIiRGSUZPIgo='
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
