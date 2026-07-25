const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const currentUiRoot = path.join(repoRoot, 'ui');
const upstreamUiRoot = process.env.LOLIAPP_UPSTREAM_UI
  ? path.resolve(process.env.LOLIAPP_UPSTREAM_UI)
  : path.resolve(repoRoot, '..', 'LoliAPP', 'ui');
const comparedRoots = ['asset', 'res', 'src'];

const allowedDifferences = new Map([
  ['src/app.js', 'changed'],
  ['src/app.json', 'changed'],
  ['src/base-page.js', 'changed'],
  ['src/pages/index/desktop.vue', 'changed'],
  ['src/pages/apps/bilis.vue', 'changed'],
  ['src/pages/apps/assis.vue', 'changed'],
  ['src/pages/apps/README_xiaoya.md', 'added'],
  ['src/pages/tools/settings.vue', 'changed'],
  ['src/pages/tools/files.vue', 'changed'],
  ['src/pages/tools/settings_legacy.vue', 'added'],
  ['src/pages/tools/files_legacy.vue', 'added'],
  ['src/pages/tools/audio.vue', 'added'],
  ['src/pages/tools/image.vue', 'added'],
  ['src/pages/tools/shell.vue', 'missing'],
  ['src/res/desktop/shell1.png', 'missing'],
  ['src/res/mediaFormats.js', 'added'],
  ['src/res/playbackSettings.js', 'added'],
  ['src/res/reduced-motion.js', 'added'],
  ['src/res/device-identity.js', 'added'],
  ['src/res/xiaoya-crypto.js', 'added'],
  ['src/res/xiaoya-persona.js', 'added'],
  ['src/res/xiaoya.js', 'added'],
  ['src/res/other.js', 'changed'],
  ['src/utils/api-config.js', 'added'],
]);

function normalize(relativePath) {
  return relativePath.split(path.sep).join('/');
}

function isIgnored(relativePath) {
  return relativePath.split('/').includes('__pycache__') ||
    /\.py[co]$/.test(relativePath);
}

function collect(root) {
  const result = new Map();
  function visit(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile()) {
        const relativePath = normalize(path.relative(root, fullPath));
        if (!isIgnored(relativePath)) result.set(relativePath, fullPath);
      }
    }
  }
  for (const child of comparedRoots) visit(path.join(root, child));
  return result;
}

function digest(filePath) {
  const source = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(source, 'utf8').digest('hex');
}

if (!fs.existsSync(upstreamUiRoot)) {
  console.error(`Upstream UI baseline does not exist: ${upstreamUiRoot}`);
  console.error('Clone LoliAPP beside this worktree or set LOLIAPP_UPSTREAM_UI.');
  process.exit(1);
}

const currentFiles = collect(currentUiRoot);
const upstreamFiles = collect(upstreamUiRoot);
const allPaths = new Set([...currentFiles.keys(), ...upstreamFiles.keys()]);
const unexpected = [];
const approved = [];
const seenApproved = new Set();
let identical = 0;

for (const relativePath of [...allPaths].sort()) {
  const currentPath = currentFiles.get(relativePath);
  const upstreamPath = upstreamFiles.get(relativePath);
  let state;
  if (!currentPath) {
    state = 'missing';
  } else if (!upstreamPath) {
    state = 'added';
  } else if (digest(currentPath) !== digest(upstreamPath)) {
    state = 'changed';
  } else {
    identical += 1;
    continue;
  }

  const detail = `${state}: ${relativePath}`;
  if (allowedDifferences.get(relativePath) === state) {
    approved.push(detail);
    seenApproved.add(relativePath);
  } else {
    unexpected.push(detail);
  }
}

for (const [relativePath, expectedState] of allowedDifferences) {
  if (!seenApproved.has(relativePath)) {
    unexpected.push(`expected ${expectedState}: ${relativePath}`);
  }
}

if (unexpected.length) {
  console.error('Upstream UI integrity check failed with unexpected differences:');
  for (const detail of unexpected) console.error(`- ${detail}`);
  process.exit(1);
}

console.log(
  `Upstream UI integrity check passed: ${identical} identical files, ` +
  `${approved.length} approved differences.`
);
for (const detail of approved) console.log(`- ${detail}`);
