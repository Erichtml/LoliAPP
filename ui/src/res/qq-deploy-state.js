const DEPLOY_ERROR_MAP = Object.freeze({
  INSTANCE_NOT_FOUND: { state: 'not-created', title: '还没有创建运行环境', action: 'deploy' },
  INSTANCE_NOT_BOUND: { state: 'not-bound', title: '设备尚未绑定这个运行环境', action: 'rebind' },
  QQ_MISMATCH: { state: 'account-mismatch', title: '登录 QQ 与购买账号不一致', action: 'rescan' },
  QR_EXPIRED: { state: 'qr-expired', title: '二维码已过期', action: 'refresh' },
  TIMEOUT: { state: 'retryable-error', title: '服务响应超时', action: 'retry' },
  NETWORK_ERROR: { state: 'retryable-error', title: '网络连接失败', action: 'retry' },
});

export function mapDeployError(error) {
  const code = String((error && error.code) || 'UNKNOWN');
  const mapped = DEPLOY_ERROR_MAP[code] || { state: 'retryable-error', title: String((error && error.message) || '部署失败，请稍后重试'), action: 'retry' };
  return { code, state: mapped.state, title: mapped.title, action: mapped.action };
}

export function createDeployStateMachine(options) {
  const opts = options || {};
  const deploy = typeof opts.deploy === 'function' ? opts.deploy : async () => ({ ok: true });
  const refresh = typeof opts.refresh === 'function' ? opts.refresh : async () => ({ state: 'unknown' });
  const maxAttempts = Math.max(1, Math.floor(Number(opts.maxRefreshAttempts) || 3));
  const state = { state: 'idle', actionError: null, statusError: null, lastSuccessfulStatus: null };

  function applyError(error, kind) {
    const mapped = mapDeployError(error);
    state.state = mapped.state;
    state[kind] = { ...mapped, original: error };
    return mapped;
  }

  async function refreshOnce() {
    try {
      const result = await refresh();
      state.statusError = null;
      state.lastSuccessfulStatus = result;
      state.state = String((result && result.state) || 'ready');
      return result;
    } catch (error) {
      applyError(error, 'statusError');
      throw error;
    }
  }

  return {
    getState() { return { ...state, actionError: state.actionError && { ...state.actionError }, statusError: state.statusError && { ...state.statusError } }; },
    async beginDeploy() {
      state.actionError = null;
      state.statusError = null;
      state.state = 'creating';
      try {
        await deploy();
      } catch (error) {
        const mapped = applyError(error, 'actionError');
        return { ok: false, error: mapped };
      }
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        try {
          const result = await refreshOnce();
          return { ok: true, result };
        } catch (error) {
          if (attempt + 1 >= maxAttempts) return { ok: false, error: state.actionError || state.statusError };
        }
      }
      return { ok: false, error: state.statusError };
    },
    async refreshStatus() { return refreshOnce(); },
    dispose() { state.state = 'disposed'; },
  };
}
