<template>
  <div class="app">
    <div class="panel-files">
      <!-- 目录窗口竖栏 -->
      <div class="dirbar">
        <div class="dirbar-top">
          <div class="dirbar-btn" @click="cloneActiveDirWindow"><text class="dirbar-btn-txt">新</text></div>
          <div class="dirbar-btn" @click="closeActiveDirWindow"><text class="dirbar-btn-txt">关</text></div>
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

      <!-- 左侧列表区 -->
      <div class="file-list-area">
        <div class="list-header">
          <div class="path-box" @click="editCurrentPath">
            <text class="path-txt">{{ currentPath }}</text>
          </div>
          <div class="nav-mini-btns">
            <div class="mini-btn" @click="navRoot"><text class="mini-btn-txt">根目录</text></div>
            <div class="mini-btn" @click="navUp"><text class="mini-btn-txt">上一级</text></div>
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

      <!-- 右侧操作区 (整体可滚动，避免矮屏遮挡按钮) -->
      <div class="file-action-shell">
        <scroller class="file-action-area" scroll-y="true">
          <div class="file-action-inner">
            <div v-if="selectedFile" class="action-content">
              <text class="sel-info">已选: {{ selectedFile.name }}</text>
              <text v-if="clipboard" class="clip-info">{{ clipboard.type === 'cut' ? '剪切' : '复制' }}: {{ clipboard.name }}</text>

              <div v-if="canOpenFile(selectedFile)" class="big-btn primary" @click="handleOpenFile(selectedFile)">
                <text class="big-btn-text">▶ {{ getActionText(selectedFile) }}</text>
              </div>

              <div v-if="canOpenWithReader(selectedFile)" class="big-btn secondary" style="margin-top: 8px;" @click="openWithReader(selectedFile)">
                <text class="big-btn-text">用小说阅读器打开</text>
              </div>

              <div v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isAmrFile(selectedFile.name)" class="big-btn" style="margin-top: 8px; background-color: #0A84FF;" @click="installAmr(selectedFile)">
                <text class="big-btn-text" style="color: #FFFFFF;">安装</text>
              </div>

              <image v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isImageFile(selectedFile.name)" class="image-preview" :src="getImagePreviewUrl(selectedFile)" resize="contain"></image>

              <div class="btn-grid" style="margin-top: 12px;">
                <div class="square-btn" @click="actionRename"><text class="sq-text">重命名</text></div>
                <div class="square-btn red-btn" @click="actionDelete"><text class="sq-text red-text">删除</text></div>
              </div>

              <div class="btn-grid" style="margin-top: 8px;">
                <div class="square-btn" @click="actionCopy"><text class="sq-text">复制</text></div>
                <div class="square-btn" @click="actionCut"><text class="sq-text">剪切</text></div>
              </div>
            </div>

            <div v-else class="empty-tip">
              <text class="tip-text">请在左侧选择文件</text>
            </div>
          </div>
        </scroller>
        <div class="global-actions">
          <div class="square-btn" @click="actionNewFile"><text class="sq-text">+ 文件</text></div>
          <div class="square-btn" @click="actionNewDir"><text class="sq-text">+ 文件夹</text></div>
          <div :class="['square-btn', canPaste ? '' : 'btn-disabled']" @click="actionPaste">
            <text :class="['sq-text', canPaste ? '' : 'text-disabled']">粘贴</text>
          </div>
          <div class="square-btn" @click="openFileSearch"><text class="sq-text">搜索</text></div>
        </div>
      </div>
    </div>

    <div v-if="showDeleteModal" class="confirm-mask">
      <div class="confirm-box">
        <text class="confirm-title">确认删除</text>
        <text class="confirm-msg">{{ '确定删除 ' + deleteTargetName + ' 吗？' }}</text>
        <div class="confirm-actions">
          <div class="confirm-btn" @click="cancelDeleteModal"><text class="confirm-btn-text">取消</text></div>
          <div class="confirm-btn confirm-btn-danger" @click="confirmDeleteModal"><text class="confirm-btn-text confirm-btn-danger-text">删除</text></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import {
  isAudioFile as isSupportedAudioFile,
  isImageFile as isSupportedImageFile,
  isVideoFile as isSupportedVideoFile,
} from '../../res/mediaFormats.js';

