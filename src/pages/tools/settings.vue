<template>
  <div class="app">
    <!-- 左侧：日志区 -->
    <div class="log-area">
      <text class="log-title">SYSTEM LOGS</text>
      <div class="log-box">
        <text v-for="(item, i) in logs" :key="i" class="log-text" :style="{color: item.color}">> {{item.msg}}</text>
      </div>
      
      <!-- 系统信息栏 -->
      <div class="info-bar">
        <div class="info-item">
          <text class="info-label">屏幕</text>
          <text class="info-value">{{ screenInfo }}</text>
        </div>
        <div class="info-item">
          <text class="info-label">音频</text>
          <div class="driver-status">
            <div class="mini-dot" :style="{backgroundColor: audioDriver.ready ? '#00e676':'#ff5252'}"></div>
            <text class="info-value">{{ audioDriver.name }}</text>
          </div>
        </div>
        <div class="info-item">
          <text class="info-label">视频</text>
          <div class="driver-status">
            <div class="mini-dot" :style="{backgroundColor: videoDriver.ready ? '#00e676':'#ff5252'}"></div>
            <text class="info-value">{{ videoDriver.name }}</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：控制区 -->
    <div class="ctrl-area">
      <div class="status-row">
        <div class="dot" :style="{backgroundColor: bridgeReady ? '#00e676':'#ff5252'}"></div>
        <text class="status-txt">{{ bridgeReady ? 'Engine Ready' : 'Disconnected' }}</text>
      </div>

      <div class="btn" @click="toggleAdb">
        <text class="btn-title">ADB: {{ adbState ? 'ON' : 'OFF' }}</text>
        <text class="btn-sub">{{ adbState ? '点击关闭' : '点击开启' }}</text>
      </div>

      <div class="btn" @click="fixNetwork">
        <text class="btn-title">修复网卡</text>
        <text class="btn-sub">insmod bes2600</text>
      </div>

      <div class="btn-row">
        <div class="btn half" @click="reloadAudio">
          <text class="btn-title small-txt">重载音频</text>
        </div>
        <div class="btn half" @click="reloadVideo">
          <text class="btn-title small-txt">重载视频</text>
        </div>
      </div>
      
      <div class="btn small" @click="refreshAll">
        <text class="btn-title small-txt">刷新状态 / 清空日志</text>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      bridgeReady: false,
      shell: null,
      adbState: false,
      logs: [],
      // 屏幕信息
      screenInfo: '检测中...',
      // 音频驱动
      audioDriver: {
        ready: false,
        name: '检测中...'
      },
      // 视频驱动
      videoDriver: {
        ready: false,
        name: '检测中...'
      }
    }
  },
  mounted() {
    setTimeout(() => { this.init(); }, 500);
  },
  methods: {
    init() {
      try {
        let M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          if (this.shell && this.shell.exec) {
            this.bridgeReady = true;
            this.log("系统就绪", "#00e676");
            this.checkAll();
          }
        } else {
          this.log("Bridge加载失败", "#ff5252");
          this.setOfflineDefaults();
        }
      } catch(e) {
        this.log("Err: " + e.message, "#ff5252");
        this.setOfflineDefaults();
      }
    },

    setOfflineDefaults() {
      this.screenInfo = '936 × 280';
      this.audioDriver = { ready: false, name: '未连接' };
      this.videoDriver = { ready: false, name: '未连接' };
    },

    run(cmd) {
      if (!this.bridgeReady) return null;
      try {
        let res = this.shell.exec(cmd);
        return (typeof res === 'object' ? res.output : res) || "";
      } catch(e) { return null; }
    },

    checkAll() {
      this.checkAdb();
      this.checkScreen();
      this.checkAudioDriver();
      this.checkVideoDriver();
    },

    // 检测屏幕尺寸
    checkScreen() {
      try {
        // 方法1: 通过 wm size 获取
        let out = this.run("wm size 2>/dev/null | grep -oE '[0-9]+x[0-9]+'");
        if (out && out.trim()) {
          this.screenInfo = out.trim().replace('x', ' × ');
          return;
        }
        
        // 方法2: 通过 dumpsys display 获取
        out = this.run("dumpsys display 2>/dev/null | grep -oE 'mDisplayWidth=[0-9]+' | head -1");
        let width = out ? out.replace('mDisplayWidth=', '') : '';
        out = this.run("dumpsys display 2>/dev/null | grep -oE 'mDisplayHeight=[0-9]+' | head -1");
        let height = out ? out.replace('mDisplayHeight=', '') : '';
        
        if (width && height) {
          this.screenInfo = `${width} × ${height}`;
          return;
        }

        // 方法3: 通过 /sys/class/graphics/fb0 获取
        out = this.run("cat /sys/class/graphics/fb0/virtual_size 2>/dev/null");
        if (out && out.includes(',')) {
          let parts = out.trim().split(',');
          this.screenInfo = `${parts[0]} × ${parts[1]}`;
          return;
        }

        // 默认值
        this.screenInfo = '936 × 280';
      } catch(e) {
        this.screenInfo = '936 × 280';
      }
    },

    // 检测音频驱动
    checkAudioDriver() {
      try {
        // 检查 ALSA 驱动
        let out = this.run("cat /proc/asound/cards 2>/dev/null | head -2");
        if (out && out.trim() && !out.includes('no soundcards')) {
          // 提取声卡名称
          let match = out.match(/\[([^\]]+)\]/);
          let name = match ? match[1].trim() : 'ALSA';
          this.audioDriver = { ready: true, name: name };
          return;
        }

        // 检查音频服务
        out = this.run("pgrep -x audioserver");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: 'AudioServer' };
          return;
        }

        // 检查 PulseAudio
        out = this.run("pgrep pulseaudio");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: 'PulseAudio' };
          return;
        }

        // 检查内核模块
        out = this.run("lsmod 2>/dev/null | grep -iE 'snd|audio|codec' | head -1 | awk '{print $1}'");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: out.trim() };
          return;
        }

        this.audioDriver = { ready: false, name: '未加载' };
      } catch(e) {
        this.audioDriver = { ready: false, name: '检测失败' };
      }
    },

    // 检测视频驱动
    checkVideoDriver() {
      try {
        // 检查 DRM 驱动
        let out = this.run("cat /sys/class/drm/card0/device/driver/module/drivers 2>/dev/null | head -1");
        if (out && out.trim()) {
          let name = out.trim().split(':').pop() || 'DRM';
          this.videoDriver = { ready: true, name: name };
          return;
        }

        // 检查 framebuffer
        out = this.run("cat /proc/fb 2>/dev/null | head -1");
        if (out && out.trim()) {
          let name = out.split(' ').pop() || 'Framebuffer';
          this.videoDriver = { ready: true, name: name };
          return;
        }

        // 检查 SurfaceFlinger
        out = this.run("pgrep surfaceflinger");
        if (out && out.trim()) {
          this.videoDriver = { ready: true, name: 'SurfaceFlinger' };
          return;
        }

        // 检查显示相关内核模块
        out = this.run("lsmod 2>/dev/null | grep -iE 'drm|gpu|display|fb|hdmi' | head -1 | awk '{print $1}'");
        if (out && out.trim()) {
          this.videoDriver = { ready: true, name: out.trim() };
          return;
        }

        // 检查 /dev/graphics
        out = this.run("ls /dev/graphics/fb0 2>/dev/null");
        if (out && out.includes('fb0')) {
          this.videoDriver = { ready: true, name: 'FB0' };
          return;
        }

        this.videoDriver = { ready: false, name: '未加载' };
      } catch(e) {
        this.videoDriver = { ready: false, name: '检测失败' };
      }
    },

    // 重载音频驱动
    reloadAudio() {
      this.log("重载音频驱动...", "#fa0");
      
      // 尝试多种方式重载
      this.run("pkill audioserver 2>/dev/null");
      
      // 常见音频模块
      let modules = ['snd_soc_core', 'snd_pcm', 'snd_hda_intel', 'snd_usb_audio'];
      for (let mod of modules) {
        this.run(`modprobe ${mod} 2>/dev/null`);
      }
      
      // 重启音频服务
      this.run("start audioserver 2>/dev/null");
      
      setTimeout(() => {
        this.checkAudioDriver();
        this.log("音频驱动: " + this.audioDriver.name, this.audioDriver.ready ? "#00e676" : "#ff5252");
      }, 1500);
    },

    // 重载视频驱动
    reloadVideo() {
      this.log("重载视频驱动...", "#fa0");
      
      // 重启 SurfaceFlinger
      this.run("pkill surfaceflinger 2>/dev/null");
      this.run("start surfaceflinger 2>/dev/null");
      
      setTimeout(() => {
        this.checkVideoDriver();
        this.log("视频驱动: " + this.videoDriver.name, this.videoDriver.ready ? "#00e676" : "#ff5252");
      }, 1500);
    },

    checkAdb() {
      let out = this.run("pgrep adbd");
      this.adbState = (out && out.trim().length > 0);
    },

    toggleAdb() {
      if (this.adbState) {
        this.log("停止 ADB...", "#fa0");
        this.run("pkill -9 adbd");
        this.adbState = false;
        setTimeout(() => this.checkAdb(), 1000);
      } else {
        this.log("启动 ADB...", "#fa0");
        this.run("adbd &");
        this.adbState = true;
        setTimeout(() => this.checkAdb(), 1000);
      }
    },

    fixNetwork() {
      this.log("加载网卡驱动...", "#fff");
      this.run("insmod /system/lib/modules/bes2600.ko");
      this.log("指令已发送", "#00e676");
    },

    refreshAll() {
      this.logs = [];
      this.log("刷新中...", "#888");
      this.checkAll();
      setTimeout(() => {
        this.log("状态已更新", "#00e676");
      }, 500);
    },

    log(msg, color) {
      this.logs.push({ msg, color: color || '#ccc' });
      if (this.logs.length > 5) this.logs.shift();
    }
  }
}
</script>

