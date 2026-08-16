'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const geometrySource = read('ui/src/res/video_geometry.js');
const loadGeometry = new Function(
  geometrySource.replace(/export function /g, 'function ') +
  '\nreturn { logicalToNativeVideoRect, nativeToLogicalVideoRect, logicalToNativePoint, nativeToLogicalPoint, calculateFalconDesignViewport, portraitPointToLandscape };'
);
const geometry = loadGeometry();

const y07LandscapeVideo = {
  width: 1210,
  height: 568,
  rotation: 90,
  xoffset: 0,
  yoffset: 0
};

assert.deepStrictEqual(
  geometry.logicalToNativeVideoRect({ left: 0, top: 0, width: 1210, height: 568 }, y07LandscapeVideo),
  { x: 0, y: 0, width: 568, height: 1210 }
);
assert.deepStrictEqual(
  geometry.logicalToNativeVideoRect({ left: 100, top: 50, width: 600, height: 337 }, y07LandscapeVideo),
  { x: 181, y: 100, width: 337, height: 600 }
);
assert.deepStrictEqual(
  geometry.nativeToLogicalVideoRect({ left: 181, top: 100, width: 337, height: 600 }, y07LandscapeVideo),
  { left: 100, top: 50, width: 600, height: 337 }
);

[
  { x: 0, y: 0 },
  { x: 1210, y: 0 },
  { x: 0, y: 568 },
  { x: 1210, y: 568 },
  { x: 605, y: 284 }
].forEach(point => {
  const nativePoint = geometry.logicalToNativePoint(point, y07LandscapeVideo);
  const roundTrip = geometry.nativeToLogicalPoint(nativePoint, y07LandscapeVideo);
  assert(Math.abs(roundTrip.x - point.x) < 0.001);
  assert(Math.abs(roundTrip.y - point.y) < 0.001);
});

assert.deepStrictEqual(
  geometry.calculateFalconDesignViewport(568, 1210, 936, true),
  { width: 936, height: 1994, scale: 568 / 936 }
);
assert.deepStrictEqual(geometry.portraitPointToLandscape({ x: 0, y: 0 }, 936), { x: 0, y: 935 });
assert.deepStrictEqual(geometry.portraitPointToLandscape({ x: 936, y: 1994 }, 936), { x: 1994, y: 0 });
assert.deepStrictEqual(geometry.portraitPointToLandscape({ x: 468, y: 997 }, 936), { x: 997, y: 468 });

const shellCpp = read('jsapi/src/Shell/Shell.cpp');
const shellHeader = read('jsapi/src/Shell/Shell.h');
const videoSurface = read('ui/src/components/video/VideoSurface.vue');
const cmake = read('jsapi/CMakeLists.txt');
const patcher = read('tools/patch_aiot_toolchain.js');
const audio = read('jsapi/src/Video/Video.cpp');
const packageJson = JSON.parse(read('ui/package.json'));
const calculator = read('ui/src/pages/index/index.vue');
const calculatorButton = read('ui/src/pages/index/calculator/button.vue');
const targetAppConfig = read('tools/with_target_app_config.js');
const falconHost = read('jsapi/src/FalconVideoSurface/FalconVideoSurfaceHost.cpp');
const uiProfile = read('ui/src/res/ui_profile.js');
const settings = read('ui/src/pages/tools/settings.vue');
const portraitMixin = read('ui/src/res/compact_portrait_page.js');
const portraitCss = read('ui/src/styles/y07-portrait.css');
const desktop = read('ui/src/pages/index/desktop.vue');
const keyboard = read('ui/src/pages/tools/keyboard.vue');
const camera = read('ui/src/pages/tools/camera.vue');
const reader = read('ui/src/pages/tools/reader.vue');
const bilis = read('ui/src/pages/apps/bilis.vue');
const chatty = read('ui/src/pages/apps/chaty.vue');
const chattyCore = read('ui/src/res/chaty.js');
const qqbot = read('ui/src/pages/apps/qqbot.vue');
const appJson = JSON.parse(read('ui/src/app.json'));

