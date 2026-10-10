// 笔上 QQ（LoliAPP 侧）自有服务对接层。
//
// 唯一外部服务是自有控制面（默认 QQBOT_SERVER_BASE_URL）。本文件里没有第三方中转：
// 既没有 access_key 协议，也没有任何中转域名；NapCat 只通过控制面的实例通道暴露。
//
// 复用契约与 device/src/res/account-flow.js、account-runtime.js 完全一致，
// 保证词典笔客户端、用户网站、LoliAPP 三端判定顺序相同。

import { resolveDeviceId } from './qq-device-id.js';

export const QQBOT_SERVER_BASE_URL = 'https://qq.tesbin.top:10002';

const LEGACY_QQBOT_SERVER_BASE_URL = 'https://qq.tesbin.top';

export const SERVER_BASE_URL_KEY = 'ob_qqbot_server_base';
export const DEVICE_IDENTITY_KEY = 'ob_qqbot_device_identity';
export const ACCOUNT_SESSION_KEY = 'ob_account_session';
export const WS_CONFIG_KEY = 'ob_ws_config';
export const DEVICE_TOKEN_KEY = 'ob_device_token';

const CONNECTION_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

export const ENTRY_STATES = {
  loading: 'loading',
  registering: 'registering',
  chooseMode: 'choose_mode',
  custom: 'custom',
  purchaseRequired: 'purchase_required',
  accountMismatch: 'account_mismatch',
  deploying: 'deploying',
  waitingScan: 'waiting_scan',
  ready: 'ready',
  failed: 'failed',
};

const ENTRY_TEXTS = {
  loading: '正在检查账号状态',
  registering: '正在登记这台设备',
  choose_mode: '请选择部署方式',
  custom: '请配置自有 NapCat 接入',
  purchase_required: '请先购买或续费会员',
  account_mismatch: '当前登录的 QQ 与购买账号不一致',
  deploying: '正在准备 QQ 运行环境',
  waiting_scan: '请使用手机 QQ 扫描二维码',
  ready: 'QQ 已就绪',
  failed: '暂时无法进入 QQ',
};

const NAPCAT_TEXTS = {
  not_deployed: '正在准备 QQ 运行环境',
  starting: '正在准备 QQ 运行环境',
  waiting_qr: '正在准备登录二维码',
  waiting_scan: '请使用手机 QQ 扫描二维码',
  logged_in: 'QQ 已登录',
  expired: '二维码已过期，请刷新',
  failed: '暂时无法登录 QQ',
};

function text(value) { return String(value === undefined || value === null ? '' : value).trim(); }

export function normalizeBaseUrl(value) {
  let raw = text(value).replace(/\/+$/, '');
  if (!raw) return QQBOT_SERVER_BASE_URL;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  return raw.toLowerCase() === LEGACY_QQBOT_SERVER_BASE_URL ? QQBOT_SERVER_BASE_URL : raw;
}

// 固件在读取失败或键不存在时会返回 {error, errorMessage} 包装对象（例如
// `get storage failed!`）。这种对象不是业务数据，必须当成“没有值”，
// 否则会被后续的读改写逻辑当作旧会话合并回存储。
export function isStoreErrorEnvelope(value) {
  if (!value || typeof value !== 'object') return false;
  const code = value.error !== undefined ? value.error : value.errCode;
  if (code === undefined || code === null || code === '' || code === 0 || code === '0' || code === false) return false;
  return value.data === undefined && value.value === undefined && value.result === undefined;
}

// 宿主存储可能返回对象，也可能返回 JSON 文本（原生 Dbase 会原样吐出字符串）。
function parseStoredValue(value) {
  if (typeof value !== 'string') return value;
  const raw = value.trim();
  if (!raw) return value;
  const head = raw.charAt(0);
  if (head !== '{' && head !== '[' && head !== '"') return value;
  try { return JSON.parse(raw); } catch (_) { return value; }
}

export function buildCachedAvatarUrl(selfId) {
  const id = String(selfId || '').trim();
  return id ? 'https://q1.qlogo.cn/g?b=qq&nk=' + encodeURIComponent(id) + '&s=140' : '';
}

export function readCachedQQIdentity(dbase) {
  let config = null;
  let session = null;
  try { config = readStored(dbase, 'ob_ws_config') || {}; } catch (_) {}
  try { session = readStored(dbase, ACCOUNT_SESSION_KEY) || {}; } catch (_) {}
  const selfId = String((config && config.selfId) || (session && session.qqUin) || '').trim();
  const selfNick = String((config && config.selfNick) || '').trim();
  const source = config && config.selfId ? 'ws_config' : (session && session.qqUin ? 'account_session' : '');
  return { selfId, selfNick, avatarUrl: buildCachedAvatarUrl(selfId), source };
}

export function readStored(dbase, key) {
  try {
    const value = dbase && typeof dbase.read === 'function' ? dbase.read(key) : null;
    const parsed = parseStoredValue(value);
    if (parsed === '[object Object]') return null;
    return isStoreErrorEnvelope(parsed) ? null : parsed;
  } catch (_) { return null; }
}

export function credentialText(value) {
  if (value && typeof value === 'object') return text(value.token || value.deviceToken || value.value || value.data);
  const result = text(value);
  return result === '[object Object]' ? '' : result;
}

export function writeStored(dbase, key, value) {
  try { return Boolean(dbase && typeof dbase.write === 'function' && dbase.write(key, value) !== false); } catch (_) { return false; }
}

// 宿主 storage 的写入是异步的。跨页交接（本页写标记 → 跳转 → 目标页 hydrate 读回）
// 必须先等落盘，否则目标页读到旧值——真机上表现为「选了官方服务又弹回选择接入方式」。
// 永远 resolve：没有 flush 能力或 flush 失败时退化为立即跳转，不能把用户卡在按钮上。
export function flushStored(dbase) {
  try {
    if (dbase && typeof dbase.flush === 'function') {
      return Promise.resolve(dbase.flush()).then(() => undefined, () => undefined);
    }
  } catch (_) {}
  return Promise.resolve();
}

export function serverBaseUrl(dbase) {
  return normalizeBaseUrl(readStored(dbase, SERVER_BASE_URL_KEY));
}

export function toWebSocketOrigin(baseUrl) {
  const base = normalizeBaseUrl(baseUrl);
  return base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
}

export function buildDeviceWsUrl(baseUrl, token, connectionId) {
  const parts = [];
  if (token) parts.push(`token=${encodeURIComponent(String(token))}`);
  if (connectionId) parts.push(`connection_id=${encodeURIComponent(String(connectionId))}`);
  return `${toWebSocketOrigin(baseUrl)}/ws/device${parts.length ? `?${parts.join('&')}` : ''}`;
}

// 单端口实例通道：/i/<instanceId>/ws。路径不是凭证，token 仍由服务端校验。
export function buildInstanceWsUrl(baseUrl, instanceId, token) {
  const id = text(instanceId);
  const origin = toWebSocketOrigin(baseUrl);
  if (!id) return buildDeviceWsUrl(baseUrl, token, '');
  return `${origin}/i/${encodeURIComponent(id)}/ws?token=${encodeURIComponent(String(token || ''))}`;
}

// Falcon QuickJS 不保证有 URL 构造器（见 device/src/res/url-runtime.js 的兼容分支），
// 这里只用正则取主机名，http/https/ws/wss 通用。
const URI_HOST = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i;

export function hostOf(value) {
  const match = text(value).match(URI_HOST);
  if (!match) return '';
  const authority = match[1].toLowerCase();
  if (authority.indexOf('@') >= 0) return '';
  if (authority.charAt(0) === '[') {
    const end = authority.indexOf(']');
    return end > 0 ? authority.slice(0, end + 1) : '';
  }
  return authority.split(':')[0];
}

export function ownServerHost() { return hostOf(QQBOT_SERVER_BASE_URL); }

export function isOwnServerUrl(value) {
  const host = hostOf(value);
  return Boolean(host) && host === ownServerHost();
}

export function readAccountSession(dbase) {
  // 第 2 个参数（可选）= 原生 Dbase：给入口这类"不能等 Falcon hydrate"的页面用。
  // 由于组合存储现在**同时写两份**，原生那份是新鲜的，可以直接原生优先。
  const nativeStore = arguments.length > 1 ? arguments[1] : null;
  const value = nativeStore
    ? readIdentityStored(dbase, nativeStore, ACCOUNT_SESSION_KEY)
    : readStored(dbase, ACCOUNT_SESSION_KEY);
  if (!value || typeof value !== 'object') return null;
  if (!value.qqUin) return null;
  return {
    qqUin: text(value.qqUin),
    nickname: text(value.nickname),
    accountId: text(value.accountId),
    sessionToken: text(value.sessionToken),
    deviceId: text(value.deviceId),
    baseUrl: normalizeBaseUrl(value.baseUrl),
    updatedAt: Number(value.updatedAt || 0),
  };
}

export function hasWritableStore(value) {
  return Boolean(value && typeof value.read === 'function' && typeof value.write === 'function');
}


export function writeAccountSession(dbase, patch) {
  const merged = { ...(readStored(dbase, ACCOUNT_SESSION_KEY) || {}), ...(patch || {}), updatedAt: Date.now() };
  writeStored(dbase, ACCOUNT_SESSION_KEY, merged);
  return merged;
}

export function clearAccountSession(dbase) { writeStored(dbase, ACCOUNT_SESSION_KEY, null); }

export function clearLocalQqSession(dbase) {
  for (const key of [ACCOUNT_SESSION_KEY, DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, WS_CONFIG_KEY]) writeStored(dbase, key, null);
}

