<template>
  <div class="app">
    
    <!-- 顶部：标题栏 -->
    <div class="header">
      <text class="title">软件更新</text>
      <!-- 仅在空闲状态显示刷新 -->
      <div v-if="step !== 'downloading' && step !== 'installing'" class="refresh-btn" @click="refreshPage">
        <text class="refresh-txt">刷新</text>
      </div>
    </div>

    <!-- 核心内容区 -->
    <div class="content">

      <!-- ================= 状态1：检查中 ================= -->
      <div v-if="step === 'checking'" class="center-col">
        <text class="status-text">正在获取版本信息...</text>
      </div>

      <!-- ================= 状态2：已是最新 ================= -->
      <div v-if="step === 'latest'" class="info-box">
        <div class="row">
          <text class="label">当前版本：</text>
          <text class="val">{{ currentTabs }}</text>
        </div>
        <div class="row">
          <text class="label">最新版本：</text>
          <text class="val">{{ latestVersion || currentTabs }}</text>
        </div>
        <div class="msg-bar">
          <text class="msg-txt">当前已是最新版本</text>
        </div>
      </div>

      <!-- ================= 状态3：发现更新 (字体已统一) ================= -->
      <div v-if="step === 'found'" class="info-box">
        <div class="row">
          <text class="label">当前版本：</text>
          <text class="val">{{ currentTabs }}</text>
        </div>
        <!-- 字体大小与上面完全一致 -->
        <div class="row highlight-row">
          <text class="label">最新版本：</text>
          <text class="val">{{ latestVersion }}</text>
        </div>
        
        <div class="btn-group">
          <div class="btn btn-purple" @click="startDownload('64')">
            <text class="btn-txt">下载 aarch64</text>
          </div>
        </div>
      </div>

      <!-- ================= 状态4：下载中 ================= -->
      <div v-if="step === 'downloading'" class="center-col">
        <text class="status-text">正在下载新版本...</text>
        <div class="progress-track">
          <div class="progress-bar" :style="{width: fakeProgress + '%'}"></div>
        </div>
        <text class="status-sub-text">{{ fakeProgress }}%</text>
      </div>

      <!-- ================= 状态5：准备安装 ================= -->
      <div v-if="step === 'ready'" class="center-col">
        <text class="status-text">已确认文件下载完成</text>
        
        <div class="btn btn-green" @click="startInstall">
          <text class="btn-txt">立即安装软件</text>
        </div>
      </div>
      
      <!-- ================= 状态6：安装中 ================= -->
      <div v-if="step === 'installing'" class="center-col">
         <text class="status-text blink">正在安装...</text>
      </div>

    </div>

    <!-- 底部错误提示 -->
    <div v-if="isError" class="toast">
      <text class="toast-txt">提示: {{ errorMsg }}</text>
    </div>

  </div>
</template>

<script>
// 这里逻辑部分完全不动，只改UI表现，保证功能正常
import { APP_VERSION_JSON_URL, createLegacyAppDownloadUrl } from '../../res/base.js';
import { nowVersion } from '../../res/version.js';

