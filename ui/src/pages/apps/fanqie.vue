<template>
  <div class="app">
    <div v-if="view === 'shelf'" class="page">
      <div class="page-head">
        <text class="page-title">书 架</text>
        <text class="page-sub">{{ shelfBooks.length ? shelfBooks.length + ' 本' : '' }}</text>
        <div class="search-bar" style="margin-left: 20px" @click="openSearch" @tap="openSearch">
          <text class="search-bar-icon" style="pointer-events: none;">搜</text>
          <text class="search-bar-kw" style="pointer-events: none;">点击输入书名...</text>
        </div>
      </div>
      <scroller class="shelf-scroll" scroll-direction="horizontal" show-scrollbar="false">
        <div class="shelf-row">
          <div
            v-for="(book, idx) in shelfBooks"
            :key="'sb-' + idx"
            class="shelf-card"
            @click="openBookChapters(book, $event)"
          >
            <image class="shelf-cover" :src="book.cover" resize="contain"></image>
            <div class="shelf-card-info">
              <text class="shelf-card-name">{{ book.name }}</text>
              <text class="shelf-card-author">{{ book.author }}</text>
              <text class="shelf-card-prog" v-if="getShelfProgress(book.id) >= 0">
                读到第 {{ getShelfProgress(book.id) + 1 }} 章
              </text>
              <div class="shelf-card-actions">
                <div class="shelf-card-btn shelf-card-btn--continue" data-btn="continue" @click="continueReading(book)">
                  <text class="shelf-card-btn-txt" style="pointer-events: none;">继续</text>
                </div>
                <div class="shelf-card-btn shelf-card-btn--delete" data-btn="delete" @click="removeFromShelf(book)">
                  <text class="shelf-card-btn-txt shelf-card-btn-txt-delete" style="pointer-events: none;">删除</text>
                </div>
              </div>
            </div>
          </div>
          <div v-if="shelfBooks.length === 0" class="shelf-empty">
            <text class="shelf-empty-txt">还没有书，点击上方搜索添加</text>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'search'" class="page">
      <div class="page-head">
        <div class="head-back" @click="showShelf" @tap="showShelf">
          <text class="head-back-icon" style="pointer-events: none;">‹</text>
        </div>
        <div class="search-bar" @click="openKeyboard" @tap="openKeyboard">
          <text class="search-bar-icon" style="pointer-events: none;">搜</text>
          <text class="search-bar-kw" :style="keyword ? { color: '#e4e4e7' } : {}" style="pointer-events: none;">
            {{ keyword || '点击输入书名...' }}
          </text>
        </div>
        <text class="page-sub" v-if="isLoading" style="color: #ff9f0a">搜索中</text>
        <text class="page-sub" v-else>{{ searchTip }}</text>
      </div>
      <scroller class="shelf-scroll" scroll-direction="horizontal" show-scrollbar="false">
        <div class="shelf-row">
          <div
            v-for="(book, idx) in searchResults"
            :key="'sr-' + idx"
            class="shelf-card"
            @click="openBookChapters(book)"
            @tap="openBookChapters(book)"
          >
            <image class="shelf-cover" :src="book.cover" resize="contain"></image>
            <div class="shelf-card-info">
              <text class="shelf-card-name">{{ book.name }}</text>
              <text class="shelf-card-author">{{ book.author }}</text>
              <text class="shelf-card-cat">{{ book.status }}</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'chapters'" class="page">
      <div class="page-head">
        <div class="head-back" @click="goBack" @tap="goBack">
          <text class="head-back-icon" style="pointer-events: none;">‹</text>
        </div>
        <div class="head-book-info">
          <text class="head-book-name">{{ currentBook.name }}</text>
        </div>
        <div class="head-spacer"></div>
        <div class="jump-btn" @click="resumeAudiobookFromProgress" @tap="resumeAudiobookFromProgress">
          <text class="jump-btn-txt" style="pointer-events: none;">听书</text>
        </div>
        <div class="jump-btn" @click="cycleTone" @tap="cycleTone">
          <text class="jump-btn-txt" style="pointer-events: none;">{{ toneLabel }}</text>
        </div>
        <div class="jump-btn" @click="openJumpInput" @tap="openJumpInput">
          <text class="jump-btn-txt" style="pointer-events: none;">跳转</text>
        </div>
        <div class="jump-btn jump-btn--download" @click="downloadBookTxt" @tap="downloadBookTxt">
          <text class="jump-btn-txt" style="pointer-events: none;">下载</text>
        </div>
        <text class="page-sub" v-if="isLoading" style="color: #ff9f0a; margin-left: 8px">加载中</text>
        <text class="chap-count" v-else>共 {{ chapterList.length }} 章</text>
      </div>
      <scroller class="chap-scroll" scroll-direction="horizontal" show-scrollbar="false">
        <div class="chap-cols">
          <div v-for="(col, ci) in chapterColumns" :key="'col-' + ci" class="chap-col">
            <div
              v-for="item in col"
              :key="'ch-' + item.idx"
              class="chap-cell"
              :style="item.idx === lastReadIdx ? { backgroundColor: '#27272a', borderColor: '#3f3f46' } : {}"
              @click="readChapter(item.chap, item.idx)"
              @tap="readChapter(item.chap, item.idx)"
            >
              <text class="chap-cell-num" style="pointer-events: none;">{{ item.idx + 1 }}</text>
              <text
                class="chap-cell-title"
                :style="item.idx === lastReadIdx ? { color: '#e4e4e7' } : {}"
                style="pointer-events: none;"
              >{{ item.chap.title }}</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'read'" class="page">
      <div class="read-bar">
        <div class="read-bar-left">
          <div class="head-back" @click="backToChapters" @tap="backToChapters">
            <text class="head-back-icon" style="pointer-events: none;">‹</text>
          </div>
          <text class="read-bar-title">{{ currentChap.title }}</text>
        </div>
        <div class="read-bar-right">
          <div class="nav-arrow" @click="changeFontSize(-2)" @tap="changeFontSize(-2)">
            <text class="nav-arrow-txt" style="pointer-events: none;">A-</text>
          </div>
          <div class="nav-arrow" @click="changeFontSize(2)" @tap="changeFontSize(2)">
            <text class="nav-arrow-txt" style="pointer-events: none;">A+</text>
          </div>
          <div class="nav-arrow" @click="listenDockCollapsed = !listenDockCollapsed" @tap="listenDockCollapsed = !listenDockCollapsed">
            <text class="nav-arrow-txt" style="pointer-events: none;">{{ listenDockCollapsed ? '听书' : '收起' }}</text>
          </div>
          <div
            class="nav-arrow"
            :style="activeChapIdx <= 0 ? { opacity: '0.25' } : {}"
            @click="prevChapter"
            @tap="prevChapter"
          >
            <text class="nav-arrow-txt" style="pointer-events: none;">‹ 上一章</text>
          </div>
          <div class="jump-btn" @click="openJumpInput" @tap="openJumpInput">
            <text class="jump-btn-txt" style="pointer-events: none;">{{ activeChapIdx + 1 }}/{{ chapterList.length }}</text>
          </div>
          <div
            class="nav-arrow nav-arrow--refresh"
            @click="refreshCurrentChapter"
            @tap="refreshCurrentChapter"
          >
            <text class="nav-arrow-txt" style="pointer-events: none;">刷新本章</text>
          </div>
          <div
            class="nav-arrow"
            :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.25' } : {}"
            @click="nextChapter"
            @tap="nextChapter"
          >
            <text class="nav-arrow-txt" style="pointer-events: none;">下一章 ›</text>
          </div>
        </div>
      </div>
      <div class="read-progress-track">
        <div class="read-progress-fill" :style="{ width: readPercent + '%' }"></div>
      </div>
      <div class="listen-dock" v-if="!listenDockCollapsed">
        <div class="listen-info" @click="toggleChapterAudiobook" @tap="toggleChapterAudiobook">
          <text class="listen-title">{{ currentAudioLabel }}</text>
          <text class="listen-sub">{{ currentAudioStatus }}</text>
        </div>
        <div class="listen-actions">
          <div class="listen-btn" @click="playPrevAudio" @tap="playPrevAudio">
            <text class="listen-btn-txt" style="pointer-events: none;">上一集</text>
          </div>
          <div class="listen-btn listen-btn--primary" @click="toggleChapterAudiobook" @tap="toggleChapterAudiobook">
            <text class="listen-btn-txt" style="pointer-events: none;">{{ audiobookActive && audioPlaying ? '暂停' : '播放' }}</text>
          </div>
          <div class="listen-btn" @click="playNextAudio" @tap="playNextAudio">
            <text class="listen-btn-txt" style="pointer-events: none;">下一集</text>
          </div>
          <div class="listen-btn" @click="cycleTone" @tap="cycleTone">
            <text class="listen-btn-txt" style="pointer-events: none;">{{ toneLabel }}</text>
          </div>
          <div class="listen-btn" @click="cycleAudioSpeed" @tap="cycleAudioSpeed">
            <text class="listen-btn-txt" style="pointer-events: none;">{{ speedLabel }}</text>
          </div>
        </div>
      </div>
      <div class="listen-progress-track" v-if="!listenDockCollapsed">
        <div class="listen-progress-fill" :style="{ width: audioProgressPercent + '%' }"></div>
      </div>
      <scroller class="read-body" show-scrollbar="false" ref="readBody">
        <div class="read-body-inner">
          <div ref="readTop"></div>
          <div v-for="(seg, si) in (currentChap.segments || [])" :key="'s-' + si">
            <text v-if="seg.type === 'text'" class="read-text" :style="{ fontSize: fontSize + 'px', lineHeight: Math.round(fontSize * 1.7) + 'px' }">{{ seg.value }}</text>
            <image v-else-if="seg.type === 'image'" class="read-img" :src="seg.value" resize="contain" />
          </div>
          <div class="read-end-nav">
            <div
              class="end-btn end-btn--refresh"
              @click="refreshCurrentChapter"
              @tap="refreshCurrentChapter"
            >
              <text class="end-btn-txt" style="pointer-events: none;">刷新本章</text>
            </div>
            <div
              class="end-btn"
              :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.25' } : {}"
              @click="nextChapter"
              @tap="nextChapter"
            >
              <text class="end-btn-txt" style="pointer-events: none;">下一章 →</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>
    <div v-if="downloadingBook" class="dl-wrap">
      <div class="dl-bar">
        <div class="dl-fill" :style="{ width: (dlProgress || 0) + '%' }"></div>
      </div>
      <text class="dl-txt">正在下载 {{ dlProgress || 0 }}%（{{ dlDone }}/{{ dlTotal }} 章）</text>
    </div>
    <div v-if="toastMsg" class="toast-wrap">
      <text class="toast-txt">{{ toastMsg }}</text>
    </div>
  </div>
