import { AI_ASSIS_FALLBACK_API_BASE } from './base.js';

export function getOtherShell(ctx) {
  return (ctx && (ctx.otherShell || ctx.Shell || ctx.shell || ctx.$qqShell)) || null;
}

export function readLocalApps(ctx) {
  var shell = getOtherShell(ctx);
  if (!shell || !shell.exec) return [];

  var paths = [
    '/userdata/miniapp/data/mini_app/pkg/packages.json',
    '/userdisk/secondary/miniapp/data/mini_app/pkg/packages.json'
  ];

  var raw = '';
  for (var i = 0; i < paths.length; i++) {
    try {
      var res = shell.exec('cat "' + paths[i] + '" 2>/dev/null');
      var out = (res && typeof res === 'object' ? res.output : res) || '';
      out = String(out).trim();
      if (out && out.indexOf('No such file') === -1 && out.indexOf('not found') === -1) {
        raw = out;
        break;
      }
    } catch (e) {}
  }

  if (!raw) return [];

  try {
    var start = raw.indexOf('[');
    var end = raw.lastIndexOf(']');
    if (start > -1 && end > start) raw = raw.slice(start, end + 1);
    return JSON.parse(raw) || [];
  } catch (e) {
    return [];
  }
}

function getOtherDbase(ctx) {
  return (ctx && (ctx.Dbase || ctx.$Dbase || (ctx.$qqBridge && ctx.$qqBridge.Datas) || ctx.$chatyBgDbase || ctx.$qqBgDbase)) || null;
}

function triggerOtherFalconEvent(name, payload) {
  if (typeof $falcon === 'undefined' || !name) return false;
  try {
    if (typeof $falcon.trigger === 'function') {
      $falcon.trigger(name, payload);
      return true;
    }
  } catch (e) {}
  try {
    if (typeof $falcon.emit === 'function') {
      $falcon.emit(name, payload);
      return true;
    }
  } catch (e2) {}
  return false;
}

