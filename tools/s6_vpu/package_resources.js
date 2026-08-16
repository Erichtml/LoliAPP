#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..');
const root = path.join(repoRoot, 'vcodec', 's6');
const workerSource = process.argv[2] || path.join(repoRoot, 'jsapi', 'build_s6_macos', 'loli_s6_vdec_worker');
const workerTarget = path.join(root, 'loli_s6_vdec_worker');

if (!fs.existsSync(workerSource)) throw new Error(`worker not found: ${workerSource}`);
fs.copyFileSync(workerSource, workerTarget);
fs.chmodSync(workerTarget, 0o755);

const names = [
  'cv182x_vcodec_compat.ko',
  'loli_s6_vdec_worker',
  'SOURCE_NOTICE.md',
  'source/cv182x_vcodec_compat.c',
  'source/cv182x_vcodec_abi.h',
  'LICENSES/module-GPL-2.0.txt',
  'LICENSES/worker-MIT.txt'
];
const sha256 = buffer => crypto.createHash('sha256').update(buffer).digest('hex');
const files = names.map(name => {
  const body = fs.readFileSync(path.join(root, name));
  return { path: name, size: body.length, sha256: sha256(body) };
});
const moduleEntry = files.find(file => file.path === 'cv182x_vcodec_compat.ko');
if (moduleEntry.sha256 !== '96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b') {
  throw new Error(`unexpected module sha256: ${moduleEntry.sha256}`);
}
const manifest = {
  formatVersion: 1,
  packageId: 'cv1826-vcodec-compat-0.6.0',
  moduleVersion: '0.6.0',
  boardModel: 'Cvitek Cv1826 for Youdao Plum V0 version',
  kernelRelease: '4.19.164-tag--g98c5e35349c5',
  architecture: 'ELF32 ARM EABI5 hard-float',
  moduleVermagic: '4.19.164-tag--g98c5e35349c5 SMP preempt mod_unload ARMv7 p2v8',
  vendorRuntime: [
    'libsys.so', 'libvdec.so', 'libcvi_vcodec.so', 'libvpu.so',
    'libcvitracer.so', 'libcvi_jpeg.so'
  ],
  files
};
fs.writeFileSync(path.join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${workerTarget}\n${sha256(fs.readFileSync(workerTarget))}\n`);
