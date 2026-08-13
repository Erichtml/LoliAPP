const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const basePath = path.join(repoRoot, 'ui/src/res/base.js');
const chatyPath = path.join(repoRoot, 'ui/src/res/chaty.js');
const pagePath = path.join(repoRoot, 'ui/src/pages/apps/chaty.vue');
const baseSource = fs.readFileSync(basePath, 'utf8');
const chatySource = fs.readFileSync(chatyPath, 'utf8');
const pageSource = fs.readFileSync(pagePath, 'utf8');

function loadBaseHelpers() {
  const source = baseSource
    .replace(/^import[^;]+;\s*$/gm, '')
    .replace(/\bexport\s+(?=(?:const|let|var|function)\b)/g, '');
  return new Function('readDesktopActivity', source + '\nreturn { normalizeChatyAvatarUrl, createChatyAvatarProxyUrl, resolveChatyAvatarUrl };')(
    function () { return {}; }
  );
}

const base = loadBaseHelpers();

function loadChatyMixins() {
  const source = chatySource
    .replace(/^import[^;]+;\s*$/gm, '')
    .replace(/\bexport\s+(?=(?:const|let|var|function)\b)/g, '');
  return new Function(
    'CHATY_WS_URL',
    'normalizeChatyAvatarUrl',
    'createChatyAvatarProxyUrl',
    'resolveChatyAvatarUrl',
    'openKeyboard',
    'pushDesktopNotification',
    'clearDesktopNotifications',
    'readDesktopActivity',
    'readDesktopRuntimeStatus',
    source + '\nreturn { chatyMixin, chatyBgMixin };'
  )(
    '',
    base.normalizeChatyAvatarUrl,
    base.createChatyAvatarProxyUrl,
    base.resolveChatyAvatarUrl,
    function () { return Promise.resolve(null); },
    function () {},
    function () {},
    function () { return {}; },
    function () { return {}; }
  );
}

const mixins = loadChatyMixins();

function makeForegroundVm(overrides) {
  const vm = Object.assign({}, mixins.chatyMixin.data(), overrides || {});
  Object.keys(mixins.chatyMixin.methods).forEach(function (name) {
    vm[name] = mixins.chatyMixin.methods[name].bind(vm);
  });
  return vm;
}

const primaryA = 'https://q1.qlogo.cn/g';
const primaryB = 'https://q2.qlogo.cn/g';
const oldAvatarUrl = ['http://103.40.14.174:27447', 'avatar'].join('/');
const testId = 'avatar id/&?';
const proxy = base.createChatyAvatarProxyUrl(testId);

assert.strictEqual(base.normalizeChatyAvatarUrl(primaryA), primaryA);
assert.strictEqual(base.normalizeChatyAvatarUrl(''), '');
assert.strictEqual(base.normalizeChatyAvatarUrl('not a url'), '');
assert.strictEqual(base.normalizeChatyAvatarUrl('http://q1.qlogo.cn/g'), '');
assert.strictEqual(base.normalizeChatyAvatarUrl(oldAvatarUrl), '');
assert.ok(proxy.endsWith('?cache=' + encodeURIComponent(testId)));
assert.strictEqual(base.resolveChatyAvatarUrl(['', primaryA], testId), primaryA);
assert.strictEqual(base.resolveChatyAvatarUrl(['http://invalid.example/avatar'], testId), proxy);

const vm = makeForegroundVm({
  onlineUsers: { friend: { avatar: primaryA } },
  friendList: [{ user_id: 'friend', avatar: primaryB }],
  groupList: [{ group_id: 'group', avatar: primaryB }]
});

assert.strictEqual(vm.getAvatarUrl('private', 'friend', ''), primaryA, 'online status must precede the contact cache');
assert.strictEqual(vm.getAvatarUrl('private', 'friend', primaryB), primaryB, 'explicit object avatar must have highest priority');
assert.strictEqual(vm.getAvatarUrl('group', 'group', ''), primaryB, 'group avatar must come from group cache');

