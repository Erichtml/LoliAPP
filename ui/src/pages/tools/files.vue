<template>
  <div class="app">
    <!-- 顶栏：Win11 标签带（整条深色，页签贴下缘，激活页签上浮成内容色） -->
    <div class="tabband">
      <div class="tb-iconbtn" @click="toggleMainTab"><image class="tb-ic-lg" :src="currentTab === 'search' ? icn('folderTop') : icn('search')"></image></div>
      <scroller class="tab-strip" scroll-direction="horizontal" show-scrollbar="false">
        <div class="tab-strip-inner">
          <div v-for="w in dirWindows" :key="w.id"
               :class="['tab', activeDirId === w.id ? 'tab-active' : '']"
               @click="switchDirWindow(w.id)">
            <image class="tab-ic" :src="activeDirId === w.id ? getTagIcon('folder') : icn('tabFolder')"></image>
            <text :class="['tab-txt', activeDirId === w.id ? 'tab-txt-active' : '']">{{ getDirLabel(w.path) }}</text>
          </div>
          <div class="tb-iconbtn tab-add" @click="cloneActiveDirWindow"><image class="tb-ic-lg" :src="icn('plus')"></image></div>
        </div>
      </scroller>
      <div class="tb-iconbtn" @click="closeActiveDirWindow"><image class="tb-ic-lg" :src="icn('closeTab')"></image></div>
    </div>

    <!-- 文件页：路径行 + 全宽列表 + 底部操作坞（选取模式提示在坞内右侧，见下方 dock） -->
    <div v-show="currentTab === 'files'" class="files-page">
      <div class="path-row">
        <div :class="['nav-ic-btn', canNavBack ? '' : 'btn-disabled']" @click="navBack"><image class="nav-ic" :src="icn('back')"></image></div>
        <div :class="['nav-ic-btn', canNavForward ? '' : 'btn-disabled']" @click="navForward"><image class="nav-ic" :src="icn('forward')"></image></div>
        <div class="nav-ic-btn" @click="refreshList"><image class="nav-ic" :src="icn('refresh')"></image></div>
        <div class="nav-ic-btn" @click="navUp"><image class="nav-ic" :src="icn('up')"></image></div>
        <div class="path-box" @click="editCurrentPath">
          <text class="path-txt">{{ currentPath }}</text>
        </div>
        <div class="nav-ic-btn" @click="navRoot"><image class="nav-ic" :src="icn('home')"></image></div>
        <div class="sort-btn" @click="cycleSortMode"><image class="nav-ic" :src="icn('sort')"></image><text class="sort-btn-txt">{{ sortLabel }}</text></div>
        <div :class="['nav-ic-btn', canPaste ? '' : 'btn-disabled']" @click="actionPaste"><image class="nav-ic" :src="icn('pasteBar')"></image></div>
      </div>

      <scroller class="file-scroller">
        <div v-for="(item, index) in fileList" :key="index"
             :ref="'fileItem' + index"
             :class="['file-item', selectedFile === item ? 'file-selected' : '']"
             @click="onFileClick(item); previewVisible = false">
          <image class="tag-ic" :src="getTagIcon(item.type)"></image>
          <text :class="['file-name', selectedFile === item ? 'text-selected' : '']">{{ item.name }}</text>
          <text class="file-size">{{ item.size }}</text>
        </div>
        <div style="height: 20px;"></div>
      </scroller>

      <!-- 底部操作坞：选中=一排动作 pill（横滑），未选中=全局新建/粘贴 -->
      <div v-if="selectedFile" class="dock">
        <scroller class="dock-actions" scroll-direction="horizontal" show-scrollbar="false">
          <div class="dock-actions-inner">
            <div v-if="canOpenFile(selectedFile)" class="dock-btn dock-btn-primary" @click="handleOpenFile(selectedFile)">
              <image class="dock-ic" :src="icn('play')"></image><text class="dock-btn-txt dock-btn-txt-dark">{{ getActionText(selectedFile) }}</text>
            </div>
            <div v-if="canOpenWithReader(selectedFile)" class="dock-btn dock-btn-tonal" @click="openWithReader(selectedFile)">
              <image class="dock-ic" :src="icn('book')"></image><text class="dock-btn-txt dock-btn-txt-light">阅读器</text>
            </div>
            <div v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isAmrFile(selectedFile.name)" class="dock-btn dock-btn-tonal" @click="installAmr(selectedFile)">
              <image class="dock-ic" :src="icn('install')"></image><text class="dock-btn-txt dock-btn-txt-light">安装</text>
            </div>
            <div v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isImageFile(selectedFile.name)" class="dock-btn dock-btn-tonal" @click="previewVisible = !previewVisible">
              <image class="dock-ic" :src="icn('image')"></image><text class="dock-btn-txt dock-btn-txt-light">预览</text>
            </div>
            <div class="dock-btn" @click="actionRename"><image class="dock-ic" :src="icn('edit')"></image><text class="dock-btn-txt">重命名</text></div>
            <div class="dock-btn" @click="actionCopy"><image class="dock-ic" :src="icn('copy')"></image><text class="dock-btn-txt">复制</text></div>
            <div class="dock-btn" @click="actionCut"><image class="dock-ic" :src="icn('cut')"></image><text class="dock-btn-txt">剪切</text></div>
            <div class="dock-btn dock-btn-red" @click="actionDelete"><image class="dock-ic" :src="icn('del')"></image><text class="dock-btn-txt red-text">删除</text></div>
            <div class="dock-btn" @click="selectedFile = null"><image class="dock-ic" :src="icn('close')"></image><text class="dock-btn-txt">取消</text></div>
          </div>
        </scroller>
      </div>
      <div v-else class="dock">
        <div class="dock-actions-static">
          <div v-if="!pickFrom" class="dock-btn" @click="actionNewFile"><image class="dock-ic" :src="icn('filePlus')"></image><text class="dock-btn-txt">文件</text></div>
          <div v-if="!pickFrom" class="dock-btn" @click="actionNewDir"><image class="dock-ic" :src="icn('folderPlus')"></image><text class="dock-btn-txt">文件夹</text></div>
          <div :class="['dock-btn', canPaste ? 'dock-btn-tonal' : 'btn-disabled']" @click="actionPaste">
            <image class="dock-ic" :src="icn('paste')"></image><text :class="['dock-btn-txt', canPaste ? 'dock-btn-txt-light' : 'text-disabled']">粘贴</text>
          </div>
        </div>
        <!-- v2.0.53 选取模式提示：移到底部操作坞靠右（原顶部横幅占行且复用实例残留 bug 的显眼征兆） -->
        <div v-if="pickFrom" class="dock-pick-hint">
          <text class="dock-pick-hint-txt">选取模式 · 点文件即选</text>
        </div>
      </div>
    </div>

    <!-- 图片预览浮层（点任意处关闭） -->
    <div v-if="previewVisible && selectedFile && selectedFile.type !== 'folder' && !selectedFile.is_dir && isImageFile(selectedFile.name)" class="preview-mask" @click="previewVisible = false">
      <image class="preview-img" :src="getImagePreviewUrl(selectedFile)" resize="contain"></image>
    </div>

    <!-- 搜索页（全宽，无竖栏） -->
    <div v-show="currentTab === 'search'" class="panel-search">
      <scroller class="search-page-scroller" scroll-y="true" scroll-direction="vertical" show-scrollbar="true">
        <div class="search-page-content">
          <div class="search-toolbar">
            <div class="search-query-box" @click="editSearchQuery">
              <text :class="['search-query-text', searchQuery ? 'search-query-active' : '']">{{ searchQuery || '输入文件名或路径关键词' }}</text>
            </div>
            <div :class="['mini-btn', searchBusy || !hasUsableIndex ? 'btn-disabled' : 'highlight-btn']" @click="runFileSearch">
              <text :class="['mini-btn-txt', searchBusy || !hasUsableIndex ? 'text-disabled' : 'highlight-txt']">{{ searchBusy ? '搜索中' : '搜索' }}</text>
            </div>
          </div>

          <div class="search-section-label"><text class="search-section-title">搜索范围</text></div>
          <div class="search-segment-row">
            <div v-for="scope in searchScopeOptions" :key="scope.id"
                 :class="['search-segment', searchScope === scope.id ? 'search-segment-active' : '']"
                 @click="selectSearchScope(scope.id)">
              <text :class="['search-segment-text', searchScope === scope.id ? 'search-segment-text-active' : '']">{{ scope.label }}</text>
            </div>
          </div>
          <div v-if="searchScope === 'custom'" class="search-custom-row">
            <div class="search-custom-path" @click="editCustomSearchRoot">
              <text class="search-custom-path-text">{{ customSearchRoot || '输入绝对路径' }}</text>
            </div>
          </div>

          <div class="search-section-label search-section-label-tight"><text class="search-section-title">结果类型</text></div>
          <div class="search-segment-row search-type-row">
            <div v-for="filter in searchTypeOptions" :key="filter.id"
                 :class="['search-segment', searchType === filter.id ? 'search-segment-active' : '']"
                 @click="searchType = filter.id">
              <text :class="['search-segment-text', searchType === filter.id ? 'search-segment-text-active' : '']">{{ filter.label }}</text>
            </div>
          </div>

          <div class="search-section-label search-section-label-tight"><text class="search-section-title">大小筛选</text></div>
          <div class="search-segment-row search-size-row">
            <div v-for="filter in searchSizeOptions" :key="filter.id"
                 :class="['search-segment', searchSizeMode === filter.id ? 'search-segment-active' : '']"
                 @click="selectSearchSize(filter.id)">
              <text :class="['search-segment-text', searchSizeMode === filter.id ? 'search-segment-text-active' : '']">{{ filter.label }}</text>
            </div>
          </div>
          <div v-if="searchSizeMode === 'custom'" class="search-custom-row search-size-custom-row">
            <div class="search-custom-path search-size-input" @click="editSearchMinSize">
              <text class="search-custom-path-text">最小 {{ searchMinSizeText || '不限' }}</text>
            </div>
            <div class="search-custom-path search-size-input" @click="editSearchMaxSize">
              <text class="search-custom-path-text">最大 {{ searchMaxSizeText || '不限' }}</text>
            </div>
          </div>

          <div class="search-index-row">
            <div class="search-index-copy">
              <text class="search-index-title">{{ indexStatusLabel }}</text>
              <text class="search-index-subtitle">{{ indexStatusDetail }}</text>
            </div>
            <div :class="['mini-btn', indexBusy ? 'btn-disabled' : 'highlight-btn']" @click="buildFileIndex">
              <text :class="['mini-btn-txt', indexBusy ? 'text-disabled' : 'highlight-txt']">{{ indexBusy ? '建立中' : '建立索引' }}</text>
            </div>
          </div>

          <div v-if="searchMessage" class="search-message-row"><text class="search-message-text">{{ searchMessage }}</text></div>

          <div v-if="searchMultiSelectMode" class="search-bulk-row">
            <div :class="['mini-btn', searchSelectableCount ? 'highlight-btn' : 'btn-disabled']" @click="toggleSearchSelectAll">
              <text :class="['mini-btn-txt', searchSelectableCount ? 'highlight-txt' : 'text-disabled']">{{ allSearchResultsSelected ? '取消全选' : '全选文件' }}</text>
            </div>
            <text class="search-selected-count">已选 {{ selectedSearchPaths.length }} 项</text>
            <div :class="['mini-btn', selectedSearchPaths.length ? 'search-uninstall-btn' : 'btn-disabled']" @click="openSearchUninstallModal">
              <text :class="['mini-btn-txt', selectedSearchPaths.length ? 'search-uninstall-txt' : 'text-disabled']">卸载所选</text>
            </div>
            <div class="mini-btn" @click="exitSearchMultiSelectMode"><text class="mini-btn-txt">退出多选</text></div>
          </div>

          <div class="search-results-list">
            <div v-for="(item, index) in searchResults" :key="item.path || index"
                 :class="['search-result-row', isSearchResultSelected(item) ? 'search-result-selected' : '']"
                 @click="onSearchResultClick(item)"
                 @touchstart="startSearchLongPress(item, $event)"
                 @touchmove="handleSearchLongPressMove"
                 @touchend="finishSearchLongPress"
                 @touchcancel="cancelSearchLongPress">
              <div v-if="searchMultiSelectMode && !item.isDir" class="search-select-box" @click.stop="toggleSearchResultSelection(item)">
                <text :class="['search-select-text', isSearchResultSelected(item) ? 'search-select-active' : '']">{{ isSearchResultSelected(item) ? '✓' : '○' }}</text>
              </div>
              <image class="tag-ic" :src="getTagIcon(item.isDir ? 'folder' : 'file')"></image>
              <div class="search-result-copy">
                <text class="search-result-name">{{ item.name }}</text>
                <text class="search-result-path">{{ item.parentPath }}</text>
              </div>
              <text class="file-size search-result-size">{{ item.size }}</text>
            </div>
            <div v-if="!searchBusy && searchQuery && hasUsableIndex && searchResults.length === 0" class="search-empty-row">
              <text class="search-empty-text">未找到匹配项</text>
            </div>
          </div>
        </div>
      </scroller>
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

    <div v-if="showSearchActionModal" class="search-action-mask" @click="closeSearchActionModal">
      <div class="search-action-box">
        <text class="search-action-title">{{ searchActionItem ? searchActionItem.name : '' }}</text>
        <div class="search-action-btn" @click.stop="performSearchResultAction(searchActionItem && searchActionItem.isDir ? 'enter' : 'locate')">
          <text class="search-action-text">{{ searchActionItem && searchActionItem.isDir ? '进入目录' : '定位到所在目录' }}</text>
        </div>
        <div v-if="!searchActionItem || !searchActionItem.isDir" class="search-action-btn" @click.stop="performSearchResultAction('open')">
          <text class="search-action-text">打开文件</text>
        </div>
        <div class="search-action-btn" @click.stop="closeSearchActionModal">
          <text class="search-action-text">取消</text>
        </div>
      </div>
    </div>

    <div v-if="showSearchUninstallModal" class="search-action-mask" @click="closeSearchUninstallModal">
      <div class="search-action-box search-uninstall-box">
        <text class="search-action-title">卸载确认</text>
        <text class="search-action-message">将先卸载可识别的 AMR 应用，再删除所选文件。确认继续吗？</text>
        <div class="search-action-btn search-uninstall-btn" @click.stop="confirmSearchUninstall">
          <text class="search-action-text search-uninstall-txt">卸载并删除</text>
        </div>
        <div class="search-action-btn" @click.stop="closeSearchUninstallModal">
          <text class="search-action-text">取消</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';

