<template>
  <div class="app">
    <div class="container" :style="rootStyle">
      <!-- ══ 左侧图标竖栏（doge-reader 的 ButtonColumn）══ -->
      <div class="rail" :style="railStyle">
        <div
          v-for="btn in railButtons"
          :key="'rb-' + btn.key"
          class="rail-btn"
          :style="railBtnStyleFor(btn)"
          @click="onRail(btn)"
        >
          <image v-if="btn.icon" class="rail-icon" :src="btn.icon" resize="contain"></image>
          <text v-else class="rail-glyph">{{ btn.glyph }}</text>
        </div>
      </div>

      <!-- ══ 书架 / 首页 ══ -->
      <div v-if="view === 'shelf'" class="content">
        <div class="title-area">
          <text class="page-title">书架</text>
          <text class="title-sub" v-if="shelfBooks.length">{{ shelfBooks.length }} 本</text>
        </div>
        <scroller class="body-scroll" show-scrollbar="false">
          <div v-if="recentBooks.length" class="section">
            <text class="section-label">最近阅读</text>
            <div class="recent-row">
              <div
                v-for="book in recentBooks"
                :key="'rc-' + book.id"
                class="history-card"
                @click="continueReading(book)"
              >
                <text class="history-name">{{ book.name }}</text>
                <text class="history-sub" v-if="getShelfProgress(book.id) >= 0">读到第 {{ getShelfProgress(book.id) + 1 }} 章</text>
                <text class="history-sub" v-else>{{ book.author || '尚未开始阅读' }}</text>
              </div>
            </div>
          </div>

          <div v-if="shelfBooks.length" class="section">
            <text class="section-label">我的书架</text>
            <div
              v-for="(book, idx) in shelfBooks"
              :key="'sb-' + idx"
              class="shelf-row"
              @click="openBookChapters(book, $event)"
            >
              <image class="shelf-cover" :src="book.cover" mode="aspectFill" resize="cover"></image>
              <div class="shelf-info">
                <text class="shelf-name">{{ book.name }}</text>
                <text class="shelf-author">{{ book.author }}</text>
                <text class="shelf-prog" v-if="getShelfProgress(book.id) >= 0">读到第 {{ getShelfProgress(book.id) + 1 }} 章</text>
              </div>
              <div class="shelf-del" data-btn="delete" @click="removeFromShelf(book)">
                <image class="shelf-del-icon" :src="icons.del" resize="contain"></image>
              </div>
            </div>
          </div>

          <div v-for="sec in recommendSections" :key="'sec-' + sec.key" class="section">
            <text class="section-label">{{ sec.title }}</text>
            <scroller class="rec-scroll" scroll-direction="horizontal" show-scrollbar="false">
              <div class="rec-row">
                <div
                  v-for="book in sec.books"
                  :key="'rec-' + sec.key + '-' + book.id"
                  class="rec-card"
                  @click="openBookChapters(book)"
                >
                  <image class="rec-cover" :src="book.cover" mode="aspectFill" resize="cover"></image>
                  <text class="rec-name">{{ book.name }}</text>
                  <text class="rec-author">{{ book.author }}</text>
                </div>
              </div>
            </scroller>
          </div>

          <div v-if="!shelfBooks.length && !recommendSections.length" class="empty-wrap">
            <div v-if="isLoading" class="ld-block">
              <div class="ld-row">
                <div class="ld-spinner"></div>
                <text class="ld-txt">少女祈祷中...</text>
              </div>
            </div>
            <text class="empty-txt" v-else>什么也没有喵... 点击左侧「搜」添加</text>
          </div>
        </scroller>
      </div>

      <!-- ══ 搜索 ══ -->
      <div v-if="view === 'search'" class="content">
        <div class="title-area">
          <text class="page-title">搜索</text>
          <text class="title-sub-loading" v-if="isLoading">少女祈祷中...</text>
          <text class="title-sub" v-else>{{ searchTip }}</text>
          <div class="title-spacer"></div>
          <div class="pill-btn" @click="openKeyboard">
            <text class="pill-btn-txt">{{ keyword ? '换个关键词' : '搜索' }}</text>
          </div>
        </div>
        <scroller class="body-scroll" show-scrollbar="false">
          <div v-if="isLoading" class="ld-block">
            <div class="ld-row">
              <div class="ld-spinner"></div>
              <text class="ld-txt">少女祈祷中...</text>
            </div>
          </div>
          <div class="waterfall">
            <div v-for="(col, ci) in searchColumns" :key="'col-' + ci" class="waterfall-col" :style="waterfallColStyle">
              <div
                v-for="book in col"
                :key="'sr-' + book.id"
                class="book-card"
                :style="bookCardStyle"
                @click="openBookChapters(book)"
              >
                <image class="book-card-cover" :src="book.cover" :style="bookCoverStyle" mode="aspectFill" resize="cover"></image>
                <text class="book-card-name">{{ book.name }}</text>
                <text class="book-card-author">{{ book.author }}</text>
                <text class="book-card-desc" v-if="book.desc">{{ book.desc }}</text>
                <text class="book-card-cat" v-if="book.status">{{ book.status }}</text>
              </div>
            </div>
          </div>
          <div v-if="!isLoading && searchResults.length === 0" class="empty-wrap">
            <text class="empty-txt">{{ keyword ? (searchTip || '什么也没有喵...') : '点击左上角「搜」输入书名' }}</text>
          </div>
        </scroller>
      </div>

      <!-- ══ 章节目录 ══ -->
      <div v-if="view === 'chapters'" class="content">
        <div class="title-area">
          <text class="page-title-book">{{ currentBook.name }}</text>
          <text class="title-sub-loading" v-if="isLoading">少女祈祷中...</text>
          <text class="title-sub" v-else>共 {{ chapterList.length }} 章</text>
          <div class="title-spacer"></div>
          <div class="pill-btn" @click="resumeAudiobookFromProgress">
            <text class="pill-btn-txt">听书</text>
          </div>
          <div class="pill-ghost" @click="openJumpInput">
            <text class="pill-ghost-txt">跳转</text>
          </div>
        </div>
        <scroller class="body-scroll" show-scrollbar="false">
          <div v-if="isLoading" class="ld-block">
            <div class="ld-row">
              <div class="ld-spinner"></div>
              <text class="ld-txt">少女祈祷中...</text>
            </div>
          </div>
          <div
            v-for="item in chapterList"
            :key="'ch-' + item.idx"
            class="menu-card"
            :style="item.idx === lastReadIdx ? menuCardActiveStyle : {}"
            @click="readChapter(item, item.idx)"
          >
            <text class="menu-card-txt">{{ item.idx + 1 }}. {{ item.title }}</text>
          </div>
          <div class="gap-lg"></div>
        </scroller>
      </div>

      <!-- ══ 阅读器 ══ -->
      <div v-if="view === 'read'" class="content">
        <div class="read-head">
          <text class="read-head-title">{{ currentChap.title || currentBook.name }}</text>
          <div class="pill-ghost" @click="openJumpInput">
            <text class="pill-ghost-txt">{{ activeChapIdx + 1 }}/{{ chapterList.length }}</text>
          </div>
        </div>
        <div class="read-progress-track">
          <div class="read-progress-fill" :style="{ width: readPercent + '%' }"></div>
        </div>
        <scroller class="read-body" show-scrollbar="false" ref="readBody"
          :scroll-top="readScrollTop" @scroll="onReadScroll" @touchstart="onReadTouchStart">
          <div class="read-body-inner" @click="onReadBodyTap">
            <div ref="readTop"></div>
            <div v-if="isLoading" class="ld-block">
              <div class="ld-row">
                <div class="ld-spinner"></div>
                <text class="ld-txt">少女祈祷中...</text>
              </div>
            </div>
            <text class="read-text" v-if="!isLoading" :style="{ fontSize: Math.round(fontSize * 1.5) + 'px', lineHeight: Math.round(fontSize * 1.5 * 1.5) + 'px' }">{{ currentChap.content }}</text>
            <div class="read-end-nav">
              <div class="end-btn" @click="refreshCurrentChapter">
                <text class="end-btn-txt">刷新本章</text>
              </div>
              <div
                class="end-btn"
                :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.35' } : {}"
                @click="manualNextChapter"
              >
                <text class="end-btn-txt">下一章 →</text>
              </div>
            </div>
            <div class="gap-lg"></div>
          </div>
        </scroller>
        <div class="listen-dock" v-if="!listenDockCollapsed">
          <div class="listen-info" @click="toggleChapterAudiobook">
            <text class="listen-title">{{ currentAudioLabel }}</text>
            <text class="listen-sub">{{ currentAudioStatus }}</text>
          </div>
          <div class="listen-actions">
            <div class="listen-btn" @click="playPrevAudio"><text class="listen-btn-txt">上一集</text></div>
            <div class="listen-btn-primary" @click="toggleChapterAudiobook">
              <text class="listen-btn-primary-txt">{{ audiobookActive && audioPlaying ? '暂停' : '播放' }}</text>
            </div>
            <div class="listen-btn" @click="playNextAudio"><text class="listen-btn-txt">下一集</text></div>
            <div class="listen-btn" @click="cycleTone"><text class="listen-btn-txt">{{ toneLabel }}</text></div>
            <div class="listen-btn" @click="cycleAudioSpeed"><text class="listen-btn-txt">{{ speedLabel }}</text></div>
          </div>
          <div class="listen-progress-track">
            <div class="listen-progress-fill" :style="{ width: audioProgressPercent + '%' }"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- ══ 抽屉遮罩（.app 直接子节点，absolute 才能盖满全屏；后声明者在上）══ -->
    <div v-if="drawer" class="drawer-mask" @click="closeDrawer"></div>

    <!-- ══ 目录抽屉（阅读中 → 左栏菜单图标）══ -->
    <div v-if="drawer === 'catalog'" class="drawer-panel" :style="catalogDrawerStyle">
      <div class="drawer-head">
        <text class="drawer-title">目录</text>
        <text class="drawer-sub">共 {{ chapterList.length }} 章</text>
        <div class="title-spacer"></div>
        <div class="pill-ghost" @click="openJumpInput">
          <text class="pill-ghost-txt">跳转</text>
        </div>
      </div>
      <scroller class="drawer-scroll" show-scrollbar="false">
        <div
          v-for="chap in chapterList"
          :key="'dc-' + chap.idx"
          class="menu-card"
          :style="chap.idx === activeChapIdx ? menuCardActiveStyle : {}"
          @click="readChapter(chap, chap.idx)"
        >
          <text class="menu-card-txt-active" v-if="chap.idx === activeChapIdx">{{ chap.idx + 1 }}. {{ chap.title }}</text>
          <text class="menu-card-txt" v-else>{{ chap.idx + 1 }}. {{ chap.title }}</text>
        </div>
        <div class="gap-lg"></div>
      </scroller>
    </div>

    <!-- ══ 阅读设置抽屉 ══ -->
    <div v-if="drawer === 'settings'" class="drawer-panel" :style="settingsDrawerStyle">
      <div class="drawer-head">
        <text class="drawer-title">阅读设置</text>
      </div>
      <scroller class="drawer-scroll" show-scrollbar="false">
        <div class="setting-card">
          <text class="setting-item">字号</text>
          <div class="setting-ctrl">
            <div class="ctrl-ghost" @click="changeFontSize(-2)"><text class="pill-ghost-txt">A-</text></div>
            <text class="setting-value">{{ Math.round(fontSize * 1.5) }}</text>
            <div class="ctrl-ghost" @click="changeFontSize(2)"><text class="pill-ghost-txt">A+</text></div>
          </div>
        </div>
        <div class="setting-card">
          <text class="setting-item">自动阅读</text>
          <div class="setting-ctrl">
            <div class="ctrl-pill" @click="cycleAutoReadMode"><text class="pill-btn-txt">{{ autoReadModeLabel }}</text></div>
            <div class="ctrl-ghost" v-if="autoReadMode !== 'off'" @click="cycleAutoReadSpeed">
              <text class="pill-ghost-txt">{{ autoReadSpeedLabel }}</text>
            </div>
            <div class="ctrl-ghost" v-if="autoReadMode !== 'off'" @click="toggleAutoReading">
              <text class="pill-ghost-txt">{{ autoReadPaused ? '继续' : '暂停' }}</text>
            </div>
          </div>
        </div>
        <div class="setting-card">
          <text class="setting-item">听书面板</text>
          <div class="setting-ctrl">
            <div class="ctrl-ghost" @click="listenDockCollapsed = !listenDockCollapsed">
              <text class="pill-ghost-txt">{{ listenDockCollapsed ? '显示' : '收起' }}</text>
            </div>
          </div>
        </div>
        <div class="setting-card">
          <text class="setting-item">章节</text>
          <div class="setting-ctrl">
            <div class="ctrl-ghost" @click="manualPrevChapter"><text class="pill-ghost-txt">上一章</text></div>
            <div class="ctrl-ghost" @click="manualNextChapter"><text class="pill-ghost-txt">下一章</text></div>
          </div>
        </div>
        <div class="setting-card">
          <text class="setting-item">其他</text>
          <div class="setting-ctrl">
            <div class="ctrl-ghost" @click="openJumpInput"><text class="pill-ghost-txt">跳转</text></div>
            <div class="ctrl-ghost" @click="refreshCurrentChapter"><text class="pill-ghost-txt">刷新本章</text></div>
          </div>
        </div>
      </scroller>
    </div>

    <!-- ══ toast：底部通栏（doge 样式）══ -->
    <div v-if="toastMsg" class="toast-wrap">
      <text class="toast-txt">{{ toastMsg }}</text>
    </div>

    <!-- ══ 启动动画罩子（参考 bilis：图标弹出 → 整层淡出；声明在最后保证盖在最上层）══ -->
    <div v-if="bootCover" class="boot-cover" :style="{ opacity: bootCoverOpacity }">
      <image class="boot-icon" :src="require('../../res/desktop/novel.png')" :style="{ transform: 'scale(' + bootIconScale + ')' }"></image>
      <div class="boot-row">
        <div class="ld-spinner"></div>
        <text class="ld-txt">少女祈祷中...</text>
      </div>
    </div>
  </div>
