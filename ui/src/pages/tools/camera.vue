<template>
  <div class="camera-container" :class="isY07Portrait ? 'camera-container-y07' : ''">
    <hole class="camera-hole" :class="y07Classes('camera-hole')"></hole>
    
    <div v-if="showFlash" class="flash-overlay" :class="y07Classes('flash-overlay')"></div>

    <div v-if="isY07Portrait" class="y07-camera-top" :class="y07Classes('y07-camera-top')">
      <div class="y07-camera-back" @click="closeCamera" :class="y07Classes('y07-camera-back')"><text class="y07-camera-back-text" :class="y07Classes('y07-camera-back-text')">‹</text></div>
      <text class="y07-camera-title" :class="y07Classes('y07-camera-title')">相机</text>
      <div class="y07-camera-top-spacer" :class="y07Classes('y07-camera-top-spacer')"></div>
    </div>
    
    <div class="controls-area" :class="y07Classes('controls-area')">
      <div :class="['btn-record-wrapper', isY07Portrait ? 'y07-btn-record-wrapper' : '', isCapturing ? 'btn-disabled' : '']" @click="toggleRecording">
        <div :class="['btn-record-outer', isY07Portrait ? 'y07-btn-record-outer' : '', { 'btn-recording': isRecording, 'btn-record-outer-disabled': isCapturing }]">
          <div :class="['btn-record-inner', isY07Portrait ? 'y07-btn-record-inner' : '', { 'btn-record-stop': isRecording, 'btn-record-inner-disabled': isCapturing, 'btn-record-stop-disabled': isCapturing && isRecording }]"></div>
        </div>
        <text class="record-label" :class="y07Classes('record-label')">{{ isRecording ? '停止' : '录像' }}</text>
        <text v-if="isRecording" class="record-time" :class="y07Classes('record-time')">{{ formatRecordDuration(recordElapsedMs) }}</text>
      </div>

      <div :class="['btn-shutter-wrapper', isY07Portrait ? 'y07-btn-shutter-wrapper' : '', (isCapturing || isRecording) ? 'btn-disabled' : '']" @click="takePhoto">
        <div :class="['btn-shutter-outer', isY07Portrait ? 'y07-btn-shutter-outer' : '', { 'btn-shutter-active': isAnimating, 'btn-shutter-outer-disabled': (isCapturing || isRecording) }]">
          <div :class="['btn-shutter-inner', isY07Portrait ? 'y07-btn-shutter-inner' : '', { 'btn-shutter-inner-disabled': (isCapturing || isRecording) }]"></div>
        </div>
      </div>

      <div :class="[(isCapturing || isRecording) ? 'btn-rotate-wrapper-disabled' : 'btn-rotate-wrapper', isY07Portrait ? 'y07-btn-rotate-wrapper' : '']" @click="cycleCaptureRotation">
        <text :class="['btn-rotate-label', isY07Portrait ? 'y07-btn-rotate-label' : '', { 'btn-rotate-label-disabled': (isCapturing || isRecording) }]">{{ getCaptureRotationLabel() }}</text>
      </div>
    </div>
  </div>
</template>

<script>
import { nativeTarget } from '../../res/version.js';

const CAMERA_DEVICE = '/dev/video29';
const PREVIEW_DEVICE = '/dev/video30';
const STORAGE_PATH_UP = '/userdisk/Pictures';
const STORAGE_PATH_VIDEO = STORAGE_PATH_UP;
const MIN_SPACE_MB = 50;
const MIN_VIDEO_SPACE_MB = 200;

const PREVIEW_WIDTH = 640;
const PREVIEW_HEIGHT = 360; 
const CAPTURE_WIDTH = 1920;
const CAPTURE_HEIGHT = 1080;
const CAPTURE_ROTATION_FILTERS = [
  'setsar=1',
  'transpose=1,setsar=1',
  'hflip,vflip,setsar=1',
  'transpose=2,setsar=1',
];
const CAPTURE_ROTATION_LABELS = ['正', '右', '倒', '左'];
const PREVIEW_ROTATED_WIDTH = PREVIEW_HEIGHT;
const PREVIEW_ROTATED_HEIGHT = PREVIEW_WIDTH;
const RECORD_FPS = 30;
const RECORD_WIDTH = 1280;
const RECORD_HEIGHT = 720;

