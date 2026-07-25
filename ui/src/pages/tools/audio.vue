<template>
  <div class="page">
    <div class="top-bar">
      <div class="icon-btn" @click="goBack"><image class="back-icon" :src="backIcon" resize="contain"></image></div>
      <text class="title">{{ audioTitle }}</text>
      <text class="format-label">{{ formatLabel }}</text>
    </div>

    <div class="content">
      <div class="audio-mark"><text class="audio-mark-text">♪</text></div>
      <text class="track-name">{{ audioTitle }}</text>
      <text class="path-text">{{ audioPath }}</text>
      <text v-if="errorMessage" class="error-text">{{ errorMessage }}</text>
      <text v-else class="state-text">{{ loading ? '正在打开' : (isPlaying ? '正在播放' : '已暂停') }}</text>
    </div>

    <div class="controls">
      <text class="time-text">{{ formatTime(currentTime) }}</text>
      <seekbar class="seekbar" :min="0" :max="Math.max(totalDuration, 1)" :value="displayTime"
        active-color="#1ECE9B" background-color="rgba(255,255,255,0.22)"
        :track-size="4" :handle-size="18" handle-color="#FFFFFF"
        @changing="onSeekChanging" @change="onSeekChange"></seekbar>
      <text class="time-text time-total">{{ formatTime(totalDuration) }}</text>
      <div class="control-btn" @click="seekBy(-10000)"><text class="control-text">-10s</text></div>
      <div :class="['control-btn', 'play-btn', errorMessage ? 'control-disabled' : '']" @click="togglePlayback">
        <text class="play-text">{{ isPlaying ? '暂停' : '播放' }}</text>
      </div>
      <div class="control-btn" @click="seekBy(10000)"><text class="control-text">+10s</text></div>
      <div class="control-btn" @click="cycleRate"><text class="control-text">{{ playbackRateLabel }}</text></div>
    </div>
  </div>
</template>

<script>
import { extensionOf } from '../../res/mediaFormats.js';

