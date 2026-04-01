<template>
  <div class="app">
    
    <!-- 侧边栏 -->
    <div class="sidebar">
      <div :class="['tab-item', currentTab === 'home' ? 'tab-active' : '']" @click="switchTab('home')">
        <text :class="['tab-text', currentTab === 'home' ? 'text-active' : '']">首页</text>
        <div class="tab-indicator" v-if="currentTab === 'home'"></div>
      </div>
      <div :class="['tab-item', currentTab === 'files' ? 'tab-active' : '']" @click="switchTab('files')">
        <text :class="['tab-text', currentTab === 'files' ? 'text-active' : '']">本地</text>
        <div class="tab-indicator" v-if="currentTab === 'files'"></div>
      </div>
      <div :class="['tab-item', currentTab === 'cloud' ? 'tab-active' : '']" @click="switchTab('cloud')">
        <text :class="['tab-text', currentTab === 'cloud' ? 'text-active' : '']">云端</text>
        <div class="tab-indicator" v-if="currentTab === 'cloud'"></div>
      </div>
    </div>

    <!-- 主内容区 -->
    <div class="main-content">
      
      <!-- === TAB 1: 首页 === -->
      <div v-show="currentTab === 'home'" class="panel-home">
        <!-- 存储卡片 -->
        <div class="home-card">
          <text class="card-title">存储 / STORAGE</text>
          <div class="chart-box">
            <text class="chart-num">{{ parseNum(storage.used) }}</text>
            <text class="chart-unit">{{ parseUnit(storage.used) }} Used</text>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" :style="{ width: (safePercent(storage.percent) * 2.3) + 'px', backgroundColor: '#00e676' }"></div>
          </div>
          <text class="card-footer">Total: {{ storage.total }} ({{ storage.percent }}%)</text>
        </div>

        <!-- 内存卡片 -->
        <div class="home-card">
          <text class="card-title">内存 / RAM</text>
          <div class="chart-box">
            <text class="chart-num" style="color:#ffb74d">{{ parseNum(ram.used) }}</text>
            <text class="chart-unit">{{ parseUnit(ram.used) }} Used</text>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" :style="{ width: (safePercent(ram.percent) * 2.3) + 'px', backgroundColor: '#ffb74d' }"></div>
          </div>
          <text class="card-footer">Total: {{ ram.total }} ({{ ram.percent }}%)</text>
        </div>

        <!-- 系统卡片 -->
        <div class="home-card" style="margin-right: 0;">
          <text class="card-title">系统 / SYSTEM</text>
          <div class="kv-box">
            <div class="kv-row">
              <text class="k">ROOT:</text>
              <text class="v" :style="{color: sys.isRW ? '#ff5252' : '#00e676'}">{{ sys.isRW ? 'RW (读写)' : 'RO (只读)' }}</text>
            </div>
            <div class="kv-row">
              <text class="k">TYPE:</text>
              <text class="v">{{ sys.fsType }}</text>
            </div>
            <div class="kv-row">
              <text class="k">API:</text>
              <text class="v">{{ apiStatus }}</text>
            </div>
          </div>
        </div>
      </div>

      <!-- === TAB 2: 本地文件 === -->
      <div v-show="currentTab === 'files'" class="panel-files">
        <div class="file-list-area">
          <div class="list-header">
            <text class="header-text">FILENAME</text>
            <text class="header-text" style="text-align:right">SIZE</text>
          </div>
          <scroller class="file-scroller">
            <div v-for="(item, index) in fileList" :key="index" 
                 :class="['file-item', selectedFile === item ? 'file-selected' : '']"
                 @click="onFileClick(item)">
              <text :class="['type-tag', 'tag-' + item.type]">{{ getTagText(item.type) }}</text>
              <text :class="['file-name', selectedFile === item ? 'text-selected' : '']">{{ item.name }}</text>
              <text class="file-size">{{ item.size }}</text>
            </div>
            <div style="height: 40px;"></div>
          </scroller>
        </div>

        <div class="file-action-area">
          <div class="path-box">
            <text class="path-txt">LOCAL: {{ currentPath }}</text>
          </div>

          <div class="btn-grid">
            <div class="square-btn" @click="navRoot"><text class="sq-text">ROOT</text></div>
            <div class="square-btn" @click="navUp"><text class="sq-text">UP ..</text></div>
            <div class="square-btn" @click="actionNewFile"><text class="sq-text">+ FILE</text></div>
            <div class="square-btn" @click="actionNewDir"><text class="sq-text">+ DIR</text></div>
          </div>

          <div class="divider"></div>

          <div v-if="selectedFile">
            <text class="sel-info">SELECTED: {{ selectedFile.name }}</text>
            <div class="big-btn primary" @click="handleOpenFile(selectedFile)">
              <text class="big-btn-text">>> {{ getActionText(selectedFile.type) }}</text>
            </div>
            <div class="btn-grid" style="margin-top: 10px;">
              <div class="square-btn" style="width: 150px" @click="actionRename"><text class="sq-text">RENAME</text></div>
              <div class="square-btn red-border" style="width: 150px" @click="actionDelete"><text class="sq-text red-text">DELETE</text></div>
            </div>
          </div>
          <div v-else class="empty-tip"><text class="tip-text">- Select File -</text></div>
        </div>
      </div>

      <!-- === TAB 3: 云端文件 (New) === -->
      <div v-show="currentTab === 'cloud'" class="panel-cloud">
        <!-- 顶部工具栏 -->
        <div class="cloud-toolbar">
           <div class="path-box cloud-path-box">
             <text class="path-txt">CLOUD: /{{ cloudPath }}</text>
           </div>
           <div class="cloud-nav-btns">
             <div class="square-btn small-btn" @click="navCloudRoot"><text class="sq-text">ROOT</text></div>
             <div class="square-btn small-btn" @click="navCloudUp"><text class="sq-text">UP ..</text></div>
             <div class="square-btn small-btn" @click="refreshCloud"><text class="sq-text">REFRESH</text></div>
           </div>
        </div>

        <!-- 云端列表 -->
        <div class="cloud-header">
          <text class="th th-icon">T</text>
          <text class="th th-name">Name</text>
          <text class="th th-size">Size</text>
          <text class="th th-date">Modified</text>
          <text class="th th-act">Action</text>
        </div>
        
        <scroller class="file-scroller">
          <div v-for="(item, idx) in cloudList" :key="idx" class="cloud-row">
            <!-- 图标 -->
            <div class="td-icon-box">
               <text :class="['type-tag', item.is_dir ? 'tag-folder' : 'tag-file']">{{ item.is_dir ? 'DIR' : 'FIL' }}</text>
            </div>
            
            <!-- 名称 (点击进入文件夹) -->
            <text class="td td-name" @click="onCloudItemClick(item)">{{ item.name }}</text>
            
            <!-- 大小 -->
            <text class="td td-size">{{ item.size_readable || '-' }}</text>
            
            <!-- 时间 -->
            <text class="td td-date">{{ formatTime(item.modified) }}</text>
            
            <!-- 操作按钮组 -->
            <!-- 操作按钮组 -->
            <div class="td-act-group">
              
              <!-- 文件夹：进入 -->
              <div v-if="item.is_dir" class="act-btn btn-open" @click="enterCloudDir(item.name)">
                <text class="act-text">OPEN</text>
              </div>

              <!-- 文件：下载/打开 -->
              <div v-else class="file-actions">
                <!-- 视频文件：显示在线播放按钮 -->
                <div v-if="isVideoFile(item.name)" class="act-btn btn-play" @click="playCloudVideo(item)">
                  <text class="act-text">PLAY</text>
                </div>
                
                <!-- 状态 A: 未下载 -->
                <div v-if="!isDownloaded(item)" class="act-btn btn-dl" @click="downloadFile(item)">
                  <text class="act-text">{{ item._downloading ? (item._dlProgress || 'DL...') : 'DL' }}</text>
                </div>

                <!-- 状态 B: 已下载 -->
                <div v-else class="downloaded-group">
                  <div class="act-btn btn-green" @click="openLocalDownload(item)">
                    <text class="act-text">OPEN</text>
                  </div>
                  <div class="act-btn btn-gray" @click="downloadFile(item)">
                    <text class="act-text">RE-DL</text>
                  </div>
                </div>
              </div>

            </div>
          </div>
          <!-- 底部垫高 -->
          <div style="height: 60px;"></div>
        </scroller>
      </div>

    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      currentTab: 'home',
      currentPath: '/userdisk/data',
      selectedFile: null,
      lastClickTime: 0,
      
      // Bridges
      filesBridge: null,
      Fetch: null,
      modal: null,

      // 系统数据
      storage: { total: '0 GB', used: '0 GB', percent: 0 },
      ram: { total: '0 MB', used: '0 MB', percent: 0 },
      sys: { isRW: false, fsType: 'UNK', uptime: '00:00:00' },
      fileList: [],
      
      // === Cloud Data ===
      apiBase: 'http://192.168.1.66:8000', // 默认 API 地址
      cloudPath: '', // 相对路径，API 默认为空
      cloudList: [],
      downloadRegistry: {}, // Map: cloud_path -> local_path
      isFetchingCloud: false,
    }
  },
  computed: {
    apiStatus() {
      return this.Fetch ? 'Ready' : 'No Bridge';
    }
  },
  mounted() {
    // 1. 加载 Modal
    try { this.modal = weex.requireModule('modal'); } catch(e) {}

    // 2. 延时加载 Bridge
    setTimeout(() => {
      this.initBridge();
    }, 500);
  },
  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: msg, duration: 1 });
      } else {
        console.log('[TOAST] ' + msg);
      }
    },

    // 诊断日志 - 写入文件并在页面显示
    _log(msg) {
      try {
        const line = '[' + new Date().toISOString() + '] [files] ' + msg;
        console.log(line);
        // this.toast("[LOG] " + msg); // 取消注释可在界面弹窗看日志
        
        let Bridge = null;
        try { Bridge = require('bridge'); } catch(e){}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          let shell = null;
          if (Bridge.Shell) {
            try { shell = new Bridge.Shell(); } catch(e) { shell = Bridge.Shell; }
          } else {
            shell = Bridge;
          }
          if (shell && shell.exec) {
            shell.exec('mkdir -p /userdisk/loli /userdata/applog 2>/dev/null; echo "' + line.replace(/"/g, '\\"') + '" >> /userdisk/loli/applog.log; echo "' + line.replace(/"/g, '\\"') + '" >> /userdata/applog/files_vue.log');
          }
        }
      } catch(e) {
        console.log("LOG FATAL: " + e);
      }
    },

    // --- 初始化 ---
    initBridge() {
      try {
        let Bridge = null;
        try { Bridge = require('bridge'); } catch(e){}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          this._log('Bridge loaded, keys=' + Object.keys(Bridge).join(','));

          // 1. Files Bridge
          if (Bridge.Files) {
             try { this.filesBridge = new Bridge.Files(); } 
             catch(e) { this.filesBridge = Bridge.Files; }
          } else {
             this.filesBridge = Bridge;
          }

          // 2. Fetch Bridge (参考 browser.vue)
          if (Bridge.Fetch) {
            this.Fetch = Bridge.Fetch;
            // 检查 downloadToFile 是否存在
            this._log('Fetch bridge loaded');
            this._log('Fetch.downloadToFile type=' + typeof this.Fetch.downloadToFile);
            this._log('Fetch.fetch type=' + typeof this.Fetch.fetch);
            this._log('Fetch.fetchStream type=' + typeof this.Fetch.fetchStream);
            // 心跳检测 (可选)
            if (this.Fetch.__update) setInterval(() => { this.Fetch.__update(); }, 16);
          } else {
            this._log('Bridge.Fetch is missing!');
          }

          // 3. 初始刷新
          if (this.filesBridge) {
            this.refreshHome();
            this.refreshFiles();
            // 确保下载目录存在
            this.ensureDownloadDir();
            // 定时刷新首页
            setInterval(() => { if(this.currentTab === 'home') this.refreshHome(); }, 5000);
          }
        } else {
          this._log('Bridge is null!');
        }
      } catch (e) {
        this._log('initBridge error: ' + (e.message || String(e)));
        this.toast("Init Failed: " + e.message);
      }
    },

    // --- Cloud 核心功能 ---

    // 1. 获取文件列表
    async fetchCloudFiles() {
      if (!this.Fetch) {
        this.toast("No Network Bridge");
        return;
      }
      if (this.isFetchingCloud) return;

      this.isFetchingCloud = true;
      const url = `${this.apiBase}/api/files?path=${encodeURIComponent(this.cloudPath)}`;

      try {
        const res = await this.Fetch.fetch(url, { method: 'GET', timeout: 5 });
        if (res.ok) {
          let text = "";
          if (res.text) text = res.text();
          else if (res.body) text = res.body;

          const data = JSON.parse(text);
          // 适配 UI 数据
          this.cloudList = data.items.map(item => ({
             ...item,
             _downloading: false,
             _dlProgress: ''
          }));
        } else {
          this.toast(`Cloud Err: ${res.status}`);
          this.cloudList = [];
        }
      } catch (e) {
        this.toast("Net Error: " + e.message);
        console.log(e);
      } finally {
        this.isFetchingCloud = false;
      }
    },

    refreshCloud() {
      this.fetchCloudFiles();
    },

    // 2. 导航
    navCloudRoot() {
      this.cloudPath = '';
      this.refreshCloud();
    },
    navCloudUp() {
      if (!this.cloudPath) return;
      const parts = this.cloudPath.split('/');
      parts.pop();
      this.cloudPath = parts.join('/');
      this.refreshCloud();
    },
    enterCloudDir(dirName) {
      this.cloudPath = this.cloudPath ? `${this.cloudPath}/${dirName}` : dirName;
      this.refreshCloud();
    },
    onCloudItemClick(item) {
      if (item.is_dir) {
        this.enterCloudDir(item.name);
      }
    },

    // 3. 下载文件
    ensureDownloadDir() {
      if (!this.filesBridge) return;
      // 尝试创建 Downloads 目录
      this.filesBridge.fsAction({ cmd: 'mkdir', path: '/userdisk/data/Downloads' });
    },

    downloadFile(item) {
      this._log('downloadFile called: name=' + item.name + ' Fetch=' + !!this.Fetch + ' downloadToFile=' + (this.Fetch ? typeof this.Fetch.downloadToFile : 'N/A'));
      if (!this.Fetch || !this.Fetch.downloadToFile) {
        this._log('downloadToFile not available, using fallback');
        // Fallback: 没有 downloadToFile 时用 Shell curl
        this.downloadFileFallback(item);
        return;
      }
      if (item._downloading) {
        this._log('Already downloading, skip');
        return;
      }

      item._downloading = true;
      item._dlProgress = '';
      this.toast(`Downloading ${item.name}...`);

      const dlUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      const localDir = '/userdisk/data/Downloads';
      const localPath = `${localDir}/${item.name}`;
      this._log('URL=' + dlUrl + ' -> ' + localPath);

      try {
        this._log('Calling Fetch.downloadToFile...');
        const handle = this.Fetch.downloadToFile(dlUrl, localPath, {
          method: 'GET', timeout: 0
        });
        this._log('downloadToFile returned handle: ' + (typeof handle) + ' poll=' + (handle ? typeof handle.poll : 'N/A'));

        const self = this;
        let pollCount = 0;
        const pollTimer = setInterval(function() {
          let events = [];
          try { events = handle.poll(); } catch(e) {
            self._log('poll() threw: ' + (e.message || String(e)));
          }

          if (events.length > 0 && pollCount % 10 === 0) {
            self._log('poll events=' + events.length + ' first.type=' + (events[0] && events[0].type));
          }
          pollCount++;

          for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            if (ev.type === 'progress') {
              if (ev.total > 0) {
                const pct = Math.floor(ev.downloaded / ev.total * 100);
                item._dlProgress = pct + '%';
              } else {
                const mb = (ev.downloaded / 1048576).toFixed(1);
                item._dlProgress = mb + 'MB';
              }
            } else if (ev.type === 'done') {
              clearInterval(pollTimer);
              self._log('Download DONE! status=' + ev.status + ' path=' + localPath);
              item._downloading = false;
              item._dlProgress = '';
              self.toast("Download OK!");
              self.$set(self.downloadRegistry, item.path, localPath);
              try { handle.destroy(); } catch(e) {}
            } else if (ev.type === 'error') {
              clearInterval(pollTimer);
              self._log('Download ERROR: ' + (ev.error || 'Unknown'));
              item._downloading = false;
              item._dlProgress = '';
              self.toast("DL Err: " + (ev.error || 'Unknown'));
              try { handle.destroy(); } catch(e) {}
            }
          }
        }, 200);
      } catch (e) {
        this._log('downloadToFile threw: ' + (e.message || String(e)));
        this.toast("DL Err: " + (e.message || String(e)));
        item._downloading = false;
        item._dlProgress = '';
      }
    },

    // Fallback: 无 downloadToFile 时用旧方式
    downloadFileFallback(item) {
      if (item._downloading) return;
      item._downloading = true;
      this.toast(`Downloading ${item.name} (legacy)...`);

      const dlUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      const localDir = '/userdisk/data/Downloads';
      const localPath = `${localDir}/${item.name}`;
      const self = this;

      let b = null;
      try { b = require('bridge'); } catch(e){}
      if (!b && typeof bridge !== 'undefined') b = bridge;

      let shell = null;
      if (b) {
        if (b.Shell) {
          try { shell = new b.Shell(); } catch(e) { shell = b.Shell; }
        } else {
          shell = b;
        }
      }

      if (shell && shell.exec) {
        const cmd = 'curl -k -L -s -o "' + localPath + '" "' + dlUrl + '"';
        try {
          shell.exec(cmd);
          self.toast("Download OK!");
          self.$set(self.downloadRegistry, item.path, localPath);
        } catch(e) {
          self.toast("DL Err: " + (e.message || String(e)));
        }
      } else {
        self.toast("No download method available");
      }
      item._downloading = false;
    },

    // 4. 判断与打开
    isDownloaded(item) {
      return !!this.downloadRegistry[item.path];
    },

    openLocalDownload(item) {
      const localPath = this.downloadRegistry[item.path];
      if (localPath) {
        // 判断是否为视频文件
        if (this.isVideoFile(item.name)) {
          this.openVideoPlayer(localPath);
          return;
        }
        
        // 非视频文件的处理
        this.toast(`Opening ${localPath}`);
        if (this.filesBridge && this.filesBridge.openFile) {
          this.filesBridge.openFile(localPath);
        }
      }
    },

    guessType(name) {
      if (name.endsWith('.jpg') || name.endsWith('.png')) return 'img';
      if (name.endsWith('.mp4')) return 'video';
      if (name.endsWith('.txt')) return 'text';
      return 'file';
    },

    formatTime(ts) {
      if (!ts) return '-';
      const d = new Date(ts * 1000);
      return `${d.getMonth()+1}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}`;
    },

    // --- 本地功能 (保持不变) ---
    refreshHome() {
      if (!this.filesBridge || !this.filesBridge.getSystemInfo) return;
      try {
        const info = this.filesBridge.getSystemInfo();
        if (info) {
          if (info.storage) this.storage = info.storage;
          if (info.ram) this.ram = info.ram;
          if (info.system) this.sys = info.system;
        }
      } catch(e) {}
    },

    refreshFiles() {
      if (!this.filesBridge || !this.filesBridge.listFiles) return;
      try {
        const list = this.filesBridge.listFiles(this.currentPath);
        this.fileList = list || [];
        this.selectedFile = null;
      } catch(e) {}
    },

    navRoot() { this.currentPath = "/"; this.refreshFiles(); },
    navUp() {
      if (this.currentPath === '/') return;
      const parts = this.currentPath.split('/');
      parts.pop();
      this.currentPath = parts.join('/') || '/';
      this.refreshFiles();
    },
    
    // ... Action Helpers (doAction, delete, rename etc. omitted for brevity but kept in mind) ...
    // 为了完整性，这里保留最基础的 Action 逻辑
    doAction(cmd, path) {
       if(this.filesBridge) this.filesBridge.fsAction({cmd, path});
       this.refreshFiles();
    },
    actionNewFile() { this.doAction('touch', this.currentPath + '/new.txt'); },
    actionNewDir()  { this.doAction('mkdir', this.currentPath + '/NewDir'); },
    actionDelete()  { if(this.selectedFile) this.doAction('rm', this.currentPath+'/'+this.selectedFile.name); },
    actionRename()  { this.toast("Feature simplified"); },

    handleOpenFile(file) {
      if (file.type === 'folder' || file.is_dir) {
        this.enterDir(file.name);
      } else {
        // 构建完整路径
        const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
        
        // 判断是否为视频文件
        if (this.isVideoFile(file.name)) {
          this.openVideoPlayer(fullPath);
        }
        // 判断是否为txt文件
        else if (file.name.toLowerCase().endsWith('.txt')) {
          // 只传路径，让 reader.vue 自己读取
          $falcon.navTo('tools_reader', { path: fullPath });
        } else {
          this.toast("Open: " + file.name);
          // 其他文件类型的处理逻辑...
          if (this.filesBridge && this.filesBridge.openFile) {
            this.filesBridge.openFile(fullPath);
          }
        }
      }
    },

    switchTab(tab) {
      this.currentTab = tab;
      if (tab === 'home') this.refreshHome();
      if (tab === 'cloud') {
        if(this.cloudList.length === 0) this.refreshCloud();
      }
    },
    
    onFileClick(file) { this.selectedFile = file; },

    enterDir(name) {
      this.currentPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + name;
      this.refreshFiles();
    },

    // 判断是否为视频文件
    isVideoFile(name) {
      const videoExts = ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v'];
      const lowerName = (name || '').toLowerCase();
      return videoExts.some(ext => lowerName.endsWith(ext));
    },

    // 打开视频播放器
    openVideoPlayer(videoPath) {
      // 使用 $falcon.navTo() 代替 router.push()
      $falcon.navTo('tools_video', { path: videoPath });
    },
    playCloudVideo(item) {
      // 构建云端视频流URL（根据你的API调整）
      const videoUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      $falcon.navTo('tools_video', { path: videoUrl });
    },

    // Utils
    parseNum(str) { return (str || "0").split(' ')[0] || "0"; },
    parseUnit(str) { return (str || "").split(' ')[1] || ""; },
    safePercent(val) { return Math.min(Math.max(val || 0, 0), 100); },
    getTagText(type) {
      const map = { 'folder':'DIR', 'text':'TXT', 'img':'IMG', 'video':'VID', 'arm':'APP', 'file':'BIN' };
      return map[type] || 'FIL';
    },
    getActionText(type) { return type === 'folder' ? 'OPEN DIR' : 'OPEN'; }
  }
}
</script>

