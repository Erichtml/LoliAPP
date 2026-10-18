<template>
  <div class="root-wrap">
  <div class="app">
    <!-- 设备逻辑分辨率 936x280。整页左转 90 度后按竖屏 280x936 排版 -->
    <div class="stage"
         @touchstart="onSwipeStart"
         @touchmove="onSwipeMove"
         @touchend="onSwipeEnd">

      <div v-if="currentItem" class="bg-wrap" @click="onCardTap(currentItem)" @tap="onCardTap(currentItem)">
        <image class="bg-cover" :src="coverOf(currentItem)" resize="contain" mode="aspectFit"></image>
        <div class="bg-shade"></div>
      </div>
      <div v-else class="bg-wrap empty-bg">
        <text class="empty-text">{{ isLoading ? '加载中...' : (message || '暂无内容') }}</text>
      </div>

      <!-- 顶部：抖音式横向导航 -->
      <div class="topbar">
        <div class="brand-row">
          <text class="brand">抖音</text>
          <div class="tabs">
          <div class="tab" :class="{ 'tab-on': tab === 'home' }" @click="switchTab('home')" @tap="switchTab('home')">
            <text class="tab-text">推荐</text>
            <div v-if="tab === 'home'" class="tab-underline"></div>
          </div>
          <div class="tab" :class="{ 'tab-on': tab === 'search' }" @click="switchTab('search')" @tap="switchTab('search')">
            <text class="tab-text">搜索</text>
            <div v-if="tab === 'search'" class="tab-underline"></div>
          </div>
          <div class="tab" :class="{ 'tab-on': tab === 'mine' }" @click="switchTab('mine')" @tap="switchTab('mine')">
            <text class="tab-text">我的</text>
            <div v-if="tab === 'mine'" class="tab-underline"></div>
          </div>
          </div>
        </div>
        <text class="refresh-btn" @click="refreshCurrent" @tap="refreshCurrent">刷新</text>
      </div>

      <!-- 搜索态：浮层输入 -->
      <div v-if="tab === 'search'" class="search-layer">
        <div class="search-box" @click="openSearchKeyboard" @tap="openSearchKeyboard">
          <text class="search-hint" :class="{ 'search-hint-on': !!keyword }">{{ keyword || '搜索你感兴趣的内容' }}</text>
        </div>
        <text class="search-go" @click="runSearch" @tap="runSearch">搜索</text>
      </div>

      <!-- 我的：登录/账号浮层 -->
      <div v-if="tab === 'mine'" class="mine-layer">
        <div v-if="!loggedIn" class="mine-card">
          <image v-if="qrImage" class="qr" :src="qrImage" resize="contain" mode="aspectFit"></image>
          <div class="mine-info">
            <text class="mine-title">扫码登录抖音</text>
            <text class="mine-sub">{{ qrMessage || '用手机抖音扫描二维码' }}</text>
            <text class="mine-btn" @click="startQrLogin" @tap="startQrLogin">{{ qrImage ? '刷新二维码' : '生成二维码' }}</text>
          </div>
        </div>
        <div v-else class="mine-card">
          <div class="avatar-fallback"><text class="avatar-text">{{ (userName || '抖').slice(0, 1) }}</text></div>
          <div class="mine-info">
            <text class="mine-title">{{ userName || '已登录抖音账号' }}</text>
            <text class="mine-sub">会话保存在本机 API，AMR 不存 cookie</text>
            <div class="mine-btns">
              <text class="mine-btn ghost" @click="openCollection" @tap="openCollection">收藏</text>
              <text class="mine-btn ghost" @click="openHistory" @tap="openHistory">历史</text>
              <text class="mine-btn ghost" @click="logout" @tap="logout">退出</text>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧竖排互动按钮 -->
      <div v-if="currentItem && tab === 'home'" class="rail">
        <div class="rail-item" :class="{ 'rail-on': liked }" @click="toggleLike(currentItem)" @tap="toggleLike(currentItem)">
          <text class="rail-icon">{{ liked ? '♥' : '♡' }}</text>
          <text class="rail-num">{{ shortNum(diggOf(currentItem)) }}</text>
        </div>
        <div class="rail-item" @click="openComments(currentItem)" @tap="openComments(currentItem)">
          <text class="rail-icon">💬</text>
          <text class="rail-num">{{ shortNum(commentOf(currentItem)) }}</text>
        </div>
        <div class="rail-item" :class="{ 'rail-on': favorited }" @click="toggleFavorite(currentItem)" @tap="toggleFavorite(currentItem)">
          <text class="rail-icon">{{ favorited ? '★' : '☆' }}</text>
          <text class="rail-num">{{ favorited ? '已收藏' : '收藏' }}</text>
        </div>
        <div class="rail-item" @click="shareVideo(currentItem)" @tap="shareVideo(currentItem)">
          <text class="rail-icon">↗</text>
          <text class="rail-num">分享</text>
        </div>
      </div>

      <!-- 左下：作者 + 文案 -->
      <div v-if="currentItem && tab === 'home'" class="caption">
        <text class="cap-author">@{{ authorOf(currentItem) }}</text>
        <text class="cap-desc">{{ currentItem.desc || '无标题视频' }}</text>
        <div class="cap-foot">
          <text class="cap-index">{{ pageIndex + 1 }} / {{ items.length }}</text>
          <text class="cap-tip">上滑下一条</text>
        </div>
      </div>

      <!-- 底部进度指示 -->
      <div v-if="items.length > 1 && tab === 'home'" class="dots">
        <div v-for="(it, i) in items.slice(0, 20)" :key="it.id" class="dot" :class="{ 'dot-on': i === pageIndex }"></div>
      </div>
    </div>

    <modal v-if="errorText" :floating="true" :focusable="true" :cancelable="true" @dismiss="errorText = ''">
      <div class="error-box">
        <text class="error-title">抖音 API</text>
        <text class="error-text">{{ errorText }}</text>
        <text class="primary-button" @click="errorText = ''" @tap="errorText = ''">确定</text>
      </div>
    </modal>
  </div>

  <!-- 播放器必须放在旋转容器之外：否则竖屏旋转会连带把播放器 UI 一起转 90°。 -->
  <div v-if="embeddedVideo" class="player-shell">
    <div class="player-close" @click="closeVideo" @tap="closeVideo"><text>关闭</text></div>
    <video-player :load-options="embeddedVideo" embedded :render-hole="true" />
  </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import VideoPlayer from '../tools/video.vue';
