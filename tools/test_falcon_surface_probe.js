const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const hostSource = fs.readFileSync(path.join(root, 'jsapi/src/FalconVideoSurface/FalconVideoSurfaceHost.cpp'), 'utf8');
const hostHeader = fs.readFileSync(path.join(root, 'jsapi/src/FalconVideoSurface/FalconVideoSurfaceHost.h'), 'utf8');
const x7Video = fs.readFileSync(path.join(root, 'jsapi/src/Video/Video.cpp'), 'utf8');
const s6Video = fs.readFileSync(path.join(root, 'jsapi/src_s6/Video/Video.cpp'), 'utf8');
const canvasHost = fs.readFileSync(path.join(root, 'ui/src/components/video/FalconVideoCanvasHost.vue'), 'utf8');
const videoSurface = fs.readFileSync(path.join(root, 'ui/src/components/video/VideoSurface.vue'), 'utf8');
const bili = fs.readFileSync(path.join(root, 'ui/src/pages/apps/bilis.vue'), 'utf8');
const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'ui/src/app.json'), 'utf8'));

assert(hostSource.includes('libfalcon.so'), 'formal host must scope the PLT hook to Falcon');
assert(hostSource.includes('_ZN6JQuick10CanvasViewC1Ev'), 'formal host must capture CanvasView construction');
assert(hostSource.includes('_ZN6JQuick10CanvasViewD1Ev') && hostSource.includes('captureDestroyedView'), 'production hook must invalidate the captured view before Falcon destroys it');
assert(hostSource.includes('candidates_.erase') && hostSource.includes('if (view != view_) return;'), 'the destructor pass-through must remove candidates and ignore every unrelated CanvasView');
assert(hostSource.includes('selectMatchingCandidateLocked') && hostSource.includes('std::abs(candidateWidth - width_) <= 1'), 'the formal hook must bind the Canvas whose laid-out dimensions match the requested video host instead of the next constructor blindly');
assert(hostSource.includes('_ZN6JQuick10CanvasView9postFrame'), 'frames must use CanvasView::postFrame');
assert(hostSource.includes('dl_iterate_phdr') && hostSource.includes('mprotect'), 'runtime hook must inspect ELF relocations and protect RELRO');
assert(hostSource.includes('postDelayed') && hostSource.includes('800'), 'Canvas capture must have an 800ms bounded timeout');
assert(hostSource.includes('bool FalconVideoSurfaceHost::pump') && hostSource.includes('exactly like the device-proven probe'), 'frame presentation must synchronously enter postFrame from a JS bridge call');
assert(hostSource.includes('presentTaskPending_') && hostSource.includes('schedulePresentationLocked'), 'decoder arrivals must coalesce to at most one Falcon-looper presentation task');
assert(hostSource.includes('host.pump(pendingGeneration, pendingToken)'), 'producer-triggered work must reuse the generation-checked synchronous postFrame hand-off');
assert(hostSource.includes('Selection is deliberately deferred') && canvasHost.includes('self.pumpAfter = Date.now() + 48'), 'constructor capture must defer candidate selection and the self-test until Falcon finishes mounting the Canvas');
assert(hostHeader.includes('void* falconBitmap_') && hostHeader.includes('uint8_t* falconPixels_'), 'formal host must own one stable Falcon hand-off Bitmap');
assert(hostSource.includes('postFrame synchronously copies this Bitmap') && hostSource.includes('gCanvasPostFrame(view_, falconBitmap_)'), 'Falcon hand-off must follow the verified synchronous-copy postFrame contract');
assert(hostSource.includes('frameReady_') && hostSource.includes('droppedFrames_'), 'backpressure must replace a stale pending frame instead of queueing');
assert(hostSource.includes('if (presentedFrames_ > 0 && !frameReady_) return false;'), 'idle pumps must be no-ops while decoder backpressure retains only the latest ready frame');
assert(hostSource.includes('only submit genuinely new decoder frames'), 'Falcon must not synchronously recopy an unchanged Bitmap at display cadence');
assert(hostSource.includes('width_ <= 480 && height_ <= 320') && hostSource.includes('intervalNs = 41666667LL'), 'only inline-size Falcon surfaces may use the measured 24 fps UI-protection cadence');
assert(hostSource.includes('if (!inlineSurface)') && hostSource.includes('nextInlineFrameNs_ = 0'), 'fullscreen and large Falcon surfaces must remain source-rate instead of inheriting the inline cadence');
assert(!hostSource.includes('putImageData') && !hostSource.includes('base64'), 'native video frames must never cross the JS pixel path');

for (const source of [x7Video, s6Video]) {
  assert(source.includes('attachFalconSurface'), 'both native backends must expose attachFalconSurface');
  assert(source.includes('getFalconSurfaceStatus'), 'both native backends must expose surface status');
  assert(source.includes('pumpFalconSurface') && source.includes('FalconVideoSurfaceHost::instance().pump'), 'both native backends must synchronously pump Canvas frames from the JS call context');
  assert(source.includes('submitBgra'), 'both native backends must submit decoded BGRA directly to Falcon');
  assert(source.includes('"wire"') && source.includes('"attachOk"') && source.includes('JS_IsString(info[0])'), 'both firmware bridges must expose a direct string status transport when object properties are lost');
}
assert(!x7Video.includes('videorate drop-only=true'), 'formal X7 Canvas output must not impose the former fixed frame-rate branch');
assert(x7Video.includes('Falcon Canvas is the only normal video sink') && !x7Video.includes('tee name=loli_video_tee'), 'normal X7 Canvas playback must not retain a closed KMS branch that blocks preroll');
assert(x7Video.includes('max-buffers=1 drop=true sync=true'), 'X7 Canvas sink must follow source timestamps without imposing a fixed frame-rate filter');
assert(x7Video.includes('gst_sample_get_caps') && x7Video.includes('gst_structure_get_int'), 'X7 appsink must preserve and read real source dimensions for RGA host scaling');
assert(x7Video.includes('stride = nv12 ? ((width + 15) & ~15)') && !x7Video.includes('(map.size * 2U) / (static_cast<size_t>(height) * 3U)'), 'MPP NV12 stride must use horizontal alignment instead of padded total buffer height');
assert(!s6Video.includes('fps=" + std::to_string(rgbFps'), 'formal S6 Canvas output must not add a fixed fps filter');
assert(s6Video.includes('args.push_back("-re")'), 'S6 FFmpeg must follow the source clock instead of decoding network streams as fast as possible');