export const otherMixin = {
  data: function() {
    return {
      otherShell: null,
      otherFetch: null,
      otherFiles: null,
      biliDlTasks: [],
      biliDlPollTimer: null
    };
  },
  beforeDestroy: function() {
    this.stopBiliDlPoll();
    if (typeof $falcon !== 'undefined') {
      $falcon.off('bili_download_task', this._handleBiliDownloadTaskBound);
    }
  },
  methods: {
    normalizeFalconEventPayload(payload) {
      return payload && payload.data !== undefined ? payload.data : payload;
    },
    normalizeBiliDownloadTask(task) {
      var raw = this.normalizeFalconEventPayload(task) || {};
      var normalized = {};
      for (var k in raw) normalized[k] = raw[k];
      var video = normalized.v && typeof normalized.v === 'object' ? normalized.v : null;
      if (!normalized.name) {
        var sourceName = video && (video.title || video.bvid) ? (video.title || video.bvid) : 'video';
        normalized.name = String(sourceName).replace(/[\/\\:*?"<>|]/g, '_').substring(0, 80) || 'video';
      }
      if (!normalized.dir && video && video.bvid) {
        normalized.dir = '/userdisk/Favorite/bili/' + video.bvid;
      }
      if (!normalized.coverUrl && video && video.cover) {
        normalized.coverUrl = String(video.cover);
      }
      return normalized;
    },
    initOther(M) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_init_begin');
      if (M) {
        var actualM = M.default ? M.default : M;
        this.otherShell = actualM.Shell || M.Shell || actualM;
        this.otherFetch = actualM.Fetch || M.Fetch || (actualM.downloadFile ? actualM : null);
        try {
          var FilesCtor = actualM.Files || M.Files;
          this.otherFiles = FilesCtor ? new FilesCtor() : actualM;
        } catch (e) {
          this.otherFiles = actualM.Files || M.Files || actualM;
        }
      }

      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._handleBiliDownloadTaskBound = function(task) { self.handleBiliDownloadTask(task); };
        $falcon.on('bili_download_task', this._handleBiliDownloadTaskBound);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_updateAiAssisMessage_begin');
      this.updateAiAssisMessage();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_updateAiAssisMessage_end');
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_init_finish');
    },

    // Bilibili Download Methods
    getBiliDownloadAvatar() {
      return 'https://img.icons8.com/color/96/bilibili.png';
    },
    buildBiliDownloadDesktopMessages() {
      var tasks = Array.isArray(this.biliDlTasks) ? this.biliDlTasks.slice() : [];
      if (tasks.length === 0) return [];
      tasks.sort(function (a, b) {
        var aStatus = a && a.status === 'downloading' ? 0 : 1;
        var bStatus = b && b.status === 'downloading' ? 0 : 1;
        if (aStatus !== bStatus) return aStatus - bStatus;
        var aTime = Number((a && (a.finishedAt || a.createdAt)) || 0);
        var bTime = Number((b && (b.finishedAt || b.createdAt)) || 0);
        return bTime - aTime;
      });

      var msgs = [];
      for (var i = 0; i < tasks.length; i++) {
        var task = tasks[i];
        if (!task) continue;
        var ts = Number(task.status === 'downloading' ? (task.createdAt || Date.now()) : (task.finishedAt || task.createdAt || Date.now()));
        var d = new Date(ts);
        var timeText = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        var isError = task.status === 'error';
        var isDone = task.status === 'done';
        msgs.push({
          _isBiliDl: true,
          _biliTaskId: task.taskId || ('bili_task_' + i),
          icon: '哔',
          title: isError ? '哔哩下载失败' : (isDone ? '哔哩下载已完成' : '哔哩下载'),
          desc: isError
            ? ((task.name || '下载任务') + ' 失败' + (task.errorMsg ? ('：' + task.errorMsg) : ''))
            : (isDone
              ? ((task.name || '下载任务') + ' 已完成')
              : ('正在下载 ' + (task.name || '下载任务') + ' · ' + Math.round(Number(task.progress || 0)) + '%')),
          time: timeText,
          color: isError ? '#ef4444' : (isDone ? '#22c55e' : '#3b82f6'),
          count: 1,
          avatarUrl: this.getBiliDownloadAvatar(),
          route: 'bilibili'
        });
      }
      return msgs;
    },
    handleBiliDownloadTask(task) {
      task = this.normalizeBiliDownloadTask(task);
      var fetcher = this.otherFetch || this.$Fetch || (this.$qqBridge && this.$qqBridge.Fetch);
      if (!fetcher || typeof fetcher.downloadFile !== 'function') {
        if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('下载模块未就绪');
        return;
      }
      if (!task.playUrl || !task.dir || !task.name) {
        if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('下载任务参数不完整');
        return;
      }

      var partVideoPath = task.partVideoPath || (task.dir + '/' + task.name + '.mp4.part');
      var finalVideoPath = task.finalVideoPath || (task.dir + '/' + task.name + '.mp4');
      for (var i = 0; i < this.biliDlTasks.length; i++) {
        var activeTask = this.biliDlTasks[i];
        if (activeTask && activeTask.status === 'downloading' && activeTask.finalVideoPath === finalVideoPath) {
          if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('该视频正在下载');
          return;
        }
      }
      var coverFilePath = task.dir + '/' + task.name + '.jpg';
      var coverPartPath = coverFilePath + '.part';
      var coverHandle = null;
      if (task.coverUrl) {
        coverHandle = fetcher.downloadFile(task.coverUrl, coverPartPath, { timeout: 30 });
      }

      var videoHandle = fetcher.downloadFile(task.playUrl, partVideoPath, { timeout: 600 });

      var taskObj = {
        taskId: 'bili_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
        name: task.name,
        dir: task.dir,
        coverHandle: coverHandle,
        videoHandle: videoHandle,
        partVideoPath: partVideoPath,
        finalVideoPath: finalVideoPath,
        coverFilePath: coverFilePath,
        coverPartPath: coverPartPath,
        coverCandidateReady: false,
        coverReady: false,
        sawCoverDone: false,
        sawCoverError: false,
        localMeta: task.localMeta || task.v || {},
        progress: 0,
        status: 'downloading',
        coverUrl: task.coverUrl,
        errorMsg: '',
        sawVideoDone: false,
        sawVideoError: false,
        lastDownloaded: 0,
        lastTotal: 0,
        terminalMissingTicks: 0,
        finalizing: false,
        finishedAt: 0,
        createdAt: Date.now()
      };
      this.biliDlTasks.push(taskObj);

      if (typeof $falcon !== 'undefined' && $falcon.toast) {
        $falcon.toast('开始下载: ' + task.name);
      }

      this.updateBiliDownloadMessage();

      if (typeof $falcon !== 'undefined') {
        triggerOtherFalconEvent('show_global_notification_modal', {
          title: '哔哩',
          desc: '开始下载：' + task.name,
          avatarUrl: this.getBiliDownloadAvatar(),
          count: 1,
          route: 'bilibili',
          replaceExisting: true
        });
      }

      this.startBiliDlPoll();
    },
    removeBiliPartFile(task) {
      var files = this.otherFiles;
      if (!files || typeof files.fsAction !== 'function' || !task || !task.partVideoPath) return;
      try { files.fsAction({ cmd: 'rm', path: task.partVideoPath }); } catch (e) {}
    },
    removeBiliCoverPartFile(task) {
      var files = this.otherFiles;
      if (!files || typeof files.fsAction !== 'function' || !task || !task.coverPartPath) return;
      try { files.fsAction({ cmd: 'rm', path: task.coverPartPath }); } catch (e) {}
    },
    finishBiliDownloadTask(task, errorMsg) {
      if (!task || task.status !== 'downloading') return;
      task.status = errorMsg ? 'error' : 'done';
      task.errorMsg = errorMsg || '';
      task.finishedAt = Date.now();
      task.finalizing = false;
      if (task.coverHandle) {
        try { task.coverHandle.destroy(); } catch(e) {}
        task.coverHandle = null;
        task.coverReady = false;
      }
      if (errorMsg || !task.coverReady) this.removeBiliCoverPartFile(task);
      if (task.videoHandle) { try { task.videoHandle.destroy(); } catch(e){} task.videoHandle = null; }
      triggerOtherFalconEvent('show_global_notification_modal', {
        title: '哔哩',
        desc: errorMsg
          ? ('下载失败：' + task.name + ' (' + errorMsg + ')')
          : ('下载已完成：' + task.name),
        avatarUrl: this.getBiliDownloadAvatar(),
        count: 1,
        route: 'bilibili',
        replaceExisting: true
      });
      this.updateBiliDownloadMessage();
    },
    saveCompletedBiliMeta(task) {
      var dbase = getOtherDbase(this);
      if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return false;
      try {
        var v = task.localMeta || {};
        var list = dbase.read('bili_local_videos');
        if (!Array.isArray(list)) list = [];
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].bvid === v.bvid) { list.splice(i, 1); break; }
        }
        list.unshift({
          bvid: v.bvid || '',
          title: v.title || task.name || '',
          author: v.author || '',
          author_mid: v.author_mid || v.mid || '',
          cover: v.cover || task.coverUrl || '',
          play: v.play || 0,
          danmaku: v.danmaku || 0,
          dir: task.dir,
          name: task.name,
          videoFile: task.finalVideoPath,
          coverFile: task.coverReady ? task.coverFilePath : '',
          complete: true,
          time: Date.now()
        });
        dbase.write('bili_local_videos', list);
        var saved = dbase.read('bili_local_videos');
        if (!Array.isArray(saved)) return false;
        for (var j = 0; j < saved.length; j++) {
          if (saved[j] && saved[j].bvid === (v.bvid || '') && saved[j].videoFile === task.finalVideoPath) return true;
        }
        return false;
      } catch (e) {
        return false;
      }
    },
    finalizeBiliDownload(task) {
      if (!task || task.finalizing || task.status !== 'downloading') return;
      task.finalizing = true;
      var self = this;
      var shell = getOtherShell(this);
      if (!shell || typeof shell.getFileSizeAsync !== 'function') {
        self.removeBiliPartFile(task);
        self.finishBiliDownloadTask(task, '无法校验下载文件');
        return;
      }

      var backupPath = task.finalVideoPath + '.backup.' + task.taskId;
      var backedUp = false;
      var published = false;
      var committed = false;
      var coverSizePromise = task.coverCandidateReady
        ? Promise.resolve(shell.getFileSizeAsync(task.coverPartPath)).then(function(value) { return Number(value); }).catch(function() { return -1; })
        : Promise.resolve(-1);

      Promise.all([
        Promise.resolve(shell.getFileSizeAsync(task.partVideoPath)),
        Promise.resolve(shell.getFileSizeAsync(task.finalVideoPath)),
        coverSizePromise
      ]).then(function(values) {
        var size = Number(values[0]);
        var oldSize = Number(values[1]);
        var coverSize = Number(values[2]);
        if (!(size > 0)) throw new Error('下载文件为空');
        if (task.lastTotal > 0 && size !== task.lastTotal) throw new Error('下载文件不完整');

        var files = self.otherFiles;
        if (!files || typeof files.fsAction !== 'function') throw new Error('文件模块未就绪');
        if (oldSize >= 0) {
          var backupResult = files.fsAction({ cmd: 'cp', path: task.finalVideoPath, newPath: backupPath });
          if (!backupResult || Number(backupResult.code) !== 0) throw new Error('无法备份旧视频');
          backedUp = true;
        }

        var renamed = files.fsAction({ cmd: 'rename', path: task.partVideoPath, newPath: task.finalVideoPath });
        if (!renamed || Number(renamed.code) !== 0) throw new Error((renamed && renamed.msg) || '提交文件失败');
        published = true;
        task.coverReady = false;
        if (!self.saveCompletedBiliMeta(task)) throw new Error('收藏记录写入失败');
        committed = true;

        if (backedUp) {
          var backupRemoved = files.fsAction({ cmd: 'rm', path: backupPath });
          if (backupRemoved && Number(backupRemoved.code) === 0) backedUp = false;
        }

        try {
          if (task.coverCandidateReady && coverSize > 0) {
            var coverRenamed = files.fsAction({ cmd: 'rename', path: task.coverPartPath, newPath: task.coverFilePath });
            task.coverReady = !!coverRenamed && Number(coverRenamed.code) === 0;
            if (task.coverReady) self.saveCompletedBiliMeta(task);
          }
        } catch (e) {
          task.coverReady = false;
        }
        if (!task.coverReady) self.removeBiliCoverPartFile(task);
        self.finishBiliDownloadTask(task, '');
      }).catch(function(err) {
        if (committed) {
          self.removeBiliCoverPartFile(task);
          self.finishBiliDownloadTask(task, '');
          return;
        }

        var rollbackError = '';
        var files = self.otherFiles;
        if (files && typeof files.fsAction === 'function') {
          if (published && backedUp) {
            var restored = files.fsAction({ cmd: 'rename', path: backupPath, newPath: task.finalVideoPath });
            if (restored && Number(restored.code) === 0) backedUp = false;
            else rollbackError = '，且旧视频恢复失败';
          } else if (published) {
            var removed = files.fsAction({ cmd: 'rm', path: task.finalVideoPath });
            if (!removed || Number(removed.code) !== 0) rollbackError = '，且新视频清理失败';
          } else if (backedUp) {
            var removedBackup = files.fsAction({ cmd: 'rm', path: backupPath });
            if (removedBackup && Number(removedBackup.code) === 0) backedUp = false;
          }
        } else if (published || backedUp) {
          rollbackError = '，且文件模块不可用，无法回滚';
        }
        self.removeBiliPartFile(task);
        self.finishBiliDownloadTask(task, (err && err.message ? err.message : String(err)) + rollbackError);
      });
    },
    updateBiliDownloadMessage() {
      var dbase = getOtherDbase(this);
      var currentMessages = [];
      if (dbase && typeof dbase.read === 'function') {
        var saved = dbase.read('ob_desktop_messages');
        if (Array.isArray(saved)) currentMessages = saved;
      }

      var newMsgs = [];
      for (var j = 0; j < currentMessages.length; j++) {
        if (currentMessages[j] && currentMessages[j]._isBiliDl !== true) {
          newMsgs.push(currentMessages[j]);
        }
      }

      var biliMsgs = this.buildBiliDownloadDesktopMessages();
      if (biliMsgs.length > 0) newMsgs = biliMsgs.concat(newMsgs);

      if (dbase && typeof dbase.write === 'function') {
        try { dbase.write('ob_desktop_messages', newMsgs); } catch (e) {}
      }
      triggerOtherFalconEvent('desktop_notification_pushed', { allMessages: newMsgs });
    },
    startBiliDlPoll() {
      if (this.biliDlPollTimer) return;
      var self = this;
      this.biliDlPollTimer = setInterval(function() {
        var allDone = true;
        var changed = false;

        for (var i = 0; i < self.biliDlTasks.length; i++) {
          var task = self.biliDlTasks[i];
          if (task.status !== 'downloading') continue;
          allDone = false;
          if (task.finalizing) continue;

          if (task.coverHandle) {
            var cE = [];
            try { cE = task.coverHandle.poll(); } catch (e) {}
            for (var j = 0; j < cE.length; j++) {
              if (cE[j].type === 'done') task.sawCoverDone = true;
              else if (cE[j].type === 'error') task.sawCoverError = true;
            }
            var coverFinished = false;
            try { coverFinished = !!task.coverHandle.isFinished(); } catch (e) {}
            if (coverFinished) {
              try { task.coverHandle.destroy(); } catch(e) {}
              task.coverHandle = null;
              task.coverCandidateReady = task.sawCoverDone && !task.sawCoverError;
              if (!task.coverCandidateReady) self.removeBiliCoverPartFile(task);
            }
          }

          if (!task.videoHandle) {
            self.removeBiliPartFile(task);
            self.finishBiliDownloadTask(task, '下载句柄无效');
            continue;
          }

          var vE = task.videoHandle.poll();
          for (var k = 0; k < vE.length; k++) {
            var e = vE[k];
            if (e.type === 'progress') {
              task.lastDownloaded = Number(e.downloaded) || 0;
              task.lastTotal = Number(e.total) || task.lastTotal || 0;
              if (task.lastTotal > 0) {
                var p = Math.round((task.lastDownloaded / task.lastTotal) * 100);
                if (p !== task.progress) {
                  task.progress = p;
                  changed = true;
                }
              }
            } else if (e.type === 'done') {
              task.sawVideoDone = true;
            } else if (e.type === 'error') {
              task.sawVideoError = true;
              task.errorMsg = e.message || '下载失败';
            }
          }

          var finished = false;
          try { finished = !!task.videoHandle.isFinished(); } catch (e) {}
          if (!finished) continue;

          if (task.sawVideoError) {
            self.removeBiliPartFile(task);
            self.finishBiliDownloadTask(task, task.errorMsg || '下载失败');
          } else if (task.sawVideoDone) {
            self.finalizeBiliDownload(task);
          } else {
            task.terminalMissingTicks++;
            if (task.terminalMissingTicks >= 2) {
              self.removeBiliPartFile(task);
              self.finishBiliDownloadTask(task, '下载结束但缺少完成状态');
            }
          }
        }

        // 节流：进度变化至少间隔 3 秒（或某任务刚完成/出错）才写一次桌面消息，避免大文件下载期间高频全量序列化
        var now = Date.now();
        var urgent = false;
        for (var u = 0; u < self.biliDlTasks.length; u++) {
          var ut = self.biliDlTasks[u];
          if (ut && ut.status !== 'downloading' && !ut.notifiedDone) { urgent = true; ut.notifiedDone = true; }
        }
        if (changed && now - (self._biliMsgLastAt || 0) < 3000) changed = false;
        if (changed || urgent) {
          self._biliMsgLastAt = now;
          self.updateBiliDownloadMessage();
        }
        if (allDone) self.stopBiliDlPoll();
      }, 500);
    },
    stopBiliDlPoll() {
      if (this.biliDlPollTimer) {
        clearInterval(this.biliDlPollTimer);
        this.biliDlPollTimer = null;
      }
    },
    clearBiliDesktopMessages() {
      // 移除已完成或失败的任务
      var nextTasks = [];
      for (var i = 0; i < this.biliDlTasks.length; i++) {
        var task = this.biliDlTasks[i];
        if (task && task.status === 'downloading') {
          nextTasks.push(task);
        }
      }
      this.biliDlTasks = nextTasks;

      // 直接处理 ob_desktop_messages
      var dbase = getOtherDbase(this);
      if (dbase && typeof dbase.read === 'function' && typeof dbase.write === 'function') {
        try {
          var currentMessages = dbase.read('ob_desktop_messages') || [];
          if (Array.isArray(currentMessages)) {
            var newMsgs = [];
            for (var j = 0; j < currentMessages.length; j++) {
              // 移除所有 B站下载消息以及 route 为 bilibili 的消息
              if (currentMessages[j] && currentMessages[j]._isBiliDl !== true && currentMessages[j].route !== 'bilibili') {
                newMsgs.push(currentMessages[j]);
              }
            }
            // 重新加上仍在下载的任务消息
            var biliMsgs = this.buildBiliDownloadDesktopMessages();
            if (biliMsgs.length > 0) newMsgs = biliMsgs.concat(newMsgs);

            dbase.write('ob_desktop_messages', newMsgs);
            triggerOtherFalconEvent('desktop_notification_pushed', { allMessages: newMsgs });
          }
        } catch (e) {}
      }
    },
    updateAiAssisMessage() {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_aiAssis_sync_begin');
      try { aiAssisInit(this, null, true); } catch (e) {}
      _aiSyncDesktopMessages(getOtherDbase(this));
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('other_aiAssis_sync_end');
    }
  }
};

