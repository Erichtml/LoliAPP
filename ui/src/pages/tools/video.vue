<template>
  <div class="page">

    <!-- fb0 视频层（底层） -->
    <hole class="video-hole" />

    <!-- 夜间模式遮罩 -->
    <div class="dark-overlay" v-if="isDarkMode"></div>

    <!-- 音频加载遮罩 -->
    <div class="audio-loading-mask" v-if="loadPhase === 'loading'">
      <div class="loading-card">
        <text class="loading-title">正在缓冲音频</text>
        <text class="loading-subtitle">{{ videoTitle || '视频加载中' }}</text>
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: audioLoadPct + '%' }"></div>
        </div>
        <text class="progress-label">{{ audioLoadPct }}%</text>
        <div class="direct-play-btn" @click="startPlayback">
          <text class="direct-play-txt">直接播放</text>
        </div>
      </div>
    </div>

    <!-- 触摸区（点击显隐控制栏） -->
    <div class="tap-area" @click="onScreenTap" v-if="loadPhase === 'playing'"></div>

    <!-- 右侧控制面板 -->
    <div class="side-panel" v-if="showControls && loadPhase === 'playing'">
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

    <!-- 底部进度条 -->
    <div class="bottom-bar" v-if="loadPhase === 'playing'">
      <div class="jump-btn" @click="jump(-60)">
        <text class="jump-txt">-1分</text>
      </div>
      <div class="jump-btn" @click="jump(-10)">
        <text class="jump-txt">-10秒</text>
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
        @changing="onSeekChanging"
        @change="onSeekChange"
      />
      <div v-if="!hasKnownDuration" class="seekbar-unknown">
        <div class="stream-progress" :style="{width: streamProgressPct + '%'}"></div>
        <text class="stream-text">直播</text>
      </div>
      <text class="time-text">{{ hasKnownDuration ? fmt(totalDuration) : '--:--' }}</text>
      <div class="jump-btn" @click="jump(10)">
        <text class="jump-txt">+10秒</text>
      </div>
      <div class="jump-btn" @click="jump(60)">
        <text class="jump-txt">+1分</text>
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
      isDragging: false,
      isSeeking: false,
      dragTime: 0,
      showControls: true,
      isDarkMode: false,
      videoPath: '',
      audioPath: '',
      videoTitle: '',
      updateTimer: null,
      seekResetTimer: null,
      seekDebounceTimer: null,
      loadPhase: 'loading',
      audioLoadPct: 0,
      audioLoadTimer: null
    };
  },

  computed: {
    speedLabel() { return SPEED_LABELS[this.speedIdx]; },
    currentDisplayTime() {
      return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime;
    },
    hasKnownDuration() { return this.totalDuration > 5000; },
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

    initPlayer() {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (!M || !M.Video) {
        this.loadPhase = 'playing';
        return;
      }
      this.player = M.Video;
      if (!this.videoPath) {
        this.loadPhase = 'playing';
        return;
      }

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

      // 音轨只设置一次，避免反复触发 aplay 重启
      if (this.audioPath) {
        try { this.player.setAudioTrack(this.audioPath); } catch (e) {}
      } else {
        try { this.player.setAudioTrack(''); } catch (e) {}
      }

      var lw = this.isLandscape ? 590 : 260;
      var ok = false;
      try { ok = this.player.play(this.videoPath, 0, 0, lw, 220); } catch (e) {
        console.log('[video] play 异常: ' + String(e));
      }

      if (ok) {
        // ffmpeg + aplay 已启动，先暂停，显示缓冲界面
        try { this.player.pause(); } catch(e2) {}
        this.isPlaying = false;
        this.startAudioLoadProgress();
      } else {
        this.loadPhase = 'playing';
      }
    },

    startAudioLoadProgress() {
      var self = this;
      // 本地文件快速（约1.5秒），网络流慢（约5秒）
      var isLocal = this.videoPath && !this.videoPath.startsWith('http');
      var totalMs = isLocal ? 1500 : 5000;
      var stepMs  = 150;
      var stepPct = 100 / (totalMs / stepMs);
      var cur = 0;
      this.audioLoadTimer = setInterval(function() {
        cur += stepPct;
        self.audioLoadPct = Math.min(100, Math.round(cur));
        if (self.audioLoadPct >= 100) {
          clearInterval(self.audioLoadTimer);
          self.audioLoadTimer = null;
          setTimeout(function() { self.startPlayback(); }, 400);
        }
      }, stepMs);
    },

    startPlayback() {
      if (this.audioLoadTimer) { clearInterval(this.audioLoadTimer); this.audioLoadTimer = null; }
      this.audioLoadPct = 100;
      this.loadPhase = 'playing';
      if (this.player) { try { this.player.resume(); } catch(e) {} }
      this.isPlaying = true;
      this.startUpdateTimer();
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (self.isDragging || self.isSeeking || !self.player) return;
        try {
          var info = self.player.getInfo();
          if (info) {
            if (typeof info.position === 'number') {
              var newPos = info.position;
              var diff = newPos - self.currentTime;
              if (diff > 200 || diff < 0) self.currentTime = newPos;
              else if (diff > 0) self.currentTime = newPos;
            }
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

    // Debounce 400ms —— 防止拖动时反复重启 ffmpeg/aplay 产生爆炸声
    onSeekChange(e) {
      var v = this.getVal(e);
      if (v < 0) { this.isDragging = false; this.isSeeking = false; return; }
      this.dragTime   = v;
      this.isDragging = false;
      this.isSeeking  = true;
      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      var self = this;
      this.seekDebounceTimer = setTimeout(function() {
        if (self.player) {
          try {
            self.player.seek(v);
            self.currentTime = v;
          } catch (e2) {}
        }
        if (self.seekResetTimer) clearTimeout(self.seekResetTimer);
        self.seekResetTimer = setTimeout(function() { self.isSeeking = false; }, 1200);
      }, 400);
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
      if (this.updateTimer)       clearInterval(this.updateTimer);
      if (this.seekResetTimer)    clearTimeout(this.seekResetTimer);
      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.audioLoadTimer)    clearInterval(this.audioLoadTimer);
      if (this.player) { try { this.player.stop(); } catch (e) {} }
    }
  }
};
</script>

<style scoped>
.page {
  width: 640px;
  height: 260px;
  background-color: #000000;
}
.video-hole {
  position: absolute;
  top: 0;
  left: 0;
  width: 590px;
  height: 220px;
  z-index: 1;
}
.dark-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 590px;
  height: 220px;
  background-color: #000000;
  opacity: 0.45;
  z-index: 5;
}
.tap-area {
  position: absolute;
  top: 0;
  left: 0;
  width: 530px;
  height: 195px;
  z-index: 6;
}

