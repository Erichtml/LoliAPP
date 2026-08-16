function finiteNumber(value, fallback) {
  var number = Number(value);
  return isFinite(number) ? number : fallback;
}

export function clampNumber(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, finiteNumber(value, minimum)));
}

export function normalizeVideoRect(rect) {
  var source = rect || {};
  return {
    left: Math.round(finiteNumber(source.left !== undefined ? source.left : source.x, 0)),
    top: Math.round(finiteNumber(source.top !== undefined ? source.top : source.y, 0)),
    width: Math.max(1, Math.round(finiteNumber(source.width !== undefined ? source.width : source.w, 1))),
    height: Math.max(1, Math.round(finiteNumber(source.height !== undefined ? source.height : source.h, 1)))
  };
}

export function calculateFalconDesignViewport(screenWidth, screenHeight, designWidth, preserveOrientation) {
  var physicalWidth = Math.max(1, finiteNumber(screenWidth, 936));
  var physicalHeight = Math.max(1, finiteNumber(screenHeight, 266));
  if (!preserveOrientation && physicalWidth < physicalHeight) {
    var swap = physicalWidth;
    physicalWidth = physicalHeight;
    physicalHeight = swap;
  }
  var width = Math.max(1, Math.round(finiteNumber(designWidth, 936)));
  return {
    width: width,
    height: Math.max(1, Math.round(physicalHeight * width / physicalWidth)),
    scale: physicalWidth / width
  };
}

// The Y07 app remains portrait while its fullscreen video surface is rotated
// clockwise into a landscape-local coordinate system. Falcon reports DOM
// touches in the unrotated portrait viewport, so invert the same transform
// used by the fullscreen surface.
export function portraitPointToLandscape(point, landscapeHeight) {
  var source = point || {};
  var height = Math.max(1, finiteNumber(landscapeHeight, 1));
  return {
    x: finiteNumber(source.y, 0),
    y: clampNumber(height - finiteNumber(source.x, 0), 0, height - 1)
  };
}

export function containVideoRect(targetRect, sourceWidth, sourceHeight, pixelAspectNumerator, pixelAspectDenominator) {
  var target = normalizeVideoRect(targetRect);
  var frameWidth = Math.max(0, finiteNumber(sourceWidth, 0));
  var frameHeight = Math.max(0, finiteNumber(sourceHeight, 0));
  var parN = Math.max(1, finiteNumber(pixelAspectNumerator, 1));
  var parD = Math.max(1, finiteNumber(pixelAspectDenominator, 1));
  if (!(frameWidth > 0) || !(frameHeight > 0)) return target;

  var displayWidth = frameWidth * parN / parD;
  var fittedWidth = target.width;
  var fittedHeight = Math.max(1, Math.floor(fittedWidth * frameHeight / displayWidth));
  if (fittedHeight > target.height) {
    fittedHeight = target.height;
    fittedWidth = Math.max(1, Math.floor(fittedHeight * displayWidth / frameHeight));
  }
  return {
    left: target.left + Math.floor((target.width - fittedWidth) / 2),
    top: target.top + Math.floor((target.height - fittedHeight) / 2),
    width: fittedWidth,
    height: fittedHeight
  };
}

export function logicalToNativePoint(point, screen) {
  var source = point || {};
  var config = screen || {};
  var x = finiteNumber(source.x !== undefined ? source.x : source.left, 0);
  var y = finiteNumber(source.y !== undefined ? source.y : source.top, 0);
  var screenWidth = Math.max(1, finiteNumber(config.width, 960));
  var screenHeight = Math.max(1, finiteNumber(config.height, 266));
  var rotation = Math.round(finiteNumber(config.rotation, 0));
  var xoffset = Math.max(0, finiteNumber(config.xoffset, 0));
  var yoffset = Math.max(0, finiteNumber(config.yoffset, 0));
  if (rotation === 90) return { x: yoffset + screenHeight - y, y: xoffset + x };
  if (rotation === 270) return { x: yoffset + y, y: xoffset + screenWidth - x };
  if (rotation === 180) return { x: xoffset + screenWidth - x, y: yoffset + screenHeight - y };
  return { x: xoffset + x, y: yoffset + y };
}

