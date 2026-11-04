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
  apiBaseUrl: 'http://183.66.27.21:10024',
  chatyWsUrl: 'ws://chaty.loliyc.com:66/'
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

export const AUTH_API_BASE_URL = 'https://auth.loliyc.com/api';
// 2026-10-05（临时）：更新分发走自有商店站（旧站 /a/posc 目录布局，
// 契约与静态文件同目录；2026-10-15 域名 loliyo.cc 到期，已迁 sq.loliyc.com）。
// kashic（sq.kashic.cn/p/loliapp）仍是上游事实源，
// 要切回去把这两个常量改回 kashic 地址即可。
export const APP_UPDATE_BASE_URL = 'https://sq.loliyc.com/a/posc';
export const APP_UPDATE_FILES_BASE_URL = 'https://sq.loliyc.com/a/posc';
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

// 砂糖云充值（pay.loliyc.com）：create 走 cookie 鉴权 + device=pc 强制拿二维码；
// order 是公开轮询端点（status 0=待支付 1=成功）
export const PAY_API_BASE_URL = 'https://pay.loliyc.com/api';
export const PAY_CREATE_URL = PAY_API_BASE_URL + '/pay/create';
export const PAY_ORDER_URL = PAY_API_BASE_URL + '/order/';

// 砂糖云 STC 网关（AI 酒馆联网版：OpenAI 兼容对话 + 云端同步）
// 鉴权 = 设置页登录的会话 cookie（sys_login_session.cookie）当 Bearer
export const LOGIN_SESSION_KEY = 'sys_login_session';
export const STC_BASE_URL = 'https://stc.loliyc.com';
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
  BILI_API_URL = API_BASE_URL;
  FANQIE_API_URL = API_BASE_URL;
  MUSIC_API_URL = API_BASE_URL;
  XVIDS_API_URL = API_BASE_URL;
  IWARA_API_URL = API_BASE_URL;
  CHATY_API_URL = API_BASE_URL;
  // 兜底头像必须全端同源：手机 Chaty 用的是 api.loliyc.com，若按线路取
  // 重庆 183 的 /avatar，两个实例各自随机出图，同一用户两端头像不一致。
  CHATY_AVATAR_URL = 'https://api.loliyc.com/avatar';
  CHATY_WS_URL = config.chatyWsUrl;
}

export function setActiveNetworkRoute(mode) {
  applyNetworkRouteConfig(mode);
  return ACTIVE_NETWORK_ROUTE_MODE;
}

applyNetworkRouteConfig(ACTIVE_NETWORK_ROUTE_MODE);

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

export function openKeyboard(defaultText, options) {
  var config = options || {};
  var route = config.route || KEYBOARD_PAGE_ROUTE;
  var eventName = config.eventName || (KEYBOARD_EVENT_PREFIX + (++keyboardRequestSeed));
  var loadOptions = { data: String(defaultText === undefined || defaultText === null ? '' : defaultText), eventName: eventName };

  if (config.loadOptions && typeof config.loadOptions === 'object') {
    for (var key in config.loadOptions) {
      loadOptions[key] = config.loadOptions[key];
    }
  }

  return new Promise(function(resolve) {
    if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.navTo !== 'function' || typeof $falcon.on !== 'function') {
      resolve(null);
      return;
    }

    if (activeKeyboardSession && typeof activeKeyboardSession.resolve === 'function') {
      activeKeyboardSession.resolve(null);
    }

    var settled = false;

    function cleanup(handler) {
      offFalconEvent(eventName, handler);
      if (activeKeyboardSession === session) activeKeyboardSession = null;
    }

    function settle(handler, value) {
      if (settled) return;
      settled = true;
      cleanup(handler);
      resolve(value);
    }

    var handler = function(event) {
      var result = normalizeKeyboardResultPayload(event);
      settle(handler, result.value);
    };

    var session = {
      resolve: function(value) {
        settle(handler, value);
      }
    };

    activeKeyboardSession = session;

    try {
      $falcon.on(eventName, handler);
      $falcon.navTo(route, loadOptions);
    } catch (e) {
      settle(handler, null);
    }
  });
}

