// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const META = '__bixiaStateJournal';
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const fail = code => Object.assign(new Error(code), { code });
const hash = body => crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

export function diskSignature(file) {
  return [file, file + '.wal'].map(name => {
    try { const s = fs.statSync(name, { bigint: true }); return `${s.ino}:${s.size}:${s.mtimeNs}`; }
    catch (error) { if (error.code === 'ENOENT') return '-'; throw error; }
  }).join('|');
}

function apply(state, operation) {
  const keys = operation.path;
  if (!Array.isArray(keys) || keys.length > 128 || keys.some(k => typeof k !== 'string')
    || !['set', 'delete'].includes(operation.type) || keys[0] === META) throw fail('STATE_JOURNAL_INVALID_OPERATION');
  if (!keys.length) {
    if (operation.type !== 'set' || !operation.value || typeof operation.value !== 'object' || Array.isArray(operation.value)) throw fail('STATE_JOURNAL_INVALID_ROOT');
    return operation.value;
  }
  let parent = state;
  for (const key of keys.slice(0, -1)) {
    if (!parent || typeof parent !== 'object' || !own(parent, key)) throw fail('STATE_JOURNAL_MISSING_PARENT');
    parent = parent[key];
  }
  if (!parent || typeof parent !== 'object') throw fail('STATE_JOURNAL_INVALID_PARENT');
  const key = keys[keys.length - 1];
  if (operation.type === 'delete') delete parent[key];
  else if (Array.isArray(parent) && key === 'length') parent.length = operation.value;
  else Object.defineProperty(parent, key, { value: operation.value, writable: true, enumerable: true, configurable: true });
  return state;
}

