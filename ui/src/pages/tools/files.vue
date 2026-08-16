<template>
  <div class="app" :class="compactPortrait ? 'y07-portrait-page' : ''">
    <div class="panel-files" :class="y07Classes('panel-files')">
      <!-- 目录窗口竖栏 -->
      <div class="dirbar" :class="y07Classes('dirbar')">
        <div class="dirbar-top" :class="y07Classes('dirbar-top')">
          <div class="dirbar-btn" @click="toggleMainTab" :class="y07Classes('dirbar-btn')"><text class="dirbar-btn-txt" :class="y07Classes('dirbar-btn-txt')">{{ currentTab === 'search' ? '文件' : '搜索' }}</text></div>
          <div class="dirbar-btn" @click="cloneActiveDirWindow" :class="y07Classes('dirbar-btn')"><text class="dirbar-btn-txt" :class="y07Classes('dirbar-btn-txt')">新建窗口</text></div>
          <div class="dirbar-btn" @click="closeActiveDirWindow" :class="y07Classes('dirbar-btn')"><text class="dirbar-btn-txt" :class="y07Classes('dirbar-btn-txt')">关闭此页</text></div>
        </div>
        <scroller class="dirbar-list" :class="y07Classes('dirbar-list')">
          <div v-for="w in dirWindows" :key="w.id"
               :class="['dirbar-item', activeDirId === w.id ? 'dirbar-item-active' : '']"
               @click="switchDirWindow(w.id)">
            <text :class="['dirbar-item-txt', activeDirId === w.id ? 'dirbar-item-txt-active' : '']">{{ getDirLabel(w.path) }}</text>
          </div>
          <div style="height: 40px;"></div>
        </scroller>
      </div>

      <!-- 左侧列表区 -->
      <div v-show="currentTab === 'files'" class="file-list-area" :class="y07Classes('file-list-area')">
        <div class="list-header" :class="y07Classes('list-header')">
          <div class="path-box" @click="editCurrentPath" :class="y07Classes('path-box')">
            <text class="path-txt" :class="y07Classes('path-txt')">{{ currentPath }}</text>
          </div>
          <div class="nav-mini-btns" :class="y07Classes('nav-mini-btns')">
            <div class="mini-btn" @click="navRoot" :class="y07Classes('mini-btn')"><text class="mini-btn-txt" :class="y07Classes('mini-btn-txt')">根目录</text></div>
            <div class="mini-btn" @click="navUp" :class="y07Classes('mini-btn')"><text class="mini-btn-txt" :class="y07Classes('mini-btn-txt')">上一级</text></div>
          </div>
        </div>

        <scroller class="file-scroller" :class="y07Classes('file-scroller')">
          <div v-for="(item, index) in fileList" :key="index"
               :class="['file-item', selectedFile === item ? 'file-selected' : '']"
               @click="onFileClick(item)">
            <div :class="['type-tag', 'tag-' + item.type]">
              <text class="tag-txt" :class="y07Classes('tag-txt')">{{ getTagText(item.type) }}</text>
            </div>
            <text :class="['file-name', selectedFile === item ? 'text-selected' : '']">{{ item.name }}</text>
            <text class="file-size" :class="y07Classes('file-size')">{{ item.size }}</text>
          </div>
          <div style="height: 40px;"></div>
        </scroller>
      </div>

      <!-- 右侧操作区 (整体可滚动，避免矮屏遮挡按钮) -->
      <div class="file-action-shell" :class="y07Classes('file-action-shell')">
        <scroller class="file-action-area" scroll-y="true" :class="y07Classes('file-action-area')">
          <div class="file-action-inner" :class="y07Classes('file-action-inner')">
            <div v-if="selectedFile" class="action-content" :class="y07Classes('action-content')">
              <text class="sel-info" :class="y07Classes('sel-info')">已选: {{ selectedFile.name }}</text>
              <text v-if="clipboard" class="clip-info" :class="y07Classes('clip-info')">{{ clipboard.type === 'cut' ? '剪切' : '复制' }}: {{ clipboard.name }}</text>

              <div v-if="canOpenFile(selectedFile)" class="big-btn primary" @click="handleOpenFile(selectedFile)" :class="y07Classes('big-btn primary')">
                <text class="big-btn-text" :class="y07Classes('big-btn-text')">▶ {{ getActionText(selectedFile) }}</text>
              </div>

              <div v-if="canOpenWithReader(selectedFile)" class="big-btn secondary" style="margin-top: 8px;" @click="openWithReader(selectedFile)" :class="y07Classes('big-btn secondary')">
                <text class="big-btn-text" :class="y07Classes('big-btn-text')">用小说阅读器打开</text>
              </div>

              <div v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isAmrFile(selectedFile.name)" class="big-btn" style="margin-top: 8px; background-color: #0A84FF;" @click="installAmr(selectedFile)" :class="y07Classes('big-btn')">
                <text class="big-btn-text" style="color: #FFFFFF;" :class="y07Classes('big-btn-text')">安装</text>
              </div>

              <image v-if="selectedFile.type !== 'folder' && !selectedFile.is_dir && isImageFile(selectedFile.name)" class="image-preview" :src="getImagePreviewUrl(selectedFile)" resize="contain" :class="y07Classes('image-preview')"></image>

              <div class="btn-grid" style="margin-top: 12px;" :class="y07Classes('btn-grid')">
                <div class="square-btn" @click="actionRename" :class="y07Classes('square-btn')"><text class="sq-text" :class="y07Classes('sq-text')">重命名</text></div>
                <div class="square-btn red-btn" @click="actionDelete" :class="y07Classes('square-btn red-btn')"><text class="sq-text red-text" :class="y07Classes('sq-text red-text')">删除</text></div>
              </div>

              <div class="btn-grid" style="margin-top: 8px;" :class="y07Classes('btn-grid')">
                <div class="square-btn" @click="actionCopy" :class="y07Classes('square-btn')"><text class="sq-text" :class="y07Classes('sq-text')">复制</text></div>
                <div class="square-btn" @click="actionCut" :class="y07Classes('square-btn')"><text class="sq-text" :class="y07Classes('sq-text')">剪切</text></div>
              </div>
            </div>

            <div v-else class="empty-tip" :class="y07Classes('empty-tip')">
              <text class="tip-text" :class="y07Classes('tip-text')">请在左侧选择文件</text>
            </div>
          </div>
        </scroller>
        <div class="global-actions" :class="y07Classes('global-actions')">
          <div class="square-btn" @click="actionNewFile" :class="y07Classes('square-btn')"><text class="sq-text" :class="y07Classes('sq-text')">+ 文件</text></div>
          <div class="square-btn" @click="actionNewDir" :class="y07Classes('square-btn')"><text class="sq-text" :class="y07Classes('sq-text')">+ 文件夹</text></div>
          <div :class="['square-btn', canPaste ? '' : 'btn-disabled']" @click="actionPaste">
            <text :class="['sq-text', canPaste ? '' : 'text-disabled']">粘贴</text>
          </div>
        </div>
      </div>

      <!-- 搜索页 -->
      <div v-show="currentTab === 'search'" class="panel-search" :class="y07Classes('panel-search')">
        <scroller class="search-page-scroller" scroll-y="true" scroll-direction="vertical" show-scrollbar="true" :class="y07Classes('search-page-scroller')">
          <div class="search-page-content" :class="y07Classes('search-page-content')">
            <div class="search-toolbar" :class="y07Classes('search-toolbar')">
              <div class="search-query-box" @click="editSearchQuery" :class="y07Classes('search-query-box')">
                <text :class="['search-query-text', searchQuery ? 'search-query-active' : '']">{{ searchQuery || '输入文件名或路径关键词' }}</text>
              </div>
              <div :class="['mini-btn', searchBusy || !hasUsableIndex ? 'btn-disabled' : 'highlight-btn']" @click="runFileSearch">
                <text :class="['mini-btn-txt', searchBusy || !hasUsableIndex ? 'text-disabled' : 'highlight-txt']">{{ searchBusy ? '搜索中' : '搜索' }}</text>
              </div>
            </div>

            <div class="search-section-label" :class="y07Classes('search-section-label')"><text class="search-section-title" :class="y07Classes('search-section-title')">搜索范围</text></div>
            <div class="search-segment-row" :class="y07Classes('search-segment-row')">
              <div v-for="scope in searchScopeOptions" :key="scope.id"
                   :class="['search-segment', searchScope === scope.id ? 'search-segment-active' : '']"
                   @click="selectSearchScope(scope.id)">
                <text :class="['search-segment-text', searchScope === scope.id ? 'search-segment-text-active' : '']">{{ scope.label }}</text>
              </div>
            </div>
            <div v-if="searchScope === 'custom'" class="search-custom-row" :class="y07Classes('search-custom-row')">
              <div class="search-custom-path" @click="editCustomSearchRoot" :class="y07Classes('search-custom-path')">
                <text class="search-custom-path-text" :class="y07Classes('search-custom-path-text')">{{ customSearchRoot || '输入绝对路径' }}</text>
              </div>
            </div>

            <div class="search-section-label search-section-label-tight" :class="y07Classes('search-section-label search-section-label-tight')"><text class="search-section-title" :class="y07Classes('search-section-title')">结果类型</text></div>
            <div class="search-segment-row search-type-row" :class="y07Classes('search-segment-row search-type-row')">
              <div v-for="filter in searchTypeOptions" :key="filter.id"
                   :class="['search-segment', searchType === filter.id ? 'search-segment-active' : '']"
                   @click="searchType = filter.id">
                <text :class="['search-segment-text', searchType === filter.id ? 'search-segment-text-active' : '']">{{ filter.label }}</text>
              </div>
            </div>

            <div class="search-section-label search-section-label-tight" :class="y07Classes('search-section-label search-section-label-tight')"><text class="search-section-title" :class="y07Classes('search-section-title')">大小筛选</text></div>
            <div class="search-segment-row search-size-row" :class="y07Classes('search-segment-row search-size-row')">
              <div v-for="filter in searchSizeOptions" :key="filter.id"
                   :class="['search-segment', searchSizeMode === filter.id ? 'search-segment-active' : '']"
                   @click="selectSearchSize(filter.id)">
                <text :class="['search-segment-text', searchSizeMode === filter.id ? 'search-segment-text-active' : '']">{{ filter.label }}</text>
              </div>
            </div>
            <div v-if="searchSizeMode === 'custom'" class="search-custom-row search-size-custom-row" :class="y07Classes('search-custom-row search-size-custom-row')">
              <div class="search-custom-path search-size-input" @click="editSearchMinSize" :class="y07Classes('search-custom-path search-size-input')">
                <text class="search-custom-path-text" :class="y07Classes('search-custom-path-text')">最小 {{ searchMinSizeText || '不限' }}</text>
              </div>
              <div class="search-custom-path search-size-input" @click="editSearchMaxSize" :class="y07Classes('search-custom-path search-size-input')">
                <text class="search-custom-path-text" :class="y07Classes('search-custom-path-text')">最大 {{ searchMaxSizeText || '不限' }}</text>
              </div>
            </div>

            <div class="search-index-row" :class="y07Classes('search-index-row')">
              <div class="search-index-copy" :class="y07Classes('search-index-copy')">
                <text class="search-index-title" :class="y07Classes('search-index-title')">{{ indexStatusLabel }}</text>
                <text class="search-index-subtitle" :class="y07Classes('search-index-subtitle')">{{ indexStatusDetail }}</text>
              </div>
              <div :class="['mini-btn', indexBusy ? 'btn-disabled' : 'highlight-btn']" @click="buildFileIndex">
                <text :class="['mini-btn-txt', indexBusy ? 'text-disabled' : 'highlight-txt']">{{ indexBusy ? '建立中' : '建立索引' }}</text>
              </div>
            </div>

            <div v-if="searchMessage" class="search-message-row" :class="y07Classes('search-message-row')"><text class="search-message-text" :class="y07Classes('search-message-text')">{{ searchMessage }}</text></div>

            <div v-if="searchMultiSelectMode" class="search-bulk-row" :class="y07Classes('search-bulk-row')">
              <div :class="['mini-btn', searchSelectableCount ? 'highlight-btn' : 'btn-disabled']" @click="toggleSearchSelectAll">
                <text :class="['mini-btn-txt', searchSelectableCount ? 'highlight-txt' : 'text-disabled']">{{ allSearchResultsSelected ? '取消全选' : '全选文件' }}</text>
              </div>
              <text class="search-selected-count" :class="y07Classes('search-selected-count')">已选 {{ selectedSearchPaths.length }} 项</text>
              <div :class="['mini-btn', selectedSearchPaths.length ? 'search-uninstall-btn' : 'btn-disabled']" @click="openSearchUninstallModal">
                <text :class="['mini-btn-txt', selectedSearchPaths.length ? 'search-uninstall-txt' : 'text-disabled']">卸载所选</text>
              </div>
              <div class="mini-btn" @click="exitSearchMultiSelectMode" :class="y07Classes('mini-btn')"><text class="mini-btn-txt" :class="y07Classes('mini-btn-txt')">退出多选</text></div>
            </div>

            <div class="search-results-list" :class="y07Classes('search-results-list')">
              <div v-for="(item, index) in searchResults" :key="item.path || index"
                   :class="['search-result-row', isSearchResultSelected(item) ? 'search-result-selected' : '']"
                   @click="onSearchResultClick(item)"
                   @touchstart="startSearchLongPress(item, $event)"
                   @touchmove="handleSearchLongPressMove"
                   @touchend="finishSearchLongPress"
                   @touchcancel="cancelSearchLongPress">
                <div v-if="searchMultiSelectMode && !item.isDir" class="search-select-box" @click.stop="toggleSearchResultSelection(item)" :class="y07Classes('search-select-box')">
                  <text :class="['search-select-text', isSearchResultSelected(item) ? 'search-select-active' : '']">{{ isSearchResultSelected(item) ? '✓' : '○' }}</text>
                </div>
                <div :class="['type-tag', item.isDir ? 'tag-folder' : 'tag-file']">
                  <text class="tag-txt" :class="y07Classes('tag-txt')">{{ item.isDir ? '目录' : '文件' }}</text>
                </div>
                <div class="search-result-copy" :class="y07Classes('search-result-copy')">
                  <text class="search-result-name" :class="y07Classes('search-result-name')">{{ item.name }}</text>
                  <text class="search-result-path" :class="y07Classes('search-result-path')">{{ item.parentPath }}</text>
                </div>
                <text class="file-size search-result-size" :class="y07Classes('file-size search-result-size')">{{ item.size }}</text>
              </div>
              <div v-if="!searchBusy && searchQuery && hasUsableIndex && searchResults.length === 0" class="search-empty-row" :class="y07Classes('search-empty-row')">
                <text class="search-empty-text" :class="y07Classes('search-empty-text')">未找到匹配项</text>
              </div>
            </div>
          </div>
        </scroller>
      </div>
    </div>

    <div v-if="showDeleteModal" class="confirm-mask" :class="y07Classes('confirm-mask')">
      <div class="confirm-box" :class="y07Classes('confirm-box')">
        <text class="confirm-title" :class="y07Classes('confirm-title')">确认删除</text>
        <text class="confirm-msg" :class="y07Classes('confirm-msg')">{{ '确定删除 ' + deleteTargetName + ' 吗？' }}</text>
        <div class="confirm-actions" :class="y07Classes('confirm-actions')">
          <div class="confirm-btn" @click="cancelDeleteModal" :class="y07Classes('confirm-btn')"><text class="confirm-btn-text" :class="y07Classes('confirm-btn-text')">取消</text></div>
          <div class="confirm-btn confirm-btn-danger" @click="confirmDeleteModal" :class="y07Classes('confirm-btn confirm-btn-danger')"><text class="confirm-btn-text confirm-btn-danger-text" :class="y07Classes('confirm-btn-text confirm-btn-danger-text')">删除</text></div>
        </div>
      </div>
    </div>

    <div v-if="showSearchActionModal" class="search-action-mask" @click="closeSearchActionModal" :class="y07Classes('search-action-mask')">
      <div class="search-action-box" :class="y07Classes('search-action-box')">
        <text class="search-action-title" :class="y07Classes('search-action-title')">{{ searchActionItem ? searchActionItem.name : '' }}</text>
        <div class="search-action-btn" @click.stop="performSearchResultAction(searchActionItem && searchActionItem.isDir ? 'enter' : 'locate')" :class="y07Classes('search-action-btn')">
          <text class="search-action-text" :class="y07Classes('search-action-text')">{{ searchActionItem && searchActionItem.isDir ? '进入目录' : '定位到所在目录' }}</text>
        </div>
        <div v-if="!searchActionItem || !searchActionItem.isDir" class="search-action-btn" @click.stop="performSearchResultAction('open')" :class="y07Classes('search-action-btn')">
          <text class="search-action-text" :class="y07Classes('search-action-text')">打开文件</text>
        </div>
        <div class="search-action-btn" @click.stop="closeSearchActionModal" :class="y07Classes('search-action-btn')">
          <text class="search-action-text" :class="y07Classes('search-action-text')">取消</text>
        </div>
      </div>
    </div>

    <div v-if="showSearchUninstallModal" class="search-action-mask" @click="closeSearchUninstallModal" :class="y07Classes('search-action-mask')">
      <div class="search-action-box search-uninstall-box" :class="y07Classes('search-action-box search-uninstall-box')">
        <text class="search-action-title" :class="y07Classes('search-action-title')">卸载确认</text>
        <text class="search-action-message" :class="y07Classes('search-action-message')">将先卸载可识别的 AMR 应用，再删除所选文件。确认继续吗？</text>
        <div class="search-action-btn search-uninstall-btn" @click.stop="confirmSearchUninstall" :class="y07Classes('search-action-btn search-uninstall-btn')">
          <text class="search-action-text search-uninstall-txt" :class="y07Classes('search-action-text search-uninstall-txt')">卸载并删除</text>
        </div>
        <div class="search-action-btn" @click.stop="closeSearchUninstallModal" :class="y07Classes('search-action-btn')">
          <text class="search-action-text" :class="y07Classes('search-action-text')">取消</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import { compactPortraitPageMixin } from '../../res/compact_portrait_page.js';

