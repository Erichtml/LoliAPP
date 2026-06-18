function joinUrl(baseUrl, path) {
  return baseUrl + path;
}

function createQueryUrl(baseUrl, queryName, queryValue) {
  return baseUrl + '?' + queryName + '=' + encodeURIComponent(String(queryValue || '').trim());
}

function readRuntimeConfig(key, fallback) {
  const root = typeof globalThis !== 'undefined' ? globalThis : {};
  const config = root.LOLIAPP_CONFIG || {};
  return config[key] || fallback;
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

// Core base URLs
export const API_BASE_URL = 'https://api.loliyc.com';
export const API_SS_BASE_URL = joinUrl(API_BASE_URL, '/ss');
export const API_V1_BASE_URL = joinUrl(API_BASE_URL, '/v1');

export const AUTH_API_BASE_URL = 'https://auth.loliyc.com/api';
export const APP_UPDATE_BASE_URL = 'https://sq.loliyo.cc/a/posc';
export const APP_UPDATE_LEGACY_BASE_URL = 'https://sq.loliyc.com/a/posc';
export const FILES_CLOUD_API_BASE_URL = readRuntimeConfig('FILES_CLOUD_API_BASE_URL', API_BASE_URL);
export const BEIJIN_API_URL = readRuntimeConfig('BEIJIN_API_URL', API_BASE_URL);

// Module API URLs
export const BILI_API_URL = BEIJIN_API_URL;//BEIJIN_API_URL;//API_BASE_URL;
export const FANQIE_API_URL = BEIJIN_API_URL;//API_BASE_URL;
export const MUSIC_API_URL = BEIJIN_API_URL;//API_BASE_URL;

export const CHATS_API_URL = API_V1_BASE_URL;
export const CHATS_ZIMAGE_URL = joinUrl(API_BASE_URL, '/zimage');

export const XVIDS_API_URL = API_SS_BASE_URL;
export const IWARA_API_URL = API_SS_BASE_URL;

// Chat / websocket URLs
export const CHATY_API_URL = API_BASE_URL;
export const CHATY_AVATAR_URL = readRuntimeConfig('CHATY_AVATAR_URL', joinUrl(CHATY_API_URL, '/avatar'));
export const CHATY_WS_URL = readRuntimeConfig('CHATY_WS_URL', 'wss://api.loliyc.com/ws');
export const WUZIQ_WS_URL = readRuntimeConfig('WUZIQ_WS_URL', 'wss://api.loliyc.com/wuziq/ws');

// Auth URLs
export const AUTH_LOGIN_URL = joinUrl(AUTH_API_BASE_URL, '/login');
export const AUTH_GET_URL = joinUrl(AUTH_API_BASE_URL, '/get');

// Update / app store URLs
export const SHOP_LIST_URL = joinUrl(APP_UPDATE_BASE_URL, '/shops.json');
export const APP_VERSION2_URL = joinUrl(APP_UPDATE_BASE_URL, '/version4.json');
export const APP_VERSION_INFO_URL = joinUrl(APP_UPDATE_BASE_URL, '/versionInfo.txt');
export const APP_VERSION_JSON_URL = joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/version.json');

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
      $falcon.trigger('desktop_notification_pushed', {
        message: nextMsg,
        allMessages: messages
      });

      // 3. 判断是否需要跨页面弹窗
      var activity = readDesktopActivity(ctx);
      // 如果 activity 存在且 active 为 true，说明用户当前在某个 App 页面，而不是桌面
      var onDesktop = !activity || activity.active === false;

      if (!onDesktop) {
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
      $falcon.trigger('desktop_notification_pushed', {
        allMessages: filtered
      });
    }
  } catch (e) {}
}
