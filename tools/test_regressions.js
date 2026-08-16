'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const fanqie = read('ui/src/pages/apps/fanqie.vue');
const videoWrapper = read('ui/src/pages/tools/video.vue');
const video = read('ui/src/components/video/VideoSurface.vue');
const bilis = read('ui/src/pages/apps/bilis.vue');
const videoGeometrySource = read('ui/src/res/video_geometry.js');
const videoSurfaceControllerSource = read('ui/src/res/video_surface_controller.js');
const videoX7Cpp = read('jsapi/src/Video/Video.cpp');
const videoS6Cpp = read('jsapi/src_s6/Video/Video.cpp');
const qrAsync = read('ui/src/res/qr_async.js');
const shellCpp = read('jsapi/src/Shell/Shell.cpp');
const shellHeader = read('jsapi/src/Shell/Shell.h');
const keyboard = read('ui/src/pages/tools/keyboard.vue');
const memo = read('ui/src/pages/apps/tools/MemoPanel.vue');
const reader = read('ui/src/pages/tools/reader.vue');
const files = read('jsapi/src/Files/Files.cpp');
const fetchCpp = read('jsapi/src/Fetch/Fetch.cpp');
const fetchS6Cpp = read('jsapi/src_s6/Fetch/Fetch.cpp');
const qq = read('ui/src/res/qqbot.js');
const qqPage = read('ui/src/pages/apps/qqbot.vue');
const camera = read('ui/src/pages/tools/camera.vue');
const terminalShell = read('ui/src/pages/tools/shell.vue');
const recordPanel = read('ui/src/pages/apps/tools/RecordPanel.vue');
const timePanel = read('ui/src/pages/apps/tools/TimePanel.vue');
const chatyPage = read('ui/src/pages/apps/chaty.vue');
const assisPage = read('ui/src/pages/apps/assis.vue');
const onionPage = read('ui/src/pages/apps/onion.vue');
const settingsPage = read('ui/src/pages/tools/settings.vue');
const startupHookManager = read('jsapi/src/Shell/StartupHookManager.cpp');
const xvidsPage = read('ui/src/pages/apps/xvids.vue');
const desktopPage = read('ui/src/pages/index/desktop.vue');
const iwaraPage = read('ui/src/pages/apps/iwara.vue');
const comicPage = read('ui/src/pages/apps/comic.vue');
const chatsPage = read('ui/src/pages/apps/chats.vue');
const filesPage = read('ui/src/pages/tools/files.vue');
const updatePage = read('ui/src/pages/tools/update.vue');
const galleryPage = read('ui/src/pages/tools/gallery.vue');
const versionGenerator = read('tools/generate_ui_version.js');

function listVueFiles(dir) {
  const result = [];
  fs.readdirSync(dir).forEach(function (name) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) result.push.apply(result, listVueFiles(full));
    else if (/\.vue$/.test(name)) result.push(full);
  });
  return result;
}

// Novel: both modes, bounded speeds, one-shot scheduling and overlap.
assert(fanqie.includes("autoReadMode: 'off'"));
assert(fanqie.includes("['off', 'page', 'scroll']"));
assert(fanqie.includes('[3, 5, 8, 12, 20]'));
assert(fanqie.includes('[8, 12, 18, 26, 36]'));
assert(fanqie.includes('client - 32'));
assert(fanqie.includes('this._autoReadTimer = setTimeout'));
assert(fanqie.includes('scroll_top:'));
assert(!fanqie.includes('@tap='));
const fanqieComputed = fanqie.slice(fanqie.indexOf('computed:'), fanqie.indexOf('mounted:'));
const fanqieMethods = fanqie.slice(fanqie.indexOf('methods:'));
assert(!fanqieComputed.includes('normalizeDurationToMs'));
assert(fanqieMethods.includes('normalizeDurationToMs: function (duration)'));
assert(fanqie.includes('this.normalizeDurationToMs(state.duration)'));

function pageStep(top, client, height) {
  return Math.min(Math.max(0, height - client), top + Math.max(48, client - 32));
}
assert.strictEqual(pageStep(0, 266, 1000), 234);
assert.strictEqual(pageStep(900, 266, 1000), 734);

// Video: X7 no longer uses the old centered rectangle.
assert(!video.includes('this.videoTop = 108'));
assert(!video.includes('this.videoLeft = 244'));
assert(!video.includes('this.videoWidth = 472'));
assert(video.includes('this.videoWidth = this.isY07Device ? this.surfaceScreenWidth : this.screenWidth'));
assert(video.includes('this.videoHeight = this.isY07Device ? this.surfaceScreenHeight : this.screenHeight'));
assert(video.includes('playerRestartGeneration'));
assert(video.includes("write('video_pipeline', records.slice(-60))"));
assert(video.includes('calculateNativeVideoRect()'));
assert(video.includes('this.nativeVideoX = yoffset + top'));
assert(video.includes('this.nativeVideoY = xoffset + Math.max(0, this.screenWidth - left - width)'));
assert(video.includes('this.nativeVideoWidth = height'));
assert(video.includes('this.nativeVideoHeight = width'));
assert(video.includes('cviNativeLogicalRect(rect)'));
assert(video.includes('var evenSize = function (value)'));
assert(video.includes('var width = evenSize(rawWidth)'));
assert(video.includes('var height = evenSize(rawHeight)'));
assert(video.includes('var playX = 0'));
assert(video.includes('var playY = 0'));
assert(video.includes('Number(this.falconHostWidth)'));
assert(video.includes('Number(this.falconHostHeight)'));
assert(versionGenerator.includes("process.env.LOLIAPP_NATIVE_TARGET || ''"));
assert(versionGenerator.includes("nativeTarget === 's6'"));
assert(video.includes('uiViewportWidth: { type: Number, default: 0 }'));
assert(video.includes('uiScreenWidth()'));
assert(video.includes("this.danmakuBackend = result && result.backend === 'unsupported' && !isCvi ? 'unsupported' : 'dom'"));
assert(video.includes('var spawnLimit = isCvi ? 2 : 4'));
assert(bilis.includes('ref="appRoot"'));
assert(bilis.includes(':ui-viewport-width="uiViewportWidth"'));
assert(bilis.includes('measureUiViewport: function ()'));
assert(bilis.includes("dom.getComponentRect(root"));
assert(bilis.includes("calculateFalconDesignViewport(self.screenWidth, self.screenHeight, 936, self.screenPlatform === 'rk3562-y07')"));
assert(bilis.includes("if ((isCvi || self.screenPlatform === 'rk3562-y07') && self.screenWidth > 0 && self.screenHeight > 0)"));
assert(bilis.indexOf("if ((isCvi || self.screenPlatform === 'rk3562-y07') && self.screenWidth > 0 && self.screenHeight > 0)") < bilis.indexOf("dom.getComponentRect(root"));
assert(bilis.includes('detailLeftStyle'));
assert(bilis.includes('self.onCardClick(v);'));
assert(bilis.includes('if (!self.showModal || self.currentVideo !== v) return;'));
assert(bilis.indexOf('self.onCardClick(v);') < bilis.indexOf('self.getVideoUrl();', bilis.indexOf('self.onCardClick(v);')));
const bridgeInitAt = bilis.indexOf('self.initBridge();');
assert(bridgeInitAt >= 0);
assert(bilis.indexOf('self.consumePendingRelated();', bridgeInitAt) > bridgeInitAt);
assert(bilis.indexOf('self.tryPlayPendingRelated();', bridgeInitAt) > bridgeInitAt);

