// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import crypto from 'node:crypto';
import { DeviceServiceError } from './device-service.mjs';

function token() { return crypto.randomBytes(32).toString('base64url'); }
function digest(secret, value) { return crypto.createHmac('sha256', secret).update(String(value)).digest('hex'); }
export class AuthService {
  constructor({ store, username = '', password = '', secret = '', clock = Date.now } = {}) { this.store = store; this.username = String(username); this.secret = String(secret || ''); this.passwordHash = password ? this.hashPassword(password) : ''; this.clock = clock; }
  hashPassword(password) { return crypto.scryptSync(String(password), this.secret || 'bixia-auth-salt', 32).toString('base64url'); }
  login({ username, password } = {}) {
    const actual = Buffer.from(this.hashPassword(password || ''));
    const expected = Buffer.from(this.passwordHash || '');
    const passwordOk = actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    if (!this.username || !this.passwordHash || String(username) !== this.username || !passwordOk) throw new DeviceServiceError('ADMIN_LOGIN_FAILED', '用户名或密码错误', 401);
    const raw = token(); const csrf = token(); const now = this.clock();
    this.store.transact((state) => { if (!state.authSessions) state.authSessions = {}; state.authSessions[token()] = { tokenHash: digest(this.secret, raw), csrfHash: digest(this.secret, csrf), createdAt: now, expiresAt: now + 8 * 60 * 60 * 1000 }; });
    return { sessionToken: raw, csrfToken: csrf, expiresAt: now + 8 * 60 * 60 * 1000, username: this.username };
  }
  authenticate({ sessionToken, csrfToken = '', method = 'GET' } = {}) {
    const sessions = this.store.snapshotSection('authSessions'); const hash = digest(this.secret, sessionToken || ''); const row = Object.values(sessions || {}).find((item) => item.tokenHash === hash);
    if (!row || row.expiresAt <= this.clock()) throw new DeviceServiceError('ADMIN_UNAUTHORIZED', '管理员会话无效或已过期', 401);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase()) && row.csrfHash !== digest(this.secret, csrfToken)) throw new DeviceServiceError('CSRF_FAILED', '请求安全校验失败', 403);
    return { username: this.username, expiresAt: row.expiresAt };
  }
  logout(sessionToken) { const hash = digest(this.secret, sessionToken || ''); this.store.transact((state) => { for (const [key, value] of Object.entries(state.authSessions || {})) if (value.tokenHash === hash) delete state.authSessions[key]; }); }
}