// 通用二次确认（2026-09-25）。销毁性操作（例如「重置实例数据」）必须**失败关闭**：
// 宿主弹窗拿不到时绝不能"当作已确认"直接执行 —— 那等于没有任何警告就清掉用户数据。
// 返回值表示是否真的弹出了确认框，调用方据此提示"无法弹出确认框，请重试"。
export function confirmWith(modal, options = {}, onConfirm) {
  const opts = options && typeof options === 'object' ? options : {};
  const run = () => { if (typeof onConfirm === 'function') onConfirm(); };
  const isCancel = (result) => result === '取消' || result === 'cancel' || result === 'Cancel'
    || result === false || result === 0 || result === '0' || result === null || result === undefined;
  // 宿主 modal 可能来路不同（页面注入 / requireModule / jsapi），逐个尝试。
  const candidates = [modal];
  try { if (typeof weex !== 'undefined' && weex.requireModule) candidates.push(weex.requireModule('modal')); } catch (_) {}
  try { if (typeof require === 'function') candidates.push(require('modal')); } catch (_) {}
  try { if (typeof $falcon !== 'undefined' && $falcon && $falcon.jsapi && $falcon.jsapi.modal) candidates.push($falcon.jsapi.modal); } catch (_) {}
  const usable = candidates.find((item) => item && typeof item.confirm === 'function');
  if (!usable) {
    // 默认失败关闭；只有调用方显式声明 fallback:'run'（用户意图已经明确、且不需要警告的动作）才直放行。
    if (opts.fallback === 'run') run();
    return false;
  }
  let settled = false;
  const finish = (result) => {
    if (settled) return;
    settled = true;
    if (!isCancel(result)) run();
  };
  try {
    usable.confirm({
      message: String(opts.message || ''),
      okTitle: String(opts.okTitle || '确定'),
      cancelTitle: String(opts.cancelTitle || '取消'),
    }, finish);
  } catch (_) {
    if (opts.fallback === 'run') run();
    return false;
  }
  // 回调异常/不回调的宿主兜底：弹窗调用成功但 10 秒内没回调，就当取消处理，
  // 避免 settle 悬挂；用户再点一次即可（此时不会再被 Promise 状态卡住）。
  setTimeout(() => { settled = true; }, 10000);
  return true;
}

export function confirmLogout(modal, onConfirm) {
  // 「退出登录」用户意图已经很明确，且清的是本地登录态（重新登录即可恢复）：
  // 拿不到弹窗时直放行，不能点了没反应。
  return confirmWith(modal, {
    message: '退出账号？本地登录状态将被清除。',
    okTitle: '退出登录',
    cancelTitle: '取消',
    fallback: 'run',
  }, onConfirm);
}

// 购买页/用户网站需要一个能访问账号接口的短期凭证。设备尚未因付款激活时，
// 设备令牌还不存在，回落到扫码刚签发的账号会话令牌即可；设备令牌优先，
// 避免把账号会话暴露到已经可以使用设备通道的场景。
export function websiteCredential(dbase) {
  const deviceToken = credentialText(readStored(dbase, DEVICE_TOKEN_KEY));
  if (deviceToken) return deviceToken;
  // 不调用 readAccountSession：购买页可能刚从扫码结果恢复，账号展示字段
  // 尚未完整写入，但 sessionToken 已经足够访问网站接口。
  const session = readStored(dbase, ACCOUNT_SESSION_KEY);
  return credentialText(session && session.sessionToken);
}

// 付款码取值的唯一入口：订单创建响应、订单刷新响应、用户网站返回的形状都要能吃。
// 以前各处自己拼 `payment.qrPayload || payment.payUrl || order.payUrl || ...`，
// 漏一种形状就表现为「第一次购买二维码出不来」。
export function paymentPayloadOf(order) {
  if (!order || typeof order !== 'object') return '';
  const payment = order.payment && typeof order.payment === 'object' ? order.payment : {};
  const candidates = [
    payment.qrPayload, payment.payUrl, order.qrPayload, order.payUrl, order.payInfo, order.codeUrl,
  ];
  for (const candidate of candidates) {
    const text = credentialText(candidate);
    if (text) return text;
  }
  return '';
}

// 实例状态人话化：控制面会返回 provisioning / waiting_login / stopped 这类内部状态码，
// 直接印给用户就是「停了但没说明原因」。入口/部署/账号面板统一走这里，避免各页各写一份。
export const INSTANCE_STATE_TEXTS = Object.freeze({
  not_deployed: '还没有准备 QQ 运行环境',
  provisioning: '正在创建 QQ 运行环境',
  starting: '正在准备 QQ 运行环境',
  running: 'QQ 运行环境已就绪',
  ready: 'QQ 运行环境已就绪',
  waiting_qr: '正在准备登录二维码',
  waiting_login: '等待使用手机 QQ 扫码登录',
  waiting_scan: '请使用手机 QQ 扫描二维码',
  logged_in: 'QQ 已登录',
  expired: '二维码已过期，正在换一张',
  resetting: '正在重置 QQ 运行环境，稍后可获取二维码',
  stopped: 'QQ 运行环境已暂停',
  failed: '准备 QQ 运行环境失败',
  deleting: '正在清理 QQ 运行环境',
});

export function describeInstanceState(instance) {
  if (!instance || !instance.id) return '还没有准备 QQ 运行环境，请先完成部署';
  if (instance.isLogin === true) return 'QQ 已登录';
  if (instance.matchesAccount === false) return 'QQ 不一致：当前登录的 QQ 与账号不是同一个，请用账号 QQ 重新扫码';
  if (instance.isOffline === true) return 'QQ 已掉线，正在等待重新登录';
  const key = String(instance.state || instance.status || '');
  return INSTANCE_STATE_TEXTS[key] || '正在准备 QQ 运行环境，请稍候（可点「重新检查」）';
}


// 2026-09-20 真机回归：账号面板一打开就自动跳回消息页，把用户紧接着点开的
// 商店一起顶掉（商店正是面板里的入口），表现为「根本没时间点订单」。
// 统一守卫：延迟 / 后台跳转只在页面仍然是当前可见页、且目标明确时才允许执行。
// 页面已被隐藏（onHide）= 用户已经自己跳走了，排队中的跳转必须放弃。
export function shouldAutoNavigate({ pageVisible = false, targetRoute = '' } = {}) {
  if (pageVisible !== true) return false;
  return Boolean(text(targetRoute));
}

// ===== 自有 NapCat 接入：模式选择与配置步进（spec §7）=====

export const MODE_CHOICE_KEY = 'ob_mode_choice';
export const MODE_CHOICE_OFFICIAL = 'official';
// 2026-09-25：自由部署也要记住选择，否则入口页每次都会再弹一次模式选择。
export const MODE_CHOICE_CUSTOM = 'custom';
// 本地记住「当前用的是自有通道」，让入口页不必为了判断模式多发一次网络请求。
export const CUSTOM_CHANNEL_KEY = 'ob_custom_channel';


// 入口路由决策：
//   已有自有通道 → 直接进聊天页（不再问模式）；
//   用户已经选过「官方服务」或已有官方实例 → 返回空串，交给原有 entry 状态机；
//   否则先去模式选择页。
export function decideModeRoute({ hasCustomChannel = false, hasOfficialInstance = false, modeChoice = '' } = {}) {
  if (hasCustomChannel) return 'apps_qqbot';
  if (String(modeChoice || '') === MODE_CHOICE_OFFICIAL) return '';
  if (hasOfficialInstance) return '';
  return 'apps_qqbot_mode';
}

// 自有配置页的步进：还没选协议 → 选协议；正向 → 填地址；反向 → 显示我们生成的接入地址。
export function decideCustomStep({ channel = null, mode = '', qqUin = '' } = {}) {
  // 2026-09-25 方案 A：自有通道在服务端**按 QQ 号**建（缺 QQ 直接 400/401 QQ_REQUIRED），
  // 而账号登录已整条删除 —— 所以这一步必须先把"你的 QQ 号"填出来，再谈选协议/填地址。
  if (!String(qqUin || '').trim()) return 'need-qq';
  const picked = String(mode || '');
  const kind = String((channel && channel.kind) || '');
  if (!picked) return kind ? 'ready' : 'pick-mode';
  if (picked === 'forward') return kind === 'custom-forward' ? 'ready' : 'forward-form';
  return kind === 'custom-reverse' ? 'ready' : 'reverse-setup';
}

