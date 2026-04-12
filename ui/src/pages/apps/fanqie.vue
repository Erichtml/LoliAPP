<template>
  <div class="app">

    <!-- 左侧导航栏 -->
    <div class="rail">
      <div class="rb" :style="tbs('search')" @click="goSearch">
        <text class="rl" :style="tfs('search')">搜</text>
      </div>
      <div class="rb" :style="tbs('library')" @click="goLibrary">
        <text class="rl" :style="tfs('library')">库</text>
      </div>
      <div class="rb" :style="tbs('history')" @click="goHistory">
        <text class="rl" :style="tfs('history')">历</text>
      </div>
      <div v-if="tab === 'history'" class="rb rb-danger" @click="clearHistory">
        <text class="rl rl-danger">清</text>
      </div>
      <div class="rail-sp"></div>
      <div v-if="dlQueue.length > 0" class="dl-badge">
        <text class="dl-badge-t">↓{{ dlQueue.length }}</text>
      </div>
      <div class="rb rb-small" @click="changeFontSize(-1)">
        <text class="rl">A-</text>
      </div>
      <div class="rb rb-small" @click="changeFontSize(1)">
        <text class="rl">A+</text>
      </div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <!-- 主内容区 -->
    <div class="main">

      <!-- 搜索 / 历史 Tab -->
      <div v-if="tab === 'search' || tab === 'history'">
        <div v-if="tab === 'search'" class="search-bar">
          <div class="search-input" @click="openSearch">
            <text class="search-ph">{{ lastKeyword || '点击搜索书名/作者/ID...' }}</text>
          </div>
          <div class="search-btn" @click="openSearch">
            <text class="search-btn-t">搜索</text>
          </div>
        </div>

        <div v-if="tab === 'search' && items.length === 0 && searchHistory.length > 0" class="history-tags">
          <text class="history-label">搜索记录：</text>
          <div class="tags-row">
            <div v-for="(kw, ki) in searchHistory" :key="'kw'+ki" class="tag" @click="quickSearch(kw)">
              <text class="tag-t">{{ kw }}</text>
            </div>
            <div class="tag tag-clear" @click="clearSearchHistory">
              <text class="tag-t tag-t-red">清</text>
            </div>
          </div>
        </div>

        <scroller class="scroll">
          <div v-if="items.length === 0" class="empty">
            <text class="empty-txt">{{ isLoading ? '搜索中...' : (tipText || '暂无内容') }}</text>
          </div>
          <div v-if="items.length > 0">
            <div v-for="(item, idx) in items" :key="'i'+idx" class="brow" @click="onItemClick(item)">
              <div class="b-idx-wrap">
                <text class="b-idx">{{ idx + 1 }}</text>
              </div>
              <div class="b-info">
                <text class="b-title">{{ item.book_name || item.title || item.book_id }}</text>
                <text class="b-sub">{{ item.author || '' }}{{ item.chapter_count ? ' · ' + item.chapter_count + '章' : '' }}</text>
              </div>
              <div class="b-meta">
                <text class="b-fin" v-if="item.finished !== null && item.finished !== undefined"
                      :style="{ color: item.finished ? '#30d158' : '#ff9f0a' }">
                  {{ item.finished ? '完' : '连' }}
                </text>
                <div v-if="tab === 'history'" class="b-del" @click.stop="deleteHistory(item.book_id)">
                  <text class="b-del-t">X</text>
                </div>
              </div>
            </div>
            <div v-if="canLoadMore" class="load-more" @click="loadNextPage">
              <text class="load-more-t">{{ isLoading ? '加载中...' : '加载更多' }}</text>
            </div>
          </div>
        </scroller>
      </div>

      <!-- 书库 Tab -->
      <div v-if="tab === 'library'" class="library-wrap">
        <div class="lib-toolbar">
          <text class="lib-total">本地书库 {{ library.length }} 本</text>
          <div class="lib-btn" @click="openApiSettings">
            <text class="lib-btn-t">API设置</text>
          </div>
        </div>
        <scroller class="lib-scroll">
          <div v-if="library.length === 0" class="empty">
            <text class="empty-txt">书库为空，搜索书籍后入库下载</text>
          </div>
          <div v-for="(book, bi) in library" :key="'lb'+bi" class="lib-item">
            <div class="lib-item-main" @click="openBookFromLibrary(book)">
              <div class="lib-title-row">
                <text class="lib-title">{{ book.book_name }}</text>
                <text class="lib-author">{{ book.author || '' }}</text>
              </div>
              <div class="lib-progress-row">
                <div class="lib-progress-bg">
                  <div class="lib-progress-fill" :style="{ width: progressPct(book) + '%', backgroundColor: dlStatusColor(book) }"></div>
                </div>
                <text class="lib-progress-txt">{{ book.dl_done || 0 }}/{{ book.chapter_count || 0 }} {{ dlStatusText(book) }}</text>
              </div>
            </div>
            <div class="lib-actions">
              <div class="lib-action-btn lib-dl-btn" @click="toggleDownload(book)">
                <text class="lib-action-t">{{ isBookDownloading(book) ? '暂停' : '下载' }}</text>
              </div>
              <div class="lib-action-btn lib-del-btn" @click="removeFromLibrary(book.book_id)">
                <text class="lib-action-t">删除</text>
              </div>
            </div>
          </div>
        </scroller>
      </div>

      <!-- 书籍详情 -->
      <div v-if="tab === 'detail'" class="detail-split">
        <scroller class="ds-left">
          <div v-if="chapters.length === 0" class="empty">
            <text class="empty-txt">{{ isLoading ? '加载目录...' : '暂无章节' }}</text>
          </div>
          <div v-for="(ch, ci) in chapters" :key="'c'+ci" class="crow" @click="openChapter(ci)">
            <text class="c-dot" :style="{ color: isChapterCached(ch.id) ? '#30d158' : '#3c3c3e' }">●</text>
            <text class="c-idx" :style="ci === currentChIdx ? { color: '#30d158' } : {}">{{ ci + 1 }}</text>
            <text class="c-title" :style="ci === currentChIdx ? { color: '#30d158' } : {}">{{ ch.title }}</text>
          </div>
        </scroller>
        <div class="ds-right">
          <text class="ds-title">{{ currentBook.book_name || currentBook.title }}</text>
          <text class="ds-meta">{{ currentBook.author || '' }}</text>
          <text class="ds-meta">{{ chapters.length }}章</text>
          <div class="ds-dl-bar" v-if="getCurrentLibBook()">
            <text class="ds-dl-txt">已缓存 {{ getCurrentLibBook().dl_done || 0 }}/{{ chapters.length }}</text>
          </div>
          <div class="ds-sp"></div>
          <div v-if="chapters.length > 0" class="ds-btn ds-btn-w" @click="openChapter(savedChIdx >= 0 ? savedChIdx : 0)">
            <text class="ds-btn-t-dark">{{ savedChIdx >= 0 ? '续读第'+(savedChIdx+1)+'章' : '从头读' }}</text>
          </div>
          <div v-if="chapters.length > 0 && savedChIdx >= 0" class="ds-btn ds-btn-g" @click="openChapter(0)">
            <text class="ds-btn-t">从头读</text>
          </div>
          <div class="ds-btn ds-btn-dl" @click="addToLibraryAndDownload">
            <text class="ds-btn-t">{{ isInLibrary ? (isBookDownloading(getCurrentLibBook()) ? '暂停下载' : '继续下载') : '入库+下载' }}</text>
          </div>
          <div class="ds-btn ds-btn-g" @click="backToList">
            <text class="ds-btn-t">返回</text>
          </div>
        </div>
      </div>

      <!-- 阅读页 -->
      <div v-if="tab === 'read'" class="read-page">
        <div class="read-topbar">
          <div class="read-nav-btn" @click="prevChapter">
            <text class="read-nav-t">&lt;</text>
          </div>
          <text class="read-ch-info">{{ currentChIdx + 1 }}/{{ chapters.length }}</text>
          <text class="read-ch-title">{{ currentChTitle }}</text>
          <div class="read-nav-btn" @click="tab = 'detail'">
            <text class="read-nav-t">目录</text>
          </div>
          <div class="read-nav-btn" @click="nextChapter">
            <text class="read-nav-t">&gt;</text>
          </div>
        </div>
        <scroller class="read-scroll" ref="readScroller">
          <div v-if="isLoading" class="empty">
            <text class="empty-txt">{{ chapterLoadMsg }}</text>
          </div>
          <text v-if="!isLoading" class="read-content" :style="{ fontSize: readFontSize + 'px' }">{{ chapterContent || tipText }}</text>
        </scroller>
        <div class="read-bottombar">
          <div class="read-nav-btn" @click="prevChapter">
            <text class="read-nav-t">上一章</text>
          </div>
          <div class="read-scroll-top" @click="scrollToTop">
            <text class="read-nav-t">回顶</text>
          </div>
          <div class="read-sp"></div>
          <text class="read-cache-flag" v-if="chapters[currentChIdx] && isChapterCached(chapters[currentChIdx].id)">●缓</text>
          <text class="read-progress" v-if="chapters.length > 0">{{ Math.round((currentChIdx + 1) / chapters.length * 100) }}%</text>
          <div class="read-nav-btn" @click="nextChapter">
            <text class="read-nav-t">下一章</text>
          </div>
        </div>
      </div>

      <!-- 下载进度浮条 -->
      <div v-if="dlQueue.length > 0 && tab !== 'library'" class="dl-ticker">
        <text class="dl-ticker-t">↓ {{ currentDlTitle || '...' }} (队列{{ dlQueue.length }})</text>
      </div>

    </div>

    <!-- 搜索弹窗 -->
    <div v-if="showSearchModal" class="ov" @click="eatEvent">
      <div class="pn">
        <text class="p-title">番茄小说搜索</text>
        <text class="p-label">书名 / 作者 / ID / 网址</text>
        <div class="p-input-row" @click="openKeyboard('searchInput', searchInput)">
          <text class="p-input-txt">{{ searchInput || '点击输入...' }}</text>
        </div>
        <div v-if="settingsMsg" class="p-msg">
          <text class="p-msg-t">{{ settingsMsg }}</text>
        </div>
        <div v-if="searchHistory.length > 0" class="p-history-row">
          <div v-for="(kw, ki) in searchHistory.slice(0, 5)" :key="'ph'+ki"
               class="p-hist-tag" @click="quickSearchFromModal(kw)">
            <text class="p-hist-t">{{ kw }}</text>
          </div>
        </div>
        <div class="p-btns">
          <div class="pb pb-w" @click="confirmSearch">
            <text class="pb-t pb-dark">搜索</text>
          </div>
          <div class="pb pb-g" @click="showSearchModal = false">
            <text class="pb-t">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- API 设置弹窗 -->
    <div v-if="showApiModal" class="ov" @click="eatEvent">
      <div class="pn">
        <text class="p-title">章节 API 设置</text>
        <text class="p-label">batch_full 端点地址（用于解密正文）</text>
        <div class="p-input-row" @click="openKeyboard('apiEndpoint', apiEndpoint)">
          <text class="p-input-txt">{{ apiEndpoint || '点击输入...' }}</text>
        </div>
        <text class="p-label">留空则无法读取/下载正文内容</text>
        <div class="p-btns">
          <div class="pb pb-w" @click="saveApiSettings">
            <text class="pb-t pb-dark">保存</text>
          </div>
          <div class="pb pb-g" @click="showApiModal = false">
            <text class="pb-t">关闭</text>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
