<template>
  <div class="app">
    <!-- 媒体网格 -->
    <scroller class="grid-scroller" @loadmore="onLoadMore" loadmoreoffset="400">
      <div class="grid" :style="gridStyle">
        <div v-for="(row, ri) in gridRows" :key="ri" class="grid-row">
          <div v-for="(item, ci) in row" :key="ci">
            <div
              v-if="item"
              class="grid-cell"
              :style="gridCellStyle"
              @click="onMediaClick(item)"
              @tap="onMediaClick(item)"
            >
              <div
                v-if="item.kind === 'camera-entry'"
                class="camera-entry"
                :style="thumbStyle"
              >
                <text class="camera-entry-icon">+</text>
                <text class="camera-entry-text">拍照</text>
              </div>
              <image
                v-else-if="item.kind === 'image'"
                class="thumb"
                :style="thumbStyle"
                :src="'file://' + item.path"
                resize="cover"
                quality="60"
              ></image>
              <image
                v-else-if="item.thumbReady && item.thumbPath"
                class="thumb"
                :style="thumbStyle"
                :src="'file://' + item.thumbPath"
                resize="cover"
                quality="60"
              ></image>
              <div v-else class="video-thumb" :style="thumbStyle">
                <text class="video-thumb-icon">▶</text>
                <text class="video-thumb-name">{{ item.name }}</text>
              </div>
              <div v-if="item.kind === 'video' && item.durationText" class="video-duration">
                <text class="video-duration-text">{{ item.durationText }}</text>
              </div>
              <div v-if="item.kind === 'video'" class="video-badge">
                <text class="video-badge-text">视频</text>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="list-footer">
        <div style="height: 40px; justify-content: center; align-items: center;">
          <text v-if="hasMore" class="footer-text">正在加载更多...</text>
          <text v-else-if="displayItems.length > 0" class="footer-text">没有更多了</text>
        </div>
      </div>
    </scroller>

    <!-- 视频操作卡片 -->
    <div v-if="selectedVideo" class="overlay" @click="closeVideoCard" @tap="closeVideoCard">
      <div class="video-card" @click="eatEvent" @tap="eatEvent">
        <div class="video-card-thumb">
          <image
            v-if="selectedVideo.thumbReady && selectedVideo.thumbPath"
            class="video-card-thumb-img"
            :src="'file://' + selectedVideo.thumbPath"
            resize="cover"
            quality="60"
          ></image>
          <div v-else class="video-card-thumb-placeholder">
            <text class="video-card-thumb-icon">▶</text>
          </div>
          <div v-if="selectedVideo.durationText" class="video-card-duration">
            <text class="video-card-duration-text">{{ selectedVideo.durationText }}</text>
          </div>
        </div>
        <text class="video-card-name">{{ selectedVideo.name }}</text>
        <div class="video-card-actions">
          <div class="video-card-btn video-card-btn-play" @click="playVideo" @tap="playVideo">
            <text class="video-card-btn-text">播放</text>
          </div>
          <div class="video-card-btn video-card-btn-delete" @click="confirmDeleteVideo" @tap="confirmDeleteVideo">
            <text class="video-card-btn-text">删除</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 大图预览遮罩 -->
    <div v-if="previewImg" class="overlay">
      <div
        class="preview-area"
        :style="previewViewportStyle"
        @click="onPreviewClick"
        @tap="onPreviewClick"
        @touchstart="onPreviewTouchStart"
        @touchmove="onPreviewTouchMove"
        @touchend="onPreviewTouchEnd"
        @touchcancel="onPreviewTouchCancel"
      >
        <div
          class="preview-canvas"
          :style="previewCanvasStyle"
        >
          <image
            class="preview"
            :style="previewImageStyle"
            :src="'file://' + previewImg.path"
            resize="contain"
          ></image>
        </div>
      </div>

      <!-- 缩放指示器 -->
      <div v-if="previewScale > 1" class="zoom-indicator" @click="resetScale" @tap="resetScale">
        <div class="zoom-indicator-box">
          <text class="zoom-indicator-text">{{ Math.round(previewScale * 100) }}%</text>
        </div>
      </div>

      <div class="preview-controls preview-controls-right">
        <div v-if="showSelectButton" class="action-btn select-btn" @click="confirmSelect" @tap="confirmSelect">
          <image class="btn-icon" :src="require('../../res/svg/choose.png')" resize="contain"></image>
        </div>
        <div class="action-btn delete-btn" @click="confirmDelete" @tap="confirmDelete">
          <image class="btn-icon" :src="require('../../res/svg/delete.png')" resize="contain"></image>
        </div>
      </div>

      <div class="preview-controls preview-controls-left">
        <div class="zoom-btn close-btn" @click="closePreview" @tap="closePreview">
          <image class="btn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
        </div>
        <div class="zoom-btn" @click="zoomIn" @tap="zoomIn">
          <image class="btn-icon" :src="require('../../res/svg/big.png')" resize="contain"></image>
        </div>
        <div class="zoom-btn" @click="zoomOut" @tap="zoomOut">
          <image class="btn-icon" :src="require('../../res/svg/small.png')" resize="contain"></image>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-if="!loading && displayItems.length === 0" class="empty">
      <text class="empty-text">暂无照片或视频</text>
      <text class="empty-sub">/userdisk/Pictures/</text>
    </div>

    <!-- 右下角刷新按钮 -->
    <div class="fab" @click="refresh" @tap="refresh">
      <image class="fab-icon" :src="require('../../res/svg/refresh.png')" resize="contain"></image>
    </div>
  </div>
</template>

<script>
const PICS_DIR = '/userdisk/Pictures';
const THUMB_DIR = PICS_DIR + '/.gallery_thumbs';
const COLS = 6;
const IMG_EXTS = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];
const VIDEO_EXTS = ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v'];
const GRID_GAP = 4;
const GRID_PADDING = 4;
const DEFAULT_SCREEN_WIDTH = 960;
const DEFAULT_SCREEN_HEIGHT = 266;
const PREVIEW_SCALE_STEP = 0.5;
const PREVIEW_SCALE_MIN = 1;
const PREVIEW_SCALE_MAX = 3;
const SELECTION_SOURCES = ['apps_chats', 'apps_chaty', 'apps_qqbot', 'apps_assis', 'tools_settings', 'apps_timetable', 'tools_support'];

export default {
  data() {
    return {
      supportSelectionOptions: null,
      filesBridge: null,
      shell: null,
      modal: null,
      mediaItems: [],
      previewImg: null,
      selectedVideo: null,
      screenWidth: DEFAULT_SCREEN_WIDTH,
      screenHeight: DEFAULT_SCREEN_HEIGHT,
      previewScale: PREVIEW_SCALE_MIN,
      previewTranslateX: 0,
      previewTranslateY: 0,
      lastGestureEndAt: 0,
      loading: false,
      refreshToken: 0,
      shouldRefreshOnShow: false,
      loadedCount: 24, // 初始加载 4 行 (24个)
    };
  },
  computed: {
    hasMore() {
      return this.loadedCount < this.displayItems.length;
    },
    showSelectButton() {
      return this.isSelectionMode();
    },
    showCameraEntry() {
      return this.showSelectButton;
    },
    displayItems() {
      const items = this.mediaItems.slice();
      if (this.showCameraEntry) {
        items.unshift({
          kind: 'camera-entry',
          name: '拍照',
          path: '',
        });
      }
      return items;
    },
    gridRows() {
      const rows = [];
      const itemsToShow = this.displayItems.slice(0, this.loadedCount);
      for (let i = 0; i < itemsToShow.length; i += COLS) {
        const row = [];
        for (let j = 0; j < COLS; j++) {
          if (itemsToShow[i + j]) {
            row.push(itemsToShow[i + j]);
          }
        }
        rows.push(row);
      }
      return rows;
    },
    gridCellSize() {
      const width = Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, COLS * 40);
      const totalGap = GRID_GAP * (COLS - 1);
      const totalPadding = GRID_PADDING * 2;
      return Math.max(Math.floor((width - totalGap - totalPadding) / COLS), 40);
    },
    gridStyle() {
      return {
        paddingLeft: GRID_PADDING + 'px',
        paddingRight: GRID_PADDING + 'px',
        paddingTop: GRID_PADDING + 'px',
        paddingBottom: GRID_PADDING + 'px',
      };
    },
    gridCellStyle() {
      return {
        width: this.gridCellSize + 'px',
        height: this.gridCellSize + 'px',
        marginRight: GRID_GAP + 'px',
      };
    },
    thumbStyle() {
      return {
        width: this.gridCellSize + 'px',
        height: this.gridCellSize + 'px',
      };
    },
    previewViewportWidth() {
      return Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, 1);
    },
    previewViewportHeight() {
      return Math.max(Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT, 1);
    },
    previewViewportStyle() {
      return {
        width: this.previewViewportWidth + 'px',
        height: this.previewViewportHeight + 'px',
      };
    },
    previewCanvasStyle() {
      const W = this.previewViewportWidth;
      const H = this.previewViewportHeight;
      const s = this.previewScale;
      return {
        position: 'absolute',
        width: Math.round(W * s) + 'px',
        height: Math.round(H * s) + 'px',
        left: Math.round((W - W * s) / 2 + this.previewTranslateX) + 'px',
        top: Math.round((H - H * s) / 2 + this.previewTranslateY) + 'px',
        alignItems: 'center',
        justifyContent: 'center',
      };
    },
    previewImageStyle() {
      const W = this.previewViewportWidth;
      const H = this.previewViewportHeight;
      const s = this.previewScale;
      return {
        width: Math.round(W * s) + 'px',
        height: Math.round(H * s) + 'px',
      };
    },
  },
  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch (e) {}
    setTimeout(() => { this.initBridge(); }, 500);
  },
  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: msg, duration: 1.5 });
      }
    },

    async execCmd(cmd) {
      if (!this.shell || !this.shell.exec) throw new Error('Shell not ready');
      const res = this.shell.exec(cmd);
      return this.normalizeOutput(res && typeof res.then === 'function' ? await res : res);
    },

    normalizeOutput(res) {
      if (res == null) return '';
      if (typeof res === 'object' && typeof res.output === 'string') return res.output;
      return String(res);
    },

    initBridge() {
      try {
        let Bridge = null;
        try { Bridge = require('bridge'); } catch (e) {}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          if (Bridge.Files) {
            try { this.filesBridge = new Bridge.Files(); }
            catch (e) { this.filesBridge = Bridge.Files; }
          } else {
            this.filesBridge = Bridge;
          }
          
          // 初始化 Shell
          this.shell = Bridge.Shell || (Bridge.default && Bridge.default.Shell) || Bridge;

          this.updateScreenSize();
          this.refresh();
        }
      } catch (e) {
        this.toast('初始化失败: ' + e.message);
      }
    },

    isImage(name) {
      const lower = (name || '').toLowerCase();
      return IMG_EXTS.some(ext => lower.endsWith(ext));
    },

    isVideo(name) {
      const lower = (name || '').toLowerCase();
      return VIDEO_EXTS.some(ext => lower.endsWith(ext));
    },

    getVideoThumbPath(item) {
      return `${THUMB_DIR}/${item.name}.jpg`;
    },

    formatDurationMs(ms) {
      const totalSec = Math.max(Math.round((Number(ms) || 0) / 1000), 0);
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;
      if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },

    parseDurationOutput(raw) {
      const text = String(raw || '').trim();
      if (!text) return 0;
      if (/^\d+(\.\d+)?$/.test(text)) {
        return Math.max(Math.round(parseFloat(text) * 1000), 0);
      }
      const match = text.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
      if (!match) return 0;
      const h = parseInt(match[1], 10) || 0;
      const m = parseInt(match[2], 10) || 0;
      const s = parseInt(match[3], 10) || 0;
      const ms = match[4] ? Math.round(parseFloat(`0.${match[4]}`) * 1000) : 0;
      return (((h * 60) + m) * 60 + s) * 1000 + ms;
    },

    async ensureThumbDir() {
      if (!this.shell || !this.shell.exec) return;
      await this.execCmd(`mkdir -p "${THUMB_DIR}"`);
    },

    async ensureVideoThumb(item) {
      const thumbPath = this.getVideoThumbPath(item);
      item.thumbPath = thumbPath;
      try {
        await this.execCmd(`sh -c 'test -s "${thumbPath}" || ffmpeg -y -ss 00:00:00 -i "${item.path}" -frames:v 1 -q:v 6 "${thumbPath}" >/dev/null 2>&1'`);
        const exists = await this.execCmd(`sh -c 'test -s "${thumbPath}" && echo 1 || echo 0'`);
        if (String(exists).trim() === '1') item.thumbReady = true;
      } catch (e) {}
    },

    async loadVideoDuration(item) {
      try {
        const raw = await this.execCmd(`sh -c 'if command -v ffprobe >/dev/null 2>&1; then ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${item.path}" 2>/dev/null; else ffmpeg -i "${item.path}" 2>&1 | sed -n "s/.*Duration: \\([0-9:.]*\\).*/\\1/p" | head -n 1; fi'`);
        const durationMs = this.parseDurationOutput(raw);
        if (durationMs > 0) {
          item.durationMs = durationMs;
          item.durationText = this.formatDurationMs(durationMs);
        }
      } catch (e) {}
    },

    async hydrateVideoItems(items, token) {
      if (!items || !items.length || !this.shell || !this.shell.exec) return;
      await this.ensureThumbDir();
      for (let i = 0; i < items.length; i++) {
        if (token !== this.refreshToken) return;
        const item = items[i];
        if (!item || item.kind !== 'video') continue;
        await this.ensureVideoThumb(item);
        if (token !== this.refreshToken) return;
        await this.loadVideoDuration(item);
      }
    },

    getSelectionSource() {
      if (this.supportSelectionOptions) return this.supportSelectionOptions.from || '';
      try {
        if (this.$page && this.$page.loadOptions && this.$page.loadOptions.from) {
          return this.$page.loadOptions.from;
        }
      } catch (e) {}
      try {
        if (this.$route && this.$route.query && this.$route.query.from) {
          return this.$route.query.from;
        }
      } catch (e) {}
      return '';
    },

    onNewOptions(options) { if (options && typeof options.from === 'string') this.supportSelectionOptions = options; },
    getSelectionSessionId() {
      const options = this.supportSelectionOptions || (this.$page && (this.$page.loadOptions || this.$page.options)) || (this.$route && this.$route.query) || {};
      return String(options.selectionId || '');
    },
    isSelectionMode() {
      return SELECTION_SOURCES.indexOf(this.getSelectionSource()) !== -1;
    },

    updateScreenSize() {
      try {
        if (this.shell && this.shell.getScreenSize) {
          let size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            let w = Number(size.width) || 0;
            let h = Number(size.height) || 0;
            let r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              let t = w; w = h; h = t;
            }
            this.screenWidth = Math.max(w, h) || DEFAULT_SCREEN_WIDTH;
            this.screenHeight = Math.min(w, h) || DEFAULT_SCREEN_HEIGHT;
            return;
          }
        }
      } catch (e) {}
      this.screenWidth = DEFAULT_SCREEN_WIDTH;
      this.screenHeight = DEFAULT_SCREEN_HEIGHT;
    },

    refresh() {
      if (!this.filesBridge || !this.filesBridge.listFiles) {
        this.toast('文件系统不可用');
        return;
      }
      this.loading = true;
      this.loadedCount = 24; // 重置加载数量
      const token = Date.now();
      this.refreshToken = token;
      
      // 使用 setTimeout 将耗时的文件读取和正则排序推入下一个宏任务，避免阻塞页面打开时的动画和渲染
      setTimeout(() => {
        try {
          const list = this.filesBridge.listFiles(PICS_DIR);
          if (list && list.length) {
            this.mediaItems = list
              .filter(f => !f.is_dir && (this.isImage(f.name) || this.isVideo(f.name)))
              .map(f => {
                const m = f.name.match(/(\d{8}_\d{6}_\d{3})/);
                return {
                  name: f.name,
                  path: PICS_DIR + '/' + f.name,
                  size: f.size || '',
                  mtime: f.mtime || 0,
                  kind: this.isVideo(f.name) ? 'video' : 'image',
                  thumbPath: '',
                  thumbReady: false,
                  durationMs: 0,
                  durationText: '',
                  _ts: m ? m[1] : ''
                };
              })
              .sort((a, b) => {
                if (a._ts !== b._ts) return b._ts.localeCompare(a._ts);
                return b.name.localeCompare(a.name);
              });
            this.hydrateVideoItems(this.mediaItems, token);
          } else {
            this.mediaItems = [];
          }
        } catch (e) {
          this.toast('读取失败: ' + e.message);
          this.mediaItems = [];
        }
        this.loading = false;
      }, 50);
    },

    onLoadMore() {
      if (this.hasMore) {
        this.loadedCount += 24; // 每次加载 4 行
      }
    },
    
    onMediaClick(item) {
      if (!item) return;
      if (item.kind === 'camera-entry') {
        this.openCamera();
        return;
      }
      if (item.kind === 'video') {
        this.selectedVideo = item;
        return;
      }
      this.updateScreenSize();
      this.previewScale = PREVIEW_SCALE_MIN;
      this.previewImg = item;
    },

    openVideo(videoPath) {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.navTo) {
          $falcon.navTo('tools_video', { path: videoPath });
        } else {
          this.toast('视频播放器不可用');
        }
      } catch (e) {
        this.toast('打开视频失败');
      }
    },

    playVideo() {
      if (!this.selectedVideo) return;
      const path = this.selectedVideo.path;
      this.selectedVideo = null;
      this.openVideo(path);
    },

    closeVideoCard() {
      this.selectedVideo = null;
    },

    confirmDeleteVideo() {
      if (!this.selectedVideo) return;
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定删除该视频吗？',
          okTitle: '删除',
          cancelTitle: '取消',
        }, (result) => {
          if (result === '删除' || result === 'OK') {
            this.deleteVideo();
          }
        });
      } else {
        this.deleteVideo();
      }
    },

    async deleteVideo() {
      if (!this.selectedVideo || !this.shell) {
        this.toast('删除功能不可用');
        return;
      }
      const videoPath = this.selectedVideo.path;
      const thumbPath = this.selectedVideo.thumbPath;
      this.selectedVideo = null;
      try {
        await this.execCmd(`rm -f "${videoPath}"`);
        if (thumbPath) {
          await this.execCmd(`rm -f "${thumbPath}"`);
        }
        this.toast('视频已删除');
        this.refresh();
      } catch (e) {
        this.toast('删除失败');
      }
    },

    openCamera() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.navTo) {
          this.shouldRefreshOnShow = true;
          $falcon.navTo('tools_camera', { from: 'tools_gallery' });
        } else {
          this.toast('相机不可用');
        }
      } catch (e) {
        this.shouldRefreshOnShow = false;
        this.toast('打开相机失败');
      }
    },

    closePreview() {
      // Explicit back must remain responsive; image tap filtering lives below.
      this.resetScale();
      this.previewImg = null;
    },

    resetScale() {
      this.previewScale = PREVIEW_SCALE_MIN;
      this.previewTranslateX = 0;
      this.previewTranslateY = 0;
      this._activeTouches = {};
      this._isPinching = false;
      this._pinchDist = null;
      this._pinchScale = 1.0;
      this._singleStart = null;
      this._startTx = 0;
      this._startTy = 0;
      this._hasMoved = false;
      // Keep the recent gesture guard when snapping back to 1x.
    },

    clampTranslation() {
      const s = this.previewScale;
      if (s <= 1.001) {
        this.previewTranslateX = 0;
        this.previewTranslateY = 0;
        return;
      }
      const W = this.previewViewportWidth;
      const H = this.previewViewportHeight;
      const maxTx = Math.max(0, (W * (s - 1)) / 2);
      const maxTy = Math.max(0, (H * (s - 1)) / 2);
      this.previewTranslateX = Math.max(-maxTx, Math.min(maxTx, this.previewTranslateX));
      this.previewTranslateY = Math.max(-maxTy, Math.min(maxTy, this.previewTranslateY));
    },

    getTouchPos(t) {
      if (!t) return { x: 0, y: 0 };
      const x = (typeof t.pageX === 'number') ? t.pageX : ((typeof t.clientX === 'number') ? t.clientX : (t.screenX || t.x || 0));
      const y = (typeof t.pageY === 'number') ? t.pageY : ((typeof t.clientY === 'number') ? t.clientY : (t.screenY || t.y || 0));
      return { x, y };
    },

    getTouchList(e, preferChanged) {
      if (!e) return [];
      const data = e.data || e;
      if (preferChanged) {
        if (data.changedTouches && data.changedTouches.length) return data.changedTouches;
        if (e.changedTouches && e.changedTouches.length) return e.changedTouches;
        if (data.touches && data.touches.length) return data.touches;
        if (e.touches && e.touches.length) return e.touches;
      } else {
        if (data.touches && data.touches.length) return data.touches;
        if (e.touches && e.touches.length) return e.touches;
        if (data.changedTouches && data.changedTouches.length) return data.changedTouches;
        if (e.changedTouches && e.changedTouches.length) return e.changedTouches;
      }
      return [];
    },

    updateActiveTouches(e) {
      if (!this._activeTouches) this._activeTouches = {};
      const list = this.getTouchList(e, false);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const id = (t.identifier !== undefined) ? t.identifier : i;
        const pos = this.getTouchPos(t);
        this._activeTouches[id] = { id, x: pos.x, y: pos.y };
      }
    },

    removeActiveTouches(e) {
      if (!this._activeTouches) return;
      const list = this.getTouchList(e, true);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const id = (t.identifier !== undefined) ? t.identifier : i;
        delete this._activeTouches[id];
      }
    },

    onPreviewTouchStart(e) {
      if (!e) return;
      this.updateActiveTouches(e);
      const keys = Object.keys(this._activeTouches || {});

      if (keys.length >= 2) {
        const p1 = this._activeTouches[keys[0]];
        const p2 = this._activeTouches[keys[1]];
        const dist = Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
        this._pinchDist = Math.max(10, dist);
        this._pinchScale = this.previewScale;
        this._isPinching = true;
        this._hasMoved = true;
      } else if (keys.length === 1) {
        const p = this._activeTouches[keys[0]];
        this._singleStart = { x: p.x, y: p.y };
        this._startTx = this.previewTranslateX;
        this._startTy = this.previewTranslateY;
        this._isPinching = false;
        this._hasMoved = false;
        this._touchStartTime = Date.now();
      }
    },

    onPreviewTouchMove(e) {
      if (!e) return;
      this.updateActiveTouches(e);
      const keys = Object.keys(this._activeTouches || {});

      if (keys.length >= 2 || this._isPinching) {
        if (keys.length >= 2) {
          const p1 = this._activeTouches[keys[0]];
          const p2 = this._activeTouches[keys[1]];
          const dist = Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
          if (!this._isPinching || !this._pinchDist) {
            this._pinchDist = Math.max(10, dist);
            this._pinchScale = this.previewScale;
            this._isPinching = true;
          } else {
            const ratio = dist / this._pinchDist;
            let newScale = this._pinchScale * ratio;
            newScale = Math.max(PREVIEW_SCALE_MIN, Math.min(PREVIEW_SCALE_MAX, newScale));
            this.previewScale = Math.round(newScale * 100) / 100;
            this.clampTranslation();
          }
          this._hasMoved = true;
        }
      } else if (keys.length === 1 && this._singleStart) {
        const p = this._activeTouches[keys[0]];
        const dx = p.x - this._singleStart.x;
        const dy = p.y - this._singleStart.y;

        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          this._hasMoved = true;
        }

        if (this.previewScale > 1.001) {
          this.previewTranslateX = this._startTx + dx;
          this.previewTranslateY = this._startTy + dy;
          this.clampTranslation();
        }
      }
    },

    onPreviewTouchEnd(e) {
      if (this._isPinching || this._hasMoved) this.lastGestureEndAt = Date.now();
      this.removeActiveTouches(e);
      const keys = Object.keys(this._activeTouches || {});

      if (keys.length === 0) {
        if (this._isPinching) {
          this._isPinching = false;
          this.lastGestureEndAt = Date.now();
          if (this.previewScale < 1.05) {
            this.resetScale();
          } else {
            this.clampTranslation();
          }
        } else {
          this.clampTranslation();
        }
        this._pinchDist = null;
        this._singleStart = null;
      } else if (keys.length === 1) {
        const p = this._activeTouches[keys[0]];
        this._singleStart = { x: p.x, y: p.y };
        this._startTx = this.previewTranslateX;
        this._startTy = this.previewTranslateY;
        this._isPinching = false;
        this._pinchDist = null;
      }
    },

    onPreviewTouchCancel(e) {
      this.lastGestureEndAt = Date.now();
      this._activeTouches = {};
      this._isPinching = false;
      this._pinchDist = null;
      this._singleStart = null;
      this.clampTranslation();
    },

    onPreviewClick() {
      if (this._hasMoved) {
        this._hasMoved = false;
        return;
      }
      if (this.lastGestureEndAt && (Date.now() - this.lastGestureEndAt < 400)) return;
      if (this.previewScale > 1.05) return;
      this.closePreview();
    },

    eatEvent() {},

    zoomIn() {
      this.applyScaleStep(this.previewScale + PREVIEW_SCALE_STEP);
    },

    zoomOut() {
      this.applyScaleStep(this.previewScale - PREVIEW_SCALE_STEP);
    },

    applyScaleStep(targetScale) {
      var newScale = Math.max(PREVIEW_SCALE_MIN, Math.min(PREVIEW_SCALE_MAX, Math.round(targetScale * 10) / 10));
      if (newScale <= PREVIEW_SCALE_MIN) {
        this.resetScale();
        return;
      }
      this.previewScale = newScale;
      this.clampTranslation();
    },

    confirmDelete() {
      if (!this.previewImg) return;
      
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定删除这张照片吗？',
          okTitle: '删除',
          cancelTitle: '取消',
        }, (result) => {
          if (result === '删除' || result === 'OK') {
            this.deleteImage();
          }
        });
      } else {
        this.deleteImage();
      }
    },

    confirmSelect() {
      if (!this.previewImg || !this.showSelectButton) return;
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('tools_gallery', { path: this.previewImg.path, from: this.getSelectionSource(), selectionId: this.getSelectionSessionId() });
        }
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        else this.previewImg = null;
      } catch(e) {
        this.previewImg = null;
      }
    },

    deleteImage() {
      if (!this.previewImg || !this.shell) {
        this.toast('删除功能不可用');
        return;
      }
      
      const imgPath = this.previewImg.path;
      
      try {
        const cmd = 'rm -f "' + imgPath + '"';
        
        if (this.shell.exec) {
          const res = this.shell.exec(cmd);
          if (res && typeof res.then === 'function') {
            res.then(() => {
              this.toast('删除成功');
              this.previewImg = null;
              setTimeout(() => {
                this.refresh();
              }, 100);
            }).catch((e) => {
              this.toast('删除失败');
            });
          } else {
            this.toast('删除成功');
            this.previewImg = null;
            setTimeout(() => {
              this.refresh();
            }, 100);
          }
        }
      } catch (e) {
        this.toast('删除失败: ' + e.message);
      }
    },

    onShow() {
      this.updateScreenSize();
      if (this.shouldRefreshOnShow) {
        this.shouldRefreshOnShow = false;
        if (this.filesBridge && this.filesBridge.listFiles) {
          this.refresh();
        }
      }
    },
  },
};
</script>

<style scoped>
.app {
  width: 100%;
  height: 100%;
  background-color: #000000;
  overflow: hidden;
}

.grid-scroller {
  flex: 1;
}

.grid {
  width: 100%;
}

.grid-row {
  flex-direction: row;
  margin-bottom: 4px;
}

.grid-cell {
  position: relative;
  background-color: #1c1c1e;
  overflow: hidden;
}

.list-footer {
  width: 100%;
  justify-content: center;
  align-items: center;
  padding-bottom: 20px;
}

.footer-text {
  color: #8e8e93;
  font-size: 14px;
}

.camera-entry {
  justify-content: center;
  align-items: center;
  background-color: #1f2230;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.08);
}

.camera-entry-icon {
  color: #ffffff;
  font-size: 28px;
  line-height: 30px;
  opacity: 0.9;
}

.camera-entry-text {
  margin-top: 6px;
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
}

.thumb {
  background-color: #111111;
}

.video-thumb {
  justify-content: center;
  align-items: center;
  background-color: #111111;
  padding-left: 6px;
  padding-right: 6px;
}

.video-thumb-icon {
  color: #ffffff;
  font-size: 24px;
  opacity: 0.9;
}

.video-thumb-name {
  margin-top: 6px;
  color: #c7c7cc;
  font-size: 10px;
  lines: 2;
  text-overflow: ellipsis;
  text-align: center;
}

.video-badge {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding-left: 6px;
  padding-right: 6px;
  height: 18px;
  border-radius: 9px;
  background-color: rgba(0, 0, 0, 0.7);
  justify-content: center;
  align-items: center;
}

.video-badge-text {
  color: #ffffff;
  font-size: 10px;
  font-weight: 500;
}

.video-duration {
  position: absolute;
  left: 4px;
  bottom: 4px;
  min-width: 34px;
  padding-left: 6px;
  padding-right: 6px;
  height: 18px;
  border-radius: 9px;
  background-color: rgba(0, 0, 0, 0.7);
  justify-content: center;
  align-items: center;
}

.video-duration-text {
  color: #ffffff;
  font-size: 10px;
  font-weight: 500;
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.98);
  justify-content: center;
  align-items: center;
}

.preview-area {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  justify-content: center;
  align-items: center;
  overflow: hidden;
}

.preview-canvas {
  position: absolute;
  justify-content: center;
  align-items: center;
}

.preview {
  background-color: transparent;
}

.preview-controls {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 64px;
  z-index: 2;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.preview-controls-left {
  left: 8px;
  justify-content: flex-start;
  padding-top: 14px;
}

.preview-controls-right {
  right: 8px;
}

.zoom-btn,
.action-btn {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  justify-content: center;
  align-items: center;
  margin-top: 8px;
  margin-bottom: 8px;
  background-color: #1a1b1f;
}

.zoom-btn {
  background-color: #1a1b1f;
}

.close-btn {
  background-color: #1a1b1f;
}

.select-btn {
  background-color: #1a1b1f;
}

.delete-btn {
  background-color: #1a1b1f;
}

.zoom-btn:active,
.action-btn:active {
  opacity: 0.6;
}

.btn-icon {
  width: 24px;
  height: 24px;
  opacity: 0.6;
}

.empty {
  position: absolute;
  top: 110px;
  left: 0;
  right: 0;
  align-items: center;
}

/* 视频操作卡片 */
.video-card {
  width: 280px;
  background-color: #1c1c1e;
  border-radius: 16px;
  overflow: hidden;
  flex-direction: column;
  align-items: center;
}

.video-card-thumb {
  width: 280px;
  height: 160px;
  background-color: #111111;
  justify-content: center;
  align-items: center;
  position: relative;
}

.video-card-thumb-img {
  width: 280px;
  height: 160px;
}

.video-card-thumb-placeholder {
  justify-content: center;
  align-items: center;
  width: 280px;
  height: 160px;
}

.video-card-thumb-icon {
  color: #ffffff;
  font-size: 48px;
  opacity: 0.8;
}

.video-card-duration {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding-left: 8px;
  padding-right: 8px;
  height: 22px;
  border-radius: 11px;
  background-color: rgba(0, 0, 0, 0.75);
  justify-content: center;
  align-items: center;
}

.video-card-duration-text {
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
}

.video-card-name {
  width: 260px;
  margin-top: 14px;
  color: #ffffff;
  font-size: 14px;
  font-weight: 500;
  text-align: center;
  lines: 1;
  text-overflow: ellipsis;
}

.video-card-actions {
  width: 280px;
  flex-direction: row;
  margin-top: 16px;
  margin-bottom: 16px;
  justify-content: center;
}

.video-card-btn {
  width: 110px;
  height: 40px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
}

.video-card-btn-play {
  background-color: #0a84ff;
}

.video-card-btn-delete {
  background-color: #ff453a;
  margin-left: 16px;
}

.video-card-btn:active {
  opacity: 0.7;
}

.video-card-btn-text {
  color: #ffffff;
  font-size: 16px;
  font-weight: 500;
}

.empty-text {
  color: #8e8e93;
  font-size: 16px;
  font-weight: 500;
}

.empty-sub {
  color: #636366;
  font-size: 12px;
  margin-top: 6px;
}

.fab {
  position: absolute;
  right: -999px;
  bottom: -999px;
  width: 56px;
  height: 56px;
  border-radius: 28px;
  background-color: #1a1b1f;
  justify-content: center;
  align-items: center;
  opacity: 0;
}

.fab:active {
  opacity: 0.6;
}

.fab-text {
  width: 0px;
  height: 0px;
  opacity: 0;
}

.fab-icon {
  width: 22px;
  height: 22px;
  opacity: 0.6;
}

.zoom-indicator {
  position: absolute;
  top: 12px;
  left: 0;
  right: 0;
  align-items: center;
  justify-content: center;
  z-index: 3;
}

.zoom-indicator-box {
  background-color: rgba(26, 27, 31, 0.85);
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 3px;
  padding-bottom: 3px;
  border-radius: 12px;
}

.zoom-indicator-text {
  font-size: 12px;
  color: #ffffff;
}
</style>
