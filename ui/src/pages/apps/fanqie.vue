<template>
  <div class="app" :class="compactPortrait ? 'y07-portrait-page fanqie-y07-portrait' : ''">
    <div v-if="view === 'shelf'" class="page" :class="y07Classes('page')">
      <scroller class="shelf-scroll" :scroll-direction="compactPortrait ? 'vertical' : 'horizontal'" show-scrollbar="false" :class="y07Classes('shelf-scroll')">
        <div class="shelf-row" :class="y07Classes('shelf-row')">
          <div class="shelf-card shelf-card--search" :style="shelfSearchCardStyle" @click="openSearch" :class="y07Classes('shelf-card shelf-card--search')">
            <div class="search-card-inner" :class="y07Classes('search-card-inner')">
              <text class="search-card-icon" :class="y07Classes('search-card-icon')">搜</text>
              <text class="search-card-txt" :class="y07Classes('search-card-txt')">搜索书籍</text>
              <text class="search-card-sub" :class="y07Classes('search-card-sub')">点击查找新书</text>
            </div>
          </div>
          <div
            v-for="(book, idx) in shelfBooks"
            :key="'sb-' + idx"
            class="shelf-card"
            :style="shelfCardStyle"
            @click="openBookChapters(book, $event)"
           :class="y07Classes('shelf-card')">
            <image class="shelf-cover" :src="book.cover" :style="shelfCoverStyle" mode="aspectFit" resize="contain" :class="y07Classes('shelf-cover')"></image>
            <div class="shelf-card-info" :class="y07Classes('shelf-card-info')">
              <text class="shelf-card-name" :class="y07Classes('shelf-card-name')">{{ book.name }}</text>
              <text class="shelf-card-author" :class="y07Classes('shelf-card-author')">{{ book.author }}</text>
              <text class="shelf-card-prog" v-if="getShelfProgress(book.id) >= 0" :class="y07Classes('shelf-card-prog')">
                读到第 {{ getShelfProgress(book.id) + 1 }} 章
              </text>
              <div class="shelf-card-actions" :class="y07Classes('shelf-card-actions')">
                <div class="shelf-card-btn shelf-card-btn--continue" data-btn="continue" @click="continueReading(book)" :class="y07Classes('shelf-card-btn shelf-card-btn--continue')">
                  <text class="shelf-card-btn-txt" :class="y07Classes('shelf-card-btn-txt')">继续</text>
                </div>
                <div class="shelf-card-btn shelf-card-btn--delete" data-btn="delete" @click="removeFromShelf(book)" :class="y07Classes('shelf-card-btn shelf-card-btn--delete')">
                  <text class="shelf-card-btn-txt shelf-card-btn-txt-delete" :class="y07Classes('shelf-card-btn-txt shelf-card-btn-txt-delete')">删除</text>
                </div>
              </div>
            </div>
          </div>
          <div v-if="shelfBooks.length === 0" class="shelf-empty" :class="y07Classes('shelf-empty')">
            <text class="shelf-empty-txt" :class="y07Classes('shelf-empty-txt')">还没有书，点击左侧蓝色卡片搜索添加</text>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'search'" class="page" :class="y07Classes('page')">
      <div class="page-head" :class="y07Classes('page-head')">
        <div class="head-back" @click="showShelf" :class="y07Classes('head-back')">
          <text class="head-back-icon" :class="y07Classes('head-back-icon')">‹</text>
        </div>
        <div class="search-bar" @click="openKeyboard" :class="y07Classes('search-bar')">
          <text class="search-bar-icon" :class="y07Classes('search-bar-icon')">搜</text>
          <text class="search-bar-kw" :style="keyword ? { color: '#e4e4e7' } : {}" :class="y07Classes('search-bar-kw')">
            {{ keyword || '点击输入书名...' }}
          </text>
        </div>
        <text class="page-sub" v-if="isLoading" style="color: #ff9f0a" :class="y07Classes('page-sub')">搜索中</text>
        <text class="page-sub" v-else :class="y07Classes('page-sub')">{{ searchTip }}</text>
      </div>
      <scroller class="shelf-scroll" :scroll-direction="compactPortrait ? 'vertical' : 'horizontal'" show-scrollbar="false" :class="y07Classes('shelf-scroll')">
        <div class="shelf-row" :class="y07Classes('shelf-row')">
          <div
            v-for="(book, idx) in searchResults"
            :key="'sr-' + idx"
            class="shelf-card"
            @click="openBookChapters(book)"
           :class="y07Classes('shelf-card')">
            <image class="shelf-cover" :src="book.cover" mode="aspectFit" resize="contain" :class="y07Classes('shelf-cover')"></image>
            <div class="shelf-card-info" :class="y07Classes('shelf-card-info')">
              <text class="shelf-card-name" :class="y07Classes('shelf-card-name')">{{ book.name }}</text>
              <text class="shelf-card-author" :class="y07Classes('shelf-card-author')">{{ book.author }}</text>
              <text class="shelf-card-cat" :class="y07Classes('shelf-card-cat')">{{ book.status }}</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'chapters'" class="page" :class="y07Classes('page')">
      <div class="page-head" :class="y07Classes('page-head')">
        <div class="head-back" @click="goBack" :class="y07Classes('head-back')">
          <text class="head-back-icon" :class="y07Classes('head-back-icon')">‹</text>
        </div>
        <div class="head-book-info" :class="y07Classes('head-book-info')">
          <text class="head-book-name" :class="y07Classes('head-book-name')">{{ currentBook.name }}</text>
        </div>
        <div class="head-spacer" :class="y07Classes('head-spacer')"></div>
        <div class="jump-btn" @click="resumeAudiobookFromProgress" :class="y07Classes('jump-btn')">
          <text class="jump-btn-txt" :class="y07Classes('jump-btn-txt')">听书</text>
        </div>
        <div class="jump-btn" @click="cycleTone" :class="y07Classes('jump-btn')">
          <text class="jump-btn-txt" :class="y07Classes('jump-btn-txt')">{{ toneLabel }}</text>
        </div>
        <div class="jump-btn" @click="openJumpInput" :class="y07Classes('jump-btn')">
          <text class="jump-btn-txt" :class="y07Classes('jump-btn-txt')">跳转</text>
        </div>
        <text class="page-sub" v-if="isLoading" style="color: #ff9f0a; margin-left: 8px" :class="y07Classes('page-sub')">加载中</text>
        <text class="chap-count" v-else :class="y07Classes('chap-count')">共 {{ chapterList.length }} 章</text>
      </div>
      <scroller class="chap-scroll" scroll-direction="horizontal" show-scrollbar="false" :class="y07Classes('chap-scroll')">
        <div class="chap-cols" :class="y07Classes('chap-cols')">
          <div v-for="(col, ci) in chapterColumns" :key="'col-' + ci" class="chap-col" :class="y07Classes('chap-col')">
            <div
              v-for="item in col"
              :key="'ch-' + item.idx"
              class="chap-cell"
              :style="item.idx === lastReadIdx ? { backgroundColor: '#27272a', borderColor: '#3f3f46' } : {}"
              @click="readChapter(item.chap, item.idx)"
             :class="y07Classes('chap-cell')">
              <text class="chap-cell-num" :class="y07Classes('chap-cell-num')">{{ item.idx + 1 }}</text>
              <text
                class="chap-cell-title"
                :style="item.idx === lastReadIdx ? { color: '#e4e4e7' } : {}"
               :class="y07Classes('chap-cell-title')">{{ item.chap.title }}</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'read'" class="page" :class="y07Classes('page')">
      <div class="read-bar" :class="y07Classes('read-bar')">
        <div class="read-bar-left" :class="y07Classes('read-bar-left')">
          <div class="head-back" @click="backToChapters" :class="y07Classes('head-back')">
            <text class="head-back-icon" :class="y07Classes('head-back-icon')">‹</text>
          </div>
          <text class="read-bar-title" :class="y07Classes('read-bar-title')">{{ currentChap.title }}</text>
        </div>
        <div class="read-bar-right" :class="y07Classes('read-bar-right')">
          <div class="nav-arrow" @click="changeFontSize(-2)" :class="y07Classes('nav-arrow')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">A-</text>
          </div>
          <div class="nav-arrow" @click="changeFontSize(2)" :class="y07Classes('nav-arrow')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">A+</text>
          </div>
          <div class="nav-arrow" @click="listenDockCollapsed = !listenDockCollapsed" :class="y07Classes('nav-arrow')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">{{ listenDockCollapsed ? '听书' : '收起' }}</text>
          </div>
          <div class="nav-arrow" @click="cycleAutoReadMode" :class="y07Classes('nav-arrow')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">{{ autoReadModeLabel }}</text>
          </div>
          <div class="nav-arrow" v-if="autoReadMode !== 'off'" @click="cycleAutoReadSpeed" :class="y07Classes('nav-arrow')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">{{ autoReadSpeedLabel }}</text>
          </div>
          <div class="nav-arrow" v-if="autoReadMode !== 'off'" @click="toggleAutoReading" :class="y07Classes('nav-arrow')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">{{ autoReadPaused ? '继续' : '暂停' }}</text>
          </div>
          <div
            class="nav-arrow" :class="y07Classes('nav-arrow')"
            :style="activeChapIdx <= 0 ? { opacity: '0.25' } : {}"
            @click="manualPrevChapter"
          >
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">‹ 上一章</text>
          </div>
          <div class="jump-btn" @click="openJumpInput" :class="y07Classes('jump-btn')">
            <text class="jump-btn-txt" :class="y07Classes('jump-btn-txt')">{{ activeChapIdx + 1 }}/{{ chapterList.length }}</text>
          </div>
          <div
            class="nav-arrow nav-arrow--refresh"
            @click="refreshCurrentChapter"
           :class="y07Classes('nav-arrow nav-arrow--refresh')">
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">刷新本章</text>
          </div>
          <div
            class="nav-arrow"
            :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.25' } : {}"
            :class="y07Classes('nav-arrow')"
            @click="manualNextChapter"
          >
            <text class="nav-arrow-txt" :class="y07Classes('nav-arrow-txt')">下一章 ›</text>
          </div>
        </div>
      </div>
      <div class="read-progress-track" :class="y07Classes('read-progress-track')">
        <div class="read-progress-fill" :style="{ width: readPercent + '%' }" :class="y07Classes('read-progress-fill')"></div>
      </div>
      <div class="listen-dock" v-if="!listenDockCollapsed" :class="y07Classes('listen-dock')">
        <div class="listen-info" @click="toggleChapterAudiobook" :class="y07Classes('listen-info')">
          <text class="listen-title" :class="y07Classes('listen-title')">{{ currentAudioLabel }}</text>
          <text class="listen-sub" :class="y07Classes('listen-sub')">{{ currentAudioStatus }}</text>
        </div>
        <div class="listen-actions" :class="y07Classes('listen-actions')">
          <div class="listen-btn" @click="playPrevAudio" :class="y07Classes('listen-btn')">
            <text class="listen-btn-txt" :class="y07Classes('listen-btn-txt')">上一集</text>
          </div>
          <div class="listen-btn listen-btn--primary" @click="toggleChapterAudiobook" :class="y07Classes('listen-btn listen-btn--primary')">
            <text class="listen-btn-txt" :class="y07Classes('listen-btn-txt')">{{ audiobookActive && audioPlaying ? '暂停' : '播放' }}</text>
          </div>
          <div class="listen-btn" @click="playNextAudio" :class="y07Classes('listen-btn')">
            <text class="listen-btn-txt" :class="y07Classes('listen-btn-txt')">下一集</text>
          </div>
          <div class="listen-btn" @click="cycleTone" :class="y07Classes('listen-btn')">
            <text class="listen-btn-txt" :class="y07Classes('listen-btn-txt')">{{ toneLabel }}</text>
          </div>
          <div class="listen-btn" @click="cycleAudioSpeed" :class="y07Classes('listen-btn')">
            <text class="listen-btn-txt" :class="y07Classes('listen-btn-txt')">{{ speedLabel }}</text>
          </div>
        </div>
      </div>
      <div class="listen-progress-track" v-if="!listenDockCollapsed" :class="y07Classes('listen-progress-track')">
        <div class="listen-progress-fill" :style="{ width: audioProgressPercent + '%' }" :class="y07Classes('listen-progress-fill')"></div>
      </div>
      <scroller class="read-body" show-scrollbar="false" ref="readBody"
        :scroll-top="readScrollTop" @scroll="onReadScroll" @touchstart="onReadTouchStart" :class="y07Classes('read-body')">
        <div class="read-body-inner" @click="onReadBodyTap" :class="y07Classes('read-body-inner')">
          <div ref="readTop"></div>
          <text class="read-text" :style="{ fontSize: fontSize + 'px', lineHeight: Math.round(fontSize * 1.7) + 'px' }" :class="y07Classes('read-text')">{{ currentChap.content }}</text>
          <div class="read-end-nav" :class="y07Classes('read-end-nav')">
            <div
              class="end-btn end-btn--refresh"
              @click="refreshCurrentChapter"
             :class="y07Classes('end-btn end-btn--refresh')">
              <text class="end-btn-txt" :class="y07Classes('end-btn-txt')">刷新本章</text>
            </div>
            <div
              class="end-btn"
              :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.25' } : {}"
              :class="y07Classes('end-btn')"
              @click="manualNextChapter"
            >
              <text class="end-btn-txt" :class="y07Classes('end-btn-txt')">下一章 →</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>
    <div v-if="toastMsg" class="toast-wrap" :class="y07Classes('toast-wrap')">
      <text class="toast-txt" :class="y07Classes('toast-txt')">{{ toastMsg }}</text>
    </div>
  </div>
