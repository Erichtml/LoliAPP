// rccws.js — Remote CC WebSocket 协议层（连接 64 服务器 cc-bridge，远程对话 Claude Code）
// 协议 v0.2：上行 {action, params, echo}，下行 {post_type, session_id, echo}
// 组织方式跟随 res/qqbot.js 惯例：导出 mixin + 纯函数工具。
// 后台模式参考 qqBgMixin：连接由 desktop.vue 的后台引擎持有，页面关闭后
// turn 继续跑，final/ask 触发桌面通知（pushDesktopNotification）。

import { pushDesktopNotification, clearDesktopNotifications } from './res/base.js';

// 通知头像：用 App 图标（桌面消息卡与全局弹窗都走 avatarUrl）。
// .js 模块里 require png 打包器不解析（全工程图片引用都在 .vue 里），
// 这里 require 会抛错被吞成空串——真实可用的 URL 由 desktop.vue 以
// rcIconUrl 注入（见 rccBgMixin/_notifyRccwsEvent），此 require 留作兜底
var RCCWS_ICON = '';
try { RCCWS_ICON = require('./res/desktop/yuanchengkongzhi.icon.png'); } catch (e) {}

// 通知头像解析：页面注入（desktop.vue data 里的 .vue require 返回值）优先，
// 模块级兜底其次；都取不到时为空串——灵动岛按 route 兜到 App 图标，
// 桌面消息卡会退化成 color 色块，所以 desktop.vue 必须注入 rcIconUrl
function rcNotifyIcon(ctx) {
  if (RCCWS_ICON) return RCCWS_ICON;
  var u = ctx && ctx.rcIconUrl;
  return typeof u === 'string' ? u : '';
}

const RCCWS_DB_KEY = 'rccws_config';
const RCCWS_SESS_STATE_KEY = 'rccws_sess_state';
const RCCWS_BG_MODE_KEY = 'rccws_background_mode';
const RCCWS_MSG_PREFIX = 'rccws_msgs_';
const RCCWS_MSG_SHARD_SIZE = 200;
const RCCWS_MSG_WINDOW_SHARDS = 2;
const RCCWS_RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000, 30000];
const RCCWS_PING_INTERVAL_MS = 25000;
// 对齐服务端 cws config（turn_timeout=300s, ask_timeout=120s）：
// 一次 turn 可能含多次 ask 等待 + Claude 思考生成，远长于 30s。
// 2019-30s 实测服务端 turn 60~95s，超时改 360s 否则每次都伪超时。
const RCCWS_REQUEST_TIMEOUT_MS = 360000;
const RCCWS_MAX_HISTORY = 30;

function rcString(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

// 短会话 id：时间戳 base36 + 2 位随机（字母数字-）
function rcShortId(nowMs) {
  var t = Number(nowMs) || Date.now();
  var rand = Math.floor(Math.random() * 1296).toString(36);
  return t.toString(36) + rand;
}

// 压缩 ask.input 为一行摘要（对象/长文本均截断）
function rcSummarizeInput(input) {
  var text = '';
  if (input === undefined || input === null) return '';
  if (typeof input === 'string') text = input;
  else {
    try { text = JSON.stringify(input); } catch (e) { text = ''; }
  }
  text = rcString(text).replace(/\s+/g, ' ').trim();
  if (text.length > 80) text = text.slice(0, 77) + '...';
  return text;
}

// 归一化 ask 事件的 questions 结构（AskUserQuestion）
function rcNormalizeQuestions(questions) {
  if (!Array.isArray(questions)) return [];
  var out = [];
  for (var i = 0; i < questions.length; i++) {
    var q = questions[i] || {};
    if (typeof q !== 'object') continue;
    var options = [];
    var rawOptions = Array.isArray(q.options) ? q.options : [];
    for (var j = 0; j < rawOptions.length; j++) {
      var opt = rawOptions[j];
      if (typeof opt === 'string') { options.push({ label: opt, description: '' }); continue; }
      if (opt && typeof opt === 'object') {
        options.push({ label: rcString(opt.label), description: rcString(opt.description) });
      }
    }
    out.push({
      question: rcString(q.question),
      header: rcString(q.header),
      multiSelect: q.multiSelect === true,
      options: options
    });
  }
  return out;
}

// question 答复负载：answers 的 key 必须是问题原文而非 header（CLI 约定）
function rcBuildQuestionAnswers(questions, selections) {
  var answers = {};
  if (!Array.isArray(questions)) return answers;
  for (var i = 0; i < questions.length; i++) {
    var q = questions[i] || {};
    var key = rcString(q.question);
    if (!key) continue;
    var pick = Array.isArray(selections) ? selections[i] : selections;
    answers[key] = rcString(pick);
  }
  return answers;
}

// 解析 ws 帧文本；非法帧返回 null（防御性，调用方不必再 try）
function rcParseFrame(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    var frame = JSON.parse(raw);
    if (!frame || typeof frame !== 'object') return null;
    return frame;
  } catch (e) {
    return null;
  }
}

// ===== 本地消息分片持久化（参考 chaty.vue 的 meta+shard 模式）=====
// key 约定: rccws_msgs_<sessionId>_meta / rccws_msgs_<sessionId>_p<index>

function rcMsgMetaKey(sid) {
  return RCCWS_MSG_PREFIX + sid + '_meta';
}

function rcMsgShardKey(sid, index) {
  return RCCWS_MSG_PREFIX + sid + '_p' + index;
}

// 存前把中间态沉淀为终态。在飞块（thinking/streaming/loading）一律不落：
// 半截正文没有 mid、也没有权威文本来源，落盘后永远无法与后来的服务端
// 权威版对账（前缀容差会把它判成"已有"）；不落则切换回来由广播/replay
// 续流，边界封口时带 mid 的权威条目自然进仓。
// id 落 mid 优先：服务端身份进分片仓，重开时的水位核验、对齐去重、
// mid 同一性修正才认得出这条正文（本地临时 id 什么都对不上）
function rcNormalizeMsgForStore(m) {
  var t = rcString(m && m.text);
  var state = m && m.state;
  if (state === 'thinking' || state === 'streaming' || state === 'loading') return null;
  var out = {
    id: (m && m.mid) ? String(m.mid) : (m && m.id ? m.id : ''),
    role: m && m.role ? m.role : 'sys',
    text: t,
    state: (state === 'done' || state === 'error') ? state : 'done',
    meta: m && m.meta ? m.meta : '',
    time: m && m.time ? m.time : Date.now(),
    answered: m && m.answered === true,
    answeredLabel: m && m.answeredLabel ? m.answeredLabel : ''
  };
  if (m && m.kind) out.kind = m.kind;
  if (m && m.toolName) out.toolName = m.toolName;
  if (m && m.inputSummary) out.inputSummary = m.inputSummary;
  if (m && m.askId) out.askId = m.askId;
  if (m && Array.isArray(m.questions) && m.questions.length > 0) out.questions = m.questions;
  return out;
}

function rcMsgShards(list) {
  var out = [];
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i += RCCWS_MSG_SHARD_SIZE) {
    out.push(list.slice(i, i + RCCWS_MSG_SHARD_SIZE));
  }
  return out;
}

function rcMsgNormalizeMeta(meta) {
  var m = meta || {};
  var ls = parseInt(m.latestShard, 10);
  // 不能写 `parseInt(...) || -1`：分片 0 是 falsy 会被当成「无历史」，
  // ≤200 条的会话（全在分片 0）本地记录就整个读不回来了
  return {
    version: 1,
    shardSize: RCCWS_MSG_SHARD_SIZE,
    latestShard: isNaN(ls) ? -1 : ls,
    totalMessages: parseInt(m.totalMessages, 10) || 0,
    updatedAt: m.updatedAt || 0
  };
}

