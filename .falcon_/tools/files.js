import __$_require_bridge__ from 'bridge';

//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

var script = {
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

    // --- 初始化 ---
    initBridge() {
      try {
        let Bridge = null;
        try { Bridge = __$_require_bridge__; } catch(e){}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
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
            // 心跳检测 (可选)
            if (this.Fetch.__update) setInterval(() => { this.Fetch.__update(); }, 16);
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
        }
      } catch (e) {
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
             _downloading: false // 内部状态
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

    async downloadFile(item) {
      if (!this.Fetch || !this.filesBridge) return;
      if (item._downloading) return;

      item._downloading = true;
      this.toast(`Downloading ${item.name}...`);

      const dlUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      const localDir = '/userdisk/data/Downloads';
      const localPath = `${localDir}/${item.name}`;

      try {
        const res = await this.Fetch.fetch(dlUrl, { method: 'GET', timeout: 30 });
        if (res.ok) {
          let content = null;
          // 尝试获取二进制或文本
          if (res.arrayBuffer) content = res.arrayBuffer(); // 如果支持
          else if (res.text) content = res.text();
          else content = res.body;

          // 写入本地
          let saved = false;
          if (this.filesBridge.saveFile) {
             saved = this.filesBridge.saveFile(localPath, content);
          } else if (this.filesBridge.writeFile) {
             saved = this.filesBridge.writeFile(localPath, content);
          } else {
             // Fallback: 尝试用 fsAction 写 (虽然通常不推荐写大文件)
             // 假设有 write 命令接口
             const r = this.filesBridge.fsAction({ cmd: 'write', path: localPath, data: content });
             saved = (r && r.code === 0);
          }

          if (saved !== false) { // 宽松判断
            this.toast("Download OK!");
            // 注册到已下载列表
            this.$set(this.downloadRegistry, item.path, localPath);
          } else {
            this.toast("Save Failed");
          }
        } else {
          this.toast(`DL HTTP ${res.status}`);
        }
      } catch (e) {
        this.toast("DL Err: " + e.message);
      } finally {
        item._downloading = false;
      }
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
      $falcon.navTo('tools/video', { path: videoPath });
    },
    playCloudVideo(item) {
      // 构建云端视频流URL（根据你的API调整）
      const videoUrl = `${this.apiBase}/api/download?path=${encodeURIComponent(item.path)}`;
      $falcon.navTo('tools/video', { path: videoUrl });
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
};

var style_0 = { "_": {
  "app": {
    "width": "936px",
    "height": "280px",
    "backgroundColor": "#000000",
    "flexDirection": "row",
    "overflow": "hidden"
  },
  "sidebar": {
    "width": "90px",
    "backgroundColor": "#080808",
    "borderRightWidth": "1px",
    "borderRightColor": "#222222",
    "paddingTop": "20px"
  },
  "tab-item": {
    "height": "50px",
    "justifyContent": "center",
    "alignItems": "center",
    "marginBottom": "5px"
  },
  "tab-text": {
    "color": "#666666",
    "fontSize": "14px",
    "fontWeight": "bold"
  },
  "text-active": {
    "color": "#ffffff"
  },
  "tab-indicator": {
    "position": "absolute",
    "left": 0,
    "top": "12px",
    "bottom": "12px",
    "width": "4px",
    "backgroundColor": "#00e676",
    "borderRadius": "2px"
  },
  "main-content": {
    "width": "846px",
    "backgroundColor": "#000000"
  },
  "panel-home": {
    "flexDirection": "row",
    "paddingTop": "15px",
    "paddingRight": "15px",
    "paddingBottom": "15px",
    "paddingLeft": "15px",
    "height": "280px"
  },
  "home-card": {
    "width": "260px",
    "height": "250px",
    "backgroundColor": "#111111",
    "borderRadius": "8px",
    "paddingTop": "15px",
    "paddingRight": "15px",
    "paddingBottom": "15px",
    "paddingLeft": "15px",
    "marginRight": "18px",
    "borderWidth": "1px",
    "borderColor": "#222222"
  },
  "card-title": {
    "color": "#888888",
    "fontSize": "12px",
    "fontWeight": "bold",
    "paddingBottom": "8px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333",
    "marginBottom": "15px"
  },
  "chart-box": {
    "flexDirection": "row",
    "alignItems": "flex-start",
    "marginBottom": "10px"
  },
  "chart-num": {
    "color": "#ffffff",
    "fontSize": "32px",
    "fontWeight": "bold"
  },
  "chart-unit": {
    "color": "#660000",
    "fontSize": "12px",
    "marginLeft": "8px"
  },
  "bar-bg": {
    "height": "8px",
    "backgroundColor": "#222222",
    "borderRadius": "4px",
    "width": "100%",
    "marginBottom": "10px"
  },
  "bar-fill": {
    "height": "8px",
    "borderRadius": "4px"
  },
  "card-footer": {
    "color": "#555555",
    "fontSize": "12px"
  },
  "kv-row": {
    "flexDirection": "row",
    "justifyContent": "space-between",
    "marginBottom": "10px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#1a1a1a",
    "paddingBottom": "5px"
  },
  "k": {
    "color": "#666666",
    "fontSize": "12px"
  },
  "v": {
    "color": "#cccccc",
    "fontSize": "12px",
    "fontWeight": "bold"
  },
  "panel-files": {
    "flexDirection": "row",
    "height": "280px"
  },
  "file-list-area": {
    "width": "500px",
    "borderRightWidth": "1px",
    "borderRightColor": "#222222",
    "paddingTop": "5px",
    "paddingRight": "5px",
    "paddingBottom": "5px",
    "paddingLeft": "5px"
  },
  "list-header": {
    "flexDirection": "row",
    "paddingTop": "5px",
    "paddingRight": "10px",
    "paddingBottom": "5px",
    "paddingLeft": "10px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#222222",
    "marginBottom": "5px"
  },
  "header-text": {
    "color": "#444444",
    "fontSize": "10px",
    "fontWeight": "bold",
    "flex": 1
  },
  "file-item": {
    "flexDirection": "row",
    "alignItems": "center",
    "paddingTop": "6px",
    "paddingRight": "5px",
    "paddingBottom": "6px",
    "paddingLeft": "5px",
    "borderRadius": "4px"
  },
  "file-selected": {
    "backgroundColor": "#1a1a1a"
  },
  "type-tag": {
    "fontSize": "10px",
    "paddingTop": "2px",
    "paddingRight": 0,
    "paddingBottom": "2px",
    "paddingLeft": 0,
    "borderRadius": "3px",
    "marginRight": "8px",
    "width": "36px",
    "textAlign": "center",
    "fontWeight": "bold"
  },
  "tag-folder": {
    "backgroundColor": "#3e2723",
    "color": "#ffca28"
  },
  "tag-text": {
    "backgroundColor": "#424242",
    "color": "#bdbdbd"
  },
  "tag-img": {
    "backgroundColor": "#1a237e",
    "color": "#42a5f5"
  },
  "tag-video": {
    "backgroundColor": "#311b92",
    "color": "#ab47bc"
  },
  "tag-file": {
    "backgroundColor": "#263238",
    "color": "#90a4ae"
  },
  "file-name": {
    "color": "#aaaaaa",
    "fontSize": "13px",
    "flex": 1,
    "lines": 1,
    "textOverflow": "ellipsis"
  },
  "text-selected": {
    "color": "#ffffff"
  },
  "file-size": {
    "color": "#555555",
    "fontSize": "12px",
    "width": "60px",
    "textAlign": "right",
    "fontFamily": "monospace"
  },
  "file-action-area": {
    "width": "346px",
    "paddingTop": "12px",
    "paddingRight": "12px",
    "paddingBottom": "12px",
    "paddingLeft": "12px",
    "backgroundColor": "#0a0a0a"
  },
  "path-box": {
    "backgroundColor": "#151515",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px",
    "borderRadius": "4px",
    "marginBottom": "12px",
    "borderWidth": "1px",
    "borderColor": "#222222"
  },
  "path-txt": {
    "color": "#bbbbbb",
    "fontSize": "12px",
    "lines": 1,
    "textOverflow": "ellipsis"
  },
  "btn-grid": {
    "flexDirection": "row",
    "flexWrap": "wrap",
    "justifyContent": "space-between"
  },
  "square-btn": {
    "width": "75px",
    "height": "40px",
    "backgroundColor": "#1a1a1a",
    "borderWidth": "1px",
    "borderColor": "#333333",
    "borderRadius": "6px",
    "justifyContent": "center",
    "alignItems": "center",
    "marginBottom": "8px",
    "backgroundColor:active": "#333333"
  },
  "sq-text": {
    "color": "#cccccc",
    "fontSize": "12px",
    "fontWeight": "bold"
  },
  "red-border": {
    "borderColor": "#550000",
    "backgroundColor": "#220505"
  },
  "red-text": {
    "color": "#ff5252"
  },
  "divider": {
    "height": "1px",
    "backgroundColor": "#222222",
    "marginTop": "8px",
    "marginRight": 0,
    "marginBottom": "8px",
    "marginLeft": 0
  },
  "sel-info": {
    "color": "#00e676",
    "fontSize": "12px",
    "marginBottom": "8px",
    "textAlign": "center",
    "fontWeight": "bold"
  },
  "big-btn": {
    "height": "44px",
    "borderRadius": "6px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "primary": {
    "backgroundColor": "#00695c"
  },
  "big-btn-text": {
    "color": "#ffffff",
    "fontSize": "14px",
    "fontWeight": "bold"
  },
  "empty-tip": {
    "alignItems": "center",
    "marginTop": "40px"
  },
  "tip-text": {
    "color": "#333333",
    "fontSize": "12px",
    "fontStyle": "italic"
  },
  "panel-cloud": {
    "height": "280px",
    "backgroundColor": "#050505"
  },
  "cloud-toolbar": {
    "flexDirection": "row",
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px",
    "backgroundColor": "#111111",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#222222",
    "alignItems": "center"
  },
  "cloud-path-box": {
    "flex": 1,
    "marginBottom": 0,
    "marginRight": "10px"
  },
  "cloud-nav-btns": {
    "flexDirection": "row",
    "width": "230px",
    "justifyContent": "flex-end"
  },
  "small-btn": {
    "width": "70px",
    "height": "32px",
    "marginBottom": 0,
    "marginLeft": "5px"
  },
  "cloud-header": {
    "flexDirection": "row",
    "backgroundColor": "#1a1a1a",
    "paddingTop": "6px",
    "paddingRight": "10px",
    "paddingBottom": "6px",
    "paddingLeft": "10px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#222222"
  },
  "th": {
    "color": "#666666",
    "fontSize": "11px",
    "fontWeight": "bold"
  },
  "th-icon": {
    "width": "40px",
    "textAlign": "center"
  },
  "th-name": {
    "width": "320px"
  },
  "th-size": {
    "width": "100px",
    "textAlign": "right",
    "paddingRight": "10px"
  },
  "th-date": {
    "width": "150px"
  },
  "th-act": {
    "width": "200px",
    "textAlign": "center"
  },
  "cloud-row": {
    "flexDirection": "row",
    "alignItems": "center",
    "paddingTop": "8px",
    "paddingRight": "10px",
    "paddingBottom": "8px",
    "paddingLeft": "10px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#111111"
  },
  "td-icon-box": {
    "width": "40px",
    "alignItems": "center"
  },
  "td": {
    "color": "#bbbbbb",
    "fontSize": "13px",
    "lines": 1,
    "textOverflow": "ellipsis"
  },
  "td-name": {
    "width": "320px",
    "color": "#dddddd"
  },
  "td-size": {
    "width": "100px",
    "textAlign": "right",
    "paddingRight": "10px",
    "fontFamily": "monospace",
    "color": "#666666"
  },
  "td-date": {
    "width": "150px",
    "fontSize": "11px",
    "color": "#555555"
  },
  "td-act-group": {
    "width": "200px",
    "flexDirection": "row",
    "justifyContent": "center"
  },
  "file-actions": {
    "flexDirection": "row"
  },
  "act-btn": {
    "height": "24px",
    "paddingTop": 0,
    "paddingRight": "10px",
    "paddingBottom": 0,
    "paddingLeft": "10px",
    "borderRadius": "4px",
    "justifyContent": "center",
    "alignItems": "center",
    "backgroundColor": "#2196f3",
    "marginLeft": "5px",
    "backgroundColor:active": "#1976d2"
  },
  "act-text": {
    "color": "#ffffff",
    "fontSize": "10px",
    "fontWeight": "bold"
  },
  "btn-open": {
    "backgroundColor": "#333333",
    "borderWidth": "1px",
    "borderColor": "#555555"
  },
  "btn-dl": {
    "backgroundColor": "#0288d1"
  },
  "btn-green": {
    "backgroundColor": "#2e7d32"
  },
  "btn-gray": {
    "backgroundColor": "#424242"
  },
  "downloaded-group": {
    "flexDirection": "row"
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["app"]
  }, [_c('div', {
    staticClass: ["sidebar"]
  }, [_c('div', {
    class: ['tab-item', _vm.currentTab === 'home' ? 'tab-active' : ''],
    on: {
      "click": function($event) {
        return _vm.switchTab('home')
      }
    }
  }, [_c('text', {
    class: ['tab-text', _vm.currentTab === 'home' ? 'text-active' : '']
  }, [_vm._v("首页")]), (_vm.currentTab === 'home') ? _c('div', {
    staticClass: ["tab-indicator"]
  }) : _vm._e()]), _c('div', {
    class: ['tab-item', _vm.currentTab === 'files' ? 'tab-active' : ''],
    on: {
      "click": function($event) {
        return _vm.switchTab('files')
      }
    }
  }, [_c('text', {
    class: ['tab-text', _vm.currentTab === 'files' ? 'text-active' : '']
  }, [_vm._v("本地")]), (_vm.currentTab === 'files') ? _c('div', {
    staticClass: ["tab-indicator"]
  }) : _vm._e()]), _c('div', {
    class: ['tab-item', _vm.currentTab === 'cloud' ? 'tab-active' : ''],
    on: {
      "click": function($event) {
        return _vm.switchTab('cloud')
      }
    }
  }, [_c('text', {
    class: ['tab-text', _vm.currentTab === 'cloud' ? 'text-active' : '']
  }, [_vm._v("云端")]), (_vm.currentTab === 'cloud') ? _c('div', {
    staticClass: ["tab-indicator"]
  }) : _vm._e()])]), _c('div', {
    staticClass: ["main-content"]
  }, [_c('div', {
    directives: [{
      name: "show",
      rawName: "v-show",
      value: (_vm.currentTab === 'home'),
      expression: "currentTab === 'home'"
    }],
    staticClass: ["panel-home"]
  }, [_c('div', {
    staticClass: ["home-card"]
  }, [_c('text', {
    staticClass: ["card-title"]
  }, [_vm._v("存储 / STORAGE")]), _c('div', {
    staticClass: ["chart-box"]
  }, [_c('text', {
    staticClass: ["chart-num"]
  }, [_vm._v(_vm._s(_vm.parseNum(_vm.storage.used)))]), _c('text', {
    staticClass: ["chart-unit"]
  }, [_vm._v(_vm._s(_vm.parseUnit(_vm.storage.used)) + " Used")])]), _c('div', {
    staticClass: ["bar-bg"]
  }, [_c('div', {
    staticClass: ["bar-fill"],
    style: {
      width: (_vm.safePercent(_vm.storage.percent) * 2.3) + 'px',
      backgroundColor: '#00e676'
    }
  })]), _c('text', {
    staticClass: ["card-footer"]
  }, [_vm._v("Total: " + _vm._s(_vm.storage.total) + " (" + _vm._s(_vm.storage.percent) + "%)")])]), _c('div', {
    staticClass: ["home-card"]
  }, [_c('text', {
    staticClass: ["card-title"]
  }, [_vm._v("内存 / RAM")]), _c('div', {
    staticClass: ["chart-box"]
  }, [_c('text', {
    staticClass: ["chart-num"],
    staticStyle: {
      color: "#ffb74d"
    }
  }, [_vm._v(_vm._s(_vm.parseNum(_vm.ram.used)))]), _c('text', {
    staticClass: ["chart-unit"]
  }, [_vm._v(_vm._s(_vm.parseUnit(_vm.ram.used)) + " Used")])]), _c('div', {
    staticClass: ["bar-bg"]
  }, [_c('div', {
    staticClass: ["bar-fill"],
    style: {
      width: (_vm.safePercent(_vm.ram.percent) * 2.3) + 'px',
      backgroundColor: '#ffb74d'
    }
  })]), _c('text', {
    staticClass: ["card-footer"]
  }, [_vm._v("Total: " + _vm._s(_vm.ram.total) + " (" + _vm._s(_vm.ram.percent) + "%)")])]), _c('div', {
    staticClass: ["home-card"],
    staticStyle: {
      marginRight: "0"
    }
  }, [_c('text', {
    staticClass: ["card-title"]
  }, [_vm._v("系统 / SYSTEM")]), _c('div', {
    staticClass: ["kv-box"]
  }, [_c('div', {
    staticClass: ["kv-row"]
  }, [_c('text', {
    staticClass: ["k"]
  }, [_vm._v("ROOT:")]), _c('text', {
    staticClass: ["v"],
    style: {
      color: _vm.sys.isRW ? '#ff5252' : '#00e676'
    }
  }, [_vm._v(_vm._s(_vm.sys.isRW ? 'RW (读写)' : 'RO (只读)'))])]), _c('div', {
    staticClass: ["kv-row"]
  }, [_c('text', {
    staticClass: ["k"]
  }, [_vm._v("TYPE:")]), _c('text', {
    staticClass: ["v"]
  }, [_vm._v(_vm._s(_vm.sys.fsType))])]), _c('div', {
    staticClass: ["kv-row"]
  }, [_c('text', {
    staticClass: ["k"]
  }, [_vm._v("API:")]), _c('text', {
    staticClass: ["v"]
  }, [_vm._v(_vm._s(_vm.apiStatus))])])])])]), _c('div', {
    directives: [{
      name: "show",
      rawName: "v-show",
      value: (_vm.currentTab === 'files'),
      expression: "currentTab === 'files'"
    }],
    staticClass: ["panel-files"]
  }, [_c('div', {
    staticClass: ["file-list-area"]
  }, [_vm._m(0), _c('scroller', {
    staticClass: ["file-scroller"]
  }, [_vm._l((_vm.fileList), function(item, index) {
    return _c('div', {
      key: index,
      class: ['file-item', _vm.selectedFile === item ? 'file-selected' : ''],
      on: {
        "click": function($event) {
          return _vm.onFileClick(item)
        }
      }
    }, [_c('text', {
      class: ['type-tag', 'tag-' + item.type]
    }, [_vm._v(_vm._s(_vm.getTagText(item.type)))]), _c('text', {
      class: ['file-name', _vm.selectedFile === item ? 'text-selected' : '']
    }, [_vm._v(_vm._s(item.name))]), _c('text', {
      staticClass: ["file-size"]
    }, [_vm._v(_vm._s(item.size))])])
  }), _c('div', {
    staticStyle: {
      height: "40px"
    }
  })], 2)]), _c('div', {
    staticClass: ["file-action-area"]
  }, [_c('div', {
    staticClass: ["path-box"]
  }, [_c('text', {
    staticClass: ["path-txt"]
  }, [_vm._v("LOCAL: " + _vm._s(_vm.currentPath))])]), _c('div', {
    staticClass: ["btn-grid"]
  }, [_c('div', {
    staticClass: ["square-btn"],
    on: {
      "click": _vm.navRoot
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("ROOT")])]), _c('div', {
    staticClass: ["square-btn"],
    on: {
      "click": _vm.navUp
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("UP ..")])]), _c('div', {
    staticClass: ["square-btn"],
    on: {
      "click": _vm.actionNewFile
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("+ FILE")])]), _c('div', {
    staticClass: ["square-btn"],
    on: {
      "click": _vm.actionNewDir
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("+ DIR")])])]), _c('div', {
    staticClass: ["divider"]
  }), (_vm.selectedFile) ? _c('div', [_c('text', {
    staticClass: ["sel-info"]
  }, [_vm._v("SELECTED: " + _vm._s(_vm.selectedFile.name))]), _c('div', {
    staticClass: ["big-btn", "primary"],
    on: {
      "click": function($event) {
        return _vm.handleOpenFile(_vm.selectedFile)
      }
    }
  }, [_c('text', {
    staticClass: ["big-btn-text"]
  }, [_vm._v(">> " + _vm._s(_vm.getActionText(_vm.selectedFile.type)))])]), _c('div', {
    staticClass: ["btn-grid"],
    staticStyle: {
      marginTop: "10px"
    }
  }, [_c('div', {
    staticClass: ["square-btn"],
    staticStyle: {
      width: "150px"
    },
    on: {
      "click": _vm.actionRename
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("RENAME")])]), _c('div', {
    staticClass: ["square-btn", "red-border"],
    staticStyle: {
      width: "150px"
    },
    on: {
      "click": _vm.actionDelete
    }
  }, [_c('text', {
    staticClass: ["sq-text", "red-text"]
  }, [_vm._v("DELETE")])])])]) : _c('div', {
    staticClass: ["empty-tip"]
  }, [_c('text', {
    staticClass: ["tip-text"]
  }, [_vm._v("- Select File -")])])])]), _c('div', {
    directives: [{
      name: "show",
      rawName: "v-show",
      value: (_vm.currentTab === 'cloud'),
      expression: "currentTab === 'cloud'"
    }],
    staticClass: ["panel-cloud"]
  }, [_c('div', {
    staticClass: ["cloud-toolbar"]
  }, [_c('div', {
    staticClass: ["path-box", "cloud-path-box"]
  }, [_c('text', {
    staticClass: ["path-txt"]
  }, [_vm._v("CLOUD: /" + _vm._s(_vm.cloudPath))])]), _c('div', {
    staticClass: ["cloud-nav-btns"]
  }, [_c('div', {
    staticClass: ["square-btn", "small-btn"],
    on: {
      "click": _vm.navCloudRoot
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("ROOT")])]), _c('div', {
    staticClass: ["square-btn", "small-btn"],
    on: {
      "click": _vm.navCloudUp
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("UP ..")])]), _c('div', {
    staticClass: ["square-btn", "small-btn"],
    on: {
      "click": _vm.refreshCloud
    }
  }, [_c('text', {
    staticClass: ["sq-text"]
  }, [_vm._v("REFRESH")])])])]), _vm._m(1), _c('scroller', {
    staticClass: ["file-scroller"]
  }, [_vm._l((_vm.cloudList), function(item, idx) {
    return _c('div', {
      key: idx,
      staticClass: ["cloud-row"]
    }, [_c('div', {
      staticClass: ["td-icon-box"]
    }, [_c('text', {
      class: ['type-tag', item.is_dir ? 'tag-folder' : 'tag-file']
    }, [_vm._v(_vm._s(item.is_dir ? 'DIR' : 'FIL'))])]), _c('text', {
      staticClass: ["td", "td-name"],
      on: {
        "click": function($event) {
          return _vm.onCloudItemClick(item)
        }
      }
    }, [_vm._v(_vm._s(item.name))]), _c('text', {
      staticClass: ["td", "td-size"]
    }, [_vm._v(_vm._s(item.size_readable || '-'))]), _c('text', {
      staticClass: ["td", "td-date"]
    }, [_vm._v(_vm._s(_vm.formatTime(item.modified)))]), _c('div', {
      staticClass: ["td-act-group"]
    }, [(item.is_dir) ? _c('div', {
      staticClass: ["act-btn", "btn-open"],
      on: {
        "click": function($event) {
          return _vm.enterCloudDir(item.name)
        }
      }
    }, [_c('text', {
      staticClass: ["act-text"]
    }, [_vm._v("OPEN")])]) : _c('div', {
      staticClass: ["file-actions"]
    }, [(_vm.isVideoFile(item.name)) ? _c('div', {
      staticClass: ["act-btn", "btn-play"],
      on: {
        "click": function($event) {
          return _vm.playCloudVideo(item)
        }
      }
    }, [_c('text', {
      staticClass: ["act-text"]
    }, [_vm._v("PLAY")])]) : _vm._e(), (!_vm.isDownloaded(item)) ? _c('div', {
      staticClass: ["act-btn", "btn-dl"],
      on: {
        "click": function($event) {
          return _vm.downloadFile(item)
        }
      }
    }, [_c('text', {
      staticClass: ["act-text"]
    }, [_vm._v(_vm._s(item._downloading ? 'WAIT...' : 'DL'))])]) : _c('div', {
      staticClass: ["downloaded-group"]
    }, [_c('div', {
      staticClass: ["act-btn", "btn-green"],
      on: {
        "click": function($event) {
          return _vm.openLocalDownload(item)
        }
      }
    }, [_c('text', {
      staticClass: ["act-text"]
    }, [_vm._v("OPEN")])]), _c('div', {
      staticClass: ["act-btn", "btn-gray"],
      on: {
        "click": function($event) {
          return _vm.downloadFile(item)
        }
      }
    }, [_c('text', {
      staticClass: ["act-text"]
    }, [_vm._v("RE-DL")])])])])])])
  }), _c('div', {
    staticStyle: {
      height: "60px"
    }
  })], 2)])])])
};

var staticRenderFns=[function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["list-header"]
  }, [_c('text', {
    staticClass: ["header-text"]
  }, [_vm._v("FILENAME")]), _c('text', {
    staticClass: ["header-text"],
    staticStyle: {
      textAlign: "right"
    }
  }, [_vm._v("SIZE")])])
},function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["cloud-header"]
  }, [_c('text', {
    staticClass: ["th", "th-icon"]
  }, [_vm._v("T")]), _c('text', {
    staticClass: ["th", "th-name"]
  }, [_vm._v("Name")]), _c('text', {
    staticClass: ["th", "th-size"]
  }, [_vm._v("Size")]), _c('text', {
    staticClass: ["th", "th-date"]
  }, [_vm._v("Modified")]), _c('text', {
    staticClass: ["th", "th-act"]
  }, [_vm._v("Action")])])
}];
render._withStripped = true;
  
const __file = 'src/pages/tools/files.vue';
const _scopeId = 'data-v-49b6a8ef';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };
