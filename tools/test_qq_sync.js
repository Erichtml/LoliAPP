const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/,
    'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqbotMixin, qqBgMixin } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const dbItems = { ob_ws_config: { source: 'account' } };
  let failCursor = false;
  const db = {
    read(key) { return dbItems[key]; },
    write(key, value) { if (failCursor && key.startsWith('ob_qq_sync_seq_')) return false; dbItems[key] = value; return true; }
  };
  const packets = [];
  const messages = [];
  const fg = {
    $qqDbase: db, wsConnected: true, selfId: '10001', _chatListDirty: false,
    wsSend(packet) { packets.push(packet); return true; },
    handleIncomingMsg(message) { if (!messages.some(item => item.msgId === String(message.message_id))) messages.push({ msgId: String(message.message_id) }); },
    _saveChatMessagesToDBNow() { db.write('ob_msg_private_20002', messages.slice()); return true; },
    startAccountMessageSync: qqbotMixin.methods.startAccountMessageSync,
    handleAccountMessageSyncBatch: qqbotMixin.methods.handleAccountMessageSyncBatch
  };
  qqbotMixin.methods.onData.call(fg, { type: 'device_ready', instance_id: 'instance-a' });
  assert.equal(packets[0].type, 'message_sync_request');
  assert.equal(packets[0].after_seq, 0);
  assert.equal(packets[0].tail, false);
  const first = { type: 'message_sync_batch', request_id: packets[0].request_id,
    next_seq: 2, has_more: true, events: [
      { post_type: 'message', message_type: 'private', user_id: '20002', message_id: 1, bixia_instance_seq: 1 },
      { post_type: 'message_sent', message_type: 'private', user_id: '10001', target_id: '20002', message_id: 2, bixia_instance_seq: 2 }
    ] };
  assert.equal(fg.handleAccountMessageSyncBatch(first), true);
  assert.equal(dbItems['ob_qq_sync_seq_instance-a'], 2);
  assert.equal(packets[1].after_seq, 2);
  assert.deepEqual(messages.map(item => item.msgId), ['1', '2']);
  failCursor = true;
  assert.equal(fg.handleAccountMessageSyncBatch({ request_id: packets[1].request_id, next_seq: 3,
    has_more: false, events: [{ post_type: 'message', message_type: 'private',
      user_id: '20002', message_id: 3, bixia_instance_seq: 3 }] }), false);
  assert.equal(dbItems['ob_qq_sync_seq_instance-a'], 2);
  failCursor = false;
  clearTimeout(fg._qqSyncRetryTimer);

  const bgPackets = [];
  const bg = {
    $qqBgDbase: db, qqBgConnected: true,
    qqBgWs: { send(value) { bgPackets.push(JSON.parse(value)); } },
    handleQQBgMessage() { return true; }, flushBgMsgBuffer() { return true; },
    startQQBgMessageSync: qqBgMixin.methods.startQQBgMessageSync
  };
  assert.equal(bg.startQQBgMessageSync('instance-a'), true);
  assert.equal(bgPackets[0].after_seq, 2);
  assert.equal(qqBgMixin.methods.handleQQBgMessageSyncBatch.call(bg, {
    request_id: bgPackets[0].request_id, next_seq: 3, has_more: false,
    events: [{ post_type: 'message', message_type: 'private', user_id: '20002',
      message_id: 3, bixia_instance_seq: 3 }]
  }), true);
  assert.equal(dbItems['ob_qq_sync_seq_instance-a'], 3);
  assert.equal(bg.startQQBgMessageSync('instance-a'), true);
  assert.equal(qqBgMixin.methods.handleQQBgMessageSyncBatch.call(bg, {
    request_id: bgPackets[1].request_id, next_seq: 3, head_seq: 10,
    has_more: false, events: []
  }), true);
  assert.equal(bg._qqSyncGap, true);
  assert.equal(dbItems['ob_qq_sync_seq_instance-a'], 10);
  assert.equal(fg.startAccountMessageSync('instance-a'), true);
  const malformedRequest = packets[packets.length - 1];
  assert.equal(fg.handleAccountMessageSyncBatch({ request_id: malformedRequest.request_id,
    next_seq: 11, has_more: false, events: [{ post_type: 'message_sent',
      message_type: 'private', user_id: '10001', message_id: 11, bixia_instance_seq: 11 }] }), false);
  assert.equal(dbItems['ob_qq_sync_seq_instance-a'], 10);
  clearTimeout(fg._qqSyncRetryTimer);
  console.log('QQ account message sync checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