import { buildDouyinHeaders, readDouyinConfig } from '../../res/douyin-config.js';


export default {
  name: 'douyins',
  components: { VideoPlayer },
  data: function () {
    return {
      Fetch: null, Dbase: null, apiBase: '', apiToken: '', networkReady: false,
      tab: 'home', keyword: '', items: [], isLoading: false, message: '',
      loggedIn: false, userName: '', qrImage: '', qrId: '', qrMessage: '',
      qrTimer: null, qrPolling: false, embeddedVideo: null, errorText: '', pageIndex: 0,
      vpW: 936, vpH: 280, vpReady: false, liked: false, favorited: false, writeBusy: false, swipeStartX: 0, swipeStartY: 0, swipeLastX: 0, swipeLastY: 0, swipeMoved: false, swipeAt: 0
    };
  },
  onShow: function () {
    markDesktopActivity(this, 'apps_douyins');
  },
  onHide: function () { clearDesktopActivity(this, 'apps_douyins'); },
  onUnload: function () { this.stopQrPoll(); clearDesktopActivity(this, 'apps_douyins'); },
  mounted: function () {
    var self = this;
    this.measureViewport();
    // 与 bilis.vue 一样，等待 Falcon 页面桥完成初始化后再读取原生网络模块。
    setTimeout(function () {
      self.initBridgeWithRetry(0).then(function () {
        self.loadApiBase(); self.loadSession(); self.loadRecommend();
      }).catch(function (error) { self.message = error.message; });
    }, 600);
  },
  computed: {
    currentItem: function () {
      return this.items[this.pageIndex] || null;
    }
  },
  methods: {
    measureViewport: function () {
      var w = 0, h = 0, src = '';
      try {
        if (typeof window !== 'undefined' && window.innerWidth) {
          w = Number(window.innerWidth) || 0;
          h = Number(window.innerHeight) || 0;
          src = 'window';
        }
      } catch (e) {}
      if (!w || !h) {
        try {
          var M = null; try { M = require('bridge'); } catch (e2) {}
          if (!M && typeof bridge !== 'undefined') M = bridge;
          var shell = M && (M.Shell || (M.default && M.default.Shell));
          if (shell && shell.getScreenSize) {
            var size = shell.getScreenSize();
            if (size && size.width && size.height) {
              w = Math.max(Number(size.width) || 0, Number(size.height) || 0);
              h = Math.min(Number(size.width) || 0, Number(size.height) || 0);
              src = 'shell';
            }
          }
        } catch (e3) {}
      }
      if (w > 0 && h > 0 && w >= h) {
        this.vpW = w;
        this.vpH = h;
      } else if (w > 0 && h > 0) {
        this.vpW = h;
        this.vpH = w;
        src = src + ':swapped';
      }
      this.vpReady = true;
      this.probeLayout('viewport', { w: this.vpW, h: this.vpH, src: src, rawW: w, rawH: h });
    },
    probeLayout: function (tag, payload) {
      try {
        var M = null; try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        var Dbase = M && (M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase)));
        if (Dbase && typeof Dbase.write === 'function') {
          var rec = payload || {};
          rec.tag = tag;
          rec.at = Date.now();
          Dbase.write('douyin_layout_probe', rec);
        }
      } catch (e2) {}
    },
    swipePoint: function (e) {
      if (!e) return null;
      var t = null;
      if (e.touches && e.touches.length) t = e.touches[0];
      else if (e.changedTouches && e.changedTouches.length) t = e.changedTouches[0];
      else t = e;
      if (!t) return null;
      var x = null, y = null;
      if (t.pageX !== undefined) x = Number(t.pageX); else if (t.x !== undefined) x = Number(t.x); else if (t.clientX !== undefined) x = Number(t.clientX);
      if (t.pageY !== undefined) y = Number(t.pageY); else if (t.y !== undefined) y = Number(t.y); else if (t.clientY !== undefined) y = Number(t.clientY);
      if (x === null && y === null) return null;
      return { x: x === null ? 0 : x, y: y === null ? 0 : y };
    },
    onSwipeStart: function (e) {
      var p = this.swipePoint(e);
      if (!p) return;
      this.swipeStartX = p.x; this.swipeStartY = p.y;
      this.swipeLastX = p.x; this.swipeLastY = p.y;
      this.swipeMoved = false;
      this.swipeAt = Date.now();
    },
    onSwipeMove: function (e) {
      var p = this.swipePoint(e);
      if (!p) return;
      this.swipeLastX = p.x; this.swipeLastY = p.y;
      var dx = Math.abs(p.x - this.swipeStartX);
      var dy = Math.abs(p.y - this.swipeStartY);
      if (dx > 12 || dy > 12) this.swipeMoved = true;
    },
    onSwipeEnd: function (e) {
      var p = this.swipePoint(e);
      if (p) { this.swipeLastX = p.x; this.swipeLastY = p.y; }
      var dx = this.swipeLastX - this.swipeStartX;
      var dy = this.swipeLastY - this.swipeStartY;
      // 该固件屏幕旋转 270°，物理上下滑可能落在逻辑 X 或 Y 上；取主轴判定，不假设方向。
      var useY = Math.abs(dy) >= Math.abs(dx);
      var delta = useY ? dy : dx;
      if (Math.abs(delta) < 40) return;
      this.swipeMoved = true;
      if (delta < 0) this.nextPage(); else this.prevPage();
    },
    shouldSuppressClick: function () {
      return this.swipeMoved && (Date.now() - this.swipeAt) < 600;
    },
    onCardTap: function (item) {
      if (this.shouldSuppressClick()) return;
      this.openVideo(item);
    },
    nextPage: function () {
      if (this.pageIndex < this.items.length - 1) { this.pageIndex++; this.liked = false; this.favorited = false; }
    },
    prevPage: function () {
      if (this.pageIndex > 0) { this.pageIndex--; this.liked = false; this.favorited = false; }
    },
    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        var actual = M && M.default ? M.default : M;
        if (!actual) return;
        this.Fetch = actual.Fetch || (M && M.Fetch) || null;
        this.Dbase = actual.Datas || actual.Dbase || (M && (M.Datas || M.Dbase)) || null;
      } catch (e) {}
    },
    initBridgeWithRetry: function (attempt) {
      var self = this;
      this.initBridge();
      if (this.Fetch && typeof this.Fetch.fetch === 'function') {
        this.networkReady = true;
        return Promise.resolve(true);
      }
      if (attempt >= 10) {
        this.networkReady = false;
        return Promise.reject(new Error('设备网络模块未就绪，请退出后重新进入抖音页面'));
      }
      return new Promise(function (resolve) { setTimeout(resolve, 300); }).then(function () {
        return self.initBridgeWithRetry(attempt + 1);
      });
    },
    loadApiBase: function () {
      var config = readDouyinConfig(this.Dbase);
      this.apiBase = config.baseUrl;
      this.apiToken = config.token;
      if (!this.apiBase || !this.apiToken) {
        this.message = '请先在设置中配置抖音 API 地址和 Token';
      }
    },
    request: function (path, options) {
      var self = this;
      if (!this.apiBase || !this.apiToken) {
        return Promise.reject(new Error('请先在设置中配置抖音 API 地址和 Token'));
      }
      var opts = options || {};
      opts.headers = buildDouyinHeaders({ token: this.apiToken }, Object.assign({ Accept: 'application/json' }, opts.headers || {}));
      return this.initBridgeWithRetry(0).then(function () {
        return self.Fetch.fetch(self.apiBase + path, opts);
      }).then(function (res) {
        var raw = self.resText(res);
        var body = raw;
        if (typeof raw === 'string') {
          try { body = JSON.parse(raw); } catch (e) { body = raw; }
        }
        var status = Number(res && (res.status || res.statusCode) || 200);
        if (status >= 400) throw new Error((body && body.detail && (body.detail.message || body.detail.code)) || ('HTTP ' + status));
        return body || {};
      });
    },
    resText: function (r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    switchTab: function (tab) { this.tab = tab; this.pageIndex = 0; this.message = ''; if (tab === 'home' && !this.items.length) this.loadRecommend(); },
    refreshCurrent: function () { if (this.tab === 'search') this.runSearch(); else if (this.tab === 'mine') this.loadSession(); else this.loadRecommend(); },
    loadSession: function () {
      var self = this;
      this.request('/auth/session', { method: 'GET', timeout: 12 }).then(function (data) {
        self.loggedIn = data.status === 'active'; self.userName = data.user && (data.user.nickname || data.user.unique_id) || '';
        if (!self.loggedIn) self.qrMessage = '当前 API 会话未登录';
      }).catch(function () { self.loggedIn = false; self.qrMessage = 'API 未连接'; });
    },
    startQrLogin: function () {
      var self = this;
      this.stopQrPoll(); this.qrImage = ''; this.qrMessage = '正在生成二维码...';
      this.request('/auth/qr/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(function (data) {
        self.qrId = String(data.qr_id || ''); var raw = String(data.image_base64 || '');
        self.qrImage = raw.indexOf('data:image') === 0 ? raw : 'data:image/png;base64,' + raw;
        self.qrMessage = '请用手机扫码确认'; self.startQrPoll();
      }).catch(function (error) { self.showError('二维码生成失败：' + error.message); });
    },
    startQrPoll: function () {
      var self = this; this.stopQrPoll(); if (!this.qrId) return; this.qrPolling = false;
      this.qrTimer = setInterval(function () { self.pollQr(); }, 2200); this.pollQr();
    },
    stopQrPoll: function () { if (this.qrTimer) clearInterval(this.qrTimer); this.qrTimer = null; this.qrId = ''; this.qrPolling = false; },
    pollQr: function () {
      var self = this; if (this.qrPolling || !this.qrId) return; this.qrPolling = true;
      this.request('/auth/qr/' + encodeURIComponent(this.qrId) + '/status', { method: 'GET', timeout: 12 }).then(function (data) {
        var status = String(data.status || '');
        self.qrMessage = status === 'scanned' ? '已扫码，请在手机确认' : status === 'confirmed' ? '登录成功' : status;
        if (status === 'confirmed') { self.stopQrPoll(); self.loadSession(); self.loadRecommend(); }
        else if (['expired', 'cancelled', 'failed'].indexOf(status) >= 0) self.stopQrPoll();
      }).catch(function () {}).then(function () { self.qrPolling = false; });
    },
    loadRecommend: function () {
      var self = this; this.isLoading = true; this.pageIndex = 0; this.message = ''; this.recommendRetry = false;
      this.requestRecommendOnce(0);
    },
    fillRecommend: function (existing) {
      var self = this;
      this.request('/api/feed/recommend/batch?want=12&rounds=4&count=10', { method: 'GET', timeout: 40 }).then(function (data) {
        var more = Array.isArray(data.items) ? data.items : [];
        if (!more.length) return;
        var seen = {};
        for (var i = 0; i < existing.length; i++) seen[existing[i].id] = true;
        var merged = existing.slice();
        for (var j = 0; j < more.length && merged.length < 12; j++) {
          if (!seen[more[j].id]) { seen[more[j].id] = true; merged.push(more[j]); }
        }
        self.items = merged;
        try {
          var M = null; try { M = require('bridge'); } catch (e2) {}
          if (!M && typeof bridge !== 'undefined') M = bridge;
          var Dbase = M && (M.Datas || M.Dbase);
          if (Dbase && typeof Dbase.write === 'function') {
            Dbase.write('douyin_fill_debug', { first: existing.length, more: more.length, merged: merged.length, ids: merged.map(function(x){return x.id;}) });
          }
        } catch (e3) {}
      }).catch(function (err) {
        try {
          var M = null; try { M = require('bridge'); } catch (e2) {}
          if (!M && typeof bridge !== 'undefined') M = bridge;
          var Dbase = M && (M.Datas || M.Dbase);
          if (Dbase && typeof Dbase.write === 'function') Dbase.write('douyin_fill_debug', { error: String(err) });
        } catch (e3) {}
      });
    },
    requestRecommendOnce: function (attempt) {
      var self = this;
      this.request('/api/feed/recommend/batch?want=12&rounds=4&count=10', { method: 'GET', timeout: 40 }).then(function (data) {
        self.items = Array.isArray(data.items) ? data.items : [];
        if (!self.items.length && attempt < 1) {
          self.recommendRetry = true;
          setTimeout(function () { self.requestRecommendOnce(attempt + 1); }, 700);
          return;
        }
        if (!self.items.length) self.message = '推荐流为空或当前会话已失效';
      }).catch(function (error) {
        if (attempt < 1) {
          self.recommendRetry = true;
          setTimeout(function () { self.requestRecommendOnce(attempt + 1); }, 700);
          return;
        }
        self.message = error.message;
      }).then(function () {
        if (attempt >= 1 || !self.recommendRetry) self.isLoading = false;
      });
    },
    openSearchKeyboard: function () {
      var self = this;
      openKeyboard(this.keyword || '', { loadOptions: { placeholder: '搜索抖音视频' } }).then(function (value) { self.keyword = String(value || '').trim(); if (self.keyword) self.runSearch(); }).catch(function () {});
    },
    runSearch: function () {
      var self = this; if (!this.keyword) { this.openSearchKeyboard(); return; } this.isLoading = true; this.message = '';
      this.request('/api/search?keyword=' + encodeURIComponent(this.keyword) + '&count=12&cursor=0', { method: 'GET', timeout: 30 }).then(function (data) {
        self.items = Array.isArray(data.items) ? data.items : []; if (!self.items.length) self.message = '没有找到结果';
      }).catch(function (error) { self.message = error.message; }).then(function () { self.isLoading = false; });
    },
    openVideo: function (item) {
      var self = this; var id = String(item && item.id || ''); if (!id) return;
      var title = item.desc || '抖音视频';
      this.request('/api/video/' + encodeURIComponent(id) + '/stream-ticket', { method: 'POST', timeout: 15 })
        .then(function (data) {
          var ticket = String(data && data.ticket || '');
          if (!ticket) throw new Error('播放票据签发失败');
          var streamUrl = self.apiBase + '/api/video/' + encodeURIComponent(id) + '/stream?ticket=' + encodeURIComponent(ticket);
          self.openVideoPage(streamUrl, title, true);
        })
        .catch(function (error) { self.showError('视频打开失败：' + (error && error.message ? error.message : error)); });
    },
    openVideoPage: function (url, title, noProxy) {
      var opts = {
        path: url,
        title: title || '抖音视频',
        internal: true,
        noProxy: !!noProxy
      };
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.navTo === 'function') {
        try {
          falcon.navTo('tools_video', opts);
          return;
        } catch (e) {}
      }
      // 没有页面导航桥时保留内嵌兜底。
      this.embeddedVideo = opts;
    },
    closeVideo: function () { this.embeddedVideo = null; },
    openCollection: function () { this.showError('收藏列表接口已在 SDK/API 中提供，页面列表将在下一阶段接入'); },
    openHistory: function () { this.showError('历史接口已在 SDK/API 中提供，页面列表将在下一阶段接入'); },
    logout: function () {
      var self = this;
      this.request('/auth/session/revoke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(function () { self.loggedIn = false; self.userName = ''; self.items = []; self.qrMessage = '会话已撤销'; }).catch(function (error) { self.showError('撤销会话失败：' + error.message); });
    },
    showError: function (message) { this.errorText = String(message || '未知错误'); },
    coverOf: function (item) { return item && item.video && item.video.cover || ''; },
    authorOf: function (item) { return item && item.author && (item.author.nickname || item.author.unique_id) || '未知作者'; },
    diggOf: function (item) { return item && item.stats && item.stats.digg_count || 0; },
    commentOf: function (item) { return item && item.stats && item.stats.comment_count || 0; },
    shortNum: function (value) {
      var n = Number(value) || 0;
      if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
      if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + 'w';
      return String(n);
    },
    writeAction: function (path, method, item, onOk) {
      if (this.writeBusy) return;
      var self = this;
      this.writeBusy = true;
      var body = JSON.stringify({
        dry_run: false,
        confirm: true,
        idempotency_key: 'ui-' + Date.now() + '-' + Math.floor(Math.random() * 10000)
      });
      this.request(path, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: body,
        timeout: 25
      }).then(function (data) {
        if (onOk) onOk(data);
      }).catch(function (error) {
        self.showError('操作失败：' + (error && error.message ? error.message : error));
      }).then(function () { self.writeBusy = false; });
    },
    toggleLike: function (item) {
      if (!item || !item.id) return;
      var self = this;
      var next = !this.liked;
      var id = String(item.id);
      this.writeAction(
        '/api/video/' + encodeURIComponent(id) + '/like',
        next ? 'POST' : 'DELETE',
        item,
        function () {
          self.liked = next;
          if (item.stats) {
            var n = Number(item.stats.digg_count) || 0;
            item.stats.digg_count = Math.max(0, n + (next ? 1 : -1));
          }
        }
      );
    },
    toggleFavorite: function (item) {
      if (!item || !item.id) return;
      var self = this;
      var next = !this.favorited;
      var id = String(item.id);
      this.writeAction(
        '/api/video/' + encodeURIComponent(id) + '/favorite',
        next ? 'POST' : 'DELETE',
        item,
        function () {
          self.favorited = next;
        }
      );
    },
    shareVideo: function (item) {
      if (!item || !item.id) return;
      var url = this.apiBase + '/api/video/' + encodeURIComponent(String(item.id));
      this.showError('视频地址：' + url);
    },
    openComments: function (item) {
      if (!item || !item.id) return;
      this.openVideoPage('/api/video/' + encodeURIComponent(item.id) + '/comments', '评论');
    }
  }
};
</script>