// 读最近 N 个 shard（含更早回翻）：返回 {messages, startShard, endShard, latestShard, hasOlder}
function rcMsgReadWindow(dbase, sid, shardCount, endShardOverride) {
  var empty = { messages: [], startShard: 0, endShard: -1, latestShard: -1, hasOlder: false };
  if (!dbase || typeof dbase.read !== 'function') return empty;
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  if (meta.latestShard < 0) return empty;
  var end = endShardOverride === undefined || endShardOverride === null ? meta.latestShard : parseInt(endShardOverride, 10);
  if (isNaN(end) || end < 0) end = meta.latestShard;
  if (end > meta.latestShard) end = meta.latestShard;
  // 尾分片可能「名存实亡」：恰好装满一整片时 meta 曾把 latestShard 推进到
  // 下一个从未写入的分片（幻影尾），读它=空 → 误判无本地历史 → 每次切回都
  // 全量重拉。从尾部往前找最后一个真有内容的分片，latestShard 一并收缩
  // （只缩本地副本，不回写 meta——后台引擎可能正拿着旧值并行追加）
  while (end >= 0) {
    var tailShard;
    try { tailShard = dbase.read(rcMsgShardKey(sid, end)); } catch (e) { tailShard = null; }
    if (Array.isArray(tailShard) && tailShard.length) break;
    end -= 1;
  }
  if (end < 0) return empty;
  meta.latestShard = end;
  var count = parseInt(shardCount, 10);
  if (isNaN(count) || count <= 0) count = RCCWS_MSG_WINDOW_SHARDS;
  var start = Math.max(0, end - count + 1);
  var messages = [];
  for (var i = start; i <= end; i++) {
    try {
      var shard = dbase.read(rcMsgShardKey(sid, i)) || [];
      if (Array.isArray(shard)) messages = messages.concat(shard);
    } catch (e) {}
  }
  return {
    messages: messages,
    startShard: start,
    endShard: end,
    latestShard: meta.latestShard,
    totalMessages: meta.totalMessages,
    hasOlder: start > 0
  };
}

// 追加式落盘（本地为主力）：只把「新增」消息补进尾部分片，绝不重写/清掉
// 已有分片。写入量正比于新增条数而不是窗口大小，滚动保存不再卡顿。
// 返回 {shard, len} 为新的尾部位置。
// 清空某会话的全部本地分片（重建本地记录用）：分片置空、meta 归零后，
// rcMsgReadWindow 视为无历史，下次 history 全量重拉重存（修复被污染的本地盘）
function rcMsgClear(dbase, sid) {
  if (!dbase || typeof dbase.write !== 'function') return;
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  for (var i = 0; i <= meta.latestShard; i++) {
    try { dbase.write(rcMsgShardKey(sid, i), []); } catch (e) {}
  }
  try { dbase.write(rcMsgMetaKey(sid), {}); } catch (e) {}
}

function rcMsgAppend(dbase, sid, tailShard, messages) {
  var empty = { shard: tailShard, len: 0 };
  if (!dbase || typeof dbase.write !== 'function') return empty;
  var list = Array.isArray(messages) ? messages : [];
  if (!list.length) return empty;
  var shard = parseInt(tailShard, 10);
  if (isNaN(shard) || shard < 0) shard = 0;
  var buf = [];
  try {
    var b = dbase.read(rcMsgShardKey(sid, shard));
    if (Array.isArray(b)) buf = b;
  } catch (e) {}
  for (var i = 0; i < list.length; i++) {
    buf.push(list[i]);
    if (buf.length >= RCCWS_MSG_SHARD_SIZE) {
      try { dbase.write(rcMsgShardKey(sid, shard), buf); } catch (e) {}
      shard += 1;
      buf = [];
    }
  }
  // 恰好装满时 buf 已清空而 shard 已自增：真正的尾分片是前一片（有内容），
  // 不能把 latestShard 推进到从未写入的幻影片——否则读窗口看到空尾片，
  // 整个会话被当成「无本地历史」（200 条整的会话必踩：桥端 turnlog 上限也是 200）
  var tailIdx = buf.length ? shard : shard - 1;
  if (buf.length) {
    try { dbase.write(rcMsgShardKey(sid, shard), buf); } catch (e) {}
  }
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  meta.latestShard = Math.max(meta.latestShard, tailIdx);
  meta.totalMessages = tailIdx * RCCWS_MSG_SHARD_SIZE + (buf.length || RCCWS_MSG_SHARD_SIZE);
  meta.updatedAt = Date.now();
  try { dbase.write(rcMsgMetaKey(sid), meta); } catch (e) {}
  return { shard: tailIdx, len: buf.length };
}

// ===== 实时记录器（QQ 模型核心）：连接期间所有会话的内容帧直接落本地仓 =====
// 页面看当前会话（渲染路径自己落盘），非当前会话由记录器记账；后台引擎独守
// （页面关了）时所有会话都由它记账。切换会话 = 读本地仓，零网络零补推。
const RCCWS_LOCAL_MID_KEY = 'rccws_local_mid'; // {sid: 最后已记消息 id} 水位表
const RCCWS_ASK_ANS_KEY = 'rccws_ask_ans';     // {askId: allow|deny|timeout} 提问答复
const RCCWS_TEXT_FIX_KEY = 'rccws_text_fix';   // {mid: 权威全文} 残缺条目修正层

var rcLiveSeq = 0;

