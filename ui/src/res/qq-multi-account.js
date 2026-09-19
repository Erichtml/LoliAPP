// 一支笔登录多个 QQ 的客户端底座：账号登记表 + 「按账号隔离的存储」。
//
// 为什么必须隔离：所有聊天/游标/归档都写在宿主 Dbase 的 ob_* 键上。同一台笔上
// 两个账号共用一套键，切账号时 B 会看到 A 的消息与未读（主人明确要求「切换消息不混乱」）。
// 做法：包一层 Dbase，把「按账号的数据」自动加上 acct_<qq>_ 前缀；
// 设备身份、令牌、当前账号指针这类**全局**键保持原样。
//
// 迁移：老用户的历史键没有前缀，首次启用时把能枚举到的旧键搬进第一个账号的命名空间，
// 且只在目标为空时搬（绝不覆盖已有账号数据）。

export const ACCOUNTS_KEY = 'ob_accounts';
export const CURRENT_ACCOUNT_KEY = 'ob_account_current';
export const MIGRATED_KEY = 'ob_account_migrated_v1';
export const DEVICE_IDENTITY_KEY_REF = 'ob_qqbot_device_identity';

// 不按账号隔离的键：设备身份/令牌、当前账号指针、账号表、连接配置、设置与诊断。
export const GLOBAL_STORE_KEYS = Object.freeze([
  'ob_accounts',
  'ob_account_current',
  'ob_account_migrated_v1',
  'ob_account_session',
  'ob_qqbot_device_identity',
  'ob_device_token',
  'ob_ws_config',
  'ob_settings',
  'ob_popup_notice_enabled',
  'ob_store_diag',
  'ob_store_probe',
]);

export function accountStorePrefix(qqUin) {
  const safe = String(qqUin == null ? '' : qqUin).replace(/[^0-9A-Za-z_-]/g, '');
  return 'acct_' + safe + '_';
}

export function scopedStoreKey(key, qqUin) {
  const text = String(key == null ? '' : key);
  if (!text || !qqUin) return text;
  if (text.startsWith('acct_')) return text;
  if (GLOBAL_STORE_KEYS.indexOf(text) >= 0) return text;
  return accountStorePrefix(qqUin) + text;
}

// 旧数据归属标记：没有前缀的历史键只能被**一个**账号认领，
// 否则第二个账号会读到别人的聊天记录。
export const LEGACY_OWNER_KEY = 'ob_legacy_owner';

export function legacyOwner(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return '';
  try { const raw = dbase.read(LEGACY_OWNER_KEY); return raw == null ? '' : String(raw).trim(); } catch (_) { return ''; }
}

// 认领/读取旧数据归属：空着就写自己（首个账号），已有归属时只有本人能读旧键。
export function claimLegacyOwner(dbase, qqUin) {
  const owner = String(qqUin || '').trim();
  if (!dbase || !owner) return false;
  const existing = legacyOwner(dbase);
  if (!existing) {
    try { dbase.write(LEGACY_OWNER_KEY, owner); return true; } catch (_) { return false; }
  }
  return existing === owner;
}

// 把宿主 Dbase 包成「当前账号视角」：read/write/keys 都自动换算。
//
// allowLegacyFallback：宿主不支持 keys()（枚举不到旧键）时用。
// 读不到前缀键就回退读旧键，读到后顺手落一份进本账号命名空间——
// 这样不需要枚举也能把老数据「按需迁移」，而且只有旧数据归属账号能回退（不串号）。
export function createAccountScopedStore(dbase, qqUin, { allowLegacyFallback = false } = {}) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function' || !qqUin) return dbase;
  const prefix = accountStorePrefix(qqUin);
  const store = {
    read(key) {
      const scoped = scopedStoreKey(key, qqUin);
      let value = dbase.read(scoped);
      if (value !== null && value !== undefined) return value;
      if (!allowLegacyFallback || scoped === key) return value;
      if (GLOBAL_STORE_KEYS.indexOf(String(key)) >= 0) return value;
      if (!claimLegacyOwner(dbase, qqUin)) return null;
      const legacy = dbase.read(key);
      if (legacy === null || legacy === undefined) return legacy;
      try { dbase.write(scoped, legacy); } catch (_) { /* 落一份失败也不影响本次读取 */ }
      return legacy;
    },
    write(key, value) { return dbase.write(scopedStoreKey(key, qqUin), value); },
    keys() {
      let all = [];
      try { all = typeof dbase.keys === 'function' ? dbase.keys() : []; } catch (_) { all = []; }
      const list = Array.isArray(all) ? all : [];
      const mine = list.filter((item) => String(item).indexOf(prefix) === 0).map((item) => String(item).slice(prefix.length));
      const global = list.filter((item) => GLOBAL_STORE_KEYS.indexOf(String(item)) >= 0);
      const extra = allowLegacyFallback ? list.filter((item) => GLOBAL_STORE_KEYS.indexOf(String(item)) < 0 && String(item).indexOf('acct_') < 0 && claimLegacyOwner(dbase, qqUin)) : [];
      return mine.concat(global, extra);
    },
  };
  // 标记：重复 initAccountScope 时用来识别「已经包过了」，避免套娃；
  // __bixiaInner 方便切回原始句柄（页面可能重新赋值 $qqDbase）。
  Object.defineProperty(store, '__bixiaAccountScoped', { value: true, enumerable: false });
  Object.defineProperty(store, '__bixiaAccountQq', { value: String(qqUin), enumerable: false });
  Object.defineProperty(store, '__bixiaInner', { value: dbase, enumerable: false });
  return store;
}

