const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const compiler = require('@vue/compiler-sfc');

function harness(file, isCvi, isRkA = false) {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages', file), 'utf8');
  const parsed = compiler.parse(source);
  assert.deepEqual(parsed.errors, []);
  const jobs = new Map(); let id = 0;
  const context = {
    module: { exports: {} }, isCvi, isRkA, clib: 'glibc', DESIGN_W: 640, DESIGN_H_REF: 260,
    playlistMixin: {}, VideoPlayer: {}, BILI_API_URL: 'https://example.invalid', require: () => '', console, Date,
    setTimeout: (fn, delay) => (jobs.set(++id, { fn, delay, interval: false }), id),
    setInterval: (fn, delay) => (jobs.set(++id, { fn, delay, interval: true }), id),
    clearTimeout: key => jobs.delete(key), clearInterval: key => jobs.delete(key)
  };
  // 先加载真实 platform 模块（import 剥离后 export function 转普通赋值），
  // 使页面里对 resolveCanvasPlayerPref 等共享判断的调用在测试中走生产实现。
  const platform = {};
  context.module = { exports: platform };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../src/res/platform.js'), 'utf8')
      .replace(/^import .*;\s*$/mg, '')
      .replace(/^export function (\w+)/mg, 'module.exports.$1 = function $1'),
    context
  );
  Object.assign(context, platform);
  vm.runInNewContext(parsed.descriptor.script.content.replace(/^import .*;\s*$/mg, '').replace('export default', 'module.exports ='), context);
  const component = context.module.exports;
  function instance(props = {}) {
    const x = { $refs: {}, $emit() {}, $nextTick: fn => fn() };
    for (const [key, prop] of Object.entries(component.props || {})) x[key] = prop.default;
    Object.assign(x, props);
    Object.assign(x, component.data.call(x), props);
    for (const [key, fn] of Object.entries(component.methods || {})) x[key] = fn.bind(x);
    for (const [key, fn] of Object.entries(component.computed || {})) Object.defineProperty(x, key, { get: fn.bind(x), configurable: true });
    return x;
  }
  return { source, component, instance, jobs, platform, tick(delay) {
    for (const [key, job] of [...jobs]) if (job.delay === delay && jobs.has(key)) {
      if (!job.interval) jobs.delete(key);
      job.fn();
    }
  } };
}

