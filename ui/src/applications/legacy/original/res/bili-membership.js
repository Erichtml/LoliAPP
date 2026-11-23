import { FORAPI_BASE_URL } from '../../../../system/service-endpoints.js';

// Bili 页的统一权限入口。所有在线操作（包括直连 B 站）先确认砂糖会员。
// 无定时器：请求时校验有效期，页面回到前台时主动刷新。
var TIERS = { lite: 1, plus: 2, pro: 3, max: 4 };

export function httpTarget(url) {
  var m = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(String(url || ''));
  return m ? { host: m[1].toLowerCase(), path: m[2] || '/' } : { host: '', path: '' };
}

export function isSugarApiUrl(url) {
  return /^http:\/\//i.test(String(url || '')) && httpTarget(url).host === httpTarget(FORAPI_BASE_URL).host;
}

function under(path, prefix) { return path === prefix || path.indexOf(prefix + '/') === 0; }

export function biliRequestTier(url, options) {
  var target = httpTarget(url), path = target.path;
  if (isSugarApiUrl(url) && under(path, '/bili')) {
    if (path === '/bili/search') {
      var body = options && options.body;
      try { if (typeof body === 'string') body = JSON.parse(body); } catch (e) { body = null; }
      return body && body.type && body.type !== 'video' ? 'pro' : 'lite';
    }
    if (under(path, '/bili/hot') || under(path, '/bili/search/suggest') ||
        under(path, '/bili/video/url') || under(path, '/bili/video/stream')) return 'lite';
    if (under(path, '/bili/login') || under(path, '/bili/user')) return 'plus';
    return 'pro';
  }
  if (target.host === 'passport.bilibili.com') return 'plus';
  if (target.host === 'api.bilibili.com') {
    if (path === '/x/web-interface/nav') return 'plus';
    if (path === '/x/frontend/finger/spi' || path === '/bapis/bilibili.api.ticket.v1.Ticket/GenWebTicket') return 'lite';
    return 'pro';
  }
  if (target.host === 'comment.bilibili.com') return 'pro';
  return '';
}

function responseText(res) {
  if (!res) return '';
  if (res.data && typeof res.data === 'object') return JSON.stringify(res.data);
  if (typeof res.text === 'function') return res.text();
  return res.text || res.body || res._body || res.data || '';
}

function deniedResponse(status, code, message, required) {
  var data = { code: code, message: message, data: required ? { required: required } : null };
  return { ok: false, status: status, text: function () { return JSON.stringify(data); },
    json: function () { return data; } };
}

