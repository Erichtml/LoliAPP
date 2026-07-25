const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const uiSourceRoot = path.join(repoRoot, 'ui', 'src');
const errors = [];

function relative(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join('/');
}

function read(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function assert(condition, message) {
  if (!condition) errors.push(message);
}

function walkTextFiles(root) {
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) files.push(...walkTextFiles(fullPath));
    else if (entry.isFile() && /\.(?:js|json|vue)$/.test(entry.name)) files.push(fullPath);
  }
  return files;
}

const removedFiles = [
  'ui/src/pages/tools/shell.vue',
  'ui/src/pages/tools/terminal.vue',
  'ui/src/res/desktop/shell1.png',
  'ui/src/utils/secureCredential.js',
  'ui/src/utils/tweetnacl-quickjs.js',
  'tools/check_legacy_terminal.js',
  'tools/check_terminal_ai_security.js',
  'tools/check_terminal_input.js',
  'tools/provision_terminal_ai_key.js',
];

for (const file of removedFiles) {
  assert(!fs.existsSync(path.join(repoRoot, file)), `${file} must be removed.`);
}

const appConfigPath = path.join(uiSourceRoot, 'app.json');
const appConfig = JSON.parse(read(appConfigPath));
assert(!Object.prototype.hasOwnProperty.call(appConfig.pages, 'tools_shell'), 'app.json must not register tools_shell.');
assert(!Object.prototype.hasOwnProperty.call(appConfig.pages, 'tools_terminal'), 'app.json must not register tools_terminal.');

const integrationFiles = [
  'ui/src/app.json',
  'ui/src/pages/index/desktop.vue',
  'ui/src/pages/tools/settings.vue',
  'ui/src/pages/tools/files_legacy.vue',
  'jsapi/src/PageContext.cpp',
  'ui/package.json',
];
const forbiddenIntegrationPatterns = [
  ['tools_shell', 'tools_shell route'],
  ['tools_terminal', 'tools_terminal route'],
  ['shell1.png', 'terminal desktop icon'],
  ['enableShell', 'terminal setting'],
  ['openTerminal', 'file-manager terminal action'],
  ['terminal-btn', 'file-manager terminal button style'],
  ['开启桌面终端', 'terminal setting label'],
];

for (const file of integrationFiles) {
  const source = read(path.join(repoRoot, file));
  for (const [needle, label] of forbiddenIntegrationPatterns) {
    assert(!source.includes(needle), `${relative(path.join(repoRoot, file))} still contains ${label}: ${needle}`);
  }
}

const forbiddenSourcePatterns = [
  ['https://forcode.shop', 'terminal-only AI endpoint'],
  ['terminal_claw_credential', 'terminal AI credential key'],
  ['secureCredential', 'terminal credential utility'],
  ['tweetnacl-quickjs', 'terminal credential crypto bundle'],
];
for (const filePath of walkTextFiles(uiSourceRoot)) {
  const source = read(filePath);
  for (const [needle, label] of forbiddenSourcePatterns) {
    assert(!source.includes(needle), `${relative(filePath)} still contains ${label}: ${needle}`);
  }
}

const packageConfig = JSON.parse(read(path.join(repoRoot, 'ui', 'package.json')));
for (const script of ['check:legacy-terminal', 'check:terminal-input', 'check:terminal-ai-security']) {
  assert(!Object.prototype.hasOwnProperty.call(packageConfig.scripts, script), `ui/package.json still defines ${script}.`);
}
assert(
  packageConfig.scripts['check:terminal-removed'] === 'node ../tools/check_terminal_removed.js',
  'ui/package.json must run the terminal-removal guard.'
);

const bridgeSource = read(path.join(repoRoot, 'jsapi', 'src', 'bridge.cpp'));
assert(bridgeSource.includes('#include "Shell/Shell.h"'), 'The shared native Shell bridge include must remain.');
assert(
  bridgeSource.includes('env->setModuleExport("Shell", ShellBridge::CreateClass(env.get()))'),
  'The shared native Shell bridge export must remain.'
);
const filesSource = read(path.join(uiSourceRoot, 'pages', 'tools', 'files_legacy.vue'));
assert(
  /Bridge\.Shell\s*\|\|\s*\(Bridge\.default\s*&&\s*Bridge\.default\.Shell\)/.test(filesSource),
  'The file manager must retain its shared Shell bridge dependency.'
);
const apiConfigPath = path.join(uiSourceRoot, 'utils', 'api-config.js');
assert(fs.existsSync(apiConfigPath), 'The shared API route configuration must remain.');
const legacySettingsSource = read(path.join(uiSourceRoot, 'pages', 'tools', 'settings_legacy.vue'));
assert(
  legacySettingsSource.includes("from '../../utils/api-config.js'"),
  'Legacy settings must retain its shared API route configuration import.'
);

if (errors.length) {
  console.error('Terminal removal check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Terminal removal check passed: terminal pages, routes, icon, settings, AI code, and tools are absent; shared Shell and API configuration remain.');
