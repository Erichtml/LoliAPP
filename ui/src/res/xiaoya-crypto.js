import CryptoJS from 'crypto-js/core';
import 'crypto-js/enc-base64';
import 'crypto-js/sha256';
import 'crypto-js/hmac';
import 'crypto-js/pbkdf2';
import 'crypto-js/cipher-core';
import 'crypto-js/mode-ctr';
import 'crypto-js/pad-nopadding';
import 'crypto-js/aes';

export const XIAOYA_CRYPTO_VERSION = 1;
export const XIAOYA_CUSTOM_CONFIG_STORAGE_KEY = 'xiaoya_custom_service_config';
export const XIAOYA_PBKDF2_DEFAULT_ITERATIONS = 60000;
export const XIAOYA_CRYPTO_LIBRARY = 'crypto-js@4.2.0';

function safeString(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : String(value);
}

function parseBytes(value, expectedLength) {
  if (!value || typeof value.length !== 'number' || value.length < expectedLength) return null;
  var result = [];
  for (var i = 0; i < expectedLength; i++) result.push(Number(value[i]) & 255);
  return result;
}

function bytesToWordArray(bytes) {
  var words = [];
  for (var i = 0; i < bytes.length; i++) {
    words[i >>> 2] = (words[i >>> 2] || 0) | ((bytes[i] & 255) << (24 - (i % 4) * 8));
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

function wordArrayToBytes(wordArray) {
  var words = wordArray.words || [];
  var length = Number(wordArray.sigBytes || 0);
  var bytes = [];
  for (var i = 0; i < length; i++) bytes.push((words[i >>> 2] >>> (24 - (i % 4) * 8)) & 255);
  return bytes;
}

function bytesToBase64(bytes) {
  return CryptoJS.enc.Base64.stringify(bytesToWordArray(bytes));
}

function base64ToBytes(value) {
  var input = safeString(value).replace(/\s/g, '');
  if (!input || input.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(input)) {
    throw new Error('Invalid Xiaoya encrypted configuration');
  }
  try {
    return wordArrayToBytes(CryptoJS.enc.Base64.parse(input));
  } catch (error) {
    throw new Error('Invalid Xiaoya encrypted configuration');
  }
}

function resolveShell(options) {
  if (options && (options.Shell || options.shell)) return options.Shell || options.shell;
  try {
    var module = require('bridge');
    return module.Shell || (module.default && module.default.Shell) || null;
  } catch (error) {}
  try {
    if (typeof bridge !== 'undefined') return bridge.Shell || (bridge.default && bridge.default.Shell) || null;
  } catch (error2) {}
  return null;
}

function secureRandomBytes(length, options) {
  if (options && typeof options.randomBytes === 'function') {
    var injected = parseBytes(options.randomBytes(length), length);
    if (injected) return injected;
  }
  try {
    var nativeCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (nativeCrypto && typeof nativeCrypto.getRandomValues === 'function') {
      var values = new Uint8Array(length);
      nativeCrypto.getRandomValues(values);
      var nativeBytes = parseBytes(values, length);
      if (nativeBytes) return nativeBytes;
    }
  } catch (error) {}
  var Shell = resolveShell(options || {});
  if (Shell && typeof Shell.exec === 'function') {
    try {
      var response = Shell.exec('od -An -v -t x1 -N ' + String(length) + ' /dev/urandom');
      var parts = response && Number(response.code) === 0 ? safeString(response.output).trim().split(/\s+/) : [];
      if (parts.length >= length) {
        var shellBytes = [];
        for (var i = 0; i < length; i++) {
          if (!/^[0-9a-fA-F]{2}$/.test(parts[i])) { shellBytes = []; break; }
          shellBytes.push(parseInt(parts[i], 16));
        }
        if (shellBytes.length === length) return shellBytes;
      }
    } catch (error2) {}
  }
  throw new Error('Secure random source is unavailable');
}

function normalizeIterations(value, useDefault) {
  var iterations = Number(value);
  if (!isFinite(iterations) || iterations <= 0) iterations = useDefault ? XIAOYA_PBKDF2_DEFAULT_ITERATIONS : 0;
  iterations = Math.floor(iterations);
  if (iterations < 1000 || iterations > 1000000) throw new Error('Invalid Xiaoya PBKDF2 iteration count');
  return iterations;
}

function validateEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' ||
      Number(envelope.v) !== XIAOYA_CRYPTO_VERSION ||
      envelope.kdf !== 'PBKDF2-HMAC-SHA256' ||
      envelope.cipher !== 'AES-256-CTR' ||
      envelope.mac !== 'HMAC-SHA256') {
    throw new Error('Unsupported Xiaoya encrypted configuration');
  }
  return {
    v: XIAOYA_CRYPTO_VERSION,
    kdf: envelope.kdf,
    cipher: envelope.cipher,
    mac: envelope.mac,
    iterations: normalizeIterations(envelope.iterations, false),
    salt: safeString(envelope.salt),
    iv: safeString(envelope.iv),
    ciphertext: safeString(envelope.ciphertext),
    tag: safeString(envelope.tag)
  };
}

