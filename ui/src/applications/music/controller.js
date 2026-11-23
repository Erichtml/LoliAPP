
import { createMemberAccess, memberAllows } from '../legacy/original/res/bili-membership.js';
import { createMediaControl } from '../legacy/original/res/media-control.js';
import { setTimeout, setInterval, clearTimeout, clearInterval } from '../legacy/original/res/runtime-timers.js';
import { MUSIC_API_URL, MEMBER_STATUS_URL, lmV2Services, openKeyboard, registerChunkBridge, wrapSugarFetch } from '../legacy/original/res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../legacy/original/res/activity-status.js';
import { playlistMixin } from '../legacy/original/res/playlist.js';
import { svcAppFromPayload } from '../legacy/original/res/upstreams.js';

export default {
  mixins: [playlistMixin],
  onShow() {
    markDesktopActivity(this, 'apps_music');
    if (this._mediaMemberAccess) this._mediaMemberAccess.refresh(true);
    if (this._mediaControl) this.startSyncDesktopState();
    if (this.tab === 'local') this.loadLocalSongs();
    this.plLoadPlaylists();
  },
  onHide() {
    if (this.syncTimer) { clearInterval(this.syncTimer); this.syncTimer = null; }
    clearDesktopActivity(this, 'apps_music');
  },
  onUnload() {
    clearDesktopActivity(this, 'apps_music');
    this._pageAlive = false;
    if (this._mediaMemberAccess) this._mediaMemberAccess.dispose();
  },
  data() {
    return {
      bridge: null, Fetch: null, Dbase: null, Shell: null,
      baseUrl: MUSIC_API_URL,
      // ★ v0.3 多上游：动态桌面入口载荷（svcBaseUrl…）→ 本实例按上游身份请求；
      // _svcScopeId='' = 共享域（主上游/与主上游同服务名，键不带前缀），否则=服务名（键加 svc_<svcId>_ 前缀）
      _svcInfo: null,
      _svcScopeId: '',
      
      songs: [], playlists: [], playlistSongs: [], playlistDetail: {},
      localSongs: [],
      isLoading: false, tipText: '...',
      tab: 'hot', prevTab: 'hot', viewTitle: '热门推荐', keyword: '',
      
      // 遥控器UI状态
      nowPlaying: { song_mid: '', title: '听你想听的音乐', singer_text: 'QQ音乐', quality: '' }, 
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioVolume: 1.0,
      playQueue: [], playQueueIdx: -1, playMode: 0,
      syncTimer: null, 
      displayQueueLimit: 20, drawerVisible: false, 
      
      showRankModal: false, showQueueModal: false, showLoginModal: false, showLogoutModal: false,
      loginQrSize: 200,
      selectedRank: 26,
      rankList: [ { id: 26, name: '热歌榜' }, { id: 27, name: '新歌榜' }, { id: 4, name: '流行指数' }, { id: 62, name: '飙升榜' }, { id: 57, name: '电音榜' }, { id: 28, name: '网络歌曲' } ],
      
      isLoggedIn: false, credentials: null, userInfo: {},
      credentialStatus: 'none', cookieRefreshPromise: null,
      qrcodeBase64: '', loginStatusText: '请使用手机 QQ 扫码', qrsig: '', ptqrtoken: '', pollTimer: null,
      toastMsg: '', toastTimer: null,
      // 启动动画罩子
      bootCover: true, bootCoverOpacity: 1, bootIconScale: 0.5, _bootFadeTimer: null,
      downloadingMap: {},
      localDurationRepairing: false,
      currentSongPage: 1,
      songRowsPerPage: 10,
      songColumnsPerRow: 3,
      // 本地歌单（与远程歌单 this.playlists 隔离，避免覆盖）
      plPlaylists: [], plViewMode: 'list', plCurrentId: '',
      plPickOpen: false, plPickSongs: [],
      plScanOpen: false, plScanResults: [], plScanPath: ''
    };
  },

  watch: {
    songs() {
      this.resetSongPagination();
    },
    playlistSongs() {
      this.resetSongPagination();
    },
    tab() {
      this.resetSongPagination();
    }
  },

  computed: {
    statusColor() {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#c2e7ff';
    },
    qqCredentialStatusText() {
      if (this.credentialStatus === 'refreshing') return ' · 验证中';
      if (this.credentialStatus === 'network_error') return ' · 暂未验证';
      if (this.credentialStatus === 'valid') return ' · 已验证';
      if (this.credentialStatus === 'invalid') return ' · 已失效';
      return '';
    },
    displaySongs() {
      return this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
    },
    paginatedSongs() {
      let start = (this.currentSongPage - 1) * this.songPageSize;
      return this.displaySongs.slice(start, start + this.songPageSize);
    },
    totalSongPages() {
      return this.displaySongs.length ? Math.ceil(this.displaySongs.length / this.songPageSize) : 0;
    },
    songPageSize() {
      return this.songRowsPerPage * this.songColumnsPerRow;
    },
    songPageItems() {
      let total = this.totalSongPages;
      let current = this.currentSongPage;
      let items = [];
      if (!total) return items;
      if (total <= 7) {
        for (let i = 1; i <= total; i++) items.push({ type: 'page', number: i, label: String(i) });
        return items;
      }
      items.push({ type: 'page', number: 1, label: '1' });
      let start = Math.max(2, current - 1);
      let end = Math.min(total - 1, current + 1);
      if (current <= 3) {
        start = 2;
        end = 4;
      } else if (current >= total - 2) {
        start = total - 3;
        end = total - 1;
      }
      if (start > 2) items.push({ type: 'ellipsis', label: '...' });
      for (let i = start; i <= end; i++) items.push({ type: 'page', number: i, label: String(i) });
      if (end < total - 1) items.push({ type: 'ellipsis', label: '...' });
      items.push({ type: 'page', number: total, label: String(total) });
      return items;
    },
    playlistRows() {
      let rows = [];
      for (let i = 0; i < this.playlists.length; i += 3) {
        let row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    songRows() {
      let rows = [];
      for (let i = 0; i < this.paginatedSongs.length; i += 3) {
        let row = [this.paginatedSongs[i]];
        if (i + 1 < this.paginatedSongs.length) row.push(this.paginatedSongs[i + 1]);
        if (i + 2 < this.paginatedSongs.length) row.push(this.paginatedSongs[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    activeTopTab() {
      if (this.tab === 'playlists') return 'playlists';
      if (this.tab === 'local') return 'local';
      if (this.showRankModal || this.tab === 'rank') return 'rank';
      if (this.tab === 'fav' || this.tab === 'history' || (this.tab === 'playlist_detail' && this.prevTab === 'fav')) return 'mine';
      return 'daily';
    },
    plCurrent() {
      if (!this.plCurrentId) return null;
      for (let i = 0; i < this.plPlaylists.length; i++) {
        if (this.plPlaylists[i] && this.plPlaylists[i].id === this.plCurrentId) return this.plPlaylists[i];
      }
      return null;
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
      let q = this.nowPlaying.quality || '';
      if (q === 'loading') return '获取解析中...';
      if (q === 'error') return '解析失败';
      let m = { 'flac': 'FLAC 无损', '320': '320K', '128': '128K', 'm4a': 'M4A' };
      return (m[q] || 'HQ') + ' 音质';
    }
  },

  mounted() {
    this._pageAlive = true;
    this._activeDownloadTasks = [];
    // 启动动画尽早跑（不等 bridge 初始化）
    setTimeout(() => { this.bootIconScale = 1; }, 350);
    setTimeout(() => {
      this._bootFadeTimer = setInterval(() => {
        this.bootCoverOpacity -= 0.05;
        if (this.bootCoverOpacity <= 0) {
          clearInterval(this._bootFadeTimer);
          this._bootFadeTimer = null;
          this.bootCover = false;
        }
      }, 30);
    }, 700);
    this._bridgeInitTimer = setTimeout(() => {
      this._bridgeInitTimer = null;
      if (!this._pageAlive) return;
      this.initBridge();
      this._initialLoadTimer = setTimeout(() => {
        this._initialLoadTimer = null;
        if (!this._pageAlive) return;
        this.loadCredentials();
        this.goHot();
        // 核心：启动高频读取桌面状态
        this.startSyncDesktopState(); 
      }, 300);
    }, 600);
  },

  methods: {
    tbs(t) { let a = (this.tab === 'playlist_detail' || this.tab === 'search') ? this.prevTab : this.tab; return { backgroundColor: a === t ? 'rgba(255,255,255,0.1)' : 'transparent' }; },
    tfs(t) { let a = (this.tab === 'playlist_detail' || this.tab === 'search') ? this.prevTab : this.tab; return { color: a === t ? '#c2e7ff' : '#8e918f', fontWeight: a === t ? 'bold' : 'normal' }; },
    eatEvent() {},
    showToast(msg, duration) { this.toastMsg = msg; if (this.toastTimer) clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { this.toastMsg = ''; }, duration || 2500); },
    resetSongPagination() { this.currentSongPage = 1; },
    setSongPage(page) {
      if (page < 1 || page > this.totalSongPages || page === this.currentSongPage) return;
      this.currentSongPage = page;
    },
    formatNum(n) { if (!n) return '0'; if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'; if (n >= 10000) return (n / 10000).toFixed(1) + '万'; return n.toString(); },
    formatDur(sec) { if (!sec) return '00:00'; return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0'); },
    formatMs(ms) { if (!ms || ms <= 0) return '00:00'; return this.formatDur(Math.floor(ms / 1000)); },
    normalizeDurationToMs(duration) {
      let value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    getSongDurationMs(song) {
      if (!song) return 0;
      if (song.is_local || song.local_path || song.localPath) {
        return Math.max(Number(song.duration_ms || song.duration || 0), 0);
      }
      return this.normalizeDurationToMs(song.duration);
    },
    normalizeKbData(d) { if (typeof d === 'string') return d; if (d && typeof d === 'object') { if (typeof d.data === 'string') return d.data; if (typeof d.value === 'string') return d.value; if (typeof d.text === 'string') return d.text; } return ''; },
    resText(r) { return r.text ? r.text() : (r.body || r._body || ''); },

    // ================= 导航 =================
    goHot() { this.tab = 'hot'; this.prevTab = 'hot'; this.viewTitle = '热门推荐'; this.playlists = []; this.getHot(); },
    async goSearch() {
      this.prevTab = this.tab;
      this.tab = 'search';
      let kw = await openKeyboard(this.keyword);
      if (kw === null) {
        this.tab = this.prevTab;
        return;
      }
      this.keyword = kw;
      if (kw && kw.trim()) {
        this.viewTitle = '搜索: ' + kw;
        this.doSearch();
      } else {
        this.tab = this.prevTab;
      }
    },
    goRank() { this.showRankModal = true; },
    goHistory() { this.tab = 'history'; this.prevTab = 'history'; this.viewTitle = '播放历史'; this.playlists = []; this.loadHistory(); },
    goFav() { this.tab = 'fav'; this.prevTab = 'fav'; this.viewTitle = '我的收藏歌单'; this.songs = []; this.getUserPlaylists(); },
    goLocal() { this.tab = 'local'; this.prevTab = 'local'; this.viewTitle = '本地音乐'; this.playlists = []; this.loadLocalSongs(); },
    goPlaylists() { this.tab = 'playlists'; this.prevTab = 'playlists'; this.viewTitle = '本地歌单'; this.songs = []; this.playlists = []; this.plViewMode = 'list'; this.plCurrentId = ''; this.plLoadPlaylists(); },

    // ================= 初始化 =================
    initBridge() {
      try {
        let M = null; try { M = globalThis.__frameLabAppsBridge; } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          registerChunkBridge(M); // 页面作用域桥接注入共享模块（裸调 openKeyboard 的偏好读取依赖它）
          this.baseUrl = MUSIC_API_URL; // 注册桥时已按用户线路刷新绑定，重取真实上游
          let actualM = M.default ? M.default : M;
          this.bridge = actualM;
          if (actualM.Fetch || M.Fetch) {
            var self = this;
            var raw = wrapSugarFetch(actualM.Fetch || M.Fetch, function (error) { if (self._pageAlive) self.showToast(error.message || '会员服务暂不可用'); });
            if (this._mediaMemberAccess) this._mediaMemberAccess.dispose();
            this._mediaMemberAccess = createMemberAccess({
              Fetch: raw, statusUrl: MEMBER_STATUS_URL, minimumTier: 'plus',
              getCookie: function () { try { var s = self.Dbase && self.Dbase.read('sys_login_session'); return s && s.cookie || ''; } catch (e) { return ''; } },
              onDenied: function (error) { if (self._pageAlive) self.showToast(error.message); }
            });
            this.Fetch = this._mediaMemberAccess.wrap();
            this._mediaControl = createMediaControl(raw);
          }
          this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null;
          this.Shell = actualM.Shell || M.Shell || null;
        }
      } catch (e) {}
      // ★ v0.3 多上游：桌面动态入口载荷覆盖全局绑定（额外上游的 /music/* 走它自己的根）
      this.applySvcOptions((this.$page && this.$page.loadOptions) || null);
    },
    // ★ 动态入口载荷 → 本实例 ctx 绑定 + 数据隔离域。同一入口重复导航不折腾；
    // 换了隔离域则重载登录态/本地歌/历史。
    applySvcOptions(options) {
      var svc = null;
      try { svc = svcAppFromPayload(options); } catch (e) { svc = null; }
      if (!svc) { this._svcScopeId = ''; return false; }
      var cur = this._svcInfo;
      if (cur && cur.entryId === svc.entryId && cur.svcId === svc.svcId
          && this.baseUrl === svc.ctx.baseUrl) return false;
      this._svcInfo = svc;
      this._svcScopeId = this.resolveSvcScope(svc);
      this.baseUrl = svc.ctx.baseUrl; // 旧端点（/music/*）也指向该上游
      return true;
    },
    // ★ 隔离域=服务名（svcId），不是上游 id：两个上游提供同名服务（都是哔哩/都是qq音乐）
    // = 同一份数据共享不隔离；主上游（entryId=''）恒不隔离——存量用户的 qqmusic_* 键
    // 全是无前缀的，主上游换服务名也不能把历史数据搞丢；额外上游若与主上游同服务名
    // 也归到主上游的无前缀域（同为「qq音乐」就是同一个 qq音乐）。
    resolveSvcScope(svc) {
      if (!svc) return '';
      if (!svc.entryId) return '';
      var sid = String(svc.svcId || '');
      if (!sid) return '';
      try {
        var prim = lmV2Services() || [];
        for (var i = 0; i < prim.length; i++) {
          var p = prim[i];
          if (p && p.type === svc.type && String(p.id || p.type) === sid) return '';
        }
      } catch (e) {}
      return sid;
    },
    onNewOptions: function (options) {
      try {
        var prevScope = this._svcScopeId;
        if (!this.applySvcOptions(options)) return;
        if (this._svcScopeId === prevScope) return;
        // 换上游：重载该域的数据（登录态/本地歌/播放历史）
        this.credentials = null; this.isLoggedIn = false; this.credentialStatus = 'none'; this.userInfo = {};
        this.loadCredentials();
        if (this.tab === 'local') this.loadLocalSongs();
        else if (this.tab === 'history') this.loadHistory();
        else this.goHot();
      } catch (e) {}
    },
    // ★ 数据隔离：隔离域=服务名，非共享域实例的持久化键加 svc_<svcId>_ 前缀。
    // 例外恒全局：播放器是桌面单实例（迷你播控/播控中心），desktop_player_state /
    // desktop_play_queue 跨源共享；desktop_playlists / desktop_music_folders 是跨源容器
    // （在线+本地文件+bili 混排，桌面抽屉统一管理），按域隔离会把歌单拆碎。
    svcStoreKey(key) {
      var scope = this._svcScopeId || '';
      if (!scope || scope === 'primary') return key;
      if (key === 'desktop_player_state' || key === 'desktop_play_queue'
          || key === 'desktop_playlists' || key === 'desktop_music_folders') return key;
      return 'svc_' + scope + '_' + key;
    },
    getLocalMusicKey() {
      return this.svcStoreKey('qqmusic_local_songs');
    },
    getLocalMusicDir() {
      return '/userdisk/loli-frame-lab/music/qqmusic';
    },
    getShellOutput(result) {
      if (result === null || result === undefined) return '';
      if (typeof result === 'string') return result;
      if (result && typeof result.output === 'string') return result.output;
      if (result && typeof result.text === 'string') return result.text;
      return String(result || '');
    },
    async execShellText(cmd) {
      if (!this.Shell) return '';
      let result = '';
      if (typeof this.Shell.execAsync === 'function') result = await this.Shell.execAsync(cmd);
      else if (typeof this.Shell.exec === 'function') result = this.Shell.exec(cmd);
      return this.getShellOutput(result).trim();
    },
    escapeShellDoubleQuoted(text) {
      return String(text === null || text === undefined ? '' : text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },
    parseDurationOutput(raw) {
      const text = String(raw || '').trim();
      if (!text) return 0;
      if (/^\d+(\.\d+)?$/.test(text)) {
        return Math.max(Math.round(parseFloat(text) * 1000), 0);
      }
      const match = text.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
      if (!match) return 0;
      const h = parseInt(match[1], 10) || 0;
      const m = parseInt(match[2], 10) || 0;
      const s = parseInt(match[3], 10) || 0;
      const ms = match[4] ? Math.round(parseFloat('0.' + match[4]) * 1000) : 0;
      return (((h * 60) + m) * 60 + s) * 1000 + ms;
    },
    async probeLocalDurationMs(path) {
      if (!path || !this.Shell) return 0;
      try {
        const escapedPath = this.escapeShellDoubleQuoted(path);
        const raw = await this.execShellText(
          'sh -c \'if [ ! -s "' + escapedPath + '" ]; then exit 0; fi; ' +
          'if command -v ffprobe >/dev/null 2>&1; then ' +
          'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "' + escapedPath + '" 2>/dev/null; ' +
          'else ffmpeg -i "' + escapedPath + '" 2>&1 | sed -n "s/.*Duration: \\([0-9:.]*\\).*/\\1/p" | head -n 1; fi\''
        );
        return this.parseDurationOutput(raw);
      } catch (e) {
        return 0;
      }
    },
    buildLocalSongRecord(entry) {
      const durationMs = Math.max(Number(entry && entry.duration_ms || 0), 0);
      return {
        ...(entry || {}),
        is_local: true,
        duration_ms: durationMs,
        duration: durationMs > 0 ? durationMs : 0
      };
    },
    sanitizeFileName(name) {
      return String(name || '未知歌曲')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    },
    setSongDownloading(songMid, loading) {
      const next = { ...this.downloadingMap };
      if (loading) next[songMid] = true;
      else delete next[songMid];
      this.downloadingMap = next;
    },
    isSongDownloading(song) {
      return !!(song && song.song_mid && this.downloadingMap[song.song_mid]);
    },
    getCurrentDownloadSong() {
      if (!this.nowPlaying || !this.nowPlaying.song_mid) return null;
      let songMid = this.nowPlaying.song_mid;
      let sources = []
        .concat(Array.isArray(this.playQueue) ? this.playQueue : [])
        .concat(Array.isArray(this.playlistSongs) ? this.playlistSongs : [])
        .concat(Array.isArray(this.songs) ? this.songs : [])
        .concat(Array.isArray(this.localSongs) ? this.localSongs : []);
      let matched = sources.find(item => item && item.song_mid === songMid);
      return Object.assign({}, matched || {}, this.nowPlaying);
    },
    async downloadCurrentSong() {
      let song = this.getCurrentDownloadSong();
      if (!song || !song.song_mid) {
        this.showToast('当前没有可下载的歌曲');
        return;
      }
      if (this.isSongDownloading(song)) {
        this.showToast('当前歌曲正在下载');
        return;
      }
      await this.downloadSong(song);
    },
    async repairLocalSongDurations(list) {
      if (!this.Dbase || !Array.isArray(list) || !list.length || this.localDurationRepairing) return;
      this.localDurationRepairing = true;
      try {
        const next = list.slice();
        let changed = false;
        for (let i = 0; i < next.length; i++) {
          const entry = next[i];
          if (!entry) continue;
          const localPath = entry.local_path || entry.localPath || '';
          if (!localPath) continue;
          const durationMs = Math.max(Number(entry.duration_ms || 0), 0);
          if (durationMs > 0) {
            if (Number(entry.duration || 0) !== durationMs || !entry.is_local) {
              next[i] = { ...entry, is_local: true, duration_ms: durationMs, duration: durationMs };
              changed = true;
            }
            continue;
          }
          const probedDurationMs = await this.probeLocalDurationMs(localPath);
          if (probedDurationMs > 0) {
            next[i] = { ...entry, is_local: true, duration_ms: probedDurationMs, duration: probedDurationMs };
            changed = true;
          }
        }
        if (!changed) return;
        this.Dbase.write(this.getLocalMusicKey(), next);
        if (this.tab === 'local') {
          this.localSongs = next.map(item => this.buildLocalSongRecord(item));
          this.songs = this.localSongs.slice();
          this.tipText = this.songs.length ? '' : '暂无本地音乐';
        }
      } catch (e) {
      } finally {
        this.localDurationRepairing = false;
      }
    },
    loadLocalSongs() {
      if (!this.Dbase) {
        this.songs = [];
        this.tipText = '本地数据库不可用';
        return;
      }
      try {
        let list = this.Dbase.read(this.getLocalMusicKey());
        if (!Array.isArray(list)) list = [];
        this.localSongs = list.map(item => this.buildLocalSongRecord(item));
        this.songs = this.localSongs.slice();
        this.tipText = this.songs.length ? '' : '暂无本地音乐';
        this.repairLocalSongDurations(list);
      } catch (e) {
        this.localSongs = [];
        this.songs = [];
        this.tipText = '本地音乐读取失败';
      }
    },
    async saveLocalSongMeta(song, savedPath, ext) {
      if (!this.Dbase || !song || !savedPath) return;
      let key = this.getLocalMusicKey();
      let list = this.Dbase.read(key);
      if (!Array.isArray(list)) list = [];
      const durationMs = await this.probeLocalDurationMs(savedPath);
      let item = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '未知歌曲',
        singer_text: song.singer_text || '未知歌手',
        cover: song.cover || '',
        duration: durationMs > 0 ? durationMs : 0,
        duration_ms: durationMs > 0 ? durationMs : 0,
        local_path: savedPath,
        file_ext: ext || 'mp3',
        sourceType: 'qqmusic',
        platform: 'qqmusic',
        is_local: true,
        downloaded_at: Date.now()
      };
      let idx = list.findIndex(entry => entry && (entry.local_path === savedPath || (entry.song_mid && entry.song_mid === item.song_mid)));
      if (idx >= 0) list.splice(idx, 1);
      list.unshift(item);
      this.Dbase.write(key, list);
      if (this.tab === 'local') this.loadLocalSongs();
    },
    waitForDownload(handle, song, savedPath, ext) {
      return new Promise((resolve, reject) => {
        const task = { timer: null, handle: handle, reject: reject, settled: false };
        if (!Array.isArray(this._activeDownloadTasks)) this._activeDownloadTasks = [];
        this._activeDownloadTasks.push(task);
        const finishTask = (error) => {
          if (task.settled) return;
          task.settled = true;
          if (task.timer) clearInterval(task.timer);
          this._activeDownloadTasks = (this._activeDownloadTasks || []).filter(item => item !== task);
          if (handle && typeof handle.destroy === 'function') {
            try { handle.destroy(); } catch (e) {}
          }
          if (error) reject(error);
          else Promise.resolve(this.saveLocalSongMeta(song, savedPath, ext)).then(resolve).catch(reject);
        };
        task.timer = setInterval(() => {
          try {
            let events = handle && typeof handle.poll === 'function' ? handle.poll() : [];
            let done = false;
            let errorMsg = '';
            for (let i = 0; i < events.length; i++) {
              let evt = events[i];
              if (!evt) continue;
              if (evt.type === 'done') done = true;
              else if (evt.type === 'error') {
                done = true;
                errorMsg = String(evt.data || evt.message || 'download error');
              }
            }
            if (!done && handle && typeof handle.isFinished === 'function' && handle.isFinished()) done = true;
            if (!done) return;
            if (errorMsg) {
              finishTask(new Error(errorMsg));
              return;
            }
            finishTask(null);
          } catch (e) {
            finishTask(e);
          }
        }, 400);
      });
    },
    cancelActiveDownloads() {
      const tasks = Array.isArray(this._activeDownloadTasks) ? this._activeDownloadTasks.slice() : [];
      this._activeDownloadTasks = [];
      tasks.forEach(task => {
        if (!task || task.settled) return;
        task.settled = true;
        if (task.timer) clearInterval(task.timer);
        if (task.handle && typeof task.handle.abort === 'function') {
          try { task.handle.abort(); } catch (e) {}
        }
        if (task.handle && typeof task.handle.destroy === 'function') {
          try { task.handle.destroy(); } catch (e) {}
        }
        if (typeof task.reject === 'function') task.reject(new Error('page closed'));
      });
    },
    async resolveDownloadUrl(song) {
      if (!this.Fetch || !song || !song.song_mid) return null;
      const creds = this.credentials || null;
      const qualities = creds ? ['F000|flac', 'M800|mp3', 'M500|mp3', 'C400|m4a'] : ['M800|mp3', 'M500|mp3', 'C400|m4a'];
      try {
        const res = await this.Fetch.fetch(this.baseUrl + '/music/song/url/multi', {
          method: 'POST',
          timeout: 15,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            song_mid: song.song_mid,
            media_mid: song.media_mid || '',
            qualities: qualities
          }, creds || {}))
        });
        if (res && res.ok) {
          const data = JSON.parse(this.resText(res));
          const urls = data && data.data && Array.isArray(data.data.urls) ? data.data.urls : [];
          const found = urls.find(item => item && item.has_url && item.play_url);
          if (found) {
            return {
              url: found.play_url,
              ext: found.quality === 'F000|flac' ? 'flac' : (found.quality === 'C400|m4a' ? 'm4a' : 'mp3')
            };
          }
        }
      } catch (e) {}

      const fallbackQualities = creds ? ['flac', '320', '128', 'm4a'] : ['320', '128', 'm4a'];
      for (let i = 0; i < fallbackQualities.length; i++) {
        const quality = fallbackQualities[i];
        try {
          const res = await this.Fetch.fetch(this.baseUrl + '/music/song/url', {
            method: 'POST',
            timeout: 12,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({
              song_mid: song.song_mid,
              media_mid: song.media_mid || '',
              quality: quality
            }, creds || {}))
          });
          if (!res || !res.ok) continue;
          const data = JSON.parse(this.resText(res));
          if (data && data.code === 1 && data.data && data.data.has_url && data.data.play_url) {
            return {
              url: data.data.play_url,
              ext: quality === 'flac' ? 'flac' : (quality === 'm4a' ? 'm4a' : 'mp3')
            };
          }
        } catch (e) {}
      }
      return null;
    },
    async downloadSong(song) {
      if (!song || !song.song_mid) return;
      if (this.isSongDownloading(song)) {
        this.showToast('当前歌曲正在下载');
        return;
      }
      if (!this.Fetch && !this.Shell) {
        this.showToast('下载环境不可用');
        return;
      }
      this.setSongDownloading(song.song_mid, true);
      try {
        this.showToast('开始下载: ' + (song.title || '当前歌曲'));
        const resolved = await this.resolveDownloadUrl(song);
        if (!resolved || !resolved.url) {
          this.showToast('无法获取下载地址');
          return;
        }
        const dir = this.getLocalMusicDir();
        const fileName = this.sanitizeFileName((song.title || '未知歌曲') + ' - ' + (song.singer_text || '未知歌手')) + '.' + (resolved.ext || 'mp3');
        const savedPath = dir + '/' + fileName;
        if (this.Fetch && typeof this.Fetch.downloadFile === 'function') {
          let handle = this.Fetch.downloadFile(resolved.url, savedPath, { timeout: 1800 });
          await this.waitForDownload(handle, song, savedPath, resolved.ext || 'mp3');
        } else if (this.Shell && typeof this.Shell.execAsync === 'function') {
          await this.Shell.execAsync('sh -c \'mkdir -p "' + this.escapeShellDoubleQuoted(dir) + '" && rm -f "' + this.escapeShellDoubleQuoted(savedPath) + '" && curl -k -L --connect-timeout 30 --max-time 1800 "' + this.escapeShellDoubleQuoted(resolved.url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '"\'');
          await this.saveLocalSongMeta(song, savedPath, resolved.ext || 'mp3');
        } else if (this.Shell && typeof this.Shell.exec === 'function') {
          this.Shell.exec('sh -c \'mkdir -p "' + this.escapeShellDoubleQuoted(dir) + '" && rm -f "' + this.escapeShellDoubleQuoted(savedPath) + '" && curl -k -L --connect-timeout 30 --max-time 1800 "' + this.escapeShellDoubleQuoted(resolved.url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '"\'');
          await this.saveLocalSongMeta(song, savedPath, resolved.ext || 'mp3');
        } else {
          throw new Error('download unavailable');
        }
        if (this._pageAlive) this.showToast('下载完成');
      } catch (e) {
        if (this._pageAlive) this.showToast('下载失败');
      } finally {
        if (this._pageAlive) this.setSongDownloading(song.song_mid, false);
      }
    },
    normalizeQqMusicCredentials(raw) {
      if (!raw || typeof raw !== 'object') return null;
      let musicKey = String(raw.music_key || raw.musickey || '').trim();
      let refreshKey = String(raw.refresh_key || '').trim();
      let refreshToken = String(raw.refresh_token || '').trim();
      let uin = String(raw.qq_number || raw.uin || '').trim();
      let nickname = String(raw.nickname || raw.nick || '').trim();
      if (!musicKey) return null;
      return Object.assign({}, raw, {
        music_key: musicKey,
        musickey: musicKey,
        qq_number: uin || String(raw.qq_number || '').trim(),
        uin: uin || String(raw.uin || '').trim(),
        refresh_key: refreshKey,
        refresh_token: refreshToken,
        nickname: nickname || String(raw.nickname || '').trim()
      });
    },
    extractRefreshCredentials(payload) {
      if (!payload || typeof payload !== 'object') return null;
      let data = payload.data && typeof payload.data === 'object' ? payload.data : null;
      let candidates = [];
      if (data) {
        if (data.credentials && typeof data.credentials === 'object') candidates.push(data.credentials);
        if (data.cookie && typeof data.cookie === 'object') candidates.push(data.cookie);
        candidates.push(data);
      }
      candidates.push(payload);
      for (let i = 0; i < candidates.length; i++) {
        let normalized = this.normalizeQqMusicCredentials(candidates[i]);
        if (normalized) return normalized;
      }
      return null;
    },
    getRefreshErrorMessage(payload) {
      if (!payload || typeof payload !== 'object') return '未知错误';
      return payload.error || payload.message || payload.msg || '未知错误';
    },
    describeQqRefreshPayload(payload) {
      let fields = [];
      const safeName = (name) => {
        let text = String(name || '').replace(/[^a-zA-Z0-9_.\[\]-]/g, '_');
        return text.slice(0, 48) || 'field';
      };
      const walk = (value, path, depth) => {
        if (fields.length >= 48 || depth > 5) return;
        if (Array.isArray(value)) {
          fields.push({ path: path || '$', type: 'array', length: value.length });
          for (let i = 0; i < value.length && i < 8; i++) walk(value[i], (path || '$') + '[' + i + ']', depth + 1);
          return;
        }
        if (value && typeof value === 'object') {
          fields.push({ path: path || '$', type: 'object', length: Object.keys(value).length });
          Object.keys(value).slice(0, 24).forEach((key) => {
            walk(value[key], (path ? path + '.' : '') + safeName(key), depth + 1);
          });
          return;
        }
        fields.push({
          path: path || '$',
          type: value === null ? 'null' : typeof value,
          length: typeof value === 'string' ? value.length : 0
        });
      };
      walk(payload, '', 0);
      return fields;
    },
    appendQqRefreshLog(stage, res, payload, result) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      try {
        let rawCode = payload && typeof payload === 'object' ? payload.code : null;
        let numericCode = rawCode === null || rawCode === undefined || rawCode === '' ? null : Number(rawCode);
        this.Dbase.appendLog('qqmusic_refresh', JSON.stringify({
          time: new Date().toISOString(),
          stage: String(stage || 'unknown').slice(0, 32),
          http: res && Number.isFinite(Number(res.status)) ? Number(res.status) : 0,
          code: Number.isFinite(numericCode) ? numericCode : null,
          result: String(result || '').slice(0, 32),
          fields: this.describeQqRefreshPayload(payload)
        }));
      } catch (e) {}
    },
    isQqInPlaceRefreshSuccess(payload) {
      if (!payload || typeof payload !== 'object' || Number(payload.code) !== 0) return false;
      return String(payload.error || payload.message || payload.msg || '').trim() === '访问成功';
    },
    getQqRefreshState(uin) {
      if (!this.Dbase || !uin) return null;
      try {
        let state = this.Dbase.read(this.svcStoreKey('qqmusic_last_refresh_v2'));
        if (!state || typeof state !== 'object') return null;
        if (String(state.uin || '') !== String(uin)) return null;
        let refreshedAt = Number(state.refreshed_at || 0);
        return refreshedAt > 0 ? { uin: String(uin), refreshed_at: refreshedAt } : null;
      } catch (e) { return null; }
    },
    saveQqRefreshState(uin, refreshedAt) {
      if (!this.Dbase || !uin) return;
      try {
        this.Dbase.write(this.svcStoreKey('qqmusic_last_refresh_v2'), {
          uin: String(uin),
          refreshed_at: Number(refreshedAt || Date.now())
        });
      } catch (e) {}
    },
    clearQqRefreshState() {
      if (!this.Dbase) return;
      try { this.Dbase.delete(this.svcStoreKey('qqmusic_last_refresh')); } catch (e) {}
      try { this.Dbase.delete(this.svcStoreKey('qqmusic_last_refresh_v2')); } catch (e) {}
    },
    isConfirmedQqCredentialError(payload) {
      let message = this.getRefreshErrorMessage(payload).toLowerCase();
      return /cookie|music.?key|credential|token|登录|失效|过期|无效|凭证/.test(message);
    },
    loadCredentials() {
      if (!this.Dbase) return;
      try {
        let c = this.normalizeQqMusicCredentials(this.Dbase.read(this.svcStoreKey('qqmusic_credentials')));
        if (c && c.music_key) {
          this.credentials = c;
          this.isLoggedIn = true;
          this.credentialStatus = 'refreshing';
          this.userInfo = { nick: c.nickname || c.qq_number || '' };
          this.Dbase.write(this.svcStoreKey('qqmusic_credentials'), c);
          this.refreshCookie();
        }
      } catch (e) {}
    },
    manualRefreshCookie() {
      if (this.cookieRefreshPromise) {
        this.showToast('Cookie 正在刷新，请稍候');
        return this.cookieRefreshPromise;
      }
      this.showToast('正在刷新 Cookie...');
      return this.refreshCookie(true);
    },
    refreshCookie(manual = false) {
      if (!this.Fetch || !this.credentials) return Promise.resolve(false);
      if (this.cookieRefreshPromise) return this.cookieRefreshPromise;
      let currentCreds = this.normalizeQqMusicCredentials(this.credentials);
      let uin = String((currentCreds && (currentCreds.qq_number || currentCreds.uin)) || '').trim();
      let musicKey = String((currentCreds && currentCreds.music_key) || '').trim();
      if (!uin || !musicKey) {
        this.credentialStatus = 'invalid';
        this.isLoggedIn = false;
        if (manual) this.showToast('刷新失败: 缺少账号或 music_key');
        return Promise.resolve(false);
      }
      if (!manual) {
        let refreshState = this.getQqRefreshState(uin);
        if (refreshState && Date.now() - refreshState.refreshed_at < 12 * 3600 * 1000) {
          this.credentialStatus = 'valid';
          return Promise.resolve(true);
        }
      }

      let requestBody = {
        uin: uin,
        musickey: musicKey,
        music_key: musicKey
      };
      // 兼容未来返回 refresh material 的服务端；空字段不发送。
      if (currentCreds && currentCreds.refresh_key) requestBody.refresh_key = currentCreds.refresh_key;
      if (currentCreds && currentCreds.refresh_token) requestBody.refresh_token = currentCreds.refresh_token;

      this.credentialStatus = 'refreshing';
      let task = this.Fetch.fetch(MUSIC_API_URL + '/music/cookie/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        timeout: 15
      }).then(res => {
        let data = null;
        try {
          data = JSON.parse(this.resText(res));
        } catch (e) {
          this.credentialStatus = 'network_error';
          this.appendQqRefreshLog('json_error', res, null, 'temporary_failure');
          if (manual) this.showToast('刷新服务返回异常');
          return false;
        }
        let creds = this.extractRefreshCredentials(data);
        if ((data.code === 1 || data.code === 200 || data.code === 0) && creds && creds.music_key) {
          if (!creds.nickname && currentCreds && currentCreds.nickname) creds.nickname = currentCreds.nickname;
          if (!creds.qq_number && currentCreds && currentCreds.qq_number) creds.qq_number = currentCreds.qq_number;
          if (!creds.uin && currentCreds && currentCreds.uin) creds.uin = currentCreds.uin;
          if (!creds.refresh_key && currentCreds && currentCreds.refresh_key) creds.refresh_key = currentCreds.refresh_key;
          if (!creds.refresh_token && currentCreds && currentCreds.refresh_token) creds.refresh_token = currentCreds.refresh_token;
          this.credentials = this.normalizeQqMusicCredentials(Object.assign({}, currentCreds || {}, this.credentials || {}, creds));
          this.isLoggedIn = true;
          this.credentialStatus = 'valid';
          if (this.Dbase) this.Dbase.write(this.svcStoreKey('qqmusic_credentials'), this.credentials);
          this.saveQqRefreshState(uin, Date.now());
          this.userInfo = { nick: this.credentials.nickname || this.credentials.qq_number || '' };
          this.appendQqRefreshLog('response', res, data, 'success_credentials');
          if (manual) this.showToast('Cookie 刷新成功');
          return true;
        }
        // 当前代理会把 vkeys 的就地续期成功包装成 HTTP 500/code=0/“访问成功”，
        // 且不会返回新 musickey。此时保留原 key 即为正确结果。
        if (this.isQqInPlaceRefreshSuccess(data)) {
          this.credentials = this.normalizeQqMusicCredentials(Object.assign({}, currentCreds || {}, this.credentials || {}));
          this.isLoggedIn = true;
          this.credentialStatus = 'valid';
          if (this.Dbase) this.Dbase.write(this.svcStoreKey('qqmusic_credentials'), this.credentials);
          this.saveQqRefreshState(uin, Date.now());
          this.userInfo = { nick: this.credentials.nickname || this.credentials.qq_number || '' };
          this.appendQqRefreshLog('response', res, data, 'success_in_place');
          if (manual) this.showToast('Cookie 刷新成功');
          return true;
        }
        if (this.isConfirmedQqCredentialError(data)) {
          this.credentialStatus = 'invalid';
          this.isLoggedIn = false;
        } else {
          this.credentialStatus = 'network_error';
        }
        this.appendQqRefreshLog(res && res.ok ? 'business_error' : 'http_error', res, data,
          this.credentialStatus === 'invalid' ? 'credential_invalid' : 'temporary_failure');
        if (manual || this.credentialStatus === 'invalid') {
          this.showToast(this.credentialStatus === 'invalid' ? 'Cookie 已失效，请重新登录' : '刷新服务暂时不可用');
        }
        return false;
      }).catch((e) => {
        this.credentialStatus = 'network_error';
        this.appendQqRefreshLog('network_error', null, null, 'temporary_failure');
        if (manual) this.showToast('刷新服务暂时不可用');
        return false;
      });
      this.cookieRefreshPromise = task.then((result) => {
        this.cookieRefreshPromise = null;
        return result;
      }, (error) => {
        this.cookieRefreshPromise = null;
        throw error;
      });
      return this.cookieRefreshPromise;
    },

    // 核心：读取桌面引擎的实时状态，刷新UI
    startSyncDesktopState() {
      if (this.syncTimer) return;
      this.syncDesktopState();
      this.syncTimer = setInterval(() => this.syncDesktopState(), 1000);
    },
    syncDesktopState() {
      if (!this._pageAlive || !this._mediaControl || this._syncDesktopPending) return;
      this._syncDesktopPending = true;
      this._mediaControl.state().then(state => {
        if (!this._pageAlive) return;
          if (state) {
            if(state.error)this._labError=state.error;
            // 修复 1：绝对服从桌面的 nowPlaying 状态，解决闪烁问题。
            // HTTP 快照每次是新对象，只更新发生变化的字段。
            if (state.nowPlaying && state.nowPlaying.song_mid &&
                (!this.nowPlaying || this.nowPlaying.song_mid !== state.nowPlaying.song_mid || this.nowPlaying.quality !== state.nowPlaying.quality)) {
              this.nowPlaying = state.nowPlaying;
            }

            if(!state.nowPlaying||!state.nowPlaying.song_mid)this.nowPlaying={};
            if (this.audioPlaying !== state.playing) this.audioPlaying = state.playing;
            if (this.audioPaused !== state.paused) this.audioPaused = state.paused;
            if (this.audioPosition !== state.position) this.audioPosition = state.position;
            var dur = this.normalizeDurationToMs(state.duration);
            if (this.audioDuration !== dur) this.audioDuration = dur;
            if (this.playMode !== state.mode) this.playMode = state.mode;
            var vol = state.volume !== undefined ? state.volume : 1.0;
            if (this.audioVolume !== vol) this.audioVolume = vol;
          }

          let queue = state.queue;
          if (Array.isArray(queue)) {
            // 队列几乎不变：签名（长度+首尾曲 id+当前曲）没变就跳过整组赋值
            var qsig = queue.length + ':' + (queue.length ? queue[0].song_mid : '') +
                       ':' + (queue.length ? queue[queue.length - 1].song_mid : '');
            var npId = this.nowPlaying && this.nowPlaying.song_mid;
            if (qsig !== this._lastQueueSig || npId !== this._lastQueueNpId) {
              this._lastQueueSig = qsig;
              this._lastQueueNpId = npId;
              this.playQueue = queue;
              this.playQueueIdx = npId ? this.playQueue.findIndex(q => q.song_mid === npId) : -1;
            }
          } else if (this.playQueue && this.playQueue.length) {
            this.playQueue = [];
            this.playQueueIdx = -1;
          }

      }).catch(() => {}).then(() => { this._syncDesktopPending = false; });
    },

    // ================= 登录及注销 =================
    onLoginBtnClick() { if (this.isLoggedIn) { this.showLogoutModal = true; } else { this.updateLoginQrSize(); this.showLoginModal = true; this.initLogin(); } },
    // 登录二维码全屏铺放：按屏幕短边定方（960x266 逻辑屏顶到约 238px）
    updateLoginQrSize() {
      var w = 0, h = 0;
      try {
        if (this.Shell && typeof this.Shell.getScreenSize === 'function') {
          var s = this.Shell.getScreenSize() || {};
          w = Number(s.width) || 0; h = Number(s.height) || 0;
        }
      } catch (e) {}
      var shortSide = Math.min(w, h) || 266;
      // 上限 240：物理尺寸/旋转上报异常时也不会顶破矮屏
      this.loginQrSize = Math.round(Math.min(240, Math.max(160, shortSide - 28)));
    },
    logout() { this.isLoggedIn = false; this.credentials = null; this.userInfo = {}; this.credentialStatus = 'none'; this.showLogoutModal = false; if (this.Dbase) { this.Dbase.delete(this.svcStoreKey('qqmusic_credentials')); } this.clearQqRefreshState(); this.showToast('已安全退出登录'); this.goHot(); },
    initLogin() {
      if (!this.Fetch) return;this.stopPolling();const epoch=this._loginEpoch=(this._loginEpoch||0)+1;this.qrcodeBase64 = ''; this.loginStatusText = '正在获取二维码...';
      this.Fetch.fetch(this.baseUrl + '/music/login/qrcode/generate', { method: 'GET', timeout: 15 }).then(res => {
        if(epoch!==this._loginEpoch||!this.showLoginModal||this._pageAlive===false)return;
        if (res.ok) {
          let data = JSON.parse(this.resText(res));
          if (data.code === 1 && data.data) { this.qrcodeBase64 = data.data.qrcode_base64; this.qrsig = data.data.qrsig; this.ptqrtoken = data.data.ptqrtoken; this.loginStatusText = '请使用手机 QQ 扫码'; this.pollLoginStatus(); } else { this.loginStatusText = '获取二维码失败'; }
        }
      }).catch(() => { if(epoch===this._loginEpoch&&this.showLoginModal&&this._pageAlive!==false)this.loginStatusText = '网络请求失败'; });
    },
    pollLoginStatus() {
      this.stopPolling();const epoch=this._loginEpoch;this._loginPollBusy=false;
      this.pollTimer = setInterval(() => {
        if (!this.showLoginModal||this._pageAlive===false||epoch!==this._loginEpoch) { this.stopPolling(); return; }
        if(this._loginPollBusy)return;this._loginPollBusy=true;
        this.Fetch.fetch(this.baseUrl + '/music/login/qrcode/poll?qrsig=' + this.qrsig + '&ptqrtoken=' + this.ptqrtoken, { method: 'GET', timeout: 10 }).then(res => {
          if(epoch!==this._loginEpoch||!this.showLoginModal||this._pageAlive===false)return;
          if (res.ok) {
            let data = JSON.parse(this.resText(res));
            if (data.code === 1 && data.data) {
              let status = data.data.status;
              if (status === 'scanned') { this.loginStatusText = '已扫码，请在手机上确认'; }
              else if (status === 'expired') { this.loginStatusText = '二维码已失效，请重新打开'; this.stopPolling(); }
              else if (status === 'success') {
                this.loginStatusText = '登录成功！正在加载...';
                this.stopPolling();
                let creds = this.normalizeQqMusicCredentials(data.data.credentials);
                if (creds && creds.music_key) {
                  this.clearQqRefreshState();
                  this.credentials = creds;
                  this.isLoggedIn = true;
                  this.credentialStatus = 'valid';
                  this.userInfo = { nick: creds.nickname || creds.qq_number };
                  if (this.Dbase) this.Dbase.write(this.svcStoreKey('qqmusic_credentials'), creds);
                  // ⚠️ 修复重点：强制关闭登录弹窗
                  this.showLoginModal = false;
                  this.showToast('登录成功');
                  this.goHot();
                } else {
                  this.loginStatusText = '授权失败，请重试';
                }
              }
            }
          }
        }).catch(()=>{if(epoch===this._loginEpoch&&this.showLoginModal)this.loginStatusText='网络异常，稍后重试';}).then(()=>{if(epoch===this._loginEpoch)this._loginPollBusy=false;});
      }, 3000);
    },
    closeLoginModal() { this._loginEpoch=(this._loginEpoch||0)+1;this.showLoginModal = false; this.stopPolling(); },
    stopPolling() { if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; } },

    // ================= 数据请求 =================
    getHot() {
      if (!this.Fetch) return; this.isLoading = true; this.songs = []; this.tipText = '加载中...';
      this.Fetch.fetch(this.baseUrl + '/music/hot?limit=30', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; } }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    doSearch() {
      if (!this.Fetch || !this.keyword) return; this.isLoading = true; this.songs = []; this.playlists = []; this.tipText = '搜索中...';
      let body = { keyword: this.keyword, page: 1, page_size: 30 }; if (this.credentials) Object.assign(body, this.credentials);
      this.Fetch.fetch(this.baseUrl + '/music/search', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; if (this.songs.length === 0) this.tipText = '未搜索到相关歌曲'; } else { this.songs = []; this.tipText = data.error || '未搜索到结果'; } } else { this.tipText = '搜索请求失败'; }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; this.tipText = '网络请求异常，请重试'; });
    },
    loadRank(topId, name) {
      if (!this.Fetch) return; this.selectedRank = topId; this.showRankModal = false; this.tab = 'rank'; this.prevTab = 'rank'; this.viewTitle = '榜单: ' + name; this.isLoading = true; this.songs = []; this.playlists = [];
      this.Fetch.fetch(this.baseUrl + '/music/toplist?top_id=' + topId + '&num=50', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); this.songs = data.data ? data.data.songs : []; } this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    getUserPlaylists() {
      if (!this.Fetch || !this.isLoggedIn) return; this.isLoading = true; this.playlists = []; this.songs = [];
      this.Fetch.fetch(this.baseUrl + '/music/user/playlists', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.credentials) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.playlists = (data.data.playlists || []).map(item => ({ playlist_id: item.tid, dir_id: item.dir_id, title: item.diss_name, cover: item.diss_cover || '', song_cnt: item.song_cnt })); } }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    onPlaylistClick(pl) {
      if (!this.Fetch) return; this.prevTab = this.tab; this.tab = 'playlist_detail'; this.viewTitle = pl.title; this.isLoading = true; this.playlistDetail = pl; this.playlistSongs = [];
      let isFav = (pl.dir_id === 201 && this.credentials); let url = isFav ? (this.baseUrl + '/music/user/favorites') : (this.baseUrl + '/music/playlist/' + (pl.playlist_id || pl.tid) + '?num=1000');
      let opts = isFav ? { method: 'POST', timeout: 20, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, this.credentials, { page: 1, num: 1000 })) } : { method: 'GET', timeout: 15 };
      this.Fetch.fetch(url, opts).then(res => { this.isLoading = false; if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) this.playlistSongs = data.data.songs || []; } }).catch(() => { this.isLoading = false; });
    },
    closePlaylistDetail() { this.tab = this.prevTab; this.playlistSongs = []; let m = { hot: '热门推荐', fav: '我的收藏歌单', rank: '排行榜单', history: '播放历史' }; this.viewTitle = m[this.tab] || ''; },

    // ================= 本地歌单（pl 前缀：包装 playlistMixin，与远程歌单 this.playlists 隔离） =================
    plLoadPlaylists() {
      let db = this.Dbase || null;
      if (!db) return [];
      try {
        let list = db.read('desktop_playlists');
        this.plPlaylists = Array.isArray(list) ? list : [];
      } catch (e) {
        this.plPlaylists = [];
      }
      return this.plPlaylists;
    },
    plCreatePlaylist(name) {
      this.playlists = this.plPlaylists.slice(); // 混入方法操作 this.playlists，先同步为本地快照
      let id = this.createPlaylist(name);
      this.plLoadPlaylists();
      return id;
    },
    plPlaylistById(plId) {
      if (!plId) return null;
      for (let i = 0; i < this.plPlaylists.length; i++) {
        if (this.plPlaylists[i] && this.plPlaylists[i].id === plId) return this.plPlaylists[i];
      }
      return null;
    },
    plDeletePlaylist(plId) {
      this.playlists = this.plPlaylists.slice();
      this.deletePlaylist(plId);
      this.plLoadPlaylists();
    },
    plAddSongsToPlaylist(plId, songs) {
      this.playlists = this.plPlaylists.slice();
      let n = this.addSongsToPlaylist(plId, songs);
      this.plLoadPlaylists();
      return n;
    },
    plRemoveSongFromPlaylist(plId, index) {
      this.playlists = this.plPlaylists.slice();
      this.removeSongFromPlaylist(plId, index);
      this.plLoadPlaylists();
    },
    plPlayPlaylist(plId, startIndex) {
      let pl = this.plPlaylistById(plId);
      if (!pl || !pl.songs || !pl.songs.length) return false;
      this.sendMusicCommand({ action: 'play_list_at', list: pl.songs.slice(), index: typeof startIndex === 'number' ? startIndex : 0 });
      return true;
    },
    plPlayPlaylistSong(plId, index) {
      let pl = this.plPlaylistById(plId);
      if (!pl || !pl.songs || typeof index !== 'number' || index < 0 || index >= pl.songs.length) return false;
      this.sendMusicCommand({ action: 'play_song', song: pl.songs[index] });
      return true;
    },
    // 列表视图快捷播放
    plQuickPlay(plId) {
      let ok = this.plPlayPlaylist(plId, 0);
      this.showToast(ok ? '已发送整单至桌面播控' : '歌单为空，无法播放');
    },
    // 新建歌单（openKeyboard 输入，复用 base.js）
    async plOpenCreate() {
      let name = await openKeyboard('新歌单');
      if (name === null) return;
      name = String(name || '').trim();
      if (!name) name = '新建歌单';
      let id = this.plCreatePlaylist(name);
      this.plViewMode = 'detail';
      this.plCurrentId = id;
      this.showToast('已创建歌单「' + name + '」');
    },
    // 歌单详情
    plOpenDetail(pl) {
      if (!pl || !pl.id) return;
      this.plCurrentId = pl.id;
      this.plViewMode = 'detail';
    },
    plBackToList() { this.plViewMode = 'list'; this.plCurrentId = ''; },
    plDeleteCurrent() {
      if (!this.plCurrent) return;
      let name = this.plCurrent.name || '';
      this.plDeletePlaylist(this.plCurrent.id);
      this.plViewMode = 'list';
      this.plCurrentId = '';
      this.showToast('已删除歌单「' + name + '」');
    },
    plPlayCurrent() {
      if (!this.plCurrent) return;
      let ok = this.plPlayPlaylist(this.plCurrent.id, 0);
      this.showToast(ok ? '已发送整单至桌面播控' : '歌单为空，无法播放');
    },
    plPlaySongAt(index) {
      let ok = this.plPlayPlaylistSong(this.plCurrentId, index);
      if (ok) this.showToast('已发送至桌面播控');
    },
    plRemoveAt(index) {
      this.plRemoveSongFromPlaylist(this.plCurrentId, index);
      if (!this.plCurrent || !this.plCurrent.songs || this.plCurrent.songs.length === 0) {
        this.plViewMode = 'list';
        this.plCurrentId = '';
      }
    },
    // 歌单选择器
    plOpenPickSong(s) {
      if (!s) return;
      this.plPickSongs = [s];
      this.plPickOpen = true;
    },
    plPickAdd(plId) {
      let n = this.plAddSongsToPlaylist(plId, this.plPickSongs);
      let pl = this.plPlaylistById(plId);
      this.plPickOpen = false;
      this.plPickSongs = [];
      this.showToast(n > 0 ? ('已加入「' + (pl ? pl.name : '') + '」' + n + ' 首') : '歌曲已在歌单中');
    },
    async plPickCreate() {
      let name = await openKeyboard('新歌单');
      if (name === null) return;
      name = String(name || '').trim();
      if (!name) name = '新建歌单';
      let id = this.plCreatePlaylist(name);
      let n = this.plAddSongsToPlaylist(id, this.plPickSongs);
      this.plPickOpen = false;
      this.plPickSongs = [];
      this.showToast('已创建「' + name + '」并加入 ' + n + ' 首');
    },
    plPickClose() { this.plPickOpen = false; this.plPickSongs = []; },
    // 本地文件夹扫描
    async plOpenScan() {
      let path = await openKeyboard('/userdisk/loli-frame-lab/music/qqmusic');
      if (path === null) return;
      path = String(path || '').trim();
      if (!path) { this.showToast('请输入文件夹路径'); return; }
      this.plScanPath = path;
      this.plScanResults = [];
      this.plScanOpen = true;
      this.playlistScanning = true;
      try {
        let list = await this.scanFolderForMusic(path, { recursive: true, includeVideo: true });
        this.plScanResults = Array.isArray(list) ? list : [];
        if (this.plScanResults.length > 0) this.addMusicFolder(path);
        else this.showToast('未发现音频文件');
      } catch (e) {
        this.plScanResults = [];
        this.showToast('扫描失败: ' + (e && e.message ? e.message : '未知错误'));
      } finally {
        this.playlistScanning = false;
      }
    },
    plScanPlayAll() {
      if (!this.plScanResults.length) return;
      this.sendMusicCommand({ action: 'play_list_at', list: this.plScanResults.slice(), index: 0 });
      this.plScanOpen = false;
      this.showToast('已发送 ' + this.plScanResults.length + ' 首至桌面播控');
    },
    plScanAddAll() {
      if (!this.plScanResults.length) return;
      this.plPickSongs = this.plScanResults.slice();
      this.plPickOpen = true;
    },
    plScanClose() { this.plScanOpen = false; this.plScanResults = []; },


    // ================= 播放指令发送 (遥控器) =================
    playAllCurrentView() {
      let list = this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
      if (!list || !list.length) return;
      this.showToast('已发送完整列表至桌面播控');
      this.sendMusicCommand({ action: 'play_list', list: list });
    },
    onSongClick(s) {
      this.showToast('已发送至桌面播控: ' + s.title);
      this.nowPlaying = { ...s, quality: 'loading' }; // 乐观UI：先变黄字转菊花
      this.sendMusicCommand({ action: 'play_song', song: s });
      this.saveListenHistory(s);
    },
    jumpToQueue(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let s = this.playQueue[idx];
      this.nowPlaying = { ...s, quality: 'loading' };
      this.sendMusicCommand({ action: 'play_song', song: s });
      this.showQueueModal = false;
    },
    emitMusicCommand(payload) { return this.sendMusicCommand(payload); },
    sendMusicCommand(payload) {
      if (!this._mediaMemberAccess || !this._mediaControl) return Promise.resolve(false);
      return this._mediaMemberAccess.refresh(false).then(state => {
        if (!this._pageAlive || !memberAllows(state, 'plus')) throw new Error('音乐需要 Plus 及以上会员');
        return this._mediaControl.command(Object.assign({}, payload, { qqMusicCredentials: this.credentials || null }));
      }).then(() => true).catch(error => { if (this._pageAlive) this.showToast(error.message || '桌面播控暂不可用'); return false; });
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

    // 发送控制指令
    togglePlayPause() { this.sendMusicCommand({ action: 'toggle' }); },
    playPrev() { this.sendMusicCommand({ action: 'prev' }); },
    playNext() { this.sendMusicCommand({ action: 'next' }); },
    togglePlayMode() { this.sendMusicCommand({ action: 'toggle_mode' }); },
    volUp() { this.sendMusicCommand({ action: 'vol_up' }); },
    volDown() { this.sendMusicCommand({ action: 'vol_down' }); },

    saveListenHistory(s) {
      if (!this.Dbase || !s) return;
      try {
        let key = this.svcStoreKey('qqmusic_listen_history'); let list = this.Dbase.read(key) || []; let mid = s.song_mid;
        if (mid) { let idx = list.findIndex(item => item.song_mid === mid); if (idx > -1) list.splice(idx, 1); }
        list.unshift({ song_mid: mid, media_mid: s.media_mid || mid, title: s.title, singer_text: s.singer_text, cover: s.cover, duration: s.duration, time: Date.now() });
        if (list.length > 200) list = list.slice(0, 200); this.Dbase.write(key, list);
      } catch (e) {}
    },
    loadHistory() {
      if (!this.Dbase) { this.tipText = '无记录'; return; }
      try {
        let list = this.Dbase.read(this.svcStoreKey('qqmusic_listen_history'));
        if (!list || !list.length) { this.tipText = '无记录'; this.songs = []; return; }
        this.songs = list; this.tipText = '';
      } catch (e) { this.tipText = '读取失败'; this.songs = []; }
    }
  },

  beforeDestroy() {
    if (this._mediaMemberAccess) this._mediaMemberAccess.dispose();
    this._pageAlive = false;
    clearDesktopActivity(this, 'apps_music');
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    if (this._initialLoadTimer) clearTimeout(this._initialLoadTimer);
    this._bridgeInitTimer = null;
    this._initialLoadTimer = null;
    this.cancelActiveDownloads();
    this.stopPolling();
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this._bootFadeTimer) { clearInterval(this._bootFadeTimer); this._bootFadeTimer = null; }
  }
};
