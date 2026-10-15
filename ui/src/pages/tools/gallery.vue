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

    <!-- 大图预览遮罩（v2.0.24 手势引擎：双指缩放 1–4x、放大后单指漫游、原图态滑动切图） -->
    <div v-if="previewImg" class="overlay">
      <div class="preview-area" :style="previewViewportStyle"
           @touchstart="onPreviewTouchStart" @touchmove="onPreviewTouchMove"
           @touchend="onPreviewTouchEnd" @touchcancel="onPreviewTouchCancel"
           @click="onPreviewAreaClick" @tap="onPreviewAreaClick">
        <div class="pv-stage" :style="pvStageStyle"
             @touchstart="onPreviewTouchStart" @touchmove="onPreviewTouchMove"
             @touchend="onPreviewTouchEnd" @touchcancel="onPreviewTouchCancel">
          <image
            class="preview"
            :style="pvImageStyle"
            :src="'file://' + previewImg.path"
            resize="contain"
          ></image>
        </div>
      </div>

      <div class="pv-counter">
        <text class="pv-counter-text">{{ pvPositionText }}</text>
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
const PREVIEW_SCALE_MAX = 4;
const SELECTION_SOURCES = ['apps_chats', 'apps_chaty', 'apps_qqbot', 'apps_assis', 'tools_settings', 'apps_timetable'];

import { ensureKeyboardHttpResultService, pushDesktopNotification, registerChunkBridge } from '../../res/base.js';

