// 笔上 QQ · NapCat/OneBot 直连配置（2026-11-08 原创重写）
//
// 设计目标只有一个：**同一个配置，永远只有一份真值**。
//
// 旧实现为了跟固件“写不进去/更新被清”的问题搏斗，堆了 Falcon 存储、
// 原生 Dbase、ob_ws_config、持久文件四层互相补写的自愈网，读写顺序和
// 时机遍布页面与后台引擎，结果是：
//   · 打开设置再原样保存，会用一个空 token 把已存的 token 覆盖掉；
//   · 前台连一次直连，就顺手给后台引擎发 connect，把用户没开的
//     “后台运行模式”悄悄打开，后台又连一条，消息/状态互相打架；
//   · 连接失败时界面只有红点，看不到是地址、令牌还是网络问题。
//
// 新规则很短：
//   写：原生 Dbase 为主（最耐久），Falcon 存储可用就同时写一份，文件层兜底；
//   读：原生 → Falcon → 文件，命中即止，不做“多点开花”的回写；
//   空 token 不覆盖旧 token；地址统一规范化；URL 只追加 access_token。
//
// 文件层是给“更新安装会清 Falcon 存储”兜底的，内容与存储层完全同构。

import { readStored } from './qq-account.js';

export const DIRECT_CHANNEL_KEY = 'ob_custom_channel';
export const DIRECT_WS_CONFIG_KEY = 'ob_ws_config';
export const DIRECT_CHANNEL_FILE = '/userdisk/loli-frame-lab/qq/qqbot-direct-channel.json';

function text(value) {
  return String(value === undefined || value === null ? '' : value).trim();
}

// 固件存储可能回 JSON 字符串；{data}/{value}/{result} 包装层也一并吃掉。
function unwrap(value) {
  if (typeof value === 'string') {
    const raw = value.trim();
    if (!raw) return null;
    const head = raw.charAt(0);
    if (head !== '{' && head !== '[' && head !== '"') return null;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value)) return null;
  if (value.data !== undefined && value.endpoint === undefined && value.wsUrl === undefined) return value.data;
  if (value.value !== undefined && value.endpoint === undefined && value.wsUrl === undefined) return value.value;
  return value;
}

/**
 * 地址规范化（用户只输入 1.2.3.4:3001 也能用）：
 *   · 去掉首尾空白与结尾多余的 `/`；
 *   · 没有协议头时补 `ws://`；
 *   · 只接受 ws/wss + 有主机名的形式，其余返回空串。
 */
