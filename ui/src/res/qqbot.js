import { openKeyboard, pushDesktopNotification, clearDesktopNotifications } from './base.js';

const QQBOT_DB_KEY_POPUP_NOTICE = 'ob_popup_notice_enabled';
const QQBOT_MESSAGE_SCHEMA_VERSION = 2;
const QQBOT_OUTBOX_KEY = 'ob_qq_outbox';
const QQBOT_MAX_MESSAGE_PARTS = 200;
const QQBOT_MAX_CUSTOM_FACES = 150;

// QQ 经典表情 id → unicode emoji 近似映射（覆盖 0-108 常用集）。
// 官方不提供经典表情图床，笔端用系统 emoji 字体渲染；未收录 id 回落 [表情]。
const QQ_CLASSIC_FACE_EMOJI = {
  0: '🙂', 1: '😒', 2: '😍', 3: '😳', 4: '😎', 5: '😭', 6: '😊', 7: '😐', 8: '😴', 9: '😢',
  10: '😓', 11: '😠', 12: '😜', 13: '😁', 14: '😮', 15: '😞', 16: '😎', 17: '😰', 18: '😫', 19: '🤮',
  20: '🤭', 21: '🥰', 22: '🙄', 23: '😏', 24: '🤤', 25: '🥱', 26: '😨', 27: '😓', 28: '😅', 29: '😌',
  30: '💪', 31: '🤬', 32: '❓', 33: '🤫', 34: '😵', 35: '😖', 36: '😔', 37: '💀', 38: '🔨', 39: '👋',
  40: '💦', 41: '👃', 42: '👏', 43: '🙈', 44: '😏', 45: '😤', 46: '😤', 47: '🥱', 48: '👎', 49: '🥺',
  50: '😢', 51: '😈', 52: '😘', 53: '😱', 54: '🥺', 55: '🔪', 56: '🍉', 57: '🍺', 58: '🏀', 59: '🏓',
  60: '☕', 61: '🍚', 62: '🐷', 63: '🌹', 64: '🥀', 65: '💝', 66: '❤️', 67: '💔', 68: '🎂', 69: '⚡',
  70: '💣', 71: '🗡️', 72: '⚽', 73: '🐞', 74: '💩', 75: '🌙', 76: '☀️', 77: '🎁', 78: '🤗', 79: '👍',
  80: '👎', 81: '🤝', 82: '✌️', 83: '🙏', 84: '🤙', 85: '✊', 86: '👊', 87: '🤟', 88: '🙅', 89: '🙆',
  90: '💞', 91: '💋', 92: '🐰', 93: '😨', 94: '🥵', 95: '🔄', 96: '🙇', 97: '↩️', 98: '🏃', 99: '👋',
  100: '🤩', 101: '🕺', 102: '😘', 103: '🧘', 104: '🧘', 105: '🙏', 106: '🫡', 107: '🍭', 108: '🍼'
};

// 表情选择器常备子集（发送端）：id + 中文名
const QQ_CLASSIC_FACE_PICKS = [
  { id: 0, name: '微笑' }, { id: 1, name: '撇嘴' }, { id: 2, name: '色' }, { id: 4, name: '得意' },
  { id: 5, name: '流泪' }, { id: 6, name: '害羞' }, { id: 8, name: '睡' }, { id: 11, name: '发怒' },
  { id: 12, name: '调皮' }, { id: 13, name: '呲牙' }, { id: 14, name: '惊讶' }, { id: 18, name: '抓狂' },
  { id: 19, name: '吐' }, { id: 20, name: '偷笑' }, { id: 21, name: '可爱' }, { id: 22, name: '白眼' },
  { id: 23, name: '傲慢' }, { id: 28, name: '憨笑' }, { id: 29, name: '悠闲' }, { id: 30, name: '奋斗' },
  { id: 32, name: '疑问' }, { id: 33, name: '嘘' }, { id: 34, name: '晕' }, { id: 49, name: '委屈' },
  { id: 52, name: '亲亲' }, { id: 53, name: '吓' }, { id: 62, name: '猪头' }, { id: 63, name: '玫瑰' },
  { id: 66, name: '爱心' }, { id: 67, name: '心碎' }, { id: 74, name: '便便' }, { id: 76, name: '太阳' },
  { id: 78, name: '拥抱' }, { id: 79, name: '强' }, { id: 80, name: '弱' }, { id: 82, name: '胜利' },
  { id: 83, name: '抱拳' }, { id: 87, name: '爱你' }, { id: 89, name: 'OK' }
];

function qqFaceEmoji(id) {
  var key = parseInt(qqString(id), 10);
  if (isNaN(key)) return '';
  return QQ_CLASSIC_FACE_EMOJI[key] || '';
}

export { qqFaceEmoji, QQ_CLASSIC_FACE_PICKS };

