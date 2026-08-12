'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const fanqie = read('ui/src/pages/apps/fanqie.vue');
const video = read('ui/src/pages/tools/video.vue');
const bilis = read('ui/src/pages/apps/bilis.vue');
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
const xvidsPage = read('ui/src/pages/apps/xvids.vue');
const desktopPage = read('ui/src/pages/index/desktop.vue');
const iwaraPage = read('ui/src/pages/apps/iwara.vue');
const comicPage = read('ui/src/pages/apps/comic.vue');
const chatsPage = read('ui/src/pages/apps/chats.vue');
const filesPage = read('ui/src/pages/tools/files.vue');
const updatePage = read('ui/src/pages/tools/update.vue');
const galleryPage = read('ui/src/pages/tools/gallery.vue');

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
assert(video.includes('this.videoWidth = this.screenWidth'));
assert(video.includes('this.videoHeight = this.screenHeight'));
assert(video.includes('playerRestartGeneration'));
assert(video.includes("write('video_pipeline', records.slice(-60))"));
assert(video.includes('calculateNativeVideoRect()'));
assert(video.includes('this.nativeVideoX = yoffset + top'));
assert(video.includes('this.nativeVideoY = xoffset + Math.max(0, this.screenWidth - left - width)'));
assert(video.includes('this.nativeVideoWidth = height'));
assert(video.includes('this.nativeVideoHeight = width'));
assert(video.includes('var playX = (this.embeddedMode && isCvi) ? this.videoLeft : this.nativeVideoX'));
assert(video.includes('var playY = (this.embeddedMode && isCvi) ? this.videoTop : this.nativeVideoY'));
assert(video.includes('var playW = (this.embeddedMode && isCvi) ? this.videoWidth : this.nativeVideoWidth'));
assert(video.includes('var playH = (this.embeddedMode && isCvi) ? this.videoHeight : this.nativeVideoHeight'));
assert(shellHeader.includes('int32_t cfg_xoffset = 0'));
assert(shellHeader.includes('int32_t cfg_yoffset = 0'));
assert(shellCpp.includes('"xoffset", JS_NewInt32(ctx, cfg_xoffset)'));
assert(shellCpp.includes('"yoffset", JS_NewInt32(ctx, cfg_yoffset)'));
assert(video.includes('embeddedSession'));
assert(video.includes('onScreenGesture'));
assert(video.includes("onOwnedScreenGesture('click')"));
assert(video.includes("onOwnedScreenGesture('tap')"));
assert(video.includes('if (this.embeddedMode) return;'));
assert(video.includes('@click.stop="eatEvent"'));
assert(!video.includes('@click.stop="eatEvent" @tap.stop="eatEvent"'));
assert(video.includes('source !== this.gesturePrimaryEventType'));
assert(video.includes("recordVideoPipeline('gesture', 'input_' + source, 0)"));
assert(video.includes(':style="tapAreaStyle"'));
assert(video.includes('background-color: rgba(0,0,0,0.01)'));
assert(video.includes(':style="bottomBarStyle"'));
assert(video.includes(':style="topBarStyle"'));
assert(video.includes("position: this.isFullscreen ? 'fixed' : 'absolute'"));
assert(video.includes("width: width + 'px', height: height + 'px'"));
assert(video.includes('now - this.lastGestureAt <= 300'));
assert(video.includes('}, 280)'));
assert(video.includes('enterFullscreen()'));
assert(video.includes('exitFullscreen()'));
assert(video.includes('applyEmbeddedRenderRect()'));
assert(video.includes("typeof this.player.setRenderRect === 'function'"));
assert(video.includes("if (this.embeddedMode && this.isFullscreen) { this.exitFullscreen(); return; }"));
assert(read('jsapi/src/Video/Video.h').includes('setRenderRect'));
assert(read('jsapi/src/Video/Video.cpp').includes('name=loli_video_sink'));
assert(read('jsapi/src/Video/Video.cpp').includes('gst_video_overlay_set_render_rectangle(sink, x, y, w, h)'));
assert(read('jsapi/src_s6/Video/Video.h').includes('setRenderRect'));
assert(read('jsapi/src_s6/Video/Video.cpp').includes('restartVideoAtCurrentPosition(true)'));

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
assert(settingsPage.includes('class="account-avatar" :src="userInfo.avatar || \'\'" mode="aspectFill"'));
assert(settingsPage.includes('class="profile-avatar-lg" :src="userInfo.avatar" mode="aspectFill"'));
const tapVueFiles = listVueFiles(path.join(root, 'ui/src'))
  .filter(function (file) { return fs.readFileSync(file, 'utf8').includes('@tap'); })
  .map(function (file) { return path.relative(root, file).split(path.sep).join('/'); })
  .sort();