</template>

<script>
import { FANQIE_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import {
  apiUrl, parseApiJson, apiOk, apiErrorMessage,
  fetchCandidates, normalizeSearchResults, normalizeRecommendSections,
  extractCatalogRows, mergeCatalogs, extractDirectoryRows,
  extractChapterContentText, formatChapterContent, formatMs
} from './novel/api.js';

const ICONS = {
  back: require('./novel/icons/back.png'),
  menu: require('./novel/icons/menu.png'),
  next: require('./novel/icons/next.png'),
  del: require('./novel/icons/delete.png'),
  history: require('./novel/icons/history.png'),
  setting: require('./novel/icons/setting.png')
};

export default {
  onShow: function () {
    markDesktopActivity(this, 'apps_novel');
    this.startSyncDesktopState();
    this.scheduleAutoRead();
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_novel');
    this.cancelAutoReadTimer();
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_novel');
  },
  data: function () {
    return {
      icons: ICONS,
      bridge: null,
      Fetch: null,
      Dbase: null,
      apiBase: FANQIE_API_URL,

      keyword: '',
      isLoading: false,
      searchTip: '',

      // 启动动画罩子（参考 bilis 启动罩：图标 scale 弹出 + 整层 opacity 淡出）
      bootCover: true,
      bootCoverOpacity: 1,
      bootIconScale: 0.5,
      _bootFadeTimer: null,

      view: 'shelf', // shelf | search | chapters | read
      drawer: '',    // '' | catalog | settings

      searchResults: [],
      shelfBooks: [],
      progressMap: {}, // bookId -> {chap_idx, time}，loadShelf 时一次遍历构建，渲染不再逐行读存储
      recommendSections: [],

      currentBook: {},
      chapterList: [],
      activeChapIdx: -1,
      lastReadIdx: -1,
      currentChap: {},

      _preloadTimer: null,
      _autoReadTimer: null,
      _autoReadGeneration: 0,
      _progressTimer: null,
      _recommendLoading: false,
      _recommendGen: 0,
      syncTimer: null,
      toastMsg: '',
      toastTimer: null,

      audioToneId: 0,
      audioToneOptions: [
        { id: 0, label: '音色0' },
        { id: 1, label: '音色1' },
        { id: 2, label: '音色2' },
        { id: 4, label: '音色4' },
        { id: 5, label: '音色5' }
      ],

      listenDockCollapsed: true, // UI 放大后阅读区寸土寸金，听书面板默认收起（设置抽屉里展开）
      fontSize: 17,

      nowPlaying: {},
      audioPlaying: false,
      audioPaused: false,
      audioPosition: 0,
      audioDuration: 0,
      audioSpeed: 1.0,
      playQueue: [],
      playQueueIdx: -1,

      screenW: 936,
      screenH: 280,
      autoReadMode: 'off',
      autoReadPaused: true,
      autoPageSeconds: 8,
      autoScrollSpeed: 18,
      readScrollTop: 0,
      readScrollHeight: 0,
      readClientHeight: 0,
      _autoScrollApplyingUntil: 0,
      _lastReadTapAt: 0
    };
  },

  computed: {
    rootStyle: function () {
      return { width: this.screenW + 'px', height: this.screenH + 'px' };
    },
    // doge-reader 的比例单位思路：以屏高为基准（1u = 1% 屏高），保证不同笔型一致
    railWidth: function () {
      return this.u(23) + 20;
    },
    railStyle: function () {
      return { width: this.railWidth + 'px' };
    },
    railButtons: function () {
      if (this.view === 'search') {
        return [
          { key: 'back', icon: ICONS.back, fn: 'showShelf' },
          { key: 'kw', glyph: '搜', fn: 'openKeyboard' }
        ];
      }
      if (this.view === 'chapters') {
        return [
          { key: 'back', icon: ICONS.back, fn: 'goBack' },
          { key: 'listen', glyph: '听', fn: 'resumeAudiobookFromProgress' },
          { key: 'jump', glyph: '跳', fn: 'openJumpInput' }
        ];
      }
      if (this.view === 'read') {
        return [
          { key: 'back', icon: ICONS.back, fn: 'backToChapters' },
          { key: 'catalog', icon: ICONS.menu, fn: 'openCatalogDrawer' },
          { key: 'settings', icon: ICONS.setting, fn: 'openSettingsDrawer' },
          { key: 'next', icon: ICONS.next, fn: 'manualNextChapter' }
        ];
      }
      return [
        { key: 'search', glyph: '搜', primary: true, fn: 'openSearch' },
        { key: 'recent', icon: ICONS.history, fn: 'continueMostRecent' }
      ];
    },
    // 搜索页瀑布流：内容区宽 = 屏宽 - 竖栏 - 内边距
    contentW: function () {
      return this.screenW - this.railWidth - 20;
    },
    searchColCount: function () {
      return Math.max(3, Math.floor(this.contentW / 300));
    },
    waterfallColStyle: function () {
      return { width: this.searchColWidth() + 'px' };
    },
    bookCardStyle: function () {
      return { width: (this.searchColWidth() - 15) + 'px' };
    },
    bookCoverStyle: function () {
      var w = this.searchColWidth() - 15 - 24;
      return { width: w + 'px', height: Math.round(w * 1.3) + 'px' };
    },
    catalogDrawerStyle: function () {
      var w = Math.round(this.screenW * 0.62);
      return { width: w + 'px', height: this.screenH + 'px' };
    },
    settingsDrawerStyle: function () {
      var w = Math.min(520, Math.round(this.screenW * 0.46));
      return { width: w + 'px', height: this.screenH + 'px' };
    },
    menuCardActiveStyle: function () {
      return { backgroundColor: '#004a77' };
    },
    readPercent: function () {
      if (!this.chapterList.length) return 0;
      return Math.round(((this.activeChapIdx + 1) / this.chapterList.length) * 100);
    },
    autoReadModeLabel: function () {
      if (this.autoReadMode === 'page') return '整屏';
      if (this.autoReadMode === 'scroll') return '滚动';
      return '关闭';
    },
    autoReadSpeedLabel: function () {
      return this.autoReadMode === 'page' ? (this.autoPageSeconds + '秒') : (this.autoScrollSpeed + 'px/s');
    },
    recentBooks: function () {
      var self = this;
      var withProgress = this.shelfBooks.filter(function (b) { return self.getShelfProgress(b.id) >= 0; });
      withProgress.sort(function (a, b) {
        var pa = self.progressMap[a.id] || {};
        var pb = self.progressMap[b.id] || {};
        return (pb.time || 0) - (pa.time || 0);
      });
      return withProgress.slice(0, 2);
    },
    toneLabel: function () {
      for (var i = 0; i < this.audioToneOptions.length; i++) {
        if (this.audioToneOptions[i].id === this.audioToneId) return this.audioToneOptions[i].label;
      }
      return '音色' + this.audioToneId;
    },
    speedLabel: function () {
      var r = this.audioSpeed || 1.0;
      var s = r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return s + 'x';
    },
    audiobookActive: function () {
      return !!(this.nowPlaying && this.nowPlaying.sourceType === 'fanqie_audio');
    },
    audioProgressPercent: function () {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    currentAudioLabel: function () {
      if (!this.audiobookActive) return '从当前章节开始听书';
      var title = this.nowPlaying.chapter_title || this.nowPlaying.title || '正在播放';
      return title + ' · ' + this.toneLabel;
    },
    currentAudioStatus: function () {
      if (!this.audiobookActive) return '桌面播控将负责音频播放与后台续播';
      if (this.audioPlaying) return formatMs(this.audioPosition) + ' / ' + formatMs(this.audioDuration);
      if (this.audioPaused) return '已暂停 · ' + formatMs(this.audioPosition);
      return '等待播放';
    },
    searchColumns: function () {
      var n = this.searchColCount;
      var cols = [];
      for (var i = 0; i < n; i++) cols.push([]);
      for (var j = 0; j < this.searchResults.length; j++) {
        cols[j % n].push(this.searchResults[j]);
      }
      return cols;
    }
  },

  mounted: function () {
    var self = this;
    // 启动动画尽早跑（不等 bridge 初始化），时序与 bilis 启动罩一致
    setTimeout(function () { self.bootIconScale = 1; }, 350);
    setTimeout(function () {
      self._bootFadeTimer = setInterval(function () {
        self.bootCoverOpacity -= 0.05;
        if (self.bootCoverOpacity <= 0) {
          clearInterval(self._bootFadeTimer);
          self._bootFadeTimer = null;
          self.bootCover = false;
        }
      }, 30);
    }, 700);
    setTimeout(function () {
      self.initBridge();
      self.initScreenSize();
      self.startSyncDesktopState();
      self.loadRecommend();
      setTimeout(function () {
        self.loadShelf();
      }, 300);
      // 旧缓存迁移可能要批量探测存储键，推迟到首帧之后且只跑一次，避免卡住页面切换
      setTimeout(function () {
        self.autoMergeChapterCaches();
      }, 1200);
    }, 400);
  },
  beforeDestroy: function () {
    clearDesktopActivity(this, 'apps_novel');
    if (this._bootFadeTimer) {
      clearInterval(this._bootFadeTimer);
      this._bootFadeTimer = null;
    }
    if (this._preloadTimer) {
      clearTimeout(this._preloadTimer);
      this._preloadTimer = null;
    }
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.cancelAutoReadTimer();
    if (this._progressTimer) clearTimeout(this._progressTimer);
    this._recommendGen++;
  },

  methods: {
    u: function (v) {
      return Math.round(v * this.screenH / 100);
    },
    searchColWidth: function () {
      var gap = 15;
      return Math.floor((this.contentW - 18 - gap * (this.searchColCount - 1)) / this.searchColCount);
    },

    onRail: function (btn) {
      if (btn && btn.fn && this[btn.fn]) this[btn.fn]();
    },
    openCatalogDrawer: function () {
      this.drawer = 'catalog';
    },
    openSettingsDrawer: function () {
      this.drawer = 'settings';
    },
    closeDrawer: function () {
      this.drawer = '';
    },

    // ── 桥接 / 初始化 ──
    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
          }
          this.Dbase = M.Datas || M.Dbase || null;
          this.loadAutoReadSettings();
        }
      } catch (e) {}
    },
    initScreenSize: function () {
      try {
        var M = this.bridge;
        var Shell = M && (M.Shell || (M.default && M.default.Shell));
        if (Shell && Shell.getSystemStatus) {
          var status = Shell.getSystemStatus();
          if (status && status.size && status.size.width && status.size.height) {
            this.screenW = Number(status.size.width);
            this.screenH = Number(status.size.height);
          } else if (status && status.width && status.height) {
            this.screenW = Number(status.width);
            this.screenH = Number(status.height);
          }
        }
      } catch (e) {}
    },

    toast: function (msg) {
      var self = this;
      self.toastMsg = String(msg || '');
      if (self.toastTimer) clearTimeout(self.toastTimer);
      self.toastTimer = setTimeout(function () {
        self.toastMsg = '';
      }, 2200);
    },

    // ── 网络（解析逻辑在 novel/api.js）──
    apiGet: function (path, params, timeout) {
      if (!this.Fetch) return Promise.reject(new Error('无网络模块'));
      return this.Fetch.fetch(apiUrl(this.apiBase, path, params), { method: 'GET', timeout: timeout || 20 });
    },
    apiGetCandidates: function (candidates, timeout) {
      var self = this;
      return fetchCandidates(self.Fetch, self.apiBase, candidates, timeout);
    },

    // ── 首页推荐（/novel/recommend：热门总榜 + WTS 分类栏目）──
    loadRecommend: function (force) {
      var self = this;
      if (!self.Fetch || self._recommendLoading) return;
      if (!force && self.recommendSections.length) return;
      self._recommendLoading = true;
      var gen = ++self._recommendGen;
      self.apiGet('/novel/recommend', { count: 10, wts: true }, 25).then(function (res) {
        if (gen !== self._recommendGen) return;
        self._recommendLoading = false;
        if (!res || !res.ok) return;
        var payload = parseApiJson(res);
        var sections = normalizeRecommendSections(payload);
        if (sections.length) self.recommendSections = sections;
      }).catch(function () {
        if (gen !== self._recommendGen) return;
        self._recommendLoading = false;
      });
    },
    // ── 自动阅读 / 字号（fanqie 原逻辑）──
    loadAutoReadSettings: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('fq_reader_auto_settings_v1') || {};
        if (saved.mode === 'off' || saved.mode === 'page' || saved.mode === 'scroll') this.autoReadMode = saved.mode;
        if ([3, 5, 8, 12, 20].indexOf(Number(saved.pageSeconds)) >= 0) this.autoPageSeconds = Number(saved.pageSeconds);
        if ([8, 12, 18, 26, 36].indexOf(Number(saved.scrollSpeed)) >= 0) this.autoScrollSpeed = Number(saved.scrollSpeed);
        this.autoReadPaused = this.autoReadMode === 'off';
      } catch (e) {}
    },
    saveAutoReadSettings: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('fq_reader_auto_settings_v1', {
          mode: this.autoReadMode,
          pageSeconds: this.autoPageSeconds,
          scrollSpeed: this.autoScrollSpeed
        });
      } catch (e) {}
    },
    changeFontSize: function (delta) {
      this.pauseAutoReading();
      var newSize = this.fontSize + delta;
      if (newSize < 10) newSize = 10;
      if (newSize > 40) newSize = 40;
      this.fontSize = newSize;
      if (this.Dbase) {
        try {
          this.Dbase.write('fq_fontSize', newSize);
        } catch (e) {}
      }
    },
    cycleAutoReadMode: function () {
      var modes = ['off', 'page', 'scroll'];
      var idx = modes.indexOf(this.autoReadMode);
      this.autoReadMode = modes[(idx + 1) % modes.length];
      this.autoReadPaused = this.autoReadMode === 'off';
      this.saveAutoReadSettings();
      this.cancelAutoReadTimer();
      if (!this.autoReadPaused) this.scheduleAutoRead();
    },
    cycleAutoReadSpeed: function () {
      var list = this.autoReadMode === 'page' ? [3, 5, 8, 12, 20] : [8, 12, 18, 26, 36];
      var value = this.autoReadMode === 'page' ? this.autoPageSeconds : this.autoScrollSpeed;
      var idx = list.indexOf(value);
      value = list[(idx + 1) % list.length];
      if (this.autoReadMode === 'page') this.autoPageSeconds = value;
      else this.autoScrollSpeed = value;
      this.saveAutoReadSettings();
      this.cancelAutoReadTimer();
      this.scheduleAutoRead();
    },
    toggleAutoReading: function () {
      if (this.autoReadMode === 'off') this.autoReadMode = 'page';
      this.autoReadPaused = !this.autoReadPaused;
      this.saveAutoReadSettings();
      if (this.autoReadPaused) this.cancelAutoReadTimer();
      else this.scheduleAutoRead();
    },
    pauseAutoReading: function () {
      if (this.autoReadMode === 'off') return;
      this.autoReadPaused = true;
      this.cancelAutoReadTimer();
    },
    cancelAutoReadTimer: function () {
      this._autoReadGeneration++;
      if (this._autoReadTimer) clearTimeout(this._autoReadTimer);
      this._autoReadTimer = null;
    },
    scheduleAutoRead: function () {
      if (this.view !== 'read' || this.autoReadMode === 'off' || this.autoReadPaused || this.isLoading) return;
      if (this._autoReadTimer) clearTimeout(this._autoReadTimer);
      var generation = ++this._autoReadGeneration;
      var delay = this.autoReadMode === 'page' ? this.autoPageSeconds * 1000 : 100;
      var self = this;
      this._autoReadTimer = setTimeout(function () {
        self._autoReadTimer = null;
        if (generation !== self._autoReadGeneration || self.view !== 'read' || self.autoReadPaused) return;
        self.advanceAutoRead();
      }, delay);
    },
    advanceAutoRead: function () {
      var client = this.readClientHeight || Math.max(80, this.screenH - 90);
      var maxTop = Math.max(0, (this.readScrollHeight || 0) - client);
      if (maxTop > 0 && this.readScrollTop >= maxTop - 6) {
        if (this.activeChapIdx >= this.chapterList.length - 1) {
          this.autoReadPaused = true;
          this.toast('已读完整本书，自动阅读已停止');
          return;
        }
        this.readChapter(this.chapterList[this.activeChapIdx + 1], this.activeChapIdx + 1, true);
        return;
      }
      var delta = this.autoReadMode === 'page'
        ? Math.max(48, client - 32)
        : Math.max(1, this.autoScrollSpeed / 10);
      this._autoScrollApplyingUntil = Date.now() + 180;
      this.readScrollTop = Math.min(maxTop || this.readScrollTop + delta, this.readScrollTop + delta);
      this.scheduleAutoRead();
    },
    onReadScroll: function (e) {
      if (!e) return;
      var top = Number(e.scrollTop || 0);
      this.readScrollHeight = Number(e.scrollHeight || this.readScrollHeight || 0);
      this.readClientHeight = Number(e.clientHeight || this.readClientHeight || 0);
      // 换章/自动翻页的施加窗口内不回写位置：旧章节的尾部滚动事件会把 readScrollTop
      // 带回旧偏移，再经 scroll-top 绑定把页面拖回去（「下一章不回顶」的第二个成因）
      if (Date.now() < this._autoScrollApplyingUntil) return;
      this.readScrollTop = top;
      this.scheduleProgressSave();
    },
    onReadTouchStart: function () {
      if (Date.now() > this._autoScrollApplyingUntil) this.pauseAutoReading();
    },
    onReadBodyTap: function () {
      var now = Date.now();
      if (now - this._lastReadTapAt < 250) return;
      this._lastReadTapAt = now;
      if (this.autoReadMode !== 'off') this.toggleAutoReading();
    },
    scheduleProgressSave: function () {
      var self = this;
      if (this._progressTimer) clearTimeout(this._progressTimer);
      this._progressTimer = setTimeout(function () {
        self._progressTimer = null;
        self.saveProgress(self.activeChapIdx);
      }, 300);
    },
    manualPrevChapter: function () {
      this.pauseAutoReading();
      this.prevChapter();
    },
    manualNextChapter: function () {
      this.pauseAutoReading();
      this.nextChapter();
    },

    // ── 视图切换 ──
    showShelf: function () {
      this.view = 'shelf';
      this.drawer = '';
      if (this.Dbase) {
        try { this.Dbase.write('fq_last_read', null); } catch (e) {}
      }
      this.loadShelf();
      this.loadRecommend();
    },
    openSearch: function () {
      this.view = 'search';
      if (!this.keyword) this.openKeyboard();
    },
    goBack: function () {
      this.view = this.searchResults.length ? 'search' : 'shelf';
      this.drawer = '';
      if (this.view === 'shelf' && this.Dbase) {
        try { this.Dbase.write('fq_last_read', null); } catch (e) {}
      }
    },
    backToChapters: function () {
      this.view = 'chapters';
      this.drawer = '';
    },

    openKeyboard: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw === null || kw === '') return;
      this.keyword = kw;
      this.doSearch();
    },
    openJumpInput: async function () {
      var current = String(this.activeChapIdx >= 0 ? this.activeChapIdx + 1 : 1);
      var val = await openKeyboard(current);
      if (val === null || val === '') return;
      var num = parseInt(val, 10);
      if (isNaN(num) || num < 1) return;
      if (num > this.chapterList.length) num = this.chapterList.length;
      this.drawer = '';
      this.readChapter(this.chapterList[num - 1], num - 1);
    },

    doSearch: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.searchTip = '';
      self.searchResults = [];
      self.view = 'search';
      self.apiGetCandidates([
        { path: '/api/search', params: { key: self.keyword } },
        { path: '/novel/search', params: { key: self.keyword } }
      ], 30).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var payload = parseApiJson(res);
        self.searchResults = normalizeSearchResults(payload);
        self.searchTip = self.searchResults.length ? self.searchResults.length + ' 个结果' : apiErrorMessage(payload);
        if (self.searchResults.length === 0 && apiOk(payload)) self.searchTip = '什么也没有喵...';
        self.isLoading = false;
      }).catch(function (err) {
        self.searchTip = err.message || String(err);
        self.isLoading = false;
      });
    },

    // ── 书架 / 进度（存储键与 fanqie.vue 完全一致，两页数据互通）──
    readProgress: function (bookId) {
      if (!this.Dbase || !bookId) return null;
      try { return this.Dbase.read('fq_progress_' + bookId) || null; } catch (e) { return null; }
    },
    getShelfProgress: function (bookId) {
      var p = bookId ? this.progressMap[bookId] : null;
      if (p && p.chap_idx !== undefined) return p.chap_idx;
      return -1;
    },
    // 每本书只读一次进度，构建内存 map；书架行/最近阅读的渲染不再碰存储
    rebuildProgressMap: function () {
      var map = {};
      if (this.Dbase && Array.isArray(this.shelfBooks)) {
        for (var i = 0; i < this.shelfBooks.length; i++) {
          var b = this.shelfBooks[i];
          if (!b || !b.id) continue;
          var p = this.readProgress(b.id);
          if (p && p.chap_idx !== undefined) map[b.id] = p;
        }
      }
      this.progressMap = map;
    },
    updateProgressMap: function (bookId, entry) {
      var map = {};
      for (var k in this.progressMap) {
        if (Object.prototype.hasOwnProperty.call(this.progressMap, k)) map[k] = this.progressMap[k];
      }
      map[bookId] = entry;
      this.progressMap = map;
    },
    loadShelf: function () {
      if (!this.Dbase) return;
      try {
        var shelf = this.Dbase.read('fq_shelf');
        this.shelfBooks = Array.isArray(shelf) ? shelf : [];

        var toneId = this.Dbase.read('fq_tone_id');
        if (toneId !== undefined && toneId !== null) this.audioToneId = toneId;

        var fontSize = this.Dbase.read('fq_fontSize');
        if (fontSize) this.fontSize = fontSize;

        this.rebuildProgressMap();

        var lastBookId = this.Dbase.read('fq_last_read');
        if (lastBookId) {
          var self = this;
          var book = this.shelfBooks.find(function (b) { return b.id === lastBookId; });
          if (book) {
            this.autoOpenLastRead(book);
          }
        }
      } catch (e) {}
    },
    autoMergeChapterCaches: function () {
      // 只跑一次 + 跳过已聚合的书：以前每次回书架都对每本书盲读 5000 个旧键，
      // 是「退出搜索回主页」卡顿的元凶
      if (this._cacheMerged || !this.Dbase || !this.shelfBooks) return;
      this._cacheMerged = true;
      try {
        for (var i = 0; i < this.shelfBooks.length; i++) {
          var bookId = this.shelfBooks[i].id;
          var bookCacheKey = this.getBookCacheKey(bookId);
          var bookCache = this.Dbase.read(bookCacheKey);
          // 聚合缓存已有内容说明迁移过，直接跳过（否则每本书要盲读 5000 个键）
          if (bookCache) {
            var empty = true;
            for (var k in bookCache) { if (Object.prototype.hasOwnProperty.call(bookCache, k)) { empty = false; break; } }
            if (!empty) continue;
          }
          bookCache = bookCache || {};
          var changed = false;
          // 老版本按单章 key 存正文，迁移进按书聚合的对象里（限 5000 次防死循环）
          for (var j = 0; j < 5000; j++) {
            var oldKey = 'fq_chap_' + bookId + '_' + j;
            var oldData = this.Dbase.read(oldKey);
            if (oldData) {
              bookCache[j] = oldData;
              changed = true;
              if (this.Dbase.remove) this.Dbase.remove(oldKey);
              else if (this.Dbase.delete) this.Dbase.delete(oldKey);
              else this.Dbase.write(oldKey, null);
            }
          }
          if (changed) {
            this.Dbase.write(bookCacheKey, bookCache);
          }
        }
      } catch (e) {}
    },
    autoOpenLastRead: function (book) {
      var self = this;
      try {
        var catalogs = self.Dbase.read('fq_book_catalogs_' + book.id);
        var progress = self.Dbase.read('fq_progress_' + book.id);
        var idx = (progress && progress.chap_idx !== undefined) ? progress.chap_idx : 0;

        if (catalogs && catalogs.length > 0) {
          self.currentBook = book;
          self.chapterList = self.withIdx(catalogs);
          self.lastReadIdx = idx;
          self.activeChapIdx = idx;

          var cached = self.getChapterFromCache(book.id, idx);
          if (cached) {
            self.currentChap = { title: cached.title, content: cached.content };
            self.view = 'read';
            self.scrollToTop();
            self.schedulePreloadNext();

            // 后台刷新目录（先写存储再挂响应式，避免把 idx 标记字段写进缓存）
            self.fetchBookCatalogs(book.id).then(function (chapters) {
              if (self.Dbase) self.Dbase.write('fq_book_catalogs_' + book.id, chapters);
              self.chapterList = self.withIdx(chapters);
            }).catch(function () {});
            return;
          }
        }
      } catch (e) {}
    },
    // 目录项带上自身下标：模板高亮 / 取章直接用，不用再传 index
    withIdx: function (list) {
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!item) continue;
        item.idx = i;
        out.push(item);
      }
      return out;
    },
    saveToShelf: function (book) {
      if (!this.Dbase || !book) return;
      try {
        var shelf = this.Dbase.read('fq_shelf');
        if (!Array.isArray(shelf)) shelf = [];
        for (var i = 0; i < shelf.length; i++) {
          if (shelf[i] && shelf[i].id === book.id) {
            shelf.splice(i, 1);
            break;
          }
        }
        shelf.unshift(book);
        if (shelf.length > 50) shelf = shelf.slice(0, 50);
        this.Dbase.write('fq_shelf', shelf);
        this.shelfBooks = shelf;
      } catch (e) {}
    },
    removeFromShelf: function (book) {
      if (!this.Dbase || !book) return;
      try {
        var shelf = this.Dbase.read('fq_shelf');
        if (!Array.isArray(shelf)) return;
        for (var i = 0; i < shelf.length; i++) {
          if (shelf[i] && shelf[i].id === book.id) {
            shelf.splice(i, 1);
            break;
          }
        }
        this.Dbase.write('fq_shelf', shelf);
        this.shelfBooks = shelf;
      } catch (e) {}
    },
    continueMostRecent: function () {
      var recent = this.recentBooks;
      if (!recent.length) {
        this.toast('还没有阅读记录喵');
        return;
      }
      this.continueReading(recent[0]);
    },
    continueReading: function (book) {
      if (this.isLoading) return;
      var self = this;
      var lastIdx = self.getShelfProgress(book.id);
      if (lastIdx < 0) {
        self.openBookChapters(book);
        return;
      }
      self.currentBook = book;
      self.lastReadIdx = lastIdx;
      self.view = 'chapters';
      self.isLoading = true;
      self.saveToShelf(book);
      self.fetchBookCatalogs(book.id).then(function (chapters) {
        if (self.Dbase) {
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }
        self.chapterList = self.withIdx(chapters);
        if (chapters.length > 0) {
          var targetIdx = Math.min(lastIdx, chapters.length - 1);
          self.isLoading = false;
          self.readChapter(self.chapterList[targetIdx], targetIdx);
          return;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.toast(err.message || '目录加载失败');
        self.isLoading = false;
      });
    },
    openBookChapters: function (book, event) {
      if (this.isLoading) return;
      if (event && event.target) {
        var target = event.target;
        if (target.dataset && target.dataset.btn) return;
        if (target.attr && target.attr.btn) return;
      }
      var self = this;
      self.currentBook = book;
      self.chapterList = [];
      self.activeChapIdx = -1;
      self.view = 'chapters';
      self.isLoading = true;
      self.saveToShelf(book);
      self.lastReadIdx = self.getShelfProgress(book.id);
      self.fetchBookCatalogs(book.id).then(function (chapters) {
        if (self.Dbase) {
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }
        self.chapterList = self.withIdx(chapters);
        self.isLoading = false;
      }).catch(function (err) {
        self.toast(err.message || '目录加载失败');
        self.isLoading = false;
      });
    },

    // ── 章节缓存 ──
    getBookCacheKey: function (bookId) {
      return 'fq_book_cache_' + bookId;
    },
    getChapterFromCache: function (bookId, idx) {
      if (!this.Dbase || !bookId) return null;
      try {
        var bookCache = this.Dbase.read(this.getBookCacheKey(bookId));
        if (bookCache && bookCache[idx]) {
          var cached = bookCache[idx];
          if (cached && cached.content && cached.title) return cached;
        }
        var oldCached = this.Dbase.read('fq_chap_' + bookId + '_' + idx);
        if (oldCached && oldCached.content && oldCached.title) return oldCached;
      } catch (e) {}
      return null;
    },
    saveChapterToCache: function (bookId, idx, title, content) {
      if (!this.Dbase || !bookId) return;
      try {
        var key = this.getBookCacheKey(bookId);
        var bookCache = this.Dbase.read(key) || {};
        bookCache[idx] = {
          title: title,
          content: content,
          time: Date.now()
        };
        this.Dbase.write(key, bookCache);
      } catch (e) {}
    },

    // ── 目录 / 正文抓取 ──
    fetchBookCatalogs: function (bookId) {
      var self = this;
      return Promise.all([
        self.apiGet('/api/catalog', { book_id: String(bookId), source: 'mcp' }, 25).then(function (res) {
          return res && res.ok ? parseApiJson(res) : null;
        }).catch(function () { return null; }),
        self.apiGet('/api/catalog', { book_id: String(bookId), source: 'orz' }, 25).then(function (res) {
          return res && res.ok ? parseApiJson(res) : null;
        }).catch(function () { return null; })
      ]).then(function (results) {
        var merged = mergeCatalogs(
          extractCatalogRows(results[0], 'mcp'),
          extractCatalogRows(results[1], 'orz')
        );
        if (merged.length) return merged;
        return self.apiGet('/novel/directory/' + encodeURIComponent(String(bookId)), null, 30).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          var payload = parseApiJson(res);
          var rows = extractDirectoryRows(payload);
          if (!rows.length) throw new Error(apiErrorMessage(payload) || '目录为空');
          return mergeCatalogs(rows, rows);
        });
      });
    },
    fetchChapterContent: function (itemId) {
      var self = this;
      if (!itemId) return Promise.reject(new Error('章节ID缺失'));
      return self.apiGetCandidates([
        { path: '/api/content', params: { item_id: String(itemId) } },
        { path: '/novel/chapter/' + encodeURIComponent(String(itemId)), params: null },
        { path: '/novel/content', params: { tab: '小说', item_id: String(itemId) } }
      ], 30).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var payload = parseApiJson(res);
        if (!apiOk(payload) || !payload.data) throw new Error(apiErrorMessage(payload));
        var content = extractChapterContentText(payload);
        if (!content) throw new Error(apiErrorMessage(payload) || '正文为空');
        return formatChapterContent(content);
      });
    },

    // ── 预加载 / 刷新 ──
    preloadChapter: function (idx, retryCount) {
      var self = this;
      var retry = retryCount === undefined ? 0 : retryCount;
      if (idx < 0 || idx >= self.chapterList.length) return;
      var chap = self.chapterList[idx];
      if (!chap || !chap.id) return;
      if (chap.content && chap.content.length > 0) return;
      var cached = self.getChapterFromCache(self.currentBook.id, idx);
      if (cached) {
        self.chapterList[idx].content = cached.content;
        if (self.chapterList[idx].title !== cached.title) self.chapterList[idx].title = cached.title;
        return;
      }
      self.fetchChapterContent(chap.id).then(function (content) {
        self.chapterList[idx].content = content;
        self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
      }).catch(function () {
        if (retry < 2) {
          setTimeout(function () {
            self.preloadChapter(idx, retry + 1);
          }, 800);
        }
      });
    },
    schedulePreloadNext: function () {
      var self = this;
      if (self._preloadTimer) clearTimeout(self._preloadTimer);
      self._preloadTimer = setTimeout(function () {
        var nextIdx = self.activeChapIdx + 1;
        if (nextIdx < self.chapterList.length) self.preloadChapter(nextIdx, 0);
      }, 500);
    },
    refreshCurrentChapter: function () {
      if (this.isLoading) return;
      var self = this;
      var idx = self.activeChapIdx;
      var chap = self.chapterList[idx];
      if (!chap || !chap.id) return;
      self.isLoading = true;
      self.currentChap = { title: chap.title, content: '正在刷新…' };
      self.fetchChapterContent(chap.id).then(function (content) {
        self.chapterList[idx].content = content;
        self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
        self.currentChap = { title: chap.title, content: content };
        self.saveProgress(idx);
        self.isLoading = false;
      }).catch(function (err) {
        self.currentChap = { title: chap.title, content: err.message || String(err) };
        self.isLoading = false;
      });
    },

    // ── 阅读（滚动恢复时序与 fanqie.vue 保持一致）──
    readChapter: function (chap, idx, autoContinue) {
      if (this.isLoading) return;
      var self = this;
      self.cancelAutoReadTimer();
      self.activeChapIdx = idx;
      self.lastReadIdx = idx;
      self.view = 'read';
      self.drawer = '';
      if (self.Dbase && self.currentBook && self.currentBook.id) {
        try { self.Dbase.write('fq_last_read', self.currentBook.id); } catch (e) {}
      }
      // 关键：在任何 saveProgress 之前，先根据「切换前的」进度记录决定新章节滚动位置。
      // 只有续读同一章才恢复旧位置；切到新章一律回到开头。否则 saveProgress 会先把
      // 上一章的滚动位置写进新章节进度，restoreChapterScroll 再原样恢复，导致不跳开头。
      var resumeTop = 0;
      if (self.Dbase && self.currentBook && self.currentBook.id) {
        try {
          var p0 = self.Dbase.read('fq_progress_' + self.currentBook.id);
          if (p0 && Number(p0.chap_idx) === Number(idx)) resumeTop = Math.max(0, Number(p0.scroll_top) || 0);
        } catch (e) {}
      }
      self.readScrollTop = resumeTop;
      self._autoScrollApplyingUntil = Date.now() + 200;
      if (chap.content) {
        self.currentChap = { title: chap.title, content: chap.content };
        self.saveProgress(idx);
        self.schedulePreloadNext();
        self.restoreChapterScroll(idx, autoContinue === true);
        return;
      }
      var cached = self.getChapterFromCache(self.currentBook.id, idx);
      if (cached) {
        self.chapterList[idx].content = cached.content;
        self.currentChap = { title: cached.title, content: cached.content };
        self.saveProgress(idx);
        self.schedulePreloadNext();
        self.restoreChapterScroll(idx, autoContinue === true);
        return;
      }
      if (!chap.id) {
        self.currentChap = { title: chap.title, content: '本章暂无正文内容' };
        return;
      }
      self.isLoading = true;
      self.currentChap = { title: chap.title, content: '少女祈祷中...' };
      self.fetchChapterContent(chap.id).then(function (content) {
        self.chapterList[idx].content = content;
        self.currentChap = { title: chap.title, content: content };
        self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
        self.saveProgress(idx);
        self.isLoading = false;
        self.schedulePreloadNext();
        self.restoreChapterScroll(idx, autoContinue === true);
      }).catch(function (err) {
        self.currentChap = { title: chap.title, content: err.message || String(err) };
        self.isLoading = false;
        self.schedulePreloadNext();
        self.restoreChapterScroll(idx, autoContinue === true);
      });
    },
    restoreChapterScroll: function (idx, autoContinue) {
      var top = 0;
      if (this.Dbase && this.currentBook && this.currentBook.id) {
        try {
          var p = this.Dbase.read('fq_progress_' + this.currentBook.id);
          if (p && Number(p.chap_idx) === Number(idx)) top = Math.max(0, Number(p.scroll_top) || 0);
        } catch (e) {}
      }
      this.readScrollTop = top;
      // 新章节必须显式滚回开头：scroll-top 绑定值没变化（0→0）、或与内容替换同帧时，
      // Weex scroller 都不会真正回顶（scrollToTop 的 scrollToElement 是跳转弹窗验证过的做法）
      this._autoScrollApplyingUntil = Date.now() + 400;
      if (!top) this.scrollToTop();
      var self = this;
      if (typeof this.$nextTick === 'function') this.$nextTick(function () { setTimeout(function () {
        if (autoContinue) self.autoReadPaused = false;
        self.scheduleAutoRead();
      }, 40); });
      else setTimeout(function () { if (autoContinue) self.autoReadPaused = false; self.scheduleAutoRead(); }, 50);
    },
    scrollToTop: function () {
      var self = this;
      self.readScrollTop = 0;
      var run = function () {
        try {
          var el = self.$refs.readTop;
          if (el) self.$page.$dom.scrollToElement(el, { offset: 0, animated: false });
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 30); });
      } else {
        setTimeout(run, 50);
      }
    },
    prevChapter: function () {
      if (this.activeChapIdx <= 0) return;
      this.readChapter(this.chapterList[this.activeChapIdx - 1], this.activeChapIdx - 1);
    },
    nextChapter: function () {
      if (this.activeChapIdx >= this.chapterList.length - 1) return;
      this.readChapter(this.chapterList[this.activeChapIdx + 1], this.activeChapIdx + 1);
    },
    saveProgress: function (idx) {
      if (!this.Dbase || !this.currentBook.id) return;
      try {
        var entry = {
          chap_idx: idx,
          scroll_top: Math.max(0, Number(this.readScrollTop) || 0),
          time: Date.now()
        };
        this.Dbase.write('fq_progress_' + this.currentBook.id, entry);
        this.updateProgressMap(this.currentBook.id, entry);
      } catch (e) {}
    },

    // ── 听书（播放由桌面播控负责，这里只发指令 + 轮询状态）──
    sendAudioCommand: function (payload) {
      if (typeof $falcon !== 'undefined' && $falcon.trigger) $falcon.trigger('music_command', payload);
    },
    isFanqieAudioItem: function (song) {
      return !!(song && song.sourceType === 'fanqie_audio');
    },
    buildAudiobookSong: function (chap, idx) {
      var toneId = this.audioToneId;
      return {
        song_mid: 'fanqie_' + String(this.currentBook.id || '') + '_' + idx + '_t' + toneId,
        media_mid: 'fanqie_' + String(this.currentBook.id || '') + '_' + idx,
        title: chap.title || ('第' + (idx + 1) + '章'),
        singer_text: this.currentBook.name || '番茄听书',
        cover: this.currentBook.cover || '',
        duration: 0,
        sourceType: 'fanqie_audio',
        platform: 'fanqie',
        book_id: String(this.currentBook.id || ''),
        chapter_idx: idx,
        chapter_title: chap.title || '',
        audio_item_id: chap.audioId || chap.id || '',
        tone_id: toneId
      };
    },
    buildAudiobookQueue: function () {
      var list = [];
      for (var i = 0; i < this.chapterList.length; i++) {
        var chap = this.chapterList[i];
        if (!chap || !(chap.audioId || chap.id)) continue;
        list.push(this.buildAudiobookSong(chap, i));
      }
      return list;
    },
    playAudiobookFrom: function (index) {
      var idx = typeof index === 'number' ? index : 0;
      if (!this.chapterList.length) return;
      if (idx < 0) idx = 0;
      if (idx >= this.chapterList.length) idx = this.chapterList.length - 1;
      var chap = this.chapterList[idx];
      if (!chap || !(chap.audioId || chap.id)) {
        this.toast('当前章节暂无听书音频');
        return;
      }
      var queue = this.buildAudiobookQueue();
      if (!queue.length) {
        this.toast('当前书籍暂无可播放音频');
        return;
      }
      this.sendAudioCommand({ action: 'play_list_at', list: queue, index: idx });
      this.saveProgress(idx);
      this.lastReadIdx = idx;
      this.nowPlaying = queue[idx];
    },
    resumeAudiobookFromProgress: function () {
      var idx = this.lastReadIdx >= 0 ? this.lastReadIdx : 0;
      if (this.view !== 'read' && this.chapterList[idx]) {
        this.activeChapIdx = idx;
      }
      this.playAudiobookFrom(idx);
    },
    toggleChapterAudiobook: function () {
      if (this.activeChapIdx < 0 || !this.chapterList[this.activeChapIdx]) return;
      if (this.audiobookActive && String(this.nowPlaying.book_id || '') === String(this.currentBook.id || '') && this.nowPlaying.chapter_idx === this.activeChapIdx) {
        this.toggleAudioPlayback();
        return;
      }
      this.playAudiobookFrom(this.activeChapIdx);
    },
    cycleTone: function () {
      var i = 0;
      for (i = 0; i < this.audioToneOptions.length; i++) {
        if (this.audioToneOptions[i].id === this.audioToneId) break;
      }
      var next = this.audioToneOptions[(i + 1) % this.audioToneOptions.length];
      this.audioToneId = next.id;
      if (this.Dbase) {
        try { this.Dbase.write('fq_tone_id', next.id); } catch (e) {}
      }
      this.toast('已切换到 ' + next.label);
      if (this.audiobookActive && String(this.nowPlaying.book_id || '') === String(this.currentBook.id || '')) {
        var idx = typeof this.nowPlaying.chapter_idx === 'number' ? this.nowPlaying.chapter_idx : this.activeChapIdx;
        if (idx >= 0) this.playAudiobookFrom(idx);
      }
    },
    toggleAudioPlayback: function () {
      this.sendAudioCommand({ action: 'toggle' });
    },
    playPrevAudio: function () {
      this.sendAudioCommand({ action: 'prev' });
    },
    playNextAudio: function () {
      this.sendAudioCommand({ action: 'next' });
    },
    cycleAudioSpeed: function () {
      this.sendAudioCommand({ action: 'cycle_speed' });
    },
    startSyncDesktopState: function () {
      var self = this;
      if (self.syncTimer) return;
      self.syncAudioStateFromDesktop();
      self.syncTimer = setInterval(function () {
        self.syncAudioStateFromDesktop();
      }, 500);
    },
    syncAudioStateFromDesktop: function () {
      if (!this.Dbase) return;
      try {
        var state = this.Dbase.read('desktop_player_state');
        var queue = this.Dbase.read('desktop_play_queue');
        this.audioSpeed = (state && state.speed) || 1.0;
        var playingSong = state && state.nowPlaying ? state.nowPlaying : null;
        if (playingSong && this.isFanqieAudioItem(playingSong)) {
          this.nowPlaying = playingSong;
          this.audioPlaying = !!state.playing;
          this.audioPaused = !!state.paused;
          this.audioPosition = state.position || 0;
          this.audioDuration = this.normalizeDurationToMs(state.duration);
        } else {
          this.nowPlaying = {};
          this.audioPlaying = false;
          this.audioPaused = false;
          this.audioPosition = 0;
          this.audioDuration = 0;
        }
        if (Array.isArray(queue)) {
          var fanqieQueue = [];
          for (var i = 0; i < queue.length; i++) {
            if (this.isFanqieAudioItem(queue[i])) fanqieQueue.push(queue[i]);
          }
          this.playQueue = fanqieQueue;
          this.playQueueIdx = -1;
          if (this.audiobookActive && this.nowPlaying.song_mid) {
            for (var j = 0; j < fanqieQueue.length; j++) {
              if (fanqieQueue[j] && fanqieQueue[j].song_mid === this.nowPlaying.song_mid) {
                this.playQueueIdx = j;
                break;
              }
            }
          }
        } else {
          this.playQueue = [];
          this.playQueueIdx = -1;
        }
      } catch (e) {}
    },
    normalizeDurationToMs: function (duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },

    // ── 样式辅助（竖栏整体放大 2/3：14→23、4.4→7.4）──
    railBtnStyleFor: function (btn) {
      return {
        width: this.u(23) + 'px',
        height: this.u(23) + 'px',
        borderRadius: this.u(7.4) + 'px',
        marginBottom: this.u(1.2) + 'px',
        backgroundColor: btn.primary ? '#004a77' : '#1a1b1f',
        alignItems: 'center',
        justifyContent: 'center'
      };
    }
  }
};
</script>

