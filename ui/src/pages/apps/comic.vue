<template>
  <div class="app">
    <!-- ===== 左侧导航栏 ===== -->
    <div class="rail">
      <div class="rb" :style="tbs('search')" @click="goSearch" @tap="goSearch">
        <text class="rl" :style="tfs('search')">搜</text>
      </div>
      <div class="rb" :style="tbs('history')" @click="goHistory" @tap="goHistory">
        <text class="rl" :style="tfs('history')">历</text>
      </div>
      <div class="rail-sp"></div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <!-- ===== 主内容区 ===== -->
    <div class="main">
      <scroller class="scroll">
        <div v-if="comics.length === 0" class="empty">
          <text class="empty-txt">{{ tipText }}</text>
        </div>
        <div v-for="(row, ri) in comicRows" :key="ri" class="vrow">
          <div
            v-for="(c, ci) in row"
            :key="ci"
            class="vc"
            @click="onComicClick(c)"
            @tap="onComicClick(c)"
          >
            <image class="vi" :src="coverUrl(c)" mode="aspectFill"></image>
            <div class="vb">
              <text class="vt">{{ c.title }}</text>
              <text class="va">{{ c.author || '' }}</text>
            </div>
          </div>
          <div v-if="row.length <= 3" class="vc vph"></div>
          <div v-if="row.length <= 2" class="vc vph"></div>
          <div v-if="row.length <= 1" class="vc vph"></div>
        </div>
      </scroller>
    </div>

    <!-- ===== 漫画详情弹窗 ===== -->
    <div v-if="showAlbum && !showReader" class="ov" @click="eatEvent" @tap="eatEvent">
      <div class="pn">
        <text class="p-title">{{ album.title || '加载中...' }}</text>
        <text class="p-meta">{{ albumMeta }}</text>
        <scroller v-if="!albumLoading && album.chapters && album.chapters.length" class="ch-scroll">
          <div
            v-for="(ch, ci) in album.chapters"
            :key="ci"
            class="ch-item"
            @click="readChapter(ch, ci)"
            @tap="readChapter(ch, ci)"
          >
            <text class="ch-num">{{ ci + 1 }}</text>
            <text class="ch-txt">{{ ch.title || ('第' + (ci + 1) + '话') }}</text>
            <text class="ch-arr">›</text>
          </div>
        </scroller>
        <div v-else-if="albumLoading" class="ch-loading">
          <text class="empty-txt">加载中...</text>
        </div>
        <div v-else class="ch-loading">
          <text class="empty-txt">暂无章节</text>
        </div>
        <div class="p-btns">
          <div
            v-if="album.chapters && album.chapters.length"
            class="pb pb-w"
            @click="readFirst"
            @tap="readFirst"
          >
            <text class="pb-t pb-dark">开始阅读</text>
          </div>
          <div class="pb pb-g" @click="closeAlbum" @tap="closeAlbum">
            <text class="pb-t">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== 阅读器 ===== -->
    <div v-if="showReader" class="rv" @click="eatEvent" @tap="eatEvent">
      <div class="r-bar">
        <div class="r-btn" @click="closeReader" @tap="closeReader">
          <text class="r-btn-t">✕</text>
        </div>
        <text class="r-info">{{ rPage + 1 }} / {{ rTotal || '?' }}</text>
        <div class="r-bar-sp"></div>
        <text class="r-chap">{{ rTitle }}</text>
        <div v-if="rChapterIdx > 0" class="r-btn" @click="prevChapter" @tap="prevChapter">
          <text class="r-btn-t">上话</text>
        </div>
        <div v-if="rChapterIdx < rChapters.length - 1" class="r-btn" @click="nextChapter" @tap="nextChapter">
          <text class="r-btn-t">下话</text>
        </div>
      </div>
      <div class="r-body">
        <div class="r-nav" @click="prevPage" @tap="prevPage">
          <text class="r-nav-t" :style="{ color: rPage > 0 ? '#ffffff' : '#333333' }">‹</text>
        </div>
        <div class="r-center">
          <image
            v-if="currentImgUrl"
            class="r-img"
            :src="currentImgUrl"
            mode="aspectFit"
          ></image>
          <text v-else class="empty-txt">...</text>
        </div>
        <div class="r-nav" @click="nextPage" @tap="nextPage">
          <text class="r-nav-t" :style="{ color: canGoNext ? '#ffffff' : '#333333' }">›</text>
        </div>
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
      baseUrl: 'https://api.loliyc.com',
      keyword: '',
      comics: [],
      tab: 'search',
      tipText: '搜索漫画...',
      isLoading: false,

      showAlbum: false,
      album: {},
      albumLoading: false,

      showReader: false,
      rPhotoId: '',
      rPage: 0,
      rTotal: 0,
      rTitle: '',
      rChapterIdx: 0,
      rChapters: [],
      rAlbumId: '',
      rAlbumTitle: ''
    };
  },

  computed: {
    statusColor: function () {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    },
    comicRows: function () {
      var rows = [];
      for (var i = 0; i < this.comics.length; i += 4) {
        var row = [this.comics[i]];
        if (i + 1 < this.comics.length) row.push(this.comics[i + 1]);
        if (i + 2 < this.comics.length) row.push(this.comics[i + 2]);
        if (i + 3 < this.comics.length) row.push(this.comics[i + 3]);
        rows.push(row);
      }
      return rows;
    },
    albumMeta: function () {
      var parts = [];
      if (this.album.author) parts.push(this.album.author);
      var n = (this.album.chapters || []).length;
      if (n) parts.push(n + '话');
      return parts.join(' · ') || '';
    },
    currentImgUrl: function () {
      if (!this.rPhotoId) return '';
      return this.baseUrl + '/jm/image/' + this.rPhotoId + '/' + this.rPage;
    },
    canGoNext: function () {
      return this.rPage < this.rTotal - 1 || this.rChapterIdx < this.rChapters.length - 1;
    }
  },

  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
    }, 600);
  },

  methods: {
    /* ===== 样式工具 ===== */
    tbs: function (t) {
      return { backgroundColor: this.tab === t ? '#ffffff' : '#2c2c2e' };
    },
    tfs: function (t) {
      return { color: this.tab === t ? '#000000' : '#636366' };
    },
    eatEvent: function () {},

    /* ===== 封面 URL ===== */
    coverUrl: function (c) {
      if (c.cover_proxy) return this.baseUrl + c.cover_proxy;
      if (c.cover) return c.cover;
      return '';
    },

    /* ===== 导航 ===== */
    goSearch: function () {
      this.tab = 'search';
      this.openKeyboardForSearch();
    },
    goHistory: function () {
      this.tab = 'history';
      this.loadHistory();
    },

    /* ===== 桥接初始化 ===== */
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

    /* ===== 搜索 ===== */
    openKeyboardForSearch: function () {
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

    doSearch: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.comics = [];
      self.tipText = '搜索中...';

      var url = self.baseUrl + '/jm/search?keyword=' + encodeURIComponent(self.keyword) + '&page=1';
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 30 });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.comics = data.data.results || [];
            if (!self.comics.length) self.tipText = '未找到相关漫画';
          } else {
            self.tipText = data.error || '搜索失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    /* ===== 漫画详情 ===== */
    onComicClick: function (c) {
      if (this.showAlbum || this.showReader) return;
      this.album = { title: c.title, author: c.author || '', chapters: [] };
      this.showAlbum = true;
      this.albumLoading = true;
      this.fetchAlbum(c.album_id);
    },

    fetchAlbum: function (albumId) {
      if (!this.Fetch) return;
      var self = this;
      var p = self.Fetch.fetch(self.baseUrl + '/jm/album/' + albumId, {
        method: 'GET', timeout: 30
      });
      p.then(function (res) {
        self.albumLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.album = data.data;
          } else {
            self.album.title = data.error || '加载失败';
          }
        } else {
          self.album.title = 'HTTP ' + res.status;
        }
      }).catch(function (err) {
        self.albumLoading = false;
        self.album.title = err.message || '加载失败';
      });
    },

    closeAlbum: function () {
      this.showAlbum = false;
      this.album = {};
    },

    /* ===== 阅读器 ===== */
    readFirst: function () {
      if (this.album.chapters && this.album.chapters.length) {
        this.readChapter(this.album.chapters[0], 0);
      }
    },

    readChapter: function (ch, idx) {
      this.rPhotoId = ch.photo_id;
      this.rTitle = ch.title || ('第' + (idx + 1) + '话');
      this.rChapterIdx = idx;
      this.rChapters = this.album.chapters || [];
      this.rAlbumId = this.album.album_id || '';
      this.rAlbumTitle = this.album.title || '';
      this.rPage = 0;
      this.rTotal = 0;
      this.showAlbum = false;
      this.showReader = true;
      this.fetchChapterInfo(ch.photo_id);
    },

    fetchChapterInfo: function (photoId) {
      if (!this.Fetch) return;
      var self = this;
      var p = self.Fetch.fetch(self.baseUrl + '/jm/chapter/' + photoId, {
        method: 'GET', timeout: 30
      });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.rTotal = data.data.page_count || 0;
          }
        }
      }).catch(function () {});
    },

    prevPage: function () {
      if (this.rPage > 0) this.rPage--;
    },

    nextPage: function () {
      if (this.rPage < this.rTotal - 1) {
        this.rPage++;
      } else if (this.rChapterIdx < this.rChapters.length - 1) {
        this.nextChapter();
      }
    },

    prevChapter: function () {
      if (this.rChapterIdx > 0) {
        this.switchChapter(this.rChapters[this.rChapterIdx - 1], this.rChapterIdx - 1);
      }
    },

    nextChapter: function () {
      if (this.rChapterIdx < this.rChapters.length - 1) {
        this.switchChapter(this.rChapters[this.rChapterIdx + 1], this.rChapterIdx + 1);
      }
    },

    switchChapter: function (ch, idx) {
      this.saveHistory();
      this.rPhotoId = ch.photo_id;
      this.rTitle = ch.title || ('第' + (idx + 1) + '话');
      this.rChapterIdx = idx;
      this.rPage = 0;
      this.rTotal = 0;
      this.fetchChapterInfo(ch.photo_id);
    },

    closeReader: function () {
      this.saveHistory();
      this.showReader = false;
      if (this.album && this.album.chapters && this.album.chapters.length) {
        this.showAlbum = true;
      }
    },

    /* ===== 历史记录 ===== */
    saveHistory: function () {
      if (!this.Dbase || !this.rAlbumId) return;
      try {
        var key = 'jm_history';
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var aid = this.rAlbumId;
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].album_id === aid) {
            list.splice(i, 1);
            break;
          }
        }
        list.unshift({
          album_id: aid,
          title: this.rAlbumTitle,
          photo_id: this.rPhotoId,
          chapter_title: this.rTitle,
          chapter_idx: this.rChapterIdx,
          page: this.rPage,
          time: Date.now()
        });
        if (list.length > 100) list = list.slice(0, 100);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    loadHistory: function () {
      if (!this.Dbase) {
        this.tipText = '无阅读记录';
        this.comics = [];
        return;
      }
      try {
        var list = this.Dbase.read('jm_history');
        if (!Array.isArray(list) || list.length === 0) {
          this.tipText = '无阅读记录';
          this.comics = [];
          return;
        }
        this.comics = list.map(function (item) {
          return {
            album_id: item.album_id,
            title: item.title,
            author: item.chapter_title || '',
            cover_proxy: '/jm/image?url=' + encodeURIComponent(
              'https://cdn-msp.jmcomic.me/media/albums/' + item.album_id + '_3x4.jpg'
            )
          };
        });
        this.tipText = '';
      } catch (e) {
        this.tipText = '读取失败';
        this.comics = [];
      }
    }
  }
};
</script>

