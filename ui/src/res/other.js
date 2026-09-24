import * as xiaoya from './xiaoya';
import { resolveXiaoyaDeviceIdentity } from './device-identity';
import {
  clearXiaoyaCustomConfig,
  loadXiaoyaCustomConfig,
  saveXiaoyaCustomConfig
} from './xiaoya-crypto';
import { nowVersion } from './version';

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

        if (changed) self.updateBiliDownloadMessage();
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
  // 上游必须是 ai.loliyo.cc（笔上 Ai 的 fixedApiBase，登录 cookie 也只对这个域有效）。
  // 2026-09-11 事故：默认值曾是 stc.loliyc.com，课程表 one-shot 没开过笔上 Ai 时
  // 带 loliyo cookie 打砂糖云 → 全部 402"invalid api key"（那网关把一切拒绝并成 402）。
  apiBase: 'https://ai.loliyo.cc/v1',
  flashModel: 'qwen3.8-flash',
  plusModel: 'qwen3.8-max',
  state: null,
  rev: 0,
  persistTimer: null,
  metaPersistTimer: null,
  metaOnly: false,
  subscribers: [],
  tasks: {}
};
var AI_ASSIS_MAX_CHAT_HISTORY = 10;
var AI_ASSIS_MODELS = ['qwen3.6-plus', 'qwen3.7-plus', 'xiaoya'];
var AI_ASSIS_APP_ID = '8001687764241341';

function _aiNowSec() { return Math.floor(Date.now() / 1000); }
function _aiSafeStr(v) { return v === undefined || v === null ? '' : String(v); }

function _aiIsSupportedModel(model) {
  return AI_ASSIS_MODELS.indexOf(String(model || '')) >= 0;
}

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

function _aiGetXiaoyaIdentity() {
  if (_aiAssis.xiaoyaIdentity) return _aiAssis.xiaoyaIdentity;
  try {
    _aiAssis.xiaoyaIdentity = resolveXiaoyaDeviceIdentity({
      Dbase: _aiAssis.Dbase,
      Shell: _aiAssis.Shell
    });
  } catch (e) {
    _aiAssis.xiaoyaIdentity = null;
  }
  return _aiAssis.xiaoyaIdentity;
}

function _aiXiaoyaDeviceSecret(identity) {
  if (!identity) return '';
  return 'xiaoya-config-v1|' + _aiSafeStr(identity.deviceId) + '|' + _aiSafeStr(identity.installId);
}

function _aiCopyXiaoyaDeviceSession(session) {
  var copy = {};
  if (!session || typeof session !== 'object') return copy;
  for (var key in session) {
    if (Object.prototype.hasOwnProperty.call(session, key)) copy[key] = session[key];
  }
  return copy;
}

function _aiReadXiaoyaDeviceSession(identity) {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.read !== 'function') return null;
  try {
    var saved = _aiAssis.Dbase.read(xiaoya.XIAOYA_DEVICE_SESSION_STORAGE_KEY);
    if (!saved || typeof saved !== 'object' || (!saved.deviceToken && !saved.recoveryRequired)) return null;
    if (identity && saved.deviceId && String(saved.deviceId) !== String(identity.deviceId)) {
      var pending = _aiCopyXiaoyaDeviceSession(saved);
      pending.needsRegistration = true;
      delete pending.recoveryRequired;
      delete pending.recoveryMessage;
      return pending;
    }
    return saved;
  } catch (e) {
    return null;
  }
}

function _aiWriteXiaoyaDeviceSession(session) {
  _aiAssis.xiaoyaDeviceSession = session || null;
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.write !== 'function') return;
  try { _aiAssis.Dbase.write(xiaoya.XIAOYA_DEVICE_SESSION_STORAGE_KEY, session || null); } catch (e) {}
}

function _aiRefreshXiaoyaPublicState() {
  if (!_aiAssis.state) return;
  var identity = _aiAssis.xiaoyaIdentity;
  var config = _aiAssis.xiaoyaCustomConfig;
  var session = _aiAssis.xiaoyaDeviceSession;
  _aiAssis.state.xiaoyaCustomConfigured = !!config;
  _aiAssis.state.xiaoyaCustomBaseUrl = config ? _aiSafeStr(config.baseUrl) : '';
  _aiAssis.state.xiaoyaCustomModel = config ? _aiSafeStr(config.model) : xiaoya.XIAOYA_DEFAULT_MODEL;
  _aiAssis.state.xiaoyaCustomApiKeyMasked = config ? xiaoya.maskXiaoyaApiKey(config.apiKey) : '';
  _aiAssis.state.xiaoyaDeviceId = identity ? _aiSafeStr(identity.deviceId) : '';
  _aiAssis.state.xiaoyaIdentitySource = identity ? _aiSafeStr(identity.source) : '';
  _aiAssis.state.xiaoyaManagedRegistered = !!(session && session.deviceToken && !session.needsRegistration);
  _aiAssis.state.xiaoyaManagedRecoveryRequired = !!(session && session.recoveryRequired);
  _aiAssis.state.xiaoyaManagedRecoveryMessage = session && session.recoveryMessage ? _aiSafeStr(session.recoveryMessage) : '';
}

function _aiMarkXiaoyaSessionForRegistration(session) {
  if (!session || !session.deviceToken) return null;
  var pending = _aiCopyXiaoyaDeviceSession(session);
  pending.needsRegistration = true;
  delete pending.recoveryRequired;
  delete pending.recoveryMessage;
  _aiWriteXiaoyaDeviceSession(pending);
  _aiRefreshXiaoyaPublicState();
  _aiTouch();
  return pending;
}

function _aiMarkXiaoyaManagedRecoveryRequired(session) {
  var pending = _aiCopyXiaoyaDeviceSession(session);
  var identity = _aiAssis.xiaoyaIdentity;
  if (!pending.deviceId && identity) pending.deviceId = _aiSafeStr(identity.deviceId);
  pending.needsRegistration = true;
  pending.recoveryRequired = true;
  pending.recoveryMessage = '设备凭证无法自动恢复，请联系服务端管理员重置此设备后重试。';
  _aiWriteXiaoyaDeviceSession(pending);
  _aiRefreshXiaoyaPublicState();
  _aiTouch();
  return pending;
}

