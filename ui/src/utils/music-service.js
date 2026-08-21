/**
 * music-service.js — 音乐播放服务层
 *
 * 提供跨页面共享的队列管理、播放 URL 获取和播放控制封装。
 * 通过 Dbase 在页面间同步队列状态；Audio Bridge 持有真实播放状态。
 *
 * Dbase Keys:
 *   apps_music_queue      Song[]  播放队列（不含 URL，URL 每次临时获取）
 *   apps_music_queue_idx  number  当前播放下标
 *   apps_music_now        Song    当前播放歌曲（用于跨页 UI 展示）
 */

var { DEFAULT_API_BASE, loadApiBase } = require('./api-config.js');

// ── Key 常量 ─────────────────────────────────────────────────
var QUEUE_KEY     = 'apps_music_queue';
var QUEUE_IDX_KEY = 'apps_music_queue_idx';
var NOW_KEY       = 'apps_music_now';

// ── 队列操作 ─────────────────────────────────────────────────

function getQueue(Dbase) {
  if (!Dbase) return [];
  try {
    var q = Dbase.read(QUEUE_KEY);
    return Array.isArray(q) ? q : [];
  } catch (e) { return []; }
}

function getQueueIdx(Dbase) {
  if (!Dbase) return 0;
  try {
    var i = Dbase.read(QUEUE_IDX_KEY);
    return (typeof i === 'number' && i >= 0) ? i : 0;
  } catch (e) { return 0; }
}

function setQueue(Dbase, songs, idx) {
  if (!Dbase) return;
  try {
    Dbase.write(QUEUE_KEY, songs || []);
    Dbase.write(QUEUE_IDX_KEY, typeof idx === 'number' ? idx : 0);
  } catch (e) {console.error(e)}
}

function getCurrentSong(Dbase) {
  var q   = getQueue(Dbase);
  var idx = getQueueIdx(Dbase);
  if (!q.length) return null;
  return q[Math.min(idx, q.length - 1)] || null;
}

/** 前进一首，返回新歌曲（到头则循环）。返回 null 表示队列为空。 */
function advanceQueue(Dbase) {
  var q = getQueue(Dbase);
  if (!q.length) return null;
  var idx = getQueueIdx(Dbase);
  idx = (idx + 1) % q.length;
  try { Dbase.write(QUEUE_IDX_KEY, idx); } catch (e) {console.error(e)}
  return q[idx];
}

/** 后退一首，返回新歌曲（到头则循环）。 */
function prevQueue(Dbase) {
  var q = getQueue(Dbase);
  if (!q.length) return null;
  var idx = getQueueIdx(Dbase);
  idx = (idx - 1 + q.length) % q.length;
  try { Dbase.write(QUEUE_IDX_KEY, idx); } catch (e) {console.error(e)}
  return q[idx];
}

/** 跳转到指定下标，返回对应歌曲。 */
function jumpQueue(Dbase, idx) {
  var q = getQueue(Dbase);
  if (!q.length || idx < 0 || idx >= q.length) return null;
  try { Dbase.write(QUEUE_IDX_KEY, idx); } catch (e) {console.error(e)}
  return q[idx];
}

function saveNowPlaying(Dbase, song) {
  if (!Dbase || !song) return;
  try { Dbase.write(NOW_KEY, song); } catch (e) {console.error(e)}
}

function getNowPlaying(Dbase) {
  if (!Dbase) return null;
  try { return Dbase.read(NOW_KEY) || null; } catch (e) { return null; }
}

// ── URL 获取 ─────────────────────────────────────────────────

/**
 * 向 QQ 音乐 API 代理获取播放 URL。
 * @param {object} Fetch      - Native Fetch bridge
 * @param {string} baseUrl    - API 根地址
 * @param {object} song       - {song_mid, ...}
 * @param {object} credentials - {music_key, music_id, qq_number, openid}（可为 null）
 * @returns {Promise<string>} 播放 URL，失败返回 ''
 */
