const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { parse } = require('../ui/node_modules/@vue/compiler-sfc');
const qrGenerator = require('../ui/node_modules/qrcode-generator');

const repoRoot = path.resolve(__dirname, '..');

function loadVue(relativePath, globals) {
  const file = path.join(repoRoot, relativePath);
  const descriptor = parse(fs.readFileSync(file, 'utf8'), { filename: file }).descriptor;
  let source = descriptor.script.content.replace(/^import .*;\s*$/gm, '');
  source = source.replace(/export default\s*/, 'return ');
  const scope = Object.assign({ compactPortraitPageMixin: {} }, globals || {});
  const names = Object.keys(scope);
  const values = names.map(name => scope[name]);
  return Function.apply(null, names.concat(source)).apply(null, values);
}

function instance(component, extra) {
  const target = Object.assign({}, extra || {});
  Object.keys(component.methods || {}).forEach(name => {
    target[name] = component.methods[name].bind(target);
  });
  return target;
}

function response(body, status, headers) {
  const encoded = JSON.stringify(body);
  return {
    ok: !status || (status >= 200 && status < 300),
    status: status || 200,
    data: encoded,
    body: encoded,
    headers: headers || {}
  };
}

function tick() { return new Promise(resolve => setTimeout(resolve, 0)); }

