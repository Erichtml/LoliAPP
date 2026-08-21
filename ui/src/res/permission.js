/**
 * permission.js — 权限模型单一事实源（v3 重写）
 *
 * 三类权限：
 *   1. 终端权限（terminal）：普通用户 + 终端能力（开发者选项「开启桌面终端」授予）
 *   2. 隐藏权限（hidden）：普通用户 + 各类隐藏页面权限。通过暗码整体解锁（第2级权限），
 *      解锁后所有隐藏页（浏览器/游戏/漫画等）均可进入、均在桌面显示；超管直通全部。
 *   3. 超管权限（superadmin）：拥有全部权限，桌面 / 终端均可直接使用，
 *      且所有隐藏页面一律在桌面展示；判断依据为设备上存在 /tmp/superadmin 标记文件。
 *
 * 设计约束：
 *   - 超管判定（/tmp/superadmin 文件存在性）只在本文件实现一次，其余页面一律调用
 *     isSuperAdmin() / hasTerminalPermission() / hasHiddenPermission()，禁止散落硬编码。
 *   - 本文件不依赖 gate.js（避免循环依赖）；gate.js 依赖本文件完成身份判定，
 *     因此超管身份天然不会被 gate 的导航拦截阻断。
 *   - bridge 解析多路径兜底，并支持页面显式注入（setPermissionBridge），
 *     确保权限模块与页面组件读到同一份 Dbase/Shell，杜绝「图标显示但判定失败」的分叉。
 */

var SUPERADMIN_MARKER_PATH = '/tmp/superadmin';
var SUPERADMIN_CACHE_TTL_MS = 3000;

var superAdminCache = { value: false, at: 0 };
var bridgeCtx = null;
var dbaseCtx = null;
var shellCtx = null;

// ---------------- bridge 解析（多路径 + 页面注入） ----------------

/**
 * 页面显式注入 bridge 模块（在 initBridge 成功后调用，与页面自身 $Dbase/$Shell 同源）。
 * 注入后立即生效并覆盖自解析缓存，消除「页面读得到配置、权限模块读不到」的分叉。
 */
export function setPermissionBridge(M) {
  if (!M) return;
  bridgeCtx = M;
  dbaseCtx = null;   // 强制重新解析 Dbase/Shell，避免旧缓存
  shellCtx = null;
}

function getBridge() {
  if (bridgeCtx) return bridgeCtx;
  var M = null;
  try { M = require('bridge'); } catch (e) {}
  if (!M && typeof bridge !== 'undefined') M = bridge;
  if (!M && typeof globalThis !== 'undefined' && globalThis.bridge) M = globalThis.bridge;
  if (!M && typeof $falcon !== 'undefined' && $falcon && $falcon.bridge) M = $falcon.bridge;
  // 只缓存成功解析到的模块；解析失败返回 null 时下次重新探测，
  // 避免启动早期 bridge 尚未注入时把 null 永久缓存，导致后续权限判定全部失败
  if (M) bridgeCtx = M;
  return M || bridgeCtx;
}

function getDbase() {
  if (dbaseCtx) return dbaseCtx;
  var M = getBridge();
  if (M) {
    var d = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase)) || null;
    if (d) dbaseCtx = d;
  }
  return dbaseCtx;
}

function getShell() {
  if (shellCtx) return shellCtx;
  var M = getBridge();
  if (M) {
    var s = M.Shell || (M.default && M.default.Shell) || null;
    if (s) shellCtx = s;
  }
  return shellCtx;
}

// 权限判定日志：走 Dbase.appendLog（不受 native 日志等级限制），同键 5 秒内不重复，防高频刷盘。
var lastPermLogAt = {};
function permLog(tag, payload) {
  try {
    var now = Date.now();
    var key = tag + JSON.stringify(payload || {});
    var prev = lastPermLogAt[key];
    if (prev && now - prev < 5000) return;
    lastPermLogAt[key] = now;
    var d = getDbase();
    if (d && typeof d.appendLog === 'function') {
      d.appendLog('permission', tag + ' ' + JSON.stringify(payload || {}));
    }
  } catch (e) {}
}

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

