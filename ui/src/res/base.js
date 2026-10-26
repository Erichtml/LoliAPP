import { gatewayBase, gatewayWsUrl, gatewayRequestUrl } from './api-gateway-client.js';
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
  chatyWsUrl: 'ws://loli.tesbin.top:66/'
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

export const AUTH_API_BASE_URL = gatewayBase('account-auth') + '/api';
// 2026-09-25：分发站搬迁。旧站 sq.loliyo.cc/a/posc 即将过期，新站是 kashic-hub
// （sq.kashic.cn），项目 slug = loliapp。kashic 的路径模型与旧站不同：**只有服务端
// 生成出来的契约**放在 /p/<slug>/ 下（version4.json、latest.json），其余一切文件
// ——shops.json、versionInfo.txt、version.json、AMR、词库——都在 /p/<slug>/files/ 下。
// 所以这里拆成两个基址常量，别把静态文件拼到 /p/<slug>/ 上（那是 404）。
// 更新渠道：stable = 正式站（kashic），test = 测试站（luoliceshi，同一套契约）。
// 渠道只切换更新契约与安装包来源，不改 appid、包名，也不改商店数据源（shops.json 始终取正式站）。
export const UPDATE_CHANNEL_STABLE = 'stable';
export const UPDATE_CHANNEL_TEST = 'test';
export const UPDATE_CHANNEL_STORAGE_KEY = 'update_channel';
const UPDATE_BASE_URL_BY_CHANNEL = Object.freeze({
  [UPDATE_CHANNEL_STABLE]: 'https://sq.kashic.cn/p/loliapp',
  [UPDATE_CHANNEL_TEST]: 'https://luoliceshi.xiaoya.xyz/p/loliapp',
});
export let ACTIVE_UPDATE_CHANNEL = UPDATE_CHANNEL_STABLE;
export let APP_UPDATE_BASE_URL = UPDATE_BASE_URL_BY_CHANNEL[UPDATE_CHANNEL_STABLE];
export let APP_UPDATE_FILES_BASE_URL = joinUrl(APP_UPDATE_BASE_URL, '/files');
// 遗留口径（version.json 与 tools/update.vue 的下载）与静态文件同址。
export let APP_UPDATE_LEGACY_BASE_URL = APP_UPDATE_FILES_BASE_URL;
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
  return gatewayRequestUrl('chaty', 'http', '/avatar?cache=' + encodeURIComponent(safeId));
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

// Update / app store URLs（version4.json 是服务端生成的契约，其余是静态文件）
// 商店列表属于正式数据，不随更新渠道切换（测试站没有 shops.json）。
export const SHOP_LIST_URL = 'https://sq.kashic.cn/p/loliapp/files/shops.json';
export let APP_VERSION2_URL = joinUrl(APP_UPDATE_BASE_URL, '/version4.json');
export let APP_VERSION_INFO_URL = joinUrl(APP_UPDATE_FILES_BASE_URL, '/versionInfo.txt');
export let APP_VERSION_JSON_URL = joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/version.json');

// 渠道切换：重算所有派生地址。ESM 的 export let 是活绑定，
// 已经 import 了这些名字的页面读到的就是切换后的新值。
export function normalizeUpdateChannel(channel) {
  return channel === UPDATE_CHANNEL_TEST ? UPDATE_CHANNEL_TEST : UPDATE_CHANNEL_STABLE;
}

export function setUpdateChannel(channel) {
  ACTIVE_UPDATE_CHANNEL = normalizeUpdateChannel(channel);
  APP_UPDATE_BASE_URL = UPDATE_BASE_URL_BY_CHANNEL[ACTIVE_UPDATE_CHANNEL];
  APP_UPDATE_FILES_BASE_URL = joinUrl(APP_UPDATE_BASE_URL, '/files');
  APP_UPDATE_LEGACY_BASE_URL = APP_UPDATE_FILES_BASE_URL;
  APP_VERSION2_URL = joinUrl(APP_UPDATE_BASE_URL, '/version4.json');
  APP_VERSION_INFO_URL = joinUrl(APP_UPDATE_FILES_BASE_URL, '/versionInfo.txt');
  APP_VERSION_JSON_URL = joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/version.json');
  return ACTIVE_UPDATE_CHANNEL;
}

export function readUpdateChannel(store) {
  try {
    if (!store || typeof store.read !== 'function') return ACTIVE_UPDATE_CHANNEL;
    return normalizeUpdateChannel(store.read(UPDATE_CHANNEL_STORAGE_KEY));
  } catch (err) {
    return ACTIVE_UPDATE_CHANNEL;
  }
}

export function syncUpdateChannelFromStore(store) {
  return setUpdateChannel(readUpdateChannel(store));
}

// 下载会话：跨页面共享的「正在下载/安装」持有位。
// 渠道是模块级全局，但下载状态原本各页面各存一份（设置页 / 桌面 / 安全模式），
// 结果就是设置页看不到桌面页正在下载、切渠道时会把旧渠道的包当成自己的。
// 这里用一个模块级对象统一持有，任何页面都能查到「有人在下载」。
// 注意：这是**持有位**，不是渲染态 —— 不能用页面上的 updateStep 代替，
// 因为 updateStep 会被 onShow / catch 之类的路径改写，门禁就失效了。
export const updateSession = { active: false, channel: null, version: '', path: '' };

export function beginUpdateSession(channel, version, path) {
  updateSession.active = true;
  updateSession.channel = normalizeUpdateChannel(channel);
  updateSession.version = version || '';
  updateSession.path = path || '';
  return updateSession;
}

export function endUpdateSession() {
  updateSession.active = false;
  updateSession.channel = null;
  updateSession.version = '';
  updateSession.path = '';
}

export function isUpdateSessionActive() {
  return updateSession.active === true;
}

// 当前生效的渠道（不需要 store 的轻量读法）。
// 给「强制更新策略只认正式站」这类判断用：策略接口没有渠道概念，
// 非正式渠道下套用它就会拿正式站版本号去拼测试站地址。
export function getUpdateChannel() {
  return ACTIVE_UPDATE_CHANNEL;
}

function applyNetworkRouteConfig(mode) {
  var normalizedMode = normalizeNetworkRouteMode(mode);
  var config = NETWORK_ROUTE_CONFIG_MAP[normalizedMode] || NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CHONGQING];

  ACTIVE_NETWORK_ROUTE_MODE = normalizedMode;
  API_BASE_URL = config.apiBaseUrl;
  API_SS_BASE_URL = joinUrl(API_BASE_URL, '/ss');
  API_V1_BASE_URL = joinUrl(API_BASE_URL, '/v1');
  CHATS_API_URL = API_V1_BASE_URL;
  CHATS_ZIMAGE_URL = joinUrl(API_BASE_URL, '/zimage');
  BILI_API_URL = gatewayBase('bilibili');
  FANQIE_API_URL = gatewayBase('novel');
  MUSIC_API_URL = gatewayBase('qqmusic');
  XVIDS_API_URL = API_BASE_URL;
  IWARA_API_URL = API_BASE_URL;
  CHATY_API_URL = gatewayBase('chaty');
  CHATY_AVATAR_URL = joinUrl(CHATY_API_URL, '/avatar');
  CHATY_WS_URL = gatewayWsUrl();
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
