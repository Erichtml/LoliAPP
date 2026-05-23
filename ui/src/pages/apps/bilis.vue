<template>
  <div class="app">
    <div class="rail">
      <!-- 主界面 -->
      <div v-if="view === 'main'" class="rb rb-active" @click="goMain">
        <text class="rl rl-active">热</text>
      </div>
      <div v-if="view === 'main'" class="rb" @click="openKeyboardForSearch">
        <text class="rl">搜</text>
      </div>
      <div v-if="view === 'main' && isLoggedIn" class="rb" @click="goFeed">
        <text class="rl">动</text>
      </div>
      <div v-if="view === 'main'" class="rb" @click="goHistory">
        <text class="rl">历</text>
      </div>
      <div v-if="view === 'main'" class="rb" @click="goMe">
        <text class="rl">我</text>
      </div>
      <!-- 搜索结果 -->
      <div v-if="view === 'search'" class="rb" @click="goMain">
        <text class="rl">返</text>
      </div>
      <div v-if="view === 'search'" class="rb" :style="tbs('video')" @click="switchSearchType('video')">
        <text class="rl" :style="tfs('video')">视</text>
      </div>
      <div v-if="view === 'search'" class="rb" :style="tbs('user')" @click="switchSearchType('user')">
        <text class="rl" :style="tfs('user')">UP</text>
      </div>
      <div v-if="view === 'search'" class="rb" :style="tbs('bangumi')" @click="switchSearchType('bangumi')">
        <text class="rl" :style="tfs('bangumi')">番</text>
      </div>
      <!-- UP视频 -->
      <div v-if="view === 'up_videos'" class="rb" @click="goSearchResults">
        <text class="rl">返</text>
      </div>
      <div v-if="view === 'up_videos'" class="rb rb-active">
        <text class="rl rl-active">UP</text>
      </div>
      <!-- 我的 -->
      <div v-if="view === 'me'" class="rb" @click="goMain">
        <text class="rl">返</text>
      </div>
      <div v-if="view === 'me'" class="rb rb-active">
        <text class="rl rl-active">我</text>
      </div>
      <!-- 动态 -->
      <div v-if="view === 'feed'" class="rb" @click="goMain">
        <text class="rl">返</text>
      </div>
      <div v-if="view === 'feed'" class="rb rb-active">
        <text class="rl rl-active">动</text>
      </div>
      <!-- 收藏夹 -->
      <div v-if="view === 'fav' || view === 'fav_videos'" class="rb" @click="goMe">
        <text class="rl">返</text>
      </div>
      <div v-if="view === 'fav' || view === 'fav_videos'" class="rb rb-active">
        <text class="rl rl-active">藏</text>
      </div>
      <!-- 历史 -->
      <div v-if="view === 'history'" class="rb" @click="goMain">
        <text class="rl">返</text>
      </div>
      <div v-if="view === 'history'" class="rb rb-active">
        <text class="rl rl-active">历</text>
      </div>
      <div class="rail-sp"></div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <div class="main">
      <!-- 搜索结果：分类筛选 + 刷新 -->
      <div v-if="view === 'search'" class="search-bar">
        <text class="search-kw">{{ keyword }}</text>
        <div class="search-actions">
          <div class="mini-btn mini-btn-accent" @click="doSearchAll">
            <text class="mini-btn-t">刷新</text>
          </div>
        </div>
      </div>

      <!-- 我的：登录信息 -->
      <div v-if="view === 'me'" class="me-panel">
        <div v-if="isLoggedIn">
          <text class="me-name">{{ userInfo.uname || 'User' }}</text>
          <text class="me-meta">UID {{ userInfo.mid || '-' }} · Lv{{ userInfo.level || 0 }}</text>
          <div class="me-actions">
            <div class="pb pb-g" @click="testUserInfo">
              <text class="pb-t">验证登录</text>
            </div>
            <div class="pb pb-r" @click="doLogout">
              <text class="pb-t">退出登录</text>
            </div>
          </div>
        </div>
        <div v-else>
          <text class="me-name">未登录</text>
          <div v-if="qrLoading" class="qr-zone">
            <text class="empty-txt">...</text>
          </div>
          <div v-else-if="qrBase64" class="qr-zone">
            <image class="qr-img" :src="qrBase64" mode="aspectFit"></image>
            <text class="qr-st" :style="{ color: qrStatusColor }">{{ qrStatusText }}</text>
          </div>
          <div v-else class="qr-zone">
            <text class="empty-txt">{{ qrError || '点击下方生成二维码' }}</text>
          </div>
          <div class="me-actions">
            <div class="pb pb-w" @click="generateQrCode">
              <text class="pb-t pb-dark">{{ qrBase64 ? '刷新二维码' : '生成二维码' }}</text>
            </div>
          </div>
        </div>
        <div v-if="debugInfo" class="dbg">
          <text class="dbg-t">{{ debugInfo }}</text>
        </div>
        <div v-if="isLoggedIn" class="me-entry-row">
          <div class="me-entry-btn" @click="goFav">
            <text class="me-entry-t">收藏</text>
          </div>
          <div class="me-entry-btn" @click="goFeed">
            <text class="me-entry-t">动态</text>
          </div>
        </div>
      </div>

      <!-- 主内容区 -->
      <div v-if="view !== 'me'" class="main-body">
        <div class="main-top">
          <div class="main-top-copy">
            <text class="main-title">{{ currentSectionTitle }}</text>
            <text v-if="currentSectionSubtitle" class="main-sub">{{ currentSectionSubtitle }}</text>
          </div>
          <div class="main-top-actions">
            <div v-if="showLoadMore" class="mini-btn mini-btn-warm" @click="loadMore">
              <text class="mini-btn-t">更多</text>
            </div>
          </div>
        </div>

        <!-- 收藏夹列表 -->
        <scroller v-if="view === 'fav'" class="scroll">
          <div v-if="favFolders.length === 0" class="empty">
            <text class="empty-txt">{{ tipText }}</text>
          </div>
          <div v-for="(folder, fi) in favFolders" :key="fi" class="fav-card" @click="openFavFolder(folder)">
            <image v-if="folder.cover" class="fav-cover" :src="folder.cover" mode="aspectFill"></image>
            <div v-else class="fav-cover fav-cover-empty"></div>
            <div class="fav-info">
              <text class="fav-title">{{ folder.title }}</text>
              <text class="fav-count">{{ folder.media_count }} 个视频</text>
            </div>
          </div>
        </scroller>

        <!-- 视频列表（主界面/搜索/历史/动态/收藏夹视频/UP视频） -->
        <scroller v-if="view !== 'fav'" class="scroll">
          <!-- 历史：清空按钮 -->
          <div v-if="view === 'history' && videos.length > 0" class="clear-bar" @click="clearHistory">
            <text class="clear-bar-t">清空全部历史记录</text>
          </div>
          <div v-if="videos.length === 0" class="empty">
            <text class="empty-txt">{{ tipText }}</text>
          </div>
          <div v-for="(row, ri) in videoRows" :key="ri" class="vrow">
            <div
              v-for="(v, ci) in row"
              :key="ci"
              :class="['vc', cardClassFor(v)]"
              @click="onCardClick(v)"
            >
              <image class="vi" :src="v.cover" mode="aspectFill"></image>
              <div class="vb">
                <text class="vt">{{ v.title }}</text>
                <text class="va">{{ cardAuthor(v) }}</text>
                <text class="vs">{{ cardStats(v) }}</text>
                <text v-if="cardExtra(v)" class="vx">{{ cardExtra(v) }}</text>
              </div>
              <div v-if="view === 'history'" class="vc-del-btn" @click.stop="deleteHistoryItem(v.bvid)">
                <text class="vc-del-txt">X</text>
              </div>
            </div>
            <div v-if="row.length <= 3" class="vc vph"></div>
            <div v-if="row.length <= 2" class="vc vph"></div>
            <div v-if="row.length <= 1" class="vc vph"></div>
          </div>
        </scroller>
      </div>
    </div>

    <div v-if="showModal" class="ov" @click="eatEvent">
      <div class="pn">
        <text class="p-title">{{ currentVideo.title }}</text>
        <text class="p-meta">{{ currentVideo.author }} · {{ currentVideo.bvid }} · {{ formatNum(currentVideo.play) }}</text>
        <div v-if="availableQualities.length > 0" class="p-quality-row">
          <div v-if="!isLoggedIn" class="q-btn" :style="{backgroundColor: selectedQuality === 0 ? '#0a84ff' : '#2c2c2e'}"
               @click="selectedQuality = 0">
            <text class="q-btn-t">自动</text>
          </div>
          <div v-for="(qid, qi) in availableQualities" :key="qi"
               class="q-btn" :style="{backgroundColor: selectedQuality === qid ? '#0a84ff' : '#2c2c2e'}"
               @click="selectedQuality = qid">
            <text class="q-btn-t">{{ qualityLabel(qid) }}</text>
          </div>
        </div>
        <div v-if="qualityLoading" class="p-quality-hint">
          <text class="p-hint-t">查询可用画质...</text>
        </div>
        <div class="p-btns">
          <div class="pb pb-w" @click="getVideoUrl">
            <text class="pb-t pb-dark">播放</text>
          </div>
          <div class="pb pb-c" :style="cacheBusy ? { opacity: 0.5 } : {}" @click="cacheAndPlay">
            <text class="pb-t">缓存后播放</text>
          </div>
          <div class="pb pb-c2" :style="cacheBusy ? { opacity: 0.5 } : {}" @click="cacheVideo(false)">
            <text class="pb-t">缓存</text>
          </div>
          <div class="pb pb-g" @click="closeVideoModal">
            <text class="pb-t">关闭</text>
          </div>
        </div>
        <div v-if="videoUrl" class="p-url">
          <text class="p-url-t">{{ videoUrl }}</text>
        </div>
      </div>
    </div>

    <div v-if="showBangumiModal" class="ov" @click="eatEvent">
      <div class="pn pn-lg">
        <text class="p-title">{{ bangumiDetail.title || '番剧详情' }}</text>
        <text class="p-meta">{{ bangumiMetaText }}</text>
        <div v-if="bangumiLoading" class="qr-zone">
          <text class="empty-txt">...</text>
        </div>
        <div v-else>
          <text v-if="bangumiDetail.desc" class="bangumi-desc">{{ bangumiDetail.desc }}</text>
          <scroller class="episode-scroll">
            <div
              v-for="(ep, ei) in bangumiEpisodes"
              :key="ei"
              class="episode-item"
              @click="playBangumiEpisode(ep)"
            >
              <text class="episode-title">{{ episodeTitle(ep, ei) }}</text>
              <text class="episode-sub">{{ episodeSubtitle(ep) }}</text>
            </div>
          </scroller>
          <div v-if="bangumiPlayText" class="p-url">
            <text class="p-url-t">{{ bangumiPlayText }}</text>
          </div>
        </div>
        <div class="p-btns">
          <div class="pb pb-g" @click="closeBangumiModal">
            <text class="pb-t">关闭</text>
          </div>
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
      bridge: null, Fetch: null, Dbase: null, Shell: null,
      baseUrl: DEFAULT_API_BASE,
      view: 'main',
      keyword: '', videos: [], isLoading: false,
      tipText: '...',
      searchType: 'video',
      searchResultsVideo: [], searchResultsUser: [], searchResultsBangumi: [],
      showModal: false, currentVideo: {}, videoUrl: '',
      availableQualities: [], qualityDescMap: {}, selectedQuality: 0, qualityLoading: false,
      cacheBusy: false, cacheTimer: null,
      isLoggedIn: false,
      credentials: null, userInfo: {}, debugInfo: '',
      qrLoading: false, qrBase64: '', qrKey: '', qrError: '',
      qrStatusText: '', qrStatusColor: '#636366', pollTimer: null,
      pageIndex: 0,
      upPage: 1, upPageSize: 24, currentUp: null, upHasMore: false,
      favFolders: [], favCurrentFolder: null, favPage: 1, favHasMore: false,
      feedPage: 1, feedOffset: '', feedHasMore: false,
      showBangumiModal: false,
      bangumiLoading: false,
      bangumiDetail: {},
      bangumiEpisodes: [],
      bangumiPlayText: ''
    };
  },
  computed: {
    statusColor: function () {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    },
    videoRows: function () {
      var rows = [];
      for (var i = 0; i < this.videos.length; i += 4) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) row.push(this.videos[i + 1]);
        if (i + 2 < this.videos.length) row.push(this.videos[i + 2]);
        if (i + 3 < this.videos.length) row.push(this.videos[i + 3]);
        rows.push(row);
      }
      return rows;
    },
    currentSectionTitle: function () {
      if (this.view === 'main') return this.isLoggedIn ? '推荐' : '热门';
      if (this.view === 'search') {
        if (this.searchType === 'video') return '视频';
        if (this.searchType === 'user') return 'UP主';
        if (this.searchType === 'bangumi') return '番剧';
      }
      if (this.view === 'up_videos') return (this.currentUp && this.currentUp.title) || 'UP主视频';
      if (this.view === 'history') return '播放历史';
      if (this.view === 'fav') return '我的收藏';
      if (this.view === 'fav_videos') return (this.favCurrentFolder && this.favCurrentFolder.title) || '收藏夹';
      if (this.view === 'feed') return '动态';
      return 'Bilibili';
    },
    currentSectionSubtitle: function () {
      if (this.view === 'main') return '';
      if (this.view === 'search') return this.keyword || '';
      if (this.view === 'up_videos' && this.currentUp) return (this.currentUp.sign || '') || ('UID ' + (this.currentUp.mid || '-'));
      if (this.view === 'history') return '最近播放记录';
      if (this.view === 'fav') return '选择收藏夹';
      if (this.view === 'fav_videos' && this.favCurrentFolder) return this.favCurrentFolder.media_count + ' 个视频';
      if (this.view === 'feed') return '关注的UP动态';
      return '';
    },
    showLoadMore: function () {
      if (this.view === 'up_videos') return !!this.upHasMore;
      if (this.view === 'fav_videos') return !!this.favHasMore;
      if (this.view === 'feed') return !!this.feedHasMore;
      return false;
    },
    bangumiMetaText: function () {
      var d = this.bangumiDetail || {};
      var parts = [];
      if (d.score) parts.push('评分 ' + d.score);
      if (d.areas) parts.push(Array.isArray(d.areas) ? d.areas.join(' / ') : d.areas);
      if (d.styles) parts.push(Array.isArray(d.styles) ? d.styles.join(' / ') : d.styles);
      if (d.ep_size) parts.push('共 ' + d.ep_size + ' 话');
      return parts.join(' · ');
    }
  },
  mounted: function () {
    var self = this;
    if (self._mounted) { self.log('[Init] already mounted, skip'); return; }
    self._mounted = true;
    self.log('[Init] mounted start');
    setTimeout(function () {
      self.initBridge();
      setTimeout(function () {
        self.loadCredentials();
        self.log('[Init] loadCredentials done, isLoggedIn=' + self.isLoggedIn);
        self.view = 'main';
        self.loadMainContent();
      }, 300);
    }, 600);
  },
  methods: {
    tbs: function (t) {
      return { backgroundColor: this.searchType === t ? '#ff6b9d' : '#2c2c2e' };
    },
    tfs: function (t) {
      return { color: this.searchType === t ? '#ffffff' : '#636366' };
    },
    goMain: function () {
      this.log('[Nav] goMain, isLoggedIn=' + this.isLoggedIn);
      this.view = 'main';
      this.loadMainContent();
    },
    goMe: function () {
      this.view = 'me';
      this.videos = [];
      if (!this.isLoggedIn && !this.qrBase64) this.generateQrCode();
    },
    goHistory: function () {
      this.view = 'history';
      this.loadHistory();
    },
    goFav: function () {
      if (!this.isLoggedIn) { this.goMe(); return; }
      this.view = 'fav';
      this.loadFavFolders();
    },
    goFeed: function () {
      if (!this.isLoggedIn) { this.goMe(); return; }
      this.view = 'feed';
      this.getFollowing(true);
    },
    goSearchResults: function () {
      this.view = 'search';
      this.applySearchType();
    },
    switchSearchType: function (t) {
      this.searchType = t;
      this.applySearchType();
    },
    applySearchType: function () {
      if (this.searchType === 'video') {
        this.videos = this.searchResultsVideo;
      } else if (this.searchType === 'user') {
        this.videos = this.searchResultsUser;
      } else if (this.searchType === 'bangumi') {
        this.videos = this.searchResultsBangumi;
      }
      this.tipText = this.videos.length ? '' : '暂无结果';
    },

    eatEvent: function () {},
    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatPlay: function (v) {
      return this.formatNum(v.play) + ' · ' + this.formatNum(v.danmaku);
    },
    cardClassFor: function (v) {
      if (v && v._kind === 'user') return 'vc-user';
      if (v && v._kind === 'bangumi') return 'vc-bangumi';
      return 'vc-video';
    },
    cardAuthor: function (v) {
      if (!v) return '';
      if (v._kind === 'user') return '粉丝 ' + this.formatNum(v.fans || 0);
      if (v._kind === 'bangumi') {
        if (Array.isArray(v.areas)) return v.areas.join(' / ');
        return v.areas || v.cv || '';
      }
      return v.author || '';
    },
    cardStats: function (v) {
      if (!v) return '';
      if (v._kind === 'user') {
        return '投稿 ' + this.formatNum(v.videos || 0) + ' · Lv' + (v.level || 0);
      }
      if (v._kind === 'bangumi') {
        var score = v.score ? ('评分 ' + v.score) : '';
        var eps = v.ep_size ? ('全 ' + v.ep_size + ' 话') : '';
        return [score, eps].filter(Boolean).join(' · ');
      }
      return this.formatPlay(v);
    },
    cardExtra: function (v) {
      if (!v) return '';
      if (v._kind === 'user') return v.sign || '';
      if (v._kind === 'bangumi') {
        if (Array.isArray(v.styles)) return v.styles.join(' / ');
        return v.styles || v.desc || '';
      }
      return v.rcmd_reason || '';
    },
    mapList: function (list, kind) {
      var arr = Array.isArray(list) ? list : [];
      return arr.map(function (item) {
        var copy = {};
        var k;
        for (k in item) copy[k] = item[k];
        copy._kind = kind;
        if (!copy.cover && copy.face) copy.cover = copy.face;
        return copy;
      });
    },
    loadMore: function () {
      if (this.view === 'up_videos') return this.loadUpVideos(false);
      if (this.view === 'fav_videos') return this.loadFavVideos(false);
      if (this.view === 'feed') return this.getFollowing(false);
    },
    log: function (msg) {
      var line = new Date().toISOString() + ' ' + msg + '\n';
      if (this.Shell && typeof this.Shell.exec === 'function') {
        var escaped = line.replace(/'/g, "'\\''");
        this.Shell.exec("mkdir -p /userdata/applog && printf '%s' '" + escaped + "' >> /userdata/applog/loli_s6_dev.txt");
      }
      console.log(msg);
    },
    resText: function (r) {
      if (r.text) return r.text();
      return r.body || r._body || '';
    },
    normalizeCredentials: function (c) {
      if (!c || typeof c !== 'object') return null;
      var sessdata = c.sessdata || c.SESSDATA || '';
      if (!sessdata) return null;
      return {
        sessdata: sessdata,
        bili_jct: c.bili_jct || c.biliJct || '',
        dedeuserid: c.dedeuserid || c.DedeUserID || ''
      };
    },
    buildBiliCookie: function (cred) {
      var c = this.normalizeCredentials(cred || this.credentials);
      if (!c || !c.sessdata) return '';
      var parts = ['SESSDATA=' + c.sessdata];
      if (c.bili_jct) parts.push('bili_jct=' + c.bili_jct);
      if (c.dedeuserid) parts.push('DedeUserID=' + c.dedeuserid);
      return parts.join('; ');
    },
    buildAuthHeaders: function (extraHeaders, cred) {
      var headers = {};
      var k;
      if (extraHeaders && typeof extraHeaders === 'object') {
        for (k in extraHeaders) headers[k] = extraHeaders[k];
      }
      var cookie = this.buildBiliCookie(cred);
      if (cookie) headers.Cookie = cookie;
      return headers;
    },
    buildVideoUrlQuery: function (params) {
      var out = [];
      var pushKV = function (k, v) {
        if (v === null || v === undefined || v === '') return;
        out.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
      };
      pushKV('page_index', typeof params.page_index === 'number' ? params.page_index : 0);
      if (params.force_quality > 0) pushKV('force_quality', params.force_quality);
      if (params.aid) pushKV('aid', params.aid);
      if (params.bvid) pushKV('bvid', params.bvid);
      return out.join('&');
    },
    buildProxyStreamUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      if (!/^https?:\/\//i.test(url)) return url;
      return url;
    },
    extractActualQuality: function (d, fallbackQuality) {
      if (!d || typeof d !== 'object') return fallbackQuality || 0;
      var q = d.quality_id;
      if (!(q > 0)) q = d.quality;
      if (!(q > 0)) q = fallbackQuality || 0;
      return q;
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
    onCardClick: function (v) {
      if (this.showModal || this.showBangumiModal) return;
      if (v && v._kind === 'user') {
        this.openUpVideos(v);
        return;
      }
      if (v && v._kind === 'bangumi') {
        this.openBangumiDetail(v);
        return;
      }
      this.currentVideo = v;
      this.videoUrl = '';
      this.availableQualities = [];
      this.selectedQuality = 0;
      this.showModal = true;
      if (this.isLoggedIn) this.fetchQualityList(v.bvid);
    },
    closeVideoModal: function () { this.showModal = false; },

    // 画质名称：优先用 API 返回的描述，否则用本地 map
    qualityLabel: function(qid) {
      if (this.qualityDescMap && this.qualityDescMap[qid]) return this.qualityDescMap[qid];
      var map = { 127:'8K', 120:'4K', 116:'1080P60', 112:'1080P+', 80:'1080P', 64:'720P', 32:'480P', 16:'360P' };
      return map[qid] || (qid + 'P');
    },

    // 登录后优先用凭据 POST 获取可用画质，默认选择最高可用画质
    fetchQualityList: function(bvid) {
      if (!this.Fetch || !bvid || !this.isLoggedIn) return;
      var self = this;
      self.qualityLoading = true;
      self.availableQualities = [];
      self.qualityDescMap = {};
      var body = { bvid: bvid, page_index: self.pageIndex || 0 };
      var cred0 = self.normalizeCredentials(self.credentials);
      if (cred0) {
        body.sessdata = cred0.sessdata;
        body.bili_jct = cred0.bili_jct;
        body.dedeuserid = cred0.dedeuserid;
      }
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
        method: 'POST', timeout: 15,
        headers: self.buildAuthHeaders({ 'Content-Type': 'application/json' }, cred0),
        body: JSON.stringify(body)
      });
      p.then(function(res) {
        self.qualityLoading = false;
        if (!res.ok) return;
        try {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var d = data.data;
            var qualities = Array.isArray(d.accept_quality) ? d.accept_quality : [];
            var descs = Array.isArray(d.accept_description) ? d.accept_description : [];
            // 从高到低排序
            self.availableQualities = qualities.slice().sort(function(a,b){return b-a;});
            // 构建 id→描述 映射
            var descMap = {};
            for (var i = 0; i < qualities.length; i++) {
              if (descs[i]) descMap[qualities[i]] = descs[i];
            }
            self.qualityDescMap = descMap;
            if (self.availableQualities.length > 0) {
              self.selectedQuality = self.availableQualities[0];
            }
          }
        } catch(e) {}
      }).catch(function() { self.qualityLoading = false; });
    },

    ensureLoginQualityReady: function (actionName) {
      if (!this.isLoggedIn) return true;
      if (this.qualityLoading) {
        this.videoUrl = '正在获取画质，请稍候...';
        return false;
      }
      if (!this.availableQualities || this.availableQualities.length === 0) {
        this.videoUrl = '请先选择画质';
        this.fetchQualityList(this.currentVideo && this.currentVideo.bvid);
        return false;
      }
      if (!(this.selectedQuality > 0)) {
        this.selectedQuality = this.availableQualities[0];
      }
      this.videoUrl = '[' + this.qualityLabel(this.selectedQuality) + '] ' + actionName;
      return true;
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
            if (this.Fetch.__update) {
              var F = this.Fetch;
              setInterval(function () { F.__update(); }, 16);
            }
          }
          this.Dbase = M.Datas || M.Dbase || null;
          this.baseUrl = loadApiBase(this.Dbase);
          this.Shell = M.Shell || null;
        }
      } catch (e) {}
    },

    loadCredentials: function () {
      if (!this.Dbase) { this.log('[Auth] loadCredentials: Dbase null'); return; }
      try {
        var raw = this.Dbase.read('bili_credentials');
        this.log('[Auth] loadCredentials: read=' + JSON.stringify(raw).substring(0, 100));
        var c = this.normalizeCredentials(raw);
        if (c && c.sessdata) {
          this.credentials = c;
          this.isLoggedIn = true;
          this.log('[Auth] loadCredentials: restored, isLoggedIn=true');
          this.softVerify();
        } else {
          this.log('[Auth] loadCredentials: no valid credentials');
        }
      } catch (e) {
        this.log('[Auth] loadCredentials: exception ' + e.message);
      }
    },
    saveCredentials: function (c) {
      this.log('[Auth] saveCredentials input keys=' + Object.keys(c || {}).join(','));
      var normalized = this.normalizeCredentials(c);
      this.log('[Auth] normalized=' + JSON.stringify(normalized));
      if (!normalized || !normalized.sessdata) { this.log('[Auth] normalize failed'); return; }
      this.credentials = normalized;
      this.isLoggedIn = true;
      if (this.Dbase) {
        try { this.Dbase.write('bili_credentials', normalized); } catch (e) {}
      }
    },
    clearCredentials: function () {
      this.log('[Auth] clearCredentials called!');
      this.credentials = null;
      this.isLoggedIn = false;
      this.userInfo = {};
      this.debugInfo = '';
      if (this.Dbase) {
        try { this.Dbase.write('bili_credentials', null); } catch (e) {}
      }
    },
    softVerify: function () {
      var self = this;
      if (!self.Fetch) { self.log('[Auth] softVerify: Fetch is null, skip'); return; }
      if (!self.credentials) { self.log('[Auth] softVerify: credentials is null, skip'); return; }
      self.log('[Auth] softVerify: start, isLoggedIn=' + self.isLoggedIn);
      self.debugInfo = '验证中...';
      var cred = self.normalizeCredentials(self.credentials);
      if (!cred) {
        self.log('[Auth] softVerify: normalize failed');
        self.debugInfo = '凭据格式异常';
        return;
      }
      var url = self.baseUrl + '/bili/user/info';
      var body = { sessdata: cred.sessdata, bili_jct: cred.bili_jct, dedeuserid: cred.dedeuserid };
      self.log('[Auth] softVerify: POST ' + url);
      var p = self.Fetch.fetch(url, {
        method: 'POST', timeout: 10,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Auth] softVerify response (' + res.status + '): ' + raw.substring(0, 200));
        try {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data && data.data.is_login) {
            self.userInfo = data.data;
            self.isLoggedIn = true;
            self.debugInfo = '';
            self.log('[Auth] softVerify OK: ' + (data.data.uname || ''));
          } else {
            self.log('[Auth] softVerify: API returned non-login, keeping credentials');
            self.userInfo = {};
            self.debugInfo = data.error || '验证未通过';
          }
        } catch (e) {
          self.log('[Auth] softVerify: JSON parse error');
          self.debugInfo = '响应解析失败';
        }
      }).catch(function (err) {
        self.log('[Auth] softVerify: fetch error - ' + (err.message || String(err)));
        self.debugInfo = '网络超时，凭据已保留';
      });
    },
    testUserInfo: function () { this.debugInfo = '...'; this.softVerify(); },

    doLogout: function () {
      this.clearCredentials();
      this.stopPolling();
      this.goMain();
    },

    generateQrCode: function () {
      if (!this.Fetch) return;
      var self = this;
      self.stopPolling();
      self.qrLoading = true;
      self.qrBase64 = '';
      self.qrError = '';
      self.debugInfo = '';
      self.qrStatusText = '';
      self.qrStatusColor = '#636366';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/login/qrcode/generate', {
        method: 'GET', timeout: 10
      });

      p.then(function (res) {
        self.qrLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.qrKey = data.data.qrcode_key;
            self.qrBase64 = data.data.qrcode_base64 || '';
            if (!self.qrBase64) self.qrError = 'URL: ' + data.data.url;
            self.qrStatusText = '请扫码';
            self.qrStatusColor = '#0a84ff';
            self.startPolling();
          } else {
            self.qrError = data.error || '失败';
          }
        } else {
          self.qrError = 'HTTP ' + res.status;
        }
      }).catch(function (err) {
        self.qrLoading = false;
        self.qrError = err.message || String(err);
      });
    },

    startPolling: function () {
      var self = this;
      self.stopPolling();
      self.pollTimer = setInterval(function () { self.pollQrCode(); }, 2500);
    },
    stopPolling: function () {
      if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
    },

    pollQrCode: function () {
      if (!this.Fetch || !this.qrKey) return;
      var self = this;
      var p = self.Fetch.fetch(
        self.baseUrl + '/bili/login/qrcode/poll?qrcode_key=' + encodeURIComponent(self.qrKey),
        { method: 'GET', timeout: 10 }
      );
      p.then(function (res) {
        if (!res.ok) { self.log('[QR] poll HTTP ' + res.status); return; }
        var raw = self.resText(res);
        var data = JSON.parse(raw);
        self.log('[QR] poll response code=' + data.code + ' raw=' + raw.substring(0, 300));
        if (data.code !== 1 || !data.data) return;
        var d = data.data;
        self.log('[QR] poll status=' + d.status);

        if (d.status === 'waiting') {
          self.qrStatusText = '等待扫码';
          self.qrStatusColor = '#636366';
        } else if (d.status === 'scanned') {
          self.qrStatusText = '已扫码';
          self.qrStatusColor = '#ff9f0a';
        } else if (d.status === 'expired') {
          self.qrStatusText = '已过期';
          self.qrStatusColor = '#ff453a';
          self.stopPolling();
        } else if (d.status === 'success') {
          self.stopPolling();
          var cred = d.credentials || d.data || d;
          var hasSess = !!(cred && (cred.sessdata || cred.SESSDATA || cred.SESSIONDATA));
          self.log('[QR] success! cred keys=' + Object.keys(cred || {}).join(',') + ' hasSess=' + hasSess);
          self.log('[QR] full d=' + JSON.stringify(d).substring(0, 500));
          if (hasSess) {
            self.saveCredentials(cred);
            self.log('[QR] saveCredentials done, isLoggedIn=' + self.isLoggedIn);
            self.qrStatusText = '成功';
            self.qrStatusColor = '#30d158';
            self.debugInfo = '';
            setTimeout(function () {
              self.goMain();
              // 延迟验证，不影响登录状态
              setTimeout(function () { self.softVerify(); }, 2000);
            }, 500);
          } else {
            self.qrStatusText = '登录成功但凭据格式异常';
            self.qrStatusColor = '#ff9f0a';
            self.debugInfo = JSON.stringify(d, null, 2).substring(0, 200);
          }
        }
      }).catch(function () {});
    },

    clearHistory: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('bili_watch_history', []);
        this.videos = [];
        this.tipText = '历史已清空';
      } catch (e) {}
    },

    deleteHistoryItem: function (bvid) {
      if (!this.Dbase) return;
      try {
        var list = this.Dbase.read('bili_watch_history');
        if (!Array.isArray(list)) return;
        list = list.filter(function(item) { return item.bvid !== bvid; });
        this.Dbase.write('bili_watch_history', list);
        this.videos = this.videos.filter(function(v) { return v.bvid !== bvid; });
      } catch (e) {}
    },

    loadHistory: function () {
      if (!this.Dbase) {
        this.tipText = '无历史记录';
        this.videos = [];
        return;
      }
      try {
        var list = this.Dbase.read('bili_watch_history');
        if (!Array.isArray(list) || list.length === 0) {
          this.tipText = '无历史记录';
          this.videos = [];
          return;
        }
        this.videos = list.map(function (item) {
          return {
            bvid: item.bvid,
            title: item.title,
            author: item.author,
            cover: item.cover,
            play: item.play,
            danmaku: item.danmaku
          };
        });
        this.tipText = '';
      } catch (e) {
        this.tipText = '读取失败';
        this.videos = [];
      }
    },

    loadFavFolders: function () {
      if (!this.Fetch || !this.isLoggedIn) return;
      var self = this;
      self.isLoading = true;
      self.favFolders = [];
      self.tipText = '...';
      var cred = self.normalizeCredentials(self.credentials);
      var body = {};
      if (cred) {
        body.sessdata = cred.sessdata;
        body.bili_jct = cred.bili_jct;
        body.dedeuserid = cred.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/fav/folders', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.favFolders = data.data.folders || [];
            if (!self.favFolders.length) self.tipText = '暂无收藏夹';
            else self.tipText = '';
          } else {
            self.tipText = data.error || '获取失败';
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

    openFavFolder: function (folder) {
      this.favCurrentFolder = folder;
      this.favPage = 1;
      this.view = 'fav_videos';
      this.loadFavVideos(true);
    },

    loadFavVideos: function (reset) {
      if (!this.Fetch || !this.favCurrentFolder || this.isLoading) return;
      var self = this;
      if (reset) self.favPage = 1;
      self.isLoading = true;
      if (reset) { self.videos = []; self.tipText = '...'; }
      var cred = self.normalizeCredentials(self.credentials);
      var body = {
        media_id: self.favCurrentFolder.id,
        page: self.favPage,
        page_size: 20
      };
      if (cred) {
        body.sessdata = cred.sessdata;
        body.bili_jct = cred.bili_jct;
        body.dedeuserid = cred.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/fav/videos', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var list = self.mapList(data.data.videos || [], 'video');
            self.videos = reset ? list : self.videos.concat(list);
            self.favHasMore = !!data.data.has_more;
            if (self.favHasMore) self.favPage += 1;
            if (!self.videos.length) self.tipText = '收藏夹为空';
            else self.tipText = '';
          } else {
            self.tipText = data.error || '获取失败';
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

    getFollowing: function (reset) {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.goMe();
        return;
      }
      var self = this;
      var cred = self.normalizeCredentials(self.credentials);
      if (reset) {
        self.feedPage = 1;
        self.feedOffset = '';
      }
      self.isLoading = true;
      if (reset) { self.videos = []; self.tipText = '...'; }
      var body = {
        sessdata: cred.sessdata,
        bili_jct: cred.bili_jct,
        dedeuserid: cred.dedeuserid,
        page: self.feedPage,
        offset: self.feedOffset || '',
        ps: 20
      };
      self.Fetch.fetch(self.baseUrl + '/bili/feed/following', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var list = self.mapList(data.data.videos || [], 'video');
            self.videos = reset ? list : self.videos.concat(list);
            self.feedHasMore = !!data.data.has_more;
            self.feedOffset = data.data.offset || '';
            if (self.feedHasMore) self.feedPage += 1;
            if (!self.videos.length) self.tipText = '动态里还没有视频';
            else self.tipText = '';
          } else {
            self.tipText = data.error || '获取失败';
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

    openKeyboardForSearch: function () {
      var self = this;
      $falcon.navTo('tools_keyboard', { data: self.keyword });
      var handler = function (e) {
        $falcon.off('tools_keyboard', handler);
        var kw = self.normalizeKbData(e.data);
        if (kw && kw.trim && kw.trim().length > 0) {
          self.keyword = kw;
          self.doSearchAll();
        }
      };
      $falcon.on('tools_keyboard', handler);
    },

    doSearchAll: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.searchResultsVideo = [];
      self.searchResultsUser = [];
      self.searchResultsBangumi = [];
      self.videos = [];
      self.tipText = '搜索中...';

      var types = ['video', 'user', 'bangumi'];
      var done = 0;
      var total = types.length;

      types.forEach(function (type) {
        self.Fetch.fetch(self.baseUrl + '/bili/search', {
          method: 'POST', timeout: 15,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ keyword: self.keyword, page: 1, type: type })
        }).then(function (res) {
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data) {
              if (type === 'video') self.searchResultsVideo = self.mapList(data.data.videos || [], 'video');
              else if (type === 'user') self.searchResultsUser = self.mapList(data.data.users || [], 'user');
              else if (type === 'bangumi') self.searchResultsBangumi = self.mapList(data.data.bangumis || [], 'bangumi');
            }
          }
        }).catch(function () {}).finally(function () {
          done++;
          if (done >= total) {
            self.isLoading = false;
            self.view = 'search';
            self.searchType = 'video';
            self.applySearchType();
          }
        });
      });
    },

    openUpVideos: function (user) {
      this.currentUp = user || null;
      if (this.currentUp && !this.currentUp.title) this.currentUp.title = this.currentUp.uname || 'UP主视频';
      this.upPage = 1;
      this.view = 'up_videos';
      this.loadUpVideos(true);
    },

    loadUpVideos: function (reset) {
      if (!this.Fetch || !this.currentUp || !(this.currentUp.mid > 0) || this.isLoading) return;
      var self = this;
      if (reset) self.upPage = 1;
      self.isLoading = true;
      if (reset) { self.videos = []; self.tipText = '...'; }
      var body = {
        mid: self.currentUp.mid,
        page: self.upPage,
        page_size: self.upPageSize
      };
      self.Fetch.fetch(self.baseUrl + '/bili/up/videos', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var list = self.mapList(data.data.videos || [], 'video');
            self.videos = reset ? list : self.videos.concat(list);
            self.upHasMore = list.length >= self.upPageSize && self.videos.length < (data.data.total || 0);
            if (self.upHasMore) self.upPage += 1;
            if (!self.videos.length) self.tipText = '这个 UP 暂无视频';
            else self.tipText = '';
          } else {
            self.tipText = data.error || '失败';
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

    getHot: function () {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.keyword = '';
      self.tipText = '...';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/hot?limit=20', {
        method: 'GET', timeout: 15
      });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            if (!self.videos.length) self.tipText = '暂无热门';
          } else {
            self.tipText = data.error || '失败';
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

    loadMainContent: function () {
      if (this.isLoggedIn && this.credentials) {
        this.getRecommend();
      } else {
        this.getHot();
      }
    },

    getRecommend: function () {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.getHot();
        return;
      }
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.keyword = '';
      self.tipText = '...';
      var cred = self.normalizeCredentials(self.credentials);
      var body = { fresh_idx: self._freshIdx || 1, ps: 20 };
      if (cred) {
        body.sessdata = cred.sessdata;
        body.bili_jct = cred.bili_jct;
        body.dedeuserid = cred.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/recommend', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            self._freshIdx = (self._freshIdx || 1) + 1;
            if (!self.videos.length) self.tipText = '暂无推荐';
            else self.tipText = '';
          } else {
            self.tipText = data.error || '失败';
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

    openBangumiDetail: function (item) {
      this.showBangumiModal = true;
      this.bangumiLoading = true;
      this.bangumiDetail = item || {};
      this.bangumiEpisodes = [];
      this.bangumiPlayText = '';
      this.loadBangumiDetail(item);
    },
    closeBangumiModal: function () {
      this.showBangumiModal = false;
      this.bangumiLoading = false;
      this.bangumiPlayText = '';
    },
    loadBangumiDetail: function (item) {
      if (!this.Fetch || !item) {
        this.bangumiLoading = false;
        return;
      }
      var self = this;
      var body = {};
      if (item.season_id) body.season_id = item.season_id;
      else if (item.media_id) body.media_id = item.media_id;
      var cred = self.normalizeCredentials(self.credentials);
      if (cred) {
        body.sessdata = cred.sessdata;
        body.bili_jct = cred.bili_jct;
        body.dedeuserid = cred.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/bangumi/detail', {
        method: 'POST', timeout: 15,
        headers: self.buildAuthHeaders({ 'Content-Type': 'application/json' }, cred),
        body: JSON.stringify(body)
      }).then(function (res) {
        self.bangumiLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var d = data.data || {};
            self.bangumiDetail = {
              title: d.title || item.title || '番剧详情',
              desc: d.desc || d.description || item.desc || '',
              score: d.score || item.score || '',
              areas: d.areas || item.areas || [],
              styles: d.styles || item.styles || [],
              ep_size: d.ep_size || d.total || item.ep_size || 0
            };
            self.bangumiEpisodes = d.episodes || [];
          } else {
            self.bangumiPlayText = data.error || '详情加载失败';
          }
        } else {
          self.bangumiPlayText = 'HTTP ' + res.status;
        }
      }).catch(function (err) {
        self.bangumiLoading = false;
        self.bangumiPlayText = err.message || String(err);
      });
    },
    episodeTitle: function (ep, idx) {
      if (!ep) return '第 ' + (idx + 1) + ' 话';
      return ep.title || ep.long_title || ('第 ' + (idx + 1) + ' 话');
    },
    episodeSubtitle: function (ep) {
      if (!ep) return '';
      var parts = [];
      if (ep.share_copy) parts.push(ep.share_copy);
      if (ep.badge) parts.push(ep.badge);
      if (ep.duration) parts.push('时长 ' + ep.duration);
      return parts.join(' · ');
    },
    playBangumiEpisode: function (ep) {
      if (!this.Fetch || !ep) return;
      var self = this;
      self.bangumiPlayText = '解析中...';
      var body = {};
      if (ep.ep_id) body.ep_id = ep.ep_id;
      else if (ep.id) body.ep_id = ep.id;
      else if (ep.cid) body.cid = ep.cid;
      var cred = self.normalizeCredentials(self.credentials);
      if (cred) {
        body.sessdata = cred.sessdata;
        body.bili_jct = cred.bili_jct;
        body.dedeuserid = cred.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/bangumi/url', {
        method: 'POST', timeout: 20,
        headers: self.buildAuthHeaders({ 'Content-Type': 'application/json' }, cred),
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) {
          self.bangumiPlayText = 'HTTP ' + res.status;
          return;
        }
        var data = JSON.parse(self.resText(res));
        if (!(data.code === 1 && data.data)) {
          self.bangumiPlayText = data.error || '解析失败';
          return;
        }
        var parsed = self.parseBiliUrls(data.data);
        if (!parsed.vurl) {
          self.bangumiPlayText = '无播放地址';
          return;
        }
        self.bangumiPlayText = parsed.vurl;
        $falcon.navTo('tools_video', {
          path: self.buildProxyStreamUrl(parsed.vurl),
          audio: self.buildProxyStreamUrl(parsed.aurl || '')
        });
      }).catch(function (err) {
        self.bangumiPlayText = err.message || String(err);
      });
    },

    saveWatchHistory: function (v, url) {
      if (!this.Dbase || !v) return;
      try {
        var key = 'bili_watch_history';
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var bvid = v.bvid || '';
        if (bvid) {
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].bvid === bvid) { list.splice(i, 1); break; }
          }
        }
        list.unshift({
          bvid: bvid, title: v.title || '', author: v.author || '',
          cover: v.cover || '', play: v.play || 0, danmaku: v.danmaku || 0,
          playUrl: url || '', time: Date.now()
        });
        if (list.length > 200) list = list.slice(0, 200);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    // 解析 B 站返回的 URL（当前后端主返回 MP4）。
    // 返回 { vurl, aurl }，其中 aurl 通常为空。
    parseBiliUrls: function (data) {
      var raw = '';
      var vurl = '', aurl = '';
      if (data && typeof data.play_url === 'string' && data.play_url) raw = data.play_url;
      else if (data && typeof data.url === 'string' && data.url) raw = data.url;
      else if (data && typeof data.video_url === 'string' && data.video_url) raw = data.video_url;
      else if (data && Array.isArray(data.backup_urls) && data.backup_urls[0]) raw = data.backup_urls[0];
      var SEP = '|||';
      var sepIdx = raw.indexOf(SEP);
      if (sepIdx >= 0) {
        vurl = raw.substring(0, sepIdx);
        aurl = raw.substring(sepIdx + SEP.length);
      } else {
        vurl = raw;
        aurl = (data && data.audio_url) || (data && data.audioUrl) || '';
      }

      if (!vurl && data && Array.isArray(data.durl) && data.durl[0]) {
        vurl = data.durl[0].url || '';
      }
      return { vurl: vurl.trim(), aurl: aurl.trim() };
    },

    hasPlayableUrls: function (data) {
      var parsed = this.parseBiliUrls(data || {});
      return !!parsed.vurl;
    },

    shouldRetryWithoutQuality: function (data, raw, statusCode) {
      var detail = '';
      if (data && typeof data.error === 'string') detail += data.error;
      if (typeof raw === 'string') detail += ' ' + raw;
      if (detail.indexOf('force_quality') >= 0) return true;
      if (detail.indexOf("unexpected keyword argument 'qn'") >= 0) return true;
      if (detail.indexOf('unexpected keyword argument "qn"') >= 0) return true;
      if (statusCode === 400 && detail) return true;
      return false;
    },

    // 统一跳转视频页：播放直接走真实 CDN，底层 VideoBridge 会自动补 B 站请求头
    navToVideo: function(bvid, vurl, aurl) {
      var self = this;
      var pv = self.buildProxyStreamUrl(vurl || '');
      var pa = self.buildProxyStreamUrl(aurl || '');
      $falcon.navTo('tools_video', { path: pv, audio: pa });
    },

    sanitizeName: function (s) {
      var t = (s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
      if (!t) t = 'bili_video';
      if (t.length > 64) t = t.substring(0, 64);
      return t;
    },

    cacheBaseDir: function () {
      return '/userdisk/Videos/loli/bili';
    },

    ensureCacheDir: function () {
      if (!this.Shell || !this.Shell.exec) throw new Error('Shell 不可用');
      this.Shell.exec('mkdir -p "' + this.cacheBaseDir() + '"');
    },

    clearCacheTimer: function () {
      if (this.cacheTimer) {
        clearInterval(this.cacheTimer);
        this.cacheTimer = null;
      }
    },

    downloadWithProgress: function (url, dest, label) {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.Fetch || typeof self.Fetch.downloadToFile !== 'function') {
          reject(new Error('Fetch.downloadToFile 不可用'));
          return;
        }
        var handle = null;
        try {
          var dlUrl = url;
          handle = self.Fetch.downloadToFile(dlUrl, dest, {
            timeout: 300,
            followRedirects: true,
            verifySSL: false,
            headers: {
              'User-Agent': 'Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': 'https://www.bilibili.com',
              'Origin': 'https://www.bilibili.com',
              'Accept': '*/*'
            }
          });
          self.log('[Bili][cache][download] ' + label + ' start url=' + dlUrl.substring(0, 220) + ' -> ' + dest);
        } catch (e) {
          reject(e);
          return;
        }
        if (!handle || typeof handle.poll !== 'function') {
          reject(new Error('下载句柄无效'));
          return;
        }
        self.clearCacheTimer();
        self.cacheTimer = setInterval(function () {
          try {
            var evts = handle.poll() || [];
            for (var i = 0; i < evts.length; i++) {
              var ev = evts[i] || {};
              if (ev.type === 'progress') {
                var done = Number(ev.downloaded || 0);
                var total = Number(ev.total || 0);
                if (total > 0) {
                  var pct = Math.max(0, Math.min(100, Math.floor(done * 100 / total)));
                  self.videoUrl = label + ' 下载中 ' + pct + '%';
                } else {
                  self.videoUrl = label + ' 下载中 ' + self.formatNum(done) + 'B';
                }
              } else if (ev.type === 'done') {
                var st = Number(ev.status || 0);
                if (st <= 0 || st >= 400) {
                  self.log('[Bili][cache][download] ' + label + ' bad-http=' + st + ' -> ' + dest);
                  self.clearCacheTimer();
                  try { if (handle.destroy) handle.destroy(); } catch (e1) {}
                  reject(new Error('HTTP ' + st));
                  return;
                }
                self.log('[Bili][cache][download] ' + label + ' done -> ' + dest);
                self.clearCacheTimer();
                try { if (handle.destroy) handle.destroy(); } catch (e1) {}
                resolve(dest);
                return;
              } else if (ev.type === 'error') {
                self.log('[Bili][cache][download] ' + label + ' error=' + (ev.error || 'unknown'));
                self.clearCacheTimer();
                try { if (handle.destroy) handle.destroy(); } catch (e2) {}
                reject(new Error(ev.error || (label + ' 下载失败')));
                return;
              }
            }
          } catch (e) {
            self.log('[Bili][cache][download] ' + label + ' exception=' + String(e));
            self.clearCacheTimer();
            try { if (handle && handle.destroy) handle.destroy(); } catch (e3) {}
            reject(e);
          }
        }, 180);
      });
    },

    downloadWithRetry: function (url, dest, label) {
      var self = this;
      return self.downloadWithProgress(url, dest, label).catch(function (e1) {
        self.log('[Bili][cache][download] ' + label + ' retry once, reason=' + String(e1 && e1.message ? e1.message : e1));
        return self.downloadWithProgress(url, dest, label);
      });
    },

    fetchPlayableUrls: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.Fetch || !self.currentVideo || !self.currentVideo.bvid) {
          reject(new Error('无可用视频'));
          return;
        }
        var resolveFromPayload = function (data, usedQuality) {
          if (!(data && data.code === 1 && data.data && self.hasPlayableUrls(data.data))) {
            reject(new Error((data && data.error) || '无播放地址'));
            return;
          }
          var parsed = self.parseBiliUrls(data.data);
          var vurl = parsed.vurl;
          var aurl = parsed.aurl;
          var actualQ = self.extractActualQuality(data.data, usedQuality);
          resolve({
            vurl: vurl,
            aurl: aurl,
            quality: actualQ,
            qualityLabel: self.qualityLabel(actualQ)
          });
        };
        var cred1 = self.normalizeCredentials(self.credentials);
        var baseBody = { bvid: self.currentVideo.bvid, page_index: self.pageIndex || 0 };
        if (cred1) {
          baseBody.sessdata = cred1.sessdata;
          baseBody.bili_jct = cred1.bili_jct;
          baseBody.dedeuserid = cred1.dedeuserid;
        }
        var req1Body = JSON.parse(JSON.stringify(baseBody));
        self.log('[Bili][fetchPlayableUrls][POST-1] body=' + JSON.stringify(req1Body));
        self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
          method: 'POST', timeout: 20,
          headers: self.buildAuthHeaders({ 'Content-Type': 'application/json' }, cred1),
          body: JSON.stringify(req1Body)
        }).then(function (res1) {
          var raw1 = self.resText(res1);
          self.log('[Bili][fetchPlayableUrls][POST-1] status=' + res1.status + ' body=' + raw1.substring(0, 600));
          if (!res1.ok) {
            reject(new Error('HTTP ' + res1.status));
            return;
          }
          var data1 = JSON.parse(raw1);
          if (!(data1 && data1.code === 1 && data1.data)) {
            reject(new Error((data1 && data1.error) || '无播放地址'));
            return;
          }
          var d = data1.data || {};
          var qualities = Array.isArray(d.accept_quality) ? d.accept_quality : [];
          var descs = Array.isArray(d.accept_description) ? d.accept_description : [];
          if (qualities.length) {
            self.availableQualities = qualities.slice().sort(function (a, b) { return b - a; });
            var descMap = {};
            for (var i = 0; i < qualities.length; i++) {
              if (descs[i]) descMap[qualities[i]] = descs[i];
            }
            self.qualityDescMap = descMap;
            if (!(self.selectedQuality > 0)) self.selectedQuality = self.availableQualities[0];
          }
          var finalQ = (self.selectedQuality > 0) ? self.selectedQuality : self.extractActualQuality(d, 0);
          var body = JSON.parse(JSON.stringify(baseBody));
          if (finalQ > 0) body.force_quality = finalQ;
          self.log('[Bili][fetchPlayableUrls][POST-2] body=' + JSON.stringify(body));
          self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
            method: 'POST', timeout: 20,
            headers: self.buildAuthHeaders({ 'Content-Type': 'application/json' }, cred1),
            body: JSON.stringify(body)
          }).then(function (res) {
            var raw = self.resText(res);
            self.log('[Bili][fetchPlayableUrls][POST-2] status=' + res.status + ' body=' + raw.substring(0, 600));
            if (res.ok) {
              var data = JSON.parse(raw);
              if (data && data.code === 1) {
                resolveFromPayload(data, finalQ);
                return;
              }
              if (finalQ > 0 && self.shouldRetryWithoutQuality(data, raw, res.status)) {
                self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
                  method: 'POST', timeout: 20,
                  headers: self.buildAuthHeaders({ 'Content-Type': 'application/json' }, cred1),
                  body: JSON.stringify(baseBody)
                }).then(function (r0) {
                  self.log('[Bili][fetchPlayableUrls][POST retry] status=' + r0.status + ' body=' + self.resText(r0).substring(0, 600));
                  if (!r0.ok) {
                    reject(new Error('HTTP ' + r0.status + ' (降级失败)'));
                    return;
                  }
                  var d0 = JSON.parse(self.resText(r0));
                  resolveFromPayload(d0, 0);
                }).catch(function (e0) { reject(e0); });
                return;
              }
              reject(new Error((data && data.error) || '无播放地址'));
              return;
            }
            reject(new Error('HTTP ' + res.status));
          }).catch(function (e) { reject(e); });
        }).catch(function (e1) {
          reject(e1);
        });
      });
    },

    cacheVideo: function (playAfter) {
      var self = this;
      if (self.cacheBusy) return;
      self.cacheBusy = true;
      self.videoUrl = '准备缓存...';

      Promise.resolve()
        .then(function () {
          self.ensureCacheDir();
          return self.fetchPlayableUrls();
        })
        .then(function (u) {
          self.log('[Bili][cache] urls v=' + (u.vurl || '').substring(0, 180) + ' a=' + (u.aurl || '').substring(0, 180));
          if (!u.vurl) throw new Error('视频地址为空');
          var ts = Date.now();
          var title = self.sanitizeName(self.currentVideo.title || self.currentVideo.bvid);
          var bvid = self.currentVideo.bvid || 'BV';
          var base = self.cacheBaseDir() + '/' + title + '_' + bvid + '_' + ts;
          var vPath = base + '_v.m4s';
          var aPath = base + '_a.m4s';
          var outPath = base + '.mp4';
          // 单路 MP4（无独立音轨）优先直存到最终文件
          if (!u.aurl && u.vurl.indexOf('.mp4') >= 0) {
            self.videoUrl = '检测到单路MP4，直接缓存...';
            return self.downloadWithRetry(u.vurl, outPath, '视频')
              .then(function () {
                return { outPath: outPath, vurl: u.vurl, aurl: '' };
              });
          }
          // 某些返回里 aurl 本身就是可播放 mp4，直接落盘
          if (u.aurl && u.aurl.indexOf('.mp4') >= 0) {
            self.videoUrl = '检测到可直存地址，直接缓存...';
            return self.downloadWithRetry(u.aurl, outPath, '视频')
              .then(function () {
                return { outPath: outPath, vurl: u.vurl, aurl: u.aurl };
              });
          }
          self.videoUrl = '开始下载视频流...';
          return self.downloadWithRetry(u.vurl, vPath, '视频流')
            .then(function () {
              if (!u.aurl) {
                self.videoUrl = '未提供独立音轨，直接缓存视频流';
                self.Shell.exec('cp -f "' + vPath + '" "' + outPath + '"');
                return { outPath: outPath, vurl: u.vurl, aurl: '' };
              }
              self.videoUrl = '开始下载音频流...';
              return self.downloadWithRetry(u.aurl, aPath, '音频流')
                .then(function () {
                  self.videoUrl = '正在合并音视频...';
                  var ff = 'ffmpeg -y -i "' + vPath + '" -i "' + aPath + '" -c copy -movflags +faststart "' + outPath + '"';
                  var r = self.Shell.exec(ff);
                  var out = (typeof r === 'object' ? (r.output || '') : String(r || ''));
                  self.log('[Bili][cache][ffmpeg] out=' + out.substring(0, 400));
                  if (/error|invalid|failed/i.test(out)) {
                    // 某些设备 ffmpeg 缺失或不支持时，降级为直存可播放地址
                    if (u.aurl && u.aurl.indexOf('.mp4') >= 0) {
                      self.videoUrl = 'ffmpeg 不可用，降级为直存...';
                      self.log('[Bili][cache][ffmpeg] fallback direct-save');
                      return self.downloadWithRetry(u.aurl, outPath, '视频')
                        .then(function () {
                          return { outPath: outPath, vurl: u.vurl, aurl: u.aurl };
                        });
                    }
                    throw new Error('ffmpeg 合并失败: ' + out.substring(0, 120));
                  }
                  return { outPath: outPath, vurl: u.vurl, aurl: u.aurl };
                });
            });
        })
        .then(function (ret) {
          if (!ret || !ret.outPath) throw new Error('缓存结果无文件路径');
          self.videoUrl = '缓存完成: ' + ret.outPath;
          self.saveWatchHistory(self.currentVideo, ret.outPath);
          if (playAfter) {
            // 与文件管理本地播放保持一致
            $falcon.navTo('tools_video', { path: ret.outPath });
          }
        })
        .then(function () {
          self.cacheBusy = false;
          self.clearCacheTimer();
        })
        .catch(function (e) {
          self.videoUrl = (e && e.message) ? e.message : String(e);
          self.cacheBusy = false;
          self.clearCacheTimer();
        });
    },

    cacheAndPlay: function () {
      this.cacheVideo(true);
    },

    getVideoUrl: function () {
      if (!this.Fetch || !this.currentVideo.bvid) return;
      var self = this;
      self.videoUrl = '获取中...';
      self.fetchPlayableUrls()
        .then(function (u) {
          if (!u || !u.vurl) throw new Error('无播放地址');
          self.videoUrl = '[' + (u.qualityLabel || '默认') + '] ' + u.vurl;
          self.saveWatchHistory(self.currentVideo, u.vurl);
          self.navToVideo(self.currentVideo.bvid, u.vurl, u.aurl || '');
        })
        .catch(function (err) {
          self.videoUrl = (err && err.message) ? err.message : String(err);
        });
    }
  },

  beforeDestroy: function () {
    this.stopPolling();
    this.clearCacheTimer();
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
  background-color: #2c2c2e;
}

