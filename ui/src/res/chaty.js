// chaty.js - Chaty 专用前后台 Mixin
import { CHATY_WS_URL, normalizeChatyAvatarUrl, createChatyAvatarProxyUrl, resolveChatyAvatarUrl, openKeyboard, pushDesktopNotification, clearDesktopNotifications } from './base.js';
import { readDesktopActivity, readDesktopRuntimeStatus } from './activity-status.js';
import {
  CHATY_OUTBOX_LIMIT,
  CHATY_OUTBOX_ACK_TIMEOUT_MS,
  listChatyOutboxRecords,
  readChatyOutboxRecord,
  writeChatyOutboxRecord,
  removeChatyOutboxRecord,
  recoverChatyOutboxRecord,
  mergeChatyOutboxMessages,
  outboxStateToMessageStatus,
  appendChatyOutboxLog
} from './chaty_outbox.js';

const CHATY_HEARTBEAT_INTERVAL = 15000;
const CHATY_STATUS_CACHE_TTL = 5000;
const CHATY_HEALTH_IDLE_THRESHOLD = 45000;
const CHATY_HEALTH_CHECK_INTERVAL = 5000;
const CHATY_HEALTH_REQUEST_TIMEOUT = 15000;
const CHATY_AUTH_TIMEOUT = 20000;
const CHATY_CONNECT_THROTTLE_MS = 5000;
const CHATY_RECONNECT_BASE_DELAY = 8000;
const CHATY_RECONNECT_MAX_DELAY = 180000;
const CHATY_RECONNECT_STABLE_THRESHOLD = 60000;
const CHATY_RECONNECT_MIN_UNSTABLE_DELAY = 20000;
const CHATY_ONLINE_STATUS_MIN_INTERVAL = 1000;
const CHATY_MESSAGE_SHARD_SIZE = 200;
const CHATY_MESSAGE_WINDOW_SHARDS = 2;
const CHATY_MESSAGE_PREVIEW_LIMIT = 240;
const CHATY_POPUP_NOTICE_MAX_DESC = 120;
const CHATY_TRANSPORT_PREFIX = 'data:image/jpeg;base64,';
const CHATY_TRANSPORT_NONCE_SIZE = 8;
const CHATY_TRANSPORT_TAG_SIZE = 4;
const CHATY_BATTERY_SPLIT = '__CHATY_SPLIT__';
const CHATY_MEME_LABEL_MAP = {
  scared: '吓一跳',
  sob: '呜呜',
  wow: '哇',
  hmph: '哼',
  shy: '害羞',
  hug: '抱抱',
  speechless: '无语',
  peek: '暗中观察',
  angry: '生气',
  confused: '疑惑',
  awkward: '额'
};

function limitChatyPreviewText(text) {
  var s = String(text || '');
  if (s.length <= CHATY_MESSAGE_PREVIEW_LIMIT) return s;
  return s.slice(0, CHATY_MESSAGE_PREVIEW_LIMIT) + '…';
}

function hasChatyRichTextMarkers(text) {
  var s = String(text || '');
  return s.indexOf('[CQ:') >= 0 || /\[chaty_meme:/i.test(s) || s.indexOf('http://') >= 0 || s.indexOf('https://') >= 0;
}

function limitChatyPopupDesc(text) {
  var s = String(text || '');
  if (s.length <= CHATY_POPUP_NOTICE_MAX_DESC) return s;
  return s.slice(0, CHATY_POPUP_NOTICE_MAX_DESC) + '…';
}

function getChatyMemePartById(id) {
  var key = String(id || '').trim().toLowerCase();
  if (!key) return null;
  var label = CHATY_MEME_LABEL_MAP[key];
  if (!label) return null;
  return { type: 'meme', id: key, label: label };
}

function chatyMessageHasMention(message, selfId) {
  var targetId = String(selfId || '');
  if (Array.isArray(message)) {
    for (var i = 0; i < message.length; i++) {
      var seg = message[i];
      if (!seg || seg.type !== 'at') continue;
      var qq = String((seg.data && seg.data.qq) || '');
      if (qq === 'all') return true;
      if (targetId && qq === targetId) return true;
    }
    return false;
  }
  var text = String(message || '');
  if (!text) return false;
  if (text.indexOf('[CQ:at,qq=all') >= 0) return true;
  if (targetId && text.indexOf('[CQ:at,qq=' + targetId) >= 0) return true;
  return false;
}
function getShellOutput(result) {
  if (result === null || result === undefined) return '';
  if (typeof result === 'string') return result;
  if (result && typeof result.output === 'string') return result.output;
  if (result && typeof result.stdout === 'string') return result.stdout;
  return '';
}

function getChatyShell(ctx) {
  return (ctx && (ctx.$qqShell || ctx.$chatyBgShell || ctx.shell || ctx.Shell)) || null;
}

function normalizeBatteryStatus(value) {
  var text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.replace(/[^0-9A-Za-z _/-]/g, '').slice(0, 32);
}

function normalizeMacAddress(value) {
  var text = String(value || '').trim().toLowerCase();
  if (!text) return '';
  var hex = '';
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f')) hex += ch;
    else if (ch === ':' || ch === '-' || ch === '.' || ch === ' ') {}
    else return '';
  }
  if (hex.length !== 12) return '';
  return hex.slice(0, 2) + ':' + hex.slice(2, 4) + ':' + hex.slice(4, 6) + ':' + hex.slice(6, 8) + ':' + hex.slice(8, 10) + ':' + hex.slice(10, 12);
}

function readLocalMacAddress(ctx) {
  var shell = getChatyShell(ctx);
  if (!shell) return '';
  try {
    if (typeof shell.getWlan0Address === 'function') {
      var addr = normalizeMacAddress(shell.getWlan0Address() || '');
      if (addr) return addr;
    }
  } catch (e) {}
  if (!shell.exec) return '';
  try {
    var res = shell.exec('cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null');
    return normalizeMacAddress(getShellOutput(res).trim());
  } catch (e2) {
    return '';
  }
}

function resolveLocalMacAddressAsync(ctx, done) {
  var cb = typeof done === 'function' ? done : function () {};
  var shell = getChatyShell(ctx);
  var finished = false;
  var finish = function (value) {
    if (finished) return;
    finished = true;
    cb(normalizeMacAddress(value || ''));
  };
  if (!shell) {
    finish('');
    return;
  }
  try {
    if (typeof shell.getWlan0Address === 'function') {
      var result = shell.getWlan0Address();
      if (result && typeof result.then === 'function') {
        result.then(function (value) {
          var addr = normalizeMacAddress(value || '');
          if (addr) finish(addr);
          else finish(readLocalMacAddress(ctx));
        }).catch(function () {
          finish(readLocalMacAddress(ctx));
        });
        return;
      }
      var syncAddr = normalizeMacAddress(result || '');
      if (syncAddr) {
        finish(syncAddr);
        return;
      }
    }
  } catch (e) {}
  finish(readLocalMacAddress(ctx));
}

function applyChatyIdentityConfig(config, token) {
  var normalized = normalizeMacAddress(token || '');
  if (!normalized) return false;
  var changed = false;
  if (config.wsToken !== normalized) {
    config.wsToken = normalized;
    changed = true;
  }
  if (config.transportMac !== normalized) {
    config.transportMac = normalized;
    changed = true;
  }
  if (!config.selfId) {
    config.selfId = normalized;
    changed = true;
  }
  if (!config.selfNick) {
    var rawMac = normalized.replace(/:/g, '');
    config.selfNick = rawMac.length >= 4 ? rawMac.slice(-4) : (rawMac || 'User');
    changed = true;
  }
  return changed;
}

function tryShellCat(shell, path) {
  if (!shell || !shell.exec || !path) return '';
  try {
    var res = shell.exec('cat ' + String(path));
    return getShellOutput(res).trim();
  } catch (e) {
    return '';
  }
}

async function readBatteryInfoAsync(ctx) {
  var shell = getChatyShell(ctx);
  if (!shell) return { level: -1, status: '' };
  if (typeof shell.getBatteryInfoAsync === 'function') {
    try {
      var res = await shell.getBatteryInfoAsync();
      return { level: res.level, status: normalizeBatteryStatus(res.status) };
    } catch(e) {}
  }
  return readBatteryInfo(ctx);
}

function readBatteryInfo(ctx) {
  var shell = getChatyShell(ctx);
  if (!shell || !shell.exec) return { level: -1, status: '' };
  var dirs = [
    '/sys/devices/platform/ff200000.i2c/i2c-0/0-0020/rk817-battery/power_supply/battery',
    '/sys/class/power_supply/battery',
    '/sys/class/power_supply/BAT0',
    '/sys/class/power_supply/maxfg'
  ];
  for (var i = 0; i < dirs.length; i++) {
    var cap = tryShellCat(shell, dirs[i] + '/capacity');
    var mm = String(cap || '').match(/(\d{1,3})/);
    if (!mm) continue;
    var level = parseInt(mm[1], 10);
    if (isNaN(level)) continue;
    if (level < 0) continue;
    if (level > 100) level = 100;
    var st = tryShellCat(shell, dirs[i] + '/status');
    return { level: level, status: normalizeBatteryStatus(st) };
  }
  try {
    var res = shell.exec('sh -c "for d in /sys/devices/platform/ff200000.i2c/i2c-0/0-0020/rk817-battery/power_supply/battery /sys/class/power_supply/battery /sys/class/power_supply/BAT0 /sys/class/power_supply/maxfg; do if [ -f \\"$d/capacity\\" ]; then cat \\"$d/capacity\\"; echo ' + CHATY_BATTERY_SPLIT + '; if [ -f \\"$d/status\\" ]; then cat \\"$d/status\\"; fi; exit 0; fi; done"');
    var out = getShellOutput(res).trim();
    var parts = out.split(CHATY_BATTERY_SPLIT);
    var m = String(parts[0] || '').match(/(\d{1,3})/);
    var level2 = -1;
    if (m) level2 = parseInt(m[1], 10);
    if (isNaN(level2) || level2 < 0) return { level: -1, status: '' };
    if (level2 > 100) level2 = 100;
    return { level: level2, status: normalizeBatteryStatus(parts.length > 1 ? parts[1] : '') };
  } catch (e) {
    return { level: -1, status: '' };
  }
}

function readChatyRuntimeStatus(ctx) {
  var runtime = readDesktopRuntimeStatus(ctx);
  if (runtime && typeof runtime === 'object' && runtime.status) {
    return String(runtime.status || '').trim();
  }
  var activity = readDesktopActivity(ctx);
  var activityPriority = parseInt((activity && activity.priority) || 0, 10) || 0;
  if (activity && activity.active !== false && activityPriority >= 100 && activity.label) {
    return String(activity.label || '').trim();
  }
  var dbase = (ctx && (ctx.$chatyBgDbase || ctx.$Dbase || ctx.$qqDbase)) || null;
  if (dbase && typeof dbase.read === 'function') {
    try {
      var playerState = dbase.read('desktop_player_state');
      if (playerState && playerState.playing) return '听歌ing';
    } catch (e) {}
  }
  if (activity && activity.active !== false && activityPriority > 0 && activity.label) {
    return String(activity.label || '').trim();
  }
  return '';
}

function utf8EncodeBytes(text) {
  var encoded = unescape(encodeURIComponent(String(text || '')));
  var out = new Uint8Array(encoded.length);
  for (var i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i) & 255;
  return out;
}

function utf8DecodeBytes(bytes) {
  var chars = [];
  var batchSize = 8192;
  for (var i = 0; i < bytes.length; i += batchSize) {
    var chunk = [];
    for (var j = i; j < i + batchSize && j < bytes.length; j++) {
      chunk.push(String.fromCharCode(bytes[j] & 255));
    }
    chars.push(chunk.join(''));
  }
  return decodeURIComponent(escape(chars.join('')));
}

function concatByteArrays(chunks) {
  var total = 0;
  for (var i = 0; i < chunks.length; i++) total += chunks[i].length;
  var out = new Uint8Array(total);
  var offset = 0;
  for (var i = 0; i < chunks.length; i++) {
    var chunk = chunks[i];
    for (var j = 0; j < chunk.length; j++) out[offset++] = chunk[j] & 255;
  }
  return out;
}