<style scoped>
.app {
  background-color: #000000;
  width: 936px;
  height: 280px;
  flex-direction: row;
  padding: 10px;
  overflow: hidden;
}

/* 左侧日志区 */
.log-area {
  width: 540px;
  background-color: #111111;
  border-radius: 10px;
  padding: 10px;
  margin-right: 10px;
  border-width: 1px;
  border-color: #222;
  flex-shrink: 0;
  flex-grow: 0;
}

.log-title {
  font-size: 11px;
  color: #555;
  margin-bottom: 4px;
  border-bottom-width: 1px;
  border-bottom-color: #333;
  padding-bottom: 2px;
}

.log-box {
  flex: 1;
  justify-content: flex-end;
}

.log-text {
  font-size: 13px;
  font-family: monospace;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}

/* 底部信息栏 */
.info-bar {
  flex-direction: row;
  justify-content: space-between;
  border-top-width: 1px;
  border-top-color: #333;
  padding-top: 8px;
  margin-top: 6px;
}

.info-item {
  align-items: center;
}

.info-label {
  font-size: 10px;
  color: #555;
  margin-bottom: 2px;
}

.info-value {
  font-size: 12px;
  color: #aaa;
  font-family: monospace;
}

.driver-status {
  flex-direction: row;
  align-items: center;
}

.mini-dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  margin-right: 4px;
}

/* 右侧控制区 */
.ctrl-area {
  width: 360px;
  justify-content: space-between;
  flex-shrink: 0;
  flex-grow: 0;
}

.status-row {
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  margin-bottom: 6px;
  height: 18px;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 5px;
  margin-right: 8px;
}

.status-txt {
  font-size: 13px;
  color: #bbb;
}

.btn {
  background-color: #1e1e1e;
  border-radius: 8px;
  padding: 6px 12px;
  margin-bottom: 5px;
  border-width: 1px;
  border-color: #333;
  justify-content: center;
}
.btn:active { background-color: #333; }

.btn-title { font-size: 15px; color: #fff; font-weight: bold; }
.btn-sub { font-size: 11px; color: #666; margin-top: 1px; }

/* 按钮行 */
.btn-row {
  flex-direction: row;
  justify-content: space-between;
  margin-bottom: 5px;
}

.half {
  width: 172px;
  margin-bottom: 0;
  align-items: center;
  padding: 8px;
}

.small { background-color: #000; border-color: #222; align-items: center; }
.small-txt { font-size: 11px; color: #888; font-weight: normal; }
</style>