export function createMemberAccess(options) {
  var Fetch = options.Fetch, getCookie = options.getCookie;
  var now = options.now || function () { return Date.now(); };
  var state = { status: 'unknown', tier: 0, plan: '', admin: false, validUntil: 0, checkedAt: 0 };
  var identity = '', generation = 0, pending = null, disposed = false;
  var retryAt = 0;
  var refreshInterval = 60000, verifiedLease = 300000;
  function emit(next) {
    state = next;
    if (!disposed && options.onChange) options.onChange(next);
    return next;
  }
  function empty(status) {
    return { status: status, tier: 0, plan: '', admin: false, validUntil: 0, checkedAt: 0 };
  }
  function currentCookie() { return String(getCookie() || '').trim(); }
  function snapshot() {
    var ck = currentCookie();
    if (ck !== identity) {
      identity = ck; generation++; pending = null; retryAt = 0;
      emit(empty(ck ? 'unknown' : 'guest'));
    } else if (state.status === 'ready' && state.expiresAt > 0 && now() >= state.expiresAt) {
      emit(empty('unknown'));
    }
    return state;
  }
  function refresh(force) {
    snapshot();
    if (disposed) return Promise.resolve(empty('closed'));
    var ck = identity;
    if (!ck || ck === 'expired') return Promise.resolve(emit(empty('guest')));
    if (pending) return pending;
    if (!force && state.status === 'ready' && now() < state.validUntil &&
        (now() - state.checkedAt < refreshInterval || now() < retryAt)) return Promise.resolve(state);
    var gen = generation, started = now();
    var work = Promise.resolve().then(function () {
      return Fetch.fetch(options.statusUrl, { method: 'POST', timeout: 10,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cookie: ck }) });
    }).then(function (res) {
      if (!res || !res.ok) throw new Error('member status unavailable');
      var data = JSON.parse(responseText(res));
      if (!data || (data.code !== 1 && data.code !== 0)) throw new Error('invalid member envelope');
      if (disposed || gen !== generation || ck !== currentCookie()) return empty('unknown');
      if (data.code === 0) return emit(empty('guest'));
      var d = data.data;
      if (!d || typeof d.active !== 'boolean' || !isFinite(Number(d.server_time)) ||
          !isFinite(Number(d.expire)) || d.power === undefined) throw new Error('invalid member state');
      var plan = String(d.plan || '').toLowerCase(), admin = String(d.power) === '1';
      var remaining = (Number(d.expire) - Number(d.server_time)) * 1000;
      if (d.active && (!TIERS[plan] || remaining <= 0)) throw new Error('invalid member plan');
      retryAt = 0;
      return emit({ status: 'ready', tier: admin ? 4 : (d.active ? TIERS[plan] : 0),
        plan: plan, admin: admin, checkedAt: started,
        expiresAt: !admin && d.active ? started + remaining : 0,
        validUntil: started + (admin ? verifiedLease : (d.active ? Math.min(remaining, verifiedLease) : refreshInterval)) });
    }).catch(function () {
      if (disposed || gen !== generation || ck !== currentCookie()) return empty('unknown');
      // 短暂网络故障不清空同一会话刚验证过的权限；租期不因失败延长。
      // 换号、明确登录失效、真实会员到期或租期耗尽仍立即关闭权限。
      if (state.status === 'ready' && now() < state.validUntil) {
        retryAt = now() + 5000;
        return state;
      }
      return emit(empty('error'));
    });
    pending = work.then(function (result) { if (gen === generation) pending = null; return result; });
    return pending;
  }
  function deny(s, tier) {
    if (s.status === 'error' || s.status === 'unknown') return deniedResponse(503, 50301, '会员状态暂时无法确认，请稍后重试', tier);
    if (s.status === 'guest') return deniedResponse(401, 40101, '请先在设置页登录砂糖云', tier);
    return deniedResponse(403, 40300, '该功能需要 ' + tier.toUpperCase() + ' 及以上会员', tier);
  }
  return {
    snapshot: snapshot, refresh: refresh,
    dispose: function () { disposed = true; generation++; pending = null; },
    wrap: function () {
      return { fetch: function (url, opts) {
        var tier = options.minimumTier || biliRequestTier(url, opts);
        if (!tier) return Fetch.fetch(url, opts);
        return refresh(false).then(function (s) {
          if (disposed) return deniedResponse(503, 50301, '页面已关闭');
          // 切号期间的旧请求必须取消，不能改用新账号发出旧操作。
          if (s !== state || identity !== currentCookie()) return deniedResponse(503, 50301, '账号状态已变化，请重试');
          if (s.status !== 'ready' || s.tier < TIERS[tier] || now() >= s.validUntil) {
            var denied = deny(s, tier);
            if (options.onDenied) options.onDenied(denied.json());
            return denied;
          }
          var requestIdentity = identity;
          return Promise.resolve(Fetch.fetch(url, opts)).then(function (res) {
            if (disposed || requestIdentity !== currentCookie()) return deniedResponse(503, 50301, '账号状态已变化，请重试');
            snapshot();
            if (state.status !== 'ready' || state.tier < TIERS[tier] || now() >= state.validUntil) return deny(state, tier);
            return res;
          });
        });
      } };
    }
  };
}

// 旧 Bili 调用方保持兼容；音乐、小说和桌面共享同一套会话校验。
export const createBiliMemberAccess = createMemberAccess;

export function memberAllows(state, required, at) {
  at = at === undefined ? Date.now() : at;
  return !!(state && state.status === 'ready' && state.tier >= TIERS[required] &&
    at < state.validUntil && (!state.expiresAt || at < state.expiresAt));
}
