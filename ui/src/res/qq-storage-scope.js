// Independent account/instance chat namespace. Settings and device credentials are NOT scoped.
const CHAT_KEYS = new Set([
  'ob_msg_cursor', 'ob_chat_list', 'ob_hidden_chats', 'ob_bg_friends', 'ob_bg_groups',
  'ob_add_requests', 'ob_bg_state', 'qqbot_bg_state', 'ob_media_index', 'ob_media_cache',
  'ob_media_junk_last', 'qqbot_payload', 'qqbot_connection', 'ob_sync_diag',
]);
export function isQqChatStorageKey(key) {
  return typeof key === 'string' && (CHAT_KEYS.has(key)
    || /^ob_msg_(private|group)_[^\s]+$/.test(key)
    || /^ob_msgarc_(?:meta_)?(?:private|group)_[^\s]+$/.test(key)
    || /^ob_read_(private|group)_[^\s]+$/.test(key)
    || /^ob_group_members_[^\s]+$/.test(key));
}
function fail(code) { const e = new Error(code); e.code = code; throw e; }
function id(value) { if (typeof value !== 'string' || !value.trim() || /[\x00-\x1f]/.test(value)) fail('INVALID_SCOPE'); return value; }
export function makeQqScopeId({ accountId, qqUin, instanceId } = {}) {
  return [accountId, qqUin, instanceId].map(v => encodeURIComponent(id(v))).join(':');
}
// 32 位 FNV-1a。两个不同种子的 lane 拼成 16 位十六进制摘要，够短又足够区分 scope。
function fnv1a32(input, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
// 2026-10-01 真机事故：笔上存储把「一个逻辑键 = 一个文件名」，文件系统拒绝超过 255 字节的名字。
// 旧实现把 scope 逐字符展开成 6 位十六进制（真实 scope 元组约 282 字符），生成的文件名超过 300
// 字节，所有 scoped 聊天/清理记录写入在真机上静默失败。这里改成固定 16 字符摘要，保住隔离性。
export function encodeQqPhysicalId(value) {
  const s = String(value);
  const a = fnv1a32(s, 0x811c9dc5);
  const b = fnv1a32(s + '#' + a.toString(16), 0x01000193);
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
export const QQ_SCOPE_KEY_PREFIX = 'qq_scope_';
// 255 字节是文件系统上限；留足余量，超限宁可报错也不静默丢数据。
export const MAX_QQ_PHYSICAL_KEY = 180;
export function scopeStorageKey(scopeId, key) {
  id(scopeId);
  if (typeof key !== 'string' || !key) fail('INVALID_KEY');
  if (!isQqChatStorageKey(key)) return key;
  const physical = QQ_SCOPE_KEY_PREFIX + encodeQqPhysicalId(scopeId) + '_' + key;
  if (physical.length > MAX_QQ_PHYSICAL_KEY) fail('SCOPE_KEY_TOO_LONG');
  return physical;
}
function ownsLegacy(owner, scopeId, key) {
  return owner && owner.confirmed === true && owner.scopeId === scopeId
    && Array.isArray(owner.keys) && owner.keys.indexOf(key) >= 0 && isQqChatStorageKey(key);
}
/** read(key, success?, failure?), write(key,value,success?,failure?) retain host return semantics.
 * hydrate(keys) maps physical keys and resolves THIS wrapper, never the underlying handle.
 * legacyOwner={scopeId,confirmed:true,keys:[logicalKey]} permits only an audited old owner.
 * invalidate() fences all future writes/callbacks. Caller must stop producers then drain flush
 * BEFORE purge; already-issued native IO cannot be cancelled by a JS wrapper.
 */
export function createScopedQqStore(dbase, { scopeId, legacyOwner } = {}) {
  id(scopeId); if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') fail('INVALID_STORE');
  let active = true;
  const callbacks = args => args.map(v => typeof v === 'function' ? (...a) => { if (active) return v(...a); } : v);
  const fence = value => value && typeof value.then === 'function'
    ? value.then(v => { if (!active) fail('SCOPE_INACTIVE'); return v; }) : value;
  const store = {
    scopeId,
    isActive: () => active,
    invalidate: () => { active = false; },
    read(key, ...args) {
      if (!active) return undefined;
      const mapped = scopeStorageKey(scopeId, key);
      // Legacy fallback is deliberately synchronous only; async hydration maps an explicit list.
      const value = dbase.read.call(dbase, mapped, ...callbacks(args));
      if (!args.length && (value === null || value === undefined || value === '') && ownsLegacy(legacyOwner, scopeId, key)) {
        return fence(dbase.read.call(dbase, key));
      }
      return fence(value);
    },
    write(key, value, ...args) {
      if (!active) return false;
      return fence(dbase.write.call(dbase, scopeStorageKey(scopeId, key), value, ...callbacks(args)));
    },
    async hydrate(keys) {
      if (!active) fail('SCOPE_INACTIVE');
      const mapped = keys.map(key => scopeStorageKey(scopeId, key));
      // Only audited old-owner keys may be hydrated alongside the old namespace.
      for (const key of keys) if (ownsLegacy(legacyOwner, scopeId, key)) mapped.push(key);
      if (typeof dbase.hydrate === 'function') await dbase.hydrate.call(dbase, mapped);
      if (!active) fail('SCOPE_INACTIVE');
      return store;
    },
    async flush() { if (typeof dbase.flush === 'function') await dbase.flush.call(dbase); return store; },
  };
  return store;
}
// Strict cleanup bridge contract: sync result, Promise, or (args...,success,failure).
// Undefined return waits for callback (bounded timeout), NOT an acknowledgement.
function invoke(target, method, args) {
  if (!target || typeof target[method] !== 'function') return Promise.reject(new Error('CLEANUP_CAPABILITY_MISSING'));
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => finish(true, new Error('CLEANUP_IO_TIMEOUT')), 10000);
    function finish(error, value) { if (done) return; done = true; clearTimeout(timer); error ? reject(value) : resolve(value); }
    try {
      const value = target[method].call(target, ...args, v => finish(false, v), () => finish(true, new Error('CLEANUP_IO_FAILED')));
      if (value && typeof value.then === 'function') value.then(v => finish(false, v), () => finish(true, new Error('CLEANUP_IO_FAILED')));
      else if (value !== undefined || target[method].length <= args.length) finish(false, value);
    } catch (_) { finish(true, new Error('CLEANUP_IO_FAILED')); }
  });
}
const MEDIA_ROOT = '/userdisk/loli/qqbot-media';
function absolutePath(value) {
  if (typeof value !== 'string' || /[\x00-\x1f]/.test(value)) fail('CLEANUP_INVALID_PATH');
  const p = value.replace(/\\/g, '/');
  if (!/^(?:\/[\w]|[A-Za-z]:\/)/.test(p) || p.includes('//') || p.split('/').some(x => x === '..' || x === '.')) fail('CLEANUP_INVALID_PATH');
  return p.replace(/\/$/, '');
}
function samePath(a,b) { return /^[A-Za-z]:/.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b; }
function inside(root,p) { const a=/^[A-Za-z]:/.test(root)?root.toLowerCase():root; const b=/^[A-Za-z]:/.test(root)?p.toLowerCase():p; return b.indexOf(a + '/') === 0; }
async function validateFile(file, root, fileOps) {
  const p = absolutePath(file.path);
  if (!inside(root,p)) fail('CLEANUP_PATH_OUTSIDE_ROOT');
  const exists = await invoke(fileOps, 'exists', [file.path]);
  if (typeof exists !== 'boolean') fail('CLEANUP_INVALID_EXISTS_RESULT');
  if (!exists) {
    // Validate the nearest existing ancestor too: missing leaf under a symlink is unsafe.
    let parent = p.slice(0,p.lastIndexOf('/'));
    while (!samePath(parent,root) && !await invoke(fileOps,'exists',[parent])) parent=parent.slice(0,parent.lastIndexOf('/'));
    if (!samePath(absolutePath(await invoke(fileOps,'realpath',[parent])),parent)) fail('CLEANUP_LINK_PATH');
    return false;
  }
  if (!samePath(absolutePath(await invoke(fileOps, 'realpath', [file.path])), p)) fail('CLEANUP_LINK_PATH');
  const stat = await invoke(fileOps, 'lstat', [file.path]);
  if (!stat || typeof stat.isFile !== 'function' || !stat.isFile()
    || typeof stat.isSymbolicLink !== 'function' || stat.isSymbolicLink() || stat.nlink !== 1) fail('CLEANUP_NOT_EXCLUSIVE_FILE');
  return true;
}
/** Only a trusted, complete inventory can acknowledge cleanup:
 * {scopeId,confirmed:true,complete:true,keys:[{key,scopeId,legacy?:true}],
 *  legacyOwner?:{scopeId,confirmed:true,keys:[]},files:[{path,scopeId,exclusive:true,owners?:[scopeId]}]}
 * keys are LOGICAL; no raw/prefixed keys or enumeration guesses.
 * dbase.remove + readFresh must delete/re-read durable data in ALL replicas (never cached reads).
 * fileOps: exists,remove,realpath,lstat; trustedRoot optional, injected by native trusted code,
 * never from a manifest/server/user path. lstat has isFile/isSymbolicLink/nlink (reject hardlinks).
 * Native remove must enforce no-follow/root constraints atomically to close TOCTOU races.
 * Caller locks inventory and stops old producers; partial failure rejects, retry is idempotent.
 * No clearLocalQqSession, no shell commands, no medium-level secure-erasure guarantee.
 */
