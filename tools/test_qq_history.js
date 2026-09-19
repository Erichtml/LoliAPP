const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/, 'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqbotMixin, qqNormalizeNapCatHistory, qqCompareHistorySeq, qqIsDuplicateHistoryMessage } =
    await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));

  const history = qqNormalizeNapCatHistory([
    { message_type: 'private', user_id: '10001', target_id: '20002', sender: { user_id: '10001' }, message_seq: '90071992547409930', message_id: 1, message: 'one' },
    { message_type: 'private', user_id: '20002', target_id: '10001', sender: { user_id: '20002' }, message_seq: '90071992547409929', message_id: 2, message: 'two' }
  ], '10001');
  assert.deepEqual(history.map(item => item.chatId), ['20002', '20002']);
  assert.equal(history[0].seq, '90071992547409930');
  assert.equal(qqCompareHistorySeq('90071992547409930', '90071992547409929'), 1);
  const rawHistory = qqNormalizeNapCatHistory([{ message_type: 'private', user_id: '20002',
    message_seq: '10', message_id: 3, raw_message: 'raw history body' }], '10001');
  assert.equal(rawHistory[0].packet.message, 'raw history body');
  assert.equal(qqNormalizeNapCatHistory([{ message_type: 'private', user_id: '20002',
    message_seq: '11', message_id: 4 }], '10001').length, 0);
  assert.equal(qqNormalizeNapCatHistory([{ message_type: 'group', group_id: '30003',
    message_seq: '12', message: 'missing sender' }], '10001').length, 0);

  const dedup = Array.from({ length: 100 }, (_, i) => ({ msgId: String(i + 1), time: i, senderId: '20002', fingerprint: 'f' + i }));
  assert.equal(qqIsDuplicateHistoryMessage(dedup, { msgId: '1', time: 0, senderId: '20002', fingerprint: 'f0' }), true);
  assert.equal(qqIsDuplicateHistoryMessage(dedup, { msgId: '101', time: 5, senderId: '20002', fingerprint: 'f5' }), false);
  dedup.push({ msgId: '101', time: 5, senderId: '20002', fingerprint: 'f5' });
  assert.equal(qqIsDuplicateHistoryMessage(dedup, { msgId: '101', time: 5, senderId: '20002', fingerprint: 'f5' }), true);

  const sent = [];
  const archived = [];
  const messages = [];
  const ctx = {
    wsConnected: true, historyPulling: false, echoCounter: 0,
    _histPull: { echo: '', gen: 0, timer: null, target: null },
    _histSeqCursor: { private_20002: '50' }, _histExhausted: {}, _histBackfilled: {}, _histBackfillKnown: {}, _histBackfillResume: {},
    _finishFgDirectRecoveryChat() {},
    selfId: '10001', currentChat: null, chatList: [{ type: 'private', id: '20002' }],
    $qqDbase: { read(key) { return key === 'ob_chat_list' ? [{ type: 'private', id: '20002' }] : null; } },
    saveChatListToDB() { return true; },
    wsSend(packet) { sent.push(packet); return true; }, getMessagesArray() { return messages; },
    handleHistoryMessage(packet) {
      if (messages.some(item => item.message_id === packet.message_id)) return packet;
      messages.push(packet);
      return packet;
    },
    _archiveHistoryPage(type, id, seq, page) { archived.push({ type, id, seq, page }); return true; },
    _clearBackfillCheckpoint() {},
    _histChatName(_type, id) { return id; }, toast() {}
  };
  Object.assign(ctx, {
    pullChatHistory: qqbotMixin.methods.pullChatHistory,
    handleHistoryPullResult: qqbotMixin.methods.handleHistoryPullResult
  });
  assert.equal(ctx.pullChatHistory('private', '20002', { fromLatest: true, mode: 'backfill', silent: true }), true);
  assert.equal(sent[0].params.message_seq, '0');
  ctx.handleHistoryPullResult({ echo: sent[0].echo, status: 'ok', retcode: 0, data: { messages: [
    { message_type: 'private', user_id: '20002', message_seq: '100', message_id: 2, sender: { user_id: '20002' }, message: 'hi' },
    { message_type: 'private', user_id: '30003', message_seq: '1', message_id: 999, sender: { user_id: '30003' }, message: 'foreign' }
  ] } });
  assert.equal(ctx._histSeqCursor.private_20002, '50');
  assert.equal(ctx._histExhausted.private_20002, undefined);
  assert.equal(messages.length, 0);
  assert.match(ctx.histPullStatus, /会话不匹配/);

  assert.equal(ctx.pullChatHistory('private', '20002', { mode: 'older', silent: true }), true);
  assert.equal(sent[1].params.message_seq, '50');
  ctx.handleHistoryPullResult({ echo: sent[1].echo, status: 'ok', retcode: 0, data: { messages: [
    { message_type: 'private', user_id: '20002', message_seq: '50', message_id: 3, sender: { user_id: '20002' }, message: 'same page' }
  ] } });
  assert.equal(ctx._histExhausted.private_20002, undefined);
  assert.equal(archived.length, 1);
  assert.equal(archived[0].seq, '50');

  const cursorBeforeFailure = ctx._histSeqCursor.private_20002;
  ctx._archiveHistoryPage = () => false;
  assert.equal(ctx.pullChatHistory('private', '20002', { mode: 'older', silent: true }), true);
  ctx.handleHistoryPullResult({ echo: sent[2].echo, status: 'ok', retcode: 0, data: { messages: [
    { message_type: 'private', user_id: '20002', message_seq: '40', message_id: 4, sender: { user_id: '20002' }, message: 'archive failure' }
  ] } });
  assert.equal(ctx._histSeqCursor.private_20002, cursorBeforeFailure);
  ctx._archiveHistoryPage = (_type, _id, seq, page) => { archived.push({ seq, page }); return true; };
  assert.equal(ctx.pullChatHistory('private', '20002', { mode: 'older', silent: true }), true);
  ctx.handleHistoryPullResult({ echo: sent[3].echo, status: 'ok', retcode: 0, data: { messages: [
    { message_type: 'private', user_id: '20002', message_seq: '40', message_id: 4, sender: { user_id: '20002' }, message: 'archive failure' }
  ] } });
  assert.equal(ctx._histSeqCursor.private_20002, '40');
  assert.equal(archived[archived.length - 1].page.length, 1);

  ctx._histBackfilled.private_20002 = true;
  assert.equal(ctx.pullChatHistory('private', '20002', { mode: 'backfill', silent: true }), true);
  ctx.handleHistoryPullResult({ echo: sent[4].echo, status: 'failed', retcode: 1400 });
  assert.equal(ctx._histBackfilled.private_20002, undefined);

  const saved = [];
  const allMessages = Array.from({ length: 550 }, (_, i) => ({ time: i, text: String(i) }));
  const dbCtx = {
    dbInitialized: true,
    $qqDbase: { read() { return []; }, write(key, value) { saved.push({ key, length: value.length }); } },
    messageStore: { private_20002: allMessages }
  };
  qqbotMixin.methods._saveChatMessagesToDBNow.call(dbCtx, 'private', '20002');
  assert.equal(dbCtx.messageStore.private_20002.length, 550);
  assert.equal(saved[0].length, 500);

  const sharedMessages = [{ localId: 'out-1', msgId: 'front', time: 10, senderId: '1', fingerprint: 'front' }];
  const sharedStore = { ob_msg_private_20002: [
    { localId: 'out-1', msgId: null, time: 9, senderId: '1', fingerprint: 'front' },
    { msgId: 'background', time: 11, senderId: '2', fingerprint: 'background' }
  ] };
  const sharedCtx = { dbInitialized: true, messageStore: { private_20002: sharedMessages },
    $qqDbase: { read(key) { return sharedStore[key]; }, write(key, value) { sharedStore[key] = value.slice(); return true; } } };
  assert.equal(qqbotMixin.methods._saveChatMessagesToDBNow.call(sharedCtx, 'private', '20002'), true);
  assert.deepEqual(sharedStore.ob_msg_private_20002.map(item => item.msgId), ['front', 'background']);
  assert.equal(sharedMessages.length, 2);
  const malformedForegroundStore = { ob_msg_private_20002: { preserved: true } };
  const malformedForegroundCtx = { dbInitialized: true,
    messageStore: { private_20002: [{ msgId: 'new', time: 12, senderId: '1' }] },
    $qqDbase: {
      read(key) { return malformedForegroundStore[key]; },
      write(key, value) { malformedForegroundStore[key] = value; return true; }
    } };
  assert.equal(qqbotMixin.methods._saveChatMessagesToDBNow.call(malformedForegroundCtx,
    'private', '20002'), false);
  assert.deepEqual(malformedForegroundStore.ob_msg_private_20002, { preserved: true });

  const store = {};
  const archiveDb = {
    read(key) { return store[key]; },
    write(key, value) { store[key] = JSON.parse(JSON.stringify(value)); }
  };
  const archiveCtx = {
    dbInitialized: true, $qqDbase: archiveDb,
    _histArchiveLoaded: {}, _histSeqCursor: {}, messageStore: { private_20002: [{ msgId: 'recent', time: 200, senderId: '2', fingerprint: 'recent' }] },
    getMessagesArray: qqbotMixin.methods.getMessagesArray,
    normalizeStoredMessage(value) { return value; },
    currentChat: { type: 'private', id: '20002' }, displayCount: 1
  };
  const older = { msgId: 'old', time: 100, senderId: '2', fingerprint: 'old' };
  assert.equal(qqbotMixin.methods._archiveHistoryPage.call(archiveCtx, 'private', '20002', '100', [older]), true);
  const olderToo = { msgId: 'older-too', time: 90, senderId: '2', fingerprint: 'older-too' };
  assert.equal(qqbotMixin.methods._archiveHistoryPage.call(archiveCtx, 'private', '20002', '100', [older, olderToo]), true);
  assert.equal(store.ob_hist_private_20002_p_100.length, 2);
  assert.equal(store.ob_hist_private_20002_meta.pages.length, 1);
  const healthyArchivePage = store.ob_hist_private_20002_p_100;
  store.ob_hist_private_20002_p_100 = { preserved: true };
  assert.equal(qqbotMixin.methods._archiveHistoryPage.call(archiveCtx, 'private', '20002', '100', [older]), false);
  assert.deepEqual(store.ob_hist_private_20002_p_100, { preserved: true });
  store.ob_hist_private_20002_p_100 = healthyArchivePage;
  const healthyArchiveMeta = store.ob_hist_private_20002_meta;
  store.ob_hist_private_20002_meta = { pages: 'corrupted' };
  assert.equal(qqbotMixin.methods._archiveHistoryPage.call(archiveCtx, 'private', '20002', '80', [olderToo]), false);
  assert.deepEqual(store.ob_hist_private_20002_meta, { pages: 'corrupted' });
  store.ob_hist_private_20002_meta = healthyArchiveMeta;
  const failedMetaDb = {
    read(key) { return store[key]; },
    write(key, value) { if (key.endsWith('_meta')) return false; store[key] = JSON.parse(JSON.stringify(value)); }
  };
  const failedMetaCtx = Object.assign({}, archiveCtx, { $qqDbase: failedMetaDb });
  assert.equal(qqbotMixin.methods._archiveHistoryPage.call(failedMetaCtx, 'private', '20002', '80', [olderToo]), false);
  const corruptPageDb = {
    read(key) {
      const value = store[key];
      if (key === 'ob_hist_private_20002_p_70' && Array.isArray(value)) {
        return value.map(message => Object.assign({}, message, { msgId: 'corrupted' }));
      }
      return value;
    },
    write(key, value) { store[key] = JSON.parse(JSON.stringify(value)); }
  };
  assert.equal(qqbotMixin.methods._archiveHistoryPage.call(
    Object.assign({}, archiveCtx, { $qqDbase: corruptPageDb }), 'private', '20002', '70', [olderToo]), false);
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(archiveCtx, 'private', '20002'), 2);
  assert.equal(archiveCtx.messageStore.private_20002.length, 3);
  assert.equal(archiveCtx.messages[0].msgId, 'older-too');
  assert.equal(archiveCtx._histSeqCursor.private_20002, '100');
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(archiveCtx, 'private', '20002'), 0);

  store.ob_qq_recall_10001_private_20002_old = { msgId: 'old', recalled: true };
  let failTombstoneRead = true;
  const transientArchiveDb = {
    read(key) {
      if (key === 'ob_qq_recall_10001_private_20002_old' && failTombstoneRead) {
        failTombstoneRead = false;
        throw new Error('transient tombstone read failure');
      }
      return archiveDb.read(key);
    },
    write: archiveDb.write
  };
  const transientArchiveCtx = Object.assign({}, archiveCtx, {
    selfId: '10001', $qqDbase: transientArchiveDb,
    _histArchiveLoaded: {}, _histSeqCursor: {},
    messageStore: { private_20002: [{ msgId: 'recent', time: 200, senderId: '2', fingerprint: 'recent' }] },
    normalizeStoredMessage(value) { return Object.assign({}, value); }
  });
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(transientArchiveCtx, 'private', '20002'), 0);
  assert.equal(transientArchiveCtx.messageStore.private_20002.length, 1);
  assert.equal(transientArchiveCtx._histArchiveLoaded.private_20002, undefined);
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(transientArchiveCtx, 'private', '20002'), 2);
  assert.equal(transientArchiveCtx.messageStore.private_20002.find(message => message.msgId === 'old').recalled, true);
  const recalledArchiveCtx = Object.assign({}, archiveCtx, {
    selfId: '10001', _histArchiveLoaded: {}, _histSeqCursor: {},
    messageStore: { private_20002: [{ msgId: 'recent', time: 200, senderId: '2', fingerprint: 'recent' }] },
    normalizeStoredMessage(value) { return Object.assign({}, value); }
  });
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(recalledArchiveCtx, 'private', '20002'), 2);
  const recalledOlder = recalledArchiveCtx.messageStore.private_20002.find(message => message.msgId === 'old');
  assert.equal(recalledOlder.recalled, true);
  assert.equal(recalledOlder.text, '消息已撤回');
  assert.equal(store.ob_hist_private_20002_p_100.find(message => message.msgId === 'old').recalled, undefined);
  const staleVisible = { msgId: 'old', time: 100, senderId: '2', text: '旧正文', fingerprint: 'old' };
  const duplicateArchiveCtx = Object.assign({}, recalledArchiveCtx, {
    _histArchiveLoaded: {}, _histSeqCursor: {},
    messageStore: { private_20002: [staleVisible] }
  });
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(duplicateArchiveCtx, 'private', '20002'), 1);
  assert.equal(staleVisible.recalled, true);
  assert.equal(staleVisible.text, '消息已撤回');

  store.ob_hist_private_20002_meta.pages.push({ key: 'ob_hist_private_20002_p_50', seq: '50', count: 1 });
  store.ob_hist_private_20002_p_50 = [olderToo];
  store.ob_hist_private_20002_p_100 = null;
  const brokenCtx = Object.assign({}, archiveCtx, {
    _histArchiveLoaded: {}, _histSeqCursor: {},
    messageStore: { private_20002: [{ msgId: 'recent', time: 200, senderId: '2', fingerprint: 'recent' }] }
  });
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(brokenCtx, 'private', '20002'), 0);
  assert.equal(brokenCtx._histSeqCursor.private_20002, undefined);
  store.ob_hist_private_20002_p_100 = [null, olderToo];
  assert.equal(qqbotMixin.methods._loadArchivedHistoryPage.call(brokenCtx, 'private', '20002'), 0);
  assert.equal(brokenCtx._histSeqCursor.private_20002, undefined);

  let retried = false;
  const retryCtx = {
    currentChat: { type: 'private', id: '20002' }, historyPulling: false,
    _histExhausted: { private_20002: true }, historyNoMore: true,
    _loadArchivedHistoryPage() { return 0; }, pullChatHistory() { retried = true; }
  };
  qqbotMixin.methods.pullOlderHistory.call(retryCtx);
  assert.equal(retried, true);
  assert.equal(retryCtx.historyNoMore, false);

  const backfillPackets = [];
  const backfillMessages = [{ msgId: 'old-known', time: 1, senderId: '20002', fingerprint: 'known' }];
  const backfillCtx = {
    wsConnected: true, historyPulling: false, echoCounter: 0, selfId: '10001',
    currentChat: { type: 'private', id: '20002' }, chatList: [{ type: 'private', id: '20002' }],
    $qqDbase: { read(key) { return key === 'ob_chat_list' ? [{ type: 'private', id: '20002' }] : null; } },
    saveChatListToDB() { return true; },
    _histPull: { echo: '', gen: 0, timer: null, target: null },
    _histSeqCursor: {}, _histExhausted: {}, _histBackfilled: {}, _histBackfillKnown: {}, _histBackfillResume: {},
    wsSend(packet) { backfillPackets.push(packet); return true; },
    getMessagesArray() { return backfillMessages; },
    handleHistoryMessage(packet) {
      const found = backfillMessages.find(item => item.msgId === String(packet.message_id));
      if (found) return found;
      const message = { msgId: String(packet.message_id), time: packet.time, senderId: packet.sender_id };
      backfillMessages.push(message);
      return message;
    },
    _archiveHistoryPage() { return true; }, _clearBackfillCheckpoint() {}, _finishFgDirectRecoveryChat() {},
    toast() {}, _dbgScroll() {}, scrollToBottom() {}
  };
  Object.assign(backfillCtx, {
    pullChatHistory: qqbotMixin.methods.pullChatHistory,
    backfillChatHistory: qqbotMixin.methods.backfillChatHistory,
    handleHistoryPullResult: qqbotMixin.methods.handleHistoryPullResult
  });
  assert.equal(backfillCtx.backfillChatHistory('private', '20002', true), true);
  backfillCtx._histBackfilled.private_20002 = true;
  assert.equal(backfillPackets[0].params.message_seq, '0');
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[0].echo, status: 'ok', retcode: 0,
    data: { messages: Array.from({ length: 30 }, (_, i) => ({ message_type: 'private', user_id: '20002',
      sender: { user_id: '20002' }, message_seq: String(100 - i), message_id: 100 - i, time: 100 - i, message: 'gap' })) } });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(backfillPackets.length, 2);
  assert.equal(backfillPackets[1].params.message_seq, '71');
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[1].echo, status: 'ok', retcode: 0,
    data: { messages: [
      { message_type: 'private', user_id: '20002', sender: { user_id: '20002' }, message_seq: '71', message_id: 71, time: 71, message: 'overlap' },
      { message_type: 'private', user_id: '20002', sender: { user_id: '20002' }, message_seq: '70', message_id: 'old-known', time: 1, message: 'known' }
    ] } });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(backfillPackets.length, 2);
  assert.equal(backfillCtx._histBackfillKnown.private_20002, undefined);

  const checkpointStore = {};
  backfillCtx.dbInitialized = true;
  backfillCtx.$qqDbase = {
    read(key) { return key === 'ob_chat_list' ? [{ type: 'private', id: '20002' }] : checkpointStore[key]; },
    write(key, value) { checkpointStore[key] = value; return true; }
  };
  backfillCtx._saveBackfillCheckpoint = qqbotMixin.methods._saveBackfillCheckpoint;
  backfillCtx._clearBackfillCheckpoint = qqbotMixin.methods._clearBackfillCheckpoint;
  backfillCtx._histBackfillKnown.private_20002 = { 'id:old-known': true };
  backfillCtx._histBackfilled.private_20002 = true;
  assert.equal(backfillCtx.pullChatHistory('private', '20002', {
    mode: 'backfill', cursor: '101', count: 30, page: 100, silent: true
  }), true);
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[2].echo, status: 'ok', retcode: 0,
    data: { messages: Array.from({ length: 30 }, (_, i) => ({ message_type: 'private', user_id: '20002',
      sender: { user_id: '20002' }, message_seq: String(100 - i), message_id: 100 - i, time: 100 - i, message: 'gap' })) } });
  assert.equal(checkpointStore.ob_hist_backfill_private_20002.cursor, '71');
  assert.equal(backfillCtx._histBackfilled.private_20002, undefined);
  assert.equal(backfillCtx.backfillChatHistory('private', '20002', true), true);
  backfillCtx._histBackfilled.private_20002 = true;
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[3].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
      message_seq: '100', message_id: 100, time: 100, message: 'gap' }] } });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(backfillPackets[4].params.message_seq, '71');
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[4].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
      message_seq: '70', message_id: 'old-known', time: 1, message: 'known' }] } });
  assert.equal(checkpointStore.ob_hist_backfill_private_20002, null);

  // 短页不是终点；同页的新端已知、旧端缺失也必须继续向前补。
  backfillCtx._histBackfilled.private_20002 = true;
  backfillCtx._histBackfillKnown.private_20002 = { 'id:old-known': true };
  assert.equal(backfillCtx.pullChatHistory('private', '20002', {
    mode: 'backfill', cursor: '0', count: 30, page: 1, silent: true
  }), true);
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[5].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
      message_seq: '300', message_id: 300, time: 300, message: 'short page' }] } });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(backfillPackets[6].params.message_seq, '300');
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[6].echo, status: 'ok', retcode: 0,
    data: { messages: [
      { message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
        message_seq: '299', message_id: 'old-known', time: 1, message: 'known' },
      { message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
        message_seq: '298', message_id: 298, time: 298, message: 'missing older' }
    ] } });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(backfillPackets[7].params.message_seq, '298');
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[7].echo, status: 'ok', retcode: 0,
    data: { messages: [] } });
  assert.equal(backfillCtx._histBackfillKnown.private_20002, undefined);
  let silentUpdate;
  qqbotMixin.methods.touchChatSilent.call({ currentChat: null, scheduleChatListSave() {}, updateChatEntry(type, id, options) {
    silentUpdate = options;
  } }, 'private', '20002', 'friend', 'old message', 1, false);
  assert.equal(silentUpdate.incrementUnread, false);
  backfillCtx._histBackfilled.private_20002 = true;
  assert.equal(backfillCtx.pullChatHistory('private', '20002', {
    mode: 'backfill', cursor: '0', count: 30, page: 1, silent: true
  }), true);
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[8].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '99999', sender: { user_id: '99999' },
      message_seq: '400', message_id: 400, time: 400, message: 'foreign chat' }] } });
  assert.equal(backfillCtx._histBackfilled.private_20002, undefined);
  assert.match(backfillCtx.histPullStatus, /会话不匹配/);
  const originalHistoryHandler = backfillCtx.handleHistoryMessage;
  backfillCtx.handleHistoryMessage = () => undefined;
  backfillCtx._histBackfilled.private_20002 = true;
  assert.equal(backfillCtx.pullChatHistory('private', '20002', {
    mode: 'backfill', cursor: '0', count: 30, page: 1, silent: true
  }), true);
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[9].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
      message_seq: '500', message_id: 500, time: 500, message: 'handler failure' }] } });
  assert.equal(backfillCtx._histBackfilled.private_20002, undefined);
  assert.match(backfillCtx.histPullStatus, /本地归档失败/);
  backfillCtx.handleHistoryMessage = originalHistoryHandler;
  backfillCtx.saveChatListToDB = () => false;
  backfillCtx._histBackfilled.private_20002 = true;
  assert.equal(backfillCtx.pullChatHistory('private', '20002', {
    mode: 'backfill', cursor: '0', count: 30, page: 1, silent: true
  }), true);
  backfillCtx.handleHistoryPullResult({ echo: backfillPackets[10].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', sender: { user_id: '20002' },
      message_seq: '501', message_id: 501, time: 501, message: 'list write failure' }] } });
  assert.equal(backfillCtx._histBackfilled.private_20002, undefined);
  assert.match(backfillCtx.histPullStatus, /本地归档失败/);
  console.log('QQ history checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