export default {
  data() {
    return {
      previewPid: null,
      recordPid: null,
      recordPath: '',
      isPreviewing: false,
      isRecording: false,
      recordElapsedMs: 0,
      recordStartedAt: 0,
      recordTimer: null,
      bridgeReady: false,
      isCapturing: false,
      showFlash: false,
      isAnimating: false,
      captureRotationIndex: 0,
      isY07Portrait: nativeTarget === 'y07',
      modal: null,
      shell: null,
      deviceId: 'UNKNOWN',
      deviceIdLoaded: false,
      // 默认物理值，防止获取失败
      physW: 280,
      physH: 936,
      previewStartTimer: null,
      previewStartAttempt: 0,
    };
  },
  
  created() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
  },

  mounted() {
    this.schedulePreviewStart(0);
  },

  beforeDestroy() {
    if (this.previewStartTimer) {
      clearTimeout(this.previewStartTimer);
      this.previewStartTimer = null;
    }
    this.clearRecordTimer();
    this.stopRecording();
    this.stopPreview();
  },

  methods: {
    y07Classes: function (classNames) {
      if (!this.isY07Portrait) return '';
      return String(classNames || '').split(/\s+/).filter(Boolean).map(function (name) { return 'y07-' + name; }).join(' ');
    },
    initBridge() {
      try {
        let M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          if (this.shell && this.shell.exec) {
            this.bridgeReady = true;
            let size = this.shell.getScreenSize();
            if (size && size.width && size.height) {
              // Shell width/height are Falcon logical coordinates on Y07;
              // KMS needs the independently reported physical panel size.
              const reportedW = Number(size.physicalWidth || size.width);
              const reportedH = Number(size.physicalHeight || size.height);
              this.physW = Math.min(reportedW, reportedH);
              this.physH = Math.max(reportedW, reportedH);
            }
            this.loadDeviceId();
          }
        }
      } catch (e) { console.error('Bridge init failed'); }
    },

    schedulePreviewStart(attempt) {
      if (this.isPreviewing) return;
      if (this.previewStartTimer) clearTimeout(this.previewStartTimer);
      this.previewStartAttempt = Math.max(0, Number(attempt) || 0);
      var self = this;
      this.previewStartTimer = setTimeout(function () {
        self.previewStartTimer = null;
        self.initBridge();
        if (!self.bridgeReady) {
          if (self.previewStartAttempt < 16) self.schedulePreviewStart(self.previewStartAttempt + 1);
          else self.showError('相机组件初始化失败');
          return;
        }
        self.startPreview();
      }, this.previewStartAttempt === 0 ? 500 : 250);
    },

    getRenderRectangleParam() {
      const realW = this.physW; // 物理短边 (约 266 或 280)
      const realH = this.physH; // 物理长边 (约 960 或 936)

      const is960x266 = (Math.abs(realH - 960) < 10 && Math.abs(realW - 266) < 10);

      let offsetX, offsetY, finalW, finalH;

      if (is960x266) {
        // 【严格对齐 video.vue】
        // 视觉 Top 对应物理 X
        // 视觉 Left 对应物理 Y
        offsetX = 108; // 对应 videoTop
        offsetY = 244; // 对应 videoLeft
        finalW = 266;  // 对应 videoHeight
        finalH = 472;  // 对应 videoWidth
      } else {
        // 兼容你之前的普通 280x936 屏幕
        finalW = realW; 
        finalH = Math.round(realW * (PREVIEW_ROTATED_HEIGHT / PREVIEW_ROTATED_WIDTH));
        offsetX = 0;
        offsetY = Math.round((realH - finalH) / 2);
      }

      // 强制偶数对齐，满足 Rockchip 硬件图层要求
      offsetX = (offsetX >> 1) << 1;
      offsetY = (offsetY >> 1) << 1;
      finalW = (finalW >> 1) << 1;
      finalH = (finalH >> 1) << 1;

      return `render-rectangle="<${offsetX},${offsetY},${finalW},${finalH}>"`;
    },

    getEffectiveRotationDegrees() {
      var platformBase = this.isY07Portrait ? 180 : 0;
      return (platformBase + this.captureRotationIndex * 90) % 360;
    },

    getRotationParam() {
      // The sensor's historical preview baseline is 90l (270 degrees).  Y07
      // needs one additional 180-degree transform, so its default becomes 90r.
      var degrees = (270 + this.getEffectiveRotationDegrees()) % 360;
      var direction = degrees === 90 ? '90r' : (degrees === 180 ? '180' : (degrees === 270 ? '90l' : 'identity'));
      return 'videoflip video-direction=' + direction + ' qos=false';
    },

    parseSelectionRect(raw) {
      const text = String(raw || '');
      const m = text.match(/Left\s+(\d+),\s*Top\s+(\d+),\s*Width\s+(\d+),\s*Height\s+(\d+)/i);
      if (!m) return null;
      return {
        left: parseInt(m[1], 10) || 0,
        top: parseInt(m[2], 10) || 0,
        width: parseInt(m[3], 10) || 0,
        height: parseInt(m[4], 10) || 0,
      };
    },

    buildCentered16By9Crop(bounds) {
      if (!bounds || !bounds.width || !bounds.height) return null;
      let width = bounds.width;
      let height = Math.floor((width * 9) / 16);
      let left = bounds.left || 0;
      let top = (bounds.top || 0) + Math.floor((bounds.height - height) / 2);

      if (height > bounds.height) {
        height = bounds.height;
        width = Math.floor((height * 16) / 9);
        left = (bounds.left || 0) + Math.floor((bounds.width - width) / 2);
        top = bounds.top || 0;
      }

      left = (left >> 1) << 1;
      top = (top >> 1) << 1;
      width = (width >> 1) << 1;
      height = (height >> 1) << 1;

      return { left, top, width, height };
    },

    async applyCropForDevice(device) {
      const rawBounds = await this.execCmd(`v4l2-ctl -d ${device} --get-selection=target=crop_bounds`);
      const bounds = this.parseSelectionRect(rawBounds);
      const crop = this.buildCentered16By9Crop(bounds);
      if (!crop) throw new Error('crop-bounds-unavailable');
      await this.execCmd(`v4l2-ctl -d ${device} --set-crop top=${crop.top},left=${crop.left},width=${crop.width},height=${crop.height}`);
      return crop;
    },

    async startPreview() {
      if (this.isPreviewing || !this.bridgeReady) return;
      await this.applyCropForDevice(PREVIEW_DEVICE);
      
      const renderRect = this.getRenderRectangleParam();
      const rotation = this.getRotationParam();
      
      // 增加日志输出，方便在 /userdata/applog/gst_preview.log 查看最终生成的坐标
      const previewCaps = `video/x-raw,width=${PREVIEW_ROTATED_WIDTH},height=${PREVIEW_ROTATED_HEIGHT},pixel-aspect-ratio=1/1`;
      const cmd = `gst-launch-1.0 v4l2src device=${PREVIEW_DEVICE} ! video/x-raw,width=${PREVIEW_WIDTH},height=${PREVIEW_HEIGHT},framerate=30/1,pixel-aspect-ratio=1/1 ! ${rotation} ! videoscale ! ${previewCaps} ! kmssink plane-id=75 sync=false driver-name=rockchip force-aspect-ratio=true ${renderRect} > /userdata/applog/gst_preview.log 2>&1 & echo $!`;
      
      try {
        const result = await this.execCmd(cmd);
        const pid = String(result).trim();
        if (pid && !isNaN(parseInt(pid))) {
          this.previewPid = pid;
          this.isPreviewing = true;
        }
      } catch (e) {
        this.showError('预览启动失败');
      }
    },

    getRecordFileName() {
      const { date, time, ms } = this.getTimestampParts();
      return `VID_${date}_${time}_${ms}_1_${this.deviceId}.avi`;
    },

    formatRecordDuration(ms) {
      const totalSec = Math.max(Math.floor((Number(ms) || 0) / 1000), 0);
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;
      if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },

    updateRecordElapsed() {
      if (!this.recordStartedAt) {
        this.recordElapsedMs = 0;
        return;
      }
      this.recordElapsedMs = Math.max(Date.now() - this.recordStartedAt, 0);
    },

    startRecordTimer() {
      this.clearRecordTimer();
      this.recordStartedAt = Date.now();
      this.updateRecordElapsed();
      this.recordTimer = setInterval(() => {
        this.updateRecordElapsed();
      }, 500);
    },

    clearRecordTimer() {
      if (this.recordTimer) {
        clearInterval(this.recordTimer);
        this.recordTimer = null;
      }
      this.recordStartedAt = 0;
      this.recordElapsedMs = 0;
    },

    async toggleRecording() {
      if (this.isRecording) await this.stopRecording();
      else await this.startRecording();
    },

    async startRecording() {
      if (this.isRecording || this.isCapturing) return;
      try {
        await this.ensureDirectory(STORAGE_PATH_VIDEO);
        if (!(await this.checkStorage(MIN_VIDEO_SPACE_MB, STORAGE_PATH_VIDEO))) {
          this.showError('录像存储空间不足');
          return;
        }
        await this.loadDeviceId();
        await this.applyCropForDevice(CAMERA_DEVICE);

        const outputPath = `${STORAGE_PATH_VIDEO}/${this.getRecordFileName()}`;
        const captureCaps = `video/x-raw,format=NV12,width=${RECORD_WIDTH},height=${RECORD_HEIGHT},framerate=${RECORD_FPS}/1,pixel-aspect-ratio=1/1`;
        const degrees = this.getEffectiveRotationDegrees();
        const direction = degrees === 90 ? '90r' : (degrees === 180 ? '180' : (degrees === 270 ? '90l' : 'identity'));
        const cmd = `gst-launch-1.0 -e v4l2src device=${CAMERA_DEVICE} ! ${captureCaps} ! videoflip video-direction=${direction} qos=false ! jpegenc ! avimux ! filesink location="${outputPath}" > /userdata/applog/gst_record.log 2>&1 & echo $!`;

        const result = await this.execCmd(cmd);
        const pid = String(result).trim();
        if (!pid || isNaN(parseInt(pid))) throw new Error('record-pid-invalid');

        this.recordPid = pid;
        this.recordPath = outputPath;
        this.isRecording = true;
        this.startRecordTimer();
        this.showInfo('开始录像');
      } catch (e) {
        this.recordPid = null;
        this.recordPath = '';
        this.isRecording = false;
        this.clearRecordTimer();
        this.showError('录像启动失败');
      }
    },

    async stopRecording() {
      if (!this.recordPid) return;
      const pid = this.recordPid;
      const outputPath = this.recordPath;
      this.recordPid = null;
      this.recordPath = '';
      this.isRecording = false;
      this.clearRecordTimer();
      try {
        await this.execCmd(`sh -c 'kill -INT ${pid} 2>/dev/null || true; for i in 1 2 3 4 5; do kill -0 ${pid} 2>/dev/null || exit 0; sleep 1; done; kill -TERM ${pid} 2>/dev/null || true; for i in 1 2 3; do kill -0 ${pid} 2>/dev/null || exit 0; sleep 1; done; kill -9 ${pid} 2>/dev/null || true'`);
        if (outputPath) await this.execCmd(`ls -l "${outputPath}"`);
        this.showInfo('录像已保存');
      } catch (e) {
        this.showError('录像停止失败');
      }
    },

    async takePhoto() {
      if (this.isCapturing || this.isRecording) return;
      this.isCapturing = true;
      this.isAnimating = true;
      this.showFlash = true;
      
      setTimeout(() => { this.isAnimating = false; }, 200);
      setTimeout(() => { this.showFlash = false; }, 100);
      
      try {
        await this.ensureDirectory(STORAGE_PATH_UP);
        if (!(await this.checkStorage())) return;
        await this.loadDeviceId();
        await this.applyCropForDevice(CAMERA_DEVICE);
        const { date, time, ms } = this.getTimestampParts();
        const fileName = `IMG_${date}_${time}_${ms}_1_${this.deviceId}.JPG`;
        const outputPath = `${STORAGE_PATH_UP}/${fileName}`;
        
        // 1. 拍照采集原始 1920x1080 UYVY 横向裸流 (保持不变)
        const cmdCapture = `v4l2-ctl -d ${CAMERA_DEVICE} --silent --set-fmt-video=width=${CAPTURE_WIDTH},height=${CAPTURE_HEIGHT},pixelformat=UYVY --stream-skip=1 --stream-mmap=1 --stream-poll --stream-count=1 --stream-to=/tmp/gc.yuv`;
        
        await this.execCmd(cmdCapture);
        
        const cmdConvert = `ffmpeg -y -f rawvideo -video_size ${CAPTURE_WIDTH}x${CAPTURE_HEIGHT} -pixel_format uyvy422 -i /tmp/gc.yuv -vf "${this.getCaptureRotationFilter()}" -frames:v 1 -q:v 2 "${outputPath}"`;
        
        await this.execCmd(cmdConvert);
        this.showInfo(`照片已保存`);  
      } catch (e) {
        this.showError('拍照失败');
      } finally {
        try { await this.execCmd('rm -f /tmp/gc.yuv'); } catch (e) {}
        this.isCapturing = false;
      }
    },

    // --- 以下辅助方法保持不变 ---
    async execCmd(cmd) {
      if (!this.bridgeReady || !this.shell || !this.shell.exec) throw new Error('Shell not ready');
      const res = this.shell.exec(cmd);
      return this.normalizeOutput(res && typeof res.then === 'function' ? await res : res);
    },
    normalizeOutput(res) {
      if (res == null) return '';
      if (typeof res === 'object' && typeof res.output === 'string') return res.output;
      return String(res);
    },
    async stopPreview() {
      if (this.previewPid) {
        await this.execCmd(`kill -9 ${this.previewPid}`);
        this.previewPid = null;
        this.isPreviewing = false;
      }
    },
    async checkStorage(minSpaceMb = MIN_SPACE_MB, targetPath = STORAGE_PATH_UP) {
      try {
        const res = await this.execCmd(`df -m ${targetPath} 2>/dev/null | awk 'NR==2 {print $4}' || df -m /userdisk | awk 'NR==2 {print $4}'`);
        return parseInt(res) >= minSpaceMb;
      } catch (e) { return false; }
    },
    async ensureDirectory(dir) { await this.execCmd(`mkdir -p "${dir}"`); },
    getTimestampParts() {
      const n = new Date();
      const date = `${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, '0')}${String(n.getDate()).padStart(2, '0')}`;
      const time = `${String(n.getHours()).padStart(2, '0')}${String(n.getMinutes()).padStart(2, '0')}${String(n.getSeconds()).padStart(2, '0')}`;
      const ms = String(n.getMilliseconds()).padStart(3, '0');
      return { date, time, ms };
    },
    getCaptureRotationFilter() {
      var effectiveIndex = Math.round(this.getEffectiveRotationDegrees() / 90) % 4;
      return CAPTURE_ROTATION_FILTERS[effectiveIndex] || CAPTURE_ROTATION_FILTERS[0];
    },
    getCaptureRotationLabel() {
      return CAPTURE_ROTATION_LABELS[this.captureRotationIndex] || CAPTURE_ROTATION_LABELS[0];
    },
    async cycleCaptureRotation() {
      if (this.isCapturing || this.isRecording) return;
      this.captureRotationIndex = (this.captureRotationIndex + 1) % CAPTURE_ROTATION_FILTERS.length;
      this.showInfo(`成片方向: ${this.getCaptureRotationLabel()}`);
      if (this.isPreviewing) {
        await this.stopPreview();
        await this.startPreview();
      }
    },
    closeCamera() {
      try { this.$falcon.finish(); } catch (e) {}
    },
    sanitizeDeviceId(raw) {
      return String(raw || '')
        .trim()
        .replace(/[^0-9A-Za-z]/g, '')
        .toUpperCase();
    },
    async loadDeviceId() {
      if (this.deviceIdLoaded) return;
      this.deviceIdLoaded = true;
      if (!this.bridgeReady) return;
      const cmds = [
        'cat /proc/device-tree/serial-number 2>/dev/null',
        "cat /proc/cpuinfo 2>/dev/null | awk -F': ' '/Serial/ {print $2; exit}'",
        'cat /etc/machine-id 2>/dev/null',
      ];
      for (let i = 0; i < cmds.length; i++) {
        try {
          const out = await this.execCmd(cmds[i]);
          const id = this.sanitizeDeviceId(out);
          if (id) {
            this.deviceId = id;
            return;
          }
        } catch (e) {}
      }
    },
    toast(m) { if (this.modal) this.modal.toast({ message: m, duration: 1.5 }); },
    showInfo(m) { this.toast(m); },
    showError(m) { this.toast('错误: ' + m); },
    onShow() { if (!this.isPreviewing) this.schedulePreviewStart(0); },
    onHide() {
      this.clearRecordTimer();
      this.stopRecording();
      this.stopPreview();
    }
  }
};
</script>

