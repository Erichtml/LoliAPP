<template>
  <div class="app" :class="compactPortrait ? 'y07-portrait-page gallery-y07-portrait' : ''">
    <!-- 媒体网格 -->
    <scroller class="grid-scroller" @loadmore="onLoadMore" loadmoreoffset="400" :class="y07Classes('grid-scroller')">
      <div class="grid" :style="gridStyle" :class="y07Classes('grid')">
        <div v-for="(row, ri) in gridRows" :key="ri" class="grid-row" :class="y07Classes('grid-row')">
          <div v-for="(item, ci) in row" :key="ci">
            <div
              v-if="item"
              class="grid-cell"
              :style="gridCellStyle"
              @click="onMediaClick(item)"
             :class="y07Classes('grid-cell')">
              <div
                v-if="item.kind === 'camera-entry'"
                class="camera-entry"
                :style="thumbStyle"
               :class="y07Classes('camera-entry')">
                <text class="camera-entry-icon" :class="y07Classes('camera-entry-icon')">+</text>
                <text class="camera-entry-text" :class="y07Classes('camera-entry-text')">拍照</text>
              </div>
              <image
                v-else-if="item.kind === 'image'"
                class="thumb"
                :style="thumbStyle"
                :src="'file://' + item.path"
                resize="cover"
                quality="60"
               :class="y07Classes('thumb')"></image>
              <image
                v-else-if="item.thumbReady && item.thumbPath"
                class="thumb"
                :style="thumbStyle"
                :src="'file://' + item.thumbPath"
                resize="cover"
                quality="60"
               :class="y07Classes('thumb')"></image>
              <div v-else class="video-thumb" :style="thumbStyle" :class="y07Classes('video-thumb')">
                <text class="video-thumb-icon" :class="y07Classes('video-thumb-icon')">▶</text>
                <text class="video-thumb-name" :class="y07Classes('video-thumb-name')">{{ item.name }}</text>
              </div>
              <div v-if="item.kind === 'video' && item.durationText" class="video-duration" :class="y07Classes('video-duration')">
                <text class="video-duration-text" :class="y07Classes('video-duration-text')">{{ item.durationText }}</text>
              </div>
              <div v-if="item.kind === 'video'" class="video-badge" :class="y07Classes('video-badge')">
                <text class="video-badge-text" :class="y07Classes('video-badge-text')">视频</text>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="list-footer" :class="y07Classes('list-footer')">
        <div style="height: 40px; justify-content: center; align-items: center;">
          <text v-if="hasMore" class="footer-text" :class="y07Classes('footer-text')">正在加载更多...</text>
          <text v-else-if="displayItems.length > 0" class="footer-text" :class="y07Classes('footer-text')">没有更多了</text>
        </div>
      </div>
    </scroller>

    <!-- 视频操作卡片 -->
    <div v-if="selectedVideo" class="overlay" :class="y07Classes('overlay')">
      <div class="video-card" :class="y07Classes('video-card')">
        <div class="video-card-thumb" :class="y07Classes('video-card-thumb')">
          <image
            v-if="selectedVideo.thumbReady && selectedVideo.thumbPath"
            class="video-card-thumb-img"
            :src="'file://' + selectedVideo.thumbPath"
            resize="cover"
            quality="60"
           :class="y07Classes('video-card-thumb-img')"></image>
          <div v-else class="video-card-thumb-placeholder" :class="y07Classes('video-card-thumb-placeholder')">
            <text class="video-card-thumb-icon" :class="y07Classes('video-card-thumb-icon')">▶</text>
          </div>
          <div v-if="selectedVideo.durationText" class="video-card-duration" :class="y07Classes('video-card-duration')">
            <text class="video-card-duration-text" :class="y07Classes('video-card-duration-text')">{{ selectedVideo.durationText }}</text>
          </div>
        </div>
        <text class="video-card-name" :class="y07Classes('video-card-name')">{{ selectedVideo.name }}</text>
        <div class="video-card-actions" :class="y07Classes('video-card-actions')">
          <div class="video-card-btn video-card-btn-play" @click="playVideo" :class="y07Classes('video-card-btn video-card-btn-play')">
            <text class="video-card-btn-text" :class="y07Classes('video-card-btn-text')">播放</text>
          </div>
          <div class="video-card-btn video-card-btn-delete" @click="confirmDeleteVideo" :class="y07Classes('video-card-btn video-card-btn-delete')">
            <text class="video-card-btn-text" :class="y07Classes('video-card-btn-text')">删除</text>
          </div>
          <div class="video-card-btn video-card-btn-cancel" @click="closeVideoCard" :class="y07Classes('video-card-btn video-card-btn-cancel')">
            <text class="video-card-btn-text" :class="y07Classes('video-card-btn-text')">取消</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 大图预览遮罩 -->
    <div v-if="previewImg" class="overlay" :class="y07Classes('overlay')">
      <div class="preview-area" :style="previewViewportStyle" :class="y07Classes('preview-area')">
        <scroller
          class="preview-v-scroll"
          scroll-direction="vertical"
          show-scrollbar="false"
          :style="previewVScrollerStyle"
         :class="y07Classes('preview-v-scroll')">
          <div class="preview-canvas" :style="previewCanvasStyle" :class="y07Classes('preview-canvas')">
            <image
              class="preview"
              :style="previewImageStyle"
              :src="'file://' + previewImg.path"
              resize="contain"
             :class="y07Classes('preview')"></image>
          </div>
        </scroller>
      </div>

      <div class="preview-controls preview-controls-right" :class="y07Classes('preview-controls preview-controls-right')">
        <div v-if="showSelectButton" class="action-btn select-btn" @click="confirmSelect" :class="y07Classes('action-btn select-btn')">
          <image class="btn-icon" :src="require('../../res/svg/choose.png')" resize="contain" :class="y07Classes('btn-icon')"></image>
        </div>
        <div class="action-btn delete-btn" @click="confirmDelete" :class="y07Classes('action-btn delete-btn')">
          <image class="btn-icon" :src="require('../../res/svg/delete.png')" resize="contain" :class="y07Classes('btn-icon')"></image>
        </div>
      </div>

      <div class="preview-controls preview-controls-left" :class="y07Classes('preview-controls preview-controls-left')">
        <div class="zoom-btn close-btn" @click="closePreview" :class="y07Classes('zoom-btn close-btn')">
          <image class="btn-icon" :src="require('../../res/svg/back.png')" resize="contain" :class="y07Classes('btn-icon')"></image>
        </div>
        <div class="zoom-btn" @click="zoomIn" :class="y07Classes('zoom-btn')">
          <image class="btn-icon" :src="require('../../res/svg/big.png')" resize="contain" :class="y07Classes('btn-icon')"></image>
        </div>
        <div class="zoom-btn" @click="zoomOut" :class="y07Classes('zoom-btn')">
          <image class="btn-icon" :src="require('../../res/svg/small.png')" resize="contain" :class="y07Classes('btn-icon')"></image>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-if="!loading && displayItems.length === 0" class="empty" :class="y07Classes('empty')">
      <text class="empty-text" :class="y07Classes('empty-text')">暂无照片或视频</text>
      <text class="empty-sub" :class="y07Classes('empty-sub')">/userdisk/Pictures/</text>
    </div>

    <!-- 右下角刷新按钮 -->
    <div class="fab" @click="refresh" :class="y07Classes('fab')">
      <image class="fab-icon" :src="require('../../res/svg/refresh.png')" resize="contain" :class="y07Classes('fab-icon')"></image>
    </div>
  </div>