export default {
  name: 'fanqie',
  data() {
    return {
      Fanqie: null, Dbase: null,
      tab: 'search',
      isLoading: false,
      tipText: '点击[搜]搜索书名/作者或输入ID',
      chapterLoadMsg: '加载中...',

      items: [], lastKeyword: '', searchInput: '',
      searchHistory: [], currentPage: 0, canLoadMore: false,
      showSearchModal: false, settingsMsg: '',

      currentBook: {}, chapters: [],
      currentChIdx: -1, currentChTitle: '',
      chapterContent: '', savedChIdx: -1, isInLibrary: false,

      library: [],
      readFontSize: 14,
      cachedChapterIds: {},

      dlQueue: [], dlRunning: false, currentDlTitle: '',
      dlPausedBooks: {},

      apiEndpoint: '', showApiModal: false,
      updateTimer: null
    };
  },

  computed: {
    statusColor() {
      if (!this.Fanqie) return '#ff453a';
      if (this.dlRunning) return '#0a84ff';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    }
  },

  mounted() {
    var self = this;
    setTimeout(function() { self.initBridge(); }, 300);
  },

  beforeDestroy() {
    if (this.updateTimer) clearInterval(this.updateTimer);
    this.dlRunning = false;
  },

  methods: {
    initBridge() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.Fanqie = M.Fanqie || null;
          this.Dbase  = M.Datas  || M.Dbase || null;
          if (this.Fanqie && typeof this.Fanqie.__update === 'function') {
            var fq = this.Fanqie;
            this.updateTimer = setInterval(function() { fq.__update(); }, 16);
          }
          if (this.Dbase) {
            try {
              var ep = this.Dbase.read('fanqie_api_ep');
              if (ep && typeof ep === 'string') this.apiEndpoint = ep;
              var fs = this.Dbase.read('fanqie_font_size');
              if (fs && typeof fs === 'number') this.readFontSize = fs;
              var sh = this.Dbase.read('fq_search_history');
              if (Array.isArray(sh)) this.searchHistory = sh;
            } catch(e) {}
          }
        }
      } catch(e) {}
      this.loadLibrary();
    },

    tbs(t) { return { backgroundColor: this.tab === t ? '#ffffff' : '#2c2c2e' }; },
    tfs(t) { return { color: this.tab === t ? '#000000' : '#636366' }; },
    eatEvent() {},

    goSearch()  { this.tab = 'search'; },
    goLibrary() { this.loadLibrary(); this.tab = 'library'; },
    goHistory() {
      this.tab = 'history'; this.items = []; this.tipText = '暂无历史';
      if (!this.Dbase) return;
      try {
        var list = this.Dbase.read('fq_history') || [];
        if (list.length > 0) { this.items = list; this.tipText = ''; }
      } catch(e) {}
    },

    backToList() {
      if (this.items.length > 0) { this.tab = 'search'; return; }
      this.tab = 'library';
    },

    openApiSettings() { this.showApiModal = true; },
    saveApiSettings() {
      if (this.Dbase) { try { this.Dbase.write('fanqie_api_ep', this.apiEndpoint || ''); } catch(e) {} }
      this.showApiModal = false;
    },

    changeFontSize(delta) {
      this.readFontSize = Math.max(10, Math.min(22, this.readFontSize + delta));
      if (this.Dbase) { try { this.Dbase.write('fanqie_font_size', this.readFontSize); } catch(e) {} }
    },

    scrollToTop() {
      try {
        var el = this.$refs.readScroller;
        if (el && this.$page && this.$page.$dom)
          this.$page.$dom.scrollToElement(el, { offset: 0 });
      } catch(e) {}
    },

    openSearch() { this.showSearchModal = true; this.settingsMsg = ''; },

    normalizeKbData(d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.data  === 'string') return d.data;
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text  === 'string') return d.text;
      }
      return '';
    },

    openKeyboard(field, current) {
      var self = this;
      $falcon.navTo('tools_keyboard', { data: current || '' });
      var handler = function(e) {
        $falcon.off('tools_keyboard', handler);
        var val = self.normalizeKbData(e && e.data !== undefined ? e.data : e);
        if (field === 'searchInput') self.searchInput = val;
        else if (field === 'apiEndpoint') self.apiEndpoint = val;
      };
      $falcon.on('tools_keyboard', handler);
    },

    confirmSearch() {
      var input = (this.searchInput || '').trim();
      if (!input) { this.settingsMsg = '请输入搜索内容'; return; }
      this.showSearchModal = false; this.settingsMsg = '';
      var m = input.match(/\/page\/(\d+)/);
      if (m) { this.loadBook(m[1]); return; }
      if (/^\d{6,}$/.test(input)) { this.loadBook(input); return; }
      this.keywordSearch(input, 0);
    },

    quickSearch(kw) { this.showSearchModal = false; this.searchInput = kw; this.keywordSearch(kw, 0); },
    quickSearchFromModal(kw) { this.showSearchModal = false; this.searchInput = kw; this.keywordSearch(kw, 0); },

    keywordSearch(keyword, page) {
      this.lastKeyword = keyword;
      this.addSearchHistory(keyword);
      this.tab = 'search';
      if (page === 0) this.items = [];
      this.currentPage = page; this.canLoadMore = false;
      if (!this.Fanqie) { this.tipText = 'Fanqie 模块不可用'; return; }
      this.isLoading = true; this.tipText = '搜索中...';
      var self = this;
      self.Fanqie.search(keyword, page).then(function(results) {
        self.isLoading = false;
        if (Array.isArray(results) && results.length > 0) {
          self.items = page === 0 ? results : self.items.concat(results);
          self.tipText = ''; self.canLoadMore = results.length >= 10;
        } else {
          if (page === 0) self.tipText = '未找到相关书籍';
          self.canLoadMore = false;
        }
      }).catch(function(e) { self.isLoading = false; self.tipText = '搜索失败: ' + String(e); });
    },

    loadNextPage() {
      if (this.isLoading || !this.lastKeyword) return;
      this.keywordSearch(this.lastKeyword, this.currentPage + 1);
    },

    addSearchHistory(kw) {
      if (!kw || /^\d+$/.test(kw)) return;
      var arr = this.searchHistory.slice();
      var idx = arr.indexOf(kw);
      if (idx >= 0) arr.splice(idx, 1);
      arr.unshift(kw);
      if (arr.length > 15) arr = arr.slice(0, 15);
      this.searchHistory = arr;
      if (this.Dbase) { try { this.Dbase.write('fq_search_history', arr); } catch(e) {} }
    },

    clearSearchHistory() {
      this.searchHistory = [];
      if (this.Dbase) { try { this.Dbase.write('fq_search_history', []); } catch(e) {} }
    },

    onItemClick(item) { this.loadBook(item.book_id); },

    loadBook(bookId) {
      if (!this.Fanqie) { this.tipText = 'Fanqie 模块不可用'; return; }
      var self = this; var bid = String(bookId);
      self.isLoading = true; self.tipText = '';
      self.tab = 'search'; self.chapters = []; self.currentBook = {};

      var localChapters = null;
      if (self.Dbase) { try { localChapters = self.Dbase.read('fq_clist_' + bid); } catch(e) {} }

      self.Fanqie.getBookInfo(bid).then(function(book) {
        if (!book || !book.book_id) { self.tipText = '书籍信息获取失败'; self.isLoading = false; return; }
        self.currentBook = book; self.tab = 'detail'; self.savedChIdx = -1; self.isInLibrary = false;
        if (self.Dbase) {
          try {
            var prog = self.Dbase.read('fq_prog_' + bid);
            if (prog && typeof prog.chIdx === 'number') self.savedChIdx = prog.chIdx;
            self.isInLibrary = self.library.some(function(b) { return String(b.book_id) === bid; });
          } catch(e) {}
        }
        if (Array.isArray(localChapters) && localChapters.length > 0) {
          self.chapters = localChapters; self.isLoading = false; self.syncCachedIds(bid); return;
        }
        self.Fanqie.getChapterList(bid).then(function(list) {
          self.isLoading = false;
          if (Array.isArray(list) && list.length > 0) {
            self.chapters = list;
            if (self.Dbase) { try { self.Dbase.write('fq_clist_' + bid, list); } catch(e) {} }
            self.syncCachedIds(bid);
          } else { self.tipText = '目录获取失败（可能被风控）'; }
        }).catch(function(e) { self.isLoading = false; self.tipText = '目录加载失败: ' + String(e); });
      }).catch(function(e) { self.isLoading = false; self.tipText = '书籍信息加载失败: ' + String(e); });
    },

    syncCachedIds(bookId) {
      var self = this;
      if (!self.Dbase || !self.chapters.length) return;
      var newMap = {};
      for (var i = 0; i < self.chapters.length; i++) {
        var chId = self.chapters[i].id;
        try {
          var v = self.Dbase.read('fq_ch_' + chId);
          if (v && typeof v === 'string' && v.length > 0) newMap[chId] = true;
        } catch(e) {}
      }
      self.cachedChapterIds = newMap;
    },

    isChapterCached(chId) { return !!(chId && this.cachedChapterIds[chId]); },

    openChapter(idx) {
      if (idx < 0 || idx >= this.chapters.length) return;
      var self = this; var ch = self.chapters[idx]; var chId = ch.id;
      self.currentChIdx = idx; self.currentChTitle = ch.title;
      self.chapterContent = ''; self.tab = 'read';
      self.isLoading = true; self.tipText = ''; self.chapterLoadMsg = '加载中...';

      var cached = null;
      if (self.Dbase) { try { cached = self.Dbase.read('fq_ch_' + chId); } catch(e) {} }
      if (cached && typeof cached === 'string' && cached.length > 0) {
        self.chapterContent = cached; self.isLoading = false;
        self.saveProgress(idx); self.saveHistory();
        setTimeout(function() { self.scrollToTop(); }, 60); return;
      }

      if (!self.apiEndpoint) {
        self.isLoading = false; self.chapterLoadMsg = '';
        self.tipText = '请在[库]→API设置 中配置章节正文API地址'; return;
      }
      self.Fanqie.getChapterContent(chId, self.apiEndpoint).then(function(content) {
        self.isLoading = false;
        if (typeof content === 'string' && content.indexOf('ERR:') === 0) {
          self.tipText = content.substring(4); return;
        }
        self.chapterContent = content || '';
        if (!self.chapterContent) { self.tipText = '章节内容为空'; return; }
        if (self.Dbase && content) {
          try {
            self.Dbase.write('fq_ch_' + chId, content);
            self.cachedChapterIds[chId] = true;
            self.recountLibBook(String(self.currentBook.book_id));
          } catch(e) {}
        }
        self.saveProgress(idx); self.saveHistory();
        setTimeout(function() { self.scrollToTop(); }, 60);
      }).catch(function(e) { self.isLoading = false; self.tipText = '加载失败: ' + String(e); });
    },

    prevChapter() { if (this.currentChIdx > 0) this.openChapter(this.currentChIdx - 1); },
    nextChapter() { if (this.currentChIdx < this.chapters.length - 1) this.openChapter(this.currentChIdx + 1); },

    saveProgress(chIdx) {
      var bid = String(this.currentBook.book_id || '');
      if (!bid || !this.Dbase) return;
      try { this.Dbase.write('fq_prog_' + bid, { chIdx: chIdx }); } catch(e) {}
      this.savedChIdx = chIdx;
    },

    // ── 书库 ──

    loadLibrary() {
      if (!this.Dbase) return;
      try { this.library = this.Dbase.read('fq_library') || []; } catch(e) {}
    },

    saveLibrary() {
      if (!this.Dbase) return;
      try { this.Dbase.write('fq_library', this.library); } catch(e) {}
    },

    getCurrentLibBook() {
      if (!this.currentBook.book_id) return null;
      var bid = String(this.currentBook.book_id);
      for (var i = 0; i < this.library.length; i++) {
        if (String(this.library[i].book_id) === bid) return this.library[i];
      }
      return null;
    },

    addToLibraryAndDownload() {
      if (!this.currentBook.book_id) return;
      var self = this; var bid = String(self.currentBook.book_id);
      var libBook = self.getCurrentLibBook();
      if (libBook) {
        if (self.isBookDownloading(libBook)) {
          self.dlPausedBooks[bid] = true;
          self.dlQueue = self.dlQueue.filter(function(item) { return String(item.bookId) !== bid; });
          libBook.dl_status = 'paused'; self.saveLibrary();
        } else {
          delete self.dlPausedBooks[bid];
          libBook.dl_status = 'downloading'; self.saveLibrary();
          self.scheduleDownload(libBook);
        }
        return;
      }
      var book = {
        book_id:       bid,
        book_name:     self.currentBook.book_name || self.currentBook.title || bid,
        author:        self.currentBook.author || '',
        chapter_count: self.chapters.length,
        finished:      self.currentBook.finished,
        dl_done:       0, dl_status: 'downloading'
      };
      var done = 0;
      for (var i = 0; i < self.chapters.length; i++) {
        if (self.cachedChapterIds[self.chapters[i].id]) done++;
      }
      book.dl_done = done;
      self.library.unshift(book); self.saveLibrary(); self.isInLibrary = true;
      if (self.Dbase && self.chapters.length > 0) {
        try { self.Dbase.write('fq_clist_' + bid, self.chapters); } catch(e) {}
      }
      self.scheduleDownload(book);
    },

    toggleDownload(book) {
      var bid = String(book.book_id);
      if (this.isBookDownloading(book)) {
        this.dlPausedBooks[bid] = true;
        this.dlQueue = this.dlQueue.filter(function(item) { return String(item.bookId) !== bid; });
        book.dl_status = 'paused'; this.saveLibrary();
      } else {
        delete this.dlPausedBooks[bid];
        book.dl_status = 'downloading'; this.saveLibrary();
        this.scheduleDownload(book);
      }
    },

    removeFromLibrary(bookId) {
      var bid = String(bookId);
      this.dlQueue = this.dlQueue.filter(function(item) { return String(item.bookId) !== bid; });
      delete this.dlPausedBooks[bid];
      this.library = this.library.filter(function(b) { return String(b.book_id) !== bid; });
      this.saveLibrary();
    },

    openBookFromLibrary(book) { this.loadBook(book.book_id); },

    recountLibBook(bookId) {
      var bid = String(bookId);
      for (var i = 0; i < this.library.length; i++) {
        if (String(this.library[i].book_id) === bid) {
          var clist = [];
          try { clist = this.Dbase ? (this.Dbase.read('fq_clist_' + bid) || []) : []; } catch(e) {}
          var done = 0;
          for (var j = 0; j < clist.length; j++) {
            if (this.cachedChapterIds[clist[j].id]) done++;
          }
          this.library[i].dl_done = done;
          if (done >= clist.length && clist.length > 0) this.library[i].dl_status = 'done';
          this.saveLibrary(); return;
        }
      }
    },

    isBookDownloading(book) {
      if (!book) return false;
      var bid = String(book.book_id);
      return !this.dlPausedBooks[bid] &&
             this.dlQueue.some(function(item) { return String(item.bookId) === bid; });
    },

    progressPct(book) {
      if (!book || !book.chapter_count) return 0;
      return Math.round((book.dl_done || 0) / book.chapter_count * 100);
    },

    dlStatusColor(book) {
      if (!book) return '#333333';
      if (book.dl_status === 'done') return '#30d158';
      if (this.isBookDownloading(book)) return '#0a84ff';
      return '#ff9f0a';
    },

    dlStatusText(book) {
      if (!book) return '';
      if (book.dl_status === 'done') return '完成';
      if (this.isBookDownloading(book)) return '下载中';
      if (book.dl_done > 0) return '暂停';
      return '';
    },

    // ── 后台下载队列（替代 Celery） ──

    scheduleDownload(libBook) {
      var self = this; var bid = String(libBook.book_id);
      delete self.dlPausedBooks[bid];
      var clist = [];
      try { clist = self.Dbase ? (self.Dbase.read('fq_clist_' + bid) || []) : []; } catch(e) {}
      if (!clist.length) {
        if (!self.Fanqie) return;
        self.Fanqie.getChapterList(bid).then(function(list) {
          if (!Array.isArray(list) || !list.length) return;
          try { if (self.Dbase) self.Dbase.write('fq_clist_' + bid, list); } catch(e) {}
          libBook.chapter_count = list.length; self.saveLibrary();
          self.enqueueChapters(libBook, list);
        }).catch(function() {});
        return;
      }
      self.enqueueChapters(libBook, clist);
    },

    enqueueChapters(libBook, clist) {
      var self = this; var bid = String(libBook.book_id);
      for (var i = 0; i < clist.length; i++) {
        var chId = clist[i].id;
        var cached = !!self.cachedChapterIds[chId];
        if (!cached && self.Dbase) {
          try {
            var v = self.Dbase.read('fq_ch_' + chId);
            if (v && typeof v === 'string' && v.length > 0) { self.cachedChapterIds[chId] = true; cached = true; }
          } catch(e) {}
        }
        if (cached) continue;
        var already = false;
        for (var j = 0; j < self.dlQueue.length; j++) {
          if (self.dlQueue[j].chapterId === chId) { already = true; break; }
        }
        if (!already) self.dlQueue.push({ bookId: bid, chapterId: chId, chTitle: clist[i].title || '' });
      }
      self.startDlLoop();
    },

    startDlLoop() {
      if (this.dlRunning) return;
      this.dlRunning = true; this.dlStep();
    },

    dlStep() {
      var self = this;
      if (!self.dlRunning || self.dlQueue.length === 0) {
        self.dlRunning = false; self.currentDlTitle = '';
        self.library.forEach(function(b) {
          if (b.dl_status === 'downloading') self.recountLibBook(b.book_id);
        });
        return;
      }
      var item = null; var skipIdx = -1;
      for (var i = 0; i < self.dlQueue.length; i++) {
        if (!self.dlPausedBooks[self.dlQueue[i].bookId]) { item = self.dlQueue[i]; skipIdx = i; break; }
      }
      if (!item) { self.dlRunning = false; self.currentDlTitle = ''; return; }
      self.dlQueue.splice(skipIdx, 1); self.currentDlTitle = item.chTitle;

      if (!self.apiEndpoint || !self.Fanqie) {
        setTimeout(function() { self.dlStep(); }, 500); return;
      }
      self.Fanqie.getChapterContent(item.chapterId, self.apiEndpoint).then(function(content) {
        if (content && typeof content === 'string' && content.indexOf('ERR:') !== 0 && content.length > 0) {
          try {
            if (self.Dbase) {
              self.Dbase.write('fq_ch_' + item.chapterId, content);
              self.cachedChapterIds[item.chapterId] = true;
              self.recountLibBook(item.bookId);
            }
          } catch(e) {}
        }
        setTimeout(function() { self.dlStep(); }, 800);
      }).catch(function() { setTimeout(function() { self.dlStep(); }, 1500); });
    },

    // ── 历史 ──

    saveHistory() {
      if (!this.Dbase || !this.currentBook.book_id) return;
      try {
        var list = this.Dbase.read('fq_history') || [];
        var bid = String(this.currentBook.book_id);
        list = list.filter(function(b) { return String(b.book_id) !== bid; });
        list.unshift({ book_id: bid, book_name: this.currentBook.book_name || bid,
          author: this.currentBook.author || '', chapter_count: this.chapters.length,
          finished: this.currentBook.finished, last_ch: this.currentChIdx });
        if (list.length > 200) list = list.slice(0, 200);
        this.Dbase.write('fq_history', list);
      } catch(e) {}
    },

    clearHistory() {
      if (!this.Dbase) return;
      try { this.Dbase.write('fq_history', []); this.items = []; this.tipText = '历史已清空'; } catch(e) {}
    },

    deleteHistory(bookId) {
      if (!this.Dbase || !bookId) return;
      try {
        var bid = String(bookId);
        var list = this.Dbase.read('fq_history') || [];
        list = list.filter(function(b) { return String(b.book_id) !== bid; });
        this.Dbase.write('fq_history', list);
        this.items = this.items.filter(function(b) { return String(b.book_id) !== bid; });
      } catch(e) {}
    }
  }
};
</script>