var _aiAssis = {
  inited: false,
  Fetch: null,
  Dbase: null,
  Shell: null,
  storageKey: 'ai_assis_history',
  loginSessionKey: 'sys_login_session',
  apiBase: AI_ASSIS_FALLBACK_API_BASE,
  apiKey: '',
  flashModel: 'qwen3.6-plus',
  plusModel: 'qwen3.7-plus',
  state: null,
  rev: 0,
  persistTimer: null,
  metaOnly: false,
  subscribers: [],
  tasks: {}
};
var AI_ASSIS_MAX_CHAT_HISTORY = 10;

function _aiNowSec() { return Math.floor(Date.now() / 1000); }
function _aiSafeStr(v) { return v === undefined || v === null ? '' : String(v); }

function _aiPruneChatHistory() {
  if (!_aiAssis.state || !Array.isArray(_aiAssis.state.chatList)) return;
  var currentSid = String(_aiAssis.state.currentChatId || '');
  var sourceList = _aiAssis.state.chatList;
  var nextList = [];
  var keepMap = {};
  var currentEntry = null;
  var i = 0;

  for (i = 0; i < sourceList.length; i++) {
    var chat = sourceList[i];
    if (!chat) continue;
    var sid = String(chat.id || '');
    if (!sid || keepMap[sid]) continue;
    if (sid === currentSid) currentEntry = chat;
    if (nextList.length < AI_ASSIS_MAX_CHAT_HISTORY) {
      nextList.push(chat);
      keepMap[sid] = true;
    }
  }

  if (currentSid && currentEntry && !keepMap[currentSid]) {
    if (nextList.length >= AI_ASSIS_MAX_CHAT_HISTORY) {
      var removed = nextList.pop();
      if (removed && removed.id !== undefined && removed.id !== null) {
        delete keepMap[String(removed.id)];
      }
    }
    nextList.push(currentEntry);
    keepMap[currentSid] = true;
  }

  _aiAssis.state.chatList = nextList;

  // 被裁剪掉的会话：连同其消息分片一并清理
  for (var di = 0; di < sourceList.length; di++) {
    var dch = sourceList[di];
    if (!dch) continue;
    var dsid = String(dch.id || '');
    if (dsid && !keepMap[dsid]) _aiRemoveMsgShard(dsid);
  }

  if (_aiAssis.state.messageStore && typeof _aiAssis.state.messageStore === 'object') {
    for (var msgSid in _aiAssis.state.messageStore) {
      if (!keepMap[msgSid] && msgSid !== currentSid) delete _aiAssis.state.messageStore[msgSid];
    }
  }

  if (_aiAssis.state.runs && typeof _aiAssis.state.runs === 'object') {
    for (var runSid in _aiAssis.state.runs) {
      if (!keepMap[runSid] && runSid !== currentSid) delete _aiAssis.state.runs[runSid];
    }
  }

  if (currentSid && !keepMap[currentSid]) {
    if (currentEntry) {
      _aiAssis.state.currentChatId = currentSid;
    } else if (_aiAssis.state.messageStore && _aiAssis.state.messageStore[currentSid]) {
      // keep currentChatId if it has a valid store entry (e.g. a newly created draft not yet in history)
      _aiAssis.state.currentChatId = currentSid;
    } else if (nextList.length > 0) {
      _aiAssis.state.currentChatId = String(nextList[0].id || '');
    } else {
      _aiAssis.state.currentChatId = '';
    }
  }
}
function _aiTryGetFalcon() { try { return (typeof $falcon !== 'undefined') ? $falcon : null; } catch (e) { return null; } }

function _aiNormalizeReasoningText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    var texts = [];
    for (var i = 0; i < value.length; i++) {
      var item = value[i];
      if (typeof item === 'string') texts.push(item);
      else if (item && typeof item.text === 'string') texts.push(item.text);
      else if (item && item.type === 'text' && typeof item.content === 'string') texts.push(item.content);
    }
    return texts.join('');
  }
  if (value && typeof value.text === 'string') return value.text;
  return String(value);
}

function _aiExtractReasoningDelta(delta) {
  if (!delta) return '';
  if (typeof delta.reasoning_content === 'string') return delta.reasoning_content;
  if (Array.isArray(delta.reasoning_content)) return _aiNormalizeReasoningText(delta.reasoning_content);
  if (typeof delta.reasoning === 'string') return delta.reasoning;
  if (Array.isArray(delta.reasoning)) return _aiNormalizeReasoningText(delta.reasoning);
  if (delta.reasoning && typeof delta.reasoning.text === 'string') return delta.reasoning.text;
  if (Array.isArray(delta.content)) {
    var texts = [];
    for (var i = 0; i < delta.content.length; i++) {
      var item = delta.content[i];
      if (item && (item.type === 'reasoning' || item.type === 'reasoning_content')) {
        texts.push(_aiNormalizeReasoningText(item.text || item.content || item));
      }
    }
    return texts.join('');
  }
  return '';
}

function _aiExtractDelta(data) {
  if (!data) return { content: '', reasoning: '' };
  var c = data.choices && data.choices[0] ? data.choices[0] : null;
  var reasoning = '';
  var content = '';
  if (c) {
    if (c.delta) {
      reasoning = _aiExtractReasoningDelta(c.delta);
      content = _aiNormalizeReasoningText(c.delta.content);
    }
    if (!reasoning && c.message) {
      reasoning = _aiNormalizeReasoningText(c.message.reasoning_content || c.message.reasoning);
    }
    if (!content && c.message) {
      content = _aiNormalizeReasoningText(c.message.content);
    }
    if (!content && c.text) content = c.text;
  }
  if (!reasoning && data.delta) reasoning = _aiExtractReasoningDelta(data.delta);
  if (!content && data.delta) content = _aiNormalizeReasoningText(data.delta.content);
  if (!reasoning && data.message) reasoning = _aiNormalizeReasoningText(data.message.reasoning_content || data.message.reasoning);
  if (!content && data.message) content = _aiNormalizeReasoningText(data.message.content);
  return { content: content, reasoning: reasoning };
}

function _aiBuildUserContent(text, images) {
  var t = _aiSafeStr(text).trim();
  var hasText = t.length > 0;
  var hasImages = Array.isArray(images) && images.length > 0;
  if (hasText && !hasImages) return t;
  var parts = [];
  if (hasText) parts.push({ type: 'text', text: t });
  if (hasImages) {
    for (var i = 0; i < images.length; i++) {
      parts.push({ type: 'image_url', image_url: { url: images[i] } });
    }
  }
  if (!hasText && hasImages) parts.unshift({ type: 'text', text: '如图' });
  return parts;
}

function _aiGetDisplayTextFromContent(content) {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    var texts = [];
    for (var i = 0; i < content.length; i++) {
      var c = content[i];
      if (c && c.type === 'text' && c.text) texts.push(c.text);
      else if (c && c.type === 'image_url') texts.push('[图片]');
    }
    return texts.join(' ');
  }
  return String(content);
}

