'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const outboxPath = path.join(root, 'ui/src/res/chaty_outbox.js');
const chatyPath = path.join(root, 'ui/src/res/chaty.js');
const pagePath = path.join(root, 'ui/src/pages/apps/chaty.vue');
const datasCppPath = path.join(root, 'jsapi/src/Datas/Datas.cpp');
const source = fs.readFileSync(outboxPath, 'utf8');
const chaty = fs.readFileSync(chatyPath, 'utf8');
const page = fs.readFileSync(pagePath, 'utf8');
const datasCpp = fs.readFileSync(datasCppPath, 'utf8');

function loadOutbox() {
  const transformed = source
    .replace(/\bexport\s+(?=(?:const|let|var|function)\b)/g, '');
  return new Function(transformed + '\nreturn {' + [
    'CHATY_OUTBOX_PREFIX', 'CHATY_OUTBOX_LIMIT', 'CHATY_OUTBOX_ACK_TIMEOUT_MS',
    'buildChatyOutboxKey', 'normalizeChatyOutboxRecord', 'readChatyOutboxRecord',
    'listChatyOutboxRecords', 'writeChatyOutboxRecord', 'removeChatyOutboxRecord',
    'recoverChatyOutboxRecord', 'outboxStateToMessageStatus',
    'mergeChatyOutboxMessages', 'appendChatyOutboxLog'
  ].join(',') + '};')();
}

function makeDbase() {
  const tables = {};
  const logs = [];
  return {
    tables,
    logs,
    list: () => Object.keys(tables),
    read: key => tables[key],
    writeAtomic: function (key, value) {
      tables[key] = JSON.parse(JSON.stringify(value));
      return true;
    },
    removeAtomic: function (key) {
      delete tables[key];
      return true;
    },
    appendLog: function (channel, value) { logs.push({ channel, value }); }
  };
}

const api = loadOutbox();
const db = makeDbase();
const now = 1700000000000;
const record = {
  localId: 'local_1', clientMsgId: 'local_1', chatType: 'private', chatId: 'peer',
  chatName: 'Peer', rawMessage: 'secret-message', state: 'queued', attempt: 0,
  createdAt: now, updatedAt: now,
  displayMessage: { localId: 'local_1', text: 'secret-message', raw: 'secret-message', time: now / 1000, isSelf: true }
};

assert.strictEqual(api.writeChatyOutboxRecord(db, record), true);
assert.strictEqual(api.listChatyOutboxRecords(db).length, 1);
assert.strictEqual(api.readChatyOutboxRecord(db, 'local_1').clientMsgId, 'local_1');
assert.strictEqual(api.CHATY_OUTBOX_LIMIT, 200);
assert.strictEqual(api.CHATY_OUTBOX_ACK_TIMEOUT_MS, 15000);

const preparing = api.recoverChatyOutboxRecord(Object.assign({}, record, { state: 'preparing' }), now + 1);
assert.strictEqual(preparing.state, 'queued', 'pre-socket work must be retried');
const unchangedQueued = api.recoverChatyOutboxRecord(Object.assign({}, record), now + 1);
assert.strictEqual(unchangedQueued.updatedAt, now, 'stable queued records must not be rewritten on every scan');
const written = api.recoverChatyOutboxRecord(Object.assign({}, record, {
  state: 'sending', socketWrittenAt: now, ackDeadline: now + 1000
}), now + 1);
assert.strictEqual(written.state, 'uncertain', 'socket-written work must not auto-retry after recovery');
const timedOut = api.recoverChatyOutboxRecord(Object.assign({}, record, {
  state: 'awaiting_ack', socketWrittenAt: now, ackDeadline: now + 10
}), now + 20);
assert.strictEqual(timedOut.state, 'uncertain');
const confirmed = api.normalizeChatyOutboxRecord(Object.assign({}, record, {
  state: 'sent', serverMessageId: '9223372036854775807', serverTime: 1700000001
}));
assert.strictEqual(confirmed.serverMessageId, '9223372036854775807', 'server ids must remain lossless strings');