function walkVueFiles(directory) {
  var results = [];
  fs.readdirSync(directory).forEach(function (name) {
    var absolute = path.join(directory, name);
    var stat = fs.statSync(absolute);
    if (stat.isDirectory()) results = results.concat(walkVueFiles(absolute));
    else if (/\.vue$/.test(name)) results.push(absolute);
  });
  return results;
}

assert(shellCpp.includes('parseVal("video_direction")'));
assert(shellCpp.includes('"physicalWidth"'));
assert(shellCpp.includes('"physicalHeight"'));
assert(shellCpp.includes('"videoRotation"'));
assert(shellCpp.includes('"platform"'));
assert(shellCpp.includes('rk3562-y07'));
assert(uiProfile.includes("return 'Space'"), 'Y07 must be presented to users as Space');
assert(uiProfile.includes("runtimePlatform === Y07_PLATFORM || nativeBuildTarget === 'y07'"));
assert(settings.includes('产品系列'));
assert(settings.includes('X7、S6 与 Space'));
assert(shellHeader.includes('cfg_video_rotation'));
assert(videoSurface.includes('screenVideoRotation'));
assert(videoSurface.includes('rotation: this.screenVideoRotation'));
assert(videoSurface.includes("this.screenPlatform === 'rk3562-y07'"));
assert(!videoSurface.includes('width: 480, height: 960, rotation: this.screenVideoRotation'));
assert(cmake.includes('LOLI_PLATFORM_RK3562_Y07=1'));
assert(patcher.includes("requestedNativeTarget !== 'y07'"));
assert(patcher.includes("'libjsapi_bridge_' + requestedNativeTarget + '.so'"));
assert(!audio.includes('fileExists("/sys/class/sound/card1")'));
assert(audio.includes('sysdefault:CARD=rockchipaw883xx'));
assert(audio.includes('volume name=loli_audio_volume'));
assert(audio.includes('Pipeline volume synchronized'));
assert(videoSurface.includes('syncPlayerSoftwareVolume'));
assert(videoSurface.includes('callBackVolumeValue'));
assert.strictEqual(packageJson.props.page_rotation_sku.y07.index, 0);
assert.strictEqual(packageJson.props.page_rotation_sku.y07['tools/video'], 270);
assert(calculator.includes("nativeTarget === 'y07'"));
assert(calculator.includes('portraitRows'));
assert(calculator.includes('keyboard-portrait'));
assert(calculatorButton.includes('button-portrait'));
assert(targetAppConfig.includes("target === 'y07' ? 'portrait' : 'landscape'"));
assert(packageJson.scripts['build:prod'].includes('with_target_app_config.js'));
assert(falconHost.includes('supportsFalconSurfaceDimensions(width, height)'));
assert(falconHost.includes('kMaxFalconSurfacePixels = 1920LL * 1080LL'));
assert(!falconHost.includes('width > 1920 || height > 1080'));
assert.strictEqual(packageJson.version, '1.12.109');
assert(uiProfile.includes("formFactor: 'compact-portrait'"));
assert(uiProfile.includes('designWidth: PORTRAIT_DESIGN_WIDTH'));
assert(uiProfile.includes('safeTop: 32') && uiProfile.includes('safeBottom: 32'));
assert(uiProfile.includes('safeLeft: 16') && uiProfile.includes('safeRight: 16'));
assert(uiProfile.includes('cornerSize: 32'));
assert(uiProfile.includes("videoFullscreenOrientation: 'landscape'"));
assert(portraitMixin.includes("return 'y07-' + name"));
assert(portraitMixin.includes('y07SemanticClasses'));
assert(portraitCss.includes('.y07-type-title { font-size:52px'));
assert(portraitCss.includes('.y07-type-body { font-size:42px'));
assert(portraitCss.includes('.y07-type-caption { font-size:34px'));
assert(!portraitCss.includes('.y07-portrait-page .'), 'Falcon drops descendant selectors; portrait rules must use direct runtime classes');
assert(desktop.includes('index 0: 音乐页') || desktop.includes('y07-music-page'));
assert(desktop.includes('y07-lock-page') && desktop.includes('y07-drawer-page'));
assert(desktop.includes('y07DesktopPage: 1'));
assert(desktop.includes('buildY07AppSections'));
assert(desktop.includes('y07-notification-card'));
assert(desktop.includes("onY07PagerTouchStart($event, 'home')"));
assert(desktop.includes("Math.abs(dy) < 120 || Math.abs(dy) < Math.abs(dx) * 1.25"));
assert(desktop.includes("state.zone === 'drawer-scroll'") && desktop.includes('y07DrawerOffset'));
assert(keyboard.includes('keyboard-phone-portrait'));
assert(keyboard.includes("y07Classes('left-panel')"));
assert(keyboard.includes('keyPreviewStyle'));
assert(keyboard.includes('v-if="pinyinBuffer.length > 0 || predictionList.length > 0"'));
assert(camera.includes("nativeTarget === 'y07'"));
assert(camera.includes('getEffectiveRotationDegrees'));
assert(camera.includes('return (platformBase + this.captureRotationIndex * 90) % 360'));
assert(camera.includes("'/dev/video29'") || camera.includes('/dev/video30'));
assert(camera.includes('schedulePreviewStart'));
assert(camera.lastIndexOf('.y07-controls-area {') > camera.indexOf('.controls-area {'));
assert(camera.includes('top: 1661px'));
assert(reader.includes("typeof weex !== 'undefined'"));
assert(!reader.includes('if (!path && weex && weex.config'));
assert(bilis.includes('bili-y07-portrait'));
assert(bilis.includes('this.isY07Portrait ? 2 : 4'));
assert(bilis.includes('var columns = this.isY07Portrait ? 2 : 4'));
assert(bilis.includes('startInitialContentLoad'));
assert(bilis.includes('class="bili-player-gesture-layer"'));
assert(bilis.includes('@click="onInlineSurfaceGesture(\'click\')" @tap="onInlineSurfaceGesture(\'tap\')" @touchstart="onInlineDomTouch(\'down\', $event)"'));
assert(bilis.includes("@touchstart=\"onInlineDomTouch('down', $event)\""));
assert(bilis.includes('point = portraitPointToLandscape(point, this.fullscreenLogicalHeight)'));
assert(bilis.includes('var gestureRect = this.inlinePlayerFullscreen ? this.getInlineTargetRect()'));
assert(bilis.includes(':src="biliCoverPlayIcon" resize="contain"'));
assert(!bilis.includes('mode="aspectFit" @touchstart="toggleInlinePlayback(false)"'));
assert(videoSurface.includes('(this.isCviDevice || this.isY07Device) && this.falconSurfaceReady'));
assert(bilis.includes("style.transform = 'translateX('") && bilis.includes('rotate(90deg)'));
assert(chatty.includes('initializeChatyPage(0)'));
assert(chattyCore.includes("this.ensureChatAndOpen('group'"));
assert(chattyCore.includes('selectChat: function (chat)'));
assert(chatty.includes("compactPortrait ? 'y07-tab-item' : ''"));
assert(chatty.includes("compactPortrait ? 'y07-tab-txt' : ''"));
assert(qqbot.includes("compactPortrait ? 'y07-tab-item' : ''"));
assert(qqbot.includes("compactPortrait ? 'y07-tab-txt' : ''"));
assert(chatty.includes('.y07-c-name { font-size:42px; }'));
assert(chatty.includes('.y07-msg-text { font-size:40px; line-height:56px; }'));

Object.keys(appJson.pages).forEach(function (routeName) {
  var relative = appJson.pages[routeName];
  var source = read('ui/src/' + relative);
  var adapted = source.includes('compactPortrait') || source.includes('isY07Portrait') ||
    source.includes("nativeTarget === 'y07'") || source.includes('VideoSurface');
  assert(adapted, routeName + ' must declare a Y07 portrait/fullscreen adaptation');
});

walkVueFiles(path.join(root, 'ui/src')).forEach(function (absolute) {
  var source = fs.readFileSync(absolute, 'utf8');
  var relative = path.relative(root, absolute);
  assert(!/v-[a-z-]+="[^"]*\s+:class=/.test(source), relative + ' contains a class binding inside a Vue directive');
  assert(!/:[a-z-]+="[^"]*\s+:class=/.test(source), relative + ' contains a class binding inside another binding');
});

console.log('Y07 platform tests passed');
