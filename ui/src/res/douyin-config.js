const BASE_KEY = 'douyin_api_base_url';
const TOKEN_KEY = 'douyin_api_token';

export function normalizeDouyinBaseUrl(value) {
  var raw = String(value || '').trim();
  if (!raw) return '';
  if (!/^https?:\/\//i.test(raw)) raw = 'http://' + raw;
  raw = raw.replace(/\/+$/, '');
  var match = raw.match(/^(https?):\/\/([^\/?#\s]+)(\/[^?#\s]*)?$/i);
  if (!match) throw new Error('抖音 API 地址格式不正确');
  var protocol = match[1].toLowerCase();
  var authority = match[2];
  if (!authority) throw new Error('抖音 API 地址缺少主机名');
  return protocol + '://' + authority + (match[3] || '');
}

export function readDouyinConfig(Dbase) {
  var baseUrl = '';
  var token = '';
  try { baseUrl = Dbase && typeof Dbase.read === 'function' ? String(Dbase.read(BASE_KEY) || '') : ''; } catch (e) {}
  try { token = Dbase && typeof Dbase.read === 'function' ? String(Dbase.read(TOKEN_KEY) || '') : ''; } catch (e) {}
  return { baseUrl: baseUrl.replace(/\/+$/, ''), token: token };
}

export function writeDouyinConfig(Dbase, config) {
  var baseUrl = normalizeDouyinBaseUrl(config && config.baseUrl);
  var token = String(config && config.token || '').trim();
  if (!baseUrl) throw new Error('请填写抖音 API 地址');
  if (!token) throw new Error('请填写抖音 API Token');
  if (!Dbase || typeof Dbase.write !== 'function') throw new Error('设备本地存储不可用');
  Dbase.write(BASE_KEY, baseUrl);
  Dbase.write(TOKEN_KEY, token);
  return { baseUrl: baseUrl, token: token };
}

export function clearDouyinConfig(Dbase) {
  if (!Dbase || typeof Dbase.write !== 'function') return;
  Dbase.write(BASE_KEY, '');
  Dbase.write(TOKEN_KEY, '');
}

export function buildDouyinHeaders(config, extra) {
  var headers = {};
  var key;
  for (key in extra || {}) {
    if (Object.prototype.hasOwnProperty.call(extra, key)) headers[key] = extra[key];
  }
  if (config && config.token) headers.Authorization = 'Bearer ' + config.token;
  return headers;
}
