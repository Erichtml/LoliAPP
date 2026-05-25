<template>
  <div class="page">

    <!-- fb0 视频层（底层） -->
    <hole class="video-hole" />

    <!-- 夜间模式遮罩 -->
    <div class="dark-overlay" v-if="isDarkMode"></div>

    <!-- 触摸区（点击显隐控制栏） -->
    <div class="tap-area" @click="onScreenTap"></div>

    <!-- 左侧竖向进度条面板 -->
    <div class="left-bar">
      <div class="jump-btn" @click="jump(-60)">
        <text class="jump-txt">-1分</text>
      </div>
      <div class="jump-btn" @click="jump(-10)">
        <text class="jump-txt">-10秒</text>
      </div>
      <text class="time-text">{{ fmt(currentTime) }}</text>
      <div class="v-bar-wrap">
        <div v-if="hasKnownDuration" class="v-bar-track">
          <div class="v-bar-fill" :style="{height: progressPct + '%'}"></div>
        </div>
        <div v-if="!hasKnownDuration" class="v-bar-track">
          <div class="v-bar-fill stream-fill" :style="{height: streamProgressPct + '%'}"></div>
        </div>
      </div>
      <text class="time-text">{{ hasKnownDuration ? fmt(totalDuration) : '--:--' }}</text>
      <div class="jump-btn" @click="jump(10)">
        <text class="jump-txt">+10秒</text>
      </div>
      <div class="jump-btn" @click="jump(60)">
        <text class="jump-txt">+1分</text>
      </div>
    </div>

    <!-- 右侧控制面板 -->
    <div class="side-panel" v-if="showControls">
      <div class="side-btn" @click="toggleMute">
        <text class="side-icon">{{ muted ? '静音' : '开声' }}</text>
      </div>
      <div class="side-btn" @click="togglePlay">
        <text class="side-icon">{{ isPlaying ? '暂停' : '播放' }}</text>
      </div>
      <div class="side-btn" @click="toggleRotation">
        <text class="side-icon">{{ isLandscape ? '横屏' : '竖屏' }}</text>
      </div>
      <div class="side-btn" @click="toggleScaleMode">
        <text class="side-icon">{{ keepAspect ? '比例' : '拉伸' }}</text>
      </div>
      <div class="side-btn" @click="cycleSpeed">
        <text class="side-icon">{{ speedLabel }}</text>
      </div>
      <div class="side-btn" @click="toggleNightMode">
        <text class="side-icon" :style="isDarkMode ? { color: '#FF6699' } : {}">{{ isDarkMode ? '夜间' : '正常' }}</text>
      </div>
      <div class="side-btn back-btn" @click="goBack">
        <text class="side-icon">返回</text>
      </div>
    </div>

  </div>
</template>

<script>
var SPEEDS = [0.5, 1.0, 1.25, 1.5, 2.0];
var SPEED_LABELS = ['0.5x', '1x', '1.25x', '1.5x', '2x'];