</template>

<script>
import { FANQIE_API_URL, openKeyboard } from '../../res/base.js';
import { compactPortraitPageMixin } from '../../res/compact_portrait_page.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  mixins: [compactPortraitPageMixin],
  onShow: function () {
    markDesktopActivity(this, 'apps_fanqie');
    this.startSyncDesktopState();
    this.scheduleAutoRead();
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_fanqie');
    this.cancelAutoReadTimer();
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_fanqie');
  },
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      apiBase: FANQIE_API_URL,

      keyword: '',
      isLoading: false,
      searchTip: '',

      view: 'shelf', // shelf | search | chapters | read

      searchResults: [],
      shelfBooks: [],

      currentBook: {},
      chapterList: [],
      activeChapIdx: -1,
      lastReadIdx: -1,
      currentChap: {},

      _preloadTimer: null,
      _autoReadTimer: null,
      _autoReadGeneration: 0,
      _progressTimer: null,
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

      listenDockCollapsed: false,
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
    readPercent: function () {
      if (!this.chapterList.length) return 0;
      return Math.round(((this.activeChapIdx + 1) / this.chapterList.length) * 100);
    },
    autoReadModeLabel: function () {
      if (this.autoReadMode === 'page') return '整屏';
      if (this.autoReadMode === 'scroll') return '滚动';
      return '自动';
    },
    autoReadSpeedLabel: function () {
      return this.autoReadMode === 'page' ? (this.autoPageSeconds + '秒') : (this.autoScrollSpeed + 'px/s');
    },
    chapterColumns: function () {
      if (this.compactPortrait) return [this.chapterList.map(function (chap, idx) { return { idx: idx, chap: chap }; })];
      var cols = [];
      var per = this.chapPerCol;
      for (var i = 0; i < this.chapterList.length; i += per) {
        var col = [];
        for (var j = i; j < i + per && j < this.chapterList.length; j++) {
          col.push({ idx: j, chap: this.chapterList[j] });
        }
        cols.push(col);
      }
      return cols;
    },
    chapPerCol: function () {
      var avail = this.screenH - 64;
      var cellH = 30;
      var n = Math.floor(avail / cellH);
      return n < 3 ? 3 : n;
    },
    readBodyStyle: function () {
      return { height: (this.screenH - 48 - 3) + 'px' };
    },
    shelfCoverStyle: function () {
      if (this.compactPortrait) return { width: '260px', height: '360px' };
      var h = this.screenH - 36;
      var w = Math.round(h * 0.72);
      if (w < 100) w = 100;
      if (w > 220) w = 220;
      return { width: w + 'px', height: '100%' };
    },
    shelfCardStyle: function () {
      if (this.compactPortrait) return { width: '852px', height: '420px' };
      var h = this.screenH - 36;
      var w = Math.round(h * 0.72);
      if (w < 100) w = 100;
      if (w > 220) w = 220;
      return { width: (w + 176) + 'px', height: '100%' };
    },
    shelfSearchCardStyle: function () {
      if (this.compactPortrait) return { width: '852px', height: '250px' };
      var h = this.screenH - 36;
      var w = Math.round(h * 0.72);
      if (w < 100) w = 100;
      if (w > 220) w = 220;
      return { width: w + 'px', height: '100%' };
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
      if (this.audioPlaying) return this.formatMs(this.audioPosition) + ' / ' + this.formatMs(this.audioDuration);
      if (this.audioPaused) return '已暂停 · ' + this.formatMs(this.audioPosition);
      return '等待播放';
    }
  },

  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
      self.initScreenSize();
      self.startSyncDesktopState();
      setTimeout(function () {
        self.loadShelf();
      }, 300);
    }, 400);
  },
  beforeDestroy: function () {
    clearDesktopActivity(this, 'apps_fanqie');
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
  },

  methods: {
    normalizeDurationToMs: function (duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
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
      var client = this.readClientHeight || Math.max(80, this.screenH - 54);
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
      this.readScrollTop = top;
      this.readScrollHeight = Number(e.scrollHeight || this.readScrollHeight || 0);
      this.readClientHeight = Number(e.clientHeight || this.readClientHeight || 0);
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

    resText: function (r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      return r.body || r._body || '';
    },
    buildQuery: function (params) {
      var parts = [];
      if (!params) return '';
      for (var k in params) {
        if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
        var v = params[k];
        if (v === undefined || v === null) continue;
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
      }
      return parts.length ? ('?' + parts.join('&')) : '';
    },
    walkJson: function (value, handler) {
      var stack = [value];
      while (stack.length) {
        var current = stack.pop();
        handler(current);
        if (Array.isArray(current)) {
          for (var i = current.length - 1; i >= 0; i--) stack.push(current[i]);
        } else if (current && typeof current === 'object') {
          for (var key in current) {
            if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
            stack.push(current[key]);
          }
        }
      }
    },
    apiGet: function (path, params, timeout) {
      if (!this.Fetch) return Promise.reject(new Error('无网络模块'));
      var url = this.apiBase.replace(/\/+$/, '') + path + this.buildQuery(params);
      return this.Fetch.fetch(url, { method: 'GET', timeout: timeout || 20 });
    },
    apiGetCandidates: function (candidates, timeout) {
      var self = this;
      var idx = 0;
      var lastErr = null;
      var lastRes = null;
      function runNext() {
        if (idx >= candidates.length) {
          if (lastErr) throw lastErr;
          return lastRes;
        }
        var current = candidates[idx++] || {};
        return self.apiGet(current.path, current.params || null, timeout).then(function (res) {
          lastRes = res;
          if (res && (res.ok || res.status !== 404)) return res;
          return runNext();
        }).catch(function (err) {
          lastErr = err;
          return runNext();
        });
      }
      return runNext();
    },
    parseApiJson: function (res) {
      var txt = this.resText(res);
      if (!txt) return null;
      try { return JSON.parse(txt); } catch (e) { return null; }
    },
    apiOk: function (payload) {
      return !!(payload && (payload.code === 200 || payload.code === 1));
    },
    apiErrorMessage: function (payload) {
      if (!payload) return '请求失败';
      if (payload.data && payload.data.error) return payload.data.error;
      if (payload.data && payload.data.msg) return payload.data.msg;
      return payload.error || payload.msg || payload.detail || '请求失败';
    },
    formatChapterContent: function (rawText) {
      if (!rawText) return '（空白章节）';
      var text = String(rawText);
      text = text.replace(/\r\n?/g, '\n');
      text = text.replace(/<br\s*\/?\s*>/gi, '\n');
      text = text.replace(/<\/p\s*>/gi, '\n\n');
      text = text.replace(/<p(?:\s[^>]*)?>/gi, '');
      text = text.replace(/<[^>]+>/g, '');
      text = text.replace(/&nbsp;/gi, ' ');
      text = text.replace(/&quot;/gi, '"');
      text = text.replace(/&#39;/g, "'");
      text = text.replace(/&lt;/gi, '<');
      text = text.replace(/&gt;/gi, '>');
      text = text.replace(/&amp;/gi, '&');
      var lines = text.split('\n');
      var result = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.length > 0) result.push('\u3000\u3000' + line);
      }
      return result.length ? result.join('\n\n') : '（空白章节）';
    },
    formatMs: function (ms) {
      if (!ms || ms <= 0) return '00:00';
      var sec = Math.floor(ms / 1000);
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },

    normalizeSearchResults: function (payload) {
      var list = [];
      if (!this.apiOk(payload) || !payload.data) return list;
      var sourceList = [];
      if (Array.isArray(payload.data)) sourceList = payload.data;
      else if (payload.data && Array.isArray(payload.data.books)) sourceList = payload.data.books;
      if (!sourceList.length) return list;
      for (var i = 0; i < sourceList.length; i++) {
        var b = sourceList[i] || {};
        list.push({
          id: String(b.book_id || b.bookId || b.id || ''),
          name: String(b.title || b.book_name || b.bookName || b.name || ''),
          author: String(b.author || ''),
          desc: String(b.description || b.abstract || b.book_abstract_v2 || b.book_abstract || ''),
          cover: String(b.cover_url || b.thumb_url || b.audio_thumb_url_hd || b.cover || ''),
          status: String(b.status || b.category || '')
        });
      }
      return list.filter(function (item) { return item.id && item.name; });
    },
    extractCatalogRows: function (payload, source) {
      var rows = [];
      if (!this.apiOk(payload) || !Array.isArray(payload.data)) return rows;
      for (var i = 0; i < payload.data.length; i++) {
        var item = payload.data[i] || {};
        var idx = parseInt(item.index, 10);
        if (isNaN(idx) || idx < 1) idx = i + 1;
        rows.push({
          index: idx,
          item_id: String(item.item_id || ''),
          title: String(item.title || ''),
          volume: String(item.volume || ''),
          source: source
        });
      }
      rows.sort(function (a, b) { return a.index - b.index; });
      return rows;
    },
    mergeCatalogs: function (mcpRows, orzRows) {
      var mcpMap = {};
      var orzMap = {};
      var maxIndex = 0;
      var i = 0;
      for (i = 0; i < mcpRows.length; i++) {
        mcpMap[mcpRows[i].index] = mcpRows[i];
        if (mcpRows[i].index > maxIndex) maxIndex = mcpRows[i].index;
      }
      for (i = 0; i < orzRows.length; i++) {
        orzMap[orzRows[i].index] = orzRows[i];
        if (orzRows[i].index > maxIndex) maxIndex = orzRows[i].index;
      }
      var out = [];
      for (i = 1; i <= maxIndex; i++) {
        var mcp = mcpMap[i] || null;
        var orz = orzMap[i] || null;
        if (!mcp && !orz) continue;
        var title = '';
        if (mcp && mcp.title) title = mcp.title;
        else if (orz && orz.title) title = orz.title;
        else title = '第' + i + '章';
        out.push({
          id: mcp && mcp.item_id ? mcp.item_id : '',
          audioId: orz && orz.item_id ? orz.item_id : (mcp && mcp.item_id ? mcp.item_id : ''),
          title: title,
          audioTitle: orz && orz.title ? orz.title : title,
          volume: orz && orz.volume ? orz.volume : '',
          content: ''
        });
      }
      return out;
    },
    extractDirectoryRows: function (payload) {
      var rows = [];
      var base = payload && payload.data !== undefined ? payload.data : payload;
      this.walkJson(base, function (node) {
        if (!node || Array.isArray(node) || typeof node !== 'object') return;
        var itemId = node.item_id || node.itemId || node.chapter_id || node.chapterId || '';
        var title = node.title || node.chapter_title || node.item_title || node.name || '';
        if (!itemId || !title) return;
        var idx = parseInt(
          node.index || node.chapter_index || node.order || node.seq || node.idx || node.chapter_order,
          10
        );
        rows.push({
          index: isNaN(idx) ? 0 : idx,
          item_id: String(itemId),
          title: String(title),
          volume: String(node.volume || node.volume_name || node.volume_title || '')
        });
      });
      var seen = {};
      var normalized = [];
      for (var i = 0; i < rows.length; i++) {
        var key = rows[i].item_id;
        if (!key || seen[key]) continue;
        seen[key] = true;
        normalized.push(rows[i]);
      }
      var hasRealIndex = normalized.some(function (item) { return item.index > 0; });
      if (!hasRealIndex) {
        for (var j = 0; j < normalized.length; j++) normalized[j].index = j + 1;
      }
      normalized.sort(function (a, b) { return a.index - b.index; });
      return normalized;
    },
    extractChapterContentText: function (payload) {
      if (!payload) return '';
      if (payload.data && typeof payload.data.content === 'string') return payload.data.content;
      var base = payload && payload.data !== undefined ? payload.data : payload;
      var content = '';
      this.walkJson(base, function (node) {
        if (content || !node || Array.isArray(node) || typeof node !== 'object') return;
        var value = node.content || node.chapter_content || node.text || node.body || node.article_content || '';
        if (typeof value === 'string' && value.trim()) content = value;
      });
      return content;
    },

    fetchBookCatalogs: function (bookId) {
      var self = this;
      return Promise.all([
        self.apiGet('/api/catalog', { book_id: String(bookId), source: 'mcp' }, 25).then(function (res) {
          return res && res.ok ? self.parseApiJson(res) : null;
        }).catch(function () { return null; }),
        self.apiGet('/api/catalog', { book_id: String(bookId), source: 'orz' }, 25).then(function (res) {
          return res && res.ok ? self.parseApiJson(res) : null;
        }).catch(function () { return null; })
      ]).then(function (results) {
        var merged = self.mergeCatalogs(
          self.extractCatalogRows(results[0], 'mcp'),
          self.extractCatalogRows(results[1], 'orz')
        );
        if (merged.length) return merged;
        return self.apiGet('/novel/directory/' + encodeURIComponent(String(bookId)), null, 30).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          var payload = self.parseApiJson(res);
          var rows = self.extractDirectoryRows(payload);
          if (!rows.length) throw new Error(self.apiErrorMessage(payload) || '目录为空');
          return self.mergeCatalogs(rows, rows);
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
        var payload = self.parseApiJson(res);
        if (!self.apiOk(payload) || !payload.data) throw new Error(self.apiErrorMessage(payload));
        var content = self.extractChapterContentText(payload);
        if (!content) throw new Error(self.apiErrorMessage(payload) || '正文为空');
        return self.formatChapterContent(content);
      });
    },

    showShelf: function () {
      this.view = 'shelf';
      if (this.Dbase) {
        try { this.Dbase.write('fq_last_read', null); } catch (e) {}
      }
      this.loadShelf();
    },
    openSearch: function () {
      this.view = 'search';
      if (!this.keyword) this.openKeyboard();
    },
    goBack: function () {
      this.view = this.searchResults.length ? 'search' : 'shelf';
      if (this.view === 'shelf' && this.Dbase) {
        try { this.Dbase.write('fq_last_read', null); } catch (e) {}
      }
    },
    backToChapters: function () {
      this.view = 'chapters';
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
        var payload = self.parseApiJson(res);
        self.searchResults = self.normalizeSearchResults(payload);
        self.searchTip = self.searchResults.length ? self.searchResults.length + ' 个结果' : self.apiErrorMessage(payload);
        if (self.searchResults.length === 0 && self.apiOk(payload)) self.searchTip = '未找到';
        self.isLoading = false;
      }).catch(function (err) {
        self.searchTip = err.message || String(err);
        self.isLoading = false;
      });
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

        this.autoMergeChapterCaches();

        var lastBookId = this.Dbase.read('fq_last_read');
        if (lastBookId) {
          var self = this;
          var book = this.shelfBooks.find(function(b) { return b.id === lastBookId; });
          if (book) {
            this.autoOpenLastRead(book);
          }
        }
      } catch (e) {}
    },
    autoMergeChapterCaches: function () {
      if (!this.Dbase || !this.shelfBooks) return;
      try {
        for (var i = 0; i < this.shelfBooks.length; i++) {
          var bookId = this.shelfBooks[i].id;
          var bookCacheKey = this.getBookCacheKey(bookId);
          var bookCache = this.Dbase.read(bookCacheKey) || {};
          var changed = false;
          // limit to 5000 checks per book to avoid infinite loops, but realistically it checks cached ones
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
          self.chapterList = catalogs;
          self.lastReadIdx = idx;
          self.activeChapIdx = idx;
          
          var cached = self.getChapterFromCache(book.id, idx);
          if (cached) {
            self.currentChap = { title: cached.title, content: cached.content };
            self.view = 'read';
            self.scrollToTop();
            self.schedulePreloadNext();
            
            // Background update catalogs
            self.fetchBookCatalogs(book.id).then(function (chapters) {
              self.chapterList = chapters;
              if (self.Dbase) self.Dbase.write('fq_book_catalogs_' + book.id, chapters);
            }).catch(function(){});
            return;
          }
        }
      } catch(e) {}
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
    getShelfProgress: function (bookId) {
      if (!this.Dbase) return -1;
      try {
        var p = this.Dbase.read('fq_progress_' + bookId);
        if (p && p.chap_idx !== undefined) return p.chap_idx;
      } catch (e) {}
      return -1;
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
        self.chapterList = chapters;
        if (self.Dbase) {
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }
        if (chapters.length > 0) {
          var targetIdx = Math.min(lastIdx, chapters.length - 1);
          self.isLoading = false;
          self.readChapter(chapters[targetIdx], targetIdx);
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
        self.chapterList = chapters;
        if (self.Dbase) {
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.toast(err.message || '目录加载失败');
        self.isLoading = false;
      });
    },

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
    readChapter: function (chap, idx, autoContinue) {
      if (this.isLoading) return;
      var self = this;
      self.cancelAutoReadTimer();
      self.activeChapIdx = idx;
      self.lastReadIdx = idx;
      self.view = 'read';
      if (self.Dbase && self.currentBook && self.currentBook.id) {
        try { self.Dbase.write('fq_last_read', self.currentBook.id); } catch (e) {}
      }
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
      self.currentChap = { title: chap.title, content: '正在加载…' };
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
      this._autoScrollApplyingUntil = Date.now() + 200;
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
        this.Dbase.write('fq_progress_' + this.currentBook.id, {
          chap_idx: idx,
          scroll_top: Math.max(0, Number(this.readScrollTop) || 0),
          time: Date.now()
        });
      } catch (e) {}
    },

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
    }
  }
};
</script>

