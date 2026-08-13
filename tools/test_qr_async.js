'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
let source = fs.readFileSync(path.join(root, 'ui/src/res/qr_async.js'), 'utf8');
const qrFactory = require(path.join(root, 'ui/node_modules/qrcode-generator'));
source = source
  .replace("import qrcode from 'qrcode-generator';", "const qrcode = require('qrcode-generator');")
  .replace(/export function /g, 'function ');
source += '\nmodule.exports = { makeQrDataUrlAsync, isValidQrDataUrl };\n';

const sandboxModule = { exports: {} };
vm.runInNewContext(source, {
  module: sandboxModule,
  exports: sandboxModule.exports,
  require: function (name) {
    if (name === 'qrcode-generator') return qrFactory;
    throw new Error('unexpected require');
  },
  Promise, setTimeout, clearTimeout, Date, Error, Math, Number, String, Array,
  isFinite
}, { filename: 'qr_async.js' });

function decodePixelCount(bytes) {
  assert.strictEqual(bytes.slice(0, 6).toString('ascii'), 'GIF89a');
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  assert(width > 0 && height > 0);
  let offset = 13 + 6; // fixed two-entry global colour table
  assert.strictEqual(bytes[offset++], 0x2c);
  offset += 8;
  assert.strictEqual(bytes[offset++], 0);
  assert.strictEqual(bytes[offset++], 2);
  const packed = [];
  while (offset < bytes.length) {
    const length = bytes[offset++];
    if (length === 0) break;
    for (let i = 0; i < length; i++) packed.push(bytes[offset++]);
  }
  let bitOffset = 0;
  let pixels = 0;
  while (bitOffset + 3 <= packed.length * 8) {
    const byteIndex = bitOffset >> 3;
    const shift = bitOffset & 7;
    let value = packed[byteIndex] | ((packed[byteIndex + 1] || 0) << 8);
    const code = (value >> shift) & 7;
    bitOffset += 3;
    if (code === 5) break;
    if (code === 0 || code === 1) pixels++;
  }
  return { width, height, pixels };
}

(async function () {
  const api = sandboxModule.exports;
  const options = {
    errorCorrection: 'M', moduleSize: 2, margin: 4, sliceBudgetMs: 1,
    generation: 7, isCancelled: function () { return false; }
  };
  const text = 'https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1&qrcode_key=TEST_ONLY';
  const first = await api.makeQrDataUrlAsync(text, options);
  assert(api.isValidQrDataUrl(first.dataUrl));
  assert(first.stats.slices > 2);
  const bytes = Buffer.from(first.dataUrl.split(',')[1], 'base64');
  const decoded = decodePixelCount(bytes);
  assert.strictEqual(decoded.pixels, decoded.width * decoded.height);
  const second = await api.makeQrDataUrlAsync(text, options);
  assert.strictEqual(first.dataUrl, second.dataUrl);
  let cancelled = false;
  try {
    await api.makeQrDataUrlAsync(text, {
      generation: 8, isCancelled: function () { return true; }
    });
  } catch (error) {
    cancelled = error && error.message === 'cancelled';
  }
  assert(cancelled);
  console.log('async QR generator tests passed');
})().catch(function (error) {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
