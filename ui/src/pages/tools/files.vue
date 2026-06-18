<template>
  <div class="app">
    
    <!-- ================= 渚ц竟鏍?================= -->
    <div class="sidebar">
      <div :class="['tab-item', currentTab === 'home' ? 'tab-active' : '']" @click="switchTab('home')">
        <text :class="['tab-text', currentTab === 'home' ? 'text-active' : '']">棣栭〉</text>
        <div class="tab-indicator" v-if="currentTab === 'home'"></div>
      </div>
      <div :class="['tab-item', currentTab === 'files' ? 'tab-active' : '']" @click="switchTab('files')">
        <text :class="['tab-text', currentTab === 'files' ? 'text-active' : '']">鏈湴</text>
        <div class="tab-indicator" v-if="currentTab === 'files'"></div>
      </div>
      <div :class="['tab-item', currentTab === 'cloud' ? 'tab-active' : '']" @click="switchTab('cloud')">
        <text :class="['tab-text', currentTab === 'cloud' ? 'text-active' : '']">浜戠</text>
        <div class="tab-indicator" v-if="currentTab === 'cloud'"></div>
      </div>
    </div>

    <!-- ================= 涓诲唴瀹瑰尯 ================= -->
    <div class="main-content">
      
      <!-- === TAB 1: 棣栭〉 === -->
      <div v-show="currentTab === 'home'" class="panel-home">
        <!-- 瀛樺偍鍗＄墖 -->
        <div class="home-card">
          <text class="card-title">瀛樺偍绌洪棿</text>
          <div class="chart-box">
            <text class="chart-num">{{ parseNum(storage.used) }}</text>
            <text class="chart-unit">{{ parseUnit(storage.used) }} 宸茬敤</text>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" :style="{ width: (safePercent(storage.percent) * 2) + 'px', backgroundColor: '#1ECE9B' }"></div>
          </div>
          <text class="card-footer">鎬婚噺: {{ storage.total }} ({{ storage.percent }}%)</text>
        </div>

        <!-- 鍐呭瓨鍗＄墖 -->
        <div class="home-card">
          <text class="card-title">杩愯鍐呭瓨</text>
          <div class="chart-box">
            <text class="chart-num" style="color:#FF9F0A">{{ parseNum(ram.used) }}</text>
            <text class="chart-unit">{{ parseUnit(ram.used) }} 宸茬敤</text>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" :style="{ width: (safePercent(ram.percent) * 2) + 'px', backgroundColor: '#FF9F0A' }"></div>
          </div>
          <text class="card-footer">鎬婚噺: {{ ram.total }} ({{ ram.percent }}%)</text>
        </div>

        <!-- 绯荤粺鍗＄墖 -->
        <div class="home-card" style="margin-right: 0;">
          <text class="card-title">绯荤粺鐘舵€?/text>
          <div class="kv-box">
            <div class="kv-row">
              <text class="k">绯荤粺鏉冮檺:</text>
              <text class="v" :style="{color: sys.isRW ? '#FF453A' : '#1ECE9B'}">{{ sys.isRW ? '璇诲啓 (RW)' : '鍙 (RO)' }}</text>
            </div>
            <div class="kv-row">
              <text class="k">鏂囦欢绯荤粺:</text>
              <text class="v">{{ sys.fsType }}</text>
            </div>
            <div class="kv-row">
              <text class="k">API鐘舵€?</text>
              <text class="v" style="color:#1ECE9B">{{ apiStatus }}</text>
            </div>
          </div>
        </div>
      </div>

      <!-- === TAB 2: 鏈湴鏂囦欢 === -->
      <div v-show="currentTab === 'files'" class="panel-files">
        
        <!-- 鐩綍绐楀彛绔栨爮 -->
        <div class="dirbar">
          <div class="dirbar-top">
            <div class="dirbar-btn" @click="cloneActiveDirWindow"><text class="dirbar-btn-txt">鏂?/text></div>
            <div class="dirbar-btn" @click="closeActiveDirWindow"><text class="dirbar-btn-txt">鍏?/text></div>
          </div>
          <scroller class="dirbar-list">
            <div v-for="w in dirWindows" :key="w.id"
                 :class="['dirbar-item', activeDirId === w.id ? 'dirbar-item-active' : '']"
                 @click="switchDirWindow(w.id)">
              <text :class="['dirbar-item-txt', activeDirId === w.id ? 'dirbar-item-txt-active' : '']">{{ getDirLabel(w.path) }}</text>
            </div>
            <div style="height: 40px;"></div>
          </scroller>
        </div>

        <!-- 宸︿晶鍒楄〃鍖?-->
        <div class="file-list-area">
          <!-- 椤堕儴璺緞涓庡鑸?-->
          <div class="list-header">
            <div class="path-box" @click="editCurrentPath">
              <text class="path-txt">{{ currentPath }}</text>
            </div>
            <div class="nav-mini-btns">
              <div class="mini-btn" @click="navRoot"><text class="mini-btn-txt">鏍圭洰褰?/text></div>
              <div class="mini-btn" @click="navUp"><text class="mini-btn-txt">涓婁竴绾?/text></div>
            </div>
          </div>

          <scroller class="file-scroller">
            <div v-for="(item, index) in fileList" :key="index" 
                 :class="['file-item', selectedFile === item ? 'file-selected' : '']"
                 @click="onFileClick(item)">
              <div :class="['type-tag', 'tag-' + item.type]">
                <text class="tag-txt">{{ getTagText(item.type) }}</text>
              </div>
              <text :class="['file-name', selectedFile === item ? 'text-selected' : '']">{{ item.name }}</text>
              <text class="file-size">{{ item.size }}</text>
            </div>
            <div style="height: 40px;"></div>
          </scroller>
        </div>

        <!-- 鍙充晶鎿嶄綔鍖?(鏁翠綋鍙粴鍔紝閬垮厤鐭睆閬尅鎸夐挳) -->
        <div class="file-action-shell">
          <scroller class="file-action-area" scroll-y="true">
            <div class="file-action-inner">
              <div v-if="selectedFile" class="action-content">
                <text class="sel-info">宸查€? {{ selectedFile.name }}</text>
                <text v-if="clipboard" class="clip-info">{{ clipboard.type === 'cut' ? '鍓垏' : '澶嶅埗' }}: {{ clipboard.name }}</text>
                
                <div v-if="canOpenFile(selectedFile)" class="big-btn primary" @click="handleOpenFile(selectedFile)">
                  <text class="big-btn-text">鈻?{{ getActionText(selectedFile) }}</text>
                </div>
                
                <div v-if="canOpenWithReader(selectedFile)" class="big-btn secondary" style="margin-top: 8px;" @click="openWithReader(selectedFile)">
                  <text class="big-btn-text">鐢ㄥ皬璇撮槄璇诲櫒鎵撳紑</text>
                </div>

                <div v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isAmrFile(selectedFile.name)" class="big-btn" style="margin-top: 8px; background-color: #0A84FF;" @click="installAmr(selectedFile)">
                  <text class="big-btn-text" style="color: #FFFFFF;">瀹夎</text>
                </div>

                <image v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isImageFile(selectedFile.name)" class="image-preview" :src="getImagePreviewUrl(selectedFile)" resize="contain"></image>

                <div class="btn-grid" style="margin-top: 12px;">
                  <div class="square-btn" @click="actionRename"><text class="sq-text">閲嶅懡鍚?/text></div>
                  <div class="square-btn red-btn" @click="actionDelete"><text class="sq-text red-text">鍒犻櫎</text></div>
                </div>

                <div class="btn-grid" style="margin-top: 8px;">
                  <div class="square-btn" @click="actionCopy"><text class="sq-text">澶嶅埗</text></div>
                  <div class="square-btn" @click="actionCut"><text class="sq-text">鍓垏</text></div>
                </div>
              </div>
              
              <div v-else class="empty-tip">
                <text class="tip-text">璇峰湪宸︿晶閫夋嫨鏂囦欢</text>
              </div>
            </div>
          </scroller>
          <div class="global-actions">
            <div class="square-btn" @click="actionNewFile"><text class="sq-text">+ 鏂囦欢</text></div>
            <div class="square-btn" @click="actionNewDir"><text class="sq-text">+ 鏂囦欢澶?/text></div>
            <div :class="['square-btn', canPaste ? '' : 'btn-disabled']" @click="actionPaste">
              <text :class="['sq-text', canPaste ? '' : 'text-disabled']">绮樿创</text>
            </div>
          </div>
        </div>
      </div>

      <!-- === TAB 3: 浜戠鏂囦欢 === -->
      <div v-show="currentTab === 'cloud'" class="panel-cloud">
        <!-- 椤堕儴宸ュ叿鏍?-->
        <div class="cloud-toolbar">
           <div class="path-box cloud-path-box">
             <text class="path-txt">浜戠: /{{ cloudPath }}</text>
           </div>
           <div class="nav-mini-btns">
             <div class="mini-btn" @click="navCloudRoot"><text class="mini-btn-txt">鏍圭洰褰?/text></div>
             <div class="mini-btn" @click="navCloudUp"><text class="mini-btn-txt">涓婁竴绾?/text></div>
             <div class="mini-btn highlight-btn" @click="refreshCloud"><text class="mini-btn-txt highlight-txt">鍒锋柊</text></div>
           </div>
        </div>

        <!-- 浜戠鍒楄〃琛ㄥご -->
        <div class="cloud-header">
          <text class="th th-name">鍚嶇О</text>
          <text class="th th-size">澶у皬</text>
          <text class="th th-date">淇敼鏃堕棿</text>
          <text class="th th-act">鎿嶄綔</text>
        </div>
        
        <scroller class="file-scroller">
          <div v-for="(item, idx) in cloudList" :key="idx" class="cloud-row">
            
            <div class="td td-name-wrap" @click="onCloudItemClick(item)">
              <div :class="['type-tag', item.is_dir ? 'tag-folder' : 'tag-file']">
                <text class="tag-txt">{{ item.is_dir ? '鐩綍' : '鏂囦欢' }}</text>
              </div>
              <text class="td-name">{{ item.name }}</text>
            </div>
            
            <text class="td td-size">{{ item.size_readable || '-' }}</text>
            <text class="td td-date">{{ formatTime(item.modified) }}</text>
            
            <!-- 鎿嶄綔鎸夐挳缁?-->
            <div class="td-act-group">
              <div v-if="item.is_dir" class="act-btn btn-open" @click="enterCloudDir(item.name)">
                <text class="act-text">杩涘叆</text>
              </div>

              <div v-else class="file-actions">
                <div v-if="isVideoFile(item.name)" class="act-btn btn-play" @click="playCloudVideo(item)">
                  <text class="act-text">鎾斁</text>
                </div>
                
                <div v-if="!isDownloaded(item)" class="act-btn btn-dl" @click="downloadFile(item)">
                  <text class="act-text">{{ item._downloading ? '涓嬭浇涓?..' : '涓嬭浇' }}</text>
                </div>

                <div v-else class="downloaded-group">
                  <div class="act-btn btn-green" @click="openLocalDownload(item)">
                    <text class="act-text act-text-green">鎵撳紑</text>
                  </div>
                  <div class="act-btn btn-gray" @click="downloadFile(item)">
                    <text class="act-text">閲嶄笅</text>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div style="height: 60px;"></div>
        </scroller>
      </div>

    </div>

    <div v-if="showDeleteModal" class="confirm-mask">
      <div class="confirm-box">
        <text class="confirm-title">纭鍒犻櫎</text>
        <text class="confirm-msg">{{ '纭畾鍒犻櫎 ' + deleteTargetName + ' 鍚楋紵' }}</text>
        <div class="confirm-actions">
          <div class="confirm-btn" @click="cancelDeleteModal"><text class="confirm-btn-text">鍙栨秷</text></div>
          <div class="confirm-btn confirm-btn-danger" @click="confirmDeleteModal"><text class="confirm-btn-text confirm-btn-danger-text">鍒犻櫎</text></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { FILES_CLOUD_API_BASE_URL, openKeyboard } from '../../res/base.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

