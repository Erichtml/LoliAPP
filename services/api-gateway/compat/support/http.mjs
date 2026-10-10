// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DeviceServiceError } from '../device-service.mjs';
import { IMAGE_MAX_BYTES, ATTACHMENT_JSON_MAX_BYTES, decodeAttachment, attachmentPreview } from './attachments.mjs';

const fail = (code, message, status = 400) => { throw new DeviceServiceError(code, message, status); };
const bearer = req => /^Bearer (.+)$/.exec(String(req.headers.authorization || ''))?.[1] || '';
function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers }); res.end(JSON.stringify(body));
}
async function bytes(req, limit) {
  const length = Number(req.headers['content-length']);
  if (length > limit) { req.resume(); fail('BODY_TOO_LARGE', '请求内容过大', 413); }
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail('BODY_TOO_LARGE', '请求内容过大', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function body(req, limit = 64 * 1024) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) fail('CONTENT_TYPE_REQUIRED', '请使用 JSON 请求', 415);
  try {
    const parsed = JSON.parse((await bytes(req, limit)).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('INVALID_JSON', '请求格式无效');
    return parsed;
  } catch (error) { if (error instanceof DeviceServiceError) throw error; fail('INVALID_JSON', 'JSON 格式无效'); }
}
const assetUrls = {
  '/admin/': ['support-admin/index.html', 'text/html; charset=utf-8'],
  '/admin/app.js': ['support-admin/app.js', 'text/javascript; charset=utf-8'],
  '/admin/style.css': ['support-admin/style.css', 'text/css; charset=utf-8'],
  '/upload/': ['support-upload/index.html', 'text/html; charset=utf-8'],
  '/upload/app.js': ['support-upload/app.js', 'text/javascript; charset=utf-8'],
  '/upload/style.css': ['support-admin/style.css', 'text/css; charset=utf-8'],
};
function publicOrder(order) {
  return Object.fromEntries(['id', 'amountCents', 'payAmountCents', 'feeCents', 'money', 'status', 'type', 'createdAt', 'paidAt', 'expiresAt', 'payUrl', 'qrPayload', 'purpose'].filter(k => order[k] !== undefined).map(k => [k, order[k]]));
}
function page(rows, url) {
  const offset = Math.max(0, Math.min(1000000, Number(url.searchParams.get('offset')) || 0));
  return { items: rows.slice(offset, offset + 50), nextOffset: offset + 50 < rows.length ? offset + 50 : null, total: rows.length };
}
export function createSupportHttpServer({ service, auth, publicOrigin = '', adminOrigins = [], secureCookies = true, trustProxy = false } = {}) {
  const rates = new Map();
  const allowedAdminOrigins = new Set();
  for (const value of adminOrigins) {
    const parsed = new URL(value);
    if (!publicOrigin || parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.hostname !== new URL(publicOrigin).hostname) throw new Error('反馈管理别名必须是同域名的 HTTPS origin');
    allowedAdminOrigins.add(parsed.origin);
  }
  const cookieName = secureCookies ? '__Host-calculator_support' : 'calculator_support_dev';
  const cookie = req => String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';
  const admin = req => auth.authenticate({ sessionToken: cookie(req), csrfToken: req.headers['x-csrf-token'] || '', method: req.method });
  const limiter = (key, limit, span) => {
    const now = Date.now();
    for (const [k, row] of rates) if (row.until <= now) rates.delete(k);
    const row = rates.get(key) || { count: 0, until: now + span };
    if (rates.size > 20000 || row.count >= limit) fail('RATE_LIMITED', '请求过于频繁，请稍后再试', 429);
    row.count++; rates.set(key, row);
  };
  const server = http.createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'DENY');
    res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    try {
      const url = new URL(req.url, 'http://localhost'); const route = url.pathname;
      const expectedOrigin = publicOrigin || `http://${req.headers.host}`;
      const origin = req.headers.origin;
      const isAdminRoute = route === '/admin' || route.startsWith('/admin/') || route.startsWith('/api/support/admin/');
      if (origin && origin !== expectedOrigin && !(isAdminRoute && allowedAdminOrigins.has(origin))) fail('ORIGIN_FORBIDDEN', '不允许跨站请求', 403);
      const ip = trustProxy ? String(req.headers['x-real-ip'] || req.socket.remoteAddress) : req.socket.remoteAddress;
      limiter('all:' + ip, 600, 60000);
      if (req.method === 'GET' && route === '/health') return json(res, 200, { ok: true, service: 'calculator-support' });
      if (req.method === 'GET' && (route === '/' || route === '/admin' || route === '/upload')) { res.writeHead(302, { location: route === '/upload' ? '/upload/' : '/admin/' }); return res.end(); }
      if (req.method === 'GET' && route === '/return') {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('请返回计算器查询到账结果。打开此页面不代表已支付成功。');
      }
      if (req.method === 'GET' && assetUrls[route]) {
        const [file, type] = assetUrls[route]; const data = fs.readFileSync(fileURLToPath(new URL('../../public/' + file, import.meta.url)));
        res.writeHead(200, { 'content-type': type }); return res.end(data);
      }
      if (route === '/api/support/payment/notify' && ['POST', 'GET'].includes(req.method)) {
        const params = req.method === 'POST' ? new URLSearchParams((await bytes(req, 16384)).toString('utf8')) : url.searchParams;
        const input = {};
        for (const [key, value] of params) { if (Object.hasOwn(input, key)) fail('INVALID_NOTIFY', '重复的通知字段'); Object.defineProperty(input, key, { value, enumerable: true }); }
        service.payment.applyNotify(input);
        res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('success');
      }
      if (route === '/api/support/enroll' && req.method === 'POST') {
        limiter('enroll:' + ip, 60, 3600000);
        return json(res, 200, { ok: true, ...service.enroll(await body(req)) });
      }
      if (route === '/api/support/admin/login' && req.method === 'POST') {
        limiter('login:' + ip, 5, 60000);
        const result = auth.login(await body(req));
        const flags = `; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secureCookies ? '; Secure' : ''}`;
        return json(res, 200, { ok: true, csrfToken: result.csrfToken, username: result.username }, { 'set-cookie': cookieName + '=' + result.sessionToken + flags });
      }
      if (route.startsWith('/api/support/admin/')) {
        const actor = admin(req);
        if (route.endsWith('/logout') && req.method === 'POST') {
          auth.logout(cookie(req));
          return json(res, 200, { ok: true }, { 'set-cookie': cookieName + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + (secureCookies ? '; Secure' : '') });
        }
        if (route === '/api/support/admin/me' && req.method === 'GET') return json(res, 200, { ok: true, username: actor.username });
        if (route === '/api/support/admin/orders' && req.method === 'GET') {
          const rows = service.payment.listOrders({}).sort((a, b) => b.createdAt - a.createdAt).map(row => ({ ...publicOrder(row), deviceId: row.deviceId }));
          return json(res, 200, { ok: true, ...page(rows, url) });
        }
        if (route === '/api/support/admin/feedback' && req.method === 'GET') {
          const status = url.searchParams.get('status'); const rows = service.listFeedback().filter(row => !status || row.status === status);
          return json(res, 200, { ok: true, ...page(rows, url) });
        }
        const feedback = /^\/api\/support\/admin\/feedback\/(fb_[a-f0-9]{32})$/.exec(route);
        if (feedback && req.method === 'GET') return json(res, 200, { ok: true, feedback: service.getFeedback(feedback[1], { admin: true }) });
        if (feedback && req.method === 'PATCH') return json(res, 200, { ok: true, feedback: service.updateFeedback(feedback[1], await body(req), actor.username) });
        const file = /^\/api\/support\/admin\/attachments\/(att_[a-f0-9]{32})(\/preview)?$/.exec(route);
        if (file && req.method === 'GET') {
          const attachment = service.readAttachment(file[1], { admin: true });
          if (file[2]) return json(res, 200, { ok: true, attachment: attachmentPreview(attachment) });
          return sendAttachment(res, attachment, url.searchParams.get('preview') === '1');
        }
        fail('NOT_FOUND', '接口不存在', 404);
      }
      if (route === '/api/support/upload' && ['GET', 'POST'].includes(req.method)) {
        limiter('upload:' + ip, 30, 60000);
        const token = bearer(req); const info = service.uploadInfo(token);
        if (req.method === 'GET') return json(res, 200, { ok: true, images: info.images, logs: info.logs, expiresAt: info.expiresAt });
        let name; try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch { fail('INVALID_ATTACHMENT', '文件名编码无效'); }
        const data = await bytes(req, IMAGE_MAX_BYTES);
        const attachment = service.upload(token, { name, contentType: String(req.headers['content-type'] || '').split(';')[0], data });
        return json(res, 201, { ok: true, attachment });
      }
      if (route.startsWith('/api/support/')) {
        const actor = service.authenticate(bearer(req)); const deviceId = actor.id;
        limiter('device:' + deviceId, 120, 60000);
        if (route === '/api/support/status' && req.method === 'GET') return json(res, 200, { ok: true, ...service.status(deviceId) });
        if (route === '/api/support/orders' && req.method === 'GET') { const result = page(service.orders(deviceId), url); return json(res, 200, { ok: true, orders: result.items.map(publicOrder), nextOffset: result.nextOffset }); }
        if (route === '/api/support/orders' && req.method === 'POST') return json(res, 201, { ok: true, order: publicOrder(await service.donate(deviceId, await body(req), ip)) });
        const order = /^\/api\/support\/orders\/(ord_[A-Za-z0-9_-]+)\/refresh$/.exec(route);
        if (order && req.method === 'POST') return json(res, 200, { ok: true, order: publicOrder(await service.refreshOrder(deviceId, order[1])) });
        if (route === '/api/support/feedback' && req.method === 'GET') {
          const result = page(service.listFeedback(deviceId), url);
          return json(res, 200, { ok: true, feedback: result.items, nextOffset: result.nextOffset, total: result.total });
        }
        if (route === '/api/support/feedback' && req.method === 'POST') return json(res, 201, { ok: true, feedback: service.createFeedback(deviceId, await body(req)) });
        const directUpload = /^\/api\/support\/feedback\/(fb_[a-f0-9]{32})\/attachments$/.exec(route);
        if (directUpload && req.method === 'POST') {
          limiter('upload:' + ip, 30, 60000);
          service.getFeedback(directUpload[1], { deviceId }); service.requireDonation(deviceId);
          const input = decodeAttachment(await body(req, ATTACHMENT_JSON_MAX_BYTES));
          return json(res, 201, { ok: true, attachment: service.uploadFromDevice(deviceId, directUpload[1], input) });
        }
        const feedback = /^\/api\/support\/feedback\/(fb_[a-f0-9]{32})(\/upload-ticket)?$/.exec(route);
        if (feedback && req.method === 'GET' && !feedback[2]) return json(res, 200, { ok: true, feedback: service.getFeedback(feedback[1], { deviceId }) });
        if (feedback?.[2] && req.method === 'POST') {
          const ticket = service.issueUpload(deviceId, feedback[1]);
          return json(res, 200, { ok: true, ...ticket, url: expectedOrigin + '/upload/#token=' + ticket.token });
        }
        const file = /^\/api\/support\/attachments\/(att_[a-f0-9]{32})(\/preview)?$/.exec(route);
        if (file && req.method === 'GET') {
          const attachment = service.readAttachment(file[1], { deviceId });
          if (file[2]) return json(res, 200, { ok: true, attachment: attachmentPreview(attachment) });
          return sendAttachment(res, attachment);
        }
      }
      fail('NOT_FOUND', '接口不存在', 404);
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      const status = error instanceof DeviceServiceError ? error.status : 500;
      if (status === 429) res.setHeader('retry-after', '60');
      json(res, status, { ok: false, error: { code: error instanceof DeviceServiceError ? error.code : 'INTERNAL_ERROR', message: error instanceof DeviceServiceError ? error.message : '服务暂时不可用，请稍后重试' } });
    }
  });
  server.requestTimeout = 30000; server.headersTimeout = 15000;
  return server;
}
function sendAttachment(res, file, preview = false) {
  res.writeHead(200, { 'content-type': file.contentType, 'content-length': file.data.length, 'content-disposition': `${preview && file.kind === 'image' ? 'inline' : 'attachment'}; filename="download"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/'/g, '%27')}` });
  res.end(file.data);
}
