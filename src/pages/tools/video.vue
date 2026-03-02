<template>
  <div class="page">
    <hole class="video-hole" />

    <div class="dark-overlay" v-if="isDarkMode" @click="onScreenTap"></div>

    <div class="loading-mask" v-if="loading">
      <div class="loading-content">
        <div class="loading-spinner"></div>
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <div class="tap-area" @click="onScreenTap"></div>

    <div class="top-bar" v-if="showControls">
      <div class="top-left" @click="goBack">
        <div class="back-arrow"></div>
        <text class="back-text">返回</text>
      </div>
      
      <text class="video-title">{{ videoName }}</text>
      
      <div class="top-right" @click="toggleNightMode">
        <text class="night-label">夜间</text>
        <div :class="[isDarkMode ? 'switch-track-active' : 'switch-track']">
          <div :class="[isDarkMode ? 'switch-thumb-active' : 'switch-thumb']"></div>
        </div>
      </div>
    </div>

    <div class="bottom-bar" v-if="showControls">
      <div class="play-btn" @click="togglePlay">
        <!-- ⭐ 修正图片路径：使用 ../../ 回退到 src 目录 -->
        <image class="play-icon-img" :src="isPlaying ? require('../../res/video/zt.png') : require('../../res/video/bf.png')" />
      </div>

      <text class="time-current">{{ formatTime(currentDisplayTime) }}</text>

      <seekbar
        class="video-seekbar"
        :min="0"
        :max="totalDuration"
        :value="currentDisplayTime"
        active-color="#e54d42"
        background-color="rgba(255,255,255,0.3)"
        :track-size="4"
        :handle-size="18"
        handle-color="#ffffff"
        @changing="onSeekChanging"
        @change="onSeekChange"
      />

      <text class="time-total">{{ formatTime(totalDuration) }}</text>

      <div class="jump-buttons">
        <div class="jump-btn" @click="jump(-600)"><text class="jump-text">-10m</text></div>
        <div class="jump-btn" @click="jump(-60)"><text class="jump-text">-1m</text></div>
        <div class="jump-btn" @click="jump(-10)"><text class="jump-text">-10s</text></div>
        <div class="jump-btn" @click="jump(10)"><text class="jump-text">+10s</text></div>
        <div class="jump-btn" @click="jump(60)"><text class="jump-text">+1m</text></div>
        <div class="jump-btn" @click="jump(600)"><text class="jump-text">+10m</text></div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      player: null,
      isPlaying: false,
      currentTime: 0,
      totalDuration: 1, 
      loading: true,
      showControls: true,
      isDarkMode: false,
      isDragging: false,
      isSeeking: false,
      dragTime: 0,
      videoPath: '',
      updateTimer: null,
      hideTimer: null,
      seekResetTimer: null,
      $page: {}
    };
  },

  computed: {
    videoName() {
      if (!this.videoPath) return '视频播放';
      var parts = this.videoPath.split('/');
      return parts[parts.length - 1] || '视频播放';
    },
    currentDisplayTime() {
      return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime;
    }
  },

  mounted() {
    this.videoPath = this.getVideoPath();
    var self = this;
    setTimeout(function() {
      self.initVideoPlayer();
    }, 300);
  },

  beforeDestroy() {
    this.cleanup();
  },

  methods: {
    getVideoPath() {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) {
        return this.$page.loadOptions.path;
      }
      if (this.$route && this.$route.query && this.$route.query.path) {
        return decodeURIComponent(this.$route.query.path);
      }
      return '/userdisk/My/a.mp4';
    },

    initVideoPlayer() {
      var videoModule = null;
      if (typeof bridge !== 'undefined') {
        videoModule = bridge;
      } else {
        try { videoModule = require('bridge'); } catch (e) {}
      }

      if (videoModule && videoModule.Video) {
        this.player = videoModule.Video;
        var success = this.player.play(this.videoPath, 108, 244, 266, 472);
        if (success) {
          this.isPlaying = true;
          this.startUpdateTimer();
          this.scheduleHideControls();
        }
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
            if (typeof info.duration === 'number' && info.duration > 0) self.totalDuration = info.duration;
          }
        } catch (e) {}
      }, 500);
    },

    scheduleHideControls() {
      var self = this;
      if (this.hideTimer) clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function() {
        if (!self.isDragging) self.showControls = false;
      }, 4000);
    },

    onScreenTap() {
      this.showControls = !this.showControls;
      if (this.showControls) this.scheduleHideControls();
    },

    goBack() {
      this.cleanup();
      if (this.$page && this.$page.finish) {
        this.$page.finish();
      } else if (this.$router) {
        this.$router.back();
      }
    },

    toggleNightMode() {
      this.isDarkMode = !this.isDarkMode;
    },

    togglePlay() {
      if (!this.player) return;
      if (this.isPlaying) {
        this.player.pause();
      } else {
        this.player.resume();
      }
      this.isPlaying = !this.isPlaying;
      this.scheduleHideControls();
    },
    
    jump(offsetSeconds) {
      if (!this.player) return;
      
      var target = this.currentTime + offsetSeconds * 1000;
      if (target < 0) target = 0;
      if (target > this.totalDuration) target = this.totalDuration;
      
      this.onSeekChange({ value: target });
      this.scheduleHideControls();
    },

    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },

    onSeekChanging(e) {
      var val = this.getEventValue(e);
      if (val < 0) return;

      this.isDragging = true;
      this.isSeeking = true;
      if (this.hideTimer) clearTimeout(this.hideTimer);
      this.dragTime = val;
    },

    onSeekChange(e) {
      var val = this.getEventValue(e);
      if (val < 0) {
        this.isDragging = false;
        this.isSeeking = false;
        return;
      }
      
      this.dragTime = val;
      this.isDragging = false; 
      this.isSeeking = true; 

      if (this.player) {
        this.player.seek(this.dragTime);
        this.player.resume();
        this.isPlaying = true;
        this.currentTime = this.dragTime; 
      }

      this.scheduleHideControls();

      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      var self = this;
      this.seekResetTimer = setTimeout(function() {
        self.isSeeking = false;
      }, 1000);
    },

    formatTime(ms) {
      var s = Math.floor((ms || 0) / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    cleanup() {
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.hideTimer) clearTimeout(this.hideTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.player) { try { this.player.stop(); } catch(e){} }
    }
  }
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; }
.video-hole { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; }

