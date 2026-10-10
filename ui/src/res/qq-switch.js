import { isCredentialStale } from './qq-account.js';
// Device-only switch client. No credentials or channel secrets are persisted here.
const ROOT = '/api/v1/account/qq-switch';
export function DecideQqSwitchStep(operation) {
  if (!operation) return 'switchconfirm';
  const steps = { preparing: 'switch_progress', waiting_identity: operation.mode === 'custom' ? 'switch_custom' : 'switch_scan', waiting_credentials: 'switch_credentials', cleaning_old_data: 'switch_cleaning', completed: 'switch_ready', failed: 'switch_failed', cancelled: 'cancelled' };
  return steps[operation.status] || 'switch_failed';
}
export const decideQqSwitchStep = DecideQqSwitchStep;

export async function runCleanup(operation, performLocalCleanup) {
  if (!operation || operation.status !== 'cleaning_old_data') throw new Error('当前不允许本地清理');
  if (typeof performLocalCleanup !== 'function') throw new Error('尚未接入真实本地清理，无法完成换号');
  // The injected hook must purge and verify all old scope keys and exclusive files.
  const result = await performLocalCleanup(operation);
  if (!result || result.ok !== true) throw new Error('本地清理未核验成功，未发送清理确认');
  return result;
}

export class QqSwitchClient {
  constructor({ fetchModule, fetchImpl, baseUrl, deviceToken, onCredentialStale = null } = {}) {
    this.fetch = fetchImpl || (fetchModule && fetchModule.fetch && fetchModule.fetch.bind(fetchModule));
    this.base = String(baseUrl || '').replace(/\/+$/, '');
    this.deviceToken = String(deviceToken || '');
    this.beginPromise = null;
    this.onCredentialStale = onCredentialStale;
    this.recovery = null;
  }
  async request(path, method = 'GET', body) {
    const attemptedToken = this.deviceToken;
    try { return await this.requestOnce(path, method, body); }
    catch (error) {
      if (typeof this.onCredentialStale !== 'function' || !isCredentialStale(error)) throw error;
      if (this.deviceToken === attemptedToken) {
        if (!this.recovery) {
          this.recovery = Promise.resolve().then(() => this.onCredentialStale(error)).then(value => {
            if (!value) throw error;
            this.deviceToken = String(value);
          }).then(() => { this.recovery = null; }, failure => { this.recovery = null; throw failure; });
        }
        await this.recovery;
      }
      return await this.requestOnce(path, method, body);
    }
  }
  async requestOnce(path, method = 'GET', body) {
    if (!this.fetch || !this.deviceToken) throw new Error('网络模块或设备凭据不可用');
    const response = await this.fetch(this.base + path, {
      method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.deviceToken },
      body: body === undefined ? undefined : JSON.stringify(body), timeout: 20,
    });
    let payload;
    try {
      if (response && typeof response.json === 'function') payload = await response.json();
      else {
        const raw = response && (typeof response.text === 'function' ? await response.text() : response.data || response.body || response.text);
        payload = typeof raw === 'object' ? raw : JSON.parse(raw || '{}');
      }
    } catch (_) { throw new Error('换号响应无法解析'); }
    if (!response || response.ok === false || Number(response.status) >= 400 || !payload || payload.ok !== true) {
      const error = new Error('换号请求失败，请刷新操作状态');
      error.code = payload && payload.error && payload.error.code || 'QQ_SWITCH_REQUEST_FAILED';
      error.status = Number(response && response.status) || 0;
      // Do not echo server error bodies that might contain a submitted secret.
      throw error;
    }
    return payload;
  }
  get() { return this.request(ROOT); }
  begin({ targetQq, mode, requestId, confirm } = {}) {
    if (this.beginPromise) return this.beginPromise;
    if (confirm !== true || !/^\d{5,12}$/.test(String(targetQq || '')) || !['official', 'custom'].includes(mode) || !requestId) return Promise.reject(new Error('请填写有效目标 QQ 并确认不可逆删除'));
    this.beginPromise = this.request(ROOT, 'POST', { targetQq: String(targetQq), mode, requestId, confirm: true });
    this.beginPromise.then(() => { this.beginPromise = null; }, () => { this.beginPromise = null; });
    return this.beginPromise;
  }
  action(id, action, body = {}) {
    if (!id) return Promise.reject(new Error('缺少换号操作 ID'));
    return this.request(ROOT + '/' + encodeURIComponent(id) + '/' + action, 'POST', body);
  }
  rollback(id) { return this.action(id, 'rollback'); }
  refreshQr(id) { return this.action(id, 'refresh-qr'); }
  retry(id) { return this.action(id, 'retry'); }
  cancel(id) { return this.action(id, 'cancel'); }
  credentials(id, { password, passwordConfirm }) { return this.action(id, 'credentials', { password, passwordConfirm }); }
  custom(id, { mode, endpoint, token }) { return this.action(id, 'custom', mode === 'reverse' ? { mode } : { mode, endpoint, token }); }
  async cleanup(operation, hook) {
    await runCleanup(operation, hook);
    return this.action(operation.id, 'cleanup-ack', { scopeId: operation.oldScopeId });
  }
  instanceStatus() { return this.request('/api/v1/instances/status'); }
}
export function createQqSwitchClient(options) { return new QqSwitchClient(options); }

