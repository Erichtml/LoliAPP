<template>
  <div class="app">
    
    <!-- ================= 侧边栏 ================= -->
    <div v-if="!pickerMode" class="sidebar">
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

    <!-- ================= 主内容区 ================= -->
    <div class="main-content">
      
      <!-- === TAB 1: 首页 === -->
      <div v-show="currentTab === 'home'" class="panel-home">
        <!-- 存储卡片 -->
        <div class="home-card">
          <text class="card-title">存储空间</text>
          <div class="chart-box">
            <text class="chart-num">{{ parseNum(storage.used) }}</text>
            <text class="chart-unit">{{ parseUnit(storage.used) }} 已用</text>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" :style="{ width: (safePercent(storage.percent) * 2) + 'px', backgroundColor: '#1ECE9B' }"></div>
          </div>
          <text class="card-footer">总量: {{ storage.total }} ({{ storage.percent }}%)</text>
        </div>

        <!-- 内存卡片 -->
        <div class="home-card">
          <text class="card-title">运行内存</text>
          <div class="chart-box">
            <text class="chart-num" style="color:#FF9F0A">{{ parseNum(ram.used) }}</text>
            <text class="chart-unit">{{ parseUnit(ram.used) }} 已用</text>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" :style="{ width: (safePercent(ram.percent) * 2) + 'px', backgroundColor: '#FF9F0A' }"></div>
          </div>
          <text class="card-footer">总量: {{ ram.total }} ({{ ram.percent }}%)</text>
        </div>

        <!-- 系统卡片 -->
        <div class="home-card" style="margin-right: 0;">
          <text class="card-title">系统状态</text>
          <div class="kv-box">
            <div class="kv-row">
              <text class="k">系统权限:</text>
              <text class="v" :style="{color: sys.isRW ? '#FF453A' : '#1ECE9B'}">{{ sys.isRW ? '读写 (RW)' : '只读 (RO)' }}</text>
            </div>
            <div class="kv-row">
              <text class="k">文件系统:</text>
              <text class="v">{{ sys.fsType }}</text>
            </div>
            <div class="kv-row">
              <text class="k">API状态:</text>
              <text class="v" style="color:#1ECE9B">{{ apiStatus }}</text>
            </div>
          </div>
        </div>
      </div>

      <!-- === TAB 2: 本地文件 === -->
      <div v-show="currentTab === 'files'" :class="['panel-files', pickerMode ? 'panel-files-picker' : '']">
        
        <!-- 左侧列表区 -->
        <div class="file-list-area">
          <!-- 顶部路径与导航 -->
          <div class="list-header">
            <div class="path-box">
              <text class="path-txt">{{ currentPath }}</text>
            </div>
            <div class="nav-mini-btns">
              <template v-if="pickerMode">
                <div v-if="pickerType === 'dir'" class="mini-btn confirm-btn" @click="confirmCurrentDir"><text class="mini-btn-txt confirm-txt">选择此目录</text></div>
                <div v-if="pickerType === 'file'" class="mini-btn confirm-btn" @click="confirmSelectedFile"><text class="mini-btn-txt confirm-txt">选择此文件</text></div>
                <div class="mini-btn cancel-btn" @click="closePicker"><text class="mini-btn-txt cancel-txt">取消</text></div>
                <div class="mini-btn" @click="navRoot"><text class="mini-btn-txt">根目录</text></div>
                <div class="mini-btn" @click="navUp"><text class="mini-btn-txt">上一级</text></div>
              </template>
              <template v-else>
                <div class="mini-btn" @click="navRoot"><text class="mini-btn-txt">根目录</text></div>
                <div class="mini-btn" @click="navUp"><text class="mini-btn-txt">上一级</text></div>
                <div class="mini-btn term-btn" @click="openTermHere"><text class="mini-btn-txt term-txt">▶TERM</text></div>
              </template>
            </div>
          </div>

          <div v-if="pickerMode" class="picker-tip">
            <text class="picker-tip-txt">{{ pickerType === 'file' ? (pickerTitle + ': 点击文件夹进入，选择文件后确认') : (pickerTitle + ': 点击文件夹进入，确认当前路径即可') }}</text>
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

        <!-- 右侧操作区 (针对矮屏重构) -->
        <div class="file-action-area">
          <scroller class="action-scroll">
            <!-- 普通模式：选中文件 -->
            <div v-if="selectedFile && !pickerMode" class="action-content">
              <text class="sel-info">已选: {{ selectedFile.name }}</text>

              <div class="big-btn primary" @click="handleOpenFile(selectedFile)">
                <text class="big-btn-text">▶ {{ getActionText(selectedFile.type) }}</text>
              </div>

              <div v-if="isAudioFile(selectedFile.name)" class="reader-action-row">
                <div class="reader-action-btn" style="background-color: rgba(191,90,242,0.15);" @click="openAudioPlayer((currentPath === '/' ? '' : currentPath) + '/' + selectedFile.name)">
                  <text class="reader-action-text" style="color: #BF5AF2;">用播放器播放</text>
                </div>
              </div>

              <div v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && !isAudioFile(selectedFile.name)" class="reader-action-row">
                <div class="reader-action-btn" @click="openWithReader(selectedFile)">
                  <text class="reader-action-text">用小说阅读器打开</text>
                </div>
              </div>

              <scroller class="btn-grid-scroll" scroll-direction="horizontal" show-scrollbar="false">
                <div class="btn-grid">
                  <div class="square-btn op-btn" @click="actionRename"><text class="sq-text">重命名</text></div>
                  <div class="square-btn op-btn red-btn" @click="actionDelete"><text class="sq-text red-text">删除</text></div>
                </div>
              </scroller>
            </div>

            <!-- 普通模式：未选中 -->
            <div v-else-if="!pickerMode" class="action-content">
              <div class="global-actions">
                <div class="square-btn" @click="actionNewFile"><text class="sq-text">+ 文件</text></div>
                <div class="square-btn" @click="actionNewDir"><text class="sq-text">+ 文件夹</text></div>
              </div>
            </div>

            <!-- 选择器模式 -->
            <div v-if="pickerMode" class="action-content">
              <div v-if="selectedFile && (selectedFile.type === 'folder' || selectedFile.is_dir)" class="action-content">
                <text class="sel-info">已选: {{ selectedFile.name }}</text>
                <div class="big-btn primary" @click="enterDir(selectedFile.name)">
                  <text class="big-btn-text">打开</text>
                </div>
              </div>
              <div class="global-actions">
                <div class="square-btn" @click="actionNewFile"><text class="sq-text">+ 文件</text></div>
                <div class="square-btn" @click="actionNewDir"><text class="sq-text">+ 文件夹</text></div>
              </div>
            </div>
          </scroller>
        </div>
      </div>

      <!-- === TAB 3: 云端文件 === -->
      <div v-show="currentTab === 'cloud'" class="panel-cloud">
        <!-- 顶部工具栏 -->
        <div class="cloud-toolbar">
           <div class="path-box cloud-path-box">
             <text class="path-txt">云端: /{{ cloudPath }}</text>
           </div>
           <div class="nav-mini-btns">
             <div class="mini-btn" @click="navCloudRoot"><text class="mini-btn-txt">根目录</text></div>
             <div class="mini-btn" @click="navCloudUp"><text class="mini-btn-txt">上一级</text></div>
             <div class="mini-btn highlight-btn" @click="refreshCloud"><text class="mini-btn-txt highlight-txt">刷新</text></div>
           </div>
        </div>

        <!-- 云端列表表头 -->
        <div class="cloud-header">
          <text class="th th-name">名称</text>
          <text class="th th-size">大小</text>
          <text class="th th-date">修改时间</text>
          <text class="th th-act">操作</text>
        </div>
        
        <scroller class="file-scroller">
          <div v-for="(item, idx) in cloudList" :key="idx" class="cloud-row">
            
            <div class="td td-name-wrap" @click="onCloudItemClick(item)">
              <div :class="['type-tag', item.is_dir ? 'tag-folder' : 'tag-file']">
                <text class="tag-txt">{{ item.is_dir ? '目录' : '文件' }}</text>
              </div>
              <text class="td-name">{{ item.name }}</text>
            </div>
            
            <text class="td td-size">{{ item.size_readable || '-' }}</text>
            <text class="td td-date">{{ formatTime(item.modified) }}</text>
            
            <!-- 操作按钮组 -->
            <div class="td-act-group">
              <div v-if="item.is_dir" class="act-btn btn-open" @click="enterCloudDir(item.name)">
                <text class="act-text">进入</text>
              </div>

              <div v-else class="file-actions">
                <div v-if="isVideoFile(item.name)" class="act-btn btn-play" @click="playCloudVideo(item)">
                  <text class="act-text">播放</text>
                </div>
                <div v-if="isAudioFile(item.name)" class="act-btn btn-play" @click="playCloudAudio(item)">
                  <text class="act-text">播放</text>
                </div>

                <div v-if="!isDownloaded(item)" class="act-btn btn-dl" @click="downloadFile(item)">
                  <text class="act-text">{{ item._downloading ? '下载中...' : '下载' }}</text>
                </div>

                <div v-else class="downloaded-group">
                  <div class="act-btn btn-green" @click="openLocalDownload(item)">
                    <text class="act-text">打开</text>
                  </div>
                  <div class="act-btn btn-gray" @click="downloadFile(item)">
                    <text class="act-text">重下</text>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div style="height: 60px;"></div>
        </scroller>
      </div>

    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data() {
    return {
      currentTab: 'home',
      currentPath: '/userdisk/data',
      selectedFile: null,
      pickerMode: false,
      pickerType: 'dir',
      pickerEvent: 'folder_picker',
      pickerTitle: '选择目录',
      pickerInitialPath: '',
      
      filesBridge: null, Fetch: null, modal: null, Dbase: null,

      storage: { total: '0 GB', used: '0 GB', percent: 0 },
      ram: { total: '0 MB', used: '0 MB', percent: 0 },
      sys: { isRW: false, fsType: '未知', uptime: '00:00:00' },
      fileList: [],
      
      apiBase: DEFAULT_API_BASE,
      cloudPath: '', 
      cloudList: [],
      downloadRegistry: {}, 
      isFetchingCloud: false,
    }
  },
  computed: {
    apiStatus() { return this.Fetch ? '正常' : '未连接'; }
  },
  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    this.initPageMode();
    setTimeout(() => { this.initBridge(); }, 500);
  },
  methods: {
    getPageOptions() {
      try {
        if (this.$page && this.$page.options) return this.$page.options;
        if (this.$page && this.$page.loadOptions) return this.$page.loadOptions;
      } catch (e) {}
      return {};
    },

    initPageMode() {
      const opt = this.getPageOptions() || {};
      const mode = String(opt.mode || opt.pickerMode || '').toLowerCase();
      if (mode === 'pick_dir' || mode === 'folder_picker') {
        this.pickerMode = true;
        this.pickerType = 'dir';
        this.currentTab = 'files';
        if (opt.event) this.pickerEvent = String(opt.event);
        if (opt.title) this.pickerTitle = String(opt.title);
        if (opt.initialPath) {
          this.pickerInitialPath = String(opt.initialPath);
          this.currentPath = this.pickerInitialPath;
        }
      } else if (mode === 'pick_file' || mode === 'file_picker') {
        this.pickerMode = true;
        this.pickerType = 'file';
        this.currentTab = 'files';
        if (opt.event) this.pickerEvent = String(opt.event);
        if (opt.title) this.pickerTitle = String(opt.title);
        if (opt.initialPath) {
          this.pickerInitialPath = String(opt.initialPath);
          this.currentPath = this.pickerInitialPath;
        }
      }
    },

    toast(msg) {
      if (this.modal && this.modal.toast) { this.modal.toast({ message: msg, duration: 2 }); } 
      else { console.log('[TOAST] ' + msg); }
    },

    openKeyboard(initialValue, callback) {
      $falcon.navTo('tools_keyboard', { data: String(initialValue || '') });
      const handler = (e) => {
        $falcon.off('tools_keyboard', handler);
        let input = e.data;
        if (input && typeof input === 'object') input = input.value || input.text || input.data || '';
        if (input && String(input).trim()) callback(String(input).trim());
      };
      $falcon.on('tools_keyboard', handler);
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
            if (this.Fetch.__update) setInterval(() => { this.Fetch.__update(); }, 16);
          }

          if (Bridge.Datas) { this.Dbase = Bridge.Datas; }
          else if (Bridge.Dbase) { this.Dbase = Bridge.Dbase; }
          this.apiBase = loadApiBase(this.Dbase);

          if (this.filesBridge) {
            if (this.pickerMode) {
              if (this.pickerInitialPath) this.currentPath = this.pickerInitialPath;
            } else {
              this.loadLastPath();
            }
            
            this.refreshHome();
            this.refreshFiles();
            this.ensureDownloadDir();
            setInterval(() => { if(this.currentTab === 'home') this.refreshHome(); }, 5000);
          }
        }
      } catch (e) {
        this.toast("初始化失败: " + e.message);
      }
    },

    async fetchCloudFiles() {
      if (!this.Fetch) { this.toast("网络模块未就绪"); return; }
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
          this.toast(`云端错误: ${res.status}`);
          this.cloudList = [];
        }
      } catch (e) { this.toast("网络异常"); } 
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
      this.toast(`开始下载 ${item.name}...`);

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
            this.toast("下载完成");
            this.$set(this.downloadRegistry, item.path, localPath);
          } else { this.toast("保存失败"); }
        } else { this.toast(`下载失败 HTTP ${res.status}`); }
      } catch (e) { this.toast("下载异常"); } 
      finally { item._downloading = false; }
    },

    isDownloaded(item) { return !!this.downloadRegistry[item.path]; },
    openLocalDownload(item) {
      const localPath = this.downloadRegistry[item.path];
      if (localPath) {
        if (this.isAudioFile(item.name)) this.openAudioPlayer(localPath);
        else if (this.isVideoFile(item.name)) this.openVideoPlayer(localPath);
        else if (this.filesBridge && this.filesBridge.openFile) this.filesBridge.openFile(localPath);
      }
    },

    formatTime(ts) {
      if (!ts) return '-';
      const d = new Date(ts * 1000);
      return `${d.getMonth()+1}-${d.getDate()} ${d.getHours()}:${d.getMinutes().toString().padStart(2,'0')}`;
    },

    // 历史路径记录
    loadLastPath() {
      if (!this.Dbase) return;
      try {
        const lastPath = this.Dbase.read('files_last_path');
        if (lastPath && typeof lastPath === 'string') this.currentPath = lastPath;
      } catch(e) {}
    },
    saveLastPath() {
      if (!this.Dbase || this.pickerMode) return;
      try { this.Dbase.write('files_last_path', this.currentPath); } catch(e) {}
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
        this.saveLastPath(); // 每次刷新目录时保存
      } catch(e) {}
    },

    openTermHere() {
      try { $falcon.navTo('tools_terminal', { initPath: this.currentPath }); } catch(e) {}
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
        this.toast((r && r.msg) || (r && r.message) || '操作失败 (权限不足)');
      }
      this.refreshFiles();
    },

    actionNewFile() { this.openKeyboard('新文件.txt', (name) => { this.doAction('touch', this.currentPath + '/' + name); }); },
    actionNewDir() { this.openKeyboard('新建文件夹', (name) => { this.doAction('mkdir', this.currentPath + '/' + name); }); },
    actionDelete() {
      if (!this.selectedFile) return;
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({ message: `确定永久删除 ${this.selectedFile.name} 吗？`, okTitle: '删除', cancelTitle: '取消' }, (res) => {
          if (res === 'OK' || res === 'ok' || res === true) this.doAction('rm', this.currentPath + '/' + this.selectedFile.name);
        });
      } else { this.doAction('rm', this.currentPath + '/' + this.selectedFile.name); }
    },
    actionRename() {
      if (!this.selectedFile) return;
      const oldName = this.selectedFile.name;
      this.openKeyboard(oldName, (newName) => {
        if (newName === oldName) return;
        this.doAction('rename', this.currentPath + '/' + oldName, { to: this.currentPath + '/' + newName });
      });
    },

    openWithReader(file) {
      if (!file) return;
      const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
      $falcon.navTo('tools_reader', { path: fullPath });
    },

    handleOpenFile(file) {
      if (file.type === 'folder' || file.is_dir) {
        this.enterDir(file.name);
      } else {
        const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
        if (this.isAudioFile(file.name)) this.openAudioPlayer(fullPath);
        else if (this.isVideoFile(file.name)) this.openVideoPlayer(fullPath);
        else if (file.name.toLowerCase().endsWith('.txt')) $falcon.navTo('tools_reader', { path: fullPath });
        else if (this.filesBridge && this.filesBridge.openFile) {
          this.toast("正在打开: " + file.name);
          this.filesBridge.openFile(fullPath);
        }
      }
    },

    switchTab(tab) {
      if (this.pickerMode) {
        this.currentTab = 'files';
        return;
      }
      this.currentTab = tab;
      if (tab === 'home') this.refreshHome();
      if (tab === 'cloud' && this.cloudList.length === 0) this.refreshCloud();
    },
    
    onFileClick(file) {
      if (this.pickerMode && file && (file.type === 'folder' || file.is_dir)) {
        this.enterDir(file.name);
        return;
      }
      this.selectedFile = file;
      if (this.pickerMode && this.pickerType === 'file' && file && file.type !== 'folder' && !file.is_dir) {
        this.confirmSelectedFile();
      }
    },
    enterDir(name) {
      this.currentPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + name;
      this.refreshFiles();
    },

    isVideoFile(name) {
      const exts = ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v'];
      return exts.some(ext => (name || '').toLowerCase().endsWith(ext));
    },
    isAudioFile(name) {
      const exts = ['.mp3', '.flac', '.wav', '.ogg', '.aac', '.m4a', '.wma', '.ape', '.opus', '.mpc'];
      return exts.some(ext => (name || '').toLowerCase().endsWith(ext));
    },
    normalizePath(path) {
      const raw = String(path || '').trim();
      if (!raw) return '';
      const normalized = raw.replace(/\\/g, '/').replace(/\/+/g, '/');
      if (normalized === '/') return '/';
      return normalized.length > 1 ? normalized.replace(/\/$/, '') : normalized;
    },
    getDirname(path) {
      const normalized = this.normalizePath(path);
      if (!normalized || normalized === '/') return '/';
      const idx = normalized.lastIndexOf('/');
      if (idx <= 0) return '/';
      return normalized.substring(0, idx) || '/';
    },
    getBasename(path) {
      const normalized = this.normalizePath(path);
      if (!normalized) return '';
      const idx = normalized.lastIndexOf('/');
      return idx >= 0 ? normalized.substring(idx + 1) : normalized;
    },
    finishAfterPlayback() {
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          setTimeout(() => { this.$page.finish(); }, 60);
        }
      } catch (e) {}
    },
    openVideoPlayer(videoPath) { $falcon.navTo('tools_video', { path: videoPath }); },
    openAudioPlayer(audioPath) {
      const normalizedAudioPath = this.normalizePath(audioPath);
      const targetDir = this.getDirname(normalizedAudioPath);
      const currentDir = this.normalizePath(this.currentPath);
      let sourceList = Array.isArray(this.fileList) ? this.fileList : [];

      if (this.filesBridge && this.filesBridge.listFiles && targetDir && targetDir !== currentDir) {
        try {
          const dirList = this.filesBridge.listFiles(targetDir);
          if (Array.isArray(dirList) && dirList.length) sourceList = dirList;
        } catch (e) {}
      }

      // 构建目标目录所有音频文件为歌单
      var playlist = [];
      var targetIdx = 0;
      var foundTarget = false;
      for (var i = 0; i < sourceList.length; i++) {
        var f = sourceList[i];
        if (f.type === 'folder' || f.is_dir) continue;
        if (!this.isAudioFile(f.name)) continue;
        var fpath = this.normalizePath((targetDir === '/' ? '' : targetDir) + '/' + f.name);
        var dotIdx = f.name.lastIndexOf('.');
        var title = dotIdx > 0 ? f.name.substring(0, dotIdx) : f.name;
        if (fpath === normalizedAudioPath) {
          targetIdx = playlist.length;
          foundTarget = true;
        }
        playlist.push({ song_mid: fpath, title: title, singer_text: '', cover: '', duration: 0, play_url: fpath });
      }

      if (!foundTarget && normalizedAudioPath) {
        var targetName = this.getBasename(normalizedAudioPath);
        var targetDotIdx = targetName.lastIndexOf('.');
        var targetTitle = targetDotIdx > 0 ? targetName.substring(0, targetDotIdx) : targetName;
        targetIdx = 0;
        playlist.unshift({
          song_mid: normalizedAudioPath,
          title: targetTitle,
          singer_text: '',
          cover: '',
          duration: 0,
          play_url: normalizedAudioPath
        });
      }

      if (!playlist.length) {
        this.toast('未找到可播放的音频文件');
        return;
      }

      // 发送给桌面 musicMixin
      if (typeof $falcon !== 'undefined' && $falcon.trigger) {
        $falcon.trigger('music_command', {
          action: 'play_list',
          list: playlist,
          startIdx: targetIdx
        });
        this.finishAfterPlayback();
      }
    },
    playCloudVideo(item) {
      const videoUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      $falcon.navTo('tools_video', { path: videoUrl });
    },
    playCloudAudio(item) {
      const audioUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      var name = item.name || '';
      var dotIdx = name.lastIndexOf('.');
      var title = dotIdx > 0 ? name.substring(0, dotIdx) : name;
      if (typeof $falcon !== 'undefined' && $falcon.trigger) {
        $falcon.trigger('music_command', {
          action: 'play_list',
          list: [
            { song_mid: audioUrl, title: title, singer_text: '', cover: '', duration: 0, play_url: audioUrl }
          ],
          startIdx: 0
        });
        this.finishAfterPlayback();
      }
    },
    confirmCurrentDir() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.trigger === 'function') {
          $falcon.trigger(this.pickerEvent, {
            path: this.currentPath,
            type: 'folder'
          });
        }
      } catch (e) {}
      this.closePicker();
    },
    confirmSelectedFile() {
      if (!this.selectedFile || this.selectedFile.type === 'folder' || this.selectedFile.is_dir) return;
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.trigger === 'function') {
          $falcon.trigger(this.pickerEvent, {
            path: this.currentPath + '/' + this.selectedFile.name,
            name: this.selectedFile.name,
            type: 'file'
          });
        }
      } catch (e) {}
      this.closePicker();
    },
    closePicker() {
      try {
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
      } catch (e) {}
    },

    parseNum(str) { return (str || "0").split(' ')[0] || "0"; },
    parseUnit(str) { return (str || "").split(' ')[1] || ""; },
    safePercent(val) { return Math.min(Math.max(val || 0, 0), 100); },
    getTagText(type) {
      const map = { 'folder':'目录', 'text':'文档', 'img':'图片', 'video':'视频', 'audio':'音频', 'arm':'应用', 'file':'文件' };
      return map[type] || '文件';
    },
    getActionText(type) {
      if (type === 'folder') return '进入目录';
      if (type === 'audio') return '播放音频';
      return '打开文件';
    }
  }
}
</script>

