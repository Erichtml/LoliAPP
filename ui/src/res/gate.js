/**
 * gate.js — 页面身份鉴权与上下文管理（安全核心，v3 重写）
 *
 * 目标：
 *  1. 每个界面在进入时自动鉴权，不要求每个页面文件写配置（通过 BasePage 统一切入）。
 *  2. 阻止任何外部命令/脚本直接 $falcon.navTo 跳到无权进入的界面（全局 navTo 拦截）。
 *  3. 一次性上下文令牌：admin 页面的合法入口先领令牌，令牌随 nav 载荷传递、进入后即作废。
 *  4. 篡改自检：对注册表做轻量摘要校验，检测到异常时降级拒绝所有受保护入口。
 *
 * 权限模型（三类，判定见 permission.js）：
 *   public   — 所有人可进（不拦截）
 *   hidden   — 隐藏页：隐藏权限整体解锁（第2级，暗码验证后所有隐藏页可用），超管直通
 *   terminal — 终端：超管或开发者选项「开启桌面终端」（enableShell）
 *   admin    — 管理：设置页 admin 口令令牌（或超管）
 *   super    — 超管（/tmp/superadmin 标记文件，见 permission.js）：全部页面直通，不被本 gate 阻断
 */

import {
  isSuperAdmin as checkSuperAdmin,
  hasTerminalPermission as checkTerminalPermission,
  hasHiddenPermission as checkHiddenPermission,
  hasHiddenPagePermission as checkHiddenPagePermission
} from './permission.js';

// ---------------- 权限注册表（唯一事实源） ----------------

const PROTECTED_ROUTES = {
  // 隐藏页（隐藏权限整体解锁，超管直通）
  'apps_webui': 'hidden',       // 浏览器
  'apps_games': 'hidden',       // 游戏中心
  'apps_comic': 'hidden',       // 漫画
  'apps_xvids': 'hidden',       // 暗码页
  'apps_iwara': 'hidden',       // 暗码页
  'apps_browser': 'hidden',     // 浏览器别名（防未授权入口绕过）
  // 终端（终端权限：开发者选项开启或超管）
  'tools_shell': 'terminal',
  // 管理（设置页 admin 口令令牌或超管）
  'tools_admin': 'admin'
};

// 前缀规则：game_* / apps_games_* 共用隐藏页门槛
const PREFIX_RULES = [
  { prefix: 'game_', scope: 'hidden' },
  { prefix: 'apps_games_', scope: 'hidden' }
];

// 隐藏主页面 -> 其子页前缀（暗码单次授权覆盖主页面及其全部子页）
const HIDDEN_CHILDREN_PREFIXES = {
  'apps_games': ['game_', 'apps_games_']
};

/** 计算隐藏路由的根主页面（apps_games 的子页 → apps_games；本身是主页面则返回自身） */
function hiddenRootOf(route) {
  const r = String(route || '');
  if (Object.prototype.hasOwnProperty.call(PROTECTED_ROUTES, r)) return r;
  if (r.indexOf('game_') === 0 || r.indexOf('apps_games_') === 0) return 'apps_games';
  return r;
}

/** 判断 route 是否属于隐藏主页面 root 的体系（root 本身或其子页） */
function hiddenRouteBelongsTo(root, route) {
  const r = String(route || '');
  if (r === root) return true;
  const prefixes = HIDDEN_CHILDREN_PREFIXES[root];
  if (prefixes) {
    for (let i = 0; i < prefixes.length; i++) {
      if (r.indexOf(prefixes[i]) === 0) return true;
    }
  }
  return false;
}

/** 隐藏页单次授权是否有效（未过期且 route 属于该授权体系） */
function hiddenGrantCovers(route) {
  if (!currentHiddenGrant || !currentHiddenGrant.root) return false;
  if (currentHiddenGrant.exp < Date.now()) {
    currentHiddenGrant = null;
    return false;
  }
  return hiddenRouteBelongsTo(currentHiddenGrant.root, route);
}

// 清屏/根入口（任何鉴权失败都退回这里）
const FALLBACK_ROUTE = 'desktop';

// ---------------- 内部状态 ----------------

let navGuardInstalled = false;
let originalNavTo = null;
let pendingNavigation = [];     // [{ route, payload, grantedScope }] — 已放行的待进入跳转队列
let tokenStore = null;          // { [id]: { scope, exp } } — 未消费令牌（仅 admin 用）
let dbaseCtx = null;            // bridge.Datas 缓存
let lastSelfCheckAt = 0;
let selfCheckFailed = false;

