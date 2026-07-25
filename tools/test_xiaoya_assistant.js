const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const repoRoot = path.resolve(__dirname, '..');
const resRoot = path.join(repoRoot, 'ui', 'src', 'res');

function rewriteImport(source, from, to) {
  const next = source.replace(from, to);
  assert.notStrictEqual(next, source, `missing import to rewrite: ${from}`);
  return next;
}

async function loadAssistant() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loliapp-xiaoya-assistant-'));
  const personaSource = fs.readFileSync(path.join(resRoot, 'xiaoya-persona.js'), 'utf8');
  const cryptoSource = fs.readFileSync(path.join(resRoot, 'xiaoya-crypto.js'), 'utf8')
    .replace(/(['"])crypto-js\/([^'"]+)\1/g, (_match, _quote, moduleName) => {
      const moduleUrl = pathToFileURL(path.join(repoRoot, 'ui', 'node_modules', 'crypto-js', moduleName + '.js')).href;
      return JSON.stringify(moduleUrl);
    });
  const identitySource = fs.readFileSync(path.join(resRoot, 'device-identity.js'), 'utf8');
  const versionSource = fs.readFileSync(path.join(resRoot, 'version.js'), 'utf8');
  let clientSource = fs.readFileSync(path.join(resRoot, 'xiaoya.js'), 'utf8');
  let assistantSource = fs.readFileSync(path.join(resRoot, 'other.js'), 'utf8');

  clientSource = rewriteImport(clientSource, "'./xiaoya-persona.js'", "'./xiaoya-persona.mjs'");
  assistantSource = rewriteImport(assistantSource, "'./xiaoya'", "'./xiaoya.mjs'");
  assistantSource = rewriteImport(assistantSource, "'./device-identity'", "'./device-identity.mjs'");
  assistantSource = rewriteImport(assistantSource, "'./xiaoya-crypto'", "'./xiaoya-crypto.mjs'");
  assistantSource = rewriteImport(assistantSource, "'./version'", "'./version.mjs'");

  fs.writeFileSync(path.join(root, 'xiaoya-persona.mjs'), personaSource);
  fs.writeFileSync(path.join(root, 'xiaoya-crypto.mjs'), cryptoSource);
  fs.writeFileSync(path.join(root, 'device-identity.mjs'), identitySource);
  fs.writeFileSync(path.join(root, 'version.mjs'), versionSource);
  fs.writeFileSync(path.join(root, 'xiaoya.mjs'), clientSource);
  fs.writeFileSync(path.join(root, 'other.mjs'), assistantSource);

  const nonce = `?t=${Date.now()}-${Math.random()}`;
  return {
    root,
    assistant: await import(pathToFileURL(path.join(root, 'other.mjs')).href + nonce),
    persona: await import(pathToFileURL(path.join(root, 'xiaoya-persona.mjs')).href + nonce)
  };
}

function makeState(model, chatId) {
  const id = chatId || 'chat-1';
  return {
    selectedModel: model,
    currentChatId: id,
    chatList: [{ id, name: '对话', lastTime: 0 }],
    messageStore: { [id]: [] },
    runs: {},
    presets: []
  };
}

function makeDbase(entries) {
  const store = Object.assign({}, entries || {});
  return {
    store,
    read: key => store[key],
    write: (key, value) => { store[key] = value; }
  };
}

function makeResponse(body, status) {
  const code = status === undefined ? 200 : status;
  return {
    ok: code >= 200 && code < 300,
    status: code,
    headers: {},
    text: () => Promise.resolve(JSON.stringify(body))
  };
}

function makeStream(events, hooks) {
  const queue = (events || []).slice();
  const state = hooks || {};
  return {
    poll: () => queue.length ? [queue.shift()] : [],
    isFinished: () => queue.length === 0,
    abort: () => { state.aborted = (state.aborted || 0) + 1; },
    destroy: () => { state.destroyed = (state.destroyed || 0) + 1; }
  };
}

function waitFor(check, timeoutMs) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (check()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > (timeoutMs || 1500)) {
        clearInterval(timer);
        reject(new Error('timed out waiting for assistant state'));
      }
    }, 5);
  });
}