export default {
  data() {
    return {
      currentPath: '/userdisk/data',
      initialPath: '',
      pickFrom: '',
      selectedFile: null,
      previewVisible: false,
      navSeq: 0,
      sortMode: 'name',
      sortAsc: true,
      currentTab: 'files',

      searchQuery: '',
      searchScope: 'current',
      customSearchRoot: '',
      searchType: 'all',
      searchResults: [],
      searchMatchedCount: 0,
      searchTruncated: false,
      searchElapsedMs: 0,
      searchMessage: '',
      searchSizeMode: 'all',
      searchMinSizeText: '',
      searchMaxSizeText: '',
      selectedSearchPaths: [],
      searchMultiSelectMode: false,
      searchLongPressTimer: null,
      searchLongPressStartX: null,
      searchLongPressStartY: null,
      searchLongPressActivated: false,
      searchSuppressClickUntil: 0,
      searchUninstallBusy: false,
      searchBusy: false,
      indexBusy: false,
      indexStatus: { status: 'missing', entryCount: 0, builtAt: 0, buildDurationMs: 0 },
      indexStatusLoaded: false,
      indexPrompted: false,
      searchChangeSeq: 0,
      indexedChangeSeq: 0,
      showSearchActionModal: false,
      searchActionItem: null,
      showSearchUninstallModal: false,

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
    canPaste() { return !!(this.clipboard && this.clipboard.path && this.clipboard.name); },
    canNavBack() {
      this.navSeq;
      const w = this.dirWindows.find(x => x.id === this.activeDirId);
      return !!(w && Array.isArray(w.hist) && w.hi > 0);
    },
    canNavForward() {
      this.navSeq;
      const w = this.dirWindows.find(x => x.id === this.activeDirId);
      return !!(w && Array.isArray(w.hist) && w.hi < w.hist.length - 1);
    },
    sortLabel() { return this.sortMode === 'type' ? '类型' : (this.sortAsc ? '名称↑' : '名称↓'); },
    searchScopeOptions() {
      return [
        { id: 'current', label: '当前目录' },
        { id: 'userdisk', label: '用户存储' },
        { id: 'root', label: '全系统' },
        { id: 'custom', label: '自定义' }
      ];
    },
    searchTypeOptions() {
      return [
        { id: 'all', label: '全部' },
        { id: 'file', label: '文件' },
        { id: 'directory', label: '文件夹' }
      ];
    },
    searchSizeOptions() {
      return [
        { id: 'all', label: '全部大小' },
        { id: '1mb', label: '≥1 MB' },
        { id: '10mb', label: '≥10 MB' },
        { id: '100mb', label: '≥100 MB' },
        { id: 'custom', label: '自定义' }
      ];
    },
    searchSizeBounds() {
      const presets = { all: 0, '1mb': 1024 * 1024, '10mb': 10 * 1024 * 1024, '100mb': 100 * 1024 * 1024 };
      if (this.searchSizeMode !== 'custom') return { min: presets[this.searchSizeMode] || 0, max: -1, invalid: false };
      const min = this.parseSizeInput(this.searchMinSizeText);
      const max = this.parseSizeInput(this.searchMaxSizeText);
      const hasMin = String(this.searchMinSizeText || '').trim() !== '';
      const hasMax = String(this.searchMaxSizeText || '').trim() !== '';
      return {
        min: hasMin ? min : 0,
        max: hasMax ? max : -1,
        invalid: (hasMin && min === null) || (hasMax && max === null) || (hasMin && hasMax && min !== null && max !== null && min > max)
      };
    },
    searchSelectableCount() {
      return (this.searchResults || []).filter((item) => item && !item.isDir).length;
    },
    allSearchResultsSelected() {
      return this.searchSelectableCount > 0 && this.selectedSearchPaths.length === this.searchSelectableCount;
    },
    hasUsableIndex() {
      return this.indexStatus && this.indexStatus.status === 'ready';
    },
    indexIsStale() {
      return this.searchChangeSeq !== this.indexedChangeSeq;
    },
    indexStatusLabel() {
      if (this.indexBusy) return '正在建立文件索引';
      if (!this.hasUsableIndex) return this.indexStatus.status === 'incompatible' ? '索引版本不兼容' : '尚未建立索引';
      return this.indexIsStale ? '索引可能已过期' : '索引已就绪';
    },
    indexStatusDetail() {
      if (this.indexBusy) return '首次建立会扫描全盘文件，请稍候';
      if (!this.hasUsableIndex) return '建立索引后才能开始搜索';
      const count = this.indexStatus.entryCount || 0;
      const duration = this.indexStatus.buildDurationMs ? `，建立耗时 ${this.indexStatus.buildDurationMs} ms` : '';
      const time = this.indexStatus.builtAt ? `，建立于 ${this.formatIndexTime(this.indexStatus.builtAt)}` : '';
      return `${count} 项${duration}${time}` + (this.indexIsStale ? '，建议重新建立' : '');
    }
  },
  mounted() {
    this.applyInitialPathOptions();
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    setTimeout(() => { this.initBridge(); }, 500);
  },
  onShow() {
    // v2.0.59：宿主缓存实例可能 mounted/onNewOptions/beforeDestroy 全都不跑，
    // 残留的 pickFrom 让普通进入直接显示选取模式。每次露脸先验时效，
    // 过期（nonce 缺失/超 10min）就地清掉走普通浏览。
    if (this.pickFrom) {
      var fresh = this._pickNonce && this._pickT && (Date.now() - this._pickT < 10 * 60 * 1000);
      if (!fresh) {
        this.pickFrom = '';
        this._pickNonce = '';
        this._pickT = 0;
      }
    }
  },
  beforeDestroy() {
    // v2.0.53 修复：页面栈可能缓存带 from='apps_rccws' 的实例复用给下次桌面/普通进入，
    // mounted 不再跑导致 pickFrom 残留成选取模式——退出页必须复位 + 摘监听
    this.pickFrom = '';
    this._pickNonce = '';
    this._pickT = 0;
    this.cancelSearchLongPress();
  },
  onNewOptions(options) {
    this.applyInitialPathOptions(options);
  },
  methods: {
    applyInitialPathOptions(options) {
      const opts = options || (this.$page && (this.$page.options || this.$page.loadOptions)) || {};
      // 选取模式（from=调用方）：点文件即回传路径并关页（apps_rccws 选附件）。
      // v2.0.59 根修：桌面 openApp 给所有页面统一带 from:'desktop'，旧逻辑把任何
      // 非空 from 都当选取调用方 → 桌面进文件管理必进选取模式。真选取链路
      // （apps_rccws）必带 pickNonce+pickT，据此白名单；from==='desktop' 显式排除。
      if (typeof opts.from === 'string' && opts.from && opts.from !== 'desktop' && typeof opts.pickNonce === 'string' && opts.pickNonce) {
        this.pickFrom = opts.from;
      } else {
        this.pickFrom = '';
      }
      // v2.0.54：nonce+时效存根——宿主缓存实例复用时 mounted/onNewOptions 不重跑，
      // from 会残留；点选时校验 nonce+10min 时效，对不上就地清 pickFrom 走普通浏览
      this._pickNonce = (opts && typeof opts.pickNonce === 'string') ? opts.pickNonce : '';
      this._pickT = (opts && typeof opts.pickT === 'number') ? opts.pickT : 0;
      if (typeof opts.initialPath !== 'string' || !opts.initialPath.trim()) return;
      this.initialPath = this.normalizePath(opts.initialPath);
      this.currentPath = this.initialPath;
      if (this.filesBridge) {
        this.initDirWindows();
        this.currentPath = this.initialPath;
        this.syncActiveDirPath();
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
            this.loadSortPrefs();
            if (this.initialPath) this.currentPath = this.initialPath;
            this.initDirWindows();
            if (this.initialPath) {
              this.currentPath = this.initialPath;
              this.syncActiveDirPath();
            }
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
        this.dirWindows = [{ id, path: initialPath, hist: [initialPath], hi: 0 }];
        this.activeDirId = id;
        this.currentPath = initialPath;
        this.saveDirWindows();
        return;
      }

      const normalized = windows
        .filter(w => w && typeof w === 'object' && w.path)
        .map(w => {
          const path = this.normalizePath(w.path);
          // 恢复历史栈（旧存档没有 hist 字段，以当前路径为栈底）
          const hist = Array.isArray(w.hist) && w.hist.length ? w.hist.map(p => this.normalizePath(p)) : [path];
          let hi = Number(w.hi);
          if (!Number.isFinite(hi) || hi < 0 || hi >= hist.length) hi = hist.length - 1;
          return { id: String(w.id || Date.now() + Math.random()), path, hist, hi };
        });

      if (normalized.length === 0) {
        const id = String(Date.now());
        this.dirWindows = [{ id, path: initialPath, hist: [initialPath], hi: 0 }];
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
      this.dirWindows.push({ id, path, hist: [path], hi: 0 });
      this.activeDirId = id;
      this.currentPath = path;
      this.selectedFile = null;
      this.saveDirWindows();
      this.refreshFiles();
    },
    editCurrentPath() {
      this.openKeyboardAsync(this.currentPath, (p) => {
        const path = this.normalizePath(p);
        if (path === this.normalizePath(this.currentPath)) return;
        this.currentPath = path;
        this.selectedFile = null;
        this.navPush(path);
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

    refreshFiles(selectName) {
      if (!this.filesBridge || !this.filesBridge.listFiles) return;
      try {
        const list = this.filesBridge.listFiles(this.currentPath);
        this.fileList = this.sortFileList(list);
        this.selectedFile = null;
        this.saveLastPath(); // 每次刷新目录时保存
        this.syncActiveDirPath();
        // 搜索"定位到所在目录"带目标文件名进来：列表刷新后选中并滚动到该项
        if (selectName) this.selectFileByName(selectName);
      } catch(e) {}
    },
    selectFileByName(name) {
      const target = String(name || '');
      if (!target) return;
      const list = this.fileList || [];
      let hit = null;
      for (let i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].name || '') === target) { hit = list[i]; break; }
      }
      if (!hit) {
        this.toast('已定位到所在目录，未找到 ' + target);
        return;
      }
      this.selectedFile = hit;
      this.scrollFileListToItem(hit);
    },
    scrollFileListToItem(item) {
      const index = (this.fileList || []).indexOf(item);
      if (index < 0) return;
      const self = this;
      const run = () => {
        try {
          const ref = self.$refs['fileItem' + index];
          const el = Array.isArray(ref) ? ref[0] : ref;
          if (el && self.$page && self.$page.$dom && self.$page.$dom.scrollToElement) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      if (typeof this.$nextTick === 'function') this.$nextTick(() => { setTimeout(run, 50); });
      else setTimeout(run, 50);
    },

    // —— 前进/后退历史（每个目录窗口一条栈，存进 dirWindows 随存档持久化） ——
    navPush(path) {
      const w = this.dirWindows.find(x => x.id === this.activeDirId);
      if (!w) return;
      const p = this.normalizePath(path);
      if (!Array.isArray(w.hist) || !w.hist.length) { w.hist = [p]; w.hi = 0; }
      if (w.hist[w.hi] === p) return;
      w.hist = w.hist.slice(0, (w.hi || 0) + 1);
      w.hist.push(p);
      if (w.hist.length > 100) w.hist.shift();
      w.hi = w.hist.length - 1;
      this.navSeq += 1;
      this.saveDirWindows();
    },
    navBack() {
      const w = this.dirWindows.find(x => x.id === this.activeDirId);
      if (!w || !Array.isArray(w.hist) || w.hi <= 0) return;
      w.hi -= 1;
      this.currentPath = w.hist[w.hi];
      this.selectedFile = null;
      this.navSeq += 1;
      this.saveDirWindows();
      this.refreshFiles();
    },
    navForward() {
      const w = this.dirWindows.find(x => x.id === this.activeDirId);
      if (!w || !Array.isArray(w.hist) || w.hi >= w.hist.length - 1) return;
      w.hi += 1;
      this.currentPath = w.hist[w.hi];
      this.selectedFile = null;
      this.navSeq += 1;
      this.saveDirWindows();
      this.refreshFiles();
    },
    refreshList() { this.refreshFiles(); },

    // —— 排序：目录恒在前，名称（中文拼音序+数字感知）/类型两档，循环切换 ——
    cycleSortMode() {
      if (this.sortMode === 'name' && this.sortAsc) { this.sortAsc = false; }
      else if (this.sortMode === 'name') { this.sortMode = 'type'; this.sortAsc = true; }
      else { this.sortMode = 'name'; this.sortAsc = true; }
      this.saveSortPrefs();
      this.refreshFiles();
    },
    saveSortPrefs() {
      if (!this.Dbase) return;
      try { this.Dbase.write('files_sort_mode_v1', this.sortMode); } catch(e) {}
      try { this.Dbase.write('files_sort_asc_v1', this.sortAsc); } catch(e) {}
    },
    loadSortPrefs() {
      if (!this.Dbase) return;
      try {
        const m = this.Dbase.read('files_sort_mode_v1');
        if (m === 'name' || m === 'type') this.sortMode = m;
      } catch(e) {}
      try {
        const a = this.Dbase.read('files_sort_asc_v1');
        if (a === true || a === false) this.sortAsc = a;
      } catch(e) {}
    },
    sortFileList(list) {
      const arr = (list || []).slice();
      const isDir = (x) => x && (x.type === 'folder' || x.is_dir);
      const nameKey = (x) => String((x && x.name) || '');
      const cmpName = (a, b) => {
        try { return nameKey(a).localeCompare(nameKey(b), 'zh', { numeric: true }); }
        catch(e) { return nameKey(a) < nameKey(b) ? -1 : (nameKey(a) > nameKey(b) ? 1 : 0); }
      };
      const typeRank = (x) => {
        const t = (x && x.type) || 'file';
        const rank = { text: 0, img: 1, video: 2, arm: 3, file: 4 };
        return rank[t] !== undefined ? rank[t] : 4;
      };
      arr.sort((a, b) => {
        const da = isDir(a) ? 0 : 1, db = isDir(b) ? 0 : 1;
        if (da !== db) return da - db;
        if (da === 0) return cmpName(a, b); // 目录恒按名称
        if (this.sortMode === 'type') {
          const ta = typeRank(a), tb = typeRank(b);
          if (ta !== tb) return ta - tb;
          return cmpName(a, b);
        }
        return this.sortAsc ? cmpName(a, b) : cmpName(b, a);
      });
      return arr;
    },

    navRoot() { this.currentPath = "/"; this.navPush('/'); this.refreshFiles(); },
    navUp() {
      if (this.currentPath === '/') return;
      const parts = this.currentPath.split('/');
      parts.pop();
      this.currentPath = parts.join('/') || '/';
      this.navPush(this.currentPath);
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
      $falcon.navTo('tools_reader', {
        path: fullPath,
        title: file.name || '',
        initialPath: this.currentPath,
      });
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
        else if (file.name.toLowerCase().endsWith('.txt')) {
          $falcon.navTo('tools_reader', {
            path: fullPath,
            title: file.name || '',
            initialPath: this.currentPath,
          });
        }
        else if (this.filesBridge && this.filesBridge.openFile) {
          this.toast("正在打开: " + file.name);
          this.filesBridge.openFile(fullPath);
        }
      }
    },
    
    onFileClick(file) {
      // 选取模式：点文件（非目录）= 选中并回传调用方，随后整页收掉
      if (this.pickFrom && file && file.type !== 'folder' && !file.is_dir) {
        // v2.0.54：宿主缓存实例可能残留旧 from（mounted/onNewOptions 不重跑），
        // 普通桌面进入根本没有监听方——nonce+10min 时效双验证，对不上就地降级普通浏览
        var pickFresh = this._pickNonce && this._pickT && (Date.now() - this._pickT < 10 * 60 * 1000);
        if (!pickFresh) {
          this.pickFrom = '';
          this._pickNonce = '';
          this._pickT = 0;
        } else {
        const fullPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + file.name;
        try {
          if (typeof $falcon !== 'undefined' && $falcon.trigger) {
            $falcon.trigger('tools_file_pick', { path: fullPath, name: file.name, from: this.pickFrom, pickNonce: this._pickNonce, pickT: this._pickT });
          }
        } catch (e) {}
        this.selectedFile = null;
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        return;
        }
      }
      this.selectedFile = file;
    },
    enterDir(name) {
      this.currentPath = (this.currentPath === '/' ? '' : this.currentPath) + '/' + name;
      this.navPush(this.currentPath);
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
      // 仿安卓安装确认页：解析包信息+安全检查+用户确认后再装（商店下载与本体更新不经此页）
      $falcon.navTo('tools_amrinstall', { path: fullPath, name: file.name });
    },
    openVideoPlayer(videoPath) { $falcon.navTo('tools_video', { path: videoPath }); },
    openFileSearch() {
      this.currentTab = 'search';
      this.enterSearchTab();
    },
    toggleMainTab() {
      this.switchTab(this.currentTab === 'search' ? 'files' : 'search');
    },
    switchTab(tab) {
      if (tab !== 'files' && tab !== 'search') return;
      this.currentTab = tab;
      if (tab === 'search') this.enterSearchTab();
      if (tab === 'files') this.refreshFiles();
    },
    loadSearchState() {
      if (!this.Dbase) return;
      try { this.indexPrompted = this.Dbase.read('files_search_index_prompted_v1') === true; } catch(e) {}
      try { this.searchChangeSeq = Number(this.Dbase.read('files_search_change_seq_v1')) || 0; } catch(e) {}
      try { this.indexedChangeSeq = Number(this.Dbase.read('files_search_indexed_seq_v1')) || 0; } catch(e) {}
    },
    saveSearchState() {
      if (!this.Dbase) return;
      try { this.Dbase.write('files_search_index_prompted_v1', !!this.indexPrompted); } catch(e) {}
      try { this.Dbase.write('files_search_change_seq_v1', this.searchChangeSeq); } catch(e) {}
      try { this.Dbase.write('files_search_indexed_seq_v1', this.indexedChangeSeq); } catch(e) {}
    },
    markSearchIndexStale() {
      this.searchChangeSeq += 1;
      this.saveSearchState();
    },
    formatIndexTime(value) {
      const date = new Date(Number(value) || 0);
      if (!date || isNaN(date.getTime())) return '未知时间';
      const pad = (v) => String(v).padStart(2, '0');
      return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    },
    refreshFileIndexStatus(showPrompt) {
      if (!this.filesBridge || !this.filesBridge.getFileIndexStatusAsync) {
        this.indexStatusLoaded = true;
        this.indexStatus = { status: 'missing', entryCount: 0, builtAt: 0, buildDurationMs: 0 };
        return Promise.resolve();
      }
      return this.filesBridge.getFileIndexStatusAsync().then((status) => {
        this.indexStatus = status || { status: 'missing', entryCount: 0, builtAt: 0, buildDurationMs: 0 };
        this.indexStatusLoaded = true;
        if (showPrompt && !this.hasUsableIndex && !this.indexPrompted) this.promptBuildFileIndex();
      }).catch((error) => {
        this.indexStatusLoaded = true;
        this.searchMessage = '无法读取索引状态: ' + (error && error.message ? error.message : String(error));
      });
    },
    enterSearchTab() {
      this.loadSearchState();
      if (!this.indexStatusLoaded) this.refreshFileIndexStatus(true);
    },
    promptBuildFileIndex() {
      this.indexPrompted = true;
      this.saveSearchState();
      const startBuild = () => this.buildFileIndex();
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '建立文件索引后才能搜索。首次建立会扫描全盘文件，之后搜索会更快。现在建立吗？',
          okTitle: '建立索引',
          cancelTitle: '暂不建立'
        }, (result) => {
          if (result === '建立索引' || result === 'OK' || result === 'ok' || result === true) startBuild();
        });
      } else {
        this.searchMessage = '请点击“建立索引”开始全盘索引';
      }
    },
    buildFileIndex() {
      if (this.indexBusy) return;
      if (!this.filesBridge || !this.filesBridge.buildFileIndexAsync) {
        this.searchMessage = '当前原生组件不支持文件索引';
        return;
      }
      this.indexBusy = true;
      this.searchMessage = '正在建立索引，请稍候...';
      const buildChangeSeq = this.searchChangeSeq;
      this.filesBridge.buildFileIndexAsync().then((status) => {
        this.indexStatus = status || { status: 'ready', entryCount: 0 };
        this.indexStatusLoaded = true;
        this.indexedChangeSeq = buildChangeSeq;
        this.searchResults = [];
        this.searchMatchedCount = 0;
        this.searchTruncated = false;
        this.saveSearchState();
        this.searchMessage = `索引建立完成，共 ${this.indexStatus.entryCount || 0} 项`;
      }).catch((error) => {
        this.searchMessage = '索引建立失败: ' + (error && error.message ? error.message : String(error));
        this.refreshFileIndexStatus(false);
      }).finally(() => { this.indexBusy = false; });
    },
    selectSearchScope(scope) {
      this.searchScope = scope;
      if (scope === 'custom' && !this.customSearchRoot) this.customSearchRoot = this.currentPath;
    },
    editSearchQuery() {
      openKeyboard(this.searchQuery).then((input) => {
        const next = String(input || '').trim();
        // 空输入 = 取消编辑：保留旧关键词，避免误清后还要重敲
        if (!next) return;
        this.searchQuery = next;
        this.runFileSearch();
      }).catch(() => {});
    },
    editCustomSearchRoot() {
      openKeyboard(this.customSearchRoot || this.currentPath).then((input) => {
        const next = String(input || '').trim();
        // 空输入 = 取消：保留旧路径（清空会回落 / 变全盘搜索）
        if (!next) return;
        this.customSearchRoot = next;
      }).catch(() => {});
    },
    parseSizeInput(value) {
      const raw = String(value || '').trim().toUpperCase().replace(/,/g, '');
      if (!raw) return null;
      const match = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*(B|KB|MB|GB|TB)?$/);
      if (!match) return null;
      const units = { B: 1, KB: 1024, MB: 1024 * 1024, GB: 1024 * 1024 * 1024, TB: 1024 * 1024 * 1024 * 1024 };
      return Math.round(Number(match[1]) * (units[match[2] || 'B'] || 1));
    },
    selectSearchSize(mode) {
      this.searchSizeMode = mode;
      if (mode === 'custom' && !this.searchMinSizeText && !this.searchMaxSizeText) this.editSearchMinSize();
    },
    editSearchMinSize() {
      openKeyboard(this.searchMinSizeText).then((input) => {
        this.searchMinSizeText = String(input || '').trim();
      }).catch(() => {});
    },
    editSearchMaxSize() {
      openKeyboard(this.searchMaxSizeText).then((input) => {
        this.searchMaxSizeText = String(input || '').trim();
      }).catch(() => {});
    },
    searchRootPath() {
      if (this.searchScope === 'root') return '/';
      if (this.searchScope === 'userdisk') return '/userdisk';
      if (this.searchScope === 'custom') return this.normalizePath(this.customSearchRoot);
      return this.normalizePath(this.currentPath);
    },
    runFileSearch() {
      if (this.searchBusy) return;
      if (!this.filesBridge || !this.filesBridge.searchFileIndexAsync) {
        this.searchMessage = '当前原生组件不支持索引搜索';
        return;
      }
      if (!this.hasUsableIndex) {
        this.searchMessage = '请先建立索引';
        return;
      }
      const query = String(this.searchQuery || '').trim();
      if (!query) {
        this.searchMessage = '请输入文件名或路径关键词';
        return;
      }
      const sizeBounds = this.searchSizeBounds;
      if (sizeBounds.invalid) {
        this.searchMessage = '大小范围无效，请输入数字或 KB、MB、GB';
        return;
      }
      if (this.searchScope === 'custom' && String(this.customSearchRoot || '').trim().charAt(0) !== '/') {
        this.searchMessage = '自定义目录必须是绝对路径';
        return;
      }
      const root = this.searchRootPath();
      if (!root || root[0] !== '/') {
        this.searchMessage = '搜索目录必须是绝对路径';
        return;
      }
      this.searchBusy = true;
      this.searchMessage = '';
      this.selectedSearchPaths = [];
      this.searchMultiSelectMode = false;
      this.cancelSearchLongPress();
      const startedAt = Date.now();
      this.filesBridge.searchFileIndexAsync({ query, root, type: this.searchType, maxResults: 500, minSizeBytes: sizeBounds.min, maxSizeBytes: sizeBounds.max }).then((response) => {
        this.searchResults = response && Array.isArray(response.results) ? response.results : [];
        this.searchMatchedCount = response && Number(response.matchedCount) || 0;
        this.searchTruncated = !!(response && response.truncated);
        const elapsed = response && Number(response.elapsedMs) || (Date.now() - startedAt);
        this.searchElapsedMs = elapsed;
        const staleText = this.indexIsStale ? '，索引可能已过期' : '';
        this.searchMessage = `找到 ${this.searchMatchedCount} 项，耗时 ${elapsed} ms${staleText}` + (this.searchTruncated ? '，仅显示前 500 项' : '');
      }).catch((error) => {
        this.searchResults = [];
        this.searchMatchedCount = 0;
        this.searchMessage = '搜索失败: ' + (error && error.message ? error.message : String(error));
      }).finally(() => { this.searchBusy = false; });
    },
    getSearchTouchPoint(event) {
      const touches = event && (event.changedTouches || event.touches);
      const touch = touches && touches.length ? touches[0] : null;
      if (!touch) return null;
      const x = Number(touch.pageX !== undefined ? touch.pageX : (touch.clientX !== undefined ? touch.clientX : touch.screenX));
      const y = Number(touch.pageY !== undefined ? touch.pageY : (touch.clientY !== undefined ? touch.clientY : touch.screenY));
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x, y };
    },
    startSearchLongPress(item, event) {
      this.cancelSearchLongPress();
      if (this.searchMultiSelectMode || !item || item.isDir || !item.path) return;
      const point = this.getSearchTouchPoint(event);
      this.searchLongPressStartX = point ? point.x : null;
      this.searchLongPressStartY = point ? point.y : null;
      this.searchLongPressTimer = setTimeout(() => {
        this.searchLongPressTimer = null;
        this.searchMultiSelectMode = true;
        this.selectedSearchPaths = [item.path];
        this.searchSuppressClickUntil = Date.now() + 1000;
        this.searchLongPressActivated = true;
        this.toast('已进入多选模式');
      }, 1500);
    },
    handleSearchLongPressMove(event) {
      if (!this.searchLongPressTimer) return;
      const point = this.getSearchTouchPoint(event);
      if (!point || this.searchLongPressStartX === null || this.searchLongPressStartY === null) {
        this.cancelSearchLongPress();
        return;
      }
      const deltaX = point.x - this.searchLongPressStartX;
      const deltaY = point.y - this.searchLongPressStartY;
      if ((deltaX * deltaX) + (deltaY * deltaY) > 196) this.cancelSearchLongPress();
    },
    cancelSearchLongPress() {
      if (this.searchLongPressTimer) clearTimeout(this.searchLongPressTimer);
      this.searchLongPressTimer = null;
      this.searchLongPressStartX = null;
      this.searchLongPressStartY = null;
      this.searchLongPressActivated = false;
    },
    finishSearchLongPress() {
      // 长按已激活多选时，松手后紧跟的合成 click 要继续吞掉（按多久松都吞），
      // 否则长按 2.5s 以上松手会把刚选中的这一行反选掉
      if (this.searchLongPressActivated) {
        this.searchLongPressActivated = false;
        this.searchSuppressClickUntil = Date.now() + 800;
      }
      this.cancelSearchLongPress();
    },
    onSearchResultClick(item) {
      if (Date.now() < this.searchSuppressClickUntil) return;
      if (this.searchMultiSelectMode) {
        if (!item || item.isDir) return;
        this.toggleSearchResultSelection(item);
        return;
      }
      this.openSearchResultActions(item);
    },
    exitSearchMultiSelectMode() {
      this.cancelSearchLongPress();
      this.searchMultiSelectMode = false;
      this.selectedSearchPaths = [];
      this.searchSuppressClickUntil = 0;
    },
    openSearchResultActions(item) {
      if (!item || !item.path) return;
      this.searchActionItem = item;
      this.showSearchActionModal = true;
    },
    closeSearchActionModal() {
      this.showSearchActionModal = false;
      this.searchActionItem = null;
    },
    openSearchResult(item) {
      if (!item || !item.path) return;
      if (item.isDir) {
        this.locateSearchResult(item);
        return;
      }
      const name = String(item.name || '').toLowerCase();
      if (this.isVideoFile(name)) {
        this.openVideoPlayer(item.path, item.name);
      } else if (item.type === 'text' || name.endsWith('.txt')) {
        $falcon.navTo('tools_reader', {
          path: item.path,
          title: item.name || '',
          initialPath: item.parentPath || this.currentPath,
        });
      } else if (this.filesBridge && this.filesBridge.openFile) {
        this.toast('正在打开: ' + (item.name || item.path));
        this.filesBridge.openFile(item.path);
      } else {
        this.toast('当前文件类型无法直接打开');
      }
    },
    async performSearchResultAction(action) {
      const item = this.searchActionItem;
      this.closeSearchActionModal();
      if (!item) return;
      if (!(await this.searchResultExists(item))) {
        this.toast('文件不存在，建议重建索引');
        return;
      }
      if (action === 'enter' || action === 'locate') this.locateSearchResult(item);
      else if (action === 'open') this.openSearchResult(item);
    },
    isSearchResultSelected(item) {
      return !!(item && this.selectedSearchPaths.indexOf(item.path) >= 0);
    },
    toggleSearchResultSelection(item) {
      if (!item || item.isDir || !item.path) return;
      const index = this.selectedSearchPaths.indexOf(item.path);
      if (index >= 0) this.selectedSearchPaths.splice(index, 1);
      else this.selectedSearchPaths.push(item.path);
    },
    toggleSearchSelectAll() {
      const files = (this.searchResults || []).filter((item) => item && !item.isDir && item.path);
      if (!files.length) {
        this.toast('当前结果没有可卸载的文件');
        return;
      }
      this.selectedSearchPaths = this.allSearchResultsSelected ? [] : files.map((item) => item.path);
    },
    shellEscape(value) {
      return String(value || '').replace(/["\\$`]/g, '\\$&');
    },
    async runSearchShellCommand(command) {
      if (!this.shell || !this.shell.exec) return { code: -1, output: '' };
      try {
        const result = typeof this.shell.execAsync === 'function'
          ? await this.shell.execAsync(command)
          : this.shell.exec(command);
        if (result && typeof result === 'object') {
          return { code: Number(result.code), output: String(result.output || '') };
        }
        return { code: 0, output: result === undefined || result === null ? '' : String(result) };
      } catch (e) {
        return { code: -1, output: e && e.message ? e.message : String(e) };
      }
    },
    async searchResultExists(item) {
      if (!item || !item.path) return false;
      if (!this.shell || !this.shell.exec) return true;
      const quotedPath = '"' + this.shellEscape(item.path) + '"';
      const result = await this.runSearchShellCommand('test -e ' + quotedPath + ' || test -L ' + quotedPath);
      if (result.code < 0) return true;
      return result.code === 0;
    },
    async tryUninstallAmrApp(item) {
      if (!item || !this.isAmrFile(item.name)) return { attempted: false, success: false };
      if (!this.shell || !this.shell.exec) return { attempted: true, success: false, reason: 'Shell unavailable' };
      try {
        const manifestResult = await this.runSearchShellCommand('unzip -p "' + this.shellEscape(item.path) + '" manifest.json');
        if (manifestResult.code !== 0) return { attempted: true, success: false, reason: 'Invalid package' };
        const manifest = JSON.parse(manifestResult.output);
        const appid = manifest && String(manifest.appid || '').trim();
        if (!/^[0-9]{6,20}$/.test(appid) || appid === '8001687764241341') {
          return { attempted: true, success: false, reason: 'Protected or invalid app id' };
        }
        const uninstallResult = await this.runSearchShellCommand('miniapp_cli uninstall "' + this.shellEscape(appid) + '"');
        const retMatch = uninstallResult.output.match(/"ret"\s*:\s*(-?\d+)/);
        const success = uninstallResult.code === 0 && (!retMatch || Number(retMatch[1]) === 0);
        return { attempted: true, success, appid, reason: success ? '' : uninstallResult.output };
      } catch (e) {
        return { attempted: true, success: false, reason: e && e.message ? e.message : String(e) };
      }
    },
    deleteSearchTarget(item) {
      if (!item || !item.path || !this.filesBridge || !this.filesBridge.fsAction) return false;
      try {
        const result = this.filesBridge.fsAction({ cmd: 'rm', path: item.path });
        return result === true || !!(result && typeof result === 'object' && Number(result.code) === 0);
      } catch (e) {
        return false;
      }
    },
    yieldSearchUi() {
      return new Promise((resolve) => setTimeout(resolve, 0));
    },
    getSelectedSearchTargets() {
      return (this.searchResults || []).filter((item) => item && !item.isDir && this.selectedSearchPaths.indexOf(item.path) >= 0);
    },
    openSearchUninstallModal() {
      if (this.searchUninstallBusy) return;
      const targets = this.getSelectedSearchTargets();
      if (!targets.length) {
        this.toast('请先选择要卸载的文件');
        return;
      }
      this.showSearchUninstallModal = true;
    },
    closeSearchUninstallModal() {
      this.showSearchUninstallModal = false;
    },
    async confirmSearchUninstall() {
      if (this.searchUninstallBusy) return;
      const targets = this.getSelectedSearchTargets();
      this.showSearchUninstallModal = false;
      if (!targets.length) return;
      this.searchUninstallBusy = true;
      const removedPaths = [];
      let appCount = 0;
      let failed = 0;
      try {
        for (let i = 0; i < targets.length; i++) {
          const item = targets[i];
          const uninstall = await this.tryUninstallAmrApp(item);
          if (uninstall.attempted && !uninstall.success) {
            failed += 1;
            continue;
          }
          if (uninstall.success) appCount += 1;
          if (this.deleteSearchTarget(item)) removedPaths.push(item.path);
          else failed += 1;
          if ((i + 1) % 8 === 0) await this.yieldSearchUi();
        }

        this.selectedSearchPaths = [];
        this.searchMultiSelectMode = false;
        if (removedPaths.length) {
          this.markSearchIndexStale();
          this.searchResults = this.searchResults.filter((item) => removedPaths.indexOf(item.path) < 0);
          this.searchMatchedCount = Math.max(0, this.searchMatchedCount - removedPaths.length);
        }

        if (appCount || removedPaths.length) {
          let message = appCount ? `已卸载 ${appCount} 个应用` : '';
          if (removedPaths.length) message += `${message ? '，' : ''}已删除 ${removedPaths.length} 个文件`;
          if (failed) message += `，${failed} 项失败`;
          this.toast(message);
        } else {
          this.toast('卸载失败，安装包已保留');
        }
      } finally {
        this.searchUninstallBusy = false;
      }
    },
    locateSearchResult(item) {
      if (!item || !item.path) return;
      // 父目录优先用索引回传的 parentPath，缺失时从完整路径现推，绝不回落到 /
      const parentFromPath = String(item.path).split('/').slice(0, -1).join('/') || '/';
      const targetPath = this.normalizePath(item.isDir ? item.path : (item.parentPath || parentFromPath));
      const targetName = item.isDir ? '' : String(item.name || item.path.split('/').pop() || '');

      if (!Array.isArray(this.dirWindows) || this.dirWindows.length === 0) this.initDirWindows();
      let activeIndex = this.dirWindows.findIndex((window) => window && window.id === this.activeDirId);
      if (activeIndex < 0 && this.dirWindows.length > 0) {
        activeIndex = 0;
        this.activeDirId = this.dirWindows[0].id;
      }
      if (activeIndex < 0) {
        const id = String(Date.now());
        this.dirWindows = [{ id, path: targetPath, hist: [targetPath], hi: 0 }];
        this.activeDirId = id;
      } else {
        this.dirWindows[activeIndex].path = targetPath;
      }

      this.currentPath = targetPath;
      this.currentTab = 'files';
      this.navPush(targetPath);
      this.refreshFiles(targetName);
    },
    getTagText(type) {
      const map = { 'folder':'目录', 'text':'文档', 'img':'图片', 'video':'视频', 'arm':'应用', 'file':'文件' };
      return map[type] || '文件';
    },
    // 操作图标（SVG 手绘 → rsvg-convert 96px PNG，res/imgs/files_ic_*）
    icn(name) {
      const map = {
        search: require('./src/res/imgs/files_ic2_search.png'),
        folderTop: require('./src/res/imgs/files_ic2_folder_top.png'),
        close: require('./src/res/imgs/files_ic2_close.png'),
        up: require('./src/res/imgs/files_ic2_up.png'),
        home: require('./src/res/imgs/files_ic2_home.png'),
        play: require('./src/res/imgs/files_ic2_play.png'),
        book: require('./src/res/imgs/files_ic2_book.png'),
        install: require('./src/res/imgs/files_ic2_install.png'),
        image: require('./src/res/imgs/files_ic2_image.png'),
        edit: require('./src/res/imgs/files_ic2_edit.png'),
        copy: require('./src/res/imgs/files_ic2_copy.png'),
        cut: require('./src/res/imgs/files_ic2_cut.png'),
        del: require('./src/res/imgs/files_ic2_del.png'),
        filePlus: require('./src/res/imgs/files_ic2_file_plus.png'),
        folderPlus: require('./src/res/imgs/files_ic2_folder_plus.png'),
        paste: require('./src/res/imgs/files_ic2_paste.png'),
        pasteBar: require('./src/res/imgs/files_ic2_paste_bar.png'),
        plus: require('./src/res/imgs/files_ic2_plus.png'),
        tabFolder: require('./src/res/imgs/files_ic2_tab_folder.png'),
        closeTab: require('./src/res/imgs/files_ic2_close.png'),
        back: require('./src/res/imgs/files_ic2_back.png'),
        forward: require('./src/res/imgs/files_ic2_forward.png'),
        refresh: require('./src/res/imgs/files_ic2_refresh.png'),
        sort: require('./src/res/imgs/files_ic2_sort.png'),
      };
      return map[name] || '';
    },
    // 类型标签图标（无底色，彩色线条直接上深色面）
    getTagIcon(type) {
      const map = {
        folder: require('./src/res/imgs/files_ic2_tag_folder.png'),
        text: require('./src/res/imgs/files_ic2_tag_doc.png'),
        img: require('./src/res/imgs/files_ic2_tag_img.png'),
        video: require('./src/res/imgs/files_ic2_tag_video.png'),
        arm: require('./src/res/imgs/files_ic2_tag_arm.png'),
        file: require('./src/res/imgs/files_ic2_tag_file.png'),
      };
      return map[type] || map.file;
    },
    getActionText(file) {
      return file && (file.type === 'folder' || file.is_dir) ? '进入目录' : '打开文件';
    }
  }
}
</script>