// ---- 跨应用键盘 HTTP 回传服务 ----
// native Shell.startLocalHttpServer 是纯静态 GET/HEAD 文件服务（不能当 POST 路由），
// 但对本用途刚好够用：① /__ping__ 健康检查；② /@file/<绝对路径> 旁路与 rootPath、
// 端口占用者均无关（Shell.cpp ResolveRequestedLocalPath），任一应用的本地服务实例
// 都能按绝对路径回文件。跨应用键盘结果本就落盘 /userdisk/loli/datas/kb_ext_result_<kbReq>.db
// （Datas 落盘 = baseDir + 键名 + ".db"，内容为 JSON 文本），所以只需保证本进程有一个
// 实例在跑，其他应用无需 Shell/Datas，用 HTTP GET 即可取结果。端口 18080 被其他应用
// 占用时依 native 惯例落 18081-18085。
//
// ★ 2026-10-07 真机排障（LoliMedia v1.21.9/1.21.10 教训）：require('bridge') 只在
// 页面 bundle 作用域可用，本文件是被所有页面导入的共享 chunk——裸 require 拿不到
// 原生模块（HTTP 服务从未真正拉起）。调用方（app.js / keyboard.vue）页面作用域里
// 已有可用 bridge，改为显式传入 + 页面注册兜底。
var _kbHttpEnsured = false;
var _chunkBridge = null;
export function registerChunkBridge(M) {
  if (M && M.default && !M.Shell && !M.Datas && !M.Fetch &&
      (M.default.Shell || M.default.Datas || M.default.Fetch)) {
    M = M.default;
  }
  if (M) _chunkBridge = M;
  return M;
}
export function ensureKeyboardHttpResultService(externalBridge) {
  if (_kbHttpEnsured) return true;
  var M = externalBridge || _chunkBridge || null;
  if (!M) { try { M = require('bridge'); } catch (e) {} }
  if (!M && typeof bridge !== 'undefined' && bridge) M = bridge;
  if (!M && typeof $falcon !== 'undefined' && $falcon && $falcon.jsapi) M = $falcon.jsapi;
  if (!M) return false;
  if (M.default) M = M.default;
  var Shell = M.Shell || null;
  if (!Shell || typeof Shell.startLocalHttpServer !== 'function') return false;
  for (var port = 18080; port <= 18085; port++) {
    var info = null;
    try { info = Shell.startLocalHttpServer({ rootPath: '/userdisk/loli/datas', port: port, host: '127.0.0.1' }); } catch (e2) {}
    if (info && info.running) {
      _kbHttpEnsured = true;
      // 协议自描述清单：调用方 GET /@file//userdisk/loli/datas/kb_api_info.db 即可发现本 API
      try {
        var Datas = M.Datas || null;
        if (Datas && typeof Datas.write === 'function') {
          Datas.write('kb_api_info', {
            api: 'kaxi-keyboard',
            version: 1,
            appid: '8001687764241341',
            page: 'tools_keyboard',
            resultPrefix: 'kb_ext_result_',
            baseUrl: 'http://127.0.0.1:' + (info.port || port),
            ts: Date.now()
          });
        }
      } catch (e3) {}
      return true;
    }
  }
  return false;
}

/**
 * 跨页面推送通知到桌面消息列表
 * 如果用户不在桌面，则额外显示一个跨页面的 <modal> 弹窗
 */