async function withAssistant(run) {
  const loaded = await loadAssistant();
  try {
    await run(loaded);
  } finally {
    try {
      const state = loaded.assistant.aiAssisGetState();
      if (state && state.currentChatId) loaded.assistant.aiAssisStopChat(state.currentChatId);
    } catch (error) {}
    fs.rmSync(loaded.root, { recursive: true, force: true });
  }
}

async function testModelMigration() {
  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: Object.assign(makeState(undefined), { thinkingEnabled: true })
    });
    assistant.aiAssisInit(null, { Datas: dbase, Fetch: {} });
    assert.strictEqual(assistant.aiAssisGetState().selectedModel, 'qwen3.7-plus');
  });

  await withAssistant(async ({ assistant }) => {
    const legacy = Object.assign(makeState('mimo-v2.5-pro'), { xiaoaiTokenAvailable: true });
    const dbase = makeDbase({ ai_assis_history: legacy });
    assistant.aiAssisInit(null, { Datas: dbase, Fetch: {} });
    const state = assistant.aiAssisGetState();
    assert.strictEqual(state.selectedModel, 'xiaoya');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(state, 'xiaoaiTokenAvailable'), false);
    assert.strictEqual(assistant.aiAssisSetSelectedModel('mimo-v2.5-pro'), false);
    assert.strictEqual(assistant.aiAssisSetSelectedModel('not-a-model'), false);
  });
}

async function testQwenRequestContract() {
  await withAssistant(async ({ assistant, persona }) => {
    const state = makeState('qwen3.6-plus');
    const dbase = makeDbase({
      ai_assis_history: state,
      sys_login_session: { cookie: 'qwen-cookie-for-test' }
    });
    const requests = [];
    const Fetch = {
      fetchStream: (url, options) => {
        requests.push({ url, options, body: JSON.parse(options.body) });
        return makeStream([], { keepOpen: true });
      }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', 'flash question', []), true);
    assert.strictEqual(requests.length, 1);
    assert.strictEqual(requests[0].url, 'https://api.loliyc.com/v1/chat/completions');
    assert.strictEqual(requests[0].options.headers.Authorization, 'Bearer qwen-cookie-for-test');
    assert.strictEqual(requests[0].body.model, 'qwen3.6-plus');
    assert.strictEqual(requests[0].body.reasoning, undefined);
    assert.ok(requests[0].body.messages[0].content.includes('智能学习助手'));
    assert.notStrictEqual(requests[0].body.messages[0].content, persona.XIAOYA_SYSTEM_PROMPT);
    assistant.aiAssisStopChat('chat-1');

    assert.strictEqual(assistant.aiAssisSetSelectedModel('qwen3.7-plus'), true);
    assert.strictEqual(assistant.aiAssisRegenerate('chat-1'), true);
    assert.strictEqual(requests.length, 2);
    assert.strictEqual(requests[1].body.model, 'qwen3.7-plus');
    assert.deepStrictEqual(requests[1].body.reasoning, { enabled: true });
  });
}

async function testManagedRegistrationAndStreaming() {
  await withAssistant(async ({ assistant, persona }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_install_id: 'xyi_00112233445566778899aabbccddeeff'
    });
    const calls = [];
    const chatRequests = [];
    const Fetch = {
      fetch: (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/devices/register')) {
          return Promise.resolve(makeResponse({ device_token: 'registered-device-token', device_id: 'server-device' }));
        }
        return Promise.resolve(makeResponse({ cancelled: true }));
      },
      fetchStream: (url, options) => {
        chatRequests.push({ url, options, body: JSON.parse(options.body) });
        return makeStream([
          { type: 'header', status: 200, headers: { 'x-task-id': 'remote-stream-task' } },
          { type: 'data', data: 'data: {"choices":[{"delta":{"reasoning_content":"想"}}]}\n\n' },
          { type: 'data', data: 'data: {"choices":[{"delta":{"content":"完成"}}]}\n\n' },
          { type: 'data', data: 'data: [DONE]\n\n' }
        ]);
      }
    };
    const Shell = {
      exec: command => command === 'cat /proc/cpuinfo'
        ? { code: 0, output: 'Serial : 00000000ABCDEF12\n' }
        : { code: 1, output: '' }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch, Shell });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '你好', []), true);
    await waitFor(() => chatRequests.length === 1 && !assistant.aiAssisGetChatRun('chat-1').running);

    assert.strictEqual(calls.filter(call => call.url.endsWith('/devices/register')).length, 1);
    const registration = JSON.parse(calls[0].options.body);
    assert.strictEqual(registration.device_id, '00000000abcdef12');
    assert.strictEqual(registration.install_id, 'xyi_00112233445566778899aabbccddeeff');
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceToken, 'registered-device-token');
    assert.strictEqual(JSON.stringify(assistant.aiAssisGetState()).includes('registered-device-token'), false);
    const chatRequest = chatRequests[0];
    assert.strictEqual(chatRequest.url, 'https://43.162.107.52:8443/v1/chat/completions');
    assert.strictEqual(chatRequest.options.headers.Authorization, 'Bearer registered-device-token');
    assert.strictEqual(chatRequest.body.model, 'gpt-5.4');
    assert.strictEqual(chatRequest.body.messages[0].content, persona.XIAOYA_SYSTEM_PROMPT);
    assert.deepStrictEqual(chatRequest.body.messages[1], { role: 'user', content: '你好' });

    const messages = assistant.aiAssisGetState().messageStore['chat-1'];
    assert.strictEqual(messages[messages.length - 1].content, '完成');
    assert.strictEqual(messages[messages.length - 1].reasoning, '想');
    assert.strictEqual(assistant.aiAssisGetState().xiaoyaManagedRegistered, true);
    assert.strictEqual(assistant.aiAssisHasRunningTasks(), false);

    assert.strictEqual(assistant.aiAssisRegenerate('chat-1'), true);
    await waitFor(() => chatRequests.length === 2 && !assistant.aiAssisGetChatRun('chat-1').running);
    assert.strictEqual(calls.filter(call => call.url.endsWith('/devices/register')).length, 1);
    const regeneratedMessages = assistant.aiAssisGetState().messageStore['chat-1'];
    assert.strictEqual(regeneratedMessages.length, 2);
    assert.strictEqual(regeneratedMessages[0].role, 'user');
    assert.strictEqual(regeneratedMessages[1].content, '完成');
  });
}