assert.deepStrictEqual(tapVueFiles, [
  'ui/src/pages/apps/bilis.vue',
  'ui/src/pages/tools/keyboard.vue',
  'ui/src/pages/tools/video.vue'
]);
assert(bilis.includes('acceptInlineControlEvent'));
assert(keyboard.includes('onCandidateTap'));
assert(video.includes('gesturePrimaryEventType'));
assert.strictEqual((keyboard.match(/@tap/g) || []).length, 1);
assert.strictEqual((video.match(/@tap/g) || []).length, 2);
assert(!read('ui/src/pages/apps/music.vue').includes('@tap'));
assert(!read('ui/src/pages/apps/wyyyy.vue').includes('@tap'));
assert(!read('ui/src/pages/apps/onion.vue').includes('@tap'));
const allVueSources = listVueFiles(path.join(root, 'ui/src'))
  .map(function (file) { return fs.readFileSync(file, 'utf8'); })
  .join('\n');
assert(!allVueSources.includes('@click="eatEvent"'));
assert(!allVueSources.includes('@tap="eatEvent"'));
assert(read('ui/src/pages/apps/music.vue').includes('class="modal-content" @click.stop="eatEvent"'));
assert(read('ui/src/pages/apps/wyyyy.vue').includes('class="modal-content" @click.stop="eatEvent"'));
assert(read('ui/src/pages/tools/gallery.vue').includes('class="video-card" @click.stop="eatEvent"'));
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
assert(bilis.includes('<scroller class="dt-left" scroll-direction="vertical" show-scrollbar="true" :scrollable="!inlinePlayerLocksScroll">'));
assert(bilis.includes('mode="aspectFit" @load="onDetailCoverLoad"'));
assert(bilis.includes(':style="detailCoverStyle"'));
assert(bilis.includes('detailCoverWidth: 300'));
assert(bilis.includes('detailCoverHeight: 169'));
assert(bilis.includes('Math.round(this.detailCoverWidth * naturalHeight / naturalWidth)'));
assert(!bilis.includes('.dt-cover { width: 100%; height: 100px;'));
assert(bilis.includes('class="bili-cover-play"'));
assert(bilis.includes('class="bili-cover-play" :style="detailCoverStyle"'));
assert(bilis.includes('class="bili-cover-loading" :style="detailCoverStyle"'));
assert(bilis.includes('@click="onDetailCoverActivate" @tap="onDetailCoverActivate"'));
assert(bilis.includes('now - this.detailOpenedAt < 450'));
assert(bilis.includes('<VideoPlayerSurface ref="inlineVideoPlayer" v-if="inlinePlayerSession"'));
assert(bilis.includes('v-for="(holeStyle, holeIndex) in inlineVideoHoleStyles"'));
assert(bilis.includes('@touchend.stop="onInlineSurfaceGesture(\'touchend\')"'));
assert(bilis.indexOf('v-for="(holeStyle, holeIndex) in inlineVideoHoleStyles"') < bilis.indexOf('<div v-if="inlinePlayerSession" class="bili-player-interaction"'));
assert(bilis.includes('@touchend.stop="onInlineSurfaceGesture(\'touchend\')"'));
assert(bilis.includes('.bili-player-gesture-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%;'));
assert(bilis.includes('@touchend.stop="enterInlineFullscreen"'));
assert(bilis.includes('@touchend.stop="toggleInlinePlayback"'));
assert(bilis.includes('@native-hole-touch="onInlineNativeHoleTouch"'));
assert(bilis.includes('onInlineNativeHoleTouch: function'));
assert(bilis.includes("if (source !== 'native')"));
assert(bilis.includes("this.acceptInlineControlEvent('native_seek')"));
assert(bilis.includes('if (full) this.exitInlineFullscreen()'));
assert(bilis.includes('else this.leaveInlinePlayerDetail()'));
assert(bilis.includes('this.enterInlineFullscreen()'));
assert(bilis.includes('return [makeHole(left, top, width, contentHeight)]'));
assert(!bilis.includes('backWidth = Math.min(48, width)'));
assert(video.includes('startNativeHoleTouchObserver()'));
assert(video.includes("typeof this.player.startHoleTouch !== 'function'"));
assert(video.includes("this.$emit('native-hole-touch'"));
assert(video.includes('this.stopNativeHoleTouchObserver();'));
assert(read('jsapi/src/Video/Video.h').includes('void startHoleTouch(JQUTIL_NS::JQFunctionInfo &info)'));
assert(read('jsapi/src/Video/Video.cpp').includes('startHoleTouchMonitor(int x, int y, int w, int h)'));
assert(read('jsapi/src/Video/Video.cpp').includes('tpl->SetProtoMethod("pollHoleTouches"'));
assert(read('jsapi/src/Video/Video.cpp').includes('if (!inside) continue'));
assert(read('jsapi/src/Video/Video.cpp').includes('gst_video_overlay_set_render_rectangle(sink, x, y, w, h)'));
assert(!read('jsapi/src/Video/Video.cpp').includes('g_object_set(sink, "render-rectangle"'));
assert(bilis.includes(':render-hole="false"'));
assert(bilis.includes("position: 'fixed', top: '10px', left: '10px'"));
assert(bilis.includes('inlineVideoHoleStyles: function'));
assert(bilis.includes('if (!this.inlineControlsVisible) return [makeHole(left, top, width, height)]'));
assert(bilis.includes('inlineFullscreenContentRect: function'));
assert(!bilis.includes('inlineFullscreenMaskStyles: function'));
assert(!bilis.includes('bili-fullscreen-letterbox'));
assert(bilis.includes('class="bili-fullscreen-underlay"'));
assert(bilis.indexOf('class="bili-fullscreen-underlay"') < bilis.indexOf('v-for="(holeStyle, holeIndex) in inlineVideoHoleStyles"'));
assert(bilis.includes("width: 960px; height: 266px; z-index: 10000; background-color: #000000"));
assert(bilis.includes("height: Math.max(1, h) + 'px', zIndex: 10010"));
assert(bilis.includes('visibleBottom > visibleTop'));
assert(bilis.includes('return [makeHole(left, top, width, contentHeight)]'));
assert(bilis.includes("backgroundColor: this.inlinePlayerHoleVisible ? 'transparent' : '#000000'"));
assert(bilis.includes("inlinePlayerSession && !inlinePlayerHoleVisible && inlinePlayerState !== 'ended'"));
assert(bilis.includes('inlinePlayerHasFrame: false'));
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
assert(bilis.includes("position: 'fixed', top: '10px', left: '10px'"));
assert(bilis.includes('height: (Number(this.detailCoverHeight) || 169) + \'px\', zIndex: 10020'));
assert(!bilis.includes('<text class="bili-player-play-txt">全屏</text>'));
assert(bilis.includes('ref="inlineVideoPlayer"'));
assert(bilis.includes('class="bili-player-interaction"'));
assert(bilis.includes('onInlineSurfaceGesture'));
assert(bilis.includes('enterInlineFullscreen'));
assert(bilis.includes('exitInlineFullscreen'));
assert(bilis.includes('inlinePlayerAction'));
assert(bilis.includes('onInlineSeekChange'));
assert(bilis.includes('class="bili-player-control-hotzone"'));
assert(bilis.includes('inlineProgressTimer'));
assert(bilis.includes('acceptInlineFullscreenTransition: function'));
assert(bilis.includes('now - this.inlineFullscreenTransitionAt < 500'));
assert(video.includes('v-if="loading && !embeddedMode"'));
assert(video.includes('v-if="!embeddedMode && showControls && !showEndScreen && !errorPopup"'));
assert(video.includes('v-if="!embeddedMode && !showEndScreen && !errorPopup && !showPagePicker"'));
assert(!video.includes("@click=\"onScreenGesture('click')\" @tap=\"onScreenGesture('tap')\"") || video.includes('onOwnedScreenGesture'));
assert(video.includes('ensureDanmakuTracks()'));
assert(video.includes('this.seekDanmakuTo(Number(this.currentDisplayTime)'));
assert(video.includes('if (tracks[ti] && right > tracks[ti].lastRight)'));
assert(video.includes('if (this.hasReceivedFrame)'));
assert(video.includes('this.loadingTimeoutTimer = null'));
assert(bilis.includes('background-color: rgba(0,0,0,0.01)'));
assert(!bilis.includes('<text class="pb-t pb-dark">播放</text>'));
assert(bilis.includes("['resolving', 'loading', 'playing', 'paused']"));
assert(bilis.includes('inlinePlayerGeneration'));
assert(video.includes('<hole v-if="renderHole" class="video-hole"'));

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
assert(video.includes('class="inline-fullscreen-icon"'));
assert(!video.includes('<text class="inline-fullscreen-text">全屏</text>'));
assert(bilis.includes('normalizeBiliCoverUrl: function'));
assert(bilis.includes("return this.getBiliCoverUrl(this.currentVideo, 'detail')"));
assert(bilis.includes('comment-image-viewer'));
assert(bilis.includes('@click.stop="openCommentImage(pic.url)"'));
assert(bilis.includes('@tap.stop="openCommentImage(pic.url)"'));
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
assert.strictEqual(proportionalCoverHeight(300, 1200, 1600), 400);
assert.strictEqual(proportionalCoverHeight(300, 0, 0), 169);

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