export async function purgeQqScope({ dbase, scopeId, manifest, fileOps } = {}) {
  id(scopeId);
  if (!manifest || manifest.scopeId !== scopeId || manifest.confirmed !== true || manifest.complete !== true
    || !Array.isArray(manifest.keys) || !Array.isArray(manifest.files)) fail('CLEANUP_UNCONFIRMED_MANIFEST');
  const keys = manifest.keys.map(entry => {
    if (!entry || entry.scopeId !== scopeId || !isQqChatStorageKey(entry.key)) fail('CLEANUP_KEY_OWNERSHIP');
    if (entry.legacy !== undefined && entry.legacy !== false && entry.legacy !== true) fail('CLEANUP_KEY_OWNERSHIP');
    if (entry.legacy && !ownsLegacy(manifest.legacyOwner,scopeId,entry.key)) fail('CLEANUP_LEGACY_UNOWNED');
    return entry.legacy ? entry.key : scopeStorageKey(scopeId,entry.key);
  });
  if (keys.length && (!dbase || typeof dbase.remove !== 'function' || typeof dbase.readFresh !== 'function')) fail('CLEANUP_CAPABILITY_MISSING');
  let root;
  if (manifest.files.length) {
    root = absolutePath(fileOps && fileOps.trustedRoot || MEDIA_ROOT);
    if (root === '/' || /^[A-Za-z]:$/.test(root)) fail('CLEANUP_INVALID_ROOT');
    if (!samePath(absolutePath(await invoke(fileOps,'realpath',[root])),root)) fail('CLEANUP_LINK_ROOT');
  }
  // Preflight the ENTIRE manifest before any destructive operation.
  for (const file of manifest.files) {
    if (!file || file.scopeId !== scopeId || file.exclusive !== true
      || (file.owners !== undefined && (!Array.isArray(file.owners) || file.owners.length !== 1 || file.owners[0] !== scopeId))) fail('CLEANUP_FILE_OWNERSHIP');
    await validateFile(file,root,fileOps);
  }
  if (dbase && typeof dbase.flush === 'function') {
    if (await invoke(dbase,'flush',[]) === false) fail('CLEANUP_FLUSH_FAILED');
  }
  for (const key of new Set(keys)) {
    // A missing key is idempotent only after a fresh native read confirms absence.
    const before = await invoke(dbase,'readFresh',[key]);
    if (before !== null && before !== undefined && before !== '') {
      if (await invoke(dbase,'remove',[key]) === false) fail('CLEANUP_DELETE_FAILED');
    }
    if (dbase && typeof dbase.flush === 'function' && await invoke(dbase,'flush',[]) === false) fail('CLEANUP_FLUSH_FAILED');
    const after = await invoke(dbase,'readFresh',[key]);
    if (after !== null && after !== undefined && after !== '') fail('CLEANUP_KEY_REMAINS');
  }
  for (const file of manifest.files) {
    if (await validateFile(file,root,fileOps)) {
      if (await invoke(fileOps,'remove',[file.path]) === false) fail('CLEANUP_DELETE_FAILED');
    }
    if (await invoke(fileOps,'exists',[file.path]) !== false) fail('CLEANUP_FILE_REMAINS');
  }
  return { cleaned:true, scopeId, keys: new Set(keys).size, files:manifest.files.length };
}