let merged = api.mergeChatyOutboxMessages([], [record], 'private', 'peer');
assert.strictEqual(merged.length, 1);
assert.strictEqual(merged[0].sendStatus, 'queued');
merged = api.mergeChatyOutboxMessages([{ localId: 'local_1', text: 'old', time: now / 1000, isSelf: true }], [
  Object.assign({}, record, { state: 'uncertain', errorText: 'unknown' })
], 'private', 'peer');
assert.strictEqual(merged.length, 1, 'outbox merge must not duplicate an optimistic message');
assert.strictEqual(merged[0].sendStatus, 'uncertain');

const duplicateTextRecords = [
  Object.assign({}, record, { localId: 'local_1', clientMsgId: 'local_1' }),
  Object.assign({}, record, { localId: 'local_2', clientMsgId: 'local_2', createdAt: now + 1,
    displayMessage: { localId: 'local_2', text: 'secret-message', raw: 'secret-message', time: now / 1000, isSelf: true } })
];
merged = api.mergeChatyOutboxMessages([], duplicateTextRecords, 'private', 'peer');
assert.strictEqual(merged.length, 2, 'same-content messages with distinct client ids must remain distinct');

api.appendChatyOutboxLog(db, 'enqueue', {
  channel: 'foreground', state: 'queued', result: 'accepted', queueCount: 1,
  message: 'secret-message', chatId: 'peer', token: 'secret-token', url: 'wss://secret.invalid'
});
const logged = JSON.stringify(db.logs);
assert(!logged.includes('secret-message'));
assert(!logged.includes('secret-token'));
assert(!logged.includes('secret.invalid'));
assert(!logged.includes('peer'));

assert.strictEqual(api.removeChatyOutboxRecord(db, 'local_1'), true);
assert.strictEqual(api.readChatyOutboxRecord(db, 'local_1'), null);

// Integration/source invariants: durable write precedes UI history and transport notification.
const doSendStart = chaty.indexOf('doSend: function (text)');
const doSendEnd = chaty.indexOf('scrollToBottom: function', doSendStart);
const doSend = chaty.slice(doSendStart, doSendEnd);
assert(doSend.indexOf('writeChatyOutboxRecord') >= 0);
assert(doSend.indexOf('writeChatyOutboxRecord') < doSend.indexOf('msgArray.push(msgObj)'));
assert(doSend.indexOf('msgArray.push(msgObj)') < doSend.indexOf("_notifyBgEngine('outbox_enqueue'"));
assert(!doSend.includes('if (!this.wsConnected) return'));
assert(page.includes("m.sendStatus === 'queued'"));
assert(page.includes("m.sendStatus === 'uncertain'"));
assert(page.includes('canRetryContextMessage'));
assert(page.includes('if (this.doSend(msg) === true)'));
assert(chaty.includes("record.state = 'uncertain'"));
assert(chaty.includes("record.state = 'awaiting_ack'"));
assert(chaty.includes("payload.action === 'outbox_enqueue'"));
assert(chaty.includes("await Promise.resolve(this._sendChatyBgPacket(nextPayload))"), 'async socket rejections must be observed');
assert(chaty.includes("this._writeChatyBgOutbox(record, 'prepared')"), 'prepared media references must survive restart');
assert(chaty.includes("if (recovered.state === 'sent')"), 'confirmed outbox records must repair history before cleanup');
assert(chaty.includes('record.serverMessageId ='), 'confirmed server ids must be kept until history is durable');
assert(!chaty.includes(".catch(function () {\n        return null;\n      });"), 'send-chain failures must not be silently swallowed');

assert(datasCpp.includes('write_string_to_file_atomic'));
assert(datasCpp.includes('fsync(fd)'));
assert(datasCpp.includes('rename(tempPath.data(), filePath.c_str())'));
assert(datasCpp.includes('SetProtoMethod("writeAtomic"'));
assert(datasCpp.includes('SetProtoMethod("removeAtomic"'));

console.log('Chatty outbox tests passed');