async function testBili() {
  const biliFile = path.join(repoRoot, 'ui/src/pages/apps/bilis.vue');
  const biliSource = fs.readFileSync(biliFile, 'utf8');
  assert(biliSource.includes('https://passport.bilibili.com/x/passport-login/web/qrcode/generate'));
  assert(biliSource.includes('https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key='));
  assert(!biliSource.includes('/bili/login/qrcode/generate'));
  assert(!biliSource.includes('/bili/login/qrcode/poll'));
  assert(!biliSource.includes('api.qrserver.com'));
  assert(!/setInterval\([^)]*pollQrCode/.test(biliSource));

  const bili = loadVue('ui/src/pages/apps/bilis.vue', {
    BILI_API_URL: 'https://content.invalid',
    openKeyboard: function () {},
    clearDesktopActivity: function () {},
    markDesktopActivity: function () {},
    makeQrDataUrlAsync: function (text) {
      const qr = qrGenerator(0, 'M'); qr.addData(text); qr.make();
      return Promise.resolve({ dataUrl: qr.createDataURL(4, 4), stats: { slices: 3, maxSliceMs: 1, matrixMs: 1, elapsedMs: 3 } });
    },
    isValidQrDataUrl: function (value) { return typeof value === 'string' && value.indexOf('data:image/gif;base64,') === 0; },
    VideoPlayerSurface: {},
    VideoSurfacePlaceholder: {},
    FalconVideoCanvasHost: {}
  });
  const methods = bili.methods;
  const parser = instance(bili);

  const encodedSess = 'abc%252Cdef%252Aghi%2525';
  const expected = 'abc%2Cdef%2Aghi%25';
  const cases = [
    { payload: { SESSDATA: encodedSess, bili_jct: 'csrf', DedeUserID: '42' } },
    { payload: { data: { credentials: { sessdata: encodedSess, bili_jct: 'csrf', dedeuserid: '42' } } } },
    { payload: { data: { cookie_info: { cookies: [
      { name: 'SESSDATA', value: encodedSess }, { name: 'bili_jct', value: 'csrf' }, { name: 'DedeUserID', value: '42' }
    ] } } } },
    { payload: { cookies: { SESSDATA: encodedSess, bili_jct: 'csrf', DedeUserID: '42' } } },
    { payload: { cookies: [{ name: 'SESSDATA', value: encodedSess }, { name: 'bili_jct', value: 'csrf' }] } },
    { payload: { data: { url: 'https://passport.bilibili.com/callback?SESSDATA=' + encodedSess + '&bili_jct=csrf&DedeUserID=42&buvid3=b3', refresh_token: 'refresh-secret' } } },
    { payload: { data: { url: 'https://passport.bilibili.com/callback#SESSDATA=' + encodedSess + '&bili_jct=csrf&DedeUserID=42' } } },
    { payload: { data: { url: 'https://passport.bilibili.com/callback?x=1&amp;SESSDATA=' + encodedSess + '&amp;bili_jct=csrf&amp;DedeUserID=42' } } },
    { payload: { data: { url: encodeURIComponent('https://passport.bilibili.com/callback?SESSDATA=' + encodedSess + '&bili_jct=csrf&DedeUserID=42') } } }
  ];
  cases.forEach(({ payload }) => {
    const c = parser.extractLoginCredentials(payload);
    assert.strictEqual(c.sessdata, expected);
    assert.strictEqual(c.bili_jct, 'csrf');
  });
  const urlCreds = parser.extractLoginCredentials(cases[5].payload);
  assert.strictEqual(urlCreds.dedeuserid, '42');
  assert.strictEqual(urlCreds.buvid3, 'b3');
  assert.strictEqual(urlCreds.refresh_token, 'refresh-secret');

  const qrUrl = 'https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1&qrcode_key=stable';
  function makeQr() {
    const qr = qrGenerator(0, 'M');
    qr.addData(qrUrl); qr.make();
    return qr.createDataURL(4, 4);
  }
  const qrOne = makeQr();
  assert.strictEqual(qrOne, makeQr());
  assert(qrOne.startsWith('data:image/gif;base64,R0lGOD'));
  assert(Buffer.from(qrOne.split(',')[1], 'base64').subarray(0, 6).toString('ascii').startsWith('GIF'));

  const calls = [];
  const generated = instance(bili, {
    Fetch: { fetch(url, options) {
      calls.push({ url, options });
      return Promise.resolve(response({ code: 0, data: { url: qrUrl, qrcode_key: 'never-log-this-key' } }));
    } },
    pollGeneration: 0, pollInFlight: false, pollTimer: null,
    qrLoading: false, qrBase64: '', qrKey: '', qrError: '', debugInfo: '', qrStatusText: '', qrStatusColor: '',
    $nextTick(fn) { fn(); }
  });
  generated.generateQrCode();
  await tick(); await tick();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate');
  assert.strictEqual(calls[0].options.headers.Referer, 'https://passport.bilibili.com');
  assert(calls[0].options.headers['User-Agent'].includes('Chrome/131.0.0.0'));
  assert(generated.qrBase64.startsWith('data:image/gif;base64,'));
  generated.stopPolling();

  const written = {};
  const logs = [];
  let pollCalls = 0;
  const successPayload = { code: 0, data: { code: 0,
    url: 'https://passport.bilibili.com/callback?SESSDATA=sess%252Cvalue&bili_jct=csrf-secret&DedeUserID=123456&buvid3=buvid-secret',
    refresh_token: 'token-secret' } };
  const poller = instance(bili, {
    Fetch: { fetch() { pollCalls++; return Promise.resolve(response(successPayload)); } },
    Dbase: {
      write(key, value) { written[key] = value; },
      appendLog(name, line) { logs.push(name + ':' + line); }
    },
    pollGeneration: 7, pollInFlight: false, pollTimer: null, qrKey: 'never-log-this-key',
    credentials: null, isLoggedIn: false, userInfo: {}, debugInfo: '', loginVerifyState: 'idle',
    qrError: '', qrStatusText: '', qrStatusColor: '', tab: 'mine',
    ensureBuvid3() {}, softVerify() {}, getRecommend() {}
  });
  poller.pollQrCode(6);
  assert.strictEqual(pollCalls, 0, 'old generation must not poll or save');
  poller.pollInFlight = true;
  poller.pollQrCode(7);
  assert.strictEqual(pollCalls, 0, 'overlapping poll must be rejected');
  poller.pollInFlight = false;
  poller.pollQrCode(7);
  await tick(); await tick();
  assert.strictEqual(pollCalls, 1);
  assert.strictEqual(written.bili_credentials.sessdata, 'sess%2Cvalue');
  assert.strictEqual(written.bili_credentials.refresh_token, 'token-secret');
  const logText = logs.join('\n');
  ['never-log-this-key', 'sess%252Cvalue', 'csrf-secret', '123456', 'buvid-secret', 'token-secret', 'https://passport'].forEach(secret => {
    assert(!logText.includes(secret), 'redacted bili log leaked: ' + secret);
  });
  assert(logText.includes('official_direct_success'));

  const headerWritten = {};
  const headerLogs = [];
  const headerPayload = { code: 0, data: {
    code: 0,
    url: 'https://passport.bilibili.com/callback-without-credentials',
    refresh_token: 'header-refresh-secret'
  } };
  const headerPoller = instance(bili, {
    Fetch: { fetch() {
      return Promise.resolve(response(headerPayload, 200, {
        'SeT-CoOkIe': [
          'DedeUserID=998877; Path=/; Domain=.bilibili.com',
          'bili_jct=header-csrf; Path=/; Domain=.bilibili.com',
          'SESSDATA=header%252Csess; Path=/; Domain=.bilibili.com; HttpOnly'
        ].join('\n')
      }));
    } },
    Dbase: {
      write(key, value) { headerWritten[key] = value; },
      appendLog(name, line) { headerLogs.push(name + ':' + line); }
    },
    pollGeneration: 12, pollInFlight: false, pollTimer: null, qrKey: 'header-key-secret',
    credentials: null, isLoggedIn: false, userInfo: {}, debugInfo: '', loginVerifyState: 'idle',
    qrError: '', qrStatusText: '', qrStatusColor: '', tab: 'mine',
    ensureBuvid3() {}, softVerify() {}, getRecommend() {}
  });
  headerPoller.pollQrCode(12);
  await tick(); await tick();
  assert.strictEqual(headerWritten.bili_credentials.sessdata, 'header%2Csess');
  assert.strictEqual(headerWritten.bili_credentials.bili_jct, 'header-csrf');
  assert.strictEqual(headerWritten.bili_credentials.dedeuserid, '998877');
  assert.strictEqual(headerWritten.bili_credentials.refresh_token, 'header-refresh-secret');
  const headerLogText = headerLogs.join('\n');
  ['header-key-secret', 'header%252Csess', 'header-csrf', '998877', 'header-refresh-secret'].forEach(secret => {
    assert(!headerLogText.includes(secret), 'redacted response-header login log leaked: ' + secret);
  });
  assert(headerLogText.includes('official_direct_success'));

  const missingLogs = [];
  const missing = instance(bili, {
    Fetch: { fetch() { return Promise.resolve(response({ code: 0, data: { code: 0, url: 'https://passport.invalid/no-cookie' } })); } },
    Dbase: { appendLog(name, line) { missingLogs.push(name + ':' + line); }, write() { throw new Error('must not save'); } },
    pollGeneration: 3, pollInFlight: false, pollTimer: null, qrKey: 'missing-key',
    credentials: null, isLoggedIn: false, qrError: '', qrStatusText: '', qrStatusColor: '',
    ensureBuvid3() {}, softVerify() {}, getRecommend() {}
  });
  missing.pollQrCode(3);
  await tick(); await tick();
  assert.strictEqual(missing.isLoggedIn, false);
  assert(missing.qrError.includes('缺少 SESSDATA'));
  assert(!missingLogs.join('\n').includes('missing-key'));
  assert(!missingLogs.join('\n').includes('https://passport.invalid'));

  const verify = instance(bili, {
    Fetch: { fetch() { return Promise.reject(new Error('offline')); } },
    credentials: { sessdata: 'saved' }, isLoggedIn: true, userInfo: { uname: 'saved' }, debugInfo: '', loginVerifyState: ''
  });
  verify.softVerify(); await tick(); await tick();
  assert.strictEqual(verify.isLoggedIn, true, 'network verification failure must preserve login state');
  verify.Fetch = { fetch() { return Promise.resolve(response({ code: -101, message: '账号未登录' })); } };
  verify.softVerify(); await tick(); await tick();
  assert.strictEqual(verify.isLoggedIn, false, 'explicit -101 must invalidate login state');
}