<style scoped>
@import "../../styles/y07-portrait.css";

.fanqie-y07-portrait { width:936px; height:1994px; }
.y07-shelf-scroll { width:936px; height:1994px; padding-top:83px; padding-left:42px; padding-right:42px; padding-bottom:83px; }
.y07-shelf-row { width:852px; height:auto; flex-direction:column; align-items:stretch; }
.y07-shelf-card { width:852px; min-height:250px; flex-direction:row; margin-right:0; margin-bottom:24px; border-radius:28px; padding:24px; }
.y07-shelf-cover { width:260px; height:360px; border-radius:20px; }
.y07-shelf-card-info { padding-left:30px; padding-top:12px; }
.y07-shelf-card-name { font-size:38px; line-height:50px; }
.y07-shelf-card-author { font-size:30px; line-height:40px; }
.y07-shelf-card-cat { font-size:28px; }
.y07-shelf-card-prog { font-size:29px; }
.y07-shelf-card-btn { min-width:146px; height:104px; border-radius:52px; }
.y07-search-card-icon { width:104px; height:104px; border-radius:52px; font-size:42px; line-height:104px; }
.y07-search-card-txt { font-size:36px; }
.y07-search-card-sub { font-size:28px; }
.y07-chap-row { width:852px; flex-direction:column; }
.y07-chap-col { width:852px; }
.y07-chap-item { min-height:125px; }
.y07-chap-title { font-size:34px; }
.y07-read-body { width:936px; flex:1; padding-left:42px; padding-right:42px; }
.y07-read-text { font-size:38px; line-height:62px; }
/* ===== 根 ===== */
.app {
  width: 100%;
  height: 100%;
  background-color: #0c0c0f;
  flex-direction: row;
}