function qqString(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function qqFirstValue(source, keys) {
  var raw = source && typeof source === 'object' ? source : {};
  for (var i = 0; i < keys.length; i++) {
    var value = raw[keys[i]];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return '';
}

function qqSafeMediaUrl(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    value = value.url || value.src || value.file || value.path || '';
  }
  var url = qqString(value).replace(/[\r\n]/g, ' ').trim();
  if (!url || url.length > 2097152) return '';
  if (url.length > 8192 && url.indexOf('data:') !== 0 && url.indexOf('base64://') !== 0) return '';
  if (url.indexOf('base64://') === 0) return 'data:image/jpeg;base64,' + url.slice(9);
  if (/^(https?:\/\/|file:\/\/|data:image\/|\/userdisk\/)/i.test(url)) return url;
  return '';
}

function qqDecodeCqValue(value) {
  return qqString(value)
    .replace(/&#44;/g, ',')
    .replace(/&#91;/g, '[')
    .replace(/&#93;/g, ']')
    .replace(/&amp;/g, '&');
}

function qqParseCqParams(text) {
  var source = qqString(text);
  var out = {};
  var pieces = source.split(',');
  for (var i = 0; i < pieces.length; i++) {
    var eq = pieces[i].indexOf('=');
    if (eq <= 0) continue;
    out[pieces[i].slice(0, eq)] = qqDecodeCqValue(pieces[i].slice(eq + 1));
  }
  return out;
}

function qqStableHash(value) {
  var text = qqString(value);
  var hash = 2166136261;
  for (var i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function qqExtractForwardRawMeta(packet) {
  var result = { title: '', previewText: '', sourceName: '', resId: '', fileName: '' };
  var root = packet && typeof packet === 'object' ? packet : null;
  if (!root) return result;
  var raw = root.raw && typeof root.raw === 'object' ? root.raw : root;
  var elements = Array.isArray(raw.elements) ? raw.elements : [];
  for (var i = 0; i < elements.length; i++) {
    var item = elements[i] || {};
    var forward = item.multiForwardMsgElement || item.forwardMsgElement || item.structLongMsgElement;
    if (!forward) continue;
    var xml = qqString(forward.xmlContent);
    var idMatch = xml.match(/(?:m_resid|resid)="([^"]+)"/);
    var nameMatch = xml.match(/\bname="([^"]+)"/);
    var titles = [];
    var titleRe = /<title\b[^>]*>([\s\S]*?)<\/title>/g;
    var match;
    while ((match = titleRe.exec(xml)) !== null && titles.length < 4) {
      var line = qqDecodeCqValue(qqString(match[1]).replace(/<[^>]+>/g, '').trim());
      if (line) titles.push(line);
    }
    result.resId = qqString(forward.resId || forward.resid || (idMatch && idMatch[1]));
    result.fileName = qqString(forward.fileName || forward.filename);
    result.sourceName = qqDecodeCqValue(nameMatch && nameMatch[1]);
    result.title = titles[0] || '';
    result.previewText = titles.slice(1).join(' ');
    if (!result.previewText) {
      var summary = xml.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/);
      if (summary) result.previewText = qqDecodeCqValue(qqString(summary[1]).replace(/<[^>]+>/g, '').trim());
    }
    break;
  }
  return result;
}

function qqCreateMediaPart(type, data) {
  var raw = data && typeof data === 'object' ? data : {};
  var sourceKeys = type === 'video'
    ? ['url', 'file', 'path', 'video', 'src']
    : type === 'record'
      ? ['url', 'file', 'path', 'record', 'src']
      : ['url', 'file', 'path', 'image', 'src'];
  var src = qqSafeMediaUrl(qqFirstValue(raw, sourceKeys));
  if (!src) return { type: 'text', text: type === 'video' ? '[视频]' : type === 'record' ? '[语音]' : '[图片]' };
  var result = { type: type, src: src };
  if (type === 'record') {
    result.name = qqString(qqFirstValue(raw, ['name', 'file_name', 'filename']) || '语音消息');
    result.durationMs = Number(qqFirstValue(raw, ['duration_ms', 'durationMs', 'duration', 'time'])) || 0;
    if (result.durationMs > 0 && result.durationMs < 1000) result.durationMs *= 1000;
  }
  return result;
}

function qqCreateFilePart(data, packet) {
  var raw = data && typeof data === 'object' ? data : {};
  return {
    type: 'file',
    name: qqString(qqFirstValue(raw, ['name', 'file_name', 'filename']) || '文件'),
    size: Number(qqFirstValue(raw, ['size', 'file_size', 'filesize'])) || 0,
    fileId: qqString(qqFirstValue(raw, ['file_id', 'fileId', 'id'])),
    src: qqSafeMediaUrl(qqFirstValue(raw, ['url', 'download_url', 'downloadUrl', 'file_url', 'fileUrl', 'file', 'path'])),
    busid: qqString(raw.busid),
    groupId: qqString((packet && packet.group_id) || raw.groupId || raw.group_id),
    userId: qqString((packet && packet.user_id) || raw.userId || raw.user_id)
  };
}

function qqCreateForwardPart(data, packet) {
  var raw = data && typeof data === 'object' ? data : {};
  var meta = qqExtractForwardRawMeta(packet);
  var forwardId = qqFirstValue(raw, ['forwardId', 'id', 'message_id', 'forward_id', 'resid', 'res_id', 'file']) || meta.resId;
  if (!forwardId) return { type: 'text', text: '[转发记录解析失败]' };
  var altId = qqFirstValue(raw, ['altForwardId', 'alt_forward_id']) || (meta.resId && qqString(meta.resId) !== qqString(forwardId) ? meta.resId : '');
  return {
    type: 'forward',
    forwardId: qqString(forwardId),
    altForwardId: qqString(altId),
    title: qqString(qqFirstValue(raw, ['title', 'name', 'summary']) || meta.title || meta.sourceName || '转发聊天记录'),
    previewText: qqString(qqFirstValue(raw, ['content', 'desc', 'preview', 'text']) || meta.previewText)
  };
}

function qqCreateMfacePart(data) {
  var raw = data && typeof data === 'object' ? data : {};
  var nested = raw.file_info && typeof raw.file_info === 'object' ? raw.file_info : {};
  var image = raw.img && typeof raw.img === 'object' ? raw.img : {};
  var src = qqSafeMediaUrl(qqFirstValue(raw, ['src', 'url', 'image', 'imageUrl', 'thumb', 'thumbUrl', 'thumbnail', 'thumbnailUrl', 'preview', 'previewUrl', 'download_url', 'downloadUrl', 'path', 'file', 'pic']) || nested.url || nested.thumb || nested.preview || image.url || image.src);
  var summary = qqString(qqFirstValue(raw, ['summary', 'name', 'label', 'title', 'face_name', 'faceName', 'emoji_name', 'emojiName', 'brief', 'text']) || '表情包');
  var result = {
    type: 'mface',
    src: src,
    summary: summary,
    emojiPackageId: qqString(qqFirstValue(raw, ['emoji_package_id', 'emojiPackageId', 'package_id', 'packageId', 'packId', 'tab_id', 'tabId'])),
    emojiId: qqString(qqFirstValue(raw, ['emoji_id', 'emojiId', 'id', 'face_id', 'faceId', 'emoticon_id', 'emoticonId'])),
    key: qqString(qqFirstValue(raw, ['key', 'download_key', 'file_id', 'fileId', 'file_key', 'fileKey', 'md5']))
  };
  if (!result.src) return { type: 'text', text: '[' + summary + ']' };
  return result;
}

function qqSegmentToPart(segment, packet) {
  if (!segment || typeof segment !== 'object' || Array.isArray(segment)) return null;
  var type = qqString(segment.type);
  var data = segment.data && typeof segment.data === 'object' ? segment.data : segment;
  if (type === 'text') {
    var text = qqString(data.text !== undefined ? data.text : segment.text);
    return text ? { type: 'text', text: text } : null;
  }
  if (type === 'image' || type === 'video' || type === 'record') return qqCreateMediaPart(type, data);
  if (type === 'mface') return qqCreateMfacePart(data);
  if (type === 'file') return qqCreateFilePart(data, packet);
  if (type === 'forward') return qqCreateForwardPart(data, packet);
  if (type === 'at') return { type: 'at', qq: qqString(data.qq), name: qqString(data.name || data.text) };
  if (type === 'reply') return { type: 'reply', id: qqString(data.id || data.message_id), text: qqString(data.text) };
  if (type === 'face') {
    // 经典表情 → unicode emoji 文本段（未收录 id 保留 [表情] 占位）
    var faceEmoji = qqFaceEmoji(qqFirstValue(data, ['id', 'faceId', 'face_id']));
    return { type: 'text', text: faceEmoji || '[表情]' };
  }
  return { type: 'text', text: type ? '[' + type + ']' : '[消息解析失败]' };
}

function qqPushPlainTextParts(out, value) {
  var text = qqDecodeCqValue(value);
  var urlRe = /https?:\/\/[^\s]+/g;
  var last = 0;
  var match;
  while ((match = urlRe.exec(text)) !== null && out.length < QQBOT_MAX_MESSAGE_PARTS) {
    if (match.index > last) out.push({ type: 'text', text: text.slice(last, match.index) });
    var url = match[0];
    if (/\.(png|jpe?g|gif|webp|bmp)(?:[?#].*)?$/i.test(url)) out.push({ type: 'image', src: url });
    else out.push({ type: 'text', text: url });
    last = match.index + url.length;
  }
  if (last < text.length && out.length < QQBOT_MAX_MESSAGE_PARTS) out.push({ type: 'text', text: text.slice(last) });
}

function qqParseTextParts(value, packet) {
  var text = qqString(value);
  var out = [];
  var re = /\[CQ:([a-zA-Z0-9_.-]+)(?:,([^\]]*))?\]/g;
  var last = 0;
  var match;
  while ((match = re.exec(text)) !== null && out.length < QQBOT_MAX_MESSAGE_PARTS) {
    if (match.index > last) qqPushPlainTextParts(out, text.slice(last, match.index));
    var part = qqSegmentToPart({ type: match[1], data: qqParseCqParams(match[2] || '') }, packet);
    if (part) out.push(part);
    last = match.index + match[0].length;
  }
  if (last < text.length && out.length < QQBOT_MAX_MESSAGE_PARTS) qqPushPlainTextParts(out, text.slice(last));
  if (!out.length && text) qqPushPlainTextParts(out, text);
  return out;
}

export function normalizeMessageParts(message, packet) {
  if (Array.isArray(message)) {
    var out = [];
    for (var i = 0; i < message.length && out.length < QQBOT_MAX_MESSAGE_PARTS; i++) {
      var segment = message[i];
      if (segment && segment.type === 'text') {
        var textParts = qqParseTextParts(segment.data && segment.data.text, packet);
        for (var j = 0; j < textParts.length && out.length < QQBOT_MAX_MESSAGE_PARTS; j++) out.push(textParts[j]);
      } else {
        var part = qqSegmentToPart(segment, packet);
        if (part) out.push(part);
      }
    }
    return out;
  }
  return qqParseTextParts(message, packet);
}

export function getOneBotTextPreview(message, packet) {
  var parts = normalizeMessageParts(message, packet);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i] || {};
    if (part.type === 'text') out.push(part.text || '');
    else if (part.type === 'at') out.push('@' + (part.name || part.qq || ''));
    else if (part.type === 'reply') out.push('[回复]');
    else if (part.type === 'image') out.push('[图片]');
    else if (part.type === 'mface') out.push('[表情包]');
    else if (part.type === 'record') out.push('[语音]');
    else if (part.type === 'video') out.push('[视频]');
    else if (part.type === 'file') out.push('[文件]');
    else if (part.type === 'forward') out.push('[转发聊天记录]');
  }
  return out.join('') || '[消息]';
}

export function normalizeOneBotMessage(input, context) {
  var raw = input && typeof input === 'object' ? input : {};
  if (raw.type === 'node' && raw.data && typeof raw.data === 'object') raw = raw.data;
  if (raw.node && typeof raw.node === 'object') raw = raw.node.data && typeof raw.node.data === 'object' ? raw.node.data : raw.node;
  var sender = raw.sender && typeof raw.sender === 'object' ? raw.sender : {};
  var content = qqFirstValue(raw, ['content', 'message', 'raw_message', 'rawMessage', 'msg']);
  if (content === '' && raw.data !== undefined && (Array.isArray(raw.data) || typeof raw.data === 'string')) content = raw.data;
  var parts = normalizeMessageParts(content, raw);
  var messageId = qqFirstValue(raw, ['message_id', 'messageId', 'id', 'msg_id']);
  var senderId = qqFirstValue(raw, ['sender_id', 'user_id', 'uin']) || sender.user_id || sender.uin;
  var senderName = qqFirstValue(raw, ['sender_name', 'nickname', 'name']) || sender.card || sender.nickname || sender.name || senderId;
  var time = Number(qqFirstValue(raw, ['time', 'message_time', 'messageTime'])) || 0;
  if (time > 9999999999) time = Math.floor(time / 1000);
  return {
    schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
    msgId: messageId === '' ? null : qqString(messageId),
    senderName: qqString(senderName),
    senderId: qqString(senderId),
    text: getOneBotTextPreview(content, raw),
    parts: parts,
    time: time,
    isSelf: context && context.selfId !== undefined ? qqString(senderId) === qqString(context.selfId) : raw.isSelf === true || raw.is_self === true,
    rawMessage: content,
    rawPacket: raw
  };
}

function qqFindArrayContainer(value, paths, prefix) {
  if (Array.isArray(value)) return { found: true, path: prefix || 'direct', list: value };
  if (!value || typeof value !== 'object') return { found: false, path: '', list: [] };
  for (var i = 0; i < paths.length; i++) {
    var key = paths[i];
    if (Array.isArray(value[key])) return { found: true, path: (prefix ? prefix + '.' : '') + key, list: value[key] };
  }
  if (value.data && typeof value.data === 'object' && !Array.isArray(value.data)) {
    return qqFindArrayContainer(value.data, paths, (prefix ? prefix + '.' : '') + 'data');
  }
  return { found: false, path: '', list: [] };
}

export function normalizeForwardResponse(data) {
  var container = qqFindArrayContainer(data, ['messages', 'message', 'nodes', 'data'], '');
  var out = [];
  for (var i = 0; i < container.list.length; i++) {
    try {
      var normalized = normalizeOneBotMessage(container.list[i], {});
      if (!normalized.parts.length) normalized.parts = [{ type: 'text', text: '[消息解析失败]' }];
      if (!normalized.text) normalized.text = '[消息]';
      out.push(normalized);
    } catch (e) {
      out.push({ schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION, msgId: null, senderName: '', senderId: '', text: '[消息解析失败]', parts: [{ type: 'text', text: '[消息解析失败]' }], time: 0, isSelf: false });
    }
  }
  return { valid: container.found, path: container.path || 'none', inputCount: container.list.length, filteredCount: Math.max(0, container.list.length - out.length), items: out };
}

function qqNormalizeCustomFaceItem(item, index) {
  var raw = item && typeof item === 'object' ? item : {};
  var src = typeof item === 'string' ? qqSafeMediaUrl(item) : qqCreateMfacePart(raw).src;
  if (!src) return null;
  var packageId = qqString(qqFirstValue(raw, ['emoji_package_id', 'emojiPackageId', 'package_id', 'packageId', 'packId', 'tab_id', 'tabId']));
  var emojiId = qqString(qqFirstValue(raw, ['emoji_id', 'emojiId', 'id', 'face_id', 'faceId', 'emoticon_id', 'emoticonId']));
  var key = qqString(qqFirstValue(raw, ['key', 'download_key', 'file_id', 'fileId', 'file_key', 'fileKey', 'md5']));
  var summary = typeof item === 'string' ? '收藏表情' : qqString(qqFirstValue(raw, ['summary', 'name', 'label', 'title', 'face_name', 'faceName', 'emoji_name', 'emojiName', 'brief', 'text']) || '收藏表情');
  var nativeMface = !!(packageId && emojiId && key);
  return {
    id: nativeMface ? 'mface_' + qqStableHash(packageId + '\u0001' + emojiId + '\u0001' + key) : 'image_' + qqStableHash(src || String(index)),
    label: summary,
    src: src,
    sendMode: nativeMface ? 'mface' : 'image',
    emojiPackageId: packageId,
    emojiId: emojiId,
    key: key,
    summary: summary
  };
}

export function normalizeCustomFaceResponse(data) {
  var container = qqFindArrayContainer(data, ['faces', 'list', 'items', 'records', 'data'], '');
  var out = [];
  var seen = {};
  var limit = Math.min(container.list.length, QQBOT_MAX_CUSTOM_FACES);
  for (var i = 0; i < limit; i++) {
    var face = qqNormalizeCustomFaceItem(container.list[i], i);
    if (!face) continue;
    var dedupe = face.sendMode === 'mface'
      ? 'm:' + face.emojiPackageId + ':' + face.emojiId + ':' + face.key
      : 'i:' + face.src;
    if (seen[dedupe]) continue;
    seen[dedupe] = true;
    out.push(face);
  }
  return { valid: container.found, path: container.path || 'none', inputCount: container.list.length, filteredCount: Math.max(0, container.list.length - out.length), items: out };
}

export function buildCustomFaceSendSegment(face) {
  if (!face || typeof face !== 'object') return null;
  var src = qqSafeMediaUrl(face.src);
  var packageId = qqString(face.emojiPackageId);
  var emojiId = qqString(face.emojiId);
  var key = qqString(face.key);
  if (face.sendMode === 'mface' && packageId && emojiId && key) {
    return {
      type: 'mface',
      data: {
        emoji_package_id: packageId,
        emoji_id: emojiId,
        key: key,
        summary: qqString(face.summary || face.label || '表情包'),
        url: src
      }
    };
  }
  if (!src) return null;
  return { type: 'image', data: { file: src } };
}

export function isOneBotSuccess(packet) {
  if (!packet || typeof packet !== 'object') return false;
  if (packet.retcode !== undefined && Number(packet.retcode) !== 0) return false;
  if (packet.code !== undefined && Number(packet.code) !== 0) return false;
  if (packet.status !== undefined && packet.status !== 'ok' && packet.status !== 'success') return false;
  return true;
}

// OneBot notice 事件 → 会话内灰色提示条。
// 返回 null 表示忽略（无所属会话或未支持的类型）。
// nameOf: 可选 (userId) => 昵称；缺省用 QQ 号。
export function qqNoticeToTip(data, nameOf) {
  if (!data || typeof data !== 'object') return null;
  var t = qqString(data.notice_type);
  var sub = qqString(data.sub_type);
  var name = function (id) {
    var n = typeof nameOf === 'function' ? nameOf(id) : '';
    return n && n !== String(id) ? n : (id !== undefined && id !== null && id !== '' ? String(id) : '某人');
  };
  var gid = data.group_id;
  var time = Number(data.time) || Math.floor(Date.now() / 1000);

  if (t === 'notify') {
    if (sub === 'poke') {
      // 群戳：group_id + user_id + target_id；私戳：user_id + target_id
      var poker = name(data.user_id);
      var target = name(data.target_id);
      var chatType = gid !== undefined && gid !== null ? 'group' : 'private';
      var chatId = String(chatType === 'group' ? gid : (data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      return { chatType: chatType, chatId: chatId, time: time, text: poker + ' 戳了戳 ' + target };
    }
    if (sub === 'recall') {
      // NapCat 老版本把撤回放 notify/recall
      var rid = data.message_id;
      var op = name(data.user_id);
      return gid !== undefined && gid !== null
        ? { chatType: 'group', chatId: String(gid), time: time, text: op + ' 撤回了一条消息', recallMsgId: rid !== undefined ? String(rid) : '' }
        : { chatType: 'private', chatId: String(data.user_id), time: time, text: '对方撤回了一条消息', recallMsgId: rid !== undefined ? String(rid) : '' };
    }
    return null;
  }
  if (t === 'group_recall') {
    var operator = name(data.operator_id !== undefined && data.operator_id !== null ? data.operator_id : data.user_id);
    return { chatType: 'group', chatId: String(gid), time: time, text: operator + ' 撤回了一条消息', recallMsgId: data.message_id !== undefined ? String(data.message_id) : '' };
  }
  if (t === 'friend_recall') {
    return { chatType: 'private', chatId: String(data.user_id), time: time, text: '对方撤回了一条消息', recallMsgId: data.message_id !== undefined ? String(data.message_id) : '' };
  }
  if (t === 'group_increase') {
    var who = name(data.user_id);
    var joinText = sub === 'invite' ? who + ' 通过邀请加入了群聊' : who + ' 加入了群聊';
    return { chatType: 'group', chatId: String(gid), time: time, text: joinText };
  }
  if (t === 'group_decrease') {
    var leaver = name(data.user_id);
    var leaveText = sub === 'kick'
      ? leaver + ' 被 ' + name(data.operator_id) + ' 移出了群聊'
      : leaver + ' 退出了群聊';
    return { chatType: 'group', chatId: String(gid), time: time, text: leaveText };
  }
  if (t === 'group_ban') {
    var dur = Number(data.duration) || 0;
    var banText = dur > 0
      ? name(data.operator_id) + ' 禁言了 ' + name(data.user_id) + ' ' + (dur >= 60 ? Math.round(dur / 60) + ' 分钟' : dur + ' 秒')
      : name(data.operator_id) + ' 解除了 ' + name(data.user_id) + ' 的禁言';
    return { chatType: 'group', chatId: String(gid), time: time, text: banText };
  }
  if (t === 'group_admin') {
    return { chatType: 'group', chatId: String(gid), time: time,
      text: sub === 'set' ? name(data.user_id) + ' 成为群管理员' : name(data.user_id) + ' 被撤销了管理员' };
  }
  if (t === 'essence') {
    return { chatType: 'group', chatId: String(gid), time: time,
      text: sub === 'add' ? name(data.operator_id) + ' 设置了一条精华消息' : name(data.operator_id) + ' 移出了一条精华消息' };
  }
  return null;
}

function qqRecallTombstoneKey(selfId, chatType, chatId, msgId) {
  var owner = String(selfId || '');
  if (!/^\d+$/.test(owner) || !/^(private|group)$/.test(String(chatType || ''))
      || !/^\d+$/.test(String(chatId || '')) || msgId === undefined || msgId === null
      || String(msgId) === '') return '';
  return 'ob_qq_recall_' + owner + '_' + chatType + '_' + chatId + '_'
    + encodeURIComponent(String(msgId));
}

function qqHasRecallTombstone(db, key, msgId) {
  if (!db || !key) return false;
  var entry = db.read(key);
  return !!(entry && entry.recalled === true && String(entry.msgId) === String(msgId));
}

function qqFlushStorageKey(db, key) {
  // 老桥接库没有 flush；保留兼容，升级后的桥接库会返回真实磁盘提交结果。
  return !db || typeof db.flush !== 'function' || db.flush(key) === true;
}

function qqPersistRecallTombstone(db, key, msgId) {
  if (!db || !key || typeof db.write !== 'function') return false;
  // 缓存中的墓碑可能来自一次落盘失败的写入；重试时仍需确认磁盘提交。
  if (qqHasRecallTombstone(db, key, msgId)) return qqFlushStorageKey(db, key);
  if (db.write(key, { msgId: String(msgId), recalled: true, time: Date.now() }) === false) return false;
  return qqHasRecallTombstone(db, key, msgId) && qqFlushStorageKey(db, key);
}

// notice 分发主体（qqbotMixin / qqBgMixin 共用，ctx 为组件实例）：
// bg 实例走落库缓冲管道推前台；前台直连实例直接进页面消息数组。
function qqDispatchNotice(ctx, data) {
  var tip = qqNoticeToTip(data, function (uid) {
    if (typeof ctx.findFriendName === 'function') return ctx.findFriendName(uid);
    return qqBgFriendNameOf(ctx, uid);
  });
  if (!tip) return;

  var msgObj = {
    schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
    msgId: null,
    localId: 'tip_' + tip.time + '_' + qqStableHash(tip.chatId + '|' + tip.text),
    isTip: true,
    senderName: '',
    senderId: '',
    text: tip.text,
    parts: [{ type: 'text', text: tip.text }],
    time: tip.time,
    isSelf: false,
    recallMsgId: tip.recallMsgId || '',
    fingerprint: qqStableHash('tip|' + tip.chatType + '|' + tip.chatId + '|' + tip.time + '|' + tip.text)
  };
  // 先标记原消息，再把撤回提示与待写缓冲一起冲刷，缩短两者状态不一致窗口。
  if (tip.recallMsgId) qqApplyRecall(ctx, tip.chatType, tip.chatId, tip.recallMsgId);

  var chatName = qqBgChatNameOf(ctx, tip.chatType === 'group', tip.chatId, tip.chatType === 'group' ? '' : tip.chatId);

  // bg 管道：落库缓冲 + 会话列表聚合 + 推前台（提示条不增加未读）
  if (ctx.qqBgWs || ctx._bgMsgBuf) {
    try {
      var key = tip.chatType + '_' + tip.chatId;
      var dedupeId = 't' + tip.time + '|' + msgObj.fingerprint;
      if (!ctx._bgSeenIds) ctx._bgSeenIds = {};
      var seen = ctx._bgSeenIds[key];
      if (!seen) { seen = []; ctx._bgSeenIds[key] = seen; }
      var isDup = seen.indexOf(dedupeId) !== -1;
      if (!isDup && ctx.$qqBgDbase) {
        var storedTips = ctx.$qqBgDbase.read('ob_msg_' + key);
        if (Array.isArray(storedTips)) isDup = qqIsDuplicateHistoryMessage(storedTips, msgObj);
      }
      if (!isDup) {
        seen.push(dedupeId);
        if (seen.length > 80) seen.shift();

        if (!ctx._bgMsgBuf) ctx._bgMsgBuf = {};
        var buf = ctx._bgMsgBuf[key];
        if (!buf) { buf = { chatType: tip.chatType, chatId: tip.chatId, msgs: [] }; ctx._bgMsgBuf[key] = buf; }
        buf.msgs.push(msgObj);
        if (!ctx._bgChatAgg) ctx._bgChatAgg = {};
        var agg = ctx._bgChatAgg[key];
        if (!agg) { agg = { chatType: tip.chatType, chatId: tip.chatId, chatName: chatName, lastMsg: '', lastTime: 0, unreadDelta: 0 }; ctx._bgChatAgg[key] = agg; }
        if (Number(tip.time || 0) >= Number(agg.lastTime || 0)) {
          agg.lastMsg = tip.text;
          agg.lastTime = tip.time;
        }
        agg.chatName = chatName;
        if (typeof ctx._queueBgMsgFlush === 'function') ctx._queueBgMsgFlush();
        if (!ctx._qqBgDirectMode && typeof ctx._pushMsgToFg === 'function') {
          ctx._pushMsgToFg(tip.chatType, tip.chatId, chatName, msgObj);
        }
      }
      if (ctx._qqBgDirectMode && typeof ctx.flushBgMsgBuffer === 'function') ctx.flushBgMsgBuffer();
    } catch (e) {}
  }

  // 前台直连管道（本实例就是页面且没走 bg 通道时）
  if (!ctx.qqBgWs && !ctx._bgMsgBuf && typeof ctx.getMessagesArray === 'function') {
    var arr = ctx.getMessagesArray(tip.chatType, tip.chatId);
    var dupTail = false;
    for (var ti = arr.length - 1; ti >= Math.max(0, arr.length - 30); ti--) {
      if (arr[ti] && arr[ti].fingerprint === msgObj.fingerprint && Number(arr[ti].time || 0) === tip.time) { dupTail = true; break; }
    }
    if (!dupTail) {
      arr.push(msgObj);
      var durableNotice = /^wss?:\/\//i.test(String(ctx.wsUrl || ''))
        && !qqAccountSyncConfig(ctx.$qqDbase) && !qqIsLegacyRelayUrl(ctx.wsUrl);
      if (!durableNotice || typeof ctx._saveChatMessagesToDBNow !== 'function'
          || !ctx._saveChatMessagesToDBNow(tip.chatType, tip.chatId, true)) {
        if (typeof ctx.saveChatMessagesToDB === 'function') ctx.saveChatMessagesToDB(tip.chatType, tip.chatId, durableNotice);
      }
      if (typeof ctx.updateChatEntry === 'function') {
        ctx.updateChatEntry(tip.chatType, tip.chatId, {
          name: chatName, lastMsg: tip.text, lastTime: tip.time, moveToTop: true
        });
        if (typeof ctx.scheduleChatListSave === 'function') ctx.scheduleChatListSave();
        if (durableNotice && typeof ctx.saveChatListToDB === 'function') ctx.saveChatListToDB();
      }
    }
    if (ctx.currentChat && String(ctx.currentChat.id) === String(tip.chatId) && ctx.currentChat.type === tip.chatType) {
      ctx.messages = arr;
      if (typeof ctx.scrollToBottom === 'function') ctx.scrollToBottom();
    }
  }

}

function qqApplyRecall(ctx, chatType, chatId, msgId) {
  if (!msgId) return;
  var key = chatType + '_' + chatId;
  if (!ctx.$qqBgDbase && ctx.$qqDbase && /^wss?:\/\//i.test(String(ctx.wsUrl || ''))
      && !qqAccountSyncConfig(ctx.$qqDbase) && !qqIsLegacyRelayUrl(ctx.wsUrl)) {
    try {
      qqPersistRecallTombstone(ctx.$qqDbase,
        qqRecallTombstoneKey(ctx.selfId, chatType, chatId, msgId), msgId);
    } catch (e) {}
  }
  if (ctx.$qqBgDbase && ctx._qqBgDirectMode) {
    if (!ctx._bgPendingRecalls) ctx._bgPendingRecalls = {};
    if (!ctx._bgPendingRecalls[key]) ctx._bgPendingRecalls[key] = {};
    ctx._bgPendingRecalls[key][String(msgId)] = true;
  }
  var buf = ctx._bgMsgBuf && ctx._bgMsgBuf[key];
  if (buf && Array.isArray(buf.msgs)) {
    for (var bi = buf.msgs.length - 1; bi >= Math.max(0, buf.msgs.length - 100); bi--) {
      var bm = buf.msgs[bi];
      if (bm && String(bm.msgId) === String(msgId) && !bm.recalled) {
        bm.recalled = true;
        bm.text = '消息已撤回';
        bm.parts = [{ type: 'text', text: '消息已撤回' }];
      }
    }
  }
  if (typeof ctx.getMessagesArray === 'function') {
    var arr = ctx.getMessagesArray(chatType, chatId);
    var touched = false;
    for (var fi = arr.length - 1; fi >= Math.max(0, arr.length - 100); fi--) {
      var fm = arr[fi];
      if (fm && String(fm.msgId) === String(msgId) && !fm.recalled) {
        fm.recalled = true;
        fm.text = '消息已撤回';
        fm.parts = [{ type: 'text', text: '消息已撤回' }];
        touched = true;
      }
    }
    if (touched) {
      if (ctx.currentChat && String(ctx.currentChat.id) === String(chatId) && ctx.currentChat.type === chatType) ctx.messages = arr;
      var durableRecall = /^wss?:\/\//i.test(String(ctx.wsUrl || ''))
        && !qqAccountSyncConfig(ctx.$qqDbase) && !qqIsLegacyRelayUrl(ctx.wsUrl);
      if (!durableRecall || typeof ctx._saveChatMessagesToDBNow !== 'function'
          || !ctx._saveChatMessagesToDBNow(chatType, chatId, true)) {
        if (typeof ctx.saveChatMessagesToDB === 'function') ctx.saveChatMessagesToDB(chatType, chatId, durableRecall);
      }
    }
  }
}

// bg 实例的昵称解析（好友名缓存；找不到返回 ''，qqNoticeToTip 内回落 QQ 号）
function qqBgFriendNameOf(ctx, uid) {
  var db = ctx.$qqBgDbase;
  if (!db || uid === undefined || uid === null || uid === '') return '';
  try {
    if (!ctx._bgFriendNameMap) {
      var fmap = {};
      var friends = db.read('ob_bg_friends') || [];
      for (var j = 0; j < friends.length; j++) {
        if (friends[j] && friends[j].user_id !== undefined) fmap[String(friends[j].user_id)] = friends[j].remark || friends[j].nickname || '';
      }
      ctx._bgFriendNameMap = fmap;
    }
    return ctx._bgFriendNameMap[String(uid)] || '';
  } catch (e) {
    return '';
  }
}

// bg 实例的会话名解析（群名缓存 + 私聊 QQ 号兜底）
function qqBgChatNameOf(ctx, isGroup, chatId, fallbackName) {
  if (typeof ctx._bgChatNameOf === 'function') return ctx._bgChatNameOf(isGroup, chatId, fallbackName);
  return isGroup ? '群' + chatId : (fallbackName || chatId);
}

export function isOneBotParameterError(packet) {
  if (isOneBotSuccess(packet)) return false;
  var wording = qqString((packet && (packet.wording || packet.message)) || '').toLowerCase();
  return wording.indexOf('param') >= 0 || wording.indexOf('message_id') >= 0 || wording.indexOf('参数') >= 0 || Number(packet && packet.retcode) === 1400;
}

// NapCat get_group_msg_history / get_friend_msg_history 返回项 → relay 历史包格式，
// 复用 handleHistoryMessage 的去重/排序/落库合并管线。
// 每项额外带 seq（message_seq，翻页游标）供调用方向前翻页。
export function qqNormalizeNapCatHistory(items, selfId) {
  var out = [];
  if (!Array.isArray(items)) return out;
  var selfKey = String(selfId || '');
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it || typeof it !== 'object') continue;
    var isGroup = it.message_type === 'group' || (it.message_type === undefined && it.group_id !== undefined);
    var chatId = isGroup ? it.group_id : it.user_id;
    // 私聊回包的 user_id 可能是发送方；自己发送时会话应归到 target_id。
    if (!isGroup && it.target_id !== undefined && it.target_id !== null && it.target_id !== ''
        && (String(chatId || '') === selfKey || chatId === undefined || chatId === null || chatId === '')) {
      chatId = it.target_id;
    }
    if (!/^\d+$/.test(String(chatId === undefined || chatId === null ? '' : chatId))
        || String(chatId) === '0') continue;
    var sender = it.sender && typeof it.sender === 'object' ? it.sender : {};
    var senderId = sender.user_id !== undefined && sender.user_id !== null ? String(sender.user_id) : String(it.user_id || '');
    if (!/^\d+$/.test(senderId)) continue;
    var seq = it.message_seq !== undefined && it.message_seq !== null ? it.message_seq : it.real_id;
    // 没有任何载荷的回包不能算作已归档，否则可能错误推进历史水位。
    if (it.message === undefined && it.raw_message === undefined) continue;
    var messagePayload = it.message !== undefined ? it.message : (it.raw_message || '');
    out.push({
      chatType: isGroup ? 'group' : 'private',
      chatId: String(chatId),
      seq: /^\d+$/.test(String(seq || '')) ? String(seq).replace(/^0+(?=\d)/, '') : '0',
      packet: {
        chat_type: isGroup ? 'group' : 'private',
        chat_id: String(chatId),
        sender_id: senderId,
        sender_name: sender.card || sender.nickname || senderId,
        message_id: it.message_id,
        time: Number(it.time) || 0,
        message: messagePayload
      }
    });
  }
  return out;
}

export function qqCompareHistorySeq(left, right) {
  var a = /^\d+$/.test(String(left || '')) ? String(left).replace(/^0+(?=\d)/, '') : '0';
  var b = /^\d+$/.test(String(right || '')) ? String(right).replace(/^0+(?=\d)/, '') : '0';
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  return a === b ? 0 : (a < b ? -1 : 1);
}

function qqAccountSyncConfig(dbase) {
  try {
    var config = dbase && dbase.read('ob_ws_config');
    return config && config.source === 'account' ? config : null;
  } catch (e) { return null; }
}

function qqPushBgEvent(ctx, payload) {
  if (typeof $falcon === 'undefined' || !payload) return;
  if (ctx._qqBgDirectMode && !ctx._qqBgDirectIdentityReady) return;
  payload.owner = ctx.$qqBgDbase && typeof ctx.$qqBgDbase.owner === 'function'
    ? ctx.$qqBgDbase.owner() : '';
  payload.connectionUrl = String(ctx._qqBgConnectionUrl || '');
  $falcon.trigger('qqbot_bg_msg', payload);
}

function qqStoreVerifiedIdentity(db, id, url, token) {
  if (!db || !/^\d+$/.test(String(id || ''))) return false;
  var marker = { selfId: String(id), wsUrl: String(url || ''), wsToken: String(token || ''), verifiedAt: Date.now() };
  try {
    if (db.write('ob_ws_verified_identity', marker) === false) return false;
    var saved = db.read('ob_ws_verified_identity');
    return !!saved && saved.selfId === marker.selfId && saved.wsUrl === marker.wsUrl
      && saved.wsToken === marker.wsToken && qqFlushStorageKey(db, 'ob_ws_verified_identity');
  } catch (e) { return false; }
}

// 会话数据按 QQ 号分表。连接设置与登录凭据仍是设备级数据；没有可验证
// selfId 时不暴露任何历史会话，防止旧连接的缓存进入新账号。
export function qqCreateAccountDataBridge(raw) {
  if (!raw || typeof raw.read !== 'function' || typeof raw.write !== 'function') return raw;
  var initialConfig = {};
  try { initialConfig = raw.read('ob_ws_config') || {}; } catch (e) {}
  // 旧 relay 协议仍依赖未分表的历史数据；其迁移需单独处理，不能静默隐藏。
  if (qqIsLegacyRelayUrl(initialConfig.wsUrl)) return raw;
  var owner = '';
  var initialId = String(initialConfig.selfId || '');
  if (/^\d+$/.test(initialId)) {
    try {
      var verified = raw.read('ob_ws_verified_identity') || {};
      var session = raw.read('ob_account_session') || {};
      if ((verified.selfId === initialId && verified.wsUrl === String(initialConfig.wsUrl || '')
            && verified.wsToken === String(initialConfig.wsToken || ''))
          || (initialConfig.source === 'account' && String(session.qqUin || '') === initialId)) owner = initialId;
    } catch (e) {}
  }
  function scoped(key) {
    var name = String(key || '');
    if (!/^ob_/.test(name) || /^(ob_ws_config|ob_ws_custom_config|ob_ws_verified_identity|ob_background_mode|ob_db_init|ob_popup_notice_enabled|ob_account_session|ob_qqbot_device_identity|ob_device_token)$/.test(name)) return name;
    if (!owner) return '';
    return 'ob_acct_' + owner + '__' + name;
  }
  var scopedBridge = {
    owner: function () { return owner; },
    hasUnassignedLegacyData: function () {
      try {
        var legacy = raw.read('ob_chat_list');
        return Array.isArray(legacy) && legacy.length > 0;
      } catch (e) { return false; }
    },
    setOwner: function (id) {
      var next = String(id || '');
      if (next && !/^\d+$/.test(next)) return false;
      owner = next;
      return true;
    },
    read: function (key) {
      var target = scoped(key);
      if (!target) return null;
      return raw.read(target);
    },
    write: function (key, value) {
      var target = scoped(key);
      if (!target) return false;
      return raw.write(target, value);
    }
  };
  if (typeof raw.flush === 'function') {
    scopedBridge.flush = function (key) {
      var target = scoped(key);
      return target ? raw.flush(target) : false;
    };
  }
  return scopedBridge;
}

function qqIsLegacyRelayUrl(url) {
  return /^wss?:\/\/relay\.(?:loliyo\.cc|loliyc\.com)(?::\d+)?(?:[/?#]|$)/i.test(String(url || ''));
}

function qqAccountSyncUrl(url, dbase) {
  var value = String(url || '');
  if (!qqAccountSyncConfig(dbase) || /[?&]sync=1(?:[&#]|$)/.test(value)) return value;
  return value + (value.indexOf('?') >= 0 ? '&' : '?') + 'sync=1';
}

function qqRequestAccountSync(ctx, dbase, instanceId, sendPacket) {
  var id = String(instanceId || '');
  if (!id || !dbase || !sendPacket) return false;
  var cursor = 0;
  try { cursor = Math.max(0, Number(dbase.read('ob_qq_sync_seq_' + id)) || 0); } catch (e) { return false; }
  var requestId = 'qqsync_' + Date.now() + '_' + (++ctx._qqSyncCounter || (ctx._qqSyncCounter = 1));
  ctx._qqSyncPending = { instanceId: id, requestId: requestId, after: cursor };
  if (!sendPacket({ type: 'message_sync_request', request_id: requestId, after_seq: cursor, limit: 200, tail: false })) {
    ctx._qqSyncPending = null;
    return false;
  }
  if (ctx._qqSyncTimer) clearTimeout(ctx._qqSyncTimer);
  ctx._qqSyncTimer = setTimeout(function () {
    if (!ctx._qqSyncPending || ctx._qqSyncPending.requestId !== requestId) return;
    ctx._qqSyncPending = null;
    ctx._qqSyncTimer = null;
    qqRequestAccountSync(ctx, dbase, id, sendPacket);
  }, 15000);
  return true;
}

function qqHandleAccountSyncBatch(ctx, dbase, packet, sendPacket, acceptEvent, flushEvents) {
  var pending = ctx._qqSyncPending;
  if (!pending || String(packet.request_id || '') !== pending.requestId) return false;
  ctx._qqSyncPending = null;
  if (ctx._qqSyncTimer) { clearTimeout(ctx._qqSyncTimer); ctx._qqSyncTimer = null; }
  var events = packet.events;
  if (!Array.isArray(events)) return false;
  var firstSeq = events.length ? Number(events[0].bixia_instance_seq) : 0;
  if (firstSeq > pending.after + 1) ctx._qqSyncGap = true;
  if (!events.length && Number(packet.head_seq || 0) > pending.after) ctx._qqSyncGap = true;
  for (var i = 0; i < events.length; i++) {
    var event = events[i];
    if (!event || !acceptEvent(event)) return false;
  }
  if (!flushEvents(events)) return false;
  var nextSeq = Math.max(0, Number(packet.next_seq) || 0);
  if (!events.length && ctx._qqSyncGap) nextSeq = Math.max(nextSeq, Number(packet.head_seq) || 0);
  if (events.length && nextSeq < Number(events[events.length - 1].bixia_instance_seq || 0)) return false;
  if (nextSeq < pending.after) return false;
  try {
    var key = 'ob_qq_sync_seq_' + pending.instanceId;
    if (dbase.write(key, nextSeq) === false || Number(dbase.read(key)) !== nextSeq) return false;
  } catch (e) { return false; }
  if (packet.has_more === true && nextSeq > pending.after) {
    return qqRequestAccountSync(ctx, dbase, pending.instanceId, sendPacket);
  }
  return true;
}

// OneBot request 事件 → 待处理申请记录（好友申请 / 入群申请 / 邀请入群）。
// flag 是 set_*_add_request 的处理凭据，必须原样保留；缺失时用内容指纹兜底去重。
export function qqNormalizeAddRequest(data) {
  if (!data || typeof data !== 'object') return null;
  var rt = qqString(data.request_type);
  var sub = qqString(data.sub_type);
  var kind = '';
  if (rt === 'friend') kind = 'friend';
  else if (rt === 'group') kind = sub === 'invite' ? 'group_invite' : 'group_add';
  if (!kind) return null;
  var userId = qqString(data.user_id);
  var groupId = qqString(data.group_id);
  if (!userId) return null;
  var flag = qqString(data.flag);
  var time = Number(data.time) || Math.floor(Date.now() / 1000);
  return {
    id: flag || ('rf_' + qqStableHash(kind + '|' + userId + '|' + groupId + '|' + time)),
    kind: kind,
    flag: flag,
    userId: userId,
    userName: qqString(data.nickname),
    groupId: groupId,
    comment: qqString(data.comment),
    time: time,
    status: 'pending'
  };
}

export function oneBotMessageFingerprint(message) {
  var normalized = normalizeMessageParts(message, null);
  var compact = [];
  for (var i = 0; i < normalized.length; i++) {
    var part = normalized[i] || {};
    compact.push([part.type || '', part.text || '', part.src || '', part.forwardId || '', part.emojiId || '', part.key || ''].join('\u0001'));
  }
  return qqStableHash(compact.join('\u0002'));
}

export function qqIsDuplicateHistoryMessage(messages, candidate) {
  if (!Array.isArray(messages) || !candidate) return false;
  var cache = messages._qqHistoryDedup;
  if (!cache || cache.length !== messages.length) {
    cache = { length: messages.length, ids: Object.create(null), content: Object.create(null) };
    for (var i = 0; i < messages.length; i++) {
      var item = messages[i];
      if (!item) continue;
      var id = item.msgId === undefined || item.msgId === null ? '' : String(item.msgId);
      if (id) cache.ids[id] = true;
      var fingerprint = item.fingerprint || oneBotMessageFingerprint(item.rawMessage !== undefined ? item.rawMessage : item.parts);
      var key = String(item.time || 0) + '|' + String(item.senderId || '') + '|' + fingerprint;
      var entry = cache.content[key] || { withId: false, withoutId: false };
      if (id) entry.withId = true;
      else entry.withoutId = true;
      cache.content[key] = entry;
    }
    messages._qqHistoryDedup = cache;
  }
  var candidateId = candidate.msgId === undefined || candidate.msgId === null ? '' : String(candidate.msgId);
  var candidateFingerprint = candidate.fingerprint || oneBotMessageFingerprint(candidate.rawMessage !== undefined ? candidate.rawMessage : candidate.parts);
  var candidateKey = String(candidate.time || 0) + '|' + String(candidate.senderId || '') + '|' + candidateFingerprint;
  var matching = cache.content[candidateKey];
  if (candidateId ? cache.ids[candidateId] || (matching && matching.withoutId) : !!matching) return true;
  if (candidateId) cache.ids[candidateId] = true;
  var next = matching || { withId: false, withoutId: false };
  if (candidateId) next.withId = true;
  else next.withoutId = true;
  cache.content[candidateKey] = next;
  cache.length += 1;
  return false;
}

// 无服务端关联 ID 时只能谨慎合并：同一发送者、同文、近时间且候选唯一。
function qqFindUniquePendingOutgoing(messages, incoming) {
  if (!Array.isArray(messages) || !incoming) return -1;
  var incomingTime = Number(incoming.time || 0);
  if (!incomingTime) return -1;
  var match = -1;
  for (var i = messages.length - 1; i >= Math.max(0, messages.length - 20); i--) {
    var item = messages[i];
    if (!item || (item.sendStatus !== 'sending' && item.sendStatus !== 'uncertain')) continue;
    var itemTime = Number(item.time || 0);
    if (!itemTime || Math.abs(itemTime - incomingTime) > 60
        || String(item.text || '') !== String(incoming.text || '')) continue;
    if (item.senderId && incoming.senderId && String(item.senderId) !== String(incoming.senderId)) continue;
    if (match >= 0) return -1;
    match = i;
  }
  return match;
}

function qqResolveOneBotMessageRoute(data, selfId) {
  if (!data || (data.message_type !== 'private' && data.message_type !== 'group')) return null;
  var senderId = String(data.user_id === undefined || data.user_id === null ? '' : data.user_id);
  if (!/^\d+$/.test(senderId)) return null;
  var isSelf = senderId === String(selfId || '');
  var target = data.message_type === 'group' ? data.group_id
    : (isSelf ? data.target_id : data.user_id);
  var chatId = String(target === undefined || target === null ? '' : target);
  if (!/^\d+$/.test(chatId) || chatId === '0') return null;
  return { isGroup: data.message_type === 'group', chatType: data.message_type,
    chatId: chatId, senderId: senderId, isSelf: isSelf };
}

function qqApplyEarlierRecall(messages, candidate, dbase, selfId, chatType, chatId, strictRead) {
  if (!Array.isArray(messages) || !candidate || !candidate.msgId) return false;
  var recalledBefore = false;
  var tombstoneKey = qqRecallTombstoneKey(selfId, chatType, chatId, candidate.msgId);
  try { recalledBefore = qqHasRecallTombstone(dbase, tombstoneKey, candidate.msgId); }
  catch (e) { if (strictRead) throw e; }
  for (var i = messages.length - 1; i >= 0; i--) {
    var tip = messages[i];
    if (!tip || !tip.isTip || String(tip.recallMsgId || '') !== String(candidate.msgId)) continue;
    recalledBefore = true;
    try { qqPersistRecallTombstone(dbase, tombstoneKey, candidate.msgId); } catch (e) {}
    break;
  }
  if (recalledBefore) {
    candidate.recalled = true;
    candidate.text = '消息已撤回';
    candidate.parts = [{ type: 'text', text: '消息已撤回' }];
    for (var existingIndex = 0; existingIndex < messages.length; existingIndex++) {
      var existing = messages[existingIndex];
      if (!existing || String(existing.msgId || '') !== String(candidate.msgId)) continue;
      existing.recalled = true;
      existing.text = '消息已撤回';
      existing.parts = [{ type: 'text', text: '消息已撤回' }];
      delete existing._renderParts;
    }
  }
  return recalledBefore;
}

function readQQBotPopupNoticeEnabled(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return false;
  try {
    return dbase.read(QQBOT_DB_KEY_POPUP_NOTICE) === true;
  } catch (e) {
    return false;
  }
}

function readQQBotChatNoticeEnabled(dbase, chatType, chatId) {
  if (!dbase || typeof dbase.read !== 'function') return false;
  var type = String(chatType || '');
  var id = String(chatId || '');
  if (!type || !id) return false;
  try {
    var chatList = dbase.read('ob_chat_list') || [];
    if (!Array.isArray(chatList)) return false;
    for (var i = 0; i < chatList.length; i++) {
      var item = chatList[i];
      if (!item) continue;
      if (item.type === type && String(item.id) === id) {
        return item.noticeEnabled === true;
      }
    }
  } catch (e) {}
  return false;
}

function shouldPushQQBotNotice(dbase, chatType, chatId) {
  if (!readQQBotPopupNoticeEnabled(dbase)) return false;
  return readQQBotChatNoticeEnabled(dbase, chatType, chatId);
}

// qqbot.js - 前后台 QQ 连接逻辑

// ============================================================================
// 1. 前台 UI 交互 Mixin (给 qqbot.vue 使用)
// ★★★ 前台 UI 交互 Mixin ★★★
// ============================================================================
export const qqbotMixin = {
  data: function () {
    return {
      wsUrl: '',
      wsToken: '',
      wsConnected: false,
      wsState: 'idle',
      wsStatusMessage: '',
      wsConnectTimer: null,
      wsReconnectTimer: null,
      wsRetryIndex: 0,
      wsGeneration: 0,
      wsManualStop: false,
      wsAttemptStartedAt: 0,
      selfId: '',
      selfNick: '',
      _qqOwnerUrl: '',

      showSettings: false,
      activeTab: 'chats',

      // 侧栏列表收起态（rail 常驻）；个人主页覆盖列表+消息区
      sideCollapsed: true,
      profileOpen: false,
      profileTab: 'profile',

      currentChat: null,
      selectedMsg: null,

      chatList: [],
      groupList: [],
      friendList: [],

      // relay 推送规则（服务端 _relay_push 指令的回执/查询结果）
      relayPushMode: 'all',
      relayPushList: [],

      messageStore: {},
      messages: [],

      displayCount: 50,
      echoCounter: 0,
      localMessageSeed: 0,
      pendingOutgoingByEcho: {},
      _sendAckTimers: {},
      qqDraftText: '',
      processedMsgIds: {},

      // 主动拉取聊天记录（NapCat get_*_msg_history，经 relay 透明转发）
      historyPulling: false,
      historyNoMore: false,
      // 手动拉取的可见反馈（modal toast 不可靠，结果一律走这行字）
      histPullStatus: '',
      _histPull: { echo: '', gen: 0, timer: null, target: null },
      _histSeqCursor: {},
      _histExhausted: {},
      _histBackfilled: {},
      _histBackfillKnown: {},
      _histBackfillResume: {},
      _fgDirectRecovery: null,
      _fgDirectRecoveryTimer: null,
      _fgDirectIdentityReady: true,
      _qqBgIdentityReadyForSend: true,
      _fgPreloginMessages: [],
      _fgPreloginOverflow: false,
      _fgDirectStoragePaused: false,
      _fgPreloginTimer: null,
      _fgDirectLoginTimer: null,
      _fgDirectLoginEcho: '',
      _fgRecentEcho: '',
      _fgRecentTimer: null,
      _fgRecentRetries: 0,
      _histArchiveLoaded: {},

      // 群成员（角色/头衔/管理操作）
      groupMembers: {},          // groupId → [ {user_id, nickname, card, role, title} ]
      groupMembersFetchedAt: {}, // groupId → ts
      groupMembersLoading: false,
      showMemberList: false,
      memberListFilter: 'all',   // all | owner | admin
      selectedMember: null,      // 成员卡片当前对象
      memberCardConfirmKick: false,
      memberOpBusy: false,
      _pendingGroupMembersEcho: '',
      _groupMembersGen: 0,
      _groupMembersTimer: null,
      _memberOpTimer: null,

      // 好友申请 / 入群申请 / 邀请入群（post_type=request）
      addRequests: [],
      addReqOpBusy: false,
      _addReqOpTimer: null,
      _addReqOpEcho: '',
      _addReqOpId: '',
      _addReqOkText: '',
      _strangerEchoMap: {},

      dbInitialized: false,
      qqLegacyUnassigned: false,
      loadingHistory: false,
      historyLoaded: false,

      backgroundMode: false,
      
      _bgSyncActive: false,
      pendingImages: [],
      _wsPollMs: 0,
      _wsIdleTicks: 0
    };
  },

  computed: {
    wsStatusText: function () {
      var labels = {
        idle: '未连接', connecting: '连接中', connected: '已连接', reconnecting: '正在重连',
        config_error: '地址格式错误', timeout: '连接超时', network_error: '网络连接失败',
        auth_error: '令牌无效', stopped: '已手动断开'
      };
      return labels[this.wsState] || '未连接';
    },
    displayedMessages: function () {
      if (!this.messages || this.messages.length === 0) return [];
      if (this.messages.length <= this.displayCount) return this.messages;
      return this.messages.slice(this.messages.length - this.displayCount);
    },
    hasMoreMessages: function () {
      return this.messages && this.messages.length > this.displayCount;
    },

    // 群成员列表（按角色筛选后的行）
    memberRows: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return [];
      var list = this.groupMembers[this.currentChat.id] || [];
      var f = this.memberListFilter;
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (!m) continue;
        if (f === 'owner' && m.role !== 'owner') continue;
        if (f === 'admin' && m.role !== 'admin') continue;
        out.push(m);
      }
      return out;
    },

    pendingAddRequestCount: function () {
      var n = 0;
      var list = this.addRequests || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].status === 'pending') n++;
      }
      return n;
    }
  },

  beforeDestroy: function () {
    this._qqDisposed = true;
    this.markPendingOutgoingUncertain('页面已关闭，发送结果未确认', '', true);
    this._stopBgSync();
    if (!this.backgroundMode) {
      this.disconnectWS();
    }
    this.cancelHistoryPull();
    this.flushQQConnectionRecords();
    this.flushChatMessagesSaves();
    this.flushChatListSave();
  },

  methods: {
    loadMoreMessages: function () {
      this.displayCount += 50;
    },

    _archiveHistoryPage: function (chatType, chatId, seq, messages) {
      if (!this.$qqDbase || !this.dbInitialized || !messages || !messages.length || seq === '0') return false;
      var key = chatType + '_' + chatId;
      var metaKey = 'ob_hist_' + key + '_meta';
      var pageKey = 'ob_hist_' + key + '_p_' + seq;
      try {
        var meta = this.$qqDbase.read(metaKey);
        if (meta === null || meta === undefined) meta = {};
        if (!meta || typeof meta !== 'object' || Array.isArray(meta)
            || (meta.pages !== undefined && !Array.isArray(meta.pages))) return false;
        var pages = Array.isArray(meta.pages) ? meta.pages.slice() : [];
        var previous = this.$qqDbase.read(pageKey);
        if (previous !== null && previous !== undefined && !Array.isArray(previous)) return false;
        var merged = Array.isArray(previous) ? previous.slice() : [];
        for (var mi = 0; mi < messages.length; mi++) {
          if (!qqIsDuplicateHistoryMessage(merged, messages[mi])) merged.push(messages[mi]);
        }
        merged.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
        if (this.$qqDbase.write(pageKey, merged) === false) return false;
        var saved = this.$qqDbase.read(pageKey);
        if (!Array.isArray(saved) || JSON.stringify(saved) !== JSON.stringify(merged)) return false;
        if (!qqFlushStorageKey(this.$qqDbase, pageKey)) return false;
        var exists = false;
        for (var i = 0; i < pages.length; i++) {
          if (pages[i] && pages[i].key === pageKey) { pages[i].count = merged.length; exists = true; break; }
        }
        if (!exists) pages.push({ key: pageKey, seq: seq, count: merged.length });
        pages.sort(function (a, b) { return qqCompareHistorySeq(b.seq, a.seq); });
        var nextMeta = { version: 1, pages: pages };
        if (this.$qqDbase.write(metaKey, nextMeta) === false) return false;
        var savedMeta = this.$qqDbase.read(metaKey);
        return !!savedMeta && JSON.stringify(savedMeta) === JSON.stringify(nextMeta)
          && qqFlushStorageKey(this.$qqDbase, metaKey);
      } catch (e) { return false; }
    },

    _loadArchivedHistoryPage: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return 0;
      var key = chatType + '_' + chatId;
      var meta = null;
      try { meta = this.$qqDbase.read('ob_hist_' + key + '_meta'); } catch (e) {}
      if (!meta || !Array.isArray(meta.pages)) return 0;
      var loaded = this._histArchiveLoaded[key] || {};
      var arr = this.getMessagesArray(chatType, chatId);
      for (var i = 0; i < meta.pages.length; i++) {
        var page = meta.pages[i];
        if (!page || !page.key || loaded[page.key]) continue;
        var stored = null;
        try { stored = this.$qqDbase.read(page.key); } catch (e2) {}
        // 索引存在但页损坏/丢失时先回源补拉，不能越过这段历史继续加载更旧的页。
        if (!Array.isArray(stored) || stored.length !== Number(page.count)) return 0;
        var normalized = [];
        for (var j = 0; j < stored.length; j++) {
          var message = null;
          try { message = this.normalizeStoredMessage(stored[j]); } catch (e3) { return 0; }
          if (!message) return 0;
          normalized.push(message);
        }
        // 先检查整页撤回墓碑；读取失败时不展示任何旧正文，也不标记该页已加载。
        for (var nj = 0; nj < normalized.length; nj++) {
          try { qqApplyEarlierRecall(arr, normalized[nj], this.$qqDbase,
            this.selfId, chatType, chatId, true); } catch (e4) { return 0; }
        }
        loaded[page.key] = true;
        this._histArchiveLoaded[key] = loaded;
        var added = 0;
        for (var nj2 = 0; nj2 < normalized.length; nj2++) {
          var message = normalized[nj2];
          if (qqIsDuplicateHistoryMessage(arr, message)) continue;
          arr.push(message);
          added++;
        }
        if (page.seq && (this._histSeqCursor[key] === undefined || qqCompareHistorySeq(page.seq, this._histSeqCursor[key]) < 0)) {
          this._histSeqCursor[key] = String(page.seq);
        }
        if (added) {
          arr.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
          if (this.currentChat && this.currentChat.type === chatType && String(this.currentChat.id) === String(chatId)) {
            this.messages = arr;
            this.displayCount += Math.max(50, added);
          }
          return added;
        }
      }
      return 0;
    },

    initQQBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;

      if (M) {
        var actualM = M.default ? M.default : M;
        this.$qqBridge = actualM;
        this.$qqFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        var rawQQDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                       : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
        this.$qqDbase = qqCreateAccountDataBridge(rawQQDbase);
      }

      this.initDatabase();
      this.loadSettings();
      this.loadAllChatsFromDB();
      this.recoverOutgoingJournal();
      this.loadAddRequestsFromDB();
    },

    initDatabase: function () {
      if (!this.$qqDbase || this.dbInitialized) return;
      try {
        var testRead = this.$qqDbase.read('ob_db_init');
        if (!testRead || Number(testRead.version || 0) < QQBOT_MESSAGE_SCHEMA_VERSION) {
          this.$qqDbase.write('ob_db_init', { initialized: true, version: QQBOT_MESSAGE_SCHEMA_VERSION });
        }
        this.dbInitialized = true;
      } catch (e) {}
    },

    saveBackgroundMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('ob_background_mode', this.backgroundMode); } catch(e) {}
    },

    loadBackgroundMode: function () {
      if (!this.$qqDbase) return;
      try {
        var val = this.$qqDbase.read('ob_background_mode');
        this.backgroundMode = (val === true);
      } catch(e) {}
    },

    loadSettings: function () {
      if (!this.$qqDbase) return;
      this.loadBackgroundMode();
      try {
        var saved = this.$qqDbase.read('ob_ws_config');
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          this._qqOwnerUrl = String(saved.wsUrl || '');
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.selfId && (!this.$qqDbase || typeof this.$qqDbase.owner !== 'function'
              || this.$qqDbase.owner() === String(saved.selfId))) this.selfId = saved.selfId;
          else if (this.$qqDbase && typeof this.$qqDbase.owner === 'function') this.selfId = '';
          if (saved.selfNick) this.selfNick = saved.selfNick;

          if (this.backgroundMode) {
            this._startBgSync();
          } else if (this.wsUrl && this.$qqFetch && this.$qqFetch.WebSocket) {
            var self = this;
            setTimeout(function () { self.connectWS(); }, 300);
          }
        }
      } catch (e) {}
    },

    saveSettings: function () {
      if (!this.$qqDbase) return;
      try {
        var previous = this.$qqDbase.read('ob_ws_config') || {};
        var sameAccountConnection = previous.source === 'account' && String(previous.wsUrl || '') === String(this.wsUrl || '');
        var next = {
          wsUrl: this.wsUrl, wsToken: this.wsToken,
          selfId: sameAccountConnection ? previous.selfId || '' : this.selfId,
          selfNick: sameAccountConnection ? previous.selfNick || '' : this.selfNick,
          source: sameAccountConnection ? 'account' : 'custom',
          updatedAt: Date.now()
        };
        if (sameAccountConnection) {
          next.accountBaseUrl = previous.accountBaseUrl || '';
          next.instanceId = previous.instanceId || '';
        } else if (this.wsUrl) {
          this.$qqDbase.write('ob_ws_custom_config', next);
        }
        this.$qqDbase.write('ob_ws_config', next);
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
        $falcon.on('qqbot_bg_msg', this._bgMsgHandler);
        $falcon.on('qqbot_bg_state', this._bgStateHandler);
      }

      this._notifyBgEngine('fg_opened', this.currentChat
        ? { chatType: this.currentChat.type, chatId: String(this.currentChat.id) } : {});
    },

    _stopBgSync: function () {
      if (!this._bgSyncActive) return;
      this._bgSyncActive = false;

      if (typeof $falcon !== 'undefined') {
        if (this._bgMsgHandler) {
          try { $falcon.off('qqbot_bg_msg', this._bgMsgHandler); } catch(e) {}
          this._bgMsgHandler = null;
        }
        if (this._bgStateHandler) {
          try { $falcon.off('qqbot_bg_state', this._bgStateHandler); } catch(e) {}
          this._bgStateHandler = null;
        }
      }

      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon !== 'undefined') {
        try { $falcon.trigger('qqbot_bg_command', {
          action: action,
          data: data || {}
        }); return true; } catch (e) {}
      }
      return false;
    },

    _fullSyncFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var bgState = this.$qqDbase.read('ob_bg_state') || this.$qqDbase.read('qqbot_bg_state');
        if (bgState) {
          this.wsConnected = bgState.connected || false;
          this.wsState = bgState.state || (this.wsConnected ? 'connected' : 'idle');
          this.selfNick = bgState.nick || this.selfNick;
        }

        var config = this.$qqDbase.read('ob_ws_config');
        if (config) {
          if (!this.$qqDbase || typeof this.$qqDbase.owner !== 'function'
              || this.$qqDbase.owner() === String(config.selfId || '')) this.selfId = config.selfId || this.selfId;
          this.selfNick = config.selfNick || this.selfNick;
        }

        var chatData = this.$qqDbase.read('ob_chat_list') || [];
        this.chatList = Array.isArray(chatData) ? chatData : [];
        this.qqLegacyUnassigned = !this.chatList.length && typeof this.$qqDbase.hasUnassignedLegacyData === 'function'
          && this.$qqDbase.hasUnassignedLegacyData();

        var friends = this.$qqDbase.read('ob_bg_friends');
        if (Array.isArray(friends)) this.friendList = friends;
        var groups = this.$qqDbase.read('ob_bg_groups');
        if (Array.isArray(groups)) this.groupList = groups;

        // 推送规则（灰点角标数据）：优先前台库；页面同时持有后台库句柄时兜底读后台库
        var pushRule = this.$qqDbase.read('ob_relay_push_rule');
        if (!pushRule && this.$qqBgDbase && this.$qqBgDbase.read) {
          pushRule = this.$qqBgDbase.read('ob_relay_push_rule');
        }
        if (pushRule && pushRule.mode) {
          this.relayPushMode = String(pushRule.mode);
          this.relayPushList = Array.isArray(pushRule.list) ? pushRule.list.map(String) : [];
        }

        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          var fresh = this.loadMessagesFromDB(this.currentChat.type, this.currentChat.id);
          var local = this.messageStore[key];
          if (!Array.isArray(local)) {
            this.messageStore[key] = fresh;
            local = fresh;
          } else {
            // 页面仍可能持有发送中气泡和未落盘的历史消息，不能用 DB 快照整表替换。
            for (var mi = 0; mi < fresh.length; mi++) {
              var incoming = fresh[mi];
              if (!incoming) continue;
              var matchingLocal = null;
              if (incoming.localId) {
                for (var li = local.length - 1; li >= 0; li--) {
                  if (local[li] && local[li].localId === incoming.localId) {
                    matchingLocal = local[li]; break;
                  }
                }
              }
              if (matchingLocal) {
                if (incoming.sendStatus === 'sent' && matchingLocal.sendStatus !== 'sent') {
                  matchingLocal.sendStatus = 'sent';
                  matchingLocal.msgId = incoming.msgId || matchingLocal.msgId;
                  matchingLocal.sendError = '';
                }
              } else if (incoming.isSelf && incoming.msgId) {
                if (!this._mergeDbSelfMessageWithPending(this.currentChat.type, this.currentChat.id, local, incoming)) local.push(incoming);
              } else if (!qqIsDuplicateHistoryMessage(local, incoming)) local.push(incoming);
            }
            local.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
          }
          this.messages = local;
        }
      } catch (e) {}
    },

    _handleBgPush: function (payload) {
      if (!payload || (payload.connectionUrl && String(payload.connectionUrl) !== String(this.wsUrl || ''))) return;
      if (payload && payload.owner && this.$qqDbase) {
        var currentConfig = this.$qqDbase.read('ob_ws_config') || {};
        if (!/^\d+$/.test(String(currentConfig.selfId || ''))
            || String(currentConfig.selfId) !== String(payload.owner)) return;
      }
      if (payload && payload.owner && this.$qqDbase && typeof this.$qqDbase.owner === 'function'
          && this.$qqDbase.owner() !== String(payload.owner)) {
        if (!this._switchQQDataOwner(String(payload.owner))) return;
      }
      var type = payload.type;

      if (type === 'db_sync') {
        this.loadAllChatsFromDB();
        if (this.currentChat) {
          var chatType = this.currentChat.type;
          var chatId = String(this.currentChat.id);
          var stored = this.loadMessagesFromDB(chatType, chatId) || [];
          var current = this.getMessagesArray(chatType, chatId);
          for (var di = 0; di < stored.length; di++) {
            var incoming = stored[di];
            if (incoming && incoming.isSelf && incoming.msgId) {
              if (!this._mergeDbSelfMessageWithPending(chatType, chatId, current, incoming)) current.push(incoming);
              continue;
            }
            if (!qqIsDuplicateHistoryMessage(current, incoming)) current.push(incoming);
          }
          current.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
          this.messages = current;
        }
        return;
      }

      if (type === 'new_message') {
        var msg = payload.message;
        var chatType = payload.chatType;
        var chatId = String(payload.chatId);
        var chatName = payload.chatName || chatId;

        if (!msg) return;

        var msgArray = this.getMessagesArray(chatType, chatId);
        
        var isDup = false;
        if (msg.msgId) {
          for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 50); i--) {
            if (msgArray[i] && String(msgArray[i].msgId) === String(msg.msgId)) { isDup = true; break; }
          }
        } else if (msg.fingerprint) {
          // 提示条等无 msgId 消息：指纹 + 时间兜底去重（多 bg 引擎并存时防重）
          for (var fi = msgArray.length - 1; fi >= Math.max(0, msgArray.length - 30); fi--) {
            if (msgArray[fi] && msgArray[fi].fingerprint === msg.fingerprint && Number(msgArray[fi].time || 0) === Number(msg.time || 0)) { isDup = true; break; }
          }
        }
        if (isDup) return;

        // 自己发的消息经 relay 回环：send_ack 可能比回流晚到（换 NapCat 版本后
        // 实测回流先回），本地 sending 条目 msgId 还是 null 查重不中。这里直接
        // 把回流的 msgId/时间并进 sending 条目，不再多推一条气泡
        var mergedPending = false;
        if (!isDup && msg.isSelf && msg.msgId) {
          var pendingIndex = qqFindUniquePendingOutgoing(msgArray, msg);
          if (pendingIndex >= 0) {
            var pm = msgArray[pendingIndex];
            pm.msgId = msg.msgId;
            if (msg.time) pm.time = msg.time;
            pm.sendStatus = 'sent';
            mergedPending = true;
          }
          if (mergedPending) this.saveChatMessagesToDB(chatType, chatId);
        }

        if (!isDup && !mergedPending) {
          msgArray.push(msg);
          if (payload.history) msgArray.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
        }

        // 后台是会话表的唯一写入方；前台只更新本地视图，避免两边各加一次未读。
        if (this._chatListDirty) this.flushChatListSave();
        this.updateChatEntry(chatType, chatId, {
          name: chatName, lastMsg: msg.text, lastTime: msg.time,
          incrementUnread: !!payload.countUnread && !msg.isSelf && !(this.currentChat
            && this.currentChat.type === chatType && String(this.currentChat.id) === chatId),
          moveToTop: !payload.history || !!payload.countUnread
        });

        if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
          this.updateChatEntry(chatType, chatId, { resetUnread: true, createIfMissing: false });
          this.scrollToBottom();
        }

        return;
      }

      if (type === 'send_ack' && payload.packet) {
        this.handleEcho(payload.packet);
        return;
      }

      if (type === 'chat_list_update') {
        if (Array.isArray(payload.chatList)) {
          this.chatList = payload.chatList;
        }
        return;
      }

      if (type === 'push_rule') {
        this.handleRelayPushRule({ retcode: 0, data: payload.data });
        return;
      }

      if (type === 'friend_list') {
        if (Array.isArray(payload.data)) this.friendList = payload.data;
        return;
      }

      if (type === 'group_list') {
        if (Array.isArray(payload.data)) this.groupList = payload.data;
        return;
      }

      if (type === 'custom_face_list' && payload.packet) {
        if (typeof this.handleCustomFaceListResult === 'function') {
          this.handleCustomFaceListResult(payload.packet);
        }
        return;
      }

      if (type === 'forward_msg_list' && payload.packet) {
        if (typeof this.handleForwardResult === 'function') {
          this.handleForwardResult(payload.packet);
        }
        return;
      }

      if (type === 'history_pull' && payload.packet) {
        this.handleHistoryPullResult(payload.packet);
        return;
      }

      if (type === 'group_members' && payload.packet) {
        this.handleGroupMembersResult(payload.packet);
        return;
      }

      if (type === 'member_op' && payload.packet) {
        this.handleMemberOpResult(payload.packet);
        return;
      }

      if (type === 'add_request_event' && payload.request) {
        this.ingestAddRequest(payload.request);
        return;
      }

      if (type === 'add_req_op' && payload.packet) {
        this.handleAddReqOpResult(payload.packet);
        return;
      }

      if (type === 'stranger_info' && payload.packet) {
        this.handleStrangerInfoResult(payload.packet);
        return;
      }
    },

    _handleBgStateChange: function (payload) {
      if (!payload || (payload.connectionUrl && String(payload.connectionUrl) !== String(this.wsUrl || ''))) return;
      if (payload.identityReady !== undefined) this._qqBgIdentityReadyForSend = payload.identityReady === true;
      if (payload.selfId && this.$qqDbase) {
        var stateConfig = this.$qqDbase.read('ob_ws_config') || {};
        if (!/^\d+$/.test(String(stateConfig.selfId || ''))
            || String(stateConfig.selfId) !== String(payload.selfId)) return;
      }
      if (payload.selfId && /^\d+$/.test(String(payload.selfId))
          && this.$qqDbase && typeof this.$qqDbase.owner === 'function'
          && this.$qqDbase.owner() !== String(payload.selfId)
          && !this._switchQQDataOwner(String(payload.selfId))) {
        this.wsStatusMessage = '切换 QQ 账号前的旧消息尚未落盘';
        return;
      }
      if (payload.connected !== undefined) {
        var reconnected = payload.connected === true && !this.wsConnected;
        if (payload.connected === false && this.wsConnected) this.markPendingOutgoingUncertain('连接已断开，发送结果未确认');
        this.wsConnected = payload.connected;
        this.wsState = payload.state || (payload.connected ? 'connected' : (this.wsManualStop ? 'stopped' : 'reconnecting'));
        if (reconnected) {
          this.cancelHistoryPull();
          this._histBackfilled = {};
          if (this.currentChat && this.backfillChatHistory(this.currentChat.type, this.currentChat.id, true)) {
            this._histBackfilled[this.currentChat.type + '_' + this.currentChat.id] = true;
          }
        }
      }
      if (payload.statusMessage !== undefined) this.wsStatusMessage = payload.statusMessage || '';
      if (payload.nick) {
        this.selfNick = payload.nick;
      }
      if (payload.selfId) {
        this.selfId = payload.selfId;
      }
    },

    getMessagesArray: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!Array.isArray(this.messageStore[key])) {
        var dbMessages = this.loadMessagesFromDB(chatType, chatId);
        this.messageStore[key] = dbMessages || [];
      }
      return this.messageStore[key];
    },

    // 消息去重索引：以数组引用判断有效性（重载/裁剪后自动重建），
    // 把历史回放的逐条去重从 O(n²) 降为 O(n)。
    _seenKeysFor: function (key, msgArray) {
      if (!this._msgSeenMap) this._msgSeenMap = {};
      var seen = this._msgSeenMap[key];
      if (seen && seen.__arr === msgArray) return seen;
      seen = {};
      var arr = msgArray || [];
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m) continue;
        seen[m.time + '|' + m.senderId + '|' + m.text] = true;
      }
      seen.__arr = msgArray;
      this._msgSeenMap[key] = seen;
      return seen;
    },

    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return [];
      try {
        var stored = this.$qqDbase.read('ob_msg_' + chatType + '_' + chatId);
        if (!Array.isArray(stored)) return [];
        var messages = [];
        var migrated = false;
        for (var i = 0; i < stored.length; i++) {
          var message = this.normalizeStoredMessage(stored[i]);
          if (message) {
            messages.push(message);
            if (Number((stored[i] && stored[i].schemaVersion) || 0) < QQBOT_MESSAGE_SCHEMA_VERSION
                || (stored[i] && stored[i].sendStatus === 'sending')) migrated = true;
          }
        }
        // 同 msgId 重复条目清洗（1.14.55 前回流+回执竞态入库的双气泡）：
        // 保留首条删掉后面重复的，写回让存储自愈，旧的双消息打开即归一
        if (messages.length > 1) {
          var seenMsgIds = {};
          var deduped = null;
          for (var di = 0; di < messages.length; di++) {
            var dm = messages[di];
            var dmid = dm && dm.msgId ? String(dm.msgId) : '';
            if (!dmid) {
              if (deduped) deduped.push(dm);
              continue;
            }
            if (seenMsgIds[dmid]) {
              if (!deduped) deduped = messages.slice(0, di);
              continue;
            }
            seenMsgIds[dmid] = true;
            if (deduped) deduped.push(dm);
          }
          if (deduped) {
            messages = deduped;
            migrated = true;
          }
        }
        if (migrated && messages.length > 0) this.$qqDbase.write('ob_msg_' + chatType + '_' + chatId, messages);
        return messages;
      } catch (e) { return []; }
    },

    normalizeStoredMessage: function (message) {
      if (!message || typeof message !== 'object' || Array.isArray(message)) return null;
      var rawPacket = message.rawPacket && typeof message.rawPacket === 'object' ? message.rawPacket : null;
      // 当前 schema 的持久化数据已含解析结果（parts/text），直接复用；
      // 仅旧 schema（parts 格式可能不同）才回退重解析。
      // 旧版对每条消息重跑 CQ 解析 + 预览提取 + 两次大载荷 JSON.stringify，
      // 上千条消息时打开会话即冻结——这是加载卡顿的主因。
      var partsUsable = Array.isArray(message.parts) && message.parts.length > 0
        && Number(message.schemaVersion || 0) >= QQBOT_MESSAGE_SCHEMA_VERSION;
      var parsedParts = partsUsable ? message.parts : null;
      var text = this.qqSafeString(message.text || '');
      if (!parsedParts || !text) {
        var rawSource = rawPacket && rawPacket.message !== undefined
          ? rawPacket.message
          : message.rawMessage !== undefined
            ? message.rawMessage
            : null;
        if (rawSource !== undefined && rawSource !== null) {
          if (!parsedParts) parsedParts = normalizeMessageParts(rawSource, rawPacket || message);
          if (!text) {
            var preview = getOneBotTextPreview(rawSource, rawPacket || message);
            if (preview && preview !== '[消息]') text = preview;
          }
        }
      }
      if (!parsedParts || !parsedParts.length) {
        if (Array.isArray(message.parts)) parsedParts = normalizeMessageParts(message.parts, rawPacket || message);
        else parsedParts = [];
      }
      var normalized = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        senderName: this.qqSafeString(message.senderName || message.senderId || ''),
        senderId: this.qqSafeString(message.senderId || ''),
        text: text,
        msgId: message.msgId === undefined || message.msgId === null ? null : this.qqSafeString(message.msgId),
        localId: this.qqSafeString(message.localId || ''),
        sendStatus: message.sendStatus === 'sending' ? 'uncertain' : this.qqSafeString(message.sendStatus || ''),
        time: Number(message.time) || 0,
        isSelf: message.isSelf === true,
        parts: parsedParts
      };
      if (message.isRecalled === true || message.recalled === true) normalized.isRecalled = true;
      // isTip 必须带回：撤回/戳一戳等提示条存库后若丢失该标记，
      // 会以普通气泡渲染（看起来像对方发了一条"XX 撤回了一条消息"）
      if (message.isTip === true) normalized.isTip = true;
      // 消息事件 sender 自带的群角色/头衔（成员表未加载时的兜底展示）
      if (message.senderRole) normalized.senderRole = this.qqSafeString(message.senderRole);
      if (message.senderTitle) normalized.senderTitle = this.qqSafeString(message.senderTitle);
      if (message.sendError) normalized.sendError = this.qqSafeString(message.sendError);
      if (message.sendStatus === 'sending') normalized.sendError = '上次发送结果未确认，请先检查对方是否收到';
      if (message.fingerprint) normalized.fingerprint = this.qqSafeString(message.fingerprint);
      // 载荷大小校验只需在入库（新消息）时做；加载自家 DB 的数据直接保留，
      // 否则每条消息两次 stringify 大载荷，且旧数据会被静默丢弃
      if (message.rawMessage !== undefined && message.rawMessage !== null) normalized.rawMessage = message.rawMessage;
      if (rawPacket) normalized.rawPacket = message.rawPacket;
      return normalized;
    },

    saveChatMessagesToDB: function (chatType, chatId, verifyReadback) {
      // 防抖入口：消息风暴/刷屏期间合并为一次落盘（旧版每条消息都全量
      // 序列化 ~500 条 + 拷贝全部消息对象，是收消息时卡顿的主因）。
      // 真正的写库在 _saveChatMessagesToDBNow 中，fire 时重读 messageStore，
      // 防抖窗口内新到的消息一并写入。
      if (!this.$qqDbase || !this.dbInitialized) return;
      var key = chatType + '_' + chatId;
      if (!this._msgSavePending) this._msgSavePending = {};
      if (this._msgSavePending[key]) {
        if (verifyReadback) this._msgSavePending[key].verifyReadback = true;
        return;
      }
      var self = this;
      this._msgSavePending[key] = {
        chatType: chatType,
        chatId: chatId,
        verifyReadback: !!verifyReadback,
        timer: setTimeout(function () {
          var pend = self._msgSavePending;
          var entry = pend && pend[key];
          if (entry) { clearTimeout(entry.timer); delete pend[key]; }
          var verify = !!(entry && entry.verifyReadback);
          if (!self._saveChatMessagesToDBNow(chatType, chatId, verify) && !self._qqDisposed) {
            self.saveChatMessagesToDB(chatType, chatId, verify);
          }
        }, 1200)
      };
    },

    // 立即落盘（跳过防抖），页面销毁等需要保证数据落地的时机调用
    flushChatMessagesSaves: function (chatType, chatId) {
      if (!this._msgSavePending) return;
      var pend = this._msgSavePending;
      if (chatType !== undefined && chatId !== undefined) {
        var key = chatType + '_' + chatId;
        if (pend[key]) {
          var target = pend[key];
          clearTimeout(target.timer);
          delete pend[key];
          this._saveChatMessagesToDBNow(chatType, chatId, target.verifyReadback);
        }
        return;
      }
      for (var k in pend) {
        if (!Object.prototype.hasOwnProperty.call(pend, k)) continue;
        var entry = pend[k];
        clearTimeout(entry.timer);
        delete pend[k];
        this._saveChatMessagesToDBNow(entry.chatType, entry.chatId, entry.verifyReadback);
      }
    },

    _saveChatMessagesToDBNow: function (chatType, chatId, verifyReadback) {
      if (!this.$qqDbase || !this.dbInitialized) return false;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        // 后台引擎也会写同一会话；前台防抖落盘前先合并库里新到的消息，
        // 避免用打开页面时的旧内存快照覆盖后台增量。
        var persisted = this.$qqDbase.read('ob_msg_' + key);
        if (persisted !== null && persisted !== undefined && !Array.isArray(persisted)) return false;
        if (Array.isArray(persisted)) {
          for (var pi = 0; pi < persisted.length; pi++) {
            var fromDb = persisted[pi];
            if (!fromDb) continue;
            var sameLocalId = false;
            if (fromDb.localId) {
              for (var li = msgs.length - 1; li >= 0; li--) {
                if (msgs[li] && msgs[li].localId === fromDb.localId) { sameLocalId = true; break; }
              }
            }
            if (sameLocalId || qqIsDuplicateHistoryMessage(msgs, fromDb)) continue;
            msgs.push(fromDb);
          }
          msgs.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
        }
        // 持久化只保留最近消息，不能裁掉当前会话内存中正在翻看的旧消息。
        if (msgs.length > 500) msgs = msgs.slice(-500);
        // 剥离渲染缓存字段，避免 _renderParts 与 rawMessage 重复内容使存储翻倍
        var needsStrip = false;
        for (var i = 0; i < msgs.length; i++) { if (msgs[i] && msgs[i]._renderParts) { needsStrip = true; break; } }
        var out = msgs;
        if (needsStrip) {
          out = [];
          for (var j = 0; j < msgs.length; j++) {
            var m = msgs[j];
            if (m && m._renderParts) {
              var copy = {};
              for (var k in m) { if (k !== '_renderParts' && Object.prototype.hasOwnProperty.call(m, k)) copy[k] = m[k]; }
              out.push(copy);
            } else out.push(m);
          }
        }
        if (this.$qqDbase.write('ob_msg_' + key, out) === false) return false;
        if (verifyReadback) {
          var confirmed = this.$qqDbase.read('ob_msg_' + key);
          if (!Array.isArray(confirmed) || JSON.stringify(confirmed) !== JSON.stringify(out)) return false;
          if (!qqFlushStorageKey(this.$qqDbase, 'ob_msg_' + key)) return false;
        }
        return true;
      } catch (e) { return false; }
    },

    loadAllChatsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var chatData = this.$qqDbase.read('ob_chat_list') || [];
        this.chatList = Array.isArray(chatData) ? chatData : [];
        this.qqLegacyUnassigned = !this.chatList.length && typeof this.$qqDbase.hasUnassignedLegacyData === 'function'
          && this.$qqDbase.hasUnassignedLegacyData();
      } catch (e) {}
    },

    saveChatListToDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return false;
      try {
        var persisted = this.$qqDbase.read('ob_chat_list');
        if (persisted === null || persisted === undefined) persisted = [];
        if (!Array.isArray(persisted)) return false;
        var merged = this.chatList.slice();
        var clearIntent = this._qqUnreadClearIntent || {};
        for (var pi = 0; pi < persisted.length; pi++) {
          var remote = persisted[pi];
          if (!remote || (remote.type !== 'private' && remote.type !== 'group')
              || !/^\d+$/.test(String(remote.id || ''))) return false;
          var remoteKey = remote.type + '_' + remote.id;
          var localIndex = -1;
          for (var li = 0; li < merged.length; li++) {
            if (merged[li] && merged[li].type === remote.type
                && String(merged[li].id) === String(remote.id)) { localIndex = li; break; }
          }
          if (localIndex < 0) {
            var insertAt = 0;
            while (insertAt < merged.length
                && Number((merged[insertAt] || {}).lastTime || 0) >= Number(remote.lastTime || 0)) insertAt++;
            merged.splice(insertAt, 0, remote);
            continue;
          }
          var local = Object.assign({}, merged[localIndex]);
          if (Number(remote.lastTime || 0) > Number(local.lastTime || 0)) {
            local.lastTime = remote.lastTime;
            local.lastMsg = remote.lastMsg;
            if (remote.name) local.name = remote.name;
          }
          if (!clearIntent[remoteKey]) local.unread = Math.max(Number(local.unread || 0), Number(remote.unread || 0));
          if (remote._qqBgAggId) local._qqBgAggId = remote._qqBgAggId;
          merged[localIndex] = local;
        }
        if (this.$qqDbase.write('ob_chat_list', merged) === false) return false;
        var confirmed = this.$qqDbase.read('ob_chat_list');
        if (!Array.isArray(confirmed) || JSON.stringify(confirmed) !== JSON.stringify(merged)
            || !qqFlushStorageKey(this.$qqDbase, 'ob_chat_list')) return false;
        this.chatList = merged;
        this._qqUnreadClearIntent = {};
        this._chatListDirty = false;
        return true;
      } catch (e) { return false; }
    },

    // 会话列表防抖落盘：touchChat 每条消息都整表写（大 JSON 序列化），
    // 合并为 1s 最多一次；页面销毁时由 flushChatListSave 兜底。
    scheduleChatListSave: function () {
      this._chatListDirty = true;
      if (this._chatListSaveTimer) return;
      var self = this;
      this._chatListSaveTimer = setTimeout(function () {
        self._chatListSaveTimer = null;
        if (self._chatListDirty && !self.saveChatListToDB() && !self._qqDisposed) {
          self.scheduleChatListSave();
        }
      }, 1000);
    },

    flushChatListSave: function () {
      if (this._chatListSaveTimer) {
        clearTimeout(this._chatListSaveTimer);
        this._chatListSaveTimer = null;
      }
      if (this._chatListDirty) this.saveChatListToDB();
    },

    getAvatarUrl: function (type, id) {
      if (type === 'group') return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/640/';
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=640';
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
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    selectMessage: function (m) {
      if (this.selectedMsg && this.selectedMsg.time === m.time && this.selectedMsg.senderId === m.senderId && this.selectedMsg.text === m.text) {
        this.selectedMsg = null;
      } else {
        this.selectedMsg = m;
      }
    },

    isSelectedMsg: function (m) {
      if (!this.selectedMsg) return false;
      return m.time === this.selectedMsg.time && m.senderId === this.selectedMsg.senderId && m.text === this.selectedMsg.text;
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
      if (!this.wsConnected && !this.backgroundMode) return;
      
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
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var prefix = '[CQ:at,qq=' + this.selectedMsg.senderId + '] ';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    // relay 回执协议：连接 URL 自动补 ack=1（旧配置存的地址没有该参数）
    ensureRelayAckParam: function (url) {
      var s = String(url || '');
      if (!qqIsLegacyRelayUrl(s)) return s;
      if (/[?&]ack=1([&#]|$)/i.test(s)) return s;
      return s + (s.indexOf('?') > -1 ? '&' : '?') + 'ack=1';
    },

    connectWS: function () {
      var normalizedUrl = String(this.wsUrl || '').trim();
      if (!/^wss?:\/\//i.test(normalizedUrl)) {
        this.wsState = 'config_error';
        this.wsStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        this.recordQQConnection('foreground_validate', 'config_error', 0);
        return;
      }
      if (this._qqOwnerUrl && this._qqOwnerUrl !== normalizedUrl
          && typeof this._switchQQDataOwner === 'function') {
        var savedConnection = this.$qqDbase ? this.$qqDbase.read('ob_ws_config') || {} : {};
        var accountOwner = savedConnection.source === 'account'
          && String(savedConnection.wsUrl || '') === normalizedUrl ? String(savedConnection.selfId || '') : '';
        if (!this._switchQQDataOwner(accountOwner)) {
          this.wsState = 'storage_error';
          this.wsStatusMessage = '旧账号消息尚未落盘，暂不能切换连接';
          return;
        }
      }
      this._qqOwnerUrl = normalizedUrl;
      this.wsUrl = normalizedUrl;
      this.saveSettings();
      if (this.backgroundMode) {
        this.wsConnected = false;
        this._qqBgIdentityReadyForSend = false;
        this.wsState = 'connecting';
        this._notifyBgEngine('connect', {
          wsUrl: this.wsUrl,
          wsToken: this.wsToken
        });
        this.saveSettings();
        this.showSettings = false;
        return;
      }
      
      if (!this.$qqFetch || !this.$qqFetch.WebSocket) {
        this.wsState = 'network_error';
        this.wsStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      this.disconnectWS(false);
      this._qqSyncPending = null;
      this._qqSyncReadyInstanceId = '';
      var url = qqAccountSyncUrl(this.ensureRelayAckParam(this.wsUrl), this.$qqDbase);
      if (this.wsToken && !/[?&]access_token=/i.test(url)) url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + encodeURIComponent(this.wsToken);
      this.wsManualStop = false;
      this.wsState = this.wsRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.wsAttemptStartedAt = Date.now();
      this.recordQQConnection('foreground_connect', '', 0);
      var generation = ++this.wsGeneration;
      // 桥接层可能先投递 message、后投递 open；建连前封住旧身份。
      this._fgDirectIdentityReady = !!qqAccountSyncConfig(this.$qqDbase)
        || qqIsLegacyRelayUrl(this.wsUrl);
      this._fgPreloginMessages = [];
      try {
        this.ws = new this.$qqFetch.WebSocket(url, [], { verifySSL: true });
        this.wsConnected = false;
        this._wsIdleTicks = 0;
        this._attachWsEvents();
        this.showSettings = false;
        var self = this;
        this.wsConnectTimer = setTimeout(function () {
          self.wsConnectTimer = null;
          if (generation !== self.wsGeneration || self.wsConnected) return;
          self.wsState = 'timeout';
          self.wsStatusMessage = '连接超过 10 秒未完成';
          self.recordQQConnection('foreground_timeout', 'timeout', self.wsAttemptStartedAt);
          self.disconnectWS(false);
          self.scheduleWSReconnect();
        }, 10000);
      } catch (e) {
        this.wsState = 'network_error';
        this.wsStatusMessage = '无法创建连接';
        this.scheduleWSReconnect();
      }
    },

    _attachWsEvents: function () {
      if (!this.ws) return;
      var self = this;
      var socket = this.ws;
      // 旧版 libjsapi_bridge.so 没有 setEventCallback，退回原来的轮询
      if (typeof this.ws.setEventCallback === 'function') {
        this.ws.setEventCallback(function (events) {
          if (self.ws === socket) self._consumeWsEvents(events, socket);
        });
        return;
      }
      this._resetWsLoop(80);
    },

    _consumeWsEvents: function (events, socket) {
      var activeSocket = socket || this.ws;
      if (!activeSocket || this.ws !== activeSocket) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          if (this.ws !== activeSocket) return;
          this.handleWSEvent(events[i]);
        }
        if (this.ws !== activeSocket) return;
        // 沿用轮询时的判定，不依赖 open/close 事件与 readyState 的先后顺序
        var st = activeSocket.getReadyState();
        if (st === 1 && !this.wsConnected) { this.markWSConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; this.handleWSClosed(); }
      } catch (e) {}
    },

    _resetWsLoop: function (pollMs) {
      if (!this.ws) return;
      var nextMs = pollMs || 80;
      if (this.wsTimer && this._wsPollMs === nextMs) return;
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      this._wsPollMs = nextMs;
      var self = this;
      this.wsTimer = setInterval(function () { self.pollWS(); }, nextMs);
    },

    disconnectWS: function (manual, preservePending) {
      this.markPendingOutgoingUncertain('连接已断开，发送结果未确认');
      if (this._fgDirectLoginTimer) clearTimeout(this._fgDirectLoginTimer);
      this._fgDirectLoginTimer = null;
      if (this._fgPreloginTimer) clearTimeout(this._fgPreloginTimer);
      this._fgPreloginTimer = null;
      this._fgDirectLoginEcho = '';
      this._fgRecentEcho = '';
      if (this._fgRecentTimer) clearTimeout(this._fgRecentTimer);
      this._fgRecentTimer = null;
      this._stopFgDirectRecovery();
      this.cancelHistoryPull();
      if (!preservePending) {
        this._fgPreloginMessages = [];
        this._fgDirectStoragePaused = false;
      }
      if (manual !== false) {
        this.wsManualStop = true;
        this.wsState = 'stopped';
        this.wsGeneration++;
      }
      if (this.wsConnectTimer) { clearTimeout(this.wsConnectTimer); this.wsConnectTimer = null; }
      if (this.wsReconnectTimer) { clearTimeout(this.wsReconnectTimer); this.wsReconnectTimer = null; }
      if (this.backgroundMode) {
        this._notifyBgEngine('disconnect', {});
        return;
      }
      
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      this._wsPollMs = 0;
      this._wsIdleTicks = 0;
      if (this.ws) {
        try { this.ws.close(); } catch (e) {}
        try { this.ws.destroy(); } catch (e) {}
        this.ws = null;
      }
      this.wsConnected = false;
    },

    markWSConnected: function () {
      if (this.wsConnectTimer) { clearTimeout(this.wsConnectTimer); this.wsConnectTimer = null; }
      this.wsConnected = true;
      this.wsState = 'connected';
      this.wsStatusMessage = '';
      this.wsRetryIndex = 0;
      this.recordQQConnection('foreground_connected', '', this.wsAttemptStartedAt);
      this.onConnected();
    },

    handleWSClosed: function () {
      this.markPendingOutgoingUncertain('连接已断开，发送结果未确认');
      if (this._fgDirectLoginTimer) clearTimeout(this._fgDirectLoginTimer);
      this._fgDirectLoginTimer = null;
      if (this._fgRecentTimer) clearTimeout(this._fgRecentTimer);
      this._fgRecentTimer = null;
      this._fgRecentEcho = '';
      this._stopFgDirectRecovery();
      this.cancelHistoryPull();
      if (this.wsManualStop) return;
      if (this.wsState !== 'auth_error') this.wsState = 'network_error';
      this.scheduleWSReconnect();
    },

    scheduleWSReconnect: function () {
      if (this.wsManualStop || this.backgroundMode || !this.wsUrl || this.wsReconnectTimer) return;
      var delays = [1000, 2000, 5000, 10000, 30000];
      var delay = delays[Math.min(this.wsRetryIndex, delays.length - 1)];
      this.wsRetryIndex += 1;
      this.wsState = 'reconnecting';
      this.recordQQConnection('foreground_reconnect', this.wsStatusMessage ? 'network_error' : '', 0);
      var generation = this.wsGeneration;
      var self = this;
      this.wsReconnectTimer = setTimeout(function () {
        self.wsReconnectTimer = null;
        if (generation !== self.wsGeneration || self.wsManualStop) return;
        self.connectWS();
      }, delay);
    },

    pollWS: function () {
      if (!this.ws) return;
      var socket = this.ws;
      try {
        var events = socket.poll() || [];
        if (this.ws !== socket) return;
        if (events && events.length > 0) {
          this._wsIdleTicks = 0;
          if (this._wsPollMs !== 80) this._resetWsLoop(80);
          for (var i = 0; i < events.length; i++) {
            if (this.ws !== socket) return;
            this.handleWSEvent(events[i]);
          }
        } else {
          this._wsIdleTicks += 1;
          if (this.wsConnected && this._wsIdleTicks >= 10 && this._wsPollMs !== 180) {
            this._resetWsLoop(180);
          }
        }
        var shouldCheckState = events.length > 0 || !this.wsConnected || (this._wsIdleTicks % 4 === 0);
        if (!shouldCheckState) return;
        if (this.ws !== socket) return;
        var st = socket.getReadyState();
        if (st === 1 && !this.wsConnected) { this.markWSConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; this.handleWSClosed(); }
      } catch (e) {}
    },

    handleWSEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.wsConnected) this.markWSConnected(); return; }
      if (evt.type === 'error') {
        this.wsStatusMessage = 'WebSocket 握手或网络错误';
        this.wsState = 'network_error';
        return;
      }
      if (evt.type === 'close') {
        this.wsConnected = false;
        this.markPendingOutgoingUncertain('连接已断开，发送结果未确认');
        if (Number(evt.code) === 1008 || Number(evt.code) === 4001 || Number(evt.code) === 4003) {
          this.wsState = 'auth_error';
          this.wsStatusMessage = '服务端拒绝令牌';
          this.wsManualStop = true;
          this.recordQQConnection('foreground_closed', 'auth_error', this.wsAttemptStartedAt);
        } else this.handleWSClosed();
        return;
      }
      if (evt.type === 'message' && evt.data) {
        try { this.onData(JSON.parse(evt.data)); } catch (e) {}
      }
    },

    recordQQConnection: function (stage, errorCategory, startedAt) {
      // 连接记录先入内存缓冲，3s 后批量落盘一次。
      // 避免 WebSocket 重连风暴时每个 connect/timeout/reconnect 事件都触发
      // dbase 整表读+写（大 JSON 序列化会抢占 JS 线程、加剧系统负载）。
      if (!this.$qqDbase) return;
      try {
        if (!Array.isArray(this._qqConnPending)) this._qqConnPending = [];
        this._qqConnPending.push({
          stage: String(stage || '').slice(0, 32),
          state: String(this.wsState || 'idle').slice(0, 20),
          error: String(errorCategory || '').slice(0, 20),
          retry: Math.max(0, Number(this.wsRetryIndex) || 0),
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0
        });
        if (this._qqConnPending.length > 160) this._qqConnPending = this._qqConnPending.slice(-160);
        if (!this._qqConnFlushTimer) {
          var self = this;
          this._qqConnFlushTimer = setTimeout(function () {
            self._qqConnFlushTimer = null;
            self.flushQQConnectionRecords();
          }, 3000);
        }
      } catch(e) {}
    },

    flushQQConnectionRecords: function () {
      if (this._qqConnFlushTimer) { clearTimeout(this._qqConnFlushTimer); this._qqConnFlushTimer = null; }
      if (!this.$qqDbase) return;
      var pending = this._qqConnPending;
      if (!pending || pending.length === 0) return;
      this._qqConnPending = [];
      try {
        var records = this.$qqDbase.read('qqbot_connection');
        if (!Array.isArray(records)) records = [];
        this.$qqDbase.write('qqbot_connection', records.concat(pending).slice(-80));
      } catch(e) {
        // 落盘失败时把记录放回缓冲，等下次定时器或页面销毁时重试
        this._qqConnPending = pending.concat(this._qqConnPending || []);
      }
    },

    wsSend: function (obj) {
      if (!this.backgroundMode && this._fgDirectIdentityReady === false
          && obj && obj.action !== 'get_login_info') return false;
      if (this.backgroundMode) {
        return this.wsConnected ? this._notifyBgEngine('ws_send', obj) : false;
      }
      if (this.ws && this.wsConnected) {
        try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) {}
      }
      return false;
    },

    onConnected: function () {
      this.cancelHistoryPull();
      this._stopFgDirectRecovery();
      this._histBackfilled = {};
      this.saveSettings();
      var accountMode = !!qqAccountSyncConfig(this.$qqDbase);
      var directMode = !this.backgroundMode && !accountMode && !qqIsLegacyRelayUrl(this.wsUrl);
      if (directMode && (!this.$qqDbase || typeof this.$qqDbase.flush !== 'function')) {
        this.wsStatusMessage = '存储桥接库不支持同步落盘，断电可能丢失最近消息';
      }
      this._fgDirectIdentityReady = !directMode;
      if (!directMode) this._fgPreloginMessages = [];
      if (this._fgRecentTimer) clearTimeout(this._fgRecentTimer);
      this._fgRecentTimer = null;
      this._fgRecentRetries = 0;
      this._fgRecentEcho = '';
      this._fgDirectLoginEcho = directMode ? 'fg_login_' + this.wsGeneration + '_' + (++this.echoCounter) : '';
      this.wsSend({ action: 'get_login_info', echo: directMode ? this._fgDirectLoginEcho : 'e_login' });
      if (directMode) this._scheduleFgDirectLoginRetry();
      if (!directMode) {
        this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
        this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
      }
      // 主动拉取历史消息（relay 只推游标增量，老历史需客户端 _relay_history 主动拉）
      if (!accountMode && qqIsLegacyRelayUrl(this.wsUrl)) this.wsSend({ action: '_relay_history', params: { limit: 200 }, echo: '_relay_history' });
      // 主动查询 relay 推送规则（黑名单会话列表灰点用）
      if (!accountMode && qqIsLegacyRelayUrl(this.wsUrl)) this.requestRelayPushRule();
      if (accountMode && this._qqSyncReadyInstanceId) this.startAccountMessageSync(this._qqSyncReadyInstanceId);
      if (!directMode && this.currentChat && this.backfillChatHistory(this.currentChat.type, this.currentChat.id, true)) {
        this._histBackfilled[this.currentChat.type + '_' + this.currentChat.id] = true;
      }
      // 连上才进群的场景：补拉当前群的成员角色/头衔（selectChat 时未连接则没拉）
      if (this.currentChat && this.currentChat.type === 'group') this.ensureGroupMembers(this.currentChat.id);
    },

    refreshData: function () {
      if (this.backgroundMode) {
        this._fullSyncFromDB();
        this._notifyBgEngine('refresh', {});
        return;
      }
      if (this.wsConnected) this.onConnected();
      else if (this.wsUrl) this.connectWS();
      else this.showSettings = true;
    },

    onData: function (data) {
      if (!data) return;
      if (this._fgDirectIdentityReady === false
          && (data.post_type === 'notice' || data.post_type === 'request')) {
        if (!this._fgPreloginMessages) this._fgPreloginMessages = [];
        if (this._fgPreloginMessages.length >= 5000) {
          this._fgPreloginMessages.shift();
          this._fgPreloginOverflow = true;
          this.wsStatusMessage = '登录前消息缓冲溢出，稍后扩大历史补拉范围';
        }
        this._fgPreloginMessages.push(data);
        return false;
      }
      if (data.type === 'device_ready' && qqAccountSyncConfig(this.$qqDbase)) {
        this._qqSyncReadyInstanceId = String(data.instance_id || '');
        if (this.wsConnected) this.startAccountMessageSync(this._qqSyncReadyInstanceId);
        return;
      }
      if (data.type === 'message_sync_batch') { this.handleAccountMessageSyncBatch(data); return; }
      if (data.post_type === 'message_batch') { this.handleMessageBatch(data); return; }
      if (data.post_type === 'relay') { this.handleRelayMessage(data); return; }
      if (data.post_type === 'meta_event') {
        if (data.meta_event_type === 'lifecycle' && data.self_id) {
          var directLifecycle = !qqAccountSyncConfig(this.$qqDbase) && !qqIsLegacyRelayUrl(this.wsUrl);
          if (directLifecycle && this._fgDirectIdentityReady && this.selfId
              && String(data.self_id) !== String(this.selfId)) {
            this._fgDirectIdentityReady = false;
            this._fgDirectLoginEcho = 'fg_login_' + this.wsGeneration + '_' + (++this.echoCounter);
            this.wsSend({ action: 'get_login_info', echo: this._fgDirectLoginEcho });
            this._scheduleFgDirectLoginRetry();
          } else if (!directLifecycle && this._fgDirectIdentityReady !== false) {
            this.selfId = String(data.self_id);
            this.saveSettings();
          }
        }
        return;
      }
      if (data.echo) { this.handleEcho(data); return; }
      if (data.post_type === 'message' || data.post_type === 'message_sent') {
        var direct = !this.backgroundMode && this._fgDirectIdentityReady === true
          && !qqAccountSyncConfig(this.$qqDbase) && !qqIsLegacyRelayUrl(this.wsUrl);
        if (direct && this._fgPreloginMessages && this._fgPreloginMessages.length) {
          this._fgPreloginMessages.push(data);
          if (this._fgPreloginMessages.length >= 5000) {
            this._pauseFgDirectForStorage();
            return;
          }
          this._drainFgPreloginMessages();
          return;
        }
        var accepted = false;
        try { accepted = this.handleIncomingMsg(data); }
        catch (e) {
          if (!direct) throw e;
          if (data.message_id !== undefined && data.message_id !== null && this.processedMsgIds) {
            delete this.processedMsgIds[String(data.message_id)];
          }
        }
        if (direct && accepted === false) {
          if (!this._fgPreloginMessages) this._fgPreloginMessages = [];
          this._fgPreloginMessages.push(data);
          if (this._fgPreloginMessages.length >= 5000) {
            this._pauseFgDirectForStorage();
            return;
          }
          this._drainFgPreloginMessages();
        }
        return;
      }
      if (data.post_type === 'notice') { this.handleQQNotice(data); return; }
      if (data.post_type === 'request') { this.handleQQRequest(data); return; }
    },

    _pauseFgDirectForStorage: function () {
      if (this._fgDirectStoragePaused) return;
      this._fgDirectStoragePaused = true;
      this.wsStatusMessage = '本地存储持续失败，已暂停接收并保留待写消息';
      this.disconnectWS(false, true);
      this._drainFgPreloginMessages();
    },

    _switchQQDataOwner: function (id) {
      var db = this.$qqDbase;
      if (!db || typeof db.setOwner !== 'function' || db.owner() === String(id)) return true;
      // 切号之前先将旧账号的延迟写入冲刷完，不能让计时器在新账号分表上执行。
      var pending = this._msgSavePending || {};
      for (var key in pending) {
        if (!Object.prototype.hasOwnProperty.call(pending, key)) continue;
        var entry = pending[key];
        if (!this._saveChatMessagesToDBNow(entry.chatType, entry.chatId, true)) return false;
      }
      if (this._chatListDirty && !this.saveChatListToDB()) return false;
      for (var timerKey in pending) {
        if (!Object.prototype.hasOwnProperty.call(pending, timerKey)) continue;
        clearTimeout(pending[timerKey].timer);
      }
      this._msgSavePending = {};
      if (this._chatListSaveTimer) { clearTimeout(this._chatListSaveTimer); this._chatListSaveTimer = null; }
      if (!db.setOwner(id)) return false;
      this.chatList = [];
      this.messageStore = {};
      this.messages = [];
      this.currentChat = null;
      this.selectedMsg = null;
      this.friendList = [];
      this.groupList = [];
      this.addRequests = [];
      this.processedMsgIds = {};
      this.pendingOutgoingByEcho = {};
      this._histBackfilled = {};
      this._histBackfillKnown = {};
      this._histBackfillResume = {};
      this._histArchiveLoaded = {};
      this._chatListDirty = false;
      this.loadAllChatsFromDB();
      this.loadAddRequestsFromDB();
      this.recoverOutgoingJournal();
      return true;
    },

    _mergeDbSelfMessageWithPending: function (chatType, chatId, local, incoming) {
      if (!Array.isArray(local) || !incoming || !incoming.msgId) return false;
      for (var known = local.length - 1; known >= 0; known--) {
        if (local[known] && String(local[known].msgId || '') === String(incoming.msgId)) return true;
      }
      var i = qqFindUniquePendingOutgoing(local, incoming);
      if (i >= 0) {
        var item = local[i];
        if (!item.localId) return false;
        item.msgId = String(incoming.msgId);
        item.time = incoming.time || item.time;
        item.sendStatus = 'sent';
        delete item.sendError;
        local.splice(i, 1, item);
        if (this.processedMsgIds) this.processedMsgIds[item.msgId] = true;
        this.updateOutgoingJournal(item.localId, 'sent', item.msgId, '');
        if (this._saveChatMessagesToDBNow(chatType, chatId)
            && this.isOutgoingPersisted(chatType, chatId, item.localId)) {
          this.removeOutgoingJournal(item.localId);
        } else this.saveChatMessagesToDB(chatType, chatId);
        return true;
      }
      return false;
    },

    startAccountMessageSync: function (instanceId) {
      var self = this;
      return qqRequestAccountSync(this, this.$qqDbase, instanceId, function (packet) { return self.wsSend(packet); });
    },

    handleAccountMessageSyncBatch: function (packet) {
      var self = this;
      var touched = {};
      var ok = qqHandleAccountSyncBatch(this, this.$qqDbase, packet,
        function (request) { return self.wsSend(request); },
        function (event) {
          var message = event.post_type === 'message_sent'
            ? Object.assign({}, event, { post_type: 'message' }) : event;
          if (message.post_type !== 'message') return true;
          var route = qqResolveOneBotMessageRoute(message, self.selfId);
          if (!route) return false;
          var key = route.chatType + '_' + route.chatId;
          if (!touched[key]) touched[key] = { type: route.chatType, id: route.chatId, ids: [] };
          if (message.message_id !== undefined && message.message_id !== null) touched[key].ids.push(String(message.message_id));
          try { self.handleIncomingMsg(message); return true; } catch (e) { return false; }
        },
        function () {
          for (var key in touched) {
            if (!Object.prototype.hasOwnProperty.call(touched, key)) continue;
            var chat = touched[key];
            if (!self._saveChatMessagesToDBNow(chat.type, chat.id)) return false;
            var saved = null;
            try { saved = self.$qqDbase.read('ob_msg_' + key); } catch (e) { return false; }
            if (!Array.isArray(saved)) return false;
            for (var i = 0; i < chat.ids.length; i++) {
              var found = false;
              for (var j = 0; j < saved.length; j++) {
                if (saved[j] && String(saved[j].msgId) === chat.ids[i]) { found = true; break; }
              }
              if (!found) return false;
            }
          }
          return !self._chatListDirty || self.saveChatListToDB();
        });
      if (!ok) {
        this.histPullStatus = '账号消息补拉未完成，正在重试';
        if (!this._qqSyncRetryTimer) {
          var retrySelf = this;
          this._qqSyncRetryTimer = setTimeout(function () {
            retrySelf._qqSyncRetryTimer = null;
            if (retrySelf.wsConnected && !retrySelf._qqSyncPending && retrySelf._qqSyncReadyInstanceId) {
              retrySelf.startAccountMessageSync(retrySelf._qqSyncReadyInstanceId);
            }
          }, 3000);
        }
      } else if (this._qqSyncRetryTimer) {
        clearTimeout(this._qqSyncRetryTimer);
        this._qqSyncRetryTimer = null;
      }
      return ok;
    },

    // ===== notice 事件 → 会话内灰色提示条（与 qqBgMixin 共用分发主体） =====
    handleQQNotice: function (data) { qqDispatchNotice(this, data); },

    // ---- 回执确认协议（对齐 chaty.cpp message_batch + msg_ack）----
    // 服务端发 message_batch（batch_id + messages[]）；消息落盘确认后才回执。
    handleMessageBatch: function (data) {
      if (this._fgDirectIdentityReady === false) {
        if (!this._fgPreloginMessages) this._fgPreloginMessages = [];
        if (this._fgPreloginMessages.length >= 5000) {
          this._fgPreloginMessages.shift();
          this._fgPreloginOverflow = true;
          this.wsStatusMessage = '登录前消息缓冲溢出，稍后扩大历史补拉范围';
        }
        this._fgPreloginMessages.push(data);
        return false;
      }
      var batchId = data.batch_id;
      var messages = data.messages;
      if (!Array.isArray(messages)) return false;
      var affected = {};
      var handled = true;
      for (var i = 0; i < messages.length; i++) {
        var event = messages[i];
        if (event && (event.post_type === 'message' || event.post_type === 'message_sent')) {
          var isGroup = event.message_type === 'group';
          var senderIsSelf = String(event.user_id || '') === String(this.selfId || '');
          var chatId = isGroup ? event.group_id
            : (senderIsSelf && event.target_id !== undefined && event.target_id !== null ? event.target_id : event.user_id);
          if (chatId === undefined || chatId === null || chatId === '') handled = false;
          else {
            var key = (isGroup ? 'group_' : 'private_') + String(chatId);
            if (!affected[key]) affected[key] = { type: isGroup ? 'group' : 'private', id: String(chatId), ids: [] };
            if (event.message_id !== undefined && event.message_id !== null) affected[key].ids.push(String(event.message_id));
          }
        }
        try { this.onData(event); } catch (e) { handled = false; }
      }
      for (var chatKey in affected) {
        if (!Object.prototype.hasOwnProperty.call(affected, chatKey)) continue;
        var item = affected[chatKey];
        if (!this._saveChatMessagesToDBNow(item.type, item.id)) { handled = false; continue; }
        try {
          var saved = this.$qqDbase.read('ob_msg_' + chatKey);
          if (!Array.isArray(saved)) { handled = false; continue; }
          var ids = {};
          for (var si = 0; si < saved.length; si++) {
            if (saved[si] && saved[si].msgId !== undefined && saved[si].msgId !== null) ids[String(saved[si].msgId)] = true;
          }
          for (var bi = 0; bi < item.ids.length; bi++) if (!ids[item.ids[bi]]) handled = false;
        } catch (e) { handled = false; }
      }
      if (this._chatListDirty && !this.saveChatListToDB()) handled = false;
      if (handled) {
        return this.wsSend({ action: 'msg_ack', params: { batch_id: String(batchId), count: messages.length } }) === true;
      }
      return false;
    },

    // ---------- relay 推送规则（黑名单/不推送会话） ----------

    relayChatKey: function (chatType, chatId) {
      return (chatType === 'group' ? 'g' : 'p') + String(chatId);
    },

    isRelayPushOff: function (chatType, chatId) {
      if (String(this.relayPushMode) !== 'blacklist') return false;
      return this.relayPushList.indexOf(this.relayChatKey(chatType, chatId)) >= 0;
    },

    saveRelayPushRule: function () {
      if (!this.$qqDbase) return;
      try {
        this.$qqDbase.write('ob_relay_push_rule', {
          mode: this.relayPushMode,
          list: this.relayPushList.slice()
        });
      } catch (e) {}
    },

    loadRelayPushRule: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_relay_push_rule');
        if (saved && saved.mode) {
          this.relayPushMode = String(saved.mode);
          this.relayPushList = Array.isArray(saved.list) ? saved.list.map(String) : [];
        }
      } catch (e) {}
    },

    requestRelayPushRule: function () {
      // 仅 relay 服务认识 _relay_push；直连 OneBot 实现时发了会被忽略，无害
      this.wsSend({ action: '_relay_push', op: 'list', echo: '_relay_push_list' });
    },

    sendRelayPushOp: function (op, chatType, chatId) {
      this.wsSend({
        action: '_relay_push',
        op: op,
        chat_type: chatType,
        chat_id: String(chatId),
        echo: '_relay_push_op_' + Date.now()
      });
    },

    toggleRelayPushForChat: function (chatType, chatId) {
      if (!this.wsConnected) {
        if (this.toast) this.toast('未连接服务器，无法修改推送设置');
        return;
      }
      var turningOff = !this.isRelayPushOff(chatType, chatId);
      this.sendRelayPushOp(turningOff ? 'off' : 'on', chatType, chatId);
      if (this.toast) this.toast(turningOff ? '已发送：停止推送该会话' : '已发送：恢复推送该会话');
    },

    handleRelayPushRule: function (data) {
      var d = data && data.data ? data.data : null;
      if (!d) return;
      if (d.mode) this.relayPushMode = String(d.mode);
      if (Array.isArray(d.push_list)) {
        this.relayPushList = d.push_list.map(function (x) { return String(x); });
      } else if (typeof d.push_list === 'string') {
        this.relayPushList = d.push_list.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      }
      // 名单会话末条摘要：被关推送的会话没有新消息推进列表，本地清空后
      // 条目（灰点+末条预览）只能靠这里补回
      if (Array.isArray(d.chats) && d.chats.length) {
        for (var ci = 0; ci < d.chats.length; ci++) {
          try { this.upsertRuleChatEntry(d.chats[ci]); } catch (e) {}
        }
        try { this.saveChatListToDB(); } catch (e) {}
      }
      this.saveRelayPushRule();
    },

    upsertRuleChatEntry: function (c) {
      if (!c || !c.chat_type || !c.chat_id) return;
      var type = c.chat_type === 'group' ? 'group' : 'private';
      var id = String(c.chat_id);
      var opts = {
        lastMsg: c.text_preview || '',
        lastTime: Number(c.timestamp) || 0
      };
      var name = this.lookupChatName(type, id);
      if (name) opts.name = name;
      this.updateChatEntry(type, id, opts);
    },

    lookupChatName: function (type, id) {
      try {
        var lists = type === 'group' ? this.groupList : this.friendList;
        if (lists && lists.length) {
          for (var i = 0; i < lists.length; i++) {
            var it = lists[i] || {};
            if (type === 'group') {
              if (String(it.group_id) === String(id)) return it.group_name || null;
            } else if (String(it.user_id) === String(id)) {
              return it.remark || it.nickname || null;
            }
          }
        }
      } catch (e) {}
      return null;
    },

    handleRelayMessage: function (data) {
      var relayType = data.relay_type;
      if (relayType === 'login_info' && data.data) {
        this.selfId = String(data.data.user_id || '');
        this.selfNick = data.data.nickname || this.selfId;
        this.saveSettings();
        return;
      }
      // _relay_history 主动拉取的整包回执（relay 只推游标增量，老历史需客户端主动拉）
      if (relayType === 'history' && Array.isArray(data.data)) {
        for (var hi = 0; hi < data.data.length; hi++) {
          try { this.handleHistoryMessage(data.data[hi]); } catch (e) {}
        }
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var hkey = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[hkey]) {
            this.messages = this.messageStore[hkey];
            var selfH = this;
            setTimeout(function () { selfH.scrollToBottom(true); }, 100);
          }
        }
        return;
      }
      if (relayType === 'push_rule' && data.retcode === 0) {
        this.handleRelayPushRule(data);
        return;
      }
      if (relayType === 'history_summary') { this.loadingHistory = true; return; }
      if (relayType === 'history_message' && data.data) { this.handleHistoryMessage(data.data); return; }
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
      try {
        var chatType = msgData.chat_type;
        var chatId = String(msgData.chat_id);
        var senderId = String(msgData.sender_id);
        var senderName = msgData.sender_name || senderId;
        var time = msgData.time;
        var rawMsg = msgData.message;
        var textPreview = this.extractText(rawMsg);
        var parts = this.parseMessageParts(rawMsg, msgData);
        var isSelf = senderId === String(this.selfId);

        var msgObj = {
          schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
          msgId: msgData.message_id !== undefined && msgData.message_id !== null ? String(msgData.message_id) : null,
          senderName: senderName, senderId: senderId,
          text: textPreview, parts: parts, time: time, isSelf: isSelf,
          rawMessage: rawMsg, rawPacket: msgData,
          fingerprint: oneBotMessageFingerprint(rawMsg)
        };

        var msgArray = this.getMessagesArray(chatType, chatId);
        if (qqApplyEarlierRecall(msgArray, msgObj, this.$qqDbase, this.selfId, chatType, chatId)) textPreview = msgObj.text;
        if (!qqIsDuplicateHistoryMessage(msgArray, msgObj)) {
          msgArray.push(msgObj);
          var n = msgArray.length;
          if (n > 1 && msgArray[n - 2].time > time) {
            msgArray.sort(function(a, b) { return a.time - b.time; });
          }
          this.saveChatMessagesToDB(chatType, chatId);
          var chatName = chatType === 'group' ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
          this.touchChatSilent(chatType, chatId, chatName, textPreview, time, isSelf);
          if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) this.messages = msgArray;
          return msgObj;
        }

        if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
        }
        return msgObj;
      } catch (e) {}
    },

    touchChatSilent: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        // 历史回放/发送回执不是实时通知，不能把旧记录逐条算成未读。
        incrementUnread: false,
        moveToTop: false
      });
      this.scheduleChatListSave();
    },

    // ===== 客户端主动拉取 / 对比 / 补充聊天记录 =====
    // 对比 = 逐条走 handleHistoryMessage 的指纹去重合并；补充 = 去重后新增的条数。
    // mode: 'backfill' 从最新开始补齐（堵 relay/NapCat 断连窗口丢的消息）
    //       'older'   按游标向前翻页（本地记录翻完后继续看更早的）
    _stopFgDirectRecovery: function () {
      if (this._fgDirectRecoveryTimer) clearTimeout(this._fgDirectRecoveryTimer);
      this._fgDirectRecoveryTimer = null;
      this._fgDirectRecovery = null;
    },

    _scheduleFgDirectLoginRetry: function () {
      if (this._fgDirectLoginTimer || this._fgDirectIdentityReady) return;
      var generation = this.wsGeneration;
      var self = this;
      this._fgDirectLoginTimer = setTimeout(function () {
        self._fgDirectLoginTimer = null;
        if (!self.wsConnected || self.backgroundMode || self._fgDirectIdentityReady
            || self.wsGeneration !== generation) return;
        self.wsSend({ action: 'get_login_info', echo: self._fgDirectLoginEcho });
        self._scheduleFgDirectLoginRetry();
      }, 5000);
    },

    _drainFgPreloginMessages: function () {
      if ((!this.wsConnected && !this._fgDirectStoragePaused) || !this._fgDirectIdentityReady) return false;
      var pending = this._fgPreloginMessages || [];
      this._fgPreloginMessages = [];
      for (var i = 0; i < pending.length; i++) {
        try {
          if (pending[i].post_type === 'notice') this.handleQQNotice(pending[i]);
          else if (pending[i].post_type === 'request') this.handleQQRequest(pending[i]);
          else if (pending[i].post_type === 'message_batch') {
            if (this.handleMessageBatch(pending[i]) !== true) throw new Error('prelogin batch not durable');
          }
          else if (this.handleIncomingMsg(pending[i]) === false) throw new Error('direct message not durable');
        }
        catch (e) {
          if (pending[i] && (pending[i].post_type === 'message' || pending[i].post_type === 'message_sent')
              && pending[i].message_id !== undefined && pending[i].message_id !== null
              && this.processedMsgIds) delete this.processedMsgIds[String(pending[i].message_id)];
          // 保留失败项以及其后的原始顺序；后续消息不能越过尚未落盘的批次。
          this._fgPreloginMessages = pending.slice(i).concat(this._fgPreloginMessages);
          break;
        }
      }
      if (!this._fgPreloginMessages.length) {
        if (this._fgPreloginTimer) clearTimeout(this._fgPreloginTimer);
        this._fgPreloginTimer = null;
        if (this._fgDirectStoragePaused) {
          this._fgDirectStoragePaused = false;
          this.wsStatusMessage = '本地存储已恢复，正在重连并补拉消息';
          this.scheduleWSReconnect();
        }
        return true;
      }
      this.histPullStatus = '预登录消息处理失败，正在重试';
      if (!this._fgPreloginTimer) {
        var self = this;
        this._fgPreloginTimer = setTimeout(function () {
          self._fgPreloginTimer = null;
          self._drainFgPreloginMessages();
        }, 3000);
      }
      return false;
    },

    _scheduleFgDirectRecovery: function (delay) {
      if (!this._fgDirectRecovery || this._fgDirectRecoveryTimer) return;
      var self = this;
      this._fgDirectRecoveryTimer = setTimeout(function () {
        self._fgDirectRecoveryTimer = null;
        self._pumpFgDirectRecovery();
      }, delay || 0);
    },

    _startFgDirectRecovery: function () {
      this._stopFgDirectRecovery();
      var chats = [];
      var seen = {};
      var current = this.currentChat;
      var all = current ? [current].concat(this.chatList || []) : (this.chatList || []);
      for (var i = 0; i < all.length; i++) {
        var chat = all[i];
        if (!chat || (chat.type !== 'private' && chat.type !== 'group') || !/^\d+$/.test(String(chat.id || ''))) continue;
        var key = chat.type + '_' + String(chat.id);
        if (seen[key]) continue;
        seen[key] = true;
        chats.push({ type: chat.type, id: String(chat.id), key: key });
      }
      this._fgDirectRecovery = { generation: this.wsGeneration, selfId: String(this.selfId), pending: chats,
        active: '', attempts: {}, knownSnapshots: {} };
      this._scheduleFgDirectRecovery(0);
    },

    _pumpFgDirectRecovery: function () {
      var recovery = this._fgDirectRecovery;
      if (!recovery || !this.wsConnected || this.backgroundMode || recovery.generation !== this.wsGeneration
          || recovery.selfId !== String(this.selfId)) return;
      if (recovery.active) return;
      if (this.historyPulling) { this._scheduleFgDirectRecovery(250); return; }
      var waiting = recovery.pending.length;
      var nextAt = 0;
      while (waiting-- > 0 && recovery.pending.length) {
        var chat = recovery.pending.shift();
        if (this._histBackfilled[chat.key]) continue;
        if (chat.retryAt && chat.retryAt > Date.now()) {
          recovery.pending.push(chat);
          if (!nextAt || chat.retryAt < nextAt) nextAt = chat.retryAt;
          continue;
        }
        recovery.active = chat.key;
        if (this.backfillChatHistory(chat.type, chat.id, true)) {
          if (recovery.knownSnapshots[chat.key]) {
            this._histBackfillKnown[chat.key] = recovery.knownSnapshots[chat.key];
          } else {
            recovery.knownSnapshots[chat.key] = this._histBackfillKnown[chat.key];
          }
          this._histBackfilled[chat.key] = true;
          return;
        }
        recovery.active = '';
      }
      if (recovery.pending.length) {
        this._scheduleFgDirectRecovery(Math.max(100, nextAt - Date.now()));
        return;
      }
      this._stopFgDirectRecovery();
    },

    _finishFgDirectRecoveryChat: function (key, failed) {
      var recovery = this._fgDirectRecovery;
      if (!recovery || recovery.active !== key) return;
      recovery.active = '';
      if (failed) {
        var attempts = (recovery.attempts[key] || 0) + 1;
        recovery.attempts[key] = attempts;
        if (this.wsConnected) {
          var split = key.indexOf('_');
          recovery.pending.push({ type: key.slice(0, split), id: key.slice(split + 1), key: key,
            retryAt: Date.now() + Math.min(300000, 2000 * Math.pow(2, Math.min(attempts - 1, 18))) });
        }
      } else {
        delete recovery.attempts[key];
        delete recovery.knownSnapshots[key];
      }
      this._scheduleFgDirectRecovery(100);
    },

    _requestFgRecentContacts: function () {
      if (!this.wsConnected || this.backgroundMode || !this._fgDirectIdentityReady) return;
      this._fgRecentEcho = 'fg_recent_' + this.wsGeneration + '_' + (++this.echoCounter);
      var echo = this._fgRecentEcho;
      var recentCount = this._fgPreloginOverflow ? 5000 : 100;
      this._fgRecentRequestedCount = recentCount;
      if (!this.wsSend({ action: 'get_recent_contact', params: { count: recentCount }, echo: echo })) {
        this._retryFgRecentContacts();
        return;
      }
      var self = this;
      this._fgRecentTimer = setTimeout(function () {
        if (self._fgRecentEcho !== echo) return;
        self._fgRecentTimer = null;
        self._retryFgRecentContacts();
      }, 12000);
    },

    _retryFgRecentContacts: function () {
      if (this._fgRecentTimer) clearTimeout(this._fgRecentTimer);
      this._fgRecentTimer = null;
      this._fgRecentEcho = '';
      if (!this.wsConnected || this.backgroundMode || !this._fgDirectIdentityReady) return;
      this._fgRecentRetries = (this._fgRecentRetries || 0) + 1;
      var delay = Math.min(300000, 2000 * Math.pow(2, Math.min(this._fgRecentRetries - 1, 18)));
      var self = this;
      this._fgRecentTimer = setTimeout(function () {
        self._fgRecentTimer = null;
        self._requestFgRecentContacts();
      }, delay);
    },

    _handleFgDirectRecentContacts: function (packet) {
      if (!this._fgRecentEcho || String(packet.echo || '') !== this._fgRecentEcho) return;
      if (this._fgRecentTimer) clearTimeout(this._fgRecentTimer);
      this._fgRecentTimer = null;
      this._fgRecentEcho = '';
      if (!this.wsConnected || this.backgroundMode || !this._fgDirectIdentityReady
          || !isOneBotSuccess(packet) || !Array.isArray(packet.data)) {
        this._retryFgRecentContacts();
        return;
      }
      this._fgRecentRetries = 0;
      if (this._fgPreloginOverflow) {
        this.histPullStatus = packet.data.length >= this._fgRecentRequestedCount
          ? '登录前消息曾溢出，最近会话列表已达到上限，完整性未确认'
          : '登录前消息曾溢出，已扩大补拉范围，请核对历史完整性';
      }
      var recovery = this._fgDirectRecovery;
      if (!recovery) {
        recovery = { generation: this.wsGeneration, selfId: String(this.selfId), pending: [],
          active: '', attempts: {}, knownSnapshots: {} };
        this._fgDirectRecovery = recovery;
      }
      if (recovery.generation !== this.wsGeneration || recovery.selfId !== String(this.selfId)) return;
      var seen = {};
      var all = this.chatList || [];
      for (var ci = 0; ci < all.length; ci++) {
        if (all[ci]) seen[all[ci].type + '_' + String(all[ci].id)] = true;
      }
      if (recovery.active) seen[recovery.active] = true;
      for (var qi = 0; qi < recovery.pending.length; qi++) seen[recovery.pending[qi].key] = true;
      for (var i = 0; i < packet.data.length; i++) {
        var recent = packet.data[i];
        if (!recent) continue;
        var type = Number(recent.chatType) === 2 ? 'group' : (Number(recent.chatType) === 1 ? 'private' : '');
        var id = String(recent.peerUin || '');
        var key = type + '_' + id;
        if (!type || !/^\d+$/.test(id) || id === String(this.selfId) || seen[key] || this._histBackfilled[key]) continue;
        seen[key] = true;
        recovery.pending.push({ type: type, id: id, key: key });
      }
      this._scheduleFgDirectRecovery(0);
    },

    pullChatHistory: function (chatType, chatId, opts) {
      if (!this.wsConnected) {
        if (this.toast) this.toast('当前未连接');
        return false;
      }
      if (this.historyPulling) return false;
      var o = opts || {};
      var key = chatType + '_' + chatId;
      var isGroup = chatType === 'group';
      var cursor = o.cursor !== undefined ? String(o.cursor)
        : (this._histSeqCursor && this._histSeqCursor[key] !== undefined ? String(this._histSeqCursor[key]) : '0');
      var params = {
        count: o.count || 50,
        message_seq: o.fromLatest ? '0' : cursor,
        reverse_order: false,
        disable_get_url: false,
        parse_mult_msg: false,
        quick_reply: false,
        reverseOrder: false
      };
      if (isGroup) params.group_id = String(chatId);
      else params.user_id = String(chatId);
      this.historyPulling = true;
      if (!o.silent) this.histPullStatus = '正在向服务器拉取…';
      var gen = ++this._histPull.gen;
      var echo = 'histpull_' + gen + '_' + (++this.echoCounter);
      this._histPull.echo = echo;
      this._histPull.target = { chatType: chatType, chatId: String(chatId), mode: o.mode || 'older',
        silent: !!o.silent, requestCursor: params.message_seq, count: params.count, page: o.page || 1 };
      if (!this.wsSend({ action: isGroup ? 'get_group_msg_history' : 'get_friend_msg_history', params: params, echo: echo })) {
        this._histPull.echo = '';
        this._histPull.target = null;
        this.historyPulling = false;
        if (o.mode === 'backfill') {
          delete this._histBackfilled[key];
          delete this._histBackfillKnown[key];
          this._finishFgDirectRecoveryChat(key, true);
        }
        if (this.toast) this.toast('历史消息请求发送失败');
        return false;
      }
      var self = this;
      if (this._histPull.timer) clearTimeout(this._histPull.timer);
      this._histPull.timer = setTimeout(function () {
        if (self._histPull.gen !== gen || self._histPull.echo !== echo) return;
        self._histPull.timer = null;
        self._histPull.echo = '';
        self._histPull.target = null;
        self.historyPulling = false;
        if (o.mode === 'backfill') {
          delete self._histBackfilled[key];
          delete self._histBackfillKnown[key];
          self._finishFgDirectRecoveryChat(key, true);
        }
        if (!o.silent) self.histPullStatus = '拉取超时：服务器 12 秒没回包';
        if (self.toast) self.toast('拉取聊天记录超时');
      }, 12000);
      return true;
    },

    backfillChatHistory: function (chatType, chatId, silent) {
      var key = chatType + '_' + chatId;
      var checkpoint = null;
      if (this.$qqDbase && this.dbInitialized) {
        try { checkpoint = this.$qqDbase.read('ob_hist_backfill_' + key); } catch (e) {}
      }
      if (checkpoint && /^\d+$/.test(String(checkpoint.cursor || '')) && checkpoint.cursor !== '0'
          && checkpoint.known && typeof checkpoint.known === 'object') {
        this._histBackfillResume[key] = checkpoint;
      } else delete this._histBackfillResume[key];
      var known = {};
      var current = this.getMessagesArray(chatType, chatId);
      for (var i = 0; i < current.length; i++) {
        var existing = current[i];
        if (!existing) continue;
        if (existing.msgId) known['id:' + String(existing.msgId)] = true;
        known['content:' + String(existing.time || 0) + '|' + String(existing.senderId || '') + '|'
          + (existing.fingerprint || oneBotMessageFingerprint(existing.rawMessage !== undefined ? existing.rawMessage : existing.parts))] = true;
      }
      this._histBackfillKnown[key] = known;
      return this.pullChatHistory(chatType, chatId, { fromLatest: true, count: 30, mode: 'backfill', silent: silent });
    },

    _saveBackfillCheckpoint: function (key, cursor, known) {
      if (!this.$qqDbase || !this.dbInitialized) return false;
      try {
        var value = { cursor: String(cursor), known: known || {} };
        this.$qqDbase.write('ob_hist_backfill_' + key, value);
        var saved = this.$qqDbase.read('ob_hist_backfill_' + key);
        return !!(saved && String(saved.cursor) === value.cursor && saved.known);
      } catch (e) { return false; }
    },

    _clearBackfillCheckpoint: function (key) {
      delete this._histBackfillResume[key];
      if (this.$qqDbase && this.dbInitialized) {
        try { this.$qqDbase.write('ob_hist_backfill_' + key, null); } catch (e) {}
      }
    },

    pullOlderHistory: function () {
      if (!this.currentChat || this.historyPulling) return;
      var key = this.currentChat.type + '_' + this.currentChat.id;
      if (this._loadArchivedHistoryPage(this.currentChat.type, this.currentChat.id) > 0) return;
      // 空页只代表这次查询没拿到更早消息，允许用户稍后重试。
      this._histExhausted[key] = false;
      this.historyNoMore = false;
      this.pullChatHistory(this.currentChat.type, this.currentChat.id, { count: 50, mode: 'older' });
    },

    cancelHistoryPull: function () {
      var target = this._histPull.target;
      if (target && target.mode === 'backfill') {
        delete this._histBackfilled[target.chatType + '_' + target.chatId];
        delete this._histBackfillKnown[target.chatType + '_' + target.chatId];
        this._finishFgDirectRecoveryChat(target.chatType + '_' + target.chatId);
      }
      this._histPull.gen += 1;
      if (this._histPull.timer) { clearTimeout(this._histPull.timer); this._histPull.timer = null; }
      this._histPull.echo = '';
      this._histPull.target = null;
      this.historyPulling = false;
      this._groupMembersGen += 1;
      if (this._groupMembersTimer) { clearTimeout(this._groupMembersTimer); this._groupMembersTimer = null; }
      this._pendingGroupMembersEcho = '';
      this.groupMembersLoading = false;
      if (this._memberOpTimer) { clearTimeout(this._memberOpTimer); this._memberOpTimer = null; }
      this.memberOpBusy = false;
      this._memberOpEcho = '';
      if (this._addReqOpTimer) { clearTimeout(this._addReqOpTimer); this._addReqOpTimer = null; }
      this.addReqOpBusy = false;
      this._addReqOpEcho = '';
    },

    handleHistoryPullResult: function (packet) {
      if (!packet) return;
      if (!this._histPull.echo || String(packet.echo || '') !== String(this._histPull.echo)) return;
      if (this._histPull.timer) { clearTimeout(this._histPull.timer); this._histPull.timer = null; }
      this._histPull.echo = '';
      this.historyPulling = false;
      var target = this._histPull.target;
      this._histPull.target = null;
      if (!isOneBotSuccess(packet) || !packet.data || !Array.isArray(packet.data.messages)) {
        if (target && target.mode === 'backfill') {
          delete this._histBackfilled[target.chatType + '_' + target.chatId];
          delete this._histBackfillKnown[target.chatType + '_' + target.chatId];
          this._finishFgDirectRecoveryChat(target.chatType + '_' + target.chatId, true);
        }
        if (target && !target.silent) {
          this.histPullStatus = '拉取失败：' + this._histChatName(target.chatType, target.chatId) + '（服务器返回异常，retcode ' + (packet && packet.retcode !== undefined ? packet.retcode : '?') + '）';
        }
        if (this.toast) this.toast('拉取聊天记录失败');
        return;
      }
      var key = target ? (target.chatType + '_' + target.chatId) : '';
      var prevCursor = key && this._histSeqCursor[key] !== undefined ? String(this._histSeqCursor[key]) : '0';
      var items = qqNormalizeNapCatHistory(packet.data.messages, this.selfId);
      if (target && target.mode === 'backfill') {
        var invalidPage = items.length !== packet.data.messages.length;
        for (var vi = 0; !invalidPage && vi < items.length; vi++) {
          if (items[vi].chatType !== target.chatType || String(items[vi].chatId) !== target.chatId) invalidPage = true;
        }
        if (invalidPage) {
          delete this._histBackfilled[key];
          delete this._histBackfillKnown[key];
          this.histPullStatus = '补漏未完成：历史回包格式或会话不匹配';
          this._finishFgDirectRecoveryChat(key, true);
          return;
        }
      }
      var added = 0;
      var minSeq = '0';
      var archiveMessages = [];
      var oldestKnownSeq = '0';
      var oldestNewSeq = '0';
      var targetItems = 0;
      var handlerFailed = false;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!target || it.chatType !== target.chatType || String(it.chatId) !== target.chatId) continue;
        targetItems++;
        if (target.mode === 'backfill' && this._histBackfillKnown[key]) {
          var known = this._histBackfillKnown[key];
          var knownId = it.packet.message_id !== undefined && it.packet.message_id !== null
            && known['id:' + String(it.packet.message_id)];
          var knownContent = known['content:' + String(it.packet.time || 0) + '|' + String(it.packet.sender_id || '')
            + '|' + oneBotMessageFingerprint(it.packet.message)];
          if (qqCompareHistorySeq(it.seq, '0') > 0) {
            if (knownId || knownContent) {
              if (oldestKnownSeq === '0' || qqCompareHistorySeq(it.seq, oldestKnownSeq) < 0) oldestKnownSeq = it.seq;
            } else if (oldestNewSeq === '0' || qqCompareHistorySeq(it.seq, oldestNewSeq) < 0) {
              oldestNewSeq = it.seq;
            }
          }
        }
        var arr = this.getMessagesArray(it.chatType, it.chatId);
        var before = arr.length;
        var inserted = this.handleHistoryMessage(it.packet);
        if (!inserted) handlerFailed = true;
        if (arr.length > before) {
          added++;
        }
        if (inserted) archiveMessages.push(inserted);
        if (qqCompareHistorySeq(it.seq, '0') > 0 && (minSeq === '0' || qqCompareHistorySeq(it.seq, minSeq) < 0)) minSeq = it.seq;
      }
      var archiveFailed = handlerFailed;
      if (archiveMessages.length) {
        if (!this._archiveHistoryPage(target.chatType, target.chatId, minSeq, archiveMessages)) archiveFailed = true;
      }
      if (added > 0) {
        var listSaved = this.saveChatListToDB();
        if (listSaved) {
          var storedChats = null;
          try { storedChats = this.$qqDbase.read('ob_chat_list'); } catch (e) {}
          var foundStoredChat = false;
          if (Array.isArray(storedChats)) {
            for (var sci = 0; sci < storedChats.length; sci++) {
              if (storedChats[sci] && storedChats[sci].type === target.chatType
                  && String(storedChats[sci].id) === target.chatId) { foundStoredChat = true; break; }
            }
          }
          listSaved = foundStoredChat;
        }
        if (!listSaved) archiveFailed = true;
      }
      // 只有整页持久化成功，才允许推进游标；失败后同页重试也会重新归档重复项。
      if (target.mode === 'older' && key && minSeq !== '0' && !archiveFailed
          && (prevCursor === '0' || qqCompareHistorySeq(minSeq, prevCursor) < 0)) {
        this._histSeqCursor[key] = minSeq;
      }
      if (target.mode === 'backfill') {
        var advancing = target.requestCursor === '0' || qqCompareHistorySeq(minSeq, target.requestCursor) < 0;
        // NapCat 可以返回短页；只有在已知消息位于本页最旧端时才算补到边界。
        var overlapped = oldestKnownSeq !== '0' && (oldestNewSeq === '0'
          || qqCompareHistorySeq(oldestKnownSeq, oldestNewSeq) <= 0);
        if (!archiveFailed && !overlapped && targetItems > 0 && minSeq !== '0' && advancing
            && target.page < 100) {
          var selfNext = this;
          setTimeout(function () {
            if (selfNext.wsConnected && selfNext._histBackfilled[key]
                && ((selfNext._fgDirectRecovery && selfNext._fgDirectRecovery.active === key)
                  || (selfNext.currentChat && selfNext.currentChat.type === target.chatType
                    && String(selfNext.currentChat.id) === target.chatId))) {
              if (!selfNext.pullChatHistory(target.chatType, target.chatId, {
                mode: 'backfill', cursor: minSeq, count: target.count, page: target.page + 1, silent: target.silent
              })) {
                delete selfNext._histBackfilled[key];
                delete selfNext._histBackfillKnown[key];
                selfNext._finishFgDirectRecoveryChat(key, true);
              }
            } else {
              delete selfNext._histBackfilled[key];
              delete selfNext._histBackfillKnown[key];
              selfNext._finishFgDirectRecoveryChat(key, true);
            }
          }, 100);
        } else {
          var pendingResume = !archiveFailed && (overlapped || targetItems === 0) && this._histBackfillResume[key];
          if (pendingResume) {
            var resume = this._histBackfillResume[key];
            delete this._histBackfillResume[key];
            this._histBackfillKnown[key] = resume.known;
            var selfResume = this;
            setTimeout(function () {
              if (!selfResume.wsConnected || !selfResume._histBackfilled[key]
                  || !((selfResume._fgDirectRecovery && selfResume._fgDirectRecovery.active === key)
                    || (selfResume.currentChat && selfResume.currentChat.type === target.chatType
                      && String(selfResume.currentChat.id) === target.chatId))
                  || !selfResume.pullChatHistory(target.chatType, target.chatId, {
                    mode: 'backfill', cursor: resume.cursor, count: target.count, page: 1, silent: target.silent
                  })) {
                delete selfResume._histBackfilled[key];
                delete selfResume._histBackfillKnown[key];
                selfResume._finishFgDirectRecoveryChat(key, true);
              }
            }, 100);
          } else if (archiveFailed || (targetItems > 0 && !overlapped
              && (minSeq === '0' || !advancing || target.page >= 100))) {
            delete this._histBackfilled[key];
            if (target.page >= 100 && advancing && !archiveFailed) {
              this._saveBackfillCheckpoint(key, minSeq, this._histBackfillKnown[key]);
            }
            delete this._histBackfillKnown[key];
            this.histPullStatus = '补漏未完成：' + (archiveFailed ? '本地归档失败' : '服务器分页停滞或达到安全上限');
            if (this.toast) this.toast(this.histPullStatus);
            this._finishFgDirectRecoveryChat(key, true);
          } else {
            delete this._histBackfillKnown[key];
            this._clearBackfillCheckpoint(key);
            this._finishFgDirectRecoveryChat(key);
          }
        }
      }
      var exhausted = target && target.mode === 'older' && items.length === 0;
      var stalled = target && target.mode === 'older' && items.length > 0
        && (minSeq === '0' || (prevCursor !== '0' && qqCompareHistorySeq(minSeq, prevCursor) >= 0));
      if (key && exhausted) this._histExhausted[key] = true;
      var viewing = !!(this.currentChat && key && this.currentChat.type + '_' + this.currentChat.id === key);
      if (viewing) {
        this.historyNoMore = !!this._histExhausted[key];
        if (target && target.mode === 'older' && added > 0) this.displayCount += 50;
        if (target && target.mode === 'backfill' && added > 0) {
          var self = this;
          this._dbgScroll('BF +' + added);
          setTimeout(function () { self.scrollToBottom(); }, 60);
        }
      }
      if (this.toast && !target.silent) {
        if (exhausted && added === 0) this.toast('已到最早记录');
        else if (stalled) this.toast('服务端未返回更早消息，请稍后重试');
        else if (archiveFailed) this.toast('消息已显示，但本地归档失败');
        else if (added > 0) this.toast(target.mode === 'backfill' ? ('已补充 ' + added + ' 条缺失消息') : ('已同步 ' + added + ' 条更早消息'));
        else this.toast('记录完整，无缺失');
      }
      // 手动指定会话拉取：结果写进状态行（toast 不可靠），并自动切过去看
      if (target && !target.silent) {
        var hname = this._histChatName(target.chatType, target.chatId);
        this.histPullStatus = hname + '：拉取 ' + items.length + ' 条' + (stalled ? '，游标未前移' : (added > 0 ? ('，新增 ' + added + ' 条') : '，本地已齐')) + (archiveFailed ? '，本地归档失败' : '');
        if (!viewing && target.mode === 'backfill' && added > 0) {
          var picked = null;
          for (var pi = 0; pi < this.chatList.length; pi++) {
            if (String(this.chatList[pi].id) === String(target.chatId) && this.chatList[pi].type === target.chatType) { picked = this.chatList[pi]; break; }
          }
          if (picked) {
            this.showChatSettings = false;
            this.selectChat(picked);
          }
        }
      }
    },

    // 会话显示名（拉取结果状态行用；找不到回退到 id）
    _histChatName: function (chatType, chatId) {
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === String(chatId) && this.chatList[i].type === chatType) {
          return this.chatList[i].name || String(chatId);
        }
      }
      return String(chatId);
    },

    // ===== 群成员：角色 / 头衔 / 管理操作 =====
    loadCachedGroupMembers: function (gid) {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_group_members_' + gid);
        if (Array.isArray(saved) && saved.length > 0) this._setGroupMembers(gid, saved);
      } catch (e) {}
    },

    // Vue2 对新增键不响应：必须整体替换对象，否则徽章/头衔/成员列表不会重渲染
    _setGroupMembers: function (gid, members) {
      var key = String(gid);
      var next = {};
      for (var k in this.groupMembers) {
        if (Object.prototype.hasOwnProperty.call(this.groupMembers, k)) next[k] = this.groupMembers[k];
      }
      next[key] = members;
      this.groupMembers = next;
      var nf = {};
      for (var f in this.groupMembersFetchedAt) {
        if (Object.prototype.hasOwnProperty.call(this.groupMembersFetchedAt, f)) nf[f] = this.groupMembersFetchedAt[f];
      }
      nf[key] = Date.now();
      this.groupMembersFetchedAt = nf;
    },

    persistGroupMembers: function (gid) {
      if (!this.$qqDbase) return;
      try {
        var list = this.groupMembers[String(gid)] || [];
        var out = [];
        for (var i = 0; i < list.length && i < 2000; i++) {
          var m = list[i];
          if (!m) continue;
          out.push({ user_id: m.user_id, nickname: m.nickname || '', card: m.card || '', role: m.role || 'member', title: m.title || '' });
        }
        this.$qqDbase.write('ob_group_members_' + gid, out);
      } catch (e) {}
    },

    ensureGroupMembers: function (gid, force) {
      var key = String(gid);
      var cached = this.groupMembers[key];
      var fetchedAt = Number(this.groupMembersFetchedAt[key]) || 0;
      // 群主/管理变动不频繁，10 分钟内不重复拉；force 由刷新按钮触发
      if (!force && Array.isArray(cached) && cached.length > 0 && Date.now() - fetchedAt < 600000) return;
      this.fetchGroupMembers(gid, force === true);
    },

    fetchGroupMembers: function (gid, noCache) {
      if (!this.wsConnected) return;
      if (this.groupMembersLoading) return;
      this.groupMembersLoading = true;
      var gen = ++this._groupMembersGen;
      var echo = 'group_members_' + gen + '_' + (++this.echoCounter);
      this._pendingGroupMembersEcho = echo;
      this.wsSend({ action: 'get_group_member_list', params: { group_id: String(gid), no_cache: noCache === true }, echo: echo });
      var self = this;
      if (this._groupMembersTimer) clearTimeout(this._groupMembersTimer);
      this._groupMembersTimer = setTimeout(function () {
        if (self._groupMembersGen !== gen || self._pendingGroupMembersEcho !== echo) return;
        self._groupMembersTimer = null;
        self._pendingGroupMembersEcho = '';
        self.groupMembersLoading = false;
        if (self.toast) self.toast('群成员列表获取超时');
      }, 12000);
    },

    handleGroupMembersResult: function (packet) {
      if (!packet) return;
      if (!this._pendingGroupMembersEcho || String(packet.echo || '') !== String(this._pendingGroupMembersEcho)) return;
      if (this._groupMembersTimer) { clearTimeout(this._groupMembersTimer); this._groupMembersTimer = null; }
      this._pendingGroupMembersEcho = '';
      this.groupMembersLoading = false;
      if (!isOneBotSuccess(packet) || !Array.isArray(packet.data)) {
        if (this.toast) this.toast('群成员列表获取失败');
        return;
      }
      var rank = { owner: 0, admin: 1, member: 2 };
      var members = [];
      for (var i = 0; i < packet.data.length; i++) {
        var raw = packet.data[i];
        if (!raw || raw.user_id === undefined || raw.user_id === null) continue;
        var role = raw.role === 'owner' ? 'owner' : raw.role === 'admin' ? 'admin' : 'member';
        members.push({
          user_id: String(raw.user_id),
          nickname: String(raw.nickname || ''),
          card: String(raw.card || ''),
          role: role,
          title: String(raw.title || raw.special_title || '')
        });
      }
      // 群主 → 管理 → 成员，同级别按 QQ 号稳定排序
      members.sort(function (a, b) {
        // 注意 rank 值含 0（owner），不能写 rank[role] || 2
        var ra = Object.prototype.hasOwnProperty.call(rank, a.role) ? rank[a.role] : 2;
        var rb = Object.prototype.hasOwnProperty.call(rank, b.role) ? rank[b.role] : 2;
        var d = ra - rb;
        if (d !== 0) return d;
        return a.user_id < b.user_id ? -1 : (a.user_id > b.user_id ? 1 : 0);
      });
      var gid = packet.data.length > 0 && packet.data[0].group_id !== undefined ? String(packet.data[0].group_id) : (this.currentChat ? this.currentChat.id : '');
      if (!gid) return;
      this._setGroupMembers(gid, members);
      this.persistGroupMembers(gid);
    },

    groupMemberInfo: function (gid, uid) {
      var list = this.groupMembers[String(gid)];
      if (!Array.isArray(list) || list.length === 0) return null;
      var target = String(uid || '');
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].user_id) === target) return list[i];
      }
      return null;
    },

    selfGroupRole: function (gid) {
      if (!this.selfId) return '';
      var info = this.groupMemberInfo(gid, this.selfId);
      return info ? (info.role || 'member') : '';
    },

    // 当前账号能否对目标执行禁言/踢出（QQ 规则：群主管理所有人；管理只能管理普通成员）
    canOperateTarget: function (gid, targetRole) {
      var self = this.selfGroupRole(gid);
      if (self === 'owner') return true;
      if (self === 'admin') return targetRole === 'member';
      return false;
    },

    memberRoleText: function (role) {
      if (role === 'owner') return '群主';
      if (role === 'admin') return '管理员';
      return '成员';
    },

    msgRoleBadge: function (m) {
      if (!m || m.isSelf) return null;
      if (!this.currentChat || this.currentChat.type !== 'group') return null;
      var info = this.groupMemberInfo(this.currentChat.id, m.senderId);
      var role = (info && info.role) || m.senderRole || '';
      if (role === 'owner') return { cls: 'msg-role-owner', text: '群主' };
      if (role === 'admin') return { cls: 'msg-role-admin', text: '管理' };
      return null;
    },

    msgTitleChip: function (m) {
      if (!m || m.isSelf) return '';
      if (!this.currentChat || this.currentChat.type !== 'group') return '';
      var info = this.groupMemberInfo(this.currentChat.id, m.senderId);
      var t = (info && info.title) || m.senderTitle || '';
      t = String(t || '').trim();
      return t ? (t.length > 10 ? t.slice(0, 10) + '…' : t) : '';
    },

    openMemberCard: function (m) {
      if (!m || !this.currentChat || this.currentChat.type !== 'group') {
        // 私聊里点头像维持原行为：直接开私聊
        if (m && m.senderId) this.openPrivateChatFromMessage(m);
        return;
      }
      if (this.selfId && String(m.senderId) === String(this.selfId)) return;
      this.memberCardConfirmKick = false;
      this.selectedMember = this.buildMemberCard(m.senderId, m.senderName);
    },

    openMemberCardByUser: function (member) {
      if (!member) return;
      this.memberCardConfirmKick = false;
      this.selectedMember = this.buildMemberCard(member.user_id, member.card || member.nickname);
    },

    buildMemberCard: function (uid, fallbackName) {
      var gid = this.currentChat ? this.currentChat.id : '';
      var info = this.groupMemberInfo(gid, uid) || {};
      var isSelf = !!(this.selfId && String(uid) === String(this.selfId));
      var role = info.role || (isSelf ? this.selfGroupRole(gid) : '') || 'member';
      return {
        userId: String(uid),
        name: info.card || info.nickname || fallbackName || String(uid),
        nickname: info.nickname || '',
        card: info.card || '',
        title: info.title || '',
        role: role,
        isSelf: isSelf,
        canOperate: !isSelf && this.canOperateTarget(gid, role),
        canSetTitle: this.selfGroupRole(gid) === 'owner',
        canSetCard: this.selfGroupRole(gid) === 'owner' || this.selfGroupRole(gid) === 'admin' || isSelf
      };
    },

    closeMemberCard: function () {
      this.selectedMember = null;
      this.memberCardConfirmKick = false;
    },

    refreshGroupMembers: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.ensureGroupMembers(this.currentChat.id, true);
    },

    memberCardAt: function () {
      if (!this.selectedMember || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      var prefix = '[CQ:at,qq=' + this.selectedMember.userId + '] ';
      var self = this;
      self.closeMemberCard();
      self.callKeyboard(prefix, function (val) {
        var text = (val === undefined || val === null ? '' : String(val)).trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    memberCardPrivate: function () {
      if (!this.selectedMember || this.selectedMember.isSelf) return;
      var uid = this.selectedMember.userId;
      var name = this.selectedMember.name;
      this.closeMemberCard();
      this.ensureChatAndOpen('private', uid, name);
    },

    memberCardMute: function (seconds) {
      if (!this.selectedMember || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      this.memberOp('set_group_ban', {
        group_id: String(this.currentChat.id),
        user_id: this.selectedMember.userId,
        duration: Number(seconds) || 600
      }, '已禁言');
    },

    memberCardKick: function () {
      if (!this.selectedMember || !this.currentChat) return;
      if (!this.memberCardConfirmKick) {
        this.memberCardConfirmKick = true;
        var self = this;
        setTimeout(function () { self.memberCardConfirmKick = false; }, 5000);
        return;
      }
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      this.memberOp('set_group_kick', {
        group_id: String(this.currentChat.id),
        user_id: this.selectedMember.userId,
        reject_add_request: false
      }, '已移出该成员');
    },

    memberCardCard: function () {
      var self = this;
      if (!self.selectedMember || !self.currentChat) return;
      self.callKeyboard(self.selectedMember.card || '', function (val) {
        if (val === undefined || val === null) return;
        self.memberOp('set_group_card', {
          group_id: String(self.currentChat.id),
          user_id: self.selectedMember.userId,
          card: String(val).trim()
        }, '群名片已更新');
      });
    },

    memberCardTitle: function () {
      var self = this;
      if (!self.selectedMember || !self.currentChat) return;
      self.callKeyboard(self.selectedMember.title || '', function (val) {
        if (val === undefined || val === null) return;
        self.memberOp('set_group_special_title', {
          group_id: String(self.currentChat.id),
          user_id: self.selectedMember.userId,
          special_title: String(val).trim()
        }, '头衔已更新');
      });
    },

    memberOp: function (action, params, okText) {
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      if (this.memberOpBusy) return;
      this.memberOpBusy = true;
      var gen = ++this._groupMembersGen;
      var echo = 'memberop_' + gen + '_' + (++this.echoCounter);
      this.wsSend({ action: action, params: params, echo: echo });
      var self = this;
      if (this._memberOpTimer) clearTimeout(this._memberOpTimer);
      this._memberOpTimer = setTimeout(function () {
        self._memberOpTimer = null;
        self.memberOpBusy = false;
        if (self.toast) self.toast('操作超时，请重试');
      }, 10000);
      this._memberOpEcho = echo;
      this._memberOpOkText = okText || '操作成功';
    },

    handleMemberOpResult: function (packet) {
      if (!packet || !this._memberOpEcho || String(packet.echo || '') !== String(this._memberOpEcho)) return;
      if (this._memberOpTimer) { clearTimeout(this._memberOpTimer); this._memberOpTimer = null; }
      this._memberOpEcho = '';
      this.memberOpBusy = false;
      if (isOneBotSuccess(packet)) {
        if (this.toast) this.toast(this._memberOpOkText || '操作成功');
        // 名片/头衔变更后刷新缓存里的对应字段（全量刷新太重）
        this.refreshGroupMembers();
      } else {
        var msg = (packet && (packet.wording || packet.message)) || '';
        if (this.toast) this.toast('操作失败' + (msg ? '：' + msg : '') + '（可能没有权限）');
      }
    },

    // ===== 好友申请 / 入群申请 / 邀请入群（post_type=request） =====
    loadAddRequestsFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_add_requests');
        if (Array.isArray(saved)) this.addRequests = saved;
      } catch (e) {}
    },

    persistAddRequests: function () {
      if (!this.$qqDbase) return;
      try {
        var list = this.addRequests;
        if (list.length > 100) list = list.slice(-100);
        this.$qqDbase.write('ob_add_requests', list);
      } catch (e) {}
    },

    handleQQRequest: function (data) {
      var rec = qqNormalizeAddRequest(data);
      if (rec) this.ingestAddRequest(rec);
    },

    // 合入一条申请（前后台共用入口）：flag 去重，新的在前
    ingestAddRequest: function (rec) {
      if (!rec || !rec.id) return;
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].id === rec.id) return;
      }
      this.addRequests.unshift(rec);
      if (this.addRequests.length > 100) this.addRequests = this.addRequests.slice(0, 100);
      this.persistAddRequests();
      if (this.toast) this.toast(this.requestKindText(rec) + '：' + (rec.userName || rec.userId));
      this.resolveRequestUserName(rec);
    },

    // 事件本身不带昵称：get_stranger_info 拉一次补上
    resolveRequestUserName: function (rec) {
      if (!rec || !rec.userId || rec.userName) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      var echo = 'stranger_' + (++this.echoCounter);
      this._strangerEchoMap[echo] = rec.id;
      this.wsSend({ action: 'get_stranger_info', params: { user_id: rec.userId, no_cache: false }, echo: echo });
    },

    handleStrangerInfoResult: function (packet) {
      if (!packet) return;
      var reqId = this._strangerEchoMap[String(packet.echo || '')];
      if (!reqId) return;
      delete this._strangerEchoMap[String(packet.echo || '')];
      var d = packet && packet.data;
      if (!d || !d.nickname) return;
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].id === reqId && !this.addRequests[i].userName) {
          this.addRequests[i].userName = this.qqSafeString(d.nickname);
          this.persistAddRequests();
          return;
        }
      }
    },

    requestKindText: function (rec) {
      if (!rec) return '';
      if (rec.kind === 'friend') return '好友申请';
      if (rec.kind === 'group_invite') return '邀请你入群';
      return '申请入群';
    },

    requestStatusText: function (rec) {
      if (!rec) return '';
      if (rec.status === 'accepted') return '已同意';
      if (rec.status === 'rejected') return '已拒绝';
      return '';
    },

    requestTargetText: function (rec) {
      if (!rec) return '';
      if (rec.kind === 'friend') return rec.userId;
      return (this.requestGroupName(rec) || rec.groupId || '') + ' · ' + rec.groupId;
    },

    requestGroupName: function (rec) {
      if (!rec) return '';
      if (rec.groupName) return rec.groupName;
      if (rec.groupId && typeof this.findGroupName === 'function') return this.findGroupName(rec.groupId);
      return '';
    },

    clearProcessedAddRequests: function () {
      var kept = [];
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].status === 'pending') kept.push(this.addRequests[i]);
      }
      this.addRequests = kept;
      this.persistAddRequests();
    },

    // 同意 / 拒绝一条申请。同意好友后刷新好友列表；接受邀请后刷新群列表
    respondAddRequest: function (rec, approve) {
      if (!rec || rec.status !== 'pending') return;
      if (!this.wsConnected && !this.backgroundMode) {
        if (this.toast) this.toast('当前未连接');
        return;
      }
      if (this.addReqOpBusy) return;
      this.addReqOpBusy = true;
      var echo = 'addreqop_' + (++this.echoCounter);
      this._addReqOpEcho = echo;
      this._addReqOpId = rec.id;
      this._addReqOkText = approve ? '已同意' : '已拒绝';
      var flag = rec.flag || rec.id;
      if (rec.kind === 'friend') {
        this.wsSend({ action: 'set_friend_add_request', params: { flag: flag, approve: approve === true }, echo: echo });
      } else {
        this.wsSend({
          action: 'set_group_add_request',
          params: { flag: flag, sub_type: rec.kind === 'group_invite' ? 'invite' : 'add', approve: approve === true },
          echo: echo
        });
      }
      var self = this;
      if (this._addReqOpTimer) clearTimeout(this._addReqOpTimer);
      this._addReqOpTimer = setTimeout(function () {
        self._addReqOpTimer = null;
        self._addReqOpEcho = '';
        self.addReqOpBusy = false;
        if (self.toast) self.toast('操作超时，请重试');
      }, 10000);
    },

    handleAddReqOpResult: function (packet) {
      if (!packet || !this._addReqOpEcho || String(packet.echo || '') !== String(this._addReqOpEcho)) return;
      if (this._addReqOpTimer) { clearTimeout(this._addReqOpTimer); this._addReqOpTimer = null; }
      this._addReqOpEcho = '';
      this.addReqOpBusy = false;
      var approve = this._addReqOkText === '已同意';
      var reqId = this._addReqOpId;
      if (!isOneBotSuccess(packet)) {
        // flag 过期 / 无权限等：保持 pending 供重试
        var msg = (packet && (packet.wording || packet.message)) || '';
        if (this.toast) this.toast('处理失败' + (msg ? '：' + msg : ''));
        return;
      }
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].id === reqId) {
          this.addRequests[i].status = approve ? 'accepted' : 'rejected';
          break;
        }
      }
      this.persistAddRequests();
      if (this.toast) this.toast(this._addReqOkText);
      if (approve && this.wsConnected) {
        if (this.addRequests[i] && this.addRequests[i].kind === 'friend') {
          this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
        } else if (this.addRequests[i] && this.addRequests[i].kind === 'group_invite') {
          this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
        }
      }
    },

    handleEcho: function (data) {
      var echo = String(data.echo || '');
      if (echo.indexOf('send_') === 0) {
        this.handleSendAck(data);
        return;
      }
      if (echo.indexOf('custom_faces_') === 0) {
        if (typeof this.handleCustomFaceListResult === 'function') {
          this.handleCustomFaceListResult(data);
        }
        return;
      }
      if (echo.indexOf('forward_msgs_') === 0) {
        if (typeof this.handleForwardResult === 'function') {
          this.handleForwardResult(data);
        }
        return;
      }
      if (echo.indexOf('file_url_') === 0) {
        // 文件 CDN 直链换取结果（get_group_file_url / get_private_file_url / get_file）
        if (typeof this.handleFileUrlResult === 'function') {
          this.handleFileUrlResult(data);
        }
        return;
      }
      if (echo.indexOf('add_req_') === 0) {
        // 加好友 / 加群 请求回包（NapCat 扩展动作）
        if (typeof this.handleAddRequestResult === 'function') {
          this.handleAddRequestResult(data);
        }
        return;
      }
      if (echo.indexOf('addreqop_') === 0) {
        // 处理好友/入群申请（同意/拒绝）的回包
        this.handleAddReqOpResult(data);
        return;
      }
      if (echo.indexOf('stranger_') === 0) {
        // 申请人昵称解析（get_stranger_info）回包
        this.handleStrangerInfoResult(data);
        return;
      }
      if (echo.indexOf('histpull_') === 0) {
        // 主动拉取聊天记录回包（get_group/friend_msg_history，对比合并本地记录）
        this.handleHistoryPullResult(data);
        return;
      }
      if (echo.indexOf('fg_recent_') === 0) {
        this._handleFgDirectRecentContacts(data);
        return;
      }
      if (echo.indexOf('group_members_') === 0) {
        // 群成员列表回包（角色/头衔）
        this.handleGroupMembersResult(data);
        return;
      }
      if (echo.indexOf('memberop_') === 0) {
        // 群管理操作回包（禁言/踢出/名片/头衔）
        this.handleMemberOpResult(data);
        return;
      }
      var d = data.data;
      if (!d) return;
      if (echo.indexOf('fg_login_') === 0) {
        if (!this.wsConnected || echo !== this._fgDirectLoginEcho || !isOneBotSuccess(data)
            || !/^\d+$/.test(String(d.user_id || ''))) return;
        if (!this._switchQQDataOwner(String(d.user_id))) {
          this.wsStatusMessage = '切换 QQ 账号前的旧消息尚未落盘，正在重试';
          return;
        }
        this.selfId = String(d.user_id);
        this.selfNick = d.nickname || this.selfId;
        this.saveSettings();
        var confirmedConfig = this.$qqDbase && this.$qqDbase.read('ob_ws_config');
        if (!confirmedConfig || String(confirmedConfig.selfId || '') !== this.selfId
            || String(confirmedConfig.wsUrl || '') !== String(this.wsUrl || '')) {
          this.wsStatusMessage = 'QQ 登录配置无法保存，正在重试';
          return;
        }
        if (!qqStoreVerifiedIdentity(this.$qqDbase, this.selfId, this.wsUrl, this.wsToken)) {
          this.wsStatusMessage = 'QQ 登录身份无法持久保存，正在重试';
          return;
        }
        this._fgDirectIdentityReady = true;
        this._fgDirectLoginEcho = '';
        if (this._fgDirectLoginTimer) clearTimeout(this._fgDirectLoginTimer);
        this._fgDirectLoginTimer = null;
        this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
        this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
        this._drainFgPreloginMessages();
        this._startFgDirectRecovery();
        this._requestFgRecentContacts();
      } else if (echo === 'e_login') {
        if (!isOneBotSuccess(data) || !/^\d+$/.test(String(d.user_id || ''))) return;
        if (typeof this._switchQQDataOwner === 'function' && !this._switchQQDataOwner(String(d.user_id))) return;
        this.selfId = String(d.user_id || '');
        this.selfNick = d.nickname || this.selfId;
        this.saveSettings();
        qqStoreVerifiedIdentity(this.$qqDbase, this.selfId, this.wsUrl, this.wsToken);
      } else if (echo === 'e_friends' && Array.isArray(d)) {
        this.friendList = d;
      } else if (echo === 'e_groups' && Array.isArray(d)) {
        this.groupList = d;
      }
    },

    handleIncomingMsg: function (data) {
      if (this._fgDirectIdentityReady === false) {
        if (!this._fgPreloginMessages) this._fgPreloginMessages = [];
        if (this._fgPreloginMessages.length >= 5000) {
          this._fgPreloginMessages.shift();
          this._fgPreloginOverflow = true;
          this.wsStatusMessage = '登录前消息缓冲溢出，稍后扩大历史补拉范围';
        }
        this._fgPreloginMessages.push(data);
        return false;
      }
      var durableDirect = !this.backgroundMode && /^wss?:\/\//i.test(String(this.wsUrl || ''))
        && !qqAccountSyncConfig(this.$qqDbase)
        && !qqIsLegacyRelayUrl(this.wsUrl);
      var route = qqResolveOneBotMessageRoute(data, this.selfId);
      if (!route) return true;
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) {
          if (!durableDirect) return true;
          return this._saveChatMessagesToDBNow(route.chatType, route.chatId, true)
            && (!this._chatListDirty || this.saveChatListToDB());
        }
      }

      var isGroup = route.isGroup;
      var chatType = route.chatType;
      var senderId = route.senderId;
      var isSelf = route.isSelf;
      var chatId = route.chatId;
      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var parts = this.parseMessageParts(rawMsg, data);
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: senderName, senderId: senderId,
        text: textPreview, parts: parts, time: time, isSelf: isSelf,
        senderRole: (data.sender && data.sender.role) || '',
        senderTitle: (data.sender && (data.sender.title || data.sender.special_title)) || '',
        rawMessage: rawMsg, rawPacket: data,
        fingerprint: oneBotMessageFingerprint(rawMsg)
      };
      // 解析失败时保留重投机会，不要提前占用去重 ID。
      if (msgId !== undefined && msgId !== null) {
        this.processedMsgIds[idKey] = true;
        var keys = Object.keys(this.processedMsgIds);
        if (keys.length > 1000) {
          for (var k = 0; k < keys.length - 500; k++) delete this.processedMsgIds[keys[k]];
        }
      }

      var msgArray = this.getMessagesArray(chatType, chatId);
      if (qqApplyEarlierRecall(msgArray, msgObj, this.$qqDbase, this.selfId, chatType, chatId)) textPreview = msgObj.text;
      if (msgObj.msgId) {
        for (var knownIndex = msgArray.length - 1; knownIndex >= 0; knownIndex--) {
          if (msgArray[knownIndex] && String(msgArray[knownIndex].msgId || '') === msgObj.msgId) {
            return !durableDirect || (this._saveChatMessagesToDBNow(chatType, chatId, true)
              && (!this._chatListDirty || this.saveChatListToDB()));
          }
        }
      }
      // fg 直连模式同因修复合并：回流先到时把 msgId 并进本地 sending 条目
      // （processedMsgIds 只有回执先到时才有键，挡不住回流先到的顺序）
      if (isSelf && msgObj.msgId) {
        var mergedSend = false;
        var mergedLocalId = '';
        var selfPendingIndex = qqFindUniquePendingOutgoing(msgArray, msgObj);
        if (selfPendingIndex >= 0) {
          var sm = msgArray[selfPendingIndex];
          sm.msgId = msgObj.msgId;
          if (time) sm.time = time;
          sm.sendStatus = 'sent';
          delete sm.sendError;
          mergedLocalId = String(sm.localId || '');
          mergedSend = true;
        }
        if (mergedSend) {
          this.processedMsgIds[msgObj.msgId] = true;
          if (mergedLocalId) this.updateOutgoingJournal(mergedLocalId, 'sent', msgObj.msgId, '');
          var mergedSaved = durableDirect && this._saveChatMessagesToDBNow(chatType, chatId, true);
          if (!mergedSaved) {
            this.saveChatMessagesToDB(chatType, chatId, durableDirect);
          } else if (mergedLocalId && this.isOutgoingPersisted(chatType, chatId, mergedLocalId)) {
            this.removeOutgoingJournal(mergedLocalId);
          }
          if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
            this.messages = msgArray;
          }
          return !durableDirect || mergedSaved;
        }
      }
      if ((!isSelf || !msgObj.msgId) && qqIsDuplicateHistoryMessage(msgArray, msgObj)) {
        return !durableDirect || (this._saveChatMessagesToDBNow(chatType, chatId, true)
          && (!this._chatListDirty || this.saveChatListToDB()));
      }
      msgArray.push(msgObj);
      this._seenKeysFor(chatType + '_' + chatId, msgArray)[time + '|' + senderId + '|' + textPreview] = true;
      var messageSaved = durableDirect && this._saveChatMessagesToDBNow(chatType, chatId, true);
      if (!messageSaved) {
        this.saveChatMessagesToDB(chatType, chatId, durableDirect);
      }

      var chatName = isGroup ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
      this.touchChat(chatType, chatId, chatName, textPreview, time, isSelf);
      var chatSaved = !durableDirect || this.saveChatListToDB();

      if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom();
      }
      return !durableDirect || (messageSaved && chatSaved);
    },

    extractText: function (message) {
      return getOneBotTextPreview(message, null);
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
      return 'qq_local_' + Date.now() + '_' + this.localMessageSeed + '_' + Math.random().toString(36).slice(2);
    },

    extractSendAckMessageId: function (payload) {
      if (!payload || typeof payload !== 'object') return '';
      var msgId = payload.message_id;
      if (msgId === undefined || msgId === null) msgId = payload.messageId;
      if (msgId === undefined || msgId === null) msgId = payload.id;
      return (msgId === undefined || msgId === null) ? '' : String(msgId);
    },

    markPendingOutgoingUncertain: function (reason, onlyEcho, discard) {
      var pendingMap = this.pendingOutgoingByEcho || {};
      var timers = this._sendAckTimers || (this._sendAckTimers = {});
      for (var echo in pendingMap) {
        if (!Object.prototype.hasOwnProperty.call(pendingMap, echo) || (onlyEcho && echo !== onlyEcho)) continue;
        var pending = pendingMap[echo];
        var timer = timers[echo] || {};
        if (timer.ack) { clearTimeout(timer.ack); timer.ack = null; }
        var arr = this.getMessagesArray(pending.chatType, pending.chatId);
        for (var i = arr.length - 1; i >= 0; i--) {
          var item = arr[i];
          if (!item || String(item.localId || '') !== String(pending.localId || '')) continue;
          if (item.sendStatus === 'sending') {
            item.sendStatus = 'uncertain';
            item.sendError = reason || '发送结果未确认，请先检查对方是否收到';
            arr.splice(i, 1, item);
            this.saveChatMessagesToDB(pending.chatType, pending.chatId);
          }
          break;
        }
        if (discard) {
          if (timer.cleanup) clearTimeout(timer.cleanup);
          delete timers[echo];
          delete pendingMap[echo];
        } else if (!timer.cleanup) {
          var self = this;
          timer.cleanup = setTimeout((function (key) { return function () {
            delete self.pendingOutgoingByEcho[key];
            delete self._sendAckTimers[key];
          }; })(echo), 120000);
          timers[echo] = timer;
        }
      }
    },

    handleSendAck: function (packet) {
      var echo = String((packet && packet.echo) || '');
      if (echo.indexOf('send_') !== 0) return false;

      var timer = this._sendAckTimers && this._sendAckTimers[echo];
      if (timer) {
        if (timer.ack) clearTimeout(timer.ack);
        if (timer.cleanup) clearTimeout(timer.cleanup);
        delete this._sendAckTimers[echo];
      }

      var pending = this.pendingOutgoingByEcho[echo];
      if (!pending) return true;

      var payload = (packet && packet.data) ? packet.data : {};
      var ackMessageId = this.extractSendAckMessageId(payload);
      var msgArray = this.getMessagesArray(pending.chatType, pending.chatId);
      var existingMessageId = '';
      for (var find = msgArray.length - 1; find >= 0; find--) {
        if (msgArray[find] && String(msgArray[find].localId || '') === String(pending.localId || '')) {
          existingMessageId = String(msgArray[find].msgId || '');
          break;
        }
      }
      var messageId = ackMessageId || existingMessageId;
      var explicitSuccess = packet && (packet.status === 'ok' || packet.status === 'success'
        || Number(packet.retcode) === 0 || Number(packet.code) === 0);
      var rejected = !isOneBotSuccess(packet || {});
      var outcome = existingMessageId ? 'sent' : (rejected ? 'failed'
        : (explicitSuccess && ackMessageId ? 'sent' : 'uncertain'));
      var ackError = outcome === 'failed'
        ? (packet && (packet.wording || packet.message) ? String(packet.wording || packet.message) : '发送失败')
        : (outcome === 'uncertain' ? '回执未提供可确认的消息 ID，请先检查对方是否收到' : '');
      this.updateOutgoingJournal(pending.localId, outcome, outcome === 'sent' ? messageId : '', ackError);

      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (!item || String(item.localId || '') !== String(pending.localId || '')) continue;
        if (outcome === 'sent' && messageId) {
          item.msgId = messageId;
          this.processedMsgIds[messageId] = true;
        }
        if (payload.time) item.time = payload.time;
        item.sendStatus = outcome;
        if (outcome === 'sent') delete item.sendError;
        else item.sendError = ackError;
        item.senderName = this.selfNick || item.senderName || this.selfId || 'Me';
        item.senderId = String(this.selfId || item.senderId || '');
        msgArray.splice(i, 1, item);
        // 回执比回流晚到、且文本比对没并中（CQ 格式差异）时，回流那条同 msgId
        // 气泡已经先入列了：这里兜底删掉，保证一条消息只有一个气泡
        if (messageId) {
          for (var di = msgArray.length - 1; di >= Math.max(0, msgArray.length - 50); di--) {
            if (di !== i && msgArray[di] && String(msgArray[di].msgId || '') === messageId) {
              msgArray.splice(di, 1);
            }
          }
        }
        if (this._saveChatMessagesToDBNow(pending.chatType, pending.chatId)
            && this.isOutgoingPersisted(pending.chatType, pending.chatId, pending.localId)) {
          this.removeOutgoingJournal(pending.localId);
        } else {
          this.saveChatMessagesToDB(pending.chatType, pending.chatId);
          if (this.toast) this.toast('发送结果已收到，但本地保存失败');
        }
        if (this.currentChat && String(this.currentChat.id) === String(pending.chatId) && this.currentChat.type === pending.chatType) {
          this.messages = msgArray;
        }
        break;
      }

      if (this._pendingMemeSendEcho === echo) {
        if (outcome === 'failed') {
          this.showMemePicker = true;
          this.memePickerError = '表情发送失败，请重试';
        }
        this._pendingMemeSendEcho = '';
      }
      if (outcome === 'failed' && this.toast) this.toast('发送失败');
      if (outcome === 'uncertain' && this.toast) this.toast('发送结果未确认，请检查对方是否收到');
      delete this.pendingOutgoingByEcho[echo];
      return true;
    },

    getChatLastPreview: function (msgArray) {
      if (!Array.isArray(msgArray)) return '';
      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (!item) continue;
        var text = String(item.text || '').trim();
        if (text) return text;
      }
      return '';
    },

    markMessageRecalled: function (chatType, chatId, msgId) {
      var msgArray = this.getMessagesArray(chatType, chatId);
      var idx = this.findMessageIndexById(msgArray, msgId);
      if (idx < 0) return false;

      var item = msgArray[idx] || {};
      item.text = '[已撤回]';
      item.parts = [{ type: 'text', text: '[已撤回]' }];
      // 撤回替换了 parts，必须同时失效渲染缓存，否则气泡仍显示原内容
      item._renderParts = null;
      item.isRecalled = true;
      item.sendStatus = 'sent';
      delete item.sendError;
      msgArray.splice(idx, 1, item);
      this.saveChatMessagesToDB(chatType, chatId);

      var preview = this.getChatLastPreview(msgArray);
      this.updateChatEntry(chatType, String(chatId), {
        lastMsg: preview,
        lastTime: item.time || Math.floor(Date.now() / 1000),
        moveToTop: false,
        forcePreviewUpdate: true,
        createIfMissing: false
      });
      this.saveChatListToDB();

      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = msgArray;
      }
      if (this.selectedMsg && String(this.selectedMsg.msgId || '') === String(msgId)) {
        this.selectedMsg = item;
      }
      return true;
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
        lastMsg: prev.lastMsg || '',
        lastTime: prev.lastTime || 0,
        unread: prev.unread || 0,
        noticeEnabled: prev.noticeEnabled === true,
        _qqBgAggId: prev._qqBgAggId || ''
      };

      if (opts.name && opts.name !== sid) chat.name = opts.name;

      var nextTime = opts.lastTime || 0;
      var shouldMoveToTop = !!opts.moveToTop && (found < 0 || !Number(prev.lastTime || 0)
        || (nextTime && Number(nextTime) >= Number(prev.lastTime || 0)));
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
        if (shouldMoveToTop && found > 0) {
          this.chatList.splice(found, 1);
          this.chatList.unshift(chat);
        } else {
          this.chatList.splice(found, 1, chat);
        }
      } else if (shouldMoveToTop) {
        this.chatList.unshift(chat);
      } else {
        this.chatList.push(chat);
      }

      return chat;
    },

    touchChat: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isCurrentChat && !isSelf,
        moveToTop: true
      });
      this.scheduleChatListSave();
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      this.updateChatEntry(type, sid, { resetUnread: true, createIfMissing: false });
      if (!this._qqUnreadClearIntent) this._qqUnreadClearIntent = {};
      this._qqUnreadClearIntent[type + '_' + sid] = true;
      this.saveChatListToDB();
    },

    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;
      if (this._histPull.target && this._histPull.target.mode === 'backfill' && !this._fgDirectRecovery
          && (this._histPull.target.chatType !== type || this._histPull.target.chatId !== sid)) {
        this.cancelHistoryPull();
      }
      // SEL 日志放最前：后面任何一步抛错，绿字至少能看到 SEL，不再出现"既没滚动也没日志"
      this._dbgScroll('SEL ' + sid + ' t=' + type + ' n=' + (this.messages ? this.messages.length : 0));
      this.selectedMsg = null;
      this.pendingImages = [];
      this.currentChat = { id: sid, name: chat.name, type: type };
      if (this.backgroundMode) this._notifyBgEngine('chat_selected', { chatType: type, chatId: sid });
      this.displayCount = 50;
      this.messages = this.getMessagesArray(type, sid);
      try {
        this.clearUnread(type, sid);
        // 主动补齐：每个会话每次前台会话补一次最新记录，堵断连窗口漏掉的消息
        var bkey = type + '_' + sid;
        this.historyNoMore = !!this._histExhausted[bkey];
        // 标记只在真正发起时才打：离线时进会话不消耗补齐机会，连上后再进仍会补
        if (!this._histBackfilled[bkey] && this.wsConnected && this._fgDirectIdentityReady !== false) {
          if (this.backfillChatHistory(type, sid, true)) this._histBackfilled[bkey] = true;
        }
        // 群聊：先展示缓存的成员角色/头衔，过期后自动向 NapCat 刷新
        if (type === 'group') {
          if (!Array.isArray(this.groupMembers[sid]) || this.groupMembers[sid].length === 0) this.loadCachedGroupMembers(sid);
          if (this.wsConnected) this.ensureGroupMembers(sid);
        }
      } catch (e) {
        // 确定性异常必须显形并放行滚动，不能把会话打开流程悄悄打死
        this._dbgScroll('SEL err ' + ((e && e.message) || e));
      }
      // 换会话：scrollToElement 直接定位到底部锚点（不依赖原生滚动高度，
      // 框架切内容保留旧高度也不影响落点）；两次早跳兜住首帧布局未稳
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 100);
      setTimeout(function () { self.scrollToBottom(true); }, 350);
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

    openPrivateChatFromMessage: function (msg) {
      if (!msg || !msg.senderId) return;
      var uid = String(msg.senderId);
      if (!uid) return;
      if (this.selfId && uid === String(this.selfId)) return;
      var name = msg.senderName || this.findFriendName(uid) || uid;
      this.ensureChatAndOpen('private', uid, name);
    },

    ensureChatAndOpen: function (type, id, name) {
      var sid = String(id);
      var found = null;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = this.chatList[i]; break; }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, lastMsg: '', lastTime: 0, unread: 0, noticeEnabled: false };
        this.chatList.unshift(found);
        this.saveChatListToDB();
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    journalOutgoing: function (entry) {
      if (!this.$qqDbase || !this.dbInitialized || !entry || !entry.localId) return false;
      try {
        var records = this.$qqDbase.read(QQBOT_OUTBOX_KEY);
        if (!Array.isArray(records)) records = [];
        if (records.length >= 100) return false;
        records = records.slice();
        records.push(entry);
        if (this.$qqDbase.write(QQBOT_OUTBOX_KEY, records) === false) return false;
        var check = this.$qqDbase.read(QQBOT_OUTBOX_KEY);
        return Array.isArray(check) && check.length > 0 && check[check.length - 1].localId === entry.localId;
      } catch (e) { return false; }
    },

    removeOutgoingJournal: function (localId) {
      if (!this.$qqDbase || !localId) return false;
      try {
        var records = this.$qqDbase.read(QQBOT_OUTBOX_KEY);
        if (!Array.isArray(records)) return true;
        var kept = records.filter(function (item) { return item && item.localId !== localId; });
        return this.$qqDbase.write(QQBOT_OUTBOX_KEY, kept) !== false;
      } catch (e) { return false; }
    },

    updateOutgoingJournal: function (localId, status, messageId, errorText) {
      if (!this.$qqDbase || !localId) return false;
      try {
        var records = this.$qqDbase.read(QQBOT_OUTBOX_KEY);
        if (!Array.isArray(records)) return false;
        var found = false;
        records = records.map(function (item) {
          if (!item || item.localId !== localId) return item;
          found = true;
          var next = {};
          for (var key in item) if (Object.prototype.hasOwnProperty.call(item, key)) next[key] = item[key];
          next.status = status;
          next.messageId = messageId || '';
          next.errorText = errorText || '';
          return next;
        });
        return found && this.$qqDbase.write(QQBOT_OUTBOX_KEY, records) !== false;
      } catch (e) { return false; }
    },

    isOutgoingPersisted: function (chatType, chatId, localId) {
      if (!this.$qqDbase) return false;
      try {
        var stored = this.$qqDbase.read('ob_msg_' + chatType + '_' + chatId);
        if (!Array.isArray(stored)) return false;
        for (var i = stored.length - 1; i >= 0; i--) {
          if (stored[i] && stored[i].localId === localId) return true;
        }
      } catch (e) {}
      return false;
    },

    recoverOutgoingJournal: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      var records = null;
      try { records = this.$qqDbase.read(QQBOT_OUTBOX_KEY); } catch (e) {}
      if (!Array.isArray(records) || !records.length) return;
      var kept = [];
      for (var ri = 0; ri < records.length; ri++) {
        var record = records[ri];
        if (!record || !record.localId || !record.chatId || !record.chatType) { kept.push(record); continue; }
        try {
          var arr = this.getMessagesArray(record.chatType, record.chatId);
          var found = null;
          for (var mi = arr.length - 1; mi >= 0; mi--) {
            if (arr[mi] && arr[mi].localId === record.localId) { found = arr[mi]; break; }
          }
          if (!found) {
            var raw = String(record.message || '');
            var preview = String(record.preview || this.extractText(raw) || '[消息]');
            var parts = this.parseMessageParts(raw);
            found = {
              schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION, msgId: null,
              localId: record.localId, senderName: record.senderName || 'Me',
              senderId: String(record.senderId || ''), text: preview, parts: parts,
              rawMessage: raw, time: Number(record.time) || Math.floor(Date.now() / 1000),
              isSelf: true, fingerprint: oneBotMessageFingerprint(raw),
              sendStatus: record.status === 'sent' || record.status === 'failed' ? record.status : 'uncertain',
              sendError: record.status === 'failed' ? (record.errorText || '发送失败') : '设备中断前已尝试发送，送达结果未确认'
            };
            if (record.status === 'sent' && record.messageId) {
              found.msgId = String(record.messageId);
              delete found.sendError;
            }
            arr.push(found);
            arr.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
            this.touchChatSilent(record.chatType, record.chatId, record.chatName || String(record.chatId), preview, found.time, true);
          } else if (found.sendStatus === 'sending' || (record.status && found.sendStatus === 'uncertain')) {
            found.sendStatus = record.status === 'sent' || record.status === 'failed' ? record.status : 'uncertain';
            if (found.sendStatus === 'sent') {
              if (record.messageId) found.msgId = String(record.messageId);
              delete found.sendError;
            } else found.sendError = record.status === 'failed' ? (record.errorText || '发送失败') : '设备中断前已尝试发送，送达结果未确认';
          }
          if (!this._saveChatMessagesToDBNow(record.chatType, record.chatId)
              || !this.isOutgoingPersisted(record.chatType, record.chatId, record.localId)) kept.push(record);
        } catch (e2) { kept.push(record); }
      }
      try { this.$qqDbase.write(QQBOT_OUTBOX_KEY, kept); } catch (e3) {}
      this.saveChatListToDB();
    },

    doSend: function (text) {
      if (!this.currentChat || !text) return false;
      if ((!this.backgroundMode && this._fgDirectIdentityReady === false)
          || (this.backgroundMode && this._qqBgIdentityReadyForSend === false)) {
        if (this.toast) this.toast('正在确认 QQ 登录身份，消息未发送');
        return false;
      }
      if (!this.wsConnected) {
        if (this.toast) this.toast('QQ 尚未连接，消息未发送');
        return false;
      }
      
      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var localId = this.nextLocalMessageId();
      var echo = 'send_' + localId;
      var payload = {};
      if (type === 'group') {
        payload = { action: 'send_group_msg', params: { group_id: String(id), message: text }, echo: echo, client_msg_id: localId };
      } else {
        payload = { action: 'send_private_msg', params: { user_id: id, message: text }, echo: echo, client_msg_id: localId };
      }
      var time = Math.floor(Date.now() / 1000);
      var textPreview = this.extractText(text);
      var parts = this.parseMessageParts(text);

      var msgObj = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        msgId: null,
        localId: localId,
        senderName: this.selfNick || this.selfId || 'Me',
        senderId: String(this.selfId),
        text: textPreview, parts: parts, raw: text, rawMessage: text, time: time, isSelf: true,
        fingerprint: oneBotMessageFingerprint(text),
        sendStatus: 'sending'
      };

      if (!this.journalOutgoing({
        localId: localId, echo: echo, chatType: type, chatId: String(id),
        chatName: this.currentChat.name, message: text, preview: textPreview,
        senderId: String(this.selfId || ''), senderName: this.selfNick || this.selfId || 'Me', time: time
      })) {
        if (this.toast) this.toast('本地存储不可用，消息未发送');
        return false;
      }

      var msgArray = this.getMessagesArray(type, id);
      msgArray.push(msgObj);
      this.pendingOutgoingByEcho[echo] = {
        chatType: type,
        chatId: String(id),
        localId: localId
      };
      this.saveChatMessagesToDB(type, id);
      if (this.wsSend(payload)) {
        var self = this;
        this._sendAckTimers[echo] = { ack: setTimeout(function () {
          self.markPendingOutgoingUncertain('回执超时，发送结果未确认，请先检查对方是否收到', echo);
        }, 15000), cleanup: null };
      } else {
        this.markPendingOutgoingUncertain('连接异常，发送结果未确认，请先检查对方是否收到', echo);
      }
      this.messages = msgArray;
      this.touchChat(type, id, this.currentChat.name, textPreview, time, true);
      this.clearUnread(type, id);
      this.selectedMsg = null;
      this.scrollToBottom(true);
      return echo;
    },

    // ===== 消息区自动滚动 =====
    _dbgScroll: function (line) {
      // 只进内存环形缓冲，不再写响应式 scrollDbg 上屏：绿字浮层每条日志都
      // 触发一次模板重渲染，滚动链全程（6 跳 × 每跳一渲染）真机上肉眼可见
      // 卡顿（1.13.42 诊断浮层遗留）。要看现场时从 _scrollDbgLines dump 即可
      try {
        var d = new Date();
        var ts = ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2) + '.' + ('00' + d.getMilliseconds()).slice(-3);
        var lines = this._scrollDbgLines || (this._scrollDbgLines = []);
        lines.push(ts + ' ' + line);
        if (lines.length > 7) lines.splice(0, lines.length - 7);
      } catch (e) {}
    },

    // 滚动方案对齐 chaty（真机长期零问题）：不用 scroll-top 绑定（框架重渲染
    // 时会把绑定值重新应用，旧值会把人拽回去，这是此前"乱滚动"的根源），
    // 只用 scrollToElement 定位底部锚点。跟随（新消息/图片展开）走非强制：
    // 先实测锚点与视口距离，人在上方（dist>150）就不动；强制（开会话/发言/
    // 桌面往返）无条件落底。单次执行，无定时器链
    scrollToBottom: function (force) {
      var self = this;
      if (!self.currentChat || !self.messages || self.messages.length === 0) return;
      var run = function () {
        try {
          var anchor = self.$refs.msgBottomAnchor;
          var dom = (self.$page && self.$page.$dom) || null;
          if (!anchor || !dom || !dom.scrollToElement) return;
          if (force === true) {
            dom.scrollToElement(anchor, { offset: 0 });
            return;
          }
          if (dom.getComponentRect && self.$refs.msgScroller) {
            dom.getComponentRect(self.$refs.msgScroller, function (sr) {
              var sv = sr && (sr.size || sr.position);
              if (!sv || !isFinite(sv.bottom)) { dom.scrollToElement(anchor, { offset: 0 }); return; }
              dom.getComponentRect(anchor, function (ar) {
                var av = ar && (ar.size || ar.position);
                if (!av || !isFinite(av.top)) { dom.scrollToElement(anchor, { offset: 0 }); return; }
                var dist = av.top - sv.bottom;
                if (dist > 150) {
                  // 锚点在视口下方 150px 外：用户上翻阅读中，不自动回底
                  self._dbgScroll('SB hold up d=' + Math.round(dist));
                } else {
                  dom.scrollToElement(anchor, { offset: 0 });
                }
              });
            });
          } else {
            dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 50); });
      } else {
        setTimeout(run, 50);
      }
    },

    // 气泡图片异步加载完成后高度展开：跟随补偿（人在上方会被距离闸门拦住）
    onMsgImageLoaded: function () {
      this.scrollToBottom();
    },

    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(Number(ts) * 1000);
      if (isNaN(d.getTime())) return '';
      var now = new Date();
      var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      var dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      var dayDiff = Math.round((todayStart - dayStart) / 86400000);
      var h = d.getHours();
      var m = d.getMinutes();
      var timeText = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
      if (dayDiff <= 0) return timeText;
      if (dayDiff === 1) return '昨天';
      if (dayDiff === 2) return '前天';
      if (d.getFullYear() === now.getFullYear()) {
        return (d.getMonth() + 1) + '/' + d.getDate();
      }
      return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    parseMessageParts: function(message) {
      return normalizeMessageParts(message, null);
    },

    parseTextParts: function(s) {
      return normalizeMessageParts(qqString(s), null);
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

    qqSafeString: function (value) {
      return qqString(value);
    },

    qqSafeMediaUrl: function (value) {
      return qqSafeMediaUrl(value);
    },

    qqIsSafeRawPayload: function (value) {
      if (value === undefined || value === null) return false;
      try {
        return JSON.stringify(value).length <= 262144;
      } catch (e) {
        return false;
      }
    },

    normalizeMessagePart: function (part) {
      return qqSegmentToPart(part, null);
    },

    getMsgParts: function(m) {
      // 解析结果缓存在消息对象上：模板里每条消息会调用 getReplyParts/getBodyParts/
      // isOnlyImage/isMessageGroupContinuation 共 ~11 次，不缓存则每次都跑
      // CQ 正则全量重解析（50 条消息一次渲染 ~550 次），是聊天页卡顿主因。
      // rawMessage/rawPacket 创建后不再变化（撤回只改 text/parts/isRecalled 标志），
      // 缓存按消息对象隔离，安全。
      if (m && Array.isArray(m._renderParts)) return m._renderParts;
      // 当前 schema 的 parts 是入库时由同一解析器从 rawMessage 生成的结果，
      // 直接复用，避免打开会话后的首屏渲染对每条消息再跑一遍 CQ 解析
      if (m && Number(m.schemaVersion || 0) >= QQBOT_MESSAGE_SCHEMA_VERSION
          && Array.isArray(m.parts) && m.parts.length > 0) {
        m._renderParts = m.parts;
        return m.parts;
      }
      var result = this._parseMsgPartsUncached(m);
      if (m) { try { m._renderParts = result; } catch (e) {} }
      return result;
    },

    _parseMsgPartsUncached: function(m) {
      try {
        var rawMsg = m ? (m.rawPacket && m.rawPacket.message !== undefined ? m.rawPacket.message : (m.rawMessage !== undefined ? m.rawMessage : m.parts)) : '';
        var parsed = normalizeMessageParts(rawMsg, m && m.rawPacket ? m.rawPacket : null);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        if (m && Array.isArray(m.parts)) {
          parsed = normalizeMessageParts(m.parts, m.rawPacket || null);
          if (parsed.length > 0) return parsed;
        }
      } catch (e) {}
      var fallback = m && m.text !== undefined && m.text !== null ? String(m.text) : '[消息解析失败]';
      if (!fallback) fallback = '[消息解析失败]';
      return [{ type: 'text', text: fallback }];
    },

    isOnlyImage: function(m) {
      var parts = this.getMsgParts(m);
      if (!parts || parts.length !== 1) return false;
      return parts[0].type === 'image';
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin (给 desktop.vue 使用)
// ★★★ 后台引擎 Mixin ★★★
// ============================================================================
export const qqBgMixin = {
  data: function () {
    return {
      qqBgEnabled: false,
      qqBgConnected: false,
      qqBgState: 'idle',
      qqBgStatusMessage: '',
      qqBgConnectTimer: null,
      qqBgReconnectTimer: null,
      qqBgRetryIndex: 0,
      qqBgGeneration: 0,
      _qqBgLoginEcho: '',
      _qqBgLoginSeed: 0,
      _qqBgRecentEcho: '',
      _qqBgRecentTimer: null,
      _qqBgRecentRetries: 0,
      qqBgManualStop: false,
      qqBgAttemptStartedAt: 0,
      qqBgNick: '',
      qqBgUnread: 0,
      
      _qqFgActive: false,
      _qqBgPollMs: 0,
      _qqBgIdleTicks: 0
    };
  },
  beforeDestroy: function () {
    this.stopQQBackground();
    if (typeof $falcon !== 'undefined' && this._qqBgCmdHandler) {
      try { $falcon.off('qqbot_bg_command', this._qqBgCmdHandler); } catch(e) {}
      this._qqBgCmdHandler = null;
    }
  },
  methods: {
    initQQBackground: function (bridgeModule) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_init_background_begin');
      if (!bridgeModule) return;
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;

      var rawQQBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                        : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      this.$qqBgDbase = qqCreateAccountDataBridge(rawQQBgDbase);
      this.$qqBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;

      if (!this.$qqBgDbase) return;

      try {
        var val = this.$qqBgDbase.read('ob_background_mode');
        this.qqBgEnabled = val === true;
      } catch(e) {}

      // ★★★ 新增：未开启后台模式时，强制重置连接状态，防止 DB 残留 ★★★
      if (!this.qqBgEnabled) {
        this.qqBgConnected = false;
      }

      // 恢复持久化桌面消息
      try {
        var saved = this.$qqBgDbase.read('ob_desktop_messages');
        if (Array.isArray(saved) && saved.length > 0) this.desktopMessages = saved;
      } catch(e) {}

      if (this.qqBgEnabled) {
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_start_background_begin');
        this.startQQBackground();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_start_background_end');
      }

      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._qqBgCmdHandler = function (e) {
          self.handleQQBgCommand(e);
        };
        $falcon.on('qqbot_bg_command', this._qqBgCmdHandler);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_init_background_finish', 'enabled=' + this.qqBgEnabled);
    },

    _switchQQBgDataOwner: function (id) {
      var db = this.$qqBgDbase;
      if (!db || typeof db.setOwner !== 'function' || db.owner() === String(id)) return true;
      if (typeof this.flushBgMsgBuffer === 'function' && !this.flushBgMsgBuffer()) return false;
      if (!db.setOwner(id)) return false;
      this._bgMsgBuf = {};
      this._bgChatAgg = {};
      this._bgSeenIds = {};
      this._bgPendingDirectDelivery = {};
      this._bgGroups = null;
      this._bgFriends = null;
      this.qqBgUnread = 0;
      this.desktopMessages = [];
      return true;
    },

    handleQQBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;

      if (payload.action === 'enable_bg') {
        this.qqBgEnabled = true;
        if (this.$qqBgDbase) this.$qqBgDbase.write('ob_background_mode', true);
        this.startQQBackground();
      } else if (payload.action === 'disable_bg') {
        this.qqBgEnabled = false;
        if (this.$qqBgDbase) this.$qqBgDbase.write('ob_background_mode', false);
        this.stopQQBackground();
      } else if (payload.action === 'refresh_bg' || payload.action === 'refresh') {
        if (this.qqBgWs && this.qqBgConnected) {
          try {
            this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
            this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
            var refreshConfig = this.$qqBgDbase && this.$qqBgDbase.read('ob_ws_config');
            if (refreshConfig && qqIsLegacyRelayUrl(refreshConfig.wsUrl)) {
              this.qqBgWs.send(JSON.stringify({ action: '_relay_push', op: 'list', echo: '_relay_push_list' }));
            }
          } catch(e) {}
        }
        this.syncQQBgState();
      } else if (payload.action === 'ws_send') {
        if (this.qqBgWs && this.qqBgConnected && payload.data
            && (!this._qqBgDirectMode || this._qqBgDirectIdentityReady
                || payload.data.action === 'get_login_info')) {
          try { this.qqBgWs.send(JSON.stringify(payload.data)); } catch(e) {}
        }
      } else if (payload.action === 'fg_opened') {
        this._qqFgActive = true;
        // ★改动2: 前台打开时清桌面通知
        this.clearQQDesktopMessages();
        // 立即落盘缓冲消息：前台页面即将读 DB（打开会话/会话列表），
        // 消除缓冲窗口内到达的消息对前台读取的短暂不可见
        this.flushBgMsgBuffer();
        this._qqBgOpenChat = payload.data && payload.data.chatType && payload.data.chatId
          ? payload.data.chatType + '_' + String(payload.data.chatId) : '';
        this._resetQQBgLoopTimers();
        this._pushStateToFg();
        // 重拉 relay 推送规则：连接由后台持有时，规则只落在后台库里，
        // 前台挂载读自己的库读不到（灰点角标消失根因）。重发一次让
        // 响应走 _qqFgActive 分支回传前台。
        if (this.qqBgWs && this.qqBgConnected) {
          try {
            var openedConfig = this.$qqBgDbase && this.$qqBgDbase.read('ob_ws_config');
            if (openedConfig && qqIsLegacyRelayUrl(openedConfig.wsUrl)) {
              this.qqBgWs.send(JSON.stringify({ action: '_relay_push', op: 'list', echo: '_relay_push_list' }));
            }
          } catch(e) {}
        }
      } else if (payload.action === 'fg_closed') {
        this._qqFgActive = false;
        this._qqBgOpenChat = '';
        this._resetQQBgLoopTimers();
      } else if (payload.action === 'chat_selected') {
        this.flushBgMsgBuffer();
        this._qqBgOpenChat = payload.data && payload.data.chatType && payload.data.chatId
          ? payload.data.chatType + '_' + String(payload.data.chatId) : '';
      } else if (payload.action === 'connect') {
        this.qqBgEnabled = true;
        if (this.$qqBgDbase) {
          try { this.$qqBgDbase.write('ob_background_mode', true); } catch(e) {}
        }
        if (payload.data) {
          if (this.$qqBgDbase) {
            try {
              var config = this.$qqBgDbase.read('ob_ws_config') || {};
              if (payload.data.wsUrl) config.wsUrl = payload.data.wsUrl;
              if (payload.data.wsToken !== undefined) config.wsToken = payload.data.wsToken;
              this.$qqBgDbase.write('ob_ws_config', config);
            } catch(e) {}
          }
        }
        this.startQQBackground();
      } else if (payload.action === 'disconnect') {
        this.stopQQBackground();
      }
    },

    // ★改动3: 清除桌面QQ通知
    clearQQDesktopMessages: function () {
      this.qqBgUnread = 0;
      this.syncQQBgState();
      clearDesktopNotifications(this, 'qq');
    },

    _pushStateToFg: function () {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_state', {
        connectionUrl: String(this._qqBgConnectionUrl || ''),
        identityReady: !this._qqBgDirectMode || this._qqBgDirectIdentityReady === true,
        connected: this.qqBgConnected,
        state: this.qqBgState,
        statusMessage: this.qqBgStatusMessage,
        retryCount: this.qqBgRetryIndex,
        nick: this.qqBgNick,
        selfId: this._qqBgDirectMode && !this._qqBgDirectIdentityReady ? '' : this.$qqBgDbase ? (typeof this.$qqBgDbase.owner === 'function'
          ? this.$qqBgDbase.owner() : (this.$qqBgDbase.read('ob_ws_config') || {}).selfId || '') : ''
      });
    },

    _pushMsgToFg: function (chatType, chatId, chatName, msgObj, options) {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      qqPushBgEvent(this, {
        type: 'new_message',
        chatType: chatType,
        chatId: chatId,
        chatName: chatName,
        message: msgObj,
        history: !!(options && options.history),
        countUnread: !!(options && options.countUnread)
      });
    },

    _pushListToFg: function (listType, data) {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      qqPushBgEvent(this, {
        type: listType,
        data: data
      });
    },

    // relay 回执协议：连接 URL 自动补 ack=1（与 qqbotMixin 同逻辑，qqBgMixin 独立使用）
    ensureRelayAckParam: function (url) {
      var s = String(url || '');
      if (!qqIsLegacyRelayUrl(s)) return s;
      if (/[?&]ack=1([&#]|$)/i.test(s)) return s;
      return s + (s.indexOf('?') > -1 ? '&' : '?') + 'ack=1';
    },

    startQQBackground: function () {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_startQQBackground_enter');
      if (!this.$qqBgFetch || !this.$qqBgDbase) {
        this.qqBgState = 'network_error';
        this.qqBgStatusMessage = '后台连接组件不可用';
        return;
      }
      this.stopQQBackground(false);
      this._qqSyncPending = null;
      this._qqBgSyncReadyInstanceId = '';

      try {
        var config = this.$qqBgDbase.read('ob_ws_config');
        if (!config || !/^wss?:\/\//i.test(String(config.wsUrl || '').trim())) {
          this.qqBgState = 'config_error';
          this.qqBgStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
          this.syncQQBgState();
          this._pushStateToFg();
          return;
        }
        this._qqBgConnectionUrl = String(config.wsUrl || '').trim();
        if (config.source === 'account' && /^\d+$/.test(String(config.selfId || ''))
            && !this._switchQQBgDataOwner(String(config.selfId))) {
          this.qqBgState = 'storage_error';
          this.qqBgStatusMessage = '切换 QQ 账号前的旧消息尚未落盘';
          this.scheduleQQBgReconnect();
          return;
        }

        var url = qqAccountSyncUrl(this.ensureRelayAckParam(String(config.wsUrl).trim()), this.$qqBgDbase);
        if (config.wsToken) {
          if (!/[?&]access_token=/i.test(url)) url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + encodeURIComponent(config.wsToken);
        }

        if (!this.$qqBgFetch.WebSocket) {
          this.qqBgState = 'network_error';
          this.qqBgStatusMessage = 'WebSocket 组件不可用';
          return;
        }
        this.qqBgManualStop = false;
        this.qqBgState = this.qqBgRetryIndex > 0 ? 'reconnecting' : 'connecting';
        this.qqBgStatusMessage = '';
        this.qqBgAttemptStartedAt = Date.now();
        this.recordQQBgConnection('background_connect', '', 0);
        var generation = ++this.qqBgGeneration;
        // 与前台相同：open 事件可能晚于第一条消息，先确定直连身份门禁。
        this._qqBgDirectMode = config.source !== 'account' && !qqIsLegacyRelayUrl(config.wsUrl);
        this._qqBgDirectIdentityReady = !this._qqBgDirectMode;
        this.qqBgWs = new this.$qqBgFetch.WebSocket(url, [], { verifySSL: true });
        this.qqBgConnected = false;
        this.qqBgNick = config.selfNick || '';
        this._qqBgIdleTicks = 0;
        this._qqBgPushBound = false;
        this._resetQQBgLoopTimers();
        var self = this;
        this.qqBgConnectTimer = setTimeout(function () {
          self.qqBgConnectTimer = null;
          if (generation !== self.qqBgGeneration || self.qqBgConnected || self.qqBgManualStop) return;
          self.qqBgState = 'timeout';
          self.qqBgStatusMessage = '后台连接超过 10 秒未完成';
          self.recordQQBgConnection('background_timeout', 'timeout', self.qqBgAttemptStartedAt);
          self.stopQQBackground(false);
          self.scheduleQQBgReconnect();
        }, 10000);
        this.syncQQBgState();
        this._pushStateToFg();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_startQQBackground_socket_created');
      } catch(e) {
        this.qqBgState = 'network_error';
        this.qqBgStatusMessage = '后台连接创建失败';
        this.scheduleQQBgReconnect();
      }
    },

    _resetQQBgLoopTimers: function () {
      if (this.qqBgWsTimer) { clearInterval(this.qqBgWsTimer); this.qqBgWsTimer = null; }
      if (!this.qqBgWs) {
        this._qqBgPollMs = 0;
        this._qqBgIdleTicks = 0;
        this._qqBgPushBound = false;
        return;
      }

      // 原生推送下前后台不再需要区分间隔，这里整个调用退化成空操作
      if (typeof this.qqBgWs.setEventCallback === 'function') {
        if (this._qqBgPushBound) return;
        var that = this;
        var socket = this.qqBgWs;
        this.qqBgWs.setEventCallback(function (events) {
          if (that.qqBgWs === socket) that._consumeQQBgEvents(events, undefined, socket);
        });
        this._qqBgPushBound = true;
        this._qqBgPollMs = 0;
        return;
      }

      var pollMs = this._qqFgActive ? 120 : 400;
      this._qqBgPollMs = pollMs;
      var self = this;
      this.qqBgWsTimer = setInterval(function() { self.pollQQBg(); }, pollMs);
    },

    stopQQBackground: function (manual) {
      if (this._qqBgNapcatTimer) { clearTimeout(this._qqBgNapcatTimer); this._qqBgNapcatTimer = null; }
      if (this._qqBgNapcatLoginTimer) { clearTimeout(this._qqBgNapcatLoginTimer); this._qqBgNapcatLoginTimer = null; }
      this._qqBgLoginEcho = '';
      if (this._qqBgRecentTimer) { clearTimeout(this._qqBgRecentTimer); this._qqBgRecentTimer = null; }
      this._qqBgRecentEcho = '';
      if (this._qqBgPreloginTimer) { clearTimeout(this._qqBgPreloginTimer); this._qqBgPreloginTimer = null; }
      this._qqBgPreloginMessages = [];
      this._qqBgDirectIdentityReady = false;
      this._qqBgNapcatRecovery = null;
      if (manual !== false) {
        this.qqBgManualStop = true;
        this.qqBgState = 'stopped';
        this.qqBgGeneration += 1;
      }
      if (this.qqBgConnectTimer) { clearTimeout(this.qqBgConnectTimer); this.qqBgConnectTimer = null; }
      if (this.qqBgReconnectTimer) { clearTimeout(this.qqBgReconnectTimer); this.qqBgReconnectTimer = null; }
      if (this.qqBgWsTimer) { clearInterval(this.qqBgWsTimer); this.qqBgWsTimer = null; }
      this._qqBgPollMs = 0;
      this._qqBgIdleTicks = 0;
      this._qqBgPushBound = false;
      if (this.qqBgWs) {
        try { this.qqBgWs.close(); } catch(e) {}
        try { this.qqBgWs.destroy(); } catch(e) {}
        this.qqBgWs = null;
      }
      this.qqBgConnected = false;
      this.syncQQBgState();
      this._pushStateToFg();
      this.flushQQBgConnectionRecords();
      this.flushBgMsgBuffer();
    },

    scheduleQQBgReconnect: function () {
      if (!this.qqBgEnabled || this.qqBgManualStop || this.qqBgState === 'auth_error' || this.qqBgReconnectTimer) return;
      var delays = [1000, 2000, 5000, 10000, 30000];
      var delay = delays[Math.min(this.qqBgRetryIndex, delays.length - 1)];
      this.qqBgRetryIndex += 1;
      this.qqBgState = 'reconnecting';
      this.recordQQBgConnection('background_reconnect', this.qqBgStatusMessage ? 'network_error' : '', 0);
      var generation = this.qqBgGeneration;
      var self = this;
      this.qqBgReconnectTimer = setTimeout(function () {
        self.qqBgReconnectTimer = null;
        if (generation !== self.qqBgGeneration || self.qqBgManualStop || !self.qqBgEnabled) return;
        self.startQQBackground();
      }, delay);
      this.syncQQBgState();
      this._pushStateToFg();
    },

    markQQBgConnected: function () {
      if (this.qqBgConnectTimer) { clearTimeout(this.qqBgConnectTimer); this.qqBgConnectTimer = null; }
      this.qqBgConnected = true;
      this.qqBgState = 'connected';
      this.qqBgStatusMessage = '';
      this.qqBgRetryIndex = 0;
      this.recordQQBgConnection('background_connected', '', this.qqBgAttemptStartedAt);
      var accountMode = !!qqAccountSyncConfig(this.$qqBgDbase);
      var config = null;
      try { config = this.$qqBgDbase ? this.$qqBgDbase.read('ob_ws_config') : null; } catch (e) {}
      this._qqBgDirectMode = !!(!accountMode && config && !qqIsLegacyRelayUrl(config.wsUrl));
      if (this._qqBgDirectMode && (!this.$qqBgDbase || typeof this.$qqBgDbase.flush !== 'function')) {
        this.qqBgStatusMessage = '存储桥接库不支持同步落盘，断电可能丢失最近消息';
      }
      this._qqBgDirectIdentityReady = !this._qqBgDirectMode;
      this._qqBgLoginEcho = 'bg_login_' + this.qqBgGeneration + '_' + (++this._qqBgLoginSeed);
      if (this._qqBgRecentTimer) { clearTimeout(this._qqBgRecentTimer); this._qqBgRecentTimer = null; }
      this._qqBgRecentEcho = '';
      this._qqBgRecentRetries = 0;
      this._qqBgRecentExpand = false;
      try {
        this.qqBgWs.send(JSON.stringify({ action: 'get_login_info', echo: this._qqBgLoginEcho }));
        if (!this._qqBgDirectMode) {
          this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
          this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
        }
        if (!accountMode && config && qqIsLegacyRelayUrl(config.wsUrl)) {
          this.qqBgWs.send(JSON.stringify({ action: '_relay_history', params: { limit: 200 }, echo: '_relay_history' }));
          this.qqBgWs.send(JSON.stringify({ action: '_relay_push', op: 'list', echo: '_relay_push_list' }));
        }
      } catch(e) {}
      if (accountMode && this._qqBgSyncReadyInstanceId) this.startQQBgMessageSync(this._qqBgSyncReadyInstanceId);
      // 直连补拉等待本次 get_login_info 回包，避免沿用旧配置的 QQ 号和旧水位。
      if (!accountMode && config && !qqIsLegacyRelayUrl(config.wsUrl)) this._scheduleQQBgNapcatLoginRetry();
      this.syncQQBgState();
      this._pushStateToFg();
    },

    _scheduleQQBgNapcatLoginRetry: function () {
      if (this._qqBgNapcatLoginTimer) return;
      var generation = this.qqBgGeneration;
      var self = this;
      this._qqBgNapcatLoginTimer = setTimeout(function () {
        self._qqBgNapcatLoginTimer = null;
        if (!self.qqBgConnected || generation !== self.qqBgGeneration || self._qqBgNapcatRecovery) return;
        if (!self._qqBgLoginEcho) self._qqBgLoginEcho = 'bg_login_' + generation + '_' + (++self._qqBgLoginSeed);
        try { self.qqBgWs.send(JSON.stringify({ action: 'get_login_info', echo: self._qqBgLoginEcho })); } catch (e) {}
        self._scheduleQQBgNapcatLoginRetry();
      }, 8000);
    },

    _drainQQBgPreloginMessages: function () {
      if (!this.qqBgConnected || !this._qqBgDirectIdentityReady) return false;
      var pending = this._qqBgPreloginMessages || [];
      var done = 0;
      while (done < pending.length) {
        var event = pending[done];
        try {
          if (event.post_type === 'message' || event.post_type === 'message_sent') {
            if (!qqResolveOneBotMessageRoute(event, this._getBgSelfId())) {
              // 协议无效事件不会因重试变好；不要让它永久堵住后续有效消息。
              this.qqBgStatusMessage = '已跳过一条无法识别的 NapCat 消息';
              done++;
              continue;
            }
            if (this.handleQQBgMessage(event) !== true) break;
          } else if (event.post_type === 'message_batch') {
            if (this.handleQQBgBatch(event) !== true) break;
          }
          else if (event.post_type === 'notice') this.handleQQNotice(event);
          else if (event.post_type === 'request') this.handleQQBgRequest(event);
        } catch (e) {
          break;
        }
        done++;
      }
      if (done && this.flushBgMsgBuffer()) pending.splice(0, done);
      if (!pending.length) {
        if (this._qqBgPreloginTimer) { clearTimeout(this._qqBgPreloginTimer); this._qqBgPreloginTimer = null; }
        return true;
      }
      if (!this._qqBgPreloginTimer) {
        var self = this;
        this._qqBgPreloginTimer = setTimeout(function () {
          self._qqBgPreloginTimer = null;
          self._drainQQBgPreloginMessages();
        }, 3000);
      }
      return false;
    },

    _queueQQBgPendingDirectEvent: function (data) {
      if (!this._qqBgPreloginMessages) this._qqBgPreloginMessages = [];
      var newlyOverflowed = false;
      if (this._qqBgPreloginMessages.length >= 2000) {
        this._qqBgPreloginMessages.shift();
        newlyOverflowed = !this._qqBgPreloginOverflow;
        this._qqBgPreloginOverflow = true;
        this.qqBgStatusMessage = '待处理消息缓冲已满，历史完整性未确认';
      }
      this._qqBgPreloginMessages.push(data);
      if (this._qqBgDirectIdentityReady) this._drainQQBgPreloginMessages();
      if (newlyOverflowed && this._qqBgDirectIdentityReady && this._qqBgNapcatRecovery
          && !this._qqBgRecentEcho && typeof this._requestQQBgRecentContacts === 'function') {
        this._requestQQBgRecentContacts();
      }
    },

    startQQBgNapcatRecovery: function () {
      if (!this.$qqBgDbase || !this.qqBgConnected) return false;
      if (this._qqBgNapcatTimer) { clearTimeout(this._qqBgNapcatTimer); this._qqBgNapcatTimer = null; }
      if (this._qqBgRecentTimer) { clearTimeout(this._qqBgRecentTimer); this._qqBgRecentTimer = null; }
      this._qqBgRecentEcho = '';
      this._qqBgRecentRetries = 0;
      this._qqBgRecentExpand = false;
      var selfId = this._getBgSelfId();
      if (!selfId) return false;
      var chats;
      try { chats = this.$qqBgDbase.read('ob_chat_list'); } catch (e) { return false; }
      if (chats === null || chats === undefined) chats = [];
      if (!Array.isArray(chats)) return false;
      var queue = [];
      var seen = {};
      for (var i = 0; i < chats.length; i++) {
        var chat = chats[i];
        if (!chat || (chat.type !== 'private' && chat.type !== 'group') || !/^\d+$/.test(String(chat.id || ''))) continue;
        var key = chat.type + '_' + chat.id;
        if (seen[key]) continue;
        seen[key] = true;
        var markKey = 'ob_napcat_recovered_' + selfId + '_' + key;
        var mark = null;
        try { mark = this.$qqBgDbase.read(markKey); } catch (e) {}
        queue.push({ type: chat.type, id: String(chat.id), cursor: '0', page: 0, failures: 0,
          markKey: markKey, stopSeq: mark && /^\d+$/.test(String(mark.topSeq || '')) ? String(mark.topSeq) : '0',
          topSeq: '0', lastTime: Number(chat.lastTime || 0), baseline: !Number(chat.lastTime || 0) });
      }
      this._qqBgNapcatRecovery = { generation: this.qqBgGeneration, queue: queue, seen: seen, pending: null, seed: 0 };
      this._nextQQBgNapcatRecovery();
      return true;
    },

    _requestQQBgRecentContacts: function () {
      var state = this._qqBgNapcatRecovery;
      if (!state || !this.qqBgConnected || !this._qqBgDirectIdentityReady
          || state.generation !== this.qqBgGeneration) return;
      var echo = 'bg_recent_contacts_' + state.generation + '_' + (++state.seed);
      this._qqBgRecentEcho = echo;
      var recentCount = this._qqBgPreloginOverflow || this._qqBgRecentExpand ? 5000 : 100;
      this._qqBgRecentRequestedCount = recentCount;
      try {
        this.qqBgWs.send(JSON.stringify({ action: 'get_recent_contact',
          params: { count: recentCount }, echo: echo }));
      } catch (e) { this._retryQQBgRecentContacts(); return; }
      var self = this;
      this._qqBgRecentTimer = setTimeout(function () {
        if (self._qqBgNapcatRecovery !== state || self._qqBgRecentEcho !== echo) return;
        self._qqBgRecentTimer = null;
        self._retryQQBgRecentContacts();
      }, 12000);
    },

    _retryQQBgRecentContacts: function () {
      if (this._qqBgRecentTimer) clearTimeout(this._qqBgRecentTimer);
      this._qqBgRecentTimer = null;
      this._qqBgRecentEcho = '';
      var state = this._qqBgNapcatRecovery;
      if (!state || !this.qqBgConnected || !this._qqBgDirectIdentityReady
          || state.generation !== this.qqBgGeneration) return;
      this._qqBgRecentRetries = (this._qqBgRecentRetries || 0) + 1;
      var delay = Math.min(300000, 2000 * Math.pow(2, Math.min(this._qqBgRecentRetries - 1, 18)));
      var self = this;
      this._qqBgRecentTimer = setTimeout(function () {
        self._qqBgRecentTimer = null;
        if (self._qqBgNapcatRecovery === state) self._requestQQBgRecentContacts();
      }, delay);
    },

    handleQQBgRecentContacts: function (packet) {
      var state = this._qqBgNapcatRecovery;
      if (!state || !this._qqBgRecentEcho || String(packet.echo) !== this._qqBgRecentEcho) return false;
      if (this._qqBgRecentTimer) clearTimeout(this._qqBgRecentTimer);
      this._qqBgRecentTimer = null;
      this._qqBgRecentEcho = '';
      if (!isOneBotSuccess(packet) || !Array.isArray(packet.data)) {
        this._retryQQBgRecentContacts();
        return false;
      }
      this._qqBgRecentRetries = 0;
      var capped = packet.data.length >= this._qqBgRecentRequestedCount;
      if (capped && this._qqBgRecentRequestedCount < 5000) this._qqBgRecentExpand = true;
      if (this._qqBgPreloginOverflow) {
        this.qqBgStatusMessage = this._qqBgRecentRequestedCount < 5000
          ? '待处理消息曾溢出，正在扩大 NapCat 补拉范围'
          : (capped
            ? '待处理消息曾溢出，最近会话列表已达到上限，完整性未确认'
            : '待处理消息曾溢出，已扩大补拉范围，请核对历史完整性');
        this.syncQQBgState();
        this._pushStateToFg();
      } else if (capped) {
        this.qqBgStatusMessage = this._qqBgRecentRequestedCount < 5000
          ? 'NapCat 最近会话触及 100 条上限，正在扩大补拉范围'
          : 'NapCat 最近会话触及 5000 条上限，历史完整性未确认';
        this.syncQQBgState();
        this._pushStateToFg();
      } else if (/^NapCat 最近会话/.test(String(this.qqBgStatusMessage || ''))) {
        this.qqBgStatusMessage = '';
        this.syncQQBgState();
        this._pushStateToFg();
      }
      var selfId = this._getBgSelfId();
      for (var i = 0; i < packet.data.length; i++) {
        var recent = packet.data[i];
        if (!recent) continue;
        var type = Number(recent.chatType) === 2 ? 'group' : (Number(recent.chatType) === 1 ? 'private' : '');
        var id = String(recent.peerUin || '');
        if (!type || !/^\d+$/.test(id) || id === selfId) continue;
        var key = type + '_' + id;
        if (state.seen[key]) continue;
        state.seen[key] = true;
        var markKey = 'ob_napcat_recovered_' + selfId + '_' + key;
        var mark = null;
        try { mark = this.$qqBgDbase.read(markKey); } catch (e) {}
        state.queue.push({ type: type, id: id, cursor: '0', page: 0, failures: 0,
          markKey: markKey, stopSeq: mark && /^\d+$/.test(String(mark.topSeq || '')) ? String(mark.topSeq) : '0',
          topSeq: '0', lastTime: 0, baseline: true });
      }
      this._nextQQBgNapcatRecovery();
      if ((this._qqBgPreloginOverflow || this._qqBgRecentExpand)
          && this._qqBgRecentRequestedCount < 5000) {
        this._requestQQBgRecentContacts();
      }
      return true;
    },

    _nextQQBgNapcatRecovery: function () {
      var state = this._qqBgNapcatRecovery;
      if (!state || !this.qqBgConnected || state.generation !== this.qqBgGeneration || state.pending || !state.queue.length) return;
      var chat = state.queue[0];
      var echo = 'bg_napcat_hist_' + state.generation + '_' + (++state.seed);
      var params = { count: 50, message_seq: chat.cursor };
      params[chat.type === 'group' ? 'group_id' : 'user_id'] = chat.id;
      try {
        this.qqBgWs.send(JSON.stringify({ action: chat.type === 'group' ? 'get_group_msg_history' : 'get_friend_msg_history', params: params, echo: echo }));
      } catch (e) { return this._retryQQBgNapcatRecovery(); }
      state.pending = echo;
      var self = this;
      this._qqBgNapcatTimer = setTimeout(function () {
        self._qqBgNapcatTimer = null;
        if (self._qqBgNapcatRecovery === state && state.pending === echo) self._retryQQBgNapcatRecovery();
      }, 12000);
    },

    _retryQQBgNapcatRecovery: function () {
      var state = this._qqBgNapcatRecovery;
      if (!state || !state.queue.length) return;
      if (!/^NapCat 历史/.test(String(this.qqBgStatusMessage || ''))) {
        this.qqBgStatusMessage = 'NapCat 历史补拉失败，稍后重试';
      }
      try { this.syncQQBgState(); this._pushStateToFg(); } catch (e) {}
      if (this._qqBgNapcatTimer) { clearTimeout(this._qqBgNapcatTimer); this._qqBgNapcatTimer = null; }
      state.pending = null;
      var chat = state.queue.shift();
      chat.failures++;
      state.queue.push(chat);
      var self = this;
      this._qqBgNapcatTimer = setTimeout(function () {
        self._qqBgNapcatTimer = null;
        if (self._qqBgNapcatRecovery === state) self._nextQQBgNapcatRecovery();
      }, Math.min(30000, 1000 * Math.pow(2, Math.min(chat.failures, 5))));
    },

    _archiveQQBgNapcatPage: function (chat, seq, messages) {
      return qqbotMixin.methods._archiveHistoryPage.call({
        $qqDbase: this.$qqBgDbase, dbInitialized: true
      }, chat.type, chat.id, seq, messages);
    },

    handleQQBgNapcatHistory: function (packet) {
      var state = this._qqBgNapcatRecovery;
      if (!state || !state.pending || String(packet.echo) !== state.pending || !state.queue.length) return false;
      if (this._qqBgNapcatTimer) { clearTimeout(this._qqBgNapcatTimer); this._qqBgNapcatTimer = null; }
      state.pending = null;
      if (!isOneBotSuccess(packet) || !packet.data || !Array.isArray(packet.data.messages)) {
        this._retryQQBgNapcatRecovery();
        return true;
      }
      var chat = state.queue[0];
      var items = qqNormalizeNapCatHistory(packet.data.messages, this._getBgSelfId());
      if (items.length !== packet.data.messages.length) {
        this.qqBgStatusMessage = 'NapCat 历史回包有无法识别的消息，补拉未完成';
        this._retryQQBgNapcatRecovery();
        return true;
      }
      for (var validIndex = 0; validIndex < items.length; validIndex++) {
        if (items[validIndex].chatType !== chat.type || items[validIndex].chatId !== chat.id) {
          this.qqBgStatusMessage = 'NapCat 历史回包会话不匹配，补拉未完成';
          this._retryQQBgNapcatRecovery();
          return true;
        }
      }
      var minSeq = '0';
      var oldestKnownSeq = '0';
      var oldestNewSeq = '0';
      var archiveMessages = [];
      var maxSeq = '0';
      var dbKey = 'ob_msg_' + chat.type + '_' + chat.id;
      try {
        var persisted = this.$qqBgDbase.read(dbKey);
        if (persisted === null || persisted === undefined) persisted = [];
        if (!Array.isArray(persisted)) throw new Error('history message table is invalid');
        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          if (item.chatType !== chat.type || item.chatId !== chat.id) continue;
          var p = item.packet;
          var candidate = { msgId: p.message_id, senderId: p.sender_id, time: p.time,
            fingerprint: oneBotMessageFingerprint(p.message) };
          archiveMessages.push({ schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
            msgId: p.message_id === undefined || p.message_id === null ? null : String(p.message_id),
            senderId: String(p.sender_id), senderName: p.sender_name,
            text: this.qqExtractText(p.message), parts: this.qqParseMessageParts(p.message, p),
            time: p.time, isSelf: String(p.sender_id) === String(this._getBgSelfId()),
            rawMessage: p.message, rawPacket: p, fingerprint: candidate.fingerprint });
          if (qqIsDuplicateHistoryMessage(persisted, candidate)) {
            if (qqCompareHistorySeq(item.seq, '0') > 0
                && (oldestKnownSeq === '0' || qqCompareHistorySeq(item.seq, oldestKnownSeq) < 0)) oldestKnownSeq = item.seq;
          } else {
            if (qqCompareHistorySeq(item.seq, '0') > 0
                && (oldestNewSeq === '0' || qqCompareHistorySeq(item.seq, oldestNewSeq) < 0)) oldestNewSeq = item.seq;
            var event = { post_type: 'message', message_type: chat.type, message_id: p.message_id,
              user_id: p.sender_id, time: p.time, message: p.message,
              sender: { user_id: p.sender_id, nickname: p.sender_name } };
            if (chat.type === 'group') event.group_id = chat.id;
            else event.target_id = chat.id;
            if (this.handleQQBgMessage(event, { countUnread: !chat.baseline && Number(p.time || 0) >= chat.lastTime,
              suppressNotice: true, history: true }) !== true) throw new Error('history message buffer failed');
          }
          if (qqCompareHistorySeq(item.seq, '0') > 0 && (minSeq === '0' || qqCompareHistorySeq(item.seq, minSeq) < 0)) minSeq = item.seq;
          if (qqCompareHistorySeq(item.seq, maxSeq) > 0) maxSeq = item.seq;
        }
        if (archiveMessages.length && !this._archiveQQBgNapcatPage(chat, minSeq, archiveMessages)) {
          throw new Error('history archive failed');
        }
        if (!this.flushBgMsgBuffer(archiveMessages)) throw new Error('history persistence failed');
      } catch (e) {
        this._retryQQBgNapcatRecovery();
        return true;
      }
      var advancing = chat.cursor === '0' || (minSeq !== '0' && qqCompareHistorySeq(minSeq, chat.cursor) < 0);
      if (chat.topSeq === '0' && maxSeq !== '0') chat.topSeq = maxSeq;
      // 同一页可能先含在线期间已收到的新消息，再含更早的离线缺口；
      // 只有已存消息位于本页所有新增消息之前，才能视为连续重叠并停止。
      var overlapped = chat.stopSeq !== '0'
        ? (minSeq !== '0' && qqCompareHistorySeq(minSeq, chat.stopSeq) <= 0)
        : (oldestKnownSeq !== '0' && (oldestNewSeq === '0' || qqCompareHistorySeq(oldestKnownSeq, oldestNewSeq) <= 0));
      if (items.length && !overlapped && minSeq !== '0' && advancing) {
        chat.cursor = minSeq;
        chat.page++;
      } else {
        if (chat.stopSeq !== '0' && !overlapped) {
          this.qqBgStatusMessage = 'NapCat 历史在旧水位前中断，缺口未恢复，正在重试';
          this._retryQQBgNapcatRecovery();
          return true;
        }
        if (items.length && !overlapped && (minSeq === '0' || !advancing)
            && oldestKnownSeq === '0') {
          this._retryQQBgNapcatRecovery();
          return true;
        }
        if (chat.topSeq !== '0') {
          try {
            if (this.$qqBgDbase.write(chat.markKey, { topSeq: chat.topSeq, updatedAt: Date.now() }) === false
                || String((this.$qqBgDbase.read(chat.markKey) || {}).topSeq) !== chat.topSeq
                || !qqFlushStorageKey(this.$qqBgDbase, chat.markKey)) {
              throw new Error('recovery watermark write failed');
            }
          } catch (e) {
            this._retryQQBgNapcatRecovery();
            return true;
          }
        }
        state.queue.shift();
      }
      if (!state.queue.length && /^NapCat 历史/.test(String(this.qqBgStatusMessage || ''))) {
        this.qqBgStatusMessage = '';
        try { this.syncQQBgState(); this._pushStateToFg(); } catch (e) {}
      }
      this._nextQQBgNapcatRecovery();
      return true;
    },

    pollQQBg: function () {
      if (!this.qqBgWs) return;
      var socket = this.qqBgWs;
      var events = [];
      try { events = socket.poll() || []; } catch (e) { return; }
      if (this.qqBgWs !== socket) return;
      if (events.length > 0) this._qqBgIdleTicks = 0;
      else this._qqBgIdleTicks += 1;
      var shouldCheckState = events.length > 0 || !this.qqBgConnected || (this._qqBgIdleTicks % 4 === 0);
      this._consumeQQBgEvents(events, shouldCheckState, socket);
    },

    _consumeQQBgEvents: function (events, checkState, socket) {
      var activeSocket = socket || this.qqBgWs;
      if (!activeSocket || this.qqBgWs !== activeSocket) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          if (this.qqBgWs !== activeSocket) return;
          this.handleQQBgEvent(events[i]);
        }
        if (checkState === false) return;
        if (this.qqBgWs !== activeSocket) return;
        var st = activeSocket.getReadyState();
        if (st === 1 && !this.qqBgConnected) {
          this.markQQBgConnected();
        } else if (st === 3) {
          this.qqBgConnected = false;
          this.syncQQBgState();
          this._pushStateToFg();
          this.scheduleQQBgReconnect();
        }
      } catch(e) {}
    },

    handleQQBgEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.qqBgConnected) this.markQQBgConnected(); return; }
      if (evt.type === 'error') {
        this.qqBgState = 'network_error';
        this.qqBgStatusMessage = '后台 WebSocket 握手或网络错误';
        return;
      }
      if (evt.type === 'close') {
        this.qqBgConnected = false;
        this._qqBgLoginEcho = '';
        if (Number(evt.code) === 1008 || Number(evt.code) === 4001 || Number(evt.code) === 4003) {
          this.qqBgState = 'auth_error';
          this.qqBgStatusMessage = '服务端拒绝令牌';
          this.qqBgManualStop = true;
          this.recordQQBgConnection('background_closed', 'auth_error', this.qqBgAttemptStartedAt);
        } else {
          this.qqBgState = 'network_error';
          this.scheduleQQBgReconnect();
        }
        this.syncQQBgState();
        this._pushStateToFg();
        return;
      }
      if (evt.type !== 'message' || !evt.data) return;
      try {
        var data = JSON.parse(evt.data);
        if (data.type === 'device_ready' && qqAccountSyncConfig(this.$qqBgDbase)) {
          this._qqBgSyncReadyInstanceId = String(data.instance_id || '');
          if (this.qqBgConnected) this.startQQBgMessageSync(this._qqBgSyncReadyInstanceId);
          return;
        }
        if (data.type === 'message_sync_batch') return this.handleQQBgMessageSyncBatch(data);
        if (data.echo && String(data.echo).indexOf('bg_napcat_hist_') === 0) return this.handleQQBgNapcatHistory(data);
        if (data.echo && String(data.echo).indexOf('bg_login_') === 0) {
          if (!this.qqBgConnected || String(data.echo) !== this._qqBgLoginEcho
              || !isOneBotSuccess(data) || !data.data
              || !/^\d+$/.test(String(data.data.user_id || ''))) return;
          this.qqBgNick = data.data.nickname || '';
          var selfId = String(data.data.user_id || '');
          if (typeof this._switchQQBgDataOwner === 'function' && !this._switchQQBgDataOwner(selfId)) {
            this.qqBgStatusMessage = '切换 QQ 账号前的旧消息尚未落盘，正在重试';
            this._scheduleQQBgNapcatLoginRetry();
            return;
          }
          var persistedLogin = false;
          if (this.$qqBgDbase) {
            try {
              var config = this.$qqBgDbase.read('ob_ws_config') || {};
              config.selfId = selfId;
              config.selfNick = this.qqBgNick;
              if (this.$qqBgDbase.write('ob_ws_config', config) === false
                  || String((this.$qqBgDbase.read('ob_ws_config') || {}).selfId || '') !== selfId) {
                throw new Error('login identity write failed');
              }
              if (!qqStoreVerifiedIdentity(this.$qqBgDbase, selfId, config.wsUrl, config.wsToken)) {
                throw new Error('login identity marker write failed');
              }
              this._bgSelfId = selfId;
              this._bgSelfIdAt = Date.now();
              persistedLogin = true;
            } catch(e) {}
          }
          if (persistedLogin) this._qqBgLoginEcho = '';
          this.syncQQBgState();
          this._pushStateToFg();
          var directConfig = null;
          try { directConfig = this.$qqBgDbase.read('ob_ws_config'); } catch (e) {}
          if (this.qqBgConnected && persistedLogin && selfId && directConfig && directConfig.source !== 'account'
              && !qqIsLegacyRelayUrl(directConfig.wsUrl)) {
            this._qqBgDirectIdentityReady = true;
            try {
              this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
              this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
            } catch (e) {}
            this._drainQQBgPreloginMessages();
            if (this.startQQBgNapcatRecovery()) {
              if (this._qqBgNapcatLoginTimer) { clearTimeout(this._qqBgNapcatLoginTimer); this._qqBgNapcatLoginTimer = null; }
              this._requestQQBgRecentContacts();
            }
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('bg_recent_contacts_') === 0) {
          this.handleQQBgRecentContacts(data);
          return;
        }
        if (data.echo && String(data.echo).indexOf('send_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, {
              type: 'send_ack',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('custom_faces_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, {
              type: 'custom_face_list',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('forward_msgs_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, {
              type: 'forward_msg_list',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('histpull_') === 0) {
          // 前台发起的聊天记录拉取回包，转回前台对比合并
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, {
              type: 'history_pull',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('group_members_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, { type: 'group_members', packet: data });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('memberop_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, { type: 'member_op', packet: data });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('addreqop_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, { type: 'add_req_op', packet: data });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('stranger_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            qqPushBgEvent(this, { type: 'stranger_info', packet: data });
          }
          return;
        }
        if (data.post_type === 'message_batch') { this.handleQQBgBatch(data); return; }
        if (data.post_type === 'message' || data.post_type === 'message_sent'
            || data.post_type === 'notice' || data.post_type === 'request') {
          if (this._qqBgDirectMode && (!this._qqBgDirectIdentityReady
              || (this._qqBgPreloginMessages && this._qqBgPreloginMessages.length))) {
            qqBgMixin.methods._queueQQBgPendingDirectEvent.call(this, data);
            return true;
          }
          if (data.post_type === 'notice') { this.handleQQNotice(data); return true; }
          if (data.post_type === 'request') { this.handleQQBgRequest(data); return true; }
          var handledMessage = this.handleQQBgMessage(data);
          if (handledMessage !== true && this._qqBgDirectMode) {
            qqBgMixin.methods._queueQQBgPendingDirectEvent.call(this, data);
          }
          return handledMessage;
        }
        if (data.post_type === 'relay') { this.handleQQBgRelay(data); return; }
        if (data.echo) { this.handleQQBgEcho(data); return; }
      } catch(e) { return false; }
    },

    startQQBgMessageSync: function (instanceId) {
      var self = this;
      return qqRequestAccountSync(this, this.$qqBgDbase, instanceId, function (packet) {
        if (!self.qqBgWs || !self.qqBgConnected) return false;
        try { self.qqBgWs.send(JSON.stringify(packet)); return true; } catch (e) { return false; }
      });
    },

    handleQQBgMessageSyncBatch: function (packet) {
      var self = this;
      var ok = qqHandleAccountSyncBatch(this, this.$qqBgDbase, packet,
        function (request) {
          if (!self.qqBgWs || !self.qqBgConnected) return false;
          try { self.qqBgWs.send(JSON.stringify(request)); return true; } catch (e) { return false; }
        },
        function (event) {
          var message = event.post_type === 'message_sent'
            ? Object.assign({}, event, { post_type: 'message' }) : event;
          if (message.post_type !== 'message') return true;
          try { return self.handleQQBgMessage(message) === true; } catch (e) { return false; }
        },
        function () { return self.flushBgMsgBuffer(); });
      if (!ok) {
        this.qqBgStatusMessage = '账号消息补拉未完成，正在重试';
        if (!this._qqSyncRetryTimer) {
          var retrySelf = this;
          this._qqSyncRetryTimer = setTimeout(function () {
            retrySelf._qqSyncRetryTimer = null;
            if (retrySelf.qqBgConnected && !retrySelf._qqSyncPending && retrySelf._qqBgSyncReadyInstanceId) {
              retrySelf.startQQBgMessageSync(retrySelf._qqBgSyncReadyInstanceId);
            }
          }, 3000);
        }
      } else if (this._qqSyncRetryTimer) {
        clearTimeout(this._qqSyncRetryTimer);
        this._qqSyncRetryTimer = null;
      }
      return ok;
    },

    // 后台 selfId 短缓存：ob_ws_config 前台也会写（saveSettings），
    // 不能永久缓存；消息风暴时省去每条消息一次 dbase 读
    _getBgSelfId: function () {
      var now = Date.now();
      if (this._bgSelfId !== undefined && now - (this._bgSelfIdAt || 0) < 5000) return this._bgSelfId;
      var selfId = '';
      if (this.$qqBgDbase) {
        try { selfId = (this.$qqBgDbase.read('ob_ws_config') || {}).selfId || ''; } catch (e) {}
      }
      this._bgSelfId = selfId;
      this._bgSelfIdAt = now;
      return selfId;
    },

    // 群/好友名称映射缓存：ob_bg_friends / ob_bg_groups 只有本引擎的
    // echo 处理器写入，写入时失效即可。原实现每条消息都整表读取线性查找
    _bgChatNameOf: function (isGroup, chatId, fallbackName) {
      var db = this.$qqBgDbase;
      if (!db) return isGroup ? '群' + chatId : (fallbackName || chatId);
      try {
        if (isGroup) {
          if (!this._bgGroupNameMap) {
            var map = {};
            var groups = db.read('ob_bg_groups') || [];
            for (var i = 0; i < groups.length; i++) {
              if (groups[i] && groups[i].group_id !== undefined) map[String(groups[i].group_id)] = groups[i].group_name || '';
            }
            this._bgGroupNameMap = map;
          }
          return this._bgGroupNameMap[String(chatId)] || '群' + chatId;
        }
        if (!this._bgFriendNameMap) {
          var fmap = {};
          var friends = db.read('ob_bg_friends') || [];
          for (var j = 0; j < friends.length; j++) {
            if (friends[j] && friends[j].user_id !== undefined) fmap[String(friends[j].user_id)] = friends[j].remark || friends[j].nickname || '';
          }
          this._bgFriendNameMap = fmap;
        }
        return this._bgFriendNameMap[String(chatId)] || fallbackName || chatId;
      } catch (e) {
        return isGroup ? '群' + chatId : (fallbackName || chatId);
      }
    },

    // DB 尾部去重复核（flush 时用）：前台引擎可能在后台缓冲期间写过同一会话
    _bgMsgIsDupInArray: function (msgs, m) {
      return qqIsDuplicateHistoryMessage(msgs, m);
    },

    _queueBgMsgFlush: function (delay) {
      if (this._bgMsgFlushTimer) return;
      var self = this;
      this._bgMsgFlushTimer = setTimeout(function () {
        self._bgMsgFlushTimer = null;
        self.flushBgMsgBuffer();
      }, delay || 1500);
    },

    // 把后台缓冲的消息与会话列表聚合更新落盘。
    // 旧实现每条消息：读+写 ob_msg_*（≤500 条含 rawPacket 的整表）、
    // 读+写 ob_chat_list、读 ob_ws_config、读 ob_bg_groups/friends——
    // 消息风暴时写放大严重。现在消息到达只更新内存，攒批 1.5s 统一落盘；
    // flush 时对 DB 尾部复核去重（前台引擎可能写过），语义与旧版一致。
    flushBgMsgBuffer: function (archivedMessages) {
      if (this._bgMsgFlushTimer) { clearTimeout(this._bgMsgFlushTimer); this._bgMsgFlushTimer = null; }
      var db = this.$qqBgDbase;
      if (!db) return false;
      var buf = this._bgMsgBuf || {};
      var agg = this._bgChatAgg || {};
      var failed = false;
      for (var key in buf) {
        if (!Object.prototype.hasOwnProperty.call(buf, key)) continue;
        var entry = buf[key];
        if (!entry || !entry.msgs.length) { delete buf[key]; continue; }
        try {
          while (entry.msgs.length) {
            // 写失败后缓冲可能超过 500；分块提交，逐块确认，避免恢复时永远校验失败。
            var chunk = entry.msgs.slice(0, 200);
            var msgs = db.read('ob_msg_' + key);
            if (msgs === null || msgs === undefined) msgs = [];
            if (!Array.isArray(msgs)) throw new Error('message table is invalid');
            msgs = msgs.slice();
            for (var i = 0; i < chunk.length; i++) {
              var m = chunk[i];
              if (this._bgMsgIsDupInArray(msgs, m)) continue;
              msgs.push(m);
            }
            msgs.sort(function (a, b) { return Number(a.time || 0) - Number(b.time || 0); });
            if (msgs.length > 500) msgs = msgs.slice(-500);
            if (db.write('ob_msg_' + key, msgs) === false) throw new Error('message write failed');
            var confirmed = db.read('ob_msg_' + key);
            if (!Array.isArray(confirmed) || JSON.stringify(confirmed) !== JSON.stringify(msgs)) {
              throw new Error('message readback mismatch');
            }
            if (!qqFlushStorageKey(db, 'ob_msg_' + key)) throw new Error('message disk flush failed');
            entry.msgs.splice(0, chunk.length);
          }
          delete buf[key];
        } catch (e) { failed = true; }
      }

      if (!failed && this._bgPendingRecalls) {
        for (var recallKey in this._bgPendingRecalls) {
          if (!Object.prototype.hasOwnProperty.call(this._bgPendingRecalls, recallKey)) continue;
          var pendingIds = this._bgPendingRecalls[recallKey];
          try {
            if (this._qqBgDirectMode) {
              var splitRecall = recallKey.indexOf('_');
              var recallType = recallKey.slice(0, splitRecall);
              var recallChatId = recallKey.slice(splitRecall + 1);
              var recallOwner = this._getBgSelfId();
              for (var pendingId in pendingIds) {
                if (!Object.prototype.hasOwnProperty.call(pendingIds, pendingId)) continue;
                var tombstoneKey = qqRecallTombstoneKey(recallOwner, recallType, recallChatId, pendingId);
                if (!qqPersistRecallTombstone(db, tombstoneKey, pendingId)) {
                  throw new Error('recall tombstone write failed');
                }
              }
            }
            var stored = db.read('ob_msg_' + recallKey);
            if (!Array.isArray(stored)) stored = [];
            var foundIds = [];
            var changed = false;
            for (var ri = 0; ri < stored.length; ri++) {
              var recalled = stored[ri];
              var recallId = recalled && recalled.msgId !== undefined && recalled.msgId !== null
                ? String(recalled.msgId) : '';
              if (!recallId || !pendingIds[recallId]) continue;
              foundIds.push(recallId);
              if (!recalled.recalled) {
                recalled.recalled = true;
                recalled.text = '消息已撤回';
                recalled.parts = [{ type: 'text', text: '消息已撤回' }];
                delete recalled._renderParts;
                changed = true;
              }
            }
            if (changed) {
              if (db.write('ob_msg_' + recallKey, stored) === false) throw new Error('recall write failed');
              var confirmedRecall = db.read('ob_msg_' + recallKey);
              if (!Array.isArray(confirmedRecall) || JSON.stringify(confirmedRecall) !== JSON.stringify(stored)) {
                throw new Error('recall readback mismatch');
              }
              if (!qqFlushStorageKey(db, 'ob_msg_' + recallKey)) throw new Error('recall disk flush failed');
            }
            for (var rd = 0; rd < foundIds.length; rd++) delete pendingIds[foundIds[rd]];
            if (this._qqBgDirectMode) {
              // 墓碑已持久化；原消息尚未出现时也可释放内存，后续入站按墓碑恢复。
              for (var remainingId in pendingIds) {
                if (Object.prototype.hasOwnProperty.call(pendingIds, remainingId)) delete pendingIds[remainingId];
              }
            }
            if (!Object.keys(pendingIds).length) delete this._bgPendingRecalls[recallKey];
          } catch (e) { failed = true; }
        }
      }

      if (!failed) try {
        var hasAgg = false;
        for (var ak in agg) { if (Object.prototype.hasOwnProperty.call(agg, ak)) { hasAgg = true; break; } }
        if (hasAgg) {
          var chatList = db.read('ob_chat_list') || [];
          if (!Array.isArray(chatList)) throw new Error('chat list is invalid');
          chatList = chatList.map(function (item) {
            var copy = {};
            if (item && typeof item === 'object') {
              for (var prop in item) if (Object.prototype.hasOwnProperty.call(item, prop)) copy[prop] = item[prop];
            }
            return copy;
          });
          for (var ck in agg) {
            if (!Object.prototype.hasOwnProperty.call(agg, ck)) continue;
            var a = agg[ck];
            if (!this._bgFlushSeed) this._bgFlushSeed = 0;
            if (!a.flushId) {
              a.flushId = 'bgagg_' + Date.now() + '_' + (++this._bgFlushSeed)
                + '_' + Math.random().toString(36).slice(2);
              a.flushDelta = a.unreadDelta;
            }
            var found = -1;
            for (var n = 0; n < chatList.length; n++) {
              if (String(chatList[n].id) === String(a.chatId) && chatList[n].type === a.chatType) { found = n; break; }
            }
            if (found >= 0) {
              var alreadyApplied = chatList[found]._qqBgAggId === a.flushId;
              var unreadToAdd = alreadyApplied ? Math.max(0, a.unreadDelta - Number(a.flushDelta || 0)) : a.unreadDelta;
              if (!alreadyApplied && a.baseUnread !== undefined) {
                // 前台若在后台批量落盘前写过本地视图，抵消它已经加过的未读。
                unreadToAdd = Math.max(0, a.unreadDelta
                  - Math.max(0, Number(chatList[found].unread || 0) - Number(a.baseUnread || 0)));
              }
              if (alreadyApplied && unreadToAdd > 0) {
                a.flushId = 'bgagg_' + Date.now() + '_' + (++this._bgFlushSeed)
                  + '_' + Math.random().toString(36).slice(2);
                a.flushDelta = a.unreadDelta;
              } else if (!alreadyApplied) a.flushDelta = a.unreadDelta;
              if (Number(a.lastTime || 0) >= Number(chatList[found].lastTime || 0)) {
                chatList[found].lastMsg = a.lastMsg;
                chatList[found].lastTime = a.lastTime;
                chatList[found].name = a.chatName;
              }
              if (chatList[found]._qqBgAggId !== a.flushId) {
                chatList[found].unread = (chatList[found].unread || 0) + unreadToAdd;
                chatList[found]._qqBgAggId = a.flushId;
              }
              if (found > 0 && Number(a.lastTime || 0) >= Number(chatList[found].lastTime || 0)) {
                var item = chatList.splice(found, 1)[0];
                chatList.unshift(item);
              }
            } else {
              chatList.unshift({
                id: a.chatId, name: a.chatName, type: a.chatType,
                lastMsg: a.lastMsg, lastTime: a.lastTime, unread: a.unreadDelta,
                noticeEnabled: false, _qqBgAggId: a.flushId
              });
            }
          }
          if (db.write('ob_chat_list', chatList) === false) throw new Error('chat list write failed');
          var confirmedChats = db.read('ob_chat_list');
          if (!Array.isArray(confirmedChats) || JSON.stringify(confirmedChats) !== JSON.stringify(chatList)) {
            throw new Error('chat list readback mismatch');
          }
          if (!qqFlushStorageKey(db, 'ob_chat_list')) throw new Error('chat list disk flush failed');
          for (var verifyKey in agg) {
            if (!Object.prototype.hasOwnProperty.call(agg, verifyKey)) continue;
            var expected = agg[verifyKey];
            var confirmedEntry = null;
            for (var vi = 0; vi < confirmedChats.length; vi++) {
              if (confirmedChats[vi] && confirmedChats[vi].type === expected.chatType
                  && String(confirmedChats[vi].id) === String(expected.chatId)) {
                confirmedEntry = confirmedChats[vi]; break;
              }
            }
            if (!confirmedEntry || confirmedEntry._qqBgAggId !== expected.flushId) {
              throw new Error('chat list aggregation not persisted');
            }
          }
          for (var doneKey in agg) {
            if (Object.prototype.hasOwnProperty.call(agg, doneKey)) delete agg[doneKey];
          }
        }
      } catch (e) { failed = true; }
      if (failed && typeof this._queueBgMsgFlush === 'function') {
        this._bgMsgRetryDelay = Math.min(30000, Math.max(1500, (this._bgMsgRetryDelay || 750) * 2));
        this._queueBgMsgFlush(this._bgMsgRetryDelay);
      } else {
        this._bgMsgRetryDelay = 0;
        // 消息和会话未读都已提交后，才补齐直连消息的运行态未读与通知。
        // 定时冲刷也走这里，不依赖 NapCat 再次投递同一事件。
        var pendingDelivery = this._bgPendingDirectDelivery || {};
        for (var deliveryKey in pendingDelivery) {
          if (!Object.prototype.hasOwnProperty.call(pendingDelivery, deliveryKey)) continue;
          var delivery = pendingDelivery[deliveryKey];
          delete pendingDelivery[deliveryKey];
          this.qqBgUnread++;
          if (delivery.notify) {
            try { this.pushDesktopNotice('💬', '#38bdf8', delivery.chatName,
              delivery.description, delivery.chatType, delivery.chatId); } catch (e) {}
          }
        }
        if (this._qqFgActive && typeof $falcon !== 'undefined') {
          try { qqPushBgEvent(this, { type: 'db_sync' }); } catch (e) {}
        }
      }
      return !failed;
    },

    // 仅在批次已写入本地存储后回执；失败时让 relay 后续重投。
    handleQQBgBatch: function (data) {
      if (this._qqBgDirectMode && !this._qqBgDirectIdentityReady) {
        if (!this._qqBgPreloginMessages) this._qqBgPreloginMessages = [];
        if (this._qqBgPreloginMessages.length >= 2000) {
          this._qqBgPreloginMessages.shift();
          this._qqBgPreloginOverflow = true;
          this.qqBgStatusMessage = '登录确认前批次缓冲已满，连接后将扩大 NapCat 补拉范围';
        }
        this._qqBgPreloginMessages.push(data);
        return false;
      }
      var batchId = data.batch_id;
      var messages = data.messages;
      if (!Array.isArray(messages)) return false;
      var handled = true;
      for (var i = 0; i < messages.length; i++) {
        try { if (this.handleQQBgEvent({ type: 'message', data: JSON.stringify(messages[i]) }) === false) handled = false; }
        catch (e) { handled = false; }
      }
      if (handled && this.flushBgMsgBuffer() && this.qqBgWs && this.qqBgConnected) {
        try { this.qqBgWs.send(JSON.stringify({
          action: 'msg_ack', params: { batch_id: String(batchId), count: messages.length }
        })); return true; } catch (e) {}
      }
      return false;
    },

    handleQQBgMessage: function (data, options) {
      var selfId = this._getBgSelfId();
      var route = qqResolveOneBotMessageRoute(data, selfId);
      if (!route) return false;
      var isGroup = route.isGroup;
      var chatType = route.chatType;
      var senderId = route.senderId;
      var isSelf = route.isSelf;
      var chatId = route.chatId;

      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var messagePayload = data.message !== undefined ? data.message : (data.raw_message || '');
      var textPreview = '';
      var parts = [];
      try { textPreview = this.qqExtractText(messagePayload); } catch (e) {}
      try { parts = this.qqParseMessageParts(messagePayload, data); } catch (e) {}
      if (!textPreview) textPreview = '[无法解析的消息]';
      if (!Array.isArray(parts) || !parts.length) parts = [{ type: 'text', text: textPreview }];

      var chatName = chatId;
      try { chatName = this._bgChatNameOf(isGroup, chatId, senderName) || chatId; } catch (e) {}

      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);
      var rawMsg = messagePayload;

      var msgObj = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: senderName,
        senderId: senderId,
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: isSelf,
        senderRole: (data.sender && data.sender.role) || '',
        senderTitle: (data.sender && (data.sender.title || data.sender.special_title)) || '',
        rawMessage: rawMsg,
        rawPacket: data,
        fingerprint: oneBotMessageFingerprint(rawMsg)
      };

      if (this.$qqBgDbase) {
        try {
          var key = chatType + '_' + chatId;
          // 先做内存去重，再检查本地存储，避免重启后的重复未读与通知。
          var dedupId = (msgId !== undefined && msgId !== null)
            ? 'i' + String(msgId)
            : 'f' + senderId + '|' + Number(time || 0) + '|' + msgObj.fingerprint;
          var deliveryKey = key + '|' + dedupId;
          if (!this._bgSeenIds) this._bgSeenIds = {};
          var seen = this._bgSeenIds[key];
          if (!seen) { seen = []; this._bgSeenIds[key] = seen; }
          var isDup = seen.indexOf(dedupId) !== -1;
          var persistedMessages = null;
          if (msgObj.msgId) {
            persistedMessages = this.$qqBgDbase.read('ob_msg_' + key);
            var wasRecalled = !!(this._bgPendingRecalls && this._bgPendingRecalls[key]
              && this._bgPendingRecalls[key][msgObj.msgId]);
            if (!wasRecalled) {
              wasRecalled = qqHasRecallTombstone(this.$qqBgDbase,
                qqRecallTombstoneKey(this._getBgSelfId(), chatType, chatId, msgObj.msgId), msgObj.msgId);
            }
            if (Array.isArray(persistedMessages)) {
              for (var recallTipIndex = persistedMessages.length - 1; recallTipIndex >= 0; recallTipIndex--) {
                var previousTip = persistedMessages[recallTipIndex];
                if (previousTip && previousTip.isTip && String(previousTip.recallMsgId || '') === msgObj.msgId) {
                  wasRecalled = true;
                  break;
                }
              }
            }
            if (wasRecalled) {
              msgObj.recalled = true;
              msgObj.text = '消息已撤回';
              msgObj.parts = [{ type: 'text', text: '消息已撤回' }];
              textPreview = msgObj.text;
              if (!this._bgPendingRecalls) this._bgPendingRecalls = {};
              if (!this._bgPendingRecalls[key]) this._bgPendingRecalls[key] = {};
              this._bgPendingRecalls[key][msgObj.msgId] = true;
            }
          }
          // 内存去重跨重启失效；NapCat 重投/历史补拉必须以已落盘记录为准，
          // 否则 flush 虽会去重，未读数与通知却已经重复产生。
          if (!isDup) {
            if (!persistedMessages) persistedMessages = this.$qqBgDbase.read('ob_msg_' + key);
            if (Array.isArray(persistedMessages)) isDup = qqIsDuplicateHistoryMessage(persistedMessages, msgObj);
          }
          if (isDup) {
            // 已持久化或仍在待写缓冲中的重投，不应改动会话顺序/未读。
            // 直连下仍尝试冲刷已有缓冲，使上次落盘失败的消息能恢复。
            if (this._qqBgDirectMode && !(options && options.history)) {
              return this.flushBgMsgBuffer();
            }
            return true;
          }

          // relay 重投的重复消息不能再次增加未读数。
          if (!this._bgChatAgg) this._bgChatAgg = {};
          var agg = this._bgChatAgg[key];
          if (!agg) {
            var baseUnread = 0;
            var storedChats = this.$qqBgDbase.read('ob_chat_list');
            if (Array.isArray(storedChats)) {
              for (var bi = 0; bi < storedChats.length; bi++) {
                if (storedChats[bi] && storedChats[bi].type === chatType
                    && String(storedChats[bi].id) === chatId) {
                  baseUnread = Number(storedChats[bi].unread || 0);
                  break;
                }
              }
            }
            agg = { chatType: chatType, chatId: chatId, chatName: chatName,
              lastMsg: '', lastTime: 0, unreadDelta: 0, baseUnread: baseUnread };
            this._bgChatAgg[key] = agg;
          }
          // 会话列表读取可能失败。先完成聚合初始化，再把消息标记为已见，
          // 否则重投会被内存去重吞掉，导致未读数永久遗漏。
          seen.push(dedupId);
          if (seen.length > 80) seen.shift();
          if (!this._bgMsgBuf) this._bgMsgBuf = {};
          var buf = this._bgMsgBuf[key];
          if (!buf) { buf = { chatType: chatType, chatId: chatId, msgs: [] }; this._bgMsgBuf[key] = buf; }
          buf.msgs.push(msgObj);
          if (Number(time || 0) >= Number(agg.lastTime || 0)) {
            agg.lastMsg = textPreview;
            agg.lastTime = time;
          }
          agg.chatName = chatName;
          var countUnread = !isSelf && !isDup && (!options || options.countUnread !== false)
            && !(this._qqFgActive && this._qqBgOpenChat === key);
          if (countUnread) agg.unreadDelta += 1;
          var durableDirect = this._qqBgDirectMode && !(options && options.history);
          if (durableDirect) {
            // 直连没有 relay ACK：收到实时消息后立即确认落盘，避免 1.5 秒缓冲窗口丢消息。
            if (countUnread) {
              if (!this._bgPendingDirectDelivery) this._bgPendingDirectDelivery = {};
              this._bgPendingDirectDelivery[deliveryKey] = {
                chatType: chatType, chatId: chatId,
                chatName: chatName,
                description: isGroup ? (senderName + ': ' + textPreview) : textPreview,
                notify: !options || !options.suppressNotice
              };
            }
            if (!this.flushBgMsgBuffer()) return false;
          } else this._queueBgMsgFlush();

          if (countUnread && !durableDirect) this.qqBgUnread++;

          if (!isDup && !(options && options.history) && !durableDirect) {
            this._pushMsgToFg(chatType, chatId, chatName, msgObj,
              { history: !!(options && options.history), countUnread: countUnread });
          }

          if (countUnread && !durableDirect && (!options || !options.suppressNotice)) {
            var noticeDesc = isGroup ? (senderName + ': ' + textPreview) : textPreview;
            this.pushDesktopNotice('💬', '#38bdf8', chatName, noticeDesc, chatType, chatId);
          }

          return true;
        } catch(e) { return false; }
      }
      return false;
    },

    // ===== notice 事件 → 会话内灰色提示条（撤回/戳一戳/进出群/禁言等） =====
    handleQQNotice: function (data) { qqDispatchNotice(this, data); },

    // ===== request 事件（好友申请/入群申请/邀请入群）：落库 + 推前台 =====
    handleQQBgRequest: function (data) {
      var rec = qqNormalizeAddRequest(data);
      if (!rec) return;
      var db = this.$qqBgDbase;
      if (db) {
        try {
          var list = db.read('ob_add_requests') || [];
          if (!Array.isArray(list)) list = [];
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === rec.id) { rec = null; break; }
          }
          if (rec) {
            list.unshift(rec);
            if (list.length > 100) list = list.slice(0, 100);
            db.write('ob_add_requests', list);
          }
        } catch (e) {}
      }
      if (rec && this._qqFgActive && typeof $falcon !== 'undefined') {
        qqPushBgEvent(this, { type: 'add_request_event', request: rec });
      }
    },

    handleQQBgRelay: function (data) {
      if (data.relay_type === 'login_info' && data.data && this.$qqBgDbase) {
        try {
          var config = this.$qqBgDbase.read('ob_ws_config') || {};
          config.selfId = String(data.data.user_id || '');
          config.selfNick = data.data.nickname || '';
          this.qqBgNick = config.selfNick;
          this.$qqBgDbase.write('ob_ws_config', config);
          this._bgSelfId = config.selfId;   // 同步刷新 selfId 缓存
          this._bgSelfIdAt = Date.now();
        } catch(e) {}
        this._pushStateToFg();
        return;
      }
      // _relay_history 主动拉取的整包回执：逐条走 handleHistoryMessage（去重+落库+刷新会话）
      if (data.relay_type === 'history' && Array.isArray(data.data)) {
        for (var hi = 0; hi < data.data.length; hi++) {
          try { this.handleHistoryMessage(data.data[hi]); } catch (e) {}
        }
        this._pushStateToFg();
        return;
      }
      // relay 推送规则回执：落缓存 + 同步给前台（会话灰点渲染用）
      if (data.relay_type === 'push_rule' && data.retcode === 0 && data.data && this.$qqBgDbase) {
        try {
          var list = Array.isArray(data.data.push_list) ? data.data.push_list.map(String)
            : (typeof data.data.push_list === 'string' ? data.data.push_list.split(',').map(function (x) { return x.trim(); }).filter(Boolean) : []);
          this.$qqBgDbase.write('ob_relay_push_rule', {
            mode: String(data.data.mode || 'all'),
            list: list
          });
        } catch (e) {}
        if (this._qqFgActive && typeof $falcon !== 'undefined') {
          qqPushBgEvent(this, { type: 'push_rule', data: data.data });
        }
        return;
      }
    },

    handleQQBgEcho: function (data) {
      if (!this.$qqBgDbase || !data.data) return;
      try {
        if (data.echo === 'bg_login') {
          // handled
        } else if (data.echo === 'e_friends' && Array.isArray(data.data)) {
          this.$qqBgDbase.write('ob_bg_friends', data.data);
          this._bgFriendNameMap = null;  // 名称映射缓存失效
          this._pushListToFg('friend_list', data.data);
        } else if (data.echo === 'e_groups' && Array.isArray(data.data)) {
          this.$qqBgDbase.write('ob_bg_groups', data.data);
          this._bgGroupNameMap = null;
          this._pushListToFg('group_list', data.data);
        }
      } catch(e) {}
    },

    syncQQBgState: function () {
      if (!this.$qqBgDbase) return;
      try {
        var newState = {
          enabled: this.qqBgEnabled,
          connected: this.qqBgConnected,
          state: this.qqBgState,
          errorCategory: this.qqBgState === 'auth_error' || this.qqBgState === 'network_error' || this.qqBgState === 'timeout' || this.qqBgState === 'config_error' ? this.qqBgState : '',
          retryCount: this.qqBgRetryIndex,
          nick: this.qqBgNick,
          unread: this.qqBgUnread
        };
        var newStateStr = JSON.stringify(newState);
        if (this._qqLastSavedStateStr === newStateStr) return;
        this._qqLastSavedStateStr = newStateStr;
        this.$qqBgDbase.write('ob_bg_state', newState);
      } catch(e) {}
    },

    recordQQBgConnection: function (stage, errorCategory, startedAt) {
      // 与前台 recordQQConnection 相同：先入内存缓冲，3s 批量落盘，
      // 避免重连风暴时每个事件都触发 dbase 整表读写。
      if (!this.$qqBgDbase) return;
      try {
        if (!Array.isArray(this._qqBgConnPending)) this._qqBgConnPending = [];
        this._qqBgConnPending.push({
          stage: String(stage || '').slice(0, 32),
          state: String(this.qqBgState || 'idle').slice(0, 20),
          error: String(errorCategory || '').slice(0, 20),
          retry: Math.max(0, Number(this.qqBgRetryIndex) || 0),
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0
        });
        if (this._qqBgConnPending.length > 160) this._qqBgConnPending = this._qqBgConnPending.slice(-160);
        if (!this._qqBgConnFlushTimer) {
          var self = this;
          this._qqBgConnFlushTimer = setTimeout(function () {
            self._qqBgConnFlushTimer = null;
            self.flushQQBgConnectionRecords();
          }, 3000);
        }
      } catch(e) {}
    },

    flushQQBgConnectionRecords: function () {
      if (this._qqBgConnFlushTimer) { clearTimeout(this._qqBgConnFlushTimer); this._qqBgConnFlushTimer = null; }
      if (!this.$qqBgDbase) return;
      var pending = this._qqBgConnPending;
      if (!pending || pending.length === 0) return;
      this._qqBgConnPending = [];
      try {
        var records = this.$qqBgDbase.read('qqbot_connection');
        if (!Array.isArray(records)) records = [];
        this.$qqBgDbase.write('qqbot_connection', records.concat(pending).slice(-80));
      } catch(e) {
        // 落盘失败时把记录放回缓冲，等下次定时器或引擎停止时重试
        this._qqBgConnPending = pending.concat(this._qqBgConnPending || []);
      }
    },

    getQQAvatarUrl: function (type, id) {
      if (type === 'group') return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/640/';
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=640';
    },

    pushDesktopNotice: function (icon, color, title, desc, chatType, chatId) {
      // ★★★ 新增：前台QQ页面打开时，不往桌面推送通知 ★★★
      if (this._qqFgActive) return;
      if (!shouldPushQQBotNotice(this.$qqBgDbase, chatType, chatId)) return;

      pushDesktopNotification(this, {
        icon: icon,
        color: color,
        title: title,
        desc: desc,
        route: 'qq',
        avatarUrl: this.getQQAvatarUrl(chatType, chatId),
        _mergeKey: chatType && chatId ? chatType + '_' + chatId : ''
      });
    },


    qqExtractText: function (message) {
      return getOneBotTextPreview(message, null);
    },

    qqParseMessageParts: function (message, packet) {
      return normalizeMessageParts(message, packet || null);
    }
  }
};