// Read-only: never migrates files, repairs tails, takes ownership or writes secrets to logs.
export function readJournalState(file, attempt = 0) {
  const before = diskSignature(file);
  let state = JSON.parse(fs.readFileSync(file, 'utf8'));
  const metadata = state[META];
  if (metadata !== undefined && (metadata?.version !== 1 || !Number.isSafeInteger(metadata.sequence) || metadata.sequence < 0)) throw fail('STATE_JOURNAL_INVALID_METADATA');
  let sequence = metadata?.sequence || 0;
  const snapshotSequence = sequence;
  delete state[META];
  let bytes = Buffer.alloc(0);
  try {
    if (fs.statSync(file + '.wal').size > 256 * 1024 * 1024) throw fail('STATE_JOURNAL_TOO_LARGE');
    bytes = fs.readFileSync(file + '.wal');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const validBytes = bytes.lastIndexOf(10) + 1;
  const lines = bytes.subarray(0, validBytes).toString('utf8').split('\n');
  for (const line of lines) {
    if (!line) continue;
    let record;
    try { record = JSON.parse(line); } catch { throw fail('STATE_JOURNAL_CORRUPT'); }
    const { checksum, ...body } = record;
    if (body.version !== 1 || !Number.isSafeInteger(body.sequence) || body.sequence < 1 || !Array.isArray(body.operations)
      || checksum !== hash(body)) throw fail('STATE_JOURNAL_CORRUPT');
    if (body.sequence <= snapshotSequence) continue;
    if (body.sequence !== sequence + 1) throw fail('STATE_JOURNAL_SEQUENCE_GAP');
    for (const operation of body.operations) state = apply(state, operation);
    sequence = body.sequence;
  }
  const signature = diskSignature(file);
  if (signature !== before) {
    if (attempt >= 3) throw fail('STATE_CONCURRENT_WRITER');
    return readJournalState(file, attempt + 1);
  }
  return { state, sequence, validBytes, journalBytes: bytes.length, signature };
}

function syncDirectory(dir) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function withLock(file, fn) {
  const lock = file + '.write-lock';
  const owner = JSON.stringify({ pid: process.pid, nonce: crypto.randomUUID() });
  let fd;
  try { fd = fs.openSync(lock, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    // Serialize stale-lock recovery separately. Never reclaim this guard: an
    // interrupted recovery fails closed and requires an offline operator check.
    const reclaim = lock + '.reclaim';
    let guard;
    try { guard = fs.openSync(reclaim, 'wx', 0o600); }
    catch { throw fail('STATE_CONCURRENT_WRITER'); }
    try {
      let previous;
      try { previous = fs.readFileSync(lock, 'utf8'); }
      catch (readError) {
        if (readError.code !== 'ENOENT') throw readError;
      }
      if (previous !== undefined) {
        let pid;
        try { pid = JSON.parse(previous).pid; } catch { throw fail('STATE_WRITER_LOCK_INVALID'); }
        if (!Number.isInteger(pid) || pid <= 0) throw fail('STATE_WRITER_LOCK_INVALID');
        try { process.kill(pid, 0); throw fail('STATE_CONCURRENT_WRITER'); }
        catch (check) { if (check.code !== 'ESRCH') throw check; }
        fs.unlinkSync(lock);
      }
      fd = fs.openSync(lock, 'wx', 0o600);
    } finally { fs.closeSync(guard); fs.unlinkSync(reclaim); }
  }
  try { fs.writeFileSync(fd, owner); return fn(); }
  finally {
    fs.closeSync(fd);
    try {
      if (fs.readFileSync(lock, 'utf8') === owner) fs.unlinkSync(lock);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export class StateJournal {
  constructor(file, loaded = null) {
    this.file = file;
    this.sequence = loaded?.sequence || 0;
    this.validBytes = loaded?.validBytes || 0;
    this.signature = loaded?.signature ?? diskSignature(file);
  }

  write(fn) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    return withLock(this.file, () => {
      if (diskSignature(this.file) !== this.signature) throw fail('STATE_CONCURRENT_WRITER');
      try { return fn(); }
      finally { this.signature = diskSignature(this.file); }
    });
  }

  append(operations) {
    return this.write(() => {
      const body = { version: 1, sequence: this.sequence + 1, operations };
      const bytes = Buffer.from(JSON.stringify({ ...body, checksum: hash(body) }) + '\n');
      const file = this.file + '.wal';
      const existed = fs.existsSync(file);
      const fd = fs.openSync(file, existed ? 'r+' : 'w+', 0o600);
      try {
        // Discard only the final uncommitted fragment discovered during recovery.
        fs.ftruncateSync(fd, this.validBytes);
        let written = 0;
        while (written < bytes.length) {
          const count = fs.writeSync(fd, bytes, written, bytes.length - written, this.validBytes + written);
          if (!count) throw fail('STATE_JOURNAL_SHORT_WRITE');
          written += count;
        }
        fs.fsyncSync(fd);
        if (!existed) syncDirectory(path.dirname(file));
      } catch (error) {
        try { fs.ftruncateSync(fd, this.validBytes); fs.fsyncSync(fd); }
        catch { this.poisoned = true; }
        throw error;
      } finally { fs.closeSync(fd); }
      this.sequence = body.sequence;
      this.validBytes += bytes.length;
    });
  }

  checkpoint(state, { legacy = false } = {}) {
    return this.write(() => {
      const temp = `${this.file}.${process.pid}.tmp`;
      const value = legacy ? state : { ...state, [META]: { version: 1, sequence: this.sequence } };
      const fd = fs.openSync(temp, 'w', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify(value) + '\n', 'utf8'); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      try {
        fs.renameSync(temp, this.file);
        syncDirectory(path.dirname(this.file));
        const wal = fs.openSync(this.file + '.wal', 'w', 0o600);
        this.validBytes = 0;
        try { fs.fsyncSync(wal); } finally { fs.closeSync(wal); }
        syncDirectory(path.dirname(this.file));
        this.validBytes = 0;
        if (legacy) this.sequence = 0;
      } finally { fs.rmSync(temp, { force: true }); }
    });
  }
}
