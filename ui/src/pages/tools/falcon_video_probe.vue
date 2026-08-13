<template>
  <div class="page">
    <div class="header">
      <text class="back" @click="closePage">‹</text>
      <text class="title">Falcon 原生视频层验证</text>
      <text class="status" :style="{ color: statusColor }">{{ statusText }}</text>
    </div>

    <scroller class="content" show-scrollbar="true">
      <div class="intro-card">
        <text class="intro-title">验证目标</text>
        <text class="intro-text">动态棋盘格由 native 直接写入 Falcon CanvasView，不经过 Vue ImageData。</text>
        <text class="intro-text">上下滑动检查裁剪和位置；粉色按钮必须始终盖在动态画面上。</text>
      </div>

      <div class="surface-wrap">
        <canvas
          v-if="canvasMounted"
          ref="nativeSurfaceCanvas"
          class="native-surface"
          :width="surfaceWidth"
          :height="surfaceHeight"
        ></canvas>
        <div v-else class="native-surface placeholder">
          <text class="placeholder-text">正在挂载 Falcon CanvasView</text>
        </div>

        <div class="floating-control" @click="toggleFrames">
          <text class="floating-control-text">{{ running ? '暂停测试帧' : '继续测试帧' }}</text>
        </div>
        <div class="corner-badge">
          <text class="corner-badge-text">Vue 控件</text>
        </div>
      </div>

      <div class="metrics-card">
        <text class="metric">阶段：{{ probeStatus.stage || 'unknown' }}</text>
        <text class="metric">hook：{{ yesNo(probeStatus.hookInstalled) }}</text>
        <text class="metric">View：{{ yesNo(probeStatus.viewCaptured) }}</text>
        <text class="metric">帧：{{ probeStatus.frameCount || 0 }}</text>
        <text v-if="probeStatus.errorCategory" class="error">错误：{{ probeStatus.errorCategory }}</text>
      </div>

      <div class="scroll-test block-a"><text class="block-text">滚动测试 A</text></div>
      <div class="scroll-test block-b"><text class="block-text">继续向下滑动，原生层应随内容离屏</text></div>
      <div class="scroll-test block-c"><text class="block-text">再滑回顶部，动态画面应恢复且无残影</text></div>
      <div class="bottom-space"></div>
    </scroller>
  </div>
</template>

