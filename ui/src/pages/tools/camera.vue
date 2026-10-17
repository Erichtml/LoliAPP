<template>
  <div class="camera-container">
    <!-- 嵌入式取景画面 (替代原 kmssink 硬件覆盖图层，解决 Home 键黑屏与图层穿透问题) -->
    <div class="camera-preview-area">
      <image
        v-if="frameDataUri"
        class="camera-feed"
        :style="feedStyle"
        :src="frameDataUri"
        resize="contain"
      />
      <div v-else class="camera-loading">
        <text class="camera-loading-text">正在启动相机...</text>
      </div>
    </div>
    
    <div class="controls-area">
      <!-- 补光灯开关 (仅在微距模式显示，默认关闭，Loli 原版 UI 结构) -->
      <div v-if="isMacroMode" class="btn-led-wrapper" @click="toggleLed" @tap="toggleLed">
        <div :class="['btn-led-outer', isLedOn ? 'btn-led-on' : '']" @click="toggleLed" @tap="toggleLed">
          <image
            class="btn-led-icon"
            :src="isLedOn ? require('../../res/svg/lightbulb_on.png') : require('../../res/svg/lightbulb_off.png')"
            resize="contain"
          />
        </div>
        <text :class="['btn-led-label', isLedOn ? 'btn-led-label-on' : '']" @click="toggleLed" @tap="toggleLed">{{ isLedOn ? '灯:开' : '灯:关' }}</text>
      </div>
      <div v-else class="btn-ctrl-placeholder"></div>

      <!-- 快门拍照按钮 (Loli 原版 UI) -->
      <div :class="['btn-shutter-wrapper', isCapturing ? 'btn-disabled' : '']" @click="takePhoto" @tap="takePhoto">
        <div :class="['btn-shutter-outer', { 'btn-shutter-active': isAnimating, 'btn-shutter-outer-disabled': isCapturing }]">
          <div :class="['btn-shutter-inner', { 'btn-shutter-inner-disabled': isCapturing }]"></div>
        </div>
      </div>

      <!-- 切换摄像头按钮 (替代原成片方向按钮，Loli 原版 UI 胶囊外观) -->
      <div :class="['btn-switch-wrapper', isCapturing ? 'btn-disabled' : '']" @click="switchCamera" @tap="switchCamera">
        <text class="btn-switch-label" @click="switchCamera" @tap="switchCamera">{{ cameraButtonLabel }}</text>
      </div>
    </div>
  </div>
</template>

<script>
import {
  getCameraDeviceList,
  startCameraStream,
  setCameraLed,
  fetchLatestFrame,
  capturePhoto,
  stopCameraStream,
  checkScreenSleeping
} from '../../res/cameraControl.js';

