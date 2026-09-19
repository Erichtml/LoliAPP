const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/,
    'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqBgMixin } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const data = {
    ob_ws_config: { source: 'custom', selfId: '10001', wsUrl: 'ws://127.0.0.1:3001' },
    ob_chat_list: [{ type: 'private', id: '20002', name: 'friend', unread: 0,
      lastTime: 100, lastMsg: 'known' }],
    ob_msg_private_20002: [{ msgId: 'm100', senderId: '20002', time: 100,
      text: 'known', rawMessage: 'known', fingerprint: 'known' }],
    ob_napcat_recovered_10001_private_20002: { topSeq: '100' }
  };
  const db = {
    read(key) { return data[key] === undefined ? null : JSON.parse(JSON.stringify(data[key])); },
    write(key, value) { data[key] = JSON.parse(JSON.stringify(value)); return true; },
    flush() { return true; }
  };
  const makeContext = generation => {
    const requests = [];
    const ctx = Object.assign({}, qqBgMixin.methods, {
      $qqBgDbase: db, qqBgConnected: true, qqBgGeneration: generation,
      qqBgUnread: 0, _qqFgActive: false,
      qqBgWs: { send(value) { requests.push(JSON.parse(value)); } },
      _getBgSelfId() { return '10001'; },
      _bgChatNameOf() { return 'friend'; },
      _pushMsgToFg() { throw new Error('history page should sync from DB, not emit individual messages'); },
      pushDesktopNotice() { throw new Error('history page should not notify'); }
    });
    return { ctx, requests };
  };
  const item = seq => ({ message_type: 'private', user_id: '20002', target_id: '10001',
    message_id: 'm' + seq, message_seq: seq, time: seq, message: 'body-' + seq,
    sender: { user_id: '20002', nickname: 'friend' } });
  const reply = (ctx, request, messages) => ctx.handleQQBgNapcatHistory({
    echo: request.echo, status: 'ok', retcode: 0, data: { messages }
  });

  const first = makeContext(1);
  assert.equal(first.ctx.startQQBgNapcatRecovery(), true);
  assert.equal(first.requests[0].params.message_seq, '0');
  reply(first.ctx, first.requests[0], Array.from({ length: 50 }, (_, i) => item(150 - i)));
  assert.equal(first.requests[1].params.message_seq, '101');
  reply(first.ctx, first.requests[1], [item(101), item(100)]);
  assert.equal(first.ctx._qqBgNapcatRecovery.queue.length, 0);
  assert.equal(data.ob_napcat_recovered_10001_private_20002.topSeq, '150');
  assert.equal(data.ob_chat_list[0].unread, 50);
  assert.equal(data.ob_chat_list[0].lastTime, 150);
  assert.equal(first.ctx.qqBgUnread, 50);
  assert.equal(data.ob_msg_private_20002.length, 51);
  assert.equal(data.ob_hist_private_20002_meta.pages.length, 2);

  const second = makeContext(2);
  assert.equal(second.ctx.startQQBgNapcatRecovery(), true);
  reply(second.ctx, second.requests[0], Array.from({ length: 50 }, (_, i) => item(150 - i)));
  assert.equal(second.ctx._qqBgNapcatRecovery.queue.length, 0);
  assert.equal(second.requests.length, 1);
  assert.equal(data.ob_chat_list[0].unread, 50);
  assert.equal(second.ctx.qqBgUnread, 0);
  assert.equal(data.ob_msg_private_20002.length, 51);

  const writeNormally = db.write;
  let failArchiveMeta = true;
  db.write = (key, value) => {
    if (key === 'ob_hist_private_20002_meta' && failArchiveMeta) {
      failArchiveMeta = false;
      return false;
    }
    return writeNormally(key, value);
  };
  const third = makeContext(3);
  third.ctx.startQQBgNapcatRecovery();
  reply(third.ctx, third.requests[0], [item(151), item(150)]);
  assert.equal(data.ob_napcat_recovered_10001_private_20002.topSeq, '150');
  assert.equal(third.ctx._qqBgNapcatRecovery.queue[0].cursor, '0');
  clearTimeout(third.ctx._qqBgNapcatTimer);
  third.ctx._qqBgNapcatTimer = null;
  third.ctx._nextQQBgNapcatRecovery();
  reply(third.ctx, third.requests[1], [item(151), item(150)]);
  assert.equal(third.ctx._qqBgNapcatRecovery.queue.length, 0);
  assert.equal(data.ob_napcat_recovered_10001_private_20002.topSeq, '151');
  assert.equal(data.ob_chat_list[0].unread, 51);
  assert.equal(third.ctx.qqBgUnread, 1);

  let failMarkFlush = true;
  const flushNormally = db.flush;
  db.flush = key => {
    if (key === 'ob_napcat_recovered_10001_private_20002' && failMarkFlush) {
      failMarkFlush = false;
      return false;
    }
    return flushNormally(key);
  };
  const failedMark = makeContext(31);
  failedMark.ctx.startQQBgNapcatRecovery();
  reply(failedMark.ctx, failedMark.requests[0], [item(151)]);
  assert.equal(failedMark.ctx._qqBgNapcatRecovery.queue.length, 1);
  clearTimeout(failedMark.ctx._qqBgNapcatTimer);
  failedMark.ctx._qqBgNapcatTimer = null;
  failedMark.ctx._nextQQBgNapcatRecovery();
  reply(failedMark.ctx, failedMark.requests[1], [item(151)]);
  assert.equal(failedMark.ctx._qqBgNapcatRecovery.queue.length, 0);
  db.flush = flushNormally;

  db.write = writeNormally;
  const live = makeContext(4);
  live.ctx._qqBgDirectMode = true;
  let notices = 0;
  live.ctx.pushDesktopNotice = () => { notices++; };
  assert.equal(live.ctx.handleQQBgMessage(item(152)), true);
  assert.equal(data.ob_chat_list[0].unread, 52);
  assert.equal(data.ob_chat_list[0].lastTime, 152);
  assert.equal(data.ob_msg_private_20002.some(message => message.msgId === 'm152'), true);
  assert.equal(live.ctx._bgMsgBuf.private_20002, undefined);
  assert.equal(notices, 1);
  const duplicateLive = makeContext(40);
  duplicateLive.ctx._qqBgDirectMode = true;
  duplicateLive.ctx.pushDesktopNotice = () => { throw new Error('duplicate must not notify'); };
  const chatListBeforeDuplicate = JSON.stringify(data.ob_chat_list);
  assert.equal(duplicateLive.ctx.handleQQBgMessage(item(152)), true);
  assert.equal(duplicateLive.ctx._bgChatAgg, undefined);
  assert.equal(JSON.stringify(data.ob_chat_list), chatListBeforeDuplicate);

  let failMessageWrite = true;
  db.write = (key, value) => {
    if (key === 'ob_msg_private_20002' && failMessageWrite) {
      failMessageWrite = false;
      return false;
    }
    return writeNormally(key, value);
  };
  const failedLive = makeContext(5);
  failedLive.ctx._qqBgDirectMode = true;
  failedLive.ctx.pushDesktopNotice = () => { throw new Error('uncommitted message must not notify'); };
  assert.equal(failedLive.ctx.handleQQBgMessage(item(153)), false);
  assert.equal(data.ob_chat_list[0].unread, 52);
  assert.equal(failedLive.ctx._bgMsgBuf.private_20002.msgs.length, 1);
  clearTimeout(failedLive.ctx._bgMsgFlushTimer);
  db.write = writeNormally;
  let recoveredNotices = 0;
  failedLive.ctx.pushDesktopNotice = () => { recoveredNotices++; };
  assert.equal(failedLive.ctx.handleQQBgMessage(item(153)), true);
  assert.equal(data.ob_chat_list[0].unread, 53);
  assert.equal(data.ob_msg_private_20002.some(message => message.msgId === 'm153'), true);
  assert.equal(failedLive.ctx.qqBgUnread, 1);
  assert.equal(recoveredNotices, 1);
  assert.equal(failedLive.ctx.handleQQBgMessage(item(153)), true);
  assert.equal(recoveredNotices, 1);

  db.write = (key, value) => {
    if (key === 'ob_msg_private_20002') {
      const damaged = JSON.parse(JSON.stringify(value));
      damaged[damaged.length - 1].text = 'corrupted with same message ID';
      return writeNormally(key, damaged);
    }
    return writeNormally(key, value);
  };
  const corruptedMessage = makeContext(6);
  corruptedMessage.ctx._qqBgDirectMode = true;
  corruptedMessage.ctx.pushDesktopNotice = () => { throw new Error('corrupt message must not notify'); };
  assert.equal(corruptedMessage.ctx.handleQQBgMessage(item(154)), false);
  assert.equal(corruptedMessage.ctx._bgMsgBuf.private_20002.msgs.length, 1);
  assert.equal(data.ob_chat_list[0].unread, 53);
  clearTimeout(corruptedMessage.ctx._bgMsgFlushTimer);
  db.write = writeNormally;
  assert.equal(corruptedMessage.ctx.flushBgMsgBuffer(), true);
  assert.equal(data.ob_chat_list[0].unread, 54);

  db.write = (key, value) => {
    if (key === 'ob_chat_list') {
      const damaged = JSON.parse(JSON.stringify(value));
      damaged[0].lastMsg = 'corrupted preview';
      return writeNormally(key, damaged);
    }
    return writeNormally(key, value);
  };
  const corruptedList = makeContext(7);
  corruptedList.ctx._qqBgDirectMode = true;
  corruptedList.ctx.pushDesktopNotice = () => { throw new Error('corrupt list must not notify'); };
  assert.equal(corruptedList.ctx.handleQQBgMessage(item(155)), false);
  assert.ok(corruptedList.ctx._bgChatAgg.private_20002);
  clearTimeout(corruptedList.ctx._bgMsgFlushTimer);
  db.write = writeNormally;
  assert.equal(corruptedList.ctx.flushBgMsgBuffer(), true);
  assert.equal(data.ob_chat_list[0].lastMsg, 'body-155');
  assert.equal(data.ob_chat_list[0].unread, 55);
  const recall = makeContext(8);
  recall.ctx._qqBgDirectMode = true;
  recall.ctx.handleQQNotice({ post_type: 'notice', notice_type: 'friend_recall',
    user_id: '20002', message_id: 'm155', time: 156 });
  assert.equal(data.ob_msg_private_20002.find(message => message.msgId === 'm155').recalled, true);
  assert.equal(data.ob_msg_private_20002.find(message => message.msgId === 'm155').text, '消息已撤回');
  assert.equal(data.ob_msg_private_20002.some(message => message.isTip && message.recallMsgId === 'm155'), true);
  assert.equal(data.ob_chat_list[0].unread, 55);
  let failRecallWrite = true;
  db.write = (key, value) => {
    if (key === 'ob_msg_private_20002' && failRecallWrite
        && value.some(message => message.msgId === 'm154' && message.recalled)) {
      failRecallWrite = false;
      return false;
    }
    return writeNormally(key, value);
  };
  const retryRecall = makeContext(9);
  retryRecall.ctx._qqBgDirectMode = true;
  retryRecall.ctx.handleQQNotice({ post_type: 'notice', notice_type: 'friend_recall',
    user_id: '20002', message_id: 'm154', time: 157 });
  assert.equal(data.ob_msg_private_20002.find(message => message.msgId === 'm154').recalled, undefined);
  assert.equal(retryRecall.ctx._bgPendingRecalls.private_20002.m154, true);
  clearTimeout(retryRecall.ctx._bgMsgFlushTimer);
  db.write = writeNormally;
  assert.equal(retryRecall.ctx.flushBgMsgBuffer(), true);
  assert.equal(data.ob_msg_private_20002.find(message => message.msgId === 'm154').recalled, true);
  const recallFirst = makeContext(10);
  recallFirst.ctx._qqBgDirectMode = true;
  recallFirst.ctx.handleQQNotice({ post_type: 'notice', notice_type: 'friend_recall',
    user_id: '20002', message_id: 'm200', time: 199 });
  assert.equal(data.ob_msg_private_20002.some(message => message.isTip && message.recallMsgId === 'm200'), true);
  assert.equal(data.ob_qq_recall_10001_private_20002_m200.recalled, true);
  // 模拟提示条被 500 条缓存裁剪、后台重启；墓碑仍需生效。
  data.ob_msg_private_20002 = data.ob_msg_private_20002.filter(message => message.recallMsgId !== 'm200');
  const lateOriginal = makeContext(11);
  lateOriginal.ctx._qqBgDirectMode = true;
  lateOriginal.ctx.pushDesktopNotice = () => {};
  assert.equal(lateOriginal.ctx.handleQQBgMessage(item(200)), true);
  assert.equal(data.ob_msg_private_20002.find(message => message.msgId === 'm200').recalled, true);
  assert.equal(data.ob_msg_private_20002.find(message => message.msgId === 'm200').text, '消息已撤回');
  let failTombstoneFlush = true;
  let tombstoneFlushes = 0;
  db.flush = key => {
    if (key === 'ob_qq_recall_10001_private_20002_m201') {
      tombstoneFlushes++;
      if (failTombstoneFlush) { failTombstoneFlush = false; return false; }
    }
    return flushNormally(key);
  };
  const failedTombstone = makeContext(13);
  failedTombstone.ctx._qqBgDirectMode = true;
  failedTombstone.ctx.handleQQNotice({ post_type: 'notice', notice_type: 'friend_recall',
    user_id: '20002', message_id: 'm201', time: 200 });
  assert.equal(failedTombstone.ctx._bgPendingRecalls.private_20002.m201, true);
  clearTimeout(failedTombstone.ctx._bgMsgFlushTimer);
  assert.equal(failedTombstone.ctx.flushBgMsgBuffer(), true);
  assert.equal(tombstoneFlushes, 2);
  assert.equal(failedTombstone.ctx._bgPendingRecalls.private_20002, undefined);
  db.flush = flushNormally;
  const readNormally = db.read;
  let failChatListRead = true;
  db.read = key => {
    if (key === 'ob_chat_list' && failChatListRead) {
      failChatListRead = false;
      throw new Error('transient chat list read failure');
    }
    return readNormally(key);
  };
  const failedRead = makeContext(14);
  failedRead.ctx._qqBgDirectMode = true;
  failedRead.ctx.pushDesktopNotice = () => {};
  const unreadBeforeReadFailure = data.ob_chat_list[0].unread;
  assert.equal(failedRead.ctx.handleQQBgMessage(item(202)), false);
  assert.equal(failedRead.ctx._bgMsgBuf, undefined);
  assert.equal(failedRead.ctx.handleQQBgMessage(item(202)), true);
  assert.equal(data.ob_chat_list[0].unread, unreadBeforeReadFailure + 1);
  db.read = readNormally;
  let remainingReadFailures = 2;
  db.read = key => {
    if (key === 'ob_chat_list' && remainingReadFailures-- > 0) {
      throw new Error('transient chat list read failure');
    }
    return readNormally(key);
  };
  const queuedFailure = makeContext(15);
  queuedFailure.ctx._qqBgDirectMode = true;
  queuedFailure.ctx._qqBgDirectIdentityReady = true;
  queuedFailure.ctx.pushDesktopNotice = () => {};
  const unreadBeforeQueuedFailure = data.ob_chat_list[0].unread;
  assert.equal(queuedFailure.ctx.handleQQBgEvent({ type: 'message',
    data: JSON.stringify(Object.assign({ post_type: 'message' }, item(203))) }), false);
  assert.equal(queuedFailure.ctx._qqBgPreloginMessages.length, 1);
  assert.equal(data.ob_chat_list[0].unread, unreadBeforeQueuedFailure);
  clearTimeout(queuedFailure.ctx._qqBgPreloginTimer);
  queuedFailure.ctx._qqBgPreloginTimer = null;
  assert.equal(queuedFailure.ctx._drainQQBgPreloginMessages(), true);
  assert.equal(queuedFailure.ctx._qqBgPreloginMessages.length, 0);
  assert.equal(data.ob_chat_list[0].unread, unreadBeforeQueuedFailure + 1);
  db.read = readNormally;
  let failTimerWrite = true;
  db.write = (key, value) => {
    if (key === 'ob_msg_private_20002' && failTimerWrite) {
      failTimerWrite = false;
      return false;
    }
    return writeNormally(key, value);
  };
  const timerRetry = makeContext(17);
  timerRetry.ctx._qqBgDirectMode = true;
  let timerNotices = 0;
  timerRetry.ctx.pushDesktopNotice = () => { timerNotices++; };
  assert.equal(timerRetry.ctx.handleQQBgMessage(item(204)), false);
  assert.equal(timerRetry.ctx.qqBgUnread, 0);
  clearTimeout(timerRetry.ctx._bgMsgFlushTimer);
  db.write = writeNormally;
  assert.equal(timerRetry.ctx.flushBgMsgBuffer(), true);
  assert.equal(timerRetry.ctx.qqBgUnread, 1);
  assert.equal(timerNotices, 1);
  assert.equal(timerRetry.ctx.flushBgMsgBuffer(), true);
  assert.equal(timerNotices, 1);
  const parseFailure = makeContext(19);
  parseFailure.ctx._qqBgDirectMode = true;
  parseFailure.ctx.qqExtractText = () => { throw new Error('preview parser failure'); };
  parseFailure.ctx.qqParseMessageParts = () => { throw new Error('segment parser failure'); };
  parseFailure.ctx._bgChatNameOf = () => { throw new Error('name lookup failure'); };
  parseFailure.ctx.pushDesktopNotice = () => {};
  assert.equal(parseFailure.ctx.handleQQBgMessage(item(205)), true);
  const unparsed = data.ob_msg_private_20002.find(message => message.msgId === 'm205');
  assert.equal(unparsed.text, '[无法解析的消息]');
  assert.equal(unparsed.rawPacket.message_id, 'm205');
  assert.equal(data.ob_chat_list[0].unread > 0, true);
  const rawOnly = makeContext(20);
  rawOnly.ctx._qqBgDirectMode = true;
  rawOnly.ctx.pushDesktopNotice = () => {};
  const rawOnlyPacket = Object.assign({}, item(206), { raw_message: 'raw-only body' });
  delete rawOnlyPacket.message;
  assert.equal(rawOnly.ctx.handleQQBgMessage(rawOnlyPacket), true);
  const rawOnlySaved = data.ob_msg_private_20002.find(message => message.msgId === 'm206');
  assert.equal(rawOnlySaved.rawMessage, 'raw-only body');
  assert.equal(rawOnlySaved.text, 'raw-only body');
  const healthyMessages = data.ob_msg_private_20002;
  const damagedMessages = { preserved: 'do not overwrite' };
  data.ob_msg_private_20002 = damagedMessages;
  const invalidLiveTable = makeContext(22);
  invalidLiveTable.ctx._qqBgDirectMode = true;
  invalidLiveTable.ctx.pushDesktopNotice = () => {};
  assert.equal(invalidLiveTable.ctx.handleQQBgMessage(item(208)), false);
  assert.equal(data.ob_msg_private_20002, damagedMessages);
  clearTimeout(invalidLiveTable.ctx._bgMsgFlushTimer);
  const invalidHistoryTable = makeContext(23);
  const markBeforeInvalidTable = data.ob_napcat_recovered_10001_private_20002.topSeq;
  invalidHistoryTable.ctx.startQQBgNapcatRecovery();
  reply(invalidHistoryTable.ctx, invalidHistoryTable.requests[0], [item(209)]);
  assert.equal(invalidHistoryTable.ctx._qqBgNapcatRecovery.queue.length, 1);
  assert.equal(data.ob_napcat_recovered_10001_private_20002.topSeq, markBeforeInvalidTable);
  assert.equal(data.ob_msg_private_20002, damagedMessages);
  clearTimeout(invalidHistoryTable.ctx._qqBgNapcatTimer);
  data.ob_msg_private_20002 = healthyMessages;
  assert.equal(invalidLiveTable.ctx.handleQQBgMessage(item(208)), true);
  assert.equal(data.ob_msg_private_20002.some(message => message.msgId === 'm208'), true);
  const freshRequests = [];
  const fresh = Object.assign({}, qqBgMixin.methods, {
    $qqBgDbase: { read() { return null; }, write() { return true; } },
    qqBgConnected: true, _qqBgDirectIdentityReady: true, qqBgGeneration: 12,
    qqBgWs: { send(value) { freshRequests.push(JSON.parse(value)); } },
    _getBgSelfId() { return '10001'; }
  });
  assert.equal(fresh.startQQBgNapcatRecovery(), true);
  assert.equal(fresh._qqBgNapcatRecovery.queue.length, 0);
  fresh._requestQQBgRecentContacts();
  assert.equal(freshRequests[0].action, 'get_recent_contact');
  assert.equal(fresh.handleQQBgRecentContacts({ echo: freshRequests[0].echo,
    status: 'ok', retcode: 0, data: [{ chatType: 1, peerUin: '20002' }] }), true);
  assert.equal(freshRequests[1].action, 'get_friend_msg_history');
  fresh._qqBgPreloginMessages = Array(2000).fill({ post_type: 'message' });
  fresh._drainQQBgPreloginMessages = () => false;
  fresh._queueQQBgPendingDirectEvent({ post_type: 'message' });
  assert.equal(fresh._qqBgPreloginOverflow, true);
  assert.equal(freshRequests[2].action, 'get_recent_contact');
  assert.equal(freshRequests[2].params.count, 5000);
  clearTimeout(fresh._qqBgRecentTimer);
  clearTimeout(fresh._qqBgNapcatTimer);
  const pendingRecent = makeContext(16);
  pendingRecent.ctx._qqBgDirectIdentityReady = true;
  pendingRecent.ctx.startQQBgNapcatRecovery();
  pendingRecent.ctx._requestQQBgRecentContacts();
  const oldRecent = pendingRecent.requests[pendingRecent.requests.length - 1];
  assert.equal(oldRecent.params.count, 100);
  pendingRecent.ctx._qqBgPreloginOverflow = true;
  pendingRecent.ctx.handleQQBgRecentContacts({ echo: oldRecent.echo,
    status: 'ok', retcode: 0, data: [] });
  assert.equal(pendingRecent.requests[pendingRecent.requests.length - 1].params.count, 5000);
  clearTimeout(pendingRecent.ctx._qqBgRecentTimer);
  clearTimeout(pendingRecent.ctx._qqBgNapcatTimer);
  const cappedRecent = makeContext(18);
  cappedRecent.ctx._qqBgDirectIdentityReady = true;
  cappedRecent.ctx.startQQBgNapcatRecovery();
  cappedRecent.ctx._requestQQBgRecentContacts();
  const firstCapped = cappedRecent.requests[cappedRecent.requests.length - 1];
  cappedRecent.ctx.handleQQBgRecentContacts({ echo: firstCapped.echo,
    status: 'ok', retcode: 0,
    data: Array(100).fill({ chatType: 1, peerUin: '20002' }) });
  const expanded = cappedRecent.requests[cappedRecent.requests.length - 1];
  assert.equal(expanded.action, 'get_recent_contact');
  assert.equal(expanded.params.count, 5000);
  cappedRecent.ctx.handleQQBgRecentContacts({ echo: expanded.echo,
    status: 'ok', retcode: 0,
    data: Array(5000).fill({ chatType: 1, peerUin: '20002' }) });
  assert.match(cappedRecent.ctx.qqBgStatusMessage, /5000 条上限.*完整性未确认/);
  clearTimeout(cappedRecent.ctx._qqBgNapcatTimer);
  const malformedPage = makeContext(21);
  const watermarkBeforeMalformed = data.ob_napcat_recovered_10001_private_20002.topSeq;
  malformedPage.ctx.startQQBgNapcatRecovery();
  const withoutPayload = item(207);
  delete withoutPayload.message;
  reply(malformedPage.ctx, malformedPage.requests[0], [withoutPayload]);
  assert.equal(malformedPage.ctx._qqBgNapcatRecovery.queue.length, 1);
  assert.equal(data.ob_napcat_recovered_10001_private_20002.topSeq, watermarkBeforeMalformed);
  clearTimeout(malformedPage.ctx._qqBgNapcatTimer);
  console.log('NapCat recovery integration checks passed');
}

main().catch(error => { console.error(error && error.stack ? error.stack.split('\n').slice(0, 8).join('\n') : error); process.exitCode = 1; });
