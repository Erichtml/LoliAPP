<template>
  <div class="app">

    <!-- 左侧：日志区 -->
    <div class="log-area">
      <text class="log-title">SYSTEM LOGS</text>
      <div class="log-box">
        <text v-for="(item, i) in logs" :key="i" class="log-text" :style="{color: item.color}">{{ item.msg }}</text>
      </div>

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

      <div class="proxy-card">
        <text class="proxy-title">API 主域名</text>
        <text class="proxy-value">{{ apiBase }}</text>
        <text class="proxy-sub">影响 AI、B 站、音乐、漫画、Iwara、Wetvag、语音识别</text>
        <div class="proxy-actions">
          <div class="proxy-btn proxy-btn-main" @click="editApiBase">
            <text class="proxy-btn-txt proxy-btn-txt-dark">修改</text>
          </div>
          <div class="proxy-btn proxy-btn-sub" @click="resetApiBase">
            <text class="proxy-btn-txt">默认</text>
          </div>
        </div>
      </div>

      <!-- 开发者模式未开启：显示普通按钮 -->
      <div v-if="!devMode">
        <div class="btn" @click="toggleAdb">
          <text class="btn-title">ADB: {{ adbState ? 'ON' : 'OFF' }}</text>
          <text class="btn-sub">{{ adbState ? '撤销授权' : '授权ADB' }}</text>
        </div>

        <div class="btn" @click="boostAudioQuality">
          <text class="btn-title">提升蓝牙音质</text>
          <text class="btn-sub">SBC Quality 0 -> 2</text>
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

      <!-- 开发者模式：显示高级设置 -->
      <div v-if="devMode">
        <text class="dev-title">[ 开发者模式 ]</text>

        <!-- 日志等级 -->
        <div class="dev-section">
          <text class="dev-label">日志等级</text>
          <div class="level-row">
            <div class="level-btn" :style="{backgroundColor: logLevel===0?'#007bff':'#222'}" @click="setLogLevel(0)">
              <text class="level-txt">DEBUG</text>
            </div>
            <div class="level-btn" :style="{backgroundColor: logLevel===1?'#007bff':'#222'}" @click="setLogLevel(1)">
              <text class="level-txt">INFO</text>
            </div>
            <div class="level-btn" :style="{backgroundColor: logLevel===2?'#ff9900':'#222'}" @click="setLogLevel(2)">
              <text class="level-txt">WARN</text>
            </div>
            <div class="level-btn" :style="{backgroundColor: logLevel===3?'#ff3333':'#222'}" @click="setLogLevel(3)">
              <text class="level-txt">ERROR</text>
            </div>
          </div>
        </div>

        <!-- 音频输出设备 -->
        <div class="dev-section">
          <text class="dev-label">音频输出: {{ currentDevice || '自动' }}</text>
          <div class="device-list">
            <div v-for="(d, i) in audioDevices" :key="i"
                 class="device-item"
                 :style="{backgroundColor: currentDevice===d.name?'#004d00':'#1a1a1a'}"
                 @click="selectAudioDevice(d)">
              <text class="device-txt">{{ d.label }}</text>
            </div>
            <div class="device-item" :style="{backgroundColor: currentDevice===''?'#004d00':'#1a1a1a'}"
                 @click="selectAudioDevice(null)">
              <text class="device-txt">自动检测</text>
            </div>
          </div>
        </div>

        <!-- 终端入口 -->
        <div class="btn" @click="openTerminal">
          <text class="btn-title">打开终端</text>
          <text class="btn-sub">PTY shell (支持 vim/bash)</text>
        </div>

        <!-- 退出开发者模式 -->
        <div class="btn small" @click="exitDevMode">
          <text class="btn-title small-txt">退出开发者模式</text>
        </div>
      </div>

    </div>

    <!-- 声卡选择警告遮罩 -->
    <div v-if="showAlsaWarning" class="alsa-overlay">
      <div class="alsa-warning-box">
        <text class="alsa-warn-icon">[!]</text>
        <text class="alsa-warn-title">注意：选择声卡输出</text>
        <text class="alsa-warn-body">声卡直接输出可能与其他应用冲突，导致系统音频异常。蓝牙设备体验更佳。</text>
        <div class="alsa-btn-row">
          <div class="alsa-btn-cancel" @click="cancelAlsaSelection">
            <text class="alsa-btn-txt">取消</text>
          </div>
          <div class="alsa-btn-confirm" @click="confirmAlsaSelection">
            <text class="alsa-btn-txt">仍然使用声卡</text>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase, saveApiBase } from '../../utils/api-config.js';

