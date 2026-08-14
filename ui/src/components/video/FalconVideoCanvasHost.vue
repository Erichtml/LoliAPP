<template>
  <canvas
    v-if="canvasMounted && captureMove"
    ref="surfaceCanvas"
    class="falcon-video-canvas"
    :style="canvasStyle"
    :width="surfaceWidth"
    :height="surfaceHeight"
    @click="forwardClick('click', $event)"
    @tap="forwardClick('tap', $event)"
    @touchstart="forwardTouch('down', $event)"
    @touchmove="forwardTouch('move', $event)"
    @touchend="forwardTouch('up', $event)"
    @touchcancel="forwardTouch('cancel', $event)"
  ></canvas>
  <canvas
    v-else-if="canvasMounted"
    ref="surfaceCanvas"
    class="falcon-video-canvas"
    :style="canvasStyle"
    :width="surfaceWidth"
    :height="surfaceHeight"
    @click="forwardClick('click', $event)"
    @tap="forwardClick('tap', $event)"
    @touchstart="forwardTouch('down', $event)"
    @touchend="forwardTouch('up', $event)"
    @touchcancel="forwardTouch('cancel', $event)"
  ></canvas>
</template>

<script>
function bridgeVideo() {
  try {
    var moduleValue = require('bridge');
    if (moduleValue && moduleValue.Video) return moduleValue.Video;
  } catch (e) {}
  try {
    if (typeof bridge !== 'undefined' && bridge.Video) return bridge.Video;
  } catch (e2) {}
  return null;
}

