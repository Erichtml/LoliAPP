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
      
      var coverHandle = null;
      if (task.coverUrl) {
        coverHandle = fetcher.downloadFile(task.coverUrl, task.dir + '/' + task.name + '.jpg', { timeout: 30 });
      }
      
      var videoHandle = fetcher.downloadFile(task.playUrl, task.dir + '/' + task.name + '.mp4', { timeout: 600 });
      
      var taskObj = {
        taskId: 'bili_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
        name: task.name,
        dir: task.dir,
        coverHandle: coverHandle,
        videoHandle: videoHandle,
        progress: 0,
        status: 'downloading',
        coverUrl: task.coverUrl,
        errorMsg: '',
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
          
          var coverDone = true, videoDone = false, videoErr = false, errMsg = '';
          if (task.coverHandle) {
            var cE = task.coverHandle.poll();
            for (var j = 0; j < cE.length; j++) {
              if (cE[j].type === 'done' || cE[j].type === 'error') coverDone = true;
            }
            if (task.coverHandle.isFinished()) coverDone = true;
          }
          
          if (task.videoHandle) {
            var vE = task.videoHandle.poll();
            for (var k = 0; k < vE.length; k++) {
              var e = vE[k];
              if (e.type === 'progress') {
                if (e.total > 0) {
                  var p = Math.round((e.downloaded / e.total) * 100);
                  if (p !== task.progress) {
                    task.progress = p;
                    changed = true;
                  }
                }
              } else if (e.type === 'done') {
                videoDone = true;
              } else if (e.type === 'error') {
                videoDone = true; videoErr = true; errMsg = e.message || '';
              }
            }
            if (task.videoHandle.isFinished()) videoDone = true;
          } else {
            videoDone = true;
          }
          
          if (coverDone && videoDone) {
            task.status = videoErr ? 'error' : 'done';
            task.errorMsg = errMsg || '';
            task.finishedAt = Date.now();
            changed = true;
            
            if (task.coverHandle) { try { task.coverHandle.destroy(); } catch(e){} task.coverHandle = null; }
            if (task.videoHandle) { try { task.videoHandle.destroy(); } catch(e){} task.videoHandle = null; }
            
            if (typeof $falcon !== 'undefined') {
              triggerOtherFalconEvent('show_global_notification_modal', {
                title: '哔哩',
                desc: videoErr
                  ? ('下载失败：' + task.name + (errMsg ? (' (' + errMsg + ')') : ''))
                  : ('下载已完成：' + task.name),
                avatarUrl: self.getBiliDownloadAvatar(),
                count: 1,
                route: 'bilibili',
                replaceExisting: true
              });
            }
          }
        }
        
        if (changed) {
          self.updateBiliDownloadMessage();
        }
        
        if (allDone) {
          self.stopBiliDlPoll();
        }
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
  apiBase: 'https://api.loliyc.com/v1',
  flashModel: 'qwen3.6-plus',
  plusModel: 'qwen3.7-plus',
  xiaoyaModel: xiaoya.XIAOYA_CHANNEL_ID,
  xiaoyaIdentity: null,
  xiaoyaCustomConfig: null,
  xiaoyaCustomLoaded: false,
  xiaoyaDeviceSession: null,
  xiaoyaRegistrationPromise: null,
  state: null,
  rev: 0,
  persistTimer: null,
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
      selectedModel: _aiAssis.flashModel,
      xiaoyaServiceMode: xiaoya.XIAOYA_MODE_MANAGED,
      xiaoyaCustomConfigured: false,
      xiaoyaCustomBaseUrl: '',
      xiaoyaCustomModel: xiaoya.XIAOYA_DEFAULT_MODEL,
      xiaoyaCustomApiKeyMasked: '',
      xiaoyaConfigError: '',
      xiaoyaDeviceId: '',
      xiaoyaIdentitySource: '',
      xiaoyaManagedRegistered: false,
      xiaoyaManagedRecoveryRequired: false,
      xiaoyaManagedRecoveryMessage: '',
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
  _aiRefreshXiaoyaPublicState();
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
  if (_aiAssis.persistTimer) clearTimeout(_aiAssis.persistTimer);
  _aiAssis.persistTimer = setTimeout(function () {
    _aiAssis.persistTimer = null;
    try { 
      _aiAssis.Dbase.write(_aiAssis.storageKey, _aiAssis.state); 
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

function _aiSetThinkingEnabled(enabled) {
  _aiAssis.state.thinkingEnabled = !!enabled;
  _aiAssis.state.selectedModel = enabled ? _aiAssis.plusModel : _aiAssis.flashModel;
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
    content: '你是一个智能学习助手。请始终使用标准的Markdown和LaTeX语法进行回复。\n\n如果你需要出选择题，请严格使用以下格式：\n[MCQ]\n题目：这里是题目内容\nA. 选项A\nB. 选项B\nC. 选项C\nD. 选项D\n[/MCQ]\n\n如果你想提供推荐回复供用户快捷点击，请在回复的最后使用以下格式：\n[SUGGEST]\n- 推荐回复1\n- 推荐回复2\n- 推荐回复3\n[/SUGGEST]'
  };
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
  var model = selectedModel;
  var body = { model: model, messages: apiMessages, stream: true };
  if (model === _aiAssis.plusModel) body.reasoning = { enabled: true };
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
    isXiaoya: useXiaoya,
    xiaoyaServiceMode: useXiaoya ? _aiAssis.state.xiaoyaServiceMode : '',
    remoteTaskId: ''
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
    task.handle = _aiAssis.Fetch.fetchStream(_aiAssis.apiBase + '/chat/completions', {
      method: 'POST',
      timeout: 120,
      headers: Object.assign({ "Content-Type": "application/json" }, auth),
      body: JSON.stringify(body)
    });
    task.timer = setInterval(function () { _aiPollTask(task); }, 30);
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
        _aiAppendToAssistant(task, '[解析失败]', '');
      }
    } else {
      _aiAppendToAssistant(task, '[HTTP ' + String(task.status || (res ? res.status : 0)) + ']', '');
    }
    _aiFinishTask(task, false, '');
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
      if (payload === '[DONE]') { _aiFinishTask(task, false, ''); return; }
      try {
        var data = JSON.parse(payload);
        var parts = _aiExtractDelta(data);
        if (parts.reasoning) _aiAppendToAssistant(task, '', parts.reasoning);
        if (parts.content) _aiAppendToAssistant(task, parts.content, '');
      } catch (e) {}
    }
  }
}

