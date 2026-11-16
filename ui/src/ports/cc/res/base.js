import { openHostKeyboard, openHostGallery, hostNotify, registerHostBridge } from './loli-host.js';
import { setTimeout, setInterval, clearTimeout, clearInterval } from './runtime-timers.js';
import { isSugarApiUrl } from './bili-membership.js';
import { appid } from './version.js';


// RKA（RV1106/uClibc）线：应用内 libcurl+OpenSSL 一碰 https 即 abort（真机 11-07
// core 证实 SIGABRT），这里把所有云端 URL 静默降级为 http（服务器 80 全通）。
const IS_RKA_LINE = appid === '8001687764241358';
function httpDegrade(u) {
  return IS_RKA_LINE ? String(u).replace(/^https:\/\//, 'http://') : u;
}

function joinUrl(baseUrl, path) {
  return baseUrl + path;
}

function createQueryUrl(baseUrl, queryName, queryValue) {
  return baseUrl + '?' + queryName + '=' + encodeURIComponent(String(queryValue || '').trim());
}

const KEYBOARD_PAGE_ROUTE = 'tools_keyboard';
const KEYBOARD_EVENT_PREFIX = 'tools_keyboard_result_';

let keyboardRequestSeed = 0;
let activeKeyboardSession = null;

function offFalconEvent(eventName, handler) {
  try {
    if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.off === 'function') {
      $falcon.off(eventName, handler);
    }
  } catch (e) {}
}

function normalizeKeyboardText(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    if (typeof value.value === 'string') return value.value;
    if (typeof value.text === 'string') return value.text;
    if (typeof value.data === 'string') return value.data;
    if (typeof value.key === 'string') return value.key;
  }
  if (value === undefined || value === null) return '';
  return String(value);
}

function normalizeKeyboardResultPayload(event) {
  var payload = event && event.data !== undefined ? event.data : event;
  var cancelled = !!(payload && typeof payload === 'object' && payload.cancelled === true);
  var rawValue = payload;

  if (payload && typeof payload === 'object') {
    if (payload.value !== undefined) rawValue = payload.value;
    else if (payload.text !== undefined) rawValue = payload.text;
    else if (payload.data !== undefined) rawValue = payload.data;
    else if (payload.key !== undefined) rawValue = payload.key;
  }

  return {
    cancelled: cancelled,
    value: cancelled ? null : normalizeKeyboardText(rawValue)
  };
}

import { readDesktopActivity } from './activity-status.js';

const NETWORK_ROUTE_MODE_DIRECT = 'direct';
const NETWORK_ROUTE_MODE_CDN_CN2 = 'cdn_cn2';
const NETWORK_ROUTE_MODE_CHONGQING = 'chongqing';

const NETWORK_ROUTE_CONFIG_MAP = {};
NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_DIRECT] = {
  label: '香港三网直连（CN2+CMI+CUG）',
  apiBaseUrl: 'https://api.loliyc.com',
  chatyWsUrl: 'wss://ws.loliyc.com'
};
NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CDN_CN2] = {
  label: '香港电信专线（CDN CN2）',
  apiBaseUrl: 'https://cdn-api.loliyc.com',
  chatyWsUrl: 'wss://cdn-ws.loliyc.com'
};
NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CHONGQING] = {
  label: '重庆电信专线',
  // 2026-11-07：183.66.27.21:10024 已下线（整机失联），ForAPI 迁到
  // 新 43 机 43.240.127.120:65（原 43.248.133.189 同时退役），这里只改接口地址。
  // chaty 同样直连新 43 机：不再经 chaty.loliyc.com→130 的 socat 转发，
  // 笔端直连后 chaty 能看到真实公网 IP，也少一跳。
  apiBaseUrl: 'http://43.240.127.120:65',
  chatyWsUrl: 'ws://43.240.127.120:66/'
};