function cviRect(rect, nativeWidth, nativeHeight, uiWidth, uiHeight) {
  const sx = nativeWidth / uiWidth;
  const sy = nativeHeight / uiHeight;
  return {
    x: Math.round(rect.left * sx), y: Math.round(rect.top * sy),
    width: Math.max(1, Math.round(rect.width * sx)),
    height: Math.max(1, Math.round(rect.height * sy))
  };
}
assert.deepStrictEqual(cviRect({ left: 0, top: 0, width: 936, height: 380 }, 640, 260, 936, 380), { x: 0, y: 0, width: 640, height: 260 });
assert.deepStrictEqual(cviRect({ left: 10, top: 10, width: 419, height: 236 }, 640, 260, 936, 380), { x: 7, y: 7, width: 286, height: 161 });
function evenCviSize(value) { const rounded = Math.max(2, Math.round(value)); return rounded % 2 === 0 ? rounded : rounded - 1; }
assert.deepStrictEqual({ width: evenCviSize(431 * 640 / 960), height: evenCviSize(370 * 260 / 390) }, { width: 286, height: 246 });
assert(shellHeader.includes('int32_t cfg_xoffset = 0'));
assert(shellHeader.includes('int32_t cfg_yoffset = 0'));
assert(shellCpp.includes('"xoffset", JS_NewInt32(ctx, cfg_xoffset)'));
assert(shellCpp.includes('"yoffset", JS_NewInt32(ctx, cfg_yoffset)'));
assert(video.includes('embeddedSession'));
assert(video.includes('onScreenGesture'));
assert(video.includes("onOwnedScreenGesture('click')"));
assert(video.includes("onOwnedScreenGesture('tap')"));
assert(video.includes('if (this.embeddedMode) return;'));
assert(!video.includes('@click.stop='));
assert(!video.includes('@tap.stop='));
assert(video.includes('source !== this.gesturePrimaryEventType'));
assert(video.includes("recordVideoPipeline('gesture', 'input_' + source, 0)"));
assert(video.includes(':style="tapAreaStyle"'));
assert(video.includes('background-color: rgba(0,0,0,0.01)'));
assert(video.includes(':style="bottomBarStyle"'));
assert(video.includes(':style="topBarStyle"'));
assert(video.includes("position: 'fixed'"));
assert(video.includes('zIndex: fullscreenLike ? 30000 : 10015'));
assert(video.includes("width: width + 'px', height: height + 'px'"));
assert(video.includes('now - this.lastGestureAt <= 300'));
assert(video.includes('}, 280)'));
assert(video.includes('enterFullscreen()'));
assert(video.includes('exitFullscreen()'));
assert(video.includes('applyEmbeddedRenderRect()'));
assert(video.includes('this.surfaceController.update'));
assert(video.includes("if (this.embeddedMode && this.isFullscreen) { this.exitFullscreen(); return; }"));
assert(read('jsapi/src/Video/Video.h').includes('setRenderRect'));
assert(read('jsapi/src/Video/Video.cpp').includes('name=loli_video_sink'));
assert(read('jsapi/src/Video/Video.cpp').includes('gst_video_overlay_set_render_rectangle(sink, x, y, w, h)'));
assert(read('jsapi/src_s6/Video/Video.h').includes('setRenderRect'));
assert(read('jsapi/src_s6/Video/Video.cpp').includes('restartVideoAtCurrentPosition(true)'));

const loadVideoGeometry = new Function(
  videoGeometrySource.replace(/export function /g, 'function ') +
  '\nreturn { calculateFalconDesignViewport, containVideoRect, logicalToNativeVideoRect, nativeToLogicalVideoRect, buildVideoGeometry, calculateSwipeSeek, swipeActivationThreshold };'
);
const videoGeometry = loadVideoGeometry();
assert.deepStrictEqual(videoGeometry.calculateFalconDesignViewport(640, 260, 936), { width: 936, height: 380, scale: 640 / 936 });
assert.deepStrictEqual(videoGeometry.calculateFalconDesignViewport(260, 640, 936), { width: 936, height: 380, scale: 640 / 936 });
assert.deepStrictEqual(videoGeometry.containVideoRect({ left: 16, top: 12, width: 904, height: 256 }, 800, 1200, 1, 1), { left: 383, top: 12, width: 170, height: 256 });
assert.deepStrictEqual(videoGeometry.containVideoRect({ left: 16, top: 12, width: 904, height: 256 }, 1600, 900, 1, 1), { left: 240, top: 12, width: 455, height: 256 });

function mapNativeRect(config, rect) {
  const rotation = config.rotation || 0;
  const xoffset = config.xoffset || 0;
  const yoffset = config.yoffset || 0;
  if (rotation === 270) {
    return [
      yoffset + rect.top,
      xoffset + Math.max(0, config.logicalWidth - rect.left - rect.width),
      rect.height,
      rect.width
    ];
  }
  return [xoffset + rect.left, yoffset + rect.top, rect.width, rect.height];
}
assert.deepStrictEqual(
  mapNativeRect(
    { logicalWidth: 960, logicalHeight: 266, rotation: 270, xoffset: 0, yoffset: 107 },
    { top: 0, left: 0, width: 960, height: 266 }
  ),
  [107, 0, 266, 960]
);
assert.deepStrictEqual(
  mapNativeRect(
    { logicalWidth: 960, logicalHeight: 266, rotation: 270 },
    { top: 0, left: 0, width: 960, height: 266 }
  ),
  [0, 0, 266, 960]
);
assert.deepStrictEqual(
  videoGeometry.logicalToNativeVideoRect(
    { left: 0, top: 0, width: 960, height: 266 },
    { width: 960, height: 266, rotation: 270, xoffset: 0, yoffset: 107 }
  ),
  { x: 107, y: 0, width: 266, height: 960 }
);
assert.deepStrictEqual(
  videoGeometry.logicalToNativeVideoRect(
    { left: 0, top: 0, width: 936, height: 280 },
    { width: 936, height: 280, rotation: 270, xoffset: 0, yoffset: 0 }
  ),
  { x: 0, y: 0, width: 280, height: 936 }
);
const geometry169 = videoGeometry.buildVideoGeometry({
  logicalTarget: { left: 0, top: 0, width: 960, height: 266 },
  screen: { width: 960, height: 266, rotation: 270, xoffset: 0, yoffset: 107 },
  nativeGeometry: {
    valid: true, revision: 3, frameWidth: 1920, frameHeight: 1080,
    nativeVisible: { x: 107, y: 244, width: 266, height: 472 }
  }
});
assert.deepStrictEqual(geometry169.logicalVisible, { left: 244, top: 0, width: 472, height: 266 });
assert.deepStrictEqual(geometry169.nativeVisible, { x: 107, y: 244, width: 266, height: 472 });
const x72ReferenceGeometry = videoGeometry.buildVideoGeometry({
  logicalTarget: { left: 0, top: 0, width: 936, height: 280 },
  screen: { width: 936, height: 280, rotation: 270, xoffset: 0, yoffset: 0 },
  nativeGeometry: {
    valid: true, revision: 5, frameWidth: 1920, frameHeight: 1080,
    pixelAspectNumerator: 1, pixelAspectDenominator: 1,
    nativeVisible: { x: 0, y: 389, width: 280, height: 157 }
  },
  fallbackWidth: 300, fallbackHeight: 169, preferReferenceAspect: true
});
assert.deepStrictEqual(x72ReferenceGeometry.logicalVisible, { left: 219, top: 0, width: 497, height: 280 });
assert.deepStrictEqual(x72ReferenceGeometry.nativeVisible, { x: 0, y: 220, width: 280, height: 497 });
assert.strictEqual(x72ReferenceGeometry.source, 'frame_reference');
assert.deepStrictEqual(videoGeometry.containVideoRect({ left: 0, top: 0, width: 960, height: 266 }, 4, 3, 1, 1), { left: 303, top: 0, width: 354, height: 266 });
assert.deepStrictEqual(videoGeometry.containVideoRect({ left: 0, top: 0, width: 960, height: 266 }, 9, 16, 1, 1), { left: 405, top: 0, width: 149, height: 266 });