<style scoped lang="less">
/* ================= 全局 & 布局 ================= */
.app {
  width: 100%; 
  height: 100%;
  background-color: #0B0B0E;
  flex-direction: row; 
  overflow: hidden;
}

/* ================= 侧边栏 ================= */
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

/* ================= 主内容区 ================= */
.main-content { flex: 1; background-color: #0B0B0E; }

/* --- TAB 1: 首页 --- */
.panel-home { 
  flex-direction: row; 
  padding: 16px; 
  /* 修复1：使用 stretch 让卡片自动撑满屏幕高度，不再缩在中间 */
  align-items: stretch; 
  height: 100%; 
}
.home-card { 
  flex: 1; 
  /* 修复1：去掉固定的 height: 160px，让 flex 自动拉伸高度 */
  background-color: #15151A; 
  border-radius: 12px; 
  padding: 16px; 
  margin-right: 16px; 
  border-width: 1px; 
  border-color: rgba(255,255,255,0.05); 
  justify-content: space-between; 
}
.card-title { color: #8E8E93; font-size: 12px; font-weight: bold; margin-bottom: 12px; }
.chart-box { flex-direction: row; align-items: baseline; margin-bottom: 8px; }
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

/* --- TAB 2: 本地文件 --- */
.panel-files { flex-direction: row; height: 100%; }
.panel-files-picker { width: 100%; }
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

/* 小导航按钮 */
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
.term-btn { background-color: rgba(56,189,248,0.12); }
.term-txt { color: #38bdf8; }
.confirm-btn { background-color: rgba(30,206,155,0.16); }
.confirm-txt { color: #1ECE9B; }
.cancel-btn { background-color: rgba(255,69,58,0.12); }
.cancel-txt { color: #FF453A; }
.picker-tip {
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background-color: rgba(10,132,255,0.08);
}
.picker-tip-txt {
  color: #9CCBFF;
  font-size: 11px;
}

/* 列表项 */
.file-item { 
  flex-direction: row; 
  align-items: center; 
  padding: 8px 10px; 
  border-radius: 8px; 
  margin-bottom: 2px; 
  /* 修复2：默认加上透明边框，防止选中时高度发生跳动 */
  border-width: 1px;
  border-color: transparent;
}
.file-item:active { background-color: #1C1C22; }
.file-selected { 
  background-color: #15151A; 
  /* 修复2：只改变颜色，不改变宽度 */
  border-color: rgba(30,206,155,0.3); 
}

/* 文件图标高对比度 */
.type-tag { width: 36px; padding: 3px 0; border-radius: 4px; margin-right: 10px; align-items: center; }
.tag-txt { font-size: 10px; font-weight: bold; color: #FFFFFF; }

.tag-folder { background-color: #FF9F0A; }
.tag-text { background-color: #0A84FF; }
.tag-img { background-color: #32ADE6; }
.tag-video { background-color: #FF375F; }
.tag-audio { background-color: #BF5AF2; }
.tag-file { background-color: #8E8E93; }   

.file-name { color: #EBEBF5; font-size: 12px; flex: 1; lines: 1; text-overflow: ellipsis; }
.text-selected { color: #1ECE9B; font-weight: bold; }
.file-size { color: #8E8E93; font-size: 10px; width: 60px; text-align: right; font-family: monospace; }

/* 右侧操作区 (紧凑型) */
.file-action-area {
  width: 260px;
  padding: 16px;
  background-color: #121216;
  flex-direction: column;
  overflow: hidden;
}
.action-scroll {
  flex: 1;
  height: 1px;
  min-height: 1px;
}
.action-content {
  padding-bottom: 16px;
}
.sel-info { 
  color: #1ECE9B; 
  font-size: 12px; 
  margin-bottom: 12px; 
  font-weight: bold; 
  lines: 2; 
  text-overflow: ellipsis; 
}

.reader-action-row {
  margin-top: 8px;
  margin-bottom: 4px;
}
.reader-action-btn {
  height: 32px;
  background-color: rgba(235, 235, 245, 0.12);
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  padding: 0 10px;
}
.reader-action-text {
  color: #EBEBF5;
  font-size: 11px;
  font-weight: bold;
}

.btn-grid { flex-direction: row; justify-content: space-between; }
.btn-grid-scroll {
  margin-top: 8px;
  width: 100%;
  height: 42px;
}
.btn-grid {
  flex-direction: row;
  min-width: 240px;
  padding-right: 4px;
}
.square-btn { 
  flex: 1; 
  height: 36px; 
  background-color: #1C1C22; 
  border-radius: 8px; 
  justify-content: center; 
  align-items: center; 
  margin: 0 4px; 
}
.op-btn {
  min-width: 112px;
}
.square-btn:active { background-color: #2C2C30; }
.sq-text { color: #EBEBF5; font-size: 11px; font-weight: bold; }
.red-btn { background-color: rgba(255,69,58,0.1); }
.red-text { color: #FF453A; }

/* 操作按钮高对比度 */
.big-btn { height: 40px; border-radius: 8px; justify-content: center; align-items: center; }
.big-btn-text { color: #000000; font-size: 12px; font-weight: bold; }
.primary { background-color: #1ECE9B; } 

.empty-tip { flex: 1; align-items: center; justify-content: center; }
.tip-text { color: #636366; font-size: 11px; }

.global-actions { 
  flex-direction: row; 
  justify-content: space-between; 
  margin-top: 12px; 
  border-top-width: 1px; 
  border-top-color: rgba(255,255,255,0.03); 
  padding-top: 12px; 
}

/* --- TAB 3: 云端文件 --- */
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
.btn-green { background-color: #1ECE9B; }
.btn-gray { background-color: #2C2C30; }
.downloaded-group { flex-direction: row; }
</style>
