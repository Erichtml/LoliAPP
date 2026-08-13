const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const nativeSource = fs.readFileSync(path.join(root, 'jsapi/src/FalconSurfaceProbe/FalconSurfaceProbe.cpp'), 'utf8');
const bridgeSource = fs.readFileSync(path.join(root, 'jsapi/src/FalconSurfaceProbe/FalconSurfaceProbeBridge.cpp'), 'utf8');
const pageSource = fs.readFileSync(path.join(root, 'ui/src/pages/tools/falcon_video_probe.vue'), 'utf8');
const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'ui/src/app.json'), 'utf8'));

assert(nativeSource.includes('libfalcon.so'), 'probe must only inspect the Falcon module');
assert(nativeSource.includes('_ZN6JQuick10CanvasViewC1Ev'), 'probe must target the real Falcon CanvasView constructor');
assert(nativeSource.includes('_ZN6JQuick10CanvasView9postFrame'), 'native frames must use CanvasView::postFrame');
assert(nativeSource.includes('dl_iterate_phdr'), 'PLT lookup must use the runtime ELF program headers');
assert(nativeSource.includes('mprotect'), 'RELRO/GOT patch must be explicitly protected');
assert(nativeSource.includes('/proc/self/maps'), 'original memory protection must be restored');
assert(nativeSource.includes('gCanvasPostFrame(gCapturedView, gBitmap)'), 'pattern frames must be posted to the captured native view');
assert(!nativeSource.includes('putImageData'), 'native probe must not use the JS Canvas ImageData path');
assert(!nativeSource.includes('base64'), 'native probe must not encode frames through base64');

assert(bridgeSource.includes('postPatternFrame'), 'bridge must expose a bounded frame submission method');
assert(pageSource.includes('<canvas'), 'probe page must create a Falcon CanvasView host');
assert(pageSource.includes('floating-control'), 'probe must verify Vue controls over the native frame');
assert(pageSource.includes('<scroller'), 'probe must verify native frame scrolling and clipping');
assert(pageSource.includes('beforeDestroy'), 'probe must stop before the host view is destroyed');
assert.strictEqual(appConfig.pages.tools_falcon_video_probe, 'pages/tools/falcon_video_probe.vue');

console.log('Falcon native surface probe static tests passed');