<style scoped>
/* ===== doge-reader 设计语言：深色双表面 + 深蓝/绛红双强调，无阴影无描边 =====
   注意 Weex 约束：只用单类名选择器、样式写长手、lines 是 CSS 属性 */
.app {
  background-color: #080a0c;
}
.container {
  flex-direction: row;
  background-color: #080a0c;
}

/* ── 左侧图标竖栏 ── */
.rail {
  padding-top: 12px;
  padding-left: 10px;
  padding-right: 10px;
  align-items: center;
}
.rail-icon {
  width: 30px;
  height: 30px;
}
.rail-glyph {
  font-size: 23px;
  color: #e3e3e3;
}

/* ── 内容列通用 ── */
.content {
  flex: 1;
  padding-left: 12px;
  padding-right: 18px;
  padding-top: 9px;
  padding-bottom: 9px;
}
.title-area {
  flex-direction: row;
  align-items: center;
  height: 45px;
  padding-right: 6px;
}
.page-title {
  font-size: 26px;
  color: #8e918f;
  margin-right: 15px;
}
.page-title-book {
  font-size: 22px;
  color: #8e918f;
  margin-right: 15px;
  lines: 1;
  text-overflow: ellipsis;
}
.title-sub {
  font-size: 16px;
  color: #8e918f;
}
.title-sub-loading {
  font-size: 16px;
  color: #c2e7ff;
}
.title-spacer {
  flex: 1;
}
.pill-btn {
  background-color: #004a77;
  border-radius: 21px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 18px;
  padding-right: 18px;
  margin-left: 12px;
}
.pill-btn-txt {
  font-size: 16px;
  color: #c2e7ff;
}
.pill-ghost {
  background-color: #1a1b1f;
  border-radius: 21px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 18px;
  padding-right: 18px;
  margin-left: 12px;
}
.pill-ghost-txt {
  font-size: 16px;
  color: #e3e3e3;
}
.pill-btn:active {
  opacity: 0.6;
}
.pill-ghost:active {
  opacity: 0.6;
}
.body-scroll {
  flex: 1;
}
.gap-lg {
  height: 21px;
}