export default {
  data() {
    return {
      bridgeReady: false,
      shell: null,
      video: null,
      Dbase: null,
      adbState: false,
      logs: [],
      screenInfo: '检测中...',
      audioDriver: { ready: false, name: '检测中...' },
      videoDriver: { ready: false, name: '检测中...' },
      apiBase: DEFAULT_API_BASE,
      // 开发者模式
      devMode: false,
      logLevel: 3,
      audioDevices: [],
      currentDevice: '',
      pendingDevice: null,
      showAlsaWarning: false,
    };
  },

  mounted() {
    setTimeout(() => { this.init(); }, 500);
  },

  methods: {
    onShow() {
      // 检查是否从开发者触发进入
      var opts = {};
      try {
        if (this.$page && this.$page.options) opts = this.$page.options;
        else if (this.$page && this.$page.loadOptions) opts = this.$page.loadOptions;
      } catch(e) {}
      if (opts && opts.devMode) {
        this.enterDevMode();
      }
      this.loadApiBaseConfig();
      // 刷新日志等级和设备
      if (this.video) {
        try { this.logLevel = this.video.getLogLevel(); } catch(e){}
        try { this.currentDevice = this.video.getAudioOutput() || ''; } catch(e){}
      }
    },

    init() {
      try {
        let M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.shell = M.Shell || M;
          this.video = M.Video || null;
          this.Dbase = M.Datas || M.Dbase || null;
          this.loadApiBaseConfig();
          if (this.shell && this.shell.exec) {
            this.bridgeReady = true;
            this.log('系统就绪', '#00e676');
            this.checkAll();
            if (this.video) {
              try { this.logLevel = this.video.getLogLevel(); } catch(e){}
              try { this.currentDevice = this.video.getAudioOutput() || ''; } catch(e){}
            }
          }
        } else {
          this.log('Bridge加载失败', '#ff5252');
          this.setOfflineDefaults();
        }
      } catch(e) {
        this.log('Err: ' + (e.message || String(e)), '#ff5252');
        this.setOfflineDefaults();
      }
    },

    setOfflineDefaults() {
      this.screenInfo = '640 x 260';
      this.audioDriver = { ready: false, name: '未连接' };
      this.videoDriver = { ready: false, name: '未连接' };
    },

    loadApiBaseConfig() {
      this.apiBase = loadApiBase(this.Dbase);
    },

    normalizeKeyboardValue(val) {
      if (typeof val === 'string') return val;
      if (val && typeof val === 'object') {
        if (typeof val.value === 'string') return val.value;
        if (typeof val.text === 'string') return val.text;
        if (typeof val.data === 'string') return val.data;
      }
      return '';
    },

    editApiBase() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.apiBase });
      } catch (e) {
        self.log('无法打开键盘: ' + String(e), '#ff5252');
        return;
      }

      var handler = function(evt) {
        try { $falcon.off('tools_keyboard', handler); } catch (e) {}
        self.applyApiBase(self.normalizeKeyboardValue(evt && evt.data));
      };

      try { $falcon.on('tools_keyboard', handler); } catch (e) {}
    },

    applyApiBase(input) {
      var value = saveApiBase(this.Dbase, input);
      this.apiBase = value;
      this.log('API 主域名: ' + value, '#00e676');
    },

    resetApiBase() {
      this.applyApiBase(DEFAULT_API_BASE);
      this.log('已恢复默认主域名', '#888');
    },

    run(cmd) {
      if (!this.bridgeReady || !this.shell || !this.shell.exec) return '';
      try {
        var res = this.shell.exec(cmd);
        return (typeof res === 'object' ? res.output : res) || '';
      } catch(e) { return ''; }
    },

    checkAll() {
      this.checkAdb();
      this.checkScreen();
      this.checkAudioDriver();
      this.checkVideoDriver();
    },

    checkScreen() {
      try {
        var out = this.run("cat /sys/class/graphics/fb0/virtual_size 2>/dev/null");
        if (out && out.includes(',')) {
          var parts = out.trim().split(',');
          this.screenInfo = parts[0] + ' x ' + parts[1];
          return;
        }
        this.screenInfo = '640 x 260 (S6)';
      } catch(e) { this.screenInfo = '640 x 260'; }
    },

    checkAudioDriver() {
      try {
        var out = this.run("cat /proc/asound/cards 2>/dev/null | head -2");
        if (out && out.trim() && !out.includes('no soundcards')) {
          var match = out.match(/\[([^\]]+)\]/);
          var name = match ? match[1].trim() : 'ALSA';
          this.audioDriver = { ready: true, name: name };
          return;
        }
        out = this.run("pgrep bluealsa");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: 'BlueALSA' };
          return;
        }
        this.audioDriver = { ready: false, name: '未加载' };
      } catch(e) { this.audioDriver = { ready: false, name: '检测失败' }; }
    },

    checkVideoDriver() {
      try {
        var out = this.run("ls /dev/fb0 2>/dev/null");
        if (out && out.includes('fb0')) {
          this.videoDriver = { ready: true, name: 'FB0 (ffmpeg)' };
          return;
        }
        this.videoDriver = { ready: false, name: '未加载' };
      } catch(e) { this.videoDriver = { ready: false, name: '检测失败' }; }
    },

    // ── 开发者模式（由 desktop.vue 传参进入）──────────────────
    enterDevMode() {
      this.devMode = true;
      this.log('[开发者模式已开启]', '#ff9900');
      // 加载音频设备列表
      if (this.video && typeof this.video.listAudioDevices === 'function') {
        try {
          this.audioDevices = this.video.listAudioDevices() || [];
        } catch(e) {
          this.log('设备列表获取失败: ' + String(e), '#ff5252');
        }
      }
    },

    openTerminal() {
      try { $falcon.navTo('tools_terminal', {}); } catch(e) {}
    },

    exitDevMode() {
      this.devMode = false;
      this.log('已退出开发者模式', '#888');
    },

    // ── 日志等级设置 ────────────────────────────────────────────
    setLogLevel(lv) {
      this.logLevel = lv;
      var names = ['DEBUG', 'INFO', 'WARN', 'ERROR'];
      if (this.video && typeof this.video.setLogLevel === 'function') {
        try {
          this.video.setLogLevel(lv);
          this.log('日志等级: ' + names[lv], '#00e676');
        } catch(e) {
          this.log('设置失败: ' + String(e), '#ff5252');
        }
      } else {
        this.log('(bridge未就绪，等级已记录)', '#888');
      }
    },

    // ── 音频输出设备选择 ─────────────────────────────────────────
    selectAudioDevice(device) {
      if (!device) {
        // 选择自动
        this.currentDevice = '';
        if (this.video) {
          try { this.video.setAudioOutput(''); } catch(e){}
        }
        this.log('音频: 自动检测', '#00e676');
        return;
      }
      if (device.type === 'alsa') {
        // 声卡需要警告
        this.pendingDevice = device;
        this.showAlsaWarning = true;
      } else {
        // 蓝牙直接选
        this.applyAudioDevice(device);
      }
    },

    cancelAlsaSelection() {
      this.showAlsaWarning = false;
      this.pendingDevice = null;
    },

    confirmAlsaSelection() {
      this.showAlsaWarning = false;
      if (this.pendingDevice) {
        this.applyAudioDevice(this.pendingDevice);
        this.pendingDevice = null;
      }
    },

    applyAudioDevice(device) {
      this.currentDevice = device.name;
      if (this.video && typeof this.video.setAudioOutput === 'function') {
        try {
          this.video.setAudioOutput(device.name);
          this.log('音频输出: ' + device.label, '#00e676');
        } catch(e) {
          this.log('设置失败: ' + String(e), '#ff5252');
        }
      }
    },

    // ── 常规控制按钮 ─────────────────────────────────────────────
    boostAudioQuality() {
      this.log('注入高音质脚本...', '#00bcd4');
      var script =
        "mkdir -p /data/bin && " +
        "echo '#!/bin/sh\\nexec /usr/bin/bluealsa --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=2' > /data/my_bluealsa && " +
        "chmod +x /data/my_bluealsa && " +
        "umount /usr/bin/bluealsa 2>/dev/null; " +
        "mount --bind /data/my_bluealsa /usr/bin/bluealsa && " +
        "killall -9 bluealsa 2>/dev/null; sleep 1; bluealsa &";
      this.run(script);
      setTimeout(() => {
        var r = this.run("ps | grep 'sbc-quality=2'");
        this.log(r && r.trim() ? '高音质已就绪' : '注入失败或BT未开', r && r.trim() ? '#00e676' : '#ff5252');
      }, 1200);
    },

    reloadAudio() {
      this.log('重载音频...', '#fa0');
      this.run("killall bluealsa 2>/dev/null; sleep 0.5; bluealsa --profile=a2dp-source &");
      setTimeout(() => { this.checkAudioDriver(); this.log('音频: ' + this.audioDriver.name, '#888'); }, 1500);
    },

    reloadVideo() {
      this.log('重载帧缓冲...', '#fa0');
      this.run("echo 0 > /sys/class/graphics/fb0/blank 2>/dev/null");
      setTimeout(() => { this.checkVideoDriver(); this.log('视频: ' + this.videoDriver.name, '#888'); }, 1000);
    },

    checkAdb() {
      var out = this.run("ls /tmp/.adb_auth_verified 2>/dev/null");
      this.adbState = !!(out && out.trim().length > 0);
    },

    toggleAdb() {
      if (this.adbState) {
        this.log('撤销 ADB 授权...', '#fa0');
        this.run("rm -f /tmp/.adb_auth_verified 2>/dev/null");
        this.adbState = false;
        this.log('ADB 授权已撤销', '#888');
      } else {
        this.log('授权 ADB...', '#fa0');
        this.run("touch /tmp/.adb_auth_verified");
        this.adbState = true;
        this.log('ADB 授权成功', '#00e676');
      }
    },

    refreshAll() {
      this.logs = [];
      this.log('刷新中...', '#888');
      this.checkAll();
      setTimeout(() => { this.log('状态已更新', '#00e676'); }, 500);
    },

    log(msg, color) {
      this.logs.push({ msg: msg, color: color || '#ccc' });
      if (this.logs.length > 6) this.logs.shift();
    }
  }
};
</script>