export const NETWORK_ROUTE_OPTIONS = [
  { value: NETWORK_ROUTE_MODE_DIRECT, label: NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_DIRECT].label },
  { value: NETWORK_ROUTE_MODE_CDN_CN2, label: NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CDN_CN2].label },
  { value: NETWORK_ROUTE_MODE_CHONGQING, label: NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CHONGQING].label }
];

function normalizeNetworkRouteMode() {
  // 固定为重庆线路，其余线路仅作展示且不可切换
  return NETWORK_ROUTE_MODE_CHONGQING;
}

function readStoredNetworkRouteMode() {
  return NETWORK_ROUTE_MODE_CHONGQING;
}

export let ACTIVE_NETWORK_ROUTE_MODE = readStoredNetworkRouteMode();

// Core base URLs
export let API_BASE_URL = '';
export let API_SS_BASE_URL = '';
export let API_V1_BASE_URL = '';

export const AUTH_API_BASE_URL = httpDegrade('https://auth.loliyc.com/api');
// 2026-10-05（临时）：更新分发走自有商店站（旧站 /a/posc 目录布局，
// 契约与静态文件同目录；2026-10-15 域名 loliyo.cc 到期，已迁 sq.loliyc.com）。
// kashic（sq.kashic.cn/p/loliapp）仍是上游事实源，
// 要切回去把这两个常量改回 kashic 地址即可。
export const APP_UPDATE_BASE_URL = httpDegrade('https://sq.loliyc.com/a/posc');
export const APP_UPDATE_FILES_BASE_URL = httpDegrade('https://sq.loliyc.com/a/posc');
// 遗留口径（version.json 与 tools/update.vue 的下载）与静态文件同址。
export const APP_UPDATE_LEGACY_BASE_URL = APP_UPDATE_FILES_BASE_URL;
export const FILES_CLOUD_API_BASE_URL = 'http://192.168.1.66:8000';

// Module API URLs
export let BILI_API_URL = '';
export let FANQIE_API_URL = '';
export let MUSIC_API_URL = '';

export let CHATS_API_URL = '';
export let CHATS_ZIMAGE_URL = '';

export let XVIDS_API_URL = '';
export let IWARA_API_URL = '';

// Chat / websocket URLs
export let CHATY_API_URL = '';
export let CHATY_AVATAR_URL = '';
export let CHATY_WS_URL = '';