function _aiPollTask(task) {
  if (!task || !task.handle) return;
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
          _aiFinishTask(task, false, '');
          return;
        }
      }
    } else if (task.handle.isFinished && task.handle.isFinished()) {
      _aiFinishTask(task, false, '');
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
  } else if (ctx) {
    _aiAssis.Fetch = ctx.Fetch || (ctx.bridge && ctx.bridge.Fetch) || _aiAssis.Fetch;
    _aiAssis.Dbase = ctx.Dbase || ctx.$Dbase || _aiAssis.Dbase;
    _aiAssis.Shell = ctx.shell || ctx.Shell || _aiAssis.Shell;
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
export function aiAssisSetSelectedModel(model) { return _aiSetSelectedModel(model); }
export function aiAssisSetXiaoyaServiceMode(mode) { return _aiSetXiaoyaServiceMode(mode); }
export function aiAssisSaveXiaoyaCustomService(config) { return _aiSaveXiaoyaCustomService(config); }
export function aiAssisClearXiaoyaCustomService() { return _aiClearXiaoyaCustomService(); }
export function aiAssisTestXiaoyaCustomService(config) { return _aiTestXiaoyaCustomService(config); }
export function aiAssisGetXiaoyaDeviceIdentity() {
  var identity = _aiGetXiaoyaIdentity();
  return identity ? JSON.parse(JSON.stringify(identity)) : null;
}
export function aiAssisGetXiaoyaQuota() {
  return _aiEnsureXiaoyaManagedSession().then(function (session) {
    return xiaoya.getXiaoyaQuota({ Fetch: _aiAssis.Fetch, deviceToken: session.deviceToken });
  });
}
export function aiAssisRecoverXiaoyaManagedService(recoveryCode) {
  return _aiRecoverXiaoyaManagedService(recoveryCode);
}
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
      this.selectedModel = typeof s.selectedModel === 'string' ? s.selectedModel : _aiAssis.flashModel;
      this.xiaoyaServiceMode = s.xiaoyaServiceMode === xiaoya.XIAOYA_MODE_CUSTOM ? xiaoya.XIAOYA_MODE_CUSTOM : xiaoya.XIAOYA_MODE_MANAGED;
      this.xiaoyaCustomConfigured = !!s.xiaoyaCustomConfigured;
      this.xiaoyaCustomBaseUrl = _aiSafeStr(s.xiaoyaCustomBaseUrl);
      this.xiaoyaCustomModel = _aiSafeStr(s.xiaoyaCustomModel) || xiaoya.XIAOYA_DEFAULT_MODEL;
      this.xiaoyaCustomApiKeyMasked = _aiSafeStr(s.xiaoyaCustomApiKeyMasked);
      this.xiaoyaConfigError = _aiSafeStr(s.xiaoyaConfigError);
      this.xiaoyaDeviceId = _aiSafeStr(s.xiaoyaDeviceId);
      this.xiaoyaManagedRegistered = !!s.xiaoyaManagedRegistered;
      this.xiaoyaManagedRecoveryRequired = !!s.xiaoyaManagedRecoveryRequired;
      this.xiaoyaManagedRecoveryMessage = _aiSafeStr(s.xiaoyaManagedRecoveryMessage);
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
