const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/,
    'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqBgMixin } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const methods = qqBgMixin.methods;
  const persisted = {};
  let failWrites = true;
  let retries = 0;
  const db = {
    read(key) { return persisted[key] || []; },
    write(key, value) {
      if (failWrites && key.startsWith('ob_msg_')) return false;
      persisted[key] = JSON.parse(JSON.stringify(value));
      return true;
    }
  };
  const message = { msgId: '123', time: 10, senderId: '20002', fingerprint: 'f' };
  const ctx = {
    $qqBgDbase: db,
    _bgMsgBuf: { private_20002: { chatType: 'private', chatId: '20002', msgs: [message] } },
    _bgChatAgg: { private_20002: { chatType: 'private', chatId: '20002', chatName: 'friend',
      lastMsg: 'hello', lastTime: 10, unreadDelta: 1 } },
    _bgMsgIsDupInArray: methods._bgMsgIsDupInArray,
    _queueBgMsgFlush() { retries++; },
    flushBgMsgBuffer: methods.flushBgMsgBuffer
  };
  assert.equal(ctx.flushBgMsgBuffer(), false);
  assert.equal(ctx._bgMsgBuf.private_20002.msgs.length, 1);
  assert.equal(ctx._bgChatAgg.private_20002.unreadDelta, 1);
  assert.equal(retries, 1);
  failWrites = false;
  assert.equal(ctx.flushBgMsgBuffer(), true);
  assert.equal(ctx._bgMsgBuf.private_20002, undefined);
  assert.equal(ctx._bgChatAgg.private_20002, undefined);
  const normalWrite = db.write;

  ctx._bgChatAgg.private_20002 = { chatType: 'private', chatId: '20002', chatName: 'friend',
    lastMsg: 'silent-chat', lastTime: 10001, unreadDelta: 1 };
  db.write = (key, value) => key === 'ob_chat_list' ? true : normalWrite(key, value);
  assert.equal(ctx.flushBgMsgBuffer(), false);
  assert.equal(ctx._bgChatAgg.private_20002.unreadDelta, 1);
  db.write = normalWrite;
  assert.equal(ctx.flushBgMsgBuffer(), true);
  assert.equal(persisted.ob_msg_private_20002.length, 1);

  ctx._bgMsgBuf.private_20002 = { chatType: 'private', chatId: '20002',
    msgs: Array.from({ length: 620 }, (_, i) => ({ msgId: String(1000 + i), time: i + 20,
      senderId: '20002', fingerprint: 'f' + i })) };
  assert.equal(ctx.flushBgMsgBuffer(), true);
  assert.equal(ctx._bgMsgBuf.private_20002, undefined);
  assert.equal(persisted.ob_msg_private_20002.length, 500);
  assert.equal(persisted.ob_msg_private_20002[499].msgId, '1619');

  ctx._bgMsgBuf.private_20002 = { chatType: 'private', chatId: '20002',
    msgs: [{ msgId: 'older-than-cache', time: 1, senderId: '20002', fingerprint: 'older' }] };
  assert.equal(ctx.flushBgMsgBuffer([{ msgId: 'older-than-cache', time: 1, senderId: '20002', fingerprint: 'older' }]), true);
  assert.equal(persisted.ob_msg_private_20002.length, 500);
  assert.equal(persisted.ob_msg_private_20002.some(item => item.msgId === 'older-than-cache'), false);
  assert.equal(persisted.ob_msg_private_20002[499].msgId, '1619');

  ctx._bgMsgBuf.private_20002 = { chatType: 'private', chatId: '20002',
    msgs: [{ msgId: 'silent-failure', time: 9999, senderId: '20002', fingerprint: 'silent' }] };
  db.write = (key, value) => key.startsWith('ob_msg_') ? true : normalWrite(key, value);
  assert.equal(ctx.flushBgMsgBuffer(), false);
  assert.equal(ctx._bgMsgBuf.private_20002.msgs.length, 1);
  db.write = normalWrite;
  assert.equal(ctx.flushBgMsgBuffer(), true);

  ctx._bgMsgBuf.private_20002 = { chatType: 'private', chatId: '20002',
    msgs: [{ msgId: 'not-flushed-to-disk', time: 10000, senderId: '20002', fingerprint: 'disk' }] };
  db.flush = () => false;
  assert.equal(ctx.flushBgMsgBuffer(), false);
  assert.equal(ctx._bgMsgBuf.private_20002.msgs.length, 1);
  clearTimeout(ctx._bgMsgFlushTimer);
  delete db.flush;
  assert.equal(ctx.flushBgMsgBuffer(), true);

  ctx._bgChatAgg.private_20002 = { chatType: 'private', chatId: '20002', chatName: 'friend',
    lastMsg: 'new', lastTime: 9999, unreadDelta: 1 };
  db.write = (key, value) => key === 'ob_chat_list' ? false : normalWrite(key, value);
  assert.equal(ctx.flushBgMsgBuffer(), false);
  assert.equal(ctx._bgChatAgg.private_20002.unreadDelta, 1);
  db.write = normalWrite;
  assert.equal(ctx.flushBgMsgBuffer(), true);
  assert.equal(ctx._bgChatAgg.private_20002, undefined);
  const orderedData = { ob_chat_list: [
    { type: 'private', id: '30003', lastTime: 300, lastMsg: 'latest', unread: 0 },
    { type: 'private', id: '20002', lastTime: 200, lastMsg: 'newer', unread: 0 }
  ] };
  const orderedDb = {
    read(key) { return JSON.parse(JSON.stringify(orderedData[key] || [])); },
    write(key, value) { orderedData[key] = JSON.parse(JSON.stringify(value)); return true; }
  };
  const orderedCtx = {
    $qqBgDbase: orderedDb, _bgMsgBuf: {},
    _bgChatAgg: { private_20002: { chatType: 'private', chatId: '20002', chatName: 'friend',
      lastMsg: 'delayed', lastTime: 150, unreadDelta: 1 } },
    _queueBgMsgFlush() {}
  };
  assert.equal(methods.flushBgMsgBuffer.call(orderedCtx), true);
  assert.deepEqual(orderedData.ob_chat_list.map(chat => chat.id), ['30003', '20002']);
  assert.equal(orderedData.ob_chat_list[1].lastMsg, 'newer');
  assert.equal(orderedData.ob_chat_list[1].unread, 1);

  ctx._bgChatAgg.private_20002 = { chatType: 'private', chatId: '20002', chatName: 'friend',
    lastMsg: 'ambiguous', lastTime: 10000, unreadDelta: 1 };
  const normalRead = db.read;
  let readAfterWriteFails = false;
  db.read = key => {
    if (key === 'ob_chat_list' && readAfterWriteFails) {
      readAfterWriteFails = false;
      throw new Error('transient readback error');
    }
    return normalRead(key);
  };
  db.write = (key, value) => {
    const result = normalWrite(key, value);
    if (key === 'ob_chat_list') readAfterWriteFails = true;
    return result;
  };
  assert.equal(ctx.flushBgMsgBuffer(), false);
  const beforeRetryUnread = persisted.ob_chat_list[0].unread;
  ctx._bgChatAgg.private_20002.unreadDelta += 1;
  db.write = normalWrite;
  db.read = normalRead;
  assert.equal(ctx.flushBgMsgBuffer(), true);
  assert.equal(persisted.ob_chat_list[0].unread, beforeRetryUnread + 1);

  const sent = [];
  const batchCtx = {
    qqBgWs: { send(value) { sent.push(JSON.parse(value)); } }, qqBgConnected: true,
    handleQQBgEvent() {}, flushBgMsgBuffer() { return false; }
  };
  methods.handleQQBgBatch.call(batchCtx, { batch_id: 'b1', messages: [{}] });
  assert.equal(sent.length, 0);
  batchCtx.flushBgMsgBuffer = () => true;
  batchCtx.handleQQBgEvent = () => false;
  methods.handleQQBgBatch.call(batchCtx, { batch_id: 'b1', messages: [{}] });
  assert.equal(sent.length, 0);
  batchCtx.handleQQBgEvent = () => true;
  methods.handleQQBgBatch.call(batchCtx, { batch_id: 'b1', messages: [{}] });
  assert.equal(sent[0].action, 'msg_ack');

  const duplicate = { message_type: 'private', user_id: '20002', message_id: 'persisted-id',
    message: 'hello', time: 25, sender: { user_id: '20002', nickname: 'friend' } };
  const duplicateDb = { read(key) { return key === 'ob_msg_private_20002'
    ? [{ msgId: 'persisted-id', senderId: '20002', time: 25, fingerprint: 'hello' }] : []; } };
  let notices = 0;
  const duplicateCtx = {
    $qqBgDbase: duplicateDb, qqBgUnread: 0,
    _getBgSelfId() { return '10001'; }, qqExtractText() { return 'hello'; },
    qqParseMessageParts() { return []; }, _bgChatNameOf() { return 'friend'; },
    _queueBgMsgFlush() {}, _pushMsgToFg() {}, pushDesktopNotice() { notices++; }
  };
  assert.equal(methods.handleQQBgMessage.call(duplicateCtx, duplicate), true);
  assert.equal(duplicateCtx.qqBgUnread, 0);
  assert.equal(notices, 0);
  assert.equal(duplicateCtx._bgMsgBuf, undefined);
  const validPrelogin = { post_type: 'message', message_type: 'private', user_id: '20002', message_id: 'queued-valid' };
  const replayed = [];
  const preloginCtx = {
    qqBgConnected: true, _qqBgDirectIdentityReady: true,
    _qqBgPreloginMessages: [
      { post_type: 'message', message_type: 'private', user_id: '10001', message_id: 'bad-no-target' },
      validPrelogin
    ],
    _getBgSelfId() { return '10001'; },
    handleQQBgMessage(event) { replayed.push(event.message_id); return true; },
    flushBgMsgBuffer() { return true; }
  };
  assert.equal(methods._drainQQBgPreloginMessages.call(preloginCtx), true);
  assert.deepEqual(replayed, ['queued-valid']);
  assert.equal(preloginCtx._qqBgPreloginMessages.length, 0);
  assert.match(preloginCtx.qqBgStatusMessage, /跳过/);
  preloginCtx._qqBgPreloginMessages = [validPrelogin];
  preloginCtx.handleQQBgMessage = () => false;
  assert.equal(methods._drainQQBgPreloginMessages.call(preloginCtx), false);
  assert.equal(preloginCtx._qqBgPreloginMessages.length, 1);
  clearTimeout(preloginCtx._qqBgPreloginTimer);
  preloginCtx._qqBgPreloginTimer = null;
  let tipFlushes = 0;
  const backgroundTip = {
    qqBgWs: {}, _qqBgDirectMode: true,
    $qqBgDbase: { read() { return []; } },
    _queueBgMsgFlush() {}, flushBgMsgBuffer() { tipFlushes++; return true; },
    _pushMsgToFg() { throw new Error('direct tip must wait for durable DB sync'); }
  };
  const bgTipEvent = { post_type: 'notice', notice_type: 'group_increase',
    group_id: '30003', user_id: '20002', time: 42 };
  methods.handleQQNotice.call(backgroundTip, bgTipEvent);
  methods.handleQQNotice.call(backgroundTip, bgTipEvent);
  assert.equal(backgroundTip._bgMsgBuf.group_30003.msgs.length, 1);
  assert.equal(backgroundTip._bgChatAgg.group_30003.unreadDelta, 0);
  assert.equal(tipFlushes, 2);

  let foregroundPushes = 0;
  const historyCtx = {
    $qqBgDbase: { read() { return []; } }, qqBgUnread: 0,
    _getBgSelfId() { return '10001'; }, qqExtractText(value) { return value; },
    qqParseMessageParts() { return []; }, _bgChatNameOf() { return 'friend'; },
    _queueBgMsgFlush() {}, _pushMsgToFg() { foregroundPushes++; }, pushDesktopNotice() { notices++; }
  };
  const historyEvent = (id, time, body) => ({ message_type: 'private', user_id: '20002',
    message_id: id, time, message: body, sender: { user_id: '20002', nickname: 'friend' } });
  assert.equal(methods.handleQQBgMessage.call(historyCtx, historyEvent('new', 120, 'newer'),
    { countUnread: true, suppressNotice: true, history: true }), true);
  assert.equal(methods.handleQQBgMessage.call(historyCtx, historyEvent('old', 80, 'older'),
    { countUnread: false, suppressNotice: true, history: true }), true);
  assert.equal(historyCtx.qqBgUnread, 1);
  assert.equal(historyCtx._bgChatAgg.private_20002.unreadDelta, 1);
  assert.equal(historyCtx._bgChatAgg.private_20002.lastMsg, 'newer');
  assert.equal(historyCtx._bgChatAgg.private_20002.lastTime, 120);
  assert.equal(notices, 0);
  assert.equal(foregroundPushes, 0);
  historyCtx._qqFgActive = true;
  historyCtx._qqBgOpenChat = 'private_20002';
  assert.equal(methods.handleQQBgMessage.call(historyCtx, historyEvent('open-chat', 130, 'current'),
    { countUnread: true, suppressNotice: true }), true);
  assert.equal(historyCtx.qqBgUnread, 1);

  const doubleCountStore = { ob_chat_list: [{ type: 'private', id: '20002', unread: 6,
    lastTime: 120, lastMsg: 'newer' }] };
  const doubleCountCtx = { $qqBgDbase: {
    read(key) { return JSON.parse(JSON.stringify(doubleCountStore[key] || [])); },
    write(key, value) { doubleCountStore[key] = JSON.parse(JSON.stringify(value)); return true; }
  }, _bgMsgBuf: {}, _bgChatAgg: { private_20002: { chatType: 'private', chatId: '20002',
    chatName: 'friend', lastMsg: 'newer', lastTime: 120, unreadDelta: 1, baseUnread: 5 } },
  _bgMsgIsDupInArray: methods._bgMsgIsDupInArray, _queueBgMsgFlush() {} };
  assert.equal(methods.flushBgMsgBuffer.call(doubleCountCtx), true);
  assert.equal(doubleCountStore.ob_chat_list[0].unread, 6);
  console.log('QQ background buffer checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