// ---- 账号登记表 ----
export function readAccounts(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return [];
  try {
    const raw = dbase.read(ACCOUNTS_KEY);
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(list)) return [];
    return list.filter((item) => item && String(item.qqUin || '').trim()).map((item) => ({ ...item, qqUin: String(item.qqUin) }));
  } catch (_) { return []; }
}

export function writeAccounts(dbase, list) {
  if (!dbase || typeof dbase.write !== 'function') return false;
  try { dbase.write(ACCOUNTS_KEY, Array.isArray(list) ? list : []); return true; } catch (_) { return false; }
}

export function upsertAccount(dbase, patch = {}) {
  const qqUin = String(patch.qqUin || '').trim();
  if (!qqUin) return readAccounts(dbase);
  const list = readAccounts(dbase);
  const index = list.findIndex((item) => item.qqUin === qqUin);
  const merged = { ...(index >= 0 ? list[index] : {}), ...patch, qqUin, lastUsedAt: Number(patch.lastUsedAt) || Date.now() };
  if (index >= 0) list[index] = merged; else list.push(merged);
  writeAccounts(dbase, list);
  return list;
}

export function removeAccount(dbase, qqUin) {
  const target = String(qqUin || '').trim();
  const list = readAccounts(dbase).filter((item) => item.qqUin !== target);
  writeAccounts(dbase, list);
  return list;
}

export function currentAccountQq(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return '';
  try { const raw = dbase.read(CURRENT_ACCOUNT_KEY); return raw == null ? '' : String(raw).trim(); } catch (_) { return ''; }
}

export function setCurrentAccount(dbase, qqUin) {
  if (!dbase || typeof dbase.write !== 'function') return false;
  try { dbase.write(CURRENT_ACCOUNT_KEY, String(qqUin || '').trim()); return true; } catch (_) { return false; }
}

// 选当前账号：优先显式 current，其次最近使用，最后账号表第一个。
export function pickActiveAccount(dbase, preferred = '') {
  const list = readAccounts(dbase);
  if (!list.length) return null;
  const wanted = String(preferred || '').trim() || currentAccountQq(dbase);
  if (wanted) {
    const hit = list.find((item) => item.qqUin === wanted);
    if (hit) return hit;
  }
  return list.slice().sort((left, right) => Number(right.lastUsedAt || 0) - Number(left.lastUsedAt || 0))[0];
}

// 一次性迁移：把无前缀的旧键搬进第一个账号的命名空间。
export function migrateLegacyStoreToAccount(dbase, qqUin) {
  if (!dbase || !qqUin || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return { migrated: 0, skipped: true };
  if (typeof dbase.keys !== 'function') return { migrated: 0, skipped: true, reason: 'keys_unavailable' };
  let already = null;
  try { already = dbase.read(MIGRATED_KEY); } catch (_) { /* 读不到就继续尝试迁移 */ }
  if (already) return { migrated: 0, skipped: true, reason: 'already_migrated' };
  let keys = [];
  try { keys = dbase.keys(); } catch (_) { keys = []; }
  if (!Array.isArray(keys)) return { migrated: 0, skipped: true, reason: 'keys_unavailable' };
  let migrated = 0;
  for (const raw of keys) {
    const key = String(raw == null ? '' : raw);
    if (!key || key.startsWith('acct_')) continue;
    if (GLOBAL_STORE_KEYS.indexOf(key) >= 0) continue;
    const target = scopedStoreKey(key, qqUin);
    if (target === key) continue;
    let existing = null;
    try { existing = dbase.read(target); } catch (_) { existing = null; }
    if (existing !== null && existing !== undefined) continue;
    try {
      const value = dbase.read(key);
      if (value === null || value === undefined) continue;
      dbase.write(target, value);
      migrated += 1;
    } catch (_) { /* 单个键搬迁失败不影响其它键 */ }
  }
  try { dbase.write(MIGRATED_KEY, { at: Date.now(), qqUin: String(qqUin), migrated }); } catch (_) {}
  return { migrated, skipped: false };
}

// 切换账号前的内存态清理清单：这些字段里全是「上一个账号的会话内容」，
// 不清就会在新账号页面上看到旧账号的消息。
export const ACCOUNT_SCOPED_STATE_KEYS = Object.freeze([
  'messages', 'messageStore', 'chatList', 'groupList', 'friendList', 'currentChat',
  'groupMembers', 'addRequests', 'pendingImages', 'forwardPreviewItems', 'memeList',
  'hiddenChats', 'unreadProgress', 'unreadTotal', 'unreadLoaded', 'syncGapWarning',
]);
