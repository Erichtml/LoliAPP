<template>
  <div class="app">
    <!-- ===== 左侧导航栏 ===== -->
    <div class="rail">
      <div class="rb" :style="tbs('search')" @click="goSearch">
        <text class="rl" :style="tfs('search')">搜</text>
      </div>
      <div class="rb" :style="tbs('shelf')" @click="goShelf">
        <text class="rl" :style="tfs('shelf')">架</text>
      </div>
      <div class="rb" :style="tbs('history')" @click="goHistory">
        <text class="rl" :style="tfs('history')">历</text>
      </div>
      <div v-if="tab === 'history'" class="rb rb-danger" @click="clearHistory">
        <text class="rl rl-danger">清</text>
      </div>
      <div class="rail-sp"></div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <!-- ===== 主内容区 ===== -->
    <div class="main">

      <!-- 书籍列表（搜索/书架/历史） -->
      <scroller v-if="tab !== 'detail' && tab !== 'read'" class="scroll">
        <div v-if="items.length === 0" class="empty">
          <text class="empty-txt">{{ tipText }}</text>
        </div>
        <div v-if="items.length > 0">
          <div v-for="(item, idx) in items" :key="'i' + idx"
               class="brow" @click="onItemClick(item)">
            <div class="b-idx-wrap">
              <text class="b-idx">{{ idx + 1 }}</text>
            </div>
            <div class="b-info">
              <text class="b-title">{{ item.book_name || item.title || item.book_id }}</text>
              <text class="b-sub">{{ item.author || '' }}{{ item.chapter_count ? ' · ' + item.chapter_count + '章' : '' }}</text>
              <text class="b-desc" v-if="item.description">{{ item.description.substring(0, 50) }}</text>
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
        </div>
      </scroller>

      <!-- 书籍详情：左右分栏 -->
      <div v-if="tab === 'detail'" class="detail-split">
        <scroller class="ds-left">
          <div v-if="chapters.length === 0" class="empty">
            <text class="empty-txt">{{ isLoading ? '加载目录...' : (tipText || '暂无章节') }}</text>
          </div>
          <div v-for="(ch, ci) in chapters" :key="'c' + ci"
               class="crow" @click="openChapter(ci)">
            <text class="c-idx" :style="ci === currentChIdx ? { color: '#30d158' } : {}">{{ ci + 1 }}</text>
            <text class="c-title" :style="ci === currentChIdx ? { color: '#30d158' } : {}">{{ ch.title }}</text>
          </div>
        </scroller>
        <div class="ds-right">
          <text class="ds-title">{{ currentBook.book_name || currentBook.title }}</text>
          <text class="ds-meta">{{ currentBook.author || '' }}</text>
          <text class="ds-meta">{{ chapters.length }}章</text>
          <text v-if="currentBook.finished !== null && currentBook.finished !== undefined"
                class="ds-meta"
                :style="{ color: currentBook.finished ? '#30d158' : '#ff9f0a' }">
            {{ currentBook.finished ? '已完结' : '连载中' }}
          </text>
          <div class="ds-sp"></div>
          <div v-if="chapters.length > 0" class="ds-btn ds-btn-w" @click="openChapter(0)">
            <text class="ds-btn-t-dark">从头读</text>
          </div>
          <div v-if="savedChIdx >= 0" class="ds-btn ds-btn-g" @click="openChapter(savedChIdx)">
            <text class="ds-btn-t">继续({{ savedChIdx + 1 }})</text>
          </div>
          <div class="ds-btn ds-btn-g" @click="addToShelf">
            <text class="ds-btn-t">加书架</text>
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
          <div class="read-nav-btn" @click="nextChapter">
            <text class="read-nav-t">&gt;</text>
          </div>
          <div class="read-nav-btn" @click="tab = 'detail'">
            <text class="read-nav-t">目录</text>
          </div>
        </div>
        <scroller class="read-scroll">
          <div v-if="isLoading" class="empty">
            <text class="empty-txt">加载中...</text>
          </div>
          <text v-if="!isLoading" class="read-content">{{ chapterContent || tipText }}</text>
        </scroller>
        <div class="read-bottombar">
          <div class="read-nav-btn" @click="prevChapter">
            <text class="read-nav-t">上一章</text>
          </div>
          <div class="read-sp"></div>
          <div class="read-nav-btn" @click="nextChapter">
            <text class="read-nav-t">下一章</text>
          </div>
        </div>
      </div>

    </div>

    <!-- ===== 搜索弹窗（输入书籍ID）===== -->
    <div v-if="showSearchModal" class="ov" @click="eatEvent">
      <div class="pn">
        <text class="p-title">番茄小说</text>
        <text class="p-label">书籍ID 或 网址（含 /page/数字）</text>
        <div class="p-input-row" @click="openKeyboard('searchInput', searchInput)">
          <text class="p-input-txt">{{ searchInput || '点击输入...' }}</text>
        </div>
        <text class="p-label">正文API地址（batch_full，留空则无法读章节）</text>
        <div class="p-input-row" @click="openKeyboard('apiEndpoint', apiEndpoint)">
          <text class="p-input-txt">{{ apiEndpoint || '点击输入...' }}</text>
        </div>
        <div v-if="settingsMsg" class="p-msg">
          <text class="p-msg-t">{{ settingsMsg }}</text>
        </div>
        <div class="p-btns">
          <div class="pb pb-w" @click="confirmSearch">
            <text class="pb-t pb-dark">加载</text>
          </div>
          <div class="pb pb-g" @click="showSearchModal = false">
            <text class="pb-t">关闭</text>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
