const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function loadFor(type) {
  const source = fs.readFileSync(path.join(__dirname, '../ui/src/res/device-type.js'), 'utf8');
  const fixture = source.replace("import { deviceType } from './version.js';", `const deviceType = '${type}';`);
  return import('data:text/javascript;charset=utf-8,' + encodeURIComponent(fixture));
}

async function main() {
  const manifest = { version: '1.14.85', version_cvi: '1.14.84', version_rka: '1.14.83' };
  const expected = {
    rk: ['1.14.85', 'loli_v1.14.85.amr'],
    cvi: ['1.14.84', 'cvi_v1.14.84.amr'],
    rka: ['1.14.83', 'rka_v1.14.83.amr']
  };
  for (const type of Object.keys(expected)) {
    const module = await loadFor(type);
    assert.equal(module.currentDeviceType(), type);
    const version = module.appVersionForDevice(manifest);
    assert.equal(version, expected[type][0]);
    assert.equal(module.appPackageNameForDevice(version), expected[type][1]);
    assert.equal(module.chatyDeviceSuffix(), '_' + type);
  }
  const rka = await loadFor('rka');
  assert.equal(rka.appVersionForDevice({ version: '1.14.85' }), '', 'A must not consume X version');
  assert.equal(rka.appVersionForDevice({ versions: { rka: '1.14.86' } }), '1.14.86');
  assert.equal(rka.appPackageNameForDevice('bad-version'), '');
  assert.equal(rka.appVersionForDevice({ version_cva: '1.12.11' }), '1.12.11');
  assert.equal(rka.appPackageNameForDevice('1.12.11', 'rka', { version_cva: '1.12.11' }), 'cva_v1.12.11.amr');
  assert.equal(rka.normalizeDeviceType('cva'), '', 'cva is only a build alias');
  assert.equal(rka.isNewerAppVersion('1.14.86', '1.14.85'), true);
  assert.equal(rka.isNewerAppVersion('1.14.3', '1.14.85'), false);
  console.log('Device type checks passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
