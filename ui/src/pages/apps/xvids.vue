<template>
  <div class="app">
    <!-- ===== 侧边栏 ===== -->
    <div class="sidebar">
      <div class="sb-btn sb-search" @click="goSearch" @tap="goSearch">
        <text class="sb-txt sb-txt-dark">搜</text>
      </div>
      <div
        :class="['sb-btn', 'sb-source', sourceClass]"
        @click="toggleSource"
        @tap="toggleSource"
      >
        <text :class="['sb-txt', sourceTextClass]">{{ sourceLabel }}</text>
      </div>
      <div v-if="navStack.length" class="sb-btn sb-back" @click="goBack" @tap="goBack">
        <text class="sb-txt sb-txt-blue">反{{ navStack.length > 1 ? navStack.length : '' }}</text>
      </div>
      <div class="sb-spacer"></div>
      <div class="sb-dot" :style="{ backgroundColor: dotColor }"></div>
    </div>

    <!-- ===== 主内容 ===== -->
    <div class="content">
      <!-- ===== 空状态 ===== -->
      <div v-if="!hasContent" class="empty-state">
        <text class="empty-icon">{{ isLoading ? '⏳' : '🎬' }}</text>
        <text class="empty-text">{{ tipText }}</text>
        <text v-if="!isLoading" class="empty-sub">{{ currentSource.toUpperCase() }}</text>
      </div>

      <!-- ===== 内容区 ===== -->
      <div v-else class="main-view">
        <!-- 左: 播放器面板 -->
        <div v-if="mainVideo.src" class="player-panel">
          <div class="player-wrap" @click="playVideo" @tap="playVideo">
            <image class="player-thumb" :src="mainVideo.poster || ''" mode="aspectFill"></image>
            <div class="player-overlay">
              <div class="play-circle">
                <text class="play-icon">▶</text>
              </div>
            </div>
          </div>
          <div class="player-info">
            <text class="player-title">{{ mainVideo.title || '未知标题' }}</text>
            <div class="player-meta">
              <div class="meta-tag">
                <text class="meta-txt">{{ currentSource.toUpperCase() }}</text>
              </div>
            </div>
          </div>
        </div>

        <!-- 右: 视频网格 -->
        <scroller class="grid-panel" show-scrollbar="false">
          <div v-for="(row, ri) in videoRows" :key="ri" class="grid-row">
            <div
              v-for="(v, ci) in row"
              :key="ci"
              class="card"
              @click="onCardClick(v)"
              @tap="onCardClick(v)"
            >
              <div class="card-thumb-wrap">
                <image class="card-thumb" :src="v.thumbnail || ''" mode="aspectFill"></image>
                <div v-if="v.duration" class="card-dur-wrap">
                  <text class="card-dur">{{ v.duration }}</text>
                </div>
                <div v-if="v.quality" class="card-quality-wrap">
                  <text class="card-quality">{{ v.quality }}</text>
                </div>
              </div>
              <div class="card-body">
                <text class="card-title">{{ v.title }}</text>
              </div>
            </div>
          </div>
        </scroller>
      </div>
    </div>
  </div>
</template>

<script>
import { XVIDS_API_URL, openKeyboard } from '../../res/base.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

