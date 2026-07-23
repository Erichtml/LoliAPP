const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');

function runGit(args, options = {}) {
  const result = spawnSync('git', args, {
    cwd: repoRoot,
    encoding: options.binary ? null : 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const stderr = result.stderr ? String(result.stderr) : '';
    throw new Error(`git ${args.join(' ')} failed: ${stderr.trim()}`);
  }
  return result.stdout;
}

function backupRoot() {
  if (process.env.LOLIAPP_BACKUP_ROOT) {
    return path.resolve(process.env.LOLIAPP_BACKUP_ROOT);
  }
  if (process.platform === 'win32') return 'D:\\LoliAPP-Code-Backups';
  if (fs.existsSync('/mnt/d')) return '/mnt/d/LoliAPP-Code-Backups';
  throw new Error('D drive is unavailable; set LOLIAPP_BACKUP_ROOT explicitly');
}

function timestamp(now = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function safeName(value, fallback) {
  const normalized = String(value || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '_');
  return normalized || fallback;
}

function sha256(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function ensureInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Unsafe backup path: ${child}`);
  }
}

function copyWorkspaceFile(relativePath, destinationRoot) {
  const source = path.resolve(repoRoot, relativePath);
  const destination = path.resolve(destinationRoot, relativePath);
  ensureInside(repoRoot, source);
  ensureInside(destinationRoot, destination);

  if (!fs.existsSync(source)) {
    return { path: relativePath, missing: true };
  }

  const stat = fs.lstatSync(source);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (stat.isSymbolicLink()) {
    const linkTarget = fs.readlinkSync(source);
    fs.symlinkSync(linkTarget, destination);
    return { path: relativePath, type: 'symlink', target: linkTarget };
  }
  if (!stat.isFile()) return null;

  fs.copyFileSync(source, destination);
  fs.chmodSync(destination, stat.mode);
  return {
    path: relativePath,
    type: 'file',
    size: stat.size,
    sha256: sha256(destination),
  };
}

function writeMetadata(metadataRoot, name, value) {
  const target = path.join(metadataRoot, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, value);
}

function main() {
  const root = backupRoot();
  fs.mkdirSync(root, { recursive: true });

  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'ui', 'package.json'), 'utf8'));
  const branch = String(runGit(['branch', '--show-current'])).trim() || 'detached';
  const head = String(runGit(['rev-parse', 'HEAD'])).trim();
  const snapshotName = `${timestamp()}-v${safeName(pkg.version, 'unknown')}-${safeName(branch, 'branch')}`;
  const finalDir = path.join(root, snapshotName);
  const tempDir = path.join(root, `.${snapshotName}.tmp-${process.pid}`);
  ensureInside(root, finalDir);
  ensureInside(root, tempDir);
  if (fs.existsSync(finalDir)) throw new Error(`Backup already exists: ${finalDir}`);
  if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });

  try {
    fs.mkdirSync(tempDir, { recursive: true });
    const rawFiles = runGit(['ls-files', '-co', '--exclude-standard', '-z'], { binary: true });
    const files = rawFiles.toString('utf8').split('\0').filter(Boolean);
    const entries = [];
    for (const relativePath of files) {
      const entry = copyWorkspaceFile(relativePath, tempDir);
      if (entry) entries.push(entry);
    }

    const metadataRoot = path.join(tempDir, '_backup');
    const status = runGit(['status', '--short', '--branch']);
    const remote = runGit(['remote', '-v']);
    const diff = runGit(['diff', '--binary', 'HEAD'], { binary: true });
    writeMetadata(metadataRoot, 'git-status.txt', status);
    writeMetadata(metadataRoot, 'git-head.txt', `${head}\n`);
    writeMetadata(metadataRoot, 'git-remote.txt', remote);
    writeMetadata(metadataRoot, 'working-tree.patch', diff);

    const manifest = {
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      repository: repoRoot,
      branch,
      head,
      version: pkg.version,
      files: entries,
    };
    writeMetadata(metadataRoot, 'manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);

    for (const entry of entries) {
      if (entry.type !== 'file') continue;
      const copied = path.join(tempDir, entry.path);
      if (sha256(copied) !== entry.sha256) {
        throw new Error(`Backup verification failed: ${entry.path}`);
      }
    }

    fs.renameSync(tempDir, finalDir);
    process.stdout.write(`Major update backup created: ${finalDir}\n`);
    process.stdout.write(`Verified files: ${entries.filter(entry => entry.type === 'file').length}\n`);
  } catch (error) {
    if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`Major update backup failed: ${error && error.message ? error.message : error}\n`);
  process.exit(1);
}