assert(canvasHost.includes('attachFalconSurface'), 'Vue host must arm native capture before mounting Canvas');
assert(canvasHost.indexOf('attachFalconSurface') < canvasHost.indexOf('this.canvasMounted = true'), 'capture must be armed before the Canvas is mounted');
assert(canvasHost.includes('getFalconSurfaceStatus'), 'Vue host must wait for native ready and first-frame states');
assert(canvasHost.includes('pumpFalconSurface') && canvasHost.includes('self.firstFrameEmitted ? 100 : 16'), 'Vue host must retain a fast attach pump and throttle the compatibility bridge wakeup after producer-driven presentation starts');
assert(canvasHost.includes('normalizeStatus') && canvasHost.includes("status.wire.split('|')") && canvasHost.includes('getFalconSurfaceStatus(wireIdentity)'), 'Vue host must reconstruct first-frame state from the direct string transport');
assert(canvasHost.includes('self.pumpAfter = Date.now() + 48') && canvasHost.includes('status.attached && Number(status.presentedFrames) > 0') && !canvasHost.includes('mount_grace'), 'controls and decode must wait for a delayed synchronous Canvas self-test, not constructor capture or a blind mount grace');
assert(!videoSurface.includes("state: 'mount_grace'") && !bili.includes("state: 'mount_grace'"), 'embedded and fullscreen hosts must not bypass native Canvas capture confirmation');
assert(canvasHost.includes("appendLog('video_surface'") && !canvasHost.includes('hostToken: String(status'), 'status transition diagnostics must remain low-frequency and omit host tokens');
assert(canvasHost.includes('beforeDestroy: function') && canvasHost.includes('this.detachBeforeCanvasDestroy()'), 'native submissions must stop before CanvasView destruction');
assert(!canvasHost.includes('detachAfterCanvasDestroy'), 'production host must not retain a stale CanvasView window after destruction');
assert(videoSurface.includes('<FalconVideoCanvasHost'), 'shared VideoSurface must own the standalone/fullscreen Falcon host');
assert(videoSurface.includes('falcon-inline-request'), 'embedded playback must request the Canvas located in the parent scroller');
assert(videoSurface.includes('falconFallbackFullscreen && isFullscreen && !isCviDevice'), 'X7 hole must be restricted to explicit fullscreen failure fallback');
assert(videoSurface.includes("if (this.player && typeof this.player.stop === 'function') this.player.stop()") && videoSurface.includes('this.falconPlaybackStarted = false'), 'failed inline Canvas playback must stop its decoder until explicit fullscreen fallback');
assert(hostSource.includes('submitNv12') && hostSource.includes('imresize_t'), 'X7 fast path must scale and convert NV12 into Falcon bitmaps through runtime RGA');
assert(!hostSource.includes('dlsym(handle_, "imcvtcolor_t")'), 'differently-sized RGA buffers must not use colour-only imcvtcolor');
assert(hostSource.includes("+ 3U] = 0xff"), 'RGA video pixels must be explicitly opaque for alpha-aware Falcon bitmaps');
assert(x7Video.includes('video/x-raw,format=NV12') && x7Video.includes('rgaAvailable'), 'X7 pipeline must select NV12 appsink only after the RGA self-test');
assert(!videoSurface.includes('v-if="useRgbSurface && embeddedMode'), 'production VideoSurface must not render the JS ImageData Canvas path');
assert(!videoSurface.includes('player.bindRgbSurface') && !videoSurface.includes('player.ackRgbFrame'), 'production bundle must not call the legacy JS ArrayBuffer RGB path');
assert(videoSurface.includes("backgroundColor: inline ? 'transparent' : 'rgba(0,0,0,0.68)'") && videoSurface.includes("height: inline ? '50px' : '60px'"), 'inline controls must float without an opaque full-width bar while fullscreen keeps its control bars');
assert(bili.includes('<FalconVideoCanvasHost') && bili.includes('dt-cover-wrap'), 'Bili inline Canvas must be mounted inside the detail scroller cover slot');
assert(!bili.includes('<hole v-for='), 'Bili normal playback must not punch page-root holes');

assert(!Object.prototype.hasOwnProperty.call(appConfig.pages, 'tools_falcon_video_probe'), 'probe route must not ship');
assert(!fs.existsSync(path.join(root, 'ui/src/pages/tools/falcon_video_probe.vue')), 'probe page must be removed');
assert(!fs.existsSync(path.join(root, 'jsapi/src/FalconSurfaceProbe')), 'probe-only native module must be removed');

console.log('Falcon VideoSurface formal static tests passed');