// 隐藏页单次授权上下文：暗码令牌进入某隐藏主页面后，其子页面在有效期内可访问。
// 形如 { root: 'apps_games', exp }，root 为该隐藏页主路由。
let currentHiddenGrant = null;

const PENDING_TTL_MS = 10 * 1000;
const TOKEN_TTL_MS = 30 * 1000;
const HIDDEN_GRANT_TTL_MS = 30 * 60 * 1000;  // 隐藏页单次授权有效期 30 分钟

// 注册表指纹（防运行时改写：正常流程绝不允许重新赋值下列常量，检测到变化即拒绝）
let registryFingerprint = null;

function getDbase() {
  if (dbaseCtx) return dbaseCtx;
  try {
    let M = null;
    try { M = require('bridge'); } catch (e) {}
    if (!M && typeof bridge !== 'undefined') M = bridge;
    if (!M && typeof globalThis !== 'undefined' && globalThis.bridge) M = globalThis.bridge;
    if (M) {
      const d = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase)) || null;
      if (d) dbaseCtx = d;
    }
  } catch (e) {}
  return dbaseCtx;
}

// 门禁拦截日志：走 Dbase.appendLog（不受 native 日志等级限制），仅在拦截/拒绝时写入
function gateLog(payload) {
  try {
    const d = getDbase();
    if (d && typeof d.appendLog === 'function') {
      d.appendLog('permission', 'gate ' + JSON.stringify(payload || {}));
    }
  } catch (e) {}
}

// ---------------- 注册表指纹 / 篡改自检 ----------------

function snapshotRegistry() {
  const exactKeys = Object.keys(PROTECTED_ROUTES).sort();
  const exact = [];
  for (let i = 0; i < exactKeys.length; i++) exact.push(exactKeys[i] + '=' + PROTECTED_ROUTES[exactKeys[i]]);
  const prefixes = [];
  for (let i = 0; i < PREFIX_RULES.length; i++) prefixes.push(PREFIX_RULES[i].prefix + '=' + PREFIX_RULES[i].scope);
  return exact.join(',') + '|' + prefixes.join(',');
}

function computeRegistryDigest() {
  let hash = 5381;
  const text = snapshotRegistry();
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash) ^ text.charCodeAt(i);
    hash = hash & 0x7fffffff;
  }
  return hash >>> 0;
}

// 与构建产物绑定的一次性摘要（由本文件源码计算出的固定值，防止运行时被整体替换后仍通过自检）
// 计算方法：对 snapshotRegistry() 做 djb2，结果 0x4cb612d7。
// 任何对注册表的修改都会导致摘要不匹配；如需调整权限，必须同步重算该值。
// 重算命令：node -e "var P=PROTECTED_ROUTES,R=PREFIX_RULES;function s(){var k=Object.keys(P).sort(),e=[];for(var i=0;i<k.length;i++)e.push(k[i]+'='+P[k[i]]);var p=[];for(var j=0;j<R.length;j++)p.push(R[j].prefix+'='+R[j].scope);return e.join(',')+'|'+p.join(',')}var h=5381,t=s();for(var i=0;i<t.length;i++){h=((h<<5)+h)^t.charCodeAt(i);h=h&0x7fffffff}console.log((h>>>0).toString(16))"
const EMBEDDED_REGISTRY_DIGEST = 0x4cb612d7;

function runSelfCheck(force) {
  const now = Date.now();
  if (!force && lastSelfCheckAt && now - lastSelfCheckAt < 10000) return !selfCheckFailed;
  lastSelfCheckAt = now;
  try {
    const digest = computeRegistryDigest();
    const ok = digest === EMBEDDED_REGISTRY_DIGEST;
    if (ok) registryFingerprint = digest;
    else selfCheckFailed = true;
    return ok;
  } catch (e) {
    selfCheckFailed = true;
    return false;
  }
}

// ---------------- 权限查询 ----------------

export function requiredScopeFor(route) {
  const r = String(route || '');
  if (Object.prototype.hasOwnProperty.call(PROTECTED_ROUTES, r)) return PROTECTED_ROUTES[r];
  for (let i = 0; i < PREFIX_RULES.length; i++) {
    if (r.indexOf(PREFIX_RULES[i].prefix) === 0) return PREFIX_RULES[i].scope;
  }
  return null;
}

export function isProtectedRoute(route) {
  return !!requiredScopeFor(route);
}

