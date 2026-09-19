/**
 * autotest.js — 设备自检驱动（“触摸模拟器”）
 *
 * 背景：rka（A6/A7/Y09，uclibc）机器上
 *   - 没有 /dev/uinput，/dev/input/eventX 只能读不能写注入；
 *   - 音乐/视频的播放入口都挂在 UI 事件上（`@click` → 页面方法 → 原生播放器），
 *     而 `music_command` 这类事件是**进程内** $falcon 事件，shell 侧无法投递。
 * 结果就是：native 链路可以从 shell 直接验，但「UI → bridge → native」这一跳
 * 以前只能靠人手点屏幕。
 *
 * 这个模块提供一个**默认关闭**的自动驱动：把「点一下」变成「按配置调用同一个方法」，
 * 从而让整条链路可以无人值守地跑起来并留证据。
 *
 * 生效条件（三条同时满足，缺一不可）：
 *   1. Dbase 里有 `debug_autotest`，且 `enable === true`；
 *   2. `page` 为空或与本页传入的 pageKey 相同；
 *   3. 本页在 mounted 时调用了 installAutoTest(this, '<pageKey>')。
 * 生产环境不写这个 key → 本模块零副作用（只做一次 Dbase read）。
 *
 * 配置示例（写入 /userdisk/loli/datas/debug_autotest.db，内容是纯 JSON）：
 *   {
 *     "enable": true,
 *     "page": "video",
 *     "steps": [
 *       { "at": 1500, "diag": true },                       // 打印 canvas/ImageData 诊断
 *       { "at": 2500, "probeColor": "red" },                // 纯色判别 RGBA/BGRA
 *       { "at": 4000, "call": "playAllCurrentView" },       // 等价于点了“播放全部”
 *       { "at": 6000, "call": "onRelatedClick", "args": [] }
 *     ]
 *   }
 * 判别规则：probeColor=red 时截图若显示**蓝**，说明引擎的 ImageData 是 BGRA 序。
 *
 * 所有动作/异常都走 console.warn，框架会把 console 落进 syslog，shell 可取证。
 */

/**
 * 这个框架里 `require('bridge')` 只在**页面模块**的编译作用域里存在，
 * 被 import 进来的普通模块拿不到（实测：ReferenceError: 'require' is not defined），
 * 所以必须由页面把 bridge 对象显式传进来（或退而求其次找 globalThis.bridge）。
 */
var bridgeModule = null;

function resolveBridge(M) {
  if (M) { bridgeModule = M; return M; }
  if (bridgeModule) return bridgeModule;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.bridge) { bridgeModule = globalThis.bridge; return bridgeModule; }
  } catch (e) {}
  try {
    if (typeof bridge !== 'undefined' && bridge) { bridgeModule = bridge; return bridgeModule; }
  } catch (e) {}
  return null;
}

function getDb() {
  var M = resolveBridge(null);
  if (!M) return null;
  var A = M.default ? M.default : M;
  return A.Datas || A.Dbase || (A.default && (A.default.Datas || A.default.Dbase)) || null;
}

function readConfig(pageKey, M) {
  var diag = { page: pageKey, hasBridge: false, hasDb: false, rawType: 'none', err: '' };
  try {
    var B = resolveBridge(M);
    if (!B) return { cfg: null, diag: diag };
    diag.hasBridge = true;
    var A = B.default ? B.default : B;
    var db = A.Datas || A.Dbase || (A.default && (A.default.Datas || A.default.Dbase)) || null;
    if (!db || typeof db.read !== 'function') return { cfg: null, diag: diag };
    diag.hasDb = true;
    var cfg = db.read('debug_autotest');
    diag.rawType = typeof cfg;
    if (cfg === undefined || cfg === null) return { cfg: null, diag: diag };
    if (typeof cfg === 'string') {
      diag.rawLen = cfg.length;
      try { cfg = JSON.parse(cfg); } catch (e) { diag.err += 'parse:' + e + ';'; return { cfg: null, diag: diag }; }
    }
    diag.enable = cfg && cfg.enable;
    diag.cfgPage = cfg && cfg.page;
    if (!cfg || cfg.enable !== true) return { cfg: null, diag: diag };
    if (cfg.page && pageKey && String(cfg.page) !== String(pageKey)) return { cfg: null, diag: diag };
    return { cfg: cfg, diag: diag };
  } catch (e) {
    diag.err += 'outer:' + e + ';';
    return { cfg: null, diag: diag };
  }
}

