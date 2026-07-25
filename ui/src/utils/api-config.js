const ROUTE_BEIJING = 'beijing';
const ROUTE_HK = 'hk';
const ROUTE_CUSTOM = 'custom';

const API_BASE_STORAGE_KEY = 'global_api_base';
const API_ROUTE_STORAGE_KEY = 'global_api_route';

const API_ROUTE_OPTIONS = [
  {
    key: ROUTE_BEIJING,
    label: '北京路线',
    desc: '大陆节点，通常延迟更低',
    url: 'http://103.40.14.174:27447'
  },
  {
    key: ROUTE_HK,
    label: 'HK路线',
    desc: '香港节点，适合部分跨境网络环境',
    url: 'https://api.loliyc.com'
  },
  {
    key: ROUTE_CUSTOM,
    label: '自定义路线',
    desc: '手动输入自定义地址',
    url: ''
  }
];

const DEFAULT_API_ROUTE = ROUTE_BEIJING;
const DEFAULT_API_BASE = getRouteUrl(DEFAULT_API_ROUTE);

function normalizeApiBase(input) {
  var value = '';

  if (typeof input === 'string') {
    value = input.trim();
  } else if (input && typeof input === 'object' && typeof input.url === 'string') {
    value = input.url.trim();
  }

  if (!value) return DEFAULT_API_BASE;
  if (!/^https?:\/\//i.test(value)) value = 'https://' + value;

  value = value.replace(/\/+$/, '');
  return value || DEFAULT_API_BASE;
}

function getRouteOption(routeKey) {
  for (var i = 0; i < API_ROUTE_OPTIONS.length; i++) {
    if (API_ROUTE_OPTIONS[i].key === routeKey) return API_ROUTE_OPTIONS[i];
  }
  return null;
}

function getRouteUrl(routeKey) {
  var item = getRouteOption(routeKey);
  if (!item || !item.url) return '';
  return normalizeApiBase(item.url);
}

function detectRouteByApiBase(input) {
  var normalized = normalizeApiBase(input);
  if (normalized === getRouteUrl(ROUTE_BEIJING)) return ROUTE_BEIJING;
  if (normalized === getRouteUrl(ROUTE_HK)) return ROUTE_HK;
  return ROUTE_CUSTOM;
}

function readStoredValue(Dbase, key) {
  if (Dbase && typeof Dbase.read === 'function') {
    try {
      return Dbase.read(key);
    } catch (e) {console.error(e)}
  }
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch (e) {console.error(e)}
  return null;
}

function writeStoredValue(Dbase, key, value) {
  if (Dbase && typeof Dbase.write === 'function') {
    try {
      Dbase.write(key, value);
    } catch (e) {console.error(e)}
  }
  try {
    if (typeof localStorage !== 'undefined') {
      if (value === null || value === undefined || value === '') localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  } catch (e) {console.error(e)}
}

function loadApiRoute(Dbase) {
  var route = readStoredValue(Dbase, API_ROUTE_STORAGE_KEY);
  if (route && getRouteOption(route)) {
    return route;
  }

  var savedBase = readStoredValue(Dbase, API_BASE_STORAGE_KEY);
  if (savedBase) {
    return detectRouteByApiBase(savedBase);
  }

  return DEFAULT_API_ROUTE;
}

function saveApiRoute(Dbase, routeKey, customBase) {
  var route = getRouteOption(routeKey) ? routeKey : DEFAULT_API_ROUTE;
  var base = '';

  if (route === ROUTE_CUSTOM) {
    base = normalizeApiBase(customBase || DEFAULT_API_BASE);
  } else {
    base = getRouteUrl(route);
  }

  writeStoredValue(Dbase, API_ROUTE_STORAGE_KEY, route);
  writeStoredValue(Dbase, API_BASE_STORAGE_KEY, base);
  return base;
}

function loadApiBase(Dbase) {
  var route = loadApiRoute(Dbase);
  var savedBase = readStoredValue(Dbase, API_BASE_STORAGE_KEY);

  if (route === ROUTE_CUSTOM) {
    if (savedBase) return normalizeApiBase(savedBase);
    return DEFAULT_API_BASE;
  }

  var builtIn = getRouteUrl(route);
  if (builtIn) return builtIn;

  if (savedBase) return normalizeApiBase(savedBase);
  return DEFAULT_API_BASE;
}

function saveApiBase(Dbase, input) {
  var value = normalizeApiBase(input);
  var route = detectRouteByApiBase(value);

  writeStoredValue(Dbase, API_BASE_STORAGE_KEY, value);
  writeStoredValue(Dbase, API_ROUTE_STORAGE_KEY, route);
  return value;
}

function getApiRouteLabel(routeKey) {
  var item = getRouteOption(routeKey);
  return item ? item.label : '未知路线';
}

module.exports = { ROUTE_BEIJING, ROUTE_HK, ROUTE_CUSTOM, API_BASE_STORAGE_KEY, API_ROUTE_STORAGE_KEY, API_ROUTE_OPTIONS, DEFAULT_API_ROUTE, DEFAULT_API_BASE, normalizeApiBase, getRouteOption, getRouteUrl, detectRouteByApiBase, loadApiRoute, saveApiRoute, loadApiBase, saveApiBase, getApiRouteLabel };
