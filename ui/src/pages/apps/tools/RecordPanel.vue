<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <scroller class="page-scroller" show-scrollbar="false" over-scroll="30" over-fling="30">
      <div class="page-content">
        <div class="record-area">
          <div v-if="recordItems.length === 0" class="empty-box-vertical">
            <text class="empty-title">还没有录音</text>
            <text class="empty-desc">点击右下角按钮开始录音</text>
          </div>

          <div v-for="(item, index) in recordItems" :key="item.id" class="memo-item">
            <div class="memo-toggle" @click="playRecord(item)">
              <div class="memo-toggle-dot" :class="{ 'memo-toggle-dot-on': playingRecordId === item.id }"></div>
            </div>
            <div class="memo-main" @click="playRecord(item)">
              <text class="memo-text">{{ item.name }}</text>
              <text class="memo-meta">{{ formatDuration(item.durationMs) }} · {{ item.createdAt }}</text>
            </div>
            <div class="memo-actions">
              <text class="memo-act" @click="playRecord(item)">{{ playingRecordId === item.id ? '停' : '播' }}</text>
              <text class="memo-act memo-act-danger" @click="removeRecord(index)">删</text>
            </div>
          </div>
        </div>
      </div>
    </scroller>
    <div class="memo-fab" :class="{ 'memo-fab-recording': isRecording }" @click="toggleRecord">
      <text class="memo-fab-icon">{{ isRecording ? '■' : '●' }}</text>
    </div>
  </div>
</template>

<script>
var STORAGE_KEY = 'tyc/record_panel_state';
var LEGACY_KEY = 'tyc/index_toolbox_panel_state';

export default {
  name: 'RecordPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      recordItems: [],
      isRecording: false,
      recordingFilePath: '',
      recordingStartTime: 0,
      recordingElapsedMs: 0,
      playingRecordId: null,
      tickTimer: null
    };
  },
  created() {
    this.initDbase();
    this.loadState();
    if (this.active) this.startTickTimer();
  },
  watch: {
    active(newVal) {
      if (newVal) this.startTickTimer();
      else this.stopTickTimer();
    }
  },
  beforeDestroy() {
    this.stopTickTimer();
  },
  methods: {
    startTickTimer() {
      if (this.tickTimer) return;
      this.tickTimer = setInterval(this.handleTick, 200); // 50ms→200ms：20fps 驱动整组件重渲在弱 ARM 上太贵，秒级精度 200ms 足够
    },
    stopTickTimer() {
      if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    },
    initDbase() {
      try {
        var M = null;
        if (typeof bridge !== 'undefined') M = bridge;
        if (!M) { try { M = require('bridge'); } catch(e) {} }
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
        }
      } catch (e) {}
    },
    loadState() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read(STORAGE_KEY);
        if (!saved) {
          saved = this.$Dbase.read(LEGACY_KEY);
        }
        if (saved && typeof saved === 'object') {
          if (Array.isArray(saved.recordItems)) this.recordItems = saved.recordItems;
        }
      } catch (e) {}
    },
    saveState() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write(STORAGE_KEY, {
          recordItems: this.recordItems
        });
      } catch (e) {}
    },
    getVideoModule() {
      if (typeof bridge !== 'undefined' && bridge && bridge.Video) return bridge.Video;
      try {
        var M = require('bridge');
        if (M && M.Video) return M.Video;
      } catch (e) {}
      return null;
    },
    toast(message) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
        $falcon.toast(String(message || ''));
      }
    },
    handleTick() {
      if (this.isRecording) {
        this.recordingElapsedMs = Date.now() - this.recordingStartTime;
      }
      if (this.playingRecordId) {
        var video = this.getVideoModule();
        if (video && typeof video.isAudioPlaying === 'function') {
          try {
            if (!video.isAudioPlaying()) this.playingRecordId = null;
          } catch (e) {
            this.playingRecordId = null;
          }
        }
      }
    },
    async toggleRecord() {
      if (this.isRecording) {
        this.stopRecording();
      } else {
        this.startRecording();
      }
    },
    startRecording() {
      var video = this.getVideoModule();
      if (!video || typeof video.startRecord !== 'function') {
        this.toast('录音模块不可用');
        return;
      }

      var now = Date.now();
      var filePath = '/userdisk/loli/tyc/rec_' + now + '.wav';
      var ok = false;

      try {
        ok = video.startRecord({
          file: filePath,
          rate: 16000,
          channels: 2,
          format: 's16'
        });
      } catch (e) {
        this.toast(e && e.message ? e.message : '开始录音失败');
        return;
      }

      if (ok) {
        this.isRecording = true;
        this.recordingStartTime = Date.now();
        this.recordingElapsedMs = 0;
        this.recordingFilePath = filePath;
        this.toast('开始录音');
      } else {
        this.toast('开始录音失败');
      }
    },
    stopRecording() {
      var video = this.getVideoModule();
      if (!video || typeof video.stopRecord !== 'function') {
        this.toast('录音模块不可用');
        return;
      }

      try {
        video.stopRecord();
      } catch (e) {
        this.toast(e && e.message ? e.message : '停止录音失败');
        return;
      }

      this.isRecording = false;
      var durationMs = Date.now() - this.recordingStartTime;
      if (!this.recordingFilePath) {
        this.toast('录音文件不存在');
        return;
      }

      var now = new Date();
      this.recordItems.unshift({
        id: Date.now(),
        name: '录音 ' + this.formatDateTimeShort(now),
        path: this.recordingFilePath,
        durationMs: durationMs,
        createdAt: this.formatDateTime(now)
      });
      this.recordingElapsedMs = 0;
      this.recordingStartTime = 0;
      this.recordingFilePath = '';
      this.saveState();
      this.toast('录音已保存');
    },
    playRecord(item) {
      var video = this.getVideoModule();
      if (!video || typeof video.playAudio !== 'function') {
        this.toast('播放模块不可用');
        return;
      }

      if (this.playingRecordId === item.id) {
        try {
          if (typeof video.stopAudio === 'function') video.stopAudio();
        } catch (e) {}
        this.playingRecordId = null;
      } else {
        try {
          if (typeof video.stopAudio === 'function') video.stopAudio();
          video.playAudio(item.path);
        } catch (e) {
          this.toast(e && e.message ? e.message : '播放失败');
          return;
        }
        this.playingRecordId = item.id;
      }
    },
    removeRecord(index) {
      this.recordItems.splice(index, 1);
      this.saveState();
    },
    formatDateKey(date) {
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    },
    formatDateTime(date) {
      return this.formatDateKey(date) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    },
    formatDateTimeShort(date) {
      return (date.getMonth() + 1) + '-' + date.getDate() + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    },
    formatDuration(ms, withFraction) {
      var totalMs = Math.max(0, parseInt(ms || 0, 10));
      var totalSeconds = Math.floor(totalMs / 1000);
      var hours = Math.floor(totalSeconds / 3600);
      var minutes = Math.floor((totalSeconds % 3600) / 60);
      var seconds = totalSeconds % 60;
      var centiseconds = Math.floor((totalMs % 1000) / 10);
      var head = String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
      if (withFraction) return head + '.' + String(centiseconds).padStart(2, '0');
      return head;
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
}
.page-scroller {
    width: 100%;
    height: 100%;
    z-index: 1;
  }