export default {
  name: 'video',
  data() {
    return {
      player: null,
      isPlaying: false,
      muted: true,
      isLandscape: true,
      keepAspect: true,
      speedIdx: 1,
      currentTime: 0,
      totalDuration: 0,
      showControls: true,
      isDarkMode: false,
      videoPath: '',
      audioPath: '',
      videoTitle: '',
      updateTimer: null
    };
  },

  computed: {
    speedLabel() { return SPEED_LABELS[this.speedIdx]; },
    hasKnownDuration() { return this.totalDuration > 5000; },
    progressPct() {
      if (!this.totalDuration || this.totalDuration <= 0) return 0;
      return Math.min(100, Math.max(0, (this.currentTime / this.totalDuration) * 100));
    },
    streamProgressPct() {
      if (this.hasKnownDuration) return 0;
      var sec = Math.floor((this.currentTime || 0) / 1000);
      return Math.min(80, (sec % 120) / 120 * 80);
    }
  },

  mounted() {
    this.videoPath  = this.getVideoPath();
    this.audioPath  = this.getAudioPath();
    this.videoTitle = this.getVideoTitle();
    var self = this;
    setTimeout(function() { self.initPlayer(); }, 400);
  },

  beforeDestroy() { this.cleanup(); },

  methods: {
    onShow() {},

    getVideoPath() {
      try {
        if (this.$page && this.$page.options && this.$page.options.path)
          return this.$page.options.path;
        if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path)
          return this.$page.loadOptions.path;
      } catch (e) {}
      return '';
    },

    getAudioPath() {
      try {
        if (this.$page && this.$page.options && this.$page.options.audio)
          return this.$page.options.audio;
        if (this.$page && this.$page.loadOptions && this.$page.loadOptions.audio)
          return this.$page.loadOptions.audio;
      } catch (e) {}
      return '';
    },

    getVideoTitle() {
      try {
        if (this.$page && this.$page.options && this.$page.options.title)
          return this.$page.options.title;
        if (this.$page && this.$page.loadOptions && this.$page.loadOptions.title)
          return this.$page.loadOptions.title;
      } catch (e) {}
      return '';
    },

    splitCombinedUrl: function(path) {
      var SEP = '|||';
      var idx = path.indexOf(SEP);
      if (idx >= 0) {
        return { vurl: path.substring(0, idx).trim(), aurl: path.substring(idx + SEP.length).trim() };
      }
      return null;
    },

    log: function(msg) {
      var line = new Date().toISOString() + ' [Video] ' + msg + '\n';
      console.log(msg);
      try {
        var B = require('bridge');
        if (B && B.Shell) {
          var escaped = line.replace(/'/g, "'\\''");
          B.Shell.exec("mkdir -p /userdata/applog && printf '%s' '" + escaped + "' >> /userdata/applog/loli_s6_dev.txt");
        }
      } catch (e) {}
    },

    initPlayer() {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (!M || !M.Video) {
        this.log('initPlayer 失败: bridge.Video 不可用');
        return;
      }
      this.player = M.Video;
      if (!this.videoPath) {
        this.log('initPlayer 失败: videoPath 为空');
        return;
      }

      this.log('initPlayer: ' + this.videoPath + (this.audioPath ? ' (含独立音轨)' : ''));

      var combined = this.splitCombinedUrl(this.videoPath);
      if (combined) {
        this.videoPath = combined.vurl;
        if (!this.audioPath) this.audioPath = combined.aurl;
      }

      try { this.player.setMuted(this.muted ? 1 : 0); } catch (e) {}
      this.totalDuration = 0;
      this.currentTime   = 0;
      try { this.player.setRotate(this.isLandscape ? 1 : 0); } catch (e) {}
      try { this.player.setScaleMode(this.keepAspect ? 1 : 0); } catch (e) {}

      if (this.audioPath) {
        try { this.player.setAudioTrack(this.audioPath); } catch (e) {}
      } else {
        try { this.player.setAudioTrack(''); } catch (e) {}
      }

      var ok = false;
      try { ok = this.player.play(this.videoPath, 0, 0, 0, 0); } catch (e) {
        this.log('play 异常: ' + String(e));
      }

      if (ok) {
        this.isPlaying = true;
        this.startUpdateTimer();
        this.log('play 成功');
      } else {
        this.log('play 返回 false');
      }
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (!self.player) return;
        try {
          var info = self.player.getInfo();
          if (info) {
            if (typeof info.position === 'number') self.currentTime = info.position;
            if (typeof info.duration === 'number' && info.duration > 0)
              self.totalDuration = info.duration;
          }
        } catch (e) {}
      }, 500);
    },

    onScreenTap() { this.showControls = !this.showControls; },
    toggleNightMode() { this.isDarkMode = !this.isDarkMode; },

    toggleMute() {
      this.muted = !this.muted;
      if (this.player) { try { this.player.setMuted(this.muted ? 1 : 0); } catch (e) {} }
    },

    togglePlay() {
      if (!this.player) return;
      try {
        if (this.isPlaying) { this.player.pause(); }
        else { this.player.resume(); }
        this.isPlaying = !this.isPlaying;
      } catch (e) {}
    },

    toggleRotation() {
      this.isLandscape = !this.isLandscape;
      if (!this.player) return;
      try { this.player.setRotate(this.isLandscape ? 1 : 0); } catch (e) {}
    },

    toggleScaleMode() {
      this.keepAspect = !this.keepAspect;
      if (!this.player) return;
      try { this.player.setScaleMode(this.keepAspect ? 1 : 0); } catch (e) {}
    },

    cycleSpeed() {
      this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
      if (!this.player) return;
      try { this.player.setSpeed(SPEEDS[this.speedIdx]); } catch (e) {}
    },

    jump(offsetSec) {
      if (!this.player) return;
      var t = this.currentTime + offsetSec * 1000;
      if (t < 0) t = 0;
      if (this.totalDuration > 0 && t > this.totalDuration) t = this.totalDuration;
      try { this.player.seek(t); this.currentTime = t; } catch (e) {}
    },

    goBack() {
      this.cleanup();
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        } else {
          $falcon.navTo('desktop', { from: 'video' });
        }
      } catch (e) {
        $falcon.navTo('desktop', { from: 'video' });
      }
    },

    fmt(ms) {
      var s = Math.floor((ms || 0) / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return (m < 10 ? '0' + m : '' + m) + ':' + (s < 10 ? '0' + s : '' + s);
    },

    cleanup() {
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.player) { try { this.player.stop(); } catch (e) {} }
    }
  }
};
</script>

