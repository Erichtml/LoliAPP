<template>
  <div class="app">
    <div class="island">
      <div
        class="island-btn"
        :class="view === 'shelf' ? 'island-btn--active' : ''"
        @click="showShelf"
        @tap="showShelf"
      >
        <text class="island-icon" :class="view === 'shelf' ? 'island-icon--active' : ''">书</text>
      </div>
      <div class="island-gap"></div>
      <div
        class="island-btn"
        :class="view === 'search' ? 'island-btn--active' : ''"
        @click="openSearch"
        @tap="openSearch"
      >
        <text class="island-icon" :class="view === 'search' ? 'island-icon--active' : ''">搜</text>
      </div>
    </div>

    <div v-if="view === 'shelf'" class="page">
      <div class="page-head">
        <text class="page-title">书 架</text>
        <text class="page-sub">{{ shelfBooks.length ? shelfBooks.length + ' 本' : '' }}</text>
      </div>
      <scroller class="shelf-scroll" :scroll-x="true" :scroll-y="false">
        <div class="shelf-row">
          <div
            v-for="(book, idx) in shelfBooks"
            :key="'sb-' + idx"
            class="shelf-card"
            @click="openBookChapters(book)"
            @tap="openBookChapters(book)"
          >
            <div class="shelf-del-btn" @click="onShelfDelClick(book.id, $event)">
              <text class="shelf-del-btn-txt">×</text>
            </div>
            <image class="shelf-cover" :src="book.cover" mode="aspectFit" resize="contain"></image>
            <div class="shelf-card-info">
              <text class="shelf-card-name">{{ book.name }}</text>
              <text class="shelf-card-author">{{ book.author }}</text>
              <text class="shelf-card-prog" v-if="getShelfProgress(book.id) >= 0">
                读到第 {{ getShelfProgress(book.id) + 1 }} 章
              </text>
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
          <text class="search-bar-icon">搜</text>
          <text class="search-bar-kw" :style="keyword ? { color: '#e4e4e7' } : {}">
            {{ keyword || '点击输入书名...' }}
          </text>
        </div>
        <text class="page-sub" v-if="isLoading" style="color: #ff9f0a">搜索中</text>
        <text class="page-sub" v-else>{{ searchTip }}</text>
      </div>
      <scroller class="shelf-scroll" :scroll-x="true" :scroll-y="false">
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
          <text class="head-back-icon">‹</text>
        </div>
        <div class="head-book-info">
          <text class="head-book-name">{{ currentBook.name }}</text>
        </div>
        <div class="head-spacer"></div>
        <div class="jump-btn" @click="openJumpInput" @tap="openJumpInput">
          <text class="jump-btn-txt">跳转</text>
        </div>
        <text class="page-sub" v-if="isLoading" style="color: #ff9f0a; margin-left: 8px">加载中</text>
        <text class="chap-count" v-else>共 {{ chapterList.length }} 章</text>
      </div>
      <scroller class="chap-scroll" :scroll-x="true" :scroll-y="false">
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
              <text class="chap-cell-num">{{ item.idx + 1 }}</text>
              <text
                class="chap-cell-title"
                :style="item.idx === lastReadIdx ? { color: '#e4e4e7' } : {}"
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
            <text class="head-back-icon">‹</text>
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
            <text class="nav-arrow-txt">‹ 上一章</text>
          </div>
          <!-- GL51: 跳转按钮改为醒目蓝色 -->
          <div class="jump-btn" @click="openJumpInput" @tap="openJumpInput">
            <text class="jump-btn-txt">{{ activeChapIdx + 1 }}/{{ chapterList.length }}</text>
          </div>
          <!-- GL50: 字体调节按钮 A- / A+ -->
          <div class="font-btn" @click="readFontSize = Math.max(12, readFontSize - 2)">
            <text class="font-btn-t">A-</text>
          </div>
          <div class="font-btn" @click="readFontSize = Math.min(24, readFontSize + 2)">
            <text class="font-btn-t">A+</text>
          </div>
          <div
            class="nav-arrow"
            :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.25' } : {}"
            @click="nextChapter"
            @tap="nextChapter"
          >
            <text class="nav-arrow-txt">下一章 ›</text>
          </div>
        </div>
      </div>
      <div class="read-progress-track">
        <div class="read-progress-fill" :style="{ width: readPercent + '%' }"></div>
      </div>
      <scroller class="read-body" ref="readBody" @scroll="onReadScroll">
        <div class="read-body-inner">
          <text class="read-text" :style="{ fontSize: readFontSize + 'px', lineHeight: (readFontSize * 1.8) + 'px' }">{{ currentChap.content }}</text>
          <div class="read-end-nav">
            <div
              class="end-btn"
              :style="activeChapIdx >= chapterList.length - 1 ? { opacity: '0.25' } : {}"
              @click="nextChapter"
              @tap="nextChapter"
            >
              <text class="end-btn-txt">下一章 →</text>
            </div>
          </div>
        </div>
      </scroller>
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

      chapPerCol: 3,
      readFontSize: 16,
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
  },

  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
      setTimeout(function () {
        self.loadShelf();
      }, 300);
    }, 400);
  },

  methods: {
    safeDbWrite: function(key, val) {
      try {
        if (!this.Dbase) { this.showToast && this.showToast('存储不可用'); return false; }
        this.Dbase.write(key, val);
        return true;
      } catch(e) {
        this.showToast && this.showToast('存储空间不足，保存失败');
        return false;
      }
    },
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
      var url = this.baseUrl.replace(/\/+$/, '') + path + this.buildQuery(params);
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
    openKeyboard: function () {
      var self = this;
      if (typeof $falcon !== 'undefined' && $falcon.navTo) {
        $falcon.navTo('tools_keyboard', { data: self.keyword });
        var handler = function (e) {
          $falcon.off('tools_keyboard', handler);
          var rawData = (e && e.data !== undefined) ? e.data : e;
          var kw = self.normalizeKbData(rawData);
          if (kw !== undefined && kw !== null && kw !== '') {
            self.keyword = kw;
            self.doSearch();
          }
        };
        $falcon.on('tools_keyboard', handler);
      }
    },

    // ===== 跳转输入 =====
    openJumpInput: function () {
      var self = this;
      var current = String(self.activeChapIdx >= 0 ? self.activeChapIdx + 1 : 1);
      if (typeof $falcon !== 'undefined' && $falcon.navTo) {
        $falcon.navTo('tools_keyboard', { data: current });
        var handler = function (e) {
          $falcon.off('tools_keyboard', handler);
          var rawData = (e && e.data !== undefined) ? e.data : e;
          var val = self.normalizeKbData(rawData);
          if (val === '') return;
          var num = parseInt(val, 10);
          if (isNaN(num) || num < 1) return;
          if (num > self.chapterList.length) num = self.chapterList.length;
          var idx = num - 1;
          self.readChapter(self.chapterList[idx], idx);
        };
        $falcon.on('tools_keyboard', handler);
      }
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
        if (Array.isArray(shelf)) {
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
        this.safeDbWrite('fq_shelf', shelf);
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

    onShelfDelClick: function (bookId, e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      this.removeFromShelf(bookId);
    },
    removeFromShelf: function (bookId) {
      if (!this.Dbase) return;
      this._isDeleting = true;
      var self = this;
      setTimeout(function () { self._isDeleting = false; }, 300);
      try {
        var shelf = this.Dbase.read('fq_shelf');
        if (!Array.isArray(shelf)) return;
        shelf = shelf.filter(function (b) { return b && b.id !== bookId; });
        this.safeDbWrite('fq_shelf', shelf);
        this.shelfBooks = shelf;
      } catch (e) {}
    },

    // ===== 打开书 → 章节目录 =====
    openBookChapters: function (book) {
      if (this._isDeleting) return;
      if (this.isLoading) return;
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
        self.restoreScrollPos(idx);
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
            self.saveProgress(idx);
            self.restoreScrollPos(idx);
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
        this.safeDbWrite(key, { chap_idx: idx, scroll_y: this._lastScrollY || 0, time: Date.now() });
      } catch (e) {}
    },
    onReadScroll: function (e) {
      // 记录滚动位置，用于章节内书签（BUG-67）
      try { this._lastScrollY = (e && e.contentOffset) ? e.contentOffset.y : 0; } catch (ee) {}
    },
    restoreScrollPos: function (idx) {
      if (!this.Dbase || !this.currentBook.id) return;
      try {
        var key = 'fq_progress_' + this.currentBook.id;
        var p = this.Dbase.read(key);
        if (p && p.chap_idx === idx && p.scroll_y > 0) {
          var self = this;
          setTimeout(function () {
            try {
              var el = self.$refs.readBody;
              if (el && typeof el.scrollTo === 'function') el.scrollTo(0, p.scroll_y);
            } catch (e) {}
          }, 100);
        }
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
  background-color: #0a0a0b;
  flex-direction: row;
}

/* ===== 浮岛 ===== */
.island {
  position: fixed;
  left: 8px;
  top: 50%;
  margin-top: -45px; /* 根据高度的一半进行调整 */
  width: 44px;
  height: 90px;
  background-color: #18181b;
  border-radius: 22px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 200;
  border-width: 1px;
  border-color: #27272a;
}

.island-btn {
  width: 34px;
  height: 34px;
  border-radius: 17px;
  align-items: center;
  justify-content: center;
  background-color: transparent;
}

.island-btn--active {
  background-color: #ffffff;
}

.island-icon {
  font-size: 13px;
  color: #a1a1aa;
  text-align: center;
  font-weight: 500;
}

.island-icon--active {
  color: #030303;
}

.island-gap {
  height: 6px;
}

/* ===== 页面通用 ===== */
.page {
  flex: 1;
  height: 100%;
  flex-direction: column;
  margin-left: 60px; /* 给浮岛留出充分的空间 */
}

.page-head {
  height: 38px;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  padding-left: 14px;
  padding-right: 18px;
  border-bottom-width: 1px;
  border-bottom-color: #1a1a1e;
}

.page-title {
  color: #e4e4e7;
  font-size: 15px;
  font-weight: bold;
  letter-spacing: 1px;
}

.page-sub {
  color: #52525b;
  font-size: 11px;
  margin-left: 12px;
}

/* ===== 搜索栏 ===== */
.search-bar {
  height: 28px;
  background-color: #1c1c20;
  border-radius: 14px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 16px;
  border-width: 1px;
  border-color: #27272a;
}

.search-bar-icon {
  font-size: 13px;
  color: #a1a1aa;
  margin-right: 6px;
  font-weight: 500;
}

.search-bar-kw {
  color: #52525b;
  font-size: 13px;
  height: 28px;
  line-height: 28px;
}

/* ===== 书架横滑 ===== */
.shelf-scroll {
  flex: 1;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 12px;
  padding-right: 12px;
}

.shelf-row {
  flex-direction: row;
  align-items: flex-start;
}

.shelf-card {
  width: 106px;
  height: 216px;
  flex-direction: column;
  margin-right: 14px;
  background-color: #141416;
  border-radius: 8px;
  overflow: hidden;
  border-width: 1px;
  border-color: #1e1e22;
  flex-shrink: 0;
  position: relative;
}

.shelf-del-btn {
  position: absolute;
  right: 4px;
  top: 4px;
  width: 36px;
  height: 36px;
  border-radius: 18px;
  background-color: #1a1a1a;
  align-items: center;
  justify-content: center;
  z-index: 10;
}

.shelf-del-btn-txt {
  color: #a1a1aa;
  font-size: 18px;
  text-align: center;
  line-height: 36px;
}

.shelf-cover {
  width: 106px;
  height: 140px; /* 约等于 3:4 的真实书本比例 */
  background-color: #1c1c20;
}

.shelf-card-info {
  flex: 1;
  flex-direction: column;
  padding-top: 8px;
  padding-left: 10px;
  padding-right: 10px;
  padding-bottom: 8px;
}

.shelf-card-name {
  color: #e4e4e7;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.shelf-card-author {
  color: #71717a;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}

.shelf-card-cat {
  color: #52525b;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}

.shelf-card-prog {
  color: #5e5ce6;
  font-size: 10px;
  margin-top: 2px;
}

.shelf-empty {
  flex: 1;
  height: 220px;
  justify-content: center;
  align-items: center;
  padding-left: 30px;
}

.shelf-empty-txt {
  color: #3f3f46;
  font-size: 13px;
}

/* ===== 章节目录 ===== */
.head-back {
  width: 28px;
  height: 28px;
  border-radius: 14px;
  background-color: #1c1c20;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
  border-width: 1px;
  border-color: #27272a;
}

.head-back-icon {
  color: #a1a1aa;
  font-size: 18px;
  font-weight: bold;
  text-align: center;
  line-height: 28px;
}

.head-mini-cover {
  width: 22px;
  height: 30px;
  border-radius: 3px;
  background-color: #27272a;
  margin-right: 8px;
  flex-shrink: 0;
}

.head-book-info {
  flex-direction: column;
  justify-content: center;
  max-width: 200px;
}

.head-book-name {
  color: #e4e4e7;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
}

.head-book-author {
  color: #52525b;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}

.head-spacer {
  flex: 1;
}

.jump-btn {
  height: 26px;
  background-color: #1c1c20;
  border-radius: 13px;
  padding-left: 14px;
  padding-right: 14px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: #27272a;
  margin-left: 10px;
}

.jump-btn-txt {
  color: #a1a1aa;
  font-size: 11px;
  line-height: 26px;
}

.chap-count {
  color: #52525b;
  font-size: 11px;
  margin-left: 12px;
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
  width: 220px;
  margin-right: 8px;
  flex-shrink: 0;
}

.chap-cell {
  flex-direction: row;
  align-items: center;
  height: 42px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 6px;
  margin-bottom: 2px;
  border-width: 1px;
  border-color: transparent;
}

.chap-cell-num {
  color: #3f3f46;
  font-size: 11px;
  width: 32px;
  text-align: right;
  margin-right: 10px;
  flex-shrink: 0;
}

.chap-cell-title {
  color: #71717a;
  font-size: 12px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

/* ===== 阅读页 ===== */
.read-bar {
  height: 38px;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 14px;
  border-bottom-width: 1px;
  border-bottom-color: #1a1a1e;
}

.read-bar-left {
  flex-direction: row;
  align-items: center;
  flex: 1;
  overflow: hidden;
}

.read-bar-title {
  color: #71717a;
  font-size: 12px;
  margin-left: 8px;
  lines: 1;
  text-overflow: ellipsis;
}

.read-bar-right {
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}

.nav-arrow {
  height: 26px;
  padding-left: 12px;
  padding-right: 12px;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  background-color: #1c1c20;
  margin-left: 6px;
  border-width: 1px;
  border-color: #27272a;
}

.nav-arrow-txt {
  color: #a1a1aa;
  font-size: 11px;
  line-height: 26px;
}

/* 进度条 */
.read-progress-track {
  height: 2px;
  background-color: #1a1a1e;
  flex-shrink: 0;
}

.read-progress-fill {
  height: 2px;
  background-color: #5e5ce6;
  border-radius: 1px;
}

/* 正文 */
/* GL49: scroller 必须固定高度，屏幕260px - read-bar38px - progress2px = 220px */
.read-body {
  height: 220px;
  width: 580px;
}

.read-body-inner {
  padding-top: 16px;
  padding-bottom: 24px;
  padding-left: 28px;
  padding-right: 28px;
}

.read-text {
  color: #d4d4d8;
  font-size: 16px;
  line-height: 28px;
}

.read-end-nav {
  flex-direction: row;
  justify-content: center;
  padding-top: 24px;
  padding-bottom: 12px;
}

.end-btn {
  height: 40px;
  padding-left: 28px;
  padding-right: 28px;
  background-color: #1c1c20;
  border-radius: 8px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: #27272a;
}

.end-btn-txt {
  color: #a1a1aa;
  font-size: 13px;
}

/* GL51: 跳转按钮改为醒目蓝色 */
.jump-btn {
  height: 28px;
  background-color: #2563eb;
  border-radius: 6px;
  padding-left: 10px;
  padding-right: 10px;
  align-items: center;
  justify-content: center;
  margin-left: 8px;
}

.jump-btn-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: bold;
}

/* GL50: 字体调节按钮 */
.font-btn {
  height: 28px;
  width: 28px;
  background-color: #27272a;
  border-radius: 6px;
  align-items: center;
  justify-content: center;
  margin-left: 4px;
}

.font-btn:active {
  opacity: 0.7;
}

.font-btn-t {
  color: #a1a1aa;
  font-size: 11px;
  font-weight: bold;
}
</style>