function _aiLoadXiaoyaRuntime() {
  if (_aiAssis.metaOnly || _aiAssis.xiaoyaCustomLoaded) {
    _aiRefreshXiaoyaPublicState();
    return;
  }
  _aiAssis.xiaoyaCustomLoaded = true;
  var identity = _aiGetXiaoyaIdentity();
  _aiAssis.xiaoyaDeviceSession = _aiReadXiaoyaDeviceSession(identity);
  if (_aiAssis.xiaoyaDeviceSession && _aiAssis.xiaoyaDeviceSession.needsRegistration) {
    _aiWriteXiaoyaDeviceSession(_aiAssis.xiaoyaDeviceSession);
  }
  _aiAssis.xiaoyaCustomConfig = null;
  _aiAssis.state.xiaoyaConfigError = '';
  if (_aiAssis.Dbase && identity) {
    try {
      var storedConfig = loadXiaoyaCustomConfig(_aiAssis.Dbase, _aiXiaoyaDeviceSecret(identity));
      if (storedConfig) _aiAssis.xiaoyaCustomConfig = xiaoya.validateXiaoyaCustomConfig(storedConfig);
    } catch (e) {
      _aiAssis.state.xiaoyaConfigError = _aiSafeStr(e && e.message ? e.message : e);
    }
  }
  if (_aiAssis.state.xiaoyaServiceMode === xiaoya.XIAOYA_MODE_CUSTOM && !_aiAssis.xiaoyaCustomConfig) {
    _aiAssis.state.xiaoyaServiceMode = xiaoya.XIAOYA_MODE_MANAGED;
  }
  _aiRefreshXiaoyaPublicState();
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
      thinkingLevel: 'off',
      reasoningDisplayEnabled: true,
      presets: [],
      currentPresetName: '',
      mcdEnabled: false,
      mcdToken: '',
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
  if (_aiAssis.state.selectedModel === 'mimo-v2.5-pro' || _aiAssis.state.selectedModel === xiaoya.XIAOYA_DEFAULT_MODEL) {
    _aiAssis.state.selectedModel = _aiAssis.xiaoyaModel;
  }
  if (!_aiIsSupportedModel(_aiAssis.state.selectedModel)) {
    _aiAssis.state.selectedModel = _aiAssis.state.thinkingEnabled ? _aiAssis.plusModel : _aiAssis.flashModel;
  }
  if (_aiAssis.state.xiaoyaServiceMode !== xiaoya.XIAOYA_MODE_CUSTOM) {
    _aiAssis.state.xiaoyaServiceMode = xiaoya.XIAOYA_MODE_MANAGED;
  }
  delete _aiAssis.state.xiaoaiTokenAvailable;
  _aiAssis.state.thinkingEnabled = _aiAssis.state.selectedModel === _aiAssis.plusModel;
  if (typeof _aiAssis.state.reasoningDisplayEnabled !== 'boolean') _aiAssis.state.reasoningDisplayEnabled = true;
  if (typeof _aiAssis.state.mcdEnabled !== 'boolean') _aiAssis.state.mcdEnabled = false;
  if (typeof _aiAssis.state.mcdToken !== 'string') _aiAssis.state.mcdToken = '';
  // 思考强度：off / low / medium / high（旧版只有布尔开关，迁移为 medium）
  if (typeof _aiAssis.state.thinkingLevel !== 'string'
      || ['off', 'low', 'medium', 'high'].indexOf(_aiAssis.state.thinkingLevel) < 0) {
    _aiAssis.state.thinkingLevel = _aiAssis.state.thinkingEnabled ? 'medium' : 'off';
  }
  _aiAssis.state.thinkingEnabled = _aiAssis.state.thinkingLevel !== 'off';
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
  _aiLoadXiaoyaRuntime();
  _aiPruneChatHistory();
  if (_aiAssis.metaOnly) return;
  if (!_aiAssis.state.currentChatId && _aiAssis.state.chatList.length > 0) {
    _aiAssis.state.currentChatId = String(_aiAssis.state.chatList[0].id || '');
  }
  if (!_aiAssis.state.currentChatId) {
    _aiCreateNewChat(true);
  } else {
    var id = String(_aiAssis.state.currentChatId);
    if (!_aiAssis.state.messageStore[id]) _aiAssis.state.messageStore[id] = [];
  }
}

