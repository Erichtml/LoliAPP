// Support-only presentation and user-confirmed attachment tools. No credentials enter diagnostics.
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const IMAGE_LIMIT = 5 * 1024 * 1024;
const LOG_LIMIT = 2 * 1024 * 1024;
const STATES = {
  open: ['待处理', '#ff9f0a', '#3a2a13'], pending: ['等待到账', '#ff9f0a', '#3a2a13'],
  processing: ['处理中', '#64a8ff', '#182c46'], connecting: ['正在连接', '#64a8ff', '#182c46'],
  resolved: ['已解决', '#32d74b', '#16341f'], paid: ['已到账', '#32d74b', '#16341f'], unlocked: ['已解锁', '#32d74b', '#16341f'],
  closed: ['已关闭', '#a1a1a6', '#2c2c2e'], cancelled: ['已取消', '#a1a1a6', '#2c2c2e'], locked: ['未解锁', '#a1a1a6', '#2c2c2e'],
  expired: ['已过期', '#ff6961', '#3d2022'], failed: ['操作失败', '#ff6961', '#3d2022'],
};
export function statusPresentation(status) {
  const state = Object.prototype.hasOwnProperty.call(STATES, status) ? STATES[status] : ['未知状态', '#a1a1a6', '#2c2c2e'];
  return { label: state[0], color: state[1], backgroundColor: state[2] };
}
export function encodeTextBase64(text) {
  const binary = encodeURIComponent(String(text)).replace(/%([0-9A-F]{2})|([^%])/g, (_, hex, plain) => hex ? String.fromCharCode(parseInt(hex, 16)) : plain);
  const parts = []; let chunk = '';
  for (let i = 0; i < binary.length; i += 3) {
    const a = binary.charCodeAt(i), b = binary.charCodeAt(i + 1), c = binary.charCodeAt(i + 2);
    chunk += BASE64[a >> 2] + BASE64[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4)] + (Number.isNaN(b) ? '=' : BASE64[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6)]) + (Number.isNaN(c) ? '=' : BASE64[c & 63]);
    if (chunk.length >= 16384) { parts.push(chunk); chunk = ''; }
  }
  parts.push(chunk); return parts.join('');
}
function base64Size(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error('文件读取结果无效');
  return encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
}
export function decodeTextBase64(encoded) {
  const size = base64Size(encoded); const parts = []; let chunk = ''; let count = 0;
  for (let i = 0; i < encoded.length; i += 4) {
    const value = (BASE64.indexOf(encoded[i]) << 18) | (BASE64.indexOf(encoded[i + 1]) << 12) | (Math.max(0, BASE64.indexOf(encoded[i + 2])) << 6) | Math.max(0, BASE64.indexOf(encoded[i + 3]));
    for (const shift of [16, 8, 0]) if (count++ < size) chunk += '%' + ((value >> shift) & 255).toString(16).padStart(2, '0');
    if (chunk.length >= 16384) { parts.push(chunk); chunk = ''; }
  }
  parts.push(chunk);
  try { return decodeURIComponent(parts.join('')); } catch (_) { throw new Error('日志必须是 UTF-8 文本'); }
}
export function redactSupportLog(input) {
  return String(input).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/\bBearer\s+[^\s"',;]+/gi, 'Bearer [已隐藏]')
    .replace(/((?:["']?[A-Za-z_]*(?:token|secret|password|passwd|cookie|authorization|serial|deviceid|fingerprint|uin|qq)[A-Za-z_]*["']?)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}\r\n]+)/gi, '$1[已隐藏]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[链接已隐藏]')
    .replace(/\b[A-Z]{2,}\d{8,}\b/g, '[设备编号已隐藏]')
    .replace(/\b\d{8,}\b/g, '[长编号已隐藏]');
}
const CODES = ['HTTP_400','HTTP_401','HTTP_403','HTTP_404','HTTP_413','HTTP_429','HTTP_500','HTTP_502','HTTP_503','INVALID_RESPONSE','INVALID_ATTACHMENT','ATTACHMENT_LIMIT','BODY_TOO_LARGE','DONATION_REQUIRED','UPLOAD_EXPIRED','NETWORK_ERROR','INTERNAL_ERROR','UNKNOWN'];
const safeCode = value => CODES.indexOf(value) >= 0 ? value : 'UNKNOWN';
const integer = value => Number.isFinite(Number(value)) ? Math.max(0, Math.min(1000000, Math.floor(Number(value)))) : 0;
export function buildSupportDiagnostics(input = {}) {
  const events = Array.isArray(input.events) ? input.events.slice(-30).map(event => ({ ok: event.ok === true, code: event.ok === true ? 'OK' : safeCode(event.code), elapsedMs: integer(event.elapsedMs) })) : [];
  return '计算器捐赠反馈诊断（白名单，未采集 QQ/账号/聊天/原始日志）\n' + JSON.stringify({
    version: /^\d+\.\d+\.\d+$/.test(input.version || '') ? input.version : 'unknown',
    generatedAt: new Date(Number.isFinite(input.timestamp) ? input.timestamp : Date.now()).toISOString(),
    connected: input.ready === true, feedbackUnlocked: input.unlocked === true,
    attachments: { images: integer(input.imageCount), logs: integer(input.logCount) },
    lastCode: safeCode(input.lastCode), recentOperations: events,
  }, null, 2);
}
const quote = text => "'" + String(text).replace(/'/g, "'\\''") + "'";
function output(shell, command) {
  if (!shell || typeof shell.exec !== 'function') throw new Error('笔端文件模块不可用');
  const result = shell.exec('sh -c ' + quote(command));
  if (typeof result === 'string') return result.trim();
  if (!result || typeof result.output !== 'string') throw new Error('笔端文件读取失败');
  return result.output.trim();
}
function allowedPath(input) {
  const path = String(input || '').replace(/^file:\/\//, '').replace(/\/$/, '');
  if (/[\x00-\x1f\x7f]/.test(path) || path.split('/').some(part => part === '..') || !/^(?:\/userdisk|\/data\/userdata)(?:\/|$)/.test(path) || path.split('/').some(part => part.startsWith('.'))) throw new Error('只能选择用户存储目录中的文件');
  return path;
}
function realPath(shell, path) { return allowedPath(output(shell, 'readlink -f ' + quote(allowedPath(path)))); }
export function readLocalSupportAttachment(shell, input, kind) {
  const path = realPath(shell, input), name = path.split('/').pop(), ext = name.split('.').pop().toLowerCase();
  const type = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp' }[ext];
  if (name.length > 120 || (kind === 'image' ? !type : !['txt','log'].includes(ext))) throw new Error(kind === 'image' ? '请选择 PNG/JPEG/WebP 图片' : '请选择 .txt/.log 文本日志');
  const limit = kind === 'image' ? IMAGE_LIMIT : LOG_LIMIT;
  const size = Number(output(shell, 'test -f ' + quote(path) + ' && wc -c < ' + quote(path)));
  if (!Number.isSafeInteger(size) || size <= 0 || size > limit) throw new Error(kind === 'image' ? '图片须为 1 字节至 5 MB' : '日志须为 1 字节至 2 MB');
  let base64 = output(shell, 'head -c ' + (limit + 1) + ' ' + quote(path) + ' | base64 -w 0');
  if (base64Size(base64) !== size) throw new Error('文件在读取时发生变化，请重新选择');
  if (kind === 'image') return { name, kind, contentType:type, size, base64, previewSrc:'data:' + type + ';base64,' + base64 };
  const text = redactSupportLog(decodeTextBase64(base64)); base64 = encodeTextBase64(text);
  if (!text || base64Size(base64) > LOG_LIMIT) throw new Error('脱敏后的日志为空或超过 2 MB');
  return { name, kind:'log', contentType:'text/plain', size:base64Size(base64), base64, previewText:text.slice(0,16384), truncated:text.length > 16384 };
}
export function listSupportFiles(shell, input) {
  const dir = realPath(shell, input);
  const result = output(shell, 'for f in ' + quote(dir) + '/*; do if test -d "$f"; then printf "%s/\\n" "$f"; elif test -f "$f"; then printf "%s\\n" "$f"; fi; done | head -201');
  return result.split('\n').filter(Boolean).map(raw => {
    const isDirectory = raw.endsWith('/');
    try { const path = allowedPath(raw), name = path.split('/').pop(); return { path, name, isDirectory }; } catch (_) { return null; }
  }).filter(row => row && row.path.startsWith(dir + '/') && (row.isDirectory || /\.(?:txt|log)$/i.test(row.name))).slice(0,100);
}