.page-content {
  padding: 42px 20px 28px 20px;
  width: 100%;
}
.record-area {
  width: 100%;
}
.empty-box-vertical {
  width: 100%;
  height: 200px;
  align-items: center;
  justify-content: center;
}
.empty-title {
  color: rgba(255, 255, 255, 0.5);
  font-size: 16px;
}
.empty-desc {
  color: rgba(255, 255, 255, 0.25);
  font-size: 13px;
  margin-top: 8px;
}
.memo-fab {
  position: absolute;
  right: 22px;
  bottom: 22px;
  width: 56px;
  height: 56px;
  border-radius: 28px;
  background-color: #ffffff;
  justify-content: center;
  align-items: center;
  z-index: 100;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  transition-property: transform, opacity, background-color;
  transition-duration: 300ms;
  transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
}
.memo-fab:active {
  transform: scale(0.9);
  opacity: 0.9;
}
.memo-fab-recording {
  background-color: #F87171; /* Softer red */
  transform: scale(1.1);
  box-shadow: 0 0 20px rgba(248, 113, 113, 0.6);
  animation-name: pulse;
  animation-duration: 1.5s;
  animation-iteration-count: infinite;
  animation-timing-function: ease-in-out;
  transition-property: none;
}
@keyframes pulse {
  0% { transform: scale(1.1); box-shadow: 0 0 10px rgba(248, 113, 113, 0.4); }
  50% { transform: scale(1.2); box-shadow: 0 0 25px rgba(248, 113, 113, 0.8); }
  100% { transform: scale(1.1); box-shadow: 0 0 10px rgba(248, 113, 113, 0.4); }
}
.memo-fab-recording .memo-fab-icon {
  color: #ffffff;
}
.memo-fab-icon {
  color: #1F2937;
  font-size: 24px;
  line-height: 24px;
  text-align: center;
}
.memo-item {
  flex-direction: row;
  align-items: center;
  padding: 14px 16px;
  background-color: rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  margin-bottom: 8px;
}
.memo-item:active {
  opacity: 0.7;
}
.memo-toggle {
  width: 24px;
  height: 24px;
  border-radius: 12px;
  border-width: 2px;
  border-color: rgba(255, 255, 255, 0.3);
  justify-content: center;
  align-items: center;
  margin-right: 12px;
}
.memo-toggle-dot {
  width: 12px;
  height: 12px;
  border-radius: 6px;
  background-color: transparent;
}
.memo-toggle-dot-on {
  background-color: #34c759;
}
.memo-main {
  flex: 1;
}
.memo-text {
  color: #ffffff;
  font-size: 16px;
  lines: 1;
  text-overflow: ellipsis;
}
.memo-meta {
  color: rgba(255, 255, 255, 0.4);
  font-size: 12px;
  margin-top: 4px;
}
.memo-actions {
  flex-direction: row;
}
.memo-act {
  color: #38bdf8;
  font-size: 14px;
  margin-left: 16px;
  padding: 4px 8px;
}
.memo-act:active {
  opacity: 0.6;
}
.memo-act-danger {
  color: #ff453a;
}
.anim-base {
  opacity: 0;
  transition-property: opacity, transform;
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  transform: translateY(20px);
}
.anim-active {
  opacity: 1;
  transform: translateY(0);
}
</style>
