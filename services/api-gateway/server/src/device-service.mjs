// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import crypto from 'node:crypto';

const DEVICE_STATUSES = new Set(['pending', 'active', 'expired', 'frozen', 'disabled', 'revoked']);
const DEVICE_STATUS_ERRORS = Object.freeze({
  pending: ['DEVICE_PENDING', '设备尚未获准使用'],
  expired: ['DEVICE_EXPIRED', '设备授权已过期'],
  frozen: ['DEVICE_FROZEN', '设备已冻结'],
  disabled: ['DEVICE_DISABLED', '设备已禁用'],
  revoked: ['DEVICE_REVOKED', '设备授权已撤销'],
});
const SERIAL_PATTERN = /^[\x21-\x7e]{1,128}$/;
const CONNECTION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const WORKER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const USERNAME_PATTERN = /^[\p{L}\p{N}_-]{2,32}$/u;
function normalizeUsername(value) { return String(value || '').trim().normalize('NFKC'); }
function validateUsername(value) {
  const username = normalizeUsername(value);
  if (!USERNAME_PATTERN.test(username)) throw new DeviceServiceError('INVALID_USERNAME', '用户名需为2-32个中文、字母、数字、下划线或短横线', 400);
  return { username, usernameNormalized: username.toLocaleLowerCase('en-US') };
}