function rcReadLocalMid(dbase) {
  try {
    var m = dbase.read(RCCWS_LOCAL_MID_KEY);
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}

function rcWriteLocalMid(dbase, map) {
  if (!dbase || !map) return;
  try { dbase.write(RCCWS_LOCAL_MID_KEY, map); } catch (e) {}
}

function rcReadAskAns(dbase) {
  try {
    var m = dbase.read(RCCWS_ASK_ANS_KEY);
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}

function rcWriteAskAns(dbase, askId, val) {
  if (!dbase || !askId || !val) return;
  try {
    var m = rcReadAskAns(dbase);
    m[askId] = val;
    var keys = Object.keys(m);
    if (keys.length > 200) {
      for (var i = 0; i < keys.length - 100; i++) delete m[keys[i]];
    }
    dbase.write(RCCWS_ASK_ANS_KEY, m);
  } catch (e) {}
}

function rcReadTextFix(dbase) {
  try {
    var m = dbase.read(RCCWS_TEXT_FIX_KEY);
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}

// mid 同一性修正：流式拼接残缺（断线窗口漏 delta）或服务端 result 与落盘
// 分歧会产生「同 mid 异文」。权威文本以服务端为准，但分片仓是双记录器
// （页面渲染路径 / 后台引擎）并发只追加的，不能重写分片——修正落独立映射，
// 载入/对齐时套用。条目超限按插入序淘汰最老的
function rcWriteTextFix(dbase, mid, text) {
  if (!dbase || !mid || !text) return;
  try {
    var m = rcReadTextFix(dbase);
    if (m[mid] === text) return;
    m[mid] = text;
    var keys = Object.keys(m);
    if (keys.length > 120) {
      for (var i = 0; i < keys.length - 80; i++) delete m[keys[i]];
    }
    dbase.write(RCCWS_TEXT_FIX_KEY, m);
  } catch (e) {}
}

// 套用修正层（就地改文本）：载入窗口 / 对齐工作副本用
function rcApplyTextFix(dbase, messages) {
  if (!dbase || !Array.isArray(messages) || !messages.length) return messages;
  var m;
  try { m = rcReadTextFix(dbase); } catch (e) { return messages; }
  var keys = Object.keys(m);
  if (!keys.length) return messages;
  for (var i = 0; i < messages.length; i++) {
    var e = messages[i];
    if (e && e.id && m[e.id] && e.text !== m[e.id]
        && (e.role === 'cc' || e.role === 'user')) {
      e.text = m[e.id];
    }
  }
  return messages;
}

function rcLiveNew() {
  return { bufs: {}, timers: {}, mids: {}, asks: {}, wm: {}, wmDirty: {}, wmAligned: {} };
}

function rcLiveSeen(live, mid) {
  return !!(live && mid && live.mids[mid] === 1);
}

// 服务端 mid 形态恒为 "<sid>-<seq>"（尾部 "-数字"）；本地临时 id
// （m12 / lv3_1699… / hs… / bh… / w…）都不含 "-"，凭这一点区分
function rcIsMidId(id) {
  return typeof id === 'string' && /-\d+$/.test(id);
}

// 水位核验式落盘：一条 mid 只有在「盘上正文确凿存在」时才允许推进水位。
// 想写的 mid 在尾分片里找不到 → 回夹到尾分片中最后一条服务端 mid；
// 一条都没有（旧版渲染路径落的条目全是本地 id）→ 清空该会话水位，
// 下次 sync 全量重放 + 哨兵对齐去重，把丢过的尾巴补回来。这是断电 /
// 撕裂写 / 保存异常被吞之后唯一的自愈通道——宁可多重放，不可少一条
function rcWmSafeWrite(dbase, live) {
  if (!dbase || !live || !live.wm) return;
  var dirty = live.wmDirty || {};
  live.wmDirty = {};
  var sids = Object.keys(dirty);
  if (!sids.length) return;
  for (var i = 0; i < sids.length; i++) {
    var sid = sids[i];
    var want = rcString(live.wm[sid]);
    if (!want) continue;
    // 对齐刚证明「服务端末条本地已有」的 mid 视同已验证：盘上老条目可能
    // 是本地 id（mid 对不上）但正文确实在，水位允许直接推进——否则每次
    // sync 都全量重放，死循环
    if (live.wmAligned && rcString(live.wmAligned[sid]) === want) continue;
    var win = null;
    try { win = rcMsgReadWindow(dbase, sid, 1); } catch (e) { win = null; }
    var msgs = (win && win.messages) || [];
    var present = false;
    var lastMid = '';
    for (var k = 0; k < msgs.length; k++) {
      var eid = msgs[k] && msgs[k].id;
      if (typeof eid !== 'string' || !eid) continue;
      if (eid === want) { present = true; break; }
      if (rcIsMidId(eid)) lastMid = eid;
    }
    if (!present) live.wm[sid] = lastMid; // 回夹；尾分片全无 mid → ''
  }
  rcWriteLocalMid(dbase, live.wm);
}

// 存量核验：盘上水位整个过一遍核验（页面/引擎启动时用）——旧版本盲写
// 的越界水位在这里回夹，首次 sync 就带安全标记，不等 sessions.list 对账兜底
function rcWmVerifyAll(dbase, live) {
  if (!dbase || !live || !live.wm) return;
  var touched = false;
  if (!live.wmDirty) live.wmDirty = {};
  for (var sid in live.wm) {
    if (!live.wmDirty[sid]) { live.wmDirty[sid] = 1; touched = true; }
  }
  if (touched) rcWmSafeWrite(dbase, live);
}

// 记水位（sid 最后已记消息 id）：sessions.list 实时对表用；防抖落盘走
// 核验式。顺带标记 mid 已见（当前会话渲染路径不进 rcLivePush，也走这里去重）
function rcLiveNoteMid(dbase, live, sid, mid) {
  if (!live || !sid || !mid) return;
  live.mids[mid] = 1;
  live.wm[sid] = String(mid);
  if (!live.wmDirty) live.wmDirty = {};
  live.wmDirty[sid] = 1;
  if (!live.wmTimer) {
    (function (l, d) {
      l.wmTimer = setTimeout(function () { l.wmTimer = null; rcWmSafeWrite(d, l); }, 800);
    })(live, dbase);
  }
}

// 对齐确认：文本对齐刚证明「服务端末条本地已有」（哨兵命中 / 逐条配平 /
// 补推落盘完成）。此 mid 视同已验证，水位直接推进并立刻落盘——对齐结论
// 不落的话，退出窗口内水位停在回夹值上，下次 sync 又全量重放一遍
function rcLiveAlignMid(dbase, live, sid, mid) {
  if (!live || !sid || !mid) return;
  if (!live.wmAligned) live.wmAligned = {};
  live.wmAligned[sid] = String(mid);
  rcLiveNoteMid(dbase, live, sid, mid);
  rcWmSafeWrite(dbase, live);
}

// 记一条成品消息（user_msg/cc_msg/tool_activity/final/ask）。
// mid/askId 去重：同一处内容的广播与后续 history 补推只落一次。
function rcLivePush(live, dbase, sid, role, fields) {
  if (!live || !sid || !role) return;
  var f = fields || {};
  var mid = f.mid ? String(f.mid) : '';
  if (mid && live.mids[mid]) return; // 同一 id 只落一次
  if (role === 'ask') {
    var askId = f.askId ? String(f.askId) : '';
    if (askId && live.asks[askId]) return;
    if (askId) live.asks[askId] = 1;
  }
  var entry = {
    id: mid || ('lv' + (++rcLiveSeq) + '_' + Date.now()),
    role: role,
    text: f.text || '',
    time: f.time || Date.now()
  };
  if (role === 'cc') { entry.state = f.state || 'done'; entry.meta = f.meta || ''; }
  if (role === 'ask') {
    entry.state = 'done';
    entry.kind = f.kind || 'permission';
    entry.toolName = f.toolName || '';
    entry.inputSummary = f.inputSummary || '';
    entry.questions = Array.isArray(f.questions) ? f.questions : [];
    entry.askId = f.askId || '';
    entry.answered = false;
    entry.answeredLabel = '';
  }
  var buf = live.bufs[sid] || (live.bufs[sid] = []);
  buf.push(entry);
  if (mid) rcLiveNoteMid(dbase, live, sid, mid);
  if (buf.length >= 24) { rcLiveFlush(live, dbase, sid); return; }
  if (!live.timers[sid]) {
    (function (l, s, d) {
      l.timers[s] = setTimeout(function () { l.timers[s] = null; rcLiveFlush(l, d, s); }, 600);
    })(live, sid, dbase);
  }
}

function rcLiveFlush(live, dbase, sid) {
  var buf = live.bufs[sid];
  if (!buf || !buf.length) return;
  live.bufs[sid] = [];
  if (live.timers[sid]) { clearTimeout(live.timers[sid]); live.timers[sid] = null; }
  if (!dbase) return;
  // 追加位置以盘上 meta 为准，不信内存缓存：渲染路径（当前会话）与实时
  // 记录器（非当前/后台引擎）会在同一会话上交替追加，缓存的尾片号会落后。
  // 按旧尾追加 = 新条目插进旧分片（末条总结跑到旧消息前面），旧片读失败时
  // 还会整片覆盖丢数据。meta 是小 JSON，每次 flush 重读代价可忽略
  var tail = -1;
  try { tail = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))).latestShard; } catch (e) {}
  try { rcMsgAppend(dbase, sid, Math.max(0, tail), buf); } catch (e) {}
  // 正文刚落盘：顺手核验收敛脏水位（此刻尾分片里找得到，必过，不等 800ms）
  rcWmSafeWrite(dbase, live);
}

function rcLiveFlushAll(live, dbase) {
  if (!live) return;
  for (var sid in live.bufs) {
    if (live.bufs[sid] && live.bufs[sid].length) rcLiveFlush(live, dbase, sid);
  }
  if (live.wmTimer) { clearTimeout(live.wmTimer); live.wmTimer = null; }
  if (live.wm && Object.keys(live.wm).length) {
    // 冲盘时刻全部重核验：内存水位可能带着从未验证过的新值（进程将死）
    if (!live.wmDirty) live.wmDirty = {};
    for (var s2 in live.wm) live.wmDirty[s2] = 1;
    rcWmSafeWrite(dbase, live);
  }
}

// 广播帧 → 记录器字段（页面非当前会话 / 后台引擎独守共用一份映射）
function rcLiveFrameFields(type, frame) {
  if (type === 'user_msg') {
    return { role: 'user', fields: { mid: rcString(frame.mid), text: rcString(frame.text) } };
  }
  if (type === 'cc_msg') {
    return { role: 'cc', fields: { mid: rcString(frame.mid), text: rcString(frame.text), state: 'done', meta: '' } };
  }
  if (type === 'tool_activity') {
    var brief = rcSummarizeInput(frame.brief);
    return { role: 'tool', fields: { mid: rcString(frame.mid),
      text: rcString(frame.tool) + (brief ? '：' + brief : '') } };
  }
  if (type === 'final') {
    return { role: 'cc', fields: { mid: rcString(frame.mid), text: rcString(frame.text), state: 'done', meta: '' } };
  }
  if (type === 'ask') {
    return { role: 'ask', fields: {
      askId: rcString(frame.ask_id),
      kind: rcString(frame.kind) || 'permission',
      toolName: rcString(frame.tool_name),
      inputSummary: rcSummarizeInput(frame.input),
      questions: rcNormalizeQuestions(frame.input && frame.input.questions)
    } };
  }
  return null;
}

// 答复类帧（不改内容、只改状态）：写答复映射。ask 卡片在仓里是静态的，
// 已答/超时状态由映射在载入时回放——挂起提问跨切换/跨重启仍可见可追溯
function rcLiveRecordAux(dbase, type, frame) {
  if (type === 'ask_replied') {
    rcWriteAskAns(dbase, rcString(frame.ask_id), rcString(frame.behavior) === 'allow' ? 'allow' : 'deny');
  } else if (type === 'error' && rcString(frame.code) === 'ask_timeout') {
    rcWriteAskAns(dbase, rcString(frame.ask_id), 'timeout');
  }
}