function _aiBuildDesktopRunningMessages(state) {
  if (!state || !state.runs) return [];
  var runningChatIds = [];
  for (var k in state.runs) {
    if (state.runs[k] && state.runs[k].running) runningChatIds.push(String(k));
  }
  if (runningChatIds.length === 0) return [];

  var chatMetaMap = {};
  if (Array.isArray(state.chatList)) {
    for (var i = 0; i < state.chatList.length; i++) {
      var chat = state.chatList[i];
      if (chat && chat.id !== undefined && chat.id !== null) {
        chatMetaMap[String(chat.id)] = chat;
      }
    }
  }
  runningChatIds.sort(function(a, b) {
    var ca = chatMetaMap[a];
    var cb = chatMetaMap[b];
    var ta = Number(ca && ca.lastTime ? ca.lastTime : 0);
    var tb = Number(cb && cb.lastTime ? cb.lastTime : 0);
    return tb - ta;
  });

  var aiMsgs = [];
  for (var j = 0; j < runningChatIds.length; j++) {
    var chatId = runningChatIds[j];
    var chatMeta = chatMetaMap[chatId] || {};
    var chatName = chatMeta.name || '对话';
    var ts = Number(chatMeta.lastTime || Math.floor(Date.now() / 1000)) * 1000;
    var now = new Date(ts);
    aiMsgs.push({
      _isAiAssis: true,
      _aiChatId: chatId,
      icon: '🤖',
      title: 'AI 正在生成',
      desc: chatName + ' 正在回复中...',
      time: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
      color: '#10a37f',
      count: 1,
      avatarUrl: 'https://img.icons8.com/color/96/chatgpt.png',
      route: 'assis'
    });
  }
  return aiMsgs;
}

function _aiSyncDesktopMessages(dbase) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return;
  var currentMessages = [];
  try {
    var saved = dbase.read('ob_desktop_messages');
    if (Array.isArray(saved)) currentMessages = saved;
  } catch (e) {}

  var nextMessages = [];
  for (var i = 0; i < currentMessages.length; i++) {
    if (currentMessages[i] && currentMessages[i]._isAiAssis !== true) {
      nextMessages.push(currentMessages[i]);
    }
  }
  nextMessages = _aiBuildDesktopRunningMessages(_aiAssis.state).concat(nextMessages);

  if (JSON.stringify(currentMessages) === JSON.stringify(nextMessages)) return;
  try { dbase.write('ob_desktop_messages', nextMessages); } catch (e2) {}
  triggerOtherFalconEvent('desktop_notification_pushed', { allMessages: nextMessages });
}

function _aiEnsureState() {
  if (!_aiAssis.state || typeof _aiAssis.state !== 'object') {
    _aiAssis.state = {
      chatList: [],
      messageStore: {},
      currentChatId: '',
      chatCounter: 0,
      totalRetention: -1,
      cotRetention: -1,
      thinkingEnabled: false,
      reasoningDisplayEnabled: true,
      presets: [],
      currentPresetName: '',
      runs: {}
    };
  }
  if (!Array.isArray(_aiAssis.state.chatList)) _aiAssis.state.chatList = [];
  if (!_aiAssis.state.messageStore || typeof _aiAssis.state.messageStore !== 'object') _aiAssis.state.messageStore = {};
  if (!_aiAssis.state.runs || typeof _aiAssis.state.runs !== 'object') _aiAssis.state.runs = {};
  if (!Array.isArray(_aiAssis.state.presets)) _aiAssis.state.presets = [];
  if (typeof _aiAssis.state.currentPresetName !== 'string') _aiAssis.state.currentPresetName = '';
  if (typeof _aiAssis.state.chatCounter !== 'number') _aiAssis.state.chatCounter = 0;
  if (typeof _aiAssis.state.totalRetention !== 'number') _aiAssis.state.totalRetention = -1;
  if (typeof _aiAssis.state.cotRetention !== 'number') _aiAssis.state.cotRetention = -1;
  if (typeof _aiAssis.state.thinkingEnabled !== 'boolean') _aiAssis.state.thinkingEnabled = false;
  if (typeof _aiAssis.state.reasoningDisplayEnabled !== 'boolean') _aiAssis.state.reasoningDisplayEnabled = true;
}

// ---------------- 消息分片存储（每会话一个 key，避免整体序列化全部历史） ----------------

function _aiMsgShardKey(sid) { return _aiAssis.storageKey + '_msg_' + sid; }
function _aiWriteMsgShard(sid, list) {
  try {
    if (_aiAssis.Dbase && typeof _aiAssis.Dbase.write === 'function') {
      _aiAssis.Dbase.write(_aiMsgShardKey(sid), Array.isArray(list) ? list : []);
    }
  } catch (e) {}
}
function _aiReadMsgShard(sid) {
  try {
    if (_aiAssis.Dbase && typeof _aiAssis.Dbase.read === 'function') {
      var v = _aiAssis.Dbase.read(_aiMsgShardKey(sid));
      if (Array.isArray(v)) return v;
    }
  } catch (e) {}
  return null;
}
function _aiRemoveMsgShard(sid) {
  try {
    if (_aiAssis.Dbase && typeof _aiAssis.Dbase.remove === 'function') _aiAssis.Dbase.remove(_aiMsgShardKey(sid));
    else if (_aiAssis.Dbase && typeof _aiAssis.Dbase.write === 'function') _aiAssis.Dbase.write(_aiMsgShardKey(sid), []);
  } catch (e) {}
}
// 关键失败路径落盘日志（设备上排障用）
function _aiNetLog(msg) {
  try {
    if (_aiAssis.Dbase && typeof _aiAssis.Dbase.appendLog === 'function') {
      _aiAssis.Dbase.appendLog('ai_assis', String(msg || ''));
    }
  } catch (e) {}
}
function _aiLoadState() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.read !== 'function') {
    _aiEnsureState();
    return;
  }
  try {
    var s = null;
    if (_aiAssis.metaOnly) {
      try { s = _aiAssis.Dbase.read(_aiAssis.storageKey + '_meta'); } catch(e) {}
    } else {
      s = _aiAssis.Dbase.read(_aiAssis.storageKey);
    }
    if (s && typeof s === 'object') {
      _aiAssis.state = s;
      if (_aiAssis.state.runs) {
        for (var k in _aiAssis.state.runs) {
          if (_aiAssis.state.runs[k]) {
            _aiAssis.state.runs[k].running = false;
          }
        }
      }
    }
  } catch (e) {}
  _aiEnsureState();
  _aiPruneChatHistory();
  if (_aiAssis.metaOnly) return;
  // 分片迁移：旧版把所有会话消息都存在主键里，拆成每会话一个分片
  var legacyIds = [];
  for (var lgId in _aiAssis.state.messageStore) {
    if (Object.prototype.hasOwnProperty.call(_aiAssis.state.messageStore, lgId)) legacyIds.push(lgId);
  }
  for (var li = 0; li < legacyIds.length; li++) _aiWriteMsgShard(legacyIds[li], _aiAssis.state.messageStore[legacyIds[li]]);

  // 只把当前会话的消息载入内存缓存，其余会话在切换时按需从分片读取
  _aiAssis.state.messageStore = {};
  if (!_aiAssis.state.currentChatId && _aiAssis.state.chatList.length > 0) {
    _aiAssis.state.currentChatId = String(_aiAssis.state.chatList[0].id || '');
  }
  if (!_aiAssis.state.currentChatId) {
    _aiCreateNewChat(true);
  } else {
    var id = String(_aiAssis.state.currentChatId);
    var curArr = _aiReadMsgShard(id);
    _aiAssis.state.messageStore[id] = Array.isArray(curArr) ? curArr : [];
  }
}

function _aiSchedulePersist() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.write !== 'function') return;
  if (_aiAssis.metaOnly) return; // Desktop shouldn't persist state
  if (_aiAssis.persistTimer) clearTimeout(_aiAssis.persistTimer);
  _aiAssis.persistTimer = setTimeout(function () {
    _aiAssis.persistTimer = null;
    try {
      // 索引只存轻量元数据；消息按会话写独立分片，每次保存不再整体序列化全部历史
      var idxState = Object.assign({}, _aiAssis.state);
      delete idxState.messageStore;
      _aiAssis.Dbase.write(_aiAssis.storageKey, idxState);
      var metaState = Object.assign({}, idxState);
      _aiAssis.Dbase.write(_aiAssis.storageKey + '_meta', metaState);
      var curSidP = String(_aiAssis.state.currentChatId || '');
      if (curSidP && Array.isArray(_aiAssis.state.messageStore[curSidP])) {
        _aiWriteMsgShard(curSidP, _aiAssis.state.messageStore[curSidP]);
      }
    } catch (e) {}
  }, 200);
}

var _aiNotifyUpdateTimer = null;
function _aiNotifyUpdate() {
  if (_aiNotifyUpdateTimer) return;
  _aiNotifyUpdateTimer = setTimeout(function() {
    _aiNotifyUpdateTimer = null;
    var falcon = _aiTryGetFalcon();
    if (falcon && typeof falcon.emit === 'function') {
      try { falcon.emit('ai_assis_update', { rev: _aiAssis.rev }); } catch (e) {}
    }
    for (var i = 0; i < _aiAssis.subscribers.length; i++) {
      try { _aiAssis.subscribers[i](_aiAssis.rev); } catch (e2) {}
    }
  }, 140);
}

function _aiTouch() {
  _aiAssis.rev++;
  _aiSchedulePersist();
  _aiNotifyUpdate();
}

function _aiFindChatIndex(chatId) {
  var sid = String(chatId || '');
  if (!sid) return -1;
  for (var i = 0; i < _aiAssis.state.chatList.length; i++) {
    if (String(_aiAssis.state.chatList[i].id) === sid) return i;
  }
  return -1;
}

function _aiTouchChat(chatId, lastMsg) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  var time = _aiNowSec();
  if (idx >= 0) {
    var c = _aiAssis.state.chatList[idx];
    if (lastMsg) c.lastMsg = String(lastMsg).slice(0, 30);
    c.lastTime = time;
    if (idx > 0) { _aiAssis.state.chatList.splice(idx, 1); _aiAssis.state.chatList.unshift(c); }
  } else {
    _aiAssis.state.chatList.unshift({ id: sid, name: '对话', lastMsg: (lastMsg || '').slice(0, 30), lastTime: time });
  }
  _aiPruneChatHistory();
}

