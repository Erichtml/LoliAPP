// QQ 账户控制面对接层。
// 这里只处理纯数据、HTTP 和连接配置；Falcon JSAPI 由页面按项目现有方式注入。

export const QQ_ACCOUNT_BASE_URL = 'https://qq.tesbin.top:10002';
export const QQ_ACCOUNT_SESSION_KEY = 'ob_account_session';
export const QQ_ACCOUNT_DEVICE_KEY = 'ob_qqbot_device_identity';
export const QQ_ACCOUNT_DEVICE_TOKEN_KEY = 'ob_device_token';
export const QQ_CONNECTION_KEY = 'ob_ws_config';
export const QQ_CUSTOM_CONNECTION_KEY = 'ob_ws_custom_config';

function clean(value) {
  return String(value === undefined || value === null ? '' : value).trim();
}

function readJsonStore(dbase, key) {
  if (!dbase || typeof dbase.read !== 'function') return null;
  try {
    var value = dbase.read(key);
    if (typeof value === 'string') {
      try { value = JSON.parse(value); } catch (e) { return null; }
    }
    return value && typeof value === 'object' ? value : null;
  } catch (e2) { return null; }
}

function writeStore(dbase, key, value) {
  if (!dbase || typeof dbase.write !== 'function') return false;
  try { dbase.write(key, value); return true; } catch (e) { return false; }
}

export function normalizeAccountBaseUrl(value) {
  var base = clean(value) || QQ_ACCOUNT_BASE_URL;
  if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
  return base.replace(/\/+$/, '');
}

export function buildAccountWsUrl(baseUrl, instanceId, token) {
  var base = normalizeAccountBaseUrl(baseUrl)
    .replace(/^https:/i, 'wss:')
    .replace(/^http:/i, 'ws:');
  return base + '/i/' + encodeURIComponent(clean(instanceId)) + '/ws?sync=1&token=' + encodeURIComponent(clean(token));
}

export function readAccountSession(dbase) {
  return readJsonStore(dbase, QQ_ACCOUNT_SESSION_KEY);
}

export function isAccountSessionExpired(session, now) {
  var expiresAt = Number(session && session.expiresAt);
  return expiresAt > 0 && expiresAt <= (now === undefined ? Date.now() : now);
}

export function accountQrImage(value) {
  var raw = clean(value);
  return /^data:image\//i.test(raw) || /^https?:\/\/[^\s]+\.(?:png|jpe?g|gif|webp)(?:[?#][^\s]*)?$/i.test(raw) ? raw : '';
}

export function clearAccountSession(dbase) {
  writeStore(dbase, QQ_ACCOUNT_SESSION_KEY, null);
  writeStore(dbase, QQ_ACCOUNT_DEVICE_TOKEN_KEY, null);
  var current = readJsonStore(dbase, QQ_CONNECTION_KEY);
  var custom = readJsonStore(dbase, QQ_CUSTOM_CONNECTION_KEY);
  if (current && current.source === 'account') {
    writeStore(dbase, QQ_CONNECTION_KEY, custom && custom.wsUrl ? custom : {
      wsUrl: '', wsToken: '', selfId: '', selfNick: '', source: 'custom', updatedAt: Date.now()
    });
  }
}