vm.onChatyAvatarError('private', 'friend', primaryB);
assert.strictEqual(vm.getAvatarUrl('private', 'friend', primaryB), base.createChatyAvatarProxyUrl('friend'), 'primary failure must switch once to direct proxy');
vm.onChatyAvatarError('private', 'friend', primaryB);
assert.strictEqual(vm.getAvatarUrl('private', 'friend', primaryB), '', 'proxy failure must produce a placeholder state');
assert.strictEqual(vm.getAvatarUrl('private', 'friend', primaryA), primaryA, 'a changed primary source must recover without stale failure state');
vm.resetChatyAvatarFailures();
assert.strictEqual(vm.getAvatarUrl('private', 'friend', primaryB), primaryB, 'manual refresh must clear failures');
assert.strictEqual(vm.getChatyAvatarInitial(' 测试'), '测');
assert.strictEqual(vm.getChatyAvatarInitial(''), '?');

const sharedVm = makeForegroundVm({
  onlineUsers: {
    first: { avatar: primaryA },
    second: { avatar: primaryA }
  },
  friendList: [
    { user_id: 'first', avatar: primaryA },
    { user_id: 'second', avatar: primaryA }
  ],
  groupList: [{ group_id: 'unique-group', avatar: primaryB }]
});
assert.strictEqual(sharedVm.getAvatarUrl('private', 'first', primaryA), base.createChatyAvatarProxyUrl('first'), 'one URL shared by different users must use the per-user proxy');
assert.strictEqual(sharedVm.getAvatarUrl('private', 'second', ''), base.createChatyAvatarProxyUrl('second'), 'cached shared avatars must not override the per-user proxy');
assert.strictEqual(sharedVm.getAvatarUrl('group', 'unique-group', primaryB), primaryB, 'a unique group avatar must remain authoritative');

const bg = {
  _chatyBgFriendsCache: [{ user_id: 'friend', avatar: primaryA }],
  _chatyBgGroupsCache: [{ group_id: 'group', group_avatar: primaryB }]
};
bg.isChatyBgAvatarShared = mixins.chatyBgMixin.methods.isChatyBgAvatarShared.bind(bg);
bg.getChatyBgAvatarCandidate = mixins.chatyBgMixin.methods.getChatyBgAvatarCandidate.bind(bg);
bg.getChatyAvatarUrl = mixins.chatyBgMixin.methods.getChatyAvatarUrl.bind(bg);
assert.strictEqual(bg.getChatyAvatarUrl('private', 'friend'), primaryA, 'background notification must use friend cache');
assert.strictEqual(bg.getChatyAvatarUrl('group', 'group'), primaryB, 'background notification must use group cache');
assert.strictEqual(bg.getChatyAvatarUrl('private', testId), proxy, 'background and foreground must share direct fallback');

const sharedBg = {
  _chatyBgFriendsCache: [
    { user_id: 'first', avatar: primaryA },
    { user_id: 'second', avatar: primaryA }
  ],
  _chatyBgGroupsCache: []
};
sharedBg.isChatyBgAvatarShared = mixins.chatyBgMixin.methods.isChatyBgAvatarShared.bind(sharedBg);
sharedBg.getChatyBgAvatarCandidate = mixins.chatyBgMixin.methods.getChatyBgAvatarCandidate.bind(sharedBg);
sharedBg.getChatyAvatarUrl = mixins.chatyBgMixin.methods.getChatyAvatarUrl.bind(sharedBg);
assert.strictEqual(sharedBg.getChatyAvatarUrl('private', 'first', primaryA), base.createChatyAvatarProxyUrl('first'), 'background notifications must reject cross-user shared avatars');

const combinedRuntimeSource = baseSource + '\n' + chatySource + '\n' + pageSource;
assert.ok(!combinedRuntimeSource.includes(oldAvatarUrl + '?cache='), 'runtime source must not construct the retired endpoint');
assert.ok(!pageSource.includes('avatarBaseUrl'), 'page must not bypass the unified resolver');
assert.strictEqual((pageSource.match(/@error="onChatyAvatarError/g) || []).length, 6, 'all six page avatar surfaces need failure handling');
assert.ok(pageSource.includes('c-av-placeholder') && pageSource.includes('msg-av-placeholder'), 'list and message placeholders must exist');
assert.ok(chatySource.includes('senderAvatar:') && chatySource.includes('avatar: normalizeChatyAvatarUrl(prev.avatar)'), 'message and conversation persistence must retain optional avatars');
assert.ok(chatySource.includes("avatarUrl: this.getChatyAvatarUrl(chatType, chatId)"), 'desktop notifications must use the shared background resolver');
assert.ok(chatySource.includes("avatarUrl: meta && meta.chatType && meta.chatId ? this.getChatyAvatarUrl"), 'popup notifications must use the shared background resolver');

console.log('Chatty avatar tests passed');
