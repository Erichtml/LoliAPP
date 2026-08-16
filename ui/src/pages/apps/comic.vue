<template>
  <div class="container" :class="compactPortrait ? 'y07-portrait-page comic-y07-portrait' : ''">
    <div class="button-col" :class="y07Classes('button-col')">
      <div class="icon-btn" :class="{ active: tab === 'search' }" @click="goSearch">
        <image class="icon-img" :src="require('../../assets/folder.png?base64')"  :class="y07Classes('icon-img')" />
        <text :class="['icon-label', tab === 'search' ? 'icon-label-active' : '']">搜索</text>
      </div>
      <div class="icon-btn" :class="{ active: tab === 'history' }" @click="goHistory">
        <image class="icon-img" :src="require('../../assets/history.png?base64')"  :class="y07Classes('icon-img')" />
        <text :class="['icon-label', tab === 'history' ? 'icon-label-active' : '']">历史</text>
      </div>
    </div>

    <scroller class="main-scroll" over-scroll="50px" over-fling="50px" show-scrollbar="false" :class="y07Classes('main-scroll')">
      <text class="page-title" :class="y07Classes('page-title')">{{ tab === 'history' ? '阅读历史' : '漫画搜索' }}</text>

      <div v-if="comics.length === 0" class="empty-area" :class="y07Classes('empty-area')">
        <text class="empty-text" :class="y07Classes('empty-text')">{{ tipText }}</text>
      </div>

      <div v-else class="content-grid" :class="y07Classes('content-grid')">
        <div
          v-for="(c, idx) in comics"
          :key="idx"
          class="comic-card"
          :style="{ width: coverWidth, height: coverHeight }"
          @click="onComicClick(c)"
         :class="y07Classes('comic-card')">
          <image class="card-cover" :src="coverUrl(c)" mode="aspectFill" @error="onImageError(c)" :class="y07Classes('card-cover')"></image>
          <div class="card-body" :class="y07Classes('card-body')">
            <text class="card-title" :class="y07Classes('card-title')">{{ c.title }}</text>
            <text class="card-author" :class="y07Classes('card-author')">{{ c.author || '' }}</text>
          </div>
        </div>
      </div>
    </scroller>

    <div v-if="showAlbum && !showReader" class="overlay" @click.stop="eatEvent" :class="y07Classes('overlay')">
      <div class="panel" :class="y07Classes('panel')">
        <text class="panel-title" :class="y07Classes('panel-title')">{{ album.title || '加载中...' }}</text>
        <text class="panel-meta" :class="y07Classes('panel-meta')">{{ albumMeta }}</text>
        <scroller v-if="!albumLoading && album.chapters && album.chapters.length" class="chapter-scroll" :class="y07Classes('chapter-scroll')">
          <div
            v-for="(ch, ci) in album.chapters"
            :key="ci"
            class="chapter-item"
            @click="readChapter(ch, ci)"
           :class="y07Classes('chapter-item')">
            <text class="chapter-num" :class="y07Classes('chapter-num')">{{ ci + 1 }}</text>
            <text class="chapter-name" :class="y07Classes('chapter-name')">{{ ch.title || ('第' + (ci + 1) + '话') }}</text>
            <text class="chapter-arrow" :class="y07Classes('chapter-arrow')">›</text>
          </div>
        </scroller>
        <div v-else-if="albumLoading" class="chapter-empty" :class="y07Classes('chapter-empty')">
          <text class="empty-text" :class="y07Classes('empty-text')">加载中...</text>
        </div>
        <div v-else class="chapter-empty" :class="y07Classes('chapter-empty')">
          <text class="empty-text" :class="y07Classes('empty-text')">暂无章节</text>
        </div>
        <div class="panel-btns" :class="y07Classes('panel-btns')">
          <div
            v-if="album.chapters && album.chapters.length"
            class="panel-btn panel-btn-primary"
            @click="readFirst"
           :class="y07Classes('panel-btn panel-btn-primary')">
            <text class="panel-btn-text panel-btn-dark" :class="y07Classes('panel-btn-text panel-btn-dark')">开始阅读</text>
          </div>
          <div class="panel-btn" @click="closeAlbum" :class="y07Classes('panel-btn')">
            <text class="panel-btn-text" :class="y07Classes('panel-btn-text')">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showReader" class="reader" @click.stop="eatEvent" :class="y07Classes('reader')">
      <div v-show="rShowSidebar" class="reader-sidebar" :class="y07Classes('reader-sidebar')">
        <div class="reader-sidebar-inner" :class="y07Classes('reader-sidebar-inner')">
          <div class="reader-icon-button" @click="closeReader" :class="y07Classes('reader-icon-button')">
            <image class="reader-icon-image" :src="require('../../assets/back.png?base64')"  :class="y07Classes('reader-icon-image')" />
          </div>
          <div class="reader-icon-button" @click="love" :class="y07Classes('reader-icon-button')">
            <image class="reader-icon-image" :src="require('../../assets/love.png?base64')"  :class="y07Classes('reader-icon-image')" />
          </div>
          <div class="reader-icon-button" @click="toggleReaderSettings" :class="y07Classes('reader-icon-button')">
            <image class="reader-icon-image" :src="require('../../assets/menu.png?base64')"  :class="y07Classes('reader-icon-image')" />
          </div>
        </div>
      </div>

      <div class="reader-main" :class="y07Classes('reader-main')">
        <scroller class="reader-scroller" over-scroll="50px" over-fling="50px" show-scrollbar="false" :class="y07Classes('reader-scroller')">
          <div class="reader-content-wrapper" :class="y07Classes('reader-content-wrapper')">
            <div v-if="rLoadingImage" class="reader-loading" :class="y07Classes('reader-loading')">
              <text class="loading" :class="y07Classes('loading')">少女祈祷中...</text>
            </div>
            <div v-else class="reader-image-container" :class="y07Classes('reader-image-container')">
              <div class="reader-meta" :class="y07Classes('reader-meta')">
                <text class="reader-title" :class="y07Classes('reader-title')">{{ rTitle }}</text>
                <text class="reader-count" :class="y07Classes('reader-count')">{{ rImages.length }} 页</text>
              </div>

              <div
                v-if="rChapterIdx > 0"
                class="reader-turning" :class="y07Classes('reader-turning')"
                @click="prevChapter"
              >
                <image class="reader-turning-icon" :src="require('../../assets/back.png?base64')"  :class="y07Classes('reader-turning-icon')" />
                <text class="reader-turning-text" :class="y07Classes('reader-turning-text')">上一话</text>
              </div>

              <div class="reader-image-block" :class="y07Classes('reader-image-block')">
                <richtext :key="rPhotoId + '_' + imgRetryCount">
                  <template v-for="url in readerImageUrls">
                    <image class="reader-img-item" :style="{ width: readerImgWidth }" :src="url"  :class="y07Classes('reader-img-item')" /><br>
                  </template>
                </richtext>
              </div>

              <div
                v-if="rChapterIdx < rChapters.length - 1"
                class="reader-turning" :class="y07Classes('reader-turning')"
                @click="nextChapter"
              >
                <image class="reader-turning-icon" :src="require('../../assets/next.png?base64')"  :class="y07Classes('reader-turning-icon')" />
                <text class="reader-turning-text" :class="y07Classes('reader-turning-text')">下一话</text>
              </div>
            </div>
          </div>
        </scroller>
      </div>

      <div v-if="rShowSettings" class="settings-mask" @click="toggleReaderSettings" :class="y07Classes('settings-mask')">
        <div class="settings-panel" @click.stop="eatEvent" :class="y07Classes('settings-panel')">
          <text class="settings-title" :class="y07Classes('settings-title')">阅读设置</text>
          <div class="settings-card" :class="y07Classes('settings-card')">
            <div class="settings-card-head" :class="y07Classes('settings-card-head')">
              <text class="settings-card-title" :class="y07Classes('settings-card-title')">图片缩放</text>
              <text class="settings-card-value" :class="y07Classes('settings-card-value')">{{ rScale.toFixed(1) }}</text>
            </div>
            <seekbar
              class="settings-card-seekbar"
              :min="5"
              :max="20"
              :step="1"
              :value="rScale * 10"
              active-color="#004a77"
              background-color="#8e918f"
              handle-color="#e3e3e3"
              :track-size="0.03 * vh"
              :handle-size="0.12 * vh"
              @change="onReaderScaleChange"
             :class="y07Classes('settings-card-seekbar')" />
          </div>
          <div class="settings-actions" :class="y07Classes('settings-actions')">
            <div class="settings-action" @click="zoomOut" :class="y07Classes('settings-action')">
              <text class="settings-action-text" :class="y07Classes('settings-action-text')">缩小</text>
            </div>
            <div class="settings-action settings-action-spaced" @click="zoomIn" :class="y07Classes('settings-action settings-action-spaced')">
              <text class="settings-action-text" :class="y07Classes('settings-action-text')">放大</text>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { API_BASE_URL } from '../../res/base';