// ===== 设备优先入口决策（2026-09-25 主人定的新用户 / 老用户流程）=====
//
// 原话：新用户打开笔上QQ → 自动把设备注册为新设备（不输账号密码）→ 给「自由部署 / 官方部署」
// 选择页；选自由部署则不管他；选官方部署 → 商店页（会员直接充到设备上）→ 部署官方实例 →
// 最后扫码登 QQ。老用户凭设备直接进去。
//
// 所以这一步**不再要求先有 QQ 号**：设备本身就是身份主键，账号只是最后的锦上添花。
export function decideDeviceEntry({
  registered = false,
  hasCustomChannel = false,
  modeChoice = '',
  hasOfficialInstance = false,
  subscription = null,
  instance = null,
  account = null,
} = {}) {
  // ① 本地还没有设备身份 → 交给调用方静默登记，登记完再回来重新决策
  if (!registered) return { step: 'register', state: ENTRY_STATES.registering, route: '', action: 'register_device', reason: '设备尚未登记' };
  // ② 自由部署：自有通道配好就直接进聊天，官方那套（会员 / 官方实例）完全不参与
  if (hasCustomChannel) return { step: 'ready', state: ENTRY_STATES.ready, route: 'apps_qqbot', action: 'open_chat', reason: '' };
  const mode = String(modeChoice || '');
  const official = mode === MODE_CHOICE_OFFICIAL;
  if (mode === MODE_CHOICE_CUSTOM) return { step: 'custom', state: ENTRY_STATES.custom, route: 'apps_qqbot_custom', action: 'configure_custom', reason: '' };
  // ③ 没选过部署方式、也还没有官方实例（老设备）→ 先让用户选
  if (mode !== MODE_CHOICE_OFFICIAL && !hasOfficialInstance) {
    return { step: 'choose_mode', state: ENTRY_STATES.chooseMode, route: 'apps_qqbot_mode', action: 'choose_mode', reason: '' };
  }
  // ④ 官方部署：**只要没有有效会员，一律先给"自由部署 / 官方部署"二选一**，无例外。
  //
  //    主人 2026-09-25 两次明确要求：「会员到期了或者没开通会员的新用户应该是先进选择，
  //    自由部署还是官方部署界面；应该给用户一个选择，不要直接推进'请先购买会员'界面」。
  //    曾经加过"刚选过官方就直进商店"的例外（怕商店↔选择页来回跳），但真机表现就是
  //    用户点过一次官方之后，再进笔上QQ 直接被推进商店、看不到选择页 —— 所以去掉例外。
  //    防止来回跳改在**跳转方向**上解决：模式页选官方后直接去商店（见 mode.vue），
  //    商店不再绕回入口页，于是不会"入口页判未购买 → 商店 → 返回 → 又判"地循环。
  //
  //    另外（2026-09-24 真机事故）：`subscription` 为 null/undefined 表示"这次没问到会员状态"
  //    （宿主 Fetch 偶尔把失败的请求变成空的 2xx），不当成"未授权"处理。
  const subscriptionKnown = Boolean(subscription && typeof subscription === 'object');
  if (subscriptionKnown && subscription.authorized !== true) {
    return { step: 'choose_mode', state: ENTRY_STATES.chooseMode, route: 'apps_qqbot_mode', action: 'choose_mode', reason: '没有有效会员，请先选择部署方式' };
  }
  const napcat = napcatFromInstanceStatus(instance);
  if (napcat.state === 'logged_in') {
    // 2026-09-25 主人要求：「把 QQ 号登录完全删干净」—— 官方部署的"最后扫码登 QQ"就是**部署页里
    // 的 NapCat 扫码**，NapCat 登录成功后服务端已经拿到 QQ 号（instance.qqUin），
    // 所以**不再有独立的账号登录步骤**（也删掉了 `bind_qq → apps_qqbot_login` 这条路由）。
    // 账号行只用于用户网站/订单展示，缺失不影响进聊天。
    const qq = text(account && account.qqUin);
    // 只有账号**已经绑了 QQ** 且与 NapCat 当前登录的 QQ 不一致时才算"不是同一个 QQ"
    if (qq && napcat.qqUin && napcat.qqUin !== qq) {
      return { step: 'account_mismatch', state: ENTRY_STATES.accountMismatch, route: 'apps_qqbot_deploy', action: 'logout_napcat', reason: '当前登录的 QQ 不是同一个 QQ' };
    }
    return { step: 'ready', state: ENTRY_STATES.ready, route: 'apps_qqbot', action: 'open_chat', reason: '' };
  }
  if (napcat.state === 'failed') return { step: 'failed', state: ENTRY_STATES.failed, route: 'apps_qqbot_deploy', action: 'retry', reason: napcat.loginError };
  if (napcat.state === 'starting') return { step: 'deploying', state: ENTRY_STATES.deploying, route: 'apps_qqbot_deploy', action: 'wait', reason: '' };
  if (napcat.state === 'not_deployed' && !napcat.instanceExists) {
    return { step: 'deploying', state: ENTRY_STATES.deploying, route: 'apps_qqbot_deploy', action: 'ensure_instance', reason: '' };
  }
  if (napcat.state === 'waiting_qr' || napcat.state === 'expired') {
    return { step: 'waiting_scan', state: ENTRY_STATES.waitingScan, route: 'apps_qqbot_deploy', action: 'refresh_qr', reason: '' };
  }
  return { step: 'waiting_scan', state: ENTRY_STATES.waitingScan, route: 'apps_qqbot_deploy', action: 'show_qr', reason: '' };
}

// 新用户不输账号密码：本地没有登记过就静默把**这台设备**登记成新设备（设备 = 身份主键）。
// 老用户（本地已有 deviceId + 设备令牌）直接复用，不打任何网络请求。
// 硬件串号走统一稳定来源链（qq-device-id.js），并同时落一份到存储之外的身份文件，
// 避免本地被清空后重新登记成"新设备"、实例绑定漂移。
export async function ensureDeviceRegistered({
  client, dbase, shell = null, nativeStore = null, appVersion = 'loliapp', screen = null, onSource = null, onStage = null, forceRefresh = false,
} = {}) {
  const stage = typeof onStage === 'function' ? onStage : function () {};
  const identity = resolveDeviceIdentity(dbase, readHardwareSerial(shell, onSource), shell, nativeStore);
  const storedIdentity = readIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY) || {};
  const existingDeviceId = text(storedIdentity.deviceId);
  const existingToken = text(readIdentityStored(dbase, nativeStore, DEVICE_TOKEN_KEY));
  // 老用户：设备 + 令牌都在，直接用
  if (!forceRefresh && existingDeviceId && existingToken) {
    stage('reuse', { deviceId: existingDeviceId });
    return { created: false, reused: true, deviceId: existingDeviceId, deviceToken: existingToken, identity: storedIdentity };
  }
  if (!client || typeof client.registerDevice !== 'function') throw new Error('网络模块不可用');
  stage('register', { serial: String(identity.serial || '') });
  let result;
  try { result = await client.registerDevice({
    serial: String(identity.serial || ''),
    connectionId: String(identity.connectionId || ''),
    appVersion,
    screen: screen && typeof screen === 'object' ? screen : undefined,
  }); } catch (error) {
    if (forceRefresh) error.message = '设备登记失败：' + error.message;
    throw error;
  }
  const device = (result && result.device) || {};
  const returnedDeviceId = text(device.id || (result && result.deviceId));
  if (forceRefresh && !returnedDeviceId) throw Object.assign(new Error('设备登记未返回设备ID，已停止恢复'), { code: 'DEVICE_REGISTRATION_INCOMPLETE' });
  const deviceId = returnedDeviceId || existingDeviceId;
  if (!deviceId) throw new Error('设备登记返回信息不完整');
  if (forceRefresh && existingDeviceId && deviceId !== existingDeviceId) {
    throw Object.assign(new Error('重新登记返回了不同设备，已停止恢复以保护原绑定'), { code: 'DEVICE_IDENTITY_MISMATCH' });
  }
  const bootstrapToken = text((result && result.bootstrapToken) || device.bootstrapToken || (forceRefresh ? '' : storedIdentity.bootstrapToken));
  const next = { ...storedIdentity, ...identity, deviceId, bootstrapToken };
  writeIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY, next);
  if (shell) writeIdentityFile(shell, next);
  // 首次登记允许稍后授权；凭据恢复则必须拿到本次授权的新令牌，失败不得吞掉。
  let deviceToken = forceRefresh ? '' : existingToken;
  if (bootstrapToken) {
    try {
      const issued = await client.issueDeviceToken(deviceId, bootstrapToken);
      deviceToken = text(issued && issued.token) || deviceToken;
    } catch (error) {
      stage('token_failed', { code: String((error && error.code) || ''), status: Number((error && error.status) || 0) });
      if (forceRefresh) { error.message = '设备授权失败：' + error.message; throw error; }
    }
  }
  if (forceRefresh && !deviceToken) throw Object.assign(new Error('设备授权未返回新凭证，请重试'), { code: 'DEVICE_CREDENTIAL_MISSING' });
  if (deviceToken) {
    if (forceRefresh) {
      const primarySaved = writeStored(dbase, DEVICE_TOKEN_KEY, deviceToken);
      const nativeSaved = nativeStore && typeof nativeStore.write === 'function' ? nativeWrite(nativeStore, DEVICE_TOKEN_KEY, deviceToken) : true;
      if (!primarySaved || !nativeSaved || text(readIdentityStored(dbase, nativeStore, DEVICE_TOKEN_KEY)) !== deviceToken) {
        throw Object.assign(new Error('新设备凭证保存失败，请重试'), { code: 'DEVICE_CREDENTIAL_STORE_FAILED' });
      }
      if (dbase && typeof dbase.flush === 'function') {
        try { await dbase.flush(); } catch (_) { throw Object.assign(new Error('新设备凭证落盘失败，请重试'), { code: 'DEVICE_CREDENTIAL_STORE_FAILED' }); }
      }
    } else writeIdentityStored(dbase, nativeStore, DEVICE_TOKEN_KEY, deviceToken);
  }
  stage('registered', { deviceId, created: Boolean(result && result.created), hasToken: Boolean(deviceToken) });
  return {
    created: Boolean(result && result.created),
    reused: false,
    deviceId,
    deviceToken,
    bootstrapToken,
    identity: readIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY) || next,
    device,
  };
}

// 凭据自愈（2026-10-01 事故的根本修复）：服务端不认本地设备令牌（401）时，
// 先清掉它再重新登记 —— 服务端按 serialHash 认**同一台设备**，而串号取「已存身份」
// （见 resolveDeviceIdentity 的优先级），所以 deviceId 不会漂移，实例绑定与会员都不会丢。
// 各页面把它接进 createAccountClient 的 onCredentialStale 即可自动恢复。
export async function healDeviceCredential({
  client, dbase, shell = null, nativeStore = null, appVersion = 'loliapp', onStage = null,
} = {}) {
  writeIdentityStored(dbase, nativeStore, DEVICE_TOKEN_KEY, '');
  const healed = await ensureDeviceRegistered({ client, dbase, shell, nativeStore, appVersion, onStage, forceRefresh: true });
  const token = String((healed && healed.deviceToken) || '');
  if (!token) throw new Error('设备凭据刷新失败，请检查网络后重试');
  return token;
}

// 连接失败的服务端错误码 → 面向用户的中文文案（只做兜底，优先用服务端给的 reason）。
export function describeCustomChannelError(code) {
  const table = {
    CUSTOM_WS_UNREACHABLE: '无法连接到该地址，请检查地址、端口与网络',
    CUSTOM_WS_TOKEN_INVALID: 'NapCat 访问令牌无效，请检查 token',
    CUSTOM_WS_NOT_ONEBOT: '该地址不是 OneBot 协议，请确认 NapCat 已开启 WebSocket 服务',
    CUSTOM_WS_LOGIN_REQUIRED: '已连上 NapCat，但它里面还没有登录 QQ：请先在 NapCat 里扫码登录，再回来验证',
    CUSTOM_CHANNEL_ENDPOINT_REQUIRED: '请先填写 NapCat 的 WebSocket 地址',
    CUSTOM_CHANNEL_MODE_INVALID: '请选择正向或反向 WebSocket',
    CUSTOM_CHANNEL_VERIFY_UNSUPPORTED: '反向模式由你的 NapCat 主动连入，填好后会自动显示连通状态',
  };
  return table[String(code || '')] || '连接失败，请稍后重试';
}


// 连接参数缓存：登录页/部署页解析出实例后写入，聊天页只读，避免每次连接都请求服务端。
// 连接凭证：优先设备令牌；设备令牌要等会员激活后才换发，未激活时是空的，
// 这时必须回退到账号会话令牌（服务端两种都认）。否则连接地址会带一个空 token，
// 设备连不上——真机上表现为「切到自有接入后一直请先连接 WebSocket 服务」。
export function resolveWsCredential(dbase) {
  const deviceToken = credentialText(readStored(dbase, DEVICE_TOKEN_KEY));
  if (deviceToken) return deviceToken;
  const session = readStored(dbase, ACCOUNT_SESSION_KEY);
  return text(session && session.sessionToken);
}

