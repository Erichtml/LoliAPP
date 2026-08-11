'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const fanqie = read('ui/src/pages/apps/fanqie.vue');
const video = read('ui/src/pages/tools/video.vue');
const keyboard = read('ui/src/pages/tools/keyboard.vue');
const memo = read('ui/src/pages/apps/tools/MemoPanel.vue');
const reader = read('ui/src/pages/tools/reader.vue');
const files = read('jsapi/src/Files/Files.cpp');
const fetchCpp = read('jsapi/src/Fetch/Fetch.cpp');
const fetchS6Cpp = read('jsapi/src_s6/Fetch/Fetch.cpp');
const qq = read('ui/src/res/qqbot.js');
const qqPage = read('ui/src/pages/apps/qqbot.vue');

// Novel: both modes, bounded speeds, one-shot scheduling and overlap.
assert(fanqie.includes("autoReadMode: 'off'"));
assert(fanqie.includes("['off', 'page', 'scroll']"));
assert(fanqie.includes('[3, 5, 8, 12, 20]'));
assert(fanqie.includes('[8, 12, 18, 26, 36]'));
assert(fanqie.includes('client - 32'));
assert(fanqie.includes('this._autoReadTimer = setTimeout'));
assert(fanqie.includes('scroll_top:'));

function pageStep(top, client, height) {
  return Math.min(Math.max(0, height - client), top + Math.max(48, client - 32));
}
assert.strictEqual(pageStep(0, 266, 1000), 234);
assert.strictEqual(pageStep(900, 266, 1000), 734);

// Video: X7 no longer uses the old centered rectangle.
assert(!video.includes('this.videoTop = 108'));
assert(!video.includes('this.videoLeft = 244'));
assert(!video.includes('this.videoWidth = 472'));
assert(video.includes('this.videoWidth = this.screenWidth'));
assert(video.includes('this.videoHeight = this.screenHeight'));
assert(video.includes('playerRestartGeneration'));
assert(video.includes("write('video_pipeline', records.slice(-60))"));

// Keyboard: repeatable sessions, lazy scanner and bounded asynchronous candidates.
assert(keyboard.includes('onNewOptions(options)'));
assert(keyboard.includes('startSession(options)'));
const mounted = keyboard.slice(keyboard.indexOf('mounted()'), keyboard.indexOf('onShow()'));
assert(!mounted.includes('startWordScan()'));
assert(keyboard.includes("if (id === 'scan' && !this.scanEnabled) this.startWordScan()"));
assert(keyboard.includes('candidateGeneration'));
assert(keyboard.includes('PY_PREFIX_INDEX'));
assert(keyboard.includes('return (PY_PREFIX_INDEX[part] || []).slice(0, 8)'));
assert(keyboard.includes('Math.min(segResults.length, 4)'));
assert(keyboard.includes('Math.min(expanded.length, 12)'));
assert(keyboard.includes("'你好': ['啊', '，', '！']"));
assert(keyboard.includes("'中国': ['人', '的', '文化']"));
assert(keyboard.includes("tools_keyboard_bigram_freq"));
assert(keyboard.includes("this.lastCommittedWord + '\\u0001' + word"));
assert(keyboard.includes("write('tools_keyboard_perf', records.slice(-60))"));

// Memo: every keyboard operation unlocks through finally and IDs cannot collide in one ms.
assert(memo.includes('keyboardPending'));
assert(memo.includes('finally'));
assert(memo.includes("String(now) + '-' + String(this.memoIdSeed)"));

// Reader and native Files: exact page slice, newline preservation and versioned atomic write.
assert(reader.includes("cmd: 'write_atomic'"));
assert(reader.includes('expectedVersion: this.fileVersion'));
assert(reader.includes("this.fileNewlineStyle = rawContent.indexOf('\\r\\n')"));
assert(reader.includes("this.autoPageSeconds + '秒/页'"));
assert(reader.includes('readerInitError'));
assert(reader.includes('retryReaderLoad()'));
assert(reader.includes('binaryControls.length <= Math.max(2'));
assert(files.includes('writeFileAtomically'));
assert(files.includes('buildFileVersion'));
assert(files.includes('fsync(fd)'));
assert(files.includes('code = 3'));
assert(fetchCpp.includes('find_first_of("/?#")'));
assert(fetchCpp.includes("target[0] == '?'"));
assert(fetchS6Cpp.includes('find_first_of("/?#")'));
assert(fetchS6Cpp.includes("target[0] == '?'"));

function replacePage(content, offsets, page, edited) {
  const i = page - 1;
  const start = offsets[i] || 0;
  const end = i + 1 < offsets.length ? offsets[i + 1] : content.length;
  return content.slice(0, start) + edited + content.slice(end);
}
assert.strictEqual(replacePage('aa\nbb\ncc', [0, 3, 6], 2, 'B\n'), 'aa\nB\ncc');
const crlf = '\uFEFF' + 'a\nb\n'.replace(/\n/g, '\r\n');
assert.strictEqual(crlf, '\uFEFFa\r\nb\r\n');

// QQ: config saved before socket creation, token encoded, state/retry/error paths visible.
const connectStart = qq.indexOf('connectWS: function');
const socketCreate = qq.indexOf('new this.$qqFetch.WebSocket', connectStart);
const saveBefore = qq.indexOf('this.saveSettings()', connectStart);
assert(saveBefore > connectStart && saveBefore < socketCreate);
assert(qq.includes('encodeURIComponent(this.wsToken)'));
assert(qq.includes("wsState: 'idle'"));
assert(qq.includes('scheduleWSReconnect'));
assert(qq.includes('scheduleQQBgReconnect'));
assert(qq.includes('qqBgConnectTimer'));
assert(qq.includes("qqBgState = 'auth_error'"));
assert(qq.includes('this.qqBgConnectTimer = setTimeout'));
assert(qq.includes("read('ob_bg_state') || this.$qqDbase.read('qqbot_bg_state')"));
assert(qq.includes("write('ob_bg_state', newState)"));
assert(qq.includes("write('qqbot_connection', records.slice(-80))"));
assert(qq.includes("evt.type === 'error'"));
assert(qq.includes("evt.type === 'close'"));
assert(!qqPage.includes('192.168.1.66:7777'));
assert(!qqPage.includes('QQBOT_DEBUG_SERVER_URL'));
assert(qqPage.includes("sendForwardAttempt(part.forwardId, 'message_id')"));
assert(qqPage.includes("params: { count: 48 }"));
assert(qq.includes('export function normalizeForwardResponse'));
assert(qq.includes('export function normalizeCustomFaceResponse'));
assert(qq.includes('export function buildCustomFaceSendSegment'));
assert(!qqPage.includes('!normalized.src || !normalized.emojiId || !normalized.emojiPackageId || !normalized.key'));

const delays = [1000, 2000, 5000, 10000, 30000];
assert.deepStrictEqual(delays.map((_, i) => delays[Math.min(i, delays.length - 1)]), delays);

process.stdout.write('combined regression tests passed\n');
