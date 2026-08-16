export const CHATY_OUTBOX_PREFIX = 'chaty_outbox_v1_';
export const CHATY_OUTBOX_SCHEMA_VERSION = 1;
export const CHATY_OUTBOX_LIMIT = 200;
export const CHATY_OUTBOX_ACK_TIMEOUT_MS = 15000;

const VALID_STATES = {
  queued: true,
  preparing: true,
  sending: true,
  awaiting_ack: true,
  uncertain: true,
  failed: true,
  sent: true,
  cancelled: true
};

function safeString(value) {
  return value === undefined || value === null ? '' : String(value);
}

function safeLocalId(value) {
  return safeString(value).replace(/[^0-9A-Za-z_.-]/g, '_').slice(0, 160);
}

export function buildChatyOutboxKey(localId) {
  var safe = safeLocalId(localId);
  return safe ? CHATY_OUTBOX_PREFIX + safe : '';
}

export function normalizeChatyOutboxRecord(input) {
  var raw = input && typeof input === 'object' ? input : {};
  var state = VALID_STATES[raw.state] ? raw.state : 'queued';
  var attempt = parseInt(raw.attempt, 10);
  if (isNaN(attempt) || attempt < 0) attempt = 0;
  var createdAt = Number(raw.createdAt || Date.now());
  var updatedAt = Number(raw.updatedAt || createdAt);
  var localId = safeString(raw.localId || raw.clientMsgId);
  var clientMsgId = safeString(raw.clientMsgId || localId);
  return {
    schemaVersion: CHATY_OUTBOX_SCHEMA_VERSION,
    localId: localId,
    clientMsgId: clientMsgId,
    chatType: raw.chatType === 'group' ? 'group' : 'private',
    chatId: safeString(raw.chatId),
    chatName: safeString(raw.chatName),
    rawMessage: safeString(raw.rawMessage),
    preparedMessage: safeString(raw.preparedMessage),
    displayMessage: raw.displayMessage && typeof raw.displayMessage === 'object' ? raw.displayMessage : null,
    state: state,
    attempt: attempt,
    echo: safeString(raw.echo),
    createdAt: createdAt,
    updatedAt: updatedAt,
    socketWrittenAt: Number(raw.socketWrittenAt || 0),
    ackDeadline: Number(raw.ackDeadline || 0),
    serverMessageId: safeString(raw.serverMessageId),
    serverTime: Number(raw.serverTime || 0),
    errorCategory: safeString(raw.errorCategory).slice(0, 64),
    errorText: safeString(raw.errorText).slice(0, 120)
  };
}

export function readChatyOutboxRecord(dbase, localId) {
  var key = buildChatyOutboxKey(localId);
  if (!key || !dbase || typeof dbase.read !== 'function') return null;
  try {
    var raw = dbase.read(key);
    if (!raw || typeof raw !== 'object') return null;
    var record = normalizeChatyOutboxRecord(raw);
    return record.localId ? record : null;
  } catch (e) {
    return null;
  }
}

export function listChatyOutboxRecords(dbase) {
  if (!dbase || typeof dbase.list !== 'function' || typeof dbase.read !== 'function') return [];
  var names = [];
  try { names = dbase.list() || []; } catch (e) { names = []; }
  var records = [];
  for (var i = 0; i < names.length; i++) {
    var name = safeString(names[i]);
    if (name.indexOf(CHATY_OUTBOX_PREFIX) !== 0) continue;
    try {
      var raw = dbase.read(name);
      if (!raw || typeof raw !== 'object') continue;
      var record = normalizeChatyOutboxRecord(raw);
      if (record.localId) records.push(record);
    } catch (e2) {}
  }
  records.sort(function (a, b) {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.localId < b.localId ? -1 : (a.localId > b.localId ? 1 : 0);
  });
  return records;
}

export function writeChatyOutboxRecord(dbase, record) {
  var next = normalizeChatyOutboxRecord(record);
  var key = buildChatyOutboxKey(next.localId);
  if (!key || !dbase || typeof dbase.writeAtomic !== 'function') return false;
  next.updatedAt = Date.now();
  try { return dbase.writeAtomic(key, next) === true; } catch (e) { return false; }
}

export function removeChatyOutboxRecord(dbase, localId) {
  var key = buildChatyOutboxKey(localId);
  if (!key || !dbase || typeof dbase.removeAtomic !== 'function') return false;
  try { return dbase.removeAtomic(key) === true; } catch (e) { return false; }
}