<style scoped>
.app {
  width: 100%;
  height: 100%;
  background-color: #000000;
  flex-direction: row;
  padding: 4px;
}

/* ===== 导航栏 ===== */
.rail {
  width: 56px;
  background-color: #1c1c1e;
  border-radius: 12px;
  margin-right: 6px;
  padding: 8px 4px;
  align-items: center;
}
.rb {
  width: 48px;
  height: 42px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  margin-bottom: 6px;
}
.rl {
  font-size: 13px;
  font-weight: 500;
}
.rail-sp {
  flex: 1;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-top: 6px;
}

/* ===== 主内容区 ===== */
.main {
  flex: 1;
  background-color: #000000;
  border-radius: 12px;
}
.scroll {
  flex: 1;
  padding: 6px;
}
.empty {
  justify-content: center;
  align-items: center;
  height: 240px;
}
.empty-txt {
  color: #636366;
  font-size: 14px;
}

/* ===== 漫画卡片网格 ===== */
.vrow {
  flex-direction: row;
  margin-bottom: 8px;
}
.vc {
  flex: 1;
  background-color: #1c1c1e;
  border-radius: 5px;
  margin-right: 8px;
  padding: 0;
  overflow: hidden;
}
.vph {
  background-color: transparent;
}
.vi {
  width: 100%;
  height: 150px;
  border-top-left-radius: 5px;
  border-top-right-radius: 5px;
  background-color: #2c2c2e;
}
.vb {
  flex: 1;
  padding: 6px 8px 8px 8px;
}
.vt {
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.va {
  color: #8e8e93;
  font-size: 11px;
}

/* ===== 弹窗遮罩 ===== */
.ov {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.88);
  z-index: 999;
  justify-content: center;
  align-items: center;
}