function _aiSchedulePersist() {
  if (!_aiAssis.Dbase || typeof _aiAssis.Dbase.write !== 'function') return;
  if (_aiAssis.metaOnly) return; // Desktop shouldn't persist state
  // 全量 state 含 messageStore 全部会话历史，Dbase.write 在 JS 线程同步做
  // BSON 序列化（MB 级）。流式输出每 chunk 都触发这里，200ms 全量双写会把
  // 整个 app 卡住——拆开：正文静默 1s 后落盘（流式停顿/结束即触发），
  // meta（会话列表等，很小）保持 200ms 快存。
  if (_aiAssis.persistTimer) clearTimeout(_aiAssis.persistTimer);
  _aiAssis.persistTimer = setTimeout(function () {
    _aiAssis.persistTimer = null;
    try {
      _aiAssis.Dbase.write(_aiAssis.storageKey, _aiAssis.state);
    } catch (e) {}
  }, 1000);
  if (_aiAssis.metaPersistTimer) return;
  _aiAssis.metaPersistTimer = setTimeout(function () {
    _aiAssis.metaPersistTimer = null;
    try {
      var metaState = Object.assign({}, _aiAssis.state);
      delete metaState.messageStore;
      _aiAssis.Dbase.write(_aiAssis.storageKey + '_meta', metaState);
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
  _aiDiscardEmptyDraft(_aiAssis.state.currentChatId);
  _aiAssis.state.currentChatId = sid;
  if (!_aiAssis.state.messageStore[sid]) _aiAssis.state.messageStore[sid] = [];
  _aiTouch();
}

function _aiDeleteChat(chatId) {
  var sid = String(chatId || '');
  if (!sid) return;
  var idx = _aiFindChatIndex(sid);
  if (idx >= 0) _aiAssis.state.chatList.splice(idx, 1);
  if (_aiAssis.state.messageStore[sid]) delete _aiAssis.state.messageStore[sid];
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

// 按思考强度设置请求体思考参数（qwen3.8-flash 实测：thinking_budget 低/中/高 = 1024/4096/16384）
function _aiApplyThinkingLevel(body) {
  var level = _aiAssis.state.thinkingLevel;
  if (typeof level !== 'string' || ['off', 'low', 'medium', 'high'].indexOf(level) < 0) {
    level = _aiAssis.state.thinkingEnabled ? 'medium' : 'off';
  }
  if (level === 'off') {
    body.enable_thinking = false;
    return;
  }
  body.enable_thinking = true;
  body.thinking_budget = level === 'low' ? 1024 : (level === 'high' ? 16384 : 4096);
}

function _aiSetThinkingEnabled(enabled) {
  _aiAssis.state.thinkingEnabled = !!enabled;
  _aiAssis.state.thinkingLevel = enabled ? 'medium' : 'off';
  _aiTouch();
}

function _aiSetThinkingLevel(level) {
  if (typeof level !== 'string' || ['off', 'low', 'medium', 'high'].indexOf(level) < 0) return;
  _aiAssis.state.thinkingLevel = level;
  _aiAssis.state.thinkingEnabled = level !== 'off';
  _aiTouch();
}

function _aiSetSelectedModel(model) {
  var next = String(model || '');
  if (!_aiIsSupportedModel(next)) return false;
  _aiAssis.state.selectedModel = next;
  _aiAssis.state.thinkingEnabled = next === _aiAssis.plusModel;
  _aiTouch();
  return true;
}

function _aiSetXiaoyaServiceMode(mode) {
  var next = mode === xiaoya.XIAOYA_MODE_CUSTOM ? xiaoya.XIAOYA_MODE_CUSTOM : xiaoya.XIAOYA_MODE_MANAGED;
  if (next === xiaoya.XIAOYA_MODE_CUSTOM && !_aiAssis.xiaoyaCustomConfig) return false;
  _aiAssis.state.xiaoyaServiceMode = next;
  _aiRefreshXiaoyaPublicState();
  _aiTouch();
  return true;
}

function _aiMergeXiaoyaCustomConfig(config) {
  var current = _aiAssis.xiaoyaCustomConfig || {};
  var next = config || {};
  return {
    mode: xiaoya.XIAOYA_MODE_CUSTOM,
    baseUrl: next.baseUrl !== undefined ? next.baseUrl : current.baseUrl,
    apiKey: next.apiKey !== undefined && String(next.apiKey).trim() ? next.apiKey : current.apiKey,
    model: next.model !== undefined ? next.model : current.model
  };
}

function _aiSaveXiaoyaCustomService(config) {
  if (!_aiAssis.Dbase) throw new Error('Dbase is unavailable');
  var identity = _aiGetXiaoyaIdentity();
  if (!identity) throw new Error('Xiaoya device identity is unavailable');
  var normalized = xiaoya.validateXiaoyaCustomConfig(_aiMergeXiaoyaCustomConfig(config));
  saveXiaoyaCustomConfig(
    _aiAssis.Dbase,
    normalized,
    _aiXiaoyaDeviceSecret(identity),
    { Shell: _aiAssis.Shell }
  );
  _aiAssis.xiaoyaCustomConfig = normalized;
  _aiAssis.xiaoyaCustomLoaded = true;
  _aiAssis.state.xiaoyaServiceMode = xiaoya.XIAOYA_MODE_CUSTOM;
  _aiAssis.state.xiaoyaConfigError = '';
  _aiRefreshXiaoyaPublicState();
  _aiTouch();
  return {
    baseUrl: normalized.baseUrl,
    model: normalized.model,
    apiKeyMasked: xiaoya.maskXiaoyaApiKey(normalized.apiKey)
  };
}

function _aiClearXiaoyaCustomService() {
  if (_aiAssis.Dbase) clearXiaoyaCustomConfig(_aiAssis.Dbase);
  _aiAssis.xiaoyaCustomConfig = null;
  _aiAssis.xiaoyaCustomLoaded = true;
  _aiAssis.state.xiaoyaServiceMode = xiaoya.XIAOYA_MODE_MANAGED;
  _aiAssis.state.xiaoyaConfigError = '';
  _aiRefreshXiaoyaPublicState();
  _aiTouch();
  return true;
}

function _aiTestXiaoyaCustomService(config) {
  var normalized = xiaoya.validateXiaoyaCustomConfig(_aiMergeXiaoyaCustomConfig(config));
  return xiaoya.testXiaoyaCustomConnection({
    Fetch: _aiAssis.Fetch,
    baseUrl: normalized.baseUrl,
    apiKey: normalized.apiKey,
    model: normalized.model
  });
}

function _aiSetReasoningDisplayEnabled(enabled) {
  _aiAssis.state.reasoningDisplayEnabled = !!enabled;
  _aiTouch();
}

// 麦当劳MCP：本机 Token 开关与设置（Token 只存本机 Dbase，经 X-Mcd-Token 头带给中转；
// 未开启时中转回落到账号在 pen.loliyo.cc 配置的服务端存档 Token）
function _aiSetMcd(enabled, token) {
  _aiEnsureState();
  _aiAssis.state.mcdEnabled = !!enabled;
  if (typeof token === 'string') _aiAssis.state.mcdToken = token.trim();
  _aiTouch();
}

function _aiMcdApply(body, headers) {
  if (!_aiAssis.state.mcdEnabled || !_aiAssis.state.mcdToken) return false;
  body.mcp = 'mcd';
  if (headers) headers['X-Mcd-Token'] = _aiAssis.state.mcdToken;
  return true;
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
    var m = list[i];
    var rec = { role: m.role, content: m.content };
    // run_shell 工具轮按 OpenAI 原生结构回放：assistant.tool_calls + role:'tool'
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      rec.tool_calls = m.tool_calls;
    }
    if (m.role === 'tool' && m.tool_call_id) rec.tool_call_id = m.tool_call_id;
    api.push(rec);
  }
  var filtered = api;
  var totalRetention = _aiAssis.state.totalRetention;
  if (totalRetention > 0 && api.length > totalRetention) filtered = api.slice(-totalRetention);
  // 工具轮配对清洗：打断/删消息/裁剪可能留下半截交换（tool 缺所属 tool_calls、
  // 或 tool_calls 缺 tool 回复），成对的消息才回传，否则上游直接 400
  var tcIds = {};    // assistant 宣告过的 tool_call_id
  var answered = {}; // 已有 tool 回复的 tool_call_id
  var x, y;
  for (x = 0; x < filtered.length; x++) {
    var rec0 = filtered[x];
    if (rec0.role === 'assistant' && Array.isArray(rec0.tool_calls)) {
      for (y = 0; y < rec0.tool_calls.length; y++) {
        if (rec0.tool_calls[y] && rec0.tool_calls[y].id) tcIds[rec0.tool_calls[y].id] = true;
      }
    } else if (rec0.role === 'tool' && rec0.tool_call_id) {
      answered[rec0.tool_call_id] = true;
    }
  }
  var cleaned = [];
  for (x = 0; x < filtered.length; x++) {
    var rec1 = filtered[x];
    if (rec1.role === 'tool') {
      if (rec1.tool_call_id && tcIds[rec1.tool_call_id] && answered[rec1.tool_call_id]) cleaned.push(rec1);
      continue;
    }
    if (rec1.role === 'assistant' && Array.isArray(rec1.tool_calls)) {
      var keptCalls = [];
      for (y = 0; y < rec1.tool_calls.length; y++) {
        var cc = rec1.tool_calls[y];
        if (cc && cc.id && tcIds[cc.id] && answered[cc.id]) keptCalls.push(cc);
      }
      if (keptCalls.length > 0) rec1.tool_calls = keptCalls;
      else delete rec1.tool_calls;
    }
    cleaned.push(rec1);
  }
  filtered = cleaned;
  while (filtered.length > 0 && filtered[0].role === 'tool') filtered.shift();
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
  if (_aiShellSwitchOn()) {
    systemPrompt.content += '\n\n你可以调用 run_shell 工具在这台词典笔的本地 shell 上执行命令（查看文件、系统状态、进程等本机信息）。需要本机信息或本机操作时直接调用工具，拿到执行结果后再继续回答。只执行能快速返回、无破坏性的命令。';
  }
  filtered.unshift(systemPrompt);
  return filtered;
}

function _aiBuildTextOnlyMessages(messages) {
  var result = [];
  for (var i = 0; i < messages.length; i++) {
    var message = messages[i] || {};
    var content = message.content;
    if (Array.isArray(content)) {
      var texts = [];
      for (var j = 0; j < content.length; j++) {
        var part = content[j];
        if (part && part.type === 'text' && part.text) texts.push(String(part.text));
      }
      content = texts.join('\n').trim() || '[历史图片已省略]';
    }
    result.push({ role: message.role, content: content });
  }
  return result;
}

function _aiCountRunningXiaoyaCustomTasks() {
  var count = 0;
  for (var chatId in _aiAssis.tasks) {
    var task = _aiAssis.tasks[chatId];
    if (task && task.isXiaoya && task.xiaoyaServiceMode === xiaoya.XIAOYA_MODE_CUSTOM) count++;
  }
  return count;
}

function _aiEnsureXiaoyaManagedSession() {
  var identity = _aiGetXiaoyaIdentity();
  if (!identity) return Promise.reject(new Error('Xiaoya device identity is unavailable'));
  var session = _aiAssis.xiaoyaDeviceSession || _aiReadXiaoyaDeviceSession(identity);
  if (session && session.deviceToken && !session.needsRegistration) {
    _aiAssis.xiaoyaDeviceSession = session;
    _aiRefreshXiaoyaPublicState();
    return Promise.resolve(session);
  }
  if (_aiAssis.xiaoyaRegistrationPromise) return _aiAssis.xiaoyaRegistrationPromise;
  var pending = xiaoya.registerXiaoyaDevice({
    Fetch: _aiAssis.Fetch,
    identity: identity,
    appId: AI_ASSIS_APP_ID,
    appVersion: nowVersion || '',
    deviceToken: session && session.deviceToken
  }).then(function (result) {
    var saved = {
      deviceToken: result.deviceToken,
      deviceId: identity.deviceId,
      serverDeviceId: result.device_id || result.deviceId || '',
      registeredAt: _aiNowSec()
    };
    _aiWriteXiaoyaDeviceSession(saved);
    _aiRefreshXiaoyaPublicState();
    _aiTouch();
    _aiAssis.xiaoyaRegistrationPromise = null;
    return saved;
  }, function (error) {
    _aiAssis.xiaoyaRegistrationPromise = null;
    if (error && Number(error.status) === 409) _aiMarkXiaoyaManagedRecoveryRequired(session);
    else if (session && session.deviceToken) _aiMarkXiaoyaSessionForRegistration(session);
    throw error;
  });
  _aiAssis.xiaoyaRegistrationPromise = pending;
  return pending;
}

function _aiRecoverXiaoyaManagedService(recoveryCode) {
  _aiEnsureState();
  if (_aiAssis.state.xiaoyaServiceMode !== xiaoya.XIAOYA_MODE_MANAGED) {
    return Promise.reject(new Error('Xiaoya device recovery is only available for the managed service'));
  }
  if (!_aiAssis.state.xiaoyaManagedRecoveryRequired) {
    return Promise.reject(new Error('Xiaoya device recovery is not required'));
  }
  var identity = _aiGetXiaoyaIdentity();
  if (!identity) return Promise.reject(new Error('Xiaoya device identity is unavailable'));
  if (_aiAssis.xiaoyaRegistrationPromise) {
    return Promise.reject(new Error('Xiaoya device operation is already running'));
  }
  var pending = xiaoya.recoverXiaoyaDevice({
    Fetch: _aiAssis.Fetch,
    identity: identity,
    appId: AI_ASSIS_APP_ID,
    appVersion: nowVersion || '',
    recoveryCode: recoveryCode
  }).then(function (result) {
    var saved = {
      deviceToken: result.deviceToken,
      deviceId: identity.deviceId,
      serverDeviceId: result.device_id || result.deviceId || '',
      registeredAt: _aiNowSec(),
      recoveredAt: _aiNowSec()
    };
    _aiWriteXiaoyaDeviceSession(saved);
    _aiRefreshXiaoyaPublicState();
    _aiTouch();
    _aiAssis.xiaoyaRegistrationPromise = null;
    return saved;
  }, function (error) {
    _aiAssis.xiaoyaRegistrationPromise = null;
    throw error;
  });
  _aiAssis.xiaoyaRegistrationPromise = pending;
  return pending.then(function (saved) {
    return { ok: true, deviceId: _aiSafeStr(saved.deviceId) };
  });
}

function _aiFormatXiaoyaError(error) {
  var message = _aiSafeStr(error && error.message ? error.message : error) || '小娅服务请求失败';
  if (error && Number(error.status) === 429) {
    var quota = error.quota || {};
    var dimensionLabels = {
      minute: '每分钟请求额度',
      hour: '每小时请求额度',
      day: '今日请求额度',
      token_day: '今日 token 额度'
    };
    message = '小娅额度已用尽';
    if (quota.dimension && dimensionLabels[quota.dimension]) message += '（' + dimensionLabels[quota.dimension] + '）';
    if (quota.remaining && (quota.remaining.day !== undefined || quota.remaining.token_day !== undefined)) {
      var remainingParts = [];
      if (quota.remaining.day !== undefined) remainingParts.push('今日剩余 ' + _aiSafeStr(quota.remaining.day) + ' 次');
      if (quota.remaining.token_day !== undefined) remainingParts.push(_aiSafeStr(quota.remaining.token_day) + ' token');
      if (remainingParts.length) message += '，' + remainingParts.join('，');
    }
  }
  if (error && error.retryAfter) message += '，请在 ' + _aiSafeStr(error.retryAfter) + ' 秒后重试';
  return message;
}

function _aiStartXiaoyaController(task, apiMessages, serviceMode, session) {
  if (_aiAssis.tasks[task.chatId] !== task) return false;
  var custom = serviceMode === xiaoya.XIAOYA_MODE_CUSTOM ? _aiAssis.xiaoyaCustomConfig : null;
  if (serviceMode === xiaoya.XIAOYA_MODE_CUSTOM && !custom) {
    _aiAppendToAssistant(task, '[小娅自定义服务尚未配置]', '');
    _aiFinishTask(task, true, '小娅自定义服务尚未配置');
    return false;
  }
  var controller = xiaoya.xiaoyaChatStream({
    Fetch: _aiAssis.Fetch,
    mode: serviceMode,
    deviceToken: session && session.deviceToken,
    baseUrl: custom && custom.baseUrl,
    apiKey: custom && custom.apiKey,
    model: custom ? custom.model : xiaoya.XIAOYA_DEFAULT_MODEL,
    messages: apiMessages,
    onTaskId: function (remoteTaskId) {
      task.remoteTaskId = remoteTaskId;
      var run = _aiEnsureRun(task.chatId);
      if (run) run.taskId = remoteTaskId;
      _aiTouch();
    },
    onMeta: function (meta) {
      var run = _aiEnsureRun(task.chatId);
      if (run && meta && meta.quota) run.quota = meta.quota;
    },
    onDelta: function (value) { _aiAppendToAssistant(task, value, ''); },
    onReasoningDelta: function (value) { _aiAppendToAssistant(task, '', value); },
    onDone: function () { _aiFinishTask(task, false, ''); },
    onError: function (error) {
      if (serviceMode === xiaoya.XIAOYA_MODE_MANAGED && error && Number(error.status) === 401) {
        _aiMarkXiaoyaSessionForRegistration(session);
      }
      if (error && error.quota) {
        var run = _aiEnsureRun(task.chatId);
        if (run) run.quota = error.quota;
      }
      var message = _aiFormatXiaoyaError(error);
      _aiAppendToAssistant(task, '[小娅服务错误: ' + message + ']', '');
      _aiFinishTask(task, true, message);
    }
  });
  if (_aiAssis.tasks[task.chatId] === task) {
    task.handle = controller;
    return true;
  }
  if (controller && controller.destroy) controller.destroy();
  return false;
}

function _aiStartChatTask(chatId, apiMessages) {
  if (!_aiAssis.Fetch) return false;
  var sid = String(chatId || '');
  if (!sid) return false;
  if (_aiAssis.tasks[sid]) return false;
  var selectedModel = _aiAssis.state.selectedModel || (_aiAssis.state.thinkingEnabled ? _aiAssis.plusModel : _aiAssis.flashModel);
  var useXiaoya = selectedModel === _aiAssis.xiaoyaModel;
  if (useXiaoya) apiMessages = _aiBuildTextOnlyMessages(apiMessages);
  var auth = useXiaoya ? null : _aiBuildAuthHeaders();
  if (!useXiaoya && !auth) {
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
  // 模型固定 flash；思考开关只调思考强度（DashScope 实测：enable_thinking + thinking_budget 生效，
  // reasoning:{enabled} 与 reasoning_effort 均被上游忽略）
  var model = _aiAssis.flashModel;
  var body = { model: model, messages: apiMessages, stream: true };
  _aiApplyThinkingLevel(body);
  _aiApplyShellTools(body);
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
    _searchRounds: 0,
    _toolCalls: [],
    _toolRounds: 0
  };
  _aiAssis.tasks[sid] = task;
  if (useXiaoya) {
    _aiTouch();
    _aiSyncDesktopMessages(_aiAssis.Dbase);
    _aiNotifyStart(task);
    if (task.xiaoyaServiceMode === xiaoya.XIAOYA_MODE_CUSTOM) {
      _aiStartXiaoyaController(task, apiMessages, task.xiaoyaServiceMode, null);
    } else {
      _aiEnsureXiaoyaManagedSession().then(function (session) {
        _aiStartXiaoyaController(task, apiMessages, xiaoya.XIAOYA_MODE_MANAGED, session);
      }).catch(function (error) {
        if (_aiAssis.tasks[sid] !== task) return;
        var message = _aiFormatXiaoyaError(error);
        _aiAppendToAssistant(task, '[小娅服务错误: ' + message + ']', '');
        _aiFinishTask(task, true, message);
      });
    }
    return true;
  }
  if (_aiAssis.Fetch.fetchStream) {
    var reqHeaders = Object.assign({ "Content-Type": "application/json" }, auth);
    _aiMcdApply(body, reqHeaders);
    task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
      method: 'POST',
      timeout: 120,
      headers: reqHeaders,
      body: JSON.stringify(body)
    });
    task.timer = setInterval(function () { _aiPollTask(task); }, 100);
    _aiTouch();
    _aiSyncDesktopMessages(_aiAssis.Dbase);
    _aiNotifyStart(task);
    return true;
  }
  body.stream = false;
  var reqHeaders2 = Object.assign({ "Content-Type": "application/json" }, auth);
  _aiMcdApply(body, reqHeaders2);
  _aiAssis.Fetch.fetch(_aiAssis.apiBase + '/chat/completions', {
    method: 'POST',
    timeout: 120,
    headers: reqHeaders2,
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
          if (Array.isArray(message.tool_calls)) {
            for (var tci = 0; tci < message.tool_calls.length; tci++) _aiCollectToolCall(task, message.tool_calls[tci]);
          }
        } else {
          _aiAppendToAssistant(task, '[返回格式异常]', '');
        }
      } catch (e2) {
        _aiAppendToAssistant(task, '[解析失败]', '');
      }
    } else {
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
        var choice = data.choices && data.choices[0] ? data.choices[0] : null;
        if (choice && choice.delta && Array.isArray(choice.delta.tool_calls)) {
          for (var ti = 0; ti < choice.delta.tool_calls.length; ti++) _aiCollectToolCall(task, choice.delta.tool_calls[ti]);
        }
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
  try {
    var events = task.handle.poll();
    if (events && events.length > 0) {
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
  }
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
  var sid = task.chatId;
  if (_aiAssis.tasks[sid] !== task) return;
  if (task.timer) { clearInterval(task.timer); task.timer = null; }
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
// [SEARCH] 格式化输出搜索（标记协议，早于原生工具调用接入，保留兼容）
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
  // 防重入：[DONE] 行、native done 事件、isFinished() 可能先后触发多次；
  // 否则第二次调用会在搜索在途时提前 _aiFinishTask 销毁任务，续答永远不会发生
  if (task._streamDoneHandled) return;
  task._streamDoneHandled = true;
  _aiPurgeSearchMarkers(task);
  var pending = task._searchPending || [];
  var rounds = task._searchRounds || 0;
  if (pending.length > 0 && rounds < _aiSearchMaxRounds) {
    var query = pending.shift();
    task._searchRounds = rounds + 1;
    _aiExecSearch(task, query);
    return;
  }
  // 工具调用轮：上游原生 tool_calls（run_shell），在设备本机执行后回灌续答
  var pendingCalls = [];
  var calls = Array.isArray(task._toolCalls) ? task._toolCalls : [];
  for (var ci = 0; ci < calls.length; ci++) {
    if (calls[ci] && calls[ci].name) pendingCalls.push(calls[ci]);
  }
  task._toolCalls = [];
  if (pendingCalls.length > 0 && _aiShellSwitchOn()) {
    if ((task._toolRounds || 0) >= _aiShellToolMaxRounds) {
      _aiAppendToAssistant(task, '\n\n[终端工具调用已达上限，已停止执行]', '');
      _aiFinishTask(task, false, '');
      return;
    }
    task._toolRounds = (task._toolRounds || 0) + 1;
    _aiExecToolCalls(task, pendingCalls);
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
      // 搜索结果只回灌给模型（_aiBuildSearchResumeMessages 用 resultsText 构造），
      // 不写进消息体展示给用户；拿到结果后直接移除占位符，消息保持正文干净
      c = c.replace(placeholder, function () { return ''; });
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
  // 无流式通道（非流式兜底路径）无法续答，只能按已有内容收尾（搜索结果不展示给用户）
  if (!task || !_aiAssis.Fetch || typeof _aiAssis.Fetch.fetchStream !== 'function') { _aiFinishTask(task, false, ''); return; }
  var auth = _aiBuildAuthHeaders();
  var hasVision = false;
  for (var k = 0; k < apiMessages.length; k++) {
    if (Array.isArray(apiMessages[k].content)) { hasVision = true; break; }
  }
  var model = _aiAssis.flashModel;
  var body = { model: model, messages: apiMessages, stream: true };
  _aiApplyThinkingLevel(body);
  _aiApplyShellTools(body);
  if (hasVision) body.max_tokens = 4096;
  var resumeHeaders = Object.assign({ "Content-Type": "application/json" }, auth || {});
  _aiMcdApply(body, resumeHeaders);
  task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
    method: 'POST',
    timeout: 120,
    headers: resumeHeaders,
    body: JSON.stringify(body)
  });
  if (!task.timer) {
    task.timer = setInterval(function () { _aiPollTask(task); }, 100);
  }
  task._streamDoneHandled = false;  // 续答流的 done 需要重新允许处理（下一轮搜索/工具/收尾）
  task.startedAt = Date.now();
  task.status = 0;
  task.buffer = '';
  _aiTouch();
  _aiSyncDesktopMessages(_aiAssis.Dbase);
}