function _aiMaybeRenameChat(chatId, text) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx < 0) return;
  var c = _aiAssis.state.chatList[idx];
  var name = c.name || '';
  if (name.indexOf('对话') === 0 || name.indexOf('新对话') === 0) {
    var t = _aiSafeStr(text).trim();
    if (t.length > 14) t = t.slice(0, 14) + '...';
    if (t.length > 0) c.name = t;
  }
}

function _aiDiscardEmptyDraft(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx >= 0) return;
  if (_aiAssis.state.messageStore && Array.isArray(_aiAssis.state.messageStore[sid]) && _aiAssis.state.messageStore[sid].length === 0) {
    delete _aiAssis.state.messageStore[sid];
  }
}

function _aiCreateNewChat(skipHistoryInsert) {
  if (typeof skipHistoryInsert === 'undefined') skipHistoryInsert = true;
  var id = String(Date.now()) + '_' + String(++_aiAssis.state.chatCounter);
  var name = '新对话 ' + _aiAssis.state.chatCounter;
  if (!skipHistoryInsert) {
    _aiAssis.state.chatList.unshift({ id: id, name: name, lastMsg: '', lastTime: _aiNowSec() });
  }
  _aiAssis.state.currentChatId = id;
  if (!_aiAssis.state.messageStore[id]) _aiAssis.state.messageStore[id] = [];
  _aiPruneChatHistory();
  _aiTouch();
  return id;
}

function _aiSwitchChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var prevSid = String(_aiAssis.state.currentChatId || '');
  if (prevSid && prevSid !== sid && Array.isArray(_aiAssis.state.messageStore[prevSid])) {
    _aiWriteMsgShard(prevSid, _aiAssis.state.messageStore[prevSid]); // 切走前先落盘旧会话
    delete _aiAssis.state.messageStore[prevSid]; // 已持久化，释放内存，只保留当前会话
  }
  _aiDiscardEmptyDraft(prevSid);
  _aiAssis.state.currentChatId = sid;
  if (!_aiAssis.state.messageStore[sid]) {
    var arrS = _aiReadMsgShard(sid);
    _aiAssis.state.messageStore[sid] = Array.isArray(arrS) ? arrS : [];
  }
  _aiTouch();
}

function _aiDeleteChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx >= 0) _aiAssis.state.chatList.splice(idx, 1);
  if (_aiAssis.state.messageStore[sid]) delete _aiAssis.state.messageStore[sid];
  _aiRemoveMsgShard(sid);
  if (_aiAssis.state.runs[sid]) delete _aiAssis.state.runs[sid];
  _aiStopChat(sid);
  if (String(_aiAssis.state.currentChatId) === sid) {
    if (_aiAssis.state.chatList.length > 0) _aiAssis.state.currentChatId = String(_aiAssis.state.chatList[0].id);
    else _aiAssis.state.currentChatId = '';
    if (_aiAssis.state.currentChatId) {
      if (!_aiAssis.state.messageStore[_aiAssis.state.currentChatId]) _aiAssis.state.messageStore[_aiAssis.state.currentChatId] = [];
    } else {
      _aiCreateNewChat(true);
    }
  }
  _aiTouch();
}

function _aiEditMessage(chatId, index, newContent) {
  var sid = String(chatId || '');
  if (!sid) return;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  if (typeof index !== 'number' || index < 0 || index >= list.length) return;
  var text = _aiSafeStr(newContent).trim();
  if (!text) return;
  list[index].content = text;
  if (list[index].role === 'user') {
    list.splice(index + 1);
    _aiMaybeRenameChat(sid, text);
  }
  var lastMsg = '';
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].content) { lastMsg = _aiGetDisplayTextFromContent(list[i].content); break; }
  }
  _aiTouchChat(sid, lastMsg);
  _aiTouch();
}

function _aiDeleteMessage(chatId, index) {
  var sid = String(chatId || '');
  if (!sid) return;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  if (typeof index !== 'number' || index < 0 || index >= list.length) return;
  list.splice(index, 1);
  var lastMsg = '';
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].content) { lastMsg = _aiGetDisplayTextFromContent(list[i].content); break; }
  }
  _aiTouchChat(sid, lastMsg);
  _aiTouch();
}

function _aiSetThinkingEnabled(enabled) {
  _aiAssis.state.thinkingEnabled = !!enabled;
  _aiTouch();
}

function _aiSetReasoningDisplayEnabled(enabled) {
  _aiAssis.state.reasoningDisplayEnabled = !!enabled;
  _aiTouch();
}

function _aiSetRetention(totalRetention, cotRetention) {
  if (typeof totalRetention === 'number') _aiAssis.state.totalRetention = totalRetention;
  if (typeof cotRetention === 'number') _aiAssis.state.cotRetention = cotRetention;
  _aiTouch();
}

function _aiSetCurrentPresetName(name) {
  _aiAssis.state.currentPresetName = _aiSafeStr(name);
  _aiTouch();
}

function _aiSavePresetFromChat(chatId, index, name) {
  var sid = String(chatId || '');
  var presetName = _aiSafeStr(name).trim();
  if (!sid || !presetName) return;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list) || list.length === 0) return;
  if (typeof index !== 'number' || index < 0) return;
  if (index >= list.length) index = list.length - 1;
  var presetMessages = [];
  for (var i = 0; i <= index; i++) {
    var original = list[i];
    if (!original) continue;
    var contentCopy = original.content;
    if (Array.isArray(contentCopy)) contentCopy = JSON.parse(JSON.stringify(contentCopy));
    presetMessages.push({ role: original.role, content: contentCopy, reasoning: _aiSafeStr(original.reasoning) });
  }
  var found = -1;
  for (var j = 0; j < _aiAssis.state.presets.length; j++) {
    if (_aiAssis.state.presets[j].name === presetName) { found = j; break; }
  }
  if (found >= 0) _aiAssis.state.presets[found].messages = presetMessages;
  else _aiAssis.state.presets.push({ name: presetName, messages: presetMessages });
  _aiTouch();
}

function _aiDeletePresetByIndex(index) {
  if (typeof index !== 'number' || index < 0 || index >= _aiAssis.state.presets.length) return;
  var p = _aiAssis.state.presets[index];
  if (p && p.name === _aiAssis.state.currentPresetName) _aiAssis.state.currentPresetName = '';
  _aiAssis.state.presets.splice(index, 1);
  _aiTouch();
}

function _aiReadLoginCookie() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.read !== 'function') return '';
  try {
    var session = _aiAssis.Dbase.read(_aiAssis.loginSessionKey);
    if (session && typeof session === 'object' && session.cookie) return String(session.cookie).trim();
  } catch (e) {}
  return '';
}

function _aiBuildAuthHeaders() {
  // 优先使用与 AI 聊天共享的 apiKey；未配置时退回登录 cookie
  if (_aiAssis.apiKey) return { "Authorization": "Bearer " + _aiAssis.apiKey };
  var cookie = _aiReadLoginCookie();
  return cookie ? { "Authorization": "Bearer " + cookie } : null;
}

function _aiBuildAssistantMessage(content, reasoning, msgId) {
  var obj = { role: 'assistant', content: content || '', reasoning: reasoning || '' };
  if (msgId) obj._id = msgId;
  return obj;
}

function _aiEnsureRun(chatId) {
  var sid = String(chatId || '');
  if (!sid) return null;
  if (!_aiAssis.state.runs[sid]) _aiAssis.state.runs[sid] = { running: false, hasContent: false, startedAt: 0, endedAt: 0, taskId: '' };
  return _aiAssis.state.runs[sid];
}

function _aiIsChatRunning(chatId) {
  var sid = String(chatId || '');
  if (!sid) return false;
  var run = _aiAssis.state.runs && _aiAssis.state.runs[sid];
  return !!(run && run.running);
}

function _aiBuildApiMessagesForChat(chatId) {
  var sid = String(chatId || '');
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = [];
  var api = [];
  for (var i = 0; i < list.length; i++) {
    api.push({ role: list[i].role, content: list[i].content });
  }
  var filtered = api;
  var totalRetention = _aiAssis.state.totalRetention;
  if (totalRetention > 0 && api.length > totalRetention) filtered = api.slice(-totalRetention);
  if (_aiAssis.state.currentPresetName) {
    var p = null;
    for (var j = 0; j < _aiAssis.state.presets.length; j++) {
      if (_aiAssis.state.presets[j].name === _aiAssis.state.currentPresetName) { p = _aiAssis.state.presets[j]; break; }
    }
    if (p && Array.isArray(p.messages)) filtered = p.messages.concat(filtered);
  }
  var systemPrompt = {
    role: 'system',
    content: '你是一个智能学习助手。请始终使用标准的Markdown和LaTeX语法进行回复。\n\n如果你需要出选择题，请严格使用以下格式：\n[MCQ]\n题目：这里是题目内容\nA. 选项A\nB. 选项B\nC. 选项C\nD. 选项D\n[/MCQ]\n\n如果你想提供推荐回复供用户快捷点击，请在回复的最后使用以下格式：\n[SUGGEST]\n- 推荐回复1\n- 推荐回复2\n- 推荐回复3\n[/SUGGEST]\n\n当你需要获取实时信息、最新新闻或用户明确要求查询的资料时，请单独输出一行：[SEARCH]搜索关键词[/SEARCH]，然后停止输出，等待搜索结果。收到搜索结果后，基于搜索结果继续回答，不要再输出[SEARCH]标记。'
  };
  filtered.unshift(systemPrompt);
  return filtered;
}

