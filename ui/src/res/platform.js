/**
 * platform.js — 设备平台运行时识别
 *
 * 更新流程 / 视频 / 桌面差异逻辑统一从这里获取"当前设备是什么平台"，
 * 不再依赖 build 期注入的 isCvi 常量（误配 isCvi 会导致 CVI 设备拿到 RK 更新包）。
 *
 * 平台定义：
 *   rk   — RK 系列（aarch64，内核对 Rockchip）
 *   cvi  — CVITEK 32 位（armv7，glibc）
 *   cvia — CVITEK 32 位（armv7，uclibc）
 *
 * 优先级：uname -m（架构硬证据）→ /proc/cpuinfo（SoC 指纹）→ 构建期常量兜底。
 */

import { isCvi, clib } from './version.js';

let cachedPlatform = null;   // '' = 未确定
let detectionPromise = null;

function sanitizeExecOutput(out) {
  if (out === undefined || out === null) return '';
  if (typeof out === 'string') return out;
  if (typeof out === 'object') {
    if (typeof out.output === 'string') return out.output;
    if (typeof out.stdout === 'string') return out.stdout;
    if (typeof out.text === 'string') return out.text;
  }
  return String(out);
}

function getBridgeShell() {
  try {
    let M = null;
    try { M = require('bridge'); } catch (e) {}
    if (!M && typeof bridge !== 'undefined') M = bridge;
    if (!M) return null;
    const shell = M.Shell || (M.default && M.default.Shell) || null;
    return shell;
  } catch (e) {
    return null;
  }
}

function execSyncSafe(shell, cmd) {
  if (!shell || typeof shell.exec !== 'function') return '';
  try {
    return sanitizeExecOutput(shell.exec(cmd));
  } catch (e) {
    return '';
  }
}

/** 纯字符串匹配：文件名/标记是否属于该平台（精确段匹配，防 cvi 误匹配 cvia） */
export function platformMatches(name, platform) {
  if (!name || !platform) return false;
  const text = String(name).toLowerCase();
  const re = new RegExp('(^|[^a-z0-9])' + String(platform).toLowerCase() + '([^a-z0-9]|$)');
  return re.test(text);
}

/** 从构建期常量推导平台（仅作兜底） */
export function platformFromBuildConstants() {
  if (!isCvi) return 'rk';
  return clib === 'uclibc' ? 'cvia' : 'cvi';
}

/**
 * 同步本地探测（不依赖 async），探测失败返回 ''，调用方可回退到 platformFromBuildConstants()。
 */
export function probePlatformSync() {
  if (cachedPlatform) return cachedPlatform;

  const shell = getBridgeShell();
  const uname = String(execSyncSafe(shell, 'uname -m 2>/dev/null')).trim().toLowerCase();

  // aarch64 = RK 硬件（CVI 全线 32 位）
  if (uname.indexOf('aarch64') !== -1 || uname.indexOf('arm64') !== -1) {
    cachedPlatform = 'rk';
    return cachedPlatform;
  }

  const is32bitArm = !uname || uname.indexOf('arm') !== -1 || uname.indexOf('v7') !== -1;

  // SoC 指纹
  const cpuinfo = String(execSyncSafe(shell, 'cat /proc/cpuinfo 2>/dev/null')).toLowerCase();
  const machine = String(execSyncSafe(shell, 'cat /etc/machine-id 2>/dev/null; cat /sys/firmware/devicetree/base/model 2>/dev/null; cat /proc/device-tree/model 2>/dev/null')).toLowerCase();

  const combined = cpuinfo + '\n' + machine;

  if (/rockchip|rk33|rk35|rk2|px30|rk1808|rk3326|rk3399|rk3566|rk3568|rk3576/.test(combined)) {
    cachedPlatform = 'rk';
    return cachedPlatform;
  }
  // CVITEK / Sigmastar 家族（cvi / cvia）
  if (is32bitArm) {
    if (/cvitek|cv18|cv181|cv182|cv183|cv2|sigmastar|ssd2|ssd20|ssd21|cv181x/.test(combined) || !combined) {
      cachedPlatform = clib === 'uclibc' ? 'cvia' : 'cvi';
      return cachedPlatform;
    }
  }
  // 32 位 ARM 且无法识别 SoC：按构建期常量兜底（若标识 cvi 则维持 cvi 族，绝不落到 rk）
  if (is32bitArm && !isCvi) {
    cachedPlatform = 'cvi';
    return cachedPlatform;
  }

  cachedPlatform = '';
  return cachedPlatform;
}

/**
 * 异步获取设备平台（带缓存）。失败时回退构建期常量。
 * @returns {Promise<string>} 'rk' | 'cvi' | 'cvia'
 */
export function resolveDevicePlatform() {
  if (cachedPlatform) return Promise.resolve(cachedPlatform);
  if (detectionPromise) return detectionPromise;

  detectionPromise = new Promise((resolve) => {
    try {
      const probed = probePlatformSync();
      if (probed) {
        cachedPlatform = probed;
        resolve(cachedPlatform);
        return;
      }
    } catch (e) {}
    cachedPlatform = platformFromBuildConstants();
    resolve(cachedPlatform);
  }).then((platform) => {
    detectionPromise = null;
    return platform;
  });

  return detectionPromise;
}

/** 同步取平台：先运行时探测，探测失败用构建期常量。 */
export function getDevicePlatformSync() {
  const probed = probePlatformSync();
  return probed || platformFromBuildConstants();
}

/** 平台显示名 */
export function platformLabel(platform) {
  if (platform === 'cvi') return 'cvi (CVITEK)';
  if (platform === 'cvia') return 'cvi (CVITEK uclibc)';
  if (platform === 'rk') return 'rk (Rockchip)';
  return platform || 'unknown';
}