export default {
  data() {
    return {
      Fanqie: null, Dbase: null,

      tab: 'search',
      items: [],
      isLoading: false,
      tipText: '点击[搜]输入书籍ID',

      currentBook: {},
      chapters: [],
      currentChIdx: -1,
      currentChTitle: '',
      chapterContent: '',
      savedChIdx: -1,

      showSearchModal: false,
      searchInput: '',
      apiEndpoint: '',
      settingsMsg: '',

      updateTimer: null
    };
  },

  computed: {
    statusColor() {
      if (!this.Fanqie) return '#ff453a';
      if (this.isLoading)  return '#ff9f0a';
      return '#30d158';
    }
  },

  mounted() {
    var self = this;
    setTimeout(function() { self.initBridge(); }, 300);
  },

  beforeDestroy() {
    if (this.updateTimer) clearInterval(this.updateTimer);
  },

  methods: {
    // ===== 初始化桥接 =====
    initBridge() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.Fanqie = M.Fanqie || null;
          this.Dbase  = M.Datas  || M.Dbase || null;
          // 驱动 Fanqie Promise 回调派发（与 Fetch.__update 相同机制）
          if (this.Fanqie && typeof this.Fanqie.__update === 'function') {
            var fq = this.Fanqie;
            this.updateTimer = setInterval(function() { fq.__update(); }, 16);
          }
          // 读取保存的 API endpoint
          if (this.Dbase) {
            try {
              var ep = this.Dbase.read('fanqie_api_ep');
              if (ep && typeof ep === 'string') this.apiEndpoint = ep;
            } catch(e) {}
          }
        }
      } catch(e) {}
    },

    // ===== 工具 =====
    normalizeKbData(d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text  === 'string') return d.text;
        if (typeof d.data  === 'string') return d.data;
        if (typeof d.key   === 'string') return d.key;
      }
      return '';
    },
    tbs(t) { return { backgroundColor: this.tab === t ? '#ffffff' : '#2c2c2e' }; },
    tfs(t) { return { color: this.tab === t ? '#000000' : '#636366' }; },
    eatEvent() {},

    // ===== 导航 =====
    goSearch() {
      this.showSearchModal = true;
      this.settingsMsg = '';
    },
    goShelf() {
      this.tab = 'shelf';
      this.loadList('fanqie_shelf', '书架为空');
    },
    goHistory() {
      this.tab = 'history';
      this.loadList('fanqie_history', '暂无历史');
    },
    backToList() {
      this.tab = this.items.length > 0 ? this.tab : 'search';
      if (this.items.length === 0) this.tipText = '点击[搜]输入书籍ID';
    },

    // ===== 键盘输入（与 bilis 完全一致的模式）=====
    openKeyboard(field, current) {
      var self = this;
      $falcon.navTo('tools_keyboard', { data: current || '' });
      var handler = function(e) {
        $falcon.off('tools_keyboard', handler);
        var val = self.normalizeKbData(e && e.data !== undefined ? e.data : e);
        if (field === 'searchInput') {
          self.searchInput = val;
        } else if (field === 'apiEndpoint') {
          self.apiEndpoint = val;
          if (self.Dbase && val) {
            try { self.Dbase.write('fanqie_api_ep', val); } catch(e2) {}
          }
        }
      };
      $falcon.on('tools_keyboard', handler);
    },

    // ===== 确认搜索：提取 book_id 然后加载 =====
    confirmSearch() {
      var input = this.searchInput.trim();
      // 从 URL 提取
      var m = input.match(/\/page\/(\d+)/);
      var book_id = m ? m[1] : input;
      // 去掉 query string
      book_id = book_id.split('?')[0].split('#')[0];
      if (!/^\d+$/.test(book_id)) {
        this.settingsMsg = '请输入纯数字书籍ID或包含 /page/数字 的URL';
        return;
      }
      this.showSearchModal = false;
      this.settingsMsg = '';
      this.loadBook(book_id);
    },

    // ===== 加载书籍（调 C++ Fanqie.getBookInfo）=====
    loadBook(book_id) {
      if (!this.Fanqie) {
        this.tipText = 'Fanqie 模块不可用（请检查 jsapi 编译）';
        return;
      }
      var self = this;
      self.isLoading = true;
      self.tipText = '加载书籍信息...';
      self.tab = 'search';
      self.chapters = [];
      self.currentBook = {};

      self.Fanqie.getBookInfo(book_id).then(function(book) {
        if (!book || !book.book_id) {
          self.tipText = '书籍信息获取失败';
          self.isLoading = false;
          return;
        }
        self.currentBook = book;
        self.tab = 'detail';

        // 读取保存的阅读进度
        self.savedChIdx = -1;
        if (self.Dbase) {
          try {
            var prog = self.Dbase.read('fq_prog_' + book_id);
            if (prog && typeof prog.chIdx === 'number') self.savedChIdx = prog.chIdx;
          } catch(e) {}
        }

        // 加载章节目录
        self.Fanqie.getChapterList(book_id).then(function(list) {
          self.isLoading = false;
          if (Array.isArray(list) && list.length > 0) {
            self.chapters = list;
          } else {
            self.tipText = '章节目录获取失败（可能被风控，稍后重试）';
          }
        }).catch(function(e) {
          self.isLoading = false;
          self.tipText = '目录加载失败: ' + String(e);
        });

      }).catch(function(e) {
        self.isLoading = false;
        self.tipText = '书籍信息加载失败: ' + String(e);
      });
    },

    // ===== 阅读章节（调 C++ Fanqie.getChapterContent）=====
    openChapter(idx) {
      if (idx < 0 || idx >= this.chapters.length) return;
      if (!this.Fanqie) return;
      var self = this;
      var ch = self.chapters[idx];
      self.currentChIdx = idx;
      self.currentChTitle = ch.title;
      self.chapterContent = '';
      self.tab = 'read';
      self.isLoading = true;
      self.tipText = '';

      self.Fanqie.getChapterContent(ch.id, self.apiEndpoint || '').then(function(content) {
        self.isLoading = false;
        if (typeof content === 'string' && content.indexOf('ERR:') === 0) {
          self.tipText = content.substring(4);
        } else {
          self.chapterContent = content || '';
          if (!self.chapterContent) self.tipText = '章节内容为空';
          // 保存进度
          if (self.Dbase && self.currentBook.book_id) {
            try { self.Dbase.write('fq_prog_' + self.currentBook.book_id, { chIdx: idx }); } catch(e) {}
          }
          self.saveHistory();
        }
      }).catch(function(e) {
        self.isLoading = false;
        self.tipText = '加载失败: ' + String(e);
      });
    },

    prevChapter() { if (this.currentChIdx > 0) this.openChapter(this.currentChIdx - 1); },
    nextChapter() { if (this.currentChIdx < this.chapters.length - 1) this.openChapter(this.currentChIdx + 1); },

    // ===== 书架/历史 =====
    loadList(key, emptyMsg) {
      this.items = [];
      this.tipText = emptyMsg;
      if (!this.Dbase) return;
      try {
        var list = this.Dbase.read(key) || [];
        if (list.length > 0) { this.items = list; this.tipText = ''; }
      } catch(e) {}
    },
    addToShelf() {
      if (!this.Dbase || !this.currentBook.book_id) return;
      try {
        var shelf = this.Dbase.read('fanqie_shelf') || [];
        var bid = this.currentBook.book_id;
        shelf = shelf.filter(function(b) { return b.book_id !== bid; });
        shelf.unshift(this.currentBook);
        if (shelf.length > 50) shelf = shelf.slice(0, 50);
        this.Dbase.write('fanqie_shelf', shelf);
        this.tipText = '已加入书架';
      } catch(e) {}
    },
    saveHistory() {
      if (!this.Dbase || !this.currentBook.book_id) return;
      try {
        var list = this.Dbase.read('fanqie_history') || [];
        var bid = this.currentBook.book_id;
        list = list.filter(function(b) { return b.book_id !== bid; });
        list.unshift({
          book_id:       bid,
          book_name:     this.currentBook.book_name || bid,
          author:        this.currentBook.author || '',
          description:   this.currentBook.description || '',
          chapter_count: this.chapters.length,
          finished:      this.currentBook.finished,
          last_ch:       this.currentChIdx
        });
        if (list.length > 100) list = list.slice(0, 100);
        this.Dbase.write('fanqie_history', list);
      } catch(e) {}
    },
    clearHistory() {
      if (!this.Dbase) return;
      try { this.Dbase.write('fanqie_history', []); this.items = []; this.tipText = '历史已清空'; } catch(e) {}
    },
    deleteHistory(book_id) {
      if (!this.Dbase || !book_id) return;
      try {
        var list = this.Dbase.read('fanqie_history') || [];
        list = list.filter(function(b) { return b.book_id !== book_id; });
        this.Dbase.write('fanqie_history', list);
        this.items = this.items.filter(function(b) { return b.book_id !== book_id; });
      } catch(e) {}
    },
    onItemClick(item) {
      this.loadBook(item.book_id);
    }
  }
};
</script>