function _aiStartChatTask(chatId, apiMessages) {
  if (!_aiAssis.Fetch) return false;
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiAssis.tasks[sid]) return false;
  var auth = _aiBuildAuthHeaders();
  if (!auth) {
    var list = _aiAssis.state.messageStore[sid];
    if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
    list.push(_aiBuildAssistantMessage('【系统提示】请先在设置中登录砂糖账号。', ''));
    _aiTouchChat(sid, '请先登录');
    _aiTouch();
    return false;
  }
  var hasVision = false;
  for (var k = 0; k < apiMessages.length; k++) {
    if (Array.isArray(apiMessages[k].content)) { hasVision = true; break; }
  }
  var model = _aiAssis.state.thinkingEnabled ? _aiAssis.plusModel : _aiAssis.flashModel;
  var body = { model: model, messages: apiMessages, stream: true };
  if (_aiAssis.state.thinkingEnabled) body.reasoning = { enabled: true };
  if (hasVision) body.max_tokens = 4096;
  var list2 = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list2)) list2 = _aiAssis.state.messageStore[sid] = [];
  var taskId = 't_' + String(Date.now()) + '_' + String(Math.floor(Math.random() * 100000));
  var msgId = 'a_' + taskId;
  list2.push(_aiBuildAssistantMessage('', '', msgId));
  var assistantIndex = list2.length - 1;
  list2[assistantIndex]._thinkingStartedAt = _aiNowSec();
  list2[assistantIndex]._thinkingEndedAt = 0;
  var run = _aiEnsureRun(sid);
  run.running = true;
  run.hasContent = false;
  run.startedAt = _aiNowSec();
  run.endedAt = 0;
  run.taskId = taskId;
  var task = {
    chatId: sid,
    taskId: taskId,
    assistantMsgId: msgId,
    assistantIndex: assistantIndex,
    status: 0,
    buffer: '',
    hasContent: false,
    startedAt: Date.now(),
    handle: null,
    timer: null,
    _searchPending: [],
    _searchRounds: 0
  };
  _aiAssis.tasks[sid] = task;
  if (_aiAssis.Fetch.fetchStream) {
    task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
      method: 'POST',
      timeout: 120,
      headers: Object.assign({ "Content-Type": "application/json" }, auth),
      body: JSON.stringify(body)
    });
    _aiSchedulePoll(task, 30);
    _aiTouch();
    _aiSyncDesktopMessages(_aiAssis.Dbase);
    _aiNotifyStart(task);
    return true;
  }
  body.stream = false;
  _aiAssis.Fetch.fetch(_aiAssis.apiBase + '/chat/completions', {
    method: 'POST',
    timeout: 120,
    headers: Object.assign({ "Content-Type": "application/json" }, auth),
    body: JSON.stringify(body)
  }).then(function (res) {
    task.status = res && res.status ? res.status : 0;
    if (res && res.ok) {
      var text = '';
      try { text = res.text ? res.text() : res.body || res._body || ''; } catch (e) { text = ''; }
      try {
        var data = JSON.parse(text);
        if (data.choices && data.choices.length > 0) {
          var message = data.choices[0].message || {};
          var content = _aiNormalizeReasoningText(message.content);
          var reasoning = _aiNormalizeReasoningText(message.reasoning_content || message.reasoning);
          _aiAppendToAssistant(task, content, reasoning);
        } else {
          _aiAppendToAssistant(task, '[返回格式异常]', '');
        }
      } catch (e2) {
        _aiNetLog('assis parse fail chat=' + task.chatId + ' status=' + task.status);
        _aiAppendToAssistant(task, '[解析失败]', '');
      }
    } else {
      _aiNetLog('assis http fail chat=' + task.chatId + ' status=' + String(task.status || (res ? res.status : 0)));
      _aiAppendToAssistant(task, '[HTTP ' + String(task.status || (res ? res.status : 0)) + ']', '');
    }
    _aiHandleStreamDone(task);
  }).catch(function (err) {
    _aiAppendToAssistant(task, '[网络错误: ' + _aiSafeStr(err && err.message ? err.message : err) + ']', '');
    _aiFinishTask(task, true, _aiSafeStr(err && err.message ? err.message : err));
  });
  _aiTouch();
  _aiSyncDesktopMessages(_aiAssis.Dbase);
  _aiNotifyStart(task);
  return true;
}

function _aiLocateAssistantMessage(task) {
  var list = _aiAssis.state.messageStore[task.chatId];
  if (!Array.isArray(list)) return null;
  var idx = task.assistantIndex;
  if (typeof idx === 'number' && idx >= 0 && idx < list.length) {
    var m = list[idx];
    if (m && m._id === task.assistantMsgId) return { list: list, index: idx, msg: m };
  }
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i]._id === task.assistantMsgId) {
      task.assistantIndex = i;
      return { list: list, index: i, msg: list[i] };
    }
  }
  return null;
}

function _aiAppendToAssistant(task, contentDelta, reasoningDelta) {
  var loc = _aiLocateAssistantMessage(task);
  if (!loc) return;
  if (reasoningDelta) {
    if (!loc.msg.reasoning) loc.msg.reasoning = '';
    loc.msg.reasoning += reasoningDelta;
    task.hasContent = true;
  }
  if (contentDelta) {
    if (!loc.msg.content) loc.msg.content = '';
    loc.msg.content += contentDelta;
    task.hasContent = true;
    _aiPurgeSearchMarkers(task);
  }
  var run = _aiEnsureRun(task.chatId);
  if (run) run.hasContent = !!task.hasContent;
  _aiTouch();
}

function _aiConsumeChunk(task, chunk) {
  if (!chunk) return;
  task.buffer += chunk;
  var lines = task.buffer.split(/\r?\n/);
  task.buffer = lines.pop();
  for (var i = 0; i < lines.length; i++) {
    var line = String(lines[i] || '').trim();
    if (!line) continue;
    if (line.indexOf('data:') === 0) {
      var payload = line.slice(5).trim();
      if (payload === '[DONE]') { _aiHandleStreamDone(task); return; }
      try {
        var data = JSON.parse(payload);
        var parts = _aiExtractDelta(data);
        if (parts.reasoning) _aiAppendToAssistant(task, '', parts.reasoning);
        if (parts.content) _aiAppendToAssistant(task, parts.content, '');
      } catch (e) {}
    }
  }
}

// native fetchStream 无总传输超时(CURLOPT_TIMEOUT 未设置)，仅 CONNECTTIMEOUT 120s + LOW_SPEED 300s。
// 服务器连接成功后若静默挂起，30ms 空轮询最长空转 300s。这里加首字节兜底，早于 native 超时结束。
var _aiStreamFirstByteTimeoutMs = 240000;

function _aiPollTask(task) {
  if (!task || !task.handle) return;
  if (!task.hasContent && Date.now() - task.startedAt > _aiStreamFirstByteTimeoutMs) {
    _aiAppendToAssistant(task, '[响应超时]', '');
    _aiFinishTask(task, true, '响应超时');
    return;
  }
  var gotData = false;
  try {
    var events = task.handle.poll();
    if (events && events.length > 0) {
      gotData = true;
      for (var i = 0; i < events.length; i++) {
        var evt = events[i];
        if (evt.type === 'header') {
          task.status = evt.status || 0;
        } else if (evt.type === 'data') {
          _aiConsumeChunk(task, evt.data || '');
        } else if (evt.type === 'error') {
          _aiAppendToAssistant(task, '[错误: ' + _aiSafeStr(evt.data || 'error') + ']', '');
          _aiFinishTask(task, true, _aiSafeStr(evt.data || 'error'));
          return;
        } else if (evt.type === 'done') {
          _aiHandleStreamDone(task);
          return;
        }
      }
    } else if (task.handle.isFinished && task.handle.isFinished()) {
      _aiHandleStreamDone(task);
      return;
    }
  } catch (e2) {
    _aiAppendToAssistant(task, '[错误: ' + _aiSafeStr(e2 && e2.message ? e2.message : e2) + ']', '');
    _aiFinishTask(task, true, _aiSafeStr(e2 && e2.message ? e2.message : e2));
    return;
  }
  if (task._finishing) return;
  _aiSchedulePoll(task, gotData ? 30 : 200);
}

function _aiSchedulePoll(task, delay) {
  if (!task || task._finishing || !task.handle) return;
  task.timer = setTimeout(function () { _aiPollTask(task); }, delay);
}

function _aiNotifyStart(task) {
  var falcon = _aiTryGetFalcon();
  if (!falcon || typeof falcon.emit !== 'function' || !task) return;
  var idx = _aiFindChatIndex(task.chatId);
  var name = idx >= 0 ? (_aiAssis.state.chatList[idx].name || '对话') : '对话';
  try {
    falcon.emit('show_global_notification_modal', {
      title: 'AI 开始生成',
      desc: name + ' 正在回复中...',
      avatarUrl: 'https://img.icons8.com/color/96/chatgpt.png',
      count: 1,
      route: 'assis',
      _aiChatId: task.chatId,
      replaceExisting: true
    });
  } catch (e) {}
}

function _aiNotifyDone(task, isError, errMsg) {
  var falcon = _aiTryGetFalcon();
  if (!falcon || typeof falcon.emit !== 'function') return;
  var idx = _aiFindChatIndex(task.chatId);
  var name = idx >= 0 ? (_aiAssis.state.chatList[idx].name || '对话') : '对话';
  var loc = _aiLocateAssistantMessage(task);
  var text = '';
  if (loc && loc.msg) text = _aiGetDisplayTextFromContent(loc.msg.content || loc.msg.reasoning || '');
  if (text.length > 40) text = text.slice(0, 40) + '...';
  var title = isError ? 'AI 生成失败' : 'AI 生成完成';
  var desc = name + (text ? (' · ' + text) : '');
  try {
    falcon.emit('show_global_notification_modal', {
      title: title,
      desc: desc,
      avatarUrl: 'https://img.icons8.com/color/96/chatgpt.png',
      count: 1,
      route: 'assis',
      _aiChatId: task.chatId,
      replaceExisting: true
    });
  } catch (e) {}
  if (falcon.toast) {
    try { falcon.toast(isError ? ('生成失败: ' + (errMsg || '')) : '已生成完成'); } catch (e2) {}
  }
}

