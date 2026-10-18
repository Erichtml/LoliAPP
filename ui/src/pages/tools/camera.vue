<template>
  <div class="camera-container">
    <hole class="camera-hole"></hole>

    <div v-if="showFlash" class="flash-overlay"></div>

    <div class="controls-area">
      <div :class="['btn-record-wrapper', isCapturing ? 'btn-disabled' : '']" @click="toggleRecording">
        <div :class="['btn-record-outer', { 'btn-recording': isRecording, 'btn-record-outer-disabled': isCapturing }]">
          <div :class="['btn-record-inner', { 'btn-record-stop': isRecording, 'btn-record-inner-disabled': isCapturing, 'btn-record-stop-disabled': isCapturing && isRecording }]"></div>
        </div>
        <text class="record-label">{{ isRecording ? '停止' : '录像' }}</text>
        <text v-if="isRecording" class="record-time">{{ formatRecordDuration(recordElapsedMs) }}</text>
      </div>

      <div :class="['btn-shutter-wrapper', (isCapturing || isRecording) ? 'btn-disabled' : '']" @click="takePhoto">
        <div :class="['btn-shutter-outer', { 'btn-shutter-active': isAnimating, 'btn-shutter-outer-disabled': (isCapturing || isRecording) }]">
          <div :class="['btn-shutter-inner', { 'btn-shutter-inner-disabled': (isCapturing || isRecording) }]"></div>
        </div>
      </div>

      <div :class="['btn-rotate-wrapper', (isCapturing || isRecording) ? 'btn-disabled' : '', (isCapturing || isRecording) ? 'btn-rotate-disabled' : '']" @click="cycleCaptureRotation">
        <text :class="['btn-rotate-label', { 'btn-rotate-label-disabled': (isCapturing || isRecording) }]">{{ getCaptureRotationLabel() }}</text>
      </div>
    </div>
  </div>
</template>