</template>

<script>
import { FANQIE_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

export default {
  onShow: function () {
    markDesktopActivity(this, 'apps_fanqie');
    this.startSyncDesktopState();
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_fanqie');
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_fanqie');
  },
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      fetchUpdateToken: null,
      Dbase: null,
      filesBridge: null,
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
      syncTimer: null,
      toastMsg: '',
      toastTimer: null,

      audioToneId: 0,
      audioToneOptions: [
        { id: 0, label: '音色0' },
        { id: 1, label: '音色1' },
        { id: 2, label: '音色2' },
        { id: 3, label: '音色3' },
        { id: 4, label: '音色4' },
        { id: 5, label: '音色5' }
      ],

      listenDockCollapsed: false,
      fontSize: 17,
      downloadingBook: false,
      _downloadAbort: false,
      dlProgress: 0,
      dlDone: 0,
      dlTotal: 0,

      nowPlaying: {},
      audioPlaying: false,
      audioPaused: false,
      audioPosition: 0,
      audioDuration: 0,
      audioSpeed: 1.0,
      playQueue: [],
      playQueueIdx: -1,

      screenW: 936,
      screenH: 280
    };
  },

  computed: {
    readPercent: function () {
      if (!this.chapterList.length) return 0;
      return Math.round(((this.activeChapIdx + 1) / this.chapterList.length) * 100);
    },
    chapterColumns: function () {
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
      var avail = this.screenH - 48 - 16;
      var cellH = 44;
      var n = Math.floor(avail / cellH);
      return n < 3 ? 3 : n;
    },
    readBodyStyle: function () {
      var headH = 48 + 2 + 2;
      var dockH = this.listenDockCollapsed ? 0 : 56;
      return { height: Math.max(this.screenH - headH - dockH, 80) + 'px' };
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
    },
    normalizeDurationToMs: function (duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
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
    this._downloadAbort = true;
    if (this.fetchUpdateToken) {
      releaseFetchUpdater(this.fetchUpdateToken);
      this.fetchUpdateToken = null;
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
  },

  methods: {
    changeFontSize: function (delta) {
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
          var actualM = M.default ? M.default : M;
          this.bridge = actualM;
          if (actualM.Fetch || M.Fetch) {
            this.Fetch = actualM.Fetch || M.Fetch;
            this.fetchUpdateToken = acquireFetchUpdater(this.Fetch, 32);
          }
          this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null;
          this.Shell = actualM.Shell || M.Shell || null;
          try {
            var FilesCtor = actualM.Files || M.Files;
            this.filesBridge = FilesCtor ? new FilesCtor() : actualM;
          } catch (e) {
            this.filesBridge = actualM.Files || M.Files || actualM;
          }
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
      return this.parseChapterHtml(rawText).map(function (seg) { return seg.value; }).join('\n\n');
    },
    parseChapterHtml: function (html) {
      if (!html) return [{ type: 'text', value: '（空白章节）' }];
      var s = String(html);
      var segments = [];
      var imgRegex = /<img[^>]*src=\"([^\"]+)\"[^>]*>/gi;
      var lastIdx = 0, match;
      var pushTextSeg = function (text) {
        var clean = text.replace(/<p>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<br\s*\/?>/gi, '\n');
        clean = clean.replace(/<[^>]+>/g, '');
        clean = clean.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        clean = clean.replace(/&quot;/g, '"').replace(/&#39;/g, '\'');
        var lines = clean.split('\n');
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (line) segments.push({ type: 'text', value: '\u3000\u3000' + line });
        }
      };
      while ((match = imgRegex.exec(s)) !== null) {
        var before = s.slice(lastIdx, match.index);
        if (before) pushTextSeg(before);
        segments.push({ type: 'image', value: match[1] });
        lastIdx = match.index + match[0].length;
      }
      var tail = s.slice(lastIdx);
      if (tail) pushTextSeg(tail);
      if (!segments.length) pushTextSeg(s);
      return segments;
    },
    buildChapterView: function (title, rawContent) {
      return { title: title, content: rawContent, segments: this.parseChapterHtml(rawContent) };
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
          // 旧版逐章 key 是按目录序号写入的，中间可能有缺口；连续 MISS_LIMIT 次未命中即认为迁移完成，
          // 避免每次启动都对每本书空跑 5000 次 Dbase.read。
          var MISS_LIMIT = 100;
          var missRun = 0;
          for (var j = 0; j < 5000 && missRun < MISS_LIMIT; j++) {
            var oldKey = 'fq_chap_' + bookId + '_' + j;
            var oldData = this.Dbase.read(oldKey);
            if (oldData) {
              bookCache[j] = oldData;
              changed = true;
              missRun = 0;
              if (this.Dbase.remove) this.Dbase.remove(oldKey);
              else if (this.Dbase.delete) this.Dbase.delete(oldKey);
              else this.Dbase.write(oldKey, null);
            } else {
              missRun++;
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
            self.currentChap = self.buildChapterView(cached.title, cached.content);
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
      // 离线优先：有缓存目录直接打开（章节内容本身走缓存），网络可用时后台刷新目录
      var cachedCatalogs = null;
      try { cachedCatalogs = self.Dbase.read('fq_book_catalogs_' + book.id); } catch (e) {}
      if (Array.isArray(cachedCatalogs) && cachedCatalogs.length > 0) {
        self.chapterList = cachedCatalogs;
        self.isLoading = false;
        var targetIdx = Math.min(lastIdx, cachedCatalogs.length - 1);
        self.readChapter(cachedCatalogs[targetIdx], targetIdx);
        self.fetchBookCatalogs(book.id).then(function (chapters) {
          self.chapterList = chapters;
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }).catch(function () {});
        return;
      }
      self.fetchBookCatalogs(book.id).then(function (chapters) {
        self.chapterList = chapters;
        if (self.Dbase) {
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }
        if (chapters.length > 0) {
          var tIdx = Math.min(lastIdx, chapters.length - 1);
          self.isLoading = false;
          self.readChapter(chapters[tIdx], tIdx);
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
      // 离线优先：有缓存目录直接展示，网络可用时后台刷新
      var cachedCatalogs = null;
      try { cachedCatalogs = self.Dbase.read('fq_book_catalogs_' + book.id); } catch (e) {}
      if (Array.isArray(cachedCatalogs) && cachedCatalogs.length > 0) {
        self.chapterList = cachedCatalogs;
        self.isLoading = false;
        self.fetchBookCatalogs(book.id).then(function (chapters) {
          self.chapterList = chapters;
          try { self.Dbase.write('fq_book_catalogs_' + book.id, chapters); } catch (e) {}
        }).catch(function () {});
        return;
      }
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
      self.currentChap = { title: chap.title, segments: [{ type: 'text', value: '正在刷新…' }] };
      self.fetchChapterContent(chap.id).then(function (content) {
        self.chapterList[idx].content = content;
        self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
        self.currentChap = self.buildChapterView(chap.title, content);
        self.saveProgress(idx);
        self.isLoading = false;
      }).catch(function (err) {
        self.currentChap = { title: chap.title, segments: [{ type: 'text', value: err.message || String(err) }] };
        self.isLoading = false;
      });
    },
    readChapter: function (chap, idx) {
      if (this.isLoading) return;
      var self = this;
      self.activeChapIdx = idx;
      self.lastReadIdx = idx;
      self.view = 'read';
      if (self.Dbase && self.currentBook && self.currentBook.id) {
        try { self.Dbase.write('fq_last_read', self.currentBook.id); } catch (e) {}
      }
      if (chap.content) {
        self.currentChap = self.buildChapterView(chap.title, chap.content);
        self.saveProgress(idx);
        self.schedulePreloadNext();
        self.scrollToTop();
        return;
      }
      var cached = self.getChapterFromCache(self.currentBook.id, idx);
      if (cached) {
        self.chapterList[idx].content = cached.content;
        self.currentChap = self.buildChapterView(cached.title, cached.content);
        self.saveProgress(idx);
        self.schedulePreloadNext();
        self.scrollToTop();
        return;
      }
      if (!chap.id) {
        self.currentChap = { title: chap.title, segments: [{ type: 'text', value: '本章暂无正文内容' }] };
        return;
      }
      self.isLoading = true;
      self.currentChap = { title: chap.title, segments: [{ type: 'text', value: '正在加载…' }] };
      self.fetchChapterContent(chap.id).then(function (content) {
        self.chapterList[idx].content = content;
        self.currentChap = self.buildChapterView(chap.title, content);
        self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
        self.saveProgress(idx);
        self.isLoading = false;
        self.schedulePreloadNext();
        self.scrollToTop();
      }).catch(function (err) {
        self.currentChap = { title: chap.title, segments: [{ type: 'text', value: err.message || String(err) }] };
        self.isLoading = false;
        self.schedulePreloadNext();
        self.scrollToTop();
      });
    },
    scrollToTop: function () {
      var self = this;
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
        this.Dbase.write('fq_progress_' + this.currentBook.id, { chap_idx: idx, time: Date.now() });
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
    },
    // 整本/区间下载（流式版）：
    // - 内存有界：不再把整本书攒在内存里（旧实现 results[] + lines.join 是闪退根因），
    //   只保留「未落盘的乱序窗口」，连续前缀每满 CHUNK 章即写成 .pN 分片文件
    // - 断点续传：进度存 Dbase（fq_dl_task_<bookId>），再次下载自动从断点继续
    // - 合并零内存峰值：优先用 shell cat 拼接分片，无 shell 时才回退 JS 逐段 readFile 拼接
    downloadBookTxt: async function () {
      var self = this;
      if (this.downloadingBook) return;
      if (!this.currentBook || !this.chapterList.length) { this.toast('暂无书籍内容'); return; }
      if (!this.filesBridge || typeof this.filesBridge.fsAction !== 'function') { this.toast('文件模块不可用'); return; }
      var bookId = this.currentBook.id;
      var chapCount = this.chapterList.length;
      // 断点续传：读取上次未完成任务
      var task = null;
      try { task = this.Dbase ? this.Dbase.read('fq_dl_task_' + bookId) : null; } catch (e0) {}
      if (task && (!task.endIdx || task.endIdx > chapCount || !task.filePath)) task = null;
      var defaultStart = this.lastReadIdx >= 0 ? Math.min(this.lastReadIdx + 1, chapCount) : 1;
      if (task && task.done >= 0 && task.done < task.endIdx) {
        defaultStart = Math.min(task.done + 1, chapCount);
        this.toast('检测到未完成任务，将从第 ' + defaultStart + ' 章继续');
      }
      var val = await openKeyboard(String(defaultStart));
      if (val === null || val === '') return;
      var num = parseInt(val, 10);
      if (isNaN(num) || num < 1) num = 1;
      if (num > chapCount) { this.toast('超出章节范围'); return; }
      var bookName = this.currentBook.name || ('novel_' + bookId);
      var safeName = String(bookName).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '');
      var dir = '/userdisk/Favorite/Down';
      var filePath = dir + '/' + safeName + '.txt';
      try { this.filesBridge.fsAction({ cmd: 'mkdir', path: dir }); } catch (e) {}
      var startIdx = num - 1;
      var endIdx = chapCount;
      var total = endIdx - startIdx;
      // 续传模式判定：起点在断点之后 → 纯续传保留旧分片；否则视为重下，清掉旧分片从头写
      var resuming = false;
      var partIdx = 0;
      if (task && startIdx >= task.done) { // 起点即断点：无缝续传，保留旧分片
        resuming = true;
        partIdx = Number(task.partCount) || 0;
      } else if (task && task.partCount > 0) {
        for (var pi3 = 0; pi3 < task.partCount; pi3++) {
          try { this.filesBridge.fsAction({ cmd: 'rm', path: filePath + '.p' + pi3 }); } catch (e1) {}
        }
      }
      var CONCURRENCY = 10;
      var CHUNK = 50;
      var win = {};            // 未落盘的乱序结果窗口 idx -> result
      var flushedThrough = startIdx;
      var next = startIdx;     // 并发 worker 共享的章节游标
      var partBuf = [];        // 当前分片累积文本
      var partBufChaps = 0;
      var processed = 0;
      var failedCnt = 0;
      var settled = false;
      // 章节内容缓存批量写：每 50 章合并一次，避免逐章全量重写 bookCache（O(n²)）
      var CACHE_FLUSH_N = 50;
      var cacheBatch = {};
      var cacheBatchCount = 0;
      var flushCacheBatch = function () {
        if (!cacheBatchCount) return;
        try {
          var bkey = self.getBookCacheKey(bookId);
          var bookCache = self.Dbase.read(bkey) || {};
          for (var bk in cacheBatch) { if (Object.prototype.hasOwnProperty.call(cacheBatch, bk)) bookCache[bk] = cacheBatch[bk]; }
          self.Dbase.write(bkey, bookCache);
        } catch (e9) {}
        cacheBatch = {};
        cacheBatchCount = 0;
      };
      this._downloadAbort = false;
      this.downloadingBook = true;
      this.dlProgress = 0;
      this.dlDone = 0;
      this.dlTotal = total;
      var escDq = function (s) {
        return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/`/g, '\\`') + '"';
      };
      var saveTask = function () {
        try {
          if (self.Dbase) self.Dbase.write('fq_dl_task_' + bookId, {
            bookName: bookName, startIdx: startIdx, endIdx: endIdx,
            done: flushedThrough, partCount: partIdx, filePath: filePath, time: Date.now()
          });
        } catch (e2) {}
      };
      var writePart = function () {
        if (!partBuf.length) return true;
        var pPath = filePath + '.p' + partIdx;
        var data = partBuf.join('');
        partBuf = [];
        partBufChaps = 0;
        partIdx++;
        try {
          var res = self.filesBridge.fsAction({ cmd: 'write', path: pPath, data: data });
          return res && (res.code === 0 || res.code === undefined);
        } catch (e3) { return false; }
      };
      // 连续前缀一到位就出窗落盘，内存占用恒定
      var flushPrefix = function () {
        while (win[flushedThrough] !== undefined) {
          var r = win[flushedThrough];
          delete win[flushedThrough];
          var title = (self.chapterList[flushedThrough] && self.chapterList[flushedThrough].title) || '';
          partBuf.push('第' + (flushedThrough + 1) + '章 ' + title + '\n' + (r && r.content ? r.content : '（本章下载失败）') + '\n\n');
          partBufChaps++;
          flushedThrough++;
          if (partBufChaps >= CHUNK) writePart();
        }
        if (processed >= total || self._downloadAbort) writePart();
      };
      var maybeFinish = async function () {
        if (settled) return;
        if (self._downloadAbort) {
          settled = true;
          flushPrefix();
          flushCacheBatch();
          saveTask();
          self.toast('已暂停：已下载到第 ' + flushedThrough + ' 章，下次可继续');
          self.downloadingBook = false;
          self.dlProgress = 0;
          return;
        }
        if (processed < total) return;
        settled = true;
        flushPrefix();
        flushCacheBatch();
        self.dlProgress = 100;
        // 首章下载时写入书名/作者头
        var headerPart = '';
        if (startIdx === 0 && !resuming) {
          headerPart = '《' + bookName + '》\n作者：' + (self.currentBook.author || '未知') + '\n\n';
          try { self.filesBridge.fsAction({ cmd: 'write', path: filePath + '.h', data: headerPart }); } catch (e4) {}
        }
        var ok = false;
        var Shell = self.Shell;
        var parts = [];
        for (var pp = 0; pp < partIdx; pp++) parts.push(filePath + '.p' + pp);
        if (headerPart) parts.unshift(filePath + '.h');
        if (Shell && parts.length) {
          var cmd = 'cat';
          for (var pc = 0; pc < parts.length; pc++) cmd += ' ' + escDq(parts[pc]);
          cmd += ' > ' + escDq(filePath) + ' && rm -f';
          for (var pd = 0; pd < parts.length; pd++) cmd += ' ' + escDq(parts[pd]);
          try {
            if (typeof Shell.execAsync === 'function') await Shell.execAsync(cmd);
            else if (typeof Shell.exec === 'function') Shell.exec(cmd);
            ok = true;
          } catch (e5) { ok = false; }
        }
        if (!ok) {
          // JS 回退：逐段读入拼接（峰值仍远小于旧实现）
          try {
            var segs = [];
            for (var pr = 0; pr < parts.length; pr++) {
              var fr = self.filesBridge.readFile(parts[pr]);
              if (fr && fr.code === 0) segs.push(String(fr.content || ''));
            }
            var content2 = segs.join('');
            segs = null;
            var wRes = self.filesBridge.fsAction({ cmd: 'write', path: filePath, data: content2 });
            ok = wRes && (wRes.code === 0 || wRes.code === undefined);
            content2 = null;
            for (var ps = 0; ps < parts.length; ps++) {
              try { self.filesBridge.fsAction({ cmd: 'rm', path: parts[ps] }); } catch (e6) {}
            }
          } catch (e7) { ok = false; }
        }
        try { if (self.Dbase && self.Dbase.remove) self.Dbase.remove('fq_dl_task_' + bookId); } catch (e8) {}
        if (ok) { self.toast('已下载 ' + (total - failedCnt) + '/' + total + ' 章（' + num + '-' + endIdx + '）到 ' + filePath); }
        else { self.toast('合并文件失败，分片已保留在 ' + dir); }
        self.downloadingBook = false;
      };
      var worker = function () {
        if (settled) return;
        if (self._downloadAbort || next >= endIdx) { maybeFinish(); return; }
        var i = next++;
        var chap = self.chapterList[i];
        var bump = function (r) {
          if (r && r.failed) failedCnt++;
          win[i] = r;
          processed++;
          self.dlDone = processed;
          self.dlProgress = Math.round(processed / total * 100);
          flushPrefix();
          if ((processed & 31) === 0 || processed >= total) saveTask();
          if (processed >= total) { maybeFinish(); return; } // 最后一个完成的负责收尾
          setTimeout(function () {
            if (self._downloadAbort || next >= endIdx) { if (self._downloadAbort) maybeFinish(); return; }
            worker();
          }, 0);
        };
        if (!chap || !chap.id) { bump(null); return; }
        var cached = self.getChapterFromCache(bookId, i);
        if (cached && cached.content) {
          bump({ title: cached.title, content: cached.content });
          return;
        }
        self.fetchChapterContent(chap.id).then(function (content) {
          if (self._downloadAbort) { maybeFinish(); return; }
          cacheBatch[i] = { title: chap.title, content: content, time: Date.now() };
          cacheBatchCount++;
          if (cacheBatchCount >= CACHE_FLUSH_N) flushCacheBatch();
          bump({ title: chap.title, content: content });
        }).catch(function () {
          if (self._downloadAbort) { maybeFinish(); return; }
          bump({ title: chap.title, failed: true });
        });
      };
      for (var w = 0; w < CONCURRENCY; w++) setTimeout(worker, w * 15);
    }
  }
};
</script>

<style scoped>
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
  height: 48px;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 16px;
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
  color: #8e8e93;
  font-size: 11px;
  margin-left: 12px;
  font-weight: 500;
}

/* ===== 搜索栏 ===== */
.search-bar {
  height: 40px;
  background-color: #18181b;
  border-radius: 12px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 16px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.search-bar-icon {
  font-size: 13px;
  color: #7c7aed;
  margin-right: 8px;
  font-weight: 700;
}

.search-bar-kw {
  color: #8e8e93;
  font-size: 13px;
  height: 40px;
  line-height: 40px;
  font-weight: 500;
}

/* ===== 书架横滑（卡片缩小适配 220px 高度） ===== */
.shelf-scroll {
  flex: 1;
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
}

.shelf-row {
  flex-direction: row;
  align-items: flex-start;
}

/* 卡片高度：屏高 - 页头48 - 上下padding16 ≈ 216 (280屏) */
.shelf-card {
  width: 300px;
  height: 216px;
  flex-direction: row;
  margin-right: 12px;
  background-color: #131316;
  border-radius: 12px;
  padding: 12px;
  flex-shrink: 0;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.shelf-cover {
  width: 130px;
  height: 190px;
  background-color: #1c1c20;
  flex-shrink: 0;
  border-radius: 8px;
}

.shelf-card-info {
  flex: 1;
  flex-direction: column;
  padding-top: 4px;
  padding-left: 12px;
  padding-right: 4px;
  padding-bottom: 4px;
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
  margin-bottom: 4px;
  font-weight: 500;
}

.shelf-card-cat {
  color: #8e8e93;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
  font-weight: 500;
}

.shelf-card-prog {
  color: #7c7aed;
  font-size: 11px;
  margin-top: 4px;
  margin-bottom: 8px;
  font-weight: 600;
}

.shelf-card-actions {
  flex-direction: row;
  margin-top: auto;
}

.shelf-card-btn {
  height: 40px;
  padding-left: 16px;
  padding-right: 16px;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
  margin-right: 8px;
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
  font-size: 12px;
  font-weight: 600;
  line-height: 40px;
}

.shelf-card-btn-txt-delete {
  color: #a1a1aa;
}

.shelf-empty {
  flex: 1;
  height: 200px;
  justify-content: center;
  align-items: center;
  padding-left: 32px;
}

.shelf-empty-txt {
  color: #3f3f46;
  font-size: 12px;
  font-weight: 500;
}

/* ===== 章节目录 ===== */
.head-back {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background-color: #18181b;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.head-back-icon {
  color: #d4d4d8;
  font-size: 18px;
  font-weight: bold;
  text-align: center;
  line-height: 40px;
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
  height: 40px;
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
  font-size: 12px;
  line-height: 40px;
  font-weight: 600;
}

.chap-count {
  color: #8e8e93;
  font-size: 11px;
  margin-left: 12px;
  font-weight: 500;
}

.chap-scroll {
  flex: 1;
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 12px;
}

.chap-cols {
  flex-direction: row;
}

.chap-col {
  flex-direction: column;
  width: 200px;
  margin-right: 8px;
  flex-shrink: 0;
}

.chap-cell {
  flex-direction: row;
  align-items: center;
  height: 40px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 8px;
  margin-bottom: 4px;
  border-width: 1px;
  border-color: transparent;
  background-color: #131316;
}

.chap-cell-num {
  color: #8e8e93;
  font-size: 12px;
  width: 28px;
  text-align: right;
  margin-right: 8px;
  flex-shrink: 0;
  font-weight: 600;
}

.chap-cell-title {
  color: #a1a1aa;
  font-size: 12px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
  font-weight: 500;
}

/* ===== 阅读页（横向滚动正文 - 关键优化） ===== */
.read-bar {
  height: 48px;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 16px;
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
  height: 40px;
  padding-left: 12px;
  padding-right: 12px;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background-color: #18181b;
  margin-left: 8px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.nav-arrow-txt {
  color: #d4d4d8;
  font-size: 12px;
  line-height: 40px;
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
  padding-left: 16px;
  padding-right: 16px;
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
  font-size: 11px;
  margin-top: 4px;
  lines: 1;
  text-overflow: ellipsis;
}

.listen-actions {
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}

.listen-btn {
  height: 40px;
  min-width: 56px;
  padding-left: 12px;
  padding-right: 12px;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background-color: #1b1b20;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
  margin-left: 8px;
}

.listen-btn--primary {
  background-color: #5b58d8;
  border-color: rgba(124, 122, 237, 0.4);
}

.listen-btn-txt {
  color: #e7e7ea;
  font-size: 12px;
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

.read-img {
  width: 100%;
  margin-top: 12px;
  margin-bottom: 12px;
  border-radius: 8px;
  background-color: #18181b;
}

.read-end-nav {
  flex-direction: row;
  justify-content: center;
  padding-top: 16px;
  padding-bottom: 8px;
}

.end-btn {
  height: 40px;
  padding-left: 24px;
  padding-right: 24px;
  background-color: #18181b;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.05);
}

.end-btn--refresh {
  margin-right: 12px;
}

.end-btn-txt {
  color: #d4d4d8;
  font-size: 12px;
  line-height: 40px;
  font-weight: 600;
}

.toast-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 14px;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.dl-wrap {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: 60px;
  background-color: rgba(24, 24, 27, 0.96);
  border-radius: 12px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.08);
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 12px;
  padding-bottom: 12px;
}

.dl-bar {
  width: 100%;
  height: 6px;
  background-color: #27272a;
  border-radius: 4px;
  overflow: hidden;
}

.dl-fill {
  height: 6px;
  background-color: #fbbf24;
  border-radius: 4px;
}

.dl-txt {
  color: #a1a1aa;
  font-size: 11px;
  margin-top: 8px;
}

.toast-txt {
  max-width: 360px;
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 8px;
  padding-bottom: 8px;
  background-color: rgba(10, 10, 12, 0.92);
  color: #f4f4f5;
  font-size: 11px;
  border-radius: 12px;
  text-align: center;
}

/* 按压反馈 */
.search-bar:active,
.head-back:active,
.jump-btn:active,
.nav-arrow:active,
.listen-btn:active,
.end-btn:active,
.shelf-card-btn:active,
.chap-cell:active {
  opacity: 0.55;
}

/* auto-added press states */
.shelf-card:active { opacity: 0.65; }
.shelf-card-btn:active { opacity: 0.65; }
.shelf-card-btn--continue:active { opacity: 0.65; }
.shelf-card-btn--delete:active { opacity: 0.65; }
.head-back:active { opacity: 0.65; }
.jump-btn:active { opacity: 0.65; }
.chap-cell:active { opacity: 0.65; }
.nav-arrow:active { opacity: 0.65; }
.listen-info:active { opacity: 0.65; }
.listen-btn:active { opacity: 0.65; }
.listen-btn--primary:active { opacity: 0.65; }
.end-btn:active { opacity: 0.65; }
.end-btn--refresh:active { opacity: 0.65; }
</style>