export default {
  data() {
    return {
      currentPath: '/userdisk/data',
      initialPath: '',
      selectedFile: null,

      dirWindows: [],
      activeDirId: null,
      clipboard: null,
      
      filesBridge: null, modal: null, Dbase: null, shell: null,
      fileList: [],
      showDeleteModal: false,
      deleteTargetPath: '',
      deleteTargetName: '',
    }
  },
  computed: {
    canPaste() { return !!(this.clipboard && this.clipboard.path && this.clipboard.name); }
  },
  mounted() {
    this.applyInitialPathOptions();
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    setTimeout(() => { this.initBridge(); }, 500);
  },
  onNewOptions(options) {
    this.applyInitialPathOptions(options);
  },
  methods: {
    applyInitialPathOptions(options) {
      const opts = options || (this.$page && (this.$page.options || this.$page.loadOptions)) || {};
      if (typeof opts.initialPath !== 'string' || !opts.initialPath.trim()) return;
      this.initialPath = this.normalizePath(opts.initialPath);
      this.currentPath = this.initialPath;
      if (this.filesBridge) {
        this.initDirWindows();
        this.refreshFiles();
      }
    },

    toast(msg) {
      if (this.modal && this.modal.toast) { this.modal.toast({ message: msg, duration: 2 }); } 
      else { console.log('[TOAST] ' + msg); }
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

          if (Bridge.Datas) { this.Dbase = Bridge.Datas; }
          else if (Bridge.Dbase) { this.Dbase = Bridge.Dbase; }

          this.shell = Bridge.Shell || (Bridge.default && Bridge.default.Shell) || null;

          if (this.filesBridge) {
            // 修复核心：初始化时加载上次保存的路径！
            this.loadLastPath();
            if (this.initialPath) this.currentPath = this.initialPath;
            this.initDirWindows();
            this.refreshFiles();
          }
        }
      } catch (e) {
        this.toast("初始化失败: " + e.message);
      }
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
      if (p === '/') return '根';
      const parts = p.split('/').filter(Boolean);
      return (parts[parts.length - 1] || '目录').slice(0, 6);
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
      if (this.dirWindows.length <= 1) { this.toast('至少保留一个目录窗口'); return; }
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

    refreshFiles() {
      if (!this.filesBridge || !this.filesBridge.listFiles) return;
      try {
        const list = this.filesBridge.listFiles(this.currentPath);
        this.fileList = list || [];
        this.selectedFile = null;
        this.saveLastPath(); // 每次刷新目录时保存
        this.syncActiveDirPath();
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
        this.toast((r && r.msg) || (r && r.message) || '操作失败 (权限不足)');
      }
      this.refreshFiles();
    },

    actionNewFile() { this.openKeyboardAsync('新文件.txt', (name) => { this.doAction('touch', this.currentPath + '/' + name); }); },
    actionNewDir() { this.openKeyboardAsync('新建文件夹', (name) => { this.doAction('mkdir', this.currentPath + '/' + name); }); },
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
      this.toast('已复制: ' + this.selectedFile.name);
    },
    actionCut() {
      if (!this.selectedFile) return;
      const fullPath = this.joinPath(this.currentPath, this.selectedFile.name);
      this.clipboard = { type: 'cut', path: fullPath, name: this.selectedFile.name };
      this.toast('已剪切: ' + this.selectedFile.name);
    },
    actionPaste() {
      if (!this.canPaste) return;
      const dest = this.joinPath(this.currentPath, this.clipboard.name);
      if (dest === this.clipboard.path) { this.toast('目标与来源相同'); return; }
      const exists = (this.fileList || []).some(it => it && it.name === this.clipboard.name);
      const doPaste = () => {
        const cmd = this.clipboard.type === 'cut' ? 'mv' : 'cp';
        this.doAction(cmd, this.clipboard.path, { newPath: dest });
        if (this.clipboard.type === 'cut') this.clipboard = null;
      };
      if (exists && this.modal && this.modal.confirm) {
        this.modal.confirm({ message: `目标已存在：覆盖 ${this.clipboard.name} 吗？`, okTitle: '覆盖', cancelTitle: '取消' }, (res) => {
          if (res === 'OK' || res === 'ok' || res === true) doPaste();
        });
      } else if (exists) {
        this.openKeyboardAsync('输入 OVERWRITE 覆盖', (v) => { if (String(v).trim().toUpperCase() === 'OVERWRITE') doPaste(); });
      } else {
        doPaste();
      }
    },

    openWithReader(file) {
      if (!file) return;
      const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
      $falcon.navTo('tools_reader', { path: fullPath, title: file.name || '' });
    },
    canOpenFile(file) {
      if (!file) return false;
      if (file.type === 'folder' || file.is_dir) return true;
      const name = (file.name || '').toLowerCase();
      if (file.type === 'text' || name.endsWith('.txt')) return true;
      if (this.isVideoFile(name) || this.isAudioFile(name) || this.isImageFile(name)) return true;
      return false;
    },
    canOpenWithReader(file) {
      if (!file || file.type === 'folder' || file.is_dir) return false;
      const name = (file.name || '').toLowerCase();
      if (file.type === 'text' || name.endsWith('.txt')) return false;
      if (this.isVideoFile(name) || this.isAudioFile(name) || this.isImageFile(name) || this.isAmrFile(name)) return false;
      return true;
    },

    handleOpenFile(file) {
      if (file.type === 'folder' || file.is_dir) {
        this.enterDir(file.name);
      } else {
        const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
        if (this.isVideoFile(file.name)) this.openVideoPlayer(fullPath, file.name);
        else if (this.isAudioFile(file.name)) this.openAudioPlayer(fullPath, file.name);
        else if (this.isImageFile(file.name)) this.openImageViewer(fullPath, file.name);
        else if (file.type === 'text' || file.name.toLowerCase().endsWith('.txt')) $falcon.navTo('tools_reader', { path: fullPath, title: file.name || '' });
        else this.toast('当前文件类型没有专用打开方式');
      }
    },
    
    onFileClick(file) { this.selectedFile = file; },
    enterDir(name) {
      this.currentPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + name;
      this.refreshFiles();
    },

    isVideoFile(name) {
      return isSupportedVideoFile(name);
    },
    isAudioFile(name) {
      return isSupportedAudioFile(name);
    },
    isAmrFile(name) {
      return (name || '').toLowerCase().endsWith('.amr');
    },
    isImageFile(name) {
      return isSupportedImageFile(name);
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
        this.toast('正在安装: ' + file.name);
      } else {
        this.toast('Shell 模块不可用');
      }
    },
    openVideoPlayer(videoPath, title) { $falcon.navTo('tools_video', { path: videoPath, title: title || '' }); },
    openAudioPlayer(audioPath, title) { $falcon.navTo('tools_audio', { path: audioPath, title: title || '' }); },
    openImageViewer(imagePath, title) { $falcon.navTo('tools_image', { path: imagePath, title: title || '' }); },
    openFileSearch() { $falcon.navTo('tools_files_legacy', { initialTab: 'search' }); },
    getTagText(type) {
      const map = { 'folder':'目录', 'text':'文档', 'img':'图片', 'video':'视频', 'arm':'应用', 'file':'文件' };
      return map[type] || '文件';
    },
    getActionText(file) {
      return file && (file.type === 'folder' || file.is_dir) ? '进入目录' : '打开文件';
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
  overflow: hidden;
}

/* --- TAB 2: 本地文件 --- */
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
.tag-file { background-color: #8E8E93; }   

.file-name { color: #EBEBF5; font-size: 12px; flex: 1; lines: 1; text-overflow: ellipsis; }
.text-selected { color: #1ECE9B; font-weight: bold; }
.file-size { color: #8E8E93; font-size: 10px; width: 60px; text-align: right; font-family: monospace; }

/* 右侧操作区 (紧凑型) */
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

/* 操作按钮高对比度 */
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
</style>
