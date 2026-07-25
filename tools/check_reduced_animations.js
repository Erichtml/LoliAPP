const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const sourcePath = path.join(repoRoot, 'ui', 'src', 'res', 'reduced-motion.js');
const settingsPath = path.join(repoRoot, 'ui', 'src', 'pages', 'tools', 'settings.vue');
const desktopPath = path.join(repoRoot, 'ui', 'src', 'pages', 'index', 'desktop.vue');
const bilisPath = path.join(repoRoot, 'ui', 'src', 'pages', 'apps', 'bilis.vue');

function read(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

async function main() {
  const utilitySource = read(sourcePath);
  const utilityUrl = 'data:text/javascript;base64,' + Buffer.from(utilitySource).toString('base64');
  const { REDUCE_ANIMATIONS_CONFIG_KEY, isReducedMotionEnabled } = await import(utilityUrl);
  const errors = [];

  function assert(condition, message) {
    if (!condition) errors.push(message);
  }

  assert(REDUCE_ANIMATIONS_CONFIG_KEY === 'reduceAnimations', 'Reduced-motion config key must remain stable.');
  assert(isReducedMotionEnabled(null) === false, 'Reduced motion must default to disabled.');
  assert(
    isReducedMotionEnabled({ read: () => ({ reduceAnimations: true }) }) === true,
    'Reduced motion must read an enabled persisted preference.'
  );
  assert(
    isReducedMotionEnabled({ default: { Datas: { read: () => ({ reduceAnimations: false }) } } }) === false,
    'Reduced motion must support wrapped bridge database modules.'
  );
  assert(
    isReducedMotionEnabled({ read: () => { throw new Error('read failed'); } }) === false,
    'Reduced motion must fail closed when preference storage is unavailable.'
  );

  const settingsSource = read(settingsPath);
  const desktopSource = read(desktopPath);
  const bilisSource = read(bilisPath);

  assert(/<text class="item-title">减少动画<\/text>/.test(settingsSource), 'Settings must expose the reduced-motion option.');
  assert(/reduceAnimations:\s*false/.test(settingsSource), 'Settings must keep reduced motion off by default.');
  assert(/toggleReducedMotion/.test(settingsSource), 'Settings must persist reduced-motion changes through an explicit action.');
  assert(
    /startup_sequence_reduced[\s\S]*?setTimeout\(onDone, 0\)[\s\S]*?return;/.test(desktopSource),
    'Desktop startup must skip motion and continue initialization.'
  );
  assert(
    /if \(self\.reduceAnimations\)[\s\S]*?self\.showCover = false[\s\S]*?\} else \{[\s\S]*?self\.coverOpacity -= 0\.05[\s\S]*?\}\s*setTimeout\(function \(\) \{\s*self\.initBridge\(\)/.test(bilisSource),
    'Bilibili startup must skip only the cover animation and still initialize the bridge.'
  );

  if (errors.length) {
    console.error('Reduced-animation integration check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log('Reduced-animation integration check passed: setting, persistence, desktop, and Bilibili startup are wired.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