function _aiFinishTask(task, isError, errMsg) {
  if (!task) return;
  task._finishing = true;
  var sid = task.chatId;
  if (_aiAssis.tasks[sid] !== task) return;
  if (task.timer) { clearTimeout(task.timer); task.timer = null; }
  if (task.handle) { try { task.handle.destroy(); } catch (e) {} task.handle = null; }
  var run = _aiEnsureRun(sid);
  if (run) {
    run.running = false;
    run.endedAt = _aiNowSec();
  }
  var loc = _aiLocateAssistantMessage(task);
  if (loc && loc.msg) {
    if (loc.msg._thinkingStartedAt === undefined || loc.msg._thinkingStartedAt === null) loc.msg._thinkingStartedAt = run && run.startedAt ? run.startedAt : _aiNowSec();
    loc.msg._thinkingEndedAt = _aiNowSec();
    if (task.status >= 400 && !loc.msg.content && !loc.msg.reasoning) loc.msg.content = '[HTTP ' + String(task.status) + ']';
    if (loc.msg.content || loc.msg.reasoning) _aiTouchChat(sid, _aiGetDisplayTextFromContent(loc.msg.content || loc.msg.reasoning));
  }
  delete _aiAssis.tasks[sid];
  _aiTouch();
  _aiSyncDesktopMessages(_aiAssis.Dbase);
  _aiNotifyDone(task, !!isError, errMsg || '');
}

// ============================================================
// [SEARCH] 格式化输出搜索（上游不支持工具调用，改用标记协议）
// 模型按 system prompt 约定输出 [SEARCH]关键词[/SEARCH]，
// 前端流式剔除标记、执行 /search/web、把结果回灌给模型续答。
// ============================================================
var _aiSearchApiUrl = 'https://api.loliyc.com/search/web';
var _aiSearchMaxRounds = 2;
var _aiSearchMaxQueryLen = 60;

function _aiPurgeSearchMarkers(task) {
  if (!task) return;
  var loc = _aiLocateAssistantMessage(task);
  if (!loc || !loc.msg || !loc.msg.content) return;
  if (loc.msg.content.indexOf('[SEARCH]') === -1) return;
  var pending = task._searchPending || (task._searchPending = []);
  var content = loc.msg.content;
  var re = /\[SEARCH\]([\s\S]*?)\[\/SEARCH\]/g;
  var cleaned = '';
  var last = 0;
  var m;
  while ((m = re.exec(content)) !== null) {
    var q = String(m[1] || '').replace(/\s+/g, ' ').trim();
    if (q) pending.push(q.slice(0, _aiSearchMaxQueryLen));
    cleaned += content.slice(last, m.index);
    last = m.index + m[0].length;
  }
  cleaned += content.slice(last);
  if (cleaned !== content) {
    loc.msg.content = cleaned;
    _aiTouch();
  }
}

function _aiHandleStreamDone(task) {
  if (!task) return;
  if (_aiAssis.tasks[task.chatId] !== task) return;
  _aiPurgeSearchMarkers(task);
  var pending = task._searchPending || [];
  var rounds = task._searchRounds || 0;
  if (pending.length > 0 && rounds < _aiSearchMaxRounds) {
    var query = pending.shift();
    task._searchRounds = rounds + 1;
    _aiExecSearch(task, query);
    return;
  }
  _aiFinishTask(task, false, '');
}

function _aiExecSearch(task, query) {
  if (!task || !_aiAssis.Fetch) {
    _aiFinishTask(task, true, '搜索失败');
    return;
  }
  var placeholder = '\n[正在搜索: ' + query + '...]';
  _aiAppendToAssistant(task, placeholder, '');
  var auth = _aiBuildAuthHeaders();
  _aiAssis.Fetch.fetch(_aiSearchApiUrl, {
    method: 'POST',
    timeout: 8,
    headers: Object.assign({ "Content-Type": "application/json" }, auth || {}),
    body: JSON.stringify({ query: query, count: 5 })
  }).then(function (res) {
    var resultsText = '';
    if (res && res.ok) {
      var text = '';
      try { text = res.text ? res.text() : res.body || res._body || ''; } catch (e) {}
      try {
        var data = JSON.parse(text);
        if (data && data.code === 1 && data.data && Array.isArray(data.data.results)) {
          resultsText = _aiFormatSearchResults(data.data.results);
        }
      } catch (e2) {}
    }
    _aiApplySearchOutcome(task, query, placeholder, resultsText);
  }).catch(function () {
    _aiApplySearchOutcome(task, query, placeholder, '');
  });
}

function _aiFormatSearchResults(results) {
  var parts = [];
  var n = Math.min(results.length, 5);
  for (var i = 0; i < n; i++) {
    var item = results[i] || {};
    var title = _aiSafeStr(item.title).trim() || '无标题';
    var url = _aiSafeStr(item.url).trim();
    var snip = _aiSafeStr(item.snippet || item.summary || '').trim();
    if (snip.length > 200) snip = snip.slice(0, 200) + '…';
    var line = (i + 1) + '. ' + title;
    if (url) line += '\n   ' + url;
    if (snip) line += '\n   ' + snip;
    parts.push(line);
  }
  return parts.join('\n');
}

function _aiApplySearchOutcome(task, query, placeholder, resultsText) {
  if (!task) return;
  if (_aiAssis.tasks[task.chatId] !== task) return;
  var loc = _aiLocateAssistantMessage(task);
  if (loc && loc.msg && loc.msg.content && placeholder) {
    var c = loc.msg.content;
    if (c.indexOf(placeholder) !== -1) {
      c = c.replace(placeholder, '\n【搜索结果】' + (resultsText ? '\n' + resultsText : '\n（没有找到相关结果）'));
      loc.msg.content = c;
      _aiTouch();
    }
  }
  var resume = _aiBuildSearchResumeMessages(task, query, resultsText);
  if (!resume) { _aiFinishTask(task, false, ''); return; }
  _aiStartResumeStream(task, resume);
}

function _aiBuildSearchResumeMessages(task, query, resultsText) {
  if (!task) return null;
  var base = _aiBuildApiMessagesForChat(task.chatId);
  if (!Array.isArray(base) || base.length === 0) return null;
  var api = [];
  for (var i = 0; i < base.length; i++) api.push(base[i]);
  var guide = '这是针对搜索词「' + query + '」的实时搜索结果：\n'
    + (resultsText || '（没有找到相关结果）')
    + '\n\n请基于以上搜索结果直接回答用户的问题，并在回答中适当引用搜索结果。不要再输出[SEARCH]标记。';
  api.push({ role: 'system', content: guide });
  return api;
}

function _aiStartResumeStream(task, apiMessages) {
  if (!task || !_aiAssis.Fetch) { _aiFinishTask(task, true, '续答失败'); return; }
  var auth = _aiBuildAuthHeaders();
  var hasVision = false;
  for (var k = 0; k < apiMessages.length; k++) {
    if (Array.isArray(apiMessages[k].content)) { hasVision = true; break; }
  }
  var model = _aiAssis.state.thinkingEnabled ? _aiAssis.plusModel : _aiAssis.flashModel;
  var body = { model: model, messages: apiMessages, stream: true };
  if (_aiAssis.state.thinkingEnabled) body.reasoning = { enabled: true };
  if (hasVision) body.max_tokens = 4096;
  task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
    method: 'POST',
    timeout: 120,
    headers: Object.assign({ "Content-Type": "application/json" }, auth || {}),
    body: JSON.stringify(body)
  });
  if (!task.timer) {
    _aiSchedulePoll(task, 30);
  }
  task.startedAt = Date.now();
  task.status = 0;
  task.buffer = '';
  _aiTouch();
  _aiSyncDesktopMessages(_aiAssis.Dbase);
}

function _aiStopChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var task = _aiAssis.tasks[sid];
  if (!task) {
    var run = _aiEnsureRun(sid);
    if (run) { run.running = false; run.endedAt = _aiNowSec(); run.taskId = ''; }
    _aiTouch();
    _aiSyncDesktopMessages(_aiAssis.Dbase);
    return;
  }
  task._finishing = true;
  if (task.timer) { clearTimeout(task.timer); task.timer = null; }
  if (task.handle) { try { task.handle.abort(); } catch (e) {} try { task.handle.destroy(); } catch (e2) {} task.handle = null; }
  delete _aiAssis.tasks[sid];
  var run2 = _aiEnsureRun(sid);
  if (run2) { run2.running = false; run2.endedAt = _aiNowSec(); run2.taskId = ''; }
  _aiTouch();
  _aiSyncDesktopMessages(_aiAssis.Dbase);
}

function _aiSend(chatId, text, images) {
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiIsChatRunning(sid)) return false;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  var content = _aiBuildUserContent(text, images);
  list.push({ role: 'user', content: content });
  var displayText = _aiSafeStr(text).trim() || (Array.isArray(images) && images.length > 0 ? '[图片]' : '');
  _aiTouchChat(sid, displayText);
  _aiMaybeRenameChat(sid, displayText);
  var apiMessages = _aiBuildApiMessagesForChat(sid);
  _aiTouch();
  return _aiStartChatTask(sid, apiMessages);
}

function _aiRegenerate(chatId) {
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiIsChatRunning(sid)) return false;
  var list = _aiAssis.state.messageStore[sid];
  if (!Array.isArray(list)) list = _aiAssis.state.messageStore[sid] = [];
  var lastUser = -1;
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].role === 'user') { lastUser = i; break; }
  }
  if (lastUser < 0) return false;
  _aiAssis.state.messageStore[sid] = list.slice(0, lastUser + 1);
  var apiMessages = _aiBuildApiMessagesForChat(sid);
  _aiTouch();
  return _aiStartChatTask(sid, apiMessages);
}

function _aiSnapshot() {
  _aiEnsureState();
  return _aiAssis.state;
}

