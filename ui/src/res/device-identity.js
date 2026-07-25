export const XIAOYA_INSTALL_ID_STORAGE_KEY = 'xiaoya_install_id';

var DEVICE_TREE_PATHS = [
  '/sys/firmware/devicetree/base/serial-number',
  '/proc/device-tree/serial-number'
];
var MACHINE_ID_PATHS = [
  '/etc/machine-id',
  '/var/lib/dbus/machine-id'
];

function safeString(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : String(value);
}

function normalizeIdentifier(value) {
  var normalized = safeString(value).replace(/\0/g, '').trim().toLowerCase();
  if (!normalized || normalized.length > 256) return '';
  if (!/^[a-z0-9._:-]+$/.test(normalized)) return '';
  return normalized;
}

function resolveDbase(options, bridgeModule) {
  return options.Dbase || options.Datas ||
    (bridgeModule && (bridgeModule.Datas || bridgeModule.Dbase)) ||
    (bridgeModule && bridgeModule.default && (bridgeModule.default.Datas || bridgeModule.default.Dbase)) || null;
}

function constructFiles(candidate) {
  if (!candidate) return null;
  if (candidate.readFile) return candidate;
  if (typeof candidate === 'function') {
    try { return new candidate(); } catch (error) {}
  }
  return null;
}

function resolveFiles(options, bridgeModule) {
  return constructFiles(options.Files || options.filesBridge) ||
    constructFiles(bridgeModule && bridgeModule.Files) ||
    constructFiles(bridgeModule && bridgeModule.default && bridgeModule.default.Files);
}

function resolveShell(options, bridgeModule) {
  return options.Shell || options.shell ||
    (bridgeModule && bridgeModule.Shell) ||
    (bridgeModule && bridgeModule.default && bridgeModule.default.Shell) || null;
}

function readFileWithBridge(Files, path) {
  if (!Files || typeof Files.readFile !== 'function') return '';
  try {
    var response = Files.readFile(path);
    if (typeof response === 'string') return response;
    if (response && (response.code === 0 || response.ok === true) && response.content !== undefined) {
      return safeString(response.content);
    }
  } catch (error) {}
  return '';
}

function readFileWithShell(Shell, path) {
  if (!Shell || typeof Shell.exec !== 'function') return '';
  try {
    var response = Shell.exec('cat ' + path);
    if (typeof response === 'string') return response;
    if (response && Number(response.code) === 0) return safeString(response.output);
  } catch (error) {}
  return '';
}

function readKnownFile(Files, Shell, path) {
  return readFileWithBridge(Files, path) || readFileWithShell(Shell, path);
}

function parseCpuSerial(cpuInfo) {
  var match = safeString(cpuInfo).match(/^\s*Serial\s*:\s*([^\r\n]+)\s*$/im);
  return match ? normalizeIdentifier(match[1]) : '';
}

function readStoredInstallId(Dbase) {
  if (!Dbase || typeof Dbase.read !== 'function') return '';
  try {
    var value = Dbase.read(XIAOYA_INSTALL_ID_STORAGE_KEY);
    if (value && typeof value === 'object' && value.value !== undefined) value = value.value;
    var normalized = normalizeIdentifier(value);
    return normalized.indexOf('xyi_') === 0 ? normalized : '';
  } catch (error) {
    return '';
  }
}

function writeStoredInstallId(Dbase, installId) {
  if (!Dbase || typeof Dbase.write !== 'function') return;
  try { Dbase.write(XIAOYA_INSTALL_ID_STORAGE_KEY, installId); } catch (error) {}
}

function parseRandomBytes(value, expectedLength) {
  if (!value || typeof value.length !== 'number' || value.length < expectedLength) return null;
  var bytes = [];
  for (var i = 0; i < expectedLength; i++) bytes.push(Number(value[i]) & 255);
  return bytes;
}

function shellRandomBytes(Shell, length) {
  if (!Shell || typeof Shell.exec !== 'function') return null;
  try {
    var result = Shell.exec('od -An -v -t x1 -N ' + String(length) + ' /dev/urandom');
    if (!result || Number(result.code) !== 0) return null;
    var parts = safeString(result.output).trim().split(/\s+/);
    if (parts.length < length) return null;
    var bytes = [];
    for (var i = 0; i < length; i++) {
      if (!/^[0-9a-fA-F]{2}$/.test(parts[i])) return null;
      bytes.push(parseInt(parts[i], 16));
    }
    return bytes;
  } catch (error) {
    return null;
  }
}

function randomBytes(options, Shell, length) {
  if (typeof options.randomBytes === 'function') {
    var injected = parseRandomBytes(options.randomBytes(length), length);
    if (injected) return injected;
  }
  try {
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
      var values = new Uint8Array(length);
      crypto.getRandomValues(values);
      var nativeBytes = parseRandomBytes(values, length);
      if (nativeBytes) return nativeBytes;
    }
  } catch (error) {}
  var shellBytes = shellRandomBytes(Shell, length);
  if (shellBytes) return shellBytes;
  var fallback = [];
  for (var i = 0; i < length; i++) fallback.push(Math.floor(Math.random() * 256) & 255);
  return fallback;
}

function bytesToHex(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  return out;
}

function ensureInstallId(Dbase, options, Shell) {
  var existing = readStoredInstallId(Dbase);
  if (existing) return existing;
  var installId = 'xyi_' + bytesToHex(randomBytes(options, Shell, 16));
  writeStoredInstallId(Dbase, installId);
  return installId;
}

function resolveBridge(options) {
  if (options.bridge) return options.bridge;
  try { return require('bridge'); } catch (error) {}
  try { if (typeof bridge !== 'undefined') return bridge; } catch (error2) {}
  return null;
}

export function resolveXiaoyaDeviceIdentity(options) {
  options = options || {};
  var bridgeModule = resolveBridge(options);
  var Dbase = resolveDbase(options, bridgeModule);
  var Files = resolveFiles(options, bridgeModule);
  var Shell = resolveShell(options, bridgeModule);
  var installId = ensureInstallId(Dbase, options, Shell);

  var hardwareId = parseCpuSerial(readKnownFile(Files, Shell, '/proc/cpuinfo'));
  var source = hardwareId ? 'cpu-serial' : '';
  if (!hardwareId) {
    for (var i = 0; i < DEVICE_TREE_PATHS.length; i++) {
      hardwareId = normalizeIdentifier(readKnownFile(Files, Shell, DEVICE_TREE_PATHS[i]));
      if (hardwareId) { source = 'device-tree'; break; }
    }
  }
  if (!hardwareId) {
    for (var j = 0; j < MACHINE_ID_PATHS.length; j++) {
      hardwareId = normalizeIdentifier(readKnownFile(Files, Shell, MACHINE_ID_PATHS[j]));
      if (hardwareId) { source = 'machine-id'; break; }
    }
  }

  return {
    deviceId: hardwareId || installId,
    hardwareId: hardwareId,
    installId: installId,
    source: source || 'install-id'
  };
}

export function getXiaoyaDeviceIdentity(options) {
  return resolveXiaoyaDeviceIdentity(options);
}