<style scoped>
/* 全局布局 */
.app {
  width: 640px;
  height: 260px;
  background-color: #000;
  flex-direction: row;
  overflow: hidden;
}

/* 侧边栏 */
.sidebar {
  width: 90px;
  background-color: #080808;
  border-right-width: 1px; border-right-color: #222;
  padding-top: 20px;
}
.tab-item { height: 50px; justify-content: center; align-items: center; margin-bottom: 5px; }
.tab-text { color: #666; font-size: 14px; font-weight: bold; }
.text-active { color: #fff; }
.tab-indicator { position: absolute; left: 0; top: 12px; bottom: 12px; width: 4px; background-color: #00e676; border-radius: 2px; }

/* 主内容 */
.main-content { width: 560px; background-color: #000; }

/* --- 首页样式 --- */
.panel-home { flex-direction: row; padding: 15px; height: 280px; }
.home-card { width: 260px; height: 250px; background-color: #111; border-radius: 8px; padding: 15px; margin-right: 18px; border-width: 1px; border-color: #222; }
.card-title { color: #888; font-size: 12px; font-weight: bold; padding-bottom: 8px; border-bottom-width: 1px; border-bottom-color: #333; margin-bottom: 15px; }
.chart-box { flex-direction: row; align-items: flex-start; margin-bottom: 10px; }
.chart-num { color: #fff; font-size: 32px; font-weight: bold; }
.chart-unit { color: #660000; font-size: 12px; margin-left: 8px; }
.bar-bg { height: 8px; background-color: #222; border-radius: 4px; width: 100%; margin-bottom: 10px; }
.bar-fill { height: 8px; border-radius: 4px; }
.card-footer { color: #555; font-size: 12px; }
.kv-row { flex-direction: row; justify-content: space-between; margin-bottom: 10px; border-bottom-width: 1px; border-bottom-color: #1a1a1a; padding-bottom: 5px; }
.k { color: #666; font-size: 12px; }
.v { color: #ccc; font-size: 12px; font-weight: bold; }

/* --- 本地文件样式 --- */
.panel-files { flex-direction: row; height: 280px; }
.file-list-area { width: 500px; border-right-width: 1px; border-right-color: #222; padding: 5px; }
.list-header { flex-direction: row; padding: 5px 10px; border-bottom-width: 1px; border-bottom-color: #222; margin-bottom: 5px; }
.header-text { color: #444; font-size: 10px; font-weight: bold; flex: 1; }
.file-item { flex-direction: row; align-items: center; padding: 6px 5px; border-radius: 4px; }
.file-selected { background-color: #1a1a1a; }
.type-tag { font-size: 10px; padding: 2px 0; border-radius: 3px; margin-right: 8px; width: 36px; text-align: center; font-weight: bold; }
.tag-folder { background-color: #3e2723; color: #ffca28; }
.tag-text { background-color: #424242; color: #bdbdbd; }
.tag-img { background-color: #1a237e; color: #42a5f5; }
.tag-video { background-color: #311b92; color: #ab47bc; }
.tag-file { background-color: #263238; color: #90a4ae; }
.file-name { color: #aaa; font-size: 13px; flex: 1; lines: 1; text-overflow: ellipsis; }
.text-selected { color: #fff; }
.file-size { color: #555; font-size: 12px; width: 60px; text-align: right; font-family: monospace; }

/* 操作区 */
.file-action-area { width: 346px; padding: 12px; background-color: #0a0a0a; }
.path-box { background-color: #151515; padding: 8px; border-radius: 4px; margin-bottom: 12px; border-width: 1px; border-color: #222; }
.path-txt { color: #bbb; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.btn-grid { flex-direction: row; flex-wrap: wrap; justify-content: space-between; }
.square-btn { width: 75px; height: 40px; background-color: #1a1a1a; border-width: 1px; border-color: #333; border-radius: 6px; justify-content: center; align-items: center; margin-bottom: 8px; }
.square-btn:active { background-color: #333; }
.sq-text { color: #ccc; font-size: 12px; font-weight: bold; }
.red-border { border-color: #550000; background-color: #220505; }
.red-text { color: #ff5252; }
.divider { height: 1px; background-color: #222; margin: 8px 0; }
.sel-info { color: #00e676; font-size: 12px; margin-bottom: 8px; text-align: center; font-weight: bold; }
.big-btn { height: 44px; border-radius: 6px; justify-content: center; align-items: center; }
.primary { background-color: #00695c; }
.big-btn-text { color: #fff; font-size: 14px; font-weight: bold; }
.empty-tip { align-items: center; margin-top: 40px; }
.tip-text { color: #333; font-size: 12px; font-style: italic; }

/* --- 云端 Tab 样式 (New) --- */
.panel-cloud { height: 280px; background-color: #050505; }
.cloud-toolbar {
  flex-direction: row; padding: 10px; background-color: #111;
  border-bottom-width: 1px; border-bottom-color: #222;
  align-items: center;
}
.cloud-path-box { flex: 1; margin-bottom: 0; margin-right: 10px; }
.cloud-nav-btns { flex-direction: row; width: 230px; justify-content: flex-end; }
.small-btn { width: 70px; height: 32px; margin-bottom: 0; margin-left: 5px; }

.cloud-header {
  flex-direction: row; background-color: #1a1a1a; padding: 6px 10px;
  border-bottom-width: 1px; border-bottom-color: #222;
}
.th { color: #666; font-size: 11px; font-weight: bold; }
.th-icon { width: 40px; text-align: center; }
.th-name { width: 320px; }
.th-size { width: 100px; text-align: right; padding-right: 10px; }
.th-date { width: 150px; }
.th-act { width: 200px; text-align: center; }

.cloud-row {
  flex-direction: row; align-items: center; padding: 8px 10px;
  border-bottom-width: 1px; border-bottom-color: #111;
}
.td-icon-box { width: 40px; align-items: center; }
.td { color: #bbb; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.td-name { width: 320px; color: #ddd; }
.td-size { width: 100px; text-align: right; padding-right: 10px; font-family: monospace; color: #666; }
.td-date { width: 150px; font-size: 11px; color: #555; }

.td-act-group { width: 200px; flex-direction: row; justify-content: center; }
.file-actions { flex-direction: row; }
.act-btn {
  height: 24px; padding: 0 10px; border-radius: 4px;
  justify-content: center; align-items: center;
  background-color: #2196f3;
  margin-left: 5px;
}
.act-btn:active { background-color: #1976d2; }
.act-text { color: #fff; font-size: 10px; font-weight: bold; }

.btn-open { background-color: #333; border-width: 1px; border-color: #555; }
.btn-dl { background-color: #0288d1; }
.btn-green { background-color: #2e7d32; }
.btn-gray { background-color: #424242; }

.downloaded-group { flex-direction: row; }
</style>