// ---------------- 身份源（委托 permission.js，超管天然不被 gate 阻断） ----------------

/** 隐藏权限：超管或隐藏权限整体解锁（桌面隐藏类图标可见性用） */
export function isTester(useCache) {
  return checkHiddenPermission();
}

/** 管理员身份：仅超管可直通；非超管一律需设置页 admin 口令令牌（不与隐藏身份挂钩） */
export function isAdmin(useCache) {
  return checkSuperAdmin(useCache);
}

/** 指定隐藏页权限：隐藏权限整体解锁后所有隐藏页可进（与 gate 放行判定同源） */
export function hasHiddenPagePermission(route) {
  return checkHiddenPagePermission(route);
}

/** 超管：/tmp/superadmin 标记文件存在即拥有全部权限（判定见 permission.js） */
export function isSuperAdmin(useCache) {
  return checkSuperAdmin(useCache);
}

/** 终端权限：超管，或开发者选项「开启桌面终端」 */
export function hasTerminalPermission(useCache) {
  return checkTerminalPermission();
}

/** 隐藏权限（同 isTester），供页面统一使用 */
export function hasHiddenPermission(useCache) {
  return checkHiddenPermission();
}

// ---------------- md5（设备侧 md5sum 验证明码） ----------------

function sanitizeSecretInput(input) {
  const s = String(input === undefined || input === null ? '' : input).trim();
  // 允许数字/字母/CJK 与空格；禁止一切 shell 元字符，防命令注入
  if (!s || /[\x00-\x1f\x7f"\\$`;|&<>(){}[\]\#*?!~]/.test(s)) return '';
  return s;
}

function runMd5sum(s) {
  return new Promise((resolve) => {
    try {
      let M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      const shell = M && (M.Shell || (M.default && M.default.Shell));
      if (!shell || typeof shell.exec !== 'function') {
        resolve('');
        return;
      }
      const out = shell.exec('printf \'%s\' "' + s + '" | md5sum');
      let text = '';
      if (typeof out === 'string') text = out;
      else if (out && typeof out === 'object') text = (out.output || out.stdout || out.text || '');
      const m = String(text || '').match(/[0-9a-f]{32}/i);
      resolve(m ? m[0].toLowerCase() : '');
    } catch (e) {
      resolve('');
    }
  });
}

/** 设备端对输入做 md5sum，返回小写十六进制摘要（一次 exec，供批量摘要对比用）。 */
export function hashWithMd5sum(input) {
  const s = sanitizeSecretInput(input);
  if (!s) return Promise.resolve('');
  return runMd5sum(s);
}

/** 设备端执行 md5sum 校验输入是否与期望摘要一致。@returns {Promise<boolean>} */
export function verifyMd5Secret(input, expectedHex) {
  const expected = String(expectedHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  if (!expected || expected.length !== 32) return Promise.resolve(false);
  return hashWithMd5sum(input).then(function (hex) {
    return !!hex && hex === expected;
  });
}

// ---------------- 上下文令牌（仅 admin 用） ----------------

function generateTokenId() {
  return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** 颁发一次性上下文令牌（供合法入口在 navTo 前调用） */
export function issueContextToken(scope) {
  if (!scope) return null;
  try {
    if (!runSelfCheck(false)) return null;
    if (!tokenStore) tokenStore = {};
    const now = Date.now();
    for (const id in tokenStore) {
      if (tokenStore[id] && tokenStore[id].exp < now) delete tokenStore[id];
    }
    const tokenId = generateTokenId();
    tokenStore[tokenId] = { scope: scope, exp: now + TOKEN_TTL_MS };
    return tokenId;
  } catch (e) {
    return null;
  }
}

/** 只读检查令牌（不销毁） */
function peekToken(tokenId) {
  if (!tokenId) return null;
  try {
    if (!tokenStore || !tokenStore[tokenId]) return null;
    const token = tokenStore[tokenId];
    if (!token.exp || token.exp < Date.now()) return null;
    return token.scope;
  } catch (e) {
    return null;
  }
}

/** 销毁令牌（防重放） */
function consumeToken(tokenId) {
  if (!tokenId) return null;
  try {
    if (!tokenStore || !tokenStore[tokenId]) return null;
    const token = tokenStore[tokenId];
    delete tokenStore[tokenId];
    if (!token.exp || token.exp < Date.now()) return null;
    return token.scope;
  } catch (e) {
    return null;
  }
}

// ---------------- 页面进入（BasePage 自动调用） ----------------

/**
 * 页面进入鉴权。由 BasePage.onLoad 自动调用，页面无需任何配置。
 * 判定以实时权限为准（超管/隐藏/终端），admin 走载荷令牌。
 */
export function onPageEnter(pageCtx) {
  try {
    if (selfCheckFailed || !runSelfCheck(false)) {
      // 注册表疑似被篡改：拒绝所有受保护入口并退回桌面
      redirectDenied(pageCtx, '');
      return;
    }
    // 清理过期跳转记录
    const now = Date.now();
    while (pendingNavigation.length > 0 && (pendingNavigation[0].ts || 0) < now - PENDING_TTL_MS) {
      pendingNavigation.shift();
    }
    const nav = pendingNavigation.shift();
    if (!nav) return;
    const route = String(nav.route || '');
    const payload = nav.payload || {};

    const scope = requiredScopeFor(route);
    if (!scope) {
      // 公开页面：放行
      return;
    }

    // 超管直通：/tmp/superadmin 判定在 permission.js，任何受保护页面直接放行
    if (isSuperAdmin()) {
      return;
    }

    // 实时权限判定（与 guardedNavTo 同源）
    if (scope === 'hidden') {
      // 超管直通；普通用户需 index 暗码令牌或已有单次隐藏授权
      if (hasHiddenPermission()) return;
      if (nav.grantedScope === 'hidden') {
        // 刷新单次授权（主页面进入时令牌已消费，此处以导航记录复核）
        if (!currentHiddenGrant || currentHiddenGrant.exp < Date.now()) {
          currentHiddenGrant = { root: hiddenRootOf(route), exp: Date.now() + HIDDEN_GRANT_TTL_MS };
        }
        return;
      }
      const tokenScope = peekToken(payload.__gate || '');
      if (tokenScope === 'hidden') {
        consumeToken(payload.__gate);
        currentHiddenGrant = { root: hiddenRootOf(route), exp: Date.now() + HIDDEN_GRANT_TTL_MS };
        return;
      }
      if (hiddenGrantCovers(route)) return;
    } else if (scope === 'terminal' && hasTerminalPermission()) {
      return;
    } else if (scope === 'admin') {
      const tokenScope = peekToken(payload.__gate || '');
      if (tokenScope === 'admin') {
        consumeToken(payload.__gate);
        return;
      }
      if (nav.grantedScope === 'admin') return;
    }

    // 未授权：退回桌面
    redirectDenied(pageCtx, route);
  } catch (e) {
    // fail-closed：鉴权异常一律按未授权处理，不允许页面不鉴权放行
    try { redirectDenied(pageCtx, ''); } catch (e2) {}
  }
}

function redirectDenied(pageCtx, route) {
  gateLog({ op: 'denied_entry', route: String(route || '') });
  try {
    if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
      $falcon.toast('无权进入该界面');
    }
    if (pageCtx && typeof pageCtx.$page === 'function' && pageCtx.$page() && typeof pageCtx.$page().finish === 'function') {
      pageCtx.$page().finish();
      return;
    }
  } catch (e) {}
  try {
    if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
      originalNavTo && typeof originalNavTo === 'function'
        ? originalNavTo(FALLBACK_ROUTE, { from: 'gate_denied', denied: route })
        : $falcon.navTo(FALLBACK_ROUTE, { from: 'gate_denied', denied: route });
    }
  } catch (e) {}
}

// ---------------- 全局 navTo 拦截 ----------------

/**
 * 安装 $falcon.navTo 全局守卫（app.js onLaunch 调用，全局唯一）。
 * 任何代码（包括外部命令注入的 JS）调用 navTo 进入受保护页面时，必须持有对应权限：
 *   hidden   → 隐藏权限整体解锁（或超管）
 *   terminal → 终端权限（enableShell 或超管）
 *   admin    → 载荷携带有效 admin 令牌（或超管）
 * 否则调用被丢弃并提示。
 */
export function installNavGuard() {
  if (navGuardInstalled) return;
  if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.navTo !== 'function') return;
  try { runSelfCheck(true); } catch (e) {}

  originalNavTo = $falcon.navTo.bind && $falcon.navTo.bind ? $falcon.navTo.bind($falcon) : $falcon.navTo;

  var self = moduleGuardThis();
  $falcon.navTo = function (route, payload) {
    return guardedNavTo(self, route, payload);
  };
  navGuardInstalled = true;
}

function moduleGuardThis() {
  return {
    isSuperAdmin: isSuperAdmin,
    hasTerminalPermission: hasTerminalPermission,
    hasHiddenPermission: hasHiddenPermission,
    hasHiddenPagePermission: hasHiddenPagePermission,
    requiredScopeFor: requiredScopeFor,
    peekToken: peekToken
  };
}

function pushPending(route, payload, grantedScope) {
  pendingNavigation.push({ route: String(route || ''), payload: payload || {}, grantedScope: grantedScope || null, ts: Date.now() });
  if (pendingNavigation.length > 4) pendingNavigation.shift();
}

function guardedNavTo(self, route, payload) {
  const target = String(route || '');
  const scope = self.requiredScopeFor(target);

  if (!scope) {
    // 公开路由：正常放行并记录待进入路由
    pushPending(target, payload);
    return originalNavTo(target, payload || {});
  }

  try {
    if (selfCheckFailed || !runSelfCheck(false)) {
      gateLog({ op: 'self_check_failed', route: target });
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') $falcon.toast('安全校验异常，已拒绝进入');
      return null;
    }
  } catch (e) {
    return null;
  }

  // 0) 超管直通：/tmp/superadmin 判定在 permission.js，任何受保护页面直接放行，不被 gate 阻断
  if (self.isSuperAdmin()) {
    pushPending(target, payload, 'super');
    return originalNavTo(target, payload || {});
  }

  // 1) 隐藏页：仅超管可直通；普通用户必须携带 index 暗码令牌（issueContextToken('hidden')），
  //    令牌进入主页面后授予单次隐藏授权，其子页面（game_* 等）在有效期内可访问。
  if (scope === 'hidden') {
    if (self.hasHiddenPermission()) {
      pushPending(target, payload, 'hidden');
      return originalNavTo(target, payload || {});
    }
    const payloadToken = payload && payload.__gate;
    if (payloadToken) {
      const tokenScope = self.peekToken ? self.peekToken(payloadToken) : null;
      if (tokenScope === 'hidden') {
        consumeToken(payloadToken);
        // 记录隐藏授权根路由：进入 apps_games → root=apps_games（覆盖其全部子页）
        currentHiddenGrant = { root: hiddenRootOf(target), exp: Date.now() + HIDDEN_GRANT_TTL_MS };
        pushPending(target, payload, 'hidden');
        return originalNavTo(target, payload || {});
      }
    }
    // 无令牌但已有单次隐藏授权（主页面 → 子页导航）
    if (hiddenGrantCovers(target)) {
      pushPending(target, payload, 'hidden');
      return originalNavTo(target, payload || {});
    }
    // 无超管、无暗码令牌、无单次授权：拒绝
  } else if (scope === 'terminal' && self.hasTerminalPermission()) {
    pushPending(target, payload, 'terminal');
    return originalNavTo(target, payload || {});
  } else if (scope === 'admin') {
    const payloadToken = payload && payload.__gate;
    if (payloadToken) {
      const tokenScope = self.peekToken ? self.peekToken(payloadToken) : null;
      if (tokenScope === 'admin') {
        consumeToken(payloadToken);
        pushPending(target, payload, 'admin');
        return originalNavTo(target, payload || {});
      }
    }
  }

  // 拒绝
  const checkInfo = {};
  if (scope === 'hidden') { try { checkInfo.hidden = hasHiddenPermission(); } catch (e) { checkInfo.hidden = 'err'; } }
  if (scope === 'terminal') { try { checkInfo.terminal = hasTerminalPermission(); } catch (e) { checkInfo.terminal = 'err'; } }
  if (scope === 'admin') { try { checkInfo.admin = isAdmin(); } catch (e) { checkInfo.admin = 'err'; } }
  gateLog({ op: 'blocked_nav', route: target, scope: scope, checks: checkInfo });
  if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
    $falcon.toast('无权进入该界面');
  }
  try { if (typeof console !== 'undefined') console.warn('[gate] blocked navTo:', target); } catch (e) {}
  return null;
}

/** 供 BasePage 使用：进入公开页后清空等待中的受保护路由（防止残留导致误判） */
export function clearPendingNavigation() {
  pendingNavigation = [];
}

/** 调试/审计：当前页面上下文（不暴露给业务） */
export function _debugContext() {
  let summary = { route: '', scope: '', tokenCount: 0, selfCheckOk: true };
  try {
    summary = {
      route: '',
      scope: '',
      tokenCount: tokenStore ? Object.keys(tokenStore).length : 0,
      selfCheckOk: !selfCheckFailed
    };
  } catch (e) {}
  return summary;
}
