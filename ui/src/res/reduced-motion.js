export const REDUCE_ANIMATIONS_CONFIG_KEY = 'reduceAnimations';

function resolveDbase(source) {
  var candidate = source;
  if (!candidate) {
    try { candidate = require('bridge'); } catch (e) {}
  }
  if (!candidate && typeof globalThis !== 'undefined') {
    candidate = globalThis.bridge || null;
  }
  if (!candidate) return null;
  if (typeof candidate.read === 'function') return candidate;
  return candidate.Datas || candidate.Dbase ||
    (candidate.default && (candidate.default.Datas || candidate.default.Dbase)) || null;
}

export function isReducedMotionEnabled(source) {
  var dbase = resolveDbase(source);
  if (!dbase || typeof dbase.read !== 'function') return false;
  try {
    var configs = dbase.read('sys_adaptation_configs');
    return !!(configs && typeof configs === 'object' && configs[REDUCE_ANIMATIONS_CONFIG_KEY]);
  } catch (e) {
    return false;
  }
}