export default {
  mixins: [compactPortraitPageMixin],
  data() {
    return {
      currentPath: '/userdisk/data',
      initialPath: '',
      selectedFile: null,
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
    this._pageAlive = true;
    this.applyInitialPathOptions();
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    this._bridgeInitTimer = setTimeout(() => {
      this._bridgeInitTimer = null;
      if (this._pageAlive) this.initBridge();
    }, 500);
  },
  beforeDestroy() {
    this._pageAlive = false;
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    this._bridgeInitTimer = null;
    this.cancelSearchLongPress();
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
        this.toast('正在安装: ' + file.name);
      } else {
        this.toast('Shell 模块不可用');
      }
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
        this.searchQuery = String(input || '').trim();
        if (this.searchQuery) this.runFileSearch();
      }).catch(() => {});
    },
    editCustomSearchRoot() {
      openKeyboard(this.customSearchRoot || this.currentPath).then((input) => {
        this.customSearchRoot = String(input || '').trim();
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
    },
    finishSearchLongPress() {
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
      const targetPath = this.normalizePath(item.isDir ? item.path : (item.parentPath || '/'));
      const targetName = item.isDir ? '' : String(item.name || item.path.split('/').pop() || '');

      if (!Array.isArray(this.dirWindows) || this.dirWindows.length === 0) this.initDirWindows();
      let activeIndex = this.dirWindows.findIndex((window) => window && window.id === this.activeDirId);
      if (activeIndex < 0 && this.dirWindows.length > 0) {
        activeIndex = 0;
        this.activeDirId = this.dirWindows[0].id;
      }
      if (activeIndex < 0) {
        const id = String(Date.now());
        this.dirWindows = [{ id, path: targetPath }];
        this.activeDirId = id;
      } else {
        this.dirWindows[activeIndex].path = targetPath;
      }

      this.currentPath = targetPath;
      this.currentTab = 'files';
      this.refreshFiles(targetName);
    },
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
@import "../../styles/y07-portrait.css";

.y07-panel-files { width:936px; height:1994px; flex-direction:column; }
.y07-dirbar { width:936px; height:354px; padding-top:83px; padding-left:42px; padding-right:42px; flex-shrink:0; border-right-width:0; }
.y07-dirbar-top { width:852px; height:125px; flex-direction:row; }
.y07-dirbar-btn { min-height:104px; flex:1; border-radius:20px; margin-left:6px; margin-right:6px; justify-content:center; align-items:center; }
.y07-dirbar-btn-txt { font-size:29px; }
.y07-dirbar-list { width:852px; height:125px; flex-direction:row; }
.y07-dirbar-item { min-width:190px; height:104px; border-radius:20px; margin-right:12px; }
.y07-dirbar-item-txt { font-size:28px; }
.y07-file-list-area { width:936px; flex:1; padding-left:42px; padding-right:42px; padding-bottom:83px; }
.y07-path-box { width:852px; min-height:104px; border-radius:22px; padding-left:24px; padding-right:24px; }
.y07-path-txt { font-size:29px; }
.y07-file-item { width:852px; min-height:125px; padding-left:24px; padding-right:24px; }
.y07-file-name { font-size:34px; }
.y07-file-size { font-size:26px; width:150px; }
.y07-file-action-shell { width:936px; min-height:166px; padding-left:42px; padding-right:42px; padding-bottom:42px; }
.y07-panel-search { width:936px; height:1994px; flex-direction:column; padding-top:83px; padding-left:42px; padding-right:42px; padding-bottom:83px; }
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
  width: 96px;
  background-color: #111115;
  border-right-width: 1px;
  border-right-color: rgba(255,255,255,0.03);
  padding-top: 12px;
  padding-bottom: 12px;
}
.dirbar-top { align-items: center; }
.dirbar-btn {
  width: 76px;
  min-height: 34px;
  background-color: #1C1C22;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  margin-bottom: 8px;
  padding-left: 4px;
  padding-right: 4px;
}
.dirbar-btn:active { background-color: #2C2C30; }
.dirbar-btn-txt { color: #EBEBF5; font-size: 11px; font-weight: bold; lines: 1; text-align: center; }
.dirbar-list { flex: 1; }
.dirbar-item {
  width: 76px;
  min-height: 44px;
  border-radius: 12px;
  justify-content: center;
  align-items: center;
  margin-left: 10px;
  margin-bottom: 8px;
  padding-left: 4px;
  padding-right: 4px;
  background-color: #1C1C22;
  border-width: 1px;
  border-color: transparent;
}
.dirbar-item:active { background-color: #2C2C30; }
.dirbar-item-active { border-color: rgba(30,206,155,0.5); background-color: rgba(30,206,155,0.08); }
.dirbar-item-txt { color: #8E8E93; font-size: 10px; font-weight: bold; lines: 1; text-overflow: ellipsis; text-align: center; }
.dirbar-item-txt-active { color: #1ECE9B; }

.file-list-area { 
  flex: 2.2;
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

/* 搜索页 */
.panel-search {
  flex: 1;
  height: 100%;
  background-color: #0B0B0E;
  overflow: hidden;
}
.search-page-scroller { flex: 1; }
.search-page-content { padding: 12px 16px 16px 16px; }
.search-toolbar { flex-direction: row; align-items: center; margin-bottom: 12px; }
.search-query-box { flex: 1; background-color: #1C1C22; padding: 6px 10px; border-radius: 6px; margin-right: 10px; }
.search-query-text { color: #636366; font-size: 11px; lines: 1; text-overflow: ellipsis; }
.search-query-active { color: #EBEBF5; }
.search-section-label { margin-top: 4px; margin-bottom: 8px; }
.search-section-label-tight { margin-top: 12px; }
.search-section-title { color: #EBEBF5; font-size: 11px; font-weight: bold; }
.search-segment-row { flex-direction: row; margin-bottom: 10px; flex-wrap: wrap; }
.search-type-row { margin-bottom: 8px; }
.search-size-row { margin-bottom: 8px; }
.search-segment { background-color: #1C1C22; padding: 6px 10px; border-radius: 6px; margin-right: 8px; margin-bottom: 6px; border-width: 1px; border-color: transparent; }
.search-segment:active { background-color: #2C2C30; }
.search-segment-active { background-color: rgba(30,206,155,0.12); border-color: rgba(30,206,155,0.25); }
.search-segment-text { color: #8E8E93; font-size: 11px; font-weight: bold; }
.search-segment-text-active { color: #1ECE9B; }
.search-custom-row { flex-direction: row; margin-bottom: 10px; }
.search-custom-path { flex: 1; background-color: #1C1C22; padding: 6px 10px; border-radius: 6px; }
.search-custom-path-text { color: #EBEBF5; font-size: 11px; lines: 1; text-overflow: ellipsis; font-family: monospace; }
.search-size-custom-row { margin-top: -2px; margin-bottom: 10px; }
.search-size-input { flex: 1; margin-right: 8px; }
.search-size-input:last-child { margin-right: 0; }
.search-index-row { flex-direction: row; align-items: center; background-color: #111115; padding: 10px 12px; border-radius: 8px; margin-bottom: 10px; }
.search-index-copy { flex: 1; }
.search-index-title { color: #EBEBF5; font-size: 11px; font-weight: bold; }
.search-index-subtitle { color: #8E8E93; font-size: 10px; margin-top: 4px; lines: 2; text-overflow: ellipsis; }
.search-message-row { margin-top: 2px; margin-bottom: 10px; }
.search-message-text { color: #8E8E93; font-size: 10px; lines: 2; text-overflow: ellipsis; }
.search-bulk-row { flex-direction: row; align-items: center; margin-bottom: 10px; }
.search-selected-count { color: #8E8E93; font-size: 10px; margin-left: 10px; margin-right: 10px; }
.search-results-list { }
.search-result-row { flex-direction: row; align-items: center; padding: 8px 10px; border-radius: 8px; margin-bottom: 2px; border-width: 1px; border-color: transparent; }
.search-result-row:active { background-color: #1C1C22; }
.search-result-selected { background-color: rgba(30,206,155,0.08); border-color: rgba(30,206,155,0.22); }
.search-select-box { width: 28px; height: 24px; border-radius: 4px; align-items: center; justify-content: center; background-color: #1C1C22; margin-right: 10px; }
.search-select-text { color: #8E8E93; font-size: 14px; }
.search-select-active { color: #1ECE9B; }
.search-result-copy { flex: 1; }
.search-result-name { color: #EBEBF5; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.search-result-path { color: #636366; font-size: 10px; lines: 1; text-overflow: ellipsis; margin-top: 2px; font-family: monospace; }
.search-result-size { margin-left: 10px; }
.search-empty-row { padding-top: 12px; padding-bottom: 12px; align-items: center; }
.search-empty-text { color: #636366; font-size: 11px; }
.search-action-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.55);
  align-items: center;
  justify-content: center;
}
.search-action-box {
  width: 220px;
  background-color: #1C1C22;
  border-radius: 12px;
  padding: 14px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.08);
}
.search-action-title {
  color: #FFFFFF;
  font-size: 13px;
  font-weight: bold;
  margin-bottom: 12px;
  lines: 1;
  text-overflow: ellipsis;
}
.search-action-message {
  color: #8E8E93;
  font-size: 11px;
  lines: 2;
  margin-bottom: 12px;
}
.search-action-btn {
  height: 34px;
  border-radius: 8px;
  background-color: #2C2C30;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}
.search-action-text {
  color: #EBEBF5;
  font-size: 11px;
  font-weight: bold;
}
.search-uninstall-btn {
  background-color: rgba(255,69,58,0.16);
}
.search-uninstall-txt {
  color: #FF453A;
}
.search-uninstall-box {
  width: 250px;
}
</style>
