<template>
  <div class="camera-container">
    <hole class="camera-hole"></hole>
    
    <div v-if="showFlash" class="flash-overlay"></div>
    
    <div class="controls-area">
      <div :class="['btn-shutter-wrapper', isCapturing ? 'btn-disabled' : '']" @click="takePhoto">
        <div :class="['btn-shutter-outer', { 'btn-shutter-active': isAnimating }]">
          <div class="btn-shutter-inner"></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
const CAMERA_DEVICE = '/dev/video29';
const PREVIEW_DEVICE = '/dev/video30';
const STORAGE_PATH_UP = '/userdisk/Favorite/pics';
const MIN_SPACE_MB = 50;

const PREVIEW_WIDTH = 640;
const PREVIEW_HEIGHT = 360; 
const CAPTURE_WIDTH = 1920;
const CAPTURE_HEIGHT = 1080;

export default {
  data() {
    return {
      previewPid: null,
      isPreviewing: false,
      bridgeReady: false,
      isCapturing: false,
      showFlash: false,
      isAnimating: false,
      modal: null,
      shell: null,
      // 默认物理值，防止获取失败
      physW: 280,
      physH: 936,
    };
  },
  
  created() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
  },

  mounted() {
    setTimeout(() => {
      this.initBridge();
      this.startPreview();
    }, 500);
  },

  beforeDestroy() {
    this.stopPreview();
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
        finalH = Math.round(realW * (360 / 280)); 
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

    async startPreview() {
      if (this.isPreviewing || !this.bridgeReady) return;
      
      const renderRect = this.getRenderRectangleParam();
      const rotation = this.getRotationParam();
      
      // 增加日志输出，方便在 /userdata/applog/gst_preview.log 查看最终生成的坐标
      const cmd = `gst-launch-1.0 v4l2src device=${PREVIEW_DEVICE} ! video/x-raw,width=${PREVIEW_WIDTH},height=${PREVIEW_HEIGHT},framerate=30/1 ! ${rotation} ! kmssink plane-id=75 sync=false driver-name=rockchip force-aspect-ratio=false ${renderRect} > /userdata/applog/gst_preview.log 2>&1 & echo $!`;
      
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

    async takePhoto() {
      if (this.isCapturing) return;
      this.isCapturing = true;
      this.isAnimating = true;
      this.showFlash = true;
      
      setTimeout(() => { this.isAnimating = false; }, 200);
      setTimeout(() => { this.showFlash = false; }, 100);
      
      try {
        if (!(await this.checkStorage())) return;
        await this.ensureDirectory(STORAGE_PATH_UP);
        const timestamp = this.getTimestamp();
        
        // 1. 拍照采集原始 1920x1080 UYVY 横向裸流 (保持不变)
        const cmdCapture = `v4l2-ctl -d ${CAMERA_DEVICE} --silent --set-fmt-video=width=${CAPTURE_WIDTH},height=${CAPTURE_HEIGHT},pixelformat=UYVY --stream-skip=1 --stream-mmap=1 --stream-poll --stream-count=1 --stream-to=/tmp/gc.yuv`;
        
        await this.execCmd(cmdCapture);
        
        const cmdConvert = `ffmpeg -y -f rawvideo -video_size ${CAPTURE_WIDTH}x${CAPTURE_HEIGHT} -pixel_format uyvy422 -i /tmp/gc.yuv -frames:v 1 ${STORAGE_PATH_UP}/IMG_${timestamp}.png`;
        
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
    async checkStorage() {
      try {
        const res = await this.execCmd(`df -m ${STORAGE_PATH_UP} | awk 'NR==2 {print $4}'`);
        return parseInt(res) >= MIN_SPACE_MB;
      } catch (e) { return false; }
    },
    async ensureDirectory(dir) { await this.execCmd(`mkdir -p ${dir}`); },
    getTimestamp() {
      const n = new Date();
      return `${n.getFullYear()}${String(n.getMonth()+1).padStart(2,'0')}${String(n.getDate()).padStart(2,'0')}_${String(n.getHours()).padStart(2,'0')}${String(n.getMinutes()).padStart(2,'0')}${String(n.getSeconds()).padStart(2,'0')}`;
    },
    toast(m) { if (this.modal) this.modal.toast({ message: m, duration: 1.5 }); },
    showInfo(m) { this.toast(m); },
    showError(m) { this.toast('错误: ' + m); },
    onShow() { if (!this.isPreviewing) this.startPreview(); },
    onHide() { this.stopPreview(); }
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
  justify-content: center;
  align-items: center;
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

/* removed multi-class selector */

/* removed multi-class selector */
</style>