<style scoped>
.app {
  background-color: #000000;
  width: 640px;
  height: 260px;
  flex-direction: row;
  padding: 10px;
  overflow: hidden;
}

/* 左侧日志区 */
.log-area {
  width: 256px;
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
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}

.info-bar {
  flex-direction: row;
  justify-content: space-between;
  border-top-width: 1px;
  border-top-color: #333;
  padding-top: 8px;
  margin-top: 6px;
}

.info-item { align-items: center; }
.info-label { font-size: 10px; color: #555; margin-bottom: 2px; }
.info-value { font-size: 11px; color: #aaa; }
.driver-status { flex-direction: row; align-items: center; }
.mini-dot { width: 6px; height: 6px; border-radius: 3px; margin-right: 4px; }

/* 右侧控制区 */
.ctrl-area {
  flex: 1;
  justify-content: flex-start;
  overflow: hidden;
}

.status-row {
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  margin-bottom: 6px;
  height: 18px;
}

.dot { width: 10px; height: 10px; border-radius: 5px; margin-right: 8px; }
.status-txt { font-size: 13px; color: #bbb; }

.proxy-card {
  background-color: #151515;
  border-radius: 8px;
  border-width: 1px;
  border-color: #2a2a2a;
  padding: 10px 12px;
  margin-bottom: 6px;
}

.proxy-title {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
}

.proxy-value {
  color: #7ed0ff;
  font-size: 12px;
  margin-top: 3px;
  lines: 1;
  text-overflow: ellipsis;
}

.proxy-sub {
  color: #666;
  font-size: 10px;
  margin-top: 3px;
}

.proxy-actions {
  flex-direction: row;
  margin-top: 8px;
}

.proxy-btn {
  height: 32px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  padding-left: 12px;
  padding-right: 12px;
  margin-right: 6px;
}

.proxy-btn-main {
  background-color: #ffffff;
}

.proxy-btn-sub {
  background-color: #252525;
}

.proxy-btn-txt {
  color: #ffffff;
  font-size: 12px;
}

.proxy-btn-txt-dark {
  color: #000000;
}

.btn {
  background-color: #1e1e1e;
  border-radius: 8px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 12px;
  padding-right: 12px;
  margin-bottom: 5px;
  border-width: 1px;
  border-color: #333;
  justify-content: center;
}
.btn:active { background-color: #333; }
.btn-title { font-size: 14px; color: #fff; font-weight: bold; }
.btn-sub { font-size: 11px; color: #666; margin-top: 1px; }
.btn-row { flex-direction: row; justify-content: space-between; margin-bottom: 5px; }
.half { width: 172px; margin-bottom: 0; align-items: center; padding-top: 8px; padding-bottom: 8px; }
.small { background-color: #000; border-color: #222; align-items: center; }
.small-txt { font-size: 11px; color: #888; font-weight: normal; }

/* 开发者模式区 */
.dev-title { color: #ff9900; font-size: 14px; font-weight: bold; margin-bottom: 8px; }

.dev-section { margin-bottom: 8px; }
.dev-label { color: #888; font-size: 11px; margin-bottom: 4px; }

.level-row { flex-direction: row; justify-content: space-between; }
.level-btn {
  flex: 1;
  height: 28px;
  margin-right: 3px;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}
.level-txt { color: #fff; font-size: 11px; }

.device-list { max-height: 90px; overflow: hidden; }
.device-item {
  height: 26px;
  border-radius: 4px;
  padding-left: 8px;
  margin-bottom: 2px;
  justify-content: center;
}
.device-item:active { opacity: 0.7; }
.device-txt { color: #ccc; font-size: 11px; lines: 1; text-overflow: ellipsis; }

/* 声卡警告遮罩 */
.alsa-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 640px;
  height: 260px;
  background-color: #000000;
  justify-content: center;
  align-items: center;
  z-index: 999;
}

.alsa-warning-box {
  width: 480px;
  background-color: #1a0000;
  border-radius: 12px;
  border-width: 2px;
  border-color: #ff3333;
  padding: 20px;
  align-items: center;
}

.alsa-warn-icon { font-size: 28px; color: #ff3333; margin-bottom: 8px; }
.alsa-warn-title { color: #ff5555; font-size: 16px; font-weight: bold; margin-bottom: 8px; }
.alsa-warn-body { color: #aaa; font-size: 12px; text-align: center; margin-bottom: 16px; }

.alsa-btn-row { flex-direction: row; justify-content: center; }
.alsa-btn-cancel {
  width: 100px;
  height: 36px;
  background-color: #333;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-right: 16px;
}
.alsa-btn-confirm {
  width: 160px;
  height: 36px;
  background-color: #cc2200;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
}
.alsa-btn-txt { color: #fff; font-size: 14px; }
.alsa-btn-cancel:active { background-color: #555; }
.alsa-btn-confirm:active { background-color: #ff3333; }
</style>