/* ===== 页面通用（紧凑布局） ===== */
.page {
  flex: 1;
  height: 100%;
  flex-direction: column;
}

.page-head {
  height: 36px;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 14px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.04);
}

.page-title {
  color: #f4f4f5;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 1.5px;
}

.page-sub {
  color: #52525b;
  font-size: 11px;
  margin-left: 10px;
  font-weight: 500;
}

/* ===== 搜索栏 ===== */
.search-bar {
  height: 26px;
  background-color: #18181b;
  border-radius: 13px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 14px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.search-bar-icon {
  font-size: 11px;
  color: #7c7aed;
  margin-right: 6px;
  font-weight: 700;
}

.search-bar-kw {
  color: #52525b;
  font-size: 12px;
  height: 26px;
  line-height: 26px;
  font-weight: 500;
}

/* ===== 书架横滑（卡片缩小适配 220px 高度） ===== */
.shelf-scroll {
  flex: 1;
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 10px;
  padding-right: 10px;
}

.shelf-row {
  flex-direction: row;
  align-items: stretch;
  height: 100%;
}

/* 卡片：高度撑满，宽度按封面比例动态计算 */
.shelf-card {
  height: 100%;
  flex-direction: row;
  margin-right: 10px;
  background-color: #131316;
  border-radius: 12px;
  padding: 10px;
  flex-shrink: 0;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.shelf-card--search {
  background-color: #1d3a8f;
  border-color: rgba(255, 255, 255, 0.1);
  align-items: center;
  justify-content: center;
}

.search-card-inner {
  align-items: center;
  justify-content: center;
}

.search-card-icon {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  background-color: rgba(255, 255, 255, 0.14);
  color: #dbe6ff;
  font-size: 18px;
  font-weight: 700;
  text-align: center;
  line-height: 44px;
}

.search-card-txt {
  color: #f4f7ff;
  font-size: 13px;
  font-weight: 700;
  margin-top: 10px;
  letter-spacing: 1px;
}

.search-card-sub {
  color: rgba(219, 230, 255, 0.6);
  font-size: 10px;
  margin-top: 4px;
  font-weight: 500;
}

.shelf-cover {
  height: 100%;
  background-color: #1c1c20;
  flex-shrink: 0;
  border-radius: 8px;
}

.shelf-card-info {
  flex: 1;
  flex-direction: column;
  padding-top: 4px;
  padding-left: 10px;
  padding-right: 4px;
  padding-bottom: 2px;
  justify-content: flex-start;
}

.shelf-card-name {
  color: #f4f4f5;
  font-size: 14px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
  letter-spacing: 0.2px;
}

.shelf-card-author {
  color: #71717a;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
  font-weight: 500;
}

.shelf-card-cat {
  color: #52525b;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  font-weight: 500;
}

.shelf-card-prog {
  color: #7c7aed;
  font-size: 11px;
  margin-top: 4px;
  margin-bottom: 6px;
  font-weight: 600;
}

.shelf-card-actions {
  flex-direction: row;
  margin-top: auto;
}

.shelf-card-btn {
  height: 26px;
  padding-left: 14px;
  padding-right: 14px;
  border-radius: 13px;
  align-items: center;
  justify-content: center;
  margin-right: 6px;
}

.shelf-card-btn--continue {
  background-color: #7c7aed;
}

.shelf-card-btn--delete {
  background-color: #1c1c20;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.06);
}

.shelf-card-btn-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  line-height: 26px;
}

.shelf-card-btn-txt-delete {
  color: #a1a1aa;
}

.shelf-empty {
  flex: 1;
  height: 200px;
  justify-content: center;
  align-items: center;
  padding-left: 30px;
}

.shelf-empty-txt {
  color: #3f3f46;
  font-size: 12px;
  font-weight: 500;
}

/* ===== 章节目录 ===== */
.head-back {
  width: 26px;
  height: 26px;
  border-radius: 13px;
  background-color: #18181b;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.head-back-icon {
  color: #d4d4d8;
  font-size: 16px;
  font-weight: bold;
  text-align: center;
  line-height: 26px;
}

.head-book-info {
  flex-direction: column;
  justify-content: center;
  max-width: 180px;
}

.head-book-name {
  color: #f4f4f5;
  font-size: 13px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
}

.head-spacer {
  flex: 1;
}

.jump-btn {
  height: 24px;
  background-color: #18181b;
  border-radius: 12px;
  padding-left: 12px;
  padding-right: 12px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
  margin-left: 8px;
}

.jump-btn-txt {
  color: #d4d4d8;
  font-size: 11px;
  line-height: 24px;
  font-weight: 600;
}

.chap-count {
  color: #52525b;
  font-size: 11px;
  margin-left: 10px;
  font-weight: 500;
}

.chap-scroll {
  flex: 1;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 10px;
}

.chap-cols {
  flex-direction: row;
}

.chap-col {
  flex-direction: column;
  width: 200px;
  margin-right: 6px;
  flex-shrink: 0;
}

.chap-cell {
  flex-direction: row;
  align-items: center;
  height: 28px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 7px;
  margin-bottom: 2px;
  border-width: 1px;
  border-color: transparent;
  background-color: #131316;
}

.chap-cell-num {
  color: #52525b;
  font-size: 10px;
  width: 28px;
  text-align: right;
  margin-right: 8px;
  flex-shrink: 0;
  font-weight: 600;
}

.chap-cell-title {
  color: #a1a1aa;
  font-size: 11px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
  font-weight: 500;
}

/* ===== 阅读页（横向滚动正文 - 关键优化） ===== */
.read-bar {
  height: 32px;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 14px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.04);
}