export default {
  data() {
    return {
      currentTabs: nowVersion || '0.1', 
      latestVersion: '',
      step: 'checking', 
      downloadUrl: '', savedPath: '', downloadFileName: '',
      fakeProgress: 0, progressTimer: null,
      isError: false, errorMsg: '',
      bridge: null, Shell: null, Fetch: null
    }
  },
  mounted() {
    this._pageAlive = true;
    this._bridgeInitTimer = setTimeout(() => {
      this._bridgeInitTimer = null;
      if (!this._pageAlive) return;
      this.initBridge();
      this.checkUpdate();
    }, 500);
  },
  beforeDestroy() {
    this._pageAlive = false;
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    if (this._errorTimer) clearTimeout(this._errorTimer);
    this._bridgeInitTimer = null;
    this._errorTimer = null;
    if (this.progressTimer) clearInterval(this.progressTimer);
  },
  methods: {
    initBridge() {
      try {
        let M = null; try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) { this.bridge = M; this.Fetch = M.Fetch; this.Shell = M.Shell || (M.default && M.default.Shell) || M; }
      } catch (e) { this.error("环境加载失败"); }
    },
    error(msg) {
      this.isError = true;
      this.errorMsg = msg;
      if (this._errorTimer) clearTimeout(this._errorTimer);
      this._errorTimer = setTimeout(() => {
        this._errorTimer = null;
        if (this._pageAlive) this.isError = false;
      }, 3000);
    },
    refreshPage() { this.checkUpdate(); },
    isNewerVersion(latest, current) {
      const a = String(latest || '').replace(/[^\d.]/g, '').split('.');
      const b = String(current || '').replace(/[^\d.]/g, '').split('.');
      const len = Math.max(a.length, b.length);
      for (let i = 0; i < len; i++) {
        const numA = parseInt(a[i] || 0, 10);
        const numB = parseInt(b[i] || 0, 10);
        if (numA > numB) return true;
        if (numA < numB) return false;
      }
      return false;
    },
    async checkUpdate() {
      if (!this.Fetch) this.initBridge();
      this.step = 'checking'; this.isError = false; this.fakeProgress = 0;
      try {
        const res = await this.Fetch.fetch(APP_VERSION_JSON_URL, { method: 'GET', timeout: 5000 });
        if (res.ok) {
          let json = JSON.parse(res.body || await res.text());
          if (json && json.version) {
            this.latestVersion = json.version;
            this.step = this.isNewerVersion(this.latestVersion, this.currentTabs) ? 'found' : 'latest';
          } else { this.step = 'latest'; this.error("版本信息无效"); }
        } else { this.step = 'latest'; this.error("请求失败"); }
      } catch (e) { this.step = 'latest'; this.error("网络连接超时"); }
    },
    startDownload() {
      if (!this.Shell) return;
      const fileName = `loli_v${this.latestVersion}.amr`;
      this.downloadFileName = fileName;
      this.downloadUrl = createLegacyAppDownloadUrl(fileName);
      this.savedPath = `/userdisk/Favorite/${fileName}`;
      this.step = 'downloading';
      //this.Shell.exec('mkdir -p /userdisk/Favorite/');
      this.fakeProgress = 0;
      this.progressTimer = setInterval(() => { if (this.fakeProgress < 95) this.fakeProgress += 2; }, 100);
      const cmd = `curl -k -L "${this.downloadUrl}" -o "${this.savedPath}"`;
      setTimeout(() => {
        try {
          this.Shell.exec(cmd);
          clearInterval(this.progressTimer);
          this.fakeProgress = 100;
          const check = this.Shell.exec(`ls -l "${this.savedPath}"`);
          const out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(fileName) !== -1) { this.step = 'ready'; } 
          else { this.error("文件未找到"); this.step = 'found'; }
        } catch(e) { this.error("下载出错"); this.step = 'found'; }
      }, 200);
    },
    startInstall() {
      if (!this.Shell) return;
      this.step = 'installing';
      try { this.Shell.exec(`miniapp_cli install "${this.savedPath}"`); } 
      catch(e) { this.step = 'ready'; this.error("安装指令失败"); }
    }
  }
}
</script>

<style scoped>
/* 背景 */
.app {
  width: 100%;
  height: 100%;
  background-color: #0F172A; /* 暗蓝 */
  align-items: center;
  padding-top: 30px;
}

/* 头部 */
.header {
  width: 600px;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
  border-bottom-width: 1px;
  border-bottom-color: #1e293b;
  padding-bottom: 10px;
}

.title { color: #fff; font-size: 18px; font-weight: bold; }

.refresh-btn { padding: 4px 10px; background-color: #1e293b; border-radius: 4px; }
.refresh-btn:active { background-color: #334155; }
.refresh-txt { color: #94a3b8; font-size: 14px; }

/* 内容容器 */
.content { width: 600px; align-items: center; }

/* 通用行 */
.row {
  flex-direction: row;
  width: 300px; /* 窄一点 */
  justify-content: space-between;
  margin-bottom: 12px;
}

.label { color: #94a3b8; font-size: 16px; } /* 灰色标签 */
.val { color: #fff; font-size: 16px; font-weight: bold; } /* 白色数值，大小一致 */

/* 提示条 */
.msg-bar { margin-top: 10px; padding: 6px 12px; background-color: #1e293b; border-radius: 4px; }
.msg-txt { color: #94a3b8; font-size: 14px; }

/* 发现新版本时的行间距 */
.highlight-row { margin-bottom: 24px; }

/* 按钮组 */
.btn-group { flex-direction: row; width: 360px; justify-content: space-between; }
.btn {
  width: 160px; height: 36px;
  border-radius: 4px; align-items: center; justify-content: center;
}
.btn:active { opacity: 0.8; }
.btn-blue { background-color: #0ea5e9; }
.btn-purple { background-color: #8b5cf6; }
.btn-green { background-color: #10b981; width: 200px; height: 40px; margin-top: 20px; }

.btn-txt { color: #fff; font-size: 14px; }

/* 状态展示 */
.center-col { align-items: center; }
.status-text { color: #fff; font-size: 18px; margin-bottom: 10px; }
.status-sub-text { color: #64748b; font-size: 14px; }

/* 进度条 */
.progress-track {
  width: 400px; height: 6px;
  background-color: #1e293b; border-radius: 3px;
  margin-bottom: 10px; overflow: hidden;
}
.progress-bar { height: 6px; background-color: #0ea5e9; }

/* 底部提示 */
.toast {
  position: absolute; bottom: 20px;
  background-color: #b91c1c; padding: 6px 12px; border-radius: 4px;
}
.toast-txt { color: #fff; font-size: 12px; }

.blink { opacity: 0.8; }
</style>