function fnv1a32Bytes(bytes) {
  var hash = 2166136261;
  for (var i = 0; i < bytes.length; i++) {
    hash ^= (bytes[i] & 255);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function rc4Bytes(keyBytes, dataBytes) {
  if (!keyBytes || keyBytes.length === 0) throw new Error('empty transport key');
  var s = new Uint8Array(256);
  for (var i = 0; i < 256; i++) s[i] = i;
  var j = 0;
  for (var n = 0; n < 256; n++) {
    j = (j + s[n] + keyBytes[n % keyBytes.length]) & 255;
    var tmp = s[n];
    s[n] = s[j];
    s[j] = tmp;
  }
  var out = new Uint8Array(dataBytes.length);
  var i2 = 0;
  var j2 = 0;
  for (var x = 0; x < dataBytes.length; x++) {
    i2 = (i2 + 1) & 255;
    j2 = (j2 + s[i2]) & 255;
    var t = s[i2];
    s[i2] = s[j2];
    s[j2] = t;
    var k = s[(s[i2] + s[j2]) & 255];
    out[x] = (dataBytes[x] ^ k) & 255;
  }
  return out;
}

function base64EncodeBytes(bytes) {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var out = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var b1 = bytes[i] & 255;
    var b2 = i + 1 < bytes.length ? (bytes[i + 1] & 255) : 0;
    var b3 = i + 2 < bytes.length ? (bytes[i + 2] & 255) : 0;
    var triple = (b1 << 16) | (b2 << 8) | b3;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += (i + 1 < bytes.length) ? chars[(triple >> 6) & 63] : '=';
    out += (i + 2 < bytes.length) ? chars[triple & 63] : '=';
  }
  return out;
}

function base64DecodeBytes(text) {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var table = {};
  for (var i = 0; i < chars.length; i++) table[chars.charAt(i)] = i;
  var clean = String(text || '').replace(/[^A-Za-z0-9+/=]/g, '');
  var outLength = (clean.length * 3) / 4;
  if (clean.charAt(clean.length - 1) === '=') outLength--;
  if (clean.charAt(clean.length - 2) === '=') outLength--;
  var out = new Uint8Array(Math.max(0, outLength));
  var offset = 0;
  for (var p = 0; p < clean.length; p += 4) {
    var c1 = clean.charAt(p);
    var c2 = clean.charAt(p + 1);
    var c3 = clean.charAt(p + 2);
    var c4 = clean.charAt(p + 3);
    if (!c1 || !c2) break;
    var e1 = table[c1];
    var e2 = table[c2];
    var e3 = c3 === '=' ? 0 : table[c3];
    var e4 = c4 === '=' ? 0 : table[c4];
    var triple = (e1 << 18) | (e2 << 12) | (e3 << 6) | e4;
    out[offset++] = (triple >> 16) & 255;
    if (c3 !== '=') out[offset++] = (triple >> 8) & 255;
    if (c4 !== '=') out[offset++] = triple & 255;
  }
  return out;
}

function buildTransportTag(password, nonceBytes, plainBytes) {
  var all = concatByteArrays([utf8EncodeBytes(String(password || '')), nonceBytes, plainBytes]);
  var hash = fnv1a32Bytes(all);
  return [
    (hash >>> 24) & 255,
    (hash >>> 16) & 255,
    (hash >>> 8) & 255,
    hash & 255
  ];
}

function randomNonceBytes() {
  var out = [];
  for (var i = 0; i < CHATY_TRANSPORT_NONCE_SIZE; i++) out.push(Math.floor(Math.random() * 256) & 255);
  return out;
}

function transportEncryptObject(payload, password) {
  var plainBytes = utf8EncodeBytes(JSON.stringify(payload));
  var nonceBytes = randomNonceBytes();
  var keyBytes = concatByteArrays([utf8EncodeBytes(String(password || '') + '|'), nonceBytes]);
  var cipherBytes = rc4Bytes(keyBytes, plainBytes);
  var packetBytes = concatByteArrays([nonceBytes, buildTransportTag(password, nonceBytes, plainBytes), cipherBytes]);
  return CHATY_TRANSPORT_PREFIX + base64EncodeBytes(packetBytes);
}

function transportDecodeRaw(raw, password) {
  if (typeof raw !== 'string') throw new Error('invalid packet type');
  if (raw.indexOf(CHATY_TRANSPORT_PREFIX) !== 0) return JSON.parse(raw);
  var packetBytes = base64DecodeBytes(raw.slice(CHATY_TRANSPORT_PREFIX.length));
  if (packetBytes.length < CHATY_TRANSPORT_NONCE_SIZE + CHATY_TRANSPORT_TAG_SIZE) throw new Error('transport packet too short');
  var nonceBytes = packetBytes.slice(0, CHATY_TRANSPORT_NONCE_SIZE);
  var tagBytes = packetBytes.slice(CHATY_TRANSPORT_NONCE_SIZE, CHATY_TRANSPORT_NONCE_SIZE + CHATY_TRANSPORT_TAG_SIZE);
  var cipherBytes = packetBytes.slice(CHATY_TRANSPORT_NONCE_SIZE + CHATY_TRANSPORT_TAG_SIZE);
  var keyBytes = concatByteArrays([utf8EncodeBytes(String(password || '') + '|'), nonceBytes]);
  var plainBytes = rc4Bytes(keyBytes, cipherBytes);
  var expectedTag = buildTransportTag(password, nonceBytes, plainBytes);
  for (var i = 0; i < CHATY_TRANSPORT_TAG_SIZE; i++) {
    if ((tagBytes[i] & 255) !== (expectedTag[i] & 255)) throw new Error('transport tag mismatch');
  }
  return JSON.parse(utf8DecodeBytes(plainBytes));
}

function pruneProcessedMsgIds(store) {
  var keys = Object.keys(store || {});
  if (keys.length <= 1000) return;
  for (var i = 0; i < keys.length - 500; i++) delete store[keys[i]];
}

function markProcessedMsgId(store, msgId) {
  if (msgId === undefined || msgId === null || msgId === '') return;
  store[String(msgId)] = true;
  pruneProcessedMsgIds(store);
}

function generateChatyRandomPassword(length) {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  var size = typeof length === 'number' && length > 0 ? Math.floor(length) : 32;
  var out = '';
  for (var i = 0; i < size; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function readChatyConfig(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return {};
  try {
    var cfg = dbase.read('chaty_ws_config');
    if (cfg && typeof cfg === 'object') return cfg;
  } catch (e) {}
  return {};
}

function writeChatyConfig(dbase, patch) {
  if (!dbase || typeof dbase.write !== 'function') return patch || {};
  var cfg = readChatyConfig(dbase);
  var next = {};
  var k = '';
  for (k in cfg) {
    if (cfg.hasOwnProperty(k)) next[k] = cfg[k];
  }
  patch = patch || {};
  for (k in patch) {
    if (patch.hasOwnProperty(k) && patch[k] !== undefined) next[k] = patch[k];
  }
  try { dbase.write('chaty_ws_config', next); } catch (e) {}
  return next;
}

function buildChatyMessageStoreKey(chatType, chatId) {
  return 'chaty_msg_' + chatType + '_' + chatId;
}

function buildChatyMessageMetaKey(chatType, chatId) {
  return buildChatyMessageStoreKey(chatType, chatId) + '__meta';
}

function buildChatyMessageShardKey(chatType, chatId, shardIndex) {
  return buildChatyMessageStoreKey(chatType, chatId) + '__part_' + shardIndex;
}

function normalizeChatyMessageMeta(meta) {
  var raw = meta && typeof meta === 'object' ? meta : {};
  var latestShard = parseInt(raw.latestShard, 10);
  var totalMessages = parseInt(raw.totalMessages, 10);
  if (isNaN(latestShard)) latestShard = -1;
  if (isNaN(totalMessages) || totalMessages < 0) totalMessages = 0;
  return {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: latestShard,
    totalMessages: totalMessages,
    updatedAt: raw.updatedAt || Date.now()
  };
}

function splitChatyMessageShards(messages) {
  var list = Array.isArray(messages) ? messages : [];
  var out = [];
  for (var i = 0; i < list.length; i += CHATY_MESSAGE_SHARD_SIZE) {
    out.push(list.slice(i, i + CHATY_MESSAGE_SHARD_SIZE));
  }
  return out;
}

function writeChatyMessageMeta(dbase, chatType, chatId, meta) {
  if (!dbase || typeof dbase.write !== 'function') return normalizeChatyMessageMeta(meta);
  var next = normalizeChatyMessageMeta(meta);
  try { dbase.write(buildChatyMessageMetaKey(chatType, chatId), next); } catch (e) {}
  return next;
}

function ensureChatyMessageMeta(dbase, chatType, chatId) {
  if (!dbase || typeof dbase.read !== 'function') return normalizeChatyMessageMeta(null);
  try {
    var stored = dbase.read(buildChatyMessageMetaKey(chatType, chatId));
    if (stored && typeof stored === 'object' && stored.version === 2) {
      return normalizeChatyMessageMeta(stored);
    }
  } catch (e) {}

  var legacyKey = buildChatyMessageStoreKey(chatType, chatId);
  var legacy = [];
  try {
    var raw = dbase.read(legacyKey);
    if (Array.isArray(raw)) legacy = raw;
  } catch (e2) {}

  if (legacy.length > 0) {
    var chunks = splitChatyMessageShards(legacy);
    for (var i = 0; i < chunks.length; i++) {
      try { dbase.write(buildChatyMessageShardKey(chatType, chatId, i), chunks[i]); } catch (e3) {}
    }
    try { dbase.write(legacyKey, []); } catch (e4) {}
    return writeChatyMessageMeta(dbase, chatType, chatId, {
      version: 2,
      shardSize: CHATY_MESSAGE_SHARD_SIZE,
      latestShard: chunks.length - 1,
      totalMessages: legacy.length,
      updatedAt: Date.now()
    });
  }

  return writeChatyMessageMeta(dbase, chatType, chatId, {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: -1,
    totalMessages: 0,
    updatedAt: Date.now()
  });
}

function readChatyMessageShards(dbase, chatType, chatId, startShard, endShard) {
  var out = [];
  if (!dbase || typeof dbase.read !== 'function') return out;
  var start = parseInt(startShard, 10);
  var end = parseInt(endShard, 10);
  if (isNaN(start) || isNaN(end) || start > end || end < 0) return out;
  if (start < 0) start = 0;
  for (var i = start; i <= end; i++) {
    try {
      var shard = dbase.read(buildChatyMessageShardKey(chatType, chatId, i)) || [];
      if (Array.isArray(shard) && shard.length > 0) {
        out = out.concat(shard);
      }
    } catch (e) {}
  }
  return out;
}

function markChatyStoredMessageRecalled(dbase, chatType, chatId, messageId) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return false;
  var meta = ensureChatyMessageMeta(dbase, chatType, chatId);
  var idStr = String(messageId || '');
  var changed = false;
  for (var shardIndex = 0; shardIndex <= meta.latestShard; shardIndex++) {
    try {
      var shard = dbase.read(buildChatyMessageShardKey(chatType, chatId, shardIndex)) || [];
      if (!Array.isArray(shard)) continue;
      for (var i = 0; i < shard.length; i++) {
        var message = shard[i];
        if (!message || String(message.msgId || '') !== idStr || message.recalled) continue;
        message.recalled = true;
        message.text = '消息已撤回';
        message.parts = null;
        message.raw = '';
        shard.splice(i, 1, message);
        changed = true;
      }
      if (changed) dbase.write(buildChatyMessageShardKey(chatType, chatId, shardIndex), shard);
    } catch (e) {}
  }
  return changed;
}

function loadChatyMessageWindow(dbase, chatType, chatId, shardCount, endShardOverride) {
  var meta = ensureChatyMessageMeta(dbase, chatType, chatId);
  var latestShard = meta.latestShard;
  if (latestShard < 0) {
    return {
      messages: [],
      startShard: 0,
      endShard: -1,
      latestShard: -1,
      totalMessages: 0,
      hasOlder: false
    };
  }
  var count = parseInt(shardCount, 10);
  if (isNaN(count) || count <= 0) count = CHATY_MESSAGE_WINDOW_SHARDS;
  var endShard = endShardOverride === undefined || endShardOverride === null ? latestShard : parseInt(endShardOverride, 10);
  if (isNaN(endShard) || endShard < 0) endShard = latestShard;
  if (endShard > latestShard) endShard = latestShard;
  var startShard = Math.max(0, endShard - count + 1);
  return {
    messages: readChatyMessageShards(dbase, chatType, chatId, startShard, endShard),
    startShard: startShard,
    endShard: endShard,
    latestShard: latestShard,
    totalMessages: meta.totalMessages,
    hasOlder: startShard > 0
  };
}

function persistChatyLoadedMessageWindow(dbase, chatType, chatId, startShard, messages) {
  if (!dbase || typeof dbase.write !== 'function') {
    return normalizeChatyMessageMeta({
      latestShard: Array.isArray(messages) && messages.length > 0 ? 0 : -1,
      totalMessages: Array.isArray(messages) ? messages.length : 0
    });
  }
  var start = parseInt(startShard, 10);
  if (isNaN(start) || start < 0) start = 0;
  var list = Array.isArray(messages) ? messages : [];
  if (list.length === 0 && start === 0) {
    return writeChatyMessageMeta(dbase, chatType, chatId, {
      version: 2,
      shardSize: CHATY_MESSAGE_SHARD_SIZE,
      latestShard: -1,
      totalMessages: 0,
      updatedAt: Date.now()
    });
  }
  var chunks = splitChatyMessageShards(list);
  for (var i = 0; i < chunks.length; i++) {
    try { dbase.write(buildChatyMessageShardKey(chatType, chatId, start + i), chunks[i]); } catch (e) {}
  }
  return writeChatyMessageMeta(dbase, chatType, chatId, {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: chunks.length > 0 ? (start + chunks.length - 1) : (start - 1),
    totalMessages: start * CHATY_MESSAGE_SHARD_SIZE + list.length,
    updatedAt: Date.now()
  });
}

function persistChatyLoadedMessageWindowAtomic(dbase, chatType, chatId, startShard, messages) {
  if (!dbase || typeof dbase.writeAtomic !== 'function') return false;
  var start = parseInt(startShard, 10);
  if (isNaN(start) || start < 0) start = 0;
  var list = Array.isArray(messages) ? messages : [];
  var chunks = splitChatyMessageShards(list);
  try {
    for (var i = 0; i < chunks.length; i++) {
      if (dbase.writeAtomic(buildChatyMessageShardKey(chatType, chatId, start + i), chunks[i]) !== true) return false;
    }
    var meta = normalizeChatyMessageMeta({
      latestShard: chunks.length > 0 ? (start + chunks.length - 1) : (start - 1),
      totalMessages: start * CHATY_MESSAGE_SHARD_SIZE + list.length,
      updatedAt: Date.now()
    });
    return dbase.writeAtomic(buildChatyMessageMetaKey(chatType, chatId), meta) === true;
  } catch (e) {
    return false;
  }
}

function ensureChatyClientPassword(config) {
  var next = config && typeof config === 'object' ? config : {};
  if (typeof next.clientPassword === 'string' && next.clientPassword.length === 32) return false;
  next.clientPassword = generateChatyRandomPassword(32);
  return true;
}

function updateChatyStoredLastSeq(dbase, seq) {
  var n = parseInt(seq, 10);
  if (!dbase || !dbase.read || !dbase.write || isNaN(n) || n <= 0) return 0;
  var cfg = readChatyConfig(dbase);
  var last = parseInt(cfg.lastSeq, 10);
  if (!isNaN(last) && last >= n) return last;
  cfg.lastSeq = n;
  try { dbase.write('chaty_ws_config', cfg); } catch (e) {}
  return n;
}

function parseChatyCqParams(paramsStr) {
  var out = {};
  var list = String(paramsStr || '').split(',');
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    if (!item) continue;
    var idx = item.indexOf('=');
    if (idx < 0) continue;
    out[item.slice(0, idx)] = item.slice(idx + 1);
  }
  return out;
}

function buildChatyCqSegment(type, params) {
  var parts = [];
  for (var key in params) {
    if (!params.hasOwnProperty(key)) continue;
    parts.push(key + '=' + params[key]);
  }
  return '[CQ:' + type + ',' + parts.join(',') + ']';
}

function guessChatyMimeByPath(path) {
  var text = String(path || '').toLowerCase();
  if (/\.png($|\?)/.test(text)) return 'image/png';
  if (/\.gif($|\?)/.test(text)) return 'image/gif';
  if (/\.webp($|\?)/.test(text)) return 'image/webp';
  if (/\.bmp($|\?)/.test(text)) return 'image/bmp';
  return 'image/jpeg';
}

function isLocalImageSource(source) {
  var src = String(source || '');
  return src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0 || src.indexOf('./') === 0 || src.indexOf('../') === 0;
}

function quoteShellPath(path) {
  return "'" + String(path || '').replace(/'/g, "'\\''") + "'";
}

// ============================================================================
// 1. 前台 UI 交互 Mixin (给 chaty.vue 使用)
// ============================================================================
export const chatyMixin = {
  data: function () {
    return {
      wsUrl: '',
      wsToken: '',
      transportMac: '',
      wsConnected: false,
      selfId: '',
      selfNick: '',

      showSettings: false,
      activeTab: 'chats',

      currentChat: null,
      selectedMsg: null,

      chatList: [],
      groupList: [],
      friendList: [],

      messageStore: {},
      messageWindowState: {},
      messages: [],

      displayCount: 50,
      echoCounter: 0,
      processedMsgIds: {},
      pendingOutgoingByEcho: {},
      outboxRecords: [],
      localMessageSeed: 0,

      dbInitialized: false,
      loadingHistory: false,
      historyLoaded: false,

      desktopNoticeEnabled: true,
      
      _bgSyncActive: false,
      pendingImages: [],
      pendingDraftText: '',
      onlineUsers: {},
      onlineCount: 0,
      totalCount: 0,
      avatarLoadState: {},
      avatarSourceUsage: null
    };
  },

  computed: {
    displayedMessages: function () {
      if (!this.messages || this.messages.length === 0) return [];
      if (this.messages.length <= this.displayCount) return this.messages;
      return this.messages.slice(this.messages.length - this.displayCount);
    },
    hasMoreMessages: function () {
      return this.getRemainingHistoryCount() > 0;
    },
    loadMoreMessageCount: function () {
      return this.getRemainingHistoryCount();
    },
    canRecallSelectedMessage: function () {
      var message = this.selectedMsg;
      if (!message || !message.isSelf || !message.msgId || message.recalled || message.sendStatus === 'sending') return false;
      return Math.floor(Date.now() / 1000) - Number(message.time || 0) <= 120;
    }
  },

  beforeDestroy: function () {
    this._stopBgSync();
  },

  methods: {
    loadMoreMessages: function () {
      this.displayCount += 50;
    },

    initChatyBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;

      if (M) {
        var actualM = M.default ? M.default : M;
        this.$qqBridge = actualM;
        this.$qqFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$qqShell = (actualM.Shell && typeof actualM.Shell.exec === 'function') ? actualM.Shell : null;
        this.$qqDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                      : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }

      this.initDatabase();
      this.loadSettings();
      this.loadAllChatsFromDB();
    },

    initDatabase: function () {
      if (!this.$qqDbase || this.dbInitialized) return;
      try {
        var testRead = this.$qqDbase.read('chaty_db_init');
        if (!testRead) {
          this.$qqDbase.write('chaty_db_init', { initialized: true, version: 1 });
        }
        this.dbInitialized = true;
        this.reloadChatyOutboxRecords(true);
      } catch (e) {}
    },

    reloadChatyOutboxRecords: function (repair) {
      if (!this.$qqDbase) return [];
      var records = listChatyOutboxRecords(this.$qqDbase);
      var now = Date.now();
      for (var i = 0; i < records.length; i++) {
        var recovered = repair === true ? recoverChatyOutboxRecord(records[i], now) : records[i];
        if (repair === true && JSON.stringify(recovered) !== JSON.stringify(records[i])) {
          writeChatyOutboxRecord(this.$qqDbase, recovered);
        }
        records[i] = recovered;
      }
      this.outboxRecords = records;
      return records;
    },

    mergeChatyOutboxForChat: function (messages, chatType, chatId) {
      var records = this.reloadChatyOutboxRecords(false);
      return mergeChatyOutboxMessages(messages, records, chatType, chatId);
    },

    syncLocalMessageFromOutbox: function (localId) {
      var record = readChatyOutboxRecord(this.$qqDbase, localId);
      if (!record) {
        this.reloadChatyOutboxRecords(false);
        return false;
      }
      var key = record.chatType + '_' + record.chatId;
      var messages = this.messageStore[key] || this.loadMessagesFromDB(record.chatType, record.chatId);
      this.messageStore[key] = mergeChatyOutboxMessages(messages, [record], record.chatType, record.chatId);
      if (this.currentChat && this.currentChat.type === record.chatType && String(this.currentChat.id) === record.chatId) {
        this.messages = this.messageStore[key];
      }
      this.reloadChatyOutboxRecords(false);
      return true;
    },

    saveDesktopNoticeMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('chaty_desktop_notice_enabled', this.desktopNoticeEnabled !== false); } catch(e) {}
    },

    loadDesktopNoticeMode: function () {
      if (!this.$qqDbase) return;
      try {
        var val = this.$qqDbase.read('chaty_desktop_notice_enabled');
        this.desktopNoticeEnabled = (val !== false);
      } catch(e) {
        this.desktopNoticeEnabled = true;
      }
    },

    loadSettings: function () {
      if (!this.$qqDbase) return;
      this.loadDesktopNoticeMode();
      try {
        var saved = readChatyConfig(this.$qqDbase);
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.transportMac) this.transportMac = saved.transportMac;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;

          this._startBgSync();
        }
      } catch (e) {}
    },

    saveSettings: function () {
      if (!this.$qqDbase) return;
      try {
        writeChatyConfig(this.$qqDbase, {
          wsUrl: this.wsUrl, wsToken: this.wsToken,
          transportMac: this.transportMac,
          selfId: this.selfId, selfNick: this.selfNick
        });
      } catch (e) {}
    },

    _startBgSync: function () {
      if (this._bgSyncActive) return;
      this._bgSyncActive = true;
      var self = this;

      this._fullSyncFromDB();

      this._bgMsgHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgPush(payload);
      };

      this._bgStateHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgStateChange(payload);
      };

      if (typeof $falcon !== 'undefined') {
        $falcon.on('chaty_bg_msg', this._bgMsgHandler);
        $falcon.on('chaty_bg_state', this._bgStateHandler);
      }

      this.clearChatyDesktopMessages();
      this._notifyBgEngine('fg_opened', {});
    },

    clearChatyDesktopMessages: function () {
      if (this.$qqDbase) {
        try { this.$qqDbase.write('chaty_desktop_messages', []); } catch (e) {}
      }
      clearDesktopNotifications(this, 'chaty');
    },

    _stopBgSync: function () {
      if (!this._bgSyncActive) return;
      this._bgSyncActive = false;

      if (typeof $falcon !== 'undefined') {
        if (this._bgMsgHandler) {
          try { $falcon.off('chaty_bg_msg', this._bgMsgHandler); } catch(e) {}
          this._bgMsgHandler = null;
        }
        if (this._bgStateHandler) {
          try { $falcon.off('chaty_bg_state', this._bgStateHandler); } catch(e) {}
          this._bgStateHandler = null;
        }
      }

      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('chaty_bg_command', {
          action: action,
          data: data || {}
        });
      }
    },

    _fullSyncFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var bgState = this.$qqDbase.read('chaty_bg_state');
        if (bgState) {
          this.wsConnected = bgState.connected || false;
          this.selfNick = bgState.nick || this.selfNick;
        }

        var config = this.$qqDbase.read('chaty_ws_config');
        if (config) {
          this.selfId = config.selfId || this.selfId;
          this.selfNick = config.selfNick || this.selfNick;
        }

        this.reloadChatyOutboxRecords(true);
        this._syncChatListFromDB();

        var friends = this.$qqDbase.read('chaty_bg_friends');
        if (Array.isArray(friends)) this.friendList = friends;
        var groups = this.$qqDbase.read('chaty_bg_groups');
        if (Array.isArray(groups)) this.groupList = groups;
        var onlineStatus = this.$qqDbase.read('chaty_bg_online_status');
        if (onlineStatus && Array.isArray(onlineStatus.users)) {
          this.handleOnlineStatus(onlineStatus);
        } else {
          this.rebuildChatyAvatarUsage();
        }

        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          this.messageStore[key] = this.loadMessagesFromDB(this.currentChat.type, this.currentChat.id);
          this.messages = this.messageStore[key];
        }
      } catch (e) {}
    },

    _syncChatListFromDB: function () {
      if (!this.$qqDbase) return [];
      var chatData = [];
      try { chatData = this.$qqDbase.read('chaty_chat_list') || []; } catch (e) { chatData = []; }
      if (Array.isArray(chatData)) this.chatList = chatData;
      return this.chatList;
    },

    _syncChatMessagesFromDB: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      var dbMessages = this.loadMessagesFromDB(chatType, chatId);
      this.messageStore[key] = Array.isArray(dbMessages) ? dbMessages : [];
      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = this.messageStore[key];
      }
      return this.messageStore[key];
    },

    _syncForegroundAfterBgMessage: function (chatType, chatId) {
      this._syncChatListFromDB();
      this._syncChatMessagesFromDB(chatType, chatId);
      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.clearUnread(chatType, chatId);
        this.messages = this.getMessagesArray(chatType, chatId);
        this.scrollToBottom(false);
      }
    },

    _handleBgPush: function (payload) {
      var type = payload.type;

      if (type === 'send_ack') {
        this.handleSendAck(payload.data || payload);
        return;
      }

      if (type === 'outbox_update') {
        var update = payload.data || payload;
        var synced = update.localId ? this.syncLocalMessageFromOutbox(update.localId) : false;
        if (!synced && update.chatType && update.chatId !== undefined && update.chatId !== null) {
          this._syncChatMessagesFromDB(update.chatType, String(update.chatId));
          this._syncChatListFromDB();
        } else if (!update.localId) this._fullSyncFromDB();
        return;
      }

      if (type === 'new_message') {
        var chatType = payload.chatType;
        var chatId = String(payload.chatId);
        if (!chatType || !chatId) return;
        this._syncForegroundAfterBgMessage(chatType, chatId);
        return;
      }

      if (type === 'message_recall') {
        var recallData = payload.data || payload;
        if (!recallData.chatType || recallData.chatId === undefined || recallData.chatId === null) return;
        this._syncForegroundAfterBgMessage(recallData.chatType, String(recallData.chatId));
        return;
      }

      if (type === 'chat_list_update') {
        var nextChatList = Array.isArray(payload.chatList) ? payload.chatList : payload.data;
        if (Array.isArray(nextChatList)) {
          this.chatList = nextChatList;
        }
        return;
      }

      if (type === 'friend_list') {
        if (Array.isArray(payload.data)) {
          this.friendList = payload.data;
          this.rebuildChatyAvatarUsage();
          this.saveFriendListToDB(payload.data);
        }
        return;
      }

      if (type === 'group_list') {
        if (Array.isArray(payload.data)) {
          this.groupList = payload.data;
          this.rebuildChatyAvatarUsage();
          this.saveGroupListToDB(payload.data);
        }
        return;
      }

      if (type === 'online_status') {
        this.handleOnlineStatus(payload.data || payload);
        return;
      }
      if (type === 'history_summary') {
        this.loadingHistory = true;
        this.historyLoaded = false;
        return;
      }
      if (type === 'history_complete') {
        this.loadingHistory = false;
        this.historyLoaded = true;
        this._fullSyncFromDB();
        if (this.currentChat) {
          this.clearUnread(this.currentChat.type, this.currentChat.id);
          var key = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[key]) this.messages = this.messageStore[key];
          var self = this;
          setTimeout(function () { self.scrollToBottom(true); }, 100);
        }
        return;
      }
    },

    _handleBgStateChange: function (payload) {
      if (payload.connected !== undefined) {
        this.wsConnected = payload.connected;
      }
      if (payload.nick) {
        this.selfNick = payload.nick;
      }
      if (payload.selfId) {
        this.selfId = payload.selfId;
      }
    },

    getMessagesArray: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!this.messageStore[key]) {
        var dbMessages = this.loadMessagesFromDB(chatType, chatId);
        this.messageStore[key] = dbMessages || [];
      }
      return this.messageStore[key];
    },

    getMessageWindowState: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!this.messageWindowState[key]) {
        this.messageWindowState[key] = {
          startShard: 0,
          endShard: -1,
          latestShard: -1,
          totalMessages: 0,
          hasOlder: false
        };
      }
      return this.messageWindowState[key];
    },

    getRemainingHistoryCount: function () {
      if (!this.currentChat) return 0;
      var key = this.currentChat.type + '_' + this.currentChat.id;
      var state = this.messageWindowState[key] || null;
      var loadedHidden = Math.max(0, (this.messages ? this.messages.length : 0) - this.displayCount);
      if (!state) return loadedHidden;
      var olderUnloaded = Math.max(0, (parseInt(state.totalMessages, 10) || 0) - (this.messages ? this.messages.length : 0));
      return loadedHidden + olderUnloaded;
    },

    findMessageIndexById: function (msgArray, msgId) {
      if (!msgId || !Array.isArray(msgArray)) return -1;
      var idStr = String(msgId);
      for (var i = msgArray.length - 1; i >= 0; i--) {
        if (String((msgArray[i] && msgArray[i].msgId) || '') === idStr) return i;
      }
      return -1;
    },

    nextLocalMessageId: function () {
      this.localMessageSeed += 1;
      return 'local_' + Date.now() + '_' + this.localMessageSeed;
    },

    extractSendAckMessageId: function (payload) {
      if (!payload || typeof payload !== 'object') return '';
      var msgId = payload.message_id;
      if (msgId === undefined || msgId === null) msgId = payload.messageId;
      if (msgId === undefined || msgId === null) msgId = payload.id;
      return (msgId === undefined || msgId === null) ? '' : String(msgId);
    },

    reconcileSelfMessage: function (chatType, chatId, chatName, msgObj) {
      var msgArray = this.getMessagesArray(chatType, chatId);
      var idx = -1;
      var idStr = msgObj.msgId ? String(msgObj.msgId) : '';

      if (idStr) {
        for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 100); i--) {
          if (String(msgArray[i].msgId || '') === idStr) {
            idx = i;
            break;
          }
        }
      }

      if (idx < 0) {
        for (var j = msgArray.length - 1; j >= Math.max(0, msgArray.length - 20); j--) {
          var item = msgArray[j];
          if (!item || !item.isSelf) continue;
          var sameRaw = item.raw && msgObj.raw && item.raw === msgObj.raw;
          var sameText = item.text === msgObj.text;
          var timeGap = Math.abs((item.time || 0) - (msgObj.time || 0));
          if ((sameRaw || sameText) && timeGap <= 30) {
            idx = j;
            break;
          }
        }
      }

      if (idx < 0) return false;

      var merged = msgArray[idx] || {};
      merged.msgId = msgObj.msgId || merged.msgId || null;
      merged.senderName = msgObj.senderName || merged.senderName;
      merged.senderId = msgObj.senderId || merged.senderId;
      merged.senderAvatar = normalizeChatyAvatarUrl(msgObj.senderAvatar) || normalizeChatyAvatarUrl(merged.senderAvatar);
      merged.text = msgObj.text || merged.text;
      merged.parts = msgObj.parts || merged.parts;
      merged.raw = msgObj.raw || merged.raw;
      merged.time = msgObj.time || merged.time;
      merged.isSelf = true;
      merged.sendStatus = 'sent';
      delete merged.sendError;
      msgArray.splice(idx, 1, merged);

      if (merged.msgId) markProcessedMsgId(this.processedMsgIds, merged.msgId);
      this.saveChatMessagesToDB(chatType, chatId);
      this.touchChat(chatType, chatId, chatName, merged.text, merged.time, true, this.findChatyAvatarCandidate(chatType, chatId, ''));

      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom(true);
      }
      return true;
    },

    handleSendAck: function (packet) {
      var data = packet && packet.data ? packet.data : packet || {};
      var chatType = packet && packet.chatType ? packet.chatType : data.chatType;
      var chatId = packet && packet.chatId !== undefined ? packet.chatId : data.chatId;
      if (chatType && chatId !== undefined && chatId !== null) {
        this._syncChatMessagesFromDB(chatType, String(chatId));
        this._syncChatListFromDB();
      } else {
        this._fullSyncFromDB();
      }
      return true;
    },

    failPendingOutgoingMessages: function (reason) {
      // Connectivity loss is not a business failure. The background outbox
      // classifies queued versus socket-written records durably.
      this.reloadChatyOutboxRecords(false);
    },

    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return [];
      try {
        var window = loadChatyMessageWindow(this.$qqDbase, chatType, chatId, CHATY_MESSAGE_WINDOW_SHARDS);
        var state = this.getMessageWindowState(chatType, chatId);
        state.startShard = window.startShard;
        state.endShard = window.endShard;
        state.latestShard = window.latestShard;
        state.totalMessages = window.totalMessages;
        state.hasOlder = window.hasOlder;
        return this.mergeChatyOutboxForChat(window.messages || [], chatType, chatId);
      } catch (e) {
        return [];
      }
    },

    saveChatMessagesToDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        var state = this.getMessageWindowState(chatType, chatId);
        var meta = persistChatyLoadedMessageWindow(this.$qqDbase, chatType, chatId, state.startShard, msgs);
        state.endShard = meta.latestShard;
        state.latestShard = meta.latestShard;
        state.totalMessages = meta.totalMessages;
        state.hasOlder = state.startShard > 0;
      } catch (e) {}
    },

    loadOlderMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return 0;
      var key = chatType + '_' + chatId;
      var state = this.getMessageWindowState(chatType, chatId);
      if (!state.hasOlder || state.startShard <= 0) return 0;
      var olderWindow = loadChatyMessageWindow(this.$qqDbase, chatType, chatId, 1, state.startShard - 1);
      if (!olderWindow.messages || olderWindow.messages.length === 0) {
        state.startShard = olderWindow.startShard;
        state.hasOlder = olderWindow.hasOlder;
        state.totalMessages = olderWindow.totalMessages;
        return 0;
      }
      var current = this.messageStore[key] || [];
      this.messageStore[key] = olderWindow.messages.concat(current);
      state.startShard = olderWindow.startShard;
      state.endShard = Math.max(state.endShard, olderWindow.endShard);
      state.latestShard = Math.max(state.latestShard, olderWindow.latestShard);
      state.totalMessages = olderWindow.totalMessages;
      state.hasOlder = olderWindow.hasOlder;
      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = this.messageStore[key];
      }
      return olderWindow.messages.length;
    },

    loadAllChatsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var chatData = this.$qqDbase.read('chaty_chat_list') || [];
        if (chatData.length > 0) this.chatList = chatData;
      } catch (e) {}
    },

    saveChatListToDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try { this.$qqDbase.write('chaty_chat_list', this.chatList); } catch (e) {}
    },

    rebuildChatyAvatarUsage: function () {
      var owners = { private: {}, group: {} };
      var addOwner = function (target, avatar, id) {
        var normalized = normalizeChatyAvatarUrl(avatar);
        var sid = String(id === undefined || id === null ? '' : id);
        if (!normalized || !sid) return;
        var urlKey = 'url:' + normalized;
        var idKey = 'id:' + sid;
        if (!target[urlKey]) target[urlKey] = {};
        target[urlKey][idKey] = true;
      };

      var online = this.onlineUsers || {};
      for (var onlineId in online) {
        if (!online.hasOwnProperty(onlineId)) continue;
        addOwner(owners.private, online[onlineId] && online[onlineId].avatar, onlineId);
      }

      var friends = Array.isArray(this.friendList) ? this.friendList : [];
      for (var i = 0; i < friends.length; i++) {
        addOwner(owners.private, friends[i] && friends[i].avatar, friends[i] && friends[i].user_id);
      }

      var groups = Array.isArray(this.groupList) ? this.groupList : [];
      for (var g = 0; g < groups.length; g++) {
        var groupAvatar = normalizeChatyAvatarUrl(groups[g] && groups[g].avatar) || normalizeChatyAvatarUrl(groups[g] && groups[g].group_avatar);
        addOwner(owners.group, groupAvatar, groups[g] && groups[g].group_id);
      }

      var usage = { private: {}, group: {} };
      var copyOwners = function (source, target) {
        for (var key in source) {
          if (!source.hasOwnProperty(key)) continue;
          target[key] = source[key];
        }
      };
      copyOwners(owners.private, usage.private);
      copyOwners(owners.group, usage.group);
      this.avatarSourceUsage = usage;
      return usage;
    },

    isChatyAvatarShared: function (type, id, avatar) {
      var normalized = normalizeChatyAvatarUrl(avatar);
      if (!normalized) return false;
      var usage = this.avatarSourceUsage || this.rebuildChatyAvatarUsage();
      var bucket = type === 'group' ? usage.group : usage.private;
      var owners = bucket['url:' + normalized] || {};
      var currentIdKey = 'id:' + String(id === undefined || id === null ? '' : id);
      for (var ownerKey in owners) {
        if (owners.hasOwnProperty(ownerKey) && ownerKey !== currentIdKey) return true;
      }
      return false;
    },

    findChatyAvatarCandidate: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var direct = normalizeChatyAvatarUrl(explicitAvatar);
      if (direct && !this.isChatyAvatarShared(type, sid, direct)) return direct;

      if (type === 'group') {
        var groups = Array.isArray(this.groupList) ? this.groupList : [];
        for (var g = 0; g < groups.length; g++) {
          if (String(groups[g].group_id) !== sid) continue;
          var groupAvatar = normalizeChatyAvatarUrl(groups[g].avatar) || normalizeChatyAvatarUrl(groups[g].group_avatar);
          return this.isChatyAvatarShared('group', sid, groupAvatar) ? '' : groupAvatar;
        }
        return '';
      }

      var online = this.onlineUsers && this.onlineUsers[sid];
      var onlineAvatar = normalizeChatyAvatarUrl(online && online.avatar);
      if (onlineAvatar && !this.isChatyAvatarShared('private', sid, onlineAvatar)) return onlineAvatar;

      var friends = Array.isArray(this.friendList) ? this.friendList : [];
      for (var i = 0; i < friends.length; i++) {
        if (String(friends[i].user_id) === sid) {
          var friendAvatar = normalizeChatyAvatarUrl(friends[i].avatar);
          return this.isChatyAvatarShared('private', sid, friendAvatar) ? '' : friendAvatar;
        }
      }
      return '';
    },

    getAvatarUrl: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var key = String(type || 'private') + ':' + sid;
      var primary = this.findChatyAvatarCandidate(type, sid, explicitAvatar);
      var state = this.avatarLoadState && this.avatarLoadState[key];
      if (!state || state.primary !== primary) return primary || createChatyAvatarProxyUrl(sid);
      if (state.stage === 'fallback') return createChatyAvatarProxyUrl(sid);
      if (state.stage === 'failed') return '';
      return primary || createChatyAvatarProxyUrl(sid);
    },

    onChatyAvatarError: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var key = String(type || 'private') + ':' + sid;
      var primary = this.findChatyAvatarCandidate(type, sid, explicitAvatar);
      var current = this.avatarLoadState && this.avatarLoadState[key];
      var nextStage = primary && (!current || current.primary !== primary || current.stage !== 'fallback') ? 'fallback' : 'failed';
      var nextState = Object.assign({}, this.avatarLoadState || {});
      nextState[key] = { primary: primary, stage: nextStage };
      this.avatarLoadState = nextState;
    },

    resetChatyAvatarFailures: function (type, id) {
      if (type === undefined || id === undefined) {
        this.avatarLoadState = {};
        return;
      }
      var key = String(type || 'private') + ':' + String(id);
      var nextState = Object.assign({}, this.avatarLoadState || {});
      delete nextState[key];
      this.avatarLoadState = nextState;
    },

    getChatyAvatarInitial: function (name) {
      var text = String(name || '').trim();
      return text ? Array.from(text)[0] : '?';
    },

    isCurrent: function (c) {
      if (!this.currentChat) return false;
      return String(this.currentChat.id) === String(c.id) && this.currentChat.type === c.type;
    },

    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },

    extractKBValue: function (data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    editField: function (field) {
      var self = this;
      self.callKeyboard(self[field], function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },

    openInputKB: function () {
      if (!this.currentChat) return;

      var self = this;
      self.callKeyboard(self.pendingDraftText || '', function (val) {
        var text = (val || '').trim();
        if (text.length > 0) {
          if (self.doSend(text) === true) self.pendingDraftText = '';
          else self.pendingDraftText = text;
        }
      });
    },

    selectMessage: function (m) {
      if (this.isSelectedMsg(m)) {
        this.selectedMsg = null;
      } else {
        this.selectedMsg = m;
      }
    },

    isSelectedMsg: function (m) {
      if (!this.selectedMsg) return false;
      if (m.msgId && this.selectedMsg.msgId) return String(m.msgId) === String(this.selectedMsg.msgId);
      return m.time === this.selectedMsg.time && m.senderId === this.selectedMsg.senderId && m.text === this.selectedMsg.text;
    },

    recallMessage: function () {
      if (!this.canRecallSelectedMessage || !this.currentChat) return;
      var messageId = String(this.selectedMsg.msgId);
      this.wsSend({
        action: 'recall_message',
        params: { message_id: messageId },
        echo: 'recall_' + (++this.echoCounter)
      });
      this.selectedMsg = null;
    },

    copyMessage: function () {
      if (!this.selectedMsg || !this.selectedMsg.text) { this.selectedMsg = null; return; }
      var text = String(this.selectedMsg.text);
      try {
        var arr = [];
        if (this.$qqDbase) {
          var r = this.$qqDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(text);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(text);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$qqDbase) this.$qqDbase.write('tools_clipboard_history', arr);
      } catch(e) {}
      this.selectedMsg = null;
    },

    quoteMessage: function () {
      if (!this.selectedMsg || !this.currentChat) return;

      var prefix = this.selectedMsg.msgId ? '[CQ:reply,id=' + this.selectedMsg.msgId + ']' : '';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    atUser: function () {
      if (!this.selectedMsg || !this.currentChat) return;

      var prefix = '[CQ:at,qq=' + this.selectedMsg.senderId + '] ';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    connectWS: function (force) {
      this._notifyBgEngine('connect', {
        wsUrl: this.wsUrl,
        wsToken: this.wsToken,
        force: force === true
      });
      this.saveSettings();
      this.showSettings = false;
    },

    disconnectWS: function () {
      this._notifyBgEngine('disconnect', {});
    },

    wsSend: function (obj) {
      this._notifyBgEngine('ws_send', obj);
    },

    refreshData: function () {
      this._fullSyncFromDB();
      if (this.wsUrl) {
        this._notifyBgEngine('refresh', {});
        if (!this.wsConnected) {
          this._notifyBgEngine('connect', {
            wsUrl: this.wsUrl,
            wsToken: this.wsToken,
            force: false
          });
        }
      } else {
        this.showSettings = true;
      }
    },

    handleOnlineStatus: function (data) {
      if (!data || !data.users) return;
      this.onlineCount = data.online_count || 0;
      this.totalCount = data.total_count || data.users.length;
      var map = {};
      for (var i = 0; i < data.users.length; i++) {
        var u = data.users[i];
        map[String(u.user_id)] = {
          userId: String(u.user_id),
          nickname: u.nickname || u.user_id,
          avatar: u.avatar || '',
          battery: u.battery !== undefined ? u.battery : -1,
          batteryStatus: u.battery_status || '',
          activityStatus: u.activity_status || '',
          online: u.online === true
        };
      }
      this.onlineUsers = map;
      if (!Array.isArray(this.friendList)) this.friendList = [];
      var selfId = String(this.selfId || '');
      
      var existingMap = {};
      for (var m = 0; m < this.friendList.length; m++) {
        var existingF = this.friendList[m];
        existingMap[String(existingF.user_id)] = existingF;
      }
      
      var newList = [];
      for (var k = 0; k < data.users.length; k++) {
        var user = data.users[k] || {};
        var uid = String(user.user_id || '');
        if (!uid || uid === selfId) continue;
        
        var f = existingMap[uid] || {
          user_id: uid,
          nickname: user.nickname || uid,
          avatar: user.avatar || '',
          remark: ''
        };
        
        var info = map[uid];
        newList.push(Object.assign({}, f, {
          avatar: normalizeChatyAvatarUrl(user.avatar) || normalizeChatyAvatarUrl(f.avatar) || '',
          _online: !!(info && info.online),
          _battery: info ? info.battery : -1,
          _batteryStatus: info ? info.batteryStatus : '',
          _activityStatus: info ? info.activityStatus : ''
        }));
      }
      
      this.friendList = newList;
      this.rebuildChatyAvatarUsage();
      this.saveFriendListToDB(this.friendList);
    },

    handleMessageBatch: function (data) {
      if (!data || !data.messages) return;
      var batch = data.messages;
      var batchId = String(data.batch_id || '');
      var count = batch.length;

      for (var i = 0; i < count; i++) {
        var msg = batch[i];
        if (msg && msg.post_type === 'message') {
          this.handleIncomingMsg(msg);
        }
      }

      // Send acknowledgment
      if (batchId) {
        this.sendMsgAck(batchId, count);
      }
    },

    sendMsgAck: function (batchId, count) {
      this.wsSend({
        action: 'msg_ack',
        params: {
          batch_id: String(batchId),
          count: count
        }
      });
    },

    handleRelayMessage: function (data) {
      var relayType = data.relay_type;
      if (relayType === 'login_info' && data.data) {
        this.selfId = String(data.data.user_id || '');
        this.selfNick = data.data.nickname || this.selfId;
        this.saveSettings();
        return;
      }
      if (relayType === 'history_summary') { this.loadingHistory = true; return; }
      if (relayType === 'history_message' && data.data) { this.handleHistoryMessage(data.data); return; }
      if (relayType === 'history_message_batch' && Array.isArray(data.data)) {
        this.handleHistoryBatch(data.data);
        return;
      }
      if (relayType === 'history_complete') {
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[key]) {
            this.messages = this.messageStore[key];
            var self = this;
            setTimeout(function () { self.scrollToBottom(true); }, 100);
          }
        }
        return;
      }
    },

    handleHistoryMessage: function (msgData) {
      this.handleHistoryBatch([msgData]);
    },

    handleHistoryBatch: function (batch) {
      try {
        if (!Array.isArray(batch) || batch.length === 0) return;

        var touched = {};
        var maxSeq = 0;
        for (var i = 0; i < batch.length; i++) {
          var msgData = batch[i];
          if (!msgData) continue;

          var chatType = msgData.chat_type;
          var chatId = String(msgData.chat_id);
          var senderId = String(msgData.sender_id);
          var senderName = msgData.sender_name || senderId;
          var time = msgData.time;
          var rawMsg = msgData.message;
          var textPreview = this.extractText(rawMsg);
          var isSelf = senderId === String(this.selfId);
          var msgId = msgData.message_id ? String(msgData.message_id) : null;

          var msgObj = {
            msgId: msgId,
            senderName: senderName, senderId: senderId,
            senderAvatar: normalizeChatyAvatarUrl(msgData.sender_avatar || msgData.avatar || (msgData.sender && msgData.sender.avatar)),
            text: msgData.recalled ? '消息已撤回' : textPreview,
            parts: null, raw: msgData.recalled ? '' : rawMsg, time: time, isSelf: isSelf,
            recalled: msgData.recalled === true
          };

          var msgArray = this.getMessagesArray(chatType, chatId);
          var exists = false;
          if (msgId && this.findMessageIndexById(msgArray, msgId) >= 0) exists = true;
          for (var j = msgArray.length - 1; !exists && j >= Math.max(0, msgArray.length - 200); j--) {
            var ex = msgArray[j];
            if (!msgId && ex.time === time && ex.senderId === senderId && ex.raw === rawMsg) { exists = true; break; }
          }
          if (exists) continue;

          if (msgId) markProcessedMsgId(this.processedMsgIds, msgId);
          msgArray.push(msgObj);
          var seq = parseInt(msgData.seq || msgData.message_id, 10);
          if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
          touched[chatType + '_' + chatId] = {
            chatType: chatType,
            chatId: chatId,
            avatar: normalizeChatyAvatarUrl(msgData.chat_avatar || msgData.group_avatar || (chatType === 'private' ? msgObj.senderAvatar : '')),
            senderName: senderName,
            textPreview: textPreview,
            time: time,
            isSelf: isSelf
          };
        }

        var currentChanged = false;
        for (var key in touched) {
          if (!touched.hasOwnProperty(key)) continue;
          var meta = touched[key];
          var chatMsgs = this.getMessagesArray(meta.chatType, meta.chatId);
          chatMsgs.sort(function(a, b) { return a.time - b.time; });
          this.saveChatMessagesToDB(meta.chatType, meta.chatId);
          var chatName = meta.chatType === 'group' ? this.findGroupName(meta.chatId) : (meta.senderName || this.findFriendName(meta.chatId) || meta.chatId);
          var lastMsg = chatMsgs.length > 0 ? chatMsgs[chatMsgs.length - 1] : null;
          this.touchChatSilent(
            meta.chatType,
            meta.chatId,
            chatName,
            lastMsg ? lastMsg.text : meta.textPreview,
            lastMsg ? lastMsg.time : meta.time,
            lastMsg ? lastMsg.isSelf : meta.isSelf,
            meta.avatar
          );

          if (this.currentChat && String(this.currentChat.id) === String(meta.chatId) && this.currentChat.type === meta.chatType) {
            currentChanged = true;
          }
        }

        if (currentChanged && this.currentChat) {
          this.messages = this.getMessagesArray(this.currentChat.type, this.currentChat.id);
        }
        if (maxSeq > 0 && this.$qqDbase) updateChatyStoredLastSeq(this.$qqDbase, maxSeq);
      } catch (e) {}
    },

    touchChatSilent: function (type, id, name, lastMsg, lastTime, isSelf, avatar) {
      var sid = String(id);
      var isCur = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        avatar: avatar,
        incrementUnread: !isSelf && !isCur,
        moveToTop: false
      });
    },

    handleEcho: function (data) {
      var echo = String(data.echo || '');
      var d = data.data;
      if (echo.indexOf('set_profile_') === 0) {
        var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
        if (data.retcode !== undefined && data.retcode !== 0) ok = false;
        if (!ok) {
          if (this.toast) this.toast('昵称修改失败');
        } else {
          var nextNick = (d && d.nickname) ? String(d.nickname) : String(this._pendingNickValue || '');
          if (nextNick) {
            this.selfNick = nextNick;
            this.saveSettings();
          }
          if (this.toast) this.toast('昵称已更新');
        }
        this._pendingNickEcho = '';
        this._pendingNickValue = '';
        return;
      }
      if (echo.indexOf('send_') === 0) {
        this.handleSendAck(data);
        return;
      }
      if (!d) return;
      if (echo === 'e_login') {
        this.selfId = String(d.user_id || '');
        this.selfNick = d.nickname || this.selfId;
        this.saveSettings();
      } else if (echo === 'e_friends') {
        var friends = this.normalizeListPayload(d, ['friends', 'friend_list', 'list', 'data']);
        if (friends.length > 0 || Array.isArray(d)) {
          this.friendList = friends;
          this.rebuildChatyAvatarUsage();
          this.saveFriendListToDB(friends);
        }
      } else if (echo === 'e_groups') {
        var groups = this.normalizeListPayload(d, ['groups', 'group_list', 'list', 'data']);
        if (groups.length > 0 || Array.isArray(d)) {
          this.groupList = groups;
          this.rebuildChatyAvatarUsage();
          this.saveGroupListToDB(groups);
        }
      }
    },

    handleIncomingMsg: function (data) {
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) return;
        markProcessedMsgId(this.processedMsgIds, idKey);
        if (this.$qqDbase) updateChatyStoredLastSeq(this.$qqDbase, idKey);
      }

      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';
      var senderId = String(data.user_id || '');
      var isSelf = senderId === String(this.selfId);
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var time = data.time || Math.floor(Date.now() / 1000);
      var chatName = isGroup ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);

      var msgObj = {
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: senderName, senderId: senderId,
        senderAvatar: normalizeChatyAvatarUrl((data.sender && data.sender.avatar) || data.sender_avatar || data.avatar),
        text: textPreview, parts: null, raw: rawMsg, time: time, isSelf: false
      };
      if (isSelf) {
        msgObj.isSelf = true;
        if (this.reconcileSelfMessage(chatType, chatId, chatName, msgObj)) return;
      }

      var msgArray = this.getMessagesArray(chatType, chatId);
      
      var isDup = false;
      var idStr = msgId !== undefined && msgId !== null ? String(msgId) : null;
      if (idStr && this.findMessageIndexById(msgArray, idStr) >= 0) return;
      for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 50); i--) {
        var m = msgArray[i];
        if (!idStr && m.time === time && m.senderId === senderId && m.raw === rawMsg) { isDup = true; break; }
      }
      if (isDup) return;

      msgArray.push(msgObj);
      this.saveChatMessagesToDB(chatType, chatId);

      this.touchChat(chatType, chatId, chatName, textPreview, time, msgObj.isSelf, this.findChatyAvatarCandidate(chatType, chatId, isGroup ? (data.group_avatar || '') : msgObj.senderAvatar));

      if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom(false);
      }
    },

    extractText: function (message) {
      if (typeof message === 'string') {
        if (message.indexOf('[CQ:') < 0 && !/\[chaty_meme:/i.test(message)) return limitChatyPreviewText(message);
        return limitChatyPreviewText(message
          .replace(/\[CHATY_MEME:[^\]]+\]/ig, '[表情包]')
          .replace(/\[CQ:image,[^\]]*\]/g, '[图片]')
          .replace(/\[CQ:face,[^\]]*\]/g, '[表情]')
          .replace(/\[CQ:at,qq=([^,\]]+)[^\]]*\]/g, function (_, qq) {
            return qq === 'all' ? '@全体成员' : ('@' + qq);
          })
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
          .replace(/\[CQ:video,[^\]]*\]/g, '[视频]')
          .replace(/\[CQ:forward,[^\]]*\]/g, '[转发]')
          .replace(/\[CQ:json,[^\]]*\]/g, '[JSON]')
          .replace(/\[CQ:\w+,[^\]]*\]/g, '[消息]'));
      }
      if (Array.isArray(message)) {
        var parts = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '';
          var sd = seg.data || {};
          if (t === 'text') parts.push(sd.text || '');
          else if (t === 'image') parts.push('[图片]');
          else if (t === 'face') parts.push('[表情]');
          else if (t === 'at') parts.push((sd.qq === 'all') ? '@全体成员' : ('@' + (sd.qq || '')));
          else if (t === 'reply') parts.push('[回复]');
          else if (t === 'record') parts.push('[语音]');
          else if (t === 'video') parts.push('[视频]');
          else parts.push('[' + t + ']');
        }
        return limitChatyPreviewText(parts.join(''));
      }
      return limitChatyPreviewText(String(message || ''));
    },

    findGroupName: function (gid) {
      var s = String(gid);
      for (var i = 0; i < this.groupList.length; i++) {
        if (String(this.groupList[i].group_id) === s) return this.groupList[i].group_name || ('群' + s);
      }
      return '群' + s;
    },

    findFriendName: function (uid) {
      var s = String(uid);
      for (var i = 0; i < this.friendList.length; i++) {
        if (String(this.friendList[i].user_id) === s) return this.friendList[i].remark || this.friendList[i].nickname || s;
      }
      return '';
    },

    normalizeListPayload: function (payload, keys) {
      if (Array.isArray(payload)) return payload;
      if (!payload || typeof payload !== 'object') return [];
      var names = Array.isArray(keys) ? keys : [];
      for (var i = 0; i < names.length; i++) {
        var val = payload[names[i]];
        if (Array.isArray(val)) return val;
      }
      return [];
    },

    saveFriendListToDB: function (list) {
      if (!this.$qqDbase || !this.dbInitialized || !Array.isArray(list)) return;
      try { this.$qqDbase.write('chaty_bg_friends', list); } catch (e) {}
    },

    saveGroupListToDB: function (list) {
      if (!this.$qqDbase || !this.dbInitialized || !Array.isArray(list)) return;
      try { this.$qqDbase.write('chaty_bg_groups', list); } catch (e) {}
    },

    updateChatEntry: function (type, id, options) {
      var sid = String(id);
      var opts = options || {};
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = i; break; }
      }
      if (found < 0 && opts.createIfMissing === false) return null;

      var prev = found >= 0 ? (this.chatList[found] || {}) : {};
      var chat = {
        id: sid,
        name: prev.name || sid,
        type: type,
        avatar: normalizeChatyAvatarUrl(prev.avatar),
        lastMsg: prev.lastMsg || '',
        lastTime: prev.lastTime || 0,
        unread: prev.unread || 0
      };

      if (opts.name && opts.name !== sid) chat.name = opts.name;
      var nextAvatar = normalizeChatyAvatarUrl(opts.avatar);
      if (nextAvatar) chat.avatar = nextAvatar;

      var nextTime = opts.lastTime || 0;
      var shouldRefreshPreview = false;
      if (opts.forcePreviewUpdate) {
        shouldRefreshPreview = true;
      } else if (!chat.lastTime) {
        shouldRefreshPreview = !!(opts.lastMsg || nextTime);
      } else if (nextTime && nextTime >= chat.lastTime) {
        shouldRefreshPreview = true;
      }

      if (shouldRefreshPreview) {
        if (opts.lastMsg !== undefined && opts.lastMsg !== null) chat.lastMsg = opts.lastMsg;
        if (nextTime) chat.lastTime = nextTime;
      }

      if (opts.incrementUnread) chat.unread = (chat.unread || 0) + 1;
      if (opts.resetUnread) chat.unread = 0;

      if (found >= 0) {
        if (opts.moveToTop && found > 0) {
          this.chatList.splice(found, 1);
          this.chatList.unshift(chat);
        } else {
          this.chatList.splice(found, 1, chat);
        }
      } else if (opts.moveToTop) {
        this.chatList.unshift(chat);
      } else {
        this.chatList.push(chat);
      }

      return chat;
    },

    touchChat: function (type, id, name, lastMsg, lastTime, isSelf, avatar) {
      var sid = String(id);
      var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        avatar: avatar,
        incrementUnread: !isCurrentChat && !isSelf,
        moveToTop: true,
        forcePreviewUpdate: true
      });
      this.saveChatListToDB();
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      this.updateChatEntry(type, sid, { resetUnread: true, createIfMissing: false });
      this.saveChatListToDB();
      this._notifyBgEngine('chat_seen', {
        chatType: type,
        chatId: sid
      });
    },

    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;
      this.selectedMsg = null;
      this.pendingImages = [];
      this.currentChat = { id: sid, name: chat.name, type: type, avatar: normalizeChatyAvatarUrl(chat.avatar) };
      this.displayCount = 50;
      this.clearUnread(type, sid);
      this.messages = this.getMessagesArray(type, sid);
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 100);
    },

    openGroup: function (g) {
      var id = String(g.group_id);
      var name = g.group_name || ('群' + id);
      this.ensureChatAndOpen('group', id, name);
    },

    openFriend: function (f) {
      var id = String(f.user_id);
      var name = f.remark || f.nickname || id;
      this.ensureChatAndOpen('private', id, name);
    },

    ensureChatAndOpen: function (type, id, name) {
      var sid = String(id);
      var found = null;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = this.chatList[i]; break; }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, avatar: this.findChatyAvatarCandidate(type, sid, ''), lastMsg: '', lastTime: 0, unread: 0 };
        this.chatList.unshift(found);
        this.saveChatListToDB();
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    doSend: function (text) {
      if (!this.currentChat || !text) return;

      var type = this.currentChat.type;
      var id = String(this.currentChat.id);
      var localId = this.nextLocalMessageId();
      var time = Math.floor(Date.now() / 1000);
      var textPreview = this.extractText(text);
      var msgObj = {
        msgId: null,
        localId: localId,
        senderName: this.selfNick || this.selfId || 'Me',
        senderId: String(this.selfId),
        senderAvatar: this.findChatyAvatarCandidate('private', this.selfId, ''),
        text: textPreview, parts: null, raw: text, time: time, isSelf: true,
        sendStatus: 'queued'
      };

      var records = this.reloadChatyOutboxRecords(false);
      var activeCount = 0;
      for (var r = 0; r < records.length; r++) {
        if (records[r].state !== 'sent' && records[r].state !== 'cancelled') activeCount += 1;
      }
      if (activeCount >= CHATY_OUTBOX_LIMIT) {
        if (this.toast) this.toast('待发消息过多，请稍后再试');
        return false;
      }

      var record = {
        schemaVersion: 1,
        localId: localId,
        clientMsgId: localId,
        chatType: type,
        chatId: id,
        chatName: this.currentChat.name || id,
        rawMessage: String(text),
        preparedMessage: '',
        displayMessage: msgObj,
        state: 'queued',
        attempt: 0,
        echo: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        socketWrittenAt: 0,
        ackDeadline: 0,
        errorCategory: '',
        errorText: ''
      };
      if (!writeChatyOutboxRecord(this.$qqDbase, record)) {
        appendChatyOutboxLog(this.$qqDbase, 'enqueue', {
          channel: 'foreground', state: 'failed', result: 'storage_failed', queueCount: activeCount
        });
        if (this.toast) this.toast('消息保存失败，内容已保留');
        return false;
      }

      var msgArray = this.getMessagesArray(type, id);
      var alreadyVisible = false;
      for (var mi = msgArray.length - 1; mi >= 0; mi--) {
        if (msgArray[mi] && String(msgArray[mi].localId || '') === localId) { alreadyVisible = true; break; }
      }
      if (!alreadyVisible) msgArray.push(msgObj);
      this.saveChatMessagesToDB(type, id);
      this.messages = msgArray;
      this.touchChat(type, id, this.currentChat.name, textPreview, time, true, this.currentChat.avatar);
      this.clearUnread(type, id);
      this.selectedMsg = null;
      this.scrollToBottom(true);
      this.reloadChatyOutboxRecords(false);
      appendChatyOutboxLog(this.$qqDbase, 'enqueue', {
        channel: 'foreground', state: 'queued', offline: !this.wsConnected, result: 'accepted', queueCount: activeCount + 1
      });
      this._notifyBgEngine('outbox_enqueue', { localId: localId });
      return true;
    },

    retryOutgoingMessage: function (message) {
      if (!message || !message.localId || !this.$qqDbase) return false;
      var record = readChatyOutboxRecord(this.$qqDbase, message.localId);
      if (!record || (record.state !== 'uncertain' && record.state !== 'failed')) return false;
      record.state = 'queued';
      record.echo = '';
      record.socketWrittenAt = 0;
      record.ackDeadline = 0;
      record.errorCategory = '';
      record.errorText = '';
      if (!writeChatyOutboxRecord(this.$qqDbase, record)) {
        if (this.toast) this.toast('重试状态保存失败');
        return false;
      }
      message.sendStatus = 'queued';
      delete message.sendError;
      this.saveChatMessagesToDB(record.chatType, record.chatId);
      this.syncLocalMessageFromOutbox(record.localId);
      this._notifyBgEngine('outbox_retry', { localId: record.localId });
      appendChatyOutboxLog(this.$qqDbase, 'manual_retry', {
        channel: 'foreground', state: 'queued', attempt: record.attempt, result: 'accepted'
      });
      return true;
    },

    cancelChatyOutboxForChat: function (chatType, chatId) {
      var records = this.reloadChatyOutboxRecords(false);
      var id = String(chatId);
      for (var i = 0; i < records.length; i++) {
        var record = records[i];
        if (record.chatType !== chatType || record.chatId !== id) continue;
        if (record.state === 'queued' || record.state === 'preparing' || record.state === 'sending') {
          removeChatyOutboxRecord(this.$qqDbase, record.localId);
        } else if (record.state === 'awaiting_ack' || record.state === 'uncertain') {
          record.state = 'cancelled';
          record.errorCategory = 'history_cleared';
          record.errorText = '可能已送达';
          writeChatyOutboxRecord(this.$qqDbase, record);
        }
      }
      this.reloadChatyOutboxRecords(false);
      this._notifyBgEngine('outbox_cancel_chat', { chatType: chatType, chatId: id });
    },

    scrollToBottom: function (force) {
      var self = this;
      if (!self.currentChat || !self.messages || self.messages.length === 0) return;
      var run = function () {
        try {
          var anchor = self.$refs.msgBottomAnchor;
          if (!anchor) return;
          
          if (force === true) {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
            return;
          }
          
          if (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) {
            var scrollerRef = self.$refs.msgScroller;
            self.$page.$dom.getComponentRect(scrollerRef, function(scrollRect) {
              if (!scrollRect || !scrollRect.size) {
                self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                return;
              }
              self.$page.$dom.getComponentRect(anchor, function(anchorRect) {
                if (!anchorRect || !anchorRect.size) {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                  return;
                }
                var dist = anchorRect.size.top - scrollRect.size.bottom;
                if (dist > 150) {
                  // User scrolled up, do not auto scroll
                } else {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                }
              });
            });
          } else {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 50); });
      } else {
        setTimeout(run, 50);
      }
    },

    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var h = d.getHours();
      var m = d.getMinutes();
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    parseMessageParts: function(message) {
      if (Array.isArray(message)) {
        var arr = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '';
          var sd = seg.data || {};
          if (t === 'text') {
            var ts = String(sd.text || '');
            if (!ts) continue;
            var ps = this.parseTextParts(ts);
            for (var j = 0; j < ps.length; j++) arr.push(ps[j]);
          } else if (t === 'image') {
            var u = sd.url || sd.file || '';
            if (u) {
              if (u.indexOf('base64://') === 0) {
                u = 'data:image/jpeg;base64,' + u.slice(9);
              }
              arr.push({ type: 'image', src: u });
            } else arr.push({ type: 'text', text: '[图片]' });
          } else if (t === 'at') {
            arr.push({
              type: 'at',
              qq: String(sd.qq || ''),
              name: sd.name || sd.text || sd.card || sd.nickname || sd.display || ''
            });
          } else if (t === 'reply') {
            arr.push({ type: 'reply', id: String(sd.id || ''), text: sd.text || '' });
          } else {
            var label = (t === 'face') ? '[表情]' : (t === 'record') ? '[语音]' : (t === 'video') ? '[视频]' : '[' + t + ']';
            arr.push({ type: 'text', text: label });
          }
        }
        return arr;
      }
      var s = String(message || '');
      return this.parseTextParts(s);
    },

    parseTextParts: function(s) {
      if (!s) return [];
      if (!hasChatyRichTextMarkers(s)) return [{ type: 'text', text: s }];
      var parts = [];
      var reCQ = /\[CHATY_MEME:([a-z0-9_-]+)\]|\[CQ:(image|at|reply),([^\]]+)\]/ig;
      var last = 0;
      var m;
      while ((m = reCQ.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          var mid = s.slice(last, idx);
          var p2 = this.splitUrls(mid);
          for (var k = 0; k < p2.length; k++) parts.push(p2[k]);
        }
        
        if (m[1]) {
          var meme = getChatyMemePartById(m[1]);
          if (meme) parts.push(meme);
          else parts.push({ type: 'text', text: m[0] });
          last = idx + m[0].length;
          continue;
        }

        var type = m[2];
        var paramsStr = m[3];
        var params = {};
        paramsStr.split(',').forEach(function(kv) {
          var arr = kv.split('=');
          if(arr.length >= 2) params[arr[0]] = arr.slice(1).join('=');
        });

        if (type === 'image') {
          var u = (params.url || params.file || '').replace(/&/g, '&');
          if (u.indexOf('base64://') === 0) {
            u = 'data:image/jpeg;base64,' + u.slice(9);
          }
          parts.push({ type: 'image', src: u });
        } else if (type === 'at') {
          parts.push({
            type: 'at',
            qq: params.qq || '',
            name: params.name || params.text || params.card || params.nickname || params.display || ''
          });
        } else if (type === 'reply') {
          parts.push({ type: 'reply', id: params.id || '', text: params.text || '' });
        }
        
        last = idx + m[0].length;
      }
      if (last < s.length) {
        var tail = s.slice(last);
        var p3 = this.splitUrls(tail);
        for (var t = 0; t < p3.length; t++) parts.push(p3[t]);
      }
      return parts;
    },

    splitUrls: function(s) {
      var parts = [];
      var re = /https?:\/\/[^\s]+/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) parts.push({ type: 'text', text: s.slice(last, idx) });
        var url = m[0];
        if (this.isImageUrl(url)) parts.push({ type: 'image', src: url });
        else parts.push({ type: 'text', text: url });
        last = idx + url.length;
      }
      if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
      return parts;
    },

    getMsgParts: function(m) {
      if (m && m.recalled) return [{ type: 'text', text: '消息已撤回' }];
      if (m && Array.isArray(m.parts)) return m.parts;
      if (m && m.raw !== undefined && m.raw !== null) {
        var parsed = this.parseMessageParts(m.raw);
        m.parts = parsed;
        return parsed;
      }
      return this.parseMessageParts(m ? m.text : '');
    },

    isOnlyImage: function(m) {
      var parts = this.getMsgParts(m);
      if (!parts || parts.length !== 1) return false;
      return parts[0].type === 'image' || parts[0].type === 'meme';
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin (给 desktop.vue 使用)
// ============================================================================
export const chatyBgMixin = {
  data: function () {
    return {
      chatyBgEnabled: false,
      chatyBgConnected: false,
      chatyBgNick: '',
      chatyBgUnread: 0,
      chatyDesktopNoticeEnabled: true,
      chatyPopupNoticeEnabled: true,
      chatyPopupVisible: false,
      chatyPopupTitle: '',
      chatyPopupDesc: '',
      chatyPopupMeta: null,

      _chatyFgActive: false,
      _chatyBgReconnectAttempt: 0,
      _chatyBgReconnectTimer: null,
      _chatyBgThrottleTimer: null,
      _chatyBgConnecting: false,
      _chatyBgLastConnectTime: 0,
      _chatyBgConnectedAt: 0,
      _chatyBgLastSessionDuration: 0,
      _chatyBgManualStop: false,
      _chatyPendingNickEcho: '',
      _chatyPendingNickValue: '',
      _chatyPendingWsSends: [],
      _chatyBgOutboxInFlight: {},
      _chatyBgOutboxByEcho: {},
      _chatyBgOutboxAckTimers: {},
      _chatyBgHeartbeatTimer: null,
      _chatyBgHbFailCount: 0,
      _chatyBgLastAttemptTime: 0,
      _chatyBgAuthSent: false,
      _chatyBgAuthed: false,
      _chatyBgTransportReady: false,
      _chatyBgCipherPassword: '',
      _chatyBgPendingEchoWaiters: {},
      _chatyBgSendChain: null,
      _chatyBgResolveIdentityPending: false,
      _chatyBgReplayUnreadMode: false,
      _chatyBgLastInboundAt: 0,
      _chatyBgHealthTimer: null,
      _chatyBgHealthChecking: false,
      _chatyBgHealthFailCount: 0,
      _chatyBgFriendsCache: [],
      _chatyBgGroupsCache: [],
      _chatyBgHeartbeatKickTimer: null,
      _chatyBgInitialSyncTimers: [],
      _chatyBgStatusCacheAt: 0,
      _chatyBgStatusCache: null,
      _chatyBgOnlineStatusTimer: null,
      _chatyBgPendingOnlineStatus: null,
      _chatyBgLastOnlineStatusAt: 0
    };
  },
  beforeDestroy: function () {
    this.stopChatyBackground();
    if (typeof $falcon !== 'undefined' && this._chatyBgCmdHandler) {
      try { $falcon.off('chaty_bg_command', this._chatyBgCmdHandler); } catch(e) {}
      this._chatyBgCmdHandler = null;
    }
  },
  methods: {
    _loadChatyBgOutbox: function () {
      return listChatyOutboxRecords(this.$chatyBgDbase);
    },

    _writeChatyBgOutbox: function (record, stage, fields) {
      var ok = writeChatyOutboxRecord(this.$chatyBgDbase, record);
      appendChatyOutboxLog(this.$chatyBgDbase, stage, Object.assign({
        channel: 'background', state: record && record.state, attempt: record && record.attempt,
        socketWritten: !!(record && record.socketWrittenAt), result: ok ? 'saved' : 'storage_failed'
      }, fields || {}));
      return ok;
    },

    _recoverChatyBgOutbox: function () {
      var records = this._loadChatyBgOutbox();
      var now = Date.now();
      for (var i = 0; i < records.length; i++) {
        var recovered = recoverChatyOutboxRecord(records[i], now);
        if (recovered.state === 'sent') {
          var restored = this._persistChatyBgFinalMessage(recovered, true, {
            status: 'ok',
            retcode: 0,
            data: { message_id: recovered.serverMessageId, time: recovered.serverTime }
          });
          if (restored) {
            removeChatyOutboxRecord(this.$chatyBgDbase, recovered.localId);
            continue;
          }
        }
        if (recovered.state === 'awaiting_ack') {
          recovered.state = 'uncertain';
          recovered.errorCategory = 'session_restarted';
          recovered.errorText = '连接已重建，送达状态未知';
        }
        if (JSON.stringify(recovered) !== JSON.stringify(records[i])) this._writeChatyBgOutbox(recovered, 'recover');
        records[i] = recovered;
      }
      return records;
    },

    _clearChatyBgOutboxAckTimer: function (localId) {
      var key = String(localId || '');
      if (this._chatyBgOutboxAckTimers[key]) {
        clearTimeout(this._chatyBgOutboxAckTimers[key]);
        delete this._chatyBgOutboxAckTimers[key];
      }
    },

    _scheduleChatyBgOutboxAckTimeout: function (record) {
      var self = this;
      var localId = String(record.localId || '');
      this._clearChatyBgOutboxAckTimer(localId);
      var delay = Math.max(1, Number(record.ackDeadline || 0) - Date.now());
      this._chatyBgOutboxAckTimers[localId] = setTimeout(function () {
        delete self._chatyBgOutboxAckTimers[localId];
        var current = readChatyOutboxRecord(self.$chatyBgDbase, localId);
        if (!current || current.state !== 'awaiting_ack') return;
        if (current.echo) delete self._chatyBgOutboxByEcho[current.echo];
        current.state = 'uncertain';
        current.errorCategory = 'ack_timeout';
        current.errorText = '未收到服务器确认';
        self._writeChatyBgOutbox(current, 'ack_timeout');
        self._chatyPushOutboxUpdateToFg(current);
      }, delay);
    },

    _markChatyBgWrittenOutboxUncertain: function (reason) {
      var records = this._loadChatyBgOutbox();
      for (var i = 0; i < records.length; i++) {
        var record = records[i];
        if ((record.state !== 'awaiting_ack' && record.state !== 'sending') || !record.socketWrittenAt) continue;
        this._clearChatyBgOutboxAckTimer(record.localId);
        if (record.echo) delete this._chatyBgOutboxByEcho[record.echo];
        record.state = 'uncertain';
        record.errorCategory = reason || 'connection_lost';
        record.errorText = '连接中断，送达状态未知';
        this._writeChatyBgOutbox(record, 'disconnect');
        this._chatyPushOutboxUpdateToFg(record);
      }
    },

    _buildChatyBgOutboxPayload: function (record, message) {
      var action = record.chatType === 'group' ? 'send_group_msg' : 'send_private_msg';
      var params = { message: String(message === undefined ? record.rawMessage : message) };
      if (record.chatType === 'group') params.group_id = record.chatId;
      else params.user_id = record.chatId;
      return {
        action: action,
        params: params,
        echo: record.echo,
        client_msg_id: record.clientMsgId
      };
    },

    _enqueueChatyBgOutbox: function (localId) {
      var self = this;
      var id = String(localId || '');
      if (!id || this._chatyBgOutboxInFlight[id]) return this._chatyBgSendChain || Promise.resolve();
      var chain = this._chatyBgSendChain || Promise.resolve();
      this._chatyBgSendChain = chain.then(function () {
        return self._processChatyBgOutbox(id);
      }).catch(function (error) {
        var record = readChatyOutboxRecord(self.$chatyBgDbase, id);
        if (record && !record.socketWrittenAt && record.state !== 'cancelled') {
          record.state = 'queued';
          record.errorCategory = 'send_exception';
          record.errorText = '等待网络恢复';
          self._writeChatyBgOutbox(record, 'send_exception');
          self._chatyPushOutboxUpdateToFg(record);
        }
        return null;
      });
      return this._chatyBgSendChain;
    },

    _processChatyBgOutbox: async function (localId) {
      var record = readChatyOutboxRecord(this.$chatyBgDbase, localId);
      if (!record || record.state !== 'queued' || this._chatyBgOutboxInFlight[localId]) return null;
      this._chatyBgOutboxInFlight[localId] = true;
      try {
        record.state = 'preparing';
        record.errorCategory = '';
        record.errorText = '';
        if (!this._writeChatyBgOutbox(record, 'prepare')) return null;
        this._chatyPushOutboxUpdateToFg(record);

        var preparePayload = this._buildChatyBgOutboxPayload(record, record.preparedMessage || record.rawMessage);
        var nextPayload;
        try {
          nextPayload = await this._prepareChatyBgOutgoingPayload(preparePayload);
        } catch (prepareError) {
          record.state = this.chatyBgConnected ? 'failed' : 'queued';
          record.errorCategory = this.chatyBgConnected ? 'media_prepare_failed' : 'network_unavailable';
          record.errorText = this.chatyBgConnected ? '图片处理失败' : '等待网络恢复';
          this._writeChatyBgOutbox(record, 'prepare_failed');
          this._chatyPushOutboxUpdateToFg(record);
          return null;
        }

        if (nextPayload && nextPayload.params && typeof nextPayload.params.message === 'string') {
          record.preparedMessage = nextPayload.params.message;
          if (!this._writeChatyBgOutbox(record, 'prepared')) return null;
        }
        var stillQueued = readChatyOutboxRecord(this.$chatyBgDbase, localId);
        if (!stillQueued || stillQueued.state === 'cancelled') return null;
        record = Object.assign(stillQueued, {
          preparedMessage: record.preparedMessage,
          errorCategory: record.errorCategory,
          errorText: record.errorText
        });
        if (!this.chatyBgWs || !this._chatyBgAuthed) {
          record.state = 'queued';
          record.errorCategory = 'offline';
          record.errorText = '等待网络恢复';
          this._writeChatyBgOutbox(record, 'queued_offline', { offline: true });
          this._chatyPushOutboxUpdateToFg(record);
          return null;
        }

        record.attempt += 1;
        record.echo = 'send_outbox_' + Date.now() + '_' + record.attempt;
        record.state = 'sending';
        // Mark the boundary before send. An explicit send() exception rolls it
        // back to queued; a crash after this point must recover conservatively.
        record.socketWrittenAt = Date.now();
        record.ackDeadline = record.socketWrittenAt + CHATY_OUTBOX_ACK_TIMEOUT_MS;
        if (!this._writeChatyBgOutbox(record, 'socket_write_intent')) return null;
        nextPayload = this._buildChatyBgOutboxPayload(record, record.preparedMessage || record.rawMessage);
        this._chatyBgOutboxByEcho[record.echo] = record.localId;
        try {
          await Promise.resolve(this._sendChatyBgPacket(nextPayload));
        } catch (sendError) {
          delete this._chatyBgOutboxByEcho[record.echo];
          record.state = 'queued';
          record.echo = '';
          record.socketWrittenAt = 0;
          record.ackDeadline = 0;
          record.errorCategory = 'socket_write_failed';
          record.errorText = '等待网络恢复';
          this._writeChatyBgOutbox(record, 'socket_write_failed', { offline: true });
          this._chatyPushOutboxUpdateToFg(record);
          return null;
        }
        record.state = 'awaiting_ack';
        var awaitingSaved = this._writeChatyBgOutbox(record, 'awaiting_ack');
        this._scheduleChatyBgOutboxAckTimeout(record);
        this._chatyPushOutboxUpdateToFg(record);
        return awaitingSaved ? record : null;
      } finally {
        delete this._chatyBgOutboxInFlight[localId];
      }
    },

    _persistChatyBgFinalMessage: function (record, ok, packet) {
      var window = loadChatyMessageWindow(this.$chatyBgDbase, record.chatType, record.chatId, CHATY_MESSAGE_WINDOW_SHARDS);
      var messages = window.messages || [];
      var idx = -1;
      for (var i = messages.length - 1; i >= 0; i--) {
        if (messages[i] && String(messages[i].localId || '') === record.localId) { idx = i; break; }
      }
      var msg = idx >= 0 ? Object.assign({}, messages[idx]) : Object.assign({}, record.displayMessage || {});
      msg.localId = record.localId;
      msg.isSelf = true;
      msg.sendStatus = ok ? 'sent' : 'failed';
      var data = packet && packet.data && typeof packet.data === 'object' ? packet.data : {};
      var messageId = data.message_id;
      if (messageId === undefined || messageId === null) messageId = data.messageId;
      if (messageId === undefined || messageId === null) messageId = data.id;
      if (messageId !== undefined && messageId !== null && String(messageId)) msg.msgId = String(messageId);
      if (data.time) msg.time = data.time;
      if (ok) delete msg.sendError;
      else msg.sendError = record.errorText || '发送失败';
      if (idx >= 0) messages.splice(idx, 1, msg);
      else messages.push(msg);
      return persistChatyLoadedMessageWindowAtomic(this.$chatyBgDbase, record.chatType, record.chatId, window.startShard, messages);
    },

    _finalizeChatyBgOutbox: function (record, packet) {
      if (!record) return false;
      this._clearChatyBgOutboxAckTimer(record.localId);
      if (record.echo) delete this._chatyBgOutboxByEcho[record.echo];
      var ok = !packet || packet.status === undefined || packet.status === 'ok' || packet.status === 'success';
      if (packet && packet.retcode !== undefined && Number(packet.retcode) !== 0) ok = false;
      record.state = ok ? 'sent' : 'failed';
      record.ackDeadline = 0;
      var ackData = packet && packet.data && typeof packet.data === 'object' ? packet.data : {};
      var ackMessageId = ackData.message_id;
      if (ackMessageId === undefined || ackMessageId === null) ackMessageId = ackData.messageId;
      if (ackMessageId === undefined || ackMessageId === null) ackMessageId = ackData.id;
      record.serverMessageId = ackMessageId === undefined || ackMessageId === null ? '' : String(ackMessageId);
      record.serverTime = Number(ackData.time || 0);
      record.errorCategory = ok ? '' : 'business_error';
      record.errorText = ok ? '' : '服务器拒绝发送';
      if (!this._writeChatyBgOutbox(record, 'ack', { result: ok ? 'success' : 'business_error' })) return false;
      var historySaved = this._persistChatyBgFinalMessage(record, ok, packet || {});
      if (historySaved) {
        var chatList = this._loadChatyBgChatList();
        var found = -1;
        for (var i = 0; i < chatList.length; i++) {
          if (chatList[i] && chatList[i].type === record.chatType && String(chatList[i].id) === record.chatId) { found = i; break; }
        }
        var preview = record.displayMessage && record.displayMessage.text ? record.displayMessage.text : '';
        var lastTime = record.displayMessage && record.displayMessage.time ? record.displayMessage.time : Math.floor(record.createdAt / 1000);
        var entry = found >= 0 ? chatList.splice(found, 1)[0] : {
          id: record.chatId, type: record.chatType, name: record.chatName || record.chatId, unread: 0
        };
        entry.lastMsg = preview;
        entry.lastTime = lastTime;
        chatList.unshift(entry);
        this._writeChatyBgChatList(chatList);
        this._pushChatyBgChatListToFg(chatList);
      }
      if (ok && historySaved) removeChatyOutboxRecord(this.$chatyBgDbase, record.localId);
      this._chatyPushOutboxUpdateToFg(record, { removed: ok && historySaved });
      this._chatyPushSendAckToFg({
        chatType: record.chatType,
        chatId: record.chatId,
        localId: record.localId,
        status: ok ? 'ok' : 'failed'
      });
      return historySaved;
    },

    _chatyPushOutboxUpdateToFg: function (record, extra) {
      if (!this._chatyFgActive || typeof $falcon === 'undefined' || !record) return;
      $falcon.trigger('chaty_bg_msg', {
        type: 'outbox_update',
        data: Object.assign({
          localId: record.localId,
          chatType: record.chatType,
          chatId: record.chatId,
          state: record.state
        }, extra || {})
      });
    },

    _reconcileChatyBgSelfOutbox: function (chatType, chatId, data) {
      var records = this._loadChatyBgOutbox();
      var clientId = String((data && (data.client_msg_id || data.clientMsgId || data.local_id)) || '');
      var raw = data && data.message;
      var candidates = [];
      for (var i = 0; i < records.length; i++) {
        var record = records[i];
        if (record.chatType !== chatType || record.chatId !== String(chatId)) continue;
        if (record.state !== 'awaiting_ack' && record.state !== 'uncertain' && record.state !== 'failed') continue;
        if (clientId && record.clientMsgId === clientId) {
          candidates = [record];
          break;
        }
        if (!clientId && typeof raw === 'string' && record.rawMessage === raw) {
          var gap = Math.abs(Number((data && data.time) || 0) * 1000 - record.createdAt);
          if (gap <= 30000) candidates.push(record);
        }
      }
      if (candidates.length !== 1) return false;
      return this._finalizeChatyBgOutbox(candidates[0], {
        status: 'ok',
        retcode: 0,
        data: { message_id: data.message_id, time: data.time }
      });
    },

    _computeChatyBgCipherPassword: function (config) {
      var token = String((config && config.wsToken) || '');
      var mac = normalizeMacAddress((config && config.transportMac) || '');
      if (!mac) mac = normalizeMacAddress(token);
      return mac || token;
    },

    _sendChatyBgPacket: function (payload) {
      if (!this.chatyBgWs) throw new Error('socket not ready');
      var config = this.$chatyBgDbase ? readChatyConfig(this.$chatyBgDbase) : {};
      var password = this._chatyBgCipherPassword || this._computeChatyBgCipherPassword(config);
      return this.chatyBgWs.send(transportEncryptObject(payload, password));
    },

    _sendChatyBgRequest: function (payload, timeoutMs) {
      var self = this;
      var packet = payload && typeof payload === 'object' ? payload : {};
      if (!packet.echo) packet.echo = 'bg_req_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
      var echo = String(packet.echo);
      var waitMs = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 15000;
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () {
          delete self._chatyBgPendingEchoWaiters[echo];
          reject(new Error('request timeout'));
        }, waitMs);
        self._chatyBgPendingEchoWaiters[echo] = {
          resolve: function (data) {
            clearTimeout(timer);
            delete self._chatyBgPendingEchoWaiters[echo];
            resolve(data);
          },
          reject: function (err) {
            clearTimeout(timer);
            delete self._chatyBgPendingEchoWaiters[echo];
            reject(err instanceof Error ? err : new Error(String(err || 'request failed')));
          }
        };
        try {
          self._sendChatyBgPacket(packet);
        } catch (e) {
          clearTimeout(timer);
          delete self._chatyBgPendingEchoWaiters[echo];
          reject(e);
        }
      });
    },

    _enqueueChatyBgWsSend: function (payload) {
      var self = this;
      var chain = this._chatyBgSendChain || Promise.resolve();
      this._chatyBgSendChain = chain.then(function () {
        return self._processChatyBgWsSend(payload);
      }).catch(function () {
        self._queueChatyBgSend(payload);
        return null;
      });
      return this._chatyBgSendChain;
    },

    _processChatyBgWsSend: async function (payload) {
      if (!payload || typeof payload !== 'object') return null;
      var nextPayload = payload;
      try {
        nextPayload = await this._prepareChatyBgOutgoingPayload(payload);
      } catch (e) {
        this._chatyPushSendAckToFg({
          echo: payload.echo || '',
          status: 'failed',
          retcode: 1,
          message: e && e.message ? e.message : String(e || 'send failed'),
          wording: e && e.message ? e.message : String(e || 'send failed')
        });
        return null;
      }
      if (!this.chatyBgWs || !this._chatyBgAuthed) {
        this._queueChatyBgSend(nextPayload);
        return null;
      }
      this._sendChatyBgPacket(nextPayload);
      return nextPayload;
    },

    _prepareChatyBgOutgoingPayload: async function (payload) {
      if (!payload || typeof payload !== 'object') return payload;
      var nextPayload = JSON.parse(JSON.stringify(payload));
      var params = nextPayload.params && typeof nextPayload.params === 'object' ? nextPayload.params : null;
      if (!params || typeof params.message !== 'string') return nextPayload;
      if (nextPayload.action !== 'send_private_msg' && nextPayload.action !== 'send_group_msg' && nextPayload.action !== 'send_msg') {
        return nextPayload;
      }
      params.message = await this._replaceChatyLocalImagesInMessage(params.message);
      nextPayload.params = params;
      return nextPayload;
    },

    _replaceChatyLocalImagesInMessage: async function (messageText) {
      var text = String(messageText || '');
      if (text.indexOf('[CQ:image,') < 0) return text;
      var re = /\[CQ:image,([^\]]+)\]/g;
      var last = 0;
      var out = '';
      var match = null;
      while ((match = re.exec(text)) !== null) {
        out += text.slice(last, match.index);
        var params = parseChatyCqParams(match[1]);
        var src = params.file || params.url || '';
        if (isLocalImageSource(src)) {
          var finalUrl = await this._uploadChatyLocalImage(src);
          params.file = finalUrl;
          params.url = finalUrl;
        }
        out += buildChatyCqSegment('image', params);
        last = match.index + match[0].length;
      }
      out += text.slice(last);
      return out;
    },

    _shellExecText: function (command) {
      var shell = this.$chatyBgShell || this.Shell || null;
      if (!shell || typeof shell.exec !== 'function') throw new Error('shell unavailable');
      var result = shell.exec(command);
      if (result && typeof result.output === 'string') return String(result.output || '');
      return typeof result === 'string' ? result : '';
    },

    _readChatyFileSizeBytesAsync: async function (path) {
      var shell = this.$chatyBgShell || this.Shell || null;
      if (shell && typeof shell.getFileSizeAsync === 'function') {
        try {
          var size = await shell.getFileSizeAsync(path);
          if (size > 0) return size;
        } catch(e) {}
      }
      return this._readChatyFileSizeBytes(path);
    },

    _readChatyFileSizeBytes: function (path) {
      var cmd = 'sh -c "wc -c < ' + quoteShellPath(path) + ' 2>/dev/null || stat -c%s ' + quoteShellPath(path) + ' 2>/dev/null"';
      var output = this._shellExecText(cmd);
      var m = String(output || '').match(/(\d{1,12})/);
      if (!m) throw new Error('cannot read file size');
      var size = parseInt(m[1], 10);
      if (isNaN(size) || size <= 0) throw new Error('empty file');
      return size;
    },

    _readChatyFileChunkBase64Async: async function (path, chunkIndex, chunkBytes) {
      var bs = parseInt(chunkBytes, 10);
      if (isNaN(bs) || bs <= 0) bs = 32768;
      var skip = parseInt(chunkIndex, 10);
      if (isNaN(skip) || skip < 0) skip = 0;
      
      var shell = this.$chatyBgShell || this.Shell || null;
      if (shell && typeof shell.readFileChunkBase64Async === 'function') {
        try {
          var b64 = await shell.readFileChunkBase64Async(path, skip * bs, bs);
          if (b64) return b64;
        } catch(e) {}
      }
      return this._readChatyFileChunkBase64(path, chunkIndex, chunkBytes);
    },

    _readChatyFileChunkBase64: function (path, chunkIndex, chunkBytes) {
      var bs = parseInt(chunkBytes, 10);
      if (isNaN(bs) || bs <= 0) bs = 32768;
      var skip = parseInt(chunkIndex, 10);
      if (isNaN(skip) || skip < 0) skip = 0;
      var cmd = 'sh -c "dd if=' + quoteShellPath(path) + ' bs=' + bs + ' skip=' + skip + ' count=1 2>/dev/null | (base64 2>/dev/null || toybox base64 2>/dev/null) | tr -d \'\\r\\n\'"';
      return String(this._shellExecText(cmd) || '').replace(/\s+/g, '');
    },

    _assertChatyBgRequestOk: function (resp, fallbackMessage) {
      var ok = !!resp && (resp.status === undefined || resp.status === 'ok' || resp.status === 'success');
      if (resp && resp.retcode !== undefined && resp.retcode !== 0) ok = false;
      if (ok) return resp;
      var msg = '';
      if (resp) msg = resp.wording || resp.message || '';
      if (!msg) msg = fallbackMessage || 'request failed';
      throw new Error(String(msg));
    },

    _uploadChatyLocalImage: async function (source) {
      var path = String(source || '').replace(/^file:\/\//, '');
      if (!path) throw new Error('missing local image path');
      var totalSize = await this._readChatyFileSizeBytesAsync(path);
      if (totalSize > 12 * 1024 * 1024) throw new Error('image too large');
      var uploadId = 'u_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
      var mime = guessChatyMimeByPath(path);
      var fileName = path.split('/').pop().split('\\').pop() || ('image_' + Date.now() + '.jpg');
      var chunkBytes = 32768;
      var totalChunks = Math.ceil(totalSize / chunkBytes);
      var beginResp = this._assertChatyBgRequestOk(await this._sendChatyBgRequest({
        action: 'upload_begin',
        echo: 'bg_upload_begin_' + uploadId,
        params: {
          upload_id: uploadId,
          file_name: fileName,
          mime: mime,
          total_size: totalSize
        }
      }, 15000), 'upload begin failed');
      var beginData = beginResp && beginResp.data ? beginResp.data : {};
      var chunkLimit = parseInt(beginData.chunk_limit, 10);
      if (!isNaN(chunkLimit) && chunkLimit > 1024) {
        chunkBytes = Math.min(chunkLimit, 32768);
        totalChunks = Math.ceil(totalSize / chunkBytes);
      }
      for (var i = 0; i < totalChunks; i++) {
        var base64Chunk = await this._readChatyFileChunkBase64Async(path, i, chunkBytes);
        if (!base64Chunk) {
          throw new Error('failed to read image chunk');
        }
        this._assertChatyBgRequestOk(await this._sendChatyBgRequest({
          action: 'upload_chunk',
          echo: 'bg_upload_chunk_' + uploadId + '_' + i,
          params: {
            upload_id: uploadId,
            index: i,
            total_chunks: totalChunks,
            data: base64Chunk
          }
        }, 15000), 'upload chunk failed');
      }
      var commitResp = this._assertChatyBgRequestOk(await this._sendChatyBgRequest({
        action: 'upload_commit',
        echo: 'bg_upload_commit_' + uploadId,
        params: {
          upload_id: uploadId
        }
      }, 20000), 'upload commit failed');
      var respData = commitResp && commitResp.data ? commitResp.data : {};
      if (!respData.url) throw new Error('upload url missing');
      return String(respData.url);
    },

    _pushChatyBgHistoryStatus: function (type, data) {
      this._chatyPushListToFg(type, data || {});
    },

    _computeChatyUnreadFromList: function (chatList) {
      var list = Array.isArray(chatList) ? chatList : [];
      var unread = 0;
      for (var i = 0; i < list.length; i++) {
        unread += parseInt((list[i] && list[i].unread) || 0, 10) || 0;
      }
      return unread;
    },

    _loadChatyBgChatList: function () {
      if (!this.$chatyBgDbase) return [];
      try {
        var chatList = this.$chatyBgDbase.read('chaty_chat_list') || [];
        return Array.isArray(chatList) ? chatList : [];
      } catch (e) {
        return [];
      }
    },

    _writeChatyBgChatList: function (chatList) {
      if (!this.$chatyBgDbase) return;
      try { this.$chatyBgDbase.write('chaty_chat_list', chatList); } catch (e) {}
    },

    _updateChatyBgUnreadState: function (chatList) {
      this.chatyBgUnread = this._computeChatyUnreadFromList(chatList);
      this.syncChatyBgState();
    },

    _pushChatyBgChatListToFg: function (chatList) {
      this._chatyPushListToFg('chat_list_update', Array.isArray(chatList) ? chatList : []);
    },

    markChatyChatSeen: function (chatType, chatId) {
      if (!this.$chatyBgDbase) return;
      var sid = String(chatId || '');
      if (!sid) return;
      var chatList = this._loadChatyBgChatList();
      var changed = false;
      for (var i = 0; i < chatList.length; i++) {
        var item = chatList[i];
        if (!item) continue;
        if (String(item.id) === sid && item.type === chatType) {
          if ((item.unread || 0) !== 0) {
            item.unread = 0;
            changed = true;
          }
          break;
        }
      }
      if (!changed) {
        this._updateChatyBgUnreadState(chatList);
        return;
      }
      this._writeChatyBgChatList(chatList);
      this._updateChatyBgUnreadState(chatList);
      this._pushChatyBgChatListToFg(chatList);
    },

    _applyChatyBgHistoryBatch: function (batch) {
      if (!this.$chatyBgDbase || !Array.isArray(batch) || batch.length === 0) return;
      var touched = {};
      var maxSeq = 0;
      var markUnread = !!this._chatyBgReplayUnreadMode;
      for (var i = 0; i < batch.length; i++) {
        var item = batch[i];
        if (!item) continue;
        var chatType = item.chat_type;
        var chatId = String(item.chat_id || '');
        if (!chatType || !chatId) continue;
        var msgId = item.message_id !== undefined && item.message_id !== null ? String(item.message_id) : null;
        var msgKey = buildChatyMessageStoreKey(chatType, chatId);
        var entry = touched[msgKey];
        if (!entry) {
          entry = {
            window: loadChatyMessageWindow(this.$chatyBgDbase, chatType, chatId, CHATY_MESSAGE_WINDOW_SHARDS),
            messages: []
          };
          entry.messages = entry.window.messages || [];
          touched[msgKey] = entry;
        }
        var msgs = entry.messages;
        var textPreview = this.chatyExtractText(item.message);
        var senderId = String(item.sender_id || '');
        var time = item.time || Math.floor(Date.now() / 1000);
        var exists = false;
        for (var j = msgs.length - 1; j >= Math.max(0, msgs.length - 200); j--) {
          var old = msgs[j];
          if (msgId && String(old.msgId || '') === msgId) { exists = true; break; }
          if (!msgId && old.time === time && old.senderId === senderId && old.raw === item.message) { exists = true; break; }
        }
        if (exists) continue;
        msgs.push({
          msgId: msgId,
          senderName: item.sender_name || senderId,
          senderId: senderId,
          senderAvatar: normalizeChatyAvatarUrl(item.sender_avatar || item.avatar || (item.sender && item.sender.avatar)),
          text: textPreview,
          parts: null,
          raw: item.message,
          time: time,
          isSelf: senderId === String((readChatyConfig(this.$chatyBgDbase) || {}).selfId || '')
        });
        var seq = parseInt(item.seq || item.message_id, 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
        if (!touched[msgKey + '_meta']) {
          touched[msgKey + '_meta'] = {
            chatType: chatType,
            chatId: chatId,
            senderName: item.sender_name || senderId,
            textPreview: textPreview,
            time: time,
            unreadCount: 0,
            noticeSenderName: item.sender_name || senderId,
            noticeText: textPreview
          };
        }
        touched[msgKey + '_meta'].senderName = item.sender_name || senderId;
        touched[msgKey + '_meta'].textPreview = textPreview;
        touched[msgKey + '_meta'].time = time;
        if (markUnread && senderId !== String((readChatyConfig(this.$chatyBgDbase) || {}).selfId || '')) {
          touched[msgKey + '_meta'].unreadCount += 1;
          touched[msgKey + '_meta'].noticeSenderName = item.sender_name || senderId;
          touched[msgKey + '_meta'].noticeText = textPreview;
        }
      }

      var chatList = this._loadChatyBgChatList();

      for (var key in touched) {
        if (!touched.hasOwnProperty(key)) continue;
        if (/_meta$/.test(key)) continue;
        var entry2 = touched[key] || {};
        var arr = entry2.messages || [];
        arr.sort(function (a, b) { return (a.time || 0) - (b.time || 0); });
        var meta = key.replace(/^chaty_msg_/, '').split('_');
        var chatType2 = meta[0];
        var chatId2 = meta.slice(1).join('_');
        var metaInfo = touched[key + '_meta'] || {};
        persistChatyLoadedMessageWindow(this.$chatyBgDbase, chatType2, chatId2, (entry2.window && entry2.window.startShard) || 0, arr);
        var extra = metaInfo;
        var lastMsg = arr.length > 0 ? arr[arr.length - 1] : null;
        if (!lastMsg) continue;
        var found = -1;
        for (var n = 0; n < chatList.length; n++) {
          if (String(chatList[n].id) === String(chatId2) && chatList[n].type === chatType2) {
            found = n;
            break;
          }
        }
        var chatName = chatType2 === 'group' ? ('群' + chatId2) : (lastMsg.senderName || chatId2);
        var chatAvatar = this.getChatyBgAvatarCandidate(chatType2, chatId2, chatType2 === 'private' ? lastMsg.senderAvatar : '');
        if (found >= 0) {
          if (!chatList[found].lastTime || lastMsg.time >= chatList[found].lastTime) {
            chatList[found].lastMsg = lastMsg.text;
            chatList[found].lastTime = lastMsg.time;
            if (!chatList[found].name) chatList[found].name = chatName;
          }
          if (chatAvatar) chatList[found].avatar = chatAvatar;
          if (extra.unreadCount > 0) {
            chatList[found].unread = (parseInt(chatList[found].unread, 10) || 0) + extra.unreadCount;
          }
        } else {
          chatList.push({
            id: chatId2,
            name: chatName,
            type: chatType2,
            avatar: chatAvatar,
            lastMsg: lastMsg.text,
            lastTime: lastMsg.time,
            unread: extra.unreadCount > 0 ? extra.unreadCount : 0
          });
        }
        if (extra.unreadCount > 0 && !this._chatyFgActive) {
          var noticeDesc = chatType2 === 'group'
            ? ((extra.noticeSenderName || chatName) + ': ' + (extra.noticeText || lastMsg.text || ''))
            : (extra.noticeText || lastMsg.text || '');
          this.pushChatyDesktopNotice('💬', '#38bdf8', chatName, noticeDesc, chatType2, chatId2, extra.unreadCount);
        }
      }
      chatList.sort(function (a, b) { return (b.lastTime || 0) - (a.lastTime || 0); });
      this._writeChatyBgChatList(chatList);
      this._updateChatyBgUnreadState(chatList);
      this._pushChatyBgChatListToFg(chatList);
      if (maxSeq > 0) updateChatyStoredLastSeq(this.$chatyBgDbase, maxSeq);
    },

    _writeChatyDesktopMessages: function () {
      if (!this.$chatyBgDbase) return;
      var chatyMsgs = [];
      if (Array.isArray(this.desktopMessages)) {
        for (var i = 0; i < this.desktopMessages.length; i++) {
          if (this.desktopMessages[i] && this.desktopMessages[i].route === 'chaty') chatyMsgs.push(this.desktopMessages[i]);
        }
      }
      try { this.$chatyBgDbase.write('chaty_desktop_messages', chatyMsgs); } catch(e) {}
      try { this.$chatyBgDbase.write('ob_desktop_messages', Array.isArray(this.desktopMessages) ? this.desktopMessages : []); } catch(e2) {}
    },

    _restoreChatyDesktopMessages: function () {
      if (!this.$chatyBgDbase) return;

      var savedAll = null;
      try { savedAll = this.$chatyBgDbase.read('ob_desktop_messages'); } catch(e) { savedAll = null; }
      if (Array.isArray(savedAll) && savedAll.length > 0) {
        if (!Array.isArray(this.desktopMessages) || this.desktopMessages.length === 0) {
          this.desktopMessages = savedAll;
        }
      }

      var savedChaty = null;
      try { savedChaty = this.$chatyBgDbase.read('chaty_desktop_messages'); } catch(e2) { savedChaty = null; }

      var chatyMsgs = [];
      if (Array.isArray(savedChaty) && savedChaty.length > 0) {
        for (var i = 0; i < savedChaty.length; i++) {
          if (savedChaty[i] && savedChaty[i].route === 'chaty') chatyMsgs.push(savedChaty[i]);
        }
      } else if (Array.isArray(savedAll) && savedAll.length > 0) {
        for (var j = 0; j < savedAll.length; j++) {
          if (savedAll[j] && savedAll[j].route === 'chaty') chatyMsgs.push(savedAll[j]);
        }
      }

      if (chatyMsgs.length > 0) {
        var base = [];
        if (Array.isArray(this.desktopMessages) && this.desktopMessages.length > 0) {
          for (var k = 0; k < this.desktopMessages.length; k++) {
            if (this.desktopMessages[k] && this.desktopMessages[k].route !== 'chaty') base.push(this.desktopMessages[k]);
          }
        }
        this.desktopMessages = chatyMsgs.concat(base);
        if (this.desktopMessages.length > 30) this.desktopMessages = this.desktopMessages.slice(0, 30);
      }

      this._updateChatyBgUnreadState(this._loadChatyBgChatList());
    },

    _queueChatyBgSend: function (payload) {
      if (!payload) return;
      this._chatyPendingWsSends.push(payload);
      if (this._chatyPendingWsSends.length > 100) {
        // Legacy non-message actions are bounded, but message sends now live
        // in the durable outbox and never pass through this array.
        this._chatyPendingWsSends = this._chatyPendingWsSends.slice(0, 100);
      }
    },

    _flushChatyBgPendingSends: function () {
      if (!this.chatyBgWs || !this._chatyBgAuthed) return;
      var records = this._recoverChatyBgOutbox();
      for (var r = 0; r < records.length; r++) {
        if (records[r].state === 'queued') this._enqueueChatyBgOutbox(records[r].localId);
      }
      if (!this._chatyPendingWsSends.length) return;
      var queue = this._chatyPendingWsSends.slice();
      this._chatyPendingWsSends = [];
      for (var i = 0; i < queue.length; i++) {
        this._enqueueChatyBgWsSend(queue[i]);
      }
    },

    ensureChatyBgConfig: function () {
      if (!this.$chatyBgDbase) return null;
      var config = readChatyConfig(this.$chatyBgDbase);

      var changed = false;
      if (!config.wsUrl) {
        config.wsUrl = CHATY_WS_URL;
        changed = true;
      }

      if (!config.wsToken) {
        var token = '';
        var sh = this.Shell;
        if (sh && sh.getWlan0Address) {
          try {
            var directValue = sh.getWlan0Address();
            if (!directValue || typeof directValue.then !== 'function') {
              token = String(directValue || '').trim();
            }
          } catch (e) {}
        }
        if (!token && sh && sh.exec) {
          try {
            var r = sh.exec('cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null');
            if (r && typeof r.output === 'string') token = String(r.output || '').trim();
            else if (typeof r === 'string') token = String(r || '').trim();
          } catch (e) {}
        }
        if (token) changed = applyChatyIdentityConfig(config, token) || changed;
      }
      if (!config.transportMac) {
        config.transportMac = normalizeMacAddress(readLocalMacAddress(this) || config.wsToken || '');
        if (config.transportMac) changed = true;
      }
      if (ensureChatyClientPassword(config)) changed = true;

      if (changed) {
        writeChatyConfig(this.$chatyBgDbase, config);
      }
      return config;
    },
    resolveChatyBgIdentity: function (onDone) {
      if (!this.$chatyBgDbase) {
        if (typeof onDone === 'function') onDone(null);
        return;
      }
      if (this._chatyBgResolveIdentityPending) return;
      this._chatyBgResolveIdentityPending = true;
      var self = this;
      resolveLocalMacAddressAsync(this, function (token) {
        self._chatyBgResolveIdentityPending = false;
        var config = readChatyConfig(self.$chatyBgDbase);
        var changed = false;
        if (token) {
          changed = applyChatyIdentityConfig(config, token) || changed;
        }
        if (changed) {
          writeChatyConfig(self.$chatyBgDbase, config);
        }
        if (typeof onDone === 'function') onDone(config);
        if (self.chatyBgEnabled && !self.chatyBgConnected && !self._chatyBgConnecting) {
          var latest = readChatyConfig(self.$chatyBgDbase);
          if (latest && latest.wsUrl && latest.wsToken && latest.transportMac) {
            self.startChatyBackground();
          }
        }
      });
    },
    initChatyBackground: function (bridgeModule) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_init_background_begin');
      if (!bridgeModule) return;
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;

      this.$chatyBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                       : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase
                       : (actualM && typeof actualM.read === 'function') ? actualM : null;
      this.$chatyBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch
                       : (actualM && typeof actualM.fetch === 'function') ? actualM : null;
      this.$chatyBgShell = (actualM.Shell && typeof actualM.Shell.exec === 'function') ? actualM.Shell : null;

      if (!this.$chatyBgDbase) return;

      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_ensure_config_begin');
      var initialConfig = this.ensureChatyBgConfig();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_ensure_config_end', 'hasToken=' + (!!(initialConfig && initialConfig.wsToken)) + ', hasMac=' + (!!(initialConfig && initialConfig.transportMac)));
      if (!initialConfig || !initialConfig.wsToken || !initialConfig.transportMac) {
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_resolve_identity_begin');
        this.resolveChatyBgIdentity();
      }

      try {
        var noticeVal = this.$chatyBgDbase.read('chaty_desktop_notice_enabled');
        this.chatyDesktopNoticeEnabled = (noticeVal !== false);
      } catch(e) {
        this.chatyDesktopNoticeEnabled = true;
      }
      try {
        var popupVal = this.$chatyBgDbase.read('chaty_popup_notice_enabled');
        this.chatyPopupNoticeEnabled = (popupVal !== false);
      } catch(e2) {
        this.chatyPopupNoticeEnabled = true;
      }

      this.chatyBgEnabled = true;
      this._recoverChatyBgOutbox();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_restore_messages_begin');
      this._restoreChatyDesktopMessages();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_restore_messages_end');

      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_start_background_begin');
      this.startChatyBackground();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_start_background_end');

      if (typeof $falcon !== 'undefined') {
        var self = this;
        if (this._chatyBgCmdHandler) {
          try { $falcon.off('chaty_bg_command', this._chatyBgCmdHandler); } catch(e) {}
        }
        this._chatyBgCmdHandler = function (e) {
          self.handleChatyBgCommand(e);
        };
        $falcon.on('chaty_bg_command', this._chatyBgCmdHandler);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_init_background_finish');
    },

    handleChatyBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;

      if (payload.action === 'set_desktop_notice') {
        var enabled = !(payload.data && payload.data.enabled === false);
        this.chatyDesktopNoticeEnabled = enabled;
        if (this.$chatyBgDbase) {
          try { this.$chatyBgDbase.write('chaty_desktop_notice_enabled', enabled); } catch(e) {}
        }
        if (!enabled) this.clearChatyDesktopMessages();
      } else if (payload.action === 'set_popup_notice') {
        var popupEnabled = !(payload.data && payload.data.enabled === false);
        this.chatyPopupNoticeEnabled = popupEnabled;
        if (this.$chatyBgDbase) {
          try { this.$chatyBgDbase.write('chaty_popup_notice_enabled', popupEnabled); } catch(e3) {}
        }
        if (!popupEnabled) this.dismissChatyPopupNotice();
      } else if (payload.action === 'refresh_bg' || payload.action === 'refresh') {
        if (this.chatyBgWs && this._chatyBgAuthed) {
          try {
            var refreshConfig = readChatyConfig(this.$chatyBgDbase);
            var refreshPassword = this._chatyBgCipherPassword || this._computeChatyBgCipherPassword(refreshConfig);
            this.chatyBgWs.send(transportEncryptObject({ action: 'get_login_info', echo: 'bg_login' }, refreshPassword));
            this.chatyBgWs.send(transportEncryptObject({ action: 'get_friend_list', echo: 'e_friends' }, refreshPassword));
            this.chatyBgWs.send(transportEncryptObject({ action: 'get_group_list', echo: 'e_groups' }, refreshPassword));
          } catch(e) {}
        }
        this.syncChatyBgState();
      } else if (payload.action === 'ws_send') {
        if (payload.data) {
          if (payload.data.action === 'set_profile' && payload.data.params && payload.data.params.nickname) {
            this._chatyPendingNickEcho = String(payload.data.echo || '');
            this._chatyPendingNickValue = String(payload.data.params.nickname || '');
          }
          if (this.chatyBgWs && this._chatyBgAuthed) {
            try {
              this._enqueueChatyBgWsSend(payload.data);
            } catch(e) {
              this._queueChatyBgSend(payload.data);
            }
          } else {
            this._queueChatyBgSend(payload.data);
            if (!this.chatyBgConnected && !this._chatyBgConnecting) {
              this.chatyBgEnabled = true;
              this.resetChatyReconnectState();
              this.startChatyBackground();
            }
          }
        }
      } else if (payload.action === 'outbox_enqueue' || payload.action === 'outbox_retry') {
        var localId = payload.data && payload.data.localId ? String(payload.data.localId) : '';
        if (localId) this._enqueueChatyBgOutbox(localId);
        if ((!this.chatyBgWs || !this._chatyBgAuthed) && !this._chatyBgConnecting) {
          this.chatyBgEnabled = true;
          this.resetChatyReconnectState();
          this.startChatyBackground();
        }
      } else if (payload.action === 'outbox_cancel_chat') {
        var cancelType = payload.data && payload.data.chatType === 'group' ? 'group' : 'private';
        var cancelId = String((payload.data && payload.data.chatId) || '');
        var cancelRecords = this._loadChatyBgOutbox();
        for (var ci = 0; ci < cancelRecords.length; ci++) {
          var cancelRecord = cancelRecords[ci];
          if (cancelRecord.chatType !== cancelType || cancelRecord.chatId !== cancelId) continue;
          this._clearChatyBgOutboxAckTimer(cancelRecord.localId);
          delete this._chatyBgOutboxInFlight[cancelRecord.localId];
        }
      } else if (payload.action === 'fg_opened') {
        this._chatyFgActive = true;
        // ★改动2: 前台打开时清桌面通知
        this.clearChatyDesktopMessages();
        this.dismissChatyPopupNotice();
        this._resetChatyBgLoopTimers();
        this._chatyPushStateToFg();
      } else if (payload.action === 'fg_closed') {
        this._chatyFgActive = false;
        this._resetChatyBgLoopTimers();
      } else if (payload.action === 'connect') {
        this.chatyBgEnabled = true;
        if (payload.data) {
          if (this.$chatyBgDbase) {
            try {
              var config = readChatyConfig(this.$chatyBgDbase);
              if (payload.data.wsUrl) config.wsUrl = payload.data.wsUrl;
              if (payload.data.wsToken !== undefined) config.wsToken = payload.data.wsToken;
              writeChatyConfig(this.$chatyBgDbase, config);
            } catch(e) {}
          }
        }
        var force = !!(payload.data && payload.data.force);
        if (force) {
          this.resetChatyReconnectState();
          this.startChatyBackground();
        } else if (!this.chatyBgConnected && !this._chatyBgConnecting) {
          this.resetChatyReconnectState();
          this.startChatyBackground();
        }
      } else if (payload.action === 'disconnect') {
        this.stopChatyBackground();
      } else if (payload.action === 'chat_seen') {
        var seenType = payload.data ? payload.data.chatType : '';
        var seenId = payload.data ? payload.data.chatId : '';
        if (seenType && seenId) this.markChatyChatSeen(seenType, seenId);
      }
    },

    clearChatyDesktopMessages: function () {
      if (this.$chatyBgDbase) {
        try { this.$chatyBgDbase.write('chaty_desktop_messages', []); } catch (e) {}
      }
      this._updateChatyBgUnreadState(this._loadChatyBgChatList());
      clearDesktopNotifications(this, 'chaty');
    },

    resetChatyReconnectState: function () {
      if (this._chatyBgReconnectTimer) {
        clearTimeout(this._chatyBgReconnectTimer);
        this._chatyBgReconnectTimer = null;
      }
      if (this._chatyBgThrottleTimer) {
        clearTimeout(this._chatyBgThrottleTimer);
        this._chatyBgThrottleTimer = null;
      }
      this._chatyBgTransportReady = false;
      this._chatyBgReconnectAttempt = 0;
    },

    _markChatyBgConnected: function () {
      var changed = this.chatyBgConnected !== true;
      var nowMs = Date.now();
      if (this._chatyBgReconnectTimer) {
        clearTimeout(this._chatyBgReconnectTimer);
        this._chatyBgReconnectTimer = null;
      }
      if (this._chatyBgThrottleTimer) {
        clearTimeout(this._chatyBgThrottleTimer);
        this._chatyBgThrottleTimer = null;
      }
      this._chatyBgConnecting = false;
      this._chatyBgLastConnectTime = nowMs;
      this._chatyBgConnectedAt = nowMs;
      this._chatyBgLastInboundAt = nowMs;
      if (!changed) return;
      this.chatyBgConnected = true;
      this.syncChatyBgState();
      this._chatyPushStateToFg();
    },

    scheduleChatyReconnect: function () {
      if (!this.chatyBgEnabled) return;
      if (this._chatyBgManualStop) return;
      if (this._chatyBgReconnectTimer) return;
      if (this._chatyBgConnecting) return;

      var nextAttempt = this._chatyBgReconnectAttempt + 1;
      var delay = nextAttempt <= 3
        ? CHATY_RECONNECT_BASE_DELAY
        : CHATY_RECONNECT_BASE_DELAY * Math.pow(2, nextAttempt - 3);

      if (this._chatyBgLastSessionDuration > 0 && this._chatyBgLastSessionDuration < CHATY_RECONNECT_STABLE_THRESHOLD) {
        delay = Math.max(delay, CHATY_RECONNECT_MIN_UNSTABLE_DELAY);
      }

      delay = Math.min(delay, CHATY_RECONNECT_MAX_DELAY);
      delay = Math.floor(delay * (0.75 + Math.random() * 0.5));

      var self = this;

      this._chatyBgReconnectAttempt = nextAttempt;
      this._chatyBgReconnectTimer = setTimeout(function () {
        self._chatyBgReconnectTimer = null;
        if (self.chatyBgEnabled && !self.chatyBgConnected && !self._chatyBgConnecting) self.startChatyBackground();
      }, delay);
    },

    _destroyChatyBgSocket: function () {
      this._markChatyBgWrittenOutboxUncertain('connection_lost');
      var outboxTimers = this._chatyBgOutboxAckTimers || {};
      for (var outboxLocalId in outboxTimers) {
        if (outboxTimers.hasOwnProperty(outboxLocalId)) clearTimeout(outboxTimers[outboxLocalId]);
      }
      this._chatyBgOutboxAckTimers = {};
      this.stopChatyBgHeartbeat();
      if (this._chatyBgHealthTimer) { clearInterval(this._chatyBgHealthTimer); this._chatyBgHealthTimer = null; }
      if (this._chatyBgAuthTimeoutTimer) { clearTimeout(this._chatyBgAuthTimeoutTimer); this._chatyBgAuthTimeoutTimer = null; }
      if (this._chatyBgOnlineStatusTimer) { clearTimeout(this._chatyBgOnlineStatusTimer); this._chatyBgOnlineStatusTimer = null; }
      if (this._chatyBgInitialSyncTimers && this._chatyBgInitialSyncTimers.length) {
        for (var i = 0; i < this._chatyBgInitialSyncTimers.length; i++) {
          clearTimeout(this._chatyBgInitialSyncTimers[i]);
        }
      }
      this._chatyBgInitialSyncTimers = [];
      this._chatyBgPushBound = false;
      this._chatyBgAuthSent = false;
      this._chatyBgAuthSending = false;
      this._chatyBgHbSending = false;
      this._chatyBgAuthed = false;
      this._chatyBgTransportReady = false;
      this._chatyBgConnecting = false;
      this._chatyBgCipherPassword = '';
      this._chatyBgSendChain = null;
      this._chatyBgHealthChecking = false;
      this._chatyBgHealthFailCount = 0;
      this._chatyBgLastInboundAt = 0;
      this._chatyBgStatusCacheAt = 0;
      this._chatyBgStatusCache = null;
      this._chatyBgPendingOnlineStatus = null;
      this._chatyBgLastOnlineStatusAt = 0;
      var waiters = this._chatyBgPendingEchoWaiters || {};
      for (var echo in waiters) {
        if (waiters.hasOwnProperty(echo) && waiters[echo] && waiters[echo].reject) {
          waiters[echo].reject(new Error('socket closed'));
        }
      }
      this._chatyBgPendingEchoWaiters = {};
      if (this.chatyBgWsTimer) { clearInterval(this.chatyBgWsTimer); this.chatyBgWsTimer = null; }
      if (this.chatyBgWs) {
        try { this.chatyBgWs.close(); } catch(e) {}
        try { this.chatyBgWs.destroy(); } catch(e) {}
        this.chatyBgWs = null;
      }
    },

    handleChatyBgDisconnect: function () {
      var nowMs = Date.now();
      if (this._chatyBgConnectedAt > 0) {
        this._chatyBgLastSessionDuration = nowMs - this._chatyBgConnectedAt;
        if (this._chatyBgLastSessionDuration >= CHATY_RECONNECT_STABLE_THRESHOLD) {
          this._chatyBgReconnectAttempt = 0;
        }
      } else {
        this._chatyBgLastSessionDuration = 0;
      }
      this._destroyChatyBgSocket();
      this._chatyBgConnectedAt = 0;
      this.chatyBgConnected = false;
      this.syncChatyBgState();
      this._chatyPushStateToFg();
      this.scheduleChatyReconnect();
    },

    _chatyPushStateToFg: function () {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_state', {
        connected: this.chatyBgConnected,
        nick: this.chatyBgNick,
        selfId: this.$chatyBgDbase ? (readChatyConfig(this.$chatyBgDbase).selfId || '') : ''
      });
    },

    _chatyPushMsgToFg: function (chatType, chatId, chatName, msgObj) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: 'new_message',
        chatType: chatType,
        chatId: chatId,
        chatName: chatName,
        message: msgObj
      });
    },

    _chatyPushRecallToFg: function (chatType, chatId, messageId) {
      if (!this._chatyFgActive || typeof $falcon === 'undefined') return;
      $falcon.trigger('chaty_bg_msg', {
        type: 'message_recall',
        data: { chatType: chatType, chatId: String(chatId), messageId: String(messageId) }
      });
    },

    _chatyPushListToFg: function (listType, data) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: listType,
        data: data
      });
    },

    _chatyPushSendAckToFg: function (payload) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: 'send_ack',
        data: payload || {}
      });
    },

    stopChatyBgHeartbeat: function () {
      if (this._chatyBgHeartbeatKickTimer) {
        clearTimeout(this._chatyBgHeartbeatKickTimer);
        this._chatyBgHeartbeatKickTimer = null;
      }
      if (this._chatyBgHeartbeatTimer) {
        clearInterval(this._chatyBgHeartbeatTimer);
        this._chatyBgHeartbeatTimer = null;
      }
    },

    startChatyBgHealthCheck: function () {
      if (this._chatyBgHealthTimer) {
        clearInterval(this._chatyBgHealthTimer);
        this._chatyBgHealthTimer = null;
      }
      var self = this;
      this._chatyBgLastInboundAt = Date.now();
      this._chatyBgHealthFailCount = 0;
      this._chatyBgHealthChecking = false;
      this._chatyBgHealthTimer = setInterval(function () {
        if (!self.chatyBgWs || !self.chatyBgConnected || !self._chatyBgAuthed) return;
        if (self._chatyBgHealthChecking) return;
        var elapsed = Date.now() - (self._chatyBgLastInboundAt || 0);
        if (elapsed < CHATY_HEALTH_IDLE_THRESHOLD) return;
        self._chatyBgHealthChecking = true;
        self._sendChatyBgRequest({
          action: 'get_login_info',
          echo: 'bg_health_' + Date.now()
        }, CHATY_HEALTH_REQUEST_TIMEOUT).then(function () {
          self._chatyBgLastInboundAt = Date.now();
          self._chatyBgHealthFailCount = 0;
          self._chatyBgHealthChecking = false;
        }).catch(function () {
          self._chatyBgHealthFailCount = (self._chatyBgHealthFailCount || 0) + 1;
          self._chatyBgHealthChecking = false;
          if (self._chatyBgHealthFailCount >= 2) {
            self.handleChatyBgDisconnect();
          }
        });
      }, CHATY_HEALTH_CHECK_INTERVAL);
    },

    sendChatyBgHeartbeat: async function () {
      if (!this.chatyBgWs || !this.chatyBgConnected || !this._chatyBgAuthed || this._chatyBgHbSending) return;
      this._chatyBgHbSending = true;
      var statusSnapshot = await this._getChatyBgStatusSnapshot(false);
      var batteryInfo = statusSnapshot.batteryInfo;
      var sent = false;
      try {
        var cfg = this.$chatyBgDbase ? readChatyConfig(this.$chatyBgDbase) : {};
        var transportPassword = this._chatyBgCipherPassword || this._computeChatyBgCipherPassword(cfg);
        var activityStatus = statusSnapshot.activityStatus;
        this.chatyBgWs.send(transportEncryptObject({
          action: 'heartbeat',
          params: {
            battery: batteryInfo && batteryInfo.level >= 0 ? batteryInfo.level : -1,
            battery_status: batteryInfo ? (batteryInfo.status || '') : '',
            activity_status: activityStatus
          },
          echo: 'bg_heartbeat_' + Date.now()
        }, transportPassword));
        sent = true;
      } catch (e) {
      } finally {
        this._chatyBgHbSending = false;
      }
      if (sent) {
        this._chatyBgHbFailCount = 0;
      } else {
        this._chatyBgHbFailCount = (this._chatyBgHbFailCount || 0) + 1;
        // 连续 3 次心跳发送失败视为底层 socket 已不可用，主动断开重连
        if (this._chatyBgHbFailCount >= 3) {
          this._chatyBgHbFailCount = 0;
          this.handleChatyBgDisconnect();
        }
      }
    },

    sendChatyBgAuth: async function () {
      if (!this.chatyBgWs || this._chatyBgAuthSent || this._chatyBgAuthSending || !this.$chatyBgDbase) return;
      this._chatyBgAuthSending = true;
      try {
        var config = this.ensureChatyBgConfig() || {};
        var statusSnapshot = await this._getChatyBgStatusSnapshot(true);
        var batteryInfo = statusSnapshot.batteryInfo;
        var transportPassword = this._chatyBgCipherPassword || this._computeChatyBgCipherPassword(config);
        var lastSeq = parseInt(config.lastSeq, 10);
        var activityStatus = statusSnapshot.activityStatus;
        if (isNaN(lastSeq) || lastSeq < 0) lastSeq = 0;
        this._chatyBgCipherPassword = transportPassword;
        this.chatyBgWs.send(JSON.stringify({
          action: 'auth',
          params: {
            access_token: config.wsToken || '',
            mac_address: normalizeMacAddress(transportPassword) || '',
            nickname: config.selfNick || '',
            last_seq: lastSeq,
            battery: batteryInfo && batteryInfo.level >= 0 ? batteryInfo.level : -1,
            battery_status: batteryInfo ? (batteryInfo.status || '') : '',
            activity_status: activityStatus
          },
          echo: 'bg_auth_' + Date.now()
        }));
        this._chatyBgAuthSent = true;
      } catch (e) {
      } finally {
        this._chatyBgAuthSending = false;
      }
    },

    startChatyBgHeartbeat: function () {
      this.stopChatyBgHeartbeat();
      this.sendChatyBgHeartbeat();
      var self = this;
      this._chatyBgHeartbeatTimer = setInterval(function () {
        self.sendChatyBgHeartbeat();
      }, CHATY_HEARTBEAT_INTERVAL);
    },

    _getChatyBgStatusSnapshot: async function (forceFresh) {
      var now = Date.now();
      if (!forceFresh && this._chatyBgStatusCache && (now - this._chatyBgStatusCacheAt) < CHATY_STATUS_CACHE_TTL) {
        return this._chatyBgStatusCache;
      }
      var snapshot = {
        batteryInfo: await readBatteryInfoAsync(this),
        activityStatus: readChatyRuntimeStatus(this)
      };
      this._chatyBgStatusCache = snapshot;
      this._chatyBgStatusCacheAt = now;
      return snapshot;
    },

    _scheduleChatyBgInitialSync: function () {
      if (this._chatyBgInitialSyncTimers && this._chatyBgInitialSyncTimers.length) {
        for (var i = 0; i < this._chatyBgInitialSyncTimers.length; i++) {
          clearTimeout(this._chatyBgInitialSyncTimers[i]);
        }
      }
      this._chatyBgInitialSyncTimers = [];
      var self = this;
      var tasks = [
        { delay: 0, payload: { action: 'get_login_info', echo: 'bg_login' } },
        { delay: 120, payload: { action: 'get_friend_list', echo: 'e_friends' } },
        { delay: 240, payload: { action: 'get_group_list', echo: 'e_groups' } }
      ];
      for (var j = 0; j < tasks.length; j++) {
        (function (task) {
          var timer = setTimeout(function () {
            var list = self._chatyBgInitialSyncTimers || [];
            for (var k = list.length - 1; k >= 0; k--) {
              if (list[k] === timer) list.splice(k, 1);
            }
            if (!self.chatyBgWs || !self._chatyBgAuthed) return;
            self._sendChatyBgPacket(task.payload);
          }, task.delay);
          self._chatyBgInitialSyncTimers.push(timer);
        })(tasks[j]);
      }
    },

    startChatyBackground: function () {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_startChatyBackground_enter');
      if (!this.$chatyBgFetch || !this.$chatyBgDbase) return;
      if (this.chatyBgConnected || this._chatyBgConnecting) return;
      var self = this;
      this._chatyBgManualStop = false;

      if (this._chatyBgReconnectTimer) {
        clearTimeout(this._chatyBgReconnectTimer);
        this._chatyBgReconnectTimer = null;
      }

      // 最小连接间隔，避免在网络抖动时短时间内大量重连
      var nowMs = Date.now();
      if (this._chatyBgLastAttemptTime && (nowMs - this._chatyBgLastAttemptTime) < CHATY_CONNECT_THROTTLE_MS) {
        var self0 = this;
        if (!this._chatyBgThrottleTimer) {
          this._chatyBgThrottleTimer = setTimeout(function () {
            self0._chatyBgThrottleTimer = null;
            if (self0.chatyBgEnabled && !self0.chatyBgConnected && !self0._chatyBgConnecting) self0.startChatyBackground();
          }, CHATY_CONNECT_THROTTLE_MS - (nowMs - this._chatyBgLastAttemptTime));
        }
        return;
      }
      this._chatyBgLastAttemptTime = nowMs;

      this._destroyChatyBgSocket();
      this._chatyBgConnectedAt = 0;
      this._chatyBgHbFailCount = 0;

      try {
        var config = this.ensureChatyBgConfig();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_startChatyBackground_config_ready', 'hasUrl=' + (!!(config && config.wsUrl)) + ', hasToken=' + (!!(config && config.wsToken)) + ', hasMac=' + (!!(config && config.transportMac)));
        if (!config || !config.wsUrl) {
          this._chatyBgConnecting = false;
          return;
        }
        if (!config.wsToken || !config.transportMac) {
          this._chatyBgConnecting = false;
          this.resolveChatyBgIdentity();
          return;
        }

        var url = config.wsUrl;

        if (!this.$chatyBgFetch.WebSocket) {
          this._chatyBgConnecting = false;
          return;
        }
        this._chatyBgConnecting = true;
        this.chatyBgWs = new this.$chatyBgFetch.WebSocket(url, [], { verifySSL: false });
        this.chatyBgConnected = false;
        this._chatyBgPushBound = false;
        this.chatyBgNick = config.selfNick || '';
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_startChatyBackground_socket_created');

        this._resetChatyBgLoopTimers();

        // auth 超时检测：网络抖动时放宽到 20s，避免刚连上就被误判超时
        if (this._chatyBgAuthTimeoutTimer) clearTimeout(this._chatyBgAuthTimeoutTimer);
        this._chatyBgAuthTimeoutTimer = setTimeout(function () {
          self._chatyBgAuthTimeoutTimer = null;
          if (!self._chatyBgAuthed) {
            self.handleChatyBgDisconnect();
          }
        }, CHATY_AUTH_TIMEOUT);
      } catch(e) {
        this.handleChatyBgDisconnect();
      }
    },

    stopChatyBackground: function () {
      this._chatyBgManualStop = true;
      this.resetChatyReconnectState();
      this._destroyChatyBgSocket();
      this._chatyBgConnectedAt = 0;
      this._chatyBgLastSessionDuration = 0;
      this.chatyBgConnected = false;
      this.syncChatyBgState();
      this._chatyPushStateToFg();
    },

    _resetChatyBgLoopTimers: function () {
      if (this.chatyBgWsTimer) { clearInterval(this.chatyBgWsTimer); this.chatyBgWsTimer = null; }
      if (!this.chatyBgWs) {
        this._chatyBgPushBound = false;
        return;
      }

      // 原生推送下前后台不再需要区分间隔，这里整个调用退化成空操作
      if (typeof this.chatyBgWs.setEventCallback === 'function') {
        if (this._chatyBgPushBound) return;
        var that = this;
        this.chatyBgWs.setEventCallback(function (events) { that._consumeChatyBgEvents(events); });
        this._chatyBgPushBound = true;
        return;
      }

      var pollMs = this._chatyFgActive ? 100 : 500;
      var self = this;
      this.chatyBgWsTimer = setInterval(function () { self.pollChatyBg(); }, pollMs);
    },

    pollChatyBg: function () {
      if (!this.chatyBgWs) return;
      var events = null;
      try { events = this.chatyBgWs.poll(); } catch (e) { this.handleChatyBgDisconnect(); return; }
      this._consumeChatyBgEvents(events);
    },

    _consumeChatyBgEvents: function (events) {
      if (!this.chatyBgWs) return;
      try {
        if (events && events.length > 0) {
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type !== 'message') continue;
            this.handleChatyBgEvent(ev);
          }
        }
        var st = this.chatyBgWs.getReadyState();
        if (st !== this._chatyBgLastLoggedReadyState) {
          this._chatyBgLastLoggedReadyState = st;
        }

        if (st === 1 && !this._chatyBgAuthSent) {
          this.sendChatyBgAuth();
        } else if (st === 3) {
          this.handleChatyBgDisconnect();
        }
      } catch(e) {
        this.handleChatyBgDisconnect();
      }
    },

    handleChatyBgEvent: function (evt) {
      if (evt.type !== 'message' || !evt.data) return;
      try {
        this._chatyBgLastInboundAt = Date.now();
        this._chatyBgHealthFailCount = 0;
        var config = this.$chatyBgDbase ? readChatyConfig(this.$chatyBgDbase) : {};
        var password = this._chatyBgCipherPassword || this._computeChatyBgCipherPassword(config);
        var data = transportDecodeRaw(evt.data, password);
        if (data.echo && String(data.echo).indexOf('bg_auth_') === 0) {
          var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
          if (data.retcode !== undefined && data.retcode !== 0) ok = false;
          if (!ok) {
            this.handleChatyBgDisconnect();
            return;
          }
          this._chatyBgTransportReady = true;
          var self = this;
          self._sendChatyBgRequest({
            action: 'auth_password',
            echo: 'bg_password_' + Date.now(),
            params: {
              password: String((self.ensureChatyBgConfig() || {}).clientPassword || '')
            }
          }, 15000).then(function (resp) {
            var pwOk = resp && (resp.status === undefined || resp.status === 'ok' || resp.status === 'success');
            if (resp && resp.retcode !== undefined && resp.retcode !== 0) pwOk = false;
            if (!pwOk) {
              self.handleChatyBgDisconnect();
              return;
            }
            try {
              self._chatyBgAuthed = true;
              self._markChatyBgConnected();
              self.startChatyBgHeartbeat();
              self.startChatyBgHealthCheck();
              self._scheduleChatyBgInitialSync();
              self._flushChatyBgPendingSends();
            } catch (e2) {}
          }).catch(function (err) {
            self.handleChatyBgDisconnect();
          });
          return;
        }
        if (!this.chatyBgConnected) {
          var echo = String(data.echo || '');
          var looksAlive = data.post_type === 'message'
            || data.post_type === 'message_batch'
            || data.post_type === 'relay'
            || (data.post_type === 'notice' && (data.notice_type === 'online_status' || data.notice_type === 'message_recall'))
            || (!!echo && echo.indexOf('bg_auth_') !== 0 && echo.indexOf('bg_password_') !== 0);
          if (looksAlive) this._markChatyBgConnected();
        }
        if (data.echo === 'bg_login' && data.data) {
          this.chatyBgNick = data.data.nickname || '';
          var selfId = String(data.data.user_id || '');
          if (this.$chatyBgDbase) {
            try {
              writeChatyConfig(this.$chatyBgDbase, {
                selfId: selfId,
                selfNick: this.chatyBgNick
              });
            } catch(e) {}
          }
          this.syncChatyBgState();
          this._chatyPushStateToFg();
          return;
        }
        if (data.post_type === 'notice' && data.notice_type === 'online_status') {
          this.handleChatyBgOnlineStatus(data);
          return;
        }
        if (data.post_type === 'notice' && data.notice_type === 'message_recall') {
          this.handleChatyBgRecall(data);
          return;
        }
        if (data.post_type === 'message_batch') {
          this.handleChatyBgMessageBatch(data);
          return;
        }
        if (data.post_type === 'message') { this.handleChatyBgMessage(data); return; }
        if (data.post_type === 'relay') { this.handleChatyBgRelay(data); return; }
        if (data.echo) { this.handleChatyBgEcho(data); return; }
      } catch(e) {}
    },

    _flushChatyBgOnlineStatus: function () {
      if (this._chatyBgOnlineStatusTimer) {
        clearTimeout(this._chatyBgOnlineStatusTimer);
        this._chatyBgOnlineStatusTimer = null;
      }
      var data = this._chatyBgPendingOnlineStatus;
      if (!data) return;
      this._chatyBgPendingOnlineStatus = null;
      this._chatyBgLastOnlineStatusAt = Date.now();
      if (this.$chatyBgDbase) {
        try { this.$chatyBgDbase.write('chaty_bg_online_status', data); } catch(e) {}
      }
      this._chatyPushListToFg('online_status', data);
    },

    handleChatyBgOnlineStatus: function (data) {
      if (!data) return;
      this._chatyBgPendingOnlineStatus = data;
      var now = Date.now();
      var elapsed = now - (this._chatyBgLastOnlineStatusAt || 0);
      if (elapsed >= CHATY_ONLINE_STATUS_MIN_INTERVAL) {
        this._flushChatyBgOnlineStatus();
        return;
      }
      if (this._chatyBgOnlineStatusTimer) return;
      var self = this;
      this._chatyBgOnlineStatusTimer = setTimeout(function () {
        self._flushChatyBgOnlineStatus();
      }, CHATY_ONLINE_STATUS_MIN_INTERVAL - elapsed);
    },

    handleChatyBgMessageBatch: function (data) {
      var batch = (data && Array.isArray(data.messages)) ? data.messages : [];
      var batchId = data && data.batch_id ? String(data.batch_id) : '';

      // 服务端 RETRY_TIMEOUT=5s，必须在处理前先回 ACK，否则任何耗时处理都会被误判为掉线
      if (batchId && this.chatyBgWs && this._chatyBgAuthed) {
        try {
          var config = this.$chatyBgDbase ? (this.$chatyBgDbase.read('chaty_ws_config') || {}) : {};
          var password = this._chatyBgCipherPassword || this._computeChatyBgCipherPassword(config);
          this.chatyBgWs.send(transportEncryptObject({
            action: 'msg_ack',
            params: {
              batch_id: batchId,
              count: batch.length
            }
          }, password));
        } catch(e) {}
      }

      for (var i = 0; i < batch.length; i++) {
        var item = batch[i];
        if (item && item.post_type === 'message') {
          this.handleChatyBgMessage(item);
        } else if (item && item.post_type === 'notice' && item.notice_type === 'message_recall') {
          this.handleChatyBgRecall(item);
        }
      }
    },

    handleChatyBgRecall: function (data) {
      if (!data || !this.$chatyBgDbase || data.message_id === undefined || data.message_id === null) return;
      var chatType = data.message_type === 'group' ? 'group' : 'private';
      var chatId = '';
      if (chatType === 'group') {
        chatId = String(data.group_id || '');
      } else {
        var selfId = String(readChatyConfig(this.$chatyBgDbase).selfId || '');
        chatId = String(String(data.user_id || '') === selfId ? data.target_id : data.user_id || '');
      }
      if (!chatId) return;
      if (!markChatyStoredMessageRecalled(this.$chatyBgDbase, chatType, chatId, data.message_id)) return;
      var chatList = this._loadChatyBgChatList();
      for (var i = 0; i < chatList.length; i++) {
        if (chatList[i].type === chatType && String(chatList[i].id) === chatId) {
          var latest = loadChatyMessageWindow(this.$chatyBgDbase, chatType, chatId, 1).messages || [];
          var last = latest.length ? latest[latest.length - 1] : null;
          if (last) {
            chatList[i].lastMsg = last.text || '';
            chatList[i].lastTime = last.time || chatList[i].lastTime;
          }
          break;
        }
      }
      this._writeChatyBgChatList(chatList);
      this._pushChatyBgChatListToFg(chatList);
      this._chatyPushRecallToFg(chatType, chatId, data.message_id);
    },

    handleChatyBgMessage: function (data) {
      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';

      var selfId = '';
      if (this.$chatyBgDbase) {
        try {
          var config = readChatyConfig(this.$chatyBgDbase);
          selfId = config.selfId || '';
        } catch(e) {}
      }

      var senderId = String(data.user_id || '');
      var isSelf = senderId === selfId;
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));

      if (isSelf && this._reconcileChatyBgSelfOutbox(chatType, chatId, data)) return;

      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var textPreview = this.chatyExtractText(data.message);
      var hasMention = isGroup ? chatyMessageHasMention(data.message, selfId) : false;
      var shouldPopup = !isSelf && ((!isGroup) || hasMention);

      var chatName = '';
      var chatAvatar = '';
      if (isGroup) {
        var groups = Array.isArray(this._chatyBgGroupsCache) && this._chatyBgGroupsCache.length > 0 ? this._chatyBgGroupsCache : [];
        if (groups.length === 0) {
          try {
            groups = this.$chatyBgDbase.read('chaty_bg_groups') || [];
            this._chatyBgGroupsCache = Array.isArray(groups) ? groups : [];
          } catch(e) {}
        }
        for (var i = 0; i < groups.length; i++) {
          if (String(groups[i].group_id) === chatId) {
            chatName = groups[i].group_name || '';
            chatAvatar = normalizeChatyAvatarUrl(groups[i].avatar) || normalizeChatyAvatarUrl(groups[i].group_avatar);
            break;
          }
        }
        if (!chatName) chatName = '群' + chatId;
      } else {
        var friends = Array.isArray(this._chatyBgFriendsCache) && this._chatyBgFriendsCache.length > 0 ? this._chatyBgFriendsCache : [];
        if (friends.length === 0) {
          try {
            friends = this.$chatyBgDbase.read('chaty_bg_friends') || [];
            this._chatyBgFriendsCache = Array.isArray(friends) ? friends : [];
          } catch(e) {}
        }
        for (var j = 0; j < friends.length; j++) {
          if (String(friends[j].user_id) === chatId) {
            chatName = friends[j].remark || friends[j].nickname || '';
            chatAvatar = normalizeChatyAvatarUrl(friends[j].avatar);
            break;
          }
        }
        if (!chatName) chatName = senderName || chatId;
      }

      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: senderName,
        senderId: senderId,
        senderAvatar: this.getChatyBgAvatarCandidate('private', senderId, (data.sender && data.sender.avatar) || data.sender_avatar || data.avatar),
        text: textPreview,
        parts: null,
        raw: data.message,
        time: time,
        isSelf: isSelf
      };

      if (this.$chatyBgDbase) {
        try {
          var msgWindow = loadChatyMessageWindow(this.$chatyBgDbase, chatType, chatId, CHATY_MESSAGE_WINDOW_SHARDS);
          var msgs = msgWindow.messages || [];

          var isDup = false;
          var idStr = msgId !== undefined && msgId !== null ? String(msgId) : null;
          for (var k = msgs.length - 1; k >= 0; k--) {
            var m = msgs[k];
            if (idStr && m.msgId === idStr) { isDup = true; break; }
            if (!idStr && m.time === time && m.senderId === senderId && m.raw === data.message) { isDup = true; break; }
          }

          if (isDup) return;

          msgs.push(msgObj);
          persistChatyLoadedMessageWindow(this.$chatyBgDbase, chatType, chatId, msgWindow.startShard, msgs);

          var chatList = this._loadChatyBgChatList();
          var found = -1;
          for (var n = 0; n < chatList.length; n++) {
            if (String(chatList[n].id) === chatId && chatList[n].type === chatType) { found = n; break; }
          }

          if (found >= 0) {
            chatList[found].lastMsg = textPreview;
            chatList[found].lastTime = time;
            chatList[found].name = chatName;
            if (chatAvatar) chatList[found].avatar = chatAvatar;
            chatList[found].unread = isSelf ? (chatList[found].unread || 0) : (chatList[found].unread || 0) + 1;
            if (found > 0) {
              var item = chatList.splice(found, 1)[0];
              chatList.unshift(item);
            }
          } else {
            chatList.unshift({
              id: chatId, name: chatName, type: chatType,
              avatar: chatAvatar,
              lastMsg: textPreview, lastTime: time, unread: isSelf ? 0 : 1
            });
          }
          this._writeChatyBgChatList(chatList);
          if (msgId !== undefined && msgId !== null) updateChatyStoredLastSeq(this.$chatyBgDbase, msgId);

          this._updateChatyBgUnreadState(chatList);
          this._pushChatyBgChatListToFg(chatList);

          this._chatyPushMsgToFg(chatType, chatId, chatName, msgObj);

          if (!isSelf) {
            var noticeDesc = isGroup ? (senderName + ': ' + textPreview) : textPreview;
            this.pushChatyDesktopNotice('💬', '#38bdf8', chatName, noticeDesc, chatType, chatId);
            if (shouldPopup) {
              this.showChatyPopupNotice(
                isGroup ? ('群聊 @ 提醒 · ' + chatName) : ('私聊消息 · ' + chatName),
                noticeDesc,
                {
                  chatType: chatType,
                  chatId: chatId,
                  senderId: senderId,
                  senderName: senderName
                }
              );
            }
          }

        } catch(e) {}
      }
    },

    handleChatyBgRelay: function (data) {
      if (data.relay_type === 'login_info' && data.data && this.$chatyBgDbase) {
        try {
          var config = writeChatyConfig(this.$chatyBgDbase, {
            selfId: String(data.data.user_id || ''),
            selfNick: data.data.nickname || ''
          });
          this.chatyBgNick = config.selfNick || '';
        } catch(e) {}
        this._chatyPushStateToFg();
        return;
      }
      if (data.relay_type === 'history_summary') {
        var replayLastSeq = parseInt((data.data && data.data.last_seq) || 0, 10);
        this._chatyBgReplayUnreadMode = !isNaN(replayLastSeq) && replayLastSeq > 0;
        this._pushChatyBgHistoryStatus('history_summary', data.data || {});
        return;
      }
      if (data.relay_type === 'history_message_batch' && Array.isArray(data.data)) {
        this._applyChatyBgHistoryBatch(data.data);
        return;
      }
      if (data.relay_type === 'history_complete') {
        this._chatyBgReplayUnreadMode = false;
        if (this._chatyFgActive) {
          this.clearChatyDesktopMessages();
          this.dismissChatyPopupNotice();
        }
        this._pushChatyBgHistoryStatus('history_complete', data.data || {});
      }
    },

    handleChatyBgEcho: function (data) {
      if (!this.$chatyBgDbase) return;
      this._chatyBgLastInboundAt = Date.now();
      var echo = String(data.echo || '');
      var waiter = this._chatyBgPendingEchoWaiters[echo];
      if (waiter && waiter.resolve) waiter.resolve(data);
      try {
        if (echo.indexOf('set_profile_') === 0) {
          var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
          if (data.retcode !== undefined && data.retcode !== 0) ok = false;
          if (ok) {
            var nextNick = (data.data && data.data.nickname) ? String(data.data.nickname) : String(this._chatyPendingNickValue || '');
            if (nextNick) {
              var config = writeChatyConfig(this.$chatyBgDbase, { selfNick: nextNick });
              this.chatyBgNick = config.selfNick || nextNick;
              this.syncChatyBgState();
              this._chatyPushStateToFg();
            }
          }
          this._chatyPendingNickEcho = '';
          this._chatyPendingNickValue = '';
          return;
        }
        if (echo.indexOf('send_outbox_') === 0) {
          var localId = this._chatyBgOutboxByEcho[echo] || '';
          var record = localId ? readChatyOutboxRecord(this.$chatyBgDbase, localId) : null;
          if (!record) {
            var records = this._loadChatyBgOutbox();
            for (var oi = 0; oi < records.length; oi++) {
              if (records[oi].echo === echo) { record = records[oi]; break; }
            }
          }
          if (record && record.echo === echo && (record.state === 'awaiting_ack' || record.state === 'sending')) {
            this._finalizeChatyBgOutbox(record, data);
          }
          return;
        }
        if (echo.indexOf('send_') === 0) {
          this._chatyPushSendAckToFg({
            echo: echo,
            status: data.status,
            retcode: data.retcode,
            message: data.message,
            wording: data.wording,
            data: data.data || {}
          });
          return;
        }
        if (!data.data) return;
        if (echo === 'bg_login') {
          // handled
        } else if (echo === 'e_friends') {
          var friends = this.normalizeListPayload(data.data, ['friends', 'friend_list', 'list', 'data']);
          if (friends.length > 0 || Array.isArray(data.data)) {
            this._chatyBgFriendsCache = friends;
            this.$chatyBgDbase.write('chaty_bg_friends', friends);
            this._chatyPushListToFg('friend_list', friends);
          }
        } else if (echo === 'e_groups') {
          var groups = this.normalizeListPayload(data.data, ['groups', 'group_list', 'list', 'data']);
          if (groups.length > 0 || Array.isArray(data.data)) {
            this._chatyBgGroupsCache = groups;
            this.$chatyBgDbase.write('chaty_bg_groups', groups);
            this._chatyPushListToFg('group_list', groups);
          }
        }
      } catch(e) {}
    },

    syncChatyBgState: function () {
      if (!this.$chatyBgDbase) return;
      try {
        var newState = {
          enabled: this.chatyBgEnabled,
          connected: this.chatyBgConnected,
          nick: this.chatyBgNick,
          unread: this.chatyBgUnread,
          noticeEnabled: this.chatyDesktopNoticeEnabled,
          popupEnabled: this.chatyPopupNoticeEnabled
        };
        var newStateStr = JSON.stringify(newState);
        if (this._chatyLastSavedStateStr === newStateStr) return;
        this._chatyLastSavedStateStr = newStateStr;
        this.$chatyBgDbase.write('chaty_bg_state', newState);
      } catch(e) {}
    },

    isChatyBgAvatarShared: function (type, id, avatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var normalized = normalizeChatyAvatarUrl(avatar);
      if (!normalized) return false;
      var list = type === 'group' ? this._chatyBgGroupsCache : this._chatyBgFriendsCache;
      list = Array.isArray(list) ? list : [];
      for (var i = 0; i < list.length; i++) {
        var itemId = type === 'group' ? list[i].group_id : list[i].user_id;
        if (String(itemId) === sid) continue;
        var itemAvatar = type === 'group'
          ? (normalizeChatyAvatarUrl(list[i].avatar) || normalizeChatyAvatarUrl(list[i].group_avatar))
          : normalizeChatyAvatarUrl(list[i].avatar);
        if (itemAvatar === normalized) return true;
      }
      return false;
    },

    getChatyBgAvatarCandidate: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var direct = normalizeChatyAvatarUrl(explicitAvatar);
      if (direct && !this.isChatyBgAvatarShared(type, sid, direct)) return direct;
      var list = type === 'group' ? this._chatyBgGroupsCache : this._chatyBgFriendsCache;
      list = Array.isArray(list) ? list : [];
      for (var i = 0; i < list.length; i++) {
        var itemId = type === 'group' ? list[i].group_id : list[i].user_id;
        if (String(itemId) !== sid) continue;
        var itemAvatar = type === 'group'
          ? (normalizeChatyAvatarUrl(list[i].avatar) || normalizeChatyAvatarUrl(list[i].group_avatar))
          : normalizeChatyAvatarUrl(list[i].avatar);
        return this.isChatyBgAvatarShared(type, sid, itemAvatar) ? '' : itemAvatar;
      }
      return '';
    },

    getChatyAvatarUrl: function (type, id, explicitAvatar) {
      return resolveChatyAvatarUrl([this.getChatyBgAvatarCandidate(type, id, explicitAvatar)], id);
    },

    pushChatyDesktopNotice: function (icon, color, title, desc, chatType, chatId, incrementCount) {
      // Chaty 前台页打开时，不往桌面推送重复通知。
      if (this._chatyFgActive) return;
      if (this.chatyDesktopNoticeEnabled === false) return;

      pushDesktopNotification(this, {
        icon: icon,
        color: color,
        title: title,
        desc: desc,
        route: 'chaty',
        avatarUrl: this.getChatyAvatarUrl(chatType, chatId),
        count: parseInt(incrementCount, 10) || 1,
        _mergeKey: chatType && chatId ? chatType + '_' + chatId : '',
        suppressGlobalModal: true
      });
    },

    dismissChatyPopupNotice: function () {
      if (this.globalNotificationVisible && this.globalNotificationData && this.globalNotificationData.route === 'chaty') {
        if (typeof this.dismissGlobalNotification === 'function') {
          this.dismissGlobalNotification();
        } else {
          this.globalNotificationVisible = false;
        }
      }
    },

    openChatyPopupNotice: function () {
      this.dismissChatyPopupNotice();
      if (typeof this.openApp === 'function') this.openApp('chaty');
    },

    showChatyPopupNotice: function (title, desc, meta) {
      if (this._chatyFgActive) return;
      if (this.chatyPopupNoticeEnabled === false) return;
      var payload = {
        title: String(title || 'Chaty 新消息'),
        desc: limitChatyPopupDesc(desc || ''),
        route: 'chaty',
        icon: '💬',
        color: '#38bdf8',
        avatarUrl: meta && meta.chatType && meta.chatId ? this.getChatyAvatarUrl(meta.chatType, meta.chatId) : '',
        count: 1
      };
      if (typeof this.handleGlobalNotificationModal === 'function') {
        this.handleGlobalNotificationModal(payload);
      } else if (typeof $falcon !== 'undefined') {
        $falcon.trigger('show_global_notification_modal', payload);
      }
    },


    chatyExtractText: function (message) {
      if (typeof message === 'string') {
        if (message.indexOf('[CQ:') < 0) return limitChatyPreviewText(message);
        return limitChatyPreviewText(message
          .replace(/\[CQ:image,[^\]]*\]/g, '[图片]')
          .replace(/\[CQ:face,[^\]]*\]/g, '[表情]')
          .replace(/\[CQ:at,qq=([^,\]]+)[^\]]*\]/g, function (_, qq) {
            return qq === 'all' ? '@全体成员' : ('@' + qq);
          })
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
          .replace(/\[CQ:video,[^\]]*\]/g, '[视频]')
          .replace(/\[CQ:\w+,[^\]]*\]/g, '[消息]'));
      }
      if (Array.isArray(message)) {
        return limitChatyPreviewText(message.map(function(seg) {
          if (!seg) return '';
          var t = seg.type || '', sd = seg.data || {};
          if (t === 'text') return sd.text || '';
          if (t === 'image') return '[图片]';
          if (t === 'face') return '[表情]';
          if (t === 'at') return (sd.qq === 'all') ? '@全体成员' : ('@' + (sd.qq || ''));
          return '[' + t + ']';
        }).join(''));
      }
      return limitChatyPreviewText(String(message || ''));
    },

    chatyIsImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    chatySplitUrls: function(s) {
      var parts = [];
      var re = /https?:\/\/[^\s]+/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) parts.push({ type: 'text', text: s.slice(last, idx) });
        var url = m[0];
        if (this.chatyIsImageUrl(url)) parts.push({ type: 'image', src: url });
        else parts.push({ type: 'text', text: url });
        last = idx + url.length;
      }
      if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
      return parts;
    },

    chatyParseTextParts: function(s) {
      if (!s) return [];
      if (!hasChatyRichTextMarkers(s)) return [{ type: 'text', text: s }];
      var parts = [];
      var reCQ = /\[CHATY_MEME:([a-z0-9_-]+)\]|\[CQ:(image|at|reply),([^\]]+)\]/ig;
      var last = 0;
      var m;
      while ((m = reCQ.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          var mid = s.slice(last, idx);
          var midParts = this.chatySplitUrls(mid);
          for (var i = 0; i < midParts.length; i++) parts.push(midParts[i]);
        }

        if (m[1]) {
          var meme = getChatyMemePartById(m[1]);
          if (meme) parts.push(meme);
          else parts.push({ type: 'text', text: m[0] });
          last = idx + m[0].length;
          continue;
        }

        var type = m[2];
        var paramsStr = m[3];
        var params = {};
        paramsStr.split(',').forEach(function(kv) {
          var arr = kv.split('=');
          if (arr.length >= 2) params[arr[0]] = arr.slice(1).join('=');
        });

        if (type === 'image') {
          var u = params.url || params.file || '';
          if (u.indexOf('base64://') === 0) {
            u = 'data:image/jpeg;base64,' + u.slice(9);
          }
          if (u) parts.push({ type: 'image', src: u });
          else parts.push({ type: 'text', text: '[图片]' });
        } else if (type === 'at') {
          parts.push({
            type: 'at',
            qq: params.qq || '',
            name: params.name || params.text || params.card || params.nickname || params.display || ''
          });
        } else if (type === 'reply') {
          parts.push({ type: 'reply', id: params.id || '', text: params.text || '' });
        }

        last = idx + m[0].length;
      }
      if (last < s.length) {
        var tail = s.slice(last);
        var tailParts = this.chatySplitUrls(tail);
        for (var j = 0; j < tailParts.length; j++) parts.push(tailParts[j]);
      }
      return parts;
    },

    chatyParseMessageParts: function (message) {
      if (Array.isArray(message)) {
        var arr = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '', sd = seg.data || {};
          if (t === 'text') { arr.push({ type: 'text', text: sd.text || '' }); }
          else if (t === 'image') { arr.push({ type: 'image', src: sd.url || sd.file || '' }); }
          else if (t === 'at') {
            arr.push({
              type: 'at',
              qq: String(sd.qq || ''),
              name: sd.name || sd.text || sd.card || sd.nickname || sd.display || ''
            });
          }
          else if (t === 'reply') {
            arr.push({ type: 'reply', id: String(sd.id || ''), text: sd.text || '' });
          }
          else { arr.push({ type: 'text', text: '[' + t + ']' }); }
        }
        return arr;
      }
      return [{ type: 'text', text: this.chatyExtractText(message) }];
    }
  }
};
