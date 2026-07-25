const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

async function loadModule() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loliapp-xiaoya-crypto-'));
  const source = fs.readFileSync(path.resolve(__dirname, '..', 'ui', 'src', 'res', 'xiaoya-crypto.js'), 'utf8')
    .replace(/(['"])crypto-js\/([^'"]+)\1/g, (_match, _quote, moduleName) => {
      const moduleUrl = pathToFileURL(path.resolve(__dirname, '..', 'ui', 'node_modules', 'crypto-js', moduleName + '.js')).href;
      return JSON.stringify(moduleUrl);
    });
  fs.writeFileSync(path.join(root, 'xiaoya-crypto.mjs'), source);
  return { root, module: await import(pathToFileURL(path.join(root, 'xiaoya-crypto.mjs')).href + '?t=' + Date.now()) };
}

function fromBase64(value) {
  return Buffer.from(value, 'base64');
}

(async () => {
  const loaded = await loadModule();
  try {
    const module = loaded.module;
    assert.strictEqual(module.XIAOYA_CRYPTO_LIBRARY, 'crypto-js@4.2.0');
    let randomSeed = 0;
    const randomBytes = length => {
      const out = [];
      for (let i = 0; i < length; i++) out.push((randomSeed++) & 255);
      return out;
    };
    const config = {
      mode: 'custom',
      baseUrl: 'https://example.com/v1',
      apiKey: 'not-a-real-key',
      model: '小娅-model-🍰'
    };
    const secret = 'stable-device-id';
    const envelope = module.encryptXiaoyaConfig(config, secret, { iterations: 1000, randomBytes });
    assert.strictEqual(envelope.v, 1);
    assert.strictEqual(envelope.kdf, 'PBKDF2-HMAC-SHA256');
    assert.strictEqual(envelope.cipher, 'AES-256-CTR');
    assert.strictEqual(envelope.mac, 'HMAC-SHA256');
    assert.deepStrictEqual(module.decryptXiaoyaConfig(envelope, secret), config);

    const keys = crypto.pbkdf2Sync(Buffer.from(secret, 'utf8'), fromBase64(envelope.salt), envelope.iterations, 64, 'sha256');
    const cipher = crypto.createCipheriv('aes-256-ctr', keys.subarray(0, 32), fromBase64(envelope.iv));
    const expectedCiphertext = Buffer.concat([
      cipher.update(Buffer.from(JSON.stringify(config), 'utf8')),
      cipher.final()
    ]);
    assert.deepStrictEqual(fromBase64(envelope.ciphertext), expectedCiphertext);
    const decipher = crypto.createDecipheriv('aes-256-ctr', keys.subarray(0, 32), fromBase64(envelope.iv));
    const plaintext = Buffer.concat([decipher.update(fromBase64(envelope.ciphertext)), decipher.final()]).toString('utf8');
    assert.deepStrictEqual(JSON.parse(plaintext), config);
    const macPayload = `v=${envelope.v}&iterations=${envelope.iterations}&salt=${envelope.salt}&iv=${envelope.iv}&ciphertext=${envelope.ciphertext}`;
    const expectedTag = crypto.createHmac('sha256', keys.subarray(32)).update(macPayload, 'utf8').digest('base64');
    assert.strictEqual(envelope.tag, expectedTag);

    const tampered = Object.assign({}, envelope, { ciphertext: envelope.ciphertext.slice(0, -2) + 'AA' });
    assert.throws(() => module.decryptXiaoyaConfig(tampered, secret), /authentication/i);
    const tamperedTag = Object.assign({}, envelope, { tag: (envelope.tag[0] === 'A' ? 'B' : 'A') + envelope.tag.slice(1) });
    assert.throws(() => module.decryptXiaoyaConfig(tamperedTag, secret), /authentication/i);
    const tamperedIv = Object.assign({}, envelope, { iv: (envelope.iv[0] === 'A' ? 'B' : 'A') + envelope.iv.slice(1) });
    assert.throws(() => module.decryptXiaoyaConfig(tamperedIv, secret), /authentication/i);
    const tamperedIterations = Object.assign({}, envelope, { iterations: envelope.iterations + 1 });
    assert.throws(() => module.decryptXiaoyaConfig(tamperedIterations, secret), /authentication/i);
    const unsupportedCipher = Object.assign({}, envelope, { cipher: 'AES-256-CBC' });
    assert.throws(() => module.decryptXiaoyaConfig(unsupportedCipher, secret), /unsupported/i);
    assert.throws(() => module.decryptXiaoyaConfig(envelope, 'wrong-device-id'), /authentication/i);

    const store = {};
    const Dbase = { read: key => store[key], write: (key, value) => { store[key] = value; } };
    module.saveXiaoyaCustomConfig(Dbase, config, secret, { iterations: 1000, randomBytes });
    const storedEnvelope = store[module.XIAOYA_CUSTOM_CONFIG_STORAGE_KEY];
    assert.ok(storedEnvelope.ciphertext);
    assert.strictEqual(JSON.stringify(storedEnvelope).includes(config.apiKey), false);
    assert.strictEqual(JSON.stringify(storedEnvelope).includes(config.baseUrl), false);
    assert.deepStrictEqual(module.loadXiaoyaCustomConfig(Dbase, secret), config);
    module.clearXiaoyaCustomConfig(Dbase);
    assert.strictEqual(module.loadXiaoyaCustomConfig(Dbase, secret), null);
  } finally {
    fs.rmSync(loaded.root, { recursive: true, force: true });
  }
  process.stdout.write('Xiaoya crypto tests passed\n');
})().catch(error => {
  process.stderr.write((error && error.stack ? error.stack : String(error)) + '\n');
  process.exit(1);
});
