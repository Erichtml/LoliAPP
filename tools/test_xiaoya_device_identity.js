const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

async function loadModule() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loliapp-xiaoya-device-'));
  const source = fs.readFileSync(path.resolve(__dirname, '..', 'ui', 'src', 'res', 'device-identity.js'), 'utf8');
  fs.writeFileSync(path.join(root, 'device-identity.mjs'), source);
  return { root, module: await import(pathToFileURL(path.join(root, 'device-identity.mjs')).href + '?t=' + Date.now()) };
}

(async () => {
  const loaded = await loadModule();
  try {
    const module = loaded.module;
    const store = {};
    const Dbase = { read: key => store[key], write: (key, value) => { store[key] = value; } };
    const contents = {
      '/proc/cpuinfo': 'Processor : ARMv7\nSerial : 00000000ABCDEF12\n',
      '/sys/firmware/devicetree/base/serial-number': 'TREE-SERIAL\0',
      '/etc/machine-id': 'machine-id-value\n'
    };
    const Files = { readFile: filePath => contents[filePath] ? { code: 0, content: contents[filePath] } : { code: 1, content: '' } };
    const identity = module.resolveXiaoyaDeviceIdentity({ Dbase, Files, randomBytes: length => Array(length).fill(7) });
    assert.strictEqual(identity.source, 'cpu-serial');
    assert.strictEqual(identity.hardwareId, '00000000abcdef12');
    assert.strictEqual(identity.deviceId, '00000000abcdef12');
    assert.ok(identity.installId.startsWith('xyi_'));
    assert.strictEqual(store[module.XIAOYA_INSTALL_ID_STORAGE_KEY], identity.installId);

    delete contents['/proc/cpuinfo'];
    const treeIdentity = module.resolveXiaoyaDeviceIdentity({ Dbase, Files });
    assert.strictEqual(treeIdentity.source, 'device-tree');
    assert.strictEqual(treeIdentity.hardwareId, 'tree-serial');
    assert.strictEqual(treeIdentity.installId, identity.installId);

    const fallbackStore = {};
    const shellCalls = [];
    const Shell = {
      exec: command => {
        shellCalls.push(command);
        if (command === 'cat /etc/machine-id') return { code: 0, output: 'shell-machine-id\n' };
        return { code: 1, output: '' };
      }
    };
    const shellIdentity = module.resolveXiaoyaDeviceIdentity({
      Dbase: { read: key => fallbackStore[key], write: (key, value) => { fallbackStore[key] = value; } },
      Shell,
      randomBytes: length => Array(length).fill(9)
    });
    assert.strictEqual(shellIdentity.source, 'machine-id');
    assert.strictEqual(shellIdentity.hardwareId, 'shell-machine-id');
    assert.ok(shellCalls.includes('cat /proc/cpuinfo'));

    const installOnlyStore = {};
    const installOnly = module.resolveXiaoyaDeviceIdentity({
      Dbase: { read: key => installOnlyStore[key], write: (key, value) => { installOnlyStore[key] = value; } },
      Files: { readFile: () => ({ code: 1, content: '' }) },
      randomBytes: length => Array(length).fill(11)
    });
    assert.strictEqual(installOnly.source, 'install-id');
    assert.strictEqual(installOnly.deviceId, installOnly.installId);
  } finally {
    fs.rmSync(loaded.root, { recursive: true, force: true });
  }
  process.stdout.write('Xiaoya device identity tests passed\n');
})().catch(error => {
  process.stderr.write((error && error.stack ? error.stack : String(error)) + '\n');
  process.exit(1);
});