export function nativeToLogicalPoint(point, screen) {
  var source = point || {};
  var config = screen || {};
  var x = finiteNumber(source.x !== undefined ? source.x : source.left, 0);
  var y = finiteNumber(source.y !== undefined ? source.y : source.top, 0);
  var screenWidth = Math.max(1, finiteNumber(config.width, 960));
  var screenHeight = Math.max(1, finiteNumber(config.height, 266));
  var rotation = Math.round(finiteNumber(config.rotation, 0));
  var xoffset = Math.max(0, finiteNumber(config.xoffset, 0));
  var yoffset = Math.max(0, finiteNumber(config.yoffset, 0));
  if (rotation === 90) return { x: y - xoffset, y: screenHeight - (x - yoffset) };
  if (rotation === 270) return { x: screenWidth - (y - xoffset), y: x - yoffset };
  if (rotation === 180) return { x: screenWidth - (x - xoffset), y: screenHeight - (y - yoffset) };
  return { x: x - xoffset, y: y - yoffset };
}

export function logicalToNativeVideoRect(rect, screen) {
  var logical = normalizeVideoRect(rect);
  var config = screen || {};
  var screenWidth = Math.max(1, Math.round(finiteNumber(config.width, 960)));
  var screenHeight = Math.max(1, Math.round(finiteNumber(config.height, 266)));
  var rotation = Math.round(finiteNumber(config.rotation, 0));
  var xoffset = Math.max(0, Math.round(finiteNumber(config.xoffset, 0)));
  var yoffset = Math.max(0, Math.round(finiteNumber(config.yoffset, 0)));

  if (rotation === 270) {
    return {
      x: yoffset + logical.top,
      y: xoffset + Math.max(0, screenWidth - logical.left - logical.width),
      width: logical.height,
      height: logical.width
    };
  }
  if (rotation === 90) {
    return {
      x: yoffset + Math.max(0, screenHeight - logical.top - logical.height),
      y: xoffset + logical.left,
      width: logical.height,
      height: logical.width
    };
  }
  if (rotation === 180) {
    return {
      x: xoffset + Math.max(0, screenWidth - logical.left - logical.width),
      y: yoffset + Math.max(0, screenHeight - logical.top - logical.height),
      width: logical.width,
      height: logical.height
    };
  }
  return {
    x: xoffset + logical.left,
    y: yoffset + logical.top,
    width: logical.width,
    height: logical.height
  };
}

export function nativeToLogicalVideoRect(rect, screen) {
  var nativeRect = normalizeVideoRect(rect);
  var config = screen || {};
  var screenWidth = Math.max(1, Math.round(finiteNumber(config.width, 960)));
  var screenHeight = Math.max(1, Math.round(finiteNumber(config.height, 266)));
  var rotation = Math.round(finiteNumber(config.rotation, 0));
  var xoffset = Math.max(0, Math.round(finiteNumber(config.xoffset, 0)));
  var yoffset = Math.max(0, Math.round(finiteNumber(config.yoffset, 0)));
  var nx = nativeRect.left;
  var ny = nativeRect.top;

  if (rotation === 270) {
    return normalizeVideoRect({
      left: screenWidth - (ny - xoffset) - nativeRect.height,
      top: nx - yoffset,
      width: nativeRect.height,
      height: nativeRect.width
    });
  }
  if (rotation === 90) {
    return normalizeVideoRect({
      left: ny - xoffset,
      top: screenHeight - (nx - yoffset) - nativeRect.width,
      width: nativeRect.height,
      height: nativeRect.width
    });
  }
  if (rotation === 180) {
    return normalizeVideoRect({
      left: screenWidth - (nx - xoffset) - nativeRect.width,
      top: screenHeight - (ny - yoffset) - nativeRect.height,
      width: nativeRect.width,
      height: nativeRect.height
    });
  }
  return normalizeVideoRect({
    left: nx - xoffset,
    top: ny - yoffset,
    width: nativeRect.width,
    height: nativeRect.height
  });
}

