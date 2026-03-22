<template>
  <div class="page">

    <!-- fb0 视频层（底层，590×260 子区域） -->
    <hole class="video-hole" />

    <!-- 右侧控制面板（始终可见） -->
    <div class="side-panel">

      <!-- 静音/出声按钮（默认静音） -->
      <div class="side-btn" @click="toggleMute">
        <text class="side-icon">{{ muted ? '[静]' : '[声]' }}</text>
      </div>

      <!-- 播放/暂停 -->
      <div class="side-btn" @click="togglePlay">
        <text class="side-icon">{{ isPlaying ? '[暂]' : '[播]' }}</text>
      </div>

      <!-- 横竖屏切换 -->
      <div class="side-btn" @click="toggleRotation">
        <text class="side-icon">{{ isLandscape ? '[横]' : '[竖]' }}</text>
      </div>

      <!-- 缩放模式切换 -->
      <div class="side-btn" @click="toggleScaleMode">
        <text class="side-icon">{{ scaleModeLabel }}</text>
      </div>

      <!-- 倍速按钮（循环切换） -->
      <div class="side-btn" @click="cycleSpeed">
        <text class="side-icon">{{ speedLabel }}</text>
      </div>

      <!-- 返回 -->
      <div class="side-btn" @click="goBack">
        <text class="side-icon">[返]</text>
      </div>

    </div>

    <!-- 底部进度条区域 -->
    <div class="bottom-bar">
      <text class="time-text">{{ fmt(currentTime) }}</text>
      <seekbar
        v-if="hasKnownDuration"
        class="seekbar"
        :min="0"
        :max="totalDuration"
        :value="seekDisplay"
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
    </div>

    <!-- 加载遮罩 -->
    <div class="loading-mask" v-if="loading">
      <div class="loading-box">
        <text class="loading-text">加载中...</text>
      </div>
    </div>

  </div>
</template>

<script>
/**
 * video.vue — S6 版本
 *
 * 布局：
 *   页面整体跟随宿主尺寸铺满
 *   右侧控制面板固定 50px
 *   底部进度条固定 40px
 *   剩余区域全部交给 fb0 视频层
 *
 * 右侧控制面板（50px）含：静音、播放/暂停、横竖屏、等比/拉伸、倍速、返回
 * 全屏模式：视频扩展到 640×220，控制面板叠加透明层
 */

// 倍速列表
var SPEEDS = [0.5, 1.0, 1.25, 1.5, 2.0];
var SPEED_LABELS = ['0.5x', '1x', '1.25x', '1.5x', '2x'];

