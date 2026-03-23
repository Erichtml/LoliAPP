<template>
  <div class="page">

    <!-- fb0 视频层（底层） -->
    <hole class="video-hole" />

    <!-- 夜间模式遮罩 -->
    <div class="dark-overlay" v-if="isDarkMode"></div>

    <!-- 加载遮罩 -->
    <div class="loading-mask" v-if="loading">
      <div class="loading-box">
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <!-- 触摸区（点击显隐控制栏） -->
    <div class="tap-area" :style="tapAreaStyle" @click="onScreenTap"></div>

    <!-- 右侧控制面板 -->
    <div class="side-panel" v-if="showControls">
      <div class="side-btn" @click="toggleMute">
        <text class="side-icon">{{ muted ? '[静]' : '[声]' }}</text>
      </div>
      <div class="side-btn" @click="togglePlay">
        <text class="side-icon">{{ isPlaying ? '[暂]' : '[播]' }}</text>
      </div>
      <div class="side-btn" @click="toggleRotation">
        <text class="side-icon">{{ isLandscape ? '[横]' : '[竖]' }}</text>
      </div>
      <div class="side-btn" @click="toggleScaleMode">
        <text class="side-icon">{{ scaleModeLabel }}</text>
      </div>
      <div class="side-btn" @click="cycleSpeed">
        <text class="side-icon">{{ speedLabel }}</text>
      </div>
      <div class="side-btn" @click="toggleNightMode">
        <text class="side-icon" :style="isDarkMode ? { color: '#FF6699' } : {}">{{ isDarkMode ? '[亮]' : '[暗]' }}</text>
      </div>
      <div class="side-btn" @click="goBack">
        <text class="side-icon">[返]</text>
      </div>
    </div>

    <!-- 底部进度条 + 跳进按钮 -->
    <div class="bottom-bar" v-if="showControls">
      <div class="jump-btn" @click="jump(-60)">
        <text class="jump-txt">-1m</text>
      </div>
      <div class="jump-btn" @click="jump(-10)">
        <text class="jump-txt">-10s</text>
      </div>

      <text class="time-text">{{ fmt(currentDisplayTime) }}</text>

      <seekbar
        v-if="hasKnownDuration"
        class="seekbar"
        :min="0"
        :max="totalDuration"
        :value="currentDisplayTime"
        active-color="#FF6699"
        background-color="#333333"
        :track-size="5"
        :handle-size="18"
        handle-color="#ffffff"
        @changing="onSeekChanging"
        @change="onSeekChange"
      />
      <div v-if="!hasKnownDuration" class="seekbar-unknown">
        <text class="stream-text">-- 流媒体 --</text>
      </div>

      <text class="time-text">{{ hasKnownDuration ? fmt(totalDuration) : '--:--' }}</text>

      <div class="jump-btn" @click="jump(10)">
        <text class="jump-txt">+10s</text>
      </div>
      <div class="jump-btn" @click="jump(60)">
        <text class="jump-txt">+1m</text>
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
      loading: true,
      isDragging: false,
      isSeeking: false,
      dragTime: 0,
      showControls: true,
      isDarkMode: false,
      videoPath: '',
      videoTitle: '',
      updateTimer: null,

      seekResetTimer: null
    };
  },

  computed: {
    speedLabel() { return SPEED_LABELS[this.speedIdx]; },
    scaleModeLabel() { return this.keepAspect ? '[比]' : '[拉]'; },
    tapAreaStyle() {
      return this.showControls
        ? { right: '50px', bottom: '40px' }
        : { right: '0px', bottom: '0px' };
    },
    currentDisplayTime() {
      return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime;
    },
    hasKnownDuration() { return this.totalDuration > 5000; }
  },

  mounted() {
    this.videoPath  = this.getVideoPath();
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

    getVideoTitle() {
      try {
        if (this.$page && this.$page.options && this.$page.options.title)
          return this.$page.options.title;
        if (this.$page && this.$page.loadOptions && this.$page.loadOptions.title)
          return this.$page.loadOptions.title;
      } catch (e) {}
      return '';
    },

    initPlayer() {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (!M || !M.Video) {
        console.log('[video] bridge.Video 不可用');
        this.loading = false;
        return;
      }
      this.player = M.Video;
      if (!this.videoPath) {
        console.log('[video] 无视频路径');
        this.loading = false;
        return;
      }

      try { this.player.setMuted(1); } catch (e) {}
      this.totalDuration = 0;
      this.currentTime   = 0;
      try { this.player.setRotate(this.isLandscape ? 1 : 0); } catch (e) {}
      try { this.player.setScaleMode(this.keepAspect ? 1 : 0); } catch (e) {}
      // 合并流不需要 setAudioTrack，清除残留
      try { this.player.setAudioTrack(''); } catch (e) {}

      var ok = false;
      try { ok = this.player.play(this.videoPath, 0, 0, 0, 0); } catch (e) {
        console.log('[video] play 异常: ' + String(e));
      }

      if (ok) {
        this.isPlaying = true;
        this.startUpdateTimer();
      } else {
        console.log('[video] 播放启动失败');
      }
      this.loading = false;
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (self.isDragging || self.isSeeking || !self.player) return;
        try {
          var info = self.player.getInfo();
          if (info) {
            if (typeof info.position === 'number') self.currentTime = info.position;
            if (typeof info.duration  === 'number' && info.duration > 0)
              self.totalDuration = info.duration;
          }
        } catch (e) {}
      }, 500);
    },

    onScreenTap() {
      this.showControls = !this.showControls;
    },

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
      try {
        this.player.setRotate(this.isLandscape ? 1 : 0);
      } catch (e) { console.log('[video] setRotate 异常: ' + String(e)); }
    },

    toggleScaleMode() {
      this.keepAspect = !this.keepAspect;
      if (!this.player) return;
      try {
        this.player.setScaleMode(this.keepAspect ? 1 : 0);
      } catch (e) { console.log('[video] setScaleMode 异常: ' + String(e)); }
    },

    cycleSpeed() {
      this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
      if (!this.player) return;
      try {
        this.player.setSpeed(SPEEDS[this.speedIdx]);
        if (!this.isPlaying) { this.isPlaying = true; this.startUpdateTimer(); }
      } catch (e) { console.log('[video] setSpeed 异常: ' + String(e)); }
    },

    jump(offsetSec) {
      if (!this.player) return;
      var t = this.currentTime + offsetSec * 1000;
      if (t < 0) t = 0;
      if (this.totalDuration > 0 && t > this.totalDuration) t = this.totalDuration;
      this.onSeekChange({ value: t });

    },

    getVal(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },

    onSeekChanging(e) {
      var v = this.getVal(e);
      if (v < 0) return;
      this.isDragging = true;
      this.isSeeking  = true;
      this.dragTime   = v;

    },

    onSeekChange(e) {
      var v = this.getVal(e);
      if (v < 0) { this.isDragging = false; this.isSeeking = false; return; }
      this.dragTime   = v;
      this.isDragging = false;
      this.isSeeking  = true;
      if (this.player) {
        try {
          this.player.seek(v);
          this.player.resume();
          this.isPlaying   = true;
          this.currentTime = v;
        } catch (e) {}
      }
      var self = this;
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      this.seekResetTimer = setTimeout(function() { self.isSeeking = false; }, 1200);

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
      if (this.updateTimer)    clearInterval(this.updateTimer);

      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.player) { try { this.player.stop(); } catch (e) {} }
    }
  }
};
</script>