/**
 * 日志：console.error 会被框架写进 syslog（不受 native loglevel 影响），
 * Dbase.appendLog 额外落一份到 /userdisk/loli/logs/autotest/，两条路都试一试。
 */
function log() {
  var parts = [];
  for (var i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
  var line = '[autotest] ' + parts.join(' ');
  try { console.error(line); } catch (e) {}
  try {
    var db = getDb();
    if (db && typeof db.appendLog === 'function') db.appendLog('autotest', line);
  } catch (e) {}
}

function resolveCanvas(vm, refName) {
  var refs = vm && vm.$refs;
  if (!refs) return null;
  return refs[refName || 'videoCanvas'] || null;
}

function get2dContext(canvas, vm) {
  // 页面自己创建过的 context 才是框架认的那一个。
  // 注意：`createCanvasContext` 是**全局**（任何模块都能看到），而 `require`/`bridge`
  // 只在页面作用域里存在 —— 别把两者混为一谈。
  if (vm && vm.canvasContext) return vm.canvasContext;
  try {
    if (typeof createCanvasContext === 'function' && canvas) return createCanvasContext(canvas);
  } catch (e) {}
  if (canvas && typeof canvas.getContext === 'function') {
    try { return canvas.getContext('2d'); } catch (e) {}
  }
  return null;
}

var PROBE_RGB = {
  red: [255, 0, 0],
  green: [0, 255, 0],
  blue: [0, 0, 255],
  white: [255, 255, 255]
};

/**
 * Canvas / ImageData 诊断：这是区分「native 没注册缓冲」和「注册了但颜色/通道错」
 * 的唯一信息源（设备上的引擎是闭源的，静态查不出来）。
 */
function canvasDiagnostics(vm, refName) {
  var canvas = resolveCanvas(vm, refName);
  if (!canvas) { log('diag: 找不到 canvas ref=' + (refName || 'videoCanvas')); return null; }
  var ctx = get2dContext(canvas, vm);
  var w = Number(canvas.width) || 0;
  var h = Number(canvas.height) || 0;
  var out = {
    refW: w, refH: h, hasCanvas: true, ctx: !!ctx,
    screen: (Number(vm && vm.screenWidth) || 0) + 'x' + (Number(vm && vm.screenHeight) || 0),
    canvasProp: (Number(vm && vm.canvasWidth) || 0) + 'x' + (Number(vm && vm.canvasHeight) || 0),
    videoProp: (Number(vm && vm.videoWidth) || 0) + 'x' + (Number(vm && vm.videoHeight) || 0),
    canvasPlayer: vm ? !!vm.useCanvasPlayer : null,
    canvasKey: Number(vm && vm.canvasKey) || 0,
    vmCtx: !!(vm && vm.canvasContext),
    vmImageData: !!(vm && vm.imageData && vm.imageData.data),
    vmImageDataLen: (vm && vm.imageData && vm.imageData.data) ? vm.imageData.data.length : 0,
    styleBox: (vm && vm.canvasStyle) ? JSON.stringify(vm.canvasStyle) : 'n/a',
    imageData: false
  };
  if (!ctx) { log('diag: getContext(2d) 失败'); return out; }
  try {
    if (w > 0 && h > 0) {
      var imageData = ctx.getImageData(0, 0, w, h);
      out.imageData = !!imageData;
      var buf = imageData && imageData.buffer;
      var data = imageData && imageData.data;
      out.selfBuffer = typeof buf;
      out.dataBuffer = !!(data && data.buffer);
      out.dataLength = data ? data.length : 0;
      out.bufByteLength = buf && typeof buf.byteLength === 'number' ? buf.byteLength : 0;
      out.expectBytes = w * h * 4;
    }
  } catch (e) {
    out.error = String(e);
  }
  log('diag ' + JSON.stringify(out));
  return out;
}

/**
 * 纯色判别：把一块缓冲刷成纯色再 putImageData。
 * mode=imageData（默认）测的是 ImageData 的字节序；
 * mode=fill 用 ctx.fillStyle+fillRect 作对照（矢量填充，与 ImageData 无关）。
 */
function probeColor(vm, cfg, colorName, step) {
  step = step || {};
  var refName = step.canvasRef || cfg.canvasRef || 'videoCanvas';
  var mode = String(step.probeMode || cfg.probeMode || 'imageData');
  var rgb = PROBE_RGB[String(colorName || 'red').toLowerCase()] || PROBE_RGB.red;
  // 先把页面布局跑一遍（独立页的 canvasWidth/Height 是在 getScreenSize→calculateLayout
  // 里派生的；不跑这一步 canvas 的宽高还是 data() 里的旧默认值）
  try { if (typeof vm.getScreenSize === 'function') vm.getScreenSize(); } catch (e) {}
  canvasDiagnostics(vm, refName);
  var canvas = resolveCanvas(vm, refName);
  var ctx = get2dContext(canvas, vm);
  if (!ctx) { log('probe: 无 2d context，放弃'); return false; }
  var w = Math.max(1, Math.round(Number(vm && vm.canvasWidth) || Number(canvas.width) || 1));
  var h = Math.max(1, Math.round(Number(vm && vm.canvasHeight) || Number(canvas.height) || 1));
  // canvas 元素自己也要有真实尺寸，否则 putImageData 无处可落
  try { canvas.width = w; canvas.height = h; } catch (e) {}

  if (mode === 'pattern') {
    // 量比例专用：整块红底 + 左上角 20x20 绿块 + 右上角 20x20 蓝块。
    // 截图里量绿/蓝块的实际像素尺寸，就能算出「缓冲→屏幕」在 x/y 上各自的缩放比，
    // 非等比即说明合成器把画面压扁了。
    try {
      ctx.fillStyle = 'rgb(255,0,0)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgb(0,255,0)'; ctx.fillRect(0, 0, 20, 20);
      ctx.fillStyle = 'rgb(0,0,255)'; ctx.fillRect(w - 20, 0, 20, 20);
      log('probe(pattern) 缓冲=' + w + 'x' + h + ' 绿块(0,0,20,20) 蓝块(' + (w - 20) + ',0,20,20)');
      return true;
    } catch (e) { log('probe(pattern) 失败: ' + e); return false; }
  }

  if (mode === 'fill') {
    try {
      ctx.fillStyle = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
      ctx.fillRect(0, 0, w, h);
      log('probe(fill) ' + colorName + ' ' + w + 'x' + h + ' → 期望屏幕为 ' + colorName);
      return true;
    } catch (e) { log('probe(fill) 失败: ' + e); return false; }
  }

  try {
    // 优先用页面自己那块 ImageData（= 传给 native setRenderBuffer 的同一块，
    // 也是播放时 canvasTimer 里 putImageData 的同一个对象）
    var imageData = null;
    if (vm && vm.imageData && vm.imageData.data && vm.imageData.data.length === w * h * 4) {
      imageData = vm.imageData;
    }
    if (!imageData) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      imageData = ctx.getImageData(0, 0, w, h);
    }
    var d = imageData && imageData.data;
    if (!d) { log('probe: getImageData 无 data'); return false; }
    for (var i = 0; i + 3 < d.length; i += 4) {
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
    log('probe(imageData) ' + colorName + ' ' + w + 'x' + h + ' bytes=' + d.length +
        ' 复用页面imageData=' + (imageData === (vm && vm.imageData) ? 1 : 0) +
        ' → 若屏幕是' + colorName + '则 RGBA 正确，若是别的通道则引擎为 BGRA');
    return true;
  } catch (e) {
    log('probe(imageData) 失败: ' + e);
    return false;
  }
}

/**
 * 读 canvas 组件**实际布局**出来的矩形（框架的 $dom.getComponentRect）。
 * 这是唯一能解释「缓冲尺寸 ≠ 屏幕显示尺寸」的信息源：两侧不一致时合成器
 * 会再缩放一次，横竖缩放比不同就把画面压扁。
 */
function diagRect(vm, refName) {
  var el = resolveCanvas(vm, refName);
  var dom = vm && vm.$page && vm.$page.$dom;
  if (!el) { log('rect: 找不到 ref=' + refName); return; }
  if (!dom || typeof dom.getComponentRect !== 'function') { log('rect: 没有 $page.$dom.getComponentRect'); return; }
  var finish = function (res) {
    var size = res && (res.size || res);
    var w = Math.round(Number(size && size.width));
    var h = Math.round(Number(size && size.height));
    var x = Math.round(Number(size && (size.left !== undefined ? size.left : size.x)));
    var y = Math.round(Number(size && (size.top !== undefined ? size.top : size.y)));
    log('rect ' + JSON.stringify({ x: x, y: y, w: w, h: h, layoutBox: vm.canvasWidth + 'x' + vm.canvasHeight, videoBox: vm.videoWidth + 'x' + vm.videoHeight, screen: vm.screenWidth + 'x' + vm.screenHeight }));
  };
  try {
    var r = dom.getComponentRect(el);
    if (r && typeof r.then === 'function') { r.then(finish).catch(function (e) { log('rect promise 失败: ' + e); }); }
    else finish(r);
  } catch (e) { log('rect 调用失败: ' + e); }
}

/**
 * “点一下”：优先真的派发一个 click 事件（最接近真实触摸），
 * 失败再退化为直接调用页面方法。
 */
function tapRef(vm, refName) {
  var el = resolveCanvas(vm, refName) || (vm && vm.$refs && vm.$refs[refName]);
  if (!el) { log('tap: 找不到 ref=' + refName); return false; }
  var target = el.$el || el;
  try {
    if (target && typeof target.dispatchEvent === 'function' && typeof Event === 'function') {
      target.dispatchEvent(new Event('click'));
      log('tap(ref) 已派发 click: ' + refName);
      return true;
    }
  } catch (e) {}
  try {
    if (el && typeof el.$emit === 'function') { el.$emit('click'); log('tap(ref) $emit click: ' + refName); return true; }
  } catch (e) {}
  log('tap: ref=' + refName + ' 无法派发事件（该框架元素不支持合成事件）');
  return false;
}

function runStep(vm, cfg, step, index) {
  try {
    if (step.diag) { canvasDiagnostics(vm, cfg.canvasRef); return; }
    if (step.diagRect) { diagRect(vm, step.canvasRef || cfg.canvasRef); return; }
    if (step.probeColor) { probeColor(vm, cfg, step.probeColor, step); return; }
    if (step.tap) { tapRef(vm, step.tap); return; }
    if (step.call) {
      var fn = vm && vm[step.call];
      if (typeof fn !== 'function') { log('step#' + index + ' 方法不存在: ' + step.call); return; }
      var args = step.args || [];
      var ret = fn.apply(vm, args);
      log('step#' + index + ' 调用 ' + step.call + '(' + args.length + ' args) → ' + (ret === undefined ? 'undefined' : String(ret)));
      return;
    }
    if (step.setData && typeof step.setData === 'object') {
      // 直接改页面 data（例如把输入框内容塞进去），再执行后续 step
      for (var k in step.setData) { if (Object.prototype.hasOwnProperty.call(step.setData, k)) vm[k] = step.setData[k]; }
      log('step#' + index + ' setData ' + Object.keys(step.setData).join(','));
      return;
    }
    log('step#' + index + ' 未知步骤: ' + JSON.stringify(step));
  } catch (e) {
    log('step#' + index + ' 异常: ' + e);
  }
}

/**
 * 在页面 mounted 中调用。返回是否启用了自动驱动。
 */
/**
 * 在页面 mounted 中调用。返回是否启用了自动驱动。
 * @param {object} vm      页面实例
 * @param {string} pageKey 'video' / 'music'
 * @param {object} [bridgeObj] 页面作用域里的 bridge 模块（页面必须传，见文件头说明）
 */
export function installAutoTest(vm, pageKey, bridgeObj) {
  var res = readConfig(pageKey, bridgeObj);
  var d = res.diag;
  // 这行是无条件诊断：只有调用过 installAutoTest 的页面（video/music）才会打，
  // 用来区分「配置没读到」和「配置读到了但步骤没跑」。
  log('probe ' + JSON.stringify(d));
  var cfg = res.cfg;
  if (!cfg) return false;
  var steps = cfg.steps || [];
  if (!steps.length) { log('已启用但没有 steps（page=' + pageKey + '）'); return false; }
  log('已启用 page=' + pageKey + ' steps=' + steps.length);
  for (var i = 0; i < steps.length; i++) {
    (function (step, idx) {
      var at = Math.max(0, Number(step.at) || 0);
      setTimeout(function () { runStep(vm, cfg, step, idx); }, at);
    })(steps[i], i);
  }
  return true;
}

export function autoTestEnabled(pageKey, bridgeObj) {
  return !!readConfig(pageKey, bridgeObj).cfg;
}

export default { installAutoTest, autoTestEnabled };