function randomId() {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  var out = '';
  for (var i = 0; i < 43; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}

export function ensureAccountDevice(dbase, serialHint) {
  var saved = readJsonStore(dbase, QQ_ACCOUNT_DEVICE_KEY) || {};
  var serial = clean(serialHint || saved.serial);
  if (!serial) serial = 'loliapp-' + randomId().slice(0, 24);
  var connectionId = clean(saved.connectionId);
  if (!/^[A-Za-z0-9_-]{43}$/.test(connectionId)) connectionId = randomId();
  var next = {
    serial: serial.slice(0, 128),
    connectionId: connectionId,
    deviceId: clean(saved.deviceId),
    bootstrapToken: clean(saved.bootstrapToken),
    instanceId: clean(saved.instanceId),
    updatedAt: Date.now()
  };
  writeStore(dbase, QQ_ACCOUNT_DEVICE_KEY, next);
  return next;
}

function responseBody(response) {
  if (!response) return '';
  if (response._body !== undefined) return response._body;
  if (response.body !== undefined) return response.body;
  if (response.data !== undefined) return response.data;
  return '';
}

function parsePayload(response) {
  var body = responseBody(response);
  if (body && typeof body === 'object') return body;
  try { return JSON.parse(String(body || '')); } catch (e) { return {}; }
}

function requestError(response, payload) {
  var detail = payload && payload.error;
  var err = new Error((detail && detail.message) || (typeof detail === 'string' ? detail : '') || '请求失败');
  err.code = (detail && detail.code) || payload.code || 'REQUEST_FAILED';
  err.status = Number(response && response.status) || 0;
  return err;
}

export function createAccountApi(Fetch, baseUrl, getToken) {
  var base = normalizeAccountBaseUrl(baseUrl);
  function call(path, method, body, auth, timeout) {
    if (!Fetch || typeof Fetch.fetch !== 'function') return Promise.reject(new Error('网络组件不可用'));
    var token = auth === false ? '' : clean(auth || (typeof getToken === 'function' ? getToken() : getToken));
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return Fetch.fetch(base + path, {
      method: method || 'GET', headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      timeout: timeout || 20
    }).then(function (response) {
      var payload = parsePayload(response);
      var status = Number(response && response.status) || 0;
      if (!response || response.ok === false || status >= 400 || payload.ok === false) throw requestError(response, payload);
      return payload || {};
    });
  }
  return {
    passwordLogin: function (input) { return call('/api/v1/auth/qq/password-login', 'POST', input || {}, false, 30); },
    accountMe: function () { return call('/api/v1/account/me'); },
    instanceStatus: function () { return call('/api/v1/instances/status'); },
    deployInstance: function () { return call('/api/v1/instances/deploy', 'POST', {}, null, 60); },
    authorizeDevice: function (deviceId, bootstrapToken) {
      return call('/api/v1/device/authorize', 'POST', { deviceId: deviceId, bootstrapToken: bootstrapToken }, false, 20);
    }
  };
}

export function saveAccountLogin(dbase, result, identity, baseUrl) {
  var payload = result && typeof result === 'object' ? result : {};
  var device = payload.device && typeof payload.device === 'object' ? payload.device : {};
  var account = payload.account && typeof payload.account === 'object' ? payload.account : {};
  var session = payload.session && typeof payload.session === 'object' ? payload.session : {};
  var deviceId = clean(device.id || payload.deviceId || identity.deviceId);
  var qqUin = clean(account.qqUin || account.openId || payload.qqUin);
  var sessionToken = clean(payload.sessionToken || session.sessionToken);
  if (!deviceId || !qqUin || !sessionToken) return null;
  var bootstrapToken = clean(payload.bootstrapToken || device.bootstrapToken);
  var deviceToken = clean(payload.deviceToken || device.deviceToken || device.token);
  var savedDevice = {
    serial: identity.serial, connectionId: identity.connectionId,
    deviceId: deviceId, bootstrapToken: bootstrapToken,
    instanceId: clean(identity.instanceId), updatedAt: Date.now()
  };
  var savedSession = {
    qqUin: qqUin, nickname: clean(account.nickname), accountId: clean(account.id || account.accountId),
    sessionToken: sessionToken, deviceId: deviceId,
    expiresAt: Number(payload.sessionExpiresAt || session.expiresAt) || 0,
    baseUrl: normalizeAccountBaseUrl(baseUrl), updatedAt: Date.now()
  };
  if (!writeStore(dbase, QQ_ACCOUNT_DEVICE_KEY, savedDevice)) return null;
  if (!writeStore(dbase, QQ_ACCOUNT_SESSION_KEY, savedSession)) return null;
  writeStore(dbase, QQ_ACCOUNT_DEVICE_TOKEN_KEY, deviceToken || null);
  return { session: savedSession, device: savedDevice, deviceToken: deviceToken };
}

export function accountCredential(dbase) {
  var session = readAccountSession(dbase) || {};
  if (isAccountSessionExpired(session)) return '';
  var tokenValue = null;
  try { tokenValue = dbase && dbase.read(QQ_ACCOUNT_DEVICE_TOKEN_KEY); } catch (e) {}
  if (tokenValue && typeof tokenValue === 'object') tokenValue = tokenValue.token || tokenValue.value;
  return clean(session.sessionToken || tokenValue);
}

export function saveAccountConnection(dbase, baseUrl, instanceId, token) {
  var id = clean(instanceId);
  var credential = clean(token);
  if (!id || !credential) return null;
  var previous = readJsonStore(dbase, QQ_CONNECTION_KEY) || {};
  var session = readAccountSession(dbase) || {};
  if (previous.wsUrl && previous.source !== 'account') {
    var customCopy = {};
    for (var key in previous) {
      if (Object.prototype.hasOwnProperty.call(previous, key)) customCopy[key] = previous[key];
    }
    customCopy.source = 'custom';
    writeStore(dbase, QQ_CUSTOM_CONNECTION_KEY, customCopy);
  }
  var config = {
    wsUrl: buildAccountWsUrl(baseUrl, id, credential), wsToken: '',
    selfId: clean(session.qqUin), selfNick: clean(session.nickname),
    source: 'account', accountBaseUrl: normalizeAccountBaseUrl(baseUrl),
    instanceId: id, updatedAt: Date.now()
  };
  if (!writeStore(dbase, QQ_CONNECTION_KEY, config)) return null;
  var device = readJsonStore(dbase, QQ_ACCOUNT_DEVICE_KEY) || {};
  device.instanceId = id;
  device.updatedAt = Date.now();
  writeStore(dbase, QQ_ACCOUNT_DEVICE_KEY, device);
  return config;
}
