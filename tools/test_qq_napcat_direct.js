const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  assert.equal((source.match(/new this\.\$qq(?:Bg)?Fetch\.WebSocket\(url, \[\], \{ verifySSL: true \}\)/g) || []).length, 2);
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/, 'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqbotMixin, qqBgMixin, qqCreateAccountDataBridge } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const accountTables = { ob_ws_config: { selfId: '10001', wsUrl: 'ws://old.example', source: 'custom' },
    ob_ws_verified_identity: { selfId: '10001', wsUrl: 'ws://old.example', wsToken: '' },
    ob_chat_list: [{ id: 'legacy-unassigned' }] };
  const accountRaw = { read(key) { return accountTables[key]; }, write(key, value) { accountTables[key] = value; return true; }, flush() { return true; } };
  const accountDb = qqCreateAccountDataBridge(accountRaw);
  assert.equal(accountDb.owner(), '10001');
  const unverifiedRaw = { read(key) {
    return key === 'ob_ws_config' ? { selfId: '10001', wsUrl: 'ws://new.example', source: 'custom' }
      : key === 'ob_ws_verified_identity' ? accountTables.ob_ws_verified_identity : null;
  }, write() { return true; } };
  assert.equal(qqCreateAccountDataBridge(unverifiedRaw).owner(), '');
  const accountSessionRaw = { read(key) {
    if (key === 'ob_ws_config') return { selfId: '30003', source: 'account', wsUrl: 'wss://account.example/ws' };
    if (key === 'ob_account_session') return { qqUin: '30003' };
    return null;
  }, write() { return true; } };
  assert.equal(qqCreateAccountDataBridge(accountSessionRaw).owner(), '30003');
  assert.equal(accountDb.read('ob_chat_list'), undefined);
  assert.equal(accountDb.hasUnassignedLegacyData(), true);
  accountDb.write('ob_msg_private_20002', [{ msgId: 'first' }]);
  assert.deepEqual(accountTables.ob_acct_10001__ob_msg_private_20002, [{ msgId: 'first' }]);
  accountRaw.write('ob_ws_config', { selfId: '30003', source: 'custom' });
  assert.equal(accountDb.owner(), '10001');
  assert.equal(accountDb.setOwner('30003'), true);
  assert.equal(accountDb.read('ob_msg_private_20002'), undefined);
  accountDb.write('ob_msg_private_20002', [{ msgId: 'second' }]);
  assert.deepEqual(accountTables.ob_acct_10001__ob_msg_private_20002, [{ msgId: 'first' }]);
  assert.deepEqual(accountDb.read('ob_msg_private_20002'), [{ msgId: 'second' }]);
  accountRaw.write('ob_ws_config', { selfId: '', source: 'custom' });
  assert.equal(accountDb.setOwner(''), true);
  assert.equal(accountDb.write('ob_msg_private_20002', []), false);
  assert.equal(typeof qqCreateAccountDataBridge({ read() { return null; }, write() { return true; } }).flush, 'undefined');
  accountDb.setOwner('10001');
  const switchContext = {
    $qqDbase: accountDb, _msgSavePending: {}, _chatListDirty: false,
    chatList: [{ id: 'old' }], messageStore: { private_20002: [{ msgId: 'first' }] },
    messages: [{ msgId: 'first' }], currentChat: { id: '20002' },
    loadAllChatsFromDB() { this.chatList = this.$qqDbase.read('ob_chat_list') || []; },
    loadAddRequestsFromDB() {}, recoverOutgoingJournal() {},
    _switchQQDataOwner: qqbotMixin.methods._switchQQDataOwner
  };
  switchContext._msgSavePending.private_20002 = { chatType: 'private', chatId: '20002', timer: null,
    verifyReadback: true };
  switchContext._saveChatMessagesToDBNow = () => false;
  assert.equal(switchContext._switchQQDataOwner('30003'), false);
  assert.equal(accountDb.owner(), '10001');
  switchContext._saveChatMessagesToDBNow = () => true;
  assert.equal(switchContext._switchQQDataOwner('30003'), true);
  assert.equal(accountDb.owner(), '30003');
  assert.deepEqual(switchContext.chatList, []);
  assert.deepEqual(switchContext.messageStore, {});
  assert.equal(switchContext.currentChat, null);
  accountDb.setOwner('10001');
  let bgFlushOkay = false;
  const bgSwitchContext = {
    $qqBgDbase: accountDb, _bgMsgBuf: { private_20002: { msgs: [{ msgId: 'first' }] } },
    _bgChatAgg: { private_20002: { unreadDelta: 1 } }, qqBgUnread: 1,
    desktopMessages: [{ id: 'old' }], flushBgMsgBuffer() { return bgFlushOkay; },
    _switchQQBgDataOwner: qqBgMixin.methods._switchQQBgDataOwner
  };
  assert.equal(bgSwitchContext._switchQQBgDataOwner('30003'), false);
  assert.equal(accountDb.owner(), '10001');
  bgFlushOkay = true;
  assert.equal(bgSwitchContext._switchQQBgDataOwner('30003'), true);
  assert.deepEqual(bgSwitchContext._bgMsgBuf, {});
  assert.deepEqual(bgSwitchContext.desktopMessages, []);
  let stalePushApplied = 0;
  const stalePushContext = { $qqDbase: {
    read(key) { return key === 'ob_ws_config' ? { selfId: '30003' } : null; },
    owner() { return '30003'; }
  }, loadAllChatsFromDB() { stalePushApplied++; } };
  qqbotMixin.methods._handleBgPush.call(stalePushContext, { type: 'db_sync', owner: '10001' });
  assert.equal(stalePushApplied, 0);
  stalePushContext.wsUrl = 'ws://new.example';
  qqbotMixin.methods._handleBgPush.call(stalePushContext, {
    type: 'db_sync', owner: '30003', connectionUrl: 'ws://old.example'
  });
  assert.equal(stalePushApplied, 0);
  stalePushContext.$qqDbase.read = key => key === 'ob_ws_config' ? { selfId: '' } : null;
  qqbotMixin.methods._handleBgPush.call(stalePushContext, {
    type: 'db_sync', owner: '30003', connectionUrl: 'ws://new.example'
  });
  assert.equal(stalePushApplied, 0);
  const forwarded = [];
  globalThis.$falcon = { trigger(name, payload) { if (name === 'qqbot_bg_msg') forwarded.push(payload); } };
  qqBgMixin.methods._pushListToFg.call({ _qqFgActive: true, _qqBgConnectionUrl: 'ws://new.example',
    $qqBgDbase: accountDb }, 'friends', []);
  assert.equal(forwarded[0].owner, '30003');
  assert.equal(forwarded[0].connectionUrl, 'ws://new.example');
  const statePayloads = [];
  globalThis.$falcon.trigger = (name, payload) => { if (name === 'qqbot_bg_state') statePayloads.push(payload); };
  qqBgMixin.methods._pushStateToFg.call({ _qqFgActive: true, _qqBgDirectMode: true,
    _qqBgDirectIdentityReady: false, _qqBgConnectionUrl: 'ws://new.example', $qqBgDbase: accountDb });
  assert.equal(statePayloads[0].selfId, '');
  delete globalThis.$falcon;
  const messages = [];
  const foreground = {
    $qqDbase: { read() { return { source: 'custom' }; } },
    handleIncomingMsg(packet) { messages.push(packet); }
  };
  qqbotMixin.methods.onData.call(foreground, { post_type: 'message_sent', message_id: 42 });
  assert.equal(messages.length, 1);
  const unverifiedLifecycle = { selfId: 'old-account', _fgDirectIdentityReady: false,
    $qqDbase: { read() { return { source: 'custom' }; } }, saveSettings() {} };
  qqbotMixin.methods.onData.call(unverifiedLifecycle, {
    post_type: 'meta_event', meta_event_type: 'lifecycle', self_id: 'different-account'
  });
  assert.equal(unverifiedLifecycle.selfId, 'old-account');
  const loginRequests = [];
  const changedLifecycle = { wsUrl: 'ws://127.0.0.1:3001', selfId: '10001',
    _fgDirectIdentityReady: true, wsGeneration: 7, echoCounter: 0,
    $qqDbase: { read() { return { source: 'custom' }; } },
    wsSend(packet) { loginRequests.push(packet); return true; },
    _scheduleFgDirectLoginRetry() {} };
  qqbotMixin.methods.onData.call(changedLifecycle, {
    post_type: 'meta_event', meta_event_type: 'lifecycle', self_id: '30003'
  });
  assert.equal(changedLifecycle.selfId, '10001');
  assert.equal(changedLifecycle._fgDirectIdentityReady, false);
  assert.equal(loginRequests[0].action, 'get_login_info');
  const sendGate = { _fgDirectIdentityReady: false, wsConnected: true,
    ws: { send() { throw new Error('unverified send'); } }, currentChat: { type: 'private', id: '20002' } };
  assert.equal(qqbotMixin.methods.wsSend.call(sendGate, { action: 'send_private_msg' }), false);
  assert.equal(qqbotMixin.methods.doSend.call(sendGate, 'hello'), false);
  const bgSendGate = { qqBgConnected: true, _qqBgDirectMode: true,
    _qqBgDirectIdentityReady: false,
    qqBgWs: { send() { throw new Error('unverified background send'); } } };
  qqBgMixin.methods.handleQQBgCommand.call(bgSendGate, {
    data: { action: 'ws_send', data: { action: 'send_private_msg' } }
  });
  const heldBatch = { _fgDirectIdentityReady: false, _fgPreloginMessages: [],
    wsSend() { throw new Error('unverified batch must not be acknowledged'); } };
  qqbotMixin.methods.handleMessageBatch.call(heldBatch, {
    post_type: 'message_batch', batch_id: 'before-login', messages: []
  });
  assert.equal(heldBatch._fgPreloginMessages.length, 1);
  const heldBgBatch = { _qqBgDirectMode: true, _qqBgDirectIdentityReady: false,
    _qqBgPreloginMessages: [], qqBgWs: { send() { throw new Error('unverified batch must not be acknowledged'); } } };
  assert.equal(qqBgMixin.methods.handleQQBgBatch.call(heldBgBatch, {
    post_type: 'message_batch', batch_id: 'before-login', messages: []
  }), false);
  assert.equal(heldBgBatch._qqBgPreloginMessages.length, 1);
  const preopen = {
    wsUrl: 'ws://127.0.0.1:3001', wsToken: '', wsGeneration: 0, wsRetryIndex: 0,
    $qqDbase: { read() { return { source: 'custom' }; } },
    $qqFetch: { WebSocket: function () { this.close = function () {}; this.destroy = function () {}; } },
    _fgDirectIdentityReady: true, selfId: 'old-account',
    saveSettings() {}, recordQQConnection() {}, disconnectWS() {},
    ensureRelayAckParam: qqbotMixin.methods.ensureRelayAckParam,
    _attachWsEvents() {}, cancelHistoryPull() {}, _stopFgDirectRecovery() {},
    wsSend() { return true; }, _scheduleFgDirectLoginRetry() {}
  };
  qqbotMixin.methods.connectWS.call(preopen);
  assert.equal(preopen._fgDirectIdentityReady, false);
  qqbotMixin.methods.handleIncomingMsg.call(preopen, {
    post_type: 'message', message_type: 'private', user_id: '20002',
    message_id: 'preopen', message: 'before open'
  });
  assert.equal(preopen._fgPreloginMessages.length, 1);
  qqbotMixin.methods.onConnected.call(preopen);
  assert.equal(preopen._fgPreloginMessages.length, 1);
  clearTimeout(preopen.wsConnectTimer);
  let staleForegroundCallback;
  let staleForegroundHandled = 0;
  const socketBoundForeground = {
    ws: { setEventCallback(fn) { staleForegroundCallback = fn; } },
    _consumeWsEvents() { staleForegroundHandled++; }, _resetWsLoop() {}
  };
  qqbotMixin.methods._attachWsEvents.call(socketBoundForeground);
  socketBoundForeground.ws = { getReadyState() { return 1; } };
  staleForegroundCallback([{ type: 'message', data: '{}' }]);
  assert.equal(staleForegroundHandled, 0);

  let staleBackgroundCallback;
  let staleBackgroundHandled = 0;
  const socketBoundBackground = {
    qqBgWs: { setEventCallback(fn) { staleBackgroundCallback = fn; } },
    _qqBgPushBound: false, _consumeQQBgEvents() { staleBackgroundHandled++; }
  };
  qqBgMixin.methods._resetQQBgLoopTimers.call(socketBoundBackground);
  socketBoundBackground.qqBgWs = { getReadyState() { return 1; } };
  staleBackgroundCallback([{ type: 'message', data: '{}' }]);
  assert.equal(staleBackgroundHandled, 0);
  const bgPreopen = {
    $qqBgDbase: { read() { return { source: 'custom', wsUrl: 'ws://127.0.0.1:3001' }; } },
    qqBgWs: { send() {} }, qqBgGeneration: 1, _qqBgLoginSeed: 0,
    _qqBgPreloginMessages: [{ message_id: 'preopen-bg' }],
    recordQQBgConnection() {}, syncQQBgState() {}, _pushStateToFg() {},
    _scheduleQQBgNapcatLoginRetry() {}
  };
  qqBgMixin.methods.markQQBgConnected.call(bgPreopen);
  assert.equal(bgPreopen._qqBgDirectIdentityReady, false);
  assert.equal(bgPreopen._qqBgPreloginMessages.length, 1);

  const stored = [{ msgId: '44', senderId: '20002', time: 25, fingerprint: 'hello' }];
  let duplicateTouches = 0;
  const directCtx = {
    processedMsgIds: {}, selfId: '10001', currentChat: null,
    extractText() { return 'hello'; }, parseMessageParts() { return []; },
    getMessagesArray() { return stored; }, saveChatMessagesToDB() {},
    touchChat() { duplicateTouches++; }
  };
  qqbotMixin.methods.handleIncomingMsg.call(directCtx, {
    post_type: 'message', message_type: 'private', user_id: '20002',
    message_id: '44', message: 'hello', time: 25
  });
  assert.equal(stored.length, 1);
  assert.equal(duplicateTouches, 0);

  const directMessages = [];
  let immediateWrites = 0;
  let deferredWrites = 0;
  let chatWrites = 0;
  const durableForeground = {
    backgroundMode: false, wsUrl: 'ws://127.0.0.1:3001',
    $qqDbase: { read() { return { source: 'custom' }; } },
    processedMsgIds: {}, selfId: '10001', currentChat: null,
    extractText(value) { return value; }, parseMessageParts() { return []; },
    getMessagesArray() { return directMessages; }, _seenKeysFor() { return {}; },
    _saveChatMessagesToDBNow() { immediateWrites++; return immediateWrites > 1; },
    saveChatMessagesToDB() { deferredWrites++; },
    touchChat() {}, saveChatListToDB() { chatWrites++; return true; }
  };
  const livePacket = id => ({ post_type: 'message', message_type: 'private',
    user_id: '20002', message_id: id, message: id, time: 25,
    sender: { user_id: '20002', nickname: 'friend' } });
  assert.equal(qqbotMixin.methods.handleIncomingMsg.call(durableForeground, livePacket('first')), false);
  assert.equal(qqbotMixin.methods.handleIncomingMsg.call(durableForeground, livePacket('second')), true);
  assert.equal(immediateWrites, 2);
  assert.equal(deferredWrites, 1);
  assert.equal(chatWrites, 2);
  assert.equal(qqbotMixin.methods.handleIncomingMsg.call(durableForeground, livePacket('first')), true);
  assert.equal(immediateWrites, 3);
  let retryAttempts = 0;
  const directRetry = {
    backgroundMode: false, wsUrl: 'ws://127.0.0.1:3001', wsConnected: true,
    _fgDirectIdentityReady: true, _fgPreloginMessages: [], processedMsgIds: {},
    $qqDbase: { read() { return { source: 'custom' }; } },
    handleIncomingMsg() { retryAttempts++; return retryAttempts >= 3; },
    _drainFgPreloginMessages: qqbotMixin.methods._drainFgPreloginMessages
  };
  qqbotMixin.methods.onData.call(directRetry, livePacket('retry'));
  assert.equal(directRetry._fgPreloginMessages.length, 1);
  clearTimeout(directRetry._fgPreloginTimer);
  directRetry._fgPreloginTimer = null;
  assert.equal(directRetry._drainFgPreloginMessages(), true);
  assert.equal(retryAttempts, 3);
  let pausePreserved = false;
  const storagePause = {
    wsUrl: 'ws://127.0.0.1:3001', wsConnected: true, backgroundMode: false,
    _fgDirectIdentityReady: true, _fgPreloginMessages: Array.from({ length: 4999 }, (_, i) => ({ message_id: String(i) })),
    $qqDbase: { read() { return { source: 'custom' }; } },
    _pauseFgDirectForStorage: qqbotMixin.methods._pauseFgDirectForStorage,
    disconnectWS(_manual, preserve) { pausePreserved = preserve; this.wsConnected = false; },
    _drainFgPreloginMessages() { return false; }
  };
  qqbotMixin.methods.onData.call(storagePause, livePacket('high-water'));
  assert.equal(storagePause._fgDirectStoragePaused, true);
  assert.equal(pausePreserved, true);
  assert.equal(storagePause._fgPreloginMessages.length, 5000);
  let resumed = 0;
  const offlineFlush = {
    wsConnected: false, _fgDirectStoragePaused: true, _fgDirectIdentityReady: true,
    _fgPreloginMessages: [livePacket('offline')],
    handleIncomingMsg() { return true; }, scheduleWSReconnect() { resumed++; },
    _drainFgPreloginMessages: qqbotMixin.methods._drainFgPreloginMessages
  };
  assert.equal(offlineFlush._drainFgPreloginMessages(), true);
  assert.equal(resumed, 1);
  const recentRequests = [];
  const overflowForeground = {
    wsConnected: true, backgroundMode: false, _fgDirectIdentityReady: true,
    _fgPreloginOverflow: true, wsGeneration: 3, echoCounter: 0,
    wsSend(packet) { recentRequests.push(packet); return true; },
    _requestFgRecentContacts: qqbotMixin.methods._requestFgRecentContacts
  };
  overflowForeground._requestFgRecentContacts();
  assert.equal(recentRequests[0].params.count, 5000);
  clearTimeout(overflowForeground._fgRecentTimer);
  const bgRecentRequests = [];
  const overflowBackground = {
    qqBgConnected: true, _qqBgDirectIdentityReady: true, _qqBgPreloginOverflow: true,
    qqBgGeneration: 5, _qqBgNapcatRecovery: { generation: 5, seed: 0 },
    qqBgWs: { send(value) { bgRecentRequests.push(JSON.parse(value)); } },
    _requestQQBgRecentContacts: qqBgMixin.methods._requestQQBgRecentContacts
  };
  overflowBackground._requestQQBgRecentContacts();
  assert.equal(bgRecentRequests[0].params.count, 5000);
  clearTimeout(overflowBackground._qqBgRecentTimer);
  qqbotMixin.methods.handleIncomingMsg.call(durableForeground, {
    post_type: 'message', message_type: 'unknown', user_id: '20002', message_id: 'bad-type', message: 'x'
  });
  qqbotMixin.methods.handleIncomingMsg.call(durableForeground, {
    post_type: 'message_sent', message_type: 'private', user_id: '10001',
    message_id: 'missing-target', message: 'x'
  });
  assert.equal(durableForeground.processedMsgIds['bad-type'], undefined);
  assert.equal(durableForeground.processedMsgIds['missing-target'], undefined);
  assert.equal(directMessages.length, 2);
  const tipMessages = [];
  const tipUpdates = [];
  let tipWrites = 0;
  const directTip = {
    wsUrl: 'ws://127.0.0.1:3001',
    $qqDbase: { read() { return { source: 'custom' }; } },
    getMessagesArray() { return tipMessages; },
    _saveChatMessagesToDBNow() { tipWrites++; return true; },
    updateChatEntry(_type, _id, opts) { tipUpdates.push(opts); },
    scheduleChatListSave() {}, saveChatListToDB() { return true; }
  };
  const tipEvent = { post_type: 'notice', notice_type: 'group_increase',
    group_id: '30003', user_id: '20002', time: 42 };
  qqbotMixin.methods.handleQQNotice.call(directTip, tipEvent);
  qqbotMixin.methods.handleQQNotice.call(directTip, tipEvent);
  assert.equal(tipMessages.length, 1);
  assert.equal(tipWrites, 1);
  assert.equal(tipUpdates.length, 1);
  assert.equal(tipUpdates[0].incrementUnread, undefined);
  tipMessages.push({ msgId: 'recalled-msg', text: 'original', parts: [{ type: 'text', text: 'original' }] });
  qqbotMixin.methods.handleQQNotice.call(directTip, { post_type: 'notice',
    notice_type: 'group_recall', group_id: '30003', user_id: '20002',
    message_id: 'recalled-msg', time: 43 });
  assert.equal(tipMessages[1].text, '消息已撤回');
  assert.equal(tipWrites, 3);
  qqbotMixin.methods.handleQQNotice.call(directTip, { post_type: 'notice',
    notice_type: 'group_recall', group_id: '30003', user_id: '20002',
    message_id: 'late-id', time: 44 });
  const lateOriginalFg = Object.assign({}, durableForeground, {
    processedMsgIds: {}, getMessagesArray() { return tipMessages; },
    findGroupName() { return 'group'; }
  });
  qqbotMixin.methods.handleIncomingMsg.call(lateOriginalFg, {
    post_type: 'message', message_type: 'group', group_id: '30003',
    user_id: '20002', message_id: 'late-id', message: 'too late', time: 45
  });
  assert.equal(tipMessages.find(message => message.msgId === 'late-id').recalled, true);
  const tombstoneData = { ob_ws_config: { source: 'custom' } };
  const tombstoneDb = {
    read(key) { return tombstoneData[key]; },
    write(key, value) { tombstoneData[key] = value; return true; }
  };
  const tombstoneMessages = [];
  const fgTombstoneNotice = {
    wsUrl: 'ws://127.0.0.1:3001', selfId: '10001', $qqDbase: tombstoneDb,
    getMessagesArray() { return tombstoneMessages; },
    _saveChatMessagesToDBNow() { return true; },
    updateChatEntry() {}, scheduleChatListSave() {}, saveChatListToDB() { return true; }
  };
  qqbotMixin.methods.handleQQNotice.call(fgTombstoneNotice, { post_type: 'notice',
    notice_type: 'group_recall', group_id: '30003', user_id: '20002',
    message_id: 'tomb-late', time: 46 });
  assert.equal(tombstoneData['ob_qq_recall_10001_group_30003_tomb-late'].recalled, true);
  tombstoneMessages.length = 0;
  const fgTombstoneMessage = Object.assign({}, durableForeground, {
    $qqDbase: tombstoneDb, processedMsgIds: {},
    getMessagesArray() { return tombstoneMessages; }, findGroupName() { return 'group'; }
  });
  qqbotMixin.methods.handleIncomingMsg.call(fgTombstoneMessage, {
    post_type: 'message', message_type: 'group', group_id: '30003',
    user_id: '20002', message_id: 'tomb-late', message: 'after eviction', time: 47
  });
  assert.equal(tombstoneMessages[0].recalled, true);
  const parseFailure = Object.assign({}, durableForeground, {
    processedMsgIds: {}, parseMessageParts() { throw new Error('transient parser failure'); }
  });
  assert.throws(() => qqbotMixin.methods.handleIncomingMsg.call(parseFailure,
    livePacket('retry-after-parse')), /transient parser failure/);
  assert.equal(parseFailure.processedMsgIds['retry-after-parse'], undefined);
  assert.equal(qqBgMixin.methods.handleQQBgMessage.call({ _getBgSelfId() { return '10001'; } }, {
    post_type: 'message_sent', message_type: 'private', user_id: '10001', message_id: 'missing-target'
  }), false);
  const pendingSelf = [{ localId: 'local-self-1', msgId: null, sendStatus: 'uncertain',
    senderId: '10001', text: 'same second', rawMessage: 'same second', time: 25 }];
  const journalUpdates = [];
  const loopback = {
    backgroundMode: false, wsUrl: 'ws://127.0.0.1:3001',
    $qqDbase: { read() { return { source: 'custom' }; } },
    processedMsgIds: {}, selfId: '10001', currentChat: null,
    extractText(value) { return value; }, parseMessageParts() { return []; },
    getMessagesArray() { return pendingSelf; },
    updateOutgoingJournal(...args) { journalUpdates.push(args); },
    _saveChatMessagesToDBNow() { return true; }, isOutgoingPersisted() { return true; },
    removeOutgoingJournal(id) { journalUpdates.push(['removed', id]); },
    saveChatMessagesToDB() { throw new Error('merged direct loopback should persist immediately'); }
  };
  qqbotMixin.methods.handleIncomingMsg.call(loopback, {
    post_type: 'message_sent', message_type: 'private', user_id: '10001', target_id: '20002',
    message_id: 'self-321', time: 25, message: 'same second'
  });
  assert.equal(pendingSelf.length, 1);
  assert.equal(pendingSelf[0].sendStatus, 'sent');
  assert.equal(pendingSelf[0].msgId, 'self-321');
  assert.deepEqual(journalUpdates[0], ['local-self-1', 'sent', 'self-321', '']);
  assert.deepEqual(journalUpdates[1], ['removed', 'local-self-1']);
  const ambiguousSelf = [
    { localId: 'local-a', msgId: null, sendStatus: 'uncertain', senderId: '10001',
      text: 'identical', rawMessage: 'identical', time: 30 },
    { localId: 'local-b', msgId: null, sendStatus: 'uncertain', senderId: '10001',
      text: 'identical', rawMessage: 'identical', time: 30 }
  ];
  const ambiguousLoopback = Object.assign({}, loopback, {
    getMessagesArray() { return ambiguousSelf; }, _seenKeysFor() { return {}; },
    findFriendName() { return 'friend'; }, touchChat() {}, saveChatListToDB() { return true; }
  });
  qqbotMixin.methods.handleIncomingMsg.call(ambiguousLoopback, {
    post_type: 'message_sent', message_type: 'private', user_id: '10001', target_id: '20002',
    message_id: 'ambiguous-self', time: 30, message: 'identical'
  });
  assert.equal(ambiguousSelf.length, 3);
  assert.equal(ambiguousSelf[0].sendStatus, 'uncertain');
  assert.equal(ambiguousSelf[1].sendStatus, 'uncertain');
  assert.equal(ambiguousSelf[2].msgId, 'ambiguous-self');

  const originalTimeoutForSave = global.setTimeout;
  let saveCallback;
  let saveAttempts = 0;
  const saveRetry = { $qqDbase: {}, dbInitialized: true, _qqDisposed: false,
    _saveChatMessagesToDBNow() { return ++saveAttempts > 1; },
    saveChatMessagesToDB: qqbotMixin.methods.saveChatMessagesToDB };
  try {
    global.setTimeout = callback => { saveCallback = callback; return 1; };
    saveRetry.saveChatMessagesToDB('private', '20002');
    saveCallback();
    assert.equal(saveAttempts, 1);
    assert.ok(saveRetry._msgSavePending.private_20002);
    saveCallback();
    assert.equal(saveAttempts, 2);
    assert.equal(saveRetry._msgSavePending.private_20002, undefined);
  } finally { global.setTimeout = originalTimeoutForSave; }
  const silentlyLost = { $qqDbase: {
    read() { return []; }, write() { return true; }
  }, dbInitialized: true, messageStore: {
    private_20002: [{ msgId: 'must-survive', time: 42, senderId: '20002', text: 'durable' }]
  } };
  assert.equal(qqbotMixin.methods._saveChatMessagesToDBNow.call(
    silentlyLost, 'private', '20002', true), false);
  const cacheOnly = {};
  const diskRefused = {
    $qqDbase: {
      read(key) { return cacheOnly[key]; },
      write(key, value) { cacheOnly[key] = JSON.parse(JSON.stringify(value)); return true; },
      flush() { return false; }
    },
    dbInitialized: true,
    messageStore: { private_20002: [{ msgId: 'not-on-disk', time: 43, senderId: '20002' }] }
  };
  assert.equal(qqbotMixin.methods._saveChatMessagesToDBNow.call(
    diskRefused, 'private', '20002', true), false);
  let retryVerified = false;
  const verifiedRetry = {
    $qqDbase: {}, dbInitialized: true, _qqDisposed: false,
    _saveChatMessagesToDBNow(_type, _id, verify) { retryVerified = verify; return true; },
    saveChatMessagesToDB: qqbotMixin.methods.saveChatMessagesToDB
  };
  try {
    global.setTimeout = callback => { saveCallback = callback; return 2; };
    verifiedRetry.saveChatMessagesToDB('private', '20002', true);
    saveCallback();
    assert.equal(retryVerified, true);
  } finally { global.setTimeout = originalTimeoutForSave; }

  const displayed = [{ msgId: 'newer', time: 120, senderId: '20002' }];
  const displayChanges = [];
  const displayCtx = { currentChat: null,
    getMessagesArray() { return displayed; },
    updateChatEntry(_type, _id, opts) { displayChanges.push(opts); },
    touchChat() { throw new Error('history must not use live chat persistence'); }
  };
  qqbotMixin.methods._handleBgPush.call(displayCtx, { type: 'new_message', history: true,
    chatType: 'private', chatId: '20002', chatName: 'friend', countUnread: false,
    message: { msgId: 'older', time: 80, senderId: '20002', text: 'older', isSelf: false } });
  assert.deepEqual(displayed.map(item => item.msgId), ['older', 'newer']);
  assert.equal(displayChanges[0].incrementUnread, false);
  assert.equal(displayChanges[0].moveToTop, false);
  qqbotMixin.methods._handleBgPush.call(displayCtx, { type: 'new_message',
    chatType: 'private', chatId: '20002', chatName: 'friend', countUnread: true,
    message: { msgId: 'live', time: 130, senderId: '20002', text: 'live', isSelf: false } });
  assert.equal(displayChanges[1].incrementUnread, true);
  const lateChat = {
    chatList: [
      { type: 'private', id: '30003', lastTime: 300, lastMsg: 'newest', unread: 0 },
      { type: 'private', id: '20002', lastTime: 200, lastMsg: 'newer', unread: 0 }
    ],
    currentChat: null, updateChatEntry: qqbotMixin.methods.updateChatEntry,
    scheduleChatListSave() {}
  };
  qqbotMixin.methods.touchChat.call(lateChat, 'private', '20002', 'friend', 'delayed', 150, false);
  assert.deepEqual(lateChat.chatList.map(chat => chat.id), ['30003', '20002']);
  assert.equal(lateChat.chatList[1].lastMsg, 'newer');
  assert.equal(lateChat.chatList[1].unread, 1);

  let chatReloads = 0;
  const synced = [{ msgId: 'live', time: 130, senderId: '20002' }];
  const syncCtx = { currentChat: { type: 'private', id: '20002' },
    loadAllChatsFromDB() { chatReloads++; },
    loadMessagesFromDB() { return [
      { msgId: 'older', time: 80, senderId: '20002' },
      { msgId: 'live', time: 130, senderId: '20002' }
    ]; },
    getMessagesArray() { return synced; }
  };
  qqbotMixin.methods._handleBgPush.call(syncCtx, { type: 'db_sync' });
  assert.equal(chatReloads, 1);
  assert.deepEqual(synced.map(item => item.msgId), ['older', 'live']);
  const pendingFromBackground = [{ localId: 'bg-local-1', msgId: null, sendStatus: 'uncertain',
    text: 'sent on background', time: 150, isSelf: true }];
  const bgJournal = [];
  const bgSync = {
    currentChat: { type: 'private', id: '20002' }, processedMsgIds: {},
    loadAllChatsFromDB() {},
    loadMessagesFromDB() { return [{ msgId: 'bg-self-1', text: 'sent on background',
      time: 150, isSelf: true }]; },
    getMessagesArray() { return pendingFromBackground; },
    _mergeDbSelfMessageWithPending: qqbotMixin.methods._mergeDbSelfMessageWithPending,
    updateOutgoingJournal(...args) { bgJournal.push(args); },
    _saveChatMessagesToDBNow() { return true; }, isOutgoingPersisted() { return true; },
    removeOutgoingJournal(id) { bgJournal.push(['removed', id]); }
  };
  qqbotMixin.methods._handleBgPush.call(bgSync, { type: 'db_sync' });
  assert.equal(pendingFromBackground.length, 1);
  assert.equal(pendingFromBackground[0].sendStatus, 'sent');
  assert.equal(pendingFromBackground[0].msgId, 'bg-self-1');
  assert.deepEqual(bgJournal[0], ['bg-local-1', 'sent', 'bg-self-1', '']);

  let selectedFlushes = 0;
  const selectedBackground = { flushBgMsgBuffer() { selectedFlushes++; return true; } };
  qqBgMixin.methods.handleQQBgCommand.call(selectedBackground, { data: { action: 'chat_selected',
    data: { chatType: 'private', chatId: '20002' } } });
  assert.equal(selectedFlushes, 1);
  assert.equal(selectedBackground._qqBgOpenChat, 'private_20002');

  const sent = [];
  const connected = {
    wsUrl: 'ws://127.0.0.1:3001', $qqDbase: { read() { return { source: 'custom' }; } },
    currentChat: null, _histBackfilled: {}, cancelHistoryPull() {}, _stopFgDirectRecovery() {},
    _scheduleFgDirectLoginRetry() {}, saveSettings() {},
    wsSend(packet) { sent.push(packet.action); return true; }, requestRelayPushRule() { sent.push('_relay_push'); }
  };
  qqbotMixin.methods.onConnected.call(connected);
  assert.deepEqual(sent, ['get_login_info']);
  sent.length = 0;
  connected.wsUrl = 'wss://relay.loliyo.cc/ws';
  qqbotMixin.methods.onConnected.call(connected);
  assert.deepEqual(sent, ['get_login_info', 'get_friend_list', 'get_group_list', '_relay_history', '_relay_push']);

  const foregroundRecovered = [];
  const foregroundRecovery = {
    wsGeneration: 7, wsConnected: true, backgroundMode: false, selfId: '10001',
    currentChat: { type: 'private', id: '20002' },
    chatList: [{ type: 'group', id: '30003' }, { type: 'private', id: '20002' }],
    _histBackfilled: {}, _histBackfillKnown: {}, historyPulling: false, _fgDirectRecoveryTimer: null,
    backfillChatHistory(type, id) { foregroundRecovered.push(type + '_' + id); return true; }
  };
  Object.assign(foregroundRecovery, {
    _stopFgDirectRecovery: qqbotMixin.methods._stopFgDirectRecovery,
    _scheduleFgDirectRecovery: qqbotMixin.methods._scheduleFgDirectRecovery,
    _startFgDirectRecovery: qqbotMixin.methods._startFgDirectRecovery,
    _pumpFgDirectRecovery: qqbotMixin.methods._pumpFgDirectRecovery,
    _finishFgDirectRecoveryChat: qqbotMixin.methods._finishFgDirectRecoveryChat
  });
  foregroundRecovery._startFgDirectRecovery();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(foregroundRecovered, ['private_20002']);
  foregroundRecovery._finishFgDirectRecoveryChat('private_20002');
  await new Promise(resolve => setTimeout(resolve, 130));
  assert.deepEqual(foregroundRecovered, ['private_20002', 'group_30003']);
  foregroundRecovery._finishFgDirectRecoveryChat('group_30003');
  await new Promise(resolve => setTimeout(resolve, 130));
  assert.equal(foregroundRecovery._fgDirectRecovery, null);
  foregroundRecovery._fgRecentEcho = 'fg_recent_7_1';
  foregroundRecovery._fgDirectIdentityReady = true;
  foregroundRecovery._handleFgDirectRecentContacts = qqbotMixin.methods._handleFgDirectRecentContacts;
  foregroundRecovery._handleFgDirectRecentContacts({ echo: 'fg_recent_7_1', status: 'ok', retcode: 0,
    data: [{ chatType: 1, peerUin: '40004' }, { chatType: 2, peerUin: '30003' },
      { chatType: 1, peerUin: '10001' }] });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(foregroundRecovered, ['private_20002', 'group_30003', 'private_40004']);
  foregroundRecovery._stopFgDirectRecovery();
  foregroundRecovery._retryFgRecentContacts = qqbotMixin.methods._retryFgRecentContacts;
  foregroundRecovery._fgRecentEcho = 'fg_recent_7_bad';
  foregroundRecovery._handleFgDirectRecentContacts({ echo: 'fg_recent_7_bad', status: 'failed', retcode: 1 });
  assert.equal(foregroundRecovery._fgRecentRetries, 1);
  assert.ok(foregroundRecovery._fgRecentTimer);
  clearTimeout(foregroundRecovery._fgRecentTimer);
  foregroundRecovery._fgRecentTimer = null;

  const retried = [];
  const retryRecovery = {
    wsGeneration: 9, wsConnected: true, backgroundMode: false, selfId: '10001',
    currentChat: null, chatList: [{ type: 'private', id: '20002' }, { type: 'group', id: '30003' }],
    _histBackfilled: {}, _histBackfillKnown: {}, historyPulling: false, _fgDirectRecoveryTimer: null,
    backfillChatHistory(type, id) {
      const key = type + '_' + id;
      retried.push(key);
      this._histBackfillKnown[key] = { ['id:added-during-recovery-' + retried.length]: true };
      return true;
    }
  };
  Object.assign(retryRecovery, {
    _stopFgDirectRecovery: qqbotMixin.methods._stopFgDirectRecovery,
    _scheduleFgDirectRecovery: qqbotMixin.methods._scheduleFgDirectRecovery,
    _startFgDirectRecovery: qqbotMixin.methods._startFgDirectRecovery,
    _pumpFgDirectRecovery: qqbotMixin.methods._pumpFgDirectRecovery,
    _finishFgDirectRecoveryChat: qqbotMixin.methods._finishFgDirectRecoveryChat
  });
  retryRecovery._startFgDirectRecovery();
  await new Promise(resolve => setTimeout(resolve, 30));
  delete retryRecovery._histBackfilled.private_20002;
  retryRecovery._finishFgDirectRecoveryChat('private_20002', true);
  await new Promise(resolve => setTimeout(resolve, 130));
  assert.deepEqual(retried, ['private_20002', 'group_30003']);
  assert.equal(retryRecovery._fgDirectRecovery.pending[0].key, 'private_20002');
  retryRecovery._finishFgDirectRecoveryChat('group_30003');
  retryRecovery._fgDirectRecovery.pending[0].retryAt = 0;
  retryRecovery._pumpFgDirectRecovery();
  assert.deepEqual(retried, ['private_20002', 'group_30003', 'private_20002']);
  assert.equal(retryRecovery._histBackfillKnown.private_20002['id:added-during-recovery-1'], true);
  assert.equal(retryRecovery._histBackfillKnown.private_20002['id:added-during-recovery-3'], undefined);
  retryRecovery._stopFgDirectRecovery();

  const foregroundPrelogin = { _fgDirectIdentityReady: false, _fgPreloginMessages: [] };
  qqbotMixin.methods.handleIncomingMsg.call(foregroundPrelogin, { post_type: 'message_sent', message_id: 44 });
  assert.equal(foregroundPrelogin._fgPreloginMessages.length, 1);
  const fgReplayIds = [];
  let failFirstReplay = true;
  const fgReplay = {
    wsConnected: true, _fgDirectIdentityReady: true, processedMsgIds: {},
    _fgPreloginMessages: [{ post_type: 'message', message_id: 'replay-1' },
      { post_type: 'message', message_id: 'replay-2' }],
    handleIncomingMsg(packet) {
      if (packet.message_id === 'replay-1' && failFirstReplay) {
        this.processedMsgIds['replay-1'] = true;
        throw new Error('temporary parse error');
      }
      fgReplayIds.push(packet.message_id);
    },
    _drainFgPreloginMessages: qqbotMixin.methods._drainFgPreloginMessages
  };
  assert.equal(fgReplay._drainFgPreloginMessages(), false);
  assert.deepEqual(fgReplayIds, []);
  assert.equal(fgReplay.processedMsgIds['replay-1'], undefined);
  assert.deepEqual(fgReplay._fgPreloginMessages.map(item => item.message_id), ['replay-1', 'replay-2']);
  clearTimeout(fgReplay._fgPreloginTimer);
  fgReplay._fgPreloginTimer = null;
  failFirstReplay = false;
  assert.equal(fgReplay._drainFgPreloginMessages(), true);
  assert.deepEqual(fgReplayIds, ['replay-1', 'replay-2']);
  const fgIdentityEvents = [];
  const fgIdentityGate = {
    _fgDirectIdentityReady: false, _fgPreloginMessages: [], wsConnected: true,
    handleQQNotice() { fgIdentityEvents.push('notice'); },
    handleQQRequest() { fgIdentityEvents.push('request'); },
    _drainFgPreloginMessages: qqbotMixin.methods._drainFgPreloginMessages
  };
  qqbotMixin.methods.onData.call(fgIdentityGate, { post_type: 'notice', notice_type: 'group_recall' });
  qqbotMixin.methods.onData.call(fgIdentityGate, { post_type: 'request', request_type: 'friend' });
  assert.deepEqual(fgIdentityEvents, []);
  assert.equal(fgIdentityGate._fgPreloginMessages.length, 2);
  fgIdentityGate._fgDirectIdentityReady = true;
  assert.equal(fgIdentityGate._drainFgPreloginMessages(), true);
  assert.deepEqual(fgIdentityEvents, ['notice', 'request']);

  const bgMessages = [];
  const background = {
    $qqBgDbase: { read() { return { source: 'custom', wsUrl: 'ws://127.0.0.1:3001' }; } },
    handleQQBgMessage(packet) { bgMessages.push(packet); return true; }
  };
  assert.equal(qqBgMixin.methods.handleQQBgEvent.call(background, {
    type: 'message', data: JSON.stringify({ post_type: 'message_sent', message_id: 43 })
  }), true);
  assert.equal(bgMessages.length, 1);

  const bgSent = [];
  let bgLoginEcho = '';
  Object.assign(background, {
    qqBgWs: { send(value) {
      const packet = JSON.parse(value);
      bgSent.push(packet.action);
      if (packet.action === 'get_login_info') bgLoginEcho = packet.echo;
    } },
    qqBgGeneration: 1, _qqBgLoginSeed: 0,
    qqBgAttemptStartedAt: 0, recordQQBgConnection() {}, syncQQBgState() {}, _pushStateToFg() {},
    _getBgSelfId() { return ''; },
    _scheduleQQBgNapcatLoginRetry() {},
    _drainQQBgPreloginMessages() { return true; },
    startQQBgNapcatRecovery: qqBgMixin.methods.startQQBgNapcatRecovery,
    _nextQQBgNapcatRecovery: qqBgMixin.methods._nextQQBgNapcatRecovery
  });
  qqBgMixin.methods.markQQBgConnected.call(background);
  assert.deepEqual(bgSent, ['get_login_info']);
  let recoveryStarts = 0;
  let bgConfig = { source: 'custom', wsUrl: 'ws://127.0.0.1:3001' };
  const bgIdentityStore = {};
  background.startQQBgNapcatRecovery = () => { recoveryStarts++; return true; };
  background._requestQQBgRecentContacts = () => { bgSent.push('get_recent_contact'); };
  background.$qqBgDbase = {
    read(key) { return key === 'ob_ws_config' ? bgConfig : bgIdentityStore[key]; },
    write(key, value) { if (key === 'ob_ws_config') bgConfig = value; else bgIdentityStore[key] = value; return true; }
  };
  qqBgMixin.methods.handleQQBgEvent.call(background, { type: 'message',
    data: JSON.stringify({ echo: bgLoginEcho, status: 'failed', retcode: 1400,
      data: { user_id: 'wrong' } }) });
  assert.equal(recoveryStarts, 0);
  qqBgMixin.methods.handleQQBgEvent.call(background, { type: 'message',
    data: JSON.stringify({ echo: bgLoginEcho, data: { user_id: '10001', nickname: 'me' } }) });
  assert.equal(recoveryStarts, 1);
  assert.equal(bgIdentityStore.ob_ws_verified_identity.selfId, '10001');
  assert.equal(bgIdentityStore.ob_ws_verified_identity.wsUrl, bgConfig.wsUrl);
  assert.deepEqual(bgSent.slice(0, 3), ['get_login_info', 'get_friend_list', 'get_group_list']);
  assert.equal(bgSent[bgSent.length - 1], 'get_recent_contact');
  qqBgMixin.methods.handleQQBgEvent.call(background, { type: 'message',
    data: JSON.stringify({ echo: bgLoginEcho, data: { user_id: '99999', nickname: 'stale' } }) });
  assert.equal(recoveryStarts, 1);
  assert.equal(bgConfig.selfId, '10001');

  const preloginReceived = [];
  const prelogin = {
    _qqBgDirectMode: true, _qqBgDirectIdentityReady: false, qqBgConnected: true,
    _getBgSelfId() { return '10001'; },
    handleQQBgMessage(packet) { preloginReceived.push(packet.message_id); return true; },
    handleQQNotice() { preloginReceived.push('notice'); },
    handleQQBgRequest() { preloginReceived.push('request'); },
    flushBgMsgBuffer() { return true; },
    _drainQQBgPreloginMessages: qqBgMixin.methods._drainQQBgPreloginMessages
  };
  qqBgMixin.methods.handleQQBgEvent.call(prelogin, { type: 'message',
    data: JSON.stringify({ post_type: 'message', message_type: 'private',
      user_id: '20002', message_id: 'early-1' }) });
  qqBgMixin.methods.handleQQBgEvent.call(prelogin, { type: 'message',
    data: JSON.stringify({ post_type: 'notice', notice_type: 'group_recall' }) });
  qqBgMixin.methods.handleQQBgEvent.call(prelogin, { type: 'message',
    data: JSON.stringify({ post_type: 'request', request_type: 'friend' }) });
  assert.deepEqual(preloginReceived, []);
  assert.equal(prelogin._qqBgPreloginMessages.length, 3);
  prelogin._qqBgDirectIdentityReady = true;
  assert.equal(prelogin._drainQQBgPreloginMessages(), true);
  assert.deepEqual(preloginReceived, ['early-1', 'notice', 'request']);
  assert.equal(prelogin._qqBgPreloginMessages.length, 0);

  const originalSetTimeout = global.setTimeout;
  let retryCallback;
  const loginPackets = [];
  const retryCtx = { qqBgConnected: true, qqBgGeneration: 7,
    _qqBgLoginEcho: 'bg_login_7_1', _qqBgLoginSeed: 1,
    qqBgWs: { send(value) { loginPackets.push(JSON.parse(value)); } },
    _scheduleQQBgNapcatLoginRetry: qqBgMixin.methods._scheduleQQBgNapcatLoginRetry };
  try {
    global.setTimeout = callback => { retryCallback = callback; return 1; };
    retryCtx._scheduleQQBgNapcatLoginRetry();
    retryCallback();
    assert.equal(loginPackets[0].action, 'get_login_info');
    assert.equal(loginPackets[0].echo, 'bg_login_7_1');
  } finally { global.setTimeout = originalSetTimeout; }

  const recovered = [];
  const historyRequests = [];
  const storage = { ob_chat_list: [
    { type: 'private', id: '20002' }, { type: 'group', id: '30003' }
  ] };
  const recovery = Object.assign({}, qqBgMixin.methods, {
    qqBgConnected: true, qqBgGeneration: 4, qqBgWs: { send(value) { historyRequests.push(JSON.parse(value)); } },
    _qqBgDirectIdentityReady: true,
    $qqBgDbase: { read(key) { return storage[key] || []; }, write(key, value) { storage[key] = value; return true; } },
    _getBgSelfId() { return '10001'; },
    handleQQBgMessage(event) { recovered.push(event); return true; },
    qqExtractText(value) { return value; }, qqParseMessageParts() { return []; },
    _archiveQQBgNapcatPage() { return true; },
    flushBgMsgBuffer() { return true; }
  });
  assert.equal(recovery.startQQBgNapcatRecovery(), true);
  assert.equal(historyRequests[0].action, 'get_friend_msg_history');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[0].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', message_id: 'm1',
      message_seq: 51, time: 25, message: 'missed', sender: { user_id: '20002' } }] } });
  assert.equal(recovered.length, 1);
  assert.equal(historyRequests[1].params.message_seq, '51');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[1].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', message_id: 'm0',
      message_seq: 50, time: 24, message: 'older', sender: { user_id: '20002' } }] } });
  assert.equal(historyRequests[2].params.message_seq, '50');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[2].echo, status: 'ok', retcode: 0,
    data: { messages: [] } });
  assert.equal(historyRequests[3].action, 'get_group_msg_history');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[3].echo, status: 'ok', retcode: 0,
    data: { messages: [] } });
  assert.equal(recovery._qqBgNapcatRecovery.queue.length, 0);
  recovery._requestQQBgRecentContacts();
  const recentEcho = historyRequests[4].echo;
  assert.equal(recovery.handleQQBgRecentContacts({ echo: recentEcho, status: 'ok', retcode: 0,
    data: [{ chatType: 1, peerUin: '40004' }, { chatType: 2, peerUin: '50005' },
      { chatType: 9, peerUin: '60006' }, { chatType: 1, peerUin: '20002' }] }), true);
  assert.equal(recovery._qqBgNapcatRecovery.queue.length, 2);
  assert.equal(historyRequests[5].params.user_id, '40004');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[5].echo, status: 'ok', retcode: 0,
    data: { messages: [] } });
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[6].echo, status: 'ok', retcode: 0,
    data: { messages: [] } });
  assert.equal(recovery._qqBgNapcatRecovery.queue.length, 0);
  recovery._requestQQBgRecentContacts();
  const failedRecentEcho = historyRequests[7].echo;
  assert.equal(recovery.handleQQBgRecentContacts({ echo: failedRecentEcho,
    status: 'failed', retcode: 1400 }), false);
  assert.equal(recovery._qqBgRecentRetries, 1);
  assert.ok(recovery._qqBgRecentTimer);
  assert.equal(recovery.handleQQBgRecentContacts({ echo: failedRecentEcho,
    status: 'ok', retcode: 0, data: [{ chatType: 1, peerUin: '70007' }] }), false);
  clearTimeout(recovery._qqBgRecentTimer);
  recovery._qqBgRecentTimer = null;

  storage.ob_chat_list = [{ type: 'private', id: '20002' }];
  delete storage.ob_napcat_recovered_10001_private_20002;
  historyRequests.length = 0;
  recovered.length = 0;
  recovery.startQQBgNapcatRecovery();
  const firstPage = Array.from({ length: 50 }, (_, i) => ({ message_type: 'private',
    user_id: '20002', message_id: 'page-' + i, message_seq: 100 - i,
    time: i + 1, message: 'new-' + i, sender: { user_id: '20002' } }));
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[0].echo, status: 'ok', retcode: 0,
    data: { messages: firstPage } });
  assert.equal(historyRequests[1].params.message_seq, '51');
  recovery.flushBgMsgBuffer = () => false;
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[1].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', message_id: 'page-older',
      message_seq: 50, time: 0, message: 'older', sender: { user_id: '20002' } }] } });
  assert.equal(recovery._qqBgNapcatRecovery.queue[0].cursor, '51');
  clearTimeout(recovery._qqBgNapcatTimer);

  recovery.flushBgMsgBuffer = () => true;
  recovery._archiveQQBgNapcatPage = () => false;
  historyRequests.length = 0;
  recovery.startQQBgNapcatRecovery();
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[0].echo, status: 'ok', retcode: 0,
    data: { messages: [firstPage[0]] } });
  assert.equal(recovery._qqBgNapcatRecovery.queue[0].cursor, '0');
  assert.equal(storage.ob_napcat_recovered_10001_private_20002, undefined);
  clearTimeout(recovery._qqBgNapcatTimer);

  recovery._archiveQQBgNapcatPage = () => true;
  storage.ob_napcat_recovered_10001_private_20002 = { topSeq: '90' };
  historyRequests.length = 0;
  recovery.startQQBgNapcatRecovery();
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[0].echo, status: 'ok', retcode: 0,
    data: { messages: firstPage } });
  assert.equal(recovery._qqBgNapcatRecovery.queue.length, 0);
  assert.equal(storage.ob_napcat_recovered_10001_private_20002.topSeq, '100');

  storage.ob_napcat_recovered_10001_private_20002 = { topSeq: '10' };
  historyRequests.length = 0;
  recovery.startQQBgNapcatRecovery();
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[0].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: '20002', message_id: 'gap-20',
      message_seq: 20, time: 20, message: 'gap', sender: { user_id: '20002' } }] } });
  assert.equal(historyRequests[1].params.message_seq, '20');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[1].echo, status: 'ok', retcode: 0,
    data: { messages: [] } });
  assert.equal(storage.ob_napcat_recovered_10001_private_20002.topSeq, '10');
  assert.equal(recovery._qqBgNapcatRecovery.queue[0].cursor, '20');
  assert.match(recovery.qqBgStatusMessage, /缺口未恢复/);
  clearTimeout(recovery._qqBgNapcatTimer);

  historyRequests.length = 0;
  recovery.startQQBgNapcatRecovery();
  const staleEcho = historyRequests[0].echo;
  historyRequests.length = 0;
  recovery.qqBgGeneration++;
  recovery.startQQBgNapcatRecovery();
  assert.equal(recovery.handleQQBgNapcatHistory({ echo: staleEcho, status: 'ok', retcode: 0,
    data: { messages: [] } }), false);
  assert.equal(recovery._qqBgNapcatRecovery.queue.length, 1);
  clearTimeout(recovery._qqBgNapcatTimer);

  delete storage.ob_napcat_recovered_10001_private_20002;
  storage.ob_msg_private_20002 = [{ msgId: 'page-0', senderId: '20002', time: 1, fingerprint: 'new-0' }];
  historyRequests.length = 0;
  recovery.startQQBgNapcatRecovery();
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[0].echo, status: 'ok', retcode: 0,
    data: { messages: firstPage } });
  assert.equal(historyRequests[1].params.message_seq, '51');
  recovery.handleQQBgNapcatHistory({ echo: historyRequests[1].echo, status: 'ok', retcode: 0,
    data: { messages: [{ message_type: 'private', user_id: null, message_seq: 50 }] } });
  assert.equal(recovery._qqBgNapcatRecovery.queue[0].cursor, '51');
  assert.match(recovery.qqBgStatusMessage, /无法识别/);
  clearTimeout(recovery._qqBgNapcatTimer);
  console.log('NapCat direct routing tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