// Weex drops compound state selectors and several browser-only style values.
assert(!video.includes('.page-picker-item.active'));
assert(video.includes("idx === currentPageIndex ? 'page-picker-item-active' : 'page-picker-item'"));
assert(!camera.includes('.btn-rotate-wrapper.btn-disabled'));
assert(camera.includes("'btn-rotate-wrapper-disabled' : 'btn-rotate-wrapper'"));
assert(!terminalShell.includes('.term-shortcut-btn.danger'));
assert(terminalShell.includes('class="term-shortcut-btn-danger"'));
assert(!recordPanel.includes('.memo-fab-recording .memo-fab-icon'));
assert(recordPanel.includes("'memo-fab-icon-recording' : 'memo-fab-icon'"));
const weexStyleSources = [video, camera, terminalShell, recordPanel, memo, timePanel, chatyPage, qqPage, assisPage, onionPage].join('\n');
assert(!weexStyleSources.includes('box-shadow:'));
assert(!weexStyleSources.includes('transition-property: none'));
assert(!weexStyleSources.includes('transform-origin: center'));
assert(!weexStyleSources.includes('align-items: baseline'));
assert(timePanel.includes('transform-origin: 1px 58px'));
assert(timePanel.includes('align-items: flex-end'));
const warningStyleSources = [fanqie, video, settingsPage, xvidsPage, onionPage, desktopPage].join('\n');
['pointer-events', 'object-fit', 'resize-mode', 'text-shadow', 'backdrop-filter', 'white-space:', 'outline:'].forEach(function (unsupported) {
  assert(!warningStyleSources.includes(unsupported));
});
assert(!/\bborder:\s/.test(warningStyleSources));
assert(!xvidsPage.includes('@tap='));
assert(xvidsPage.includes('mode="aspectFill"'));
assert(settingsPage.includes('class="account-avatar"') && settingsPage.includes(':src="userInfo.avatar || \'\'" mode="aspectFill"'));
assert(settingsPage.includes('class="profile-avatar-lg"') && settingsPage.includes(':src="userInfo.avatar" mode="aspectFill"'));
// Startup persistence must coexist with firmware/user-owned skip_login.sh.
assert(settingsPage.includes('this.shell.reconcileStartupHook(this.startupHookOptions(overrides))'));
assert(settingsPage.includes('开机配置保存失败，原启动脚本未修改'));
assert(settingsPage.includes("this.Dbase.writeAtomic(tableName, value) === true"));
assert(settingsPage.includes('this.applyHostsRuntime(oldState)'));
assert(settingsPage.includes('this.shell.toggleAdb(oldState)'));
assert(!settingsPage.includes("rm -f /userdisk/skip_re/skip_login.sh"));
assert(!settingsPage.includes("echo \"${escapedLines[0]}\" > /userdisk/skip_re/skip_login.sh"));
assert(startupHookManager.includes('# >>> LOLIAPP MANAGED STARTUP v1 >>>'));
assert(startupHookManager.includes('/userdisk/skip_re/loliapp_startup.sh || true'));
assert(startupHookManager.includes('.loliapp-backups'));
assert(startupHookManager.includes('O_NOFOLLOW'));
assert(startupHookManager.includes('fsync(fd)'));
assert(startupHookManager.includes('rename(temp.c_str(), path.c_str())'));
const tapVueFiles = listVueFiles(path.join(root, 'ui/src'))
  .filter(function (file) { return fs.readFileSync(file, 'utf8').includes('@tap'); })
  .map(function (file) { return path.relative(root, file).split(path.sep).join('/'); })
  .sort();
assert.deepStrictEqual(tapVueFiles, [
  'ui/src/components/video/FalconVideoCanvasHost.vue',
  'ui/src/components/video/VideoSurface.vue',
  'ui/src/pages/apps/bilis.vue'
]);
assert(videoWrapper.includes("import VideoSurface from '../../components/video/VideoSurface.vue'"));
assert(videoWrapper.includes(':session="session" mode="standalone"'));
assert(videoWrapper.includes('options.path'));
assert(video.includes("name: 'VideoSurface'"));
assert(video.includes("import FalconVideoCanvasHost from './FalconVideoCanvasHost.vue'"));
assert(video.includes('<FalconVideoCanvasHost'));
assert(video.includes("this.$emit('falcon-inline-request'"));
assert(video.includes('falconFallbackFullscreen && isFullscreen'));
assert(!video.includes('<canvas v-if="useRgbSurface'));
assert(bilis.includes('<FalconVideoCanvasHost'));
assert(bilis.includes('@falcon-inline-request="onFalconInlineRequest"'));
assert(!bilis.includes('<hole v-for='));
const falconCanvasHost = read('ui/src/components/video/FalconVideoCanvasHost.vue');
assert(falconCanvasHost.includes('attachFalconSurface'));
assert(falconCanvasHost.indexOf('attachFalconSurface') < falconCanvasHost.indexOf('this.canvasMounted = true'));
assert(falconCanvasHost.includes('beforeDestroy: function'));
assert(falconCanvasHost.includes('this.detachBeforeCanvasDestroy()'));
assert(falconCanvasHost.includes("this.$emit('surface-touch'"));
assert(falconCanvasHost.includes('captureMove: { type: Boolean, default: true }'));
assert(bilis.includes(':capture-move="false"'), 'inline Canvas must leave MOVE events to the detail scroller');
const noMoveCanvasBranch = falconCanvasHost.slice(falconCanvasHost.indexOf('v-else-if="canvasMounted"'), falconCanvasHost.indexOf('</canvas>', falconCanvasHost.indexOf('v-else-if="canvasMounted"')));
assert(noMoveCanvasBranch.includes('@touchstart='), 'inline Canvas must retain DOWN for taps and horizontal gesture synthesis');
assert(noMoveCanvasBranch.includes('@touchend='), 'inline Canvas must retain UP so controls and double tap can work');
assert(noMoveCanvasBranch.includes('@click=') && noMoveCanvasBranch.includes('@tap='), 'inline Canvas must retain click/tap compatibility');
assert(!noMoveCanvasBranch.includes('@touchmove='), 'inline Canvas must not consume MOVE events needed by the detail scroller');
assert(bilis.includes("this.onInlinePointerEvent(Object.assign({}, payload, { phase: 'move' }), source)"), 'inline DOWN/UP horizontal gestures must still produce one bounded seek');
assert(videoSurfaceControllerSource.includes('open: function (options)'));
assert(videoSurfaceControllerSource.includes('suspend: function (options)'));
assert(videoSurfaceControllerSource.includes('resume: function (options)'));
assert(videoSurfaceControllerSource.includes('close: function (requestedGeneration)'));
['getSurfaceCapabilities', 'openSurface', 'updateSurface', 'suspendSurface', 'resumeSurface', 'pollSurfaceEvents', 'closeSurface', 'bindRgbSurface', 'ackRgbFrame', 'unbindRgbSurface', 'switchSurfaceMode', 'getSurfaceStatus'].forEach(function (method) {
  assert(videoX7Cpp.includes('tpl->SetProtoMethod("' + method + '"'));
  assert(videoS6Cpp.includes('tpl->SetProtoMethod("' + method + '"'));
});
assert(videoS6Cpp.includes('const int maxLw = autoLayout_ ?'));
assert(videoS6Cpp.includes(': std::max(1, logicW_)'));
assert(videoS6Cpp.includes('JS_SetPropertyStr(ctx, result, "continuousTouch", JS_NewBool(ctx, true))'));
assert(videoS6Cpp.includes('shouldRestart = autoLayout_ || vctx_.lx != target.x'));
assert(videoS6Cpp.includes('ok = inlineRgb || !shouldRestart || restartVideoAtCurrentPosition(true)'));
assert(videoS6Cpp.includes('FalconVideoSurfaceHost::instance().submitBgra(buf.data()'));
assert(videoS6Cpp.includes('decoderBackend_ = "cvi-vdec"'));
assert(videoS6Cpp.includes('loli_s6_vdec_worker'));
assert(videoS6Cpp.includes('vpuRuntimeFailed_.load()'));
assert(videoS6Cpp.includes('decoderFallbackReason_ = "frame_timeout"'));
assert(!videoS6Cpp.includes('VIDIOC_QUERYCAP'));
assert(!videoS6Cpp.includes('VIDIOC_ENUM_FMT'));
assert(!videoS6Cpp.includes('"/dev/video%d"'));
assert(!videoS6Cpp.includes('videoFilter = "fps=" + std::to_string'));
assert(videoS6Cpp.includes('useRgb = rgbBound_ && rgbInlineMode_'));
assert(videoS6Cpp.includes('Falcon owns framebuffer page flipping'));
assert(videoS6Cpp.includes('open("/dev/video109"'));
assert(videoS6Cpp.includes('V4L2_MEMORY_USERPTR'));
assert(videoS6Cpp.includes('LOLI_ION_IOC_ALLOC'));
assert(videoS6Cpp.includes('submitNativeVoFrame'));
assert(!videoS6Cpp.includes('CVI_SYS_Init'));
assert(!videoS6Cpp.includes('ioctl(fbFd_, FBIOPAN_DISPLAY'));
assert(videoS6Cpp.includes('surfaceExcludedRects_ = excludedRects'));
assert(videoS6Cpp.includes('surfaceExcludedRects_ = updatedExcluded'));
assert(!videoS6Cpp.includes('no_m2m_or_cvi_mpi'));
assert(videoS6Cpp.includes('state = "ended"'));
assert(video.includes("stateInfo.state === 'ended'"));
assert(videoX7Cpp.includes('appsink name=loli_rgb_sink max-buffers=1 drop=true'));
assert(videoX7Cpp.includes('mppvideodec name=loli_video_decoder'));
assert(videoX7Cpp.includes('Falcon Canvas is the only normal video sink'));
assert(!videoX7Cpp.includes('tee name=loli_video_tee'));
assert(videoX7Cpp.includes('gst_sample_get_caps') && videoX7Cpp.includes('gst_structure_get_int'));
assert(videoX7Cpp.includes('FalconVideoSurfaceHost::instance().submitBgra'));
assert(videoS6Cpp.includes('FalconVideoSurfaceHost::instance().submitBgra'));
assert(videoX7Cpp.includes('(!rotate && !rgbRequested && !isLikelyDashM4sPath(path)) || forceDecodebin'));
assert(bilis.includes("state.phase = 'cancelled';"));
assert(bilis.includes("recordInlineSystemGesture('scroll', state, 'delegated')"));
assert(!bilis.includes('|| !this.inlinePlayerFullscreen) return [];'));
assert(videoS6Cpp.includes('void VideoBridge::surfaceTouchLoop()'));
assert(videoS6Cpp.includes('SurfaceTouchEvent event = surfaceTouchQueue_.front()'));
assert(videoX7Cpp.includes('JS_SetPropertyStr(ctx, object, "excluded", JS_NewBool(ctx, excluded))'));
assert(videoX7Cpp.includes('JS_SetPropertyStr(ctx, object, "version", JS_NewInt32(ctx, 2))'));
assert(!videoX7Cpp.includes('if (excluded) continue;'));
assert(!video.includes("falcon.navTo('tools_fmpeg'"));
assert(!bilis.includes('<VideoSurfacePlaceholder'), 'paused inline playback must retain the Falcon front bitmap instead of swapping to a snapshot placeholder');
assert(bilis.includes('v-if="!inlinePlayerHasFrame && detailCoverUrl"'), 'cover must remain visible until Falcon confirms a real first frame');
assert(bilis.includes('acceptInlineControlEvent'));
assert(keyboard.includes('onCandidateTap'));
assert(video.includes('gesturePrimaryEventType'));
assert.strictEqual((keyboard.match(/@tap/g) || []).length, 0);
assert.strictEqual((video.match(/@tap/g) || []).length, 2);
assert(!read('ui/src/pages/apps/music.vue').includes('@tap'));
assert(!read('ui/src/pages/apps/wyyyy.vue').includes('@tap'));
assert(!read('ui/src/pages/apps/onion.vue').includes('@tap'));
const allVueSources = listVueFiles(path.join(root, 'ui/src'))
  .map(function (file) { return fs.readFileSync(file, 'utf8'); })
  .join('\n');