<style scoped lang="less">
/* ============ Android 16 / Material 3 Expressive 深色 · 超宽矮屏（966×260）单栏布局 ============
   布局：顶栏(模式+页签横条+窗口操作) / 路径行 / 全宽列表 / 底部操作坞——砍掉左竖栏与右侧栏，宽度全给列表
   surface 色阶: #101013(底) #16161a(坞) #1e1e22(卡) #232327(高) #2a2a2e(弹窗)
   primary #a9c7e8 / on-primary #16293d / secondary-container #38414c on #d9e2ec（选中=tonal 填充）
   outline-variant #4a4d52 / on-surface #e4e2e6 / variant #bfc1c6 / #9a9aa0
   error #7a2822 / on #f5d5d2 / 文字 #f2a9a3
   注意: :active 只改背景色，全页零 transition（伪类回滚+过渡=卡透明事故教训） */

.app {
  width: 100%;
  height: 100%;
  background-color: #101013;
  overflow: hidden;
}

/* —— 顶栏：Win11 标签带（整条深色，页签贴下缘，激活页签上浮成内容色） —— */
.tabband {
  flex-direction: row;
  align-items: center;
  height: 42px;
  background-color: #16161a;
  padding-left: 8px;
  padding-right: 8px;
}
.tb-iconbtn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
}
.tb-iconbtn:active { background-color: #2a2a2e; }
.tb-ic-lg { width: 17px; height: 17px; }
.tab-add { margin-left: 4px; }

/* 页签：激活=内容色上浮+上圆角，非激活=透明 */
.tab-strip { flex: 1; height: 42px; margin-left: 8px; }
.tab-strip-inner { flex-direction: row; align-items: center; }
.tab {
  flex-direction: row;
  align-items: center;
  height: 36px;
  padding-left: 12px;
  padding-right: 14px;
  margin-right: 4px;
  margin-top: 6px;
  border-top-left-radius: 8px;
  border-top-right-radius: 8px;
  background-color: transparent;
}
.tab:active { background-color: #232327; }
.tab-active { background-color: #101013; }
.tab-ic { width: 14px; height: 14px; margin-right: 6px; }
.tab-txt { color: #9a9aa0; font-size: 12px; lines: 1; }
.tab-txt-active { color: #e4e2e6; font-weight: bold; }

/* —— 文件页主体 —— */
.files-page { flex: 1; }

/* 选取模式提示条（v2.0.52 apps_rccws 选附件入口） */
.pick-hint { margin-top: 6px; margin-left: 10px; margin-right: 10px; border-radius: 8px;
            background-color: #3a3833; padding: 6px 12px; }
.pick-hint-txt { color: #e8e4dd; font-size: 12px; }
/* v2.0.53 选取模式提示：底部操作坞内靠右（原 .pick-hint 顶部横幅已移除） */
.dock-pick-hint { margin-left: auto; margin-right: 4px; background-color: #3a3833;
                  border-radius: 8px; padding: 4px 10px; }
.dock-pick-hint-txt { color: #e8e4dd; font-size: 11px; }

/* 路径行：左 前进/后退/刷新/上级 图标钮 + 小圆角地址栏 + 右 根目录/排序/粘贴 */
.path-row {
  flex-direction: row;
  align-items: center;
  height: 32px;
  margin-top: 6px;
  padding-left: 10px;
  padding-right: 10px;
}
.nav-ic-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-right: 6px;
}
.nav-ic-btn:active { background-color: #2f2f36; }
.nav-ic { width: 16px; height: 16px; }
.path-box {
  flex: 1;
  height: 32px;
  background-color: #232327;
  border-radius: 8px;
  justify-content: center;
  padding-left: 12px;
  padding-right: 12px;
  margin-right: 6px;
}
.path-txt { color: #e4e2e6; font-size: 12px; lines: 1; text-overflow: ellipsis; font-family: monospace; }
.sort-btn {
  flex-direction: row;
  height: 28px;
  border-radius: 8px;
  border-width: 1px;
  border-color: #4a4d52;
  justify-content: center;
  align-items: center;
  padding-left: 10px;
  padding-right: 10px;
  margin-right: 6px;
}
.sort-btn:active { background-color: #2f2f36; }
.sort-btn-txt { color: #a9c7e8; font-size: 11px; font-weight: bold; margin-left: 4px; }

/* 小按钮 = M3 outlined pill */
.mini-btn {
  flex-direction: row;
  height: 32px;
  background-color: transparent;
  padding-left: 14px;
  padding-right: 14px;
  border-radius: 16px;
  margin-left: 8px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: #4a4d52;
}
.mini-btn:active { background-color: #232327; }
.mini-btn-txt { color: #a9c7e8; font-size: 12px; font-weight: bold; }
/* 强调按钮 = M3 filled */
.highlight-btn { background-color: #a9c7e8; border-color: transparent; }
.highlight-btn:active { background-color: #d9e2ec; }
.highlight-txt { color: #16293d; }

/* —— 全宽列表：行高 30px —— */
.file-scroller { flex: 1; margin-top: 6px; padding-left: 10px; padding-right: 10px; }
.file-item {
  flex-direction: row;
  align-items: center;
  height: 30px;
  padding-left: 10px;
  padding-right: 14px;
  border-radius: 10px;
  margin-bottom: 2px;
}
.file-item:active { background-color: #1e1e22; }
.file-selected { background-color: #38414c; }

/* 类型图标 = 彩色线条，无底（直接上深色面） */
.tag-ic { width: 18px; height: 18px; margin-right: 10px; }

.file-name { color: #e4e2e6; font-size: 13px; flex: 1; lines: 1; text-overflow: ellipsis; }
.text-selected { color: #d9e2ec; font-weight: bold; }
.file-size { color: #9a9aa0; font-size: 11px; width: 70px; text-align: right; font-family: monospace; }

/* —— 底部操作坞：高 50px，选中名 + 一排动作 pill（横滑） —— */
.dock {
  flex-direction: row;
  align-items: center;
  height: 50px;
  background-color: #16161a;
  padding-left: 12px;
  padding-right: 10px;
}
.dock-actions { flex: 1; height: 32px; }
.dock-actions-inner { flex-direction: row; align-items: center; }
.dock-actions-static { flex-direction: row; align-items: center; }
.dock-btn {
  flex-direction: row;
  height: 32px;
  border-radius: 16px;
  border-width: 1px;
  border-color: #4a4d52;
  background-color: transparent;
  justify-content: center;
  align-items: center;
  padding-left: 14px;
  padding-right: 14px;
  margin-right: 8px;
}
.dock-btn:active { background-color: #232327; }
.dock-btn-txt { color: #a9c7e8; font-size: 12px; font-weight: bold; lines: 1; }
.dock-ic { width: 15px; height: 15px; margin-right: 5px; }
.dock-btn-txt-dark { color: #16293d; }
.dock-btn-primary { background-color: #a9c7e8; border-color: transparent; }
.dock-btn-primary:active { background-color: #d9e2ec; }
.dock-btn-tonal { background-color: #38414c; border-color: transparent; }
.dock-btn-tonal:active { background-color: #4a5563; }
.dock-btn-txt-light { color: #d9e2ec; }
.dock-btn-red { background-color: #4d201b; border-color: transparent; }
.dock-btn-red:active { background-color: #7a2822; }
.red-text { color: #f2a9a3; }
.btn-disabled { opacity: 0.35; }
.text-disabled { color: #6e6e73; }

/* —— 图片预览浮层 —— */
.preview-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.78);
  align-items: center;
  justify-content: center;
}
.preview-img {
  width: 760px;
  height: 200px;
  border-radius: 20px;
  background-color: #1e1e22;
}

/* —— 对话框：M3 签名式 = 28px 圆角 + 右对齐文字按钮 —— */
.confirm-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.6);
  align-items: center;
  justify-content: center;
}
.confirm-box {
  width: 340px;
  background-color: #2a2a2e;
  border-radius: 28px;
  padding: 20px;
}
.confirm-title {
  color: #e4e2e6;
  font-size: 17px;
  font-weight: bold;
}
.confirm-msg {
  color: #bfc1c6;
  font-size: 12px;
  margin-top: 12px;
  lines: 2;
  text-overflow: ellipsis;
}
.confirm-actions {
  flex-direction: row;
  justify-content: flex-end;
  margin-top: 18px;
}
.confirm-btn {
  height: 38px;
  border-radius: 19px;
  padding-left: 18px;
  padding-right: 18px;
  background-color: transparent;
  align-items: center;
  justify-content: center;
  margin-left: 8px;
}
.confirm-btn:active { background-color: #333338; }
.confirm-btn-danger:active { background-color: rgba(122,40,34,0.35); }
.confirm-btn-text {
  color: #a9c7e8;
  font-size: 12px;
  font-weight: bold;
}
.confirm-btn-danger-text { color: #f2a9a3; }

/* —— 搜索页（全宽） —— */
.panel-search {
  flex: 1;
  height: 100%;
  background-color: #101013;
  overflow: hidden;
}
.search-page-scroller { flex: 1; }
.search-page-content { padding: 8px 16px 16px 16px; }
.search-toolbar { flex-direction: row; align-items: center; margin-bottom: 10px; }
.search-query-box { flex: 1; background-color: #232327; padding: 8px 14px; border-radius: 16px; margin-right: 10px; }
.search-query-text { color: #6e6e73; font-size: 11px; lines: 1; text-overflow: ellipsis; }
.search-query-active { color: #e4e2e6; }
.search-section-label { margin-top: 2px; margin-bottom: 6px; }
.search-section-label-tight { margin-top: 10px; }
.search-section-title { color: #bfc1c6; font-size: 11px; font-weight: bold; }

/* 筛选项 = M3 filter chips：未选描边、选中 tonal */
.search-segment-row { flex-direction: row; margin-bottom: 8px; flex-wrap: wrap; }
.search-type-row { margin-bottom: 6px; }
.search-size-row { margin-bottom: 6px; }
.search-segment {
  background-color: transparent;
  padding: 6px 14px;
  border-radius: 16px;
  margin-right: 8px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: #4a4d52;
}
.search-segment:active { background-color: #232327; }
.search-segment-active { background-color: #38414c; border-color: transparent; }
.search-segment-text { color: #bfc1c6; font-size: 11px; font-weight: bold; }
.search-segment-text-active { color: #d9e2ec; }

.search-custom-row { flex-direction: row; margin-bottom: 8px; }
.search-custom-path { flex: 1; background-color: #1e1e22; padding: 7px 12px; border-radius: 12px; border-width: 1px; border-color: #4a4d52; }
.search-custom-path-text { color: #e4e2e6; font-size: 11px; lines: 1; text-overflow: ellipsis; font-family: monospace; }
.search-size-custom-row { margin-top: -2px; margin-bottom: 8px; }
.search-size-input { flex: 1; margin-right: 8px; }
.search-size-input:last-child { margin-right: 0; }

/* 索引状态卡 */
.search-index-row { flex-direction: row; align-items: center; background-color: #1e1e22; padding: 10px 14px; border-radius: 16px; margin-bottom: 8px; }
.search-index-copy { flex: 1; }
.search-index-title { color: #e4e2e6; font-size: 11px; font-weight: bold; }
.search-index-subtitle { color: #9a9aa0; font-size: 10px; margin-top: 3px; lines: 2; text-overflow: ellipsis; }
.search-message-row { margin-top: 2px; margin-bottom: 8px; }
.search-message-text { color: #9a9aa0; font-size: 10px; lines: 2; text-overflow: ellipsis; }

/* 多选操作条 */
.search-bulk-row { flex-direction: row; align-items: center; margin-bottom: 8px; }
.search-selected-count { color: #9a9aa0; font-size: 10px; margin-left: 10px; margin-right: 10px; }

/* 结果列表 */
.search-results-list { }
.search-result-row { flex-direction: row; align-items: center; padding: 8px 10px; border-radius: 10px; margin-bottom: 2px; }
.search-result-row:active { background-color: #1e1e22; }
.search-result-selected { background-color: #38414c; }
.search-select-box { width: 28px; height: 24px; border-radius: 12px; align-items: center; justify-content: center; background-color: transparent; border-width: 1px; border-color: #4a4d52; margin-right: 10px; }
.search-select-text { color: #9a9aa0; font-size: 14px; }
.search-select-active { color: #a9c7e8; }
.search-result-copy { flex: 1; }
.search-result-name { color: #e4e2e6; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.search-result-path { color: #9a9aa0; font-size: 10px; lines: 1; text-overflow: ellipsis; margin-top: 2px; font-family: monospace; }
.search-result-size { margin-left: 10px; }
.search-empty-row { padding-top: 12px; padding-bottom: 12px; align-items: center; }
.search-empty-text { color: #6e6e73; font-size: 11px; }

/* 搜索动作/卸载弹窗 = 同 M3 对话框语言 */
.search-action-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.6);
  align-items: center;
  justify-content: center;
}
.search-action-box {
  width: 230px;
  background-color: #2a2a2e;
  border-radius: 28px;
  padding: 16px;
}
.search-action-title {
  color: #e4e2e6;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: 12px;
  lines: 1;
  text-overflow: ellipsis;
}
.search-action-message {
  color: #bfc1c6;
  font-size: 11px;
  lines: 2;
  margin-bottom: 12px;
}
.search-action-btn {
  height: 40px;
  border-radius: 20px;
  background-color: transparent;
  border-width: 1px;
  border-color: #4a4d52;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}
.search-action-btn:active { background-color: #333338; }
.search-action-text {
  color: #a9c7e8;
  font-size: 11px;
  font-weight: bold;
}
.search-uninstall-btn {
  background-color: #7a2822;
  border-color: transparent;
}
.search-uninstall-btn:active { background-color: #96352e; }
.search-uninstall-txt {
  color: #f5d5d2;
}
.search-uninstall-box {
  width: 260px;
}
</style>