// ---------------- 超管判定 ----------------

/**
 * 超管判定：/tmp/superadmin 文件存在即超管。
 * 带 3 秒短缓存，避免桌面/终端高频调用反复 exec。
 * @param {boolean} [useCache] 传 false 强制重新探测
 */
export function isSuperAdmin(useCache) {
  var now = Date.now();
  if (useCache !== false && superAdminCache.at && now - superAdminCache.at < SUPERADMIN_CACHE_TTL_MS) {
    return superAdminCache.value;
  }
  var found = false;
  try {
    var shell = getShell();
    if (shell && typeof shell.exec === 'function') {
      var out = sanitizeExecOutput(shell.exec('ls ' + SUPERADMIN_MARKER_PATH + ' >/dev/null 2>&1 && echo 1'));
      found = /(^|\n)\s*1\s*($|\n)/.test(out);
    }
  } catch (e) {
    found = false;
  }
  superAdminCache = { value: found, at: now };
  permLog('isSuperAdmin', { found: found, hasShell: !!getShell() });
  return found;
}

/** 强制刷新超管缓存（如创建/删除标记文件后立即生效） */
export function refreshSuperAdminCache() {
  superAdminCache = { value: false, at: 0 };
  return isSuperAdmin(false);
}

// ---------------- 配置读取 ----------------

function readAdaptationConfigs() {
  try {
    var d = getDbase();
    if (d && typeof d.read === 'function') {
      var c = d.read('sys_adaptation_configs');
      return c && typeof c === 'object' ? c : {};
    }
  } catch (e) {}
  return {};
}

function writeAdaptationConfigs(c) {
  try {
    var d = getDbase();
    if (d && typeof d.write === 'function') {
      d.write('sys_adaptation_configs', c || {});
      return true;
    }
  } catch (e) {}
  return false;
}

// ---------------- 终端权限 ----------------

/** 终端权限：超管，或开发者选项已开启「开启桌面终端」（enableShell，truthy 兼容历史存储） */
export function hasTerminalPermission() {
  var superOk = isSuperAdmin();
  if (superOk) {
    permLog('hasTerminalPermission', { allow: true, via: 'superadmin' });
    return true;
  }
  var c = readAdaptationConfigs();
  var allow = !!c.enableShell;
  permLog('hasTerminalPermission', { allow: allow, via: 'enableShell', enableShell: c && c.enableShell, cfgObj: !!c, hasDbase: !!getDbase() });
  return allow;
}

/** 设置终端权限开关（开发者选项调用，与判定同一 Dbase 写入，杜绝读写分叉） */
export function setTerminalPermission(on) {
  try {
    var c = readAdaptationConfigs();
    c.enableShell = !!on;
    var ok = writeAdaptationConfigs(c);
    permLog('setTerminalPermission', { on: !!on, ok: ok });
    return ok;
  } catch (e) {
    return false;
  }
}

// ---------------- 隐藏权限（超管专属，普通用户经 index 暗码令牌进入） ----------------

/**
 * 隐藏权限：仅超管持有（桌面显示隐藏图标 / 桌面直通隐藏页）。
 * 普通用户没有整体隐藏权限：在 index（计算器）输入对应暗码后，
 * 由 gate 颁发一次性令牌直接跳转到该隐藏页（见 index.vue / gate.js）。
 */
export function hasHiddenPermission() {
  var allow = isSuperAdmin();
  permLog('hasHiddenPermission', { allow: allow, via: 'superadmin' });
  return allow;
}

/**
 * 指定隐藏页是否有权从桌面进入：仅超管（桌面不显示隐藏图标给普通用户）。
 * 普通用户进入隐藏页的唯一途径是 index 暗码令牌跳转，不在此判定。
 */
export function hasHiddenPagePermission(page) {
  var allow = isSuperAdmin();
  permLog('hasHiddenPagePermission', { page: page, allow: allow });
  return allow;
}