.rl {
  font-size: 13px;
  font-weight: 500;
  color: #98989d;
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

.main-top {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding: 8px 10px 4px 10px;
}

.main-top-copy {
  flex: 1;
  padding-right: 8px;
}

.main-title {
  color: #f5f7fa;
  font-size: 16px;
  font-weight: 600;
}

.main-sub {
  color: #7c8591;
  font-size: 11px;
  margin-top: 2px;
  lines: 1;
  text-overflow: ellipsis;
}

.main-top-actions {
  flex-direction: row;
  align-items: center;
}

.mini-btn {
  min-width: 42px;
  height: 26px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 13px;
  background-color: #232a33;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
}

.mini-btn-accent {
  background-color: #0f3a5f;
}

.mini-btn-warm {
  background-color: #4c3417;
}

.mini-btn-t {
  color: #dce6ef;
  font-size: 11px;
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

/* 历史删除相关 */
.vc-del-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  background-color: #ff3b30;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  z-index: 5;
}
.vc-del-txt { color: #fff; font-size: 10px; font-weight: bold; }
.rb-danger { background-color: #2c1010; }
.rl-danger { color: #ff3b30; font-size: 11px; }

/* ===== 视频行（4列布局）===== */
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
  position: relative;
}

.vph {
  background-color: transparent;
}

.vi {
  width: 100%;
  height: 130px;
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
  margin-bottom: 2px;
}

.vs {
  color: #636366;
  font-size: 10px;
}

.vx {
  color: #9097a1;
  font-size: 10px;
  margin-top: 4px;
  lines: 2;
  text-overflow: ellipsis;
}

.vc-user {
  background-color: #1b222a;
}

.vc-bangumi {
  background-color: #271b1d;
}

/* ===== 弹窗遮罩 ===== */
.ov {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: #000000;
  z-index: 999;
  justify-content: center;
  align-items: center;
}

/* ===== 面板 ===== */
.pn {
  width: 345px;
  background-color: #1c1c1e;
  border-radius: 14px;
  padding: 16px;
}

.pn-sm {
  width: 252px;
}

.pn-lg {
  width: 370px;
}

.p-title {
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 8px;
  lines: 2;
  text-overflow: ellipsis;
}

.p-meta {
  color: #8e8e93;
  font-size: 12px;
  margin-bottom: 12px;
}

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

.pb-c {
  background-color: #0a84ff;
}

.pb-c2 {
  background-color: #1f6f4a;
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

.p-url {
  margin-top: 10px;
  background-color: #2c2c2e;
  padding: 8px;
  border-radius: 8px;
}

.p-url-t {
  color: #0a84ff;
  font-size: 11px;
  lines: 2;
  text-overflow: ellipsis;
}

/* ===== 二维码区 ===== */
.qr-zone {
  justify-content: center;
  align-items: center;
  margin-bottom: 12px;
  height: 110px;
  background-color: #2c2c2e;
  border-radius: 10px;
}

.qr-img {
  width: 90px;
  height: 90px;
  border-radius: 8px;
  background-color: #ffffff;
  margin-bottom: 6px;
}

.qr-st {
  font-size: 11px;
  text-align: center;
}

/* ===== 调试信息 ===== */
.p-quality-row { flex-direction: row; flex-wrap: wrap; margin-bottom: 10px; }
.q-btn { height: 24px; padding-left: 8px; padding-right: 8px; border-radius: 5px; justify-content: center; align-items: center; margin-right: 5px; margin-bottom: 4px; }
.q-btn:active { opacity: 0.7; }
.q-btn-t { color: #ffffff; font-size: 11px; font-weight: 500; }
.p-quality-hint { margin-bottom: 8px; }
.p-hint-t { color: #636366; font-size: 11px; }

.dbg {
  background-color: #2c2c2e;
  border-radius: 8px;
  padding: 6px;
  margin-bottom: 10px;
  max-height: 50px;
}

.dbg-t {
  color: #636366;
  font-size: 10px;
  lines: 4;
  text-overflow: ellipsis;
}

.bangumi-desc {
  color: #a8b0bb;
  font-size: 11px;
  lines: 4;
  text-overflow: ellipsis;
  margin-bottom: 10px;
}

.episode-scroll {
  height: 180px;
  background-color: #15181d;
  border-radius: 10px;
  padding: 6px;
  margin-bottom: 10px;
}

.episode-item {
  background-color: #20252d;
  border-radius: 8px;
  padding: 8px;
  margin-bottom: 6px;
}

.episode-title {
  color: #f3f6fa;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 3px;
  lines: 1;
  text-overflow: ellipsis;
}

.episode-sub {
  color: #7b8592;
  font-size: 10px;
  lines: 2;
  text-overflow: ellipsis;
}

/* ===== 粉色高亮 ===== */
.rb-active {
  background-color: #ff6b9d;
}
.rl-active {
  color: #ffffff;
}

/* ===== 搜索结果栏 ===== */
.search-bar {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
}
.search-kw {
  color: #7c8591;
  font-size: 12px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
  padding-right: 8px;
}
.search-actions {
  flex-direction: row;
  align-items: center;
}

/* ===== 主内容包裹 ===== */
.main-body {
  flex: 1;
}

/* ===== 清空历史按钮 ===== */
.clear-bar {
  background-color: #2c1010;
  border-radius: 8px;
  padding: 10px;
  justify-content: center;
  align-items: center;
  margin-bottom: 8px;
}
.clear-bar-t {
  color: #ff3b30;
  font-size: 13px;
  font-weight: 500;
}

/* ===== 我的页面 ===== */
.me-panel {
  flex: 1;
  padding: 20px 16px;
}
.me-name {
  color: #ffffff;
  font-size: 20px;
  font-weight: 600;
  margin-bottom: 6px;
}
.me-meta {
  color: #8e8e93;
  font-size: 13px;
  margin-bottom: 20px;
}
.me-actions {
  flex-direction: row;
  margin-bottom: 16px;
}
.me-entry-row {
  flex-direction: row;
  margin-top: 16px;
}
.me-entry-btn {
  flex: 1;
  background-color: #1c1c1e;
  border-radius: 10px;
  padding: 14px;
  justify-content: center;
  align-items: center;
  margin-right: 8px;
}
.me-entry-btn:last-child {
  margin-right: 0;
}
.me-entry-t {
  color: #dce6ef;
  font-size: 14px;
  font-weight: 500;
}
.pb-r {
  background-color: #3a1010;
}

/* ===== 收藏夹列表 ===== */
.fav-card {
  flex-direction: row;
  background-color: #1c1c1e;
  border-radius: 10px;
  padding: 10px;
  margin-bottom: 8px;
  align-items: center;
}
.fav-cover {
  width: 56px;
  height: 56px;
  border-radius: 8px;
  background-color: #2c2c2e;
  margin-right: 10px;
}
.fav-cover-empty {
  background-color: #2c2c2e;
}
.fav-info {
  flex: 1;
}
.fav-title {
  color: #f5f7fa;
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 4px;
  lines: 1;
  text-overflow: ellipsis;
}
.fav-count {
  color: #7c8591;
  font-size: 12px;
}
</style>
