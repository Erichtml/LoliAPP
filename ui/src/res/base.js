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
const NETWORK_ROUTE_MODE_SUQIAN = 'suqian_bgp';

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
NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_SUQIAN] = {
  label: '宿迁京东云（三线BGP）',
  apiBaseUrl: 'http://103.40.14.174:27447',
  chatyWsUrl: 'ws://103.40.14.174:27448/ws'
};

export const NETWORK_ROUTE_OPTIONS = [
  { value: NETWORK_ROUTE_MODE_DIRECT, label: NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_DIRECT].label },
  { value: NETWORK_ROUTE_MODE_CDN_CN2, label: NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_CDN_CN2].label },
  { value: NETWORK_ROUTE_MODE_SUQIAN, label: NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_SUQIAN].label }
];

function getBridgeModule() {
  var module = null;
  try {
    module = require('bridge');
  } catch (e) {}
  if (!module && typeof bridge !== 'undefined') {
    module = bridge;
  }
  return module;
}

function getBridgeDbase() {
  var module = getBridgeModule();
  if (!module) return null;
  return module.Datas || module.Dbase || (module.default && (module.default.Datas || module.default.Dbase)) || null;
}

function normalizeNetworkRouteMode(mode) {
  if (mode === NETWORK_ROUTE_MODE_CDN_CN2) return NETWORK_ROUTE_MODE_CDN_CN2;
  if (mode === NETWORK_ROUTE_MODE_SUQIAN) return NETWORK_ROUTE_MODE_SUQIAN;
  return NETWORK_ROUTE_MODE_DIRECT;
}

function readStoredNetworkRouteMode() {
  var dbase = getBridgeDbase();
  if (!dbase || typeof dbase.read !== 'function') return NETWORK_ROUTE_MODE_DIRECT;
  try {
    var configs = dbase.read('sys_adaptation_configs');
    if (configs && typeof configs === 'object') {
      return normalizeNetworkRouteMode(configs.networkRouteMode);
    }
  } catch (e) {}
  return NETWORK_ROUTE_MODE_DIRECT;
}

export let ACTIVE_NETWORK_ROUTE_MODE = readStoredNetworkRouteMode();

// Core base URLs
export let API_BASE_URL = '';
export let API_SS_BASE_URL = '';
export let API_V1_BASE_URL = '';

export const AUTH_API_BASE_URL = 'https://auth.loliyc.com/api';
export const APP_UPDATE_BASE_URL = 'https://sq.loliyo.cc/a/posc';
export const APP_UPDATE_LEGACY_BASE_URL = 'https://sq.loliyc.com/a/posc';
export const FILES_CLOUD_API_BASE_URL = 'http://192.168.1.66:8000';
export const BEIJIN_API_URL = 'http://103.40.14.174:27447';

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
export const CHATY_AVATAR_URL = 'https://api.loliyc.com/avatar';
export let CHATY_WS_URL = '';

export function normalizeChatyAvatarUrl(candidate) {
  var value = typeof candidate === 'string' ? candidate.trim() : '';
  if (!value || /\s/.test(value)) return '';
  var authorityMatch = value.match(/^https:\/\/([^/?#]+)(?:[/?#]|$)/i);
  if (!authorityMatch) return '';
  var authority = authorityMatch[1];
  if (authority.indexOf('@') >= 0 || authority.indexOf('..') >= 0) return '';
  if (!/^(?:\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::[0-9]{1,5})?$/i.test(authority)) return '';
  if (/^https:\/\/103\.40\.14\.174(?::27447)?\/avatar(?:[/?#]|$)/i.test(value)) return '';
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
export const WUZIQ_WS_URL = 'ws://103.40.14.174:27448/ws';

// Auth URLs
export const AUTH_LOGIN_URL = joinUrl(AUTH_API_BASE_URL, '/login');
export const AUTH_GET_URL = joinUrl(AUTH_API_BASE_URL, '/get');

// Update / app store URLs
export const SHOP_LIST_URL = joinUrl(APP_UPDATE_BASE_URL, '/shops.json');
export const APP_VERSION2_URL = joinUrl(APP_UPDATE_BASE_URL, '/version4.json');
export const APP_VERSION_INFO_URL = joinUrl(APP_UPDATE_BASE_URL, '/versionInfo.txt');
export const APP_VERSION_JSON_URL = joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/version.json');

function applyNetworkRouteConfig(mode) {
  var normalizedMode = normalizeNetworkRouteMode(mode);
  var config = NETWORK_ROUTE_CONFIG_MAP[normalizedMode] || NETWORK_ROUTE_CONFIG_MAP[NETWORK_ROUTE_MODE_DIRECT];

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
  CHATY_WS_URL = config.chatyWsUrl;
}

export function setActiveNetworkRoute(mode) {
  applyNetworkRouteConfig(mode);
  return ACTIVE_NETWORK_ROUTE_MODE;
}

applyNetworkRouteConfig(ACTIVE_NETWORK_ROUTE_MODE);

// URL builders
export function createAppDownloadUrl(fileName) {
  return joinUrl(APP_UPDATE_BASE_URL, '/' + fileName);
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

  var dbase = (ctx && (ctx.$Dbase || ctx.$qqDbase || ctx.$chatyBgDbase || ctx.$qqBgDbase)) || null;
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
  var dbase = (ctx && (ctx.$Dbase || ctx.$qqDbase || ctx.$chatyBgDbase || ctx.$qqBgDbase)) || null;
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