// ============================================================
// run_shell 本地工具（跟随桌面 sys_adaptation_configs.enableShell 开关）
// 请求侧走 OpenAI tools 原生协议；工具轮按原生结构落库回放：
// assistant.tool_calls + role:'tool'（_cmd 字段仅供页面渲染终端小卡，回传 API 时忽略）
// 请求侧走 OpenAI tools 原生协议下发；上游返回 tool_calls 后在本机执行。
// 执行结果沿用 [SEARCH] 已验证的通道以 system 消息回灌续答
// （网关对 role:'tool' 的转发未经验证，不依赖）。
// ============================================================
var _aiShellToolMaxRounds = 5;
var _aiShellOutputMaxLen = 2000;
var _aiShellToolDef = {
  type: 'function',
  function: {
    name: 'run_shell',
    description: '在这台词典笔设备的本地 shell 上执行一条命令并返回输出（普通权限，非交互）。适合查看设备信息、文件、进程等。命令应能快速返回，不要执行交互式、长驻或破坏性命令。',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: '要执行的 shell 命令，例如：ls /sdcard' }
      },
      required: ['command']
    }
  }
};

function _aiShellSwitchOn() {
  var db = _aiAssis.Dbase;
  if (!db || typeof db.read !== 'function') return false;
  try {
    var configs = db.read('sys_adaptation_configs');
    return !!(configs && typeof configs === 'object' && configs.enableShell);
  } catch (e) { return false; }
}