export function aiAssisInit(ctx, M, metaOnly) {
  var nextMetaOnly = !!metaOnly;
  if (M) {
    var actualM = M.default ? M.default : M;
    _aiAssis.Fetch = actualM.Fetch || M.Fetch || _aiAssis.Fetch;
    _aiAssis.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || _aiAssis.Dbase;
    _aiAssis.Shell = actualM.Shell || M.Shell || _aiAssis.Shell;
  }
  if (ctx) {
    _aiAssis.Fetch = ctx.Fetch || (ctx.bridge && ctx.bridge.Fetch) || _aiAssis.Fetch;
    _aiAssis.Dbase = ctx.Dbase || ctx.$Dbase || _aiAssis.Dbase;
    _aiAssis.Shell = ctx.shell || ctx.Shell || _aiAssis.Shell;
    // 与 AI 聊天（apps_chats）共享 base url 与 key：优先使用 ctx.apiBase（页面已从 ai_chat_history 同步），
    // 无配置时退回 fixedApiBase。
    if (ctx.apiBase) _aiAssis.apiBase = ctx.apiBase;
    else if (ctx.fixedApiBase) _aiAssis.apiBase = ctx.fixedApiBase;
    if (typeof ctx.apiKey === 'string') _aiAssis.apiKey = ctx.apiKey;
    if (ctx.flashModel) _aiAssis.flashModel = ctx.flashModel;
    if (ctx.plusModel) _aiAssis.plusModel = ctx.plusModel;
    if (ctx.storageKey) _aiAssis.storageKey = ctx.storageKey;
    if (ctx.loginSessionKey) _aiAssis.loginSessionKey = ctx.loginSessionKey;
  }
  if (!_aiAssis.inited) {
    _aiAssis.inited = true;
    _aiAssis.metaOnly = nextMetaOnly;
    _aiLoadState();
    if (!_aiAssis.metaOnly) _aiTouch();
  } else {
    if (_aiAssis.metaOnly && !nextMetaOnly) {
      _aiAssis.metaOnly = false;
      _aiLoadState();
      _aiTouch();
    } else {
      _aiEnsureState();
    }
  }
}

export function aiAssisGetState() { return _aiSnapshot(); }
export function aiAssisGetRev() { return _aiAssis.rev; }
export function aiAssisIsChatRunning(chatId) { return _aiIsChatRunning(chatId); }
export function aiAssisHasRunningTasks() {
  try {
    for (var k in _aiAssis.tasks) {
      if (_aiAssis.tasks[k]) return true;
    }
  } catch (e) {}
  return false;
}
export function aiAssisGetChatRun(chatId) {
  var sid = String(chatId || '');
  var run = _aiAssis.state && _aiAssis.state.runs ? _aiAssis.state.runs[sid] : null;
  return run ? JSON.parse(JSON.stringify(run)) : null;
}
export function aiAssisSubscribe(handler) {
  if (typeof handler !== 'function') return;
  _aiAssis.subscribers.push(handler);
}
export function aiAssisUnsubscribe(handler) {
  if (typeof handler !== 'function') return;
  var next = [];
  for (var i = 0; i < _aiAssis.subscribers.length; i++) {
    if (_aiAssis.subscribers[i] !== handler) next.push(_aiAssis.subscribers[i]);
  }
  _aiAssis.subscribers = next;
}
export function aiAssisCreateChat(skipHistoryInsert) { return _aiCreateNewChat(skipHistoryInsert); }
export function aiAssisSwitchChat(chatId) { _aiSwitchChat(chatId); }
export function aiAssisDeleteChat(chatId) { _aiDeleteChat(chatId); }
export function aiAssisEditMessage(chatId, index, newContent) { _aiEditMessage(chatId, index, newContent); }
export function aiAssisDeleteMessage(chatId, index) { _aiDeleteMessage(chatId, index); }
export function aiAssisSetChatMessages(chatId, messages) {
  var sid = String(chatId || '');
  if (!sid) return;
  if (!Array.isArray(messages)) messages = [];
  _aiAssis.state.messageStore[sid] = JSON.parse(JSON.stringify(messages));
  var lastMsg = '';
  for (var i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].content) { lastMsg = _aiGetDisplayTextFromContent(messages[i].content); break; }
  }
  _aiTouchChat(sid, lastMsg);
  _aiTouch();
}
export function aiAssisCreateChatWithMessages(messages, name, switchTo) {
  _aiEnsureState();
  if (!Array.isArray(messages)) messages = [];
  var id = String(Date.now()) + '_' + String(++_aiAssis.state.chatCounter);
  var chatName = _aiSafeStr(name || '').trim() || ('新对话 ' + _aiAssis.state.chatCounter);
  var lastPreview = '';
  for (var i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && (messages[i].content || messages[i].reasoning)) {
      lastPreview = _aiGetDisplayTextFromContent(messages[i].content || messages[i].reasoning);
      break;
    }
  }
  if (lastPreview.length > 30) lastPreview = lastPreview.slice(0, 30);
  _aiAssis.state.messageStore[id] = JSON.parse(JSON.stringify(messages));
  _aiAssis.state.chatList.unshift({ id: id, name: chatName, lastMsg: lastPreview, lastTime: _aiNowSec() });
  if (switchTo !== false) _aiAssis.state.currentChatId = id;
  _aiPruneChatHistory();
  _aiTouch();
  return id;
}
export function aiAssisSetThinkingEnabled(enabled) { _aiSetThinkingEnabled(enabled); }
export function aiAssisSetReasoningDisplayEnabled(enabled) { _aiSetReasoningDisplayEnabled(enabled); }
export function aiAssisSetRetention(totalRetention, cotRetention) { _aiSetRetention(totalRetention, cotRetention); }
export function aiAssisSetCurrentPresetName(name) { _aiSetCurrentPresetName(name); }
export function aiAssisSavePresetFromChat(chatId, index, name) { _aiSavePresetFromChat(chatId, index, name); }
export function aiAssisDeletePresetByIndex(index) { _aiDeletePresetByIndex(index); }
export function aiAssisSend(chatId, text, images) { return _aiSend(chatId, text, images); }
export function aiAssisRegenerate(chatId) { return _aiRegenerate(chatId); }
export function aiAssisStopChat(chatId) { _aiStopChat(chatId); }

export const aiAssisMixin = {
  data: function () {
    return {
      aiAssisRev: 0,
      aiAssisUpdateHandler: null,
      aiAssisPullTimer: null
    };
  },
  beforeDestroy: function () {
    if (this.aiAssisUpdateHandler) {
      try { aiAssisUnsubscribe(this.aiAssisUpdateHandler); } catch (e) {}
      this.aiAssisUpdateHandler = null;
    }
    if (this.aiAssisPullTimer) {
      clearTimeout(this.aiAssisPullTimer);
      this.aiAssisPullTimer = null;
    }
  },
  methods: {
    initAiAssis: function (M) {
      aiAssisInit(this, M);
      var self = this;
      if (!this.aiAssisUpdateHandler) {
        this.aiAssisUpdateHandler = function () {
          try { self.scheduleAiAssisPull(); } catch (e) {}
        };
        try { aiAssisSubscribe(this.aiAssisUpdateHandler); } catch (e2) {}
      }
      this.pullAiAssisState();
    },
    scheduleAiAssisPull: function (immediate) {
      var self = this;
      if (immediate) {
        if (this.aiAssisPullTimer) {
          clearTimeout(this.aiAssisPullTimer);
          this.aiAssisPullTimer = null;
        }
        this.pullAiAssisState();
        return;
      }
      if (this.aiAssisPullTimer) return;
      this.aiAssisPullTimer = setTimeout(function () {
        self.aiAssisPullTimer = null;
        try { self.pullAiAssisState(); } catch (e) {}
      }, 90);
    },
    pullAiAssisState: function () {
      var s = aiAssisGetState();
      if (!s || typeof s !== 'object') return;
      this.aiAssisRev = aiAssisGetRev();
      this.chatList = Array.isArray(s.chatList) ? s.chatList : [];
      this.messageStore = s.messageStore && typeof s.messageStore === 'object' ? s.messageStore : {};
      this.currentChatId = String(s.currentChatId || '');
      this.chatCounter = typeof s.chatCounter === 'number' ? s.chatCounter : 0;
      this.totalRetention = typeof s.totalRetention === 'number' ? s.totalRetention : -1;
      this.cotRetention = typeof s.cotRetention === 'number' ? s.cotRetention : -1;
      this.thinkingEnabled = !!s.thinkingEnabled;
      if (this.reasoningDisplayEnabled !== undefined) this.reasoningDisplayEnabled = s.reasoningDisplayEnabled !== false;
      this.presets = Array.isArray(s.presets) ? s.presets : [];
      this.currentPresetName = typeof s.currentPresetName === 'string' ? s.currentPresetName : '';
      if (this.currentChatId && this.messageStore[this.currentChatId]) this.messages = this.messageStore[this.currentChatId];
      else this.messages = [];
      var run = aiAssisGetChatRun(this.currentChatId);
      this.isLoading = !!(run && run.running);
      this.streamAssistantIndex = null;
      this.streamBuffer = '';
      this.streamStatus = 0;
    },
    aiCreateNewChat: function (skipHistoryInsert) {
      aiAssisCreateChat(skipHistoryInsert);
      this.pullAiAssisState();
    },
    aiSwitchChat: function (chatId) {
      aiAssisSwitchChat(chatId);
      this.pullAiAssisState();
    },
    aiDeleteChat: function (chatId) {
      aiAssisDeleteChat(chatId);
      this.pullAiAssisState();
    },
    aiSendMessage: function (chatId, text, images) {
      return aiAssisSend(chatId, text, images);
    },
    aiRegenerate: function (chatId) {
      return aiAssisRegenerate(chatId);
    },
    aiStopChat: function (chatId) {
      aiAssisStopChat(chatId);
    }
  }
};
