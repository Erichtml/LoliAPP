'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { parse } = require('../ui/node_modules/@vue/compiler-sfc');

const root = path.resolve(__dirname, '..');
const qqPath = path.join(root, 'ui/src/res/qqbot.js');
const pagePath = path.join(root, 'ui/src/pages/apps/qqbot.vue');
const qqSource = fs.readFileSync(qqPath, 'utf8');
const pageSource = fs.readFileSync(pagePath, 'utf8');

function loadQqModule() {
  const source = qqSource
    .replace(/^import[^;]+;\s*$/gm, '')
    .replace(/\bexport\s+(?=(?:const|let|var|function)\b)/g, '');
  return new Function(
    'openKeyboard', 'pushDesktopNotification', 'clearDesktopNotifications',
    source + '\nreturn { qqbotMixin, qqBgMixin, normalizeOneBotMessage, normalizeMessageParts, normalizeForwardResponse, normalizeCustomFaceResponse, buildCustomFaceSendSegment, isOneBotSuccess, isOneBotParameterError, oneBotMessageFingerprint };'
  )(function () { return Promise.resolve(null); }, function () {}, function () {});
}

function loadPage(module) {
  const descriptor = parse(pageSource, { filename: pagePath }).descriptor;
  const source = descriptor.script.content
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"];?\s*/g, '')
    .replace(/^import[^;]+;\s*$/gm, '')
    .replace(/export default\s*/, 'return ');
  const scope = Object.assign({ compactPortraitPageMixin: {} }, module);
  const names = Object.keys(scope);
  const values = names.map(name => scope[name]);
  return Function.apply(null, names.concat(source)).apply(null, values);
}

function makeVm(module, page, extra) {
  const vm = Object.assign({}, module.qqbotMixin.data(), page.data());
  Object.keys(module.qqbotMixin.methods).forEach(name => { vm[name] = module.qqbotMixin.methods[name].bind(vm); });
  Object.keys(page.methods).forEach(name => { vm[name] = page.methods[name].bind(vm); });
  Object.assign(vm, extra || {});
  return vm;
}

const moduleApi = loadQqModule();
const page = loadPage(moduleApi);

// Shared parser: foreground, background and restored history must retain rich fields.
const mixed = [
  { type: 'text', data: { text: 'hello' } },
  { type: 'image', data: { url: 'https://media.invalid/a.png?x=1' } },
  { type: 'mface', data: { url: 'https://media.invalid/m.webp', summary: 'm', emoji_package_id: '9007199254740993', emoji_id: '2', key: 'k' } },
  { type: 'forward', data: { id: 'forward-secret', title: '记录' } }
];
const parts = moduleApi.normalizeMessageParts(mixed, {});
assert.deepStrictEqual(parts.map(p => p.type), ['text', 'image', 'mface', 'forward']);
assert.strictEqual(parts[2].emojiPackageId, '9007199254740993');
assert.strictEqual(parts[3].forwardId, 'forward-secret');
const cq = moduleApi.normalizeMessageParts('[CQ:image,file=https://media.invalid/a.png?x=1&amp;y=2]x&#44;y');
assert.strictEqual(cq[0].type, 'image');
assert.strictEqual(cq[1].text, 'x,y');

const node = { type: 'node', data: { name: 'A', uin: '10001', content: mixed, time: 1700000000000 } };
const normalizedNode = moduleApi.normalizeOneBotMessage(node, {});
assert.strictEqual(normalizedNode.senderId, '10001');
assert.strictEqual(normalizedNode.time, 1700000000);
assert.strictEqual(normalizedNode.parts[2].type, 'mface');

for (const sample of [
  [node],
  { messages: [node] },
  { nodes: [node] },
  { data: { messages: [node] } },
  { data: [{ node: { data: node.data } }] }
]) {
  const parsed = moduleApi.normalizeForwardResponse(sample);
  assert.strictEqual(parsed.valid, true);
  assert.strictEqual(parsed.items.length, 1);
  assert.strictEqual(parsed.items[0].parts[3].type, 'forward');
}
assert.strictEqual(moduleApi.normalizeForwardResponse({ unsupported: true }).valid, false);

// Official fetch_custom_face returns string[]. URL-only entries are ordinary images.
const faces = moduleApi.normalizeCustomFaceResponse([
  'https://media.invalid/one.png',
  'https://media.invalid/one.png',
  { url: 'https://media.invalid/two.webp', summary: 'two' },
  { url: 'https://media.invalid/native.webp', emoji_package_id: '3', emoji_id: '4', key: 'native-key' },
  'javascript:alert(1)'
]);
assert.strictEqual(faces.valid, true);
assert.strictEqual(faces.inputCount, 5);
assert.strictEqual(faces.items.length, 3);
assert.deepStrictEqual(faces.items.map(f => f.sendMode), ['image', 'image', 'mface']);
assert.deepStrictEqual(moduleApi.buildCustomFaceSendSegment(faces.items[0]), {
  type: 'image', data: { file: 'https://media.invalid/one.png' }
});
assert.strictEqual(moduleApi.buildCustomFaceSendSegment(faces.items[2]).type, 'mface');
assert.strictEqual(moduleApi.normalizeCustomFaceResponse({ data: { faces: [] } }).valid, true);
assert.strictEqual(moduleApi.normalizeCustomFaceResponse({ broken: true }).valid, false);

