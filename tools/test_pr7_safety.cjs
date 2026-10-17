const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function load(name) {
  const source = fs.readFileSync(path.join(root, 'ui/src/pages/tools', name + '.vue'), 'utf8');
  const script = source.split('<script>')[1].split('</script>')[0]
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*[^;]+;/g, '')
    .replace('export default', 'module.exports =');
  const sandbox = { module: { exports: {} }, setTimeout, clearTimeout, setInterval, clearInterval };
  vm.runInNewContext(script, sandbox);
  return { source, component: sandbox.module.exports };
}
const camera = load('camera');
const gallery = load('gallery');
function instance(component, extra = {}) {
  const x = { ...component.data() };
  for (const [k, fn] of Object.entries(component.methods)) x[k] = fn.bind(x);
  return Object.assign(x, extra);
}
function cameraInstance(extra = {}) {
  assert.equal(typeof camera.component.methods.startPreview, 'function', 'preserve main camera lifecycle');
  return instance(camera.component, { showInfo() {}, showError() {}, ...extra });
}
function image() {
  return instance(gallery.component, { previewImg: { path: '/fixture.jpg' }, previewViewportWidth: 960, previewViewportHeight: 266 });
}
const touch = (identifier, x, y = 0) => ({ identifier, pageX: x, pageY: y });
const event = (touches, changedTouches = touches) => ({ touches, changedTouches });

