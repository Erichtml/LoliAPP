const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const appFile = path.join(repoRoot, 'ui', 'src', 'app.json');
const target = String(process.env.LOLIAPP_NATIVE_TARGET || '').trim().toLowerCase();
const [command, ...args] = process.argv.slice(2);

if (!command) {
  process.stderr.write('Usage: node tools/with_target_app_config.js <command> [args...]\n');
  process.exit(2);
}

const original = fs.readFileSync(appFile);
let status = 1;
try {
  const app = JSON.parse(original.toString('utf8'));
  if (!app.window || typeof app.window !== 'object') app.window = {};
  // Y07 is a native portrait product.  Its video decoder/scan-out rotation is
  // exposed separately by Shell.videoRotation and must not rotate Falcon UI.
  app.window.screenOrientation = target === 'y07' ? 'portrait' : 'landscape';
  fs.writeFileSync(appFile, JSON.stringify(app, null, 2) + '\n', 'utf8');
  const child = spawnSync(command, args, {
    cwd: process.cwd(),
    env: process.env,
    shell: process.platform === 'win32',
    stdio: 'inherit'
  });
  if (child.error) process.stderr.write(`${child.error.message}\n`);
  status = child.status === null ? 1 : child.status;
} finally {
  fs.writeFileSync(appFile, original);
}
process.exit(status);