<style scoped>
.app { width: 640px; height: 260px; background-color: #000000; flex-direction: row; padding: 4px; }

.rail { width: 50px; background-color: #1c1c1e; border-radius: 10px; margin-right: 5px; padding: 6px 3px; align-items: center; }
.rb { width: 44px; height: 32px; border-radius: 8px; justify-content: center; align-items: center; margin-bottom: 3px; }
.rb-danger { background-color: #2c1010; }
.rl { font-size: 12px; font-weight: 500; color: #636366; }
.rl-danger { color: #ff453a; font-size: 12px; }
.rail-sp { flex: 1; }
.dot { width: 6px; height: 6px; border-radius: 3px; margin-top: 4px; }

.main { flex: 1; background-color: #000000; border-radius: 12px; overflow: hidden; }
.scroll { flex: 1; padding: 4px; }
.empty { justify-content: center; align-items: center; height: 240px; padding-left: 10px; padding-right: 10px; }
.empty-txt { color: #636366; font-size: 13px; text-align: center; }

.brow { flex-direction: row; align-items: center; padding: 8px; background-color: #1c1c1e; border-radius: 6px; margin-bottom: 4px; }
.b-idx-wrap { width: 24px; align-items: center; }
.b-idx { color: #636366; font-size: 11px; }
.b-info { flex: 1; margin-left: 6px; }
.b-title { color: #ffffff; font-size: 13px; font-weight: 500; lines: 1; text-overflow: ellipsis; margin-bottom: 2px; }
.b-sub { color: #8e8e93; font-size: 11px; lines: 1; text-overflow: ellipsis; margin-bottom: 2px; }
.b-desc { color: #636366; font-size: 10px; lines: 1; text-overflow: ellipsis; }
.b-meta { width: 36px; align-items: flex-end; }
.b-fin { font-size: 11px; font-weight: 600; margin-bottom: 4px; }
.b-del { width: 24px; height: 24px; background-color: #3a1010; border-radius: 4px; justify-content: center; align-items: center; }
.b-del-t { color: #ff453a; font-size: 11px; }

.detail-split { flex: 1; flex-direction: row; height: 252px; }
.ds-left { flex: 1; padding: 6px; }
.ds-right { width: 170px; background-color: #121214; padding: 12px 10px; align-items: center; border-left-width: 1px; border-left-color: #2c2c2e; }
.ds-title { color: #ffffff; font-size: 13px; font-weight: 600; text-align: center; lines: 2; text-overflow: ellipsis; margin-bottom: 4px; }
.ds-meta { color: #8e8e93; font-size: 10px; text-align: center; margin-bottom: 2px; lines: 2; text-overflow: ellipsis; }
.ds-sp { flex: 1; }
.ds-btn { width: 100%; height: 28px; border-radius: 7px; justify-content: center; align-items: center; margin-top: 5px; }
.ds-btn-w { background-color: #ffffff; }
.ds-btn-g { background-color: #2c2c2e; }
.ds-btn-t-dark { color: #000000; font-size: 11px; font-weight: 500; }
.ds-btn-t { color: #ffffff; font-size: 11px; }

.crow { flex-direction: row; align-items: center; padding: 5px 8px; background-color: #1c1c1e; border-radius: 5px; margin-bottom: 2px; }
.c-idx { color: #636366; font-size: 10px; width: 22px; }
.c-title { color: #cccccc; font-size: 12px; flex: 1; lines: 1; text-overflow: ellipsis; }

.read-page { flex: 1; flex-direction: column; height: 252px; background-color: #0c0c0c; }
.read-topbar { flex-direction: row; align-items: center; height: 32px; background-color: #1c1c1e; padding-left: 2px; padding-right: 2px; }
.read-ch-info { color: #636366; font-size: 10px; width: 36px; text-align: center; }
.read-ch-title { flex: 1; color: #8e8e93; font-size: 11px; text-align: center; lines: 1; text-overflow: ellipsis; }
.read-nav-btn { height: 30px; padding-left: 8px; padding-right: 8px; justify-content: center; align-items: center; }
.read-nav-t { color: #0a84ff; font-size: 11px; }
.read-scroll { flex: 1; padding: 10px 14px; }
.read-content { color: #e0e0e0; font-size: 14px; line-height: 22px; }
.read-bottombar { flex-direction: row; align-items: center; height: 30px; background-color: #1c1c1e; padding-left: 4px; padding-right: 4px; }
.read-sp { flex: 1; }

.ov { position: absolute; top: 0; left: 0; width: 640px; height: 260px; background-color: rgba(0, 0, 0, 0.88); z-index: 999; justify-content: center; align-items: center; }
.pn { width: 520px; background-color: #1c1c1e; border-radius: 14px; padding: 14px; }
.p-title { color: #ffffff; font-size: 15px; font-weight: 600; margin-bottom: 10px; }
.p-label { color: #8e8e93; font-size: 11px; margin-top: 8px; margin-bottom: 4px; }
.p-input-row { background-color: #2c2c2e; border-radius: 8px; padding: 8px 10px; margin-bottom: 2px; }
.p-input-txt { color: #ffffff; font-size: 12px; lines: 1; text-overflow: ellipsis; }
.p-msg { margin-top: 6px; padding: 6px; background-color: #2c1010; border-radius: 6px; }
.p-msg-t { color: #ff453a; font-size: 11px; }
.p-btns { flex-direction: row; margin-top: 12px; }
.pb { height: 34px; justify-content: center; align-items: center; border-radius: 8px; flex: 1; margin-right: 6px; }
.pb-w { background-color: #ffffff; }
.pb-g { background-color: #2c2c2e; }
.pb-t { color: #ffffff; font-size: 13px; font-weight: 500; }
.pb-dark { color: #000000; }
</style>