<style scoped>
.camera-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: black;
}

.camera-hole {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background-color: transparent; 
}

.y07-controls-area {
  left: 42px;
  right: 42px;
  bottom: 83px;
  height: 250px;
  padding-left: 42px;
  padding-right: 42px;
}

.y07-camera-top {
  position: absolute;
  left: 42px;
  right: 42px;
  top: 83px;
  height: 146px;
  flex-direction: row;
  align-items: center;
  z-index: 20;
}

.y07-camera-back,
.y07-camera-top-spacer {
  width: 125px;
  height: 125px;
  border-radius: 63px;
  justify-content: center;
  align-items: center;
}

.y07-camera-back { background-color: rgba(0,0,0,0.5); }
.y07-camera-back-text { color: #ffffff; font-size: 88px; line-height: 112px; }
.y07-camera-title { flex: 1; color: #ffffff; font-size: 52px; font-weight: 600; text-align: center; }

.flash-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: black;
  z-index: 5;
  opacity: 0.8;
}

.controls-area {
  position: absolute;
  top: 0;
  right: 0;
  width: 100px;
  height: 100%;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background-color: rgba(0, 0, 0, 0.3);
  z-index: 10;
}

.btn-shutter-wrapper {
  width: 70px;
  height: 70px;
  margin-top: 18px;
  justify-content: center;
  align-items: center;
}

.btn-rotate-wrapper {
  width: 70px;
  height: 36px;
  margin-top: 12px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.7);
  border-radius: 18px;
  background-color: rgba(255, 255, 255, 0.08);
}