export default {
  PAGE_KEY: 'tools_audio',
  data() {
    return {
      player: null,
      audioPath: '',
      playPath: '',
      audioTitle: '',
      loading: true,
      isPlaying: false,
      currentTime: 0,
      totalDuration: 1,
      dragging: false,
      dragTime: 0,
      updateTimer: null,
      loadTimer: null,
      errorMessage: '',
      ended: false,
      playbackRates: [1, 1.25, 1.5, 2, 0.75],
      playbackRateIndex: 0,
      backIcon: require('../../res/video/back.png'),
    };
  },
  computed: {
    displayTime() {
      return this.dragging ? this.dragTime : this.currentTime;
    },
    playbackRateLabel() {
      return this.playbackRates[this.playbackRateIndex].toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + 'x';
    },
    formatLabel() {
      const ext = extensionOf(this.audioPath).replace('.', '').toUpperCase();
      return ext || 'AUDIO';
    },
  },
  mounted() {
    this.audioPath = this.getAudioPath();
    this.playPath = this.audioPath;
    this.audioTitle = this.getAudioTitle();
    try {
      const modules = require('bridge');
      this.player = modules && modules.Video ? modules.Video : null;
      if (modules && modules.__pageContext) modules.__pageContext.setPageId('tools_audio');
    } catch (e) {}
    this.startPlayback();
  },
  beforeDestroy() {
    this.cleanup();
  },
  methods: {
    getAudioPath() {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) return String(this.$page.loadOptions.path);
      if (this.$route && this.$route.query && this.$route.query.path) return decodeURIComponent(this.$route.query.path);
      return '';
    },
    getAudioTitle() {
      const options = this.$page && this.$page.loadOptions;
      if (options && options.title) return String(options.title);
      const parts = String(this.audioPath || '').split('/');
      return parts[parts.length - 1] || '音频';
    },
    isNetworkPath(path) {
      return /^https?:\/\//i.test(String(path || ''));
    },
    startPlayback() {
      this.clearLoadTimer();
      this.errorMessage = '';
      this.ended = false;
      if (!this.audioPath) {
        this.errorMessage = '音频路径无效';
        this.loading = false;
        return;
      }
      if (!this.player || typeof this.player.playAudio !== 'function') {
        this.errorMessage = '设备音频播放器不可用';
        this.loading = false;
        return;
      }
      try {
        if (this.isNetworkPath(this.audioPath) && typeof this.player.getAudioProxyUrl === 'function') {
          this.playPath = this.player.getAudioProxyUrl(this.audioPath) || this.audioPath;
        }
        const ok = this.player.playAudio(this.playPath);
        if (ok === false) {
          this.errorMessage = '音频启动失败或格式不受支持';
          this.loading = false;
          return;
        }
        this.isPlaying = true;
        this.loading = true;
        if (this.playbackRates[this.playbackRateIndex] !== 1) this.applyPlaybackRate();
        this.startUpdateTimer();
        this.startLoadTimer();
      } catch (e) {
        this.errorMessage = '音频打开失败: ' + (e && e.message ? e.message : String(e));
        this.loading = false;
      }
    },
    startUpdateTimer() {
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(() => {
        if (!this.player || typeof this.player.getAudioInfo !== 'function' || this.dragging) return;
        try {
          const info = this.player.getAudioInfo();
          if (!info) return;
          if (info.hasError) {
            this.errorMessage = info.error || '音频解码失败或格式不受支持';
            this.loading = false;
            this.isPlaying = false;
            this.clearLoadTimer();
            return;
          }
          const position = Number(info.position) || 0;
          const duration = Number(info.duration) || 0;
          this.currentTime = Math.max(0, position);
          if (duration > 0) this.totalDuration = duration;
          this.isPlaying = !!info.playing;
          if (info.playing || info.paused || duration > 0 || position > 0) {
            this.loading = false;
            this.clearLoadTimer();
          }
          if (info.ended || (duration > 0 && position >= duration && !info.playing && !info.paused)) {
            this.ended = true;
            this.loading = false;
            this.isPlaying = false;
            this.clearLoadTimer();
          }
        } catch (e) {}
      }, 250);
    },
    startLoadTimer() {
      this.clearLoadTimer();
      const timeoutMs = this.isNetworkPath(this.audioPath) ? 15000 : 8000;
      this.loadTimer = setTimeout(() => {
        this.loadTimer = null;
        if (!this.loading || this.errorMessage) return;
        this.loading = false;
        this.isPlaying = false;
        this.errorMessage = '音频打开超时，可能是不支持的格式或文件已损坏';
        if (this.player && typeof this.player.stopAudio === 'function') {
          try { this.player.stopAudio(); } catch (e) {}
        }
      }, timeoutMs);
    },
    clearLoadTimer() {
      if (this.loadTimer) clearTimeout(this.loadTimer);
      this.loadTimer = null;
    },
    normalizeSeekValue(event) {
      if (typeof event === 'number') return event;
      if (event && typeof event.value === 'number') return event.value;
      if (event && event.detail && typeof event.detail.value === 'number') return event.detail.value;
      return 0;
    },
    onSeekChanging(event) {
      this.dragging = true;
      this.dragTime = Math.max(0, Math.min(this.normalizeSeekValue(event), this.totalDuration));
    },
    onSeekChange(event) {
      const target = Math.max(0, Math.min(this.normalizeSeekValue(event), this.totalDuration));
      this.dragging = false;
      this.dragTime = target;
      this.currentTime = target;
      if (this.player && typeof this.player.seekAudio === 'function') {
        try { this.player.seekAudio(Math.floor(target)); } catch (e) {}
      }
    },
    seekBy(delta) {
      this.onSeekChange(this.currentTime + delta);
    },
    togglePlayback() {
      if (this.errorMessage || !this.player) return;
      try {
        if (this.isPlaying) {
          if (typeof this.player.pauseAudio === 'function') this.player.pauseAudio();
          this.isPlaying = false;
        } else {
          if (this.ended) {
            this.currentTime = 0;
            this.startPlayback();
            return;
          }
          if (typeof this.player.resumeAudio === 'function') this.player.resumeAudio();
          this.isPlaying = true;
        }
      } catch (e) {}
    },
    cycleRate() {
      this.playbackRateIndex = (this.playbackRateIndex + 1) % this.playbackRates.length;
      this.applyPlaybackRate();
    },
    applyPlaybackRate() {
      if (!this.player || typeof this.player.setPlaybackRate !== 'function') return;
      try { this.player.setPlaybackRate(this.playbackRates[this.playbackRateIndex]); } catch (e) {}
    },
    formatTime(ms) {
      const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
      const hours = Math.floor(total / 3600);
      const minutes = Math.floor((total % 3600) / 60);
      const seconds = total % 60;
      const pad = value => String(value).padStart(2, '0');
      return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
    },
    cleanup() {
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = null;
      this.clearLoadTimer();
      if (this.player && typeof this.player.stopAudio === 'function') {
        try { this.player.stopAudio(); } catch (e) {}
      }
    },
    goBack() {
      this.cleanup();
      if (this.$page && this.$page.finish) this.$page.finish();
      else if (this.$router) this.$router.back();
    },
  },
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #0B0B0E; }
.top-bar { height: 56px; flex-direction: row; align-items: center; padding-left: 8px; padding-right: 16px; background-color: #121216; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.05); }
.icon-btn { width: 48px; height: 48px; justify-content: center; align-items: center; }
.back-icon { width: 18px; height: 18px; }
.title { flex: 1; color: #FFFFFF; font-size: 15px; font-weight: bold; lines: 1; text-overflow: ellipsis; }
.format-label { min-width: 54px; color: #1ECE9B; font-size: 11px; font-weight: bold; text-align: right; }
.content { position: absolute; top: 56px; left: 0; right: 0; bottom: 76px; justify-content: center; align-items: center; padding-left: 80px; padding-right: 80px; }
.audio-mark { width: 72px; height: 72px; border-radius: 36px; background-color: rgba(30,206,155,0.14); justify-content: center; align-items: center; border-width: 1px; border-color: rgba(30,206,155,0.35); }
.audio-mark-text { color: #1ECE9B; font-size: 38px; }
.track-name { color: #FFFFFF; font-size: 18px; font-weight: bold; margin-top: 14px; lines: 1; text-overflow: ellipsis; }
.path-text { color: #636366; font-size: 10px; margin-top: 7px; lines: 1; text-overflow: ellipsis; font-family: monospace; }
.state-text { color: #8E8E93; font-size: 11px; margin-top: 8px; }
.error-text { color: #FF453A; font-size: 11px; margin-top: 8px; lines: 2; text-align: center; }
.controls { position: absolute; left: 0; right: 0; bottom: 0; height: 76px; flex-direction: row; align-items: center; padding-left: 16px; padding-right: 16px; background-color: #121216; border-top-width: 1px; border-top-color: rgba(255,255,255,0.05); }
.seekbar { flex: 1; height: 44px; }
.time-text { width: 54px; color: #EBEBF5; font-size: 11px; text-align: center; font-family: monospace; }
.time-total { margin-right: 6px; }
.control-btn { min-width: 56px; height: 44px; margin-left: 5px; border-radius: 6px; background-color: #1C1C22; justify-content: center; align-items: center; }
.play-btn { min-width: 72px; background-color: #1ECE9B; }
.control-text { color: #EBEBF5; font-size: 11px; font-weight: bold; }
.play-text { color: #000000; font-size: 12px; font-weight: bold; }
.control-disabled { opacity: 0.35; }
</style>
