export const IMAGE_EXTENSIONS = Object.freeze([
  '.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.apng', '.gif', '.bmp', '.dib', '.webp', '.svg',
  '.tif', '.tiff', '.tga', '.pcx', '.ico', '.ppm', '.pgm', '.pbm', '.pam', '.pnm',
  '.dds', '.psd', '.exr', '.dpx', '.jp2', '.j2k', '.j2c', '.jpf', '.jpx',
  '.sgi', '.ras', '.fits', '.xbm', '.xpm', '.xwd'
]);

export const DIRECT_IMAGE_EXTENSIONS = Object.freeze([
  '.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.gif', '.bmp', '.dib', '.svg'
]);

export const VIDEO_EXTENSIONS = Object.freeze([
  '.mp4', '.m4v', '.mov', '.qt', '.avi', '.mkv', '.webm', '.wmv', '.asf', '.flv', '.f4v',
  '.mpeg', '.mpg', '.mpe', '.m1v', '.m2v', '.ts', '.m2ts', '.mts', '.vob', '.3gp', '.3g2',
  '.ogv', '.rm', '.rmvb', '.mxf', '.dv', '.amv'
]);

export const AUDIO_EXTENSIONS = Object.freeze([
  '.mp3', '.mp2', '.mp1', '.wav', '.wave', '.w64', '.flac', '.aac', '.m4a', '.m4b', '.m4p',
  '.ogg', '.oga', '.opus', '.wma', '.ape', '.ac3', '.eac3', '.dts', '.tta', '.tak', '.wv',
  '.aiff', '.aif', '.aifc', '.au', '.snd', '.caf', '.ra', '.spx', '.mka', '.mpc', '.mp+',
  '.shn', '.voc', '.awb'
]);

export function extensionOf(value) {
  let normalized = String(value || '').trim().toLowerCase();
  const localPath = normalized.charAt(0) === '/' || /^[a-z]:[\\/]/.test(normalized);
  if (!localPath) {
    const query = normalized.indexOf('?');
    if (query >= 0) normalized = normalized.substring(0, query);
    const hash = normalized.indexOf('#');
    if (hash >= 0) normalized = normalized.substring(0, hash);
  }
  const slash = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
  const dot = normalized.lastIndexOf('.');
  return dot > slash ? normalized.substring(dot) : '';
}

function includesExtension(list, value) {
  return list.indexOf(extensionOf(value)) >= 0;
}

export function isImageFile(value) {
  return includesExtension(IMAGE_EXTENSIONS, value);
}

export function isDirectImageFile(value) {
  return includesExtension(DIRECT_IMAGE_EXTENSIONS, value);
}

export function isVideoFile(value) {
  return includesExtension(VIDEO_EXTENSIONS, value);
}

export function isAudioFile(value) {
  return includesExtension(AUDIO_EXTENSIONS, value);
}

export function classifyMediaFile(value) {
  if (isImageFile(value)) return 'image';
  if (isVideoFile(value)) return 'video';
  if (isAudioFile(value)) return 'audio';
  return '';
}