.read-bar-left {
  flex-direction: row;
  align-items: center;
  flex: 1;
  overflow: hidden;
}

.read-bar-title {
  color: #d4d4d8;
  font-size: 12px;
  margin-left: 8px;
  lines: 1;
  text-overflow: ellipsis;
  font-weight: 600;
}

.read-bar-right {
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}

.nav-arrow {
  height: 24px;
  padding-left: 10px;
  padding-right: 10px;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background-color: #18181b;
  margin-left: 6px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.nav-arrow-txt {
  color: #d4d4d8;
  font-size: 11px;
  line-height: 24px;
  font-weight: 600;
}

/* 进度条 */
.read-progress-track {
  height: 2px;
  background-color: #18181b;
  flex-shrink: 0;
}

.read-progress-fill {
  height: 2px;
  background-color: #7c7aed;
}

.listen-dock {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 14px;
  padding-right: 14px;
  padding-top: 8px;
  padding-bottom: 8px;
  background-color: rgba(18, 18, 22, 0.92);
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.04);
}

.listen-info {
  flex: 1;
  overflow: hidden;
  padding-right: 12px;
}

.listen-title {
  color: #ededf0;
  font-size: 12px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
}

.listen-sub {
  color: #8f9098;
  font-size: 10px;
  margin-top: 2px;
  lines: 1;
  text-overflow: ellipsis;
}

