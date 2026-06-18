<template>
  <div class="app">
    <div class="island" :style="islandStyle">
      <div
        class="island-btn"
        :class="view === 'shelf' ? 'island-btn--active' : ''"
        @click="showShelf"
        @tap="showShelf"
      >
        <text class="island-icon" :class="view === 'shelf' ? 'island-icon--active' : ''" style="pointer-events: none;">书</text>
      </div>
      <div class="island-gap"></div>
      <div
        class="island-btn"
        :class="view === 'search' ? 'island-btn--active' : ''"
        @click="openSearch"
        @tap="openSearch"
      >
        <text class="island-icon" :class="view === 'search' ? 'island-icon--active' : ''" style="pointer-events: none;">搜</text>
      </div>
    </div>

    <div v-if="view === 'shelf'" class="page">
      <div class="page-head">
        <text class="page-title">书 架</text>
        <text class="page-sub">{{ shelfBooks.length ? shelfBooks.length + ' 本' : '' }}</text>
      </div>
      <scroller class="shelf-scroll" scroll-direction="horizontal" show-scrollbar="false">
        <div class="shelf-row">
          <div
            v-for="(book, idx) in shelfBooks"
            :key="'sb-' + idx"
            class="shelf-card"
            @click="openBookChapters(book, $event)"
          >
            <image class="shelf-cover" :src="book.cover" mode="aspectFit" resize="contain"></image>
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
            <text class="shelf-empty-txt">还没有书，点右侧搜索添加</text>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="view === 'search'" class="page">
      <div class="page-head">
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
            <image class="shelf-cover" :src="book.cover" mode="aspectFit" resize="contain"></image>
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
        <div class="jump-btn" @click="openJumpInput" @tap="openJumpInput">
          <text class="jump-btn-txt" style="pointer-events: none;">跳转</text>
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
      <scroller class="read-body" show-scrollbar="false" ref="readBody">
        <div class="read-body-inner">
          <div ref="readTop"></div>
          <text class="read-text">{{ currentChap.content }}</text>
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
  </div>
</template>