/* ===== 音频加载遮罩 ===== */
.audio-loading-mask {
  position: absolute;
  top: 0;
  left: 0;
  width: 640px;
  height: 260px;
  background-color: #07090f;
  z-index: 200;
  justify-content: center;
  align-items: center;
}
.loading-card {
  width: 500px;
  align-items: center;
  padding-top: 10px;
  padding-bottom: 10px;
}
.loading-title {
  color: #f1f5f9;
  font-size: 20px;
  font-weight: bold;
  text-align: center;
  margin-bottom: 6px;
}
.loading-subtitle {
  color: #475569;
  font-size: 14px;
  text-align: center;
  margin-bottom: 18px;
}
.progress-track {
  width: 420px;
  height: 8px;
  background-color: #1e293b;
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 8px;
}
.progress-fill {
  height: 8px;
  background-color: #38bdf8;
  border-radius: 4px;
}
.progress-label {
  color: #64748b;
  font-size: 16px;
  text-align: center;
  margin-bottom: 20px;
}
.direct-play-btn {
  width: 200px;
  height: 48px;
  background-color: #1d4ed8;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}
.direct-play-btn:active { opacity: 0.7; }
.direct-play-txt {
  color: #ffffff;
  font-size: 18px;
  font-weight: bold;
}

/* ===== 右侧控制面板 ===== */
.side-panel {
  position: absolute;
  top: 0;
  right: 0;
  width: 60px;
  height: 220px;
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

/* ===== 底部进度条 ===== */
.bottom-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 640px;
  height: 40px;
  background-color: #0d0d12;
  flex-direction: row;
  align-items: center;
  padding-left: 4px;
  padding-right: 4px;
  z-index: 20;
}
.jump-btn {
  width: 46px;
  height: 32px;
  justify-content: center;
  align-items: center;
  background-color: #1e293b;
  border-radius: 6px;
  margin-left: 2px;
  margin-right: 2px;
}
.jump-btn:active { background-color: #334155; }
.jump-txt { color: #94a3b8; font-size: 11px; text-align: center; }
.time-text { color: #cbd5e1; font-size: 13px; width: 40px; text-align: center; }
.seekbar { flex: 1; height: 36px; margin-left: 2px; margin-right: 2px; }
.seekbar-unknown {
  flex: 1; height: 36px; margin-left: 4px; margin-right: 4px;
  background-color: #1e293b; border-radius: 4px;
  overflow: hidden; justify-content: center; align-items: center;
}
.stream-progress {
  position: absolute;
  top: 0; left: 0; height: 100%;
  background-color: #FF6699;
  opacity: 0.4;
  border-radius: 4px;
}
.stream-text { color: #64748b; font-size: 12px; }
</style>