// 非当前会话的 history（连接时增量同步的回包）直接合进该会话本地仓：
// 文本对齐（与页面 onHistory 同规则：角色键 + 前缀容差 + cc 多拼一），
// 只补缺条，绝不重写已有分片。返回补了几条。
function rcStoreAlignMerge(dbase, live, sid, frame) {
  var list = (frame && Array.isArray(frame.messages)) ? frame.messages : [];
  if (!dbase || !sid || !list.length) return 0;
  // 先把防抖缓冲冲进仓再对齐：否则缓冲里同 mid 的帧会在之后定时器里再追加
  // 一遍（仓内重复）。此前这里漏了 dbase 参数，flush 一直是静默 no-op
  rcLiveFlush(live, dbase, sid);
  var win = rcMsgReadWindow(dbase, sid, 1);
  var local = win.messages || [];
  // 修正层先套用：本地残缺条目补齐后再对齐，文本比较才在同一基准上
  rcApplyTextFix(dbase, local);
  var roleOf = function (r) { return r === 'tool' ? 'tool' : (r === 'user' ? 'user' : 'cc'); };
  var keyOf = function (role, text) {
    return role === 'tool' ? rcString(text).split('：')[0].split(':')[0].trim() : rcString(text);
  };
  var baseLen = local.length;
  var p = 0;
  var appended = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i] || {};
    if (item.role === 'sys') continue;
    var text = rcString(item.text);
    if (!text) continue;
    var role = roleOf(item.role);
    var want = keyOf(role, text);
    var smid = rcString(item.id);
    var found = -1;
    for (var k = p; k < baseLen && k < p + 200; k++) {
      var mk = local[k];
      if (!mk || mk.role !== role) continue;
      // mid 同一性优先：同 mid = 同一条消息，异文即本地残缺/历史分歧，
      // 服务端权威文本落修正层纠正（分片不重写，载入时套用）
      if (smid && mk.id === smid) {
        if (role !== 'tool' && rcString(mk.text) !== text) {
          mk.text = text;
          rcWriteTextFix(dbase, smid, text);
        }
        found = k;
        break;
      }
      if (keyOf(role, mk.text) === want) { found = k; break; }
      if (role === 'cc' && want.length >= 8) {
        var lt = rcString(mk.text);
        if (lt.length >= 8 && (lt.slice(0, want.length) === want || want.slice(0, lt.length) === lt)) { found = k; break; }
      }
    }
    if (found >= 0) { p = found + 1; continue; }
    if (role === 'cc') {
      var acc = '', cnt = 0, joined = -1;
      for (var k2 = p; k2 < baseLen && k2 < p + 200 && cnt < 6; k2++) {
        var mk2 = local[k2];
        if (!mk2 || mk2.role !== 'cc') continue;
        acc += rcString(mk2.text); cnt += 1;
        if (acc === text) { joined = k2; break; }
        if (acc.length >= text.length) break;
      }
      if (joined >= 0) { p = joined + 1; continue; }
    }
    var mid = rcString(item.id);
    if (mid && rcLiveSeen(live, mid)) continue;
    var e = { id: mid || ('hs' + Date.now() + '_' + i),
              role: role, text: text,
              time: Number(item.ts) ? Number(item.ts) * 1000 : Date.now() };
    if (role === 'cc') { e.state = 'done'; e.meta = ''; }
    appended.push(e);
    local.push(e);
  }
  if (appended.length) {
    try {
      rcMsgAppend(dbase, sid, Math.max(0, win.endShard), appended);
    } catch (e2) {}
  }
  // 对齐完成的 last_mid 视同已验证（配平的条目本就读自盘、补的已 rcMsgAppend）
  if (live && frame.last_mid) rcLiveAlignMid(dbase, live, sid, String(frame.last_mid));
  return appended.length;
}

// 统一入口：一条会话事件帧落仓（内容帧记账 / history 合并）
function rcLiveRecordFrame(dbase, live, sid, type, frame) {
  if (!live || !sid || !dbase) return;
  if (type === 'history') { rcStoreAlignMerge(dbase, live, sid, frame); return; }
  var f = rcLiveFrameFields(type, frame);
  if (f) rcLivePush(live, dbase, sid, f.role, f.fields);
}