.btn-rotate-label {
  color: #ffffff;
  font-size: 14px;
  text-align: center;
}

.btn-rotate-label-disabled {
  color: #999999;
}

.btn-record-wrapper {
  width: 70px;
  justify-content: center;
  align-items: center;
}

.btn-record-outer {
  width: 54px;
  height: 54px;
  border-radius: 27px;
  border-width: 3px;
  border-style: solid;
  border-color: #ff4d4f;
  justify-content: center;
  align-items: center;
  background-color: rgba(255, 77, 79, 0.1);
}

.btn-record-inner {
  width: 34px;
  height: 34px;
  border-radius: 17px;
  background-color: #ff4d4f;
}

.btn-recording {
  border-color: #ffffff;
  background-color: rgba(255, 77, 79, 0.25);
}

.btn-record-stop {
  width: 20px;
  height: 20px;
  border-radius: 4px;
}

.record-label {
  margin-top: 8px;
  color: #ffffff;
  font-size: 12px;
  text-align: center;
}

.record-time {
  margin-top: 4px;
  color: #ffb3b4;
  font-size: 11px;
  text-align: center;
}

.btn-shutter-outer {
  width: 70px;
  height: 70px;
  border-radius: 35px;
  border-width: 3px;
  border-style: solid;
  border-color: white;
  justify-content: center;
  align-items: center;
  background-color: transparent;
  transition-property: transform;
  transition-duration: 200ms;
  transition-timing-function: ease-out;
}