</template>

<script>
import { compactPortraitPageMixin } from '../../res/compact_portrait_page.js';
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
const SELECTION_SOURCES = ['apps_chats', 'apps_chaty', 'apps_qqbot', 'apps_assis', 'tools_settings'];

export default {
  mixins: [compactPortraitPageMixin],
  data() {
    return {
      filesBridge: null,
      shell: null,
      modal: null,
      mediaItems: [],
      previewImg: null,
      selectedVideo: null,
      screenWidth: DEFAULT_SCREEN_WIDTH,
      screenHeight: DEFAULT_SCREEN_HEIGHT,
      previewScale: PREVIEW_SCALE_MIN,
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
      const columns = this.compactPortrait ? 3 : COLS;
      const rows = [];
      const itemsToShow = this.displayItems.slice(0, this.loadedCount);
      for (let i = 0; i < itemsToShow.length; i += columns) {
        const row = [];
        for (let j = 0; j < columns; j++) {
          if (itemsToShow[i + j]) {
            row.push(itemsToShow[i + j]);
          }
        }
        rows.push(row);
      }
      return rows;
    },
    gridCellSize() {
      const columns = this.compactPortrait ? 3 : COLS;
      const width = Math.max(Number(this.screenWidth) || (this.compactPortrait ? 936 : DEFAULT_SCREEN_WIDTH), columns * 40);
      const totalGap = (this.compactPortrait ? 12 : GRID_GAP) * (columns - 1);
      const totalPadding = GRID_PADDING * 2;
      return Math.max(Math.floor((width - totalGap - totalPadding - (this.compactPortrait ? 76 : 0)) / columns), 40);
    },
    gridStyle() {
      const padding = this.compactPortrait ? 42 : GRID_PADDING;
      return {
        paddingLeft: padding + 'px',
        paddingRight: padding + 'px',
        paddingTop: (this.compactPortrait ? 83 : padding) + 'px',
        paddingBottom: (this.compactPortrait ? 83 : padding) + 'px',
      };
    },
    gridCellStyle() {
      return {
        width: this.gridCellSize + 'px',
        height: this.gridCellSize + 'px',
        marginRight: (this.compactPortrait ? 12 : GRID_GAP) + 'px',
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
    previewImageWidth() {
      return this.previewViewportWidth;
    },
    previewImageHeight() {
      return Math.max(Math.floor(this.previewViewportHeight * this.previewScale), 1);
    },
    previewCanvasHeight() {
      return Math.max(this.previewViewportHeight, this.previewImageHeight);
    },
    previewVScrollerStyle() {
      return {
        width: this.previewViewportWidth + 'px',
        height: this.previewViewportHeight + 'px',
      };
    },
    previewCanvasStyle() {
      return {
        width: this.previewViewportWidth + 'px',
        height: this.previewCanvasHeight + 'px',
      };
    },
    previewImageStyle() {
      return {
        width: this.previewImageWidth + 'px',
        height: this.previewImageHeight + 'px',
      };
    },
  },
  mounted() {
    this._pageAlive = true;
    try { this.modal = weex.requireModule('modal'); } catch (e) {}
    this._bridgeInitTimer = setTimeout(() => {
      this._bridgeInitTimer = null;
      if (this._pageAlive) this.initBridge();
    }, 500);
  },
  beforeDestroy() {
    this._pageAlive = false;
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    this._bridgeInitTimer = null;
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
            this.screenWidth = (this.compactPortrait ? w : Math.max(w, h)) || (this.compactPortrait ? 936 : DEFAULT_SCREEN_WIDTH);
            this.screenHeight = (this.compactPortrait ? h : Math.min(w, h)) || (this.compactPortrait ? 1994 : DEFAULT_SCREEN_HEIGHT);
            return;
          }
        }
      } catch (e) {}
      this.screenWidth = this.compactPortrait ? 936 : DEFAULT_SCREEN_WIDTH;
      this.screenHeight = this.compactPortrait ? 1994 : DEFAULT_SCREEN_HEIGHT;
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
      this.previewScale = PREVIEW_SCALE_MIN;
      this.previewImg = null;
    },

    zoomIn() {
      this.previewScale = Math.min(this.previewScale + PREVIEW_SCALE_STEP, PREVIEW_SCALE_MAX);
    },

    zoomOut() {
      this.previewScale = Math.max(this.previewScale - PREVIEW_SCALE_STEP, PREVIEW_SCALE_MIN);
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
          $falcon.trigger('tools_gallery', { path: this.previewImg.path });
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
@import "../../styles/y07-portrait.css";

.gallery-y07-portrait { width:936px; height:1994px; }
.y07-grid-scroller { width:936px; height:1994px; }
.y07-grid-row { width:852px; flex-direction:row; margin-bottom:12px; }
.y07-grid-cell { border-radius:22px; overflow:hidden; }
.y07-thumb { border-radius:22px; }
.y07-camera-entry { border-radius:22px; }
.y07-camera-entry-icon { font-size:64px; }
.y07-camera-entry-text { font-size:29px; }
.y07-overlay { width:936px; height:1994px; }
.y07-preview-area { width:936px; height:1994px; }
.y07-preview-controls { width:166px; }
.y07-preview-controls-left { left:42px; top:83px; padding-top:0; }
.y07-preview-controls-right { right:42px; top:83px; bottom:83px; }
.y07-zoom-btn { width:125px; height:125px; border-radius:32px; margin-top:12px; margin-bottom:12px; }
.y07-action-btn { width:125px; height:125px; border-radius:32px; margin-top:12px; margin-bottom:12px; }
.y07-btn-icon { width:52px; height:52px; }
.y07-video-card { width:760px; border-radius:36px; padding:30px; }
.y07-video-card-thumb { width:680px; height:420px; border-radius:28px; }
.y07-video-card-name { width:680px; font-size:34px; }
.y07-video-card-btn { width:190px; height:125px; border-radius:24px; }
.y07-video-card-btn-text { font-size:31px; }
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
}

.preview-v-scroll {
  width: 100%;
  height: 100%;
  justify-content: flex-start;
  align-items: center;
}

.preview-canvas {
  width: 100%;
  justify-content: flex-start;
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
  width: 76px;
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
  margin-left: 10px;
}

.video-card-btn-cancel {
  margin-left: 10px;
  background-color: #5b5b60;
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