export function recoverChatyOutboxRecord(record, nowMs) {
  var next = normalizeChatyOutboxRecord(record);
  var now = Number(nowMs || Date.now());
  var changed = false;
  if (next.state === 'preparing' || next.state === 'sending') {
    if (next.socketWrittenAt > 0) next.state = 'uncertain';
    else next.state = 'queued';
    changed = true;
  } else if (next.state === 'awaiting_ack') {
    if (!next.socketWrittenAt || (next.ackDeadline > 0 && next.ackDeadline <= now)) {
      next.state = 'uncertain';
      changed = true;
    }
  }
  if (next.state === 'queued') {
    if (next.echo || next.socketWrittenAt || next.ackDeadline || next.errorCategory || next.errorText) changed = true;
    next.echo = '';
    next.socketWrittenAt = 0;
    next.ackDeadline = 0;
    next.errorCategory = '';
    next.errorText = '';
  }
  if (changed) next.updatedAt = now;
  return next;
}

export function outboxStateToMessageStatus(state) {
  if (state === 'queued') return 'queued';
  if (state === 'preparing') return 'preparing';
  if (state === 'sending') return 'sending';
  if (state === 'awaiting_ack') return 'awaiting_ack';
  if (state === 'uncertain') return 'uncertain';
  if (state === 'failed') return 'failed';
  if (state === 'sent') return 'sent';
  return state === 'cancelled' ? 'failed' : 'queued';
}

export function mergeChatyOutboxMessages(messages, records, chatType, chatId) {
  var list = Array.isArray(messages) ? messages.slice() : [];
  var pending = Array.isArray(records) ? records : [];
  var type = chatType === 'group' ? 'group' : 'private';
  var id = safeString(chatId);
  var byLocal = {};
  var byMessage = {};
  var outboxLocalIds = {};
  for (var oi = 0; oi < pending.length; oi++) {
    var pendingRecord = normalizeChatyOutboxRecord(pending[oi]);
    if (pendingRecord.chatType === type && pendingRecord.chatId === id && pendingRecord.state !== 'cancelled') {
      outboxLocalIds[pendingRecord.localId] = true;
    }
  }
  for (var i = 0; i < list.length; i++) {
    var existing = list[i] || {};
    if (existing.localId) byLocal[safeString(existing.localId)] = i;
    if (existing.msgId) byMessage[safeString(existing.msgId)] = i;
    if (existing.isSelf && existing.localId && !outboxLocalIds[safeString(existing.localId)] &&
        (existing.sendStatus === 'sending' || existing.sendStatus === 'preparing' ||
         existing.sendStatus === 'queued' || existing.sendStatus === 'awaiting_ack')) {
      existing.sendStatus = 'uncertain';
      existing.sendError = '未找到持久发送记录';
      list.splice(i, 1, existing);
    }
  }
  for (var j = 0; j < pending.length; j++) {
    var record = normalizeChatyOutboxRecord(pending[j]);
    if (record.chatType !== type || record.chatId !== id || record.state === 'cancelled') continue;
    var msg = record.displayMessage && typeof record.displayMessage === 'object'
      ? Object.assign({}, record.displayMessage)
      : {
          msgId: null,
          localId: record.localId,
          text: '',
          raw: record.rawMessage,
          time: Math.floor(record.createdAt / 1000),
          isSelf: true
        };
    msg.localId = record.localId;
    msg.sendStatus = outboxStateToMessageStatus(record.state);
    if (record.errorText) msg.sendError = record.errorText;
    else delete msg.sendError;
    var index = byLocal[record.localId];
    if (index === undefined && msg.msgId) index = byMessage[safeString(msg.msgId)];
    if (index === undefined) {
      byLocal[record.localId] = list.length;
      list.push(msg);
    } else {
      list.splice(index, 1, Object.assign({}, list[index], msg));
    }
  }
  list.sort(function (a, b) {
    var at = Number((a && a.time) || 0);
    var bt = Number((b && b.time) || 0);
    if (at !== bt) return at - bt;
    var al = safeString(a && a.localId);
    var bl = safeString(b && b.localId);
    return al < bl ? -1 : (al > bl ? 1 : 0);
  });
  return list;
}

export function appendChatyOutboxLog(dbase, stage, fields) {
  if (!dbase || typeof dbase.appendLog !== 'function') return;
  var source = fields && typeof fields === 'object' ? fields : {};
  var safe = {
    stage: safeString(stage).slice(0, 48),
    channel: source.channel === 'background' ? 'background' : 'foreground',
    state: VALID_STATES[source.state] ? source.state : '',
    attempt: Math.max(0, parseInt(source.attempt, 10) || 0),
    offline: source.offline === true,
    socketWritten: source.socketWritten === true,
    result: safeString(source.result).slice(0, 48),
    errorCategory: safeString(source.errorCategory).slice(0, 48),
    queueCount: Math.max(0, parseInt(source.queueCount, 10) || 0),
    elapsedBucket: safeString(source.elapsedBucket).slice(0, 24)
  };
  try { dbase.appendLog('chaty_outbox', safe); } catch (e) {}
}
