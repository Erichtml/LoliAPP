// music.js - 修复跳过歌曲导致封面/歌词错位
import { MUSIC_API_URL } from './base.js';
import { getSongUrlInfo as getNeteaseSongUrlInfo, getLyric as getNeteaseLyric } from '../pages/apps/wyyyy/netease.js';

export const musicMixin = {
  data() {
    return {
      baseUrl: MUSIC_API_URL,
      
      playQueue: [], playQueueIdx: -1, playMode: 0, audioVolume: 1.0,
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
    resText(r) { return r.text ? r.text() : (r.body || r._body || ''); },

    initBridge(externalBridge) {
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
          this.restoreState();
        }
      } catch (e) {}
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
          var parts = (bgSong.name || ' - ').split(' - ');
          this.nowPlaying = { 
            song_mid: bgSong.id, title: parts[0] || '', 
            singer_text: parts.slice(1).join(' - ') || '', 
            cover: bgSong.cover, duration: bgSong.duration, 
            play_url: bgSong.url, quality: bgSong.quality || 'HQ' 
          };
          this.audioDuration = bgSong.duration || 0;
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
        var newState = {
          playing: this.audioPlaying, paused: this.audioPaused,
          position: this.audioPosition, duration: this.audioDuration,
          mode: this.playMode, volume: this.audioVolume, nowPlaying: this.nowPlaying
        };
        var newStateStr = JSON.stringify(newState);
        if (this._lastSavedStateStr === newStateStr) return;
        this._lastSavedStateStr = newStateStr;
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
      else if (payload.action === 'toggle') this.togglePlayPause();
      else if (payload.action === 'next') this.playNext();
      else if (payload.action === 'prev') this.playPrev();
      else if (payload.action === 'toggle_mode') this.togglePlayMode();
      else if (payload.action === 'vol_up') this.volUp();
      else if (payload.action === 'vol_down') this.volDown();
      else if (payload.action === 'clear_queue') this.clearQueue();
      else if (payload.action === 'remove_queue_item') this.removeQueueItem(payload.index);
    },

    isNeteaseSong(song) {
      return !!(song && (song.sourceType === 'netease' || song.platform === 'netease'));
    },

    fetchUrlAndPlay(song) {
      if (!song || !song.song_mid) return; 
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
      this.nowPlaying = {
        song_mid: song.song_mid, media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...', singer_text: song.singer_text || '...',
        cover: song.cover, duration: song.duration, quality: 'loading', play_url: ''
      };
      this.audioPosition = 0; this.audioDuration = song.duration || 0;
      this.audioPlaying = false;
      // ★ 立即清空旧歌词，防止显示上一首的歌词
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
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
      this.nowPlaying = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...',
        singer_text: song.singer_text || '...',
        cover: song.cover,
        duration: song.duration,
        quality: 'loading',
        play_url: '',
        sourceType: 'netease',
        platform: 'netease'
      };
      this.audioPosition = 0;
      this.audioDuration = song.duration || 0;
      this.audioPlaying = false;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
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
      var ok = this.$videoPlayer.playAudio(url);
      if (ok) {
        this.audioPlaying = true; this.audioPaused = false;
        this.audioPosition = 0; this.audioDuration = this.nowPlaying.duration || 0;
        if (this.$Dbase) {
          try {
            this.$Dbase.write('system_current_song', {
              id: this.nowPlaying.song_mid,
              name: this.nowPlaying.title + ' - ' + this.nowPlaying.singer_text,
              cover: this.nowPlaying.cover, url: url, duration: this.nowPlaying.duration,
              quality: this.nowPlaying.quality
            });
          } catch(e) {}
        }
        this.startAudioInfoPolling();
      }
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;
        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        if (info) {
          self.audioPosition = info.position || 0;
          if (info.duration && info.duration > 0) self.audioDuration = info.duration;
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
              var durationMs = self.audioDuration;
              if (durationMs > 0 && durationMs < 3600) durationMs = durationMs * 1000;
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