async function testImageBlockAndErrorConvergence() {
  await withAssistant(async ({ assistant }) => {
    const state = makeState('xiaoya');
    const dbase = makeDbase({ ai_assis_history: state });
    assistant.aiAssisInit(null, { Datas: dbase, Fetch: {} });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '保留文字', ['data:image/png;base64,abc']), false);
    assert.deepStrictEqual(assistant.aiAssisGetState().messageStore['chat-1'], []);
  });

  await withAssistant(async ({ assistant }) => {
    const state = makeState('xiaoya');
    const dbase = makeDbase({
      ai_assis_history: state,
      xiaoya_device_session: { deviceToken: 'existing-device-token' }
    });
    const Fetch = {
      fetchStream: () => makeStream([
        { type: 'header', status: 429, headers: { 'retry-after': '12' } },
        { type: 'data', data: '{"error":"quota_exceeded","dimension":"minute","limits":{"minute":5},"usage":{"minute":5},"remaining":{"minute":0,"day":492,"token_day":149000},"reset_at":{"minute":123456}}' },
        { type: 'done' }
      ])
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '触发限流', []), true);
    await waitFor(() => !assistant.aiAssisGetChatRun('chat-1').running);
    const messages = assistant.aiAssisGetState().messageStore['chat-1'];
    assert.match(messages[messages.length - 1].content, /小娅服务错误/);
    assert.match(messages[messages.length - 1].content, /每分钟请求额度/);
    assert.match(messages[messages.length - 1].content, /今日剩余 492 次/);
    assert.match(messages[messages.length - 1].content, /149000 token/);
    assert.match(messages[messages.length - 1].content, /12 秒后重试/);
    assert.strictEqual(assistant.aiAssisGetChatRun('chat-1').quota.dimension, 'minute');
    assert.strictEqual(assistant.aiAssisGetChatRun('chat-1').quota.resetAt.minute, 123456);
    assert.strictEqual(assistant.aiAssisHasRunningTasks(), false);
  });
}

