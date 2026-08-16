const fs = require('fs');
const path = require('path');

const uiRoot = path.resolve(__dirname, '..', 'ui');
const repoRoot = path.resolve(uiRoot, '..');
const requestedNativeTarget = String(
  process.env.LOLIAPP_NATIVE_TARGET ||
  (process.env.ISCVI === 'true' ? 's6' : 'x7')
).toLowerCase();
if (requestedNativeTarget !== 'x7' && requestedNativeTarget !== 's6' && requestedNativeTarget !== 'y07') {
  throw new Error('Unsupported native target: ' + requestedNativeTarget);
}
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
    const blockStart = source.indexOf('  // LOLIAPP_RIME_RUNTIME:');
    const blockEnd = source.indexOf(marker, blockStart);
    if (blockStart < 0 || blockEnd < 0) throw new Error('Unable to replace Rime packaging step');
    return source.slice(0, blockStart) + [
      '  // LOLIAPP_RIME_RUNTIME: ship one verified archive instead of loose dictionaries.',
      "  const rimeProject = path.resolve(appInfo.getAppRoot(), '..', 'rime');",
      "  const rimeTarget = path.resolve(DIST_DIR, 'rime');",
      "  const rimePackage = JSON.parse(fs.readFileSync(path.resolve(rimeProject, 'package.json'), 'utf8'));",
      "  const rimeArchive = path.resolve(rimeProject, rimePackage.archive.path);",
      "  if (!fs.existsSync(rimeArchive)) throw new Error('Missing packaged Rime archive: ' + rimeArchive);",
      '  fs.rmSync(rimeTarget, { recursive: true, force: true });',
      "  fs.mkdirSync(path.resolve(rimeTarget, 'packages'), { recursive: true });",
      "  fs.copyFileSync(path.resolve(rimeProject, 'package.json'), path.resolve(rimeTarget, 'package.json'));",
      "  fs.copyFileSync(rimeArchive, path.resolve(rimeTarget, rimePackage.archive.path));",
      '  // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the archive.',
      "  fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
      "  fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
      "  const vcodecTarget = path.resolve(DIST_DIR, 'vcodec');",
      "  fs.rmSync(vcodecTarget, { recursive: true, force: true });",
      requestedNativeTarget === 's6'
        ? "  fs.cpSync(path.resolve(appInfo.getAppRoot(), '..', 'vcodec', 's6'), path.resolve(vcodecTarget, 's6'), { recursive: true });"
        : "  // X7 deliberately carries no CV1826 module or worker; Y07 follows the same RK3562 boundary.",
      ''
    ].join('\n') + source.slice(blockEnd);
  }
  if (!source.includes(marker)) throw new Error('Unable to patch Rime runtime packaging step');
  return source.replace(marker, [
    '  // LOLIAPP_RIME_RUNTIME: ship one verified archive before manifest hashing.',
    "  const rimeProject = path.resolve(appInfo.getAppRoot(), '..', 'rime');",
    "  const rimeTarget = path.resolve(DIST_DIR, 'rime');",
    "  const rimePackage = JSON.parse(fs.readFileSync(path.resolve(rimeProject, 'package.json'), 'utf8'));",
    "  const rimeArchive = path.resolve(rimeProject, rimePackage.archive.path);",
    "  if (!fs.existsSync(rimeArchive)) throw new Error('Missing packaged Rime archive: ' + rimeArchive);",
    '  fs.rmSync(rimeTarget, { recursive: true, force: true });',
    "  fs.mkdirSync(path.resolve(rimeTarget, 'packages'), { recursive: true });",
    "  fs.copyFileSync(path.resolve(rimeProject, 'package.json'), path.resolve(rimeTarget, 'package.json'));",
    "  fs.copyFileSync(rimeArchive, path.resolve(rimeTarget, rimePackage.archive.path));",
    '  // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the archive.',
    "  fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
    "  fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
    "  const vcodecTarget = path.resolve(DIST_DIR, 'vcodec');",
    "  fs.rmSync(vcodecTarget, { recursive: true, force: true });",
    requestedNativeTarget === 's6'
      ? "  fs.cpSync(path.resolve(appInfo.getAppRoot(), '..', 'vcodec', 's6'), path.resolve(vcodecTarget, 's6'), { recursive: true });"
      : "  // X7 deliberately carries no CV1826 module or worker; Y07 follows the same RK3562 boundary.",
    marker,
  ].join('\n'));
});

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