export function normalizeChatyAvatarUrl(candidate) {
  var value = typeof candidate === 'string' ? candidate.trim() : '';
  if (!value || /\s/.test(value)) return '';
  var authorityMatch = value.match(/^https:\/\/([^/?#]+)(?:[/?#]|$)/i);
  if (!authorityMatch) return '';
  var authority = authorityMatch[1];
  if (authority.indexOf('@') >= 0 || authority.indexOf('..') >= 0) return '';
  if (!/^(?:\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::[0-9]{1,5})?$/i.test(authority)) return '';
  return value;
}

export function createChatyAvatarProxyUrl(id) {
  var safeId = String(id === undefined || id === null ? '' : id).trim();
  if (!safeId) return '';
  return CHATY_AVATAR_URL + '?cache=' + encodeURIComponent(safeId);
}

export function resolveChatyAvatarUrl(candidates, id) {
  var list = Array.isArray(candidates) ? candidates : [candidates];
  for (var i = 0; i < list.length; i++) {
    var normalized = normalizeChatyAvatarUrl(list[i]);
    if (normalized) return normalized;
  }
  return createChatyAvatarProxyUrl(id);
}

// Auth URLs
export const AUTH_LOGIN_URL = joinUrl(AUTH_API_BASE_URL, '/login');
export const AUTH_GET_URL = joinUrl(AUTH_API_BASE_URL, '/get');
export const AUTH_NAME_SET_URL = joinUrl(AUTH_API_BASE_URL, '/name_set');
// 砂糖会员（2.0.90）：状态查询与笔上兑换（扣砂糖余额）
export const MEMBER_STATUS_URL = joinUrl(AUTH_API_BASE_URL, '/member_status');
export const MEMBER_REDEEM_URL = joinUrl(AUTH_API_BASE_URL, '/member_redeem');

// 砂糖云充值（pay.loliyc.com）：create 走 cookie 鉴权 + device=pc 强制拿二维码；
// order 是公开轮询端点（status 0=待支付 1=成功）
export const PAY_API_BASE_URL = httpDegrade('https://pay.loliyc.com/api');
export const PAY_CREATE_URL = PAY_API_BASE_URL + '/pay/create';
export const PAY_ORDER_URL = PAY_API_BASE_URL + '/order/';

// 砂糖云 STC 网关（AI 酒馆联网版：OpenAI 兼容对话 + 云端同步）
// 鉴权 = 设置页登录的会话 cookie（sys_login_session.cookie）当 Bearer
export const LOGIN_SESSION_KEY = 'sys_login_session';
export const STC_BASE_URL = httpDegrade('https://stc.loliyc.com');
export const STC_API_BASE_URL = STC_BASE_URL + '/v1';
export const STC_USER_INFO_URL = STC_BASE_URL + '/user/info';
export const STC_SYNC_STATE_URL = STC_BASE_URL + '/sync/state';
export const STC_SYNC_PUSH_URL = STC_BASE_URL + '/sync/push';

// Update / app store URLs（version4.json 是服务端生成的契约，其余是静态文件）
export const SHOP_LIST_URL = joinUrl(APP_UPDATE_FILES_BASE_URL, '/shops.json');
export const APP_VERSION2_URL = joinUrl(APP_UPDATE_BASE_URL, '/version4.json');
export const APP_VERSION_INFO_URL = joinUrl(APP_UPDATE_FILES_BASE_URL, '/versionInfo.txt');
export const APP_VERSION_JSON_URL = joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/version.json');

function applyNetworkRouteConfig(mode) {
  var normalizedMode = normalizeNetworkRouteMode(mode);
  var config = NETWORK_ROUTE_CONFIG_MAP[normalizedMode] || NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CHONGQING];

  ACTIVE_NETWORK_ROUTE_MODE = normalizedMode;
  API_BASE_URL = config.apiBaseUrl;
  API_SS_BASE_URL = joinUrl(API_BASE_URL, '/ss');
  API_V1_BASE_URL = joinUrl(API_BASE_URL, '/v1');
  CHATS_API_URL = API_V1_BASE_URL;
  CHATS_ZIMAGE_URL = joinUrl(API_BASE_URL, '/zimage');
  BILI_API_URL = httpDegrade('https://api.loliyc.com');
  FANQIE_API_URL = httpDegrade('https://api.loliyc.com');
  MUSIC_API_URL = httpDegrade('https://api.loliyc.com');
  XVIDS_API_URL = API_BASE_URL;
  IWARA_API_URL = API_BASE_URL;
  CHATY_API_URL = API_BASE_URL;
  // 兜底头像必须全端同源：手机 Chaty 用的是 api.loliyc.com，若按线路取
  // 重庆 183 的 /avatar，两个实例各自随机出图，同一用户两端头像不一致。
  CHATY_AVATAR_URL = httpDegrade('https://api.loliyc.com/avatar');
  CHATY_WS_URL = config.chatyWsUrl.replace(/^wss:/, 'ws:');
}

export function setActiveNetworkRoute(mode) {
  applyNetworkRouteConfig(mode);
  return ACTIVE_NETWORK_ROUTE_MODE;
}

applyNetworkRouteConfig(ACTIVE_NETWORK_ROUTE_MODE);

// ===== 本体内置哔哩页固定线路（2.0.89）=====
// 主人定：LoliAPP 本体的 B 站内容固定走 api.loliyc.com，不随网络线路切换。
// BILI_API_URL 仅被哔哩页（apps/bilis.vue）与内嵌播放器（tools/video.vue）消费，
// chaty/auth 等其余模块走自己的 API_BASE_URL，不受影响。
BILI_API_URL = httpDegrade('https://api.loliyc.com');

// ===== LoliOpen v2 请求层（自 LoliMedia base.js 移植；本体固定官方线、无密钥）=====
// 固定官方线不配 key：lmV2Has 恒 false，哔哩页整体回落免鉴权旧端点（/bili/*），
// 行为等同 LoliMedia 官方线路。函数签名与 LoliMedia 保持一致，bilis.vue 零改动。
const LM_V2_BASE_URL = joinUrl(BILI_API_URL, '/lm/v2');
export function effectiveLmApiKey() { return ''; } // 固定官方线：永不启用 v2 鉴权
export function isBuiltinLmApiKey() { return false; }
export function maskLmApiKey(key) {
  var k = String(key || '');
  if (!k) return '';
  if (k.length <= 14) return k.slice(0, 6) + '…';
  return k.slice(0, 11) + '…' + k.slice(-4);
}

function lmResText(res) {
  var text = '';
  try { text = res && res.text ? res.text() : ((res && (res.body || res._body)) || ''); } catch (e) {}
  return String(text);
}

// ===== 砂糖会员（2.0.90）=====
// api.loliyc.com 已改 cookie 鉴权分级：页面把设置页登录的砂糖 cookie（ck-）
// 经 setSugarCookieProvider 注册进来，所有 api.loliyc.com 请求自动带 X-Sugar-Cookie。
var _sugarCookieProvider = null;

// 兜底读取：页面没注册 provider（或页面拿不到 Dbase / 在注册前就发请求）时，
// 直接经桥的 Datas 读设置页登录落盘的 sys_login_session.cookie。
// 2026-11-06 修：此前只有 bilis.vue 注册，且读的是从未赋值的 this.$Dbase，
// 结果所有 api.loliyc.com 请求都不带 X-Sugar-Cookie，用户明明登录了仍被网关
// 判 40100「请先登录砂糖云」（主人报的「登录了还提示没有登录」）。
function _defaultSugarCookie() {
  try {
    var M = pickBridgeModule();
    if (!M) return '';
    var D = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
    if (!D || typeof D.read !== 'function') return '';
    var s = D.read('sys_login_session');
    return (s && s.cookie) ? String(s.cookie).trim() : '';
  } catch (e) { return ''; }
}
export function setSugarCookieProvider(fn) {
  _sugarCookieProvider = (typeof fn === 'function') ? fn : null;
}
export function getSugarCookie() {
  try {
    if (_sugarCookieProvider) {
      var ck = String(_sugarCookieProvider() || '').trim();
      if (ck) return ck;
    }
  } catch (e) {}
  return _defaultSugarCookie();
}
// 给裸 Fetch 调用点用的便捷头（music.js / onion.vue / assis 的直连请求）。
// 仅注入 X-Sugar-Cookie 一个头，其余头由调用方自己拼。
export function sugarAuthHeaders() {
  var ck = getSugarCookie();
  return ck ? { 'X-Sugar-Cookie': ck } : {};
}

// 包装裸 Fetch 实例（2.0.90）：
// ① 目标是 api.loliyc.com 的请求自动补 X-Sugar-Cookie（第三方域绝不外泄）；
// ② 响应 401/403 且是会员网关信封时回调 onGateError(data)（页面弹提示用）。
// 幂等：已包装过的实例原样返回。
export function wrapSugarFetch(Fetch, onGateError) {
  if (!Fetch || typeof Fetch.fetch !== 'function') return Fetch;
  // 已包装过：只追加错误回调（不同页面各自的提示），仍返回同一个实例
  if (Fetch.__sugarWrapped) {
    if (typeof onGateError === 'function' && Fetch.__sugarHandlers.indexOf(onGateError) < 0) {
      Fetch.__sugarHandlers.push(onGateError);
    }
    return Fetch;
  }
  var handlers = [];
  if (typeof onGateError === 'function') handlers.push(onGateError);
  var wrapper = {
    __sugarWrapped: true,
    __sugarHandlers: handlers,
    fetch: function (url, options) {
      var u = String(url || '');
      var opts = options;
      if (isSugarApiUrl(u)) {
        var ck = getSugarCookie();
        {
          opts = {};
          if (options) { for (var k in options) { if (Object.prototype.hasOwnProperty.call(options, k)) opts[k] = options[k]; } }
          var h = {};
          if (opts.headers) { for (var k2 in opts.headers) { if (Object.prototype.hasOwnProperty.call(opts.headers, k2) && k2.toLowerCase() !== 'x-sugar-cookie') h[k2] = opts.headers[k2]; } }
          if (ck) h['X-Sugar-Cookie'] = ck;
          opts.headers = h;
        }
      }
      var p = Fetch.fetch(u, opts);
      if (p && typeof p.then === 'function' && handlers.length > 0) {
        p.then(function (res) {
          try {
            var st = Number(res && res.status);
            if (st !== 401 && st !== 403 && st !== 503) return;
            var data = JSON.parse(lmResText(res).trim());
            if (data && (data.code === 40100 || data.code === 40101 || data.code === 40300 || data.code === 40301 || data.code === 50301)) {
              for (var i = 0; i < handlers.length; i++) {
                try { handlers[i](data); } catch (e) {}
              }
            }
          } catch (e) {}
        }, function () {});
      }
      return p;
    }
  };
  return wrapper;
}

// 统一 v2 请求核心：resolve(data)（code:0；迁移期兼容旧信封 code:1），
// reject({code,message,status})。
export function lmRequestWith(base, key, path, options) {
  options = options || {};
  return new Promise(function(resolve, reject) {
    var M = pickBridgeModule();
    var Fetch = ensureBridgeInstance(M ? (M.Fetch || null) : null);
    if (!Fetch || typeof Fetch.fetch !== 'function') { reject({ code: -1, message: 'fetch 不可用', status: 0 }); return; }
    var url = String(base || '') + (String(path).charAt(0) === '/' ? path : '/' + path);
    var q = options.query;
    if (q && typeof q === 'object') {
      var parts = [];
      for (var k in q) {
        if (!Object.prototype.hasOwnProperty.call(q, k)) continue;
        var v = q[k];
        if (v === undefined || v === null) continue;
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
      }
      if (parts.length) url += '?' + parts.join('&');
    }
    var useKey = options.noAuth ? '' : (options.key || key || '');
    var headers = { 'X-Protocol': 'lm/v2' };
    if (useKey) headers['Authorization'] = 'Bearer ' + useKey;
    // 砂糖会员（2.0.90）：官方线固定带登录 cookie，api 网关按套餐分级放行
    var sugarCk = getSugarCookie();
    if (sugarCk && isSugarApiUrl(url)) headers['X-Sugar-Cookie'] = sugarCk;
    var p = null;
    try {
      var req = { method: options.method || 'GET', timeout: options.timeout || 15, headers: headers };
      if (options.body !== undefined && options.body !== null) {
        req.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
        if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
      }
      p = Fetch.fetch(url, req);
    } catch (e) { reject({ code: -1, message: 'fetch 异常', status: 0 }); return; }
    if (!p || typeof p.then !== 'function') { reject({ code: -1, message: 'fetch 不可用', status: 0 }); return; }
    p.then(function(res) {
      var status = res && typeof res.status === 'number' ? res.status : (res && res.ok ? 200 : 0);
      var data = null;
      try { data = JSON.parse(lmResText(res).trim()); } catch (e2) {}
      if (data && typeof data === 'object' && typeof data.code !== 'undefined') {
        if (data.code === 0 || data.code === 1) { resolve(data.data); return; } // v2 成功 / 迁移期旧信封
        reject({ code: data.code, message: data.message || data.error || '请求失败', status: status });
        return;
      }
      reject({ code: -1, message: status ? 'HTTP ' + status : '响应不可解析', status: status });
    }).catch(function() {
      reject({ code: -1, message: '网络错误或超时', status: 0 });
    });
  });
}

// 主上游请求入口（全局绑定）
export function lmRequest(path, options) {
  return lmRequestWith(LM_V2_BASE_URL, effectiveLmApiKey(), path, options);
}

// ---- 多上游服务上下文（v0.3 服务目录）---- 本体无多上游：ctx 恒 null，这些仅为签名兼容
export function createSvcContext(baseUrl, key, caps) {
  return { baseUrl: BILI_API_URL, lmV2Base: LM_V2_BASE_URL, key: '', caps: caps || null };
}
export function lmCtxRequest(ctx, path, options) {
  if (!ctx) return lmRequest(path, options);
  return lmRequestWith(ctx.lmV2Base || LM_V2_BASE_URL, ctx.key || '', path, options);
}
var _lmV2CapCache = { ts: 0, ok: false, endpoints: [], raw: null, services: [] };
// 本体固定官方线无 key：不发探测请求，直接宣告不可用（调用方回落旧端点）
export function probeLmV2(force) {
  _lmV2CapCache.ok = false;
  _lmV2CapCache.endpoints = [];
  _lmV2CapCache.raw = null;
  _lmV2CapCache.services = [];
  return Promise.resolve(false);
}
export function lmV2Has(endpoint) {
  if (!effectiveLmApiKey()) return false;
  return _lmV2CapCache.ok && _lmV2CapCache.endpoints.indexOf(endpoint) >= 0;
}
export function lmV2Services() { return _lmV2CapCache.services || []; }
export function lmV2RawCaps() { return _lmV2CapCache.raw; }

// v2 Video 模型 → bilis 页既有的列表条目形状（bvid/author/play 平铺）
export function lmVideoToLegacy(v) {
  if (!v || typeof v !== 'object') return null;
  var author = v.author || {};
  var stats = v.stats || {};
  var extra = v.extra || {};
  return {
    bvid: extra.bvid || v.id || '',
    aid: extra.aid,
    title: v.title || '',
    author: author.name || '',
    author_mid: author.id || '',
    cover: v.cover || '',
    duration: v.duration,
    play: stats.play || 0,
    danmaku: stats.danmaku || 0,
    like: stats.like || 0,
    description: v.desc || '',
    pubdate: v.published_at || 0
  };
}

// v2 Stream 模型 → bilis/video 页的播放地址收集形状（play_url 主消费 + dash 兜底）
export function lmStreamToLegacy(s) {
  if (!s || typeof s !== 'object') return null;
  var out = {};
  var q0 = (s.qualities && s.qualities[0]) || null;
  if (q0 && q0.url) { out.play_url = q0.url; out.url = q0.url; }
  var extra = s.extra || {};
  if (extra.audio_url) out.audio_url = extra.audio_url;
  var dashStreams = (s.dash && Array.isArray(s.dash.video_streams)) ? s.dash.video_streams : [];
  if (extra.audio_url || dashStreams.length) {
    var videoArr = [];
    for (var i = 0; i < dashStreams.length; i++) {
      var it = dashStreams[i] || {};
      videoArr.push({ base_url: it.base_url || it.url, backup_url: it.backup_urls || it.backup_url });
    }
    out.dash = {
      audio: extra.audio_url ? [{ base_url: extra.audio_url }] : [],
      video: videoArr
    };
  }
  return out;
}

function _v2PlatformPath(platform, endpoint) {
  var p = String(platform || 'bilibili').trim() || 'bilibili';
  return '/video/' + encodeURIComponent(p) + '/' + endpoint;
}

// 便捷封装：热门/搜索（仅 v2 路径；本体无 key，页面层 lmV2Has 恒 false，实际走旧端点）
export function lmHotVideos(count) {
  return lmRequest('/video/bilibili/hot', { query: { count: count || 20 } }).then(function(d) {
    var list = (d && d.list) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var v = lmVideoToLegacy(list[i]);
      if (v && v.bvid) out.push(v);
    }
    return out;
  });
}
export function lmSearchVideos(keyword, page, count) {
  return lmRequest('/video/bilibili/search', { query: { keyword: keyword, page: page || 1, count: count || 20 } }).then(function(d) {
    var list = (d && d.list) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var v = lmVideoToLegacy(list[i]);
      if (v && v.bvid) out.push(v);
    }
    return out;
  });
}
export function lmCtxHotVideos(ctx, count, platform) {
  if (count && typeof count === 'string' && !/^\d+$/.test(count)) {
    if (!platform) platform = count;
    count = undefined;
  }
  return lmCtxRequest(ctx, _v2PlatformPath(platform, 'hot'), { query: { count: count || 20 } }).then(function(d) {
    var list = (d && d.list) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var v = lmVideoToLegacy(list[i]);
      if (v && v.bvid) out.push(v);
    }
    return out;
  });
}
export function lmCtxSearchVideos(ctx, keyword, page, count, platform) {
  if (count && typeof count === 'string' && !/^\d+$/.test(count)) {
    if (!platform) platform = count;
    count = undefined;
  }
  return lmCtxRequest(ctx, _v2PlatformPath(platform, 'search'), { query: { keyword: keyword, page: page || 1, count: count || 20 } }).then(function(d) {
    var list = (d && d.list) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var v = lmVideoToLegacy(list[i]);
      if (v && v.bvid) out.push(v);
    }
    return out;
  });
}
export function lmCtxHas(ctx, endpoint, platform) {
  if (!ctx) return lmV2Has(endpoint);
  return false; // 本体无多上游：ctx 路径恒不可用，回落旧端点
}