const rccwsMixin = {
  data: function () {
    return {
      rcToken: '',
      rcWsUrl: '',
      rcWsConnected: false,
      rcWsState: 'idle', // idle | connecting | connected | reconnecting | auth_error | network_error | stopped
      rcStatusMessage: '',
      rcSessionId: '',
      rcSessionHistory: [],
      rcChannel: '',
      // 渠道 → 绑定模型的本地映射（'' = 机器默认渠道）：切换渠道时自动带上，
      // 也让「切换模型」优先用绑定值而非渠道配置的默认模型
      rcChannelModels: {},
      // 渠道 → 上游拉取到的模型列表缓存（channel.models），点行绑定
      rcModelLists: {},
      // UI 偏好：消息区左右内边距 / 工具行边框开关（默认 = 现有样式）
      rcUiPadX: 50,
      rcUiToolFrame: true,
      rcWs: null,
      rcGeneration: 0,
      rcManualStop: true,
      rcRetryIndex: 0,
      rcConnectTimer: null,
      rcReconnectTimer: null,
      rcPollTimer: null,
      rcPingTimer: null,
      rcEchoSeq: 0,
      rcPendingEcho: {},
      autoAllowPermissions: false,
      backgroundMode: false,
      _rcBgSyncActive: false,
      _rcBgMsgHandler: null,
      _rcBgStateHandler: null,
      $rccwsBridge: null,
      $rccwsFetch: null,
      $rccwsDbase: null
    };
  },

  methods: {
    initRccwsBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        var actualM = M.default ? M.default : M;
        this.$rccwsBridge = actualM;
        this.$rccwsFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$rccwsDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                          : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }
    },

    loadRccwsSettings: function () {
      if (!this.$rccwsDbase) return;
      this.loadBackgroundMode();
      try {
        var saved = this.$rccwsDbase.read(RCCWS_DB_KEY);
        if (saved && typeof saved === 'object') {
          if (saved.token) this.rcToken = rcString(saved.token);
          if (saved.wsUrl) this.rcWsUrl = rcString(saved.wsUrl) || '';
          if (saved.currentSession) this.rcSessionId = rcString(saved.currentSession);
          if (Array.isArray(saved.history)) this.rcSessionHistory = saved.history.slice(0, RCCWS_MAX_HISTORY);
        if (saved.autoAllowPermissions === true) this.autoAllowPermissions = true;
          if (saved.channel) this.rcChannel = rcString(saved.channel);
          if (saved.channelModels && typeof saved.channelModels === 'object' && !Array.isArray(saved.channelModels)) {
            this.rcChannelModels = saved.channelModels;
          }
          if (saved.channelModelLists && typeof saved.channelModelLists === 'object' && !Array.isArray(saved.channelModelLists)) {
            this.rcModelLists = saved.channelModelLists;
          }
          var uiPad = parseInt(saved.uiPadX, 10);
          if (!isNaN(uiPad)) this.rcUiPadX = Math.min(120, Math.max(16, uiPad));
          if (saved.uiToolFrame !== undefined) this.rcUiToolFrame = saved.uiToolFrame === true;
        }
      } catch (e) {}
      // 后台模式：页面只做同步，连接由 desktop 后台引擎持有
      if (this.backgroundMode) this._startBgSync();
    },

    // ===== 后台模式（前台页侧同步，参考 qqbot._startBgSync）=====
    saveBackgroundMode: function () {
      if (!this.$rccwsDbase) return;
      try { this.$rccwsDbase.write(RCCWS_BG_MODE_KEY, this.backgroundMode === true); } catch (e) {}
    },

    loadBackgroundMode: function () {
      if (!this.$rccwsDbase) return;
      try { this.backgroundMode = this.$rccwsDbase.read(RCCWS_BG_MODE_KEY) === true; } catch (e) {}
    },

    _startBgSync: function () {
      if (this._rcBgSyncActive) return;
      this._rcBgSyncActive = true;
      var self = this;
      this._rcBgMsgHandler = function (e) {
        var payload = e.data || e;
        if (payload && payload.type === 'frame' && payload.frame) self.handleRccwsFrame(payload.frame);
      };
      this._rcBgStateHandler = function (e) {
        var payload = e.data || e;
        if (payload) self._handleBgStateChange(payload);
      };
      if (typeof $falcon !== 'undefined') {
        $falcon.on('rccws_bg_msg', this._rcBgMsgHandler);
        $falcon.on('rccws_bg_state', this._rcBgStateHandler);
      }
      this._notifyBgEngine('fg_opened', {});
      // 连接在引擎手里也不影响对表：一次性增量同步（接管当前会话 + 补齐
      // 各会话水位之后的离线内容），之后靠转发帧实时记账，切换零网络
      if (this.rcSessionId) {
        // 重开页面直接恢复上次会话：这也是"正在看的会话"，引擎别把它的
        // 完成/提问推桌面（否则 set_active 空档里条条都当别的会话推通知）
        this._notifyBgEngine('set_active', { sid: this.rcSessionId });
        this._rcLiveInit();
        this.rcSend('sessions.sync', { marks: this._rcMidMap(), attach: this.rcSessionId });
      }
    },

    _stopBgSync: function () {
      if (!this._rcBgSyncActive) return;
      this._rcBgSyncActive = false;
      if (typeof $falcon !== 'undefined') {
        if (this._rcBgMsgHandler) {
          try { $falcon.off('rccws_bg_msg', this._rcBgMsgHandler); } catch (e) {}
          this._rcBgMsgHandler = null;
        }
        if (this._rcBgStateHandler) {
          try { $falcon.off('rccws_bg_state', this._rcBgStateHandler); } catch (e) {}
          this._rcBgStateHandler = null;
        }
      }
      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('rccws_bg_command', { action: action, data: data || {} });
      }
    },

    _handleBgStateChange: function (payload) {
      var wasConn = this.rcWsConnected;
      if (payload.connected !== undefined) {
        this.rcWsConnected = payload.connected;
        this.rcWsState = payload.state || (payload.connected ? 'connected' : 'reconnecting');
      }
      if (payload.statusMessage !== undefined) this.rcStatusMessage = payload.statusMessage || '';
      // 后台引擎的连接恢复（含页面打开时引擎已连着的首推）：备注待发队列
      // 要在这里冲——这条路径不走 onRccwsConnected（连接不归页面持有）
      if (payload.connected === true && !wasConn && this._rcDrainRemarkQ) {
        try { this._rcDrainRemarkQ(); } catch (e) {}
      }
    },

    // ===== 实时记录器（页面侧）：非当前会话内容帧实时落仓 + 水位维护 =====
    _rcLiveInit: function () {
      if (this._rcLive) return;
      this._rcLive = rcLiveNew();
      this._rcLive.wm = rcReadLocalMid(this.$rccwsDbase);
      // 存量核验：旧版本盲写的水位可能已越过正文（在总结刚到就退出页/软件，
      // 正文没落而水位先落，重开 replay 为空、总结永久消失的病根）。先回夹
      // 再对表——首次 sync 就带安全水位，不等 sessions.list 对账兜底
      try { rcWmVerifyAll(this.$rccwsDbase, this._rcLive); } catch (e) {}
    },
    _rcMidMap: function () {
      this._rcLiveInit();
      if (!this._rcLive.wm) this._rcLive.wm = {};
      return this._rcLive.wm;
    },
    _rcNoteMid: function (sid, mid) {
      if (!sid || !mid) return;
      this._rcLiveInit();
      rcLiveNoteMid(this.$rccwsDbase, this._rcLive, sid, String(mid));
    },
    // 对齐确认水位（onHistory 哨兵/配平/补推落盘后调用）
    _rcAlignMid: function (sid, mid) {
      if (!sid || !mid) return;
      this._rcLiveInit();
      rcLiveAlignMid(this.$rccwsDbase, this._rcLive, sid, String(mid));
    },
    // 渲染路径落盘成功后：当前会话的脏水位立即核验收敛（note 过但正文
    // 未确认的 mid，此刻尾分片里找得到了）
    _rcWmConverge: function () {
      if (!this.$rccwsDbase || !this.rcSessionId) return;
      this._rcLiveInit();
      if (!this._rcLive.wm || !this._rcLive.wm[this.rcSessionId]) return;
      if (!this._rcLive.wmDirty) this._rcLive.wmDirty = {};
      this._rcLive.wmDirty[this.rcSessionId] = 1;
      try { rcWmSafeWrite(this.$rccwsDbase, this._rcLive); } catch (e) {}
    },

    saveRccwsSettings: function () {
      if (!this.$rccwsDbase) return;
      try {
        this.$rccwsDbase.write(RCCWS_DB_KEY, {
          token: this.rcToken,
          wsUrl: this.rcWsUrl,
          currentSession: this.rcSessionId,
          history: (this.rcSessionHistory || []).slice(0, RCCWS_MAX_HISTORY),
          autoAllowPermissions: this.autoAllowPermissions === true,
          channel: this.rcChannel || '',
          channelModels: this.rcChannelModels || {},
          channelModelLists: this.rcModelLists || {},
          uiPadX: this.rcUiPadX,
          uiToolFrame: this.rcUiToolFrame === true
        });
      } catch (e) {}
    },

    rcToast: function (msg) {
      try {
        var falcon = typeof $falcon === 'undefined' ? null : $falcon;
        if (falcon && typeof falcon.toast === 'function') falcon.toast(rcString(msg));
        else if (this.rcModal && typeof this.rcModal.toast === 'function') this.rcModal.toast({ message: rcString(msg) });
      } catch (e) {}
    },

    // ===== 连接管理 =====

    rcConnect: function () {
      var url = rcString(this.rcWsUrl).trim();
      if (!/^wss?:\/\//i.test(url)) {
        this.rcWsState = 'stopped';
        this.rcStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        return;
      }
      if (!rcString(this.rcToken).trim()) {
        this.rcWsState = 'stopped';
        this.rcStatusMessage = '请先填写 token';
        return;
      }
      this.rcWsUrl = url;
      this.saveRccwsSettings();
      // 后台模式：连接由 desktop 后台引擎持有，把最新配置推给引擎去连
      if (this.backgroundMode) {
        this.rcWsState = 'connecting';
        this.rcStatusMessage = '';
        this._notifyBgEngine('connect', { wsUrl: url, rcToken: rcString(this.rcToken).trim() });
        return;
      }
      if (!this.$rccwsFetch || !this.$rccwsFetch.WebSocket) {
        this.rcWsState = 'network_error';
        this.rcStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      if (!this.$rccwsFetch || !this.$rccwsFetch.WebSocket) {
        this.initRccwsBridge();
      }
      this.rcDisconnect(false);
      var fullUrl = url + (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(rcString(this.rcToken).trim());
      this.rcManualStop = false;
      this.rcWsState = this.rcRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.rcStatusMessage = '';
      var generation = ++this.rcGeneration;
      try {
        this.rcWs = new this.$rccwsFetch.WebSocket(fullUrl, [], { verifySSL: false });
        this.rcWsConnected = false;
        this.rcAttachWsEvents();
        var self = this;
        this.rcConnectTimer = setTimeout(function () {
          self.rcConnectTimer = null;
          if (generation !== self.rcGeneration || self.rcWsConnected) return;
          self.rcStatusMessage = '连接超时';
          self.rcDisconnect(false);
          self.rcScheduleReconnect();
        }, 10000);
      } catch (e) {
        this.rcWsState = 'network_error';
        this.rcStatusMessage = '无法创建连接';
        this.rcScheduleReconnect();
      }
    },

    rcAttachWsEvents: function () {
      if (!this.rcWs) return;
      var self = this;
      if (typeof this.rcWs.setEventCallback === 'function') {
        this.rcWs.setEventCallback(function (events) { self.rcConsumeWsEvents(events); });
        return;
      }
      // 旧版桥无 setEventCallback 时退回轮询（跟随 qqbot 惯例）
      this.rcPollTimer = setInterval(function () { self.rcPollWs(); }, 80);
    },

    rcConsumeWsEvents: function (events) {
      if (!this.rcWs) return;
      try {
        var list = events || [];
        for (var i = 0; i < list.length; i++) this.rcHandleWsEvent(list[i]);
        var st = this.rcWs.getReadyState();
        if (st === 1 && !this.rcWsConnected) this.rcMarkConnected();
        else if (st === 3 && this.rcWsConnected) { this.rcWsConnected = false; this.rcHandleClosed(); }
      } catch (e) {}
    },

    rcPollWs: function () {
      if (!this.rcWs) return;
      try {
        var events = this.rcWs.poll() || [];
        for (var i = 0; i < events.length; i++) this.rcHandleWsEvent(events[i]);
        var st = this.rcWs.getReadyState();
        if (st === 1 && !this.rcWsConnected) this.rcMarkConnected();
        else if (st === 3 && this.rcWsConnected) { this.rcWsConnected = false; this.rcHandleClosed(); }
      } catch (e) {}
    },

    rcMarkConnected: function () {
      if (this.rcConnectTimer) { clearTimeout(this.rcConnectTimer); this.rcConnectTimer = null; }
      this.rcWsConnected = true;
      this.rcWsState = 'connected';
      this.rcStatusMessage = '';
      this.rcRetryIndex = 0;
      this.rcStartPing();
      this.onRccwsConnected();
    },

    rcHandleWsEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.rcWsConnected) this.rcMarkConnected(); return; }
      if (evt.type === 'error') {
        this.rcStatusMessage = 'WebSocket 握手或网络错误';
        return;
      }
      if (evt.type === 'close') {
        this.rcWsConnected = false;
        var code = Number(evt.code) || 0;
        if (code === 1008 || code === 4001 || code === 4003 || code === 401 || code === 403) {
          this.rcWsState = 'auth_error';
          this.rcStatusMessage = '服务端拒绝令牌';
          this.rcManualStop = true;
          this.rcDisconnect(false);
        } else {
          this.rcHandleClosed();
        }
        return;
      }
      if (evt.type === 'message' && evt.data) {
        var frame = rcParseFrame(evt.data);
        if (!frame) { console.log('[rccws] bad frame ignored'); return; }
        this.handleRccwsFrame(frame);
      }
    },

    rcHandleClosed: function () {
      if (this.rcManualStop) return;
      if (this.backgroundMode) return; // 后台模式：连接归引擎管，状态以引擎推送为准
      if (this.rcWsState !== 'auth_error') this.rcWsState = 'network_error';
      this.rcStopPing();
      this.rcScheduleReconnect();
    },

    rcScheduleReconnect: function () {
      if (this.backgroundMode) return; // 后台模式由引擎负责重连
      if (this.rcManualStop || !this.rcWsUrl || this.rcReconnectTimer) return;
      var delay = RCCWS_RECONNECT_DELAYS[Math.min(this.rcRetryIndex, RCCWS_RECONNECT_DELAYS.length - 1)];
      this.rcRetryIndex += 1;
      this.rcWsState = 'reconnecting';
      this.rcStatusMessage = Math.round(delay / 1000) + 's 后重连';
      var generation = this.rcGeneration;
      var self = this;
      this.rcReconnectTimer = setTimeout(function () {
        self.rcReconnectTimer = null;
        if (generation !== self.rcGeneration || self.rcManualStop) return;
        self.rcConnect();
      }, delay);
    },

    rcDisconnect: function (manual) {
      // 后台模式：前台不持有 socket；手动断开 = 让后台引擎停连接
      if (this.backgroundMode && manual !== false) {
        this._notifyBgEngine('disconnect', {});
        return;
      }
      if (manual !== false) {
        this.rcManualStop = true;
        this.rcWsState = 'stopped';
        this.rcGeneration++;
      }
      if (this.rcConnectTimer) { clearTimeout(this.rcConnectTimer); this.rcConnectTimer = null; }
      if (this.rcReconnectTimer) { clearTimeout(this.rcReconnectTimer); this.rcReconnectTimer = null; }
      this.rcStopPing();
      if (this.rcPollTimer) { clearInterval(this.rcPollTimer); this.rcPollTimer = null; }
      if (this.rcWs) {
        try { this.rcWs.close(); } catch (e) {}
        try { if (typeof this.rcWs.destroy === 'function') this.rcWs.destroy(); } catch (e) {}
        this.rcWs = null;
      }
      this.rcWsConnected = false;
      if (manual !== false) this.onRccwsDisconnected();
    },

    // ===== 心跳 =====

    rcStartPing: function () {
      this.rcStopPing();
      var self = this;
      this.rcPingTimer = setInterval(function () {
        if (self.rcWsConnected) self.rcSend('ping', {});
      }, RCCWS_PING_INTERVAL_MS);
    },

    rcStopPing: function () {
      if (this.rcPingTimer) { clearInterval(this.rcPingTimer); this.rcPingTimer = null; }
    },

    // ===== 帧收发（echo 关联）=====

    rcSend: function (action, params) {
      var frame = { action: action, params: params || {}, echo: '' };
      this.rcEchoSeq += 1;
      var echo = 'e' + this.rcEchoSeq;
      frame.echo = echo;
      if (this.backgroundMode) {
        // 后台模式：帧交给 desktop 后台引擎发送（下行帧由引擎转回前台）；
        // ping 由引擎心跳负责，前台不再发。引擎断连时转发=静默丢弃
        // （气泡挂着、桥端永远收不到），必须和直连路径一样诚实返回失败
        if (action === 'ping') return '';
        if (!this.rcWsConnected) return '';
        this._notifyBgEngine('ws_send', { data: frame });
      } else {
        if (!this.rcWs || !this.rcWsConnected) return '';
        try {
          this.rcWs.send(JSON.stringify(frame));
        } catch (e) {
          return '';
        }
      }
      if (action !== 'ping') {
        var self = this;
        this.rcPendingEcho[echo] = {
          action: action,
          timer: setTimeout(function () {
            delete self.rcPendingEcho[echo];
            self.onRccwsRequestTimeout(action, echo);
          }, RCCWS_REQUEST_TIMEOUT_MS)
        };
      }
      return echo;
    },

    rcClearPendingEcho: function (echo) {
      var entry = this.rcPendingEcho[echo];
      if (entry) {
        if (entry.timer) clearTimeout(entry.timer);
        delete this.rcPendingEcho[echo];
      }
    },

    rcClearAllPending: function () {
      var keys = Object.keys(this.rcPendingEcho || {});
      for (var i = 0; i < keys.length; i++) this.rcClearPendingEcho(keys[i]);
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin（给 desktop.vue 使用，参考 qqBgMixin）
// 前台页开启后台模式后：连接由桌面持有，页面关闭/合盖后 turn 继续跑，
// final / ask 事件转桌面通知；前台打开时帧全量转发、通知自动清除。
// ============================================================================
export const rccBgMixin = {
  data: function () {
    return {
      rcBgEnabled: false,
      rcBgConnected: false,
      rcBgState: 'idle',
      rcBgStatusMessage: '',
      rcBgConnectTimer: null,
      rcBgReconnectTimer: null,
      rcBgWsTimer: null,
      rcBgPingTimer: null,
      rcBgRetryIndex: 0,
      rcBgGeneration: 0,
      rcBgManualStop: false,
      rcBgUnread: 0,
      _rcFgActive: false,
      _rcBgPushBound: false
    };
  },
  beforeDestroy: function () {
    this.stopRccwsBackground();
    // 引擎销毁前把实时仓冲盘（防抖缓冲可能还有未落条目）+ 水位落盘
    try { rcLiveFlushAll(this._rcLiveRec, this.$rcBgDbase); } catch (e) {}
    if (typeof $falcon !== 'undefined' && this._rcBgCmdHandler) {
      try { $falcon.off('rccws_bg_command', this._rcBgCmdHandler); } catch (e) {}
      this._rcBgCmdHandler = null;
    }
  },
  methods: {
    initRccwsBackground: function (bridgeModule) {
      if (!bridgeModule) return;
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;
      this.$rcBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                      : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      this.$rcBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
      if (!this.$rcBgDbase) return;
      try { this.rcBgEnabled = this.$rcBgDbase.read(RCCWS_BG_MODE_KEY) === true; } catch (e) {}
      if (this.rcBgEnabled) this.startRccwsBackground();
      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._rcBgCmdHandler = function (e) { self.handleRccwsBgCommand(e); };
        $falcon.on('rccws_bg_command', this._rcBgCmdHandler);
      }
    },

    handleRccwsBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;
      var d = payload.data || {};
      if (payload.action === 'enable_bg') {
        this.rcBgEnabled = true;
        this._writeBgMode(true);
        this.startRccwsBackground();
      } else if (payload.action === 'disable_bg') {
        this.rcBgEnabled = false;
        this._writeBgMode(false);
        this.stopRccwsBackground();
      } else if (payload.action === 'connect') {
        this.rcBgEnabled = true;
        this._writeBgMode(true);
        // 前台把最新配置推过来（设置页可能刚改过地址/令牌）；有变化才落盘
        var config = {};
        try { config = this.$rcBgDbase.read(RCCWS_DB_KEY) || {}; } catch (err) {}
        var cfgChanged = false;
        if (d.wsUrl && config.wsUrl !== d.wsUrl) { config.wsUrl = d.wsUrl; cfgChanged = true; }
        if (d.rcToken !== undefined && config.token !== d.rcToken) { config.token = d.rcToken; cfgChanged = true; }
        if (cfgChanged) {
          try { this.$rcBgDbase.write(RCCWS_DB_KEY, config); } catch (err) {}
        }
        // 连接健康且配置没变就不重启：每次打开页面都重建连接会让桥端 takeover
        // 重放两轮（系统提示翻倍、未答复 ask 重发→重复通知）
        if (this.rcBgConnected && !cfgChanged) {
          this._pushRccwsStateToFg();
          return;
        }
        this.startRccwsBackground();
      } else if (payload.action === 'disconnect') {
        this.stopRccwsBackground();
      } else if (payload.action === 'ws_send') {
        if (this.rcBgWs && this.rcBgConnected && d.data) {
          try { this.rcBgWs.send(JSON.stringify(d.data)); } catch (err) {}
        } else if (d.data) {
          // 静默丢弃 = 前台以为发出去了（气泡挂着、桥端永远收不到、6 分钟后
          // 才伪超时）。原样回一条带 echo 的 error 帧走下行通道，页面立刻按
          // 发送失败处理；顺带把真实连接态推回去（页面镜像可能已失灵）
          this._pushRccwsStateToFg();
          if (typeof $falcon !== 'undefined') {
            $falcon.trigger('rccws_bg_msg', { type: 'frame', frame: {
              post_type: 'error', echo: rcString(d.data.echo),
              code: 'bg_disconnected', message: '后台连接未就绪，消息未发出'
            } });
          }
        }
      } else if (payload.action === 'fg_opened') {
        this._rcFgActive = true;
        this.clearRccwsDesktopMessages();
        this._pushRccwsStateToFg();
      } else if (payload.action === 'fg_closed') {
        this._rcFgActive = false;
        this._rcFgActiveSid = ''; // 前台关了：回到「所有会话事件都推」的后台模式
      } else if (payload.action === 'set_active') {
        // 前台正在查看的会话：该会话的帧只转发不推通知，其他会话照推
        this._rcFgActiveSid = rcString(d.sid);
      }
    },

    _writeBgMode: function (val) {
      if (!this.$rcBgDbase) return;
      try { this.$rcBgDbase.write(RCCWS_BG_MODE_KEY, val === true); } catch (e) {}
    },

    clearRccwsDesktopMessages: function () {
      this.rcBgUnread = 0;
      clearDesktopNotifications(this, 'rccws');
    },

    // ===== 每会话状态（会话列表「运行中 / 未读」标记，本地持久化）=====
    // chaty 的 chatList 同款思路：后台引擎独守时维护，前台页打开时读取展示
    _readRccwsSessState: function () {
      var st = {};
      try { st = this.$rcBgDbase.read(RCCWS_SESS_STATE_KEY) || {}; } catch (e) {}
      return (st && typeof st === 'object' && !Array.isArray(st)) ? st : {};
    },
    _writeRccwsSessState: function (st) {
      if (!this.$rcBgDbase) return;
      try { this.$rcBgDbase.write(RCCWS_SESS_STATE_KEY, st); } catch (e) {}
    },
    _markRccwsSess: function (sid, patch, bumpUnread) {
      if (!sid) return;
      var st = this._readRccwsSessState();
      var e = st[sid] || { running: false, unread: 0, lastText: '', lastTime: 0 };
      if (patch && patch.running !== undefined) e.running = patch.running === true;
      if (patch && patch.lastText !== undefined) { e.lastText = patch.lastText; e.lastTime = Date.now(); }
      if (bumpUnread) e.unread = (parseInt(e.unread, 10) || 0) + 1;
      st[sid] = e;
      this._writeRccwsSessState(st);
    },

    _pushRccwsStateToFg: function () {
      if (!this._rcFgActive || typeof $falcon === 'undefined') return;
      $falcon.trigger('rccws_bg_state', {
        connected: this.rcBgConnected,
        state: this.rcBgState,
        statusMessage: this.rcBgStatusMessage
      });
    },

    startRccwsBackground: function () {
      if (!this.$rcBgFetch || !this.$rcBgDbase) {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = '后台连接组件不可用';
        return;
      }
      this.stopRccwsBackground(false);

      var config = {};
      try { config = this.$rcBgDbase.read(RCCWS_DB_KEY) || {}; } catch (e) {}
      var url = rcString(config.wsUrl).trim();
      var token = rcString(config.token).trim();
      if (!/^wss?:\/\//i.test(url)) {
        this.rcBgState = 'config_error';
        this.rcBgStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        this._pushRccwsStateToFg();
        return;
      }
      if (!this.$rcBgFetch.WebSocket) {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      url += (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(token);
      this.rcBgManualStop = false;
      this.rcBgState = this.rcBgRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.rcBgStatusMessage = '';
      var generation = ++this.rcBgGeneration;
      try {
        this.rcBgWs = new this.$rcBgFetch.WebSocket(url, [], { verifySSL: false });
        this.rcBgConnected = false;
        this._rcBgPushBound = false;
        this._resetRccwsBgLoopTimers();
        var self = this;
        this.rcBgConnectTimer = setTimeout(function () {
          self.rcBgConnectTimer = null;
          if (generation !== self.rcBgGeneration || self.rcBgConnected || self.rcBgManualStop) return;
          self.rcBgState = 'timeout';
          self.rcBgStatusMessage = '后台连接超时';
          self.stopRccwsBackground(false);
          self.scheduleRccwsBgReconnect();
        }, 10000);
        this._pushRccwsStateToFg();
      } catch (e) {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = '后台连接创建失败';
        this.scheduleRccwsBgReconnect();
      }
    },

    _resetRccwsBgLoopTimers: function () {
      if (this.rcBgWsTimer) { clearInterval(this.rcBgWsTimer); this.rcBgWsTimer = null; }
      if (!this.rcBgWs) {
        this._rcBgPushBound = false;
        return;
      }
      // 原生推送可用则绑定事件回调，否则退回轮询（跟随 qqBgMixin）
      if (typeof this.rcBgWs.setEventCallback === 'function') {
        if (this._rcBgPushBound) return;
        var that = this;
        this.rcBgWs.setEventCallback(function (events) { that._consumeRccwsBgEvents(events); });
        this._rcBgPushBound = true;
        return;
      }
      var self = this;
      this.rcBgWsTimer = setInterval(function () { self.pollRccwsBg(); }, 400);
    },

    stopRccwsBackground: function (manual) {
      try { rcLiveFlushAll(this._rcLiveRec, this.$rcBgDbase); } catch (e) {}
      if (manual !== false) {
        this.rcBgManualStop = true;
        this.rcBgState = 'stopped';
        this.rcBgGeneration += 1;
      }
      if (this.rcBgConnectTimer) { clearTimeout(this.rcBgConnectTimer); this.rcBgConnectTimer = null; }
      if (this.rcBgReconnectTimer) { clearTimeout(this.rcBgReconnectTimer); this.rcBgReconnectTimer = null; }
      if (this.rcBgWsTimer) { clearInterval(this.rcBgWsTimer); this.rcBgWsTimer = null; }
      if (this.rcBgPingTimer) { clearInterval(this.rcBgPingTimer); this.rcBgPingTimer = null; }
      this._rcBgPushBound = false;
      if (this.rcBgWs) {
        try { this.rcBgWs.close(); } catch (e) {}
        try { if (typeof this.rcBgWs.destroy === 'function') this.rcBgWs.destroy(); } catch (e) {}
        this.rcBgWs = null;
      }
      this.rcBgConnected = false;
      this._pushRccwsStateToFg();
    },

    scheduleRccwsBgReconnect: function () {
      if (!this.rcBgEnabled || this.rcBgManualStop || this.rcBgState === 'auth_error' || this.rcBgReconnectTimer) return;
      var delays = [1000, 2000, 5000, 10000, 30000];
      var delay = delays[Math.min(this.rcBgRetryIndex, delays.length - 1)];
      this.rcBgRetryIndex += 1;
      this.rcBgState = 'reconnecting';
      var generation = this.rcBgGeneration;
      var self = this;
      this.rcBgReconnectTimer = setTimeout(function () {
        self.rcBgReconnectTimer = null;
        if (generation !== self.rcBgGeneration || self.rcBgManualStop || !self.rcBgEnabled) return;
        self.startRccwsBackground();
      }, delay);
      this._pushRccwsStateToFg();
    },

    markRccwsBgConnected: function () {
      if (this.rcBgConnectTimer) { clearTimeout(this.rcBgConnectTimer); this.rcBgConnectTimer = null; }
      this.rcBgConnected = true;
      this.rcBgState = 'connected';
      this.rcBgStatusMessage = '';
      this.rcBgRetryIndex = 0;
      // 连接即一次性增量同步：各会话只补水位之后的内容（marks 从盘上水位表来），
      // attach 当前会话（接管 + 未答 ask 重发 + turn 状态）；之后广播实时记账
      var sid = '';
      try { sid = rcString((this.$rcBgDbase.read(RCCWS_DB_KEY) || {}).currentSession); } catch (e) {}
      if (this.rcBgWs) {
        try {
          if (!this._rcLiveRec) {
            this._rcLiveRec = rcLiveNew();
            this._rcLiveRec.wm = rcReadLocalMid(this.$rcBgDbase);
            // 引擎常先于页面连上（App 冷启即带 marks 同步）：存量水位先核验
            // 再上表——旧版盲写的越界水位在这是最后一次回夹机会
            try { rcWmVerifyAll(this.$rcBgDbase, this._rcLiveRec); } catch (e) {}
          }
          var params = { marks: this._rcLiveRec.wm || {} };
          if (sid) params.attach = sid;
          this.rcBgWs.send(JSON.stringify({ action: 'sessions.sync', params: params, echo: 'bg_sync' }));
        } catch (e) {}
      }
      // 心跳保活
      var self = this;
      if (this.rcBgPingTimer) clearInterval(this.rcBgPingTimer);
      this.rcBgPingTimer = setInterval(function () {
        if (self.rcBgWs && self.rcBgConnected) {
          try { self.rcBgWs.send(JSON.stringify({ action: 'ping', params: {}, echo: 'bg_ping' })); } catch (e) {}
        }
      }, 25000);
      this._pushRccwsStateToFg();
    },

    pollRccwsBg: function () {
      if (!this.rcBgWs) return;
      var events = [];
      try { events = this.rcBgWs.poll() || []; } catch (e) { return; }
      this._consumeRccwsBgEvents(events);
    },

    _consumeRccwsBgEvents: function (events) {
      if (!this.rcBgWs) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          this.handleRccwsBgEvent(events[i]);
        }
        var st = this.rcBgWs.getReadyState();
        if (st === 1 && !this.rcBgConnected) {
          this.markRccwsBgConnected();
        } else if (st === 3 && this.rcBgConnected) {
          this.rcBgConnected = false;
          this._pushRccwsStateToFg();
          this.scheduleRccwsBgReconnect();
        }
      } catch (e) {}
    },

    handleRccwsBgEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.rcBgConnected) this.markRccwsBgConnected(); return; }
      if (evt.type === 'error') {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = '后台 WebSocket 网络错误';
        return;
      }
      if (evt.type === 'close') {
        this.rcBgConnected = false;
        var code = Number(evt.code) || 0;
        if (code === 1008 || code === 4001 || code === 4003 || code === 401 || code === 403) {
          this.rcBgState = 'auth_error';
          this.rcBgStatusMessage = '服务端拒绝令牌';
          this.rcBgManualStop = true;
        } else {
          this.rcBgState = 'network_error';
          this.scheduleRccwsBgReconnect();
        }
        this._pushRccwsStateToFg();
        return;
      }
      if (evt.type === 'message' && evt.data) {
        var frame = rcParseFrame(evt.data);
        if (frame) this._handleRccwsBgFrame(frame);
      }
    },

    // 桌面通知（ask 含 ask_id 去重：重连 resume 时桥端会重发未答复的 ask，
    // 同一 ask_id 只提醒一次，否则每次网络抖动都重复弹「请求权限」）
    _notifyRccwsEvent: function (frame) {
      var type = rcString(frame.post_type);
      if (type === 'ask') {
        var askId = rcString(frame.ask_id);
        if (askId && this._rcSeenAsks && this._rcSeenAsks[askId]) return;
        if (askId) {
          if (!this._rcSeenAsks) this._rcSeenAsks = {};
          var seen = this._rcSeenAsks;
          seen[askId] = Date.now();
          var keys = Object.keys(seen);
          if (keys.length > 50) {
            keys.sort(function (a, b) { return seen[a] - seen[b]; });
            for (var dk = 0; dk < keys.length - 50; dk++) delete seen[keys[dk]];
          }
        }
        var isQuestion = rcString(frame.tool_name) === 'AskUserQuestion';
        pushDesktopNotification(this, {
          title: isQuestion ? '● Claude 在提问' : '● Claude 请求权限',
          desc: rcString(frame.tool_name) + ' 等待确认',
          avatarUrl: rcNotifyIcon(this),
          color: '#e0b04b',
          route: 'rccws',
          _mergeKey: 'rccws_' + rcString(frame.session_id)
        });
      } else if (type === 'final') {
        pushDesktopNotification(this, {
          title: '● Claude 任务完成',
          desc: rcString(frame.text).replace(/\s+/g, ' ').slice(0, 60) || '本轮已结束',
          avatarUrl: rcNotifyIcon(this),
          color: '#d97757',
          route: 'rccws',
          _mergeKey: 'rccws_' + rcString(frame.session_id)
        });
      }
    },

    _handleRccwsBgFrame: function (frame) {
      var type = rcString(frame.post_type);
      // 前台开着：全量转发给页面（页面自己实时记账当前/非当前会话）；
      // 正在看的会话不推通知，但其他会话的完成/提问仍要推
      // （QQ 多会话：聊着 B，A 完成了也得提醒）
      if (this._rcFgActive) {
        if (typeof $falcon !== 'undefined') {
          $falcon.trigger('rccws_bg_msg', { type: 'frame', frame: frame });
        }
        var fgSid = rcString(frame.session_id);
        if ((type === 'final' || type === 'ask') && fgSid
            && fgSid !== rcString(this._rcFgActiveSid)) {
          this._notifyRccwsEvent(frame);
        }
        return;
      }
      // 后台独守：内容帧实时记账（所有会话——页面没开，没人渲染，
      // 记账是唯一记录；含增量同步的 history 回包直接合仓）+ 答复映射
      var bgSid = rcString(frame.session_id);
      if (this._rcLiveRec && bgSid && this.$rcBgDbase) {
        rcLiveRecordFrame(this.$rcBgDbase, this._rcLiveRec, bgSid, type, frame);
        rcLiveRecordAux(this.$rcBgDbase, type, frame);
      }
      // 任务完成 / 等待确认 → 桌面通知；同时维护会话状态标记
      if (type === 'delta' || type === 'tool_activity' || type === 'thinking' || type === 'cc_msg') {
        this._markRccwsSess(rcString(frame.session_id), { running: true });
        return;
      }
      if (type === 'final') {
        this.rcBgUnread += 1;
        this._markRccwsSess(rcString(frame.session_id),
          { running: false, lastText: rcString(frame.text).replace(/\s+/g, ' ').slice(0, 60) || '本轮已结束' }, true);
        this._notifyRccwsEvent(frame);
      } else if (type === 'turn_aborted') {
        this._markRccwsSess(rcString(frame.session_id), { running: false });
      } else if (type === 'ask') {
        this.rcBgUnread += 1;
        this._markRccwsSess(rcString(frame.session_id), { running: true }, true);
        this._notifyRccwsEvent(frame);
      }
    }
  }
};