<style lang="less" scoped>
/* 设备逻辑分辨率 936x280（横）。
   整页顺时针旋转 90 度（相对上一版 -90 度即再转 180 度），内容按竖屏 280x936 排版。
   .app 自身尺寸 280x936；rotate(90deg) 后占据 x∈[-936,0], y∈[0,280]，
   再 translateX(936px) 平移到 x∈[0,936]，正好铺满屏幕。 */
/* 纯 CSS 视口单位旋转，不依赖 JS 测量：
   - 元素自身 = 竖屏画布 (100vh 宽 x 100vw 高)
   - left:100vw 把锚点放到屏幕右缘
   - rotate(90deg) 绕左上角旋转后，正好覆盖 x∈[0,100vw], y∈[0,100vh]
   视口变化时自动跟随，不会出现固定像素导致的裁切。 */
.root-wrap { position: absolute; left: 0; top: 0; width: 100vw; height: 100vh; overflow: hidden; background-color: #000; }
.app {
  position: absolute;
  left: 100vw; top: 0;
  width: 100vh; height: 100vw;
  overflow: hidden;
  background-color: #000;
  color: #fff;
  transform-origin: 0 0;
  transform: rotate(90deg);
}
.stage { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; background-color: #0b0b0f; }

.bg-wrap { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.bg-cover { width: 100%; height: 100%; }
.bg-shade { position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: linear-gradient(to bottom, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.05) 30%, rgba(0,0,0,0.08) 55%, rgba(0,0,0,0.85) 100%); }
.empty-bg { justify-content: center; align-items: center; background-color: #101014; }
.empty-text { font-size: 13px; color: #8b8b96; }

.topbar { position: absolute; left: 0; top: 0; width: 100%; height: 62px; flex-direction: column; padding: 8px 10px 0 10px; box-sizing: border-box; }
.brand-row { flex-direction: row; align-items: center; }
.brand { font-size: 15px; font-weight: bold; color: #fff; margin-right: 12px; text-shadow: 0 1px 4px rgba(0,0,0,0.6); }
.tabs { flex-direction: row; align-items: center; }
.tab { align-items: center; margin-right: 12px; padding-bottom: 2px; }
.tab-text { font-size: 13px; color: rgba(255,255,255,0.62); text-shadow: 0 1px 4px rgba(0,0,0,0.6); }
.tab-on .tab-text { color: #fff; font-size: 14px; font-weight: bold; }
.tab-underline { width: 14px; height: 2px; border-radius: 1px; background-color: #fe2c55; margin-top: 2px; }
.refresh-btn { position: absolute; right: 10px; top: 9px; font-size: 10px; color: rgba(255,255,255,0.9); background-color: rgba(255,255,255,0.16); padding: 3px 8px; border-radius: 9px; }

.search-layer { position: absolute; left: 10px; right: 10px; top: 66px; flex-direction: row; align-items: center; }
.search-box { flex: 1; height: 26px; justify-content: center; padding: 0 10px; background-color: rgba(255,255,255,0.18); border-radius: 13px; }
.search-hint { font-size: 11px; color: rgba(255,255,255,0.62); }
.search-hint-on { color: #fff; }
.search-go { margin-left: 6px; font-size: 11px; color: #fff; background-color: #fe2c55; padding: 6px 12px; border-radius: 13px; }

.mine-layer { position: absolute; left: 0; top: 62px; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(8,8,12,0.90); }
.mine-card { width: 250px; flex-direction: column; align-items: center; background-color: rgba(30,30,38,0.96); border-radius: 10px; padding: 14px; }
.qr { width: 140px; height: 140px; background-color: #fff; border-radius: 6px; margin-bottom: 10px; }
.avatar-fallback { width: 56px; height: 56px; border-radius: 28px; background-color: #fe2c55; justify-content: center; align-items: center; margin-bottom: 8px; }
.avatar-text { font-size: 22px; color: #fff; font-weight: bold; }
.mine-info { flex-direction: column; align-items: center; }
.mine-title { font-size: 14px; color: #fff; font-weight: bold; }
.mine-sub { font-size: 10px; color: #9b9ba8; margin-top: 4px; text-align: center; }
.mine-btns { flex-direction: row; margin-top: 8px; }
.mine-btn { margin-top: 8px; font-size: 11px; color: #fff; background-color: #fe2c55; padding: 5px 14px; border-radius: 11px; }
.mine-btn.ghost { background-color: rgba(255,255,255,0.14); margin-right: 6px; margin-top: 0; padding: 4px 11px; }

.rail { position: absolute; right: 6px; bottom: 96px; flex-direction: column; align-items: center; }
.rail-item { flex-direction: column; align-items: center; margin-top: 10px; }
.rail-icon { font-size: 19px; color: #fff; text-shadow: 0 2px 6px rgba(0,0,0,0.75); }
.rail-on .rail-icon { color: #fe2c55; }
.rail-num { font-size: 9px; color: rgba(255,255,255,0.92); margin-top: 1px; text-shadow: 0 1px 4px rgba(0,0,0,0.75); }

.caption { position: absolute; left: 10px; bottom: 52px; width: 205px; flex-direction: column; }
.cap-author { font-size: 13px; font-weight: bold; color: #fff; text-shadow: 0 1px 5px rgba(0,0,0,0.8); }
.cap-desc { font-size: 11px; color: rgba(255,255,255,0.94); margin-top: 3px; lines: 3; text-shadow: 0 1px 5px rgba(0,0,0,0.8); }
.cap-foot { flex-direction: row; align-items: center; margin-top: 5px; }
.cap-index { font-size: 9px; color: #fe2c55; font-weight: bold; }
.cap-tip { font-size: 9px; color: rgba(255,255,255,0.55); margin-left: 6px; }

.dots { position: absolute; left: 0; right: 0; bottom: 12px; flex-direction: row; justify-content: center; align-items: center; }
.dot { width: 3px; height: 3px; border-radius: 2px; background-color: rgba(255,255,255,0.28); margin: 0 1.5px; }
.dot-on { width: 10px; background-color: #fe2c55; }

.player-shell { position: absolute; left: 0; top: 0; width: 100vw; height: 100vh; background-color: #000; }
.player-close { position: absolute; right: 8px; top: 8px; z-index: 20; padding: 4px 10px; background-color: rgba(0,0,0,0.6); border-radius: 11px; }
.player-close text { font-size: 11px; color: #fff; }

.error-box { width: 240px; padding: 16px; background-color: #1d1d26; border-radius: 10px; align-items: center; }
.error-title { font-size: 14px; color: #fff; font-weight: bold; margin-bottom: 6px; }
.error-text { font-size: 11px; color: #b9b9c4; text-align: center; margin-bottom: 10px; lines: 5; }
.primary-button { font-size: 11px; color: #fff; background-color: #fe2c55; padding: 6px 16px; border-radius: 13px; }
</style>