function fetchPlayUrl(Fetch, baseUrl, song, credentials) {
  if (!Fetch || !song || !song.song_mid) {
    return Promise.resolve('');
  }
  var body = {
    song_mid: song.song_mid,
    quality: credentials && credentials.music_key ? 'flac' : '320'
  };
  if (credentials && credentials.music_key) {
    body.music_key  = credentials.music_key;
    body.music_id   = credentials.music_id;
    body.qq_number  = credentials.qq_number;
    body.openid     = credentials.openid;
  }

  return Fetch.fetch(baseUrl + '/music/song/url', {
    method: 'POST',
    timeout: 15,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(function (res) {
    if (!res.ok) return '';
    var data;
    try {
      var text = (typeof res.text === 'function') ? res.text() : (res.body || res._body || '');
      data = JSON.parse(text);
    } catch (e) { return ''; }
    if (!data || data.code !== 1 || !data.data || !data.data.play_url) return '';
    return data.data.play_url;
  }).catch(function () { return ''; });
}

/**
 * 下载到临时目录后再播放（嵌入式设备防抖动）。
 * 若 Fetch.downloadToFile 不可用则直接用远程 URL。
 *
 * @param {object} Audio      - Native Audio bridge
 * @param {object} Fetch      - Native Fetch bridge
 * @param {string} remoteUrl  - 从 fetchPlayUrl 得到的 CDN URL
 * @param {object} song       - 当前歌曲对象（用于构造文件名）
 * @param {function} onProgress - (pct: number | null) => void  可选进度回调
 * @returns {Promise<void>}
 */
function playWithCache(Audio, Fetch, remoteUrl, song, onProgress) {
  if (!Audio || !remoteUrl) return Promise.resolve();

  // 降级：没有 downloadToFile 则直接播放远程 URL
  if (!Fetch || typeof Fetch.downloadToFile !== 'function') {
    Audio.play(remoteUrl, 0);
    return Promise.resolve();
  }

  var tmpDir  = '/tmp/loli/music-tmp';
  var ext     = getExtFromUrl(remoteUrl);
  var tmpFile = tmpDir + '/' + (song.song_mid || 'tmp') + '.' + ext;

  return new Promise(function (resolve) {
    // 确保目录存在（忽略失败）
    try {
      var Shell = null;
      try { var M = require('bridge'); Shell = M && M.Shell; } catch (e) {console.error(e)}
      if (Shell && typeof Shell.exec === 'function') {
        Shell.exec('mkdir -p "' + tmpDir + '"');
      }
    } catch (e) {console.error(e)}

    if (onProgress) onProgress(0);

    var handle = Fetch.downloadToFile(remoteUrl, tmpFile, { timeout: 120 });
    var timer = setInterval(function () {
      try {
        var events = handle.poll();
        for (var i = 0; i < events.length; i++) {
          var evt = events[i];
          if (evt.type === 'progress') {
            if (onProgress) {
              var pct = evt.total > 0
                ? Math.floor(evt.downloaded / evt.total * 100)
                : null;
              onProgress(pct);
            }
          } else if (evt.type === 'done') {
            clearInterval(timer);
            handle.destroy();
            Audio.play(tmpFile, 0);
            resolve();
          } else if (evt.type === 'error') {
            clearInterval(timer);
            handle.destroy();
            // 缓存失败，降级到远程 URL
            Audio.play(remoteUrl, 0);
            resolve();
          }
        }
        if (handle.isFinished()) {
          clearInterval(timer);
          handle.destroy();
          resolve();
        }
      } catch (e) {
        clearInterval(timer);
        Audio.play(remoteUrl, 0);
        resolve();
      }
    }, 500);
  });
}

/**
 * 一键播放：获取 URL → 缓存 → 调用 Audio.play。
 * 同时更新 Dbase 队列下标和 now_playing。
 *
 * @param {object} Audio
 * @param {object} Fetch
 * @param {object} Dbase
 * @param {string} baseUrl
 * @param {object} credentials
 * @param {number} idx          - 队列下标
 * @param {function} onProgress - 可选进度回调 (pct) => void
 * @returns {Promise<boolean>}  成功返回 true
 */
function playFromQueue(Audio, Fetch, Dbase, baseUrl, credentials, idx, onProgress) {
  var q = getQueue(Dbase);
  if (!q.length) return Promise.resolve(false);

  var targetIdx = (typeof idx === 'number') ? idx : getQueueIdx(Dbase);
  if (targetIdx < 0 || targetIdx >= q.length) return Promise.resolve(false);

  var song = q[targetIdx];
  try { Dbase.write(QUEUE_IDX_KEY, targetIdx); } catch (e) {console.error(e)}
  saveNowPlaying(Dbase, song);

  return fetchPlayUrl(Fetch, baseUrl, song, credentials).then(function (url) {
    if (!url) return false;
    return playWithCache(Audio, Fetch, url, song, onProgress).then(function () {
      return true;
    });
  });
}

// ── 格式工具 ─────────────────────────────────────────────────

function formatMs(ms) {
  if (!ms || ms < 0) return '0:00';
  var sec = Math.floor(ms / 1000);
  var m = Math.floor(sec / 60);
  var s = sec % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function getExtFromUrl(url) {
  try {
    var u = url.split('?')[0].split('#')[0];
    var idx = u.lastIndexOf('.');
    if (idx > 0) {
      var ext = u.substring(idx + 1).toLowerCase();
      if (ext.length >= 2 && ext.length <= 5) return ext;
    }
  } catch (e) {console.error(e)}
  return 'mp3';
}

/**
 * 解析 LRC 歌词字符串为时间戳数组。
 * @param {string} raw  LRC 原文
 * @returns {Array<{ms: number, text: string}>} 按时间排序
 */
function parseLrc(raw) {
  if (!raw) return [];
  var lines = raw.split('\n');
  var result = [];
  var timeRe = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var text = line.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '').trim();
    if (!text) continue;
    var match;
    timeRe.lastIndex = 0;
    while ((match = timeRe.exec(line)) !== null) {
      var ms = (parseInt(match[1], 10) * 60 + parseFloat(match[2])) * 1000;
      result.push({ ms: Math.round(ms), text: text });
    }
  }
  result.sort(function (a, b) { return a.ms - b.ms; });
  return result;
}

/**
 * 在歌词数组中找当前行下标。
 * @param {Array} lrcLines  parseLrc 结果
 * @param {number} posMs    当前播放位置（ms）
 * @returns {number} 下标，-1 表示尚未到第一行
 */
function getCurrentLrcIdx(lrcLines, posMs) {
  if (!lrcLines || !lrcLines.length) return -1;
  var idx = -1;
  for (var i = 0; i < lrcLines.length; i++) {
    if (lrcLines[i].ms <= posMs) idx = i;
    else break;
  }
  return idx;
}

module.exports = { QUEUE_KEY, QUEUE_IDX_KEY, NOW_KEY, getQueue, getQueueIdx, setQueue, getCurrentSong, advanceQueue, prevQueue, jumpQueue, saveNowPlaying, getNowPlaying, fetchPlayUrl, playWithCache, playFromQueue, formatMs, getExtFromUrl, parseLrc, getCurrentLrcIdx };