import { compactPortraitPageMixin } from '../../res/compact_portrait_page.js';

const env = $falcon ? $falcon.env : null;
const w = env ? env.deviceWidth : 1080;
const h = env ? env.deviceHeight : 1920;
const COMIC_STORAGE_KEYS = {
  favorite: 'comic_favorite_v2',
  history: 'comic_history_v2'
};
const COMIC_LEGACY_STORAGE_KEYS = [
  'jm_favorite',
  'jm_history'
];

export default {
  mixins: [compactPortraitPageMixin],
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      shell: null,
      baseUrl: API_BASE_URL,
      keyword: '',
      comics: [],
      tab: 'history',
      tipText: '无阅读记录',
      isLoading: false,
      storageCleaned: false,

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
      rAlbumTitle: '',
      rImages: [],
      rLocalMap: {},
      rConvertingMap: {},

      imgRetryCount: 0,

      rScale: 1.0,
      rShowSettings: false,
      rLoadingImage: false,
      rShowSidebar: true,

      vw: w - 0.39 * h,
      vh: h
    };
  },

  computed: {
    coverWidth: function () {
      if (this.compactPortrait) return 414;
      return this.vw / this.lineCount - 0.07 * this.vh - 1;
    },
    coverHeight: function () {
      if (this.compactPortrait) return 559;
      return this.coverWidth * 1.35;
    },
    lineCount: function () {
      if (this.compactPortrait) return 2;
      var c = Math.floor(this.vw / (0.75 * this.vh));
      return c < 2 ? 2 : (c > 6 ? 6 : c);
    },
    albumMeta: function () {
      var parts = [];
      if (this.album.author) parts.push(this.album.author);
      var n = (this.album.chapters || []).length;
      if (n) parts.push(n + '话');
      return parts.join(' · ') || '';
    },
    readerImageUrls: function () {
      var self = this;
      if (!Array.isArray(this.rImages) || this.rImages.length === 0) return [];
      return this.rImages.map(function (item, idx) {
        if (item && typeof item === 'string') return item;
        return self.getImgUrl(idx);
      });
    },
    readerBaseWidth: function () {
      if (this.compactPortrait) return 852;
      var sidebarWidth = this.rShowSidebar ? 0.39 * h : 0.12 * h;
      var available = w - sidebarWidth;
      return Math.min(available, 1.05 * h);
    },
    readerImgWidth: function () {
      return this.readerBaseWidth * this.rScale;
    }
  },

  mounted: function () {
    var self = this;
    this._pageAlive = true;
    this._bridgeInitTimer = setTimeout(function () {
      self._bridgeInitTimer = null;
      if (!self._pageAlive) return;
      self.initBridge();
    }, 600);
  },
  beforeDestroy: function () {
    this._pageAlive = false;
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    this._bridgeInitTimer = null;
  },
  methods: {
    eatEvent: function () {},

    love: function () {
      if (!this.Dbase || !this.rAlbumId) return;
      try {
        var key = COMIC_STORAGE_KEYS.favorite;
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var aid = this.rAlbumId;
        var found = false;
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].album_id === aid) {
            found = true;
            break;
          }
        }
        if (!found) {
          var cover = this.coverUrl(this.album && this.album.album_id ? this.album : { album_id: aid });
          list.unshift({
            album_id: aid,
            title: this.rAlbumTitle,
            cover_proxy: cover
          });
          this.Dbase.write(key, list);
          $falcon.trigger('toast', { text: '已加入收藏' });
        } else {
          $falcon.trigger('toast', { text: '已在收藏中' });
        }
      } catch (e) {}
    },

    getImgUrl: function (pageIdx) {
      if (!this.rPhotoId) return '';
      var k = this.rPhotoId + '_' + pageIdx;
      if (this.rLocalMap && this.rLocalMap[k]) return 'file://' + this.rLocalMap[k];
      if (!this.rImages || !this.rImages.length || !this.rImages[pageIdx]) return '';
      return this.imageUrl(this.rImages[pageIdx], pageIdx);
    },

    closeApp: function () {
      if (this.$page && this.$page.finish) {
        this.$page.finish();
      }
    },

    coverUrl: function (c) {
      if (!c) return '';
      if (c.cover_proxy) {
        if (c.cover_proxy.indexOf('http') === 0) return c.cover_proxy;
        return this.baseUrl + c.cover_proxy;
      }
      if (c.cover) {
        if (c.cover.indexOf('http') === 0) return c.cover;
        if (c.cover.indexOf('/') === 0) return this.baseUrl + c.cover;
        return c.cover;
      }
      if (c.album_id) {
        return this.baseUrl + '/jmcomic/cover/' + c.album_id;
      }
      return '';
    },

    imageUrl: function (item, pageIdx) {
      if (!item) return '';
      if (typeof item === 'string') {
        if (item.indexOf('http') === 0) return item;
        if (item.indexOf('/jmcomic/') === 0) return this.baseUrl + item;
        return item;
      }
      if (item.smart_url) {
        if (item.smart_url.indexOf('http') === 0) return item.smart_url;
        return this.baseUrl + item.smart_url;
      }
      var raw = item.url || '';
      var inner = raw;
      var m = raw.match(/\[(https?:\/\/[^\]]+)\]/);
      if (m && m[1]) inner = m[1];
      if (!inner) return '';
      var retryStr = this.imgRetryCount > 0 ? '&retry=' + this.imgRetryCount : '';
      if (typeof pageIdx === 'number' && pageIdx >= 0) {
        retryStr += '&page=' + pageIdx;
      }
      return this.baseUrl + '/jmcomic/image?url=' + encodeURIComponent(inner) + retryStr;
    },

    getRawImageSource: function (item) {
      if (!item || typeof item === 'string') return '';
      var raw = item.url || '';
      var inner = raw;
      var m = raw.match(/\[(https?:\/\/[^\]]+)\]/);
      if (m && m[1]) inner = m[1];
      return inner || '';
    },

    normalizeAlbumData: function (albumId, data, fallback) {
      var source = data && typeof data === 'object' ? data : {};
      var base = fallback && typeof fallback === 'object' ? fallback : {};
      return Object.assign({}, base, source, {
        album_id: source.album_id || base.album_id || albumId || '',
        cover_proxy: source.cover_proxy || base.cover_proxy || '',
        chapters: Array.isArray(source.chapters) ? source.chapters : (Array.isArray(base.chapters) ? base.chapters : [])
      });
    },

    normalizeChapterData: function (data) {
      var source = data && typeof data === 'object' ? data : {};
      return {
        page_count: source.page_count || 0,
        images: Array.isArray(source.images) ? source.images : []
      };
    },

    parseApiResponse: function (res) {
      var body = JSON.parse(this.resText(res));
      if (body.code !== 1) {
        throw new Error(body.error || '接口错误');
      }
      return body.data || {};
    },

    fetchApi: function (path) {
      if (!this.Fetch) return Promise.reject(new Error('Fetch 未初始化'));
      return this.Fetch.fetch(this.baseUrl + path, {
        method: 'GET',
        timeout: 30
      }).then(function (res) {
        if (!res.ok) {
          throw new Error('HTTP ' + res.status);
        }
        return res;
      });
    },

    getFavoriteList: function () {
      if (!this.Dbase) return [];
      try {
        var list = this.Dbase.read(COMIC_STORAGE_KEYS.favorite);
        return Array.isArray(list) ? list : [];
      } catch (e) {
        return [];
      }
    },

    getHistoryList: function () {
      if (!this.Dbase) return [];
      try {
        var list = this.Dbase.read(COMIC_STORAGE_KEYS.history);
        return Array.isArray(list) ? list : [];
      } catch (e) {
        return [];
      }
    },

    isFavorite: function (albumId) {
      var list = this.getFavoriteList();
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].album_id === albumId) return true;
      }
      return false;
    },

    onImageError: function (c) {},

    onReaderImageError: function (pageIdx) {
      if (this.imgRetryCount < 3) {
        var self = this;
        if (self.shell && self.shell.exec && self.rImages && self.rImages[pageIdx] && self.rPhotoId) {
          var key = self.rPhotoId + '_' + pageIdx;
          if (!self.rConvertingMap[key] && !self.rLocalMap[key]) {
            var c1 = {};
            c1[key] = true;
            self.rConvertingMap = Object.assign({}, self.rConvertingMap, c1);
            var raw = self.rImages[pageIdx].url || '';
            var inner = raw;
            var m = raw.match(/\[(https?:\/\/[^\]]+)\]/);
            if (m && m[1]) inner = m[1];
            setTimeout(function () {
              try {
                var base = '/tmp/comic_' + self.rPhotoId + '_' + pageIdx;
                var webp = base + '.webp';
                var jpg = base + '.jpg';
                self.shell.exec('rm -f "' + webp + '" "' + jpg + '" 2>/dev/null');
                self.shell.exec('curl -L --connect-timeout 10 --max-time 30 -o "' + webp + '" "' + inner + '"');
                self.shell.exec('ffmpeg -y -i "' + webp + '" -frames:v 1 -q:v 2 "' + jpg + '"');
                var check = self.shell.exec('ls -l "' + jpg + '" 2>/dev/null');
                if (check && typeof check === 'string' && check.indexOf(jpg) !== -1) {
                  var c2 = {};
                  c2[key] = jpg;
                  self.rLocalMap = Object.assign({}, self.rLocalMap, c2);
                }
              } catch (e) {}
              var c3 = {};
              c3[key] = false;
              self.rConvertingMap = Object.assign({}, self.rConvertingMap, c3);
              self.imgRetryCount++;
            }, 10);
            return;
          }
        }
        setTimeout(function () {
          self.imgRetryCount++;
        }, 1000);
      }
    },

    toggleReaderSettings: function () {
      this.rShowSettings = !this.rShowSettings;
    },

    onReaderScaleChange: function (e) {
      this.rScale = e.detail.value / 10;
    },

    zoomIn: function () {
      var s = this.rScale + 0.1;
      this.rScale = s > 2.0 ? 2.0 : Math.round(s * 10) / 10;
    },

    zoomOut: function () {
      var s = this.rScale - 0.1;
      this.rScale = s < 0.5 ? 0.5 : Math.round(s * 10) / 10;
    },

    goSearch: function () {
      this.tab = 'search';
      this.openKeyboardForSearch();
    },
    goHistory: function () {
      this.tab = 'history';
      this.loadHistory();
    },

    cleanupLegacyComicStorage: function () {
      if (!this.Dbase || this.storageCleaned) return;
      this.storageCleaned = true;
      try {
        if (typeof this.Dbase.remove !== 'function') return;
        for (var i = 0; i < COMIC_LEGACY_STORAGE_KEYS.length; i++) {
          this.Dbase.remove(COMIC_LEGACY_STORAGE_KEYS[i]);
        }
      } catch (e) {}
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
          this.shell = M.Shell || (M.default && M.default.Shell) || null;
          this.cleanupLegacyComicStorage();
          if (this.tab === 'history') {
            this.loadHistory();
          }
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
      var rawKeyword = self.keyword.trim ? self.keyword.trim() : self.keyword;
      var searchKeyword = rawKeyword + ' +非h';
      self.isLoading = true;
      self.comics = [];
      self.tipText = '搜索中...';

      self.fetchApi('/jmcomic/search?keyword=' + encodeURIComponent(searchKeyword) + '&page=1').then(function (res) {
        var data = self.parseApiResponse(res);
        self.comics = Array.isArray(data.results) ? data.results : [];
        if (!self.comics.length) {
          self.tipText = '未找到相关漫画，请尝试更换关键词';
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = '网络请求失败: ' + (err.message || String(err));
        self.isLoading = false;
      });
    },

    onComicClick: function (c) {
      if (this.showAlbum || this.showReader) return;
      this.album = this.normalizeAlbumData(c.album_id, {
        title: c.title,
        author: c.author || '',
        cover_proxy: c.cover_proxy || '',
        chapters: []
      });
      this.showAlbum = true;
      this.albumLoading = true;
      this.fetchAlbum(c.album_id);
    },

    fetchAlbum: function (albumId) {
      if (!this.Fetch) return;
      var self = this;
      self.fetchApi('/jmcomic/album/' + albumId).then(function (res) {
        self.albumLoading = false;
        var data = self.parseApiResponse(res);
        self.album = self.normalizeAlbumData(albumId, data, self.album);
      }).catch(function (err) {
        self.albumLoading = false;
        self.album.title = err.message || '加载失败';
      });
    },

    closeAlbum: function () {
      this.showAlbum = false;
      this.album = {};
    },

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
      this.rImages = [];
      this.rLocalMap = {};
      this.rConvertingMap = {};
      this.imgRetryCount = 0;
      this.rLoadingImage = true;
      this.rShowSettings = false;
      this.showAlbum = false;
      this.showReader = true;
      this.fetchChapterInfo(ch.photo_id);
    },

    fetchChapterInfo: function (photoId) {
      if (!this.Fetch) return;
      var self = this;
      self.rLoadingImage = true;
      self.fetchApi('/jmcomic/chapter/' + photoId).then(function (res) {
        var data = self.normalizeChapterData(self.parseApiResponse(res));
        self.rTotal = data.page_count || 0;
        self.rImages = data.images;
        if (!self.rTotal && self.rImages.length) self.rTotal = self.rImages.length;
        setTimeout(function () {
          self.rLoadingImage = false;
        }, 500);
      }).catch(function () {
        self.rLoadingImage = false;
      });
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
      this.rImages = [];
      this.rLocalMap = {};
      this.rConvertingMap = {};
      this.imgRetryCount = 0;
      this.rLoadingImage = true;
      this.fetchChapterInfo(ch.photo_id);
    },

    closeReader: function () {
      this.saveHistory();
      this.showReader = false;
      this.rShowSettings = false;
      this.imgRetryCount = 0;
      if (this.album && this.album.chapters && this.album.chapters.length) {
        this.showAlbum = true;
      }
    },

    saveHistory: function () {
      if (!this.Dbase || !this.rAlbumId) return;
      try {
        var key = COMIC_STORAGE_KEYS.history;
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
          cover_proxy: this.album && this.album.cover_proxy ? this.album.cover_proxy : '',
          cover: this.coverUrl(this.album && this.album.album_id ? this.album : { album_id: aid }),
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
        var list = this.getHistoryList();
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
            cover_proxy: item.cover_proxy || item.cover || ''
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

<style lang="less" scoped>
@import "../../styles/y07-portrait.css";

.comic-y07-portrait { width:936px; height:1994px; flex-direction:column; }
.y07-button-col { position:absolute; left:0; right:0; bottom:0; width:936px; height:249px; padding:10px 42px 83px; flex-direction:row; justify-content:space-around; }
.y07-icon-btn { width:280px; height:146px; border-radius:28px; }
.y07-icon-img { width:76px; height:76px; }
.y07-icon-label { font-size:29px; }
.y07-main-scroll { width:936px; height:1994px; padding:83px 42px 249px; }
.y07-page-title { font-size:48px; line-height:62px; }
.y07-album-row { width:852px; flex-direction:row; flex-wrap:wrap; }
.y07-album-card { width:414px; margin-right:24px; margin-bottom:24px; border-radius:28px; }
.y07-album-title { font-size:32px; line-height:44px; }
.y07-reader { width:936px; height:1994px; }
.y07-reader-main { width:936px; height:1994px; padding:83px 42px; }
.y07-reader-image { width:852px; }
@primary: #004a77;
@on-primary: #c2e7ff;
@neutral: #1a1b1f;
@on-neutral: #e3e3e3;
@secondary: #7a0f1c;
@on-secondary: #ffd6db;
@link: #0842a0;
@surface: #080a0c;
@outline: #8e918f;

.container {
  width: 100vw;
  height: 100vh;
  background-color: @surface;
  flex-direction: row;
}

.button-col {
  width: 31vh;
  align-items: center;
  padding-top: 8vh;
}

.icon-btn {
  width: 22vh;
  height: 22vh;
  border-radius: 6vh;
  justify-content: center;
  align-items: center;
  margin-bottom: 5vh;
  background-color: #1a1b1f;
}

.active {
  background-color: #ffffff;
}

.icon-img {
  width: 10vh;
  height: 10vh;
}

.icon-label {
  font-size: 4.2vh;
  color: #8e918f;
  margin-top: 2vh;
}

.icon-label-active {
  color: #000000;
  font-weight: 500;
}

.main-scroll {
  flex: 1;
}

.page-title {
  margin-top: 10vh;
  margin-bottom: 8vh;
  color: @outline;
  font-size: 12vh;
  line-height: 15vh;
}

.loading {
  font-size: 12vh;
  text-align: center;
  color: @outline;
}

.empty-area {
  justify-content: center;
  align-items: center;
  height: 60vh;
}

.empty-text {
  color: #636366;
  font-size: 14px;
}

.content-grid {
  flex-direction: row;
  flex-wrap: wrap;
}

.comic-card {
  margin: 0 3vh 3vh 0;
  background-color: #1a1b1f;
  border-radius: 4vh;
  overflow: hidden;
}

.comic-card:active {
  opacity: 0.7;
}

.card-cover {
  width: 100%;
  flex: 1;
  background-color: #2c2c2e;
}

.card-body {
  padding: 3vh 3vh 4vh 3vh;
}

.card-title {
  color: #e3e3e3;
  font-size: 3.5vh;
  font-weight: 500;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 1.5vh;
}

.card-author {
  color: #8e918f;
  font-size: 3vh;
}

.overlay {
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

.panel {
  width: 85%;
  max-width: 600px;
  background-color: #1a1b1f;
  border-radius: 6vh;
  padding: 8vh;
}

.panel-title {
  color: #e3e3e3;
  font-size: 5vh;
  font-weight: 600;
  margin-bottom: 2vh;
  lines: 2;
  text-overflow: ellipsis;
}

.panel-meta {
  color: #8e918f;
  font-size: 3.5vh;
  margin-bottom: 4vh;
}

.chapter-scroll {
  height: 50vh;
  margin-bottom: 4vh;
}

.chapter-empty {
  height: 50vh;
  justify-content: center;
  align-items: center;
  background-color: #2c2c2e;
  border-radius: 4vh;
  margin-bottom: 4vh;
}

.chapter-item {
  flex-direction: row;
  align-items: center;
  height: 12vh;
  padding: 0 4vh;
  background-color: #2c2c2e;
  border-radius: 3vh;
  margin-bottom: 2vh;
}

.chapter-item:active {
  opacity: 0.6;
}

.chapter-num {
  color: #636366;
  font-size: 3.5vh;
  width: 8vh;
}

.chapter-name {
  flex: 1;
  color: #e3e3e3;
  font-size: 3.5vh;
  lines: 1;
  text-overflow: ellipsis;
}

.chapter-arrow {
  color: #636366;
  font-size: 5vh;
}

.panel-btns {
  flex-direction: row;
}

.panel-btn {
  height: 12vh;
  justify-content: center;
  align-items: center;
  border-radius: 4vh;
  flex: 1;
  margin-right: 3vh;
  background-color: #2c2c2e;
}

.panel-btn:active {
  opacity: 0.6;
}

.panel-btn-primary {
  background-color: #e3e3e3;
}

.panel-btn-text {
  color: #e3e3e3;
  font-size: 4vh;
  font-weight: 500;
}

.panel-btn-dark {
  color: #000000;
}

.reader {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: #000000;
  z-index: 1000;
  flex-direction: row;
}

.reader-sidebar {
  background-color: #0d0f12;
  border-right-width: 1px;
  border-right-color: rgba(255, 255, 255, 0.05);
}

.reader-sidebar-inner {
  height: 100vh;
  padding: 7vh 12vh 7vh 5vh;
  flex-direction: column;
  justify-content: flex-start;
}

.reader-icon-button {
  width: 22vh;
  height: 22vh;
  border-radius: 7vh;
  justify-content: center;
  align-items: center;
  background-color: @neutral;
  margin-bottom: 4vh;
}

.reader-icon-button:active {
  opacity: 0.6;
}

.reader-icon-image {
  width: 60%;
  height: 60%;
}

.reader-main {
  flex: 1;
  background-color: #000000;
}

.reader-scroller {
  flex: 1;
}

.reader-content-wrapper {
  width: 100%;
  align-items: center;
}

.reader-loading {
  height: 100vh;
  justify-content: center;
  align-items: center;
}

.reader-loading-text {
  color: #8e918f;
  font-size: 6vh;
}

.reader-image-container {
  width: 100%;
  align-items: center;
  padding: 6vh 0 8vh 0;
}

.reader-meta {
  width: 100%;
  padding: 0 7vh 5vh 7vh;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
}

.reader-title {
  max-width: 70%;
  color: @on-neutral;
  font-size: 6vh;
  lines: 1;
  text-overflow: ellipsis;
}

.reader-count {
  color: @outline;
  font-size: 4vh;
}

.reader-turning {
  width: 78vh;
  height: 24vh;
  margin-bottom: 5vh;
  border-radius: 8vh;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  background-color: @neutral;
}

.reader-turning:active {
  opacity: 0.6;
}

.reader-turning-icon {
  width: 15vh;
  height: 15vh;
}

.reader-turning-text {
  margin-left: 4vh;
  font-size: 10vh;
  color: @on-neutral;
}

.reader-image-block {
  width: 100%;
  align-items: center;
  margin-bottom: 3vh;
}

.reader-img-item {
  background-color: #000000;
  border-radius: 2vh;
}

.settings-mask {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.6);
  justify-content: center;
  align-items: center;
  z-index: 1100;
}

.settings-panel {
  width: 74vh;
  background-color: @neutral;
  border-radius: 8vh;
  padding: 8vh;
}

.settings-title {
  color: @outline;
  font-size: 8vh;
  margin-bottom: 6vh;
}

.settings-card {
  padding: 8vh;
  border-radius: 8vh;
  background-color: @neutral;
}

.settings-card-head {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 3vh;
}

.settings-card-title {
  font-size: 10vh;
  color: @on-neutral;
}

.settings-card-value {
  margin-right: 3vh;
  font-size: 9vh;
  color: @outline;
}

.settings-card-seekbar {
  flex: 1;
}

.settings-actions {
  flex-direction: row;
  margin-top: 4vh;
}

.settings-action {
  flex: 1;
  height: 16vh;
  justify-content: center;
  align-items: center;
  border-radius: 6vh;
  background-color: rgba(255, 255, 255, 0.06);
}

.settings-action:active {
  opacity: 0.6;
}

.settings-action-spaced {
  margin-left: 3vh;
}

.settings-action-text {
  color: @on-neutral;
  font-size: 5vh;
  font-weight: 500;
}
</style>