function _aiApplyShellTools(body) {
  if (!body || !_aiShellSwitchOn()) return false;
  body.tools = [_aiShellToolDef];
  body.tool_choice = 'auto';
  return true;
}

function _aiCollectToolCall(task, tc) {
  if (!task || !tc) return;
  if (!Array.isArray(task._toolCalls)) task._toolCalls = [];
  var idx = typeof tc.index === 'number' ? tc.index : task._toolCalls.length;
  var slot = task._toolCalls[idx];
  if (!slot) slot = task._toolCalls[idx] = { id: '', name: '', args: '' };
  if (tc.id) slot.id = String(tc.id);
  var fn = tc.function || {};
  if (fn.name) slot.name += String(fn.name);
  if (fn.arguments) slot.args += String(fn.arguments);
}

function _aiShellExtractOutput(res) {
  if (res && typeof res === 'object') {
    if (typeof res.output === 'string') return res.output;
    try { return JSON.stringify(res); } catch (e) { return ''; }
  }
  return (res === undefined || res === null) ? '' : String(res);
}

function _aiShellCapOutput(text) {
  var t = _aiSafeStr(text);
  if (t.length > _aiShellOutputMaxLen) t = t.slice(0, _aiShellOutputMaxLen) + '\n…(输出过长，已截断)';
  return t;
}