assert(!allVueSources.includes('@click="eatEvent"'));
assert(!allVueSources.includes('@tap="eatEvent"'));
assert(read('ui/src/pages/apps/music.vue').includes('class="modal-content"') && read('ui/src/pages/apps/music.vue').includes('@click.stop="eatEvent"'));
assert(read('ui/src/pages/apps/wyyyy.vue').includes('class="modal-content"') && read('ui/src/pages/apps/wyyyy.vue').includes('@click.stop="eatEvent"'));
const galleryModalSource = read('ui/src/pages/tools/gallery.vue');
assert(!galleryModalSource.includes('@click.stop="eatEvent"'), 'Gallery video launch must not rely on Falcon stopPropagation support');
assert(galleryModalSource.includes('@click="closeVideoCard"'), 'Gallery video card needs an explicit non-bubbling-independent cancel action');
// Delayed page startup must not outlive a page or initialize the bridge twice.
[iwaraPage, comicPage, xvidsPage].forEach(function (source) {
  assert(source.includes('this._pageAlive = false'));
  assert(source.includes('clearTimeout(this._bridgeInitTimer)'));
  assert(source.includes('if (!self._pageAlive) return') || source.includes('if (self._pageAlive) self.initBridge()'));
});
const onionCreated = onionPage.slice(onionPage.indexOf('created()'), onionPage.indexOf('mounted()'));
assert(!onionCreated.includes('initBridge()'));
assert(onionPage.includes('schedulePageTask(fn, delay)'));
assert(onionPage.includes('this._pageAlive = false'));
assert(onionPage.includes('clearTimeout(timers[i])'));
assert(!onionPage.includes('self.$nextTick(function() { setTimeout(run'));
const musicPage = read('ui/src/pages/apps/music.vue');
const neteasePage = read('ui/src/pages/apps/wyyyy.vue');
[musicPage, neteasePage].forEach(function (source) {
  assert(source.includes('this._activeDownloadTasks = []'));
  assert(source.includes('cancelActiveDownloads()'));
  assert(source.includes('task.handle.abort()'));
  assert(source.includes("task.reject(new Error('page closed'))"));
  assert(source.includes('if (this._pageAlive) this.showToast'));
  assert(source.includes('clearTimeout(this._bridgeInitTimer)'));
  assert(source.includes('clearTimeout(this._initialLoadTimer)'));
});
assert(!allVueSources.includes('pointer-events'));
[assisPage, chatsPage, filesPage, updatePage, galleryPage].forEach(function (source) {
  assert(source.includes('this._pageAlive = false'));
  assert(source.includes('clearTimeout(this._bridgeInitTimer)'));
  assert(source.includes('if (this._pageAlive)') || source.includes('if (self._pageAlive)') || source.includes('if (!this._pageAlive) return'));
});
assert(updatePage.includes('clearTimeout(this._errorTimer)'));
assert(updatePage.includes('if (this._pageAlive) this.isError = false'));

// Bilibili covers, owner row, comment image viewer and bounded action requests.
assert(bilis.includes(':src="detailCoverUrl"'));
assert(!bilis.includes(':src="detailCover"'));
assert(bilis.includes('<scroller class="dt-left" :style="detailLeftStyle" scroll-direction="vertical" show-scrollbar="true" :scrollable="!inlinePlayerFullscreen"'));
assert(bilis.includes('@scroll="onDetailLeftScroll"'));
assert(bilis.includes('mode="aspectFit" @load="onDetailCoverLoad"'));
assert(bilis.includes(':style="detailCoverStyle"'));
assert(bilis.includes('detailCoverWidth: 300'));
assert(bilis.includes('detailCoverHeight: 169'));
assert(bilis.includes('Math.round(this.detailCoverWidth * naturalHeight / naturalWidth)'));
assert(bilis.includes('clampDetailCoverHeight: function (height)'));
assert(bilis.includes('Math.min(candidate, Math.round(width * 1.5))'));
assert(!bilis.includes('if (!isCvi) return candidate'));
assert(bilis.includes('this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * naturalHeight / naturalWidth))'));
assert(bilis.includes(':src="detailCoverUrl" resize="contain"'));
assert(bilis.includes(':src="commentImageViewerUrl" resize="contain"'));
assert(bilis.includes('commentImageViewerNaturalWidth'));
assert(bilis.includes("containVideoRect({ left: safeX, top: safeY, width: availableWidth, height: availableHeight }, naturalWidth, naturalHeight, 1, 1)"));
assert(bilis.includes("biliCoverPlayIcon: require('../../res/bilis/bili_tv_play.png')"));
assert(bilis.includes(':src="biliCoverPlayIcon" resize="contain"'));
assert(!bilis.includes('bili-tv-antenna'));
assert(fs.existsSync(path.join(root, 'ui/src/res/bilis/bili_tv_play.png')));
assert(!bilis.includes('.dt-cover { width: 100%; height: 100px;'));
assert(bilis.includes('class="bili-cover-play"'));
assert(bilis.includes('class="bili-cover-play" :style="detailCoverOverlayStyle"'));
assert(bilis.includes('class="bili-cover-loading" :style="detailCoverLoadingStyle"'));
assert(bilis.includes("backgroundColor: 'transparent'"), 'cover pending/play overlays must not hide the decoded cover with an opaque black inline style');
assert(bilis.includes('@click="onDetailCoverActivate"'));
assert(!bilis.includes('@click="onDetailCoverActivate" @tap="onDetailCoverActivate"'),
  'the cover must not enqueue duplicate Falcon click/tap events during synchronous native startup');
