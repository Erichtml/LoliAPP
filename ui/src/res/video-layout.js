// Convert a logical UI rectangle to the physical framebuffer coordinates used by kmssink.
// The media's own videoflip setting must not affect this display-surface rectangle.
export function mapVideoRectToNative(options) {
  const value = options || {};
  const top = Number(value.top) || 0;
  const left = Number(value.left) || 0;
  const width = Math.max(1, Number(value.width) || 1);
  const height = Math.max(1, Number(value.height) || 1);
  const rotation = Number(value.rotation) || 0;
  const xoffset = Number(value.xoffset) || 0;
  const yoffset = Number(value.yoffset) || 0;

  if (rotation === 270) {
    return {
      x: yoffset + top,
      y: xoffset + Math.max(0, (Number(value.screenWidth) || width) - left - width),
      width: height,
      height: width
    };
  }
  if (rotation === 90) {
    return {
      x: yoffset + Math.max(0, (Number(value.screenHeight) || height) - top - height),
      y: xoffset + left,
      width: height,
      height: width
    };
  }
  if (rotation === 180) {
    return {
      x: xoffset + Math.max(0, (Number(value.screenWidth) || width) - left - width),
      y: yoffset + Math.max(0, (Number(value.screenHeight) || height) - top - height),
      width,
      height
    };
  }
  return { x: xoffset + left, y: yoffset + top, width, height };
}

// Media rotation is a user action, not a consequence of source aspect ratio.
// The hardware framebuffer direction is handled separately by mapVideoRectToNative.
export function getMediaRotateFlag(rotationEnabled, isP5Mode) {
  return !isP5Mode && rotationEnabled === true;
}