export function pushDesktopNotification(ctx, msg) {
  if (!msg || !msg.title) return;

  var dbase = (ctx && (ctx.$Dbase || ctx.$qqDbase || ctx.$chatyBgDbase || ctx.$qqBgDbase || ctx.$rcBgDbase)) || null;
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return;

  try {
    // 1. 获取并更新持久化消息列表
    var messages = dbase.read('ob_desktop_messages') || [];
    if (!Array.isArray(messages)) messages = [];

    var mergeKey = msg._mergeKey || '';
    var existIdx = -1;

    if (mergeKey) {
      for (var i = 0; i < messages.length; i++) {
        if (messages[i] && messages[i]._mergeKey === mergeKey) {
          existIdx = i;
          break;
        }
      }
    }

    var nextMsg = {
      title: msg.title || '新消息',
      desc: msg.desc || '',
      time: msg.time || (new Date().getHours().toString().padStart(2, '0') + ':' + new Date().getMinutes().toString().padStart(2, '0')),
      icon: msg.icon || '',
      color: msg.color || '#60a5fa',
      route: msg.route || '',
      avatarUrl: msg.avatarUrl || '',
      count: msg.count || 1,
      _mergeKey: mergeKey
    };

    if (existIdx >= 0) {
      var existing = messages.splice(existIdx, 1)[0];
      existing.desc = nextMsg.desc;
      existing.time = nextMsg.time;
      existing.count = (existing.count || 0) + (nextMsg.count || 1);
      existing.avatarUrl = nextMsg.avatarUrl || existing.avatarUrl;
      messages.unshift(existing);
      nextMsg = existing; // 用于后续弹窗显示完整信息
    } else {
      messages.unshift(nextMsg);
    }

    // 限制长度
    if (messages.length > 30) messages = messages.slice(0, 30);
    dbase.write('ob_desktop_messages', messages);

    // 2. 触发全局事件通知桌面刷新（如果在桌面）
    if (typeof $falcon !== 'undefined') {
      var payload = {
        message: nextMsg,
        allMessages: JSON.parse(JSON.stringify(messages)) // 深度拷贝，防止 Vue 响应式丢失
      };
      
      try {
        if (typeof $falcon.trigger === 'function') {
          $falcon.trigger('desktop_notification_pushed', payload);
        } else if (typeof $falcon.emit === 'function') {
          $falcon.emit('desktop_notification_pushed', payload);
        }
      } catch (e) {
        console.error('Failed to trigger desktop_notification_pushed:', e);
      }

      // 3. 判断是否需要跨页面弹窗
      var activity = null;
      var now = Date.now();
      if (ctx && ctx.__desktopActivityCacheAt && (now - ctx.__desktopActivityCacheAt) < 800) {
        activity = ctx.__desktopActivityCache;
      } else {
        activity = readDesktopActivity(ctx);
        if (ctx) {
          ctx.__desktopActivityCache = activity;
          ctx.__desktopActivityCacheAt = now;
        }
      }
      // 如果 activity 存在且 active 为 true，说明用户当前在某个 App 页面，而不是桌面
      var onDesktop = !activity || activity.active === false;

      if (!onDesktop && msg.suppressGlobalModal !== true) {
        $falcon.trigger('show_global_notification_modal', nextMsg);
      }
    }
  } catch (e) {
    console.error('pushDesktopNotification error:', e);
  }
}

/**
 * 清除特定类型的桌面消息
 */