async function testQq() {
  const music = loadVue('ui/src/pages/apps/music.vue', {
    MUSIC_API_URL: 'https://music.invalid', openKeyboard() {}, clearDesktopActivity() {}, markDesktopActivity() {}
  });
  const store = {};
  const qqLogs = [];
  const requests = [];
  let resolveFetch;
  let calls = 0;
  const vm = instance(music, {
    Fetch: { fetch(url, options) { calls++; requests.push({ url, options }); return new Promise(resolve => { resolveFetch = resolve; }); } },
    Dbase: { read(k) { return store[k]; }, write(k, v) { store[k] = v; }, delete(k) { delete store[k]; }, appendLog(k, v) { qqLogs.push(k + ':' + v); } },
    credentials: { music_key: 'old-key', musickey: 'old-key', qq_number: '10001', uin: '10001', nickname: 'Nick', refresh_key: 'keep-rk', refresh_token: 'keep-rt' },
    isLoggedIn: true, credentialStatus: 'valid', cookieRefreshPromise: null, userInfo: {}, toastMsg: '', toastTimer: null,
    showToast() {}
  });
  const first = vm.refreshCookie(true);
  const second = vm.refreshCookie(false);
  assert.strictEqual(first, second);
  assert.strictEqual(calls, 1, 'manual and automatic refresh must share one request');
  assert.strictEqual(requests[0].url, 'https://api.loliyc.com/music/cookie/refresh');
  assert.strictEqual(requests[0].options.method, 'POST');
  assert(!requests[0].url.includes('old-key'), 'credential must not appear in refresh URL');
  assert.deepStrictEqual(Object.keys(JSON.parse(requests[0].options.body)).sort(),
    ['music_key', 'musickey', 'refresh_key', 'refresh_token', 'uin'].sort());
  resolveFetch(response({ code: 1, data: { credentials: { music_key: 'new-key' } } }));
  assert.strictEqual(await first, true);
  assert.strictEqual(vm.credentials.music_key, 'new-key');
  assert.strictEqual(vm.credentials.nickname, 'Nick');
  assert.strictEqual(vm.credentials.refresh_key, 'keep-rk');
  assert.strictEqual(vm.credentials.refresh_token, 'keep-rt');
  assert.strictEqual(store.qqmusic_last_refresh_v2.uin, '10001');
  ['old-key', 'new-key', '10001', 'keep-rk', 'keep-rt'].forEach(secret => {
    assert(!qqLogs.join('\n').includes(secret), 'redacted QQ refresh log leaked: ' + secret);
  });

  const inPlaceStore = {};
  const inPlaceLogs = [];
  const inPlace = instance(music, {
    Fetch: { fetch(url, options) {
      assert.strictEqual(url, 'https://api.loliyc.com/music/cookie/refresh');
      assert.strictEqual(options.method, 'POST');
      return Promise.resolve(response({ code: 0, error: '访问成功' }, 500));
    } },
    Dbase: { read(k) { return inPlaceStore[k]; }, write(k, v) { inPlaceStore[k] = v; }, delete(k) { delete inPlaceStore[k]; }, appendLog(k, v) { inPlaceLogs.push(k + ':' + v); } },
    credentials: { music_key: 'in-place-secret', musickey: 'in-place-secret', qq_number: '998877', uin: '998877', nickname: 'Saved' },
    isLoggedIn: true, credentialStatus: 'valid', cookieRefreshPromise: null, userInfo: {}, toastMsg: '', toastTimer: null,
    showToast() {}
  });
  assert.strictEqual(await inPlace.refreshCookie(true), true, 'HTTP 500/code=0 access-success must be accepted as in-place renewal');
  assert.strictEqual(inPlace.credentials.music_key, 'in-place-secret');
  assert.strictEqual(inPlace.isLoggedIn, true);
  assert.strictEqual(inPlace.credentialStatus, 'valid');
  assert.strictEqual(inPlaceStore.qqmusic_last_refresh_v2.uin, '998877');
  assert(inPlaceLogs.join('\n').includes('success_in_place'));
  ['in-place-secret', '998877'].forEach(secret => {
    assert(!inPlaceLogs.join('\n').includes(secret), 'in-place refresh log leaked: ' + secret);
  });

  calls = 0;
  assert.strictEqual(await vm.refreshCookie(false), true);
  assert.strictEqual(calls, 0, 'same account must honor twelve hour throttle');
  vm.credentials.qq_number = vm.credentials.uin = '10002';
  vm.Fetch = { fetch() { calls++; return Promise.reject(new Error('temporary network')); } };
  assert.strictEqual(await vm.refreshCookie(false), false);
  assert.strictEqual(calls, 1, 'different account must not share throttle state');
  assert.strictEqual(vm.isLoggedIn, true);
  assert.strictEqual(vm.credentialStatus, 'network_error');

  vm.Fetch = { fetch() { return Promise.resolve(response({ code: 0, message: 'Cookie 已过期' }, 500)); } };
  assert.strictEqual(await vm.refreshCookie(true), false);
  assert.strictEqual(vm.isLoggedIn, false);
  assert.strictEqual(vm.credentialStatus, 'invalid');
}

function testUpdater() {
  const update = loadVue('ui/src/pages/tools/update.vue', {
    APP_VERSION_JSON_URL: '', createLegacyAppDownloadUrl() {}, nowVersion: '1.12.53'
  });
  const compare = update.methods.isNewerVersion;
  assert.strictEqual(compare('1.12.54', '1.12.53'), true);
  assert.strictEqual(compare('1.12.53', '1.12.53'), false);
  assert.strictEqual(compare('1.12.52', '1.12.53'), false);
}

(async function main() {
  await testBili();
  await testQq();
  testUpdater();
  process.stdout.write('auth state-machine tests passed\n');
})().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