<script>
import { FANQIE_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { acquireFetchUpdater, releaseFetchUpdater } from '../../base-page.js';

export default {
  onShow: function () {
    markDesktopActivity(this, 'apps_fanqie');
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

      screenW: 936,
      screenH: 280,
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
    // 动态计算章节每列项数（基于屏高）
    chapPerCol: function () {
      // 减去页头48 + 上下padding16 ≈ 64
      var avail = this.screenH - 64;
      var cellH = 30; // 每个章节单元格高度（含margin）
      var n = Math.floor(avail / cellH);
      return n < 3 ? 3 : n;
    },
    // 阅读页正文最大高度
    readBodyStyle: function () {
      return { height: (this.screenH - 48 - 3) + 'px' };
    },
    // 浮岛位置
    islandStyle: function () {
      return { 
        top: ((this.screenH - 80) / 2) + 'px'
      };
    }
  },

  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();        // ① 先初始化网络/数据
      self.initScreenSize();    // ② 再获取屏幕尺寸
      setTimeout(function () {
        self.loadShelf();       // ③ 加载书架
      }, 300);
    }, 400);
  },
  beforeDestroy: function () {
    clearDesktopActivity(this, 'apps_fanqie');
    if (this.fetchUpdateToken) {
      releaseFetchUpdater(this.fetchUpdateToken);
      this.fetchUpdateToken = null;
    }
  },

  methods: {
    // ===== Bridge =====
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
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
    },

    // ===== 屏幕尺寸 =====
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

    // ===== 工具方法 =====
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
    apiGet: function (path, params) {
      if (!this.Fetch) return Promise.reject(new Error('无网络模块'));
      var url = this.apiBase.replace(/\/+$/, '') + path + this.buildQuery(params);
      return this.Fetch.fetch(url, { method: 'GET', timeout: 15 });
    },
    parseApiJson: function (res) {
      var txt = this.resText(res);
      if (!txt) return null;
      try { return JSON.parse(txt); } catch (e) { return null; }
    },
    apiErrorMessage: function (payload) {
      if (!payload) return '请求失败';
      return payload.error || payload.msg || payload.detail || '请求失败';
    },
    isChapterItem: function (it) {
      if (!it || typeof it !== 'object') return false;
      var id = it.item_id || it.itemId || it.id || it.chapter_id || it.chapterId;
      var title = it.title || it.name || it.chapter_name || it.chapterName;
      return !!(id && title);
    },
    pickBestChapterArray: function (root) {
      var best = null;
      var bestScore = 0;
      var stack = [root];
      while (stack.length) {
        var cur = stack.pop();
        if (Array.isArray(cur)) {
          if (cur.length) {
            var hit = 0;
            for (var i = 0; i < cur.length; i++) {
              if (this.isChapterItem(cur[i])) hit++;
            }
            var ratio = hit / cur.length;
            var score = (ratio >= 0.6) ? (hit * 1000 + cur.length) : 0;
            if (score > bestScore) { bestScore = score; best = cur; }
          }
          for (var a = 0; a < cur.length; a++) stack.push(cur[a]);
        } else if (cur && typeof cur === 'object') {
          for (var k in cur) {
            if (Object.prototype.hasOwnProperty.call(cur, k)) stack.push(cur[k]);
          }
        }
      }
      return best || [];
    },
    extractChapters: function (directoryData) {
      var arr = this.pickBestChapterArray(directoryData);
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!this.isChapterItem(it)) continue;
        var id = it.item_id || it.itemId || it.id || it.chapter_id || it.chapterId;
        var title = it.title || it.name || it.chapter_name || it.chapterName;
        out.push({ id: String(id), title: String(title), content: '' });
      }
      return out;
    },
    extractFirstText: function (root) {
      var preferredKeys = ['content', 'text', 'chapter_content', 'body', 'txt'];
      var stack = [root];
      var best = '';
      while (stack.length) {
        var cur = stack.pop();
        if (Array.isArray(cur)) {
          for (var i = cur.length - 1; i >= 0; i--) stack.push(cur[i]);
          continue;
        }
        if (!cur || typeof cur !== 'object') continue;
        for (var k = 0; k < preferredKeys.length; k++) {
          var key = preferredKeys[k];
          if (!Object.prototype.hasOwnProperty.call(cur, key)) continue;
          var v = cur[key];
          if (typeof v === 'string' && v.trim()) {
            if (v.length >= 20) return v;
            if (v.length > best.length) best = v;
          } else if (Array.isArray(v)) {
            var texts = [];
            for (var j = 0; j < v.length; j++) {
              if (typeof v[j] === 'string' && v[j].trim()) texts.push(v[j]);
            }
            if (texts.length) {
              var joined = texts.join('\n');
              if (joined.length >= 20) return joined;
              if (joined.length > best.length) best = joined;
            }
          }
        }
        for (var key2 in cur) {
          if (Object.prototype.hasOwnProperty.call(cur, key2)) stack.push(cur[key2]);
        }
      }
      return best || '';
    },
    
    // 文本格式化：去除空行并强制两格全角缩进
    formatChapterContent: function (rawText) {
      if (!rawText) return '（空白章节）';
      var lines = rawText.split('\n');
      var result = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.length > 0) {
          result.push('\u3000\u3000' + line); // 两个全角空格
        }
      }
      return result.join('\n\n'); // 段落间增加间距让排版不那么拥挤
    },

    // ===== 导航 =====
    showShelf: function () {
      this.view = 'shelf';
      this.loadShelf();
    },
    openSearch: function () {
      this.view = 'search';
      if (!this.keyword) {
        this.openKeyboard();
      }
    },
    goBack: function () {
      if (this.searchResults.length) {
        this.view = 'search';
      } else {
        this.view = 'shelf';
      }
    },
    backToChapters: function () {
      this.view = 'chapters';
    },

    // ===== 键盘 =====
    openKeyboard: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw === null || kw === '') return;
      this.keyword = kw;
      this.doSearch();
    },

    // ===== 跳转输入 =====
    openJumpInput: async function () {
      var current = String(this.activeChapIdx >= 0 ? this.activeChapIdx + 1 : 1);
      var val = await openKeyboard(current);
      if (val === null || val === '') return;
      var num = parseInt(val, 10);
      if (isNaN(num) || num < 1) return;
      if (num > this.chapterList.length) num = this.chapterList.length;
      var idx = num - 1;
      this.readChapter(this.chapterList[idx], idx);
    },

    // ===== 搜索 =====
    doSearch: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.searchTip = '';
      self.searchResults = [];
      self.view = 'search';

      var p = self.apiGet('/novel/search', { key: self.keyword, tab_type: 3, offset: 0, mode: 'parsed' });

      p.then(function (res) {
        if (res.ok) {
          var payload = self.parseApiJson(res);
          if (payload && payload.code === 1 && payload.data && payload.data.books) {
            var books = payload.data.books;
            var mapped = [];
            for (var i = 0; i < books.length; i++) {
              var b = books[i] || {};
              mapped.push({
                id: String(b.book_id || ''),
                name: String(b.book_name || ''),
                author: String(b.author || ''),
                desc: String(b.abstract || ''),
                cover: String(b.thumb_url || ''),
                status: String(b.category || b.score || ''),
              });
            }
            self.searchResults = mapped.filter(function (x) { return x.id && x.name; });
            self.searchTip = self.searchResults.length ? self.searchResults.length + ' 个结果' : '未找到';
          } else {
            self.searchTip = self.apiErrorMessage(payload);
          }
        } else {
          self.searchTip = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.searchTip = err.message || String(err);
        self.isLoading = false;
      });
    },

    // ===== 书架 =====
    loadShelf: function () {
      if (!this.Dbase) return;
      try {
        var shelf = this.Dbase.read('fq_shelf');
        if (Array.isArray(shelf) && shelf.length > 0) {
          this.shelfBooks = shelf;
        }
      } catch (e) {}
    },
    saveToShelf: function (book) {
      if (!this.Dbase) return;
      try {
        var shelf = this.Dbase.read('fq_shelf');
        if (!Array.isArray(shelf)) shelf = [];
        for (var i = 0; i < shelf.length; i++) {
          if (shelf[i] && shelf[i].id === book.id) { shelf.splice(i, 1); break; }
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
        var key = 'fq_progress_' + bookId;
        var p = this.Dbase.read(key);
        if (p && p.chap_idx !== undefined) return p.chap_idx;
      } catch (e) {}
      return -1;
    },
    removeFromShelf: function (book) {
      if (!this.Dbase) return;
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
      if (!self.Fetch) {
        self.isLoading = false;
        return;
      }
      var p = self.apiGet('/novel/directory/' + encodeURIComponent(String(book.id)), null);
      p.then(function (res) {
        if (res.ok) {
          var payload = self.parseApiJson(res);
          if (payload && payload.code === 1 && payload.data) {
            self.chapterList = self.extractChapters(payload.data);
            if (self.chapterList.length > 0) {
              var targetIdx = Math.min(lastIdx, self.chapterList.length - 1);
              self.isLoading = false;
              self.readChapter(self.chapterList[targetIdx], targetIdx);
              return;
            }
          }
        }
        self.isLoading = false;
      }).catch(function () {
        self.isLoading = false;
      });
    },

    // ===== 打开书 → 章节目录 =====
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

      // 读取上次进度
      self.lastReadIdx = self.getShelfProgress(book.id);

      if (!self.Fetch) {
        self.isLoading = false;
        return;
      }

      var p = self.apiGet('/novel/directory/' + encodeURIComponent(String(book.id)), null);

      p.then(function (res) {
        if (res.ok) {
          var payload = self.parseApiJson(res);
          if (payload && payload.code === 1 && payload.data) {
            self.chapterList = self.extractChapters(payload.data);
          }
        }
        self.isLoading = false;
      }).catch(function () {
        self.isLoading = false;
      });
    },

    // ===== 本地缓存 =====
    getChapterCacheKey: function (bookId, idx) {
      return 'fq_chap_' + bookId + '_' + idx;
    },
    getChapterFromCache: function (bookId, idx) {
      if (!this.Dbase || !bookId) return null;
      try {
        var cached = this.Dbase.read(this.getChapterCacheKey(bookId, idx));
        if (cached && cached.content && cached.title) {
          return cached;
        }
      } catch (e) {}
      return null;
    },
    saveChapterToCache: function (bookId, idx, title, content) {
      if (!this.Dbase || !bookId) return;
      try {
        this.Dbase.write(this.getChapterCacheKey(bookId, idx), {
          title: title,
          content: content,
          time: Date.now()
        });
      } catch (e) {}
    },

    // ===== 预加载下一章（含3次重试） =====
    preloadChapter: function (idx, retryCount) {
      var self = this;
      var retry = (retryCount === undefined) ? 0 : retryCount;

      if (idx < 0 || idx >= self.chapterList.length) return;

      var chap = self.chapterList[idx];
      if (!chap || !chap.id) return;

      if (chap.content && chap.content.length > 0) return;

      var cached = self.getChapterFromCache(self.currentBook.id, idx);
      if (cached) {
        self.chapterList[idx].content = cached.content;
        if (self.chapterList[idx].title !== cached.title) {
          self.chapterList[idx].title = cached.title;
        }
        return;
      }

      if (!self.Fetch) return;

      self.apiGet('/novel/chapter/' + encodeURIComponent(String(chap.id)), null).then(function (res) {
        if (res.ok) {
          var payload = self.parseApiJson(res);
          if (payload && payload.code === 1 && payload.data !== undefined) {
            var rawText = self.extractFirstText(payload.data);
            var content = self.formatChapterContent(rawText);
            self.chapterList[idx].content = content;
            self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
          } else if (retry < 3) {
            setTimeout(function () {
              self.preloadChapter(idx, retry + 1);
            }, 1000);
          }
        } else if (retry < 3) {
          setTimeout(function () {
            self.preloadChapter(idx, retry + 1);
          }, 1000);
        }
      }).catch(function () {
        if (retry < 3) {
          setTimeout(function () {
            self.preloadChapter(idx, retry + 1);
          }, 1000);
        }
      });
    },

    schedulePreloadNext: function () {
      var self = this;
      if (self._preloadTimer) {
        clearTimeout(self._preloadTimer);
      }
      self._preloadTimer = setTimeout(function () {
        var nextIdx = self.activeChapIdx + 1;
        if (nextIdx < self.chapterList.length) {
          self.preloadChapter(nextIdx, 0);
        }
      }, 500);
    },

    // ===== 刷新本章 =====
    refreshCurrentChapter: function () {
      if (this.isLoading) return;
      var self = this;
      var idx = self.activeChapIdx;
      var chap = self.chapterList[idx];
      if (!chap || !self.Fetch) return;

      self.isLoading = true;
      self.currentChap = { title: chap.title, content: '正在刷新…' };

      self.apiGet('/novel/chapter/' + encodeURIComponent(String(chap.id)), null).then(function (res) {
        if (res.ok) {
          var payload = self.parseApiJson(res);
          if (payload && payload.code === 1 && payload.data !== undefined) {
            var rawText = self.extractFirstText(payload.data);
            var content = self.formatChapterContent(rawText);
            self.chapterList[idx].content = content;
            self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
            self.currentChap = { title: chap.title, content: content };
            self.saveProgress(idx);
          } else {
            self.currentChap = { title: chap.title, content: self.apiErrorMessage(payload) };
          }
        } else {
          self.currentChap = { title: chap.title, content: 'HTTP ' + res.status };
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.currentChap = { title: chap.title, content: err.message || String(err) };
        self.isLoading = false;
      });
    },

    // ===== 阅读章节 =====
    readChapter: function (chap, idx) {
      if (this.isLoading) return;
      var self = this;
      self.activeChapIdx = idx;
      self.lastReadIdx = idx;
      self.view = 'read';

      if (chap.content) {
        self.currentChap = { title: chap.title, content: chap.content };
        self.saveProgress(idx);
        self.schedulePreloadNext();
        self.scrollToTop();
        return;
      }

      var cached = self.getChapterFromCache(self.currentBook.id, idx);
      if (cached) {
        self.chapterList[idx].content = cached.content;
        self.currentChap = { title: cached.title, content: cached.content };
        self.saveProgress(idx);
        self.schedulePreloadNext();
        self.scrollToTop();
        return;
      }

      if (!self.Fetch) {
        self.currentChap = { title: chap.title, content: '无网络模块' };
        return;
      }

      self.isLoading = true;
      self.currentChap = { title: chap.title, content: '正在加载…' };

      var p = self.apiGet('/novel/chapter/' + encodeURIComponent(String(chap.id)), null);

      p.then(function (res) {
        if (res.ok) {
          var payload = self.parseApiJson(res);
          if (payload && payload.code === 1 && payload.data !== undefined) {
            var rawText = self.extractFirstText(payload.data);
            var content = self.formatChapterContent(rawText);
            
            self.chapterList[idx].content = content;
            self.currentChap = { title: chap.title, content: content };
            self.saveChapterToCache(self.currentBook.id, idx, chap.title, content);
            self.saveProgress(idx);
          } else {
            self.currentChap = { title: chap.title, content: self.apiErrorMessage(payload) };
          }
        } else {
          self.currentChap = { title: chap.title, content: 'HTTP ' + res.status };
        }
        self.isLoading = false;
        self.schedulePreloadNext();
        self.scrollToTop();
      }).catch(function (err) {
        self.currentChap = { title: chap.title, content: err.message || String(err) };
        self.isLoading = false;
        self.schedulePreloadNext();
        self.scrollToTop();
      });
    },

    // ===== 滚动到顶部 =====
    scrollToTop: function () {
      var self = this;
      var run = function () {
        try {
          var el = self.$refs.readTop;
          if (el) {
            self.$page.$dom.scrollToElement(el, { offset: 0, animated: false });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 30); });
      } else {
        setTimeout(run, 50);
      }
    },

    // ===== 上/下一章 =====
    prevChapter: function () {
      if (this.activeChapIdx <= 0) return;
      var idx = this.activeChapIdx - 1;
      this.readChapter(this.chapterList[idx], idx);
    },
    nextChapter: function () {
      if (this.activeChapIdx >= this.chapterList.length - 1) return;
      var idx = this.activeChapIdx + 1;
      this.readChapter(this.chapterList[idx], idx);
    },

    // ===== 进度持久化 =====
    saveProgress: function (idx) {
      if (!this.Dbase || !this.currentBook.id) return;
      try {
        var key = 'fq_progress_' + this.currentBook.id;
        this.Dbase.write(key, { chap_idx: idx, time: Date.now() });
      } catch (e) {}
    },
  },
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