function deriveKeys(deviceSecret, salt, iterations) {
  var secret = safeString(deviceSecret);
  if (!secret) throw new Error('Xiaoya device secret is required');
  var material = CryptoJS.PBKDF2(CryptoJS.enc.Utf8.parse(secret), bytesToWordArray(salt), {
    keySize: 64 / 4,
    iterations: iterations,
    hasher: CryptoJS.algo.SHA256
  });
  return {
    encryption: CryptoJS.lib.WordArray.create(material.words.slice(0, 8), 32),
    authentication: CryptoJS.lib.WordArray.create(material.words.slice(8, 16), 32)
  };
}

function macPayload(envelope) {
  return 'v=' + String(envelope.v) +
    '&iterations=' + String(envelope.iterations) +
    '&salt=' + envelope.salt +
    '&iv=' + envelope.iv +
    '&ciphertext=' + envelope.ciphertext;
}

function constantTimeEqual(left, right) {
  var length = Math.max(left.length, right.length);
  var difference = left.length ^ right.length;
  for (var i = 0; i < length; i++) {
    difference |= (left[i % (left.length || 1)] || 0) ^ (right[i % (right.length || 1)] || 0);
  }
  return difference === 0;
}

function encryptCtr(plaintext, key, iv) {
  return CryptoJS.AES.encrypt(plaintext, key, {
    iv: bytesToWordArray(iv),
    mode: CryptoJS.mode.CTR,
    padding: CryptoJS.pad.NoPadding
  }).ciphertext;
}

function decryptCtr(ciphertext, key, iv) {
  return CryptoJS.AES.decrypt(CryptoJS.lib.CipherParams.create({ ciphertext: ciphertext }), key, {
    iv: bytesToWordArray(iv),
    mode: CryptoJS.mode.CTR,
    padding: CryptoJS.pad.NoPadding
  });
}

export function encryptXiaoyaConfig(config, deviceSecret, options) {
  options = options || {};
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Xiaoya custom configuration must be an object');
  }
  var plaintextText = JSON.stringify(config);
  if (!plaintextText || plaintextText.length > 65536) throw new Error('Xiaoya custom configuration is too large');
  var iterations = normalizeIterations(options.iterations, true);
  var salt = secureRandomBytes(16, options);
  var iv = secureRandomBytes(16, options);
  var keys = deriveKeys(deviceSecret, salt, iterations);
  var ciphertext = encryptCtr(CryptoJS.enc.Utf8.parse(plaintextText), keys.encryption, iv);
  var envelope = {
    v: XIAOYA_CRYPTO_VERSION,
    kdf: 'PBKDF2-HMAC-SHA256',
    cipher: 'AES-256-CTR',
    mac: 'HMAC-SHA256',
    iterations: iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: CryptoJS.enc.Base64.stringify(ciphertext),
    tag: ''
  };
  envelope.tag = CryptoJS.enc.Base64.stringify(
    CryptoJS.HmacSHA256(CryptoJS.enc.Utf8.parse(macPayload(envelope)), keys.authentication)
  );
  return envelope;
}

export function decryptXiaoyaConfig(input, deviceSecret) {
  var envelope = input;
  if (typeof input === 'string') {
    try { envelope = JSON.parse(input); }
    catch (error) { throw new Error('Invalid Xiaoya encrypted configuration'); }
  }
  envelope = validateEnvelope(envelope);
  var salt = base64ToBytes(envelope.salt);
  var iv = base64ToBytes(envelope.iv);
  var ciphertextBytes = base64ToBytes(envelope.ciphertext);
  var suppliedTag = base64ToBytes(envelope.tag);
  if (salt.length !== 16 || iv.length !== 16 || suppliedTag.length !== 32) {
    throw new Error('Invalid Xiaoya encrypted configuration');
  }
  var keys = deriveKeys(deviceSecret, salt, envelope.iterations);
  var expectedTag = wordArrayToBytes(
    CryptoJS.HmacSHA256(CryptoJS.enc.Utf8.parse(macPayload(envelope)), keys.authentication)
  );
  if (!constantTimeEqual(suppliedTag, expectedTag)) throw new Error('Xiaoya configuration authentication failed');
  var plaintext;
  try {
    plaintext = CryptoJS.enc.Utf8.stringify(
      decryptCtr(bytesToWordArray(ciphertextBytes), keys.encryption, iv)
    );
  } catch (error2) {
    throw new Error('Invalid Xiaoya encrypted configuration');
  }
  try {
    var config = JSON.parse(plaintext);
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('invalid');
    return config;
  } catch (error3) {
    throw new Error('Invalid Xiaoya encrypted configuration');
  }
}

export function saveXiaoyaCustomConfig(Dbase, config, deviceSecret, options) {
  if (!Dbase || typeof Dbase.write !== 'function') throw new Error('Dbase is unavailable');
  var envelope = encryptXiaoyaConfig(config, deviceSecret, options);
  Dbase.write(XIAOYA_CUSTOM_CONFIG_STORAGE_KEY, envelope);
  return envelope;
}

export function loadXiaoyaCustomConfig(Dbase, deviceSecret) {
  if (!Dbase || typeof Dbase.read !== 'function') return null;
  var stored = Dbase.read(XIAOYA_CUSTOM_CONFIG_STORAGE_KEY);
  if (stored === undefined || stored === null || stored === '') return null;
  return decryptXiaoyaConfig(stored, deviceSecret);
}

export function clearXiaoyaCustomConfig(Dbase) {
  if (!Dbase || typeof Dbase.write !== 'function') return false;
  Dbase.write(XIAOYA_CUSTOM_CONFIG_STORAGE_KEY, null);
  return true;
}
