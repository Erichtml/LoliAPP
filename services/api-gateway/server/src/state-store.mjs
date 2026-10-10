// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import fs from 'node:fs';
import path from 'node:path';

const EMPTY_STATE = Object.freeze({
  schemaVersion: 3,
  devices: {},
  tokens: {},
  workers: {},
  instances: {},
  jobs: {},
  releases: {},
  users: {},
  paymentOrders: {},
  paymentEvents: {},
  authSessions: {},
  subscriptions: {},
  paymentProducts: {},
  accounts: {},
  accountSessions: {},
  qqSwitches: {},
  // 2026-09-25：网站登录改成"QQ 号 + 用户在笔上自设的密码"，凭据按 QQ 存这里（scrypt 哈希）。
  // 旧的 `qqAccounts`（存的是用户 **QQ 密码** 的哈希）与 `qqLoginRequests`（第三方扫码轮询状态）
  // 随本次改造一并废弃，在 ensureState 里显式清除。
  siteAccounts: {},
  securityEvents: [],
  adminEvents: [],
  offlineMessages: {},
  messageLog: {},
});

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function ensureState(value) {
  const source = value && typeof value === 'object' ? value : {};
  const state = {
    ...clone(EMPTY_STATE),
    ...source,
    devices: { ...EMPTY_STATE.devices, ...(source.devices || {}) },
    tokens: { ...EMPTY_STATE.tokens, ...(source.tokens || {}) },
    workers: { ...EMPTY_STATE.workers, ...(source.workers || {}) },
    instances: { ...EMPTY_STATE.instances, ...(source.instances || {}) },
    jobs: { ...EMPTY_STATE.jobs, ...(source.jobs || {}) },
    releases: { ...EMPTY_STATE.releases, ...(source.releases || {}) },
    users: { ...EMPTY_STATE.users, ...(source.users || {}) },
    paymentOrders: { ...EMPTY_STATE.paymentOrders, ...(source.paymentOrders || {}) },
    paymentEvents: { ...EMPTY_STATE.paymentEvents, ...(source.paymentEvents || {}) },
    authSessions: { ...EMPTY_STATE.authSessions, ...(source.authSessions || {}) },
    subscriptions: { ...EMPTY_STATE.subscriptions, ...(source.subscriptions || {}) },
    paymentProducts: { ...EMPTY_STATE.paymentProducts, ...(source.paymentProducts || {}) },
    accounts: { ...EMPTY_STATE.accounts, ...(source.accounts || {}) },
    accountSessions: { ...EMPTY_STATE.accountSessions, ...(source.accountSessions || {}) },
    qqSwitches: { ...EMPTY_STATE.qqSwitches, ...(source.qqSwitches || {}) },
    siteAccounts: { ...EMPTY_STATE.siteAccounts, ...(source.siteAccounts || {}) },
    securityEvents: Array.isArray(source.securityEvents) ? source.securityEvents : [],
    adminEvents: Array.isArray(source.adminEvents) ? source.adminEvents : [],
    offlineMessages: { ...EMPTY_STATE.offlineMessages, ...(source.offlineMessages || {}) },
    messageLog: { ...EMPTY_STATE.messageLog, ...(source.messageLog || {}) },
  };
  // 一次性清理两个已废弃的键（2026-09-25）。`qqAccounts` 存的是用户 **QQ 密码** 的哈希，
  // 我们不再需要也不该保留；`qqLoginRequests` 是已删除的第三方扫码登录的轮询状态。
  // 下一次写回后它们就从 state.json 里消失。
  delete state.qqAccounts;
  delete state.qqLoginRequests;
  return state;
}

export function migrateToV3(state) {
  state.accounts ||= {};
  state.accountSessions ||= {};
  state.siteAccounts ||= {};
  for (const [deviceId, subscription] of Object.entries(state.subscriptions || {})) {
    if (!subscription || subscription.accountId) continue;
    const accountId = `acct_legacy_${deviceId}`;
    if (!state.accounts[accountId]) {
      state.accounts[accountId] = {
        id: accountId,
        qqUin: null,
        nickname: '',
        avatar: '',
        deviceId,
        status: 'active',
        legacy: true,
        createdAt: Number(subscription.startsAt || 0) || 0,
        updatedAt: Number(subscription.updatedAt || 0) || 0,
        lastSeenAt: 0,
      };
    }
    subscription.accountId = accountId;
  }
  state.schemaVersion = 3;
  return state;
}

function migrateState(value) {
  const state = ensureState(value);
  if (Number(state.schemaVersion || 1) < 2) state.schemaVersion = 2;
  if (Number(state.schemaVersion || 1) < 3) migrateToV3(state);
  return state;
}

export class StateStore {
  constructor(filePath, initialState, options = {}) {
    this.filePath = filePath ? path.resolve(filePath) : null;
    // 合并延迟落盘：旧实现对每次 transact 同步全量重写文件，生产环境 state.json
    // 已经到 29MB（其中 92% 是消息日志），每条 QQ 消息都触发一次全量序列化，
    // 事件循环被卡十秒级，设备补拉请求排队 16 秒才拿到响应。
    // 现在同一窗口内的多次修改只落一次盘；进程退出时用 persist() 同步冲刷。
    this.persistDelayMs = Math.max(0, Number(options.persistDelayMs ?? 300) || 0);
    this.persistTimer = null;
    this.dirty = false;
    this.state = this.filePath && fs.existsSync(this.filePath)
      ? migrateState(JSON.parse(fs.readFileSync(this.filePath, 'utf8')))
      : ensureState(initialState);
    if (this.filePath && (!fs.existsSync(this.filePath) || Number(this.state.schemaVersion) !== Number(JSON.parse(fs.readFileSync(this.filePath, 'utf8')).schemaVersion))) this.persist();
  }

  snapshot() {
    return clone(this.state);
  }

  snapshotSection(key) {
    return clone(this.state[key]);
  }

  // 只取某个大分区下的一小块（例如某个实例的消息桶），避免为了读一小段
  // 就把整个分区深拷贝一遍。
  snapshotSub(key, subKey) {
    const section = this.state?.[key];
    if (!section || typeof section !== 'object') return undefined;
    return clone(section[subKey]);
  }

  transact(mutator) {
    // 原地修改：读取方一律走 snapshot()/snapshotSection()（深拷贝），所以外部
    // 观察者拿不到共享引用；去掉每次全量深拷贝后，单次事务从数百毫秒降到微秒级。
    // 约定：mutator 必须先校验再写入，不要在抛错前留下半成品修改。
    const result = mutator(this.state);
    this.schedulePersist();
    return result;
  }

  replace(next) {
    this.state = ensureState(next);
    this.schedulePersist();
  }

  schedulePersist() {
    if (!this.filePath) return;
    this.dirty = true;
    if (this.persistDelayMs <= 0) { this.persist(); return; }
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => { this.persistTimer = null; this.persist(); }, this.persistDelayMs);
    if (typeof this.persistTimer.unref === 'function') this.persistTimer.unref();
  }

  persist() {
    if (!this.filePath) return;
    if (this.persistTimer) { clearTimeout(this.persistTimer); this.persistTimer = null; }
    this.dirty = false;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(this.state)}\n`, 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }
}

export function createStateStore(filePath, initialState) {
  return new StateStore(filePath, initialState);
}