function _aiResolveShell() {
  if (_aiAssis.Shell && typeof _aiAssis.Shell.exec === 'function') return _aiAssis.Shell;
  try {
    var M = require('bridge');
    var actualM = M && M.default ? M.default : M;
    var S = (actualM && actualM.Shell) || (M && M.Shell);
    if (S && typeof S.exec === 'function') { _aiAssis.Shell = S; return S; }
  } catch (e) {}
  return null;
}

function _aiExecOneShell(cmd, onDone) {
  var shell = _aiResolveShell();
  if (!shell) { onDone('（Shell 模块不可用）'); return; }
  var finish = function (res) { onDone(_aiShellCapOutput(_aiShellExtractOutput(res))); };
  // 优先异步执行（不阻塞 UI 线程）；旧构建无 execAsync 才退同步 exec
  if (typeof shell.execAsync === 'function') {
    try {
      shell.execAsync(cmd).then(finish).catch(function () { finish(''); });
      return;
    } catch (e) { /* 落到同步 exec */ }
  }
  var out = '';
  try { out = shell.exec(cmd); } catch (e2) { out = ''; }
  finish(out);
}

// 把一条工具执行结果落进消息库（紧跟在带 tool_calls 的 assistant 消息之后），
// 页面按 role:'tool' 渲染成终端小卡；_cmd 仅用于展示，回传 API 时会被忽略
function _aiPushToolResult(task, toolCallId, output, cmd) {
  var list = _aiAssis.state.messageStore[task.chatId];
  if (!Array.isArray(list)) return;
  list.push({ role: 'tool', tool_call_id: toolCallId, content: output, _cmd: cmd || '' });
  _aiTouch();
}