export function buildVideoGeometry(options) {
  var config = options || {};
  var logicalTarget = normalizeVideoRect(config.logicalTarget);
  var screen = config.screen || {};
  var nativeGeometry = config.nativeGeometry || {};
  var nativeEnvelope = logicalToNativeVideoRect(logicalTarget, screen);
  var logicalVisible = null;
  var nativeVisible = null;
  var valid = !!nativeGeometry.valid;
  var geometrySource = valid ? 'native' : 'fallback';

  if (valid && nativeGeometry.nativeVisible) {
    var visible = nativeGeometry.nativeVisible;
    nativeVisible = {
      x: Math.round(finiteNumber(visible.x !== undefined ? visible.x : visible.left, nativeEnvelope.x)),
      y: Math.round(finiteNumber(visible.y !== undefined ? visible.y : visible.top, nativeEnvelope.y)),
      width: Math.max(1, Math.round(finiteNumber(visible.width, nativeEnvelope.width))),
      height: Math.max(1, Math.round(finiteNumber(visible.height, nativeEnvelope.height)))
    };
    logicalVisible = nativeToLogicalVideoRect(nativeVisible, screen);
    var frameWidth = Math.max(0, finiteNumber(nativeGeometry.frameWidth, 0));
    var frameHeight = Math.max(0, finiteNumber(nativeGeometry.frameHeight, 0));
    if (config.preferReferenceAspect && frameWidth > 0 && frameHeight > 0) {
      var frameCandidate = containVideoRect(
        logicalTarget, frameWidth, frameHeight,
        nativeGeometry.pixelAspectNumerator || 1,
        nativeGeometry.pixelAspectDenominator || 1
      );
      var referenceWidth = Math.max(1, finiteNumber(config.fallbackWidth, logicalTarget.width));
      var referenceHeight = Math.max(1, finiteNumber(config.fallbackHeight, logicalTarget.height));
      var referenceAspect = referenceWidth / referenceHeight;
      var nativeAspect = logicalVisible.width / logicalVisible.height;
      var frameAspect = frameCandidate.width / frameCandidate.height;
      var nativeError = Math.abs(Math.log(Math.max(0.0001, nativeAspect / referenceAspect)));
      var frameError = Math.abs(Math.log(Math.max(0.0001, frameAspect / referenceAspect)));
      if (frameError + 0.01 < nativeError) {
        logicalVisible = frameCandidate;
        nativeVisible = logicalToNativeVideoRect(logicalVisible, screen);
        geometrySource = 'frame_reference';
      }
    }
  } else {
    logicalVisible = containVideoRect(
      logicalTarget,
      config.fallbackWidth || logicalTarget.width,
      config.fallbackHeight || logicalTarget.height,
      1,
      1
    );
    nativeVisible = logicalToNativeVideoRect(logicalVisible, screen);
  }

  return {
    valid: valid,
    logicalTarget: logicalTarget,
    logicalVisible: logicalVisible,
    logicalVisibleLocal: {
      left: logicalVisible.left - logicalTarget.left,
      top: logicalVisible.top - logicalTarget.top,
      width: logicalVisible.width,
      height: logicalVisible.height
    },
    nativeEnvelope: nativeEnvelope,
    nativeVisible: nativeVisible,
    source: geometrySource,
    revision: Math.max(0, Math.round(finiteNumber(nativeGeometry.revision, 0))),
    frameWidth: Math.max(0, Math.round(finiteNumber(nativeGeometry.frameWidth, 0))),
    frameHeight: Math.max(0, Math.round(finiteNumber(nativeGeometry.frameHeight, 0)))
  };
}

export function calculateSwipeSeek(options) {
  var config = options || {};
  var duration = Math.max(0, finiteNumber(config.duration, 0));
  var width = Math.max(1, finiteNumber(config.width, 1));
  var dx = finiteNumber(config.dx, 0);
  var elapsedMs = Math.max(16, finiteNumber(config.elapsedMs, 16));
  var velocityDx = Math.abs(finiteNumber(config.velocityDx, dx));
  var velocityElapsedMs = Math.max(16, finiteNumber(config.velocityElapsedMs, elapsedMs));
  if (!(duration > 0)) return { delta: 0, target: 0, speedFactor: 0, baseRange: 0 };

  var baseRange = Math.min(120000, Math.max(15000, duration * 0.10), duration * 0.25);
  var widthsPerSecond = (velocityDx / width) / (velocityElapsedMs / 1000);
  var speedFactor = clampNumber(0.75 + 0.35 * widthsPerSecond, 0.75, 1.75);
  var maxDelta = Math.min(180000, duration * 0.25);
  var delta = clampNumber((dx / width) * baseRange * speedFactor, -maxDelta, maxDelta);
  var start = clampNumber(config.start, 0, duration);
  return {
    delta: delta,
    target: clampNumber(start + delta, 0, duration),
    speedFactor: speedFactor,
    baseRange: baseRange,
    maxDelta: maxDelta
  };
}

export function swipeActivationThreshold(width) {
  return Math.max(12, Math.min(24, Math.max(1, finiteNumber(width, 1)) * 0.025));
}