export default {
  data() {
    return {
      currentTab: 'files',
      currentPath: '/userdisk/data',
      selectedFile: null,

      dirWindows: [],
      activeDirId: null,
      clipboard: null,
      
      filesBridge: null, Fetch: null, modal: null, Dbase: null, shell: null,
      fetchUpdateToken: null,

      storage: { total: '0 GB', used: '0 GB', percent: 0 },
      ram: { total: '0 MB', used: '0 MB', percent: 0 },
      sys: { isRW: false, fsType: '鏈煡', uptime: '00:00:00' },
      fileList: [],
      
      apiBase: FILES_CLOUD_API_BASE_URL,
      cloudPath: '', 
      cloudList: [],
      downloadRegistry: {}, 
      isFetchingCloud: false,
      showDeleteModal: false,
      deleteTargetPath: '',
      deleteTargetName: '',
    }
  },
  computed: {
    apiStatus() { return this.Fetch ? 'OK' : 'Disconnected'; },
    canPaste() { return !!(this.clipboard && this.clipboard.path && this.clipboard.name); }
  },
  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    setTimeout(() => { this.initBridge(); }, 500);
  },
  beforeDestroy() {
    if (this.fetchUpdateToken) {
      releaseFetchUpdater(this.fetchUpdateToken);
      this.fetchUpdateToken = null;
    }
  },
  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) { this.modal.toast({ message: msg, duration: 2 }); } 
    },

    async openKeyboardAsync(initialValue, callback) {
      const input = await openKeyboard(initialValue);
      if (input && String(input).trim()) callback(String(input).trim());
    },

    initBridge() {
      try {
        let Bridge = null;
        try { Bridge = require('bridge'); } catch(e){}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          if (Bridge.Files) {
             try { this.filesBridge = new Bridge.Files(); } catch(e) { this.filesBridge = Bridge.Files; }
          } else { this.filesBridge = Bridge; }

          if (Bridge.Fetch) {
            this.Fetch = Bridge.Fetch;
            this.fetchUpdateToken = acquireFetchUpdater(this.Fetch, 32);
          }

          if (Bridge.Datas) { this.Dbase = Bridge.Datas; }
          else if (Bridge.Dbase) { this.Dbase = Bridge.Dbase; }

          this.shell = Bridge.Shell || (Bridge.default && Bridge.default.Shell) || null;

          if (this.filesBridge) {
            // 淇鏍稿績锛氬垵濮嬪寲鏃跺姞杞戒笂娆′繚瀛樼殑璺緞锛?            this.loadLastPath();
            this.initDirWindows();
            
            this.refreshHome();
            this.refreshFiles();
            this.ensureDownloadDir();
            setInterval(() => { if(this.currentTab === 'home') this.refreshHome(); }, 5000);
          }
        }
      } catch (e) {
        this.toast("鍒濆鍖栧け璐? " + e.message);
      }
    },

    async fetchCloudFiles() {
      if (!this.Fetch) { this.toast('Network module unavailable'); return; }
      if (this.isFetchingCloud) return;
      this.isFetchingCloud = true;
      const url = `${this.apiBase}/api/files?path=${encodeURIComponent(this.cloudPath)}`;

      try {
        const res = await this.Fetch.fetch(url, { method: 'GET', timeout: 5 });
        if (res.ok) {
          let text = res.text ? res.text() : res.body;
          const data = JSON.parse(text);
          this.cloudList = data.items.map(item => ({ ...item, _downloading: false }));
        } else {
          this.toast(`浜戠閿欒: ${res.status}`);
          this.cloudList = [];
        }
      } catch (e) { this.toast("缃戠粶寮傚父"); } 
      finally { this.isFetchingCloud = false; }
    },

    refreshCloud() { this.fetchCloudFiles(); },
    navCloudRoot() { this.cloudPath = ''; this.refreshCloud(); },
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
    onCloudItemClick(item) { if (item.is_dir) this.enterCloudDir(item.name); },

    ensureDownloadDir() {
      if (this.filesBridge) this.filesBridge.fsAction({ cmd: 'mkdir', path: '/userdisk/data/Downloads' });
    },

    async downloadFile(item) {
      if (!this.Fetch || !this.filesBridge || item._downloading) return;
      item._downloading = true;
      this.toast(`寮€濮嬩笅杞?${item.name}...`);

      const dlUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      const localPath = `/userdisk/data/Downloads/${item.name}`;

      try {
        const res = await this.Fetch.fetch(dlUrl, { method: 'GET', timeout: 30 });
        if (res.ok) {
          let content = res.arrayBuffer ? res.arrayBuffer() : (res.text ? res.text() : res.body);
          let saved = false;
          if (this.filesBridge.saveFile) saved = this.filesBridge.saveFile(localPath, content);
          else if (this.filesBridge.writeFile) saved = this.filesBridge.writeFile(localPath, content);
          else saved = (this.filesBridge.fsAction({ cmd: 'write', path: localPath, data: content }) || {}).code === 0;

          if (saved !== false) {
            this.toast("涓嬭浇瀹屾垚");
            this.$set(this.downloadRegistry, item.path, localPath);
          } else { this.toast("淇濆瓨澶辫触"); }
        } else { this.toast(`涓嬭浇澶辫触 HTTP ${res.status}`); }
      } catch (e) { this.toast("涓嬭浇寮傚父"); } 
      finally { item._downloading = false; }
    },

    isDownloaded(item) { return !!this.downloadRegistry[item.path]; },
    openLocalDownload(item) {
      const localPath = this.downloadRegistry[item.path];
      if (localPath) {
        if (this.isVideoFile(item.name)) this.openVideoPlayer(localPath);
        else if (this.filesBridge && this.filesBridge.openFile) this.filesBridge.openFile(localPath);
      }
    },

    formatTime(ts) {
      if (!ts) return '-';
      const d = new Date(ts * 1000);
      return `${d.getMonth()+1}-${d.getDate()} ${d.getHours()}:${d.getMinutes().toString().padStart(2,'0')}`;
    },

    // 鍘嗗彶璺緞璁板綍
    loadLastPath() {
      if (!this.Dbase) return;
      try {
        const lastPath = this.Dbase.read('files_last_path');
        if (lastPath && typeof lastPath === 'string') this.currentPath = lastPath;
      } catch(e) {}
    },
    saveLastPath() {
      if (!this.Dbase) return;
      try { this.Dbase.write('files_last_path', this.currentPath); } catch(e) {}
    },

    normalizePath(p) {
      let path = String(p || '').trim();
      if (!path) return '/';
      if (!path.startsWith('/')) path = '/' + path;
      path = path.replace(/\/+/g, '/');
      if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
      return path || '/';
    },
    joinPath(dir, name) {
      const base = this.normalizePath(dir);
      const n = String(name || '').replace(/^\//, '');
      if (!n) return base;
      if (base === '/') return '/' + n;
      return base + '/' + n;
    },
    getDirLabel(path) {
      const p = this.normalizePath(path);
      if (p === '/') return 'Root';
      const parts = p.split('/').filter(Boolean);
      return (parts[parts.length - 1] || '鐩綍').slice(0, 6);
    },

    initDirWindows() {
      const initialPath = this.normalizePath(this.currentPath);
      let windows = null;
      let activeId = null;
      if (this.Dbase) {
        try { windows = this.Dbase.read('files_dir_windows'); } catch(e) {}
        try { activeId = this.Dbase.read('files_active_dir_id'); } catch(e) {}
      }

      if (!Array.isArray(windows) || windows.length === 0) {
        const id = String(Date.now());
        this.dirWindows = [{ id, path: initialPath }];
        this.activeDirId = id;
        this.currentPath = initialPath;
        this.saveDirWindows();
        return;
      }

      const normalized = windows
        .filter(w => w && typeof w === 'object' && w.path)
        .map(w => ({ id: String(w.id || Date.now() + Math.random()), path: this.normalizePath(w.path) }));

      if (normalized.length === 0) {
        const id = String(Date.now());
        this.dirWindows = [{ id, path: initialPath }];
        this.activeDirId = id;
        this.currentPath = initialPath;
        this.saveDirWindows();
        return;
      }

      this.dirWindows = normalized;
      const found = normalized.find(w => w.id === String(activeId));
      this.activeDirId = found ? found.id : normalized[0].id;
      const active = normalized.find(w => w.id === this.activeDirId) || normalized[0];
      this.currentPath = active ? active.path : initialPath;
      this.saveDirWindows();
    },
    saveDirWindows() {
      if (!this.Dbase) return;
      try { this.Dbase.write('files_dir_windows', this.dirWindows); } catch(e) {}
      try { this.Dbase.write('files_active_dir_id', this.activeDirId); } catch(e) {}
    },
    syncActiveDirPath() {
      const idx = this.dirWindows.findIndex(w => w.id === this.activeDirId);
      if (idx < 0) return;
      this.dirWindows[idx].path = this.normalizePath(this.currentPath);
      this.saveDirWindows();
    },
    switchDirWindow(id) {
      const target = this.dirWindows.find(w => w.id === id);
      if (!target) return;
      this.activeDirId = id;
      this.currentPath = this.normalizePath(target.path);
      this.selectedFile = null;
      this.saveDirWindows();
      this.refreshFiles();
    },
    cloneActiveDirWindow() {
      const path = this.normalizePath(this.currentPath);
      const id = String(Date.now() + Math.floor(Math.random() * 10000));
      this.dirWindows.push({ id, path });
      this.activeDirId = id;
      this.currentPath = path;
      this.selectedFile = null;
      this.saveDirWindows();
      this.refreshFiles();
    },
    editCurrentPath() {
      this.openKeyboardAsync(this.currentPath, (p) => {
        const path = this.normalizePath(p);
        this.currentPath = path;
        this.selectedFile = null;
        this.refreshFiles();
      });
    },
    closeActiveDirWindow() {
      if (this.dirWindows.length <= 1) { this.toast('Keep at least one directory window'); return; }
      const idx = this.dirWindows.findIndex(w => w.id === this.activeDirId);
      if (idx < 0) return;
      this.dirWindows.splice(idx, 1);
      const next = this.dirWindows[idx] || this.dirWindows[idx - 1] || this.dirWindows[0];
      this.activeDirId = next ? next.id : (this.dirWindows[0] && this.dirWindows[0].id);
      this.currentPath = next ? this.normalizePath(next.path) : this.currentPath;
      this.selectedFile = null;
      this.saveDirWindows();
      this.refreshFiles();
    },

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
        this.saveLastPath(); // 姣忔鍒锋柊鐩綍鏃朵繚瀛?        this.syncActiveDirPath();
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
    
    doAction(cmd, path, extra) {
      if (!this.filesBridge) return;
      const params = { cmd, path };
      if (extra) for (let k in extra) params[k] = extra[k];
      const r = this.filesBridge.fsAction(params);
      if (r === false || (r && typeof r === 'object' && r.code !== 0)) {
        this.toast((r && r.msg) || (r && r.message) || '鎿嶄綔澶辫触 (鏉冮檺涓嶈冻)');
      }
      this.refreshFiles();
    },

    actionNewFile() { this.openKeyboardAsync('鏂版枃浠?txt', (name) => { this.doAction('touch', this.currentPath + '/' + name); }); },
    actionNewDir() { this.openKeyboardAsync('New folder', (name) => { this.doAction('mkdir', this.currentPath + '/' + name); }); },
    actionDelete() {
      if (!this.selectedFile) return;
      this.deleteTargetPath = this.joinPath(this.currentPath, this.selectedFile.name);
      this.deleteTargetName = this.selectedFile.name;
      this.showDeleteModal = true;
    },
    cancelDeleteModal() {
      this.showDeleteModal = false;
      this.deleteTargetPath = '';
      this.deleteTargetName = '';
    },
    confirmDeleteModal() {
      if (!this.showDeleteModal) return;
      const fullPath = this.deleteTargetPath;
      this.cancelDeleteModal();
      if (!fullPath) return;
      this.doAction('rm', fullPath);
    },
    actionRename() {
      if (!this.selectedFile) return;
      const oldName = this.selectedFile.name;
      this.openKeyboardAsync(oldName, (newName) => {
        if (newName === oldName) return;
        this.doAction('mv', this.joinPath(this.currentPath, oldName), { newPath: this.joinPath(this.currentPath, newName) });
      });
    },
    actionCopy() {
      if (!this.selectedFile) return;
      const fullPath = this.joinPath(this.currentPath, this.selectedFile.name);
      this.clipboard = { type: 'copy', path: fullPath, name: this.selectedFile.name };
      this.toast('宸插鍒? ' + this.selectedFile.name);
    },
    actionCut() {
      if (!this.selectedFile) return;
      const fullPath = this.joinPath(this.currentPath, this.selectedFile.name);
      this.clipboard = { type: 'cut', path: fullPath, name: this.selectedFile.name };
      this.toast('宸插壀鍒? ' + this.selectedFile.name);
    },
    actionPaste() {
      if (!this.canPaste) return;
      const dest = this.joinPath(this.currentPath, this.clipboard.name);
      if (dest === this.clipboard.path) { this.toast('Destination is the same as source'); return; }
      const exists = (this.fileList || []).some(it => it && it.name === this.clipboard.name);
      const doPaste = () => {
        const cmd = this.clipboard.type === 'cut' ? 'mv' : 'cp';
        this.doAction(cmd, this.clipboard.path, { newPath: dest });
        if (this.clipboard.type === 'cut') this.clipboard = null;
      };
      if (exists && this.modal && this.modal.confirm) {
        this.modal.confirm({ message: `鐩爣宸插瓨鍦細瑕嗙洊 ${this.clipboard.name} 鍚楋紵`, okTitle: '瑕嗙洊', cancelTitle: '鍙栨秷' }, (res) => {
          if (res === 'OK' || res === 'ok' || res === true) doPaste();
        });
      } else if (exists) {
        this.openKeyboardAsync('杈撳叆 OVERWRITE 瑕嗙洊', (v) => { if (String(v).trim().toUpperCase() === 'OVERWRITE') doPaste(); });
      } else {
        doPaste();
      }
    },

    openWithReader(file) {
      if (!file) return;
      const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
      $falcon.navTo('tools_reader', { path: fullPath });
    },
    canOpenFile(file) {
      if (!file) return false;
      if (file.type === 'folder' || file.is_dir) return true;
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.txt')) return true;
      if (this.isVideoFile(name) || this.isImageFile(name)) return true;
      return false;
    },
    canOpenWithReader(file) {
      if (!file || file.type === 'folder' || file.is_dir) return false;
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.txt')) return false;
      if (this.isVideoFile(name) || this.isImageFile(name) || this.isAmrFile(name)) return false;
      return true;
    },

    handleOpenFile(file) {
      if (file.type === 'folder' || file.is_dir) {
        this.enterDir(file.name);
      } else {
        const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
        if (this.isVideoFile(file.name)) this.openVideoPlayer(fullPath);
        else if (file.name.toLowerCase().endsWith('.txt')) $falcon.navTo('tools_reader', { path: fullPath });
        else if (this.filesBridge && this.filesBridge.openFile) {
          this.toast("姝ｅ湪鎵撳紑: " + file.name);
          this.filesBridge.openFile(fullPath);
        }
      }
    },

    switchTab(tab) {
      this.currentTab = tab;
      if (tab === 'home') this.refreshHome();
      if (tab === 'cloud' && this.cloudList.length === 0) this.refreshCloud();
    },
    
    onFileClick(file) { this.selectedFile = file; },
    enterDir(name) {
      this.currentPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + name;
      this.refreshFiles();
    },

    isVideoFile(name) {
      const exts = ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v'];
      return exts.some(ext => (name || '').toLowerCase().endsWith(ext));
    },
    isAmrFile(name) {
      return (name || '').toLowerCase().endsWith('.amr');
    },
    isImageFile(name) {
      const exts = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg'];
      return exts.some(ext => (name || '').toLowerCase().endsWith(ext));
    },
    getImagePreviewUrl(file) {
      if (!file) return '';
      const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
      return 'file://' + fullPath;
    },
    installAmr(file) {
      if (!file) return;
      const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
      if (this.shell && this.shell.exec) {
        this.shell.exec('miniapp_cli install "' + fullPath + '"');
        this.toast('姝ｅ湪瀹夎: ' + file.name);
      } else {
        this.toast('Shell module unavailable');
      }
    },
    openVideoPlayer(videoPath) { $falcon.navTo('tools_video', { path: videoPath }); },
    playCloudVideo(item) {
      const videoUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      $falcon.navTo('tools_video', { path: videoUrl });
    },

    parseNum(str) { return (str || "0").split(' ')[0] || "0"; },
    parseUnit(str) { return (str || "").split(' ')[1] || ""; },
    safePercent(val) { return Math.min(Math.max(val || 0, 0), 100); },
    getTagText(type) {
      const map = { 'folder':'鐩綍', 'text':'鏂囨。', 'img':'鍥剧墖', 'video':'瑙嗛', 'arm':'搴旂敤', 'file':'鏂囦欢' };
      return map[type] || '鏂囦欢';
    },
    getActionText(file) {
      return file && (file.type === 'folder' || file.is_dir) ? '杩涘叆鐩綍' : '鎵撳紑鏂囦欢';
    }
  }
}
</script>