.btn-shutter-active {
  transform: scale(0.85);
}

.btn-shutter-inner {
  width: 50px;
  height: 50px;
  border-radius: 25px;
  background-color: white;
}

.btn-shutter-outer-disabled {
  border-color: #666666;
}

.btn-shutter-inner-disabled {
  background-color: #666666;
}

.btn-rotate-wrapper-disabled {
  width: 70px;
  height: 36px;
  margin-top: 12px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-style: solid;
  border-radius: 18px;
  border-color: rgba(102, 102, 102, 0.8);
  background-color: rgba(102, 102, 102, 0.15);
}

.btn-record-outer-disabled {
  border-color: #666666;
  background-color: rgba(102, 102, 102, 0.15);
}

.btn-record-inner-disabled,
.btn-record-stop-disabled {
  background-color: #666666;
}

/* Keep Y07 controls in Falcon's portrait coordinate system.  These rules
 * intentionally come after the legacy landscape camera rules so the old
 * right-side rail cannot override the portrait bottom controls. */
.y07-camera-hole {
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
}

.y07-controls-area {
  top: 1661px;
  left: 42px;
  right: 42px;
  bottom: auto;
  width: 852px;
  height: 250px;
  padding-left: 42px;
  padding-right: 42px;
  flex-direction: row;
  justify-content: space-around;
  align-items: center;
  background-color: rgba(0, 0, 0, 0.38);
  border-radius: 42px;
}

.y07-btn-record-wrapper,
.y07-btn-shutter-wrapper,
.y07-btn-rotate-wrapper {
  width: 208px;
  height: 208px;
  margin-top: 0;
  justify-content: center;
  align-items: center;
}

.y07-btn-record-outer {
  width: 130px;
  height: 130px;
  border-radius: 65px;
  border-width: 7px;
}

.y07-btn-record-inner {
  width: 82px;
  height: 82px;
  border-radius: 41px;
}

.y07-btn-shutter-outer {
  width: 156px;
  height: 156px;
  border-radius: 78px;
  border-width: 7px;
}

.y07-btn-shutter-inner {
  width: 112px;
  height: 112px;
  border-radius: 56px;
}

.y07-btn-rotate-wrapper {
  border-width: 3px;
  border-radius: 52px;
}

.y07-record-label,
.y07-record-time,
.y07-btn-rotate-label {
  font-size: 38px;
  line-height: 48px;
}
</style>