export {
  rccwsMixin,
  rcString,
  rcShortId,
  rcSummarizeInput,
  rcNormalizeQuestions,
  rcBuildQuestionAnswers,
  rcParseFrame,
  rcNormalizeMsgForStore,
  rcMsgReadWindow,
  rcMsgNormalizeMeta,
  rcMsgMetaKey,
  rcMsgAppend,
  rcMsgClear,
  rcLiveNew,
  rcLiveSeen,
  rcLiveNoteMid,
  rcLiveAlignMid,
  rcWmSafeWrite,
  rcWmVerifyAll,
  rcIsMidId,
  rcLivePush,
  rcLiveFlush,
  rcLiveFlushAll,
  rcLiveRecordFrame,
  rcLiveRecordAux,
  rcStoreAlignMerge,
  rcReadLocalMid,
  rcWriteLocalMid,
  rcReadAskAns,
  rcWriteAskAns,
  rcReadTextFix,
  rcWriteTextFix,
  rcApplyTextFix,
  RCCWS_DB_KEY,
  RCCWS_BG_MODE_KEY,
  RCCWS_MAX_HISTORY,
  RCCWS_SESS_STATE_KEY,
  RCCWS_LOCAL_MID_KEY,
  RCCWS_ASK_ANS_KEY,
  RCCWS_TEXT_FIX_KEY
};