async function testStopPropagatesCancel() {
  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: { deviceToken: 'existing-device-token' }
    });
    const streamState = {};
    let cancelUrl = '';
    const Fetch = {
      fetchStream: () => {
        const handle = makeStream([
          { type: 'header', status: 200, headers: { 'x-task-id': 'remote-cancel-task' } }
        ], streamState);
        handle.isFinished = () => false;
        return handle;
      },
      fetch: url => {
        cancelUrl = url;
        return Promise.resolve(makeResponse({ cancelled: true }));
      }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '停止测试', []), true);
    await waitFor(() => assistant.aiAssisGetChatRun('chat-1').taskId === 'remote-cancel-task');
    assistant.aiAssisStopChat('chat-1');
    await waitFor(() => cancelUrl.length > 0);
    assert.strictEqual(streamState.aborted, 1);
    assert.strictEqual(cancelUrl, 'https://43.162.107.52:8443/v1/tasks/remote-cancel-task/cancel');
    assert.strictEqual(assistant.aiAssisGetChatRun('chat-1').running, false);
    assert.strictEqual(assistant.aiAssisHasRunningTasks(), false);
  });
}

async function testManagedCredentialRecovery() {
  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: { deviceToken: 'stale-device-token', deviceId: 'xyi_recovery' },
      xiaoya_install_id: 'xyi_recovery'
    });
    const registrationRequests = [];
    const streamRequests = [];
    const Fetch = {
      fetch: (url, options) => {
        registrationRequests.push({ url, options });
        return Promise.resolve(makeResponse({ token: 'rotated-device-token', device_id: 'xyi_recovery', rotated: true }));
      },
      fetchStream: (url, options) => {
        streamRequests.push({ url, options });
        if (streamRequests.length === 1) {
          return makeStream([
            { type: 'header', status: 401, headers: {} },
            { type: 'data', data: '{"detail":"device token invalid or revoked"}' },
            { type: 'done' }
          ]);
        }
        return makeStream([
          { type: 'header', status: 200, headers: { 'x-task-id': 'recovered-task' } },
          { type: 'data', data: 'data: {"choices":[{"delta":{"content":"已恢复"}}]}\n\n' },
          { type: 'data', data: 'data: [DONE]\n\n' }
        ]);
      }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '第一次请求', []), true);
    await waitFor(() => streamRequests.length === 1 && !assistant.aiAssisGetChatRun('chat-1').running);
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceToken, 'stale-device-token');
    assert.strictEqual(dbase.store.xiaoya_device_session.needsRegistration, true);

    assert.strictEqual(assistant.aiAssisRegenerate('chat-1'), true);
    await waitFor(() => streamRequests.length === 2 && !assistant.aiAssisGetChatRun('chat-1').running);
    assert.strictEqual(registrationRequests.length, 1);
    assert.strictEqual(registrationRequests[0].options.headers.Authorization, 'Bearer stale-device-token');
    assert.strictEqual(streamRequests[1].options.headers.Authorization, 'Bearer rotated-device-token');
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceToken, 'rotated-device-token');
    assert.strictEqual(dbase.store.xiaoya_device_session.needsRegistration, undefined);
    assert.strictEqual(assistant.aiAssisGetState().xiaoyaManagedRecoveryRequired, false);
  });

  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: { deviceToken: 'identity-rotation-token', deviceId: 'xyi_identity_old' },
      xiaoya_install_id: 'xyi_identity_new'
    });
    const registrationRequests = [];
    const Fetch = {
      fetch: (url, options) => {
        registrationRequests.push({ url, options });
        return Promise.resolve(makeResponse({ token: 'identity-rotated-token', device_id: 'xyi_identity_new' }));
      },
      fetchStream: () => makeStream([
        { type: 'header', status: 200, headers: {} },
        { type: 'data', data: 'data: {"choices":[{"delta":{"content":"身份已更新"}}]}\n\n' },
        { type: 'data', data: 'data: [DONE]\n\n' }
      ])
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '身份变化', []), true);
    await waitFor(() => registrationRequests.length === 1 && !assistant.aiAssisGetChatRun('chat-1').running);
    assert.strictEqual(registrationRequests[0].options.headers.Authorization, 'Bearer identity-rotation-token');
    assert.strictEqual(JSON.parse(registrationRequests[0].options.body).device_id, 'xyi_identity_new');
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceToken, 'identity-rotated-token');
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceId, 'xyi_identity_new');
  });

  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: { deviceToken: 'unrecoverable-token', deviceId: 'xyi_conflict', needsRegistration: true },
      xiaoya_install_id: 'xyi_conflict'
    });
    const Fetch = {
      fetch: () => Promise.resolve(makeResponse({ detail: 'device already registered; current device token required for rotation' }, 409)),
      fetchStream: () => { throw new Error('chat stream must not start after a registration conflict'); }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '恢复冲突', []), true);
    await waitFor(() => !assistant.aiAssisGetChatRun('chat-1').running);
    const state = assistant.aiAssisGetState();
    assert.strictEqual(state.xiaoyaManagedRecoveryRequired, true);
    assert.match(state.xiaoyaManagedRecoveryMessage, /服务端/);
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceToken, 'unrecoverable-token');
  });

  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_install_id: 'xyi_missing_token'
    });
    const Fetch = {
      fetch: () => Promise.resolve(makeResponse({ detail: 'device already registered; current device token required for rotation' }, 409)),
      fetchStream: () => { throw new Error('chat stream must not start after a registration conflict'); }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '本地令牌缺失', []), true);
    await waitFor(() => !assistant.aiAssisGetChatRun('chat-1').running);
    assert.strictEqual(assistant.aiAssisGetState().xiaoyaManagedRecoveryRequired, true);
    assert.match(assistant.aiAssisGetState().xiaoyaManagedRecoveryMessage, /服务端/);
    assert.strictEqual(dbase.store.xiaoya_device_session.recoveryRequired, true);
  });
}