<style scoped>
.app { width: 640px; height: 260px; background-color: #000000; flex-direction: row; padding: 4px; }

.rail { width: 50px; background-color: #1c1c1e; border-radius: 10px; margin-right: 5px; padding: 6px 3px; align-items: center; }
.rb { width: 44px; height: 28px; border-radius: 8px; justify-content: center; align-items: center; margin-bottom: 3px; }
.rb-small { height: 22px; }
.rb-danger { background-color: #2c1010; }
.rl { font-size: 12px; font-weight: 500; color: #636366; }
.rl-danger { color: #ff453a; font-size: 11px; }
.rail-sp { flex: 1; }
.dot { width: 6px; height: 6px; border-radius: 3px; margin-top: 4px; }
.dl-badge { background-color: #0a2040; border-radius: 4px; padding-left: 3px; padding-right: 3px; height: 18px; justify-content: center; align-items: center; margin-bottom: 3px; }
.dl-badge-t { color: #0a84ff; font-size: 9px; }

.main { flex: 1; background-color: #000000; border-radius: 12px; overflow: hidden; flex-direction: column; }

.search-bar { height: 34px; flex-direction: row; align-items: center; padding: 3px 6px; background-color: #1c1c1e; border-radius: 8px; margin: 4px; }
.search-input { flex: 1; height: 26px; justify-content: center; padding-left: 8px; }
.search-ph { color: #636366; font-size: 12px; }
.search-btn { width: 50px; height: 26px; background-color: #ff4d00; border-radius: 6px; justify-content: center; align-items: center; margin-left: 6px; }
.search-btn:active { background-color: #ff6622; }
.search-btn-t { color: #ffffff; font-size: 12px; font-weight: 600; }

.history-tags { padding: 3px 8px; flex-direction: row; flex-wrap: wrap; align-items: center; }
.history-label { color: #636366; font-size: 10px; margin-right: 4px; }
.tags-row { flex-direction: row; flex-wrap: wrap; }
.tag { background-color: #1c1c1e; border-radius: 8px; padding-left: 7px; padding-right: 7px; padding-top: 2px; padding-bottom: 2px; margin-right: 4px; margin-bottom: 3px; }
.tag:active { background-color: #2c2c2e; }
.tag-clear { background-color: #2c1010; }
.tag-t { color: #8e8e93; font-size: 10px; }
.tag-t-red { color: #ff453a; }

.scroll { flex: 1; padding: 4px; }
.empty { justify-content: center; align-items: center; height: 180px; }
.empty-txt { color: #636366; font-size: 13px; text-align: center; }

.brow { flex-direction: row; align-items: center; padding: 7px; background-color: #1c1c1e; border-radius: 6px; margin-bottom: 4px; }
.b-idx-wrap { width: 20px; align-items: center; }
.b-idx { color: #636366; font-size: 10px; }
.b-info { flex: 1; margin-left: 6px; }
.b-title { color: #ffffff; font-size: 13px; font-weight: 500; lines: 1; text-overflow: ellipsis; margin-bottom: 2px; }
.b-sub { color: #8e8e93; font-size: 10px; lines: 1; text-overflow: ellipsis; }
.b-meta { width: 32px; align-items: flex-end; }
.b-fin { font-size: 10px; font-weight: 600; }
.b-del { width: 22px; height: 22px; background-color: #3a1010; border-radius: 4px; justify-content: center; align-items: center; margin-top: 2px; }
.b-del:active { background-color: #6a1a1a; }
.b-del-t { color: #ff453a; font-size: 11px; }
.load-more { height: 34px; justify-content: center; align-items: center; background-color: #1c1c1e; border-radius: 6px; margin-top: 4px; }
.load-more:active { background-color: #2c2c2e; }
.load-more-t { color: #0a84ff; font-size: 12px; }

.library-wrap { flex: 1; flex-direction: column; }
.lib-toolbar { height: 28px; flex-direction: row; align-items: center; padding-left: 8px; padding-right: 8px; background-color: #111111; }
.lib-total { flex: 1; color: #8e8e93; font-size: 10px; }
.lib-btn { padding-left: 10px; padding-right: 10px; height: 22px; background-color: #1c1c1e; border-radius: 5px; justify-content: center; align-items: center; }
.lib-btn:active { background-color: #2c2c2e; }
.lib-btn-t { color: #0a84ff; font-size: 11px; }
.lib-scroll { flex: 1; padding: 4px; }
.lib-item { flex-direction: row; background-color: #1c1c1e; border-radius: 7px; margin-bottom: 5px; padding: 6px; align-items: center; }
.lib-item-main { flex: 1; }
.lib-title-row { flex-direction: row; align-items: center; margin-bottom: 4px; }
.lib-title { flex: 1; color: #ffffff; font-size: 12px; font-weight: 500; lines: 1; text-overflow: ellipsis; }
.lib-author { color: #8e8e93; font-size: 10px; margin-left: 4px; }
.lib-progress-row { flex-direction: row; align-items: center; }
.lib-progress-bg { flex: 1; height: 4px; background-color: #2c2c2e; border-radius: 2px; margin-right: 6px; overflow: hidden; }
.lib-progress-fill { height: 4px; border-radius: 2px; }
.lib-progress-txt { color: #636366; font-size: 9px; width: 80px; text-align: right; }
.lib-actions { flex-direction: column; margin-left: 6px; }
.lib-action-btn { height: 22px; padding-left: 8px; padding-right: 8px; border-radius: 5px; justify-content: center; align-items: center; margin-bottom: 3px; }
.lib-action-btn:active { opacity: 0.7; }
.lib-dl-btn { background-color: #0a2a5a; }
.lib-del-btn { background-color: #3a1010; }
.lib-action-t { color: #ffffff; font-size: 10px; }

.detail-split { flex: 1; flex-direction: row; height: 252px; }
.ds-left { flex: 1; padding: 6px; }
.ds-right { width: 155px; background-color: #0d0d0f; padding: 8px; align-items: center; border-left-width: 1px; border-left-color: #2c2c2e; }
.ds-title { color: #ffffff; font-size: 12px; font-weight: 600; text-align: center; lines: 2; text-overflow: ellipsis; margin-bottom: 3px; }
.ds-meta { color: #8e8e93; font-size: 10px; text-align: center; margin-bottom: 2px; }
.ds-dl-bar { background-color: #0a200a; border-radius: 4px; padding-left: 6px; padding-right: 6px; padding-top: 3px; padding-bottom: 3px; margin-top: 3px; }
.ds-dl-txt { color: #30d158; font-size: 9px; text-align: center; }
.ds-sp { flex: 1; }
.ds-btn { width: 100%; height: 24px; border-radius: 7px; justify-content: center; align-items: center; margin-top: 4px; }
.ds-btn:active { opacity: 0.7; }
.ds-btn-w { background-color: #ff4d00; }
.ds-btn-g { background-color: #2c2c2e; }
.ds-btn-dl { background-color: #0a3060; }
.ds-btn-t-dark { color: #ffffff; font-size: 11px; font-weight: 600; }
.ds-btn-t { color: #cccccc; font-size: 11px; }
.crow { flex-direction: row; align-items: center; padding: 4px 6px; background-color: #1c1c1e; border-radius: 5px; margin-bottom: 2px; }
.crow:active { background-color: #2c2c2e; }
.c-dot { font-size: 9px; width: 12px; margin-right: 2px; }
.c-idx { color: #636366; font-size: 10px; width: 22px; }
.c-title { color: #cccccc; font-size: 12px; flex: 1; lines: 1; text-overflow: ellipsis; }

.read-page { flex: 1; flex-direction: column; height: 252px; background-color: #0c0c0c; }
.read-topbar { flex-direction: row; align-items: center; height: 28px; background-color: #1c1c1e; padding-left: 2px; padding-right: 2px; }
.read-ch-info { color: #636366; font-size: 10px; width: 30px; text-align: center; }
.read-ch-title { flex: 1; color: #8e8e93; font-size: 10px; text-align: center; lines: 1; text-overflow: ellipsis; }
.read-nav-btn { height: 28px; padding-left: 6px; padding-right: 6px; justify-content: center; align-items: center; }
.read-nav-btn:active { background-color: #2c2c2e; }
.read-nav-t { color: #0a84ff; font-size: 11px; }
.read-scroll { flex: 1; padding: 8px 12px; }
.read-content { color: #e0e0e0; line-height: 24px; }
.read-bottombar { flex-direction: row; align-items: center; height: 26px; background-color: #1c1c1e; padding-left: 3px; padding-right: 3px; }
.read-scroll-top { height: 26px; padding-left: 6px; padding-right: 6px; justify-content: center; align-items: center; }
.read-sp { flex: 1; }
.read-cache-flag { color: #30d158; font-size: 9px; margin-right: 3px; }
.read-progress { color: #636366; font-size: 10px; margin-right: 4px; }

.dl-ticker { position: absolute; bottom: 26px; left: 54px; right: 0; height: 14px; background-color: #020a14; justify-content: center; align-items: center; }
.dl-ticker-t { color: #0a84ff; font-size: 9px; }

.ov { position: absolute; top: 0; left: 0; width: 640px; height: 260px; background-color: #000000; z-index: 999; justify-content: center; align-items: center; }
.pn { width: 530px; background-color: #1c1c1e; border-radius: 14px; padding: 12px; }
.p-title { color: #ffffff; font-size: 14px; font-weight: 600; margin-bottom: 8px; }
.p-label { color: #8e8e93; font-size: 11px; margin-top: 5px; margin-bottom: 2px; }
.p-input-row { background-color: #2c2c2e; border-radius: 8px; padding: 6px 10px; }
.p-input-txt { color: #ffffff; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.p-msg { margin-top: 4px; padding: 4px 8px; background-color: #2c1010; border-radius: 5px; }
.p-msg-t { color: #ff453a; font-size: 11px; }
.p-history-row { flex-direction: row; flex-wrap: wrap; margin-top: 5px; }
.p-hist-tag { background-color: #2c2c2e; border-radius: 8px; padding-left: 7px; padding-right: 7px; padding-top: 2px; padding-bottom: 2px; margin-right: 4px; margin-bottom: 3px; }
.p-hist-tag:active { background-color: #3c3c3e; }
.p-hist-t { color: #8e8e93; font-size: 10px; }
.p-btns { flex-direction: row; margin-top: 8px; }
.pb { height: 32px; justify-content: center; align-items: center; border-radius: 8px; flex: 1; margin-right: 6px; }
.pb:active { opacity: 0.8; }
.pb-w { background-color: #ff4d00; }
.pb-g { background-color: #2c2c2e; }
.pb-t { color: #ffffff; font-size: 13px; font-weight: 500; }
.pb-dark { color: #ffffff; }
</style>