function now() { return Date.now(); }
function randomToken(size = 32) { return crypto.randomBytes(size).toString('base64url'); }
function digest(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function makeId(prefix) { return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`; }

export class DeviceServiceError extends Error {
  constructor(code, message, status = 400, details) {
    super(message);
    this.name = 'DeviceServiceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function validateSerial(value) {
  const serial = String(value || '').trim();
  if (!SERIAL_PATTERN.test(serial)) throw new DeviceServiceError('INVALID_DEVICE_SERIAL', '设备序列号无效');
  return serial;
}

function validateConnectionId(value) {
  const connectionId = String(value || '');
  if (!CONNECTION_ID_PATTERN.test(connectionId)) {
    throw new DeviceServiceError('INVALID_CONNECTION_ID', '设备连接标识无效');
  }
  return connectionId;
}

function validateWorkerId(value, { allowEmpty = false } = {}) {
  const workerId = String(value || '').trim();
  if (allowEmpty && !workerId) return '';
  if (!WORKER_ID_PATTERN.test(workerId)) throw new DeviceServiceError('INVALID_WORKER_ID', 'Worker 标识无效');
  return workerId;
}

function publicDevice(device) {
  if (!device) return null;
  const { serial, serialHash, connectionId, activeConnectionId, usernameNormalized, ...safe } = device;
  return safe;
}

// 2026-09-20 决定 #2「不做设备登记」：不再有 pending → active 审批链路，
// 所以 pending 不再阻断（线上仍可能有历史遗留的 pending 行，必须平滑放行）；
// 冻结 / 禁用 / 过期 / 撤销仍然阻断，管理端的处置能力不受影响。
function assertDeviceActive(device) {
  if (device && (device.status === 'active' || device.status === 'pending')) return;
  const status = String(device && device.status || 'pending');
  const [code, message] = DEVICE_STATUS_ERRORS[status] || ['DEVICE_NOT_ACTIVE', '设备尚未激活'];
  throw new DeviceServiceError(code, message, 403, { status });
}

export class DeviceService {
  constructor({ store, userService = null, autoApprove = false, tokenTtlMs = 30 * 24 * 60 * 60 * 1000, bootstrapTtlMs = 30 * 60 * 1000, clock = now } = {}) {
    if (!store) throw new Error('DeviceService requires a state store');
    this.store = store;
    this.userService = userService;
    // 决定 #2 之后新设备一律 active，autoApprove 保留只为兼容旧配置与启动日志。
    this.autoApprove = Boolean(autoApprove);
    this.tokenTtlMs = tokenTtlMs;
    this.bootstrapTtlMs = bootstrapTtlMs;
    this.clock = clock;
  }

  registerIdentity(input = {}) {
    return this.#registerIdentity(input);
  }

  #registerIdentity(input = {}) {
    const serial = validateSerial(input.serial);
    const username = input.username === undefined ? '' : String(input.username || '').trim();
    const usernameInfo = username ? validateUsername(username) : null;
    const connectionId = validateConnectionId(input.connectionId);
    const serialHash = digest(`bixia-qq:serial:v1:${serial}`);
    const timestamp = this.clock();
    let created = false;
    let device;
    this.store.transact((state) => {
      device = Object.values(state.devices).find((item) => item.serialHash === serialHash);
      if (!device) {
        if (usernameInfo && Object.values(state.devices).some((item) => item.usernameNormalized === usernameInfo.usernameNormalized)) throw new DeviceServiceError('USERNAME_TAKEN', '用户名已被使用', 409);
        if (usernameInfo && Object.values(state.users || {}).some((item) => item.usernameNormalized === usernameInfo.usernameNormalized)) throw new DeviceServiceError('USERNAME_TAKEN', '用户名已被使用', 409);
        created = true;
        device = {
          id: makeId('dev'),
          serialHash,
          connectionId,
          status: 'active', // 决定 #2：不做设备登记，新设备不再落到 pending
          appVersion: String(input.appVersion || ''),
          screen: input.screen && typeof input.screen === 'object' ? input.screen : null,
          createdAt: timestamp,
          updatedAt: timestamp,
          lastSeenAt: timestamp,
          activeConnectionId: null,
          workerId: null,
          username: usernameInfo ? usernameInfo.username : null,
          usernameNormalized: usernameInfo ? usernameInfo.usernameNormalized : null,
        };
        if (usernameInfo) {
          const userId = makeId('usr');
          state.users[userId] = { id: userId, username: usernameInfo.username, usernameNormalized: usernameInfo.usernameNormalized, deviceId: device.id, status: 'active', createdAt: timestamp, updatedAt: timestamp, lastSeenAt: timestamp };
          device.userId = userId;
        }
        state.devices[device.id] = device;
      } else {
        if (device.username) {
          if (!usernameInfo || device.usernameNormalized !== usernameInfo.usernameNormalized) throw new DeviceServiceError('USERNAME_MISMATCH', '该设备已绑定其他用户名', 409);
        } else if (usernameInfo) {
          const clash = Object.values(state.devices).find((item) => item.id !== device.id && item.usernameNormalized === usernameInfo.usernameNormalized);
          if (clash) throw new DeviceServiceError('USERNAME_TAKEN', '用户名已被使用', 409);
          device.username = usernameInfo.username;
          device.usernameNormalized = usernameInfo.usernameNormalized;
          const userId = makeId('usr');
          state.users[userId] = { id: userId, username: usernameInfo.username, usernameNormalized: usernameInfo.usernameNormalized, deviceId: device.id, status: 'active', createdAt: timestamp, updatedAt: timestamp, lastSeenAt: timestamp };
          device.userId = userId;
        }
        device.connectionId = connectionId;
        device.appVersion = String(input.appVersion || device.appVersion || '');
        device.screen = input.screen && typeof input.screen === 'object' ? input.screen : device.screen;
        device.updatedAt = timestamp;
        device.lastSeenAt = timestamp;
      }
    });

    let bootstrapToken;
    if (device.status === 'pending' || device.status === 'active') {
      const issued = this.#issueToken(device.id, 'bootstrap', this.bootstrapTtlMs);
      bootstrapToken = issued.token;
    }
    return { created, device: publicDevice(device), bootstrapToken };
  }

  issueDeviceToken({ deviceId, bootstrapToken } = {}) {
    const token = this.#findToken(bootstrapToken, 'bootstrap');
    if (!token || token.deviceId !== deviceId) throw new DeviceServiceError('BOOTSTRAP_INVALID', '设备引导令牌无效', 401);
    const device = this.getDevice(deviceId);
    if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    assertDeviceActive(device);
    if (token.revokedAt) throw new DeviceServiceError('BOOTSTRAP_REVOKED', '设备引导令牌已撤销', 401);
    if (token.expiresAt <= this.clock()) throw new DeviceServiceError('BOOTSTRAP_INVALID', '设备引导令牌无效或已过期', 401);
    return this.#issueToken(device.id, 'device', this.tokenTtlMs);
  }

  issuePurchaseToken({ deviceId, bootstrapToken } = {}) {
    const token = this.#findToken(bootstrapToken, 'bootstrap');
    if (!token || token.deviceId !== deviceId) throw new DeviceServiceError('BOOTSTRAP_INVALID', '设备引导令牌无效', 401);
    const device = this.getDevice(deviceId);
    if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    // 决定 #2 后新设备直接是 active，购买凭证对 pending / active 都签发
    // （它只是购买范围的短期凭证，不代表设备访问权）；冻结 / 禁用 / 撤销 / 过期仍拒绝。
    if (!['pending', 'active'].includes(String(device.status || ''))) {
      const [code, message] = DEVICE_STATUS_ERRORS[String(device.status || '')] || ['DEVICE_NOT_ACTIVE', '设备尚未激活'];
      throw new DeviceServiceError(code, message, 403, { status: device.status });
    }
    if (token.revokedAt || token.expiresAt <= this.clock()) throw new DeviceServiceError('BOOTSTRAP_INVALID', '设备引导令牌无效或已过期', 401);
    return this.#issueToken(device.id, 'purchase', 30 * 60 * 1000);
  }

  authenticatePurchaseToken(rawToken) {
    const record = this.#findToken(rawToken, 'purchase');
    if (!record) throw new DeviceServiceError('PURCHASE_TOKEN_INVALID', '购买凭证无效或已过期', 401);
    if (record.revokedAt) throw new DeviceServiceError('PURCHASE_TOKEN_REVOKED', '购买凭证已撤销', 401);
    if (record.expiresAt <= this.clock()) throw new DeviceServiceError('PURCHASE_TOKEN_EXPIRED', '购买凭证已过期', 401);
    const device = this.getDevice(record.deviceId);
    if (!device || !['pending', 'active'].includes(String(device.status || ''))) throw new DeviceServiceError('PURCHASE_SCOPE_DENIED', '设备当前不可购买', 403);
    return { token: record, device };
  }

  authenticateToken(rawToken, kind = 'device') {
    const record = this.#findToken(rawToken, kind);
    if (!record) throw new DeviceServiceError('TOKEN_INVALID', '设备令牌无效或已过期', 401);
    const device = this.getDevice(record.deviceId);
    if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    assertDeviceActive(device);
    if (record.revokedAt) throw new DeviceServiceError('TOKEN_REVOKED', '设备令牌已撤销', 401);
    if (record.expiresAt <= this.clock()) throw new DeviceServiceError('TOKEN_INVALID', '设备令牌无效或已过期', 401);
    this.store.transact((state) => {
      const current = state.devices[device.id];
      if (current) current.lastSeenAt = this.clock();
    });
    return { token: record, device: this.getDevice(device.id) };
  }

  setStatus(deviceId, status) {
    if (!DEVICE_STATUSES.has(status)) throw new DeviceServiceError('INVALID_DEVICE_STATUS', '设备状态无效');
    let device;
    this.store.transact((state) => {
      device = state.devices[deviceId];
      if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
      const timestamp = this.clock();
      device.status = status;
      device.updatedAt = timestamp;
      if (status !== 'active') device.activeConnectionId = null;
      if (status === 'revoked') {
        for (const token of Object.values(state.tokens)) {
          if (token.deviceId === deviceId && !token.revokedAt) token.revokedAt = timestamp;
        }
      }
    });
    return publicDevice(device);
  }

  revokeDeviceTokens(deviceId, { kind = '' } = {}) {
    const normalizedKind = String(kind || '');
    if (normalizedKind && !['bootstrap', 'device'].includes(normalizedKind)) {
      throw new DeviceServiceError('INVALID_TOKEN_KIND', '令牌类型无效');
    }
    if (!this.getRawDevice(deviceId)) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    const revokedAt = this.clock();
    let revoked = 0;
    this.store.transact((state) => {
      for (const token of Object.values(state.tokens)) {
        if (token.deviceId !== deviceId || token.revokedAt || normalizedKind && token.kind !== normalizedKind) continue;
        token.revokedAt = revokedAt;
        revoked += 1;
      }
    });
    return { deviceId, kind: normalizedKind || 'all', revoked, revokedAt };
  }

  activateAfterPaymentInState(state, deviceId) {
    const device = state.devices?.[deviceId];
    if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    if (device.status !== 'pending' && device.status !== 'active') throw new DeviceServiceError('DEVICE_NOT_ACTIVE', '设备当前不能自动激活', 403);
    device.status = 'active';
    device.updatedAt = this.clock();
    for (const token of Object.values(state.tokens || {})) {
      if (token.deviceId === deviceId && token.kind === 'purchase' && !token.revokedAt) token.revokedAt = this.clock();
    }
    return device;
  }

  bindWorker(deviceId, workerId) {
    const normalized = validateWorkerId(workerId, { allowEmpty: true });
    let device;
    this.store.transact((state) => {
      device = state.devices[deviceId];
      if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
      device.workerId = normalized || null;
      device.updatedAt = this.clock();
    });
    return publicDevice(device);
  }

  getBoundWorkerId(deviceId) {
    const device = this.getRawDevice(deviceId);
    if (!device) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    return String(device.workerId || '');
  }

  getDevice(deviceId) {
    const device = this.store.snapshotSub('devices', deviceId);
    return device ? publicDevice(device) : null;
  }

  getRawDevice(deviceId) {
    return this.store.snapshotSub('devices', deviceId) || null;
  }

  listDevices() {
    return Object.values(this.store.snapshotSection('devices')).map(publicDevice);
  }

  claimConnection(deviceId, connectionId) {
    validateConnectionId(connectionId);
    const raw = this.getRawDevice(deviceId);
    if (!raw) throw new DeviceServiceError('DEVICE_NOT_FOUND', '设备不存在', 404);
    assertDeviceActive(raw);
    if (raw.activeConnectionId && raw.activeConnectionId !== connectionId) {
      throw new DeviceServiceError('DUPLICATE_CONNECTION', '该设备已有活动连接', 409);
    }
    this.store.transact((state) => {
      const device = state.devices[deviceId];
      device.activeConnectionId = connectionId;
      device.updatedAt = this.clock();
    });
  }

  releaseConnection(deviceId, connectionId) {
    this.store.transact((state) => {
      const device = state.devices[deviceId];
      if (device && device.activeConnectionId === connectionId) {
        device.activeConnectionId = null;
        device.updatedAt = this.clock();
      }
    });
  }

  #issueToken(deviceId, kind, ttlMs) {
    const raw = randomToken();
    const tokenId = makeId(kind === 'device' ? 'tok' : kind === 'purchase' ? 'buy' : 'boot');
    const issuedAt = this.clock();
    const expiresAt = issuedAt + ttlMs;
    this.store.transact((state) => {
      state.tokens[tokenId] = {
        id: tokenId,
        deviceId,
        kind,
        digest: digest(`bixia-qq:token:v1:${raw}`),
        issuedAt,
        expiresAt,
        revokedAt: null,
      };
    });
    // 2026-10-01 生产事故：令牌是「发出去就收不回」的凭据 —— 客户端拿到 raw 后立刻存本地，
    // 而 state 为了省 IO 把落盘延迟 300ms 合并。我当时正好在这个窗口重启控制面，
    // 这次签发就被冲掉了：笔手里留下服务端根本没记录的令牌 → 全部请求 401、且当时不会自愈。
    // 关键写入必须同步落盘，不等合并窗口。
    if (typeof this.store.persist === 'function') this.store.persist();
    return { token: raw, tokenId, expiresAt };
  }

  #findToken(rawToken, kind) {
    if (!rawToken) return null;
    const expected = digest(`bixia-qq:token:v1:${rawToken}`);
    return Object.values(this.store.snapshotSection('tokens')).find((item) => item.kind === kind && item.digest === expected) || null;
  }
}

export { DEVICE_STATUSES, DEVICE_STATUS_ERRORS, assertDeviceActive, validateConnectionId, validateSerial, validateWorkerId };
