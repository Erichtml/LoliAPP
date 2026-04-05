<template>
  <div class="app">
    <!-- ===== 左侧导航栏（已瘦身） ===== -->
    <div class="rail">
      <div v-if="!isLoggedIn" class="rb" :style="tbs('hot')" @click="goHot">
        <text class="rl" :style="tfs('hot')">热</text>
      </div>
      <div v-if="isLoggedIn" class="rb" :style="tbs('daily')" @click="goDaily">
        <text class="rl" :style="tfs('daily')">荐</text>
      </div>
      <div class="rb" :style="tbs('search')" @click="goSearch">
        <text class="rl" :style="tfs('search')">搜</text>
      </div>
      <!-- 合并：点藏展示用户歌单列表 -->
      <div v-if="isLoggedIn" class="rb" :style="tbs('fav')" @click="goFav">
        <text class="rl" :style="tfs('fav')">藏</text>
      </div>
      <div class="rb" :style="tbs('rank')" @click="goRank">
        <text class="rl" :style="tfs('rank')">榜</text>
      </div>
      <div class="rb" :style="tbs('history')" @click="goHistory">
        <text class="rl" :style="tfs('history')">历</text>
      </div>
      <div v-if="tab === 'history'" class="rb rb-hist-del" @click="clearListenHistory">
        <text class="rl rl-hist-del">清</text>
      </div>

      <div class="rail-sp"></div>

      <div v-if="nowPlaying.title" class="rb rb-now" @click="openNowPlaying">
        <text class="rl rl-now">[乐]</text>
      </div>
      <div class="rb" :style="loginBtnStyle" @click="onLoginBtnClick">
        <text class="rl" :style="loginTxtStyle">{{ loginChar }}</text>
      </div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <!-- ===== 主内容区 ===== -->
    <div class="main">
      <!-- 常规列表视图 (热、荐、搜、藏、榜、历史) -->
      <scroller v-if="tab !== 'playlist_detail'" class="scroll">
        <div v-if="songs.length === 0 && playlists.length === 0" class="empty">
          <text class="empty-txt">{{ tipText }}</text>
        </div>

        <!-- 歌单网格 -->
        <div v-if="playlists.length > 0">
          <div v-for="(row, ri) in playlistRows" :key="'pl' + ri" class="vrow">
            <div
              v-for="(pl, ci) in row" :key="'plc' + ci"
              class="vc"
              @click="onPlaylistClick(pl)"
            >
              <image class="vi" :src="pl.cover" mode="aspectFill"></image>
              <div class="vb">
                <text class="vt">{{ pl.title }}</text>
                <text class="va">{{ pl.creator || '' }}</text>
                <text class="vs">{{ pl.song_cnt ? pl.song_cnt + '首' : formatNum(pl.play_count || pl.listen_count || 0) + '次播放' }}</text>
              </div>
            </div>
            <div v-if="row.length <= 3" class="vc vph"></div>
            <div v-if="row.length <= 2" class="vc vph"></div>
            <div v-if="row.length <= 1" class="vc vph"></div>
          </div>
        </div>

        <!-- 歌曲列表 -->
        <div v-if="songs.length > 0">
          <div
            v-for="(s, si) in songs"
            :key="'s' + si"
            class="srow"
            @click="onSongClick(s)"
          >
            <div class="s-idx-wrap">
              <text class="s-idx" :style="si < 3 ? { color: '#ff9f0a' } : {}">{{ si + 1 }}</text>
            </div>
            <image class="s-cover" :src="s.cover" mode="aspectFill"></image>
            <div class="s-info">
              <text class="s-title" :style="nowPlaying.song_mid === s.song_mid ? { color: '#30d158' } : {}">{{ s.title }}</text>
              <text class="s-sub">{{ s.singer_text || '' }}{{ s.album_name ? ' · ' + s.album_name : '' }}</text>
            </div>
            <div class="s-dur">
              <text class="s-dur-t">{{ formatDur(s.duration) }}</text>
            </div>
            <div v-if="tab === 'history'" class="s-del-btn" @click.stop="deleteHistoryItem(s.song_mid)">
              <text class="s-del-txt">X</text>
            </div>
          </div>
        </div>
      </scroller>

      <!-- 歌单详情：左右分栏布局（全屏内嵌，不用弹窗） -->
      <div v-if="tab === 'playlist_detail'" class="detail-split">
        <!-- 左侧：歌曲列表 -->
        <scroller class="ds-left">
          <div v-if="playlistSongs.length === 0" class="empty">
            <text class="empty-txt">{{ isLoading ? '加载歌曲中...' : '暂无歌曲' }}</text>
          </div>
          <div v-for="(s, si) in playlistSongs" :key="'pls' + si" class="srow srow-sm" @click="onSongClick(s)">
            <div class="s-idx-wrap s-idx-sm">
              <text class="s-idx" :style="si < 3 ? { color: '#ff9f0a' } : {}">{{ si + 1 }}</text>
            </div>
            <div class="s-info">
              <text class="s-title s-title-sm" :style="nowPlaying.song_mid === s.song_mid ? { color: '#30d158' } : {}">{{ s.title }}</text>
              <text class="s-sub">{{ s.singer_text }}</text>
            </div>
          </div>
        </scroller>
        <!-- 右侧：歌单操作面板 -->
        <div class="ds-right">
          <image class="ds-cover" :src="playlistDetail.cover" mode="aspectFill"></image>
          <text class="ds-title">{{ playlistDetail.title }}</text>
          <text class="ds-meta">{{ playlistDetail.creator || '未知' }}</text>
          <text class="ds-meta">{{ playlistDetail.song_count || playlistSongs.length }} 首歌曲</text>
          <div class="ds-sp"></div>
          <div class="ds-btn ds-btn-w" @click="playAllPlaylist">
            <text class="ds-btn-t-dark">播放全部</text>
          </div>
          <div class="ds-btn ds-btn-g" @click="closePlaylistDetail">
            <text class="ds-btn-t">返回列表</text>
          </div>
        </div>
      </div>
    </div>
    <div v-if="showSongModal" class="ov" @click="eatEvent">
      <div class="pn">
        <div class="pm-head">
          <image v-if="currentSong.cover" class="pm-cover" :src="currentSong.cover" mode="aspectFill"></image>
          <div class="pm-info">
            <text class="p-title">{{ currentSong.title }}</text>
            <text class="p-meta">{{ currentSong.singer_text }}{{ currentSong.album_name ? ' · ' + currentSong.album_name : '' }}</text>
            <text class="p-meta">{{ currentSong.song_mid }} · {{ formatDur(currentSong.duration) }}</text>
          </div>
        </div>

        <div class="q-row">
          <div
            v-for="(q, _ki) in qualities"
            :key="q.key"
            class="q-btn"
            :style="selectedQuality === q.key ? { backgroundColor: '#ffffff' } : {}"
            @click="selectQuality(q.key)"
          >
            <text class="q-txt" :style="selectedQuality === q.key ? { color: '#000000' } : {}">{{ q.label }}</text>
          </div>
        </div>

        <div class="p-btns">
          <div class="pb pb-w" @click="playSong">
            <text class="pb-t pb-dark">播放</text>
          </div>
          <div class="pb pb-g" @click="downloadSong">
            <text class="pb-t">下载</text>
          </div>
          <div class="pb pb-g" @click="showLyric">
            <text class="pb-t">歌词</text>
          </div>
          <div class="pb pb-g" @click="closeSongModal">
            <text class="pb-t">关闭</text>
          </div>
        </div>

        <div v-if="songUrl || lyricText" class="p-url">
          <text v-if="songUrl && !lyricText" class="p-url-t">{{ songUrl }}</text>
          <text v-if="lyricText" class="p-lyric-t">{{ lyricText }}</text>
        </div>
      </div>
    </div>

    <!-- ===== 歌单详情已改为内嵌分栏布局，弹窗已移除 ===== -->

    <!-- ===== 正在播放弹窗 ===== -->
    <div v-if="showNowModal" class="ov" @click="eatEvent">
      <div class="pn">
        <div class="pm-head">
          <image v-if="nowPlaying.cover" class="pm-cover pm-cover-lg" :src="nowPlaying.cover" mode="aspectFill"></image>
          <div class="pm-info">
            <text class="p-title">{{ nowPlaying.title }}</text>
            <text class="p-meta">{{ nowPlaying.singer_text }}</text>
            <text class="p-meta">{{ nowPlaying.quality || '' }} · {{ formatDur(nowPlaying.duration) }}</text>
          </div>
        </div>
        <div class="p-btns">
          <div class="pb pb-w" @click="replayCurrent">
            <text class="pb-t pb-dark">重播</text>
          </div>
          <div v-if="playQueue.length > 1" class="pb pb-g" @click="playNext">
            <text class="pb-t">下一首</text>
          </div>
          <div class="pb pb-g" @click="showNowModal = false">
            <text class="pb-t">关闭</text>
          </div>
        </div>
        <div v-if="playQueue.length > 0" class="pq-wrap">
          <text class="pq-label">队列 ({{ playQueueIdx + 1 }}/{{ playQueue.length }})</text>
          <scroller class="pq-scroll">
            <div
              v-for="(qs, qi) in playQueue" :key="'q' + qi"
              class="pq-item"
              :style="qi === playQueueIdx ? { backgroundColor: '#2c2c2e' } : {}"
              @click="jumpToQueue(qi)"
            >
              <text class="pq-txt" :style="qi === playQueueIdx ? { color: '#30d158' } : {}">{{ qs.title }} - {{ qs.singer_text }}</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <!-- ===== 排行榜选择弹窗 ===== -->
    <div v-if="showRankModal" class="ov" @click="eatEvent">
      <div class="pn pn-sm">
        <text class="p-title">排行榜</text>
        <scroller class="rk-scroll">
          <div
            v-for="(rk, ri) in rankList" :key="'rk' + ri"
            class="rk-item"
            :style="selectedRank === rk.id ? { backgroundColor: '#2c2c2e' } : {}"
            @click="loadRank(rk.id, rk.name)"
          >
            <text class="rk-txt" :style="selectedRank === rk.id ? { color: '#ffffff' } : {}">{{ rk.name }}</text>
          </div>
        </scroller>
        <div class="p-btns">
          <div class="pb pb-g" @click="showRankModal = false">
            <text class="pb-t">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== 登录弹窗 ===== -->
    <div v-if="showLoginModal" class="ov" @click="eatEvent">
      <div class="pn pn-sm">
        <div v-if="!isLoggedIn">
          <text class="p-title">QQ音乐</text>
          <div v-if="qrLoading" class="qr-zone">
            <text class="empty-txt">生成中...</text>
          </div>
          <div v-else-if="qrBase64" class="qr-zone">
            <image class="qr-img" :src="qrBase64" mode="aspectFit"></image>
            <text class="qr-st" :style="{ color: qrStatusColor }">{{ qrStatusText }}</text>
          </div>
          <div v-else class="qr-zone">
            <text class="empty-txt">{{ qrError || '点击生成二维码' }}</text>
          </div>
          <div v-if="debugInfo" class="dbg">
            <text class="dbg-t">{{ debugInfo }}</text>
          </div>
          <div class="p-btns">
            <div class="pb pb-w" @click="generateQrCode">
              <text class="pb-t pb-dark">{{ qrBase64 ? '刷新' : '生成' }}</text>
            </div>
            <div class="pb pb-g" @click="closeLogin">
              <text class="pb-t">关闭</text>
            </div>
          </div>
        </div>
        <div v-else>
          <text class="p-title">{{ userInfo.nick || 'QQ音乐用户' }}</text>
          <text class="p-meta">QQ {{ userInfo.uin || '-' }}</text>
          <text class="p-meta">{{ userInfo.playlist_count || 0 }}个歌单 · {{ formatNum(userInfo.total_songs || 0) }}首歌曲</text>
          <div v-if="debugInfo" class="dbg">
            <text class="dbg-t">{{ debugInfo }}</text>
          </div>
          <div class="p-btns">
            <div class="pb pb-g" @click="testUserInfo">
              <text class="pb-t">验证</text>
            </div>
            <div class="pb pb-g" @click="doLogout">
              <text class="pb-t">退出</text>
            </div>
            <div class="pb pb-g" @click="closeLogin">
              <text class="pb-t">关闭</text>
            </div>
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
      bridge: null, Fetch: null, Dbase: null, shell: null,
      shellReady: false, baseUrl: DEFAULT_API_BASE,

      songs: [],
      playlists: [],
      isLoading: false,
      tipText: '...',
      tab: 'hot',
      keyword: '',

      showSongModal: false,
      currentSong: {},
      songUrl: '',
      lyricText: '',
      selectedQuality: '128',
      qualities: [
        { key: '128', label: '标准' },
        { key: '320', label: 'HQ' },
        { key: 'flac', label: '无损' },
        { key: 'ogg', label: 'OGG' }
      ],

      prevTab: 'hot',
      playlistDetail: {},
      playlistSongs: [],

      showNowModal: false,
      nowPlaying: {},
      playQueue: [],
      playQueueIdx: -1,

      showRankModal: false,
      selectedRank: 26,
      rankList: [
        { id: 26, name: '热歌榜' },
        { id: 27, name: '新歌榜' },
        { id: 4, name: '流行指数榜' },
        { id: 62, name: '飙升榜' },
        { id: 57, name: '电音榜' },
        { id: 28, name: '网络歌曲榜' },
        { id: 3, name: '欧美榜' },
        { id: 16, name: '韩国榜' }
      ],

      showLoginModal: false,
      isLoggedIn: false,
      credentials: null,
      userInfo: {},
      debugInfo: '',
      qrLoading: false,
      qrBase64: '',
      qrsig: '',
      ptqrtoken: '',
      qrError: '',
      qrStatusText: '',
      qrStatusColor: '#636366',
      pollTimer: null,

      currentPage: 1,
      favPage: 1
    };
  },

  computed: {
    statusColor: function () {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    },

    playlistRows: function () {
      var rows = [];
      for (var i = 0; i < this.playlists.length; i += 4) {
        var row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        if (i + 3 < this.playlists.length) row.push(this.playlists[i + 3]);
        rows.push(row);
      }
      return rows;
    },

    loginChar: function () {
      if (this.isLoggedIn && this.userInfo && this.userInfo.nick) {
        return this.userInfo.nick.substring(0, 1);
      }
      return '登';
    },
    loginBtnStyle: function () {
      return { backgroundColor: this.isLoggedIn ? '#ffffff' : '#2c2c2e' };
    },
    loginTxtStyle: function () {
      return { color: this.isLoggedIn ? '#000000' : '#636366' };
    }
  },

  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
      setTimeout(function () {
        self.loadCredentials();
        if (self.isLoggedIn) {
          self.tab = 'daily';
          self.getDailyRecommend();
        } else {
          self.tab = 'hot';
          self.getHot();
        }
      }, 300);
    }, 600);
  },

  methods: {
    onShow: function () {
      this.applyApiBaseConfig();
    },

    applyApiBaseConfig: function () {
      this.baseUrl = loadApiBase(this.Dbase);
    },

    tbs: function (t) {
      var active = (this.tab === 'playlist_detail') ? this.prevTab : this.tab;
      return { backgroundColor: active === t ? '#ffffff' : '#2c2c2e' };
    },
    tfs: function (t) {
      var active = (this.tab === 'playlist_detail') ? this.prevTab : this.tab;
      return { color: active === t ? '#000000' : '#636366' };
    },
    eatEvent: function () {},

    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatDur: function (sec) {
      if (!sec) return '0:00';
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return m + ':' + (s < 10 ? '0' : '') + s;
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

    // ===== 导航 =====
    goHot: function () { this.tab = 'hot'; this.playlists = []; this.getHot(); },
    goDaily: function () { this.tab = 'daily'; this.playlists = []; this.getDailyRecommend(); },
    goSearch: function () { this.tab = 'search'; this.openKeyboardForSearch(); },
    goRank: function () { this.showRankModal = true; },
    goHistory: function () { this.tab = 'history'; this.playlists = []; this.loadHistory(); },

    /* 合并后的歌单列表 */
    goFav: function () {
      this.tab = 'fav';
      this.songs = [];
      this.getUserPlaylists();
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
          if (M.Shell) {
            this.shell = M.Shell;
            this.shellReady = true;
          }
          this.applyApiBaseConfig();
        }
        this.log('[Music][initBridge] Fetch=' + !!this.Fetch + ' Dbase=' + !!this.Dbase + ' Shell=' + this.shellReady + ' baseUrl=' + this.baseUrl);
      } catch (e) { this.log('[Music][initBridge] error=' + e); }
    },

    // ===== 凭据管理 =====
    loadCredentials: function () {
      if (!this.Dbase) { this.log('[Music][loadCredentials] Dbase not ready'); return; }
      try {
        var c = this.Dbase.read('qqmusic_credentials');
        this.log('[Music][loadCredentials] raw=' + JSON.stringify(c));
        if (c && c.music_key) {
          this.credentials = c;
          this.isLoggedIn = true;
          this.log('[Music][loadCredentials] loaded, music_key=' + c.music_key.substring(0, 8) + '...');
          this.softVerify();
        } else {
          this.log('[Music][loadCredentials] no valid credentials');
        }
      } catch (e) { this.log('[Music][loadCredentials] error=' + e); }
    },
    saveCredentials: function (c) {
      this.credentials = c;
      this.isLoggedIn = true;
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_credentials', c); } catch (e) {}
      }
    },
    clearCredentials: function () {
      this.credentials = null;
      this.isLoggedIn = false;
      this.userInfo = {};
      this.debugInfo = '';
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_credentials', null); } catch (e) {}
      }
    },

    // ===== 用户验证 =====
    softVerify: function () {
      if (!this.Fetch || !this.credentials) return;
      var self = this;
      self.debugInfo = '验证中...';
      var p = self.Fetch.fetch(self.baseUrl + '/music/user/info', {
        method: 'POST', timeout: 10,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(self.credentials)
      });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data && data.data.is_login) {
            self.userInfo = data.data;
            self.isLoggedIn = true;
            self.debugInfo = '';
          } else {
            self.isLoggedIn = false;
            self.userInfo = {};
            self.debugInfo = data.error || '凭据无效';
          }
        } catch (e) {
          self.isLoggedIn = false;
          self.debugInfo = '解析失败';
        }
      }).catch(function (err) {
        self.debugInfo = err.message || String(err);
      });
    },
    testUserInfo: function () { this.debugInfo = '验证中...'; this.softVerify(); },

    // ===== 登录弹窗 =====
    onLoginBtnClick: function () {
      this.showLoginModal = true;
      if (!this.isLoggedIn && !this.qrBase64) this.generateQrCode();
    },
    closeLogin: function () { this.showLoginModal = false; this.stopPolling(); },
    doLogout: function () {
      this.clearCredentials();
      this.showLoginModal = false;
      this.tab = 'hot';
      this.getHot();
    },

    // ===== 二维码登录 =====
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

      var p = self.Fetch.fetch(self.baseUrl + '/music/login/qrcode/generate', {
        method: 'GET', timeout: 10
      });

      p.then(function (res) {
        self.qrLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.qrsig = data.data.qrsig || '';
            self.ptqrtoken = data.data.ptqrtoken || '';
            self.qrBase64 = data.data.qrcode_base64 || '';
            if (!self.qrBase64) {
              self.qrError = '二维码图片为空';
            } else {
              self.qrStatusText = '请用QQ扫码';
              self.qrStatusColor = '#0a84ff';
              self.startPolling();
            }
          } else {
            self.qrError = data.error || '生成失败';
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
      if (!this.Fetch || !this.qrsig || !this.ptqrtoken) return;
      var self = this;
      var url = self.baseUrl + '/music/login/qrcode/poll'
        + '?qrsig=' + encodeURIComponent(self.qrsig)
        + '&ptqrtoken=' + encodeURIComponent(self.ptqrtoken);

      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15 });

      p.then(function (res) {
        var raw = '';
        try { raw = self.resText(res); } catch (e) { raw = ''; }

        if (!res.ok) {
          self.qrStatusText = '轮询失败 HTTP ' + (res.status || '?');
          self.qrStatusColor = '#ff453a';
          self.debugInfo = (raw || '').substring(0, 120);
          return;
        }

        var data;
        try { data = JSON.parse(raw); } catch (e) {
          self.qrStatusText = '响应解析失败';
          self.qrStatusColor = '#ff453a';
          self.debugInfo = (raw || '').substring(0, 120);
          return;
        }

        if (data.code !== 1 || !data.data) {
          self.qrStatusText = data.error || '后端返回异常';
          self.qrStatusColor = '#ff453a';
          self.debugInfo = JSON.stringify(data).substring(0, 150);
          return;
        }

        var d = data.data;

        if (d.status === 'waiting') {
          self.qrStatusText = '等待扫码';
          self.qrStatusColor = '#636366';
        } else if (d.status === 'scanned') {
          self.qrStatusText = '已扫码，请确认';
          self.qrStatusColor = '#ff9f0a';
        } else if (d.status === 'expired') {
          self.qrStatusText = '已过期';
          self.qrStatusColor = '#ff453a';
          self.stopPolling();
        } else if (d.status === 'success') {
          self.stopPolling();
          if (d.credentials && d.credentials.music_key) {
            self.saveCredentials(d.credentials);
            self.qrStatusText = '登录成功';
            self.qrStatusColor = '#30d158';
            self.debugInfo = '';
            setTimeout(function () {
              self.softVerify();
              self.showLoginModal = false;
              self.tab = 'daily';
              self.getDailyRecommend();
            }, 500);
          } else {
            self.qrStatusText = d.message || '获取凭据失败';
            self.qrStatusColor = '#ff453a';
            self.debugInfo = JSON.stringify(d).substring(0, 200);
          }
        } else {
          self.qrStatusText = d.message || ('状态: ' + d.status);
          self.qrStatusColor = '#ff9f0a';
          self.debugInfo = JSON.stringify(d).substring(0, 300);
        }
      }).catch(function (err) {
        self.qrStatusText = '网络异常';
        self.qrStatusColor = '#ff453a';
        self.debugInfo = (err && err.message) ? err.message : String(err);
      });
    },

    // ===== 公开接口 =====

    getHot: function () {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.songs = [];
      self.keyword = '';
      self.tipText = '加载中...';

      var hotUrl = self.baseUrl + '/music/hot?limit=30';
      self.log('[Music][getHot] url=' + hotUrl + ' credentials=' + JSON.stringify(self.credentials));
      var p = self.Fetch.fetch(hotUrl, { method: 'GET', timeout: 15 });

      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Music][getHot] status=' + res.status + ' body=' + raw.substring(0, 200));
        if (res.ok) {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '暂无热门';
          } else {
            self.tipText = data.error || '加载失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.log('[Music][getHot] error=' + (err.message || String(err)));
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
        self.keyword = kw;
        if (kw && kw.trim && kw.trim().length > 0) self.doSearch();
      };
      $falcon.on('tools_keyboard', handler);
    },

    doSearch: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.songs = [];
      self.playlists = [];
      self.tipText = '搜索中...';

      var body = { keyword: self.keyword, page: 1, page_size: 30 };
      if (self.credentials) Object.assign(body, self.credentials);
      self.log('[Music][doSearch] url=' + self.baseUrl + '/music/search' + ' body=' + JSON.stringify(body));

      var p = self.Fetch.fetch(self.baseUrl + '/music/search', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Music][doSearch] status=' + res.status + ' body=' + raw.substring(0, 300));
        if (res.ok) {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '未找到 "' + self.keyword + '"';
          } else {
            self.tipText = data.error || '搜索失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.log('[Music][doSearch] error=' + (err.message || String(err)));
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    loadRank: function (topId, name) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.selectedRank = topId;
      self.showRankModal = false;
      self.tab = 'rank';
      self.isLoading = true;
      self.songs = [];
      self.playlists = [];
      self.tipText = '加载 ' + name + '...';

      var p = self.Fetch.fetch(
        self.baseUrl + '/music/toplist?top_id=' + topId + '&num=50',
        { method: 'GET', timeout: 15 }
      );

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '暂无数据';
          } else {
            self.tipText = data.error || '加载失败';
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

    // ===== 需要登录的接口 =====

    getDailyRecommend: function () {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.tipText = '请先登录';
        this.onLoginBtnClick();
        return;
      }
      var self = this;
      self.isLoading = true;
      self.songs = [];
      self.playlists = [];
      self.tipText = '加载推荐...';

      var recBody = Object.assign({}, self.credentials);
      self.log('[Music][getDailyRecommend] body=' + JSON.stringify(recBody));
      var p = self.Fetch.fetch(self.baseUrl + '/music/recommend/songs', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recBody)
      });

      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Music][getDailyRecommend] status=' + res.status + ' body=' + raw.substring(0, 300));
        if (res.ok) {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '暂无推荐';
          } else {
            self.tipText = data.error || '获取失败';
          }
        } else {
          try {
            var errData = JSON.parse(raw);
            self.tipText = errData.error || ('HTTP ' + res.status);
          } catch (e) { self.tipText = 'HTTP ' + res.status; }
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    /* 获取用户歌单列表 */
    getUserPlaylists: function () {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.tipText = '请先登录';
        this.onLoginBtnClick();
        return;
      }
      var self = this;
      self.isLoading = true;
      self.playlists = [];
      self.songs = [];
      self.tipText = '加载歌单...';

      var p = self.Fetch.fetch(self.baseUrl + '/music/user/playlists', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(self.credentials)
      });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var items = data.data.playlists || [];
            var hostname = data.data.hostname || '';
            self.playlists = items.map(function (item) {
              return {
                playlist_id: item.tid,
                dir_id: item.dir_id,
                title: item.diss_name,
                cover: item.diss_cover || '',
                creator: hostname,
                song_cnt: item.song_cnt,
                play_count: item.listen_num || 0
              };
            });
            if (!self.playlists.length) self.tipText = '暂无歌单';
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

    // ===== 歌曲操作 =====
    onSongClick: function (s) {
      if (this.showSongModal || this.showLoginModal) return;
      this.currentSong = s;
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },
    closeSongModal: function () { this.showSongModal = false; this.lyricText = ''; },
    selectQuality: function (q) { this.selectedQuality = q; },

    // 触发实际播放（本地文件路径或远程 URL 均可）
    _doPlay: function (playUrl, isLocal) {
      var self = this;
      self.songUrl = isLocal ? ('本地: ' + playUrl) : playUrl;

      self.nowPlaying = {
        song_mid: self.currentSong.song_mid,
        title: self.currentSong.title,
        singer_text: self.currentSong.singer_text,
        cover: self.currentSong.cover,
        duration: self.currentSong.duration,
        quality: 'SQ',
        play_url: playUrl
      };

      self.saveListenHistory(self.currentSong, playUrl);

      try {
        if (self.Dbase) {
          try {
            var pending = {
              id: self.currentSong.song_mid || playUrl,
              name: (self.currentSong.title || '') + (self.currentSong.singer_text ? (' - ' + self.currentSong.singer_text) : ''),
              url: playUrl,
              cover: self.currentSong.cover || '',
              ts: Date.now()
            };
            self.Dbase.write('apps_music_pending', pending);
          } catch (e) {}
        }
        var vid = self.bridge && self.bridge.Video;
        if (vid && typeof vid.playAudio === 'function') {
          try { vid.stopAudio(); } catch (e2) {}
          vid.playAudio(playUrl);
        }
        if (self.$page && typeof self.$page.finish === 'function') {
          self.$page.finish();
        }
      } catch (e) {}
    },

    playSong: function () {
      if (!this.Fetch || !this.currentSong.song_mid) return;
      var self = this;
      self.songUrl = '获取 SQ 地址...';

      // 始终以 SQ 音质获取播放地址
      var body = {
        song_mid: self.currentSong.song_mid,
        quality: 'SQ'
      };
      if (self.credentials && self.credentials.music_key) {
        body.music_key = self.credentials.music_key;
        body.music_id  = self.credentials.music_id;
        body.qq_number = self.credentials.qq_number;
        body.openid    = self.credentials.openid;
      }

      self.Fetch.fetch(self.baseUrl + '/music/song/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) { self.songUrl = 'HTTP ' + res.status; return; }
        var data;
        try { data = JSON.parse(self.resText(res)); } catch (e) { self.songUrl = '响应解析失败'; return; }

        if (!data || data.code !== 1 || !data.data || !data.data.play_url) {
          self.songUrl = (data && data.data && !data.data.has_url)
            ? '需要VIP或该音质不可用'
            : (data && data.error ? data.error : '无播放地址');
          return;
        }

        var remoteUrl = data.data.play_url;

        // 若无 downloadToFile，直接用远程 URL 播放
        if (!self.Fetch || typeof self.Fetch.downloadToFile !== 'function') {
          self._doPlay(remoteUrl, false);
          return;
        }

        // ------- 先缓存到 /tmp/loli/music-tmp/ 再播放 -------
        var tmpDir  = '/tmp/loli/music-tmp';
        var tmpFile = tmpDir + '/' + self.currentSong.song_mid + '.' + self.getExtFromUrl(remoteUrl);

        var startCache = function () {
          self.songUrl = '缓存中(0%)...';
          var handle = self.Fetch.downloadToFile(remoteUrl, tmpFile, { timeout: 120 });
          var timer = setInterval(function () {
            try {
              var events = handle.poll();
              for (var i = 0; i < events.length; i++) {
                var evt = events[i];
                if (evt.type === 'progress') {
                  if (evt.total > 0) {
                    var pct = Math.floor(evt.downloaded / evt.total * 100);
                    self.songUrl = '缓存中(' + pct + '%)...';
                  } else {
                    var kb = Math.floor(evt.downloaded / 1024);
                    self.songUrl = '缓存中(' + kb + 'KB)...';
                  }
                } else if (evt.type === 'done') {
                  clearInterval(timer);
                  handle.destroy();
                  self._doPlay(tmpFile, true);
                } else if (evt.type === 'error') {
                  clearInterval(timer);
                  handle.destroy();
                  // 缓存失败，退回远程 URL 直接播放
                  self.songUrl = '缓存失败，直接播放: ' + (evt.error || '');
                  self._doPlay(remoteUrl, false);
                }
              }
              if (handle.isFinished()) {
                clearInterval(timer);
                handle.destroy();
              }
            } catch (e) {
              clearInterval(timer);
              self.songUrl = '缓存异常，直接播放';
              self._doPlay(remoteUrl, false);
            }
          }, 500);
        };

        // 确保目录存在
        if (self.shellReady) {
          self.asyncRunShell('mkdir -p "' + tmpDir + '"').then(startCache);
        } else {
          startCache();
        }
      }).catch(function (err) {
        self.songUrl = err.message || String(err);
      });
    },


    showLyric: function () {
      if (!this.Fetch || !this.currentSong.song_mid) return;
      var self = this;
      self.lyricText = '加载歌词...';
      self.songUrl = '';

      var p = self.Fetch.fetch(
        self.baseUrl + '/music/lyric/' + self.currentSong.song_mid,
        { method: 'GET', timeout: 10 }
      );

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.lyric) {
            var raw = data.data.lyric;
            var lines = raw.split('\n');
            var clean = [];
            for (var i = 0; i < lines.length && clean.length < 20; i++) {
              var line = lines[i].replace(/\[\d+:\d+\.\d+\]/g, '').trim();
              if (line) clean.push(line);
            }
            self.lyricText = clean.join('\n');
          } else {
            self.lyricText = '暂无歌词';
          }
        } else {
          self.lyricText = '获取失败';
        }
      }).catch(function (err) {
        self.lyricText = err.message || String(err);
      });
    },

    // ===== 下载 =====
    asyncRunShell: function (cmd) {
      if (!this.shellReady) return Promise.resolve({ code: -1, output: 'Shell not ready' });
      try {
        var res = this.shell.exec(cmd);
        if (res && typeof res.then === 'function') {
          return res.then(function (r) {
            return { code: r.code || 0, output: typeof r === 'string' ? r : (r.output || '') };
          });
        }
        return Promise.resolve({ code: res.code || 0, output: typeof res === 'string' ? res : (res.output || '') });
      } catch (e) { return Promise.resolve({ code: -1, output: e.message || String(e) }); }
    },
    log: function (msg) {
      var line = new Date().toISOString() + ' ' + msg + '\n';
      if (this.shellReady) {
        var escaped = line.replace(/'/g, "'\\''");
        this.shell.exec("mkdir -p /userdisk/loli && printf '%s' '" + escaped + "' >> /userdisk/loli/network.log");
      }
      console.log(msg);
    },
    getSafeName: function (title, singer) {
      var base = (title || '') + (singer ? (' - ' + singer) : '');
      return base.replace(/[\\/:*?"<>|'&$;`]+/g, '_').replace(/\s+/g, ' ').trim().substring(0, 80) || '未命名';
    },
    getExtFromUrl: function (url) {
      try {
        var u = url.split('?')[0].split('#')[0];
        var idx = u.lastIndexOf('.');
        if (idx > 0) { var ext = u.substring(idx + 1).toLowerCase(); if (ext.length >= 2 && ext.length <= 5) return ext; }
      } catch (e) {} return 'mp3';
    },
    downloadSong: function () {
      if (!this.currentSong || !this.currentSong.song_mid) return;
      // 优先使用 Fetch.downloadToFile，退化到 Shell
      if (this.Fetch && typeof this.Fetch.downloadToFile === 'function') {
        this.downloadSongNative();
        return;
      }
      if (!this.shellReady) { this.songUrl = '下载不可用（无 Shell/downloadToFile）'; return; }
      var self = this;
      var ensureUrl = function () {
        if (self.songUrl && /^https?:\/\//.test(self.songUrl)) return Promise.resolve(self.songUrl);
        var body = { song_mid: self.currentSong.song_mid, quality: self.selectedQuality };
        if (self.credentials) Object.assign(body, self.credentials);
        return new Promise(function (resolve) {
          self.Fetch.fetch(self.baseUrl + '/music/song/url', {
            method: 'POST', timeout: 15,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          }).then(function (res) {
            if (res.ok) { var data = JSON.parse(self.resText(res)); resolve(data.data && data.data.play_url ? data.data.play_url : ''); }
            else resolve('');
          }).catch(function () { resolve(''); });
        });
      };
      self.songUrl = '获取地址并准备下载...';
      ensureUrl().then(function (url) {
        if (!url) { self.songUrl = '无播放地址，无法下载'; return; }
        self.songUrl = '正在下载...';
        var dir = '/userdisk/Music/loli';
        var fileNameBase = self.getSafeName(self.currentSong.title, self.currentSong.singer_text);
        var dest = dir + '/' + fileNameBase + '.' + self.getExtFromUrl(url);
        self.asyncRunShell('mkdir -p "' + dir + '"').then(function () {
          var dCmd = 'sh -c \'curl -L -k -s --retry 3 --connect-timeout 10 -o "' + dest + '" "' + url + '" || wget -q -t 3 -T 15 -O "' + dest + '" "' + url + '"; if [ -s "' + dest + '" ]; then echo "DL_SUCCESS"; else rm -f "' + dest + '"; echo "DL_FAILED"; fi\'';
          self.asyncRunShell(dCmd).then(function (r) {
            var out = r.output || '';
            if (out.indexOf('DL_SUCCESS') > -1) {
              self.songUrl = '下载成功: ' + dest;
              self.downloadLyric(dir, fileNameBase);
            } else {
              self.songUrl = '下载失败，文件不完整或网络超时';
            }
          });
        });
      });
    },

    // 使用 Fetch.downloadToFile 原生 API 下载，通过 poll() 拉取进度，不阻塞 JS 线程
    downloadSongNative: function () {
      var self = this;
      var body = { song_mid: self.currentSong.song_mid, quality: self.selectedQuality };
      if (self.credentials) Object.assign(body, self.credentials);
      self.songUrl = '获取地址中...';

      self.Fetch.fetch(self.baseUrl + '/music/song/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) { self.songUrl = 'HTTP ' + res.status; return; }
        var data;
        try { data = JSON.parse(self.resText(res)); } catch (e) { self.songUrl = '响应解析失败'; return; }
        if (!data || data.code !== 1 || !data.data || !data.data.play_url) {
          self.songUrl = data && data.error ? data.error : '无播放地址，无法下载';
          return;
        }
        var url = data.data.play_url;
        var dir = '/userdisk/Music/loli';
        var fileNameBase = self.getSafeName(self.currentSong.title, self.currentSong.singer_text);
        var dest = dir + '/' + fileNameBase + '.' + self.getExtFromUrl(url);

        // 先确保目录存在（如果 Shell 可用则先 mkdir，否则直接开始下载）
        var startDownload = function () {
          self.songUrl = '下载中(0%)...';
          var handle = self.Fetch.downloadToFile(url, dest, { timeout: 300 });
          var timer = setInterval(function () {
            try {
              var events = handle.poll();
              for (var i = 0; i < events.length; i++) {
                var evt = events[i];
                if (evt.type === 'progress') {
                  if (evt.total > 0) {
                    var pct = Math.floor(evt.downloaded / evt.total * 100);
                    self.songUrl = '下载中(' + pct + '%)...';
                  } else {
                    var kb = Math.floor(evt.downloaded / 1024);
                    self.songUrl = '下载中(' + kb + 'KB)...';
                  }
                } else if (evt.type === 'done') {
                  clearInterval(timer);
                  handle.destroy();
                  self.songUrl = '下载成功: ' + dest;
                  self.downloadLyric(dir, fileNameBase);
                } else if (evt.type === 'error') {
                  clearInterval(timer);
                  handle.destroy();
                  self.songUrl = '下载失败: ' + (evt.error || '未知错误');
                }
              }
              if (handle.isFinished()) {
                clearInterval(timer);
                handle.destroy();
              }
            } catch (e) {
              clearInterval(timer);
              self.songUrl = '下载异常: ' + (e.message || String(e));
            }
          }, 500);
        };

        if (self.shellReady) {
          self.asyncRunShell('mkdir -p "' + dir + '"').then(startDownload);
        } else {
          startDownload();
        }
      }).catch(function (err) {
        self.songUrl = '获取地址失败: ' + (err.message || String(err));
      });
    },

    downloadLyric: function (dir, fileNameBase) {
      if (!this.currentSong || !this.currentSong.song_mid) return;
      var self = this;
      var lrcPath = dir + '/' + fileNameBase + '.lrc';
      self.Fetch.fetch(self.baseUrl + '/music/lyric/' + self.currentSong.song_mid, { method: 'GET', timeout: 10 }).then(function(res) {
         if (res.ok) {
           var data = null;
           try { data = JSON.parse(self.resText(res)); } catch(e){}
           if (data && data.code === 1 && data.data && data.data.lyric) {
             var raw = data.data.lyric;
             var b64Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
             var utf8 = unescape(encodeURIComponent(raw));
             var b64 = '';
             for (var i=0; i<utf8.length; i+=3) {
               var c1 = utf8.charCodeAt(i);
               var c2 = i+1<utf8.length ? utf8.charCodeAt(i+1) : NaN;
               var c3 = i+2<utf8.length ? utf8.charCodeAt(i+2) : NaN;
               var e1 = c1 >> 2;
               var e2 = ((c1 & 3) << 4) | (isNaN(c2) ? 0 : (c2 >> 4));
               var e3 = isNaN(c2) ? 64 : (((c2 & 15) << 2) | (isNaN(c3) ? 0 : (c3 >> 6)));
               var e4 = isNaN(c3) ? 64 : (c3 & 63);
               b64 += b64Chars.charAt(e1) + b64Chars.charAt(e2) + (isNaN(c2)?'=':b64Chars.charAt(e3)) + (isNaN(c3)?'=':b64Chars.charAt(e4));
             }
             self.asyncRunShell('echo "' + b64 + '" | base64 -d > "' + lrcPath + '"');
           }
         }
      });
    },

    // ===== 歌单操作 =====

    /* 点击歌单：切换到内嵌分栏详情视图 */
    onPlaylistClick: function (pl) {
      if (!this.Fetch) return;
      var self = this;

      // 记录上一个 tab，返回时恢复
      self.prevTab = (self.tab === 'playlist_detail') ? self.prevTab : self.tab;
      self.tab = 'playlist_detail';
      self.isLoading = true;

      self.playlistDetail = {
        title: pl.title,
        cover: pl.cover,
        creator: pl.creator,
        song_count: pl.song_cnt || 0
      };
      self.playlistSongs = [];

      // 我喜欢走收藏接口，num=1000 加载全量
      if (pl.dir_id === 201 && self.credentials && self.credentials.music_key) {
        var body = JSON.parse(JSON.stringify(self.credentials));
        body.page = 1;
        body.num = 1000;

        self.Fetch.fetch(self.baseUrl + '/music/user/favorites', {
          method: 'POST', timeout: 20,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (res) {
          self.isLoading = false;
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data) {
              self.playlistSongs = data.data.songs || [];
              self.playlistDetail.song_count = data.data.total || self.playlistSongs.length;
            }
          }
        }).catch(function () { self.isLoading = false; });
        return;
      }

      var pid = pl.playlist_id || pl.tid;
      if (!pid) { self.isLoading = false; return; }

      self.Fetch.fetch(
        self.baseUrl + '/music/playlist/' + pid + '?num=1000',
        { method: 'GET', timeout: 15 }
      ).then(function (res) {
        self.isLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.playlistDetail = {
              title: data.data.title || pl.title,
              cover: data.data.cover || pl.cover,
              creator: data.data.creator || pl.creator,
              song_count: data.data.song_count || 0
            };
            self.playlistSongs = data.data.songs || [];
          }
        }
      }).catch(function () { self.isLoading = false; });
    },

    closePlaylistDetail: function () {
      this.tab = this.prevTab;
      this.playlistSongs = [];
    },

    playAllPlaylist: function () {
      if (this.playlistSongs.length === 0) return;
      this.playQueue = this.playlistSongs.slice();
      this.playQueueIdx = 0;
      this.currentSong = this.playQueue[0];
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },

    // ===== 正在播放 =====
    openNowPlaying: function () {
      if (!this.nowPlaying.title) return;
      this.showNowModal = true;
    },
    replayCurrent: function () {
      if (!this.nowPlaying.play_url) return;
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.trigger === 'function') {
          var t = this.nowPlaying.title || '';
          var s = this.nowPlaying.singer_text || '';
          var name = t + (s ? (' - ' + s) : '');
          $falcon.trigger('apps_music', {
            action: 'play',
            song: {
              id: this.nowPlaying.song_mid || this.nowPlaying.play_url,
              name: name || t || '音乐',
              url: this.nowPlaying.play_url,
              cover: this.nowPlaying.cover || ''
            }
          });
        }
        if (this.Dbase) {
          try {
            var pending = {
              id: this.nowPlaying.song_mid || this.nowPlaying.play_url,
              name: (this.nowPlaying.title || '') + (this.nowPlaying.singer_text ? (' - ' + this.nowPlaying.singer_text) : ''),
              url: this.nowPlaying.play_url,
              cover: this.nowPlaying.cover || '',
              ts: Date.now()
            };
            this.Dbase.write('apps_music_pending', pending);
          } catch (e) {}
        }
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        }
      } catch (e) {}
    },
    playNext: function () {
      if (this.playQueue.length === 0) return;
      this.playQueueIdx = (this.playQueueIdx + 1) % this.playQueue.length;
      this.currentSong = this.playQueue[this.playQueueIdx];
      this.showNowModal = false;
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },
    jumpToQueue: function (idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      this.playQueueIdx = idx;
      this.currentSong = this.playQueue[idx];
      this.showNowModal = false;
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },

    // ===== 历史记录 =====
    saveListenHistory: function (s, url) {
      if (!this.Dbase || !s) return;
      try {
        var key = 'qqmusic_listen_history';
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var mid = s.song_mid || '';
        if (mid) {
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].song_mid === mid) { list.splice(i, 1); break; }
          }
        }
        list.unshift({
          song_mid: mid, title: s.title || '', singer_text: s.singer_text || '',
          cover: s.cover || '', album_name: s.album_name || '',
          duration: s.duration || 0, play_url: url || '', time: Date.now()
        });
        if (list.length > 300) list = list.slice(0, 300);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    clearListenHistory: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('qqmusic_listen_history', []);
        this.songs = [];
        this.tipText = '历史已清空';
      } catch (e) {}
    },

    deleteHistoryItem: function (song_mid) {
      if (!this.Dbase) return;
      try {
        var list = this.Dbase.read('qqmusic_listen_history');
        if (!Array.isArray(list)) return;
        list = list.filter(function(item) { return item.song_mid !== song_mid; });
        this.Dbase.write('qqmusic_listen_history', list);
        this.songs = this.songs.filter(function(s) { return s.song_mid !== song_mid; });
      } catch (e) {}
    },

    loadHistory: function () {
      if (!this.Dbase) {
        this.tipText = '无历史记录';
        this.songs = [];
        return;
      }
      try {
        var list = this.Dbase.read('qqmusic_listen_history');
        if (!Array.isArray(list) || list.length === 0) {
          this.tipText = '无历史记录';
          this.songs = [];
          return;
        }
        this.songs = list.map(function (item) {
          return {
            song_mid: item.song_mid,
            title: item.title,
            singer_text: item.singer_text,
            cover: item.cover,
            album_name: item.album_name,
            duration: item.duration
          };
        });
        this.tipText = '';
      } catch (e) {
        this.tipText = '读取失败';
        this.songs = [];
      }
    }
  },

  beforeDestroy: function () {
    this.stopPolling();
  }
};
</script>

