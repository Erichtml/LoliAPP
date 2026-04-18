export const DEFAULT_API_BASE = 'https://api.loliyc.com';
export const API_BASE_STORAGE_KEY = 'global_api_base';

export function normalizeApiBase(input) {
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

export function loadApiBase(Dbase) {
  if (Dbase && typeof Dbase.read === 'function') {
    try {
      return normalizeApiBase(Dbase.read(API_BASE_STORAGE_KEY));
    } catch (e) {}
  }
  try {
    if (typeof localStorage !== 'undefined') {
      var localValue = localStorage.getItem(API_BASE_STORAGE_KEY);
      if (localValue) return normalizeApiBase(localValue);
    }
  } catch (e) {}
  return DEFAULT_API_BASE;
}

export function saveApiBase(Dbase, input) {
  var value = normalizeApiBase(input);

  if (Dbase && typeof Dbase.write === 'function') {
    try {
      Dbase.write(API_BASE_STORAGE_KEY, value);
    } catch (e) {}
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(API_BASE_STORAGE_KEY, value);
    }
  } catch (e) {}

  return value;
}
