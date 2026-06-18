<template>
  <div class="app">
    <div class="side-rail">
      <div class="rail-btn" @click="tab === 'playlist_detail' ? closePlaylistDetail() : goHome()">
        <text class="rail-btn-txt">返</text>
      </div>
      <div class="rail-btn rail-btn-mid" @click="goSearch">
        <text class="rail-btn-txt">搜</text>
      </div>
      <div class="rail-btn rail-btn-queue" @click="openQueueDrawer">
        <text class="rail-btn-txt">播</text>
      </div>
    </div>

    <div class="main-shell">
      <div class="top-bar">
        <div class="top-tabs">
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'mine' }" @click="goMine">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'mine' }">我的</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'daily' }" @click="goHome">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'daily' }">每日推荐</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'rank' }" @click="goRecommendPlaylists">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'rank' }">歌单</text>
          </div>
        </div>

        <div class="top-right">
          <div class="top-title-area">
            <text class="content-title">{{ viewTitle }}</text>
            <div class="head-actions">
              <div v-if="activeTopTab !== 'mine' && tab !== 'history'" class="head-action head-action-muted" @click="goHistory">
                <text class="head-action-txt">历史</text>
              </div>
              <div v-if="tab === 'search' && searchHistory.length > 0" class="head-action head-action-muted" @click="showSearchHistoryModal = true">
                <text class="head-action-txt">搜索记录</text>
              </div>
              <div v-if="displaySongs.length > 0" class="head-action" @click="playAllCurrentView">
                <text class="head-action-txt">全部播放</text>
              </div>
              <div v-if="tab === 'playlist_detail'" class="head-action head-action-muted" @click="closePlaylistDetail">
                <text class="head-action-txt">返回</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <scroller class="content-scroll">
        <div v-if="activeTopTab === 'mine'" class="mine-hero">
          <div class="mine-hero-main">
            <div class="mine-avatar">
              <text class="mine-avatar-txt">{{ avatarLetter }}</text>
            </div>
            <div class="mine-meta">
              <text class="mine-name">{{ userDisplayName }}</text>
              <text class="mine-sub">{{ userSubText }}</text>
            </div>
            <div class="mine-login-btn" @click="onLoginBtnClick">
              <text class="mine-login-btn-txt">{{ isLoggedIn ? '退出' : '登录' }}</text>
            </div>
          </div>
          <div class="mine-shortcuts">
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'fav' }" @click="isLoggedIn ? goFav() : onLoginBtnClick()">
              <text class="mine-shortcut-title">我的歌单</text>
              <text class="mine-shortcut-sub">{{ isLoggedIn ? '同步网易云歌单' : '登录后查看' }}</text>
            </div>
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'history' }" @click="goHistory">
              <text class="mine-shortcut-title">历史</text>
              <text class="mine-shortcut-sub">最近播放记录</text>
            </div>
          </div>
        </div>

        <div v-if="tab === 'fav' && !isLoggedIn" class="empty">
          <text class="empty-txt">请先登录网易云音乐</text>
          <text class="empty-sub">账号信息卡片可进行登录</text>
        </div>

        <div v-else-if="displayPlaylists.length > 0">
          <div v-for="(row, ri) in playlistRows" :key="'pl' + ri" class="content-row">
            <div
              v-for="(pl, ci) in row"
              :key="'plc' + ci"
              class="content-cell"
            >
              <div class="playlist-card" @click="onPlaylistClick(pl)">
                <image class="playlist-cover" :src="pl.cover" mode="aspectFill"></image>
                <div class="playlist-meta">
                  <text class="playlist-title">{{ pl.title }}</text>
                  <text class="playlist-sub">{{ pl.song_cnt ? pl.song_cnt + '首歌曲' : '网易云音乐' }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
        </div>

        <div v-else-if="displaySongs.length > 0">
          <div v-for="(row, ri) in songRows" :key="'sr' + ri" class="content-row">
            <div
              v-for="(s, ci) in row"
              :key="'sc' + ci"
              class="content-cell"
            >
              <div
                class="song-card"
                :class="{ 'song-card-active': nowPlaying.song_mid === s.song_mid }"
                @click="onSongClick(s)"
              >
                <image class="song-cover" :src="s.cover" mode="aspectFill"></image>
                <div class="song-meta">
                  <text class="song-name">{{ s.title }}</text>
                  <text class="song-sub">{{ s.singer_text || '未知歌手' }}</text>
                  <text class="song-sub song-album">{{ s.subtitle || formatDur(s.duration) }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
        </div>

        <div v-else-if="isLoading" class="empty">
          <text class="empty-txt">正在从网易云加载...</text>
        </div>

        <div v-else class="empty">
          <text class="empty-txt">{{ tipText || '暂无数据' }}</text>
          <text v-if="tab === 'search'" class="empty-sub">使用左侧搜索按钮查找歌曲</text>
        </div>
      </scroller>

      <div class="status-dot-wrap">
        <div class="bottom-status-dot" :style="{ backgroundColor: statusColor }"></div>
      </div>
    </div>

    <div class="player-panel">
      <div class="now-playing-info">
        <image class="cover-art" :src="nowPlaying.cover || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=150&auto=format&fit=crop'" mode="aspectFill"></image>
        <div class="track-details">
          <text class="track-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
          <text class="track-artist">{{ nowPlaying.singer_text || '网易云音乐' }}</text>
          <div class="tags">
            <text class="tag-txt" :style="nowPlaying.quality === 'loading' ? { color: '#ff9f0a', borderColor: '#ff9f0a' } : {}">{{ qualityLabel }}</text>
          </div>
        </div>
      </div>

      <div class="progress-row">
        <text class="time-txt">{{ formatMs(audioPosition) }}</text>
        <div class="progress-bar">
          <div class="progress-current" :style="{ width: progressPercent + '%' }"></div>
        </div>
        <text class="time-txt">{{ formatMs(audioDuration) }}</text>
      </div>

      <div class="controls-row">
        <div class="ctrl-btn" @click="playPrev">
          <image class="ctrl-icon-img" :src="require('../../res/svg/front.png')" mode="aspectFit"></image>
        </div>
        <div class="play-pause-btn" @click="togglePlayPause">
          <image class="play-pause-icon" :src="audioPlaying ? require('../../res/svg/zt.png') : require('../../res/svg/bf.png')" mode="aspectFit"></image>
        </div>
        <div class="ctrl-btn" @click="playNext">
          <image class="ctrl-icon-img ctrl-icon-img-next" :src="require('../../res/svg/front.png')" mode="aspectFit"></image>
        </div>
      </div>

      <div class="bottom-actions">
        <div class="action-item" @click="togglePlayMode">
          <text class="action-icon">{{ playModeText }}</text>
        </div>
        <div class="volume-ctrl">
          <div class="vol-btn" @click="volDown"><text class="vol-txt">-</text></div>
          <text class="vol-val">{{ Math.round(audioVolume * 100) }}%</text>
          <div class="vol-btn" @click="volUp"><text class="vol-txt">+</text></div>
        </div>
        <div class="action-item" @click="openQueueDrawer">
          <text class="action-icon">队列</text>
        </div>
      </div>
    </div>

    <div v-if="showQueueModal" class="queue-modal-overlay" :class="{ 'queue-modal-overlay-show': drawerVisible }" @click="closeQueueDrawer">
      <div class="queue-drawer" :class="{ 'queue-drawer-show': drawerVisible }" @click.stop="">
        <div class="queue-header">
          <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
          <div class="queue-header-actions">
            <text class="queue-clear" @click="clearQueue">清空</text>
          </div>
        </div>
        <scroller ref="queueScroller" class="queue-scroll">
          <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空</text></div>
          <div
            v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
            :key="'q' + qi"
            :ref="queueItemRef(qi)"
            class="queue-item"
            :class="{ 'queue-item-active': qi === playQueueIdx }"
            @click="jumpToQueue(qi)"
          >
            <div class="queue-item-main">
              <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#1ece9b' } : {}">{{ qs.title || '未知歌曲' }}</text>
              <text class="queue-item-sub">{{ qs.singer_text || '未知歌手' }}</text>
            </div>
            <div class="queue-remove-btn" @click.stop="removeQueueSong(qi)">
              <text class="queue-remove-txt">移除</text>
            </div>
          </div>
        </scroller>
      </div>
    </div>

    <div v-if="showLoginModal" class="modal-overlay" @click="closeLoginModal">
      <div class="modal-content" @click="eatEvent">
        <text class="modal-title">网易云登录</text>
        <div v-if="qrImage" class="qrcode-wrap">
          <image class="qrcode-img" :src="qrImage"></image>
        </div>
        <div v-else class="qrcode-wrap qrcode-wrap-loading">
          <text class="login-tip">二维码加载中...</text>
        </div>
        <text class="login-tip">{{ loginStatusText }}</text>
        <div class="login-actions">
          <div class="modal-close-btn modal-close-inline" @click="generateQrLogin">
            <text class="btn-txt">刷新二维码</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="startPhoneLogin">
            <text class="btn-txt">手机号登录</text>
          </div>
        </div>
        <div class="login-actions">
          <div class="modal-close-btn modal-close-inline" @click="enterGuestMode">
            <text class="btn-txt">游客模式</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="closeLoginModal">
            <text class="btn-txt">取消</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false">
      <div class="modal-content" @click="eatEvent">
        <text class="modal-title">退出登录</text>
        <text class="login-tip" style="margin-bottom: 24px;">确定要退出当前网易云账号吗？</text>
        <div class="login-actions">
          <div class="modal-close-btn modal-close-inline modal-danger" @click="logout">
            <text class="btn-txt btn-danger">确认退出</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="showLogoutModal = false">
            <text class="btn-txt">取消</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showSearchHistoryModal" class="modal-overlay" @click="showSearchHistoryModal = false">
      <div class="modal-content" @click="eatEvent">
        <text class="modal-title">搜索记录</text>
        <scroller class="modal-scroll">
          <div v-if="searchHistory.length === 0" class="empty-state">
            <text class="empty-txt">暂无搜索记录</text>
          </div>
          <div v-for="(item, idx) in searchHistory" :key="'sh' + idx" class="modal-list-item" @click="useSearchHistory(item)">
            <text class="modal-list-txt">{{ item }}</text>
          </div>
        </scroller>
        <div class="login-actions">
          <div class="modal-close-btn modal-close-inline" @click="clearSearchHistoryAction">
            <text class="btn-txt">清空</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="showSearchHistoryModal = false">
            <text class="btn-txt">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast-wrap">
      <text class="toast-txt">{{ toastMsg }}</text>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import {
  NETEASE_QUALITY_OPTIONS,
  getNeteaseApiBase,
  probeNeteaseApi,
  getLoginStatus,
  loginWithCellphone,
  loginAnonymously,
  logoutNetease,
  createQrLogin,
  checkQrLogin,
  getNeteaseHomeData,
  getUserPlaylists,
  getPlaylistDetail,
  searchMusic,
  loadSearchHistory,
  saveSearchHistory,
  clearSearchHistory,
  loadListenHistory,
  saveListenHistory
} from './wyyyy/netease.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  onShow() {
    markDesktopActivity(this, 'apps_wyyyy');
  },
  onHide() {
    clearDesktopActivity(this, 'apps_wyyyy');
  },
  onUnload() {
    clearDesktopActivity(this, 'apps_wyyyy');
  },
  data() {
    return {
      bridge: null, Fetch: null, Dbase: null,
      baseUrl: '',

      songs: [], playlists: [], playlistSongs: [], playlistDetail: {},
      homeSongs: [], recommendPlaylists: [], myPlaylists: [],
      isLoading: false, tipText: '...',
      tab: 'home', prevTab: 'home', viewTitle: '每日推荐', keyword: '',

      nowPlaying: { song_mid: '', title: '听你想听的音乐', singer_text: '网易云音乐', quality: '' },
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioVolume: 1.0,
      playQueue: [], playQueueIdx: -1, playMode: 0,
      syncTimer: null,
      displayQueueLimit: 20, drawerVisible: false,

      session: null, isLoggedIn: false, userInfo: {},
      showQueueModal: false, showLoginModal: false, showLogoutModal: false, showSearchHistoryModal: false,
      qrLoginKey: '', qrImage: '', loginStatusText: '请扫码登录网易云音乐', pollTimer: null,
      loginStep: '',

      searchHistory: [],
      toastMsg: '', toastTimer: null,
      apiAvailable: true
    };
  },
  computed: {
    statusColor() {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#1ece9b';
    },
    displaySongs() {
      return this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
    },
    displayPlaylists() {
      return this.tab === 'playlist' || this.tab === 'fav';
    },
    playlistRows() {
      var rows = [];
      for (var i = 0; i < this.playlists.length; i += 3) {
        var row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    songRows() {
      var rows = [];
      for (var i = 0; i < this.displaySongs.length; i += 3) {
        var row = [this.displaySongs[i]];
        if (i + 1 < this.displaySongs.length) row.push(this.displaySongs[i + 1]);
        if (i + 2 < this.displaySongs.length) row.push(this.displaySongs[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    activeTopTab() {
      if (this.tab === 'playlist_detail') {
        if (this.prevTab === 'fav' || this.prevTab === 'history' || this.prevTab === 'mine') return 'mine';
        if (this.prevTab === 'playlist') return 'rank';
      }
      if (this.tab === 'mine' || this.tab === 'fav' || this.tab === 'history') return 'mine';
      if (this.tab === 'playlist') return 'rank';
      return 'daily';
    },
    progressPercent() {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    playModeText() {
      if (this.playMode === 0) return '[列表]';
      if (this.playMode === 1) return '[单曲]';
      return '[随机]';
    },
    qualityLabel() {
      var q = this.nowPlaying.quality || '';
      if (q === 'loading') return '获取解析中...';
      if (q === 'error') return '解析失败';
      var labelMap = {
        jymaster: '母带',
        sky: '沉浸声',
        hires: 'Hi-Res',
        lossless: '无损',
        exhigh: '极高',
        higher: '较高',
        standard: '标准',
        match: '兼容'
      };
      return (labelMap[q] || q || 'HQ') + ' 音质';
    },
    avatarLetter() {
      var name = this.userDisplayName || '网';
      return String(name).slice(0, 1);
    },
    userDisplayName() {
      if (this.isLoggedIn && this.userInfo && this.userInfo.nick) return this.userInfo.nick;
      if (this.session && this.session.isAnonymous) return '游客模式';
      return '未登录网易云';
    },
    userSubText() {
      if (this.isLoggedIn && this.session && this.session.profile) {
        return '账号 ' + (this.session.profile.userId || '已连接');
      }
      if (this.session && this.session.isAnonymous) {
        return '当前为游客模式';
      }
      return '登录后可同步每日推荐与个人歌单';
    }
  },
  mounted() {
    setTimeout(() => {
      this.initBridge();
      setTimeout(async () => {
        this.baseUrl = getNeteaseApiBase(this.Dbase);
        this.searchHistory = loadSearchHistory(this.Dbase);
        await this.restoreSession();
        await this.goHome();
        this.startSyncDesktopState();
      }, 300);
    }, 600);
  },
  methods: {
    eatEvent() {},
    showToast(msg, duration) {
      this.toastMsg = msg;
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => { this.toastMsg = ''; }, duration || 2500);
    },
    formatDur(sec) {
      if (!sec) return '00:00';
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },
    formatMs(ms) {
      if (!ms || ms <= 0) return '00:00';
      return this.formatDur(Math.floor(ms / 1000));
    },
    initBridge() {
      try {
        let M = null; try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) this.Fetch = M.Fetch;
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
    },
    async restoreSession() {
      this.session = await getLoginStatus(this.Fetch, this.Dbase);
      this.isLoggedIn = !!(this.session && !this.session.isAnonymous && this.session.profile && this.session.profile.userId);
      this.userInfo = { nick: (this.session && this.session.profile && this.session.profile.nickname) || '' };
    },
    async checkApiAvailability(showToast) {
      const result = await probeNeteaseApi(this.Fetch, this.Dbase);
      this.apiAvailable = !!result.ok;
      if (!result.ok) {
        this.tipText = '当前内置网易云接口不可用，请稍后再试';
        if (showToast) {
          this.showToast('当前内置网易云接口不可用，请稍后再试', 3200);
        }
      }
      return !!result.ok;
    },
    startSyncDesktopState() {
      if (!this.Dbase) return;
      this.syncTimer = setInterval(() => {
        try {
          let state = this.Dbase.read('desktop_player_state');
          if (state) {
            if (state.nowPlaying && state.nowPlaying.song_mid) {
              this.nowPlaying = state.nowPlaying;
            }
            this.audioPlaying = state.playing;
            this.audioPaused = state.paused;
            this.audioPosition = state.position;
            this.audioDuration = state.duration;
            this.playMode = state.mode;
            this.audioVolume = state.volume !== undefined ? state.volume : 1.0;
          }
          let queue = this.Dbase.read('desktop_play_queue');
          if (Array.isArray(queue)) {
            this.playQueue = queue;
            this.playQueueIdx = this.nowPlaying.song_mid ? this.playQueue.findIndex(q => q.song_mid === this.nowPlaying.song_mid) : -1;
          } else {
            this.playQueue = [];
            this.playQueueIdx = -1;
          }
        } catch (e) {}
      }, 500);
    },

    async goMine() {
      this.tab = 'mine';
      this.prevTab = 'mine';
      this.viewTitle = '我的音乐';
      this.songs = [];
      this.playlists = [];
      this.tipText = '';
    },
    async goHome() {
      this.tab = 'home';
      this.prevTab = 'home';
      this.viewTitle = '每日推荐';
      this.playlists = [];
      this.songs = [];
      this.isLoading = true;
      this.tipText = '加载中...';
      if (!(await this.checkApiAvailability(false))) {
        this.isLoading = false;
        return;
      }
      try {
        const data = await getNeteaseHomeData(this.Fetch, this.Dbase, 30);
        this.homeSongs = data && data.recommendSongs ? data.recommendSongs : [];
        this.recommendPlaylists = data && data.recommendPlaylists ? data.recommendPlaylists : [];
        this.myPlaylists = data && data.userPlaylists ? data.userPlaylists : [];
        this.songs = this.homeSongs.slice();
        this.playlists = [];
        if (!this.songs.length) this.tipText = '暂无推荐内容';
        await this.restoreSession();
      } catch (e) {
        this.tipText = '加载失败';
      }
      this.isLoading = false;
    },
    async goRecommendPlaylists() {
      this.tab = 'playlist';
      this.prevTab = 'playlist';
      this.viewTitle = '推荐歌单';
      this.songs = [];
      this.playlists = this.recommendPlaylists.slice();
      if (!(await this.checkApiAvailability(false))) {
        this.playlists = [];
        return;
      }
      if (!this.playlists.length) {
        this.isLoading = true;
        try {
          const data = await getNeteaseHomeData(this.Fetch, this.Dbase, 30);
          this.recommendPlaylists = data && data.recommendPlaylists ? data.recommendPlaylists : [];
          this.playlists = this.recommendPlaylists.slice();
          if (!this.playlists.length) this.tipText = '暂无推荐歌单';
        } catch (e) {
          this.tipText = '歌单加载失败';
        }
        this.isLoading = false;
      }
    },
    async goFav() {
      if (!this.isLoggedIn || !this.session || !this.session.profile) {
        this.showToast('请先登录网易云');
        return;
      }
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.tab = 'fav';
      this.prevTab = 'fav';
      this.viewTitle = '我的歌单';
      this.songs = [];
      this.playlists = [];
      this.isLoading = true;
      this.tipText = '歌单加载中...';
      try {
        this.myPlaylists = await getUserPlaylists(this.Fetch, this.Dbase, this.session.profile.userId);
        this.playlists = this.myPlaylists.slice();
        if (!this.playlists.length) this.tipText = '暂无我的歌单';
      } catch (e) {
        this.tipText = '歌单加载失败';
      }
      this.isLoading = false;
    },
    async goHistory() {
      this.tab = 'history';
      this.prevTab = 'history';
      this.viewTitle = '播放历史';
      this.playlists = [];
      this.songs = loadListenHistory(this.Dbase);
      this.tipText = this.songs.length ? '' : '无记录';
    },
    async goSearch() {
      this.prevTab = this.tab;
      const kw = await openKeyboard(this.keyword);
      if (kw === null) return;
      this.keyword = kw;
      if (!kw || !kw.trim()) return;
      this.tab = 'search';
      this.viewTitle = '搜索: ' + kw;
      await this.doSearch();
    },
    async doSearch() {
      if (!this.keyword || !this.keyword.trim()) return;
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.isLoading = true;
      this.songs = [];
      this.playlists = [];
      this.tipText = '搜索中...';
      try {
        this.songs = await searchMusic(this.Fetch, this.Dbase, this.keyword.trim(), 1, 30);
        this.searchHistory = saveSearchHistory(this.Dbase, this.keyword.trim());
        if (!this.songs.length) this.tipText = '未搜索到相关歌曲';
      } catch (e) {
        this.tipText = '搜索失败';
      }
      this.isLoading = false;
    },
    useSearchHistory(keyword) {
      this.showSearchHistoryModal = false;
      this.keyword = keyword;
      this.tab = 'search';
      this.viewTitle = '搜索: ' + keyword;
      this.doSearch();
    },
    clearSearchHistoryAction() {
      clearSearchHistory(this.Dbase);
      this.searchHistory = [];
      this.showToast('已清空搜索记录');
    },
    async onPlaylistClick(pl) {
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.prevTab = this.tab;
      this.tab = 'playlist_detail';
      this.viewTitle = pl.title;
      this.isLoading = true;
      this.playlistDetail = pl;
      this.playlistSongs = [];
      try {
        const detail = await getPlaylistDetail(this.Fetch, this.Dbase, pl.playlist_id);
        this.playlistSongs = detail && detail.songs ? detail.songs : [];
        if (!this.playlistSongs.length) this.tipText = '歌单暂无歌曲';
      } catch (e) {
        this.tipText = '歌单加载失败';
      }
      this.isLoading = false;
    },
    closePlaylistDetail() {
      this.tab = this.prevTab;
      this.playlistSongs = [];
      const titleMap = {
        home: '每日推荐',
        mine: '我的音乐',
        fav: '我的歌单',
        playlist: '推荐歌单',
        history: '播放历史',
        search: '搜索结果'
      };
      this.viewTitle = titleMap[this.tab] || '网易云音乐';
    },

    onLoginBtnClick() {
      if (this.isLoggedIn || (this.session && this.session.isAnonymous)) {
        this.showLogoutModal = true;
      } else {
        this.showLoginModal = true;
        this.generateQrLogin();
      }
    },
    async generateQrLogin() {
      if (!(await this.checkApiAvailability(true))) {
        this.loginStatusText = '当前内置网易云接口不可用';
        return;
      }
      this.loginStatusText = '正在生成二维码...';
      this.qrImage = '';
      const qrState = await createQrLogin(this.Fetch, this.Dbase);
      if (!qrState) {
        this.loginStatusText = '二维码生成失败';
        return;
      }
      this.qrLoginKey = qrState.key;
      this.qrImage = qrState.qrImage || '';
      this.loginStatusText = qrState.statusText || '等待扫码';
      this.pollLoginStatus();
    },
    pollLoginStatus() {
      this.stopPolling();
      this.pollTimer = setInterval(async () => {
        if (!this.showLoginModal || !this.qrLoginKey) {
          this.stopPolling();
          return;
        }
        const state = await checkQrLogin(this.Fetch, this.Dbase, this.qrLoginKey);
        if (!state) return;
        this.loginStatusText = state.statusText;
        if (state.statusCode === 803) {
          this.stopPolling();
          await this.restoreSession();
          this.showLoginModal = false;
          this.showToast('登录成功');
          await this.goHome();
        } else if (state.statusCode === 800) {
          this.stopPolling();
        }
      }, 2000);
    },
    stopPolling() {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    },
    closeLoginModal() {
      this.showLoginModal = false;
      this.stopPolling();
    },
    async startPhoneLogin() {
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      const phone = await openKeyboard('', { loadOptions: { placeholder: '请输入网易云手机号' } });
      if (phone === null || !String(phone).trim()) return;
      const password = await openKeyboard('', { loadOptions: { placeholder: '请输入网易云密码' } });
      if (password === null || !String(password).trim()) return;
      this.loginStatusText = '正在登录...';
      const session = await loginWithCellphone(this.Fetch, this.Dbase, String(phone).trim(), String(password).trim());
      if (!session) {
        this.loginStatusText = '登录失败，请检查账号密码或稍后再试';
        return;
      }
      await this.restoreSession();
      this.showLoginModal = false;
      this.showToast('登录成功');
      await this.goHome();
    },
    async enterGuestMode() {
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      const session = await loginAnonymously(this.Fetch, this.Dbase);
      if (!session) {
        this.showToast('游客模式初始化失败');
        return;
      }
      await this.restoreSession();
      this.showLoginModal = false;
      this.showToast('已进入游客模式');
      await this.goHome();
    },
    async logout() {
      await logoutNetease(this.Fetch, this.Dbase);
      this.showLogoutModal = false;
      this.session = null;
      this.isLoggedIn = false;
      this.userInfo = {};
      this.showToast('已退出登录');
      await this.goHome();
    },

    playAllCurrentView() {
      let list = this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
      if (!list || !list.length) return;
      this.showToast('已发送完整列表至桌面播控');
      this.sendMusicCommand({ action: 'play_list', list: list });
    },
    onSongClick(s) {
      this.showToast('已发送至桌面播控: ' + s.title);
      this.nowPlaying = { ...s, quality: 'loading' };
      this.sendMusicCommand({ action: 'play_song', song: { ...s, sourceType: 'netease', platform: 'netease' } });
      saveListenHistory(this.Dbase, s);
    },
    jumpToQueue(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let s = this.playQueue[idx];
      this.nowPlaying = { ...s, quality: 'loading' };
      this.sendMusicCommand({ action: 'play_song', song: s });
      this.showQueueModal = false;
    },
    sendMusicCommand(payload) {
      if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', payload);
    },
    queueItemRef(idx) {
      return 'queueItem' + idx;
    },
    openQueueDrawer() {
      this.showQueueModal = true;
      this.displayQueueLimit = 20;
      let self = this;
      setTimeout(() => {
        self.drawerVisible = true;
        setTimeout(() => {
          self.displayQueueLimit = 9999;
          self.scrollQueueToCurrent();
        }, 350);
      }, 30);
    },
    closeQueueDrawer() {
      this.drawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showQueueModal = false;
      }, 300);
    },
    scrollQueueToCurrent() {
      if (this.playQueueIdx < 0) return;
      let self = this;
      let run = function() {
        try {
          let scroller = self.$refs.queueScroller;
          let refs = self.$refs[self.queueItemRef(self.playQueueIdx)];
          let el = Array.isArray(refs) ? refs[0] : refs;
          if (scroller && el && scroller.scrollToElement) {
            scroller.scrollToElement(el, { animated: true });
          } else if (self.$page && self.$page.$dom && self.$page.$dom.scrollToElement && el) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      this.$nextTick(() => {
        setTimeout(run, 30);
        setTimeout(run, 90);
      });
    },
    clearQueue() {
      this.sendMusicCommand({ action: 'clear_queue' });
      this.closeQueueDrawer();
      this.showToast('播放队列已清空');
    },
    removeQueueSong(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let song = this.playQueue[idx];
      this.sendMusicCommand({ action: 'remove_queue_item', index: idx });
      this.showToast('已移除: ' + (song.title || '歌曲'));
    },
    togglePlayPause() { this.sendMusicCommand({ action: 'toggle' }); },
    playPrev() { this.sendMusicCommand({ action: 'prev' }); },
    playNext() { this.sendMusicCommand({ action: 'next' }); },
    togglePlayMode() { this.sendMusicCommand({ action: 'toggle_mode' }); },
    volUp() { this.sendMusicCommand({ action: 'vol_up' }); },
    volDown() { this.sendMusicCommand({ action: 'vol_down' }); }
  },
  beforeDestroy() {
    clearDesktopActivity(this, 'apps_wyyyy');
    this.stopPolling();
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
};
</script>

<style scoped lang="less">
.app {
  width: 100vw;
  height: 100vh;
  box-sizing: border-box;
  background-color: #06080d;
  background-image: linear-gradient(to bottom right, #0c1220, #000000);
  flex-direction: row;
  overflow: hidden;
}
.side-rail {
  width: 46px;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  padding-bottom: 8px;
}
.rail-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  background-color: #151b25;
}
.rail-btn:active {
  background-color: #202938;
}
.rail-btn-queue {
  width: 38px;
  height: 44px;
  border-radius: 12px;
}
.rail-btn-mid {
  flex: 1;
  margin-top: 6px;
  margin-bottom: 6px;
  justify-content: center;
}
.rail-btn-txt {
  color: #d8e0f2;
  font-size: 12px;
  font-weight: 600;
}
.main-shell {
  flex: 1;
  background-color: rgba(8, 11, 17, 0.92);
  margin-right: 8px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 0px;
  overflow: hidden;
  flex-direction: column;
}
.top-bar {
  height: 34px;
  flex-direction: row;
  align-items: center;
  margin-bottom: 8px;
}
.top-tabs {
  flex-direction: row;
  align-items: center;
  margin-right: 8px;
}
.top-tab {
  height: 28px;
  padding-left: 10px;
  padding-right: 10px;
  justify-content: center;
  align-items: center;
  border-radius: 14px;
  margin-right: 4px;
  background-color: transparent;
}
.top-tab-active {
  background-color: #ffffff;
}
.top-tab-txt {
  color: #70788b;
  font-size: 12px;
  font-weight: 500;
}
.top-tab-txt-active {
  color: #000000;
  font-weight: 700;
}
.top-right {
  flex: 1;
  height: 34px;
  overflow: hidden;
}
.top-title-area {
  flex: 1;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.content-title {
  color: #eef2fb;
  font-size: 14px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
}
.head-actions {
  flex-direction: row;
  align-items: center;
  margin-left: 8px;
}
.head-action {
  height: 24px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 12px;
  background-color: #1d7df2;
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}
.head-action-muted {
  background-color: #1b2431;
}
.head-action-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}
.content-scroll {
  flex: 1;
}
.mine-hero {
  margin-bottom: 12px;
}
.mine-hero-main {
  flex-direction: row;
  align-items: center;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 12px;
  margin-bottom: 10px;
}
.mine-avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background-color: #1d7df2;
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}
.mine-avatar-txt {
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
}
.mine-meta {
  flex: 1;
  min-width: 0px;
}
.mine-name {
  color: #eef2fb;
  font-size: 13px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}
.mine-sub {
  color: #7b8599;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}
.mine-login-btn {
  height: 28px;
  min-width: 52px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 14px;
  background-color: #1b2431;
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}
.mine-login-btn-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}
.mine-shortcuts {
  flex-direction: row;
}
.mine-shortcut {
  flex: 1;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 12px;
  margin-right: 10px;
}
.mine-shortcut:last-child {
  margin-right: 0;
}
.mine-shortcut-active {
  border-color: #2d8cff;
  background-color: #131c2b;
}
.mine-shortcut-title {
  color: #eef2fb;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 4px;
}
.mine-shortcut-sub {
  color: #738096;
  font-size: 10px;
}
.content-row {
  flex-direction: row;
  margin-bottom: 10px;
}
.content-cell {
  flex: 1;
  margin-right: 10px;
}
.content-cell:last-child {
  margin-right: 0;
}
.content-cell-empty {
  background-color: transparent;
}
.playlist-card,
.song-card {
  background-color: #11161f;
  border-radius: 14px;
  overflow: hidden;
}
.playlist-card {
  height: 82px;
  flex-direction: row;
  align-items: center;
}
.playlist-card:active,
.song-card:active {
  background-color: #182130;
}
.playlist-cover {
  width: 82px;
  height: 82px;
  background-color: #262d3a;
  flex-shrink: 0;
}
.playlist-meta {
  flex: 1;
  padding: 0 10px;
  justify-content: center;
  overflow: hidden;
}
.playlist-title {
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.playlist-sub {
  color: #70798b;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}
.song-card {
  height: 82px;
  flex-direction: row;
  align-items: center;
}
.song-card-active {
  border-color: #30d158;
}
.song-cover {
  width: 82px;
  height: 82px;
  background-color: #262d3a;
  flex-shrink: 0;
}
.song-meta {
  flex: 1;
  padding: 0 10px;
  justify-content: center;
  overflow: hidden;
}
.song-name {
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.song-sub {
  color: #758095;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}
.song-album {
  color: #4e5a6e;
}
.empty {
  justify-content: center;
  align-items: center;
  height: 180px;
}
.empty-txt {
  color: #8790a6;
  font-size: 14px;
  text-align: center;
}
.empty-sub {
  color: #5b6375;
  font-size: 10px;
  margin-top: 6px;
  text-align: center;
}
.player-panel {
  width: 240px;
  background-color: #121216;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.03);
  padding: 12px;
  justify-content: space-between;
}
.now-playing-info {
  flex-direction: row;
  align-items: center;
  margin-bottom: 10px;
}
.cover-art {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background-color: #2c2c2e;
  margin-right: 10px;
}
.track-details {
  flex: 1;
  justify-content: center;
}
.track-title {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.track-artist {
  color: #8e8e93;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.tags {
  flex-direction: row;
}
.tag-txt {
  color: #1ece9b;
  border-width: 1px;
  border-color: rgba(30,206,155,0.3);
  background-color: rgba(30,206,155,0.1);
  font-size: 8px;
  padding: 1px 4px;
  border-radius: 3px;
}
.progress-row {
  flex-direction: row;
  align-items: center;
  margin-bottom: 12px;
}
.time-txt {
  color: #8e8e93;
  font-size: 9px;
  width: 32px;
  text-align: center;
  font-family: monospace;
}
.progress-bar {
  flex: 1;
  height: 2px;
  background-color: #2c2c30;
  border-radius: 1px;
  margin: 0 6px;
  overflow: hidden;
}
.progress-current {
  height: 2px;
  background-color: #1ece9b;
  border-radius: 1px;
}
.controls-row {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
  opacity: 0.8;
}
.ctrl-btn {
  width: 28px;
  height: 28px;
  justify-content: center;
  align-items: center;
}
.ctrl-icon-img {
  width: 25px;
  height: 25px;
}
.ctrl-icon-img-next {
  transform: rotate(180deg);
}
.play-pause-btn {
  width: 40px;
  height: 40px;
  justify-content: center;
  align-items: center;
  margin: 0 20px;
}
.play-pause-icon {
  width: 40px;
  height: 40px;
}
.bottom-actions {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding: 0 2px;
}
.action-item {
  width: 32px;
  height: 24px;
  justify-content: center;
  align-items: center;
  background-color: #1c1c22;
  border-radius: 4px;
}
.action-icon {
  color: #8e8e93;
  font-size: 9px;
  font-weight: bold;
}
.volume-ctrl {
  flex-direction: row;
  align-items: center;
  background-color: #1c1c22;
  border-radius: 4px;
  padding: 2px;
}
.vol-btn {
  width: 20px;
  height: 20px;
  justify-content: center;
  align-items: center;
}
.vol-txt {
  color: #8e8e93;
  font-size: 12px;
  font-weight: bold;
}
.vol-val {
  color: #ebebf5;
  font-size: 9px;
  width: 26px;
  text-align: center;
  font-family: monospace;
}
.status-dot-wrap {
  position: absolute;
  right: 6px;
  bottom: 4px;
}
.bottom-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
}
.modal-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0,0,0,0.85);
  justify-content: center;
  align-items: center;
}
.modal-content {
  width: 280px;
  background-color: #15151A;
  border-radius: 12px;
  padding: 16px;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}
.modal-title { color: #FFFFFF; font-size: 13px; font-weight: bold; margin-bottom: 12px; }
.modal-scroll { max-height: 130px; width: 100%; }
.modal-list-item { padding: 10px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.03); align-items: center; }
.modal-list-txt { color: #EBEBF5; font-size: 11px; }
.modal-close-btn { margin-top: 12px; padding: 6px 20px; background-color: #2C2C30; border-radius: 12px; }
.modal-close-inline { margin-top: 0; }
.modal-danger { background-color: rgba(255,69,58,0.2); }
.btn-txt { color: #ffffff; font-size: 11px; }
.btn-danger { color: #ff453a; }
.qrcode-wrap { width: 120px; height: 120px; background-color: #ffffff; border-radius: 6px; margin-bottom: 10px; overflow: hidden; }
.qrcode-wrap-loading { justify-content: center; align-items: center; }
.qrcode-img { width: 120px; height: 120px; }
.login-tip { color: #8E8E93; font-size: 11px; margin-bottom: 6px; text-align: center; }
.login-actions { flex-direction: row; justify-content: space-around; width: 100%; margin-top: 10px; }
.queue-modal-overlay {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0,0,0,0);
  justify-content: center;
  align-items: center;
  transition-property: background-color;
  transition-duration: 0.3s;
}
.queue-modal-overlay-show { background-color: rgba(0,0,0,0.85); }
.queue-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 320px;
  height: 100%;
  background-color: #12161f;
  padding: 16px 14px 12px;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.06);
  transform: translateX(320px);
  transition-property: transform;
  transition-duration: 0.3s;
  transition-timing-function: ease-out;
}
.queue-drawer-show { transform: translateX(0); }
.queue-header { flex-direction: row; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.05); padding-bottom: 10px; }
.queue-title { color: #FFFFFF; font-size: 13px; font-weight: bold; margin-top: 4px; }
.queue-header-actions { flex-direction: row; align-items: center; }
.queue-clear { color: #8E8E93; font-size: 11px; padding: 4px 8px; }
.queue-clear:active { opacity: 0.6; }
.queue-scroll { flex: 1; }
.queue-item { flex-direction: row; align-items: center; padding: 10px 10px 10px 12px; border-radius: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.03); border-width: 1px; border-color: transparent; }
.queue-item-active { background-color: rgba(30,206,155,0.12); border-color: rgba(30,206,155,0.24); }
.queue-item:active { background-color: #1C1C22; }
.queue-item-main { flex: 1; min-width: 0px; }
.queue-item-txt { color: #d8e0f2; font-size: 12px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.queue-item-sub { color: #77839b; font-size: 10px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.queue-remove-btn { height: 28px; min-width: 44px; padding-left: 10px; padding-right: 10px; border-radius: 14px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.06); margin-left: 10px; }
.queue-remove-txt { color: #f2f5fb; font-size: 10px; }
.toast-wrap {
  position: absolute;
  bottom: 20px;
  left: 360px;
  background-color: #1ECE9B;
  border-radius: 12px;
  padding: 6px 16px;
}
.toast-txt { color: #000000; font-size: 11px; font-weight: bold; }
</style>