/* ===== 详情面板 ===== */
.pn {
  width: 520px;
  background-color: #1c1c1e;
  border-radius: 14px;
  padding: 16px;
}
.p-title {
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 6px;
  lines: 2;
  text-overflow: ellipsis;
}
.p-meta {
  color: #8e8e93;
  font-size: 12px;
  margin-bottom: 10px;
}

/* ===== 章节列表 ===== */
.ch-scroll {
  height: 110px;
  margin-bottom: 10px;
}
.ch-loading {
  height: 110px;
  justify-content: center;
  align-items: center;
  background-color: #2c2c2e;
  border-radius: 8px;
  margin-bottom: 10px;
}
.ch-item {
  flex-direction: row;
  align-items: center;
  height: 32px;
  padding: 0 10px;
  background-color: #2c2c2e;
  border-radius: 6px;
  margin-bottom: 4px;
}
.ch-num {
  color: #636366;
  font-size: 11px;
  width: 28px;
}
.ch-txt {
  flex: 1;
  color: #ffffff;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}
.ch-arr {
  color: #636366;
  font-size: 14px;
}

/* ===== 按钮 ===== */
.p-btns {
  flex-direction: row;
}
.pb {
  height: 36px;
  justify-content: center;
  align-items: center;
  border-radius: 8px;
  flex: 1;
  margin-right: 6px;
}
.pb-w {
  background-color: #ffffff;
}
.pb-g {
  background-color: #2c2c2e;
}
.pb-t {
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
}
.pb-dark {
  color: #000000;
}

/* ===== 阅读器 ===== */
.rv {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: #000000;
  z-index: 1000;
  flex-direction: column;
}
.r-bar {
  height: 30px;
  background-color: #1c1c1e;
  flex-direction: row;
  align-items: center;
  padding: 0 6px;
}
.r-btn {
  height: 24px;
  padding: 0 10px;
  justify-content: center;
  align-items: center;
  background-color: #2c2c2e;
  border-radius: 6px;
  margin-right: 6px;
}
.r-btn-t {
  color: #ffffff;
  font-size: 11px;
}
.r-info {
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  margin-right: 10px;
}
.r-bar-sp {
  flex: 1;
}
.r-chap {
  color: #8e8e93;
  font-size: 11px;
  margin-right: 8px;
  lines: 1;
  text-overflow: ellipsis;
}
.r-body {
  flex: 1;
  flex-direction: row;
  background-color: #000000;
}
.r-nav {
  width: 44px;
  justify-content: center;
  align-items: center;
}
.r-nav-t {
  font-size: 30px;
  font-weight: 300;
}
.r-center {
  flex: 1;
  justify-content: center;
  align-items: center;
}
.r-img {
  width: 100%;
  height: 100%;
}
</style>