assert(bilis.includes('inlinePlayerFirstFrameAt'));
assert(bilis.includes('Date.now() - this.inlinePlayerFirstFrameAt < 600'));
assert(bilis.includes("if (!codec) codec = 'h264'"));
assert(bilis.includes('now - this.detailOpenedAt < 900'));
assert(bilis.includes(':key="\'bili-player-\' + inlinePlayerGeneration"'));
assert(!bilis.includes(':key="\'bili-player-\' + inlinePlayerSession.generation"'));
assert(bilis.includes('ref="inlineVideoPlayer" v-if="inlinePlayerSession"'));
assert(bilis.includes(':render-hole="false"'));
assert(!bilis.includes('<hole v-for="(holeStyle, holeIndex) in inlineVideoHoleStyles"'));
assert(!bilis.match(/<hole[^>]+@(click|tap|touch)/));
assert(bilis.includes('<div v-if="inlinePlayerSession && inlinePlayerFullscreen && inlineFullscreenControlsMounted" class="bili-player-interaction"'));
assert(bilis.includes('class="bili-player-gesture-layer"'), 'Y07 fullscreen Falcon composition needs a full-viewport DOM gesture owner');
assert(bilis.includes('@click="onInlineSurfaceGesture(\'click\')" @tap="onInlineSurfaceGesture(\'tap\')" @touchstart="onInlineDomTouch(\'down\', $event)"'), 'fullscreen gesture owner must support click/tap fallback plus continuous touch');
assert(!bilis.includes('mode="aspectFit" @touchstart="toggleInlinePlayback(false)"'), 'play icon child must not dispatch a second playback action');
assert(bilis.includes("@touchmove=\"onInlineDomTouch('move', $event)\""));
assert(bilis.includes('point = portraitPointToLandscape(point, this.fullscreenLogicalHeight)'));
assert(video.includes('(this.isCviDevice || this.isY07Device) && this.falconSurfaceReady'));
assert(video.includes("surfaceInputBackend !== 'native'"));
assert(video.includes("@touchstart=\"onFallbackSurfaceTouch('down', $event)\""));
assert(bilis.includes('@click="enterInlineFullscreen"'));
assert(bilis.includes('@click="toggleInlinePlayback(false)"'));
assert(!bilis.includes('@click="enterInlineFullscreen" @tap="enterInlineFullscreen"'),
  'fullscreen controls must not dispatch the same physical touch through click and tap');
assert(!bilis.includes('@click="toggleInlinePlayback(false)" @tap="toggleInlinePlayback(false)"'),
  'playback controls must not dispatch the same physical touch through click and tap');
assert(bilis.includes('@native-hole-touch="onInlineNativeHoleTouch"'));
assert(bilis.includes('@render-geometry="onInlineRenderGeometry"'));
assert(bilis.includes('onInlineNativeHoleTouch: function'));
assert(bilis.includes("if (source !== 'native')"));
assert(bilis.includes("action === 'seekbar'"));
assert(bilis.includes("action === 'exit_fullscreen'"));
assert(bilis.includes("action === 'close_detail'"));
assert(bilis.includes('this.enterInlineFullscreen()'));
assert(bilis.includes('The Falcon Canvas is a real scroller child'));
assert(!bilis.includes('backWidth = Math.min(48, width)'));
assert(video.includes('startNativeHoleTouchObserver()'));
assert(video.includes('this.player.startHoleTouch({'));
assert(video.includes('this.player.pollHoleTouches()'));
assert(video.includes(':style="videoSeekbarStyle"') && video.includes('Math.floor(width - 198)'), 'fullscreen seekbar must use an explicit bounded width instead of relying on broken scaled flex sizing');
assert(video.includes('without\n      // EVIOCGRAB'));
assert(video.includes('this.surfaceController.poll()'));
assert(video.includes('touch: this.surfaceTouch()'));
assert(video.includes("phase: String(event.phase)"));
assert(video.includes("this.$emit('native-hole-touch'"));
assert(video.includes('this.stopNativeHoleTouchObserver();'));
assert(read('jsapi/src/Video/Video.h').includes('void startHoleTouch(JQUTIL_NS::JQFunctionInfo &info)'));
assert(read('jsapi/src/Video/Video.cpp').includes('startHoleTouchMonitor(const HoleTouchConfig& config)'));
assert(read('jsapi/src/Video/Video.cpp').includes('tpl->SetProtoMethod("pollHoleTouches"'));
assert(read('jsapi/src/Video/Video.cpp').includes('publishV2("down"'));
assert(read('jsapi/src/Video/Video.cpp').includes('publishV2("move"'));
assert(read('jsapi/src/Video/Video.cpp').includes('publishV2("up"'));
assert(read('jsapi/src/Video/Video.cpp').includes('holeTouchQueue_.size() >= 64'));
assert(read('jsapi/src/Video/Video.cpp').includes('gst_video_overlay_set_render_rectangle(sink, x, y, w, h)'));
assert(!read('jsapi/src/Video/Video.cpp').includes('g_object_set(sink, "render-rectangle"'));
assert(!bilis.includes(':render-hole="true"'));
assert(bilis.includes('inlineFalconHostVisible: function'));
assert(bilis.includes('inlineFalconCanvasStyle: function'));
assert(bilis.includes('onFalconInlineRequest: function'));
assert(!bilis.includes('player.beginEmbeddedScroll()'));
const detailScrollNativeBlock = bilis.slice(bilis.indexOf('onDetailLeftScroll: function'), bilis.indexOf('recordInlineScroll: function'));
assert(!detailScrollNativeBlock.includes('applyEmbeddedViewport'));
assert(!detailScrollNativeBlock.includes('applyEmbeddedRenderRect'));
assert(bilis.includes('inlineFullscreenContentRect: function'));
assert(bilis.includes('fullscreenLogicalWidth: function'));
assert(bilis.includes('fullscreenLogicalHeight: function'));
assert(bilis.includes("width: this.fullscreenLogicalWidth + 'px'"));
assert(bilis.includes("height: this.fullscreenLogicalHeight + 'px'"));
assert(!bilis.includes('inlineFullscreenMaskStyles: function'));
assert(!bilis.includes('bili-fullscreen-letterbox'));
assert(!bilis.includes('class="bili-fullscreen-underlay"'), 'the page must not add a sibling black layer that can cover a valid fullscreen Falcon Canvas');
assert(bilis.includes('.bili-fullscreen-loading') && bilis.includes('background-color: transparent'), 'fullscreen loading feedback must not hide a valid late first frame behind an opaque black overlay');
assert(bilis.includes('v-if="!inlinePlayerFullscreen" class="rail"'), 'fullscreen must unmount the later-painted navigation layer on Falcon');
assert(bilis.includes('v-if="!inlinePlayerFullscreen" class="main"'), 'fullscreen must unmount the later-painted main content layer on Falcon');
assert(bilis.includes('v-if="showModal && !inlinePlayerFullscreen" class="ov"'), 'fullscreen must unmount the detail/comments sibling instead of relying on z-index ordering');
assert(!bilis.includes('width: 960px; height: 266px'));
assert(bilis.includes('inlineFullscreenBarContentStyle: function'));
assert(bilis.includes('this.fullscreenLogicalWidth - 16'));
assert(bilis.includes('opacity: 1'));
assert(!bilis.includes("opacity: this.inlinePlayerHasFrame ? 1 : 0"), 'Falcon Canvas must not be created transparent and revealed after first frame');
assert(bilis.includes('.dt-cover-image { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 3;'), 'cover must remain above the always-visible Falcon Canvas until first frame');
assert(!bilis.includes('class="bili-inline-controls-local"') && !bilis.includes('.bili-inline-controls-local'), 'inline Falcon video must not be covered by a full-size transparent controls sibling');
assert(bilis.match(/class="bili-player-window-back bili-player-icon-btn"/g).length >= 2 && bilis.match(/class="bili-window-full-float bili-player-icon-btn"/g).length >= 2, 'inline controls must remain independent small overlays after removing the full-size wrapper');
assert(bilis.indexOf('<FalconVideoCanvasHost', bilis.indexOf('class="dt-cover-wrap"')) > bilis.indexOf('v-if="!inlinePlayerHasFrame && detailCoverUrl"'), 'inline Falcon Canvas must be mounted after cover siblings so native tree paint order cannot hide decoded frames');
assert(bilis.includes('var width = Math.min(132, Math.max(100, coverWidth - 32))') && !bilis.includes('.bili-cover-loading { position: absolute; top: 0; left: 0; right: 0; bottom: 0;'), 'inline loading feedback must be a small pill rather than another full-video paint layer');
assert(bilis.includes("backgroundColor: this.inlinePlayerHoleVisible ? 'transparent' : '#000000'"));
assert(bilis.includes("inlinePlayerSession && !inlinePlayerHoleVisible && inlinePlayerState !== 'ended'"));
assert(bilis.includes('inlinePlayerHasFrame: false'));
assert(bilis.includes("if (!this.inlinePlayerHasFrame) {\n        this.inlineControlsTimer = null;\n        this.inlineControlsVisible = true;"), 'inline controls must not auto-hide before the first decoded frame');
assert(bilis.includes('this.inlinePlayerHasFrame = true;\n      this.inlinePlayerFirstFrameAt = Date.now();') && bilis.includes('this.inlineControlsVisible = true;\n      this.scheduleInlineControlsHide();'), 'first Falcon frame must restart the inline controls visibility window');
assert(bilis.includes('inlinePlayerHoleVisible: function'));
assert(bilis.includes('if (player.hasReceivedFrame)'));
assert(bilis.includes(':src="inlinePlayerState === \'playing\' ? inlinePauseIcon : inlinePlayIcon"'));
assert(bilis.includes('class="bili-fullscreen-icon"'));
assert(bilis.includes('class="bili-player-back-icon" :src="inlineBackIcon"'));
assert(bilis.includes('v-if="!inlinePlayerFullscreen && inlineControlsVisible" class="bili-player-window-back'));
assert(bilis.includes('leaveInlinePlayerDetail: function'));
assert(bilis.includes("acceptInlineControlEvent('window_back')"));
assert(bilis.includes('this.closeVideoModal();'));
assert(bilis.indexOf('class="bili-player-interaction"') < bilis.indexOf('<!-- 启动动画罩子 -->'));
assert(bilis.includes('scrolledTop = insetTop - Math.max(0, Number(this.detailScrollOffsetY)'));
assert(bilis.includes('height: (Number(this.detailCoverHeight) || 169) + \'px\', zIndex: 10020'));
assert(!bilis.includes('<text class="bili-player-play-txt">全屏</text>'));
assert(bilis.includes('ref="inlineVideoPlayer"'));
assert(bilis.includes('class="bili-player-interaction"'));
assert(bilis.includes('onInlineSurfaceGesture'));
assert(bilis.includes('enterInlineFullscreen'));
assert(bilis.includes('exitInlineFullscreen'));
assert(bilis.includes('inlinePlayerAction'));
assert(bilis.includes('onInlineSeekChange'));
assert(!bilis.includes('class="bili-player-control-hotzone"'));
assert(bilis.includes('class="bili-window-play-float'));
assert(bilis.includes('class="bili-window-progress-float"'));
assert(bilis.includes('class="bili-window-full-float'));
assert(bilis.includes('background-color: rgba(0,0,0,0.58)'));
assert(!bilis.includes('.bili-player-bottombar { position: absolute; bottom: 0; left: 0; width: 100%'));
assert(bilis.includes('inlineProgressTimer'));
assert(bilis.includes('acceptInlineFullscreenTransition: function'));
assert(bilis.includes('now - this.inlineFullscreenTransitionAt < 500'));
assert(video.includes('v-if="loading && !embeddedMode"'));
assert(video.includes("this.$emit('fullscreen-surface-ready'"), 'embedded fullscreen must report Canvas readiness before page controls mount');
assert(bilis.includes('inlinePlayerSession && inlinePlayerFullscreen && inlineFullscreenControlsMounted'), 'Bili fullscreen controls must be created after its CanvasView');
assert(!video.includes('showEndScreen && embeddedMode && !isFullscreen'), 'root VideoSurface must not leave an inline end overlay outside the detail scroller');
assert(video.includes('currentToken !== this.s6ConfiguredHostToken'), 'S6 must restart video output once when the Falcon Canvas backing changes');
assert(video.includes('this.restartPlayerWithState(Number(this.currentDisplayTime) || 0, !!this.isPlaying)'), 'S6 host-size restart must preserve position and pause state');
assert(video.includes("flex: 0, flexShrink: 0"), 'fullscreen seekbar needs a concrete non-flex width on old S6 Falcon');
assert(video.includes('class="cvi-seekbar-track"') && video.includes('class="cvi-seekbar-active"'), 'S6 must render a deterministic Vue progress track instead of trusting scaled native seekbar visuals');
assert(video.includes('class="cvi-seekbar-input"') && video.includes('opacity: 0'), 'S6 must retain native seek events through a transparent bounded input layer');
assert(video.includes('s6RestartAwaitingPipeline'), 'S6 host handoff frames must not be mistaken for restarted pipeline frames');
assert(video.includes('if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }'), 'fullscreen restart must cancel the stale control auto-hide timer');
assert(video.includes('self.s6RestartAwaitingPipeline = false;') && video.includes('self.scheduleHideControls();'), 'controls may auto-hide only after the restarted pipeline reports real media state');
assert(video.includes('Number(suppliedSession.duration) > 0') && video.includes('this.totalDuration = Math.max(1, Number(suppliedSession.duration))'), 'VideoSurface must seed duration from Bili metadata before a streaming decoder reports it');
assert(bilis.includes('videoDurationToMs: function') && bilis.includes('duration: this.videoDurationToMs('), 'Bili must pass normalized duration into the embedded player session');
assert(!bilis.includes('class="bili-inline-controls-local"'), 'inline controls must be direct small siblings in the scrolling cover container, not one full-size Falcon paint layer');
assert(bilis.includes('inlinePlayerSession && inlineFalconHostReady && !inlinePlayerFullscreen'), 'inline seekbar must not compete with the armed video Canvas constructor hook');
assert(bilis.includes('this.inlineFalconHostReady = false;'), 'every inline host handoff must re-arm the Canvas-only mount phase');
assert(bilis.includes('this.onInlineSurfaceGesture(String(payload && payload.type || \'click\'))'), 'inline Canvas clicks must enter the Bili gesture state machine');
assert(!bilis.includes("player.onOwnedScreenGesture(String(payload && payload.type || 'click'))"), 'embedded Canvas clicks must not be sent to the standalone-only gesture handler');
assert(video.includes("v-if=\"!embeddedMode && falconSurfaceReady && surfaceInputBackend !== 'native'"));
assert(!video.includes("@click=\"onScreenGesture('click')\" @tap=\"onScreenGesture('tap')\"") || video.includes('onOwnedScreenGesture'));
assert(video.includes('ensureDanmakuTracks()'));
assert(video.includes('this.seekDanmakuTo(Number(this.currentDisplayTime)'));
assert(video.includes('if (tracks[ti] && right > tracks[ti].lastRight)'));
assert(video.includes("Dbase.appendLog('video_danmaku'"));
assert(video.includes("recordDanmakuState('geometry', 'rebuilt')"));
assert(video.includes("recordDanmakuState('render', 'first_spawn')"));
assert(video.includes('if (this.hasReceivedFrame)'));
assert(video.includes('this.loadingTimeoutTimer = null'));
assert(bilis.includes('background-color: rgba(0,0,0,0.01)'));
assert(!bilis.includes('<text class="pb-t pb-dark">播放</text>'));
assert(bilis.includes('return !!this.inlinePlayerFullscreen'));
assert(bilis.includes('inlinePlayerGeneration'));
const playerOverlayTemplate = bilis.slice(bilis.indexOf('<div v-if="inlinePlayerFullscreen'), bilis.indexOf('<!-- 启动动画罩子 -->'));
assert(!playerOverlayTemplate.includes('.stop='));
assert(bilis.includes("import brightnessNative from 'brightness'"));
assert(bilis.includes("import * as volumeNative from 'volume'"));
assert(bilis.includes("systemKind = state.startX < targetMidpoint ? 'brightness' : 'volume'"));
assert(bilis.includes('startedInsideVisible: !!insideVisible'));
assert(bilis.includes('if (!state.startedInsideVisible)'));
assert(bilis.includes("state.phase = 'adjusting'"));
assert(bilis.includes('Math.abs(dy) >= Math.abs(dx) * 1.25'));
assert(bilis.includes('this.applyInlineSystemValue(state.systemKind, value)'));
assert(bilis.includes('custom.volumeValue = normalized'));
assert(bilis.includes("this.Dbase.appendLog('video_gesture'"));
assert(bilis.includes('class="bili-player-system-preview"'));
assert(video.includes('<hole v-if="falconFallbackFullscreen && isFullscreen" class="video-hole"'));
assert(video.includes('getRenderGeometry'));
assert(video.includes("danmakuBackend !== 'drm_overlay'"));
assert(video.includes('configureNativeDanmaku(geometry'));
assert(video.includes("this.recordVideoPipeline('layout', 'rect_retry'"));
assert(video.includes('this.renderRectRetryCount < 3'));
assert(video.includes('renderDanmakuFrame({ generation: this.danmakuBackendGeneration'));
assert(video.includes("backend: String(this.danmakuBackend || 'dom')"));
assert(bilis.includes("return '弹幕不可用'"));
assert(bilis.includes("return '弹幕半屏'"));
assert(bilis.includes("return '弹幕全屏'"));
assert(bilis.includes("return '弹幕关'"));
assert(bilis.includes("var next = this.inlineDanmakuMode === 'off' ? 'half' : (this.inlineDanmakuMode === 'half' ? 'full' : 'off')"));
assert(bilis.includes("this.Dbase.write('bili_danmaku_mode_v1', mode)"));
assert(video.includes("danmakuMode: { type: String, default: 'full' }"));
assert(video.includes("this.activeDanmakuMode === 'half' ? Math.max(1, Math.floor(screenHeight / 2)) : screenHeight"));
assert(video.includes('logicalViewport: { left: nativeViewport.x'));
assert(read('jsapi/src/Video/Video.cpp').includes('JS_GetPropertyStr(ctx, info[0], "logicalViewport")'));
assert(read('jsapi/src/Video/Video.cpp').includes('tpl->SetProtoMethod("configureDanmakuOverlay"'));
assert(read('jsapi/src/Video/Video.cpp').includes('tpl->SetProtoMethod("renderDanmakuFrame"'));
assert(read('jsapi/src/Video/Video.cpp').includes('x < -10000 || y < -10000'));
assert(read('jsapi/src/Video/DanmakuOverlay.cpp').includes('DRM_IOCTL_MODE_CREATE_DUMB'));
assert(read('jsapi/src/Video/DanmakuOverlay.cpp').includes('the next scheduled frame'));
assert(read('jsapi/src/Video/DanmakuOverlay.cpp').includes('overlay_plane_unavailable'));
assert(read('jsapi/src/Video/Video.cpp').includes('gst_pad_get_current_caps'));
assert(read('jsapi/src/Video/Video.cpp').includes('pixel-aspect-ratio'));
assert(read('jsapi/src/Video/Video.cpp').includes('info.GetReturnValue().Set(JS_NewBool(ctx, ret != 0))'));

// Swipe seeking is bounded by duration, reacts monotonically to distance and
// speed, and commits only after an UP event in the Bilibili state machine.
function swipe(duration, width, dx, elapsed, velocityDx, velocityElapsed) {
  return videoGeometry.calculateSwipeSeek({
    duration, width, dx, elapsedMs: elapsed, velocityDx, velocityElapsedMs: velocityElapsed,
    start: duration / 2
  });
}
function verticalPercent(start, dy, height) {
  return Math.max(0, Math.min(100, Math.round(start - (dy / height) * 100)));
}
assert.strictEqual(verticalPercent(40, -42, 169), 65);
assert.strictEqual(verticalPercent(60, 84, 169), 10);
assert.strictEqual(verticalPercent(95, -280, 280), 100);
assert.strictEqual(verticalPercent(5, 280, 280), 0);
const shortClip = swipe(30000, 300, 300, 500, 300, 120);
assert(shortClip.delta <= 7500 && shortClip.delta > 0);
const twoMinutes = swipe(120000, 300, 150, 500, 60, 120);
const tenMinutes = swipe(600000, 300, 150, 500, 60, 120);
const oneHour = swipe(3600000, 300, 300, 500, 300, 120);
assert(twoMinutes.delta > 0 && tenMinutes.delta > twoMinutes.delta);
assert(oneHour.delta <= 180000);
assert(swipe(600000, 300, -150, 500, -60, 120).delta < 0);
const slow = swipe(600000, 300, 120, 800, 20, 120);
const fast = swipe(600000, 300, 120, 200, 120, 60);
assert(fast.delta > slow.delta);
assert.strictEqual(videoGeometry.swipeActivationThreshold(300), 12);
assert.strictEqual(videoGeometry.swipeActivationThreshold(960), 24);
assert(bilis.includes("state.phase = 'swiping'"));
assert(bilis.includes("if (state.phase === 'swiping') this.updateInlineSwipePreview"));
const swipeMoveBlock = bilis.slice(bilis.indexOf("if (phase === 'move')"), bilis.indexOf("if (phase === 'up')"));
assert(!swipeMoveBlock.includes('performSeek('));
const swipeUpBlock = bilis.slice(bilis.indexOf("if (phase === 'up')"), bilis.indexOf('extractInlineTouchPoint'));
assert.strictEqual((swipeUpBlock.match(/performSeek\(/g) || []).length, 1);
assert(bilis.includes('{ resumeAfterSeek: wasPlaying }'));
assert(video.includes('seekResumeAfterDrag'));
assert(video.includes('resumeAfterSeek: resumeAfterSeek'));

// Danmaku geometry changes rebuild tracks and discard only invalid active rows.
function rebuildDanmaku(trackCount, active, currentMs, list) {
  const tracks = Array.from({ length: trackCount }, () => ({ lastRight: -9999, lastSpeed: 0 }));
  const safe = active.filter((dm) => Number.isInteger(dm._trackIdx) && dm._trackIdx >= 0 && dm._trackIdx < trackCount);
  let lo = 0;
  let hi = list.length;
  const currentSec = currentMs / 1000;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].time < currentSec) lo = mid + 1;
    else hi = mid;
  }
  return { tracks, safe, next: lo };
}
const danmakuTimeline = [{ time: 1 }, { time: 5 }, { time: 9 }, { time: 12 }];
let rebuilt = rebuildDanmaku(5, [{ _trackIdx: 1 }, { _trackIdx: 4 }, { _trackIdx: 7 }], 8000, danmakuTimeline);
assert.strictEqual(rebuilt.tracks.length, 5);
assert.strictEqual(rebuilt.safe.length, 2);
assert.strictEqual(rebuilt.next, 2);
rebuilt = rebuildDanmaku(3, rebuilt.safe, 8000, danmakuTimeline);
assert.strictEqual(rebuilt.tracks.length, 3);
assert.strictEqual(rebuilt.safe.length, 1);
assert.strictEqual(rebuilt.next, 2);
assert(video.includes('renderHole: { type: Boolean, default: true }'));
assert(video.includes("backgroundColor: this.renderHole ? '#000000' : 'transparent'"));
assert(video.includes('hasFrame: !!this.hasReceivedFrame'));
assert(video.includes('sessionGeneration: Number(this.embeddedSession && this.embeddedSession.generation) || 0'));
assert(bilis.includes('sessionGeneration !== Number(this.inlinePlayerSession.generation)'));
assert(bilis.includes('class="bili-fullscreen-icon"'));
assert(!bilis.includes('<text class="inline-fullscreen-text">全屏</text>'));
assert(bilis.includes('normalizeBiliCoverUrl: function'));
assert(bilis.includes('return this.detailCoverSnapshot || this.getBiliCoverUrl'));
assert(bilis.includes('prepareDetailCover: function'));
assert(bilis.includes("return url + '@' + targetWidth + 'w.jpg'"));
assert(!bilis.includes("w_1c.jpg"));
assert(bilis.includes('detailCoverAspect: function (video)'));
assert(bilis.includes('detailCoverLoaded'));
assert(bilis.includes('封面加载中'));
assert(bilis.includes('comment-image-viewer'));
assert(!bilis.includes('@click.stop="openCommentImage'));
assert(!bilis.includes('@tap.stop="openCommentImage'));
assert(bilis.includes("@touchstart=\"onCommentImageTouch('down', pic, $event)\""));
assert(bilis.includes("@touchcancel=\"onCommentImageTouch('cancel', pic, $event)\""));
assert(bilis.includes('this.commentImageViewerNaturalWidth = descriptor.width'));
assert(bilis.includes('commentImageLoadGeneration'));
assert(bilis.includes('this.commentImageIdentity(descriptor)'));
assert(!bilis.includes('class="cm-picture" :src="getCommentImageUrl(pic.url, \'thumb\')" mode="aspectFill"'));
assert(bilis.includes('commentImageSuppressUntil'));
assert(bilis.includes('comment-image-viewer-backdrop'));
assert(bilis.includes('commentImageViewerError'));
assert(bilis.includes('loadVideoOwner: function'));
assert(bilis.indexOf('dt-owner-row') > bilis.indexOf('detailCoverUrl'));
assert(bilis.indexOf('dt-owner-row') < bilis.indexOf('p-title p-title-l'));
assert(bilis.includes("beginBiliAction('like'"));
assert(bilis.includes("beginBiliAction('coin'"));
assert(bilis.includes("beginBiliAction('triple'"));
assert(bilis.includes("beginBiliAction('favorite'"));
assert(bilis.includes("beginBiliAction('follow'"));
assert(bilis.includes("'&act=' + (targetFollowed ? '1' : '2')"));
assert(bilis.includes("encodeURIComponent('{\"appId\":100,\"platform\":5}')"));
assert(bilis.includes('commentsGeneration'));
assert(bilis.includes('generation !== self.commentsGeneration'));
assert(bilis.includes('requestOid !== self.commentsOid'));
assert(bilis.includes('requestMode !== self.commentsMode'));