export function normalizeDirectEndpoint(raw) {
  let value = text(raw);
  if (!value) return '';
  if (!/^wss?:\/\//i.test(value)) {
    // 明确写了 http(s) 的，按 ws(s) 处理；其余裸地址补 ws://
    value = value.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
    if (!/^wss?:\/\//i.test(value)) value = 'ws://' + value;
  }
  const match = value.match(/^(wss?:\/\/)([^/?#\s]+)([^?#\s]*)([?#][^\s]*)?$/i);
  if (!match) return '';
  const authority = match[2];
  if (!authority || /^\/+$/.test(authority)) return '';
  // 主机名不能只是协议本身；端口可省略。
  if (!/^(\[[0-9a-f:]+\]|[^:/?#]+)(:\d{1,5})?$/i.test(authority)) return '';
  let path = match[3] || '';
  if (path === '/') path = '';
  return (match[1].toLowerCase() + authority + path + (match[4] || '')).replace(/\/+$/, '');
}

// 2026-11-09：裸 ws://IP:7643 在笔端网络必然 10 秒握手超时（直连诊断信标实锤：
// 同一时刻笔能正常访问这台机器的 443，唯独 7643 连不上——笔的 WS 引擎/运营商
// 只稳 443）。网关已在 nginx 加 /qqgw → 127.0.0.1:7643 的 wss 反代，旧地址
// 在这里做一次静默迁移，用户不用重新输。
const LEGACY_ENDPOINTS = {
  'ws://189.24.69.130:7643': 'wss://sq.loliyc.com/qqgw',
  'ws://43.240.127.120:7643': 'wss://sq.loliyc.com/qqgw',
};

export function upgradeDirectEndpoint(endpoint) {
  const normalized = normalizeDirectEndpoint(endpoint);
  if (!normalized) return '';
  const mapped = LEGACY_ENDPOINTS[normalized.toLowerCase()];
  return mapped || normalized;
}

function configFrom(value) {
  const data = unwrap(value);
  if (!data || typeof data !== 'object') return null;
  const endpoint = upgradeDirectEndpoint(data.endpoint);
  if (!endpoint) return null;
  return { endpoint, token: text(data.token) };
}

function readFileConfig(shell) {
  try {
    if (!shell || typeof shell.exec !== 'function') return null;
    const result = shell.exec(`cat ${DIRECT_CHANNEL_FILE} 2>/dev/null`);
    if (!result) return null;
    let raw = '';
    if (typeof result === 'string') raw = result;
    else if (typeof result.output === 'string') raw = result.output;
    else if (typeof result.data === 'string') raw = result.data;
    else if (result.output && typeof result.output.output === 'string') raw = result.output.output;
    if (!raw.trim()) return null;
    return configFrom(raw);
  } catch (_) { return null; }
}

function readVia(store, key) {
  if (!store || typeof store.read !== 'function') return null;
  try { return readStored(store, key); } catch (_) { return null; }
}

function writeVia(store, key, value) {
  if (!store || typeof store.write !== 'function') return false;
  try { return store.write(key, value) !== false; } catch (_) { return false; }
}

function writeFileConfig(shell, config) {
  if (!shell || typeof shell.exec !== 'function') return false;
  try {
    const payload = JSON.stringify({
      endpoint: config.endpoint,
      token: config.token,
      mode: 'direct',
      updatedAt: Date.now(),
    }).replace(/'/g, `'\\''`);
    shell.exec(`mkdir -p /userdisk/loli-frame-lab/qq 2>/dev/null; printf '%s' '${payload}' > ${DIRECT_CHANNEL_FILE} 2>/dev/null`);
    const back = readFileConfig(shell);
    return Boolean(back && back.endpoint === config.endpoint);
  } catch (_) { return false; }
}

/**
 * 读直连配置。参数都允许为空：
 *   store  —— 页面的 $qqDbase（原生优先的组合存储）
 *   native —— 原生 Dbase（有些页面句柄只拿得到原生 store）
 *   shell  —— 宿主 Shell，用于最后兜底的持久文件
 * 找不到返回 null。
 */
export function readDirectConfig({ store = null, native = null, shell = null } = {}) {
  const fromNative = configFrom(readVia(native, DIRECT_CHANNEL_KEY));
  if (fromNative) return fromNative;
  const fromStore = configFrom(readVia(store, DIRECT_CHANNEL_KEY));
  if (fromStore) return fromStore;
  return readFileConfig(shell);
}

/**
 * 保存直连配置。空 token + 同地址时沿用旧 token——这是旧实现踩过的坑：
 * 设置卡回填失败时保存一次，就把已存好的令牌洗成空，之后永远 401。
 * 返回 { config, persisted }，persisted 报告文件层与存储层是否落地。
 */
export function saveDirectConfig({ store = null, native = null, shell = null } = {}, endpoint, token) {
  const normalized = upgradeDirectEndpoint(endpoint);
  if (!normalized) return { config: null, persisted: { store: false, native: false, file: false } };
  let finalToken = text(token);
  if (!finalToken) {
    const previous = readDirectConfig({ store, native, shell });
    if (previous && previous.endpoint === normalized) finalToken = previous.token;
  }
  const config = { endpoint: normalized, token: finalToken };
  const value = { endpoint: config.endpoint, token: config.token, mode: 'direct', updatedAt: Date.now() };

  // 原生优先写（耐久），Falcon 能写就补一份。两者都失败也还有文件层。
  const nativeOk = writeVia(native, DIRECT_CHANNEL_KEY, value);
  const storeOk = writeVia(store, DIRECT_CHANNEL_KEY, value);
  // 聊天页/后台引擎统一认 ob_ws_config：同步刷新，direct 标记必须显式带上。
  const wsOk = writeVia(store, DIRECT_WS_CONFIG_KEY, {
    wsUrl: config.endpoint,
    wsToken: config.token,
    direct: true,
    updatedAt: value.updatedAt,
  });
  if (!wsOk && native && native !== store) {
    writeVia(native, DIRECT_WS_CONFIG_KEY, {
      wsUrl: config.endpoint,
      wsToken: config.token,
      direct: true,
      updatedAt: value.updatedAt,
    });
  }
  const fileOk = writeFileConfig(shell, config);
  return {
    config,
    persisted: { store: storeOk || wsOk, native: nativeOk, file: fileOk },
  };
}

/** 删除直连配置（存储 + 文件），失败返回 false 供界面提示。 */
export function clearDirectConfig({ store = null, native = null, shell = null } = {}) {
  let ok = false;
  if (writeVia(native, DIRECT_CHANNEL_KEY, null)) ok = true;
  if (writeVia(store, DIRECT_CHANNEL_KEY, null)) ok = true;
  if (writeVia(native, DIRECT_WS_CONFIG_KEY, null)) ok = true;
  if (writeVia(store, DIRECT_WS_CONFIG_KEY, null)) ok = true;
  try {
    if (shell && typeof shell.exec === 'function') {
      shell.exec(`rm -f ${DIRECT_CHANNEL_FILE} 2>/dev/null`);
    }
  } catch (_) {}
  return ok;
}

/**
 * 旧配置兼容：只有 ob_ws_config.direct=true + 合法 wsUrl 的老用户，
 * 也能被识别成直连（无需重新保存一次）。
 */
export function readLegacyDirectFromWsConfig(store) {
  const saved = readVia(store, DIRECT_WS_CONFIG_KEY);
  if (!saved || typeof saved !== 'object' || saved.direct !== true) return null;
  const endpoint = upgradeDirectEndpoint(saved.wsUrl);
  if (!endpoint) return null;
  return { endpoint, token: text(saved.wsToken) };
}

/** 连接 URL：保持用户填的地址与已有 query，只补 access_token。 */
export function buildDirectWsUrl(endpoint, token) {
  const base = upgradeDirectEndpoint(endpoint);
  if (!base) return '';
  const tk = text(token);
  if (!tk || /[?&]access_token=[^&]*/i.test(base)) return base;
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'access_token=' + encodeURIComponent(tk);
}

/** 直连连接失败时给人话（设置卡与状态条共用）。 */
export function directStateText(state, message) {
  const detail = text(message);
  switch (String(state || '')) {
    case 'connected': return '已连接';
    case 'connecting': return '正在连接…';
    case 'reconnecting': return '连接断开，正在重连…';
    case 'timeout': return '连接超时' + (detail ? '：' + detail : '');
    case 'auth_error': return '令牌被拒绝：检查 NapCat accessToken / 网关 token 是否一致';
    case 'config_error': return detail || '连接地址无效';
    case 'network_error': return '连不上' + (detail ? '：' + detail : '，检查地址与网络');
    case 'stopped': return '已断开';
    default: return detail || '未连接';
  }
}