/* ── 书架 ── */
.section {
  margin-bottom: 15px;
}
.section-label {
  font-size: 16px;
  color: #8e918f;
  margin-bottom: 9px;
  margin-top: 3px;
}
.recent-row {
  flex-direction: row;
}
.history-card {
  flex: 1;
  background-color: #1a1b1f;
  border-radius: 18px;
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 18px;
  padding-right: 18px;
  margin-right: 15px;
  justify-content: center;
  animation: fade-in-up 0.4s ease-out 1;
}
.history-card:active {
  opacity: 0.6;
}
.history-name {
  font-size: 20px;
  color: #e3e3e3;
  lines: 1;
  text-overflow: ellipsis;
}
.history-sub {
  font-size: 15px;
  color: #8e918f;
  margin-top: 4px;
  lines: 1;
  text-overflow: ellipsis;
}
.shelf-row {
  flex-direction: row;
  align-items: center;
  background-color: #1a1b1f;
  border-radius: 18px;
  padding-top: 9px;
  padding-bottom: 9px;
  padding-left: 15px;
  padding-right: 15px;
  margin-bottom: 9px;
  animation: fade-in-up 0.4s ease-out 1;
}
.shelf-row:active {
  opacity: 0.6;
}
.shelf-cover {
  width: 60px;
  height: 81px;
  border-radius: 9px;
  background-color: #232428;
}
.shelf-info {
  flex: 1;
  margin-left: 15px;
}
.shelf-name {
  font-size: 20px;
  color: #e3e3e3;
  lines: 1;
  text-overflow: ellipsis;
}
.shelf-author {
  font-size: 15px;
  color: #8e918f;
  margin-top: 3px;
  lines: 1;
  text-overflow: ellipsis;
}
.shelf-prog {
  font-size: 15px;
  color: #c2e7ff;
  margin-top: 3px;
}
.shelf-del {
  width: 51px;
  height: 51px;
  border-radius: 15px;
  background-color: #232428;
  align-items: center;
  justify-content: center;
}
.shelf-del:active {
  opacity: 0.6;
}
.shelf-del-icon {
  width: 24px;
  height: 24px;
}