// 工具轮封口（参考 rccws「正文↔工具」交替节奏）：当前 assistant 块携 tool_calls
// 封存，续答正文落到新条目。渲染顺序即成 正文块 → 终端小卡 → 新正文块，
// 间隙文本不再合并回第一条消息
function _aiSealToolRoundBlock(task) {
  var list = _aiAssis.state.messageStore[task.chatId];
  if (!Array.isArray(list)) return;
  var newId = 'a_' + String(task.taskId || 'x') + '_r' + String(task._toolRounds || 0);
  list.push(_aiBuildAssistantMessage('', '', newId));
  var idx = list.length - 1;
  list[idx]._thinkingStartedAt = _aiNowSec();
  list[idx]._thinkingEndedAt = 0;
  task.assistantMsgId = newId;
  task.assistantIndex = idx;
  // 新块重新等待首字节：typing 指示回到「整理中」，首字节超时兜底对续答流同样生效
  task.hasContent = false;
  var run = _aiEnsureRun(task.chatId);
  if (run) run.hasContent = false;
  _aiTouch();
}

function _aiExecToolCalls(task, calls) {
  if (!task || _aiAssis.tasks[task.chatId] !== task) return;
  var loc = _aiLocateAssistantMessage(task);
  if (!loc || !loc.msg) { _aiFinishTask(task, false, ''); return; }
  // tool_calls 挂到当前 assistant 消息上持久化，之后按 OpenAI 原生格式回放
  var host = loc.msg;
  if (!Array.isArray(host.tool_calls)) host.tool_calls = [];
  var pending = [];
  for (var k = 0; k < calls.length; k++) {
    var call = calls[k] || {};
    var name = _aiSafeStr(call.name);
    if (!name) continue;
    var tcId = _aiSafeStr(call.id) || ('call_' + String(task.taskId || 'x') + '_' + String(k));
    var rawArgs = _aiSafeStr(call.args) || '{}';
    host.tool_calls.push({ id: tcId, type: 'function', function: { name: name, arguments: rawArgs } });
    pending.push({ id: tcId, name: name, args: rawArgs });
  }
  _aiTouch();
  if (pending.length === 0) { _aiFinishTask(task, false, ''); return; }
  var runOne = function (i) {
    if (_aiAssis.tasks[task.chatId] !== task) return; // 已被打断或收尾
    if (i >= pending.length) {
      // 交换已完整落库（assistant.tool_calls + role:'tool'），重建消息即可续流；
      // 续答前封口开新块（仅在有流式通道时——否则新块会是空泡）
      if (_aiAssis.Fetch && typeof _aiAssis.Fetch.fetchStream === 'function') _aiSealToolRoundBlock(task);
      var resume = _aiBuildToolResumeMessages(task);
      if (!resume) { _aiFinishTask(task, false, ''); return; }
      _aiStartResumeStream(task, resume);
      return;
    }
    var item = pending[i];
    if (item.name !== 'run_shell') {
      // 只实现了 run_shell；未知工具给占位结果，避免模型干等
      _aiPushToolResult(task, item.id, '（未知工具：' + item.name + '）', '');
      runOne(i + 1);
      return;
    }
    var cmd = '';
    try {
      var args = JSON.parse(item.args || '{}');
      cmd = _aiSafeStr(args && args.command).trim();
    } catch (e) {
      cmd = _aiSafeStr(item.args).trim();
    }
    if (cmd.length > 500) cmd = cmd.slice(0, 500);
    if (!cmd) {
      _aiPushToolResult(task, item.id, '（参数缺少 command）', '');
      runOne(i + 1);
      return;
    }
    _aiExecOneShell(cmd, function (output) {
      if (_aiAssis.tasks[task.chatId] !== task) return; // 等待期间被打断
      _aiPushToolResult(task, item.id, output, cmd);
      runOne(i + 1);
    });
  };
  runOne(0);
}