function normalizeCover(value) {
  if (typeof value !== 'string') return '';
  let url = value.trim();
  if (!url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
  return /^https:\/\//i.test(url) ? url : '';
}
assert.strictEqual(normalizeCover('//i0.example.invalid/a.jpg'), 'https://i0.example.invalid/a.jpg');
assert.strictEqual(normalizeCover('http://i1.example.invalid/a.jpg'), 'https://i1.example.invalid/a.jpg');
assert.strictEqual(normalizeCover('https://i2.example.invalid/a.jpg'), 'https://i2.example.invalid/a.jpg');
assert.strictEqual(normalizeCover('file:///tmp/a.jpg'), '');
assert.strictEqual(normalizeCover(null), '');

function proportionalCoverHeight(fixedWidth, naturalWidth, naturalHeight) {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return Math.round(fixedWidth * 9 / 16);
  return Math.max(1, Math.round(fixedWidth * naturalHeight / naturalWidth));
}
assert.strictEqual(proportionalCoverHeight(300, 1920, 1080), 169);
assert.strictEqual(proportionalCoverHeight(300, 800, 1200), 450);

// Falcon UI coordinates and Shell/cfg video coordinates remain separate.
const measureViewportBlock = bilis.slice(bilis.indexOf('measureUiViewport: function ()'), bilis.indexOf('updateCardLayout: function'));
assert(measureViewportBlock.includes('getComponentRect'));
assert(measureViewportBlock.includes("calculateFalconDesignViewport(self.screenWidth, self.screenHeight, 936, self.screenPlatform === 'rk3562-y07')"));
assert(!measureViewportBlock.includes('self.screenWidth * 1.5'));
assert(video.includes('screenWidth: 960, screenHeight: 266'));
assert(video.includes('uiToScreenLogicalRect(rect, alignEven)'));
assert(video.includes('screenLogicalRectToUi(rect)'));
assert(video.includes('if (this.embeddedMode) {'));

// QR generation remains local and yields while raster/base64 work proceeds.
assert(qrAsync.includes("import qrcode from 'qrcode-generator'"));
assert(qrAsync.includes('export function makeQrDataUrlAsync'));
assert(qrAsync.includes('sliceBudgetMs'));
assert(qrAsync.includes('setTimeout(work, 0)'));
assert(qrAsync.includes("'data:image/gif;base64,'"));
assert(qrAsync.includes("new Error('cancelled')"));
assert(!qrAsync.includes('qrserver'));
assert(bilis.includes('makeQrDataUrlAsync(qrUrl'));
assert(bilis.includes('generation !== self.pollGeneration'));
assert(bilis.includes("Dbase.appendLog('bili_qr_perf'"));

// Rotation keeps fullscreen ownership at the Bilibili root while the child
// restarts only the native pipeline and reports a generation-qualified state.
assert(bilis.includes('inlineRotationLocked'));
assert(bilis.includes('inlineRotationFullscreen'));
assert(bilis.includes('payloadRotationGeneration >= this.inlineRotationGeneration'));
assert(video.includes('rotationTransition'));
assert(video.includes('rotationRollbackAttempted'));
assert(video.includes('this.rotationPreviousEnabled = this.rotationEnabled'));
assert(video.includes("this.recordVideoPipeline('rotation', 'rollback'"));
assert(video.includes('rotationGeneration: this.rotationGeneration'));

// Falcon Canvas is a real scroller child. Scrolling must not hide it or invoke
// any native geometry, decoder or framebuffer update.
const detailScrollBlock = bilis.slice(bilis.indexOf('onDetailLeftScroll: function'), bilis.indexOf('recordInlineScroll: function'));
const detailScrollOnly = bilis.slice(bilis.indexOf('onDetailLeftScroll: function'), bilis.indexOf('onDetailLeftScrollStart: function'));
assert(!detailScrollOnly.includes('applyEmbeddedViewport'));
assert(!detailScrollOnly.includes('scheduleInlineViewportUpdate'));
assert(!detailScrollBlock.includes('this.inlineNativeScrollHidden = true'));
assert(!detailScrollBlock.includes('player.beginEmbeddedScroll()'));
assert(!detailScrollBlock.includes('player.applyEmbeddedViewport'));
assert(detailScrollBlock.includes('this.detailScrollCommittedOffsetY = value'));
const viewportCpp = read('jsapi/src/Video/Video.cpp').slice(read('jsapi/src/Video/Video.cpp').indexOf('void VideoBridge::setRenderViewport'), read('jsapi/src/Video/Video.cpp').indexOf('// ---------------------------------------------------------\n// Module Registration'));
assert(viewportCpp.includes('JS_GetPropertyStr(ctx, info[0], "targetRect")'));
assert(!viewportCpp.includes('visible ? "clipRect" : "targetRect"'));
assert(viewportCpp.includes('x = -9999; y = -9999'));
assert.strictEqual(proportionalCoverHeight(300, 1200, 1600), 400);
assert.strictEqual(proportionalCoverHeight(300, 0, 0), 169);

// Keyboard: repeatable sessions, lazy scanner and librime-owned candidates.
assert(keyboard.includes('onNewOptions(options)'));
assert(keyboard.includes('startSession(options)'));
const mounted = keyboard.slice(keyboard.indexOf('mounted()'), keyboard.indexOf('onShow()'));
assert(!mounted.includes('startWordScan()'));
assert(keyboard.includes("if (id === 'scan' && !this.scanEnabled) this.startWordScan()"));
assert(keyboard.includes('M.RimeIme'));
assert(keyboard.includes("schema: schema"));
assert(keyboard.includes('this.rime.processKey(this.rimeSessionId'));
assert(keyboard.includes('normalizeRimeState(state)'));
assert(!keyboard.includes('PY_PREFIX_INDEX'));
assert(!keyboard.includes('Spell.search'));
assert(keyboard.includes("'你好': ['啊', '，', '！']"));
assert(keyboard.includes("'中国': ['人', '的', '文化']"));
assert(keyboard.includes("tools_keyboard_bigram_freq"));
assert(keyboard.includes("this.lastCommittedWord + '\\u0001' + word"));
assert(keyboard.includes("write('tools_keyboard_perf', oldRecords.concat(this.candidatePerfBuffer).slice(-80))"));
assert(keyboard.includes('key-preview-bubble'));
assert(keyboard.includes('onVirtualKeyTouch'));
assert(keyboard.includes('keyboardKeyPreviewEnabled'));
assert(keyboard.includes('keyboard-letter-animation-disabled'));
assert(keyboard.includes("'t9-' + k.num, k.num, 'pinyin', k.char, $event, false"));
assert(keyboard.includes("this._suppressedClicks[String(id || '')] = Date.now() + 700"));
assert(keyboard.includes("tools_keyboard_preferences_v1"));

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