<style scoped>
.app {
  width: 640px;
  height: 260px;
  background-color: #000000;
  flex-direction: row;
  padding: 4px;
}

/* ===== 导航栏（缩窄+按钮缩小） ===== */
.rail {
  width: 50px;
  background-color: #1c1c1e;
  border-radius: 10px;
  margin-right: 5px;
  padding: 6px 3px;
  align-items: center;
}
.rb {
  width: 44px;
  height: 32px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-bottom: 3px;
}
.rb-now {
  background-color: #1a3a1a;
  margin-bottom: 3px;
}
.rl {
  font-size: 12px;
  font-weight: 500;
}
.rl-now {
  color: #30d158;
  font-size: 14px;
}
.rail-sp {
  flex: 1;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  margin-top: 4px;
}

/* ===== 主内容 ===== */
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

/* ===== 歌单网格（4列） ===== */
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

/* ===== 歌曲列表行 ===== */
.srow {
  flex-direction: row;
  align-items: center;
  padding: 8px 10px;
  background-color: #1c1c1e;
  border-radius: 6px;
  margin-bottom: 4px;
}
.srow-sm {
  padding: 6px 8px;
  margin-bottom: 3px;
}
.rb-hist-del { background-color: #2c1010; }
.rl-hist-del { color: #ff3b30; font-size: 11px; }
.s-del-btn {
  width: 28px;
  height: 28px;
  background-color: #ff3b30;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
}
.s-del-btn:active { background-color: #cc1100; }
.s-del-txt { color: #ffffff; font-size: 11px; font-weight: bold; }
.s-idx-wrap {
  width: 32px;
  align-items: center;
  justify-content: center;
}
.s-idx-sm {
  width: 26px;
}
.s-idx {
  color: #636366;
  font-size: 13px;
  font-weight: 600;
}
.s-cover {
  width: 40px;
  height: 40px;
  border-radius: 5px;
  background-color: #2c2c2e;
  margin-right: 10px;
}
.s-info {
  flex: 1;
  justify-content: center;
}
.s-title {
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}
.s-title-sm {
  font-size: 12px;
}
.s-sub {
  color: #8e8e93;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}
.s-dur {
  width: 42px;
  align-items: flex-end;
  justify-content: center;
}
.s-dur-t {
  color: #636366;
  font-size: 11px;
}

/* ===== 弹窗遮罩 ===== */
.ov {
  position: absolute;
  top: 0;
  left: 0;
  width: 640px;
  height: 260px;
  background-color: #000000;
  z-index: 999;
  justify-content: center;
  align-items: center;
}

/* ===== 面板 ===== */
.pn {
  width: 520px;
  background-color: #1c1c1e;
  border-radius: 14px;
  padding: 14px;
}
.pn-sm {
  width: 380px;
}
.pn-lg {
  width: 620px;
  max-height: 240px;
}
.p-title {
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 6px;
  lines: 2;
  text-overflow: ellipsis;
}
.p-meta {
  color: #8e8e93;
  font-size: 11px;
  margin-bottom: 4px;
}

/* 弹窗头部 */
.pm-head {
  flex-direction: row;
  margin-bottom: 10px;
}
.pm-cover {
  width: 64px;
  height: 64px;
  border-radius: 8px;
  background-color: #2c2c2e;
  margin-right: 12px;
}
.pm-cover-lg {
  width: 72px;
  height: 72px;
}
.pm-info {
  flex: 1;
  justify-content: center;
}

/* 音质选择 */
.q-row {
  flex-direction: row;
  margin-bottom: 10px;
}
.q-btn {
  flex: 1;
  height: 30px;
  background-color: #2c2c2e;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-right: 6px;
}
.q-txt {
  color: #8e8e93;
  font-size: 12px;
  font-weight: 500;
}

/* 按钮行 */
.p-btns {
  flex-direction: row;
}
.pb {
  height: 34px;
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

/* URL / 歌词 */
.p-url {
  margin-top: 8px;
  background-color: #2c2c2e;
  padding: 8px;
  border-radius: 8px;
  max-height: 80px;
}
.p-url-t {
  color: #0a84ff;
  font-size: 11px;
  lines: 2;
  text-overflow: ellipsis;
}
.p-lyric-t {
  color: #aeaeb2;
  font-size: 11px;
  lines: 6;
  text-overflow: ellipsis;
  line-height: 18px;
}

/* 歌单详情 */
.pl-scroll {
  max-height: 120px;
  margin-bottom: 8px;
}

/* 播放队列 */
.pq-wrap {
  margin-top: 8px;
}
.pq-label {
  color: #636366;
  font-size: 11px;
  margin-bottom: 4px;
}
.pq-scroll {
  max-height: 60px;
}
.pq-item {
  padding: 4px 8px;
  border-radius: 4px;
  margin-bottom: 2px;
}
.pq-txt {
  color: #8e8e93;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

/* 排行榜 */
.rk-scroll {
  max-height: 140px;
  margin-bottom: 8px;
}
.rk-item {
  padding: 8px 12px;
  border-radius: 6px;
  margin-bottom: 3px;
}
.rk-txt {
  color: #8e8e93;
  font-size: 13px;
}

/* 二维码 */
.qr-zone {
  justify-content: center;
  align-items: center;
  margin-bottom: 10px;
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

/* 调试 */
.dbg {
  background-color: #2c2c2e;
  border-radius: 8px;
  padding: 6px;
  margin-bottom: 8px;
  max-height: 40px;
}
.dbg-t {
  color: #636366;
  font-size: 10px;
  lines: 3;
  text-overflow: ellipsis;
}

/* ===== 歌单详情分栏 ===== */
.detail-split { flex: 1; flex-direction: row; height: 258px; }
.ds-left { flex: 1; padding: 6px; }
.ds-right { width: 200px; background-color: #121214; padding: 14px 12px; align-items: center; border-left-width: 1px; border-left-color: #2c2c2e; }
.ds-cover { width: 90px; height: 90px; border-radius: 10px; background-color: #2c2c2e; margin-bottom: 10px; }
.ds-title { color: #ffffff; font-size: 13px; font-weight: 600; text-align: center; lines: 2; text-overflow: ellipsis; margin-bottom: 5px; }
.ds-meta { color: #8e8e93; font-size: 11px; text-align: center; margin-bottom: 2px; }
.ds-sp { flex: 1; }
.ds-btn { width: 100%; height: 32px; border-radius: 8px; justify-content: center; align-items: center; margin-top: 7px; }
.ds-btn-w { background-color: #ffffff; }
.ds-btn-g { background-color: #2c2c2e; }
.ds-btn-t-dark { color: #000000; font-size: 12px; font-weight: 500; }
.ds-btn-t { color: #ffffff; font-size: 12px; font-weight: 500; }
</style>
