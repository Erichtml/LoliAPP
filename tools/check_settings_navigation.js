const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const settingsPath = path.join(repoRoot, 'ui', 'src', 'pages', 'tools', 'settings.vue');
const legacyPath = path.join(repoRoot, 'ui', 'src', 'pages', 'tools', 'settings_legacy.vue');
const settingsSource = fs.readFileSync(settingsPath, 'utf8');
const legacySource = fs.readFileSync(legacyPath, 'utf8');
const errors = [];

function assert(condition, message) {
  if (!condition) errors.push(message);
}

assert(
  !/navTo\(\s*['"]tools_settings_legacy['"]/.test(settingsSource),
  'settings.vue must keep power/task navigation inside the full settings page.'
);
assert(
  /\{\s*id:\s*10,\s*label:\s*['"]电源管理['"]/.test(settingsSource),
  'settings.vue must expose the power-management item in its full navigation.'
);
assert(
  /\{\s*id:\s*11,\s*label:\s*['"]任务管理器['"]/.test(settingsSource),
  'settings.vue must expose the task-manager item in its full navigation.'
);
assert(
  /<settings-legacy\b[^>]*embedded/.test(settingsSource),
  'settings.vue must render the preserved management panel as an embedded child.'
);
assert(
  /props\s*:\s*\{[\s\S]*?embedded[\s\S]*?initialNav/.test(legacySource),
  'settings_legacy.vue must accept embedded and initialNav props.'
);
assert(
  /<scroller\s+v-if="!embedded"\s+class="sidebar"/.test(legacySource),
  'settings_legacy.vue must omit its duplicate sidebar in embedded mode.'
);
assert(
  /embedded-main-panel/.test(legacySource),
  'settings_legacy.vue must size its embedded main panel with a Falcon-compatible class.'
);
assert(
  /ref="settingsManagement"/.test(settingsSource) &&
    /forwardSettingsManagementLifecycle\('onShow'\)/.test(settingsSource) &&
    /forwardSettingsManagementLifecycle\('onHide'\)/.test(settingsSource),
  'settings.vue must forward page visibility changes to the embedded management panel.'
);

if (errors.length) {
  console.error('Settings navigation integration check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Settings navigation integration check passed: management panels stay inside the full settings UI.');