export default {
  name: 'video',
  data() {
    return {
      player: null,
      isPlaying: false,
      muted: true,
      isLandscape: true,  // true=横屏模式(默认), false=竖屏模式
      keepAspect: true,   // true=等比缩放, false=拉伸铺满
      speedIdx: 1,       // 默认 1x
      currentTime: 0,
      totalDuration: 0,
      loading: true,
      isDragging: false,
      isSeeking: false,
      dragTime: 0,
      videoPath: '',
      videoTitle: '',
      updateTimer: null,
      seekResetTimer: null
    };
  },

  computed: {
    speedLabel() {
      return SPEED_LABELS[this.speedIdx];
    },
    scaleModeLabel() {
      return this.keepAspect ? '等比' : '拉伸';
    },
    seekDisplay() {
      var t = (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime;
      return Math.min(t, this.totalDuration);
    },
    hasKnownDuration() {
      return this.totalDuration > 5000;
    }
  },

  mounted() {
    this.videoPath  = this.getVideoPath();
    this.videoTitle = this.getVideoTitle();
    var self = this;
    setTimeout(function() { self.initPlayer(); }, 400);
  },

  beforeDestroy() {
    this.cleanup();
  },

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

      // 默认静音状态
      try { this.player.setMuted(1); } catch (e) {}

      // 不再传固定坐标，交给 native 按实际 fb0 逻辑尺寸自适应铺满
      this.totalDuration = 0;
      this.currentTime = 0;
      // 初始化旋转模式（默认横屏）
      try { this.player.setRotate(this.isLandscape ? 1 : 0); } catch (e) {}
      try { this.player.setScaleMode(this.keepAspect ? 1 : 0); } catch (e) {}
      var ok = false;
      try { ok = this.player.play(this.videoPath); } catch (e) {
        console.log('[video] play 异常: ' + String(e));
      }

      if (ok) {
        this.isPlaying = true;
        this.startUpdateTimer();
        console.log('[video] 播放启动成功');
      } else {
        console.log('[video] 播放启动失败，检查视频路径');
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

    // ── 静音按钮 ─────────────────────────────────────────────
    toggleMute() {
      this.muted = !this.muted;
      if (this.player) {
        try { this.player.setMuted(this.muted ? 1 : 0); } catch (e) {}
      }
    },

    // ── 播放/暂停 ────────────────────────────────────────────
    togglePlay() {
      if (!this.player) return;
      try {
        if (this.isPlaying) { this.player.pause(); }
        else { this.player.resume(); }
        this.isPlaying = !this.isPlaying;
      } catch (e) {}
    },

    // ── 横竖屏切换 ────────────────────────────────────────────
    // 横屏：视频本身是横向内容 → C++ 应用 transpose=2(270°)
    // 竖屏：视频本身是纵向内容 → C++ 不旋转
    // 区域尺寸由 native 根据实际 fb0 大小自动推导
    toggleRotation() {
      this.isLandscape = !this.isLandscape;
      if (!this.player) return;
      var self = this;
      // 先通知 C++ 层旋转模式（setRotate 内部会自动重启）
      try {
        self.player.setRotate(self.isLandscape ? 1 : 0);
        self.isPlaying = true;
        self.startUpdateTimer();
      } catch (e) {
        console.log('[video] setRotate 异常: ' + String(e));
      }
    },

    // ── 等比 / 拉伸切换 ───────────────────────────────────────
    toggleScaleMode() {
      this.keepAspect = !this.keepAspect;
      if (!this.player) return;
      try {
        this.player.setScaleMode(this.keepAspect ? 1 : 0);
        this.isPlaying = true;
        this.startUpdateTimer();
      } catch (e) {
        console.log('[video] setScaleMode 异常: ' + String(e));
      }
    },

    // ── 倍速循环 ─────────────────────────────────────────────
    // 直接调 C++ 层 setSpeed(rate)，内部通过 ffmpeg setpts 实现无缝倍速
    cycleSpeed() {
      this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
      var speed = SPEEDS[this.speedIdx];
      if (!this.player) return;
      try {
        this.player.setSpeed(speed);
        if (!this.isPlaying) {
          this.isPlaying = true;
          this.startUpdateTimer();
        }
      } catch (e) {
        console.log('[video] setSpeed 异常: ' + String(e));
      }
    },

    // ── 快进快退（从全屏模式也可用） ─────────────────────────
    jump(offsetSec) {
      if (!this.player) return;
      var t = this.currentTime + offsetSec * 1000;
      if (t < 0) t = 0;
      if (t > this.totalDuration) t = this.totalDuration;
      this.dragTime = t;
      this.onSeekChange({ value: t });
    },

    // ── 进度条事件 ───────────────────────────────────────────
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

    // ── 返回 ─────────────────────────────────────────────────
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
      return (m<10?'0'+m:''+m)+':'+(s<10?'0'+s:''+s);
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
/* ─── 整页容器 ─────────────────────────────────────────────── */
.page {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  background-color: #000000;
  overflow: hidden;
}

/* ─── fb0 视频层（除控制栏/底栏外全部铺满） ─────────────────── */
.video-hole {
  position: absolute;
  top: 0;
  left: 0;
  right: 50px;
  bottom: 40px;
  z-index: 1;
}

/* ─── 右侧控制面板 ────────────────────────────────────────── */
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
  height: 32px;
  justify-content: center;
  align-items: center;
  border-radius: 6px;
  background-color: #222222;
}

.side-btn:active {
  background-color: #444444;
}

.side-icon {
  color: #ffffff;
  font-size: 10px;
  text-align: center;
}

/* ─── 底部进度条 ─────────────────────────────────────────── */
.bottom-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 40px;
  background-color: #111111;
  flex-direction: row;
  align-items: center;
  padding-left: 8px;
  padding-right: 8px;
  z-index: 20;
}

.time-text {
  color: #cccccc;
  font-size: 11px;
  width: 38px;
  text-align: center;
}

.seekbar {
  flex: 1;
  height: 36px;
  margin-left: 4px;
  margin-right: 4px;
}

.seekbar-unknown {
  flex: 1;
  height: 36px;
  margin-left: 4px;
  margin-right: 4px;
  justify-content: center;
  align-items: center;
  background-color: #222222;
  border-radius: 4px;
}

.stream-text {
  color: #666666;
  font-size: 11px;
}

/* ─── 加载提示 ────────────────────────────────────────────── */
.loading-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  justify-content: center;
  align-items: center;
  z-index: 100;
}

.loading-box {
  width: 120px;
  height: 50px;
  background-color: #000000;
  border-radius: 8px;
  border-width: 1px;
  border-style: solid;
  border-color: #333333;
  justify-content: center;
  align-items: center;
}

.loading-text {
  color: #ffffff;
  font-size: 14px;
}
</style>