export default {
  name: 'FalconVideoCanvasHost',
  props: {
    generation: { type: Number, required: true },
    hostToken: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    visible: { type: Boolean, default: true },
    // Falcon's CanvasView consumes parent-scroller MOVE events when a
    // touchmove listener is registered. Inline Bili playback therefore uses
    // DOWN/UP only; fullscreen and standalone surfaces retain continuous
    // MOVE for seek/brightness/volume gestures.
    captureMove: { type: Boolean, default: true },
    canvasStyle: { type: Object, default: function () { return {}; } }
  },
  data: function () {
    return {
      player: null,
      canvasMounted: false,
      pollTimer: null,
      readyEmitted: false,
      firstFrameEmitted: false,
      destroyedHost: false,
      attached: false,
      pumpAfter: 0,
      lastRecordedStatus: '',
      nextStatusPollAt: 0,
      nextPerfLogAt: 0,
      perfBaseline: null
    };
  },
  computed: {
    surfaceWidth: function () {
      // Falcon Canvas backing pixels must match the DOM width attribute
      // exactly. Decoder source formats can remain even-sized independently.
      return Math.max(2, Math.floor(Number(this.width) || 2));
    },
    surfaceHeight: function () {
      // Do not silently turn the common 300x169 inline host into 300x168.
      // The device-proven postFrame probe uses the exact odd backing height.
      return Math.max(2, Math.floor(Number(this.height) || 2));
    }
  },
  watch: {
    width: function () { this.updateSurface(); },
    height: function () { this.updateSurface(); },
    visible: function () { this.updateSurface(); }
  },
  mounted: function () {
    this.armAndMount();
  },
  beforeDestroy: function () {
    this.destroyedHost = true;
    this.stopPolling();
    // Stop native submissions before Vue starts destroying CanvasView. Falcon
    // synchronously copies postFrame input into its own backing Bitmap, so the
    // hand-off Bitmap can be released now. Waiting until `destroyed` leaves a
    // real window where a queued frame can call a stale CanvasView pointer.
    this.detachBeforeCanvasDestroy();
  },
  methods: {
    forwardClick: function (type, event) {
      this.$emit('surface-click', { type: type, event: event });
    },
    forwardTouch: function (phase, event) {
      this.$emit('surface-touch', { phase: phase, event: event });
    },
    armAndMount: function () {
      this.player = bridgeVideo();
      if (!this.player || typeof this.player.attachFalconSurface !== 'function') {
        this.emitError('surface_api_missing');
        return;
      }
      var result = null;
      try {
        var attachGeneration = Math.max(1, Number(this.generation) || 1);
        var attachToken = String(this.hostToken || '');
        // These two Falcon firmware lines lose enumerable properties when a
        // plain JS object crosses the native-module trampoline.  The bridge
        // keeps accepting the documented object form, while the production
        // host uses the equivalent scalar compatibility overload.
        result = this.player.attachFalconSurface('v1:' + attachGeneration + ':' + attachToken + ':' + this.surfaceWidth + ':' + this.surfaceHeight);
      } catch (e) {
        this.emitError('attach_exception');
        return;
      }
      result = this.normalizeStatus(result);
      if (!result || (result.ok !== true && result.attachOk !== '1' && result.state !== 'waiting_for_canvas' && result.state !== 'ready' && result.state !== 'first_frame')) {
        this.emitError(String(result && result.errorCategory || 'attach_failed'));
        return;
      }
      this.attached = true;
      // The native constructor hook is already armed.  Mounting this single
      // Canvas on the following Vue turn makes it the only eligible capture.
      this.canvasMounted = true;
      var self = this;
      this.$nextTick(function () {
        if (self.destroyedHost) return;
        // The device-proven probe first posted a frame roughly 50 ms after
        // mounting. nextTick alone is too early on Falcon: CanvasView can be
        // constructed but not yet connected to its drawing tree.
        self.pumpAfter = Date.now() + 48;
        self.startPolling();
      });
    },
    startPolling: function () {
      this.stopPolling();
      var self = this;
      this.pollStatus();
      // This timer only asks native to synchronously hand the latest prepared
      // Bitmap to CanvasView. Pixels never cross JS, and idle pumps are no-ops.
      // A display-frame cadence preserves the source rate without building a
      // queue; decoder-side latest-frame-wins backpressure remains authoritative.
      // Decoder arrivals schedule a coalesced native task on Falcon's owning
      // looper. Keep this display-cadence pump as a bounded compatibility
      // fallback for firmware that rejects producer-triggered looper work.
      var schedule = function () {
        if (self.destroyedHost) return;
        // Before the first frame, preserve the probe-proven display cadence.
        // Afterwards decoder arrivals already schedule a coalesced native
        // Falcon-looper task, so a 100 ms compatibility pump is sufficient.
        // Avoiding a 60 Hz JS/native bridge call materially improves controls
        // and scrolling without limiting decoder-side presentation cadence.
        var delay = self.firstFrameEmitted ? 100 : 16;
        self.pollTimer = setTimeout(function () {
          self.pollTimer = null;
          self.pollStatus();
          schedule();
        }, delay);
      };
      schedule();
    },
    stopPolling: function () {
      if (this.pollTimer) clearTimeout(this.pollTimer);
      this.pollTimer = null;
    },
    pollStatus: function () {
      if (this.destroyedHost || !this.player || typeof this.player.getFalconSurfaceStatus !== 'function') return;
      var status = null;
      var now = Date.now();
      var presented = false;
      try {
        var wireIdentity = 'v1:' + Math.max(1, Number(this.generation) || 1) + ':' + String(this.hostToken || '');
        if (now >= this.pumpAfter && typeof this.player.pumpFalconSurface === 'function') {
          presented = this.player.pumpFalconSurface(wireIdentity) === true;
        }
        // A full status string crosses the native bridge and is parsed into a
        // JS object. Poll quickly until the first real frame is confirmed.
        // Afterwards a successful presentation must not force another bridge
        // round-trip on every source frame; the 250 ms health cadence is
        // sufficient for errors and low-frequency performance counters.
        if (this.firstFrameEmitted && now < this.nextStatusPollAt) return;
        if (!this.firstFrameEmitted && !presented && now < this.nextStatusPollAt) return;
        this.nextStatusPollAt = now + (this.readyEmitted ? 250 : 50);
        status = this.player.getFalconSurfaceStatus(wireIdentity);
      } catch (e) {
        this.emitError('status_exception');
        return;
      }
      status = this.normalizeStatus(status);
      this.recordStatusTransition(status);
      this.recordPerformance(status, now);
      if (!status || Number(status.generation) !== Math.max(1, Number(this.generation) || 1)) return;
      if (status.hostToken && String(status.hostToken) !== String(this.hostToken || '')) return;
      if (status.state === 'error') {
        this.emitError(String(status.errorCategory || 'surface_error'));
        return;
      }
      // `attached` only proves that the constructor hook captured a View.
      // Require the opaque-black self-test post to complete synchronously
      // before starting a decoder against this host.
      if (status.attached && Number(status.presentedFrames) > 0 && !this.readyEmitted) {
        this.readyEmitted = true;
        this.$emit('ready', this.statusPayload(status));
      }
      if (status.firstFrame && !this.firstFrameEmitted) {
        this.firstFrameEmitted = true;
        this.$emit('first-frame', this.statusPayload(status));
      }
    },
    normalizeStatus: function (status) {
      if (typeof status === 'string') status = { wire: status };
      if (!status || typeof status !== 'object') return status;
      if (typeof status.wire !== 'string' || status.wire.indexOf('v1|') !== 0) return status;
      var parts = status.wire.split('|');
      if (parts.length < 14) return status;
      var parsed = {};
      var key;
      for (key in status) parsed[key] = status[key];
      parsed.generation = Number(parts[1]) || 0;
      parsed.hostToken = parts[2] || '';
      parsed.state = parts[3] || '';
      parsed.attached = parts[4] === '1';
      parsed.firstFrame = parts[5] === '1';
      parsed.outputWidth = Number(parts[6]) || 0;
      parsed.outputHeight = Number(parts[7]) || 0;
      parsed.sourceWidth = Number(parts[8]) || 0;
      parsed.sourceHeight = Number(parts[9]) || 0;
      parsed.convertedFrames = Number(parts[10]) || 0;
      parsed.presentedFrames = Number(parts[11]) || 0;
      parsed.droppedFrames = Number(parts[12]) || 0;
      parsed.errorCategory = parts[13] || parsed.errorCategory || '';
      parsed.pullRunning = parts[14] === '1';
      parsed.sinkFound = parts[15] === '1';
      parsed.pulledSamples = Number(parts[16]) || 0;
      parsed.mappedFrames = Number(parts[17]) || 0;
      parsed.viewWidth = Number(parts[18]) || 0;
      parsed.viewHeight = Number(parts[19]) || 0;
      parsed.sampledNonBlack = Number(parts[20]) || 0;
      parsed.sampledOpaque = Number(parts[21]) || 0;
      parsed.candidateDimensions = String(parts[22] || '');
      parsed.viewHasBitmap = parts[23] === '1';
      parsed.viewDrawn = parts[24] === '1';
      return parsed;
    },
    recordStatusTransition: function (status) {
      if (!status) return;
      var key = [String(status.state || ''), status.attached ? 1 : 0, status.firstFrame ? 1 : 0,
        Number(status.pulledSamples) > 0 ? 1 : 0, Number(status.mappedFrames) > 0 ? 1 : 0].join(':');
      if (key === this.lastRecordedStatus) return;
      this.lastRecordedStatus = key;
      try {
        var moduleValue = require('bridge');
        var Dbase = moduleValue && (moduleValue.Datas || moduleValue.Dbase);
        if (!Dbase || typeof Dbase.appendLog !== 'function') return;
        Dbase.appendLog('video_surface', JSON.stringify({
          stage: 'falcon_status',
          state: String(status.state || 'unknown').slice(0, 24),
          attached: !!status.attached,
          firstFrame: !!status.firstFrame,
          output: [Math.max(0, Number(status.outputWidth) || 0), Math.max(0, Number(status.outputHeight) || 0)],
          view: [Math.max(0, Number(status.viewWidth) || 0), Math.max(0, Number(status.viewHeight) || 0)],
          pixels: [Math.max(0, Number(status.sampledNonBlack) || 0), Math.max(0, Number(status.sampledOpaque) || 0)],
          candidates: String(status.candidateDimensions || '').slice(0, 160),
          viewState: [status.viewHasBitmap ? 1 : 0, status.viewDrawn ? 1 : 0],
          presented: Math.max(0, Number(status.presentedFrames) || 0),
          dropped: Math.max(0, Number(status.droppedFrames) || 0),
          pull: [status.pullRunning ? 1 : 0, status.sinkFound ? 1 : 0,
            Math.max(0, Number(status.pulledSamples) || 0), Math.max(0, Number(status.mappedFrames) || 0)]
        }));
      } catch (ignore) {}
    },
    recordPerformance: function (status, now) {
      if (!status || !status.firstFrame) return;
      now = Number(now) || Date.now();
      var current = {
        at: now,
        pulled: Math.max(0, Number(status.pulledSamples) || 0),
        converted: Math.max(0, Number(status.convertedFrames) || 0),
        presented: Math.max(0, Number(status.presentedFrames) || 0),
        dropped: Math.max(0, Number(status.droppedFrames) || 0)
      };
      if (!this.perfBaseline) {
        this.perfBaseline = current;
        this.nextPerfLogAt = now + 2000;
        return;
      }
      if (now < this.nextPerfLogAt) return;
      var elapsed = Math.max(1, now - this.perfBaseline.at);
      var rate = function (value, oldValue) {
        return Math.max(0, Math.round((value - oldValue) * 10000 / elapsed) / 10);
      };
      try {
        var moduleValue = require('bridge');
        var Dbase = moduleValue && (moduleValue.Datas || moduleValue.Dbase);
        if (Dbase && typeof Dbase.appendLog === 'function') {
          Dbase.appendLog('video_surface', JSON.stringify({
            stage: 'falcon_perf',
            intervalMs: elapsed,
            fps: [rate(current.pulled, this.perfBaseline.pulled),
              rate(current.converted, this.perfBaseline.converted),
              rate(current.presented, this.perfBaseline.presented)],
            droppedDelta: Math.max(0, current.dropped - this.perfBaseline.dropped),
            viewDrawn: !!status.viewDrawn
          }));
        }
      } catch (ignore) {}
      this.perfBaseline = current;
      this.nextPerfLogAt = now + 2000;
    },
    statusPayload: function (status) {
      return {
        generation: Math.max(1, Number(this.generation) || 1),
        hostToken: String(this.hostToken || ''),
        width: this.surfaceWidth,
        height: this.surfaceHeight,
        status: status || {}
      };
    },
    updateSurface: function () {
      if (!this.attached || !this.player || typeof this.player.updateFalconSurface !== 'function') return false;
      try {
        var updateGeneration = Math.max(1, Number(this.generation) || 1);
        var updateToken = String(this.hostToken || '');
        return this.player.updateFalconSurface('v1:' + updateGeneration + ':' + updateToken + ':' + this.surfaceWidth + ':' + this.surfaceHeight + ':' + (this.visible !== false ? 1 : 0)) === true;
      } catch (e) { return false; }
    },
    emitError: function (category) {
      this.stopPolling();
      this.$emit('error', {
        generation: Math.max(1, Number(this.generation) || 1),
        hostToken: String(this.hostToken || ''),
        category: String(category || 'surface_error').slice(0, 48)
      });
    },
    detachBeforeCanvasDestroy: function () {
      if (!this.attached || !this.player || typeof this.player.detachFalconSurface !== 'function') return;
      try {
        var detachGeneration = Math.max(1, Number(this.generation) || 1);
        var detachToken = String(this.hostToken || '');
        this.player.detachFalconSurface('v1:' + detachGeneration + ':' + detachToken);
      } catch (e) {}
      this.attached = false;
    }
  }
};
</script>

<style scoped>
.falcon-video-canvas {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background-color: #000000;
}
</style>