<style scoped>
.page {
  width: 100%;
  height: 100%;
  background-color: #000000;
}
.video-hole {
  position: absolute;
  top: 0;
  left: 50px;
  right: 60px;
  bottom: 0;
  z-index: 1;
}
.dark-overlay {
  position: absolute;
  top: 0;
  left: 50px;
  right: 60px;
  bottom: 0;
  background-color: #000000;
  opacity: 0.45;
  z-index: 5;
}
.tap-area {
  position: absolute;
  top: 0;
  left: 50px;
  right: 60px;
  bottom: 0;
  z-index: 6;
}

/* ===== 左侧竖向进度条 ===== */
.left-bar {
  position: absolute;
  top: 0;
  left: 0;
  width: 50px;
  bottom: 0;
  background-color: #0d0d12;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding-top: 4px;
  padding-bottom: 4px;
  z-index: 20;
}
.v-bar-wrap {
  flex: 1;
  width: 50px;
  align-items: center;
  justify-content: center;
  padding-top: 2px;
  padding-bottom: 2px;
}
.v-bar-track {
  width: 8px;
  flex: 1;
  background-color: #1e293b;
  border-radius: 4px;
  overflow: hidden;
  justify-content: flex-end;
}
.v-bar-fill {
  width: 8px;
  background-color: #FF6699;
  border-radius: 4px;
}
.stream-fill {
  opacity: 0.6;
}

/* ===== 右侧控制面板 ===== */
.side-panel {
  position: absolute;
  top: 0;
  right: 0;
  width: 60px;
  bottom: 0;
  background-color: rgba(8, 8, 12, 0.92);
  flex-direction: column;
  justify-content: space-around;
  align-items: center;
  z-index: 20;
}
.side-btn {
  width: 56px;
  height: 26px;
  justify-content: center;
  align-items: center;
  border-radius: 5px;
  background-color: #1e293b;
}
.side-btn:active { background-color: #334155; }
.back-btn { background-color: #1c1017; }
.back-btn:active { background-color: #7f1d1d; }
.side-icon { color: #e2e8f0; font-size: 11px; text-align: center; }

/* ===== 通用控件 ===== */
.jump-btn {
  width: 42px;
  height: 28px;
  justify-content: center;
  align-items: center;
  background-color: #1e293b;
  border-radius: 5px;
  margin-top: 2px;
  margin-bottom: 2px;
}
.jump-btn:active { background-color: #334155; }
.jump-txt { color: #94a3b8; font-size: 10px; text-align: center; }
.time-text { color: #cbd5e1; font-size: 11px; text-align: center; }
</style>