export default {
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      fetchUpdateToken: null,
      baseUrl: XVIDS_API_URL,
      currentSource: 'xvideos',
      keyword: '',
      mainVideo: {},
      relatedVideos: [],
      navStack: [],
      isLoading: false,
      tipText: '点击搜索开始'
    };
  },
  computed: {
    sourceLabel: function () {
      var map = { xvideos: 'XV', wetvag: 'WV', pornhub: 'PH', missav: 'MA' };
      return map[this.currentSource] || 'XV';
    },
    sourceClass: function () {
      var map = { 
        xvideos: 'sb-src-xv', 
        wetvag: 'sb-src-wv', 
        pornhub: 'sb-src-ph',
        missav: 'sb-src-ma'
      };
      return map[this.currentSource] || 'sb-src-xv';
    },
    sourceTextClass: function () {
      var map = { 
        xvideos: 'sb-txt-red', 
        wetvag: 'sb-txt-green', 
        pornhub: 'sb-txt-orange',
        missav: 'sb-txt-purple'
      };
      return map[this.currentSource] || 'sb-txt-red';
    },
    dotColor: function () {
      if (!this.Fetch) return '#ef4444';
      if (this.isLoading) return '#f59e0b';
      return '#22c55e';
    },
    hasContent: function () {
      return !!(this.mainVideo.src || this.relatedVideos.length);
    },
    cols: function () {
      return this.mainVideo.src ? 2 : 5;
    },
    videoRows: function () {
      var c = this.cols;
      var rows = [];
      for (var i = 0; i < this.relatedVideos.length; i += c) {
        rows.push(this.relatedVideos.slice(i, i + c));
      }
      return rows;
    }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.initBridge(); }, 600);
  },
  beforeDestroy: function () {
    if (this.fetchUpdateToken) {
      releaseFetchUpdater(this.fetchUpdateToken);
      this.fetchUpdateToken = null;
    }
  },
  methods: {
    resText: function (r) {
      if (r.text) return r.text();
      return r.body || r._body || '';
    },
    normalizeKbData: function (d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text === 'string') return d.text;
        if (typeof d.data === 'string') return d.data;
        if (typeof d.key === 'string') return d.key;
      }
      return '';
    },

    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
            this.fetchUpdateToken = acquireFetchUpdater(this.Fetch, 32);
          }
        }
      } catch (e) {}
    },

    toggleSource: function () {
      if (this.isLoading) return;
      var sources = ['xvideos', 'wetvag', 'pornhub', 'missav'];
      var idx = sources.indexOf(this.currentSource);
      this.currentSource = sources[(idx + 1) % sources.length];
      this.mainVideo = {};
      this.relatedVideos = [];
      this.navStack = [];
      this.keyword = '';
      this.tipText = '已切换至 ' + this.currentSource.toUpperCase();
    },

    goSearch: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw === null) return;
      this.keyword = kw;
      if (kw && kw.trim && kw.trim().length > 0) this.doSearch();
    },

    goBack: function () {
      if (!this.navStack.length || this.isLoading) return;
      var prev = this.navStack.pop();
      this.mainVideo = prev.mainVideo;
      this.relatedVideos = prev.relatedVideos;
    },

    getSearchUrl: function (keyword) {
      var enc = encodeURIComponent(keyword.trim());
      if (this.currentSource === 'wetvag') {
        return 'https://www.wetvag.com/search.php?q=' + enc;
      } else if (this.currentSource === 'pornhub') {
        return 'https://www.pornhub.com/video/search?search=' + enc;
      } else if (this.currentSource === 'missav') {
        return 'https://missav.ai/search/' + enc;
      }
      return 'https://www.xvideos.com/?k=' + enc;
    },

    doSearch: function () {
      if (!this.keyword || !this.keyword.trim()) return;
      this.navStack = [];
      this.fetchPage(this.getSearchUrl(this.keyword));
    },

    fetchPage: function (url) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.tipText = '正在解析...';
      self.mainVideo = {};
      self.relatedVideos = [];

      var api = self.baseUrl + '/' + self.currentSource + '?url=' + encodeURIComponent(url);
      var p = self.Fetch.fetch(api, { method: 'GET', timeout: 30 });

      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.error) {
            self.tipText = data.error;
          } else {
            self.mainVideo = data.main_video || {};
            self.relatedVideos = data.related_videos || [];
            if (!self.mainVideo.src && !self.relatedVideos.length) {
              self.tipText = '未找到相关内容';
            }
          }
        } catch (e) {
          self.tipText = '解析失败';
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    onCardClick: function (v) {
      if (!v || !v.url || this.isLoading) return;
      this.navStack.push({
        mainVideo: JSON.parse(JSON.stringify(this.mainVideo)),
        relatedVideos: JSON.parse(JSON.stringify(this.relatedVideos))
      });
      this.fetchPage(v.url);
    },

    playVideo: function () {
      if (this.mainVideo.src) {
        $falcon.navTo('tools_video', { path: this.mainVideo.src, title: this.mainVideo.title || '' });
      }
    }
  }
};
</script>

<style scoped>
.app {
  width: 100%;
  height: 100%;
  background-color: #09090b;
  flex-direction: row;
}

/* ===== 侧边栏 ===== */
.sidebar {
  width: 68px;
  background-color: #111113;
  border-right-width: 1px;
  border-right-color: #1e1e22;
  align-items: center;
  padding-top: 16px;
  padding-bottom: 16px;
}

.sb-btn {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-bottom: 8px;
}

.sb-search {
  background-color: #fafafa;
}

.sb-source {
  background-color: #1e1e22;
}

.sb-src-xv {
  border-width: 1px;
  border-color: rgba(220, 38, 38, 0.2);
}

.sb-src-wv {
  border-width: 1px;
  border-color: rgba(22, 163, 74, 0.2);
}

.sb-src-ph {
  border-width: 1px;
  border-color: rgba(249, 115, 22, 0.2);
}

.sb-src-ma {
  border-width: 1px;
  border-color: rgba(168, 85, 247, 0.2);
}