<script>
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
      modal: null,
      shell: null,
      deviceId: 'UNKNOWN',
      deviceIdLoaded: false,
      // 默认物理值，防止获取失败
      physW: 280,
      physH: 936,
    };
  },

  created() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
  },

  mounted() {
    this._pageDead = false;
    this._pageHidden = false;
    this._cameraGeneration = this._cameraGeneration || 0;
    this._mountedTimer = setTimeout(() => {
      this._mountedTimer = null;
      if (this._pageDead || this._pageHidden) return;
      this.initBridge();
      this.startPreview().catch(() => {});
    }, 500);
  },

  beforeDestroy() {
    this.onUnload();
  },

  methods: {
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
              // 物理窄边作为 W (通常是 266 或 280)
              // 物理长边作为 H (通常是 960 或 936)
              this.physW = Math.min(size.width, size.height);
              this.physH = Math.max(size.width, size.height);
            }
            this.loadDeviceId();
          }
        }
      } catch (e) { console.error('Bridge init failed'); }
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

    getRotationParam() {
      // 保持你之前的 videoflip 参数
      return 'videoflip video-direction=90l qos=false';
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
      if (this.isPreviewing || this._previewStarting || !this.bridgeReady || this._pageHidden || this._pageDead) return;
      const generation = this._cameraGeneration || 0;
      this._previewStarting = true;
      const ownerToken = this.ensureCameraOwner();
      try {
      await this.applyCropForDevice(PREVIEW_DEVICE);
      if (!this.cameraCurrent(generation)) return;

      const renderRect = this.getRenderRectangleParam();
      const rotation = this.getRotationParam();

      // 增加日志输出，方便在 /userdata/applog/gst_preview.log 查看最终生成的坐标
      const previewCaps = `video/x-raw,width=${PREVIEW_ROTATED_WIDTH},height=${PREVIEW_ROTATED_HEIGHT},pixel-aspect-ratio=1/1`;
      const cmd = `env LOLI_CAMERA_OWNER=${ownerToken} gst-launch-1.0 v4l2src device=${PREVIEW_DEVICE} ! video/x-raw,width=${PREVIEW_WIDTH},height=${PREVIEW_HEIGHT},framerate=30/1,pixel-aspect-ratio=1/1 ! ${rotation} ! videoscale ! ${previewCaps} ! kmssink plane-id=75 sync=false driver-name=rockchip force-aspect-ratio=true ${renderRect} > /userdata/applog/gst_preview.log 2>&1 & echo $!`;

        const result = await this.execCmd(cmd);
        const pid = String(result).trim();
        if (this.validCameraPid(pid)) {
          if (!this.cameraCurrent(generation)) {await this.execCmd(this.cameraKillCommand(pid, '-9'));return;}
          this.previewPid = pid;
          this.isPreviewing = true;
        }
      } catch (e) {
        if (this.cameraCurrent(generation)) this.showError('预览启动失败');
      } finally {
        this._previewStarting = false;
        if (!this._pageHidden && !this._pageDead && generation !== (this._cameraGeneration || 0)) this.startPreview().catch(() => {});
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
      if (this.isRecording || this.isCapturing || this._recordStarting || this._pageHidden || this._pageDead) return;
      const generation = this._cameraGeneration || 0;
      this._recordStarting = true;
      const ownerToken = this.ensureCameraOwner();
      try {
        await this.ensureDirectory(STORAGE_PATH_VIDEO);
        if (!(await this.checkStorage(MIN_VIDEO_SPACE_MB, STORAGE_PATH_VIDEO))) {
          this.showError('录像存储空间不足');
          return;
        }
        await this.loadDeviceId();
        await this.applyCropForDevice(CAMERA_DEVICE);
        if (!this.cameraCurrent(generation)) return;

        const outputPath = `${STORAGE_PATH_VIDEO}/${this.getRecordFileName()}`;
        const captureCaps = `video/x-raw,format=NV12,width=${RECORD_WIDTH},height=${RECORD_HEIGHT},framerate=${RECORD_FPS}/1,pixel-aspect-ratio=1/1`;
        const cmd = `env LOLI_CAMERA_OWNER=${ownerToken} gst-launch-1.0 -e v4l2src device=${CAMERA_DEVICE} ! ${captureCaps} ! jpegenc ! avimux ! filesink location="${outputPath}" > /userdata/applog/gst_record.log 2>&1 & echo $!`;

        const result = await this.execCmd(cmd);
        const pid = String(result).trim();
        if (!this.validCameraPid(pid)) throw new Error('record-pid-invalid');
        if (!this.cameraCurrent(generation)) {await this.execCmd(this.cameraKillCommand(pid, '-INT'));return;}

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
        if (this.cameraCurrent(generation)) this.showError('录像启动失败');
      } finally {this._recordStarting = false;}
    },

    async stopRecording() {
      if (!this.validCameraPid(this.recordPid)) {this.recordPid = null;this.isRecording = false;this.clearRecordTimer();return;}
      const pid = this.recordPid;
      const outputPath = this.recordPath;
      this.recordPid = null;
      this.recordPath = '';
      this.isRecording = false;
      this.clearRecordTimer();
      try {
        const owned = this.cameraOwnsPidCommand(pid);
        await this.execCmd('owned() { ' + owned + '; }; owned || exit 0; kill -INT ' + pid + ' 2>/dev/null || true; for i in 1 2 3 4 5; do owned || exit 0; sleep 1; done; owned && kill -TERM ' + pid + ' 2>/dev/null; for i in 1 2 3; do owned || exit 0; sleep 1; done; owned && kill -9 ' + pid + ' 2>/dev/null');
        if (outputPath) await this.execCmd(`ls -l "${outputPath}"`);
        this.showInfo('录像已保存');
      } catch (e) {
        this.showError('录像停止失败');
      }
    },

    async takePhoto() {
      if (this.isCapturing || this.isRecording || this._pageHidden || this._pageDead) return;
      const generation = this._cameraGeneration || 0;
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
        if (!this.cameraCurrent(generation)) return;
        const { date, time, ms } = this.getTimestampParts();
        const fileName = `IMG_${date}_${time}_${ms}_1_${this.deviceId}.JPG`;
        const outputPath = `${STORAGE_PATH_UP}/${fileName}`;

        // 1. 拍照采集原始 1920x1080 UYVY 横向裸流 (保持不变)
        const cmdCapture = `v4l2-ctl -d ${CAMERA_DEVICE} --silent --set-fmt-video=width=${CAPTURE_WIDTH},height=${CAPTURE_HEIGHT},pixelformat=UYVY --stream-skip=1 --stream-mmap=1 --stream-poll --stream-count=1 --stream-to=/tmp/gc.yuv`;

        await this.execCmd(cmdCapture);
        if (!this.cameraCurrent(generation)) return;

        const cmdConvert = `ffmpeg -y -f rawvideo -video_size ${CAPTURE_WIDTH}x${CAPTURE_HEIGHT} -pixel_format uyvy422 -i /tmp/gc.yuv -vf "${this.getCaptureRotationFilter()}" -frames:v 1 -q:v 2 "${outputPath}"`;

        await this.execCmd(cmdConvert);
        this.showInfo(`照片已保存`);
      } catch (e) {
        this.showError('拍照失败');
      } finally {
        this.isCapturing = false;
      }
    },

    // --- 以下辅助方法保持不变 ---
    async execCmd(cmd) {
      if (!this.bridgeReady || !this.shell || !this.shell.exec) throw new Error('Shell not ready');
      // The host can reap children before pclose(), leaving native code=-1 even
      // after a successful command. Capture the command status inside its shell.
      this._cameraShellSequence = (this._cameraShellSequence || 0) + 1;
      const marker = '__LOLI_CAMERA_EXIT_' + this._cameraShellSequence + '__';
      const wrapped = '(\n' + cmd + '\n)\nloli_camera_status=$?\nprintf \'\\n' + marker + '%d\\n\' "$loli_camera_status"';
      const res = this.shell.exec(wrapped);
      const result = res && typeof res.then === 'function' ? await res : res;
      const output = this.normalizeOutput(result);
      const trailer = new RegExp('\\n' + marker + '([0-9]{1,3})\\r?\\n?$').exec(output);
      const nativeCode = result && typeof result === 'object' ? result.code : undefined;
      if (trailer) {
        const status = Number(trailer[1]);
        if (status !== 0 || (typeof nativeCode === 'number' && nativeCode > 0)) {
          throw new Error('Shell command failed (exit ' + (status || nativeCode) + ')');
        }
        return output.slice(0, trailer.index);
      }
      if (typeof nativeCode === 'number' && nativeCode !== 0) {
        throw new Error('Shell command failed (exit ' + nativeCode + ')');
      }
      return output;
    },
    normalizeOutput(res) {
      if (res == null) return '';
      if (typeof res === 'object' && typeof res.output === 'string') return res.output;
      return String(res);
    },
    ensureCameraOwner() {
      if (!this._cameraOwnerToken) this._cameraOwnerToken = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2,14);
      return this._cameraOwnerToken;
    },
    validCameraPid(pid) { return typeof pid === 'string' && /^[1-9][0-9]*$/.test(pid) && Number(pid) > 1; },
    cameraCurrent(generation) {return !this._pageDead && !this._pageHidden && generation === (this._cameraGeneration || 0);},
    cameraOwnsPidCommand(pid) {
      if (!this.validCameraPid(pid) || !/^[A-Za-z0-9_]{1,64}$/.test(this._cameraOwnerToken || '')) return 'false';
      return "tr '\\0' '\\n' < /proc/" + pid + "/environ 2>/dev/null | grep -Fx 'LOLI_CAMERA_OWNER=" + this._cameraOwnerToken + "' >/dev/null";
    },
    cameraKillCommand(pid, signal) {
      return 'if ' + this.cameraOwnsPidCommand(pid) + '; then kill ' + signal + ' ' + pid + ' 2>/dev/null; fi';
    },
    async stopPreview() {
      const pid = this.previewPid;
      this.previewPid = null;
      this.isPreviewing = false;
      if (!this.validCameraPid(pid) || !this._cameraOwnerToken || !this.shell || !this.shell.exec) return;
      try {await this.execCmd(this.cameraKillCommand(pid, '-9'));} catch (_) {}
    },
    async cleanupCameraProcesses() {
      this.clearRecordTimer();
      await Promise.all([this.stopRecording().catch(() => {}), this.stopPreview().catch(() => {})]);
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
      return CAPTURE_ROTATION_FILTERS[this.captureRotationIndex] || CAPTURE_ROTATION_FILTERS[0];
    },
    getCaptureRotationLabel() {
      return CAPTURE_ROTATION_LABELS[this.captureRotationIndex] || CAPTURE_ROTATION_LABELS[0];
    },
    cycleCaptureRotation() {
      if (this.isCapturing || this.isRecording) return;
      this.captureRotationIndex = (this.captureRotationIndex + 1) % CAPTURE_ROTATION_FILTERS.length;
      this.showInfo(`成片方向: ${this.getCaptureRotationLabel()}`);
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
    onShow() {
      if (this._pageDead) return;
      this._pageHidden = false;
      if (!this.bridgeReady) this.initBridge();
      if (!this.isPreviewing) this.startPreview().catch(() => {});
    },
    onHide() {
      this._pageHidden = true;
      this._cameraGeneration = (this._cameraGeneration || 0) + 1;
      if (this._mountedTimer) {clearTimeout(this._mountedTimer);this._mountedTimer = null;}
      this.cleanupCameraProcesses().catch(() => {});
    },
    onUnload() {this._pageDead = true;this.onHide();}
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

.btn-rotate-disabled {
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
</style>
