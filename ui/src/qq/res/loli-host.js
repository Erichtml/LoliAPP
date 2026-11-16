import { registerNativeCore } from './native-core.js';
import { setTimeout } from './runtime-timers.js';
import { appid } from './version.js';
const ORIGIN = 'http://127.0.0.1:18090';
let bridgeModule = null;
let sequence = 0;
let localKeyboard=null;
export function registerLocalKeyboard(handler){localKeyboard=handler;}
export function registerHostBridge(M) {
  bridgeModule = M && M.default ? M.default : M;
  registerNativeCore(bridgeModule);
}
function fetchModule() {
  if (!bridgeModule) { try { registerHostBridge(require('bridge')); } catch (e) {} }
  let F = bridgeModule && bridgeModule.Fetch;
  if (typeof F === 'function' && !F.fetch) F = new F();
  if (!F || !F.fetch) throw new Error('原生网络模块尚未就绪');
  return F;
}
export async function hostRequest(path, payload, timeout) {
  const res = await fetchModule().fetch(ORIGIN + path, {
    method: payload === undefined ? 'GET' : 'POST', timeout: timeout || 5,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  let data;
  try { data = await res.json(); } catch (e) { data = JSON.parse(await res.text()); }
  if (typeof data === 'string') data = JSON.parse(data);
  return { status: Number(res.status || res.statusCode || 200), data: data };
}
function toast(message) {
  try { $falcon.toast(message); } catch (e) {}
}
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function requireHost() {
  try { const r = await hostRequest('/ping'); if (r.data && r.data.ok) return true; } catch (e) {}
  toast('请先打开 LoliAPP 桌面，再返回重试');
  return false;
}
export async function hostSelect(kind, text, options) {
  if (!await requireHost()) return null;
  const req = appid + '_' + Date.now().toString(36) + '_' + (++sequence);
  const caller = 'falcon://' + appid + '/index';
  const config = options || {};
  const query = kind === 'kb'
    ? '/kb?kbReq=' + req + '&data=' + encodeURIComponent(text || '') + '&placeholder=' + encodeURIComponent(config.placeholder || '') + '&inputMode=' + encodeURIComponent(config.inputMode || 'text')
    : '/gl?glReq=' + req + '&glCaller=' + encodeURIComponent(caller);
  const deadline = Date.now() + 10 * 60 * 1000;
  let failures = 0;
  while (Date.now() < deadline) {
    try {
      const r = await hostRequest(query, undefined, 65);
      if (r.status === 200 && r.data && r.data.ts) return r.data.cancelled ? null : r.data.value;
      if (r.status === 409 && r.data && r.data.error === 'replaced') continue;
      if (r.status === 504) continue;
      toast(r.data && r.data.error === 'busy' ? 'LoliAPP 正在处理另一个输入请求' : '请更新 LoliAPP 后重试');
      return null;
    } catch (e) {
      if (++failures >= 3) { toast('LoliAPP 连接中断，请重试'); return null; }
      await delay(500 * failures);
    }
  }
  return null;
}
export function openHostKeyboard(text, options) { return localKeyboard ? localKeyboard(text,options) : hostSelect('kb', text, options && options.loadOptions ? Object.assign({}, options, options.loadOptions) : options); }
export function openHostGallery() { return hostSelect('gl'); }
export async function openHostTool(kind) {
  if (!await requireHost()) return null;
  const req = appid + '_' + Date.now().toString(36) + '_' + (++sequence);
  try {
    const opened = await hostRequest('/app/tool/open', { req, kind, caller: 'falcon://' + appid + '/index' });
    if (!opened.data || !opened.data.ok) { toast('工具正忙，请稍后重试'); return null; }
    const deadline = Date.now() + 10 * 60 * 1000;
    while (Date.now() < deadline) {
      await delay(700);
      const r = await hostRequest('/app/tool/result?req=' + encodeURIComponent(req));
      if (r.data && r.data.done) return r.data.cancelled ? null : r.data.value;
      if (r.status !== 200) return null;
    }
  } catch (e) { toast('LoliAPP 工具连接中断'); }
  return null;
}
export function hostNotify(msg, clear) {
  hostRequest('/app/notification', { message: msg, clear: clear || '', caller: appid }).catch(() => {});
}
export async function refreshHostSession() {
  try {
    const r = await hostRequest('/app/session');
    if (!r.data || !r.data.ok) return;
    const D = bridgeModule && (bridgeModule.Datas || bridgeModule.Dbase);
    if (!D || !D.read) return;
    // Share only the current login token in memory. Never copy passwords or persist a stale token.
    if (!D.__hostOriginalRead) {
      D.__hostOriginalRead = D.read.bind(D);
      D.read = function(key) { return key === 'sys_login_session' ? D.__hostSession : D.__hostOriginalRead(key); };
    }
    D.__hostSession = r.data.session || null;
  } catch (e) {}
}

export async function copyHostText(text) {
  try {
    const result = await hostRequest('/clip', { op: 'write', text: String(text || '') });
    return result.status === 200 && !!(result.data && result.data.ok);
  } catch (e) { return false; }
}
