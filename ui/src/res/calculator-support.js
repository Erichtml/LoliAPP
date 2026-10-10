// Independent from QQ credentials. Formal origin supplied by the owner and HTTPS verified.
export const SUPPORT_SERVER_BASE_URL = 'https://luoli.tesbin.top:10003';
export const SUPPORT_IDENTITY_KEY = 'calculator_support_identity_v1';
export const SUPPORT_BASE_KEY = 'calculator_support_origin';
export const SUPPORT_BACKUP_PATH = '/data/userdata/.calculator-support/identity.json';

export function parseDonationAmount(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(raw)) throw new Error('请输入金额，最多两位小数');
  const parts = raw.split('.'); const cents = Number(parts[0]) * 100 + Number(((parts[1] || '') + '00').slice(0, 2));
  if (cents < 100 || cents > 1000000) throw new Error('捐赠金额须为 1 至 10000 元');
  return cents;
}
export function supportBaseUrl(value) {
  const raw = String(value || '').trim().replace(/\/$/, '');
  if (!raw) return '';
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/i.test(raw)) throw new Error('反馈服务地址必须是 HTTPS 域名，不含路径或登录信息');
  const port = /:(\d+)$/.exec(raw);
  if (port && (Number(port[1]) < 1 || Number(port[1]) > 65535)) throw new Error('反馈服务端口无效');
  return raw;
}
function validIdentity(value) { return value && typeof value === 'object' && /^[a-f0-9]{64}$/.test(value.secret || '') && /^[A-Za-z0-9:_-]{12,128}$/.test(value.fingerprint || ''); }
export async function ensureSupportIdentity({ store, readBackup, writeBackup, randomHex, hardwareId = '' } = {}) {
  let stored = null; let backup = null;
  try { stored = store && await store.read(SUPPORT_IDENTITY_KEY); } catch (_) {}
  try { backup = readBackup && await readBackup(); } catch (_) {}
  if (typeof backup === 'string') { try { backup = JSON.parse(backup); } catch (_) { backup = null; } }
  if (validIdentity(stored) && validIdentity(backup) && stored.secret !== backup.secret) throw new Error('设备凭证两份记录不一致，请联系管理员，暂勿捐赠');
  let identity = validIdentity(stored) ? stored : (validIdentity(backup) ? backup : null);
  if (!identity) {
    const secret = randomHex && await randomHex();
    if (!/^[a-f0-9]{64}$/.test(secret || '')) throw new Error('无法取得安全随机数，暂不能创建捐赠凭证');
    identity = { fingerprint: hardwareId ? 'hw:' + hardwareId : 'install:' + secret.slice(0, 32), secret };
  }
  if (hardwareId && identity.fingerprint.indexOf('hw:') === 0 && identity.fingerprint !== 'hw:' + hardwareId) throw new Error('设备身份与本地凭证不一致，不能使用其他设备的捐赠权限');
  // Persist before first enrollment/payment. Never silently continue with volatile credentials.
  let saved = false;
  try {
    if (store && typeof store.write === 'function') {
      if (typeof store.writeDurable === 'function') await store.writeDurable(SUPPORT_IDENTITY_KEY, identity);
      else await store.write(SUPPORT_IDENTITY_KEY, identity);
      if (typeof store.flush === 'function' && await store.flush() === false) throw new Error('设备存储未落盘');
      const check = await store.read(SUPPORT_IDENTITY_KEY);
      saved = validIdentity(check) && check.secret === identity.secret;
    }
  } catch (_) {}
  try { if (writeBackup && await writeBackup(identity) === true) saved = true; } catch (_) {}
  if (!saved) throw new Error('无法保存设备凭证，为避免丢失捐赠权益，已停止操作');
  return { fingerprint: identity.fingerprint, secret: identity.secret };
}
function shellText(shell, command) {
  if (!shell || typeof shell.exec !== 'function') throw new Error('设备存储模块不可用');
  const result = shell.exec('sh -c ' + "'" + command.replace(/'/g, "'\\''") + "'");
  return typeof result === 'string' ? result.trim() : (result && typeof result.output === 'string' ? result.output.trim() : '');
}
export function supportIdentityOptions(store, shell, hardwareId) {
  return {
    store, hardwareId,
    readBackup: () => shellText(shell, 'test -f ' + SUPPORT_BACKUP_PATH + ' && test "$(wc -c < ' + SUPPORT_BACKUP_PATH + ')" -le 2048 && cat ' + SUPPORT_BACKUP_PATH),
    randomHex: () => shellText(shell, 'cat /proc/sys/kernel/random/uuid /proc/sys/kernel/random/uuid').replace(/[-\s]/g, '').toLowerCase(),
    writeBackup: identity => {
      const data = JSON.stringify({ fingerprint: identity.fingerprint, secret: identity.secret });
      // Values have a strict character allowlist. Private file + atomic replacement.
      const command = 'umask 077; mkdir -p /data/userdata/.calculator-support && chmod 700 /data/userdata/.calculator-support && printf %s ' + "'" + data + "'" + ' > ' + SUPPORT_BACKUP_PATH + '.tmp && mv ' + SUPPORT_BACKUP_PATH + '.tmp ' + SUPPORT_BACKUP_PATH + ' && cat ' + SUPPORT_BACKUP_PATH;
      return shellText(shell, command) === data;
    },
  };
}
export function createSupportClient({ fetchModule, baseUrl, credential = '' } = {}) {
  const base = supportBaseUrl(baseUrl);
  return { call: async (route, { method = 'GET', body, auth = credential } = {}) => {
    if (!base) throw new Error('捐赠与反馈服务尚未配置，请等待正式开放');
    if (!fetchModule || typeof fetchModule.fetch !== 'function') throw new Error('网络模块不可用');
    const headers = { 'Content-Type': 'application/json' }; if (auth) headers.Authorization = 'Bearer ' + auth;
    const response = await fetchModule.fetch(base + '/api/support' + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), timeout: 30 });
    let payload;
    try {
      if (response && typeof response.json === 'function') payload = await response.json();
      else {
        let value = response && (typeof response.text === 'function' ? await response.text() : (response.data !== undefined ? response.data : (response.body !== undefined ? response.body : response.text)));
        if (value && typeof value.then === 'function') value = await value;
        payload = typeof value === 'object' ? value : JSON.parse(String(value || ''));
      }
    } catch (_) { throw new Error('服务响应无法解析，请稍后重试'); }
    if (!payload || payload.ok !== true || Number(response.status) >= 400 || response.ok === false) {
      const error = new Error((payload && payload.error && payload.error.message) || '服务响应无效');
      error.code = payload && payload.error && payload.error.code || 'INVALID_RESPONSE'; throw error;
    }
    return payload;
  } };
}