/* ── 推荐流 ── */
.rec-scroll {
  height: 234px;
}
.rec-row {
  flex-direction: row;
}
.rec-card {
  width: 132px;
  margin-right: 15px;
  animation: fade-in-up 0.4s ease-out 1;
}
.rec-card:active {
  opacity: 0.6;
}
.rec-cover {
  width: 132px;
  height: 177px;
  border-radius: 12px;
  background-color: #232428;
}
.rec-name {
  font-size: 16px;
  color: #e3e3e3;
  margin-top: 6px;
  lines: 1;
  text-overflow: ellipsis;
}
.rec-author {
  font-size: 14px;
  color: #8e918f;
  margin-top: 2px;
  lines: 1;
  text-overflow: ellipsis;
}

/* ── 搜索瀑布流 ── */
.waterfall {
  flex-direction: row;
}
.waterfall-col {
  margin-right: 15px;
}
.book-card {
  background-color: #1a1b1f;
  border-radius: 18px;
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 12px;
  padding-right: 12px;
  margin-bottom: 15px;
  animation: fade-in-up 0.4s ease-out 1;
}
.book-card:active {
  opacity: 0.6;
}
.book-card-cover {
  border-radius: 12px;
  background-color: #232428;
}
.book-card-name {
  font-size: 18px;
  color: #e3e3e3;
  margin-top: 9px;
  lines: 1;
  text-overflow: ellipsis;
}
.book-card-author {
  font-size: 15px;
  color: #8e918f;
  margin-top: 3px;
  lines: 1;
  text-overflow: ellipsis;
}
.book-card-desc {
  font-size: 15px;
  color: #8e918f;
  margin-top: 6px;
  lines: 2;
  text-overflow: ellipsis;
}
.book-card-cat {
  font-size: 14px;
  color: #c2e7ff;
  margin-top: 6px;
}