/* ===== 浮岛导航（缩小适配） ===== */
.island {
  position: fixed;
  left: 6px;
  width: 36px;
  height: 80px;
  background-color: rgba(24, 24, 27, 0.95);
  border-radius: 18px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 200;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.06);
}

.island-btn {
  width: 30px;
  height: 30px;
  border-radius: 15px;
  align-items: center;
  justify-content: center;
  background-color: transparent;
}

.island-btn--active {
  background-color: #7c7aed;
}

.island-icon {
  font-size: 12px;
  color: #a1a1aa;
  text-align: center;
  font-weight: 700;
}

.island-icon--active {
  color: #ffffff;
}

.island-gap {
  height: 4px;
}

/* ===== 页面通用（紧凑布局） ===== */
.page {
  flex: 1;
  height: 100%;
  flex-direction: column;
  margin-left: 50px;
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
  align-items: flex-start;
}

/* 卡片高度：屏高 - 页头36 - 上下padding16 ≈ 220 (260屏) 或 228 (280屏) */
.shelf-card {
  width: 300px;
  height: 220px;
  flex-direction: row;
  margin-right: 10px;
  background-color: #131316;
  border-radius: 12px;
  padding: 10px;
  flex-shrink: 0;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.shelf-cover {
  width: 130px;
  height: 200px;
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
</style>
