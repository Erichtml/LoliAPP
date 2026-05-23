import { DEFAULT_API_BASE, loadApiBase } from '../utils/api-config.js';

// music.js - 原生 Audio Bridge 流式播放（桌面控播）
const LOG_FILE = '/userdata/applog/loli_s6_dev.txt';

export const musicMixin = {
  data() {
    return {
      baseUrl: DEFAULT_API_BASE,

      playQueue: [], playQueueIdx: -1, playMode: 0, audioVolume: 1.0,
      shuffleOrder: [], shufflePos: -1,
      nowPlaying: {},
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioInfoTimer: null,
      skipCount: 0, showQueue: false,

      parsedLyrics: [],
      currentLyricIndex: 0,
      _bridgeReady: false,
      _playSeq: 0,
      _lastAudioPos: 0,
      _stallCount: 0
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
      var offset = -(this.currentLyricIndex * 32);
      return { transform: 'translateY(' + offset + 'px)' };
    }
  },
  beforeDestroy() {
    this._stopProgressTimer();
    if (typeof $falcon !== 'undefined') {
      $falcon.off('music_command', this.handleMusicCommand);
    }
  },
  methods: {
    _log(tag, msg) {
      try {
        var line = '[' + new Date().toISOString() + '] [Music] [' + tag + '] ' + msg;
        var cmd = 'echo ' + "'" + line.replace(/'/g, "'\\''") + "'" + ' >> ' + LOG_FILE;
        if (this.$bridge && this.$bridge.Shell && typeof this.$bridge.Shell.exec === 'function') {
          this.$bridge.Shell.exec(cmd);
        } else if (this.$Shell && typeof this.$Shell.exec === 'function') {
          this.$Shell.exec(cmd);
        }
      } catch (_) {}
    },

    formatMs(ms) {
      if (!ms || ms <= 0) return '00:00';
      var sec = Math.floor(ms / 1000);
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },
    normalizeDurationMs(duration) {
      if (!duration) return 0;
      // "M:SS" 或 "MM:SS" 格式
      if (typeof duration === 'string' && duration.indexOf(':') !== -1) {
        var parts = duration.split(':');
        if (parts.length === 2) {
          var m = parseInt(parts[0], 10);
          var s = parseInt(parts[1], 10);
          if (isFinite(m) && isFinite(s)) return (m * 60 + s) * 1000;
        }
      }
      var n = Number(duration);
      if (!isFinite(n) || n <= 0) return 0;
      // 数字格式：小于 10000 当秒处理，否则当毫秒
      if (n < 10000) return Math.round(n * 1000);
      return Math.round(n);
    },
    resText(r) { return r.text ? r.text() : (r.body || r._body || ''); },
    _describeSong(song) {
      if (!song) return 'null-song';
      var url = song.play_url || '';
      var urlDesc = url ? (url.length > 96 ? url.substring(0, 96) + '...' : url) : '';
      return [
        'mid=' + (song.song_mid || ''),
        'title=' + (song.title || ''),
        'quality=' + (song.quality || ''),
        'local=' + (url && url.indexOf('http') !== 0 ? '1' : '0'),
        'url=' + urlDesc
      ].join(' | ');
    },
    _logLocalFileProbe(path) {
      if (!path || path.indexOf('http') === 0) return;
      try {
        var shell = (this.$bridge && this.$bridge.Shell) || this.$Shell;
        if (!shell || typeof shell.exec !== 'function') return;
        var escaped = path.replace(/"/g, '\\"');
        var res = shell.exec('sh -c \'if [ -f "' + escaped + '" ]; then stat -c "%s bytes" "' + escaped + '" 2>/dev/null || ls -l "' + escaped + '" 2>/dev/null; else echo "MISSING"; fi\'');
        var out = (res && res.output) ? res.output : (typeof res === 'string' ? res : '');
        this._log('Playback', 'local probe path=' + path + ' result=' + String(out || '').trim());
      } catch (e) {
        this._log('Playback', 'local probe error path=' + path + ' error=' + (e && e.message ? e.message : String(e)));
      }
    },
    _resetShuffleState() {
      this.shuffleOrder = [];
      this.shufflePos = -1;
    },
    _shuffleArray(list) {
      var arr = Array.isArray(list) ? list.slice() : [];
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    },
    _rebuildShuffleOrder(currentIdx) {
      var len = this.playQueue.length;
      if (!len) {
        this._resetShuffleState();
        return;
      }
      var anchor = (typeof currentIdx === 'number' && currentIdx >= 0 && currentIdx < len)
        ? currentIdx
        : (this.playQueueIdx >= 0 && this.playQueueIdx < len ? this.playQueueIdx : 0);
      var indices = [];
      for (var i = 0; i < len; i++) {
        if (i !== anchor) indices.push(i);
      }
      this.shuffleOrder = [anchor].concat(this._shuffleArray(indices));
      this.shufflePos = 0;
    },
    _ensureShuffleState(currentIdx) {
      var len = this.playQueue.length;
      if (!len) {
        this._resetShuffleState();
        return;
      }
      if (!Array.isArray(this.shuffleOrder) || this.shuffleOrder.length !== len) {
        this._rebuildShuffleOrder(currentIdx);
        return;
      }
      var anchor = (typeof currentIdx === 'number' && currentIdx >= 0 && currentIdx < len)
        ? currentIdx
        : (this.playQueueIdx >= 0 && this.playQueueIdx < len ? this.playQueueIdx : 0);
      var pos = this.shuffleOrder.indexOf(anchor);
      if (pos === -1) this._rebuildShuffleOrder(anchor);
      else this.shufflePos = pos;
    },
    _getNextShuffleIdx() {
      var len = this.playQueue.length;
      if (!len) return -1;
      this._ensureShuffleState(this.playQueueIdx);
      if (!this.shuffleOrder.length) return -1;
      if (this.shufflePos < this.shuffleOrder.length - 1) {
        this.shufflePos += 1;
        return this.shuffleOrder[this.shufflePos];
      }
      var lastIdx = this.shuffleOrder[this.shuffleOrder.length - 1];
      var indices = [];
      for (var i = 0; i < len; i++) {
        if (i !== lastIdx) indices.push(i);
      }
      var nextOrder = this._shuffleArray(indices);
      if (lastIdx >= 0 && lastIdx < len) nextOrder.push(lastIdx);
      this.shuffleOrder = nextOrder;
      this.shufflePos = 0;
      return this.shuffleOrder[0];
    },
    _getPrevShuffleIdx() {
      var len = this.playQueue.length;
      if (!len) return -1;
      this._ensureShuffleState(this.playQueueIdx);
      if (!this.shuffleOrder.length) return -1;
      if (this.shufflePos > 0) {
        this.shufflePos -= 1;
        return this.shuffleOrder[this.shufflePos];
      }
      return this.shuffleOrder[0];
    },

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
          this.baseUrl = loadApiBase(this.$Dbase);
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
          this._resetShuffleState();
        }
        var bgSong = this.$Dbase.read('system_current_song');
        if (bgSong && bgSong.id) {
          var parts = (bgSong.name || ' - ').split(' - ');
          this.nowPlaying = {
            song_mid: bgSong.id, title: parts[0] || '',
            singer_text: parts.slice(1).join(' - ') || '',
            cover: bgSong.cover, duration: this.normalizeDurationMs(bgSong.duration),
            play_url: bgSong.url, quality: bgSong.quality || 'HQ'
          };
          this.audioDuration = this.normalizeDurationMs(bgSong.duration);
          this.playQueueIdx = this.playQueue.findIndex(function(s) { return s.song_mid === bgSong.id; });
        }
        // 检查原生层是否仍在播放
        if (this.$videoPlayer && typeof this.$videoPlayer.isAudioPlaying === 'function') {
          var stillPlaying = this.$videoPlayer.isAudioPlaying();
          if (stillPlaying) {
            this.audioPlaying = true;
            this._startProgressTimer();
          }
        }
      } catch(e) {}
    },

    syncStateToDbase() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write('desktop_player_state', {
          playing: this.audioPlaying, paused: this.audioPaused,
          position: this.audioPosition, duration: this.audioDuration,
          mode: this.playMode, volume: this.audioVolume, nowPlaying: this.nowPlaying
        });
      } catch(e) {}
    },

    // ── 进度轮询 ─────────────────────────────────────────────
    _startProgressTimer() {
      this._stopProgressTimer();
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer || typeof self.$videoPlayer.getAudioInfo !== 'function') return;
        try {
          var info = self.$videoPlayer.getAudioInfo();
          if (!info) return;

          var wasPlaying = self.audioPlaying;
          var prevPaused = self.audioPaused;
          var prevPosition = self.audioPosition;
          self.audioPlaying = !!info.playing;
          self.audioPaused = !!info.paused;

          if (info.position > 0) self.audioPosition = info.position;
          if (typeof info.duration === 'number' && info.duration > 0) {
            self.audioDuration = self.normalizeDurationMs(info.duration);
            if (self.nowPlaying) self.nowPlaying.duration = self.audioDuration;
          }

          if (wasPlaying !== self.audioPlaying || prevPaused !== self.audioPaused ||
              (prevPosition <= 0 && self.audioPosition > 0)) {
            self._log('Playback', 'audioInfo playing=' + self.audioPlaying +
              ' paused=' + self.audioPaused +
              ' position=' + self.audioPosition +
              ' now=' + (self.nowPlaying && self.nowPlaying.song_mid ? self.nowPlaying.song_mid : ''));
          }

          // 卡顿检测：position 没变但仍在播放 → 网络卡顿/缓冲
          if (self.audioPlaying && !self.audioPaused) {
            if (self.audioPosition === self._lastAudioPos) {
              self._stallCount++;
            } else {
              self._stallCount = 0;
            }
            self._lastAudioPos = self.audioPosition;
          } else {
            self._stallCount = 0;
            self._lastAudioPos = 0;
          }

          // 歌词同步：卡顿时冻结，恢复后重新定位
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0 && self._stallCount < 3) {
            var idx = -1;
            for (var i = 0; i < self.parsedLyrics.length; i++) {
              if (self.parsedLyrics[i].time <= self.audioPosition) idx = i;
              else break;
            }
            if (idx >= 0) self.currentLyricIndex = idx;
          }

          // 播放结束检测
          if (wasPlaying && !info.playing && !info.paused) {
            self._stopProgressTimer();
            self.audioPosition = 0;
            self.handleAutoNext();
          }
        } catch(e) {}
      }, 500);
    },

    _stopProgressTimer() {
      if (this.audioInfoTimer) {
        clearInterval(this.audioInfoTimer);
        this.audioInfoTimer = null;
      }
    },

    // ── 播放控制 ─────────────────────────────────────────────
    handleMusicCommand(e) {
      var payload = null;
      if (e && e.data && e.data.action) {
        payload = e.data;
      } else if (e && e.action) {
        payload = e;
      }
      if (!payload || !payload.action) return;
      this._log('Command', 'handleMusicCommand action=' + payload.action);

      if (payload.action === 'play_song') {
        var song = payload.song;
        if (!song) return;
        this._log('Command', 'play_song replaceQueue=' + (payload.replaceQueue ? '1' : '0') + ' song=' + this._describeSong(song));
        if (payload.replaceQueue) {
          this.playQueue = [song];
          this.playQueueIdx = 0;
        } else {
          var idx = this.playQueue.findIndex(function(item) { return item.song_mid === song.song_mid; });
          if (idx === -1) { this.playQueue.push(song); this.playQueueIdx = this.playQueue.length - 1; }
          else { this.playQueueIdx = idx; }
        }
        if (this.playMode === 2) this._rebuildShuffleOrder(this.playQueueIdx);
        else this._resetShuffleState();
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.skipCount = 0;
        // 如果 song 已经带 play_url，直接播放
        if (song.play_url) {
          this.nowPlaying = {
            song_mid: song.song_mid, title: song.title || '',
            singer_text: song.singer_text || '', cover: song.cover,
            duration: this.normalizeDurationMs(song.duration), quality: song.quality || 'HQ', play_url: song.play_url
          };
          this.audioDuration = this.normalizeDurationMs(song.duration);
          this.startAudioPlayback(song.play_url);
          this.fetchLyric(song.song_mid);
        } else {
          this.fetchUrlAndPlay(song);
        }
      }
      else if (payload.action === 'play_list') {
        if (!payload.list || !payload.list.length) return;
        this._log('Command', 'play_list len=' + payload.list.length +
          ' startIdx=' + (typeof payload.startIdx === 'number' ? payload.startIdx : 0) +
          ' first=' + this._describeSong(payload.list[0]) +
          ' target=' + this._describeSong(payload.list[typeof payload.startIdx === 'number' ? payload.startIdx : 0]));
        this.playQueue = payload.list;
        this.playQueueIdx = typeof payload.startIdx === 'number' ? payload.startIdx : 0;
        if (this.playMode === 2) this._rebuildShuffleOrder(this.playQueueIdx);
        else this._resetShuffleState();
        this.skipCount = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        var song = this.playQueue[this.playQueueIdx];
        // 本地文件已有 play_url，直接播放
        if (song.play_url) {
          this.nowPlaying = {
            song_mid: song.song_mid, title: song.title || '',
            singer_text: song.singer_text || '', cover: song.cover,
            duration: this.normalizeDurationMs(song.duration), quality: 'local', play_url: song.play_url
          };
          this.audioDuration = this.normalizeDurationMs(song.duration);
          // 歌词解析失败不能阻断本地首曲播放
          try {
            if (payload.lrc) {
              this._log('Playback', 'play_list lyric source=payload');
              this.parseLrc(payload.lrc);
            } else {
              this._log('Playback', 'play_list lyric source=local_file');
              this._tryReadLocalLrc(song.play_url);
            }
          } catch (e) {
            this._log('Playback', 'lyric parse failed but continue, error=' +
              (e && e.message ? e.message : String(e)));
            this.parsedLyrics = [];
            this.currentLyricIndex = 0;
          }
          this.startAudioPlayback(song.play_url);
        } else {
          this.fetchUrlAndPlay(song);
        }
      }
      else if (payload.action === 'toggle') { this.togglePlayPause(); }
      else if (payload.action === 'next') this.playNext();
      else if (payload.action === 'prev') this.playPrev();
      else if (payload.action === 'toggle_mode') this.togglePlayMode();
      else if (payload.action === 'append_queue') {
        if (!payload.songs || !payload.songs.length) return;
        this._log('Command', 'append_queue len=' + payload.songs.length);
        var added = 0;
        for (var ai = 0; ai < payload.songs.length; ai++) {
          var as = payload.songs[ai];
          if (!as || !as.song_mid) continue;
          var dup = this.playQueue.find(function(q) { return q.song_mid === as.song_mid; });
          if (dup) continue;
          this.playQueue.push({
            song_mid: as.song_mid, media_mid: as.media_mid || '',
            title: as.title || '', singer_text: as.singer_text || '',
            cover: as.cover || '', duration: as.duration || 0,
            play_url: as.play_url || ''
          });
          added++;
        }
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this._log('Command', 'append_queue added=' + added + ' total=' + this.playQueue.length);
      }
      else if (payload.action === 'insert_next') {
        if (!payload.song || !payload.song.song_mid) return;
        this._log('Command', 'insert_next song=' + this._describeSong(payload.song));
        var ns = payload.song;
        // 去重：已存在则移除旧的
        var existIdx = this.playQueue.findIndex(function(q) { return q.song_mid === ns.song_mid; });
        if (existIdx !== -1) this.playQueue.splice(existIdx, 1);
        var insertAt = this.playQueueIdx >= 0 ? this.playQueueIdx + 1 : 0;
        this.playQueue.splice(insertAt, 0, {
          song_mid: ns.song_mid, media_mid: ns.media_mid || '',
          title: ns.title || '', singer_text: ns.singer_text || '',
          cover: ns.cover || '', duration: ns.duration || 0,
          play_url: ns.play_url || ''
        });
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this._log('Command', 'insert_next at=' + insertAt + ' total=' + this.playQueue.length);
        // 如果队列之前为空，直接播放这首歌
        if (this.playQueue.length === 1) {
          this.playQueueIdx = 0;
          if (ns.play_url) {
            this.nowPlaying = {
              song_mid: ns.song_mid, title: ns.title || '',
              singer_text: ns.singer_text || '', cover: ns.cover,
              duration: this.normalizeDurationMs(ns.duration), quality: ns.quality || 'HQ', play_url: ns.play_url
            };
            this.audioDuration = this.normalizeDurationMs(ns.duration);
            this.startAudioPlayback(ns.play_url);
            this.fetchLyric(ns.song_mid);
          } else {
            this.fetchUrlAndPlay(ns);
          }
        }
      }
    },

    fetchUrlAndPlay(song) {
      this._log('Fetch', 'fetchUrlAndPlay song_mid=' + (song ? song.song_mid : 'null'));
      if (!song || !song.song_mid) return;

      // 切歌时先停掉当前音频，避免下一首还在解析/取链路时上一首继续播放
      if (this.audioPlaying || this.audioPaused) {
        this.stopPlayback();
      }

      // 本地文件已有 play_url，直接播放
      if (song.play_url && song.play_url.indexOf('http') !== 0) {
        this.nowPlaying = {
          song_mid: song.song_mid, title: song.title || '',
          singer_text: song.singer_text || '', cover: song.cover,
          duration: this.normalizeDurationMs(song.duration), quality: 'local', play_url: song.play_url
        };
        this.audioDuration = this.normalizeDurationMs(song.duration);
        this._tryReadLocalLrc(song.play_url);
        this.startAudioPlayback(song.play_url);
        return;
      }

      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }

      this._playSeq = (this._playSeq || 0) + 1;
      var mySeq = this._playSeq;

      this.fetchLyric(song.song_mid, mySeq);

      this.nowPlaying = {
        song_mid: song.song_mid, media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...', singer_text: song.singer_text || '...',
        cover: song.cover, duration: this.normalizeDurationMs(song.duration), quality: 'loading', play_url: ''
      };
      this.audioPosition = 0; this.audioDuration = this.normalizeDurationMs(song.duration);
      this.audioPlaying = false;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this.syncStateToDbase();

      this.playSongFallback(song, 0, mySeq);
    },

    playSongFallback(song, levelIdx, mySeq) {
      if (mySeq !== undefined && this._playSeq !== mySeq) return;

      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var levels = creds ? ['flac', '320', '128', 'm4a'] : ['320', '128', 'm4a'];
      if (levelIdx >= levels.length) return this.doSkip(song);
      var q = levels[levelIdx];
      this._log('Fetch', 'playSongFallback level=' + q + ' (' + levelIdx + '/' + levels.length + ')');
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
            self._log('Fetch', 'got url for quality=' + q);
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
      var self = this;
      setTimeout(function() { self.handleAutoNext(); }, 300);
    },

    // 流式播放：直接将 URL 传给原生 playAudio
    startAudioPlayback(url) {
      this._log('Playback', 'startAudioPlayback url=' + (url || '').substring(0, 80));
      if (!this.$videoPlayer || typeof this.$videoPlayer.playAudio !== 'function') {
        this._log('Playback', 'no videoPlayer.playAudio available');
        this.nowPlaying.quality = 'error';
        return;
      }
      this._logLocalFileProbe(url);
      var ret = this.$videoPlayer.playAudio(url, this.audioDuration || 0);
      this._log('Playback', 'playAudio returned=' + ret + ' now=' + this._describeSong(this.nowPlaying));
      this.audioPlaying = true;
      this.audioPaused = false;
      this.audioPosition = 0;

      // 写入当前播放信息
      if (this.$Dbase) {
        try {
          this.$Dbase.write('system_current_song', {
            id: this.nowPlaying.song_mid || url,
            name: (this.nowPlaying.title || '') + (this.nowPlaying.singer_text ? (' - ' + this.nowPlaying.singer_text) : ''),
            url: url, cover: this.nowPlaying.cover || '',
            duration: this.normalizeDurationMs(this.nowPlaying.duration),
            quality: this.nowPlaying.quality || 'HQ'
          });
        } catch(e) {}
      }

      this._startProgressTimer();
      this.syncStateToDbase();
    },

    togglePlayPause() {
      if (!this.$videoPlayer) return;
      if (this.audioPlaying) {
        this.$videoPlayer.pauseAudio();
        this.audioPlaying = false;
        this.audioPaused = true;
      } else if (this.audioPaused) {
        this.$videoPlayer.resumeAudio();
        this.audioPlaying = true;
        this.audioPaused = false;
      }
      this.syncStateToDbase();
    },

    stopPlayback() {
      this._log('Playback', 'stopPlayback now=' + this._describeSong(this.nowPlaying));
      if (this.$videoPlayer && typeof this.$videoPlayer.stopAudio === 'function') {
        this.$videoPlayer.stopAudio();
      }
      this._stopProgressTimer();
      this.audioPlaying = false;
      this.audioPaused = false;
      this.audioPosition = 0;
      this.syncStateToDbase();
    },

    playPrev() {
      if (!this.playQueue.length) return; this.skipCount = 0;
      if (this.playMode === 2) this.playQueueIdx = this._getPrevShuffleIdx();
      else this.playQueueIdx = (this.playQueueIdx - 1 + this.playQueue.length) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    playNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 2) this.playQueueIdx = this._getNextShuffleIdx();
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
      if (this.playMode === 2) this._ensureShuffleState(idx);
      this.fetchUrlAndPlay(this.playQueue[idx]);
    },
    togglePlayMode() {
      this.playMode = (this.playMode + 1) % 3;
      if (this.playMode === 2) this._rebuildShuffleOrder(this.playQueueIdx);
      else this._resetShuffleState();
      this.syncStateToDbase();
    },

    fetchLyric(song_mid, seq) {
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      if (!this.$Fetch || !song_mid) return;
      var self = this;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      this.$Fetch.fetch(this.baseUrl + '/music/lyric/' + song_mid, { method: 'GET', timeout: 5 })
        .then(function(res) {
          if (self._playSeq !== mySeq) return;
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data && data.data.lyric) {
              self.parseLrc(data.data.lyric);
            }
          }
        }).catch(function() {});
    },

    parseLrc(lrcStr) {
      if (lrcStr === null || lrcStr === undefined) {
        this.parsedLyrics = [];
        return;
      }
      if (typeof lrcStr !== 'string') {
        if (typeof lrcStr === 'object') {
          if (typeof lrcStr.output === 'string') lrcStr = lrcStr.output;
          else if (typeof lrcStr.data === 'string') lrcStr = lrcStr.data;
          else if (typeof lrcStr.text === 'string') lrcStr = lrcStr.text;
          else if (Array.isArray(lrcStr)) lrcStr = lrcStr.join('\n');
          else lrcStr = String(lrcStr);
        } else {
          lrcStr = String(lrcStr);
        }
      }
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
        var regex = /\[(\d{2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
        var match;
        var times = [];
        while ((match = regex.exec(line)) !== null) {
          var m = parseInt(match[1]);
          var s = parseInt(match[2]);
          var msStr = match[3] ? match[3] : '0';
          msStr = (msStr + '000').substring(0, 3);
          times.push(m * 60000 + s * 1000 + parseInt(msStr));
        }
        var text = line.replace(/\[\d{2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
        if (times.length > 0) {
          for (var t = 0; t < times.length; t++) {
            result.push({ time: times[t], text: text || '♪' });
          }
        }
      }
      result.sort(function(a, b) { return a.time - b.time; });
      this.parsedLyrics = result;
    },

    // 尝试读取本地同名 .lrc 文件
    _tryReadLocalLrc(filePath) {
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      if (!filePath || filePath.indexOf('http') === 0) return;
      var lrcPath = filePath.replace(/\.[^.]+$/, '.lrc');
      try {
        var shell = (this.$bridge && this.$bridge.Shell) || this.$Shell;
        if (shell && typeof shell.exec === 'function') {
          var result = shell.exec('cat "' + lrcPath.replace(/"/g, '\\"') + '" 2>/dev/null');
          var content = (result && result.output) ? result.output : (typeof result === 'string' ? result : '');
          if (content && content.length > 10) {
            this._log('Playback', 'local lyric file found path=' + lrcPath + ' len=' + content.length);
            this.parseLrc(content);
          }
        }
      } catch(e) {}
    }
  }
}