.listen-actions {
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}

.listen-btn {
  height: 26px;
  min-width: 56px;
  padding-left: 10px;
  padding-right: 10px;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  background-color: #1b1b20;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
  margin-left: 6px;
}

.listen-btn--primary {
  background-color: #5b58d8;
  border-color: rgba(124, 122, 237, 0.4);
}

.listen-btn-txt {
  color: #e7e7ea;
  font-size: 10px;
  font-weight: 600;
}

.listen-progress-track {
  height: 2px;
  background-color: rgba(124, 122, 237, 0.14);
}

.listen-progress-fill {
  height: 2px;
  background-color: #9c9bff;
}

/* 正文 - 超宽屏阅读优化：左右大量留白 + 行距适中 */
.read-body {
  flex: 1;
}

.read-body-inner {
  padding-top: 12px;
  padding-bottom: 16px;
  padding-left: 60px;
  padding-right: 60px;
}

.read-text {
  color: #d4d4d8;
  font-size: 17px;
  line-height: 29px;
  letter-spacing: 0.4px;
}

.read-end-nav {
  flex-direction: row;
  justify-content: center;
  padding-top: 16px;
  padding-bottom: 8px;
}

.end-btn {
  height: 28px;
  padding-left: 22px;
  padding-right: 22px;
  background-color: #18181b;
  border-radius: 14px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.end-btn--refresh {
  margin-right: 10px;
}

.end-btn-txt {
  color: #d4d4d8;
  font-size: 11px;
  line-height: 28px;
  font-weight: 600;
}

.toast-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 14px;
  align-items: center;
  justify-content: center;
}

.toast-txt {
  max-width: 360px;
  padding-left: 14px;
  padding-right: 14px;
  padding-top: 8px;
  padding-bottom: 8px;
  background-color: rgba(10, 10, 12, 0.92);
  color: #f4f4f5;
  font-size: 11px;
  border-radius: 16px;
  text-align: center;
}
</style>