export function writeConnectionConfig(dbase, { baseUrl, instanceId, deviceToken }) {
  const credential = text(deviceToken) || resolveWsCredential(dbase);
  const cfg = { baseUrl: normalizeBaseUrl(baseUrl), instanceId: text(instanceId), deviceToken: credential, updatedAt: Date.now() };
  cfg.wsUrl = buildInstanceWsUrl(cfg.baseUrl, cfg.instanceId, cfg.deviceToken);
  writeStored(dbase, WS_CONFIG_KEY, { wsUrl: cfg.wsUrl, wsToken: '' });
  // 空凭证绝不能覆盖已有设备令牌，否则会把上一次换发到的令牌抹掉。
  if (credential) writeStored(dbase, DEVICE_TOKEN_KEY, cfg.deviceToken);
  return cfg;
}

export function readConnectionConfig(dbase) {
  const saved = readStored(dbase, WS_CONFIG_KEY);
  const session = readAccountSession(dbase);
  const stored = readStored(dbase, DEVICE_IDENTITY_KEY) || {};
  // 账号会话可用于控制面和实例 WebSocket；设备令牌在会员激活后再优先使用。
  const deviceToken = credentialText(readStored(dbase, DEVICE_TOKEN_KEY)) || credentialText(session && session.sessionToken);
  if (saved && saved.direct === true) {
    if (!session || text(saved.accountId) !== text(session.accountId) || text(saved.verifiedQq) !== text(session.qqUin) || !text(saved.instanceId) || !/^wss?:\/\//i.test(text(saved.wsUrl))) return null;
    return {...saved, baseUrl:normalizeBaseUrl(saved.baseUrl), deviceToken, wsToken:text(saved.wsToken)};
  }
  const instanceId = text(saved && saved.instanceId || stored.instanceId);
  const baseUrl = normalizeBaseUrl(saved && saved.baseUrl || session && session.baseUrl || '');
  if (!deviceToken || !instanceId) return null;
  return { baseUrl, instanceId, deviceToken, wsUrl: buildInstanceWsUrl(baseUrl, instanceId, deviceToken) };
}

export function randomConnectionId() {
  let out = '';
  for (let index = 0; index < 43; index += 1) {
    out += CONNECTION_ID_ALPHABET.charAt(Math.floor(Math.random() * CONNECTION_ID_ALPHABET.length));
  }
  return out;
}

export function normalizeSerial(value) {
  const raw = text(value).replace(/[^!-~]/g, '');
  if (raw) return raw.slice(0, 128);
  return `loliapp-${randomConnectionId().slice(0, 24)}`;
}

// 设备身份 / 设备令牌是"清空存储也不能丢"的数据。
//
// 真机取证（2026-09-25）：宿主有两套存储 ——
//   ① Falcon 存储（`preferences.json`）：`miniapp_cli uninstall` / 清空时会没（真机事故：
//      18.9MB → 4KB），而 `loadHostModules().Dbase` 的写入只走这一套；
//   ② 原生 Dbase（`/userdisk/loli/datas/*.db`）：**不被清空**，聊天页的 `$qqDbase` 一直用它。
// 身份原来只写了 ①，所以一被清空就重新登记成"新设备"、实例绑定漂移。
// 现在身份与令牌同时写 ②（并在读取时以 ② 为准，因为它是更耐久的那份）。
function nativeRead(nativeStore, key) {
  if (!nativeStore || typeof nativeStore.read !== 'function') return null;
  try {
    const parsed = parseStoredValue(nativeStore.read(key));
    if (parsed === null || parsed === undefined || parsed === '' || parsed === '[object Object]') return null;
    return isStoreErrorEnvelope(parsed) ? null : parsed;
  } catch (_) { return null; }
}

function nativeWrite(nativeStore, key, value) {
  if (!nativeStore || typeof nativeStore.write !== 'function') return false;
  try { return nativeStore.write(key, value) !== false; } catch (_) { return false; }
}

export function readIdentityStored(dbase, nativeStore, key) {
  return nativeRead(nativeStore, key) || readStored(dbase, key);
}

export function writeIdentityStored(dbase, nativeStore, key, value) {
  const primary = writeStored(dbase, key, value);
  const native = nativeWrite(nativeStore, key, value);
  return primary || native;
}

// 设备身份文件：宿主存储（Dbase）之外的备份。真机事故复盘（2026-09-25）：本地存储被清空后
// 应用重新登记成"新设备"、实例绑定漂移。设备在服务端是按 serialHash 认的，所以只要身份
// 文件能恢复同一个 serial，重新登记也会命中同一台设备。
export const DEVICE_IDENTITY_FILE = '/userdisk/loli/qqbot-identity.json';

function shellWriteText(shell, cmd) {
  try {
    if (shell && typeof shell.exec === 'function') shell.exec(cmd);
  } catch (_) { /* 写不进去不影响主流程 */ }
}

// 读身份文件；读不到 / 内容不是 JSON 一律返回 null（不能因为备份坏了就让登录流程炸掉）。
export function readIdentityFile(shell) {
  const raw = shellReadText(shell, `cat ${DEVICE_IDENTITY_FILE} 2>/dev/null`);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch (_) { return null; }
}

export function writeIdentityFile(shell, identity) {
  const source = identity && typeof identity === 'object' ? identity : {};
  let payload = '';
  try {
    payload = JSON.stringify({
      serial: text(source.serial),
      connectionId: text(source.connectionId),
      deviceId: text(source.deviceId),
      bootstrapToken: text(source.bootstrapToken),
      updatedAt: Number(source.updatedAt || Date.now()),
    });
  } catch (_) { return; }
  // JSON 里只可能出现双引号，单引号包起来即可；保险起见仍转义单引号。
  const quoted = payload.replace(/'/g, `'\\''`);
  shellWriteText(shell, `mkdir -p /userdisk/loli 2>/dev/null; printf '%s' '${quoted}' > ${DEVICE_IDENTITY_FILE} 2>/dev/null`);
}

// 身份文件备份（Falcon 存储 / 原生 Dbase 之外的**第三份**）。
// 真机取证（2026-09-25）：静态 require 修好之后页面终于拿到了 Shell，这份文件才写得出来；
// 入口页每次进入维护一次，于是"清空存储也能恢复同一设备"有三条路可走。
// 拿不到 Shell 或没有身份时返回 false（静默，不影响主流程）。
export function backupIdentityFile(shell, dbase, nativeStore) {
  if (!shell || typeof shell.exec !== 'function') return false;
  const identity = readIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY) || {};
  if (!text(identity.serial)) return false;
  writeIdentityFile(shell, identity);
  return true;
}

// 设备身份：优先硬件地址，读不到就落一个持久化的稳定标识（同一台机器保持不变）。
// 第 4 个参数是原生 Dbase（`loadHostModules().Native`）：身份在那里，清空 Falcon 存储也不丢。
export function resolveDeviceIdentity(dbase, hardwareSerial) {
  const shell = arguments.length > 2 ? arguments[2] : null;
  const nativeStore = arguments.length > 3 ? arguments[3] : null;
  const stored = readIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY) || {};
  // 存储里没有身份时，先看存储之外的备份文件（本地被清空的场景），再退回硬件/随机串号
  const fileIdentity = (!stored.serial && shell) ? readIdentityFile(shell) : null;
  // 串号优先级：**已存身份 > 硬件 > 身份文件**。
  // 为什么已存身份优先：服务端按 serialHash 认设备、会员也挂在设备上，所以"串号变了"等于
  // 变成新设备（丢会员、丢实例绑定）。真机上当前存的还是早期随机串，万一以后某版把硬件
  // 读取修好了（或换固件后 shell 可用了），硬件串号绝不能**静默顶掉**老设备已有的身份 ——
  // 那会让所有在用设备一次性"重新登记"。硬件串号只在没有已存身份（真·新设备）时采用。
  const serial = normalizeSerial(stored.serial || hardwareSerial || (fileIdentity && fileIdentity.serial));
  let connectionId = text(stored.connectionId || (fileIdentity && fileIdentity.connectionId));
  if (!/^[A-Za-z0-9_-]{43}$/.test(connectionId)) connectionId = randomConnectionId();
  // deviceId / bootstrapToken 也一起从备份文件捡回来：服务端按 serialHash 认设备，
  // 本地这两个值丢了会白白多一次"新设备"登记（并可能让实例绑定对不上）。
  const identity = {
    serial,
    connectionId,
    deviceId: text(stored.deviceId || (fileIdentity && fileIdentity.deviceId)),
    bootstrapToken: text(stored.bootstrapToken || (fileIdentity && fileIdentity.bootstrapToken)),
    updatedAt: Date.now(),
  };
  if (!identity.deviceId) delete identity.deviceId;
  if (!identity.bootstrapToken) delete identity.bootstrapToken;
  writeIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY, { ...stored, ...identity });
  if (shell) writeIdentityFile(shell, { ...stored, ...identity });
  else if (dbase && typeof dbase.read === 'function') { /* 没有 shell 时只能留在存储里 */ }
  return identity;
}

export function rememberInstance(dbase, instanceId) {
  const nativeStore = arguments.length > 2 ? arguments[2] : null;
  const stored = readIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY) || {};
  writeIdentityStored(dbase, nativeStore, DEVICE_IDENTITY_KEY, { ...stored, instanceId: text(instanceId) });
}

// 页面里取原生 bridge 的统一写法。
//
// 真机证据（2026-09-25）：入口页/登录页原来传的是 `$falcon`（或页面实例），`loadHostModules`
// 从那里**拿不到** `Shell` 与原生 `Datas` —— 诊断里 `hasShell:false`，原生 Dbase 里也从来没有
// 身份文件（adbd 以 root 能读 /var/lib/dbus/machine-id，app 那边却一个来源都读不到）。
// 而聊天页（qqbot.vue）是直接 `require('bridge')` 拿到 `M.Shell` / `M.Datas` 的，并且**确实能用**
// （缩略图 ffmpeg、垃圾清理都靠它）。所以各页面统一走这条取法。
export function pageBridge(page) {
  // 静态 require（见 res/qqbot.js#initQQBridge：资源模块里同样能被 Falcon 模块解析插件改写）
  try { const mod = require('bridge'); if (mod) return mod; } catch (_) { /* 没有模块系统时静默 */ }
  try { if (typeof bridge !== 'undefined' && bridge) return bridge; } catch (_) {}
  try { if (page && page.$falcon) return page.$falcon; } catch (_) {}
  return page || null;
}

function unwrapHostModule(value) { return value && value.default ? value.default : value; }

function hasHostModuleShape(value) {
  return Boolean(value && (typeof value === 'object' || typeof value === 'function') && (
    value.Fetch || value.Dbase || value.Datas || value.Shell || value.http || value.net || value.storage
  ));
}

// C modules are resolved in the page bundle's require scope on some Falcon
// builds, but not in an imported resource module's scope. Prefer a page-
// resolved candidate and preserve named exports when a module namespace also
// contains a default export.
function selectHostModule(value) {
  if (!value) return null;
  if (hasHostModuleShape(value)) return value;
  if (value.default && hasHostModuleShape(value.default)) return value.default;
  // A page-scoped `$bridge` can be a truthy placeholder without exposing any
  // native module. Do not let it mask the real bridge discovered elsewhere.
  return null;
}

// Falcon exposes native modules on the BasePage instance as `$Dbase`,
// `$Fetch`, and `$Shell`; Vue components reach that instance through `$page`.
// Convert that shape into the same named-module shape used by `bridge`.
function selectPageInjectedModule(value) {
  if (!value || typeof value !== 'object') return null;
  const owners = [value];
  try { if (value.$page && typeof value.$page === 'object') owners.push(value.$page); } catch (_) {}
  try { if (value.$_page && typeof value.$_page === 'object') owners.push(value.$_page); } catch (_) {}
  try { if (value.$falcon && typeof value.$falcon === 'object') owners.push(value.$falcon, value.$falcon.jsapi); } catch (_) {}
  const mapped = {};
  const copy = (name, aliases) => {
    for (const owner of owners) {
      for (const alias of aliases) {
        try {
          if (owner[alias]) { mapped[name] = owner[alias]; return; }
        } catch (_) {}
      }
    }
  };
  copy('Fetch', ['$Fetch', 'Fetch']);
  copy('Dbase', ['$Dbase', '$Datas', 'Dbase', 'Datas']);
  copy('Shell', ['$Shell', 'Shell']);
  copy('Modal', ['$Modal', '$modal', 'Modal', 'modal']);
  copy('http', ['$http', 'http']);
  copy('net', ['$net', 'net']);
  copy('WebSocket', ['$WebSocket', 'WebSocket']);
  copy('storage', ['$storage', 'storage']);
  return hasHostModuleShape(mapped) ? mapped : null;
}

// Some Falcon builds expose bridge classes instead of the already-created
// module instance. Materialize those classes lazily so Dbase/Fetch retain the
// same read/write/fetch surface as instance exports.
function materializeHostModule(value) {
  const module = unwrapHostModule(value);
  if (!module || typeof module !== 'function') return module;
  try {
    const instance = new module();
    if (instance && (typeof instance === 'object' || typeof instance === 'function')) return instance;
  } catch (_) {}
  try {
    const instance = module();
    if (instance && (typeof instance === 'object' || typeof instance === 'function')) return instance;
  } catch (_) {}
  return module;
}

// 部分固件的存储读取只接受回调（wx 风格）而不是 Promise，回调一直没有被
// 调用时按失败处理，让上层继续探测其它调用约定。
function getWithCallbacks(getApi, payload) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (!settled) { settled = true; resolve(value); } };
    setTimeout(() => done(null), 1500);
    try {
      const returned = getApi({
        ...payload,
        success: (result) => done(result),
        complete: (result) => done(result),
        fail: () => done(null),
      });
      if (returned && typeof returned.then === 'function') returned.then(done, () => done(null));
      else if (returned !== undefined) done(returned);
    } catch (_) { done(null); }
  });
}

// Only enumerate this application's host-owned KV file; never mutate it through Shell.
export function createFalconKeyEnumerator({ shell, dataDir, appId } = {}) {
  if (typeof dataDir === 'string') dataDir = dataDir.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (!shell || typeof shell.execAsync !== 'function') throw new Error('QQ_STORAGE_HOST_SHELL_MISSING');
  if (!/^\d{16}$/.test(String(appId || ''))) throw new Error('QQ_STORAGE_APP_INVALID');
  if (typeof dataDir === 'string' && !dataDir.replace(/\/+$/, '').endsWith('/' + appId + '/data')) throw new Error('QQ_STORAGE_DIR_LAYOUT_UNSUPPORTED');
  if (!/^\d{16}$/.test(String(appId || ''))
    || typeof dataDir !== 'string' || !/^\/[A-Za-z0-9_./-]+\/?$/.test(dataDir)
    || dataDir.split('/').some(part => part === '..' || part === '.')
    || !dataDir.replace(/\/+$/, '').endsWith('/' + appId + '/data')) throw new Error('QQ_STORAGE_PATH_UNTRUSTED');
  const file = dataDir.replace(/\/+$/, '') + '/sharedpreferences/preferences.json';
  const dirs = file.split('/').slice(1,-1).map((_,i,a) => '/' + a.slice(0,i+1).join('/'));
  const guards = dirs.concat(file).map(path => 'test ! -L "' + path + '"').join(' && ');
  return async () => {
    const result = await shell.execAsync(guards + ' && test -f "' + file + '" && test "$(wc -c < "' + file + '")" -le 16777216 && cat "' + file + '"');
    const raw = typeof result === 'string' ? result : result && result.output;
    if (typeof raw !== 'string' || !raw || raw.length > 16777216) throw new Error('QQ_STORAGE_ENUMERATE_FAILED');
    let value; try { value = JSON.parse(raw); } catch (_) { throw new Error('QQ_STORAGE_ENUMERATE_FAILED'); }
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('QQ_STORAGE_ENUMERATE_FAILED');
    return Object.keys(value);
  };
}
export function createFalconStorageAdapter(storage, { enumerateKeys } = {}) {
  if (!storage) return null;
  const itemApi = typeof storage.getItem === 'function' && typeof storage.setItem === 'function';
  const getApi = itemApi ? storage.getItem.bind(storage)
    : typeof storage.getStorage === 'function' ? storage.getStorage.bind(storage) : null;
  const set = itemApi ? storage.setItem.bind(storage)
    : typeof storage.setStorage === 'function' ? storage.setStorage.bind(storage) : null;
  const remove = typeof storage.removeItem === 'function' ? storage.removeItem.bind(storage)
    : typeof storage.removeStorage === 'function' ? storage.removeStorage.bind(storage) : null;
  const syncGet = typeof storage.getStorageSync === 'function' ? storage.getStorageSync.bind(storage)
    : typeof storage.getItemSync === 'function' ? storage.getItemSync.bind(storage) : null;
  if (!getApi && !syncGet) return null;
  if (!set) return null;
  const cache = Object.create(null);
  const pendingWrites = [];
  const track = (result) => {
    if (!result || typeof result.then !== 'function') return result;
    let tracked;
    tracked = result.then(() => true, () => false).then((value) => {
      const index = pendingWrites.indexOf(tracked);
      if (index >= 0) pendingWrites.splice(index, 1);
      return value;
    });
    pendingWrites.push(tracked);
    return true;
  };
  // 读取调用约定在固件之间不一致：同步取键、{key} 对象、裸 key 字符串或
  // 回调式都存在过。依次探测并记住第一个能取到值的方式，后续直接复用。
  const readers = [];
  if (syncGet) readers.push({ name: 'sync', run: (key) => syncGet(String(key)) });
  if (getApi) {
    readers.push({ name: 'object', run: (key) => getApi({ key: String(key) }) });
    readers.push({ name: 'key', run: (key) => getApi(String(key)) });
    readers.push({ name: 'callback', run: (key) => getWithCallbacks(getApi, { key: String(key) }) });
  }
  let activeReader = null;
  let lastReadMode = '';
  const unwrap = (result) => {
    if (result === undefined || result === null) return null;
    if (typeof result !== 'object') return result;
    if (isStoreErrorEnvelope(result)) return null;
    if (result.data !== undefined) return result.data;
    if (result.value !== undefined) return result.value;
    if (result.result !== undefined) return result.result;
    return result;
  };
  const readRaw = async (key) => {
    const candidates = activeReader ? [activeReader] : readers;
    for (const reader of candidates) {
      let value = null;
      try { value = unwrap(await reader.run(key)); } catch (_) { value = null; }
      if (value === null || value === undefined || value === '') continue;
      if (!activeReader) activeReader = reader;
      lastReadMode = reader.name;
      return value;
    }
    if (!activeReader) lastReadMode = 'none';
    return null;
  };
  const adapter = {
    read: (key) => Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null,
    write: (key, value) => {
      cache[key] = value;
      try {
        const encoded = value === null || value === undefined ? '' : JSON.stringify(value);
        const result = value === null || value === undefined
          ? (remove ? remove({ key: String(key) }) : set(itemApi ? { key: String(key), value: '' } : { key: String(key), data: '' }))
          : set(itemApi ? { key: String(key), value: encoded } : { key: String(key), data: encoded });
        return result && typeof result.then === 'function' ? track(result) : result !== false;
      } catch (_) { return false; }
    },
    // 2026-09-25 真机量化：宿主 storage 单键读取约 0.5s，而入口页要 hydrate 7~8 个键。
    // 原来这里是 `for ... await` **串行**，于是 mount → env 稳定花掉 4.5~5.7 秒
    // （真机：mount 1790298772532 → env 1790298777084 = 4552ms）。
    // 这些读之间没有依赖，改成并发（限流 4）即可把这段压到约 0.6s。
    hydrate: async (keys) => {
      const list = (keys || []).filter((key) => key);
      let cursor = 0;
      const worker = async () => {
        while (cursor < list.length) {
          const key = list[cursor];
          cursor += 1;
          try {
            const raw = await readRaw(key);
            if (raw === null || raw === undefined || raw === '') continue;
            const parsed = parseStoredValue(raw);
            if (parsed === null || parsed === undefined || parsed === '' || isStoreErrorEnvelope(parsed)) continue;
            cache[key] = parsed;
          } catch (_) {}
        }
      };
      const size = Math.min(4, list.length);
      const pool = [];
      for (let index = 0; index < size; index += 1) pool.push(worker());
      await Promise.all(pool);
      return adapter;
    },
    readFresh: async (key) => {
      if (!getApi && !syncGet) throw new Error('QQ_STORAGE_READ_UNSUPPORTED');
      const result = itemApi ? await getApi({ key: String(key) }) : await getApi(String(key));
      if (isStoreErrorEnvelope(result)) throw new Error('QQ_STORAGE_READ_FAILED');
      const value = unwrap(result); cache[key] = parseStoredValue(value); return cache[key];
    },
    remove: async (key) => {
      if (!remove) throw new Error('QQ_STORAGE_DELETE_UNSUPPORTED');
      const result = itemApi ? await remove({ key: String(key) }) : await remove(String(key));
      if (result === false || (typeof result === 'number' && result !== 0)) throw new Error('QQ_STORAGE_DELETE_FAILED');
      delete cache[key]; return true;
    },
    listFresh: async () => {
      if (typeof storage.getStorageKeys !== 'function') { if (typeof enumerateKeys === 'function') return enumerateKeys(); throw new Error('QQ_STORAGE_ENUMERATE_UNSUPPORTED'); }
      const result = await storage.getStorageKeys(); if (!Array.isArray(result)) throw new Error('QQ_STORAGE_ENUMERATE_FAILED');return result;
    },
    readMode: () => lastReadMode,
    flush: async () => {
      while (pendingWrites.length) await Promise.all(pendingWrites.slice());
      return adapter;
    },
  };
  return adapter;
}

function parseJsonValue(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (_) { return value; }
}

// Falcon storage 与原生 Dbase 在不同固件上各有失效场景：一个读不到、另一个
// 能读到时必须还能继续跑。这里把两者组合起来，读取按 Falcon → 原生回落，
// 写入失败时也尝试原生通道，避免单一通道异常导致整页“请先连接服务”。
export function composeHostStore(primary, fallback) {
  const native = fallback && typeof fallback.read === 'function' ? fallback : null;
  if (!primary) return native;
  if (!native) return primary;
  const usable = (value) => value !== null && value !== undefined && value !== ''
    && !isStoreErrorEnvelope(value) && value !== '[object Object]';
  const readFrom = (store, key) => {
    if (!store || typeof store.read !== 'function') return null;
    try {
      const value = store.read(key);
      const parsed = typeof value === 'string' ? parseStoredValue(value) : value;
      return usable(parsed) ? parsed : null;
    } catch (_) { return null; }
  };
  const store = {
    read: (key) => {
      const value = readFrom(primary, key);
      if (value !== null) return value;
      return readFrom(native, key);
    },
    write: (key, value) => {
      // 2026-09-25 性能改造：**同时写两份**（Falcon + 原生 Dbase）。
      // 原因：Falcon 的 storage 读取在真机上约 **500ms/键且内部串行**（入口页 hydrate 7 个键
      // 就要 3.5s），而原生 Dbase 是文件读写、毫秒级。只要保证每次写入都落两份，
      // 读取就敢用"原生优先"，入口页于是**完全不需要读 Falcon**（mount → env 从 ~3.8s 降到近 0）。
      // 原来只在 Falcon 写失败时才回落原生 —— 那样原生副本会长期陈旧，不能作为读主。
      let ok = false;
      try { ok = primary.write(key, value) !== false; } catch (_) { ok = false; }
      try { if (native.write(key, value) !== false) ok = true; } catch (_) {}
      return ok;
    },
    readMode: () => (primary.readMode ? primary.readMode() : '') || 'native',
  };
  if (typeof primary.hydrate === 'function') {
    // Native Dbase reads are synchronous and already authoritative. Hydrating a
    // native-owned key through Falcon storage can block on keys that were never
    // written to Falcon; only warm the primary cache for keys native does not own.
    store.hydrate = (keys) => {
      const list = (keys || []).filter((key) => {
        const value = native && typeof native.read === 'function' ? native.read(key) : null;
        const parsed = typeof value === 'string' ? parseStoredValue(value) : value;
        return !usable(parsed);
      });
      return list.length ? primary.hydrate(list) : Promise.resolve(store);
    };
  }
  store.flush = async () => {
    if (typeof primary.flush === 'function') await primary.flush();
    if (typeof native.flush === 'function' && await native.flush() === false) throw new Error('QQ_NATIVE_FLUSH_FAILED');
    return true;
  };
  if (typeof primary.readFresh === 'function' && typeof native.readFresh === 'function') store.readFresh = async (key) => {
    const value = await primary.readFresh(key); const second = await native.readFresh(key);
    return value === null || value === undefined || value === '' ? second : value;
  };
  if (typeof primary.remove === 'function' && typeof native.removeDurable === 'function') store.remove = async (key) => {
    if (await primary.remove(key) !== true || await native.removeDurable(key) !== true) throw new Error('QQ_REPLICA_DELETE_FAILED');return true;
  };
  if (typeof primary.listFresh === 'function' && typeof native.listFresh === 'function') store.listFresh = async () => [...new Set([...(await primary.listFresh()), ...(await native.listFresh())])];
  return store;
}

function normalizeHostResponse(response) {
  const outer = response && typeof response === 'object' && response.result !== undefined
    ? parseJsonValue(response.result)
    : parseJsonValue(response);
  const status = Number(
    outer && typeof outer === 'object' ? (outer.statusCode || outer.status) : 0,
  ) || Number(response && (response.statusCode || response.status)) || 200;
  const source = outer;
  let body = source && typeof source === 'object' && source.data !== undefined ? source.data
    : source && typeof source === 'object' && source.body !== undefined ? source.body : source;
  if (body !== null && typeof body === 'object') {
    try { body = JSON.stringify(body); } catch (_) { body = ''; }
  }
  body = String(body === undefined || body === null ? '' : body);
  return {
    ok: status >= 200 && status < 400,
    status,
    body,
    text: function () { return body; },
    json: function () { try { return JSON.parse(body); } catch (_) { return {}; } },
  };
}

function createHostFetchAdapter(candidate) {
  const module = unwrapHostModule(candidate);
  if (!module) return null;
  if (typeof module.fetch === 'function') {
    return { fetch: function (url, options) { return module.fetch.call(module, url, options || {}); },
      WebSocket: module.WebSocket };
  }
  if (typeof module.request === 'function') {
    return {
      fetch: async function (url, options) {
        const opts = options || {};
        const result = await module.request.call(module, {
          url: String(url || ''),
          method: opts.method || 'GET',
          headers: opts.headers || {},
          data: opts.body,
          body: opts.body,
          timeout: opts.timeout,
        });
        return normalizeHostResponse(result);
      },
      WebSocket: module.WebSocket || module.connectWebSocket,
    };
  }
  return null;
}

function createHttpCallbackAdapter(http) {
  const module = unwrapHostModule(http);
  if (!module || typeof module.request !== 'function') return null;
  return {
    fetch: function (url, options) {
      const opts = options || {};
      return new Promise(function (resolve, reject) {
        let settled = false;
        const finish = function (error, value) {
          if (settled) return;
          settled = true;
          if (error) reject(error); else resolve(normalizeHostResponse(value));
        };
        try {
          const result = module.request.call(module, {
            url: String(url || ''),
            method: opts.method || 'GET',
            headers: opts.headers || {},
            header: opts.headers || {},
            data: opts.body,
            body: opts.body,
            timeout: opts.timeout,
          }, function (value) { finish(null, value); });
          if (result && typeof result.then === 'function') result.then(function (value) { finish(null, value); }, finish);
          else if (result && typeof result === 'object') finish(null, result);
        } catch (error) { finish(error); }
      });
    },
  };
}

// 宿主模块统一入口：优先使用原生 bridge；某些 LoliAPP 固件只暴露 Falcon
// 高层 net/http 接口，因此在这里提供与 Fetch.fetch 相同的最小兼容面。
export function loadHostModules(externalBridge = null) {
  let falcon = null;
  try { if (typeof $falcon !== 'undefined') falcon = $falcon; } catch (_) {}
  if (!falcon && typeof globalThis !== 'undefined') falcon = globalThis.$falcon;
  const jsapi = falcon && falcon.jsapi ? falcon.jsapi : null;
  // 页面 bundle 有时会传入一个 truthy 占位 `$bridge`，而真正的模块仍
  // 在 require('bridge') 或全局 bridge 中；逐个收集并按字段合并，避免
  // 任一不完整来源遮住其它来源。
  const candidates = [];
  // 原始来源（未实例化）。WebSocket 构造器常挂在原始 bridge 或其 Fetch 模块的
  // 静态属性上，materializeHostModule 会把函数模块实例化，静态属性会丢。
  const rawSources = [];
  const seen = new Set();
  const add = (value) => {
    if (value) {
      rawSources.push(value);
      const unwrapped = unwrapHostModule(value);
      if (unwrapped && unwrapped !== value) rawSources.push(unwrapped);
    }
    const module = selectHostModule(value);
    if (module && !seen.has(module)) { seen.add(module); candidates.push(module); }
    const injected = selectPageInjectedModule(value);
    if (injected && !seen.has(injected)) { seen.add(injected); candidates.push(injected); }
  };
  // 2026-09-24 真机取证（关键）：主页面 desktop.vue 用的是**页面注入模块** `this.$Dbase` / `this.Shell`，
  // 并且确实在写原生 `/userdisk/loli/datas/*.db`。而入口/登录页原来只把 `$falcon` 交给这里，
  // 链条在 `$falcon`（真值）处就短路了，**页面实例 `this` 从来没被检查过** —— 于是诊断里
  // native:false / shell:false。现在接受候选数组：按优先级依次 add，全部都会被 pick() 扫到。
  const addCandidate = (value) => {
    if (Array.isArray(value)) { for (const item of value) addCandidate(item); return; }
    add(value);
  };
  addCandidate(externalBridge);
  try { if (typeof require === 'function') add(require('bridge')); } catch (_) {}
  try { if (typeof bridge !== 'undefined' && bridge) add(bridge); } catch (_) {}
  if (typeof globalThis !== 'undefined') add(globalThis.bridge);
  add(jsapi);
  if (!candidates.length) return null;
  const pick = (name) => {
    for (const module of candidates) {
      if (module && module[name]) return materializeHostModule(module[name]);
    }
    return null;
  };
  // WebSocket 是构造器，不能像普通模块那样实例化，单独取原始引用。
  const pickRaw = (name) => {
    for (const module of candidates) {
      if (module && module[name]) return module[name];
    }
    return null;
  };
  // 只接受函数：WebSocket 必须能 `new`。按原始 bridge → bridge.Fetch → jsapi →
  // 全局对象逐个探测，兼容不同固件把构造器放在不同层级的情况。
  const pickWebSocket = () => {
    const probe = (holder, keys) => {
      if (!holder) return null;
      for (const key of keys) {
        const value = holder[key];
        if (typeof value === 'function') return value;
      }
      return null;
    };
    for (const source of rawSources) {
      const direct = probe(source, ['WebSocket', 'connectWebSocket']);
      if (direct) return direct;
      const nested = probe(unwrapHostModule(source && source.Fetch), ['WebSocket', 'connectWebSocket']);
      if (nested) return nested;
    }
    return probe(jsapi, ['WebSocket', 'connectWebSocket'])
      || (typeof globalThis !== 'undefined' ? probe(globalThis, ['WebSocket']) : null);
  };
  const db = (pick('Datas') && typeof pick('Datas').read === 'function') ? pick('Datas')
    : (pick('Dbase') && typeof pick('Dbase').read === 'function') ? pick('Dbase') : null;
  const nativeFetch = createHostFetchAdapter(pick('Fetch'));
  const netFetch = createHostFetchAdapter(pick('net'));
  const httpFetch = createHttpCallbackAdapter(pick('http')
    || (typeof globalThis !== 'undefined' ? globalThis.http : null));
  const browserFetch = typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
    ? { fetch: function (url, options) { return globalThis.fetch(url, options || {}); } } : null;
  let storage = pick('storage') || (jsapi && jsapi.storage);
  // Prefer the actual Falcon KV module; page-injected compatibility stubs may lack enumeration.
  const storageCandidates = candidates.map(module => module && materializeHostModule(module.storage));
  try { storageCandidates.push(materializeHostModule(require('storage'))); } catch (_) {}
  const enumerableStorage = storageCandidates.find(item => item && typeof item.getStorageKeys === 'function'
    && typeof item.getStorage === 'function' && typeof item.setStorage === 'function');
  if (enumerableStorage) storage = enumerableStorage;
  let enumerateKeys;
  if (storage && typeof storage.getStorageKeys !== 'function') {
    const host = falcon || {};
    const scalar = (name) => {
      const values = [externalBridge, ...(Array.isArray(externalBridge) ? externalBridge : []), host,
        typeof globalThis !== 'undefined' ? globalThis : null];
      for (const value of values) { try { if (value && value[name]) return value[name]; } catch (_) {} }
      return null;
    };
    const dataDir = host.$dataDir || scalar('$dataDir');
    const appId = host.$appid || scalar('$appid');
    try { enumerateKeys = createFalconKeyEnumerator({ shell: pick('Shell'), dataDir, appId }); } catch (failure) {
      const reason = failure && /^QQ_[A-Z0-9_]+$/.test(String(failure.message)) ? failure.message : !dataDir ? 'QQ_STORAGE_HOST_DIR_MISSING' : !appId ? 'QQ_STORAGE_HOST_APP_MISSING'
        : !pick('Shell') || typeof pick('Shell').execAsync !== 'function' ? 'QQ_STORAGE_HOST_SHELL_MISSING' : 'QQ_STORAGE_PATH_UNTRUSTED';
      enumerateKeys = async () => { throw new Error(reason); };
    }
  }
  const storageAdapter = createFalconStorageAdapter(storage, { enumerateKeys });
  const fetchModule = nativeFetch || netFetch || httpFetch || browserFetch;
  if (fetchModule && !fetchModule.WebSocket) {
    const wsImpl = pickWebSocket() || pickRaw('WebSocket') || (jsapi && jsapi.WebSocket) || null;
    if (wsImpl) fetchModule.WebSocket = wsImpl;
  }
  return {
    Fetch: fetchModule,
    // Falcon's per-app storage is the authoritative store on firmware where
    // the native Dbase export is only a compatibility stub.
    Dbase: composeHostStore(storageAdapter, db),
    // 原生 Dbase（/userdisk/loli/datas）：不被 miniapp_cli uninstall / Falcon 存储清空影响，
    // 设备身份与设备令牌必须同时写在这里，否则清一次存储就变成"新设备"（真机事故复盘）。
    Native: db,
    hydrate: storageAdapter && storageAdapter.hydrate,
    Shell: pick('Shell') || null,
    Modal: pick('Modal') || pick('modal') || null,
  };
}

// 硬件标识：走 qq-device-id 的统一稳定来源链（machine-id → CPU Serial → wlan0 MAC），
// 读不到时由 resolveDeviceIdentity 落一个持久化标识。
// 2026-09-25 真机复盘：设计上"优先硬件地址"，但实际拿到的是随机串 —— 说明 wlan0 的三种读法
// 在 app 进程里全部失败（adb 以 root 能读 /sys，app 未必）。真机上确认可读的是
// /var/lib/dbus/machine-id 与 /proc/cpuinfo 的 Serial，所以把它们提到最前；
// 并把"最终用了哪个来源"记进诊断（identity_serial），下次真机一眼就能看出读没读到。
// 注意：这里**不包含** /proc/sys/kernel/random/uuid —— 那个值每次读都变，不能当身份。
function shellReadText(shell, cmd) {
  try {
    if (!shell || typeof shell.exec !== 'function') return '';
    const result = shell.exec(cmd);
    if (result === null || result === undefined) return '';
    if (typeof result === 'string') return result.trim();
    // 2026-09-25 真机取证：Shell.exec 返回的是 `{output: '...'}` —— 仓库里另外两处
    // （res/qqbot.js#_shellExecText、app.js#shellExec）都读 `.output`。此前这里读 `.data`，
    // 拿到的是对象、String() 之后变成 "[object Object]"，还被归一化当成"串号"用了（严重）。
    const picked = result.output !== undefined ? result.output
      : (result.data !== undefined ? result.data : result);
    if (picked && typeof picked === 'object') {
      // 少数固件把文本再包一层
      const nested = picked.output !== undefined ? picked.output
        : (picked.data !== undefined ? picked.data : '');
      return nested ? String(nested).trim() : '';
    }
    return picked ? String(picked).trim() : '';
  } catch (_) { return ''; }
}

export function readHardwareSerial(shell, onSource) {
  const note = typeof onSource === 'function' ? onSource : function () {};
  const hasShell = Boolean(shell && typeof shell.exec === 'function');
  const attempts = [];
  // 真机取证（2026-09-25）：入口页那一次六个来源全返回空（诊断里 source=none），
  // 而聊天页的 `shell.exec` 是**确定可用**的（缩略图 / 垃圾清理都靠它）—— 差别在于
  // qqbot.js 里所有命令都包成 `sh -c '...'`。所以两种写法都试，并把每一次的原始结果
  // （截断）记进诊断，下次真机一眼就能看出是"没有 shell"还是"命令写法不对"。
  const attemptsSummary = () => attempts.slice(0, 8);
  const run = (cmd) => {
    const text = String(cmd || '');
    if (!hasShell) { attempts.push(text.slice(0, 24) + '|no-shell'); return ''; }
    const quoted = "sh -c '" + text.replace(/'/g, "'\\''") + "'";
    let wrapped = '';
    try { wrapped = shellReadText(shell, quoted); } catch (_) { wrapped = ''; }
    if (wrapped) { attempts.push(text.slice(0, 24) + '|sh=' + wrapped.slice(0, 16)); return wrapped; }
    let plain = '';
    try { plain = shellReadText(shell, text.replace(/\s*2>\/dev\/null/g, '')); } catch (_) { plain = ''; }
    attempts.push(text.slice(0, 24) + '|raw=' + String(plain).slice(0, 16));
    return plain;
  };
  // 先走统一来源链（machine-id → CPU Serial → wlan0 MAC 三种读法）
  const picked = resolveDeviceId({
    run: run,
    nativeWlan0: function () {
      if (shell && typeof shell.getWlan0Address === 'function') {
        const v = shell.getWlan0Address();
        return v ? String(v).trim() : '';
      }
      return '';
    },
  });
  if (picked.id) { note(picked.source, picked.id, { hasShell, attempts: attemptsSummary() }); return picked.id; }
  // 兜底：部分固件把硬件串号放在 property 里
  const prop = run('getprop ro.serialno');
  if (prop) { note('getprop-serialno', prop, { hasShell, attempts: attemptsSummary() }); return prop; }
  note('none', '', { hasShell, attempts: attemptsSummary() });
  return '';
}

export function toastWith(modal, message) {
  try {
    if (modal && typeof modal.toast === 'function') modal.toast({ message: String(message || ''), duration: 1.6 });
  } catch (_) { /* 提示失败不影响主流程 */ }
}

export function napcatFromInstanceStatus(instance) {
  const source = instance && typeof instance === 'object' ? instance : {};
  const instanceExists = Boolean(source.id);
  const state = text(source.state);
  return {
    state: instanceExists ? (state || 'not_deployed') : 'not_deployed',
    qqUin: text(source.qqUin),
    loginError: text(source.loginError),
    isOffline: source.isOffline === true,
    instanceExists,
  };
}

// 入口「缓存优先」捷径是否成立。
// 真机回归（2026-09-20）：只认服务端最近一次确认过的 snapshot.instanceId，
// 绝不能用本地记忆的 identity.instanceId —— 通道失效后它不会被清空，会走进
// 「进不去聊天、页面也没有任何按钮」的死路。authorized 必须是显式 true：
// 没写过快照时 {"authorized": undefined} 不能算「已授权」。
export function decideCachedEntry({ session = null, snapshot = null, now = Date.now(), deviceRegistered = false } = {}) {
  const hasSession = Boolean(session && (session.accountId || session.qqUin));
  const instanceId = String((snapshot && snapshot.instanceId) || '');
  // 设备主键（2026-09-25）「老用户凭设备直接进去」：设备令牌本身就是身份，
  // 只要服务端最近一次确认过「会员有效 + 有实例」，账号会话过期也先进聊天页；
  // 后台校验发现问题再跳转（和原来的会话捷径共用同一套兜底出口）。
  if ((!hasSession && !deviceRegistered) || !instanceId) return false;
  if (snapshot.authorized !== true) return false;
  const expiresAt = Number(snapshot.expiresAt || 0);
  return !expiresAt || expiresAt > now;
}


export function describeEntryState(state) { return ENTRY_TEXTS[text(state)] || '账号状态未知'; }

export function describeNapcatState(value) {
  const napcat = napcatFromInstanceStatus(value);
  if (napcat.state === 'waiting_qr' && napcat.isOffline) return 'QQ 已掉线，请重新扫码';
  const base = NAPCAT_TEXTS[napcat.state] || 'QQ 登录状态未知';
  return napcat.loginError && napcat.state === 'failed' ? `${base}：${napcat.loginError}` : base;
}

export function describeDecision(decision) {
  const state = text(decision && decision.state);
  const base = describeEntryState(state);
  const reason = text(decision && decision.reason);
  return reason && (state === ENTRY_STATES.accountMismatch || state === ENTRY_STATES.failed) ? `${base}：${reason}` : base;
}

export function formatExpireText(value) {
  const stamp = Number(value || 0);
  if (!stamp) return '未开通';
  const date = new Date(stamp);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// 用户网站入口：与控制面同域同端口，二维码把地址+设备凭证一起送到手机浏览器。
// 网站打开后会立刻 history.replaceState 抹掉 URL 里的凭证。
export function websiteUrl(baseUrl, deviceId, token) {
  const base = normalizeBaseUrl(baseUrl).replace(/\/+$/, '');
  if (!base) return '';
  const parts = [];
  if (text(deviceId)) parts.push(`device=${encodeURIComponent(text(deviceId))}`);
  if (text(token)) parts.push(`t=${encodeURIComponent(text(token))}`);
  return parts.length ? `${base}/site/?${parts.join('&')}` : `${base}/site/`;
}

function responseText(response) {
  if (!response) return '';
  try { if (typeof response.text === 'function') return response.text(); } catch (_) {}
  return response.body || response._body || '';
}

async function parseJson(response) {
  if (!response) return {};
  let body = responseText(response);
  if (body && typeof body.then === 'function') body = await body;
  try { return JSON.parse(String(body || '')); } catch (_) { return {}; }
}

// 凭据失效判据（2026-10-01）：服务端不认这台设备的令牌。入口页原本也认这几个码，
// 但那条自愈被上面的「缓存捷径」提前 return 跳过了 —— 这里把判据下沉到请求层，任何页面都能受益。
export function isCredentialStale(error) {
  const status = Number((error && error.status) || 0);
  const code = String((error && error.code) || '');
  return status === 401 || code === 'HTTP_401' || code === 'TOKEN_INVALID'
    || code === 'BOOTSTRAP_INVALID' || code === 'DEVICE_NOT_FOUND' || code === 'TOKEN_REVOKED'
    || code === 'PURCHASE_TOKEN_INVALID' || code === 'PURCHASE_TOKEN_EXPIRED' || code === 'PURCHASE_TOKEN_REVOKED';
}

// 控制面客户端：设备令牌优先，缺设备令牌时才兼容遗留账号会话；显式 auth 保持原义。
// onCredentialStale：请求撞上 401 时的自愈回调（重新登记换新令牌，返回新令牌字符串）。
export function createAccountClient({ fetchModule, baseUrl, token = '', deviceToken = '', onCredentialStale = null } = {}) {
  const base = normalizeBaseUrl(baseUrl);
  // 令牌必须**可变**：自愈换到新令牌后，后续请求要用新的。原来是闭包里的常量，
  // 换了也带不进来 —— 2026-10-01 事故里正是这一点让笔握着废令牌永久卡死。
  let activeDeviceToken = String(deviceToken || '');
  let recovery = null;
  const send = async (path, { method = 'GET', body, auth, timeout = 20, headers: extraHeaders = {} } = {}) => {
    if (!fetchModule || typeof fetchModule.fetch !== 'function') throw new Error('网络模块不可用');
    const credential = auth !== undefined ? auth : (activeDeviceToken || token);
    const headers = { 'Content-Type': 'application/json' };
    if (credential) headers.Authorization = `Bearer ${credential}`;
    if (extraHeaders && typeof extraHeaders === 'object') Object.assign(headers, extraHeaders);
    const response = await fetchModule.fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      timeout,
    });
    const payload = await parseJson(response);
    // 宿主的 Fetch/http 在部分固件上拿不到 HTTP 状态码，4xx 响应会被当成正常结果返回；
    // 只要响应体是服务端的错误信封（有 error、且没有 ok:true），就必须按失败处理，
    // 否则真实原因（例如「这台设备已绑定其他 QQ」）会被上层显示成「响应不完整」。
    const errorEnvelope = payload && typeof payload === 'object'
      && (payload.ok === false || (payload.ok === undefined && Boolean(payload.error)));
    if (errorEnvelope) {
      const details = payload.error && typeof payload.error === 'object' ? payload.error : {};
      const error = new Error(details.message || (typeof payload.error === 'string' ? payload.error : '') || '请求被拒绝');
      error.code = details.code || 'REQUEST_FAILED';
      error.status = Number(response && response.status) || 0;
      error.details = details.details || null;
      throw error;
    }
    const status = Number(response && response.status) || 0;
    if (!response || response.ok === false || status >= 400) {
      const error = new Error(status ? `HTTP ${status}` : '网络请求失败');
      error.code = status ? `HTTP_${status}` : 'NETWORK_ERROR';
      error.status = status;
      error.details = null;
      throw error;
    }
    return payload || {};
  };
  // 凭据失效自愈（2026-10-01 事故的根本修复）：撞上 401 时回调一次拿新令牌，
  // 然后用新令牌**重试一次**。只重试一次，绝不失败循环；
  // 拿不到新令牌（离线、服务端仍拒绝）就把原错误照常抛出去。
  const call = async (path, options = {}) => {
    const attemptedToken = activeDeviceToken;
    try {
      return await send(path, options);
    } catch (error) {
      // 显式认证（包括匿名登记/授权）不可递归恢复。
      if (options.auth !== undefined || typeof onCredentialStale !== 'function' || !isCredentialStale(error)) throw error;
      if (activeDeviceToken === attemptedToken) {
        if (!recovery) {
          recovery = Promise.resolve().then(() => onCredentialStale(error)).then((value) => {
            const fresh = String(value || '');
            if (!fresh) throw error;
            activeDeviceToken = fresh;
          }).then(() => { recovery = null; }, (failure) => { recovery = null; throw failure; });
        }
        await recovery;
      }
      try { return await send(path, options); }
      catch (retryError) {
        if (isCredentialStale(retryError)) retryError.message = '设备凭据刷新后仍被拒绝：' + retryError.message;
        throw retryError;
      }
    }
  };
  return {
    baseUrl: base,
    registerDevice: (identity) => call('/api/v1/device/register', { method: 'POST', body: identity, auth: '' }),
    issueDeviceToken: (deviceId, bootstrapToken) => call('/api/v1/device/authorize', { method: 'POST', body: { deviceId, bootstrapToken }, auth: '' }),
    issuePurchaseToken: (deviceId, bootstrapToken) => call('/api/v1/device/purchase-token', { method: 'POST', body: { deviceId, bootstrapToken }, auth: '' }),
    // 首次登录匿名发起：只提交本地身份元数据，服务端等扫码成功后再登记设备。
        // cxid 已经绑定 start 时的元数据；匿名轮询凭据只走请求头，不放进 URL。
    // 字符串第二参数继续解释为旧版已登记设备的 deviceId；新调用传对象
    // { pollToken, legacyDeviceId }，以兼容两条路径。
        accountMe: () => call('/api/v1/account/me'),
    instanceStatus: () => call('/api/v1/instances/status'),
    deployInstance: () => call('/api/v1/instances/deploy', { method: 'POST', body: {}, timeout: 60 }),
    // 自助重置（2026-09-25 真机）：清掉这台实例的 QQ 数据与设备指纹后重新扫码，
    // 用于扫码授权被风控反复拒绝（手机「扫码授权失败」/ NapCat 持续 ErrCode 5）时自救。
    // 重置要重建容器（实测约 23 秒），超时必须放宽；响应里带冷却剩余秒数。
    resetInstance: () => call('/api/v1/instances/reset', { method: 'POST', body: {}, timeout: 90 }),
    // 2026-09-25 方案 A：设备侧自报 QQ 号（自有部署按 QQ 号建通道；账号登录已删除，所以要用户填一次）。
    bindAccountQq: (input) => call('/api/v1/account/qq', { method: 'POST', body: input || {}, timeout: 30 }),
    // 2026-09-25：笔上设置/修改"本站账号密码"（官方部署分支在进商店前调用；网站用它登录）。
    saveCredentials: (input) => call('/api/v1/account/credentials', { method: 'POST', body: input || {}, timeout: 30 }),
    // 自有 NapCat 通道（spec §6）：一个账号一条；反向模式的明文 token 只在创建/重配时返回一次。
    customChannel: () => call('/api/v1/channels/custom'),
    createCustomChannel: (input) => call('/api/v1/channels/custom', { method: 'POST', body: input || {}, timeout: 40 }),
    verifyCustomChannel: (input) => call('/api/v1/channels/custom/verify', { method: 'POST', body: input || {}, timeout: 40 }),
    deleteCustomChannel: (channelId) => call('/api/v1/channels/custom/' + encodeURIComponent(String(channelId || '')), { method: 'DELETE' }),
    // 「新版代码」权益（spec §8）。
    paymentProducts: () => call('/api/v1/payment/products'),
    createOrder: (productId, type = 'wxpay') => call('/api/v1/account/orders', { method: 'POST', body: { productId, type }, timeout: 40 }),
    refreshOrder: (orderId) => call(`/api/v1/payment/orders/${encodeURIComponent(String(orderId || ''))}/refresh`, { timeout: 30 }),
    orders: () => call('/api/v1/account/orders'),
    invoices: () => call('/api/v1/account/invoices'),
    createInvoice: (input) => call('/api/v1/account/invoices', { method: 'POST', body: input }),
  };
}
