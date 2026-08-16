'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative));
const text = relative => read(relative).toString('utf8');
const sha = body => crypto.createHash('sha256').update(body).digest('hex');
const manifest = JSON.parse(text('vcodec/s6/manifest.json'));

assert.strictEqual(manifest.moduleVersion, '0.6.0');
assert.strictEqual(manifest.kernelRelease, '4.19.164-tag--g98c5e35349c5');
assert.strictEqual(manifest.boardModel, 'Cvitek Cv1826 for Youdao Plum V0 version');
assert.strictEqual(manifest.moduleVermagic,
  '4.19.164-tag--g98c5e35349c5 SMP preempt mod_unload ARMv7 p2v8');
for (const file of manifest.files) {
  const body = read(`vcodec/s6/${file.path}`);
  assert.strictEqual(body.length, file.size, `${file.path} size`);
  assert.strictEqual(sha(body), file.sha256, `${file.path} sha256`);
}
assert.strictEqual(sha(read('vcodec/s6/cv182x_vcodec_compat.ko')),
  '96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b');

const worker = text('tools/s6_vpu/s6_vdec_worker.cpp');
assert(worker.includes('VIDEO_MODE_FRAME'));
assert(worker.includes('stream.end_of_frame = sender.frameMode ? 1 : 0'));
assert(worker.includes('eos.end_of_stream = 1'));
assert(worker.includes('frame.phys_addr[1] ? frame.phys_addr[1]'));
assert(worker.includes('frame_cache_invalidate='));
assert(worker.includes('api.sys_invalidate_cache(frame.phys_addr[0], y'));
assert(worker.includes('CVI_SYS_MmapCache'));
assert(worker.includes('CVI_SYS_IonInvalidateCache'));
assert(worker.includes('enqueueLatest'));
assert(worker.includes('outputMain'));
assert(worker.includes('kMaxPendingFrames = 12'));
assert(worker.includes('submissionAheadLimit'));
assert(worker.includes('return sender.maxSubmittedAhead'));
assert(!worker.includes('std::max<uint32_t>(sender.maxSubmittedAhead, 24U)'),
  'fixed startup burst must not overfill the CV1826 display queue');
assert(worker.includes('kRetainSafetyFrames = 256'));
assert(worker.includes('waitForSubmissionRoom'));
assert(worker.includes('stagnantPolls >= 100U'));
assert(worker.includes('--send-interval-us'));
assert(worker.includes('sender.sendIntervalUs'));
assert(worker.includes('--no-chroma-repair'));
assert(worker.includes('--hold-core-clock'));
assert(worker.includes('clock_hold=acquire'));
assert(worker.includes('emitChromaFrame'));
assert(worker.includes('interpolateChroma'));
assert(worker.includes('parseAccessUnitPictureKind'));
assert(worker.includes('sliceType % 5U == 1U'));
assert(worker.includes('struct PictureOrderState'));
assert(worker.includes('takeDisplayPictureKind(sender,'));
assert(worker.includes('kind == PICTURE_B'));
assert(worker.includes('const bool suspect = sameGeometry && heuristicSuspect'));
assert(worker.includes('highUPermille >= 4U || highVPermille >= 4U'));
assert(worker.includes('globalMagentaBias'));
assert(worker.includes('repairReferenceChroma'));
assert(worker.includes('localizedPairs += repairReferenceChroma'));
assert(worker.includes('std::abs(deltaU) + std::abs(deltaV) >= 48'));
assert(worker.includes('chromaMeanAbsDistance'));
assert(worker.includes('trustedDistance > 18U'));
assert(worker.includes('candidateDistance <= 10U'));
assert(worker.includes('chromaHasGridArtifact'));
assert(worker.includes('chromaHasLocalizedCommonModeArtifact'));
assert(worker.includes('hits * 100U >= samples * 30U'));
assert(worker.includes('strongColumns >= 10U'));
assert(worker.includes('strongRows >= 2U'));
assert(worker.includes('FramePacket oldest = std::move(repair.pending.front())'));
assert(worker.includes('SENDER_CLEAN_EOF'));
assert(worker.includes('consecutiveCopyFailures'));
assert(worker.includes('api.release_frame(kChannel, &info);'));
assert(worker.indexOf('api.release_frame(kChannel, &info);') < worker.indexOf('emitChromaFrame(output, chromaRepair'),
  'VDEC frame ownership must be released before the potentially backpressured display handoff');
