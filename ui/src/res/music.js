// music.js - 修复跳过歌曲导致封面/歌词错位
import { FANQIE_API_URL, MUSIC_API_URL } from './base.js';
import { getSongUrlInfo as getNeteaseSongUrlInfo, getLyric as getNeteaseLyric } from './netease.js';

export const musicMixin = {
  data() {
    return {
      baseUrl: MUSIC_API_URL,
      
      playQueue: [], playQueueIdx: -1, playMode: 0, audioVolume: 1.0,
      audioPlaybackRate: 1.0,
      nowPlaying: {},
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioInfoTimer: null,
      skipCount: 0, showQueue: false,
      
      parsedLyrics: [],       
      currentLyricIndex: 0,
      _bridgeReady: false,
      _playSeq: 0  // ★ 新增：播放序列号，防止歌词错位
    }
  },
  computed: {
    progressPercent() {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    playModeText() { return ['顺序', '单曲', '随机'][this.playMode]; },
    speedLabel() {
      var r = this.audioPlaybackRate || 1.0;
      var s = r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return s + 'x';
    },
    statusText() {
      if (this.nowPlaying.quality === 'loading') return '正在解析音频...';
      if (this.nowPlaying.quality === 'error') return '播放失败，已跳过';
      if (this.audioPlaying) return '正在播放';
      if (this.audioPaused) return '已暂停';
      return '音乐播放器已就绪';
    },
    statusStyle() {
      if (this.nowPlaying.quality === 'loading') return { color: '#ff9f0a' };
      if (this.nowPlaying.quality === 'error') return { color: '#ff453a' };
      return {};
    },
    lyricTransform() {
      var offset = -(this.currentLyricIndex * 36);
      return { transform: 'translateY(' + offset + 'px)' };
    }
  },
  beforeDestroy() {
    this.stopAudioInfoPolling();
    if (typeof $falcon !== 'undefined') {
      $falcon.off('music_command', this.handleMusicCommand);
    }
  },
  methods: {
    formatMs(ms) {
      if (!ms || ms <= 0) return '00:00';
      var sec = Math.floor(ms / 1000);
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },
    resText(r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    normalizeDurationToMs(duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    getSongDurationMs(song) {
      if (!song) return 0;
      if (song.local_path || song.localPath) {
        var exactMs = Number(song.duration_ms || 0);
        return exactMs > 0 ? exactMs : 0;
      }
      return this.normalizeDurationToMs(song.duration_ms || song.duration);
    },

    initBridge(externalBridge) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_begin');
      try {
        var M = externalBridge;
        if (!M) { try { M = require('bridge'); } catch (e) {} }
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$bridge = actualM;
          this.$Fetch = actualM.Fetch || actualM;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
          this.$videoPlayer = actualM.Video || actualM;
          this._bridgeReady = true;
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_ready', 'hasDbase=' + (!!this.$Dbase));
          if (typeof this.flushDesktopTraceBuffer === 'function') this.flushDesktopTraceBuffer();
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_restoreState_begin');
          this.restoreState();
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_restoreState_end');
        }
      } catch (e) {}
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_finish');
    },

    restoreState() {
      if (!this.$Dbase) return;
      try {
        var queue = this.$Dbase.read('desktop_play_queue');
        if (queue && queue.length) {
          this.playQueue = queue;
        }
        var bgSong = this.$Dbase.read('system_current_song');
        if (bgSong && bgSong.id) {
          var bgDurationMs = this.getSongDurationMs(bgSong);
          var parts = (bgSong.name || ' - ').split(' - ');
          this.nowPlaying = { 
            ...bgSong,
            song_mid: bgSong.id, title: parts[0] || '', 
            singer_text: parts.slice(1).join(' - ') || '', 
            cover: bgSong.cover, duration: bgDurationMs,
            play_url: bgSong.url, quality: bgSong.quality || 'HQ',
            local_path: bgSong.localPath || '',
            sourceType: bgSong.sourceType || '',
            platform: bgSong.platform || '',
            is_local: !!bgSong.localPath
          };
          this.audioDuration = bgDurationMs;
          this.playQueueIdx = this.playQueue.findIndex(function(s) { return s.song_mid === bgSong.id; });
          
          if (this.$videoPlayer && this.$videoPlayer.isAudioPlaying()) {
            this.audioPlaying = true; this.audioPaused = false;
            this.startAudioInfoPolling();
          }
        }
      } catch(e) {}
    },

    syncStateToDbase() {
      if (!this.$Dbase) return;
      try {
        var sysSong = this.$Dbase.read('system_current_song');
        if (sysSong && sysSong.id && String(sysSong.id) !== String(this.nowPlaying.song_mid)) {
          // 另一处更改了系统当前歌曲，我们应该同步过来，而不是覆盖它
          // 但是如果是我们正在加载新歌（quality === 'loading'），说明是我们发起的切歌，暂不还原
          if (this.nowPlaying.quality !== 'loading') {
            if (typeof this.restoreState === 'function') {
              this.restoreState();
              return; // restoreState 中如果一切正常，后续再同步。为避免循环，这里先 return
            }
          }
        }

        var durationMs = this.normalizeDurationToMs(this.audioDuration);
        var nowPlaying = this.nowPlaying ? {
          ...this.nowPlaying,
          duration: this.normalizeDurationToMs(this.nowPlaying.duration)
        } : this.nowPlaying;
        var newState = {
          playing: this.audioPlaying, paused: this.audioPaused,
          position: this.audioPosition, duration: durationMs,
          mode: this.playMode, volume: this.audioVolume, speed: this.audioPlaybackRate,
          nowPlaying: nowPlaying
        };
        // position 每 500ms 都在变，不能进比较键，否则播放时每 tick 都要落盘一次；
        // 没有消费方读取 position，写入的 newState 仍带着当前值
        var newStateKey = JSON.stringify([
          newState.playing, newState.paused, newState.duration,
          newState.mode, newState.volume, newState.speed, newState.nowPlaying
        ]);
        if (this._lastSavedStateStr === newStateKey) return;
        this._lastSavedStateStr = newStateKey;
        this.$Dbase.write('desktop_player_state', newState);
      } catch(e) {}
    },

    syncQueueToDbase() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write('desktop_play_queue', this.playQueue || []);
      } catch (e) {}
    },

    resetQueueState() {
      this.playQueue = [];
      this.playQueueIdx = -1;
      this.skipCount = 0;
      this.showQueue = false;
      this.nowPlaying = {};
      this.audioPlaying = false;
      this.audioPaused = false;
      this.audioPosition = 0;
      this.audioDuration = 0;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this.stopAudioInfoPolling();
      if (this.$videoPlayer) {
        try { this.$videoPlayer.stopAudio(); } catch (e) {}
      }
      if (this.$Dbase) {
        try { this.$Dbase.write('system_current_song', null); } catch (e) {}
      }
      this.syncQueueToDbase();
      this.syncStateToDbase();
    },

    clearQueue() {
      this.resetQueueState();
    },

    removeQueueItem(index) {
      if (typeof index !== 'number' || index < 0 || index >= this.playQueue.length) return;
      var removingCurrent = index === this.playQueueIdx;
      this.playQueue.splice(index, 1);
      if (!this.playQueue.length) {
        this.resetQueueState();
        return;
      }
      if (index < this.playQueueIdx) {
        this.playQueueIdx--;
      }
      this.syncQueueToDbase();
      if (removingCurrent) {
        if (this.playQueueIdx >= this.playQueue.length) this.playQueueIdx = this.playQueue.length - 1;
        if (this.playQueueIdx < 0) this.playQueueIdx = 0;
        this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      } else {
        this.syncStateToDbase();
      }
    },

    handleMusicCommand(e) {
      var payload = null;
      if (e && e.data && e.data.action) {
        payload = e.data;
      } else if (e && e.action) {
        payload = e;
      }
      if (!payload || !payload.action) return;
      
      if (payload.action === 'play_song') {
        var song = payload.song;
        if (!song) return;
        var idx = this.playQueue.findIndex(function(item) { return item.song_mid === song.song_mid; });
        if (idx === -1) { this.playQueue.push(song); this.playQueueIdx = this.playQueue.length - 1; } 
        else { this.playQueueIdx = idx; }
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.skipCount = 0;
        this.fetchUrlAndPlay(song);
      } 
      else if (payload.action === 'play_list') {
        if (!payload.list || !payload.list.length) return;
        this.playQueue = payload.list; this.playQueueIdx = 0; this.skipCount = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.fetchUrlAndPlay(this.playQueue[0]);
      }
      else if (payload.action === 'play_list_at') {
        if (!payload.list || !payload.list.length) return;
        var startIndex = typeof payload.index === 'number' ? payload.index : 0;
        if (startIndex < 0) startIndex = 0;
        if (startIndex >= payload.list.length) startIndex = payload.list.length - 1;
        this.playQueue = payload.list;
        this.playQueueIdx = startIndex;
        this.skipCount = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      }
      else if (payload.action === 'toggle') this.togglePlayPause();
      else if (payload.action === 'next') this.playNext();
      else if (payload.action === 'prev') this.playPrev();
      else if (payload.action === 'toggle_mode') this.togglePlayMode();
      else if (payload.action === 'vol_up') this.volUp();
      else if (payload.action === 'vol_down') this.volDown();
      else if (payload.action === 'cycle_speed') this.cycleSpeed();
      else if (payload.action === 'clear_queue') this.clearQueue();
      else if (payload.action === 'remove_queue_item') this.removeQueueItem(payload.index);
      // ★ v2.0.34 播控中心跨应用 API 新增：绝对量控制（协议与上面同一定义域）
      else if (payload.action === 'jump') {
        if (typeof payload.index === 'number' && payload.index >= 0 && payload.index < this.playQueue.length) {
          this.jumpToQueue(payload.index);
        }
      }
      else if (payload.action === 'seek') this.seekTo(payload.position);
      else if (payload.action === 'set_volume') this.setVolume(payload.value);
      else if (payload.action === 'set_speed') this.setSpeed(payload.value);
    },

    isNeteaseSong(song) {
      return !!(song && (song.sourceType === 'netease' || song.platform === 'netease'));
    },
    isLocalSong(song) {
      return !!(song && (song.local_path || song.localPath));
    },
    isDirectAudioSong(song) {
      return !!(song && (song.play_url || song.audio_url));
    },
    isFanqieAudioSong(song) {
      return !!(song && (song.sourceType === 'fanqie_audio' || song.platform === 'fanqie'));
    },

    _writeSystemSong(url) {
      if (!this.$Dbase || !this.nowPlaying) return;
      try {
        this.$Dbase.write('system_current_song', {
          id: this.nowPlaying.song_mid,
          name: this.nowPlaying.title + ' - ' + this.nowPlaying.singer_text,
          cover: this.nowPlaying.cover, url: url || this.nowPlaying.play_url || '', 
          duration: this.normalizeDurationToMs(this.nowPlaying.duration),
          quality: this.nowPlaying.quality,
          localPath: this.nowPlaying.local_path || '',
          sourceType: this.nowPlaying.sourceType || '',
          platform: this.nowPlaying.platform || ''
        });
      } catch(e) {}
    },

    playLocalSong(song, mySeq) {
      if (!song) return;
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      var localPath = song.local_path || song.localPath || '';
      if (!localPath) return;
      if (song.song_mid) {
        if (this.isNeteaseSong(song)) this.fetchNeteaseLyric(song.song_mid, mySeq);
        else this.fetchLyric(song.song_mid, mySeq);
      } else {
        this.parsedLyrics = [];
        this.currentLyricIndex = 0;
      }
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('local_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '本地音乐',
        singer_text: song.singer_text || '本地文件',
        cover: song.cover || '',
        duration: durationMs,
        quality: 'local',
        play_url: localPath,
        local_path: localPath,
        sourceType: song.sourceType || song.platform || 'local',
        platform: song.platform || song.sourceType || 'local',
        is_local: true
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong(localPath); // ★ 立即写入系统状态，防止被 syncStateToDbase 的定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      this.startAudioPlayback(localPath);
    },

    playDirectAudioSong(song, mySeq) {
      if (!song) return;
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      var url = song.play_url || song.audio_url || '';
      if (!url) return;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('direct_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '音频播放',
        singer_text: song.singer_text || '',
        cover: song.cover || '',
        duration: durationMs,
        quality: song.quality || 'audio',
        play_url: url,
        local_path: '',
        sourceType: song.sourceType || 'direct_audio',
        platform: song.platform || song.sourceType || 'direct_audio',
        is_local: false,
        book_id: song.book_id || '',
        chapter_idx: song.chapter_idx,
        chapter_title: song.chapter_title || ''
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong(url);
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      this.startAudioPlayback(url);
    },

    fetchFanqieAudioAndPlay(song, mySeq) {
      if (!song) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('fanqie_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '听书加载中...',
        singer_text: song.singer_text || '番茄听书',
        cover: song.cover || '',
        duration: durationMs,
        quality: 'loading',
        play_url: '',
        local_path: '',
        sourceType: 'fanqie_audio',
        platform: 'fanqie',
        is_local: false,
        book_id: song.book_id || '',
        chapter_idx: song.chapter_idx,
        chapter_title: song.chapter_title || ''
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong();
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      var self = this;
      var toneId = song.tone_id === undefined || song.tone_id === null ? 0 : song.tone_id;
      var itemId = song.audio_item_id || song.item_id || song.song_mid || '';
      var url = FANQIE_API_URL.replace(/\/+$/, '') + '/api/audio?item_id=' + encodeURIComponent(String(itemId)) + '&tone_id=' + encodeURIComponent(String(toneId));
      // 听书冷章节需现场 TTS（借 39 生成约 15~40s），超时给足；热缓存 1s 内返回
      this.$Fetch.fetch(url, { method: 'GET', timeout: 90 }).then(function(res) {
        if (self._playSeq !== mySeq) return;
        if (!res.ok) return self.doSkip(song);
        var data = JSON.parse(self.resText(res));
        if ((data.code !== 200 && data.code !== 1) || !data.data || !data.data.audio_url) return self.doSkip(song);
        self.nowPlaying.quality = 'audiobook';
        self.nowPlaying.play_url = data.data.audio_url;
        self.skipCount = 0;
        self.startAudioPlayback(data.data.audio_url);
      }).catch(function() {
        if (self._playSeq !== mySeq) return;
        self.doSkip(song);
      });
    },

    fetchUrlAndPlay(song) {
      if (!song) return;
      if (this.isLocalSong(song)) {
        this.playLocalSong(song);
        return;
      }
      if (this.isDirectAudioSong(song)) {
        this.playDirectAudioSong(song);
        return;
      }
      if (this.isFanqieAudioSong(song)) {
        this.fetchFanqieAudioAndPlay(song);
        return;
      }
      if (!song.song_mid) return;
      if (this.isNeteaseSong(song)) {
        this.fetchNeteaseUrlAndPlay(song);
        return;
      }
      if (!this.$Fetch) { 
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return; 
        }
      }

      // ★ 关键修复：递增序列号，标记当前这次播放
      this._playSeq = (this._playSeq || 0) + 1;
      var mySeq = this._playSeq;
      
      this.fetchLyric(song.song_mid, mySeq); 
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid, media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...', singer_text: song.singer_text || '...',
        cover: song.cover, duration: durationMs, quality: 'loading', play_url: ''
      };
      this.audioPosition = 0; this.audioDuration = durationMs;
      this.audioPlaying = false;
      // ★ 立即清空旧歌词，防止显示上一首的歌词
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this._writeSystemSong(); // ★ 立即写入系统状态，防止定时器回滚
      this.syncStateToDbase(); 
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var qualities = creds ? ["F000|flac", "M800|mp3", "M500|mp3", "C400|m4a"] : ["M800|mp3", "M500|mp3", "C400|m4a"];
      var body = { song_mid: song.song_mid, media_mid: song.media_mid || '', qualities: qualities };
      if (creds) Object.assign(body, creds);

      var self = this;
      this.$Fetch.fetch(this.baseUrl + '/music/song/url/multi', {
        method: 'POST', timeout: 12, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function(res) {
        // ★ 检查序列号：如果已经切歌了，丢弃这个过期的回调
        if (self._playSeq !== mySeq) return;
        if (!res.ok) return self.playSongFallback(song, 0, mySeq); 
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.urls) return self.playSongFallback(song, 0, mySeq); 
        var found = data.data.urls.find(function(u) { return u.has_url && u.play_url; });
        if (found) {
          var qMap = { 'F000|flac': 'flac', 'M800|mp3': '320', 'M500|mp3': '128', 'C400|m4a': 'm4a' };
          self.nowPlaying.quality = qMap[found.quality] || '128';
          self.nowPlaying.play_url = found.play_url;
          self.skipCount = 0;
          self.startAudioPlayback(found.play_url);
        } else { self.playSongFallback(song, 0, mySeq); }
      }).catch(function() { 
        if (self._playSeq !== mySeq) return;
        self.playSongFallback(song, 0, mySeq); 
      });
    },

    async fetchNeteaseUrlAndPlay(song, mySeq) {
      if (!song || !song.song_mid) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }

      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }

      this.fetchNeteaseLyric(song.song_mid, mySeq);
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...',
        singer_text: song.singer_text || '...',
        cover: song.cover,
        duration: durationMs,
        quality: 'loading',
        play_url: '',
        sourceType: 'netease',
        platform: 'netease'
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this._writeSystemSong(); // ★ 立即写入系统状态，防止定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      try {
        var preferredQuality = 5;
        if (this.$Dbase) {
          try {
            var q = this.$Dbase.read('wyyyy_netease_quality');
            if (typeof q === 'number') preferredQuality = q;
          } catch (e) {}
        }
        var info = await getNeteaseSongUrlInfo(this.$Fetch, this.$Dbase, song.song_mid, preferredQuality);
        if (this._playSeq !== mySeq) return;
        if (info && info.url) {
          this.nowPlaying.quality = info.quality || 'lossless';
          this.nowPlaying.play_url = info.url;
          this.skipCount = 0;
          this.startAudioPlayback(info.url);
          return;
        }
      } catch (e) {}
      if (this._playSeq !== mySeq) return;
      this.doSkip(song);
    },

    playSongFallback(song, levelIdx, mySeq) {
      // ★ 检查序列号
      if (mySeq !== undefined && this._playSeq !== mySeq) return;
      
      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var levels = creds ? ['flac', '320', '128', 'm4a'] : ['320', '128', 'm4a'];
      if (levelIdx >= levels.length) return this.doSkip(song); 
      var q = levels[levelIdx];
      var body = { song_mid: song.song_mid, media_mid: song.media_mid || '', quality: q };
      if (creds) Object.assign(body, creds);
      var self = this;
      var currentSeq = this._playSeq;
      this.$Fetch.fetch(this.baseUrl + '/music/song/url', {
        method: 'POST', timeout: 10, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function(res) {
        if (self._playSeq !== currentSeq) return;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.has_url && data.data.play_url) {
            self.nowPlaying.quality = q; self.nowPlaying.play_url = data.data.play_url;
            self.skipCount = 0; 
            self.startAudioPlayback(data.data.play_url); return;
          }
        }
        self.playSongFallback(song, levelIdx + 1, currentSeq);
      }).catch(function() { 
        if (self._playSeq !== currentSeq) return;
        self.playSongFallback(song, levelIdx + 1, currentSeq); 
      });
    },

    doSkip(song) {
      this.skipCount++;
      if (this.skipCount >= this.playQueue.length) {
        this.nowPlaying.quality = 'error'; this.skipCount = 0; this.syncStateToDbase(); return;
      }
      // ★ 不设置 nowPlaying.quality = 'error'，直接跳下一首
      // 这样 nowPlaying 的封面/标题会被下一首的 fetchUrlAndPlay 正确覆盖
      var self = this;
      setTimeout(function() { self.handleAutoNext(); }, 300);
    },

    startAudioPlayback(url) {
      if (!this.$videoPlayer) { 
        if (this.$bridge && this.$bridge.Video) this.$videoPlayer = this.$bridge.Video;
        if (!this.$videoPlayer) return;
      }
      var durationMs = this.normalizeDurationToMs(this.nowPlaying.duration);
      if (durationMs > 0) this.nowPlaying.duration = durationMs;
      var ok = this.$videoPlayer.playAudio(url, durationMs);
      if (ok) {
        this._btDropHandled = false;   // ★ 蓝牙热插拔：新曲目重置 bt_drop 消费标记
        this.audioPlaying = true; this.audioPaused = false;
        this.audioPosition = 0; this.audioDuration = durationMs || this.nowPlaying.duration || 0;
        if (this.$Dbase) {
          try {
            this.$Dbase.write('system_current_song', {
              id: this.nowPlaying.song_mid,
              name: this.nowPlaying.title + ' - ' + this.nowPlaying.singer_text,
              cover: this.nowPlaying.cover, url: url, duration: this.normalizeDurationToMs(this.nowPlaying.duration),
              quality: this.nowPlaying.quality,
              localPath: this.nowPlaying.local_path || '',
              sourceType: this.nowPlaying.sourceType || '',
              platform: this.nowPlaying.platform || ''
            });
          } catch(e) {}
        }
        this.startAudioInfoPolling();
      }
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      // v2.0.44 引擎假活自愈跟踪（健康时间戳挂 vm：闭包变量换曲即丢）
      var lastRawPos = 0; var frozenTicks = 0;
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;

        // ── 蓝牙耳机 / 线控 媒体按键消费 ──
        try {
          var keys = self.$videoPlayer.pollMediaKeys();
          if (keys && keys.length) {
            for (var ki = 0; ki < keys.length; ki++) {
              var act = keys[ki].action;
              if (act === 'toggle') self.togglePlayPause();
              else if (act === 'next') self.playNext();
              else if (act === 'prev') self.playPrev();
            }
          }
        } catch (e) {}

        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        // ★ 蓝牙热插拔：native 检测蓝牙断开把异常退出记 end_reason='bt_drop'（已自动
        //   暂停保位置）——置暂停态等用户继续，绝不能走下方自动下一首（那是给自然
        //   播完的；蓝牙断开当 EOF 处理会连跳整张歌单）。
        if (info && info.end_reason === 'bt_drop' && !self._btDropHandled) {
          self._btDropHandled = true;
          self.audioPaused = true; self.audioPlaying = false; lastPlayingState = false;
        }
        // v2.0.44 引擎假活自愈：isPlaying 冻结 true 但 position 连续 20 拍（10s）
        // 纹丝不动 = ffmpeg 已死/输出停摆（审计遗留：假活态 500ms 轮询永不停，
        // playing:true 冻结误导所有消费方）。真播放 position 每拍都在走，暂停走
        // isPlaying=false 分支不进此守卫。连续 3 次假活（换曲也救不活）则停
        // 轮询置 error idle，等用户手动点播（startAudioPlayback 重启轮询）。
        if (isPlaying && info && info.position > 0) {
          if (info.position === lastRawPos) {
            frozenTicks++;
            if (frozenTicks >= 20) {
              frozenTicks = 0; lastRawPos = 0;
              // 距上次健康播放超 5 分钟 = 新的独立事故，历史假活计数清零
              if (Date.now() - (Number(self._engineHealthyAt) || 0) > 300000) self._engineFrozenNexts = 0;
              self._engineFrozenNexts = (Number(self._engineFrozenNexts) || 0) + 1;
              try { self.$videoPlayer.stopAudio(); } catch (eFz) {}
              self.audioPlaying = false; lastPlayingState = false; lastPosition = 0;
              if (self._engineFrozenNexts >= 3) {
                self._engineFrozenNexts = 0;
                if (self.nowPlaying) self.nowPlaying.quality = 'error';
                self.stopAudioInfoPolling();
                self.syncStateToDbase();
                return;
              }
              self.syncStateToDbase();
              self.handleAutoNext();
              return;
            }
          } else {
            frozenTicks = 0;
            self._engineHealthyAt = Date.now();   // position 在走 = 引擎健康
          }
          lastRawPos = info.position;
        }
        if (info) {
          self.audioPosition = info.position || 0;
          if (info.duration && info.duration > 0) self.audioDuration = self.normalizeDurationToMs(info.duration);
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0) {
            var idx = -1;
            for (var li = 0; li < self.parsedLyrics.length; li++) {
              if (self.parsedLyrics[li].time > self.audioPosition) { idx = li - 1; break; }
            }
            if (idx === -1) idx = self.parsedLyrics.length - 1;
            if (idx < 0) idx = 0;
            self.currentLyricIndex = idx;
          }
        }
        if (isPlaying) {
          self.audioPlaying = true; self.audioPaused = false;
          if (self.audioPosition > 0) lastPosition = self.audioPosition;
          lastPlayingState = true;
        } else {
          if (!self.audioPaused && (self.audioPlaying || lastPlayingState)) {
            var shouldAutoNext = false;
            if (self.audioPosition <= 500 && lastPosition > 3000) shouldAutoNext = true;
            if (self.audioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.normalizeDurationToMs(self.audioDuration);
              if (self.audioPosition >= durationMs - 2000) shouldAutoNext = true;
            }
            if (lastPlayingState && lastPosition > 10000) shouldAutoNext = true;
            
            if (shouldAutoNext) {
              self.audioPlaying = false; lastPosition = 0; lastPlayingState = false;
              self.stopAudioInfoPolling(); self.handleAutoNext();
            } else { 
              self.audioPlaying = false; lastPlayingState = false; 
            }
          }
        }
        self.syncStateToDbase();
      }, 500);
    },

    stopAudioInfoPolling() {
      if (this.audioInfoTimer) { clearInterval(this.audioInfoTimer); this.audioInfoTimer = null; }
    },

    togglePlayPause() {
      if (!this.$videoPlayer) return;
      if (this.audioPaused) {
        this.$videoPlayer.resumeAudio(); this.audioPaused = false; this.audioPlaying = true;
        this.startAudioInfoPolling();
      } else if (this.audioPlaying) {
        this.$videoPlayer.pauseAudio(); this.audioPaused = true; this.audioPlaying = false;
        this.syncStateToDbase();
      } else if (this.nowPlaying.play_url) {
        this.startAudioPlayback(this.nowPlaying.play_url);
      }
    },
    playPrev() {
      if (!this.playQueue.length) return; this.skipCount = 0;
      if (this.playMode === 2) this.playQueueIdx = Math.floor(Math.random() * this.playQueue.length);
      else this.playQueueIdx = (this.playQueueIdx - 1 + this.playQueue.length) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    playNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 2) this.playQueueIdx = Math.floor(Math.random() * this.playQueue.length);
      else this.playQueueIdx = (this.playQueueIdx + 1) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    handleAutoNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 1) this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      else this.playNext();
    },
    jumpToQueue(idx) {
      this.playQueueIdx = idx; this.skipCount = 0;
      this.fetchUrlAndPlay(this.playQueue[idx]);
    },
    togglePlayMode() { this.playMode = (this.playMode + 1) % 3; this.syncStateToDbase(); },
    volUp() { 
      this.audioVolume = Math.min(2.0, this.audioVolume + 0.1); 
      if (this.$videoPlayer) this.$videoPlayer.setAudioVolume(this.audioVolume); 
      this.syncStateToDbase();
    },
    volDown() {
      this.audioVolume = Math.max(0.0, this.audioVolume - 0.1);
      if (this.$videoPlayer) this.$videoPlayer.setAudioVolume(this.audioVolume);
      this.syncStateToDbase();
    },
    cycleSpeed() {
      var speeds = [1.0, 1.25, 1.5, 2.0, 0.75];
      var idx = speeds.indexOf(this.audioPlaybackRate);
      var next = speeds[(idx + 1) % speeds.length];
      this.audioPlaybackRate = next;
      if (this.$videoPlayer) this.$videoPlayer.setPlaybackRate(next);
      this.syncStateToDbase();
    },

    // ===== v2.0.34 播控中心跨应用 API 支撑方法 =====
    // seekTo / setVolume / setSpeed 供 handleMusicCommand 的绝对量动作调用；
    // getMusicStateSnapshot 供 /mc state 与兜底通道回实时状态（读组件内存值，
    // 永远新鲜——desktop_player_state 落盘有去重键，稳态播放时 position 会滞留）
    seekTo(positionMs) {
      var v = Number(positionMs);
      if (!isFinite(v) || v < 0) return;
      if (this.$videoPlayer && typeof this.$videoPlayer.seekAudio === 'function') {
        try { this.$videoPlayer.seekAudio(v); } catch (e) {}
      }
      this.audioPosition = v;
      this.syncStateToDbase();
    },
    setVolume(value) {
      var v = Number(value);
      if (!isFinite(v)) return;
      if (v < 0) v = 0;
      if (v > 2) v = 2;
      v = Math.round(v * 10) / 10;
      this.audioVolume = v;
      if (this.$videoPlayer && typeof this.$videoPlayer.setAudioVolume === 'function') {
        try { this.$videoPlayer.setAudioVolume(v); } catch (e) {}
      }
      this.syncStateToDbase();
    },
    setSpeed(value) {
      var v = Number(value);
      if (!isFinite(v)) return;
      if (v < 0.5) v = 0.5;
      if (v > 3) v = 3;
      this.audioPlaybackRate = v;
      if (this.$videoPlayer && typeof this.$videoPlayer.setPlaybackRate === 'function') {
        try { this.$videoPlayer.setPlaybackRate(v); } catch (e) {}
      }
      this.syncStateToDbase();
    },
    getMusicStateSnapshot() {
      var np = this.nowPlaying || {};
      return {
        playing: !!this.audioPlaying, paused: !!this.audioPaused,
        position: this.audioPosition || 0, duration: this.audioDuration || 0,
        mode: this.playMode || 0, modeText: ['顺序', '单曲', '随机'][this.playMode || 0],
        volume: this.audioVolume, speed: this.audioPlaybackRate,
        queueLen: (this.playQueue || []).length, queueIdx: this.playQueueIdx,
        nowPlaying: np && np.song_mid ? {
          song_mid: np.song_mid, title: np.title || '', singer_text: np.singer_text || '',
          cover: np.cover || '', quality: np.quality || '', duration: np.duration || 0
        } : null,
        ts: Date.now()
      };
    },

    // ★ 修复：歌词请求带序列号，回调时校验
    fetchLyric(song_mid, seq) {
      this.parsedLyrics = []; 
      this.currentLyricIndex = 0;
      if (!this.$Fetch || !song_mid) return;
      var self = this;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      var currentSong = this.nowPlaying || {};
      if (currentSong.sourceType === 'netease' || currentSong.platform === 'netease') {
        getNeteaseLyric(this.$Fetch, this.$Dbase, song_mid).then(function(lyric) {
          if (self._playSeq !== mySeq) return;
          if (lyric) self.parseLrc(lyric);
        }).catch(function() {});
        return;
      }
      this.$Fetch.fetch(this.baseUrl + '/music/lyric/' + song_mid, { method: 'GET', timeout: 5 })
        .then(function(res) {
          // ★ 核心：如果已经切歌了，丢弃这个过期的歌词
          if (self._playSeq !== mySeq) return;
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data && data.data.lyric) {
              self.parseLrc(data.data.lyric);
            }
          }
        }).catch(function() {});
    },

    async fetchNeteaseLyric(song_mid, seq) {
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      if (!song_mid) return;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      try {
        var lyric = await getNeteaseLyric(this.$Fetch, this.$Dbase, song_mid);
        if (this._playSeq !== mySeq) return;
        if (lyric) {
          this.parseLrc(lyric);
        }
      } catch (e) {}
    },

    parseLrc(lrcStr) {
      try {
        if (lrcStr.indexOf('[') === -1 && lrcStr.length > 50) {
          lrcStr = decodeURIComponent(escape(atob(lrcStr)));
        }
      } catch(e) {}
      var lines = lrcStr.split('\n'); 
      var result = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (/^\[(?:ti|ar|al|by|offset|id|hash):/i.test(line.trim())) continue;
        var regex = /\[(\d{2,}):(\d{2})(?:\.(\d{1,3}))?\]/g;
        var match; 
        var times = [];
        while ((match = regex.exec(line)) !== null) {
          var m = parseInt(match[1]); 
          var s = parseInt(match[2]);
          var msStr = match[3] ? match[3] : '0';
          msStr = (msStr + '000').substring(0, 3);
          times.push(m * 60000 + s * 1000 + parseInt(msStr));
        }
        var text = line.replace(/\[\d{2,}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
        if (times.length > 0) {
          for (var t = 0; t < times.length; t++) {
            result.push({ time: times[t], text: text || '♪' });
          }
        }
      }
      result.sort(function(a, b) { return a.time - b.time; });
      this.parsedLyrics = result;
    }
  }
}