/* ── 目录列表（menu-card）── */
.menu-card {
  background-color: #1a1b1f;
  border-radius: 12px;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 15px;
  padding-right: 15px;
  margin-bottom: 8px;
}
.menu-card:active {
  opacity: 0.6;
}
.menu-card-txt {
  font-size: 18px;
  color: #e3e3e3;
  lines: 1;
  text-overflow: ellipsis;
}
.menu-card-txt-active {
  font-size: 18px;
  color: #c2e7ff;
  lines: 1;
  text-overflow: ellipsis;
}

/* ── 阅读器 ── */
.read-head {
  flex-direction: row;
  align-items: center;
  height: 42px;
  padding-right: 3px;
}
.read-head-title {
  flex: 1;
  font-size: 18px;
  color: #8e918f;
  lines: 1;
  text-overflow: ellipsis;
}
.read-progress-track {
  height: 3px;
  background-color: #1a1b1f;
  border-radius: 2px;
  margin-bottom: 6px;
}
.read-progress-fill {
  height: 3px;
  background-color: #004a77;
  border-radius: 2px;
}
.read-body {
  flex: 1;
}
.read-body-inner {
  padding-right: 9px;
}
.read-text {
  color: #e3e3e3;
}
.read-end-nav {
  flex-direction: row;
  margin-top: 21px;
}
.end-btn {
  flex: 1;
  height: 57px;
  background-color: #1a1b1f;
  border-radius: 15px;
  align-items: center;
  justify-content: center;
  margin-right: 15px;
}
.end-btn:active {
  opacity: 0.6;
}
.end-btn-txt {
  font-size: 18px;
  color: #e3e3e3;
}

