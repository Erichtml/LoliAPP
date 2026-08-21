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

      <!-- ================= 状态3：发现更新 ================= -->
      <div v-if="step === 'found'" class="info-box">
        <div class="row">
          <text class="label">当前版本：</text>
          <text class="val">{{ currentTabs }}</text>
        </div>
        <div class="row highlight-row">
          <text class="label">最新版本：</text>
          <text class="val">{{ latestVersion }}</text>
        </div>
        <div class="row" v-if="devicePlatform">
          <text class="label">设备平台：</text>
          <text class="val">{{ devicePlatform }}</text>
        </div>
        <div class="row" v-if="forceUpdate">
          <text class="label">更新方式：</text>
          <text class="val force-txt">强制更新</text>
        </div>

        <div class="btn-group" v-if="!forceUpdate">
          <div class="btn btn-green" @click="startDownload('install')">
            <text class="btn-txt">立即更新</text>
          </div>
          <div class="btn btn-purple" @click="startDownload('later')">
            <text class="btn-txt">等等再更新</text>
          </div>
        </div>
        <div class="btn-group" v-else>
          <div class="btn btn-green" @click="startDownload('install')">
            <text class="btn-txt">立即强制更新</text>
          </div>
        </div>
      </div>

      <!-- ================= 状态：平台无更新 ================= -->
      <div v-if="step === 'noupdate'" class="info-box">
        <div class="row">
          <text class="label">当前版本：</text>
          <text class="val">{{ currentTabs }}</text>
        </div>
        <div class="msg-bar">
          <text class="msg-txt">当前平台（{{ devicePlatform || '未知' }}）暂无可用更新包</text>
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

      <!-- ================= 状态：仅下载完成（等等再更新） ================= -->
      <div v-if="step === 'downloaded'" class="center-col">
        <text class="status-text">更新包已下载</text>
        <text class="status-sub-text">{{ savedPath }}</text>

        <div class="btn-group">
          <div class="btn btn-green" @click="startInstall">
            <text class="btn-txt">现在安装</text>
          </div>
          <div class="btn btn-purple" @click="refreshPage">
            <text class="btn-txt">稍后再说</text>
          </div>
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
import { getDevicePlatformSync, platformMatches } from '../../res/platform.js';

// 设备平台：运行时检测（rk / cvi / cvia），不依赖构建期常量
function resolveDevicePlatform() {
  return getDevicePlatformSync();
}

export default {
  data() {
    return {
      currentTabs: nowVersion || '0.1', 
      latestVersion: '',
      step: 'checking', 
      downloadUrl: '', savedPath: '', downloadFileName: '',
      fakeProgress: 0, progressTimer: null,
      isError: false, errorMsg: '',
      bridge: null, Shell: null, Fetch: null,
      devicePlatform: resolveDevicePlatform(),
      matchedFile: null,
      forceUpdate: false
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
      this.matchedFile = null;
      this.forceUpdate = false;
      try {
        const res = await this.Fetch.fetch(APP_VERSION_JSON_URL, { method: 'GET', timeout: 5000 });
        if (res.ok) {
          let json = JSON.parse(res.body || await res.text());
          if (json && json.version) {
            this.latestVersion = json.version;
            // 候选文件：优先用服务器 files 列表，否则按旧规则构造
            let candidates = [];
            if (Array.isArray(json.files) && json.files.length > 0) {
              candidates = json.files.map(function (f) {
                if (typeof f === 'string') return { name: f, url: '', force: false };
                return { name: f.name || '', url: f.url || '', force: !!f.force };
              });
            } else {
              candidates = [{ name: 'loli_v' + json.version + '.amr', url: '', force: false }];
            }
            // 找匹配设备平台的包
            var matched = null;
            for (var i = 0; i < candidates.length; i++) {
              var cand = candidates[i];
              var probe = cand.name || cand.url || '';
              if (platformMatches(probe, this.devicePlatform)) { matched = cand; break; }
            }
            if (!matched) {
              // 平台不匹配：不下载
              this.step = this.isNewerVersion(this.latestVersion, this.currentTabs) ? 'noupdate' : 'latest';
              return;
            }
            this.matchedFile = matched;
            this.forceUpdate = matched.force === true || /force/i.test(matched.name || '');
            this.step = this.isNewerVersion(this.latestVersion, this.currentTabs) ? 'found' : 'latest';
          } else { this.step = 'latest'; this.error("版本信息无效"); }
        } else { this.step = 'latest'; this.error("请求失败"); }
      } catch (e) { this.step = 'latest'; this.error("网络连接超时"); }
    },
    startDownload(mode) {
      if (!this.Shell) return;
      if (!this.matchedFile) return;
      var name = this.matchedFile.name || ('loli_v' + this.latestVersion + '.amr');
      var fileUrl = this.matchedFile.url || createLegacyAppDownloadUrl(name);
      this.downloadFileName = name;
      this.downloadUrl = fileUrl;
      this.savedPath = `/userdisk/Favorite/${name}`;
      this.step = 'downloading';
      this.fakeProgress = 0;
      this.progressTimer = setInterval(() => { if (this.fakeProgress < 95) this.fakeProgress += 2; }, 100);
      const cmd = `curl -k -L "${fileUrl}" -o "${this.savedPath}"`;
      var self = this;
      setTimeout(() => {
        try {
          this.Shell.exec(cmd);
          clearInterval(this.progressTimer);
          this.fakeProgress = 100;
          const check = this.Shell.exec(`ls -l "${this.savedPath}"`);
          const out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(name) !== -1) {
            // force 或立即更新：进入安装引导；等等再更新：仅下载
            if (this.forceUpdate || mode === 'install') { this.step = 'ready'; }
            else { this.step = 'downloaded'; }
          } 
          else { this.error("文件未找到"); this.step = 'found'; }
        } catch(e) { this.error("下载出错"); this.step = 'found'; }
      }, 200);
    },
    startInstall() {
      if (!this.Shell) return;
      // 最后一道防线：安装前再次确认安装包属于本设备平台，杜绝跨平台安装
      const platform = resolveDevicePlatform();
      const pkgName = String(this.downloadFileName || this.savedPath || '');
      const accepted = platform === 'rk' ? ['rk', 'loli'] : ['cvi', 'cvia'];
      let ok = false;
      for (let i = 0; i < accepted.length; i++) {
        if (platformMatches(pkgName, accepted[i])) { ok = true; break; }
      }
      if (!ok) {
        this.step = 'found';
        this.error('更新包与当前平台（' + platform + '）不符，已取消安装');
        try { this.Shell.exec('rm -f "' + this.savedPath + '"'); } catch(e) {}
        return;
      }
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
.force-txt { color: #f87171; font-weight: bold; }
</style>