<style scoped>
.page {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #000000;
}
.video-hole {
  position: absolute;
  top: 0;
  left: 0;
  right: 50px;
  bottom: 40px;
  z-index: 1;
}
.dark-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 50px;
  bottom: 40px;
  background-color: rgba(0, 0, 0, 0.45);
  z-index: 5;
}
.tap-area {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 6;
}
.side-panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 40px;
  width: 50px;
  background-color: #111111;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  padding-top: 4px;
  padding-bottom: 4px;
  z-index: 20;
}
.side-btn {
  width: 46px;
  height: 26px;
  justify-content: center;
  align-items: center;
  border-radius: 5px;
  background-color: #222222;
}
.side-btn:active { background-color: #444444; }
.side-icon { color: #ffffff; font-size: 10px; text-align: center; }
.bottom-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 40px;
  background-color: #111111;
  flex-direction: row;
  align-items: center;
  padding-left: 2px;
  padding-right: 2px;
  z-index: 20;
}
.jump-btn {
  width: 34px;
  height: 34px;
  justify-content: center;
  align-items: center;
  background-color: #222222;
  border-radius: 4px;
  margin-left: 2px;
  margin-right: 2px;
}
.jump-btn:active { background-color: #444444; }
.jump-txt { color: #cccccc; font-size: 10px; text-align: center; }
.time-text { color: #cccccc; font-size: 11px; width: 34px; text-align: center; }
.seekbar { flex: 1; height: 36px; margin-left: 2px; margin-right: 2px; }
.seekbar-unknown {
  flex: 1; height: 36px; margin-left: 4px; margin-right: 4px;
  justify-content: center; align-items: center;
  background-color: #222222; border-radius: 4px;
}
.stream-text { color: #666666; font-size: 11px; }
.loading-mask {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  justify-content: center; align-items: center; z-index: 100;
}
.loading-box {
  width: 120px; height: 50px; background-color: #000000;
  border-radius: 8px; border-width: 1px; border-style: solid;
  border-color: #333333; justify-content: center; align-items: center;
}
.loading-text { color: #ffffff; font-size: 14px; }
</style>