export default {
  data() {
    return {
      frameDataUri: '',
      isCapturing: false,
      isAnimating: false,
      isLedOn: false,
      isMacroMode: true,
      isSelfie: false,
      currentCameraIndex: 0,
      activeCameraDevice: '/dev/video11',
      availableCameras: [],
      modal: null
    };
  },

  computed: {
    feedStyle() {
      if (this.isMacroMode) {
        // 微距相机物理传感器在 P6 上逆时针 90 度
        return {
          width: '266px',
          height: '200px',
          transform: 'rotate(-90deg)'
        };
      } else if (this.isSelfie) {
        return {
          width: '354px',
          height: '266px',
          transform: 'rotate(180deg)'
        };
      } else {
        return {
          width: '354px',
          height: '266px'
        };
      }
    },

    cameraButtonLabel() {
      if (this.isMacroMode) return '微距';
      if (this.isSelfie) return '自拍';
      return '外接';
    }
  },

  created() {
    try {
      this.modal = weex.requireModule('modal');
    } catch (_) {}
  },

  mounted() {
    this._pageDead = false;
    this._pageHidden = false;
    this._isDeviceSleeping = false;
    this._mountedTimer = setTimeout(() => {
      this._mountedTimer = null;
      if (this._pageDead || this._pageHidden) return;
      this.startSleepMonitor();
      this.startActiveCamera();
    }, 300);
  },

  beforeDestroy() {
    this.onUnload();
  },

  methods: {
    toast(m) {
      if (this.modal && typeof this.modal.toast === 'function') {
        this.modal.toast({ message: m, duration: 1.5 });
      }
    },

    async toggleLed() {
      if (!this.isMacroMode) return;
      this.isLedOn = !this.isLedOn;
      try {
        await setCameraLed(this.isLedOn);
        this.toast(this.isLedOn ? '补光灯: 已开启' : '补光灯: 已关闭');
      } catch (_) {
        this.toast('补光灯控制失败');
      }
    },

    async switchCamera() {
      if (this.isCapturing || this._pageHidden || this._pageDead) return;
      try {
        const list = await getCameraDeviceList();
        this.availableCameras = list;
        if (!list || list.length <= 1) {
          this.toast('未检测到其他摄像头(仅微距)');
          return;
        }

        let nextIdx = (this.currentCameraIndex + 1) % list.length;
        this.currentCameraIndex = nextIdx;
        const nextCam = list[nextIdx];

        if (this.isLedOn) {
          this.isLedOn = false;
          await setCameraLed(false);
        }

        this.stopPolling();
        await stopCameraStream();
        this.frameDataUri = '';

        this.activeCameraDevice = nextCam.id;
        this.isMacroMode = (nextCam.type === 'macro' || nextCam.isMacro);
        this.isSelfie = !!nextCam.isSelfie;

        this.toast(`已切至: ${nextCam.name || (this.isMacroMode ? '微距' : '外接')}`);

        await startCameraStream({
          device: nextCam.id,
          type: nextCam.type,
          isMacro: this.isMacroMode,
          led: false
        });

        this.startPolling();
      } catch (e) {
        this.toast('切换摄像头失败');
      }
    },

    async startActiveCamera() {
      if (this._pageHidden || this._pageDead || this._isDeviceSleeping) return;
      try {
        const list = await getCameraDeviceList();
        this.availableCameras = list;
        const current = list[this.currentCameraIndex] || list[0] || { id: '/dev/video11', type: 'macro', isMacro: true };
        this.activeCameraDevice = current.id;
        this.isMacroMode = (current.type === 'macro' || current.isMacro);
        this.isSelfie = !!current.isSelfie;

        // 启动后台图像流 (默认关灯)
        await startCameraStream({
          device: current.id,
          type: current.type,
          isMacro: this.isMacroMode,
          led: false
        });

        this.startPolling();
      } catch (e) {
        this.toast('相机启动失败');
      }
    },

    startPolling() {
      this.stopPolling();
      this._frameTimer = setInterval(async () => {
        if (this._isFetching || this._pageHidden || this._pageDead || this._isDeviceSleeping) return;
        this._isFetching = true;
        try {
          const frame = await fetchLatestFrame();
          if (this._pageHidden || this._pageDead || this._isDeviceSleeping) return;
          if (frame && frame.uri) {
            this.frameDataUri = frame.uri;
          }
        } catch (_) {}
        finally {
          this._isFetching = false;
        }
      }, 40);
    },

    stopPolling() {
      if (this._frameTimer) {
        clearInterval(this._frameTimer);
        this._frameTimer = null;
      }
      this._isFetching = false;
    },

    startSleepMonitor() {
      if (this._sleepTimer) clearInterval(this._sleepTimer);
      this._lastHeartbeat = Date.now();
      this._sleepTimer = setInterval(async () => {
        if (this._pageDead || this._pageHidden) return;
        const now = Date.now();
        const delta = now - this._lastHeartbeat;
        this._lastHeartbeat = now;
        const kernelSuspended = (delta > 2000);

        let sleeping = false;
        try {
          sleeping = await checkScreenSleeping();
        } catch (_) {}

        if (sleeping || kernelSuspended) {
          if (!this._isDeviceSleeping) {
            this._isDeviceSleeping = true;
            this.stopPolling();
            if (this.isLedOn) {
              this.isLedOn = false;
              try { await setCameraLed(false); } catch (_) {}
            }
            await stopCameraStream();
          }
        } else {
          if (this._isDeviceSleeping) {
            this._isDeviceSleeping = false;
            if (!this._pageDead && !this._pageHidden) {
              if (this._wakeTimer) clearTimeout(this._wakeTimer);
              this._wakeTimer = setTimeout(async () => {
                this._wakeTimer = null;
                if (this._pageDead || this._pageHidden || this._isDeviceSleeping) return;
                await this.startActiveCamera();
              }, 300);
            }
          }
        }
      }, 400);
    },

    async takePhoto() {
      if (this.isCapturing || this._pageHidden || this._pageDead) return;
      this.isCapturing = true;
      this.isAnimating = true;

      setTimeout(() => { this.isAnimating = false; }, 200);

      try {
        let flipMode = 'none';
        if (this.isMacroMode) {
          flipMode = 'macro';
        } else if (this.isSelfie) {
          flipMode = 'selfie';
        } else {
          flipMode = 'none';
        }

        const res = await capturePhoto('', flipMode);
        if (res && res.success) {
          const fname = res.filename || 'IMG_PHOTO.jpg';
          this.toast(`拍照成功: ${fname}`);
        } else {
          this.toast('拍照保存失败');
        }
      } catch (e) {
        this.toast('拍照失败');
      } finally {
        this.isCapturing = false;
      }
    },

    async cleanup() {
      this._pageHidden = true;
      if (this._sleepTimer) {
        clearInterval(this._sleepTimer);
        this._sleepTimer = null;
      }
      if (this._wakeTimer) {
        clearTimeout(this._wakeTimer);
        this._wakeTimer = null;
      }
      if (this._mountedTimer) {
        clearTimeout(this._mountedTimer);
        this._mountedTimer = null;
      }
      this.stopPolling();
      if (this.isLedOn) {
        this.isLedOn = false;
        try { await setCameraLed(false); } catch (_) {}
      }
      this.frameDataUri = '';
      await stopCameraStream();
    },

    onShow() {
      if (this._pageDead) return;
      this._pageHidden = false;
      this._isDeviceSleeping = false;
      this.startSleepMonitor();
      this.startActiveCamera();
    },

    onHide() {
      this._pageHidden = true;
      this.cleanup();
    },

    onUnload() {
      this._pageDead = true;
      this.cleanup();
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
  background-color: #000000;
  overflow: hidden;
}

/* 嵌入式取景画廊：居中对齐，纯黑背景 */
.camera-preview-area {
  position: absolute;
  top: 0;
  left: 0;
  right: 90px;
  height: 100%;
  align-items: center;
  justify-content: center;
  background-color: #000000;
}

.camera-feed {
  background-color: #000000;
}

.camera-loading {
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}

.camera-loading-text {
  color: #888888;
  font-size: 14px;
  text-align: center;
}

/* 右侧控制栏 (专为 960x266 竖向空间定制，居中且等距分布) */
.controls-area {
  position: absolute;
  top: 0;
  right: 0;
  width: 90px;
  height: 100%;
  flex-direction: column;
  justify-content: space-around;
  align-items: center;
  background-color: rgba(18, 18, 22, 0.65);
  border-left-width: 1px;
  border-left-style: solid;
  border-left-color: rgba(255, 255, 255, 0.08);
  z-index: 10;
}

/* 补光灯开关 (仅在微距模式显示，Loli 风格) */
.btn-led-wrapper {
  width: 70px;
  justify-content: center;
  align-items: center;
}

.btn-led-outer {
  width: 46px;
  height: 46px;
  border-radius: 23px;
  border-width: 2px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.4);
  justify-content: center;
  align-items: center;
  background-color: rgba(255, 255, 255, 0.08);
}

.btn-led-on {
  border-color: #ffd000;
  background-color: rgba(255, 208, 0, 0.22);
}

.btn-led-icon {
  width: 26px;
  height: 26px;
}

.btn-led-label {
  margin-top: 4px;
  color: rgba(255, 255, 255, 0.8);
  font-size: 11px;
  text-align: center;
}

.btn-led-label-on {
  color: #ffd000;
}

.btn-ctrl-placeholder {
  width: 70px;
  height: 54px;
}

/* 快门按钮 (Loli 原版 UI) */
.btn-shutter-wrapper {
  width: 60px;
  height: 60px;
  justify-content: center;
  align-items: center;
}

.btn-shutter-outer {
  width: 58px;
  height: 58px;
  border-radius: 29px;
  border-width: 3px;
  border-style: solid;
  border-color: #ffffff;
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
  width: 44px;
  height: 44px;
  border-radius: 22px;
  background-color: #ffffff;
}

.btn-shutter-outer-disabled {
  border-color: #666666;
}

.btn-shutter-inner-disabled {
  background-color: #666666;
}

/* 切换摄像头按钮 (Loli 原版 UI 胶囊外观) */
.btn-switch-wrapper {
  width: 64px;
  height: 32px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.65);
  border-radius: 16px;
  background-color: rgba(255, 255, 255, 0.12);
}

.btn-switch-label {
  color: #ffffff;
  font-size: 13px;
  text-align: center;
}

.btn-disabled {
  opacity: 0.4;
}
</style>