export default {
  data() {
    return {
      filesBridge: null,
      shell: null,
      bridgeModule: null,
      Dbase: null,
      modal: null,
      mediaItems: [],
      previewImg: null,
      selectedVideo: null,
      screenWidth: DEFAULT_SCREEN_WIDTH,
      screenHeight: DEFAULT_SCREEN_HEIGHT,
      previewScale: PREVIEW_SCALE_MIN,
      previewTx: 0,
      previewTy: 0,
      pvSwipeOffset: 0,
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
    // 漫游舞台：真实物理尺寸（width/height px），绝不用 transform:scale——
    // Yoga 盒固定+纹理按原尺寸解码=放大虚化，且与 overflow:hidden 裁剪打架（P6 文档铁律）
    previewImageWidth() {
      return Math.max(Math.round(this.previewViewportWidth * this.previewScale), 1);
    },
    previewImageHeight() {
      return Math.max(Math.round(this.previewViewportHeight * this.previewScale), 1);
    },
    pvStageStyle() {
      const vw = this.previewViewportWidth;
      const vh = this.previewViewportHeight;
      const s = this.previewScale;
      return {
        width: this.previewImageWidth + 'px',
        height: this.previewImageHeight + 'px',
        left: Math.round((vw - vw * s) / 2 + this.previewTx + this.pvSwipeOffset) + 'px',
        top: Math.round((vh - vh * s) / 2 + this.previewTy) + 'px',
      };
    },
    pvImageStyle() {
      return {
        width: this.previewImageWidth + 'px',
        height: this.previewImageHeight + 'px',
      };
    },
    pvPositionText() {
      if (!this.previewImg) return '';
      const list = this.pvImageList();
      const idx = list.findIndex(it => it.path === this.previewImg.path);
      return (idx < 0 ? 1 : idx + 1) + '/' + list.length;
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
          this.bridgeModule = Bridge; // 跨应用选图回传用（emitGalleryResult 显式注册）
          if (Bridge.Files) {
            try { this.filesBridge = new Bridge.Files(); }
            catch (e) { this.filesBridge = Bridge.Files; }
          } else {
            this.filesBridge = Bridge;
          }

          // 初始化 Shell
          this.shell = Bridge.Shell || (Bridge.default && Bridge.default.Shell) || Bridge;
          // Datas：跨应用选图结果落盘（gl_ext_result_<glReq>）
          if (Bridge.Datas) this.Dbase = Bridge.Datas;
          else if (Bridge.Dbase) this.Dbase = Bridge.Dbase;
          else if (Bridge.default && Bridge.default.Datas) this.Dbase = Bridge.default.Datas;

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

    isSelectionMode() {
      // 跨应用选图（glReq）恒为选择模式，不依赖 from 白名单
      if (String(this.getLoadOption('glReq', '') || '') !== '') return true;
      return SELECTION_SOURCES.indexOf(this.getSelectionSource()) !== -1;
    },

    // 读页面加载参数（loadOptions/newOptions/query 三候选），跨应用 glReq/glCaller 用
    getLoadOption(key, fallbackValue) {
      var candidates = [];
      try { if (this.$page && this.$page.loadOptions) candidates.push(this.$page.loadOptions); } catch (e0) {}
      try { if (this.$page && this.$page.newOptions) candidates.push(this.$page.newOptions); } catch (e1) {}
      try { if (this.$route && this.$route.query) candidates.push(this.$route.query); } catch (e2) {}
      for (var i = 0; i < candidates.length; i++) {
        var v = candidates[i] ? candidates[i][key] : undefined;
        if (v !== undefined && v !== null && String(v).trim() !== '') return v;
      }
      return fallbackValue;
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
      this.pvResetViewerState();
      this._pinchSuppressUntil = 0;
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
      // 手势结束后的残留 click/tap 不应触发关闭
      if (this._pinchSuppressUntil && Date.now() < this._pinchSuppressUntil) return;
      this.pvResetViewerState();
      this.previewImg = null;
    },

    eatEvent() {},

    // ===== 大图预览手势引擎（v2.0.24，真机 hyn_ts 原生 5 点） =====
    // Falcon UI e.touches 常 undefined：changedTouches 为主 + 跨帧活跃触点池
    // _pvTouches（identifier=内核 TRACKING_ID，type B 天然配对）。缩放态(>1.001)
    // 与切图互斥：放大后单指只漫游（边界钳制防露黑边），1.0x 单指只驱动切图位移。
    // 节流：translate 四舍五入差 <2px、scale 差 <0.03 不写响应式（整页重渲染预算）。

    readTouchPoint(t) {
      // 字段序对齐真机验证过的 extractKeyboardTouchPoint：pageX→screenX→clientX，x 仅作兜底
      const x = Number(t.pageX !== undefined ? t.pageX : (t.screenX !== undefined ? t.screenX : (t.clientX !== undefined ? t.clientX : t.x)));
      const y = Number(t.pageY !== undefined ? t.pageY : (t.screenY !== undefined ? t.screenY : (t.clientY !== undefined ? t.clientY : t.y)));
      return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    },

    // 真机事件形态（keyboard_core extractKeyboardTouchPoint 铁证）：列表直接挂在 event
    // 本体、changedTouches 优先（e.touches 常 undefined）；event.data/event.detail 仅作
    // 兜底候选。preferChanged=end/remove 场景（changedTouches=抬走的手指）。
    pvEventList(event, preferChanged) {
      const src = event || {};
      const primary = preferChanged ? 'changedTouches' : 'touches';
      const secondary = preferChanged ? 'touches' : 'changedTouches';
      const sources = [src, src.data, src.detail, src.detail && src.detail.data];
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s) continue;
        const list = s[primary] || s[secondary];
        if (list && list.length) return list;
      }
      return null;
    },

    pvTouchId(t, i) {
      if (t.identifier != null) return t.identifier;
      if (t.id != null) return t.id;
      return i;
    },

    pvPoolUpdate(event) {
      if (!this._pvTouches) this._pvTouches = {};
      const list = this.pvEventList(event, false) || [];
      for (let i = 0; i < list.length; i++) {
        this._pvTouches[this.pvTouchId(list[i], i)] = this.readTouchPoint(list[i]);
      }
    },

    pvPoolRemove(event) {
      if (!this._pvTouches) this._pvTouches = {};
      const src = event || {};
      const sources = [src, src.data, src.detail, src.detail && src.detail.data];
      let changed = null;
      let touches = null;
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s) continue;
        if (!changed && s.changedTouches && s.changedTouches.length) changed = s.changedTouches;
        if (!touches && s.touches && s.touches.length) touches = s.touches;
        if (changed && touches) break;
      }
      if (changed) {
        // 标准 end 语义：changedTouches = 本次抬走的手指
        for (let i = 0; i < changed.length; i++) {
          delete this._pvTouches[this.pvTouchId(changed[i], i)];
        }
      } else if (touches) {
        // 只带 touches 的 end：那是「仍按住的手指」——整池替换，防僵尸触点
        const pool = {};
        for (let i = 0; i < touches.length; i++) {
          pool[this.pvTouchId(touches[i], i)] = this.readTouchPoint(touches[i]);
        }
        this._pvTouches = pool;
      }
    },

    pvPoolPoints() {
      const pool = this._pvTouches || {};
      return Object.keys(pool).map(k => pool[k]);
    },

    touchDistance(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    },

    pvResetViewerState() {
      if (this.previewScale !== PREVIEW_SCALE_MIN) this.previewScale = PREVIEW_SCALE_MIN;
      if (this.previewTx) this.previewTx = 0;
      if (this.previewTy) this.previewTy = 0;
      if (this.pvSwipeOffset) this.pvSwipeOffset = 0;
      this._pvTouches = {};
      this._pvPinch = null;
      this._pvLastScale = 0;
      this._pvSingle = null;
      this._pvHasMoved = false;
    },

    pvClampXY(tx, ty) {
      const s = this.previewScale;
      if (s <= 1.001) return { x: 0, y: 0 };
      const mx = Math.max(0, (this.screenWidth * (s - 1)) / 2);
      const my = Math.max(0, (this.screenHeight * (s - 1)) / 2);
      return {
        x: Math.max(-mx, Math.min(mx, tx)),
        y: Math.max(-my, Math.min(my, ty)),
      };
    },

    pvApplyTranslate(tx, ty) {
      // 节流：四舍五入后差 <2px 不写响应式
      if (Math.abs(Math.round(tx) - Math.round(this.previewTx)) >= 2) this.previewTx = tx;
      if (Math.abs(Math.round(ty) - Math.round(this.previewTy)) >= 2) this.previewTy = ty;
    },

    onPreviewTouchStart(event) {
      this.pvPoolUpdate(event);
      const pts = this.pvPoolPoints();
      if (pts.length >= 2) {
        const dist = this.touchDistance(pts[0], pts[1]);
        this._pvPinch = {
          dist: Math.max(dist, 10),
          scale: this.previewScale,
        };
        this._pvLastScale = this.previewScale;
        this._pvSingle = null;
        this._pvHasMoved = true; // 双指落下即手势，抬起后补发的 click 不关层
      } else if (pts.length === 1) {
        this._pvSingle = { x: pts[0].x, y: pts[0].y };
        this._pvStartTx = this.previewTx;
        this._pvStartTy = this.previewTy;
        this._pvHasMoved = false;
        this._pvTouchStartAt = Date.now();
      }
    },

    onPreviewTouchMove(event) {
      this.pvPoolUpdate(event);
      const pts = this.pvPoolPoints();
      if (this._pvPinch) {
        if (pts.length < 2) return;
        const dist = this.touchDistance(pts[0], pts[1]);
        let scale = (this._pvPinch.scale * dist) / this._pvPinch.dist;
        scale = Math.max(PREVIEW_SCALE_MIN, Math.min(scale, PREVIEW_SCALE_MAX));
        if (Math.abs(scale - this._pvLastScale) >= 0.03) {
          this._pvLastScale = scale;
          this.previewScale = Math.round(scale * 100) / 100;
        }
        if (this.pvSwipeOffset) this.pvSwipeOffset = 0; // 捏合即锁切图位移
        const c = this.pvClampXY(this.previewTx, this.previewTy);
        this.previewTx = c.x;
        this.previewTy = c.y;
        this._pvHasMoved = true;
      } else if (pts.length === 1 && this._pvSingle) {
        const dx = pts[0].x - this._pvSingle.x;
        const dy = pts[0].y - this._pvSingle.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) this._pvHasMoved = true;
        if (this.previewScale > 1.001) {
          // 放大态：单指漫游，切图位移恒 0
          const c = this.pvClampXY(this._pvStartTx + dx, this._pvStartTy + dy);
          this.pvApplyTranslate(c.x, c.y);
        } else {
          // 全景态：位移驱动切图预览（阻尼 0.6），不碰 tx/ty
          const off = Math.round(dx * 0.6);
          if (Math.abs(off - this.pvSwipeOffset) >= 2) this.pvSwipeOffset = off;
        }
      }
    },

    onPreviewTouchEnd(event) {
      this.pvPoolRemove(event);
      const pts = this.pvPoolPoints();
      if (pts.length === 0) {
        if (this._pvPinch) {
          this._pvPinch = null;
          this._pvLastScale = 0;
          if (this.previewScale < 1.05) {
            // 捏回接近全景：回弹 1.0x
            this.previewScale = PREVIEW_SCALE_MIN;
            this.previewTx = 0;
            this.previewTy = 0;
          } else {
            const c = this.pvClampXY(this.previewTx, this.previewTy);
            this.previewTx = c.x;
            this.previewTy = c.y;
          }
        } else if (this.previewScale <= 1.001) {
          // 全景态松手：轻扫判定切图（位移>45px，或 >15px 且 <250ms）
          const offset = this.pvSwipeOffset;
          const dt = Date.now() - (this._pvTouchStartAt || 0);
          if (this.pvSwipeOffset) this.pvSwipeOffset = 0;
          if (offset > 45 || (offset > 15 && dt < 250)) this.pvSwitch(-1);
          else if (offset < -45 || (offset < -15 && dt < 250)) this.pvSwitch(1);
        } else {
          const c = this.pvClampXY(this.previewTx, this.previewTy);
          this.previewTx = c.x;
          this.previewTy = c.y;
        }
        this._pvSingle = null;
        if (this._pvHasMoved) this._pinchSuppressUntil = Date.now() + 600;
      } else if (pts.length === 1 && this._pvPinch) {
        // 双指抬剩一根：无缝接续单指漫游（重定基准防跳变）
        this._pvPinch = null;
        this._pvLastScale = 0;
        this._pvSingle = { x: pts[0].x, y: pts[0].y };
        this._pvStartTx = this.previewTx;
        this._pvStartTy = this.previewTy;
      }
    },

    onPreviewTouchCancel() {
      // 系统打断（来电/弹层抢焦点）：全量复位防漂移
      this._pvTouches = {};
      this._pvPinch = null;
      this._pvLastScale = 0;
      this._pvSingle = null;
      this._pvHasMoved = true;
      if (this.pvSwipeOffset) this.pvSwipeOffset = 0;
      const c = this.pvClampXY(this.previewTx, this.previewTy);
      this.previewTx = c.x;
      this.previewTy = c.y;
      this._pinchSuppressUntil = Date.now() + 600;
    },

    onPreviewAreaClick() {
      if (this._pvHasMoved) { this._pvHasMoved = false; return; }
      if (this._pinchSuppressUntil && Date.now() < this._pinchSuppressUntil) return;
      this.closePreview();
    },

    pvImageList() {
      return (this.mediaItems || []).filter(it => it && it.kind === 'image');
    },

    pvSwitch(dir) {
      if (!this.previewImg) return;
      const list = this.pvImageList();
      if (list.length < 2) return;
      let idx = list.findIndex(it => it.path === this.previewImg.path);
      if (idx < 0) idx = 0;
      const next = idx + dir;
      if (next < 0 || next >= list.length) return; // 边界不回绕
      this.pvResetViewerState();
      this.previewImg = list[next];
    },

    zoomIn() {
      this.previewScale = Math.min(this.previewScale + PREVIEW_SCALE_STEP, PREVIEW_SCALE_MAX);
      const c = this.pvClampXY(this.previewTx, this.previewTy);
      this.previewTx = c.x;
      this.previewTy = c.y;
    },

    zoomOut() {
      this.previewScale = Math.max(this.previewScale - PREVIEW_SCALE_STEP, PREVIEW_SCALE_MIN);
      const c = this.pvClampXY(this.previewTx, this.previewTy);
      this.previewTx = c.x;
      this.previewTy = c.y;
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
      // 跨应用选图（glReq）：结果写 Datas + 岛通知 + 收尾回调用方，不发应用内事件
      var glReq = String(this.getLoadOption('glReq', '') || '');
      if (glReq) {
        this._glSettled = true;
        this.emitGalleryResult(glReq, this.previewImg.path, false);
        this.finishGalleryPage();
        return;
      }
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('tools_gallery', { path: this.previewImg.path });
        }
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        else this.previewImg = null;
      } catch(e) {
        this.previewImg = null;
      }
    },

    // ===== 跨应用相册选图 API（2026-10-11 v2.0.20，参考键盘 kbReq 链路）=====
    // 调用方 $falcon.navTo falcon://8001687764241341/tools_gallery {glReq, glCaller}；
    // 结果落 Datas 键 gl_ext_result_<glReq>（/userdisk/loli/datas/ 下同名 .db），
    // 调用方 HTTP GET http://127.0.0.1:1808x/@file//userdisk/loli/datas/gl_ext_result_<glReq>.db
    // 或 Shell cat 取走（/@file/ 旁路与端口占用者无关）。
    emitGalleryResult(glReq, path, cancelled) {
      try { registerChunkBridge(this.bridgeModule); } catch (e0) {}
      try { ensureKeyboardHttpResultService(this.bridgeModule); } catch (e1) {}
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('gl_ext_result_' + String(glReq), {
            value: typeof path === 'string' ? path : '',
            cancelled: cancelled === true,
            ts: Date.now()
          });
        }
      } catch (e2) {}
      // 桌面灵动岛置顶提示（实测可跨应用悬浮）
      try {
        pushDesktopNotification({ $Dbase: this.Dbase }, {
          title: '相册',
          desc: cancelled === true ? '已取消选图，已回传调用方' : '图片已选择，已回传调用方',
          color: '#60a5fa',
          route: '',
          _mergeKey: 'gl_ext_result'
        });
      } catch (e3) {}
    },

    // 跨应用收尾：am.moveToBack 把本应用下移（栈中调用方回前台）；am 全局通道
    // 不可用退回 navTo(glCaller) 拉回调用方；都没有普通 finish（黑屏铁律：不 require('am')）
    finishGalleryPage() {
      var self = this;
      try {
        var amApi = null;
        try { if (typeof $falcon !== 'undefined' && $falcon && $falcon.am) amApi = $falcon.am; } catch (e1) {}
        try { if (!amApi && typeof $falcon !== 'undefined' && $falcon && $falcon.$am) amApi = $falcon.$am; } catch (e2) {}
        if (amApi && typeof amApi.moveToBack === 'function') {
          try { amApi.moveToBack(); } catch (e4) {}
          setTimeout(function () {
            try { if (self.$page && typeof self.$page.finish === 'function') self.$page.finish(); } catch (e5) {}
          }, 300);
          return;
        }
        var caller = String(this.getLoadOption('glCaller', '') || '');
        if (caller && typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
          try { $falcon.navTo(caller, {}); } catch (e6) {}
          setTimeout(function () {
            try { if (self.$page && typeof self.$page.finish === 'function') self.$page.finish(); } catch (e7) {}
          }, 300);
          return;
        }
      } catch (e0) {}
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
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

    // 跨应用选图退出未选（返回键/关页）：补写 cancelled 结果，调用方轮询立即收口
    onUnload() {
      var glReq = String(this.getLoadOption('glReq', '') || '');
      if (glReq && !this._glSettled) {
        this._glSettled = true;
        this.emitGalleryResult(glReq, '', true);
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
  overflow: hidden; /* 漫游/切图位移只在本视口内可见 */
}

.pv-stage {
  position: absolute; /* left/top/width/height 全由 pvStageStyle 内联（真实物理尺寸） */
}

.preview {
  background-color: transparent;
}

.pv-counter {
  position: absolute;
  top: 4px;
  left: 72px;
  right: 72px;
  z-index: 2;
  align-items: center;
}

.pv-counter-text {
  color: #8e8e93;
  font-size: 12px;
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
</style>
