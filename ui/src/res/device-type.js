import { deviceType } from './version.js';

// A 系列的旧构建名 cva 只在打包命令中兼容；运行时统一使用 rka。
export function normalizeDeviceType(value) {
  var type = String(value || '').trim().toLowerCase();
  return type === 'rk' || type === 'cvi' || type === 'rka' ? type : '';
}

export function currentDeviceType() {
  return normalizeDeviceType(deviceType) || 'rk';
}

export function appVersionForDevice(manifest, type) {
  var target = normalizeDeviceType(type) || currentDeviceType();
  if (!manifest || typeof manifest !== 'object') return '';
  var versions = manifest.versions;
  var value = versions && versions[target];
  if (!value) value = target === 'rk' ? manifest.version : manifest['version_' + target];
  if (!value && target === 'rka') value = manifest.version_cva;
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

export function appPackageNameForDevice(version, type, manifest) {
  var target = normalizeDeviceType(type) || currentDeviceType();
  var safeVersion = String(version || '').trim();
  if (!/^\d+\.\d+\.\d+$/.test(safeVersion)) return '';
  // X 系列沿用线上 loli_v 文件名；打包工具同时产出 rk_v 别名。
  var legacyA = target === 'rka' && manifest && !manifest.version_rka &&
    !(manifest.versions && manifest.versions.rka) && manifest.version_cva;
  return (target === 'rk' ? 'loli_v' : legacyA ? 'cva_v' : target + '_v') + safeVersion + '.amr';
}

export function isNewerAppVersion(candidate, installed) {
  var next = String(candidate || '').split('.').map(Number);
  var current = String(installed || '').split('.').map(Number);
  if (next.length !== 3 || current.length !== 3 ||
      next.some(function (part) { return !Number.isInteger(part) || part < 0; }) ||
      current.some(function (part) { return !Number.isInteger(part) || part < 0; })) return false;
  for (var i = 0; i < 3; i++) {
    if (next[i] !== current[i]) return next[i] > current[i];
  }
  return false;
}

export function chatyDeviceSuffix(type) {
  return '_' + (normalizeDeviceType(type) || currentDeviceType());
}