.sb-back {
  background-color: #1e1e22;
}

.sb-txt {
  font-size: 13px;
  font-weight: bold;
}

.sb-txt-dark {
  color: #09090b;
}

.sb-txt-red {
  color: #ef4444;
}

.sb-txt-green {
  color: #22c55e;
}

.sb-txt-orange {
  color: #f97316;
}

.sb-txt-purple {
  color: #a855f7;
}

.sb-txt-blue {
  color: #3b82f6;
}

.sb-spacer {
  flex: 1;
}

.sb-dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-bottom: 8px;
}

/* ===== 主内容 ===== */
.content {
  flex: 1;
}

/* ===== 空状态 ===== */
.empty-state {
  flex: 1;
  justify-content: center;
  align-items: center;
}

.empty-icon {
  font-size: 52px;
  margin-bottom: 12px;
}

.empty-text {
  font-size: 15px;
  font-weight: bold;
  color: #71717a;
  margin-bottom: 6px;
}

.empty-sub {
  font-size: 11px;
  color: #3f3f46;
}

/* ===== 内容区 ===== */
.main-view {
  flex: 1;
  flex-direction: row;
}

/* ===== 播放器面板 ===== */
.player-panel {
  width: 0;
  flex: 1;
  border-right-width: 1px;
  border-right-color: #1e1e22;
  background-color: #0c0c0e;
}

.player-wrap {
  width: 100%;
  height: 259px;
  background-color: #18181b;
  position: relative;
}

.player-thumb {
  width: 100%;
  height: 259px;
  resize-mode: cover;
  object-fit: cover;
}

.player-overlay {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 259px;
  justify-content: center;
  align-items: center;
  background-color: rgba(0, 0, 0, 0.35);
}

.play-circle {
  width: 68px;
  height: 68px;
  border-radius: 34px;
  background-color: rgba(255, 255, 255, 0.15);
  border-width: 2px;
  border-color: rgba(255, 255, 255, 0.35);
  justify-content: center;
  align-items: center;
}

.play-icon {
  color: #ffffff;
  font-size: 26px;
  margin-left: 4px;
}

.player-info {
  padding: 18px;
}

.player-title {
  font-size: 15px;
  font-weight: bold;
  color: #fafafa;
  lines: 3;
  text-overflow: ellipsis;
  line-height: 22px;
  margin-bottom: 14px;
}

.player-meta {
  flex-direction: row;
}

.meta-tag {
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 4px;
  padding-bottom: 4px;
  border-radius: 6px;
  background-color: #1e1e22;
  margin-right: 8px;
}

.meta-txt {
  font-size: 10px;
  font-weight: bold;
  color: #a1a1aa;
}

/* ===== 视频网格 ===== */
.grid-panel {
  flex: 1.25;
  padding: 16px;
}

.grid-row {
  flex-direction: row;
  margin-bottom: 14px;
  justify-content: flex-start;
}

.card {
  width: 0;
  flex-grow: 1;
  flex-shrink: 1;
  background-color: #111113;
  border-radius: 10px;
  margin-right: 12px;
  overflow: hidden;
  border-width: 1px;
  border-color: #1a1a1e;
}

.card:last-child {
  margin-right: 0;
}

/* 缩略图容器 */
.card-thumb-wrap {
  width: 100%;
  height: 120px;
  background-color: #18181b;
  position: relative;
}

.card-thumb {
  width: 100%;
  height: 120px;
  resize-mode: cover;
  object-fit: cover;
}

/* 时长角标 */
.card-dur-wrap {
  position: absolute;
  right: 6px;
  bottom: 6px;
  background-color: rgba(0, 0, 0, 0.85);
  padding-left: 6px;
  padding-right: 6px;
  padding-top: 2px;
  padding-bottom: 2px;
  border-radius: 4px;
}

.card-dur {
  color: #fafafa;
  font-size: 10px;
  font-weight: bold;
}

/* 清晰度角标 */
.card-quality-wrap {
  position: absolute;
  left: 6px;
  top: 6px;
  background-color: rgba(239, 68, 68, 0.9);
  padding-left: 5px;
  padding-right: 5px;
  padding-top: 1px;
  padding-bottom: 1px;
  border-radius: 3px;
}

.card-quality {
  color: #ffffff;
  font-size: 9px;
  font-weight: bold;
}

/* 卡片文字区 */
.card-body {
  padding: 10px;
  height: 50px;
  justify-content: center;
}

.card-title {
  font-size: 11px;
  font-weight: 600;
  color: #d4d4d8;
  lines: 2;
  text-overflow: ellipsis;
  line-height: 16px;
}
</style>
