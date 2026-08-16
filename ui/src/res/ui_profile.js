import { nativeTarget } from './version.js';

const Y07_PLATFORM = 'rk3562-y07';
const PORTRAIT_DESIGN_WIDTH = 360;
const FALCON_LOGICAL_WIDTH = 936;

export const Y07_PORTRAIT_METRICS = Object.freeze({
  designWidth: PORTRAIT_DESIGN_WIDTH,
  safeTop: 32,
  safeBottom: 32,
  safeLeft: 16,
  safeRight: 16,
  cornerSize: 32,
  leftGestureInset: 12,
  bottomGestureInset: 16,
  appBarHeight: 56,
  bottomNavigationHeight: 64,
  minimumTouchTarget: 48,
  pagePadding: 16,
  compactGap: 8,
  regularGap: 12,
  cardRadius: 16
});

function finite(value, fallback) {
  var number = Number(value);
  return isFinite(number) && number > 0 ? number : fallback;
}

export function isY07PortraitScreen(screenInfo) {
  var source = screenInfo || {};
  var platform = String(source.platform || '');
  var width = finite(source.width, 0);
  var height = finite(source.height, 0);
  var targetMatches = nativeTarget === 'y07';
  var platformMatches = platform === Y07_PLATFORM;
  if (!targetMatches && !platformMatches) return false;
  if (!(width > 0) || !(height > 0)) return true;
  return height > width;
}

// Keep product-facing names separate from stable firmware/build identifiers.
// The y07 SKU remains part of Falcon rotation and native packaging, while its
// public product family name is Space.
export function platformDisplayName(platform, target) {
  var runtimePlatform = String(platform || '');
  var nativeBuildTarget = String(target || nativeTarget || '');
  if (runtimePlatform === Y07_PLATFORM || nativeBuildTarget === 'y07') return 'Space';
  if (runtimePlatform === 'rk3562-x7' || nativeBuildTarget === 'x7') return 'X7';
  if (runtimePlatform === 'cvi-s6' || nativeBuildTarget === 's6') return 'S6';
  return '未知设备';
}

export function createUiProfile(screenInfo) {
  var source = screenInfo || {};
  var width = finite(source.width, nativeTarget === 'y07' ? 568 : 960);
  var height = finite(source.height, nativeTarget === 'y07' ? 1210 : 266);
  var portrait = isY07PortraitScreen(source);
  if (!portrait) {
    return {
      formFactor: 'wide-landscape',
      platform: String(source.platform || 'unknown'),
      width: width,
      height: height,
      designWidth: Math.max(width, height),
      designHeight: Math.min(width, height),
      scale: 1,
      safeInsets: { top: 0, bottom: 0, left: 0, right: 0 },
      minimumTouchTarget: 44,
      cameraBaseRotation: 0,
      videoFullscreenOrientation: 'landscape'
    };
  }

  var designHeight = Math.max(1, Math.round(PORTRAIT_DESIGN_WIDTH * height / width));
  return {
    formFactor: 'compact-portrait',
    platform: Y07_PLATFORM,
    width: width,
    height: height,
    designWidth: PORTRAIT_DESIGN_WIDTH,
    designHeight: designHeight,
    scale: width / PORTRAIT_DESIGN_WIDTH,
    logicalWidth: FALCON_LOGICAL_WIDTH,
    logicalHeight: Math.max(1, Math.round(designHeight * FALCON_LOGICAL_WIDTH / PORTRAIT_DESIGN_WIDTH)),
    logicalScale: FALCON_LOGICAL_WIDTH / PORTRAIT_DESIGN_WIDTH,
    safeInsets: {
      top: Y07_PORTRAIT_METRICS.safeTop,
      bottom: Y07_PORTRAIT_METRICS.safeBottom,
      left: Y07_PORTRAIT_METRICS.safeLeft,
      right: Y07_PORTRAIT_METRICS.safeRight
    },
    cornerSize: Y07_PORTRAIT_METRICS.cornerSize,
    systemGestureInsets: {
      left: Y07_PORTRAIT_METRICS.leftGestureInset,
      bottom: Y07_PORTRAIT_METRICS.bottomGestureInset
    },
    minimumTouchTarget: Y07_PORTRAIT_METRICS.minimumTouchTarget,
    cameraBaseRotation: 180,
    videoFullscreenOrientation: 'landscape',
    cornerStrategy: 'full-bleed-background-safe-controls'
  };
}

export function y07StaticProfile() {
  return createUiProfile({ platform: Y07_PLATFORM, width: 568, height: 1210 });
}

export function profileDp(profile, value) {
  var source = profile || y07StaticProfile();
  return Math.round(Number(value || 0) * finite(source.logicalScale, 1));
}

export function safeControlRect(profile, orientation) {
  var source = profile || y07StaticProfile();
  var width = finite(source.designWidth, PORTRAIT_DESIGN_WIDTH);
  var height = finite(source.designHeight, 767);
  var safe = source.safeInsets || Y07_PORTRAIT_METRICS;
  if (orientation === 'landscape') {
    var landscapeWidth = Math.max(width, height);
    var landscapeHeight = Math.min(width, height);
    var corner = Number(source.cornerSize || Y07_PORTRAIT_METRICS.cornerSize);
    return {
      left: corner,
      top: 16,
      width: Math.max(1, landscapeWidth - corner * 2),
      height: Math.max(1, landscapeHeight - 32)
    };
  }
  return {
    left: Number(safe.left || 0),
    top: Number(safe.top || 0),
    width: Math.max(1, width - Number(safe.left || 0) - Number(safe.right || 0)),
    height: Math.max(1, height - Number(safe.top || 0) - Number(safe.bottom || 0))
  };
}

export function rectIntersectsCornerExclusion(rect, profile) {
  var source = profile || y07StaticProfile();
  var r = rect || {};
  var left = Number(r.left || 0);
  var top = Number(r.top || 0);
  var right = left + Number(r.width || 0);
  var bottom = top + Number(r.height || 0);
  var width = Number(source.designWidth || 360);
  var height = Number(source.designHeight || 767);
  var corner = Number(source.cornerSize || 32);
  var intersects = function (x1, y1, x2, y2) {
    return right > x1 && left < x2 && bottom > y1 && top < y2;
  };
  return intersects(0, 0, corner, corner) ||
    intersects(width - corner, 0, width, corner) ||
    intersects(0, height - corner, corner, height) ||
    intersects(width - corner, height - corner, width, height);
}
