const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/, 'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqbotMixin } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const messages = [];
  const sent = [];
  const store = {};
  const dbase = {
    read(key) { return store[key] === undefined ? null : JSON.parse(JSON.stringify(store[key])); },
    write(key, value) { store[key] = JSON.parse(JSON.stringify(value)); return true; }
  };
  const ctx = {
    currentChat: { type: 'private', id: '20002', name: 'friend' }, wsConnected: false, backgroundMode: false,
    selfId: '10001', selfNick: 'me', echoCounter: 0, localMessageSeed: 0,
    pendingOutgoingByEcho: {}, _sendAckTimers: {}, processedMsgIds: {},
    $qqDbase: dbase, dbInitialized: true,
    extractText(value) { return value; }, parseMessageParts(value) { return [{ type: 'text', text: value }]; },
    getMessagesArray() { return messages; }, saveChatMessagesToDB() {}, touchChat() {}, clearUnread() {}, scrollToBottom() {},
    wsSend(value) { assert.equal(store.ob_qq_outbox.length > 0, true); sent.push(value); return true; },
    nextLocalMessageId: qqbotMixin.methods.nextLocalMessageId,
    markPendingOutgoingUncertain: qqbotMixin.methods.markPendingOutgoingUncertain,
    extractSendAckMessageId: qqbotMixin.methods.extractSendAckMessageId,
    journalOutgoing: qqbotMixin.methods.journalOutgoing,
    removeOutgoingJournal: qqbotMixin.methods.removeOutgoingJournal,
    updateOutgoingJournal: qqbotMixin.methods.updateOutgoingJournal,
    isOutgoingPersisted: qqbotMixin.methods.isOutgoingPersisted,
    _saveChatMessagesToDBNow() { dbase.write('ob_msg_private_20002', messages); return true; }
  };
  ctx.messages = messages;
  assert.equal(qqbotMixin.methods.doSend.call(ctx, 'hello'), false);
  assert.equal(messages.length, 0);
  ctx.wsConnected = true;
  const echo = qqbotMixin.methods.doSend.call(ctx, 'hello');
  assert.equal(sent.length, 1);
  assert.equal(messages[0].sendStatus, 'sending');
  ctx.markPendingOutgoingUncertain('connection lost', echo);
  assert.equal(messages[0].sendStatus, 'uncertain');
  qqbotMixin.methods.handleSendAck.call(ctx, { echo, status: 'ok', retcode: 0, data: { message_id: '321' } });
  assert.equal(messages[0].sendStatus, 'sent');
  assert.equal(messages[0].msgId, '321');
  assert.equal(store.ob_qq_outbox.length, 0);

  const failedEcho = qqbotMixin.methods.doSend.call(ctx, 'second');
  qqbotMixin.methods.handleSendAck.call(ctx, { echo: failedEcho, status: 'failed', retcode: 1400, data: { message_id: 'bogus' } });
  assert.equal(messages[1].sendStatus, 'failed');
  assert.equal(messages[1].msgId, null);
  assert.equal(store.ob_qq_outbox.length, 0);

  ctx.wsSend = () => false;
  const uncertainEcho = qqbotMixin.methods.doSend.call(ctx, 'third');
  assert.equal(typeof uncertainEcho, 'string');
  assert.equal(messages[2].sendStatus, 'uncertain');
  ctx.markPendingOutgoingUncertain('page closed', '', true);
  assert.equal(store.ob_qq_outbox.length, 1);

  const recovered = [];
  const recoveryCtx = {
    $qqDbase: dbase, dbInitialized: true, selfId: '10001',
    getMessagesArray() { return recovered; },
    extractText(value) { return value; },
    parseMessageParts(value) { return [{ type: 'text', text: value }]; },
    touchChatSilent() {}, saveChatListToDB() {},
    _saveChatMessagesToDBNow() { dbase.write('ob_msg_private_20002', recovered); return true; },
    isOutgoingPersisted: qqbotMixin.methods.isOutgoingPersisted
  };
  qqbotMixin.methods.recoverOutgoingJournal.call(recoveryCtx);
  assert.equal(recovered[0].sendStatus, 'uncertain');
  assert.equal(store.ob_qq_outbox.length, 0);

  ctx.wsSend = () => true;
  ctx._saveChatMessagesToDBNow = () => true;
  const durableAckEcho = qqbotMixin.methods.doSend.call(ctx, 'fourth');
  qqbotMixin.methods.handleSendAck.call(ctx, { echo: durableAckEcho, status: 'ok', retcode: 0, data: { message_id: '444' } });
  assert.equal(store.ob_qq_outbox.length, 1);
  assert.equal(store.ob_qq_outbox[0].status, 'sent');
  const recoveredAck = [];
  recoveryCtx.getMessagesArray = () => recoveredAck;
  recoveryCtx._saveChatMessagesToDBNow = () => { dbase.write('ob_msg_private_20002', recoveredAck); return true; };
  qqbotMixin.methods.recoverOutgoingJournal.call(recoveryCtx);
  assert.equal(recoveredAck[0].sendStatus, 'sent');
  assert.equal(recoveredAck[0].msgId, '444');
  assert.equal(store.ob_qq_outbox.length, 0);

  let sentWithoutStorage = false;
  const unavailableCtx = Object.assign({}, ctx, {
    journalOutgoing() { return false; },
    wsSend() { sentWithoutStorage = true; return true; }
  });
  assert.equal(qqbotMixin.methods.doSend.call(unavailableCtx, 'must-not-send'), false);
  assert.equal(sentWithoutStorage, false);

  let dispatched = false;
  assert.equal(qqbotMixin.methods.wsSend.call({ backgroundMode: true, wsConnected: false,
    _notifyBgEngine() { dispatched = true; return true; }
  }, { action: 'send_private_msg' }), false);
  assert.equal(dispatched, false);

  const loaded = qqbotMixin.methods.normalizeStoredMessage.call({ qqSafeString: String }, {
    schemaVersion: 2, senderId: '10001', senderName: 'me', text: 'old', parts: [{ type: 'text', text: 'old' }],
    time: 100, sendStatus: 'sending', isSelf: true
  });
  assert.equal(loaded.sendStatus, 'uncertain');
  assert.match(loaded.sendError, /未确认/);

  const localPending = { localId: 'local-1', msgId: null, sendStatus: 'sending',
    time: 10, senderId: '10001', fingerprint: 'pending' };
  const syncMessages = [localPending];
  const syncCtx = {
    $qqDbase: { read(key) { return key === 'ob_chat_list' ? [] : null; } },
    currentChat: { type: 'private', id: '20002' }, messageStore: { private_20002: syncMessages },
    loadMessagesFromDB() { return [
      { localId: 'local-1', msgId: '555', sendStatus: 'sent', time: 10, senderId: '10001', fingerprint: 'pending' },
      { msgId: 'from-bg', time: 11, senderId: '20002', fingerprint: 'background' }
    ]; }
  };
  qqbotMixin.methods._fullSyncFromDB.call(syncCtx);
  assert.equal(syncCtx.messageStore.private_20002, syncMessages);
  assert.deepEqual(syncMessages.map(item => item.msgId), ['555', 'from-bg']);
  assert.equal(syncMessages[0].sendStatus, 'sent');

  const reopenedMessages = [];
  const reopened = Object.assign({}, ctx, {
    echoCounter: 0, localMessageSeed: 0, pendingOutgoingByEcho: {}, _sendAckTimers: {},
    getMessagesArray() { return reopenedMessages; }, wsSend() { return true; }
  });
  const reopenedEcho = qqbotMixin.methods.doSend.call(reopened, 'after reopen');
  assert.notEqual(reopenedEcho, echo);
  assert.equal(reopenedEcho, 'send_' + reopenedMessages[0].localId);
  qqbotMixin.methods.handleSendAck.call(reopened, {
    echo, status: 'ok', retcode: 0, data: { message_id: 'stale-ack' }
  });
  assert.equal(reopenedMessages[0].sendStatus, 'sending');
  reopened.markPendingOutgoingUncertain('test cleanup', reopenedEcho, true);

  const ambiguousMessages = [];
  const ambiguous = Object.assign({}, ctx, {
    localMessageSeed: 0, pendingOutgoingByEcho: {}, _sendAckTimers: {},
    getMessagesArray() { return ambiguousMessages; }, wsSend() { return true; }
  });
  const noIdEcho = qqbotMixin.methods.doSend.call(ambiguous, 'no message ID');
  qqbotMixin.methods.handleSendAck.call(ambiguous, {
    echo: noIdEcho, status: 'ok', retcode: 0, data: {}
  });
  assert.equal(ambiguousMessages[0].sendStatus, 'uncertain');
  assert.match(ambiguousMessages[0].sendError, /未提供/);
  const loopbackEcho = qqbotMixin.methods.doSend.call(ambiguous, 'loopback first');
  ambiguousMessages[1].msgId = 'loopback-321';
  qqbotMixin.methods.handleSendAck.call(ambiguous, {
    echo: loopbackEcho, status: 'ok', retcode: 0, data: {}
  });
  assert.equal(ambiguousMessages[1].sendStatus, 'sent');
  assert.equal(ambiguousMessages[1].msgId, 'loopback-321');
  console.log('QQ send-state checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