for (const [isCvi, isRkA] of [[false, false], [true, false], [false, true]]) {
  // cvi/rka 使用 logical 坐标和 ffmpeg 默认播放器；当前只有 rka native 接入 Canvas。
  const logicalFamily = isCvi || isRkA;
  const canvasEnabled = isRkA;
  const canvasMechanics = isCvi || isRkA;
  const h = harness('tools/video.vue', isCvi, isRkA);
  const host = harness('apps/bilis.vue', isCvi, isRkA);
  assert.match(host.source, /:embedded-session="embeddedVideo"/);
  assert.match(host.source, /@player-state="onEmbeddedVideoState"/);
  const session = { path: 'https://example.invalid/video.mp4', title: 'sample', generation: 4, context: { bvid: 'test', pages: [{cid: 1}, {cid: 2}], currentPageIndex: 0 } };
  const p = h.instance({ embeddedSession: session });
  // 该段测试强制打开开关，只覆盖通用 Canvas 绘制机制；平台默认值单独断言如下。
  p.loadAdaptationSetting = () => { p.useCanvasPlayer = true; };
  p.validateLocalVideoAndStart = () => {};
  p.recordDanmakuState = () => {};
  h.component.mounted.call(p);
  assert.equal(p.embeddedMode, true);
  assert.equal(p.useCanvasPlayer, true);
  assert.equal(p.videoPath, session.path);
  assert.equal(p.videoPages.length, 2);
  const b = host.instance({ embeddedVideo: session, $refs: { videoPlayer: p } });
  p.$emit = (name, state) => { if (name === 'player-state') b.onEmbeddedVideoState(state); };
  p.refreshRenderGeometry = () => {};
  p.recordVideoPipeline = () => {};
  let position = 5000, frames = 1;
  p.player = { getInfo: () => ({position, duration: 100000}), getFrameCounter: () => frames, pause() {}, resume() {}, seek() {} };
  p.isPlaying = true;
  p.startUpdateTimer();
  h.tick(500);
  assert.equal(b.bCtrlState.currentDisplayTime, 5000);
  position = 6000; h.tick(500);
  assert.equal(b.bCtrlState.currentDisplayTime, 6000);
  b.biliTogglePlay();
  assert.equal(b.bCtrlState.isPlaying, false);
  let seekTarget = -1;
  p.player.seek = target => { seekTarget = target; return true; };
  p.performSeek(30000, {resumeAfterSeek: false});
  h.tick(80); h.tick(200);
  assert.equal(seekTarget, 30000);
  assert.equal(b.bCtrlState.currentDisplayTime, 30000);
  assert.equal(b.bCtrlState.isPlaying, false);
  p.applyEmbeddedRenderRect = () => p.emitPlayerState('paused');
  b.biliToggleFullscreen();
  assert.equal(p.isFullscreen, true);
  b.biliToggleFullscreen();
  assert.equal(p.isFullscreen, false);
  b.onEmbeddedVideoState({generation: 3, fullscreen: true});
  assert.equal(b.biliFullscreen, false);
  position = 99000;
  for (let i = 0; i < 6; i++) h.tick(500);
  assert.equal(p.videoEnded, false, 'paused near end must not signal EOS');
  p.hasReceivedFrame = false; p.loading = true; position = 0; frames = 0;
  h.tick(500);
  assert.equal(p.hasReceivedFrame, false, 'duration alone is not a frame');
  let renders = 0;
  p.canvasContext = { putImageData: () => renders++ }; p.imageData = {};
  let reactiveFrameWrites = 0;
  Object.defineProperty(p, 'lastFrameCount', { configurable: true, get: () => -1, set: () => reactiveFrameWrites++ });
  p.startCanvasTimer(); frames = 2; h.tick(33); frames = 3; h.tick(33);
  h.tick(33); // The same decoded frame must not be submitted again.
  assert.equal(renders, canvasMechanics ? 2 : 0);
  assert.equal(reactiveFrameWrites, 0, 'frame bookkeeping must not trigger reactive updates');
  p.cleanup();
  assert.equal(h.jobs.size, 0, 'all player timers released');

  const late = h.instance();
  let launches = 0;
  late.preparePlaybackPath = () => {};
  late.getScreenSize = () => {};
  late.initVideoPlayer = () => launches++;
  late.startSelectedVideoPlayer(); late.cleanup(); h.tick(300);
  assert.equal(launches, 0, 'closing during startup cancels play');

  b.videoPlayer = { play() {}, setRenderRect() {} };
  b.shell = { getScreenSize: () => ({width: 640, height: 260}) };
  b.Dbase = { read: () => ({useCanvasPlayer: true}) };
  assert.equal(b.embedSupportedOnDevice(), false, 'legacy Canvas preference must not enable CVI embedding');
  b.Dbase = { read: () => ({experimentalCanvasPlayer: true}) };
  assert.equal(b.embedSupportedOnDevice(), canvasEnabled);
  b.shell = { getScreenSize: () => ({width: 254, height: 800}) };
  b.updateCardLayout();
  assert.equal(b.screenWidth, 640);
  assert.equal(b.screenHeight, 203.2);
  assert.equal(b.embeddedVideoRect.width, 360);
  assert.equal(b.videoDurationMs({duration: '01:35'}, null), 95000);
  assert.equal(b.videoDurationMs({duration: 3601}, null), 3601000);
  assert.equal(b.videoDurationMs({duration: 100}, {pages: [{duration: 45}], currentPageIndex: 0}), 45000);
  // cvi 默认 fb0 独立播放器（跳 tools_fmpeg），rka 默认 canvas（留在本页）
  if (isCvi) {
    const routes = [];
    let finished = false;
    const full = h.instance({$page: {loadOptions: {path: 'v|||a', title: 'test', autoNext: 'seq'}, finish() {finished = true;}}, $falcon: {navTo: (page, opts) => routes.push({page, opts})}});
    full.loadAdaptationSetting = () => {};
    h.component.mounted.call(full);
    assert.equal(routes[0].page, 'tools_fmpeg');
    assert.equal(routes[0].opts.path, 'v|||a');
    assert.equal(routes[0].opts.autoNext, 'seq');
    assert.equal(finished, true);
  }
  if (isRkA) {
    const routes = [];
    const full = h.instance({$page: {loadOptions: {path: 'v|||a', title: 'test'}, finish() {}}, $falcon: {navTo: (page, opts) => routes.push({page, opts})}});
    full.loadAdaptationSetting = () => {};
    full.loadPlayerContext = () => {};
    full.applyRuntimePlayerOptions = () => {};
    full.validateLocalVideoAndStart = () => {};
    h.component.mounted.call(full);
    assert.equal(full.useCanvasPlayer, true, 'rka 默认启用 canvas');
    assert.equal(routes.length, 0, 'rka 默认 canvas 时不应跳 tools_fmpeg');
  }
  if (logicalFamily) {
    const fbHarness = harness('tools/fmpeg.vue', isCvi, isRkA);
    const fb = fbHarness.instance();
    assert.equal(fb.useCanvasPlayer, false);
    assert.doesNotMatch(fbHarness.source, /videoCanvas|setRenderBuffer|putImageData/, 'dedicated fb0 page must not carry dead canvas code');
    // Canvas 开关解析：rka 默认开；cvi/rk 暂时关闭（native 尚无 Canvas API）
    const pref = h.platform.resolveCanvasPlayerPref;
    assert.equal(pref(null), isRkA, 'rka 默认 canvas；cvi/rk 默认关');
    assert.equal(pref({}), isRkA);
    assert.equal(pref({experimentalCanvasPlayer: true}), canvasEnabled);
    assert.equal(pref({experimentalCanvasPlayer: false}), isRkA, 'rka 不受该键影响（用 rkaCanvasPlayer 关）；cvi 显式 false 为关');
    assert.equal(pref({rkaCanvasPlayer: false}), false, 'rka 可用 rkaCanvasPlayer=false 显式关闭');
    assert.equal(pref({useCanvasPlayer: true}), isRkA, 'legacy 字段无效（rka 只是默认值本来为真）');
    // 内嵌开关与 canvas 默认值解耦：仍是显式实验开关
    const embedPref = h.platform.resolveEmbedPlayerPref;
    assert.equal(embedPref({experimentalCanvasPlayer: true}), canvasEnabled);
    assert.equal(embedPref({}), false, '内嵌不跟随 rka 的 canvas 默认值');
    const canvas = h.instance({inlineRect: {width: 360, height: 203}, videoWidth: 640, videoHeight: 203});
    assert.equal(canvas.canvasWidth, 360);
    assert.equal(canvas.canvasHeight, 203);
    assert.equal(canvas.canvasStyle.width, '360px');
    assert.equal(canvas.canvasStyle.left, '140px');
    const dash = h.instance({videoPath: 'https://example.invalid/v|||https://example.invalid/a'});
    dash.buildLocalProxyPath = path => path;
    dash.preparePlaybackPath();
    assert.equal(dash.videoPath, 'https://example.invalid/v');
    assert.equal(dash.audioTrackUrl, 'https://example.invalid/a');
    dash.videoPath = 'https://example.invalid/next'; dash.preparePlaybackPath();
    assert.equal(dash.audioTrackUrl, '');
  }
  console.log(`${isCvi ? 'CVI' : (isRkA ? 'RKA' : 'RK')}: session, progress, pause, fullscreen, stale events, EOS, first frame, canvas and cleanup passed`);
}
