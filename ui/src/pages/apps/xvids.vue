<template>
  <div class="app">
    <!-- ===== 侧边栏 ===== -->
    <div class="sidebar">
      <div class="sb-btn sb-search" @click="goSearch" @tap="goSearch">
        <text class="sb-txt sb-txt-dark">搜</text>
      </div>
      <div
        :class="['sb-btn', 'sb-source', currentSource === 'xvideos' ? 'sb-src-xv' : 'sb-src-wv']"
        @click="toggleSource"
        @tap="toggleSource"
      >
        <text
          :class="['sb-txt', currentSource === 'xvideos' ? 'sb-txt-red' : 'sb-txt-green']"
        >{{ currentSource === 'xvideos' ? 'XV' : 'WV' }}</text>
      </div>
      <div v-if="navStack.length" class="sb-btn sb-back" @click="goBack" @tap="goBack">
        <text class="sb-txt sb-txt-blue">反{{ navStack.length > 1 ? navStack.length : '' }}</text>
      </div>
      <div class="sb-spacer"></div>
      <div class="sb-dot" :style="{ backgroundColor: dotColor }"></div>
    </div>

    <!-- ===== 主内容 ===== -->
    <div class="content">
      <!-- 顶部栏 -->
      <div class="topbar">
        <text class="topbar-title">{{ topTitle }}</text>
        <div :class="['topbar-badge', currentSource === 'xvideos' ? 'badge-xv' : 'badge-wv']">
          <text
            :class="['badge-txt', currentSource === 'xvideos' ? 'badge-txt-xv' : 'badge-txt-wv']"
          >{{ currentSource === 'xvideos' ? 'XVIDEOS' : 'WETVAG' }}</text>
        </div>
        <div class="topbar-spacer"></div>
        <text class="topbar-count">{{ relatedVideos.length }} videos</text>
      </div>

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
            <!-- 占位卡片保持对齐 -->
            <div v-if="row.length < cols" class="card card-ph"></div>
            <div v-if="row.length < cols - 1" class="card card-ph"></div>
            <div v-if="row.length < cols - 2" class="card card-ph"></div>
            <div v-if="row.length < cols - 3" class="card card-ph"></div>
          </div>
        </scroller>
      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      baseUrl: DEFAULT_API_BASE,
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
    dotColor: function () {
      if (!this.Fetch) return '#ef4444';
      if (this.isLoading) return '#f59e0b';
      return '#22c55e';
    },
    hasContent: function () {
      return !!(this.mainVideo.src || this.relatedVideos.length);
    },
    topTitle: function () {
      if (this.mainVideo.title) return this.mainVideo.title;
      if (this.keyword) return '搜索: ' + this.keyword;
      return '视频浏览器';
    },
    cols: function () {
      return this.mainVideo.src ? 3 : 5;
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
            if (this.Fetch.__update) {
              var F = this.Fetch;
              setInterval(function () { F.__update(); }, 16);
            }
          }
          this.Dbase = M.Datas || M.Dbase || null;
          this.baseUrl = loadApiBase(this.Dbase);
        }
      } catch (e) {}
    },

    toggleSource: function () {
      if (this.isLoading) return;
      this.currentSource = this.currentSource === 'wetvag' ? 'xvideos' : 'wetvag';
      this.mainVideo = {};
      this.relatedVideos = [];
      this.navStack = [];
      this.keyword = '';
      this.tipText = '已切换至 ' + this.currentSource.toUpperCase();
    },

    goSearch: function () {
      var self = this;
      $falcon.navTo('tools_keyboard', { data: self.keyword });
      var handler = function (e) {
        $falcon.off('tools_keyboard', handler);
        var kw = self.normalizeKbData(e.data);
        self.keyword = kw;
        if (kw && kw.trim && kw.trim().length > 0) self.doSearch();
      };
      $falcon.on('tools_keyboard', handler);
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
      var p = self.Fetch.fetch(api, { method: 'GET', timeout: 15 });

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
        $falcon.navTo('tools_video', { path: this.mainVideo.src });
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
  border-color: rgba(220,38,38,0.2);
}

.sb-src-wv {
  border-width: 1px;
  border-color: rgba(22,163,74,0.2);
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

/* ===== 顶部栏 ===== */
.topbar {
  height: 48px;
  flex-direction: row;
  align-items: center;
  padding-left: 20px;
  padding-right: 20px;
  border-bottom-width: 1px;
  border-bottom-color: #1e1e22;
  background-color: #0c0c0e;
}

.topbar-title {
  font-size: 13px;
  font-weight: bold;
  color: #fafafa;
  lines: 1;
  text-overflow: ellipsis;
  max-width: 400px;
}

.topbar-badge {
  margin-left: 12px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 3px;
  padding-bottom: 3px;
  border-radius: 20px;
  background-color: #1e1e22;
}

.badge-xv {
  border-width: 1px;
  border-color: rgba(220,38,38,0.2);
}

.badge-wv {
  border-width: 1px;
  border-color: rgba(22,163,74,0.2);
}

.badge-txt {
  font-size: 10px;
  font-weight: bold;
}

.badge-txt-xv {
  color: #ef4444;
}

.badge-txt-wv {
  color: #22c55e;
}

.topbar-spacer {
  flex: 1;
}

.topbar-count {
  font-size: 11px;
  color: #52525b;
  font-weight: 500;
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
  width: 460px;
  border-right-width: 1px;
  border-right-color: #1e1e22;
  background-color: #0c0c0e;
}

.player-wrap {
  width: 460px;
  height: 259px;
  background-color: #18181b;
}

.player-thumb {
  width: 460px;
  height: 259px;
}

.player-overlay {
  position: absolute;
  left: 0;
  top: 0;
  width: 460px;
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
  flex: 1;
  padding: 16px;
}

.grid-row {
  flex-direction: row;
  margin-bottom: 14px;
}

.card {
  flex: 1;
  background-color: #111113;
  border-radius: 10px;
  margin-right: 12px;
  overflow: hidden;
  border-width: 1px;
  border-color: #1a1a1e;
}

.card-ph {
  background-color: transparent;
  border-color: transparent;
}

/* 缩略图容器 */
.card-thumb-wrap {
  width: 100%;
  height: 120px;
  background-color: #18181b;
}

.card-thumb {
  width: 100%;
  height: 120px;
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