async function testManagedRequiresStreamingBridge() {
  await withAssistant(async ({ assistant }) => {
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: { deviceToken: 'device-token' }
    });
    let fetchCalls = 0;
    const Fetch = {
      fetch: () => {
        fetchCalls++;
        return Promise.resolve(makeResponse({ detail: 'stream=true is required' }, 400));
      }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    assert.strictEqual(assistant.aiAssisSend('chat-1', '缺少流式桥', []), true);
    await waitFor(() => !assistant.aiAssisGetChatRun('chat-1').running);
    assert.strictEqual(fetchCalls, 0);
    const messages = assistant.aiAssisGetState().messageStore['chat-1'];
    assert.match(messages[messages.length - 1].content, /流式/);
    assert.strictEqual(assistant.aiAssisHasRunningTasks(), false);
  });
}

async function testManagedRecoveryCodeExchange() {
  await withAssistant(async ({ assistant }) => {
    const recoveryCode = 'xyr_' + 's'.repeat(24);
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: {
        deviceId: 'xyi_recovery_exchange',
        needsRegistration: true,
        recoveryRequired: true,
        recoveryMessage: '需要服务端恢复'
      },
      xiaoya_install_id: 'xyi_recovery_exchange'
    });
    const recoveryRequests = [];
    const Fetch = {
      fetch: (url, options) => {
        recoveryRequests.push({ url, options });
        return Promise.resolve(makeResponse({ token: 'recovery-exchanged-token', device_id: 'xyi_recovery_exchange', recovered: true }));
      }
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    const result = await assistant.aiAssisRecoverXiaoyaManagedService(recoveryCode);
    assert.deepStrictEqual(result, { ok: true, deviceId: 'xyi_recovery_exchange' });
    assert.strictEqual(recoveryRequests.length, 1);
    assert.strictEqual(JSON.parse(recoveryRequests[0].options.body).recovery_code, recoveryCode);
    assert.strictEqual(dbase.store.xiaoya_device_session.deviceToken, 'recovery-exchanged-token');
    assert.strictEqual(dbase.store.xiaoya_device_session.recoveryRequired, undefined);
    assert.strictEqual(assistant.aiAssisGetState().xiaoyaManagedRecoveryRequired, false);
    assert.strictEqual(JSON.stringify(dbase.store).includes(recoveryCode), false);
  });

  await withAssistant(async ({ assistant }) => {
    const recoveryCode = 'xyr_' + 'f'.repeat(24);
    const dbase = makeDbase({
      ai_assis_history: makeState('xiaoya'),
      xiaoya_device_session: {
        deviceId: 'xyi_recovery_failure',
        needsRegistration: true,
        recoveryRequired: true,
        recoveryMessage: '需要服务端恢复'
      },
      xiaoya_install_id: 'xyi_recovery_failure'
    });
    const Fetch = {
      fetch: () => Promise.resolve(makeResponse({ detail: 'device recovery code expired or already used' }, 410))
    };
    assistant.aiAssisInit(null, { Datas: dbase, Fetch });
    await assert.rejects(() => assistant.aiAssisRecoverXiaoyaManagedService(recoveryCode), error => error.status === 410);
    assert.strictEqual(assistant.aiAssisGetState().xiaoyaManagedRecoveryRequired, true);
    assert.strictEqual(JSON.stringify(dbase.store).includes(recoveryCode), false);
  });
}