<script>
export default {
  data() {
    return {
      probe: null,
      probeStatus: {},
      canvasMounted: false,
      running: false,
      frameTimer: null,
      statusTimer: null,
      tick: 0,
      surfaceWidth: 300,
      surfaceHeight: 169,
    };
  },
  computed: {
    statusText() {
      if (this.probeStatus.errorCategory) return '失败：' + this.probeStatus.errorCategory;
      if (this.probeStatus.framePosted) return '原生帧已显示';
      if (this.probeStatus.viewCaptured) return 'View 已捕获';
      if (this.probeStatus.hookInstalled) return '等待 View';
      return '准备中';
    },
    statusColor() {
      if (this.probeStatus.errorCategory) return '#ff5d73';
      if (this.probeStatus.framePosted) return '#54d98c';
      return '#ffd166';
    },
  },
  mounted() {
    this.startProbe();
  },
  beforeDestroy() {
    this.shutdownProbe();
  },
  methods: {
    resolveProbe() {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      var exported = M && (M.FalconSurfaceProbe || (M.default && M.default.FalconSurfaceProbe));
      if (!exported) return null;
      if (typeof exported.arm === 'function') return exported;
      if (typeof exported === 'function') {
        try {
          var instance = new exported();
          if (instance && typeof instance.arm === 'function') return instance;
        } catch (e) {}
      }
      return null;
    },
    startProbe() {
      this.probe = this.resolveProbe();
      if (!this.probe || typeof this.probe.arm !== 'function') {
        this.probeStatus = { stage: 'error', errorCategory: 'probe_bridge_unavailable' };
        return;
      }
      try {
        var armed = this.probe.arm({ width: this.surfaceWidth, height: this.surfaceHeight }) || {};
        this.probeStatus = armed;
        if (!armed.ok) return;
        this.canvasMounted = true;
        this.$nextTick(() => {
          this.running = true;
          this.frameTimer = setInterval(() => this.postFrame(), 50);
          this.statusTimer = setInterval(() => this.refreshStatus(), 250);
          setTimeout(() => this.postFrame(), 80);
        });
      } catch (e) {
        this.probeStatus = { stage: 'error', errorCategory: 'probe_start_exception' };
      }
    },
    postFrame() {
      if (!this.running || !this.probe) return;
      try {
        this.tick += 1;
        var posted = this.probe.postPatternFrame(this.tick);
        if (posted === false) {
          var nativeStatus = this.probe.getStatus ? (this.probe.getStatus() || {}) : {};
          this.running = false;
          this.probeStatus = nativeStatus;
          if (!this.probeStatus.errorCategory) this.probeStatus.errorCategory = 'post_frame_rejected';
        }
      } catch (e) {
        this.running = false;
        var status = {};
        try { status = this.probe.getStatus ? (this.probe.getStatus() || {}) : {}; } catch (ignored) {}
        status.stage = status.stage || 'error';
        status.errorCategory = status.errorCategory || ('post_frame_exception_' + String(e && e.message ? e.message : e).slice(0, 80));
        this.probeStatus = status;
      }
    },
    refreshStatus() {
      if (!this.probe || typeof this.probe.getStatus !== 'function') return;
      try { this.probeStatus = this.probe.getStatus() || {}; } catch (e) {}
    },
    toggleFrames() {
      this.running = !this.running;
      if (this.running) this.postFrame();
    },
    shutdownProbe() {
      if (this.frameTimer) clearInterval(this.frameTimer);
      if (this.statusTimer) clearInterval(this.statusTimer);
      this.frameTimer = null;
      this.statusTimer = null;
      this.running = false;
      try { if (this.probe && this.probe.stop) this.probe.stop(); } catch (e) {}
      this.canvasMounted = false;
    },
    closePage() {
      this.shutdownProbe();
      try {
        if (this.$falcon && this.$falcon.finish) this.$falcon.finish();
        else if (this.$router && this.$router.back) this.$router.back();
      } catch (e) {}
    },
    yesNo(value) { return value ? '是' : '否'; },
  },
};
</script>

<style scoped>
.page { width: 100%; height: 100%; background-color: #10131a; }
.header { height: 50px; flex-direction: row; align-items: center; background-color: #1a1f2a; padding-left: 10px; padding-right: 12px; }
.back { width: 42px; font-size: 40px; line-height: 44px; color: #ffffff; }
.title { flex: 1; font-size: 20px; color: #ffffff; }
.status { font-size: 15px; }
.content { flex: 1; padding: 10px; }
.intro-card, .metrics-card { padding: 12px; border-radius: 10px; background-color: #1d2430; margin-bottom: 12px; }
.intro-title { color: #ffffff; font-size: 18px; margin-bottom: 7px; }
.intro-text { color: #b9c3d4; font-size: 14px; line-height: 21px; }
.surface-wrap { width: 300px; height: 169px; position: relative; background-color: #000000; border-radius: 8px; overflow: hidden; margin-bottom: 12px; }
.native-surface { width: 300px; height: 169px; background-color: #03070c; }
.placeholder { align-items: center; justify-content: center; }
.placeholder-text { color: #8d98aa; font-size: 14px; }
.floating-control { position: absolute; left: 90px; top: 64px; width: 120px; height: 40px; border-radius: 20px; background-color: rgba(255, 64, 129, 0.92); align-items: center; justify-content: center; }
.floating-control-text { color: #ffffff; font-size: 15px; }
.corner-badge { position: absolute; right: 7px; top: 7px; width: 76px; height: 26px; border-radius: 13px; background-color: rgba(0, 0, 0, 0.78); align-items: center; justify-content: center; }
.corner-badge-text { color: #ffffff; font-size: 12px; }
.metric { color: #d7deea; font-size: 14px; line-height: 22px; }
.error { color: #ff6b7e; font-size: 14px; line-height: 22px; }
.scroll-test { height: 110px; border-radius: 10px; margin-bottom: 12px; align-items: center; justify-content: center; }
.block-a { background-color: #263a5b; }
.block-b { background-color: #305c4f; }
.block-c { background-color: #65405d; }
.block-text { color: #ffffff; font-size: 17px; }
.bottom-space { height: 180px; }
</style>