// URL builders
export function createAppDownloadUrl(fileName) {
  return joinUrl(APP_UPDATE_FILES_BASE_URL, '/' + fileName);
}

export function createLegacyAppDownloadUrl(fileName) {
  return joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/' + fileName);
}

export function createChatImageUrl(tag) {
  return createQueryUrl(CHATS_ZIMAGE_URL, 'tag', tag);
}

export function openKeyboard(text, options) { return openHostKeyboard(text, options); }

let _chunkBridge = null;
export function registerChunkBridge(M) {
  if (M && M.default && !M.Shell && !M.Datas && !M.Fetch &&
      (M.default.Shell || M.default.Datas || M.default.Fetch)) {
    M = M.default;
  }
  if (M) { _chunkBridge = M; registerHostBridge(M); }
  return M;
}


/**
 * 跨页面推送通知到桌面消息列表
 * 如果用户不在桌面，则额外显示一个跨页面的 <modal> 弹窗
 */
export function pushDesktopNotification(ctx, msg) { if (msg) hostNotify(msg); }

/**
 * 清除特定类型的桌面消息
 */
export function clearDesktopNotifications(ctx, route) { hostNotify(null, route); }

// ── 跨应用/本地相册选图（随 QQ 逻辑自 LoliMedia 移植 2026-10-22）──
// jsapi 某些形态给的是构造器而非实例，统一实例化再验
export function ensureBridgeInstance(mod) {
  if (mod && typeof mod === 'function') {
    try { var inst = new mod(); if (inst) return inst; } catch (e) {}
  }
  return mod;
}
export function pickBridgeModule() {
  var M = null;
  if (_chunkBridge) M = _chunkBridge;
  if (!M) { try { M = globalThis.__frameLabCC; } catch (e) {} }
  if (!M && typeof bridge !== 'undefined' && bridge) M = bridge;
  if (!M && typeof $falcon !== 'undefined' && $falcon && $falcon.jsapi) M = $falcon.jsapi;
  if (M && M.default) M = M.default;
  return M;
}
var galleryRequestSeed = 0;
export function openGallery() { return openHostGallery(); }