function testAssistantUiContract() {
  const filePath = path.join(repoRoot, 'ui', 'src', 'pages', 'apps', 'assis.vue');
  const source = fs.readFileSync(filePath, 'utf8');
  const compiler = require(path.join(repoRoot, 'ui', 'node_modules', '@vue', 'compiler-sfc'));
  const parsed = compiler.parse(source, { filename: filePath });
  assert.deepStrictEqual(parsed.errors, []);
  const compiled = compiler.compileTemplate({
    id: 'xiaoya-assistant-contract',
    filename: filePath,
    source: parsed.descriptor.template.content
  });
  assert.deepStrictEqual(compiled.errors, []);

  assert.match(source, /selectedModel === this\.xiaoyaModel \? '小娅正在思考\.\.\.' : '正在整理知识点\.\.\.'/);
  assert.match(source, />小娅<\/text>/);
  assert.match(source, /detectXiaoyaVoiceBridgeAvailable\(this\.bridge\)/);
  const imageGuard = source.indexOf('self.selectedModel === self.xiaoyaModel && self.pendingImages.length > 0');
  const clearInput = source.indexOf("self.inputText = '';", imageGuard);
  assert.ok(imageGuard >= 0 && clearInput > imageGuard, 'Xiaoya image guard must run before clearing the input');
  assert.match(source, /小娅当前仅支持文字，请切换千问模型后发送图片/);
  assert.match(source, /xiaoyaManagedRecoveryRequired \? xiaoyaManagedRecoveryMessage/);
  assert.match(source, /v-if="xiaoyaSettingsMode === 'managed' && xiaoyaManagedRecoveryRequired"/);
  assert.match(source, /openKeyboard\('xiaoyaRecoveryCode'\)/);
  assert.match(source, />恢复设备<\/text>/);
  assert.match(source, /aiAssisRecoverXiaoyaManagedService\(recoveryCode\)/);
  assert.match(source, /self\.xiaoyaRecoveryCode = ''/);
  assert.doesNotMatch(source, /Dbase\.write\([^\n]*xiaoyaRecoveryCode/);
  assert.match(source, /self\.xiaoyaServiceBusy = false;[\s\S]*?\}\);[\s\n]*\},[\s\n]*toggleReasoningDisplay/);
}

(async () => {
  await testModelMigration();
  await testQwenRequestContract();
  await testManagedRegistrationAndStreaming();
  await testImageBlockAndErrorConvergence();
  await testStopPropagatesCancel();
  await testManagedCredentialRecovery();
  await testManagedRequiresStreamingBridge();
  await testManagedRecoveryCodeExchange();
  testAssistantUiContract();
  process.stdout.write('Xiaoya assistant integration tests passed\n');
})().catch(error => {
  process.stderr.write((error && error.stack ? error.stack : String(error)) + '\n');
  process.exit(1);
});