test('camera retains recording and rotation controls', () => {
  assert.match(camera.source, /@click="toggleRecording"/);
  for (const method of ['startRecording', 'stopRecording', 'cycleCaptureRotation']) assert.equal(typeof camera.component.methods[method], 'function');
});
test('unloading cancels delayed camera launch', async () => {
  let launches = 0;
  const x = cameraInstance({ initBridge() {}, startPreview: async () => { launches++; } });
  camera.component.mounted.call(x); x.onUnload();
  await new Promise(r => setTimeout(r, 550));
  assert.equal(launches, 0);
});
test('crop finishing after hide never launches a camera process', async () => {
  let release; const crop = new Promise(r => { release = r; }); const commands = [];
  const x = cameraInstance({ bridgeReady: true, applyCropForDevice: () => crop, execCmd: async cmd => { commands.push(cmd); return '123'; } });
  const work = x.startPreview(); x.onHide(); release(); await work;
  assert.equal(commands.length, 0);
});
test('PID returned after hide is stopped rather than adopted', async () => {
  let release, launched;
  const pid = new Promise(r => { release = r; }), started = new Promise(r => { launched = r; }), commands = [];
  const x = cameraInstance({ bridgeReady: true, shell: { exec() {} }, applyCropForDevice: async () => {}, execCmd: async cmd => {
    commands.push(cmd); if (cmd.includes('gst-launch-1.0 v4l2src')) { launched(); return pid; } return '';
  } });
  const work = x.startPreview(); await started; x.onHide(); release('123'); await work;
  assert.equal(x.isPreviewing, false); assert.equal(x.previewPid, null);
  assert.ok(commands.some(cmd => cmd.includes('kill -9 123') && cmd.includes('LOLI_CAMERA_OWNER=')));
});
test('cleanup is idempotent and does not kill by process name', async () => {
  const commands = [];
  const x = cameraInstance({ shell: { exec() {} }, previewPid: '123', _cameraOwnerToken: 'fixture', execCmd: async cmd => { commands.push(cmd); return ''; } });
  await x.cleanupCameraProcesses(); await x.cleanupCameraProcesses();
  assert.equal(commands.filter(cmd => cmd.includes('kill -9 123')).length, 1);
  assert.ok(commands.every(cmd => !/killall|pkill|pgrep/.test(cmd)));
});
test('invalid PID is never passed to shell', async () => {
  let commands = 0;
  const x = cameraInstance({ shell: { exec() {} }, previewPid: '123; bad', _cameraOwnerToken: 'fixture', execCmd: async () => { commands++; } });
  await x.stopPreview(); assert.equal(commands, 0);
});
test('sync and async Shell failure codes reject', async () => {
  for (const asyncResult of [false, true]) {
    const x = cameraInstance({ bridgeReady: true, shell: { exec: () => asyncResult ? Promise.resolve({ code: 1, output: 'failure' }) : { code: 1, output: 'failure' } } });
    await assert.rejects(() => x.execCmd('fixture'), /Shell command failed/);
  }
});
test('Shell success preserves output', async () => {
  const x = cameraInstance({ bridgeReady: true, shell: { exec: () => ({ code: 0, output: 'ok' }) } });
  assert.equal(await x.execCmd('fixture'), 'ok');
});
test('failed photo conversion never reports saved', async () => {
  const info = [], errors = [];
  const x = cameraInstance({ bridgeReady: true, shell: { exec: cmd => ({ code: cmd.includes('ffmpeg -y') ? 1 : 0, output: '' }) },
    ensureDirectory: async () => {}, checkStorage: async () => true, loadDeviceId: async () => {}, applyCropForDevice: async () => {},
    showInfo: text => info.push(text), showError: text => errors.push(text) });
  await x.takePhoto(); assert.deepEqual(info, []); assert.deepEqual(errors, ['拍照失败']); assert.equal(x.isCapturing, false);
});
test('camera rewrite and its unused native dependency are not shipped', () => {
  assert.ok(!fs.existsSync(path.join(root, 'ui/src/res/cameraControl.js')));
  assert.ok(!fs.existsSync(path.join(root, 'ui/src/res/ericNative.js')));
});
test('pinch scales and clamps between 1x and 3x', () => {
  const x = image();
  x.onPreviewTouchStart(event([touch(1, 0), touch(2, 100)]));
  x.onPreviewTouchMove(event([touch(1, 0), touch(2, 200)])); assert.equal(x.previewScale, 2);
  x.onPreviewTouchMove(event([touch(1, 0), touch(2, 1000)])); assert.equal(x.previewScale, 3);
  x.onPreviewTouchMove(event([touch(1, 0), touch(2, 10)])); assert.equal(x.previewScale, 1);
});
test('one-finger pan after pinch clamps to viewport bounds', () => {
  const x = image(); x.previewScale = 2;
  x.onPreviewTouchStart(event([touch(1, 0), touch(2, 100)]));
  x.onPreviewTouchEnd(event([touch(1, 0)], [touch(2, 100)]));
  x.onPreviewTouchMove(event([touch(1, 1000, 1000)]));
  assert.equal(x.previewTranslateX, 480); assert.equal(x.previewTranslateY, 133);
});
test('simultaneous finger release near 1x does not close preview', () => {
  const x = image();
  x.onPreviewTouchStart(event([touch(1, 0), touch(2, 100)]));
  x.onPreviewTouchEnd(event([], [touch(1, 0), touch(2, 100)]));
  x.onPreviewClick(); x.onPreviewClick(); assert.ok(x.previewImg);
});
test('sequential finger release does not close on duplicate tap and click', () => {
  const x = image();
  x.onPreviewTouchStart(event([touch(1, 0), touch(2, 100)]));
  x.onPreviewTouchEnd(event([touch(1, 0)], [touch(2, 100)]));
  x.onPreviewTouchEnd(event([], [touch(1, 0)]));
  x.onPreviewClick(); x.onPreviewClick(); assert.ok(x.previewImg);
});
test('drag at 1x does not close on duplicate tap and click', () => {
  const x = image(); x.onPreviewTouchStart(event([touch(1, 0)]));
  x.onPreviewTouchMove(event([touch(1, 20)])); x.onPreviewTouchEnd(event([], [touch(1, 20)]));
  x.onPreviewClick(); x.onPreviewClick(); assert.ok(x.previewImg);
});
test('cancelled touch does not become a click', () => {
  const x = image(); x.onPreviewTouchStart(event([touch(1, 0)])); x.onPreviewTouchCancel();
  x.onPreviewClick(); x.onPreviewClick(); assert.ok(x.previewImg);
});
test('normal tap still closes preview', () => {
  const x = image(); x.onPreviewTouchStart(event([touch(1, 0)])); x.onPreviewTouchEnd(event([], [touch(1, 0)]));
  x.onPreviewClick(); assert.equal(x.previewImg, null);
});
test('nested event payload and touch identifiers are supported', () => {
  const x = image(); x.onPreviewTouchStart({ data: event([touch(7, 0), touch(9, 100)]) });
  x.onPreviewTouchMove({ data: event([touch(9, 200), touch(7, 0)]) }); assert.equal(x.previewScale, 2);
});

test('explicit back button closes immediately after a drag', () => {
  const x = image(); x.onPreviewTouchStart(event([touch(1, 0)]));
  x.onPreviewTouchMove(event([touch(1, 20)])); x.onPreviewTouchEnd(event([], [touch(1, 20)]));
  x.closePreview(); assert.equal(x.previewImg, null);
});
test('explicit back button closes immediately after pinch release', () => {
  const x = image(); x.onPreviewTouchStart(event([touch(1, 0), touch(2, 100)]));
  x.onPreviewTouchMove(event([touch(1, 0), touch(2, 200)]));
  x.onPreviewTouchEnd(event([], [touch(1, 0), touch(2, 200)]));
  x.closePreview(); assert.equal(x.previewImg, null);
});