/* ── 听书 dock ── */
.listen-dock {
  background-color: #1a1b1f;
  border-radius: 18px;
  padding-top: 9px;
  padding-bottom: 9px;
  padding-left: 15px;
  padding-right: 15px;
  margin-top: 6px;
}
.listen-info {
  margin-bottom: 6px;
}
.listen-title {
  font-size: 16px;
  color: #e3e3e3;
  lines: 1;
  text-overflow: ellipsis;
}
.listen-sub {
  font-size: 14px;
  color: #8e918f;
  margin-top: 2px;
  lines: 1;
  text-overflow: ellipsis;
}
.listen-actions {
  flex-direction: row;
  margin-bottom: 6px;
}
.listen-btn {
  background-color: #232428;
  border-radius: 18px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 15px;
  padding-right: 15px;
  margin-right: 9px;
}
.listen-btn:active {
  opacity: 0.6;
}
.listen-btn-txt {
  font-size: 15px;
  color: #e3e3e3;
}
.listen-btn-primary {
  background-color: #004a77;
  border-radius: 18px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 15px;
  padding-right: 15px;
  margin-right: 9px;
}
.listen-btn-primary:active {
  opacity: 0.6;
}
.listen-btn-primary-txt {
  font-size: 15px;
  color: #c2e7ff;
}
.listen-progress-track {
  height: 3px;
  background-color: #232428;
  border-radius: 2px;
}
.listen-progress-fill {
  height: 3px;
  background-color: #c2e7ff;
  border-radius: 2px;
}

