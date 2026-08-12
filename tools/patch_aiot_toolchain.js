const fs = require('fs');
const path = require('path');

const uiRoot = path.resolve(__dirname, '..', 'ui');
const repoRoot = path.resolve(uiRoot, '..');
function patch(relativePath, transform) {
  const file = path.join(uiRoot, relativePath);
  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);
  if (after !== before) fs.writeFileSync(file, after, 'utf8');
}

patch('node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js', source =>
  source.replace("compiler.parseComponent(content, { pad: 'line' })", "compiler.parse(content, { pad: 'line' }).descriptor")
);
patch('node_modules/aiot-vue-cli/cli-libs/index.js', source =>
  source.replace(/path\.resolve\(__dirname, '\.\/vue\/packages\/vue-template-compiler\/(?:index|build)\.js'\)/g, "'@vue/compiler-sfc'")
);
patch('node_modules/aiot-vue-cli/src/libs/parser.js', source =>
  source.replace('compiler.parseComponent(content, { pad: true })', 'compiler.parse(content, { pad: true }).descriptor')
);
patch('node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js', source =>
  source.replace(/compiler\.compile(?:Template)?(?=\s*$)/gm, 'compiler.compileTemplate')
);
patch('node_modules/aiot-vue-cli/src/libs/rollup.config.js', source =>
  source.replace('const replaceValues = {}', "const replaceValues = { 'defineComponent': '' }")
);
patch('node_modules/aiot-vue-cli/src/steps/manifest.js', source => {
  const marker = '  let files = await helper.walk(DIST_DIR)';
  if (source.includes('LOLIAPP_RIME_RUNTIME')) {
    if (source.includes('LOLIAPP_RIME_LICENSES')) return source;
    const copyMarker = '  fs.cpSync(rimeSource, rimeTarget, { recursive: true });';
    if (!source.includes(copyMarker)) throw new Error('Unable to extend Rime runtime packaging step');
    return source.replace(copyMarker, [
      copyMarker,
      '  // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the binary data.',
      "  const rimeProject = path.resolve(appInfo.getAppRoot(), '..', 'rime');",
      "  fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
      "  fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
    ].join('\n'));
  }
  if (!source.includes(marker)) throw new Error('Unable to patch Rime runtime packaging step');
  return source.replace(marker, [
    '  // LOLIAPP_RIME_RUNTIME: copy offline, host-prebuilt Rime data before',
    '  // manifest hashing so every resource is covered by the AMR certificate.',
    "  const rimeSource = path.resolve(appInfo.getAppRoot(), '..', 'rime', 'runtime');",
    "  const rimeTarget = path.resolve(DIST_DIR, 'rime');",
    "  if (!fs.existsSync(path.resolve(rimeSource, 'manifest.json'))) {",
    "    throw new Error('Missing prebuilt Rime runtime manifest: ' + rimeSource);",
    '  }',
    '  fs.rmSync(rimeTarget, { recursive: true, force: true });',
    '  fs.cpSync(rimeSource, rimeTarget, { recursive: true });',
    '  // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the binary data.',
    "  const rimeProject = path.resolve(appInfo.getAppRoot(), '..', 'rime');",
    "  fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
    "  fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
    marker,
  ].join('\n'));
});

const requestedNativeTarget = String(
  process.env.LOLIAPP_NATIVE_TARGET ||
  (process.env.ISCVI === 'true' ? 's6' : 'x7')
).toLowerCase();
if (requestedNativeTarget !== 'x7' && requestedNativeTarget !== 's6') {
  throw new Error('Unsupported native target: ' + requestedNativeTarget);
}
const nativeSource = path.join(
  repoRoot,
  'jsapi',
  'produce',
  'libjsapi_bridge_' + requestedNativeTarget + '.so'
);
const nativeTarget = path.join(uiRoot, 'libs', 'libjsapi_bridge.so');
if (!fs.existsSync(nativeSource)) {
  throw new Error('Missing ' + requestedNativeTarget.toUpperCase() + ' native library: ' + nativeSource);
}
fs.mkdirSync(path.dirname(nativeTarget), { recursive: true });
fs.copyFileSync(nativeSource, nativeTarget);

process.stdout.write(
  'aiot-vue-cli patched and ' + requestedNativeTarget.toUpperCase() + ' native library synchronized\n'
);