.dark-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.5); z-index: 5; }

.loading-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; z-index: 100; }
.loading-content { width: 120px; height: 90px; background-color: rgba(0,0,0,0.8); border-radius: 10px; justify-content: center; align-items: center; }
.loading-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #ffffff; border-top-color: transparent; border-radius: 12px; }
.loading-text { color: #ffffff; font-size: 14px; margin-top: 10px; }

.tap-area { position: absolute; top: 50px; bottom: 80px; left: 0; right: 0; z-index: 6; }

.top-bar { position: absolute; top: 0; left: 0; right: 0; height: 50px; background-color: rgba(0,0,0,0.6); flex-direction: row; align-items: center; justify-content: space-between; padding-left: 10px; padding-right: 10px; z-index: 10; }
.top-left { flex-direction: row; align-items: center; height: 40px; flex-shrink: 0; }
.back-arrow { width: 12px; height: 12px; border-left-width: 2px; border-left-style: solid; border-left-color: #ffffff; border-bottom-width: 2px; border-bottom-style: solid; border-bottom-color: #ffffff; transform: rotate(45deg); margin-right: 5px; }
.back-text { color: #ffffff; font-size: 16px; }

.video-title { 
  color: #ffffff; 
  font-size: 14px; 
  flex: 1; 
  text-align: center; 
  lines: 1; 
  text-overflow: ellipsis; 
  margin-left: 10px; 
  margin-right: 10px; 
}
.top-right { flex-direction: row; align-items: center; height: 40px; flex-shrink: 0; }
.night-label { color: #ffffff; font-size: 14px; margin-right: 5px; }

.switch-track { width: 36px; height: 20px; background-color: #666666; border-radius: 10px; padding-left: 2px; padding-right: 2px; justify-content: center; }
.switch-track-active { width: 36px; height: 20px; background-color: #4cd964; border-radius: 10px; padding-left: 2px; padding-right: 2px; justify-content: center; }
.switch-thumb { width: 16px; height: 16px; background-color: #ffffff; border-radius: 8px; align-self: flex-start; }
.switch-thumb-active { width: 16px; height: 16px; background-color: #ffffff; border-radius: 8px; align-self: flex-end; }

.bottom-bar { 
  position: absolute; 
  bottom: 0; 
  left: 0; 
  right: 0; 
  height: 80px; 
  background-color: rgba(0,0,0,0.6); 
  flex-direction: row; 
  align-items: center; 
  z-index: 10; 
  padding-right: 10px;
}

.play-btn { width: 40px; height: 40px; margin-left: 10px; justify-content: center; align-items: center; }
.play-icon-img { width: 32px; height: 32px; }

.time-current { width: 50px; color: #dddddd; font-size: 12px; text-align: center; }
.time-total { width: 60px; color: #dddddd; font-size: 12px; text-align: center; margin-right: 5px; }

.video-seekbar { flex: 1; height: 40px; }

.jump-buttons {
  flex-direction: row;
  align-items: center;
  height: 40px;
}
.jump-btn {
  height: 30px;
  justify-content: center;
  align-items: center;
  background-color: rgba(255,255,255,0.2);
  border-radius: 4px;
  margin-left: 5px;
  padding-left: 6px;
  padding-right: 6px;
}
.jump-btn:active {
  background-color: rgba(255,255,255,0.4);
}
.jump-text {
  color: #ffffff;
  font-size: 10px; 
}
</style>