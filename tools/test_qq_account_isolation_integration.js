const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/,
    'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqbotMixin, qqCreateAccountDataBridge } = await import(
    'data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const disk = {
    ob_ws_config: { source: 'custom', selfId: '10001', wsUrl: 'ws://napcat-a', wsToken: '' },
    ob_ws_verified_identity: { selfId: '10001', wsUrl: 'ws://napcat-a', wsToken: '' }
  };
  function rawBridge() {
    const cache = {};
    return {
      failedFlush: '',
      read(key) { return clone(Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : disk[key]); },
      write(key, value) { cache[key] = clone(value); return true; },
      flush(key) {
        if (key === this.failedFlush) return false;
        disk[key] = clone(cache[key]);
        return true;
      }
    };
  }
  function context(db, selfId, wsUrl) {
    return Object.assign({}, qqbotMixin.methods, {
      $qqDbase: db, dbInitialized: true, selfId, wsUrl, backgroundMode: false,
      wsConnected: true, _fgDirectIdentityReady: true, _fgPreloginMessages: [],
      processedMsgIds: {}, messageStore: {}, chatList: [], currentChat: null,
      extractText(value) { return value; }, parseMessageParts() { return []; },
      findFriendName() { return 'friend'; },
      getMessagesArray(type, id) {
        const key = type + '_' + id;
        if (!this.messageStore[key]) this.messageStore[key] = this.$qqDbase.read('ob_msg_' + key) || [];
        return this.messageStore[key];
      },
      touchChat(type, id, name, preview, time) {
        let chat = this.chatList.find(item => item.type === type && item.id === id);
        if (!chat) { chat = { type, id, name, unread: 0 }; this.chatList.push(chat); }
        chat.lastMsg = preview;
        chat.lastTime = time;
        this._chatListDirty = true;
      },
      saveChatMessagesToDB() {}
    });
  }
  const packet = (id, text) => ({ post_type: 'message', message_type: 'private',
    user_id: '20002', message_id: id, message: text, time: 100,
    sender: { user_id: '20002', nickname: 'friend' } });

  const rawA = rawBridge();
  const dbA = qqCreateAccountDataBridge(rawA);
  assert.equal(dbA.owner(), '10001');
  const a = context(dbA, '10001', 'ws://napcat-a');
  assert.equal(a.handleIncomingMsg(packet('a1', 'for A')), true);
  assert.equal(disk.ob_acct_10001__ob_msg_private_20002[0].msgId, 'a1');
  assert.equal(disk.ob_acct_10001__ob_chat_list[0].lastMsg, 'for A');

  disk.ob_ws_config = { source: 'custom', selfId: '30003', wsUrl: 'ws://napcat-b', wsToken: '' };
  disk.ob_ws_verified_identity = { selfId: '30003', wsUrl: 'ws://napcat-b', wsToken: '' };
  const dbB = qqCreateAccountDataBridge(rawBridge());
  assert.equal(dbB.owner(), '30003');
  assert.equal(dbB.read('ob_msg_private_20002'), undefined);
  const b = context(dbB, '30003', 'ws://napcat-b');
  assert.equal(b.handleIncomingMsg(packet('b1', 'for B')), true);
  assert.equal(disk.ob_acct_30003__ob_msg_private_20002[0].msgId, 'b1');
  assert.equal(disk.ob_acct_10001__ob_msg_private_20002[0].msgId, 'a1');

  disk.ob_ws_config = { source: 'custom', selfId: '10001', wsUrl: 'ws://napcat-a', wsToken: '' };
  disk.ob_ws_verified_identity = { selfId: '10001', wsUrl: 'ws://napcat-a', wsToken: '' };
  const rawRestart = rawBridge();
  const dbRestart = qqCreateAccountDataBridge(rawRestart);
  assert.deepEqual(dbRestart.read('ob_msg_private_20002').map(item => item.msgId), ['a1']);
  const restarted = context(dbRestart, '10001', 'ws://napcat-a');
  restarted.chatList = dbRestart.read('ob_chat_list');
  rawRestart.failedFlush = 'ob_acct_10001__ob_msg_private_20002';
  restarted.onData(packet('a2', 'retry A'));
  assert.equal(restarted._fgPreloginMessages.length, 1);
  assert.deepEqual(disk.ob_acct_10001__ob_msg_private_20002.map(item => item.msgId), ['a1']);
  clearTimeout(restarted._fgPreloginTimer);
  restarted._fgPreloginTimer = null;
  rawRestart.failedFlush = '';
  assert.equal(restarted._drainFgPreloginMessages(), true);
  assert.deepEqual(disk.ob_acct_10001__ob_msg_private_20002.map(item => item.msgId), ['a1', 'a2']);
  assert.deepEqual(disk.ob_acct_30003__ob_msg_private_20002.map(item => item.msgId), ['b1']);
  console.log('QQ account isolation integration checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