export function clearDesktopNotifications(ctx, route) {
  var dbase = (ctx && (ctx.$Dbase || ctx.$qqDbase || ctx.$chatyBgDbase || ctx.$qqBgDbase || ctx.$rcBgDbase)) || null;
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return;

  try {
    var messages = dbase.read('ob_desktop_messages') || [];
    if (!Array.isArray(messages)) return;

    var filtered = [];
    for (var i = 0; i < messages.length; i++) {
      if (messages[i] && messages[i].route !== route) {
        filtered.push(messages[i]);
      }
    }

    dbase.write('ob_desktop_messages', filtered);
    
    if (typeof $falcon !== 'undefined') {
      var payload = { allMessages: filtered };
      try {
        if (typeof $falcon.trigger === 'function') {
          $falcon.trigger('desktop_notification_pushed', payload);
        } else if (typeof $falcon.emit === 'function') {
          $falcon.emit('desktop_notification_pushed', payload);
        }
      } catch (e) {}
    }
  } catch (e) {}
}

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
  if (!M) { try { M = require('bridge'); } catch (e) {} }
  if (!M && typeof bridge !== 'undefined' && bridge) M = bridge;
  if (!M && typeof $falcon !== 'undefined' && $falcon && $falcon.jsapi) M = $falcon.jsapi;
  if (M && M.default) M = M.default;
  return M;
}
var galleryRequestSeed = 0;
export function openGallery(callerRoute) {
  var reqId = 'g' + (++galleryRequestSeed) + Date.now().toString(36);
  var resultPath = '/userdisk/loli/datas/gl_ext_result_' + reqId + '.db';
  var pendingPath = '/userdisk/loli/datas/gl_ext_pending.db';
  var heartbeatPath = '/userdisk/loli/datas/gl_ext_heartbeat.db';
  var glCaller = (typeof callerRoute === 'string' && callerRoute.indexOf('falcon://') === 0)
    ? callerRoute
    : 'falcon://8001687764241341/index';
  var GL_HTTP_PORTS = [18080, 18081, 18082, 18083, 18084, 18085];
  var GL_JSAPI_PORT = 18090; // LoliAPP ≥2.0.61 桌面页动态服务（与 /kb、/mc、/clip 同进程）
  return new Promise(function(resolve) {
    var M = pickBridgeModule();
    var shell = ensureBridgeInstance(M ? (M.Shell || M.shell || null) : null);
    var Fetch = ensureBridgeInstance(M ? (M.Fetch || null) : null);
    var hasShell = !!(shell && typeof shell.exec === 'function');
    var hasHttp = !!(Fetch && typeof Fetch.fetch === 'function');
    if ((!hasShell && !hasHttp) || typeof $falcon === 'undefined' || !$falcon || typeof $falcon.navTo !== 'function') {
      resolve(null);
      return;
    }
    var settled = false;
    var timer = null;
    var timeoutTimer = null;
    var channel = ''; // '' 未定 | 'jsapi' 长轮询 | 'legacy' 文件/navTo
    function settle(v) {
      if (settled) return;
      settled = true;
      if (timer) clearInterval(timer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      resolve(v);
    }
    function settleWith(v) {
      if (v && typeof v === 'object' && v.ts) {
        settle(v.cancelled ? null : (typeof v.value === 'string' && v.value ? v.value : null));
      }
    }
    function shellReadJson(path) {
      try {
        var r = shell.exec('cat "' + path + '" 2>/dev/null');
        if (r === null || r === undefined) return null;
        var text = typeof r === 'string' ? r : (r.output !== undefined ? r.output : (r.data !== undefined ? r.data : ''));
        if (text && typeof text === 'object') text = text.output !== undefined ? text.output : (text.data !== undefined ? text.data : '');
        text = text ? String(text).trim() : '';
        if (!text || text.charAt(0) !== '{') return null;
        return JSON.parse(text);
      } catch (e) {}
      return null;
    }
    // 通用 HTTP GET：响应到达（任意状态码）即 resolve({status,json})，仅传输层失败 reject
    function httpGet(url, timeoutSec) {
      return new Promise(function(res2, rej2) {
        var p = null;
        try { p = Fetch.fetch(url, { method: 'GET', timeout: timeoutSec }); } catch (e) { rej2(e); return; }
        if (!p || typeof p.then !== 'function') { rej2(new Error('fetch_unavailable')); return; }
        p.then(function(res) {
          var status = res && typeof res.status === 'number' ? res.status : (res && res.ok ? 200 : 0);
          var text = '';
          try { text = res && res.text ? res.text() : ((res && (res.body || res._body)) || ''); } catch (e2) {}
          var json = null;
          try { json = JSON.parse(String(text).trim()); } catch (e3) {}
          res2({ status: status, json: json });
        }).catch(rej2);
      });
    }

    // ---- ⓪ jsapi HTTP 长轮询通道（最优先）----
    // GET /gl 挂起到选择完成；hold 超时/被替换 → 同 glReq 立即重挂（幂等）。
    // 连续 5 次传输层失败 = 服务挂了 → 降级 legacy。
    var jsapiFailures = 0;
    function startJsapiChannel() {
      channel = 'jsapi';
      longPollGl();
    }
    function longPollGl() {
      if (settled || channel !== 'jsapi') return;
      var url = 'http://127.0.0.1:' + GL_JSAPI_PORT + '/gl?glReq=' + encodeURIComponent(reqId)
        + '&glCaller=' + encodeURIComponent(glCaller);
      httpGet(url, 65).then(function(r) {
        if (settled || channel !== 'jsapi') return;
        var v = r.json;
        if (r.status === 200 && v && typeof v === 'object' && v.ts) { settleWith(v); return; }
        // 旧版 LoliAPP（无 /gl）/ 端点被别的服务占用：退回 legacy 通道
        if (r.status === 404) { startLegacyChannel(); return; }
        if (v && v.error === 'busy') { settle(null); return; } // 相册正服务别的请求
        longPollGl(); // hold_timeout/replaced/异常响应：立即重挂，不计失败
      }).catch(function() {
        if (settled || channel !== 'jsapi') return;
        if (++jsapiFailures >= 5) { startLegacyChannel(); return; }
        setTimeout(longPollGl, 1000);
      });
    }

    // ---- ① / ② legacy 通道：悬浮文件轮询 → navTo 页面链路 ----
    // 结果回读状态机与键盘 legacy 同款：HTTP @file/ 任意应答含 404 = 服务活，
    // 两轮连不上退 Shell cat。
    function startLegacyChannel() {
      if (settled || channel === 'legacy') return;
      channel = 'legacy';
      // 悬浮通道可用性：桌面页心跳 15s 内新鲜（旧版 LoliAPP 不写这个键）
      var useFloating = false;
      if (hasShell) {
        var hb = shellReadJson(heartbeatPath);
        useFloating = !!(hb && hb.ts && (Date.now() - Number(hb.ts)) <= 15000);
        if (useFloating) {
          var payload = JSON.stringify({ glReq: reqId, glCaller: glCaller, ts: Date.now() });
          var safe = payload.replace(/'/g, "'\\''");
          try {
            shell.exec("printf '%s' '" + safe + "' > '" + pendingPath + "'");
            var back = shellReadJson(pendingPath);
            useFloating = !!(back && String(back.glReq || '') === reqId);
          } catch (e) { useFloating = false; }
        }
      }
      var livePort = -1;
      var portCursor = 0;
      var httpDead = false;
      var inflight = false;
      function httpTick() {
        if (settled || httpDead || inflight) return;
        inflight = true;
        var port = livePort > 0 ? livePort : GL_HTTP_PORTS[portCursor % GL_HTTP_PORTS.length];
        var p = null;
        try {
          p = Fetch.fetch('http://127.0.0.1:' + port + '/@file/' + resultPath, { method: 'GET', timeout: 4 });
        } catch (e1) {}
        if (!p || typeof p.then !== 'function') {
          inflight = false;
          httpDead = true;
          shellTick();
          return;
        }
        p.then(function(res) {
          inflight = false;
          if (settled) return;
          livePort = port;
          if (res && res.ok) {
            var text = '';
            try { text = res.text ? res.text() : (res.body || res._body || ''); } catch (e2) {}
            text = text ? String(text).trim() : '';
            if (text && text.charAt(0) === '{') {
              var v = null;
              try { v = JSON.parse(text); } catch (e3) {}
              if (v && typeof v === 'object' && v.ts) settleWith(v);
            }
          }
        }).catch(function() {
          inflight = false;
          if (settled) return;
          if (livePort === port) livePort = -1;
          else portCursor++;
          if (!hasShell && portCursor >= GL_HTTP_PORTS.length) {
            settle(null);
            return;
          }
          if (hasShell && portCursor >= GL_HTTP_PORTS.length * 2) {
            httpDead = true;
            shellTick();
          }
        });
      }
      function shellTick() {
        if (settled || !hasShell) return;
        var v = shellReadJson(resultPath);
        if (v) settleWith(v);
      }
      timer = setInterval(function() {
        if (httpDead) shellTick();
        else httpTick();
      }, 400);
      if (useFloating) {
        // 悬浮请求 20s 未被消费（pending 还在=桌面页轮询异常/被杀）→ navTo 页面链路
        setTimeout(function() {
          if (settled || !hasShell) return;
          var pend = shellReadJson(pendingPath);
          if (pend && String(pend.glReq || '') === reqId) {
            try {
              $falcon.navTo('falcon://8001687764241341/tools_gallery', { glReq: reqId, glCaller: glCaller });
            } catch (e) {}
          }
        }, 20000);
      } else {
        try {
          $falcon.navTo('falcon://8001687764241341/tools_gallery', { glReq: reqId, glCaller: glCaller });
        } catch (e) {
          settle(null);
        }
      }
    }

    // ---- 通道选择：jsapi /ping 探测（2s），通则长轮询，不通退 legacy ----
    if (hasHttp) {
      var probed = false;
      httpGet('http://127.0.0.1:' + GL_JSAPI_PORT + '/ping', 2).then(function(r) {
        if (settled || probed) return;
        probed = true;
        if (r.status === 200 && r.json && r.json.ok) startJsapiChannel();
        else startLegacyChannel();
      }).catch(function() {
        if (settled || probed) return;
        probed = true;
        startLegacyChannel();
      });
      // ping 兜底：fetch 超时实现不可信时 3.5s 强制落 legacy
      setTimeout(function() {
        if (settled || probed) return;
        probed = true;
        startLegacyChannel();
      }, 3500);
    } else {
      startLegacyChannel();
    }
    // 5 分钟兜底（用户可能停在大图预览/编辑器里很久）
    timeoutTimer = setTimeout(function() { settle(null); }, 300000);
  });
}