assert.strictEqual(moduleApi.isOneBotSuccess({ status: 'ok', retcode: 0 }), true);
assert.strictEqual(moduleApi.isOneBotSuccess({ code: 0 }), true);
assert.strictEqual(moduleApi.isOneBotSuccess({ status: 'failed', retcode: 1400 }), false);
assert.strictEqual(moduleApi.isOneBotParameterError({ retcode: 1400, wording: 'missing message_id param' }), true);

// Lazy v1 history migration reparses raw message instead of trusting degraded placeholders.
const store = {
  ob_db_init: { initialized: true, version: 1 },
  ob_msg_private_peer: [{
    senderId: '10001', senderName: 'A', time: 1, text: '[表情包]',
    parts: [{ type: 'text', text: '[表情包]' }], rawMessage: [mixed[2]], rawPacket: { message: [mixed[2]] }
  }]
};
const historyVm = makeVm(moduleApi, page, {
  dbInitialized: true,
  $qqDbase: { read(k) { return store[k]; }, write(k, v) { store[k] = v; } }
});
const restored = historyVm.loadMessagesFromDB('private', 'peer');
assert.strictEqual(restored.length, 1);
assert.strictEqual(restored[0].schemaVersion, 2);
assert.strictEqual(restored[0].parts[0].type, 'mface');
assert.strictEqual(restored[0].parts[0].key, 'k');
assert.strictEqual(store.ob_msg_private_peer[0].schemaVersion, 2);

// Request state machines: official parameter first, bounded legacy fallback, stale responses ignored.
const sent = [];
const logs = [];
const vm = makeVm(moduleApi, page, {
  wsConnected: true,
  currentChat: { type: 'private', id: 'peer', name: 'Peer' },
  wsSend(packet) { sent.push(packet); },
  $qqDbase: {
    read(k) { return k === 'qqbot_payload' ? logs : null; },
    write(k, v) { if (k === 'qqbot_payload') { logs.length = 0; logs.push.apply(logs, v); } }
  },
  toast() {}
});
vm.openForwardViewer({ forwardId: 'forward-secret', altForwardId: 'alternate-secret', title: '记录' });
assert.strictEqual(sent[0].action, 'get_forward_msg');
assert.deepStrictEqual(Object.keys(sent[0].params), ['message_id']);
const firstEcho = sent[0].echo;
vm.handleForwardResult({ echo: firstEcho, status: 'failed', retcode: 1400, wording: 'missing message_id param' });
assert.deepStrictEqual(Object.keys(sent[1].params), ['id']);
const fallbackEcho = sent[1].echo;
vm.handleForwardResult({ echo: fallbackEcho, status: 'ok', retcode: 0, data: { messages: [node] } });
assert.strictEqual(vm.forwardPreviewItems.length, 1);
assert.strictEqual(vm.forwardPreviewLoading, false);
vm.closeForwardPreview();
vm.handleForwardResult({ echo: fallbackEcho, status: 'ok', retcode: 0, data: { messages: [node, node] } });
assert.strictEqual(vm.forwardPreviewItems.length, 0, 'closed generation must ignore stale forward result');

vm.showMemePicker = true;
vm.requestCustomFaceList(true);
const faceRequest = sent[sent.length - 1];
assert.strictEqual(faceRequest.action, 'fetch_custom_face');
assert.deepStrictEqual(faceRequest.params, { count: 48 });
vm.handleCustomFaceListResult({ echo: faceRequest.echo, status: 'ok', retcode: 0, data: ['https://media.invalid/one.png'] });
assert.strictEqual(vm.memeList.length, 1);
assert.strictEqual(vm.memeList[0].sendMode, 'image');
const cached = vm.memeList.slice();
vm.requestCustomFaceList(true);
const failedRequest = sent[sent.length - 1];
vm.handleCustomFaceListResult({ echo: failedRequest.echo, status: 'failed', retcode: 100, wording: 'temporary' });
assert.deepStrictEqual(vm.memeList, cached, 'temporary failure must preserve last good custom-face cache');
vm.cancelCustomFaceRequest();

// Sanitized records must contain no IDs, URLs, content, token or echo values.
const logText = JSON.stringify(logs);
for (const secret of ['forward-secret', 'alternate-secret', 'media.invalid', 'native-key', '10001', firstEcho]) {
  assert(!logText.includes(secret), 'qqbot payload log leaked ' + secret);
}

assert(pageSource.includes("params[param] = id"));
assert(pageSource.includes("sendForwardAttempt(part.forwardId, 'message_id')"));
assert(pageSource.includes("params: { count: 48 }"));
assert(pageSource.includes("params: { message_id: msgId }"));
assert(!pageSource.includes("var numMsgId = parseInt(msgId, 10)"));
assert(pageSource.includes("group_id: String(part.groupId)"));
assert(pageSource.includes("user_id: String(part.userId || '')"));
assert(pageSource.includes('.forward-preview-modal { width: 460px; height: 240px;'));
assert(!pageSource.includes('!normalized.src || !normalized.emojiId || !normalized.emojiPackageId || !normalized.key'));

console.log('QQBot payload tests passed');