assert(!worker.includes('insmod -f'));
assert(!worker.includes('system('));
assert(worker.includes('PR_SET_PDEATHSIG'));
assert(worker.includes('loli_cvi_sys_guard_is_preempting'));
assert(worker.includes('media_guard_active=1'));
assert(worker.includes('/tmp/loli-s6-vdec.owner'));
assert(!worker.includes('dlclose(api.handles'));
assert(worker.includes('A compatible-looking module without our managed marker'));
assert(worker.includes('/tmp/loli-s6-vdec.managed'));
assert(worker.includes('writeMarker(kOwnerMarker'));
assert(!worker.includes('SYS_delete_module'));

const bridge = text('jsapi/src_s6/Video/Video.cpp');
assert(bridge.includes('decoderBackend_ = "cvi-vdec"'));
assert(bridge.includes('h264_mp4toannexb,h264_metadata=aud=insert'));
assert(bridge.includes('submitNv12Planes'));
assert(bridge.includes('vctx_.vpuPid'));
assert(!/vpuPid[^\n]*SIGSTOP/.test(bridge), 'pause must never SIGSTOP the vendor VPU worker');
assert(!/vpuPid[^\n]*SIGCONT/.test(bridge), 'resume must not depend on resuming a frozen VPU worker');
assert(!/renderPaused_\.load\(\)\)\s*\{\s*usleep\([^\n]+continue/.test(bridge),
  'render thread must keep draining VPU output while paused');
assert(bridge.includes('const bool framePaused = renderPaused_.load()'),
  'paused render path must drain frames without presenting them');
assert(bridge.includes('cv1826-vcodec-compat-0.6.0'));
assert(bridge.includes('96e13aa0c240152c6ac25ff52605482db8d1dacd64984c4f321c39c7ed29f61b'));
assert(bridge.includes('unsupported_codec'));
assert(bridge.includes('frame_timeout'));
assert(bridge.includes('VPU first frame ready'));
assert(bridge.includes('releaseS6VpuOwnership'));
assert(bridge.includes('Keep the verified module resident'));
assert(!bridge.includes('SYS_delete_module'));
assert(bridge.includes('setSourceInfo'));
assert(bridge.includes('const bool usedSourceHint'));
assert(bridge.includes('usedSourceHint ? "hint"'));
assert(bridge.includes('software_fallback=refused'));
assert(bridge.includes('Do not synchronously wait for a network first frame'));
assert(!bridge.includes('VPU first frame unavailable; falling back to software'));
assert(!bridge.includes('struct pollfd firstFramePoll'));
assert(bridge.includes('usedLocalProxyProbe'));
assert(bridge.includes('manifestFileMatches'));
assert(bridge.includes('sha256File(sourceWorker'));
assert(bridge.includes('copiedWorkerSha != workerSha'));
assert(bridge.includes('s6VpuWorkerExitCategory'));
assert(bridge.includes('vpuFailureCategory = "resource_corrupt"'));
assert(!bridge.includes('s6VpuExperimentEnabled'));
assert(!bridge.includes('/tmp/loli-s6-vpu-enable'));
assert(!bridge.includes('vpu_safety_disabled'));

const moduleSource = text('vcodec/s6/source/cv182x_vcodec_compat.c');
assert(moduleSource.includes('shared_memory_lifetime=module'));
assert(!moduleSource.includes('free_shared_memory_if_idle'));

const bili = text('ui/src/pages/apps/bilis.vue');
assert(bili.includes('extractVideoSourceInfo'));
assert(bili.includes('sourceInfo: sourceInfo || null'));
assert(bili.includes("if (!codec) codec = 'h264'"));
assert(bili.includes('if (width < 16) width = 640'));
assert(bili.includes('if (height < 16) height = 360'));

const surface = text('ui/src/components/video/VideoSurface.vue');
assert(surface.includes("typeof this.player.setSourceInfo === 'function'"));

const x7Bridge = text('jsapi/src/Video/Video.cpp');
assert(x7Bridge.includes('void VideoBridge::setSourceInfo'));
assert(x7Bridge.includes('never probes or loads S6 resources'));

const falcon = text('jsapi/src/FalconVideoSurface/FalconVideoSurfaceHost.cpp');
assert(falcon.includes('submitNv12Planes'));
assert(falcon.includes('std::try_to_lock'));
assert(falcon.includes('const int uu ='));

const pack = text('tools/patch_aiot_toolchain.js');
assert(pack.includes("requestedNativeTarget === 's6'"));
assert(pack.includes("'vcodec', 's6'"));
assert(pack.includes('X7 deliberately carries no CV1826'));

console.log('S6 VPU resource, worker, pipeline and packaging tests passed');
