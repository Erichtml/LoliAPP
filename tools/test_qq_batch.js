const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  let source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qqbot.js'), 'utf8');
  source = source.replace(/^import .* from '\.\/base\.js';\r?\n/,
    'const openKeyboard = null, pushDesktopNotification = null, clearDesktopNotifications = null;\n');
  const { qqbotMixin } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const messages = [];
  const stored = {};
  const acknowledgments = [];
  let failSave = true;
  const ctx = {
    selfId: '10001', _chatListDirty: false,
    $qqDbase: { read(key) { return stored[key]; } },
    onData(event) {
      if (!messages.some(message => message.msgId === String(event.message_id))) {
        messages.push({ msgId: String(event.message_id) });
      }
      this._chatListDirty = true;
    },
    _saveChatMessagesToDBNow() {
      if (failSave) return false;
      stored.ob_msg_private_20002 = messages.slice();
      return true;
    },
    saveChatListToDB() { this._chatListDirty = false; return true; },
    wsSend(packet) { acknowledgments.push(packet); return true; }
  };
  const batch = { batch_id: 'batch-1', messages: [{ post_type: 'message', message_type: 'private',
    user_id: '20002', message_id: 42, message: 'hello' }] };
  qqbotMixin.methods.handleMessageBatch.call(ctx, batch);
  assert.equal(acknowledgments.length, 0);
  failSave = false;
  qqbotMixin.methods.handleMessageBatch.call(ctx, batch);
  assert.equal(acknowledgments.length, 1);
  assert.equal(acknowledgments[0].action, 'msg_ack');
  assert.equal(messages.length, 1);

  ctx.wsSend = () => false;
  assert.equal(qqbotMixin.methods.handleMessageBatch.call(ctx, batch), false);
  ctx.wsSend = packet => { acknowledgments.push(packet); return true; };
  const sentBatch = { batch_id: 'sent-1', messages: [{ post_type: 'message_sent', message_type: 'private',
    user_id: '10001', target_id: '20002', message_id: 43, message: 'sent' }] };
  assert.equal(qqbotMixin.methods.handleMessageBatch.call(ctx, sentBatch), true);
  assert.equal(acknowledgments.length, 2);

  stored.ob_msg_private_20002 = [];
  ctx._saveChatMessagesToDBNow = () => true;
  qqbotMixin.methods.handleMessageBatch.call(ctx, batch);
  assert.equal(acknowledgments.length, 2);
  console.log('QQ foreground batch checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
