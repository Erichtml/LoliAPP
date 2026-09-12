import { BEIJIN_API_URL } from '../res/base.js';

var DEFAULT_API_BASE = BEIJIN_API_URL;
var API_BASE_STORAGE_KEY = 'global_api_base';

function normalizeApiBase(input) {
  var value = '';
  if (typeof input === 'string') value = input.trim();
  else if (input && typeof input === 'object' && typeof input.url === 'string') value = input.url.trim();
  if (!value) return DEFAULT_API_BASE;
  if (!/^https?:\/\//i.test(value)) value = 'https://' + value;
  value = value.replace(/\/+$/, '');
  return value || DEFAULT_API_BASE;
}

function readStoredValue(Dbase, key) {
  if (Dbase && typeof Dbase.read === 'function') {
    try { return Dbase.read(key); } catch (e) { console.error(e); }
  }
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch (e) { console.error(e); }
  return null;
}

function loadApiBase(Dbase) {
  var savedBase = readStoredValue(Dbase, API_BASE_STORAGE_KEY);
  if (savedBase) return normalizeApiBase(savedBase);
  return DEFAULT_API_BASE;
}

export { DEFAULT_API_BASE, loadApiBase };