/* ── 抽屉（目录 / 阅读设置）── */
.drawer-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.4);
}
.drawer-panel {
  position: absolute;
  top: 0;
  right: 0;
  background-color: #080a0c;
  padding-top: 15px;
  padding-bottom: 15px;
  padding-left: 18px;
  padding-right: 18px;
}
.drawer-head {
  flex-direction: row;
  align-items: center;
  margin-bottom: 12px;
}
.drawer-title {
  font-size: 22px;
  color: #8e918f;
  margin-right: 12px;
}
.drawer-sub {
  font-size: 15px;
  color: #8e918f;
}
.drawer-scroll {
  flex: 1;
}
.setting-card {
  background-color: #1a1b1f;
  border-radius: 15px;
  padding-top: 15px;
  padding-bottom: 15px;
  padding-left: 18px;
  padding-right: 18px;
  margin-bottom: 12px;
}
.setting-item {
  font-size: 18px;
  color: #e3e3e3;
  margin-bottom: 9px;
}
.setting-ctrl {
  flex-direction: row;
  align-items: center;
}
.setting-value {
  font-size: 18px;
  color: #c2e7ff;
  margin-right: 12px;
}
/* 抽屉内按钮（区别于标题栏：左边距 0、右间距 8） */
.ctrl-pill {
  background-color: #004a77;
  border-radius: 21px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 18px;
  padding-right: 18px;
  margin-right: 12px;
}
.ctrl-pill:active {
  opacity: 0.6;
}
.ctrl-ghost {
  background-color: #1a1b1f;
  border-radius: 21px;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 18px;
  padding-right: 18px;
  margin-right: 12px;
}
.ctrl-ghost:active {
  opacity: 0.6;
}

/* ── toast ── */
.toast-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #004a77;
  opacity: 0.92;
  padding-top: 14px;
  padding-bottom: 14px;
  padding-left: 21px;
  padding-right: 21px;
  align-items: center;
}
.toast-txt {
  font-size: 18px;
  color: #c2e7ff;
}

.empty-wrap {
  padding-top: 60px;
  align-items: center;
}
.empty-txt {
  font-size: 20px;
  color: #8e918f;
}

/* ── 加载动画（spinner 参考本仓 video.vue 的成熟写法，配色走 doge 强调色）── */
.ld-block {
  align-items: center;
  padding-top: 27px;
  padding-bottom: 27px;
}
.ld-row {
  flex-direction: row;
  align-items: center;
}
.ld-spinner {
  width: 27px;
  height: 27px;
  border-width: 4px;
  border-style: solid;
  border-color: #004a77;
  border-top-color: transparent;
  border-radius: 14px;
  margin-right: 12px;
  animation: ld-spin 0.8s linear infinite;
}
.ld-txt {
  font-size: 18px;
  color: #c2e7ff;
}
@keyframes ld-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* ── 卡片入场（参考 bilis 的 fadeInUp）── */
@keyframes fade-in-up {
  from {
    opacity: 0;
    transform: translateY(15px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ── 启动动画罩子（参考 bilis 启动罩）── */
.boot-cover {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #080a0c;
  z-index: 9999;
  justify-content: center;
  align-items: center;
}
.boot-icon {
  width: 87px;
  height: 87px;
  transition-property: transform;
  transition-duration: 300ms;
  transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
.boot-row {
  flex-direction: row;
  align-items: center;
  margin-top: 18px;
}
</style>