<style scoped lang="less">
/* ================= 鍏ㄥ眬 & 甯冨眬 ================= */
.app {
  width: 100%; 
  height: 100%;
  background-color: #0B0B0E;
  flex-direction: row; 
  overflow: hidden;
}

/* ================= 渚ц竟鏍?================= */
.sidebar {
  width: 80px;
  background-color: #121216;
  border-right-width: 1px; 
  border-right-color: rgba(255,255,255,0.03);
  padding-top: 16px;
}
.tab-item { 
  height: 48px; 
  justify-content: center; 
  align-items: center; 
  margin-bottom: 8px; 
  position: relative; 
}
.tab-text { color: #8E8E93; font-size: 13px; font-weight: bold; }
.text-active { color: #FFFFFF; }
.tab-indicator { 
  position: absolute; 
  left: 0; 
  top: 12px; 
  bottom: 12px; 
  width: 3px; 
  background-color: #1ECE9B; 
  border-radius: 1.5px; 
}

/* ================= 涓诲唴瀹瑰尯 ================= */
.main-content { flex: 1; height: 100%; background-color: #0B0B0E; overflow: hidden; }

/* --- TAB 1: 棣栭〉 --- */
.panel-home { 
  flex-direction: row; 
  padding: 16px; 
  /* 淇1锛氫娇鐢?stretch 璁╁崱鐗囪嚜鍔ㄦ拺婊″睆骞曢珮搴︼紝涓嶅啀缂╁湪涓棿 */
  align-items: stretch; 
  height: 100%; 
}
.home-card { 
  flex: 1; 
  /* 淇1锛氬幓鎺夊浐瀹氱殑 height: 160px锛岃 flex 鑷姩鎷変几楂樺害 */
  background-color: #15151A; 
  border-radius: 12px; 
  padding: 16px; 
  margin-right: 16px; 
  border-width: 1px; 
  border-color: rgba(255,255,255,0.05); 
  justify-content: space-between; 
}
.card-title { color: #8E8E93; font-size: 12px; font-weight: bold; margin-bottom: 12px; }
.chart-box { flex-direction: row; align-items: flex-end; margin-bottom: 8px; }
.chart-num { color: #FFFFFF; font-size: 28px; font-weight: bold; }
.chart-unit { color: #8E8E93; font-size: 11px; margin-left: 6px; }
.bar-bg { height: 6px; background-color: #2C2C30; border-radius: 3px; width: 100%; margin-bottom: 12px; }
.bar-fill { height: 6px; border-radius: 3px; }
.card-footer { color: #636366; font-size: 11px; }

.kv-box { flex: 1; justify-content: center; }
.kv-row { 
  flex-direction: row; 
  justify-content: space-between; 
  margin-bottom: 8px; 
  border-bottom-width: 1px; 
  border-bottom-color: rgba(255,255,255,0.03); 
  padding-bottom: 4px; 
}
.k { color: #8E8E93; font-size: 11px; }
.v { color: #EBEBF5; font-size: 11px; font-weight: bold; }

/* --- TAB 2: 鏈湴鏂囦欢 --- */
.panel-files {
  flex-direction: row;
  height: 100%;
  overflow: hidden;
}
.dirbar {
  width: 64px;
  background-color: #111115;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.03);
  padding-top: 12px;
  padding-bottom: 12px;
}
.dirbar-top { align-items: center; }
.dirbar-btn {
  width: 44px;
  height: 34px;
  background-color: #1C1C22;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  margin-bottom: 8px;
}
.dirbar-btn:active { background-color: #2C2C30; }
.dirbar-btn-txt { color: #EBEBF5; font-size: 12px; font-weight: bold; }
.dirbar-list { flex: 1; }
.dirbar-item {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  justify-content: center;
  align-items: center;
  margin-left: 10px;
  margin-bottom: 8px;
  background-color: #1C1C22;
  border-width: 1px;
  border-color: transparent;
}
.dirbar-item:active { background-color: #2C2C30; }
.dirbar-item-active { border-color: rgba(30,206,155,0.5); background-color: rgba(30,206,155,0.08); }
.dirbar-item-txt { color: #8E8E93; font-size: 10px; font-weight: bold; lines: 1; text-overflow: ellipsis; }
.dirbar-item-txt-active { color: #1ECE9B; }

.file-list-area { 
  flex: 1; 
  border-right-width: 1px; 
  border-right-color: rgba(255,255,255,0.03); 
  padding: 12px; 
}
.list-header { flex-direction: row; align-items: center; margin-bottom: 12px; }
.path-box { 
  flex: 1; 
  background-color: #1C1C22; 
  padding: 6px 10px; 
  border-radius: 6px; 
  margin-right: 10px; 
}
.path-txt { color: #EBEBF5; font-size: 11px; lines: 1; text-overflow: ellipsis; font-family: monospace; }

/* 灏忓鑸寜閽?*/
.nav-mini-btns { flex-direction: row; }
.mini-btn { 
  background-color: #1C1C22; 
  padding: 6px 12px; 
  border-radius: 6px; 
  margin-left: 6px; 
  justify-content: center; 
}
.mini-btn:active { background-color: #2C2C30; }
.mini-btn-txt { color: #8E8E93; font-size: 11px; font-weight: bold; }
.highlight-btn { background-color: rgba(30,206,155,0.1); }
.highlight-txt { color: #1ECE9B; }

/* 鍒楄〃椤?*/
.file-item { 
  flex-direction: row; 
  align-items: center; 
  padding: 8px 10px; 
  border-radius: 8px; 
  margin-bottom: 2px; 
  /* 淇2锛氶粯璁ゅ姞涓婇€忔槑杈规锛岄槻姝㈤€変腑鏃堕珮搴﹀彂鐢熻烦鍔?*/
  border-width: 1px;
  border-color: transparent;
}
.file-item:active { background-color: #1C1C22; }
.file-selected { 
  background-color: #15151A; 
  /* 淇2锛氬彧鏀瑰彉棰滆壊锛屼笉鏀瑰彉瀹藉害 */
  border-color: rgba(30,206,155,0.3); 
}

/* 鏂囦欢鍥炬爣楂樺姣斿害 */
.type-tag { width: 36px; padding: 3px 0; border-radius: 4px; margin-right: 10px; align-items: center; }
.tag-txt { font-size: 10px; font-weight: bold; color: #FFFFFF; }

.tag-folder { background-color: #FF9F0A; } 
.tag-text { background-color: #0A84FF; }   
.tag-img { background-color: #32ADE6; }    
.tag-video { background-color: #FF375F; }  
.tag-file { background-color: #8E8E93; }   

.file-name { color: #EBEBF5; font-size: 12px; flex: 1; lines: 1; text-overflow: ellipsis; }
.text-selected { color: #1ECE9B; font-weight: bold; }
.file-size { color: #8E8E93; font-size: 10px; width: 60px; text-align: right; font-family: monospace; }

/* 鍙充晶鎿嶄綔鍖?(绱у噾鍨? */
.file-action-shell {
  width: 228px;
  height: 100%;
  background-color: #121216;
  overflow: hidden;
  flex-direction: column;
}
.file-action-area {
  flex: 1;
}
.file-action-inner {
  padding: 16px;
  padding-bottom: 12px;
}
.action-content { padding-bottom: 8px; }
.sel-info { 
  color: #1ECE9B; 
  font-size: 12px; 
  margin-bottom: 12px; 
  font-weight: bold; 
  lines: 2; 
  text-overflow: ellipsis; 
}
.clip-info {
  color: #8E8E93;
  font-size: 10px;
  margin-bottom: 10px;
  lines: 1;
  text-overflow: ellipsis;
  font-family: monospace;
}

.btn-grid { flex-direction: row; justify-content: space-between; }
.square-btn { 
  flex: 1; 
  height: 36px; 
  background-color: #1C1C22; 
  border-radius: 8px; 
  border-width: 1px;
  border-color: rgba(255,255,255,0.06);
  justify-content: center; 
  align-items: center; 
  margin: 0 4px; 
}
.square-btn:active { background-color: #2C2C30; }
.sq-text { color: #EBEBF5; font-size: 11px; font-weight: bold; }
.red-btn { background-color: rgba(255,69,58,0.1); }
.red-text { color: #FF453A; }
.btn-disabled { opacity: 0.35; }
.text-disabled { color: #636366; }

/* 鎿嶄綔鎸夐挳楂樺姣斿害 */
.big-btn { height: 40px; border-radius: 8px; justify-content: center; align-items: center; }
.big-btn-text { color: #000000; font-size: 12px; font-weight: bold; }
.primary { background-color: #1ECE9B; } 
.secondary { background-color: #EBEBF5; } 

.image-preview {
  width: 228px;
  height: 228px;
  margin-top: 12px;
  border-radius: 8px;
  background-color: #1C1C22;
}

.empty-tip { flex: 1; align-items: center; justify-content: center; }
.tip-text { color: #636366; font-size: 11px; }

.global-actions { 
  flex-direction: row; 
  justify-content: space-between; 
  margin: 0 16px 16px 16px;
  border-top-width: 1px; 
  border-top-color: rgba(255,255,255,0.03); 
  padding-top: 12px; 
  background-color: #121216;
}

.confirm-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.55);
  align-items: center;
  justify-content: center;
}
.confirm-box {
  width: 340px;
  background-color: #1C1C22;
  border-radius: 12px;
  padding: 16px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}
.confirm-title {
  color: #FFFFFF;
  font-size: 15px;
  font-weight: bold;
}
.confirm-msg {
  color: #EBEBF5;
  font-size: 12px;
  margin-top: 10px;
  lines: 2;
  text-overflow: ellipsis;
}
.confirm-actions {
  flex-direction: row;
  justify-content: space-between;
  margin-top: 14px;
}
.confirm-btn {
  flex: 1;
  height: 36px;
  border-radius: 8px;
  background-color: #2C2C30;
  align-items: center;
  justify-content: center;
  margin: 0 4px;
}
.confirm-btn-text {
  color: #EBEBF5;
  font-size: 12px;
  font-weight: bold;
}
.confirm-btn-danger {
  background-color: rgba(255,69,58,0.2);
}
.confirm-btn-danger-text {
  color: #FF453A;
}

/* --- TAB 3: 浜戠鏂囦欢 --- */
.panel-cloud { height: 100%; background-color: #0B0B0E; }
.cloud-toolbar { 
  flex-direction: row; 
  padding: 12px 16px; 
  background-color: #121216; 
  align-items: center; 
  border-bottom-width: 1px; 
  border-bottom-color: rgba(255,255,255,0.03); 
}
.cloud-path-box { margin-right: 12px; background-color: #1C1C22; }

.cloud-header { 
  flex-direction: row; 
  background-color: #15151A; 
  padding: 8px 16px; 
  border-bottom-width: 1px; 
  border-bottom-color: rgba(255,255,255,0.03); 
}
.th { color: #8E8E93; font-size: 10px; font-weight: bold; }
.th-name { flex: 1; }
.th-size { width: 80px; text-align: right; padding-right: 16px; }
.th-date { width: 120px; }
.th-act { width: 140px; text-align: center; }

.cloud-row { 
  flex-direction: row; 
  align-items: center; 
  padding: 10px 16px; 
  border-bottom-width: 1px; 
  border-bottom-color: rgba(255,255,255,0.02); 
}
.cloud-row:active { background-color: #15151A; }
.td-name-wrap { flex: 1; flex-direction: row; align-items: center; }
.td { color: #EBEBF5; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.td-name { flex: 1; color: #FFFFFF; lines: 1; text-overflow: ellipsis; }
.td-size { width: 80px; text-align: right; padding-right: 16px; font-family: monospace; color: #8E8E93; font-size: 11px; }
.td-date { width: 120px; font-size: 10px; color: #636366; }

.td-act-group { width: 140px; flex-direction: row; justify-content: center; }
.file-actions { flex-direction: row; }
.act-btn { 
  height: 26px; 
  padding: 0 12px; 
  border-radius: 13px; 
  justify-content: center; 
  align-items: center; 
  margin-left: 6px; 
}
.act-text { color: #FFFFFF; font-size: 10px; font-weight: bold; }

.btn-open { background-color: #1C1C22; border-width: 1px; border-color: rgba(255,255,255,0.1); }
.btn-dl { background-color: #0A84FF; }
.btn-play { background-color: #BF5AF2; }
.btn-green { background-color: #1ECE9B; } .act-text-green { color: #000000; }
.btn-gray { background-color: #2C2C30; }
.downloaded-group { flex-direction: row; }
</style>