function _aiBuildToolResumeMessages(task) {
  if (!task) return null;
  var base = _aiBuildApiMessagesForChat(task.chatId);
  if (!Array.isArray(base) || base.length === 0) return null;
  var api = [];
  for (var i = 0; i < base.length; i++) api.push(base[i]);
  api.push({ role: 'system', content: '以上 run_shell 工具的执行结果已给出。请基于执行结果继续回答用户的问题，不要重复调用相同命令。' });
  return api;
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
  if (task.timer) { clearInterval(task.timer); task.timer = null; }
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
  if (_aiAssis.state.selectedModel === _aiAssis.xiaoyaModel && Array.isArray(images) && images.length > 0) return false;
  if (_aiAssis.state.selectedModel === _aiAssis.xiaoyaModel &&
      _aiAssis.state.xiaoyaServiceMode === xiaoya.XIAOYA_MODE_CUSTOM &&
      _aiCountRunningXiaoyaCustomTasks() >= 2) return false;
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
  if (_aiAssis.state.selectedModel === _aiAssis.xiaoyaModel &&
      _aiAssis.state.xiaoyaServiceMode === xiaoya.XIAOYA_MODE_CUSTOM &&
      _aiCountRunningXiaoyaCustomTasks() >= 2) return false;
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
    if (ctx.fixedApiBase || ctx.apiBase) _aiAssis.apiBase = ctx.fixedApiBase || ctx.apiBase;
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
      _aiLoadXiaoyaRuntime();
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
export function aiAssisSetThinkingLevel(level) { _aiSetThinkingLevel(level); }
export function aiAssisSetReasoningDisplayEnabled(enabled) { _aiSetReasoningDisplayEnabled(enabled); }
export function aiAssisSetRetention(totalRetention, cotRetention) { _aiSetRetention(totalRetention, cotRetention); }
export function aiAssisSetMcd(enabled, token) { _aiSetMcd(enabled, token); }
export function aiAssisSetCurrentPresetName(name) { _aiSetCurrentPresetName(name); }
export function aiAssisSavePresetFromChat(chatId, index, name) { _aiSavePresetFromChat(chatId, index, name); }
export function aiAssisDeletePresetByIndex(index) { _aiDeletePresetByIndex(index); }
export function aiAssisSend(chatId, text, images) { return _aiSend(chatId, text, images); }
export function aiAssisRegenerate(chatId) { return _aiRegenerate(chatId); }
export function aiAssisStopChat(chatId) { _aiStopChat(chatId); }

// 一次性问答（非流式、不进聊天记录）：供课程表识别等页面级 AI 功能直接调用。
// ctx 可传 { Fetch, Dbase, model }（页面从 bridge require 拿到后注入），
// 缺省回落到 assis 已初始化的上下文。auth 复用砂糖云登录 cookie。
export function aiAssisOneShot(apiMessages, opts, ctx) {
  opts = opts || {};
  ctx = ctx || {};
  var Fetch = ctx.Fetch || _aiAssis.Fetch;
  var Dbase = ctx.Dbase || _aiAssis.Dbase;
  var apiBase = ctx.apiBase || _aiAssis.apiBase;
  var model = ctx.model || opts.model || _aiAssis.flashModel;
  if (!Fetch) return Promise.resolve({ ok: false, error: 'no_fetch' });
  var cookie = '';
  try {
    var session = Dbase && typeof Dbase.read === 'function' ? Dbase.read(_aiAssis.loginSessionKey) : null;
    if (session && typeof session === 'object' && session.cookie) cookie = String(session.cookie).trim();
  } catch (e) {}
  if (!cookie) return Promise.resolve({ ok: false, error: 'not_logged_in' });
  var body = { model: model, messages: apiMessages, stream: false, max_tokens: opts.maxTokens || 2048 };
  return new Promise(function (resolve) {
    Fetch.fetch(apiBase + '/chat/completions', {
      method: 'POST',
      timeout: opts.timeout || 180,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cookie },
      body: JSON.stringify(body)
    }).then(function (res) {
      try {
        var text = '';
        try {
          if (typeof res.text === 'function') text = res.text();
          else text = res.text || res.body || res._body || res.data || '';
        } catch (eText) {}
        if (typeof text !== 'string') { try { text = JSON.stringify(text); } catch (eStr) { text = ''; } }
        if (!res || !res.ok) {
          // 该网关把 鉴权失败/模型不存在/欠费 全并成 402，必须把 body 里的 message 带出来才能分辨
          var detail = '';
          try {
            var eo = JSON.parse(text);
            detail = (eo.error && (eo.error.message || eo.error.code)) || eo.message || eo.code || '';
          } catch (eParse) { detail = String(text || '').slice(0, 120); }
          return resolve({ ok: false, error: 'http_' + (res && res.status ? res.status : 0), detail: String(detail).slice(0, 160) });
        }
        var data = JSON.parse(text);
        var msg = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message : {};
        var content = msg.content || '';
        if (Array.isArray(content)) {
          var parts = [];
          for (var i = 0; i < content.length; i++) if (content[i] && content[i].text) parts.push(content[i].text);
          content = parts.join('');
        }
        resolve({ ok: true, text: String(content) });
      } catch (e) {
        resolve({ ok: false, error: 'parse' });
      }
    }, function () {
      resolve({ ok: false, error: 'network' });
    }).catch(function () {
      resolve({ ok: false, error: 'network' });
    });
  });
}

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
      this.thinkingLevel = (typeof s.thinkingLevel === 'string' && ['off', 'low', 'medium', 'high'].indexOf(s.thinkingLevel) >= 0)
        ? s.thinkingLevel
        : (s.thinkingEnabled ? 'medium' : 'off');
      if (this.reasoningDisplayEnabled !== undefined) this.reasoningDisplayEnabled = s.reasoningDisplayEnabled !== false;
      this.mcdEnabled = !!s.mcdEnabled;
      this.mcdToken = typeof s.mcdToken === 'string' ? s.mcdToken : '';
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
