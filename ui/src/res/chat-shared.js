/**
 * chat-shared.js — 聊天页（apps_chats）与 伴学页（apps_assis）共用的 Vue mixin。
 *
 * 收编两个页面里逐字节相同的方法，消除重复实现。这类方法只依赖两个页面都已
 * 具备的 data/字段（Dbase / messages / chatList / currentChatId / linkToast 等），
 * 以及各自页面内的其它方法（如 getDisplayText / saveData / parseMdContent），
 * 因此可以安全共用。
 */
import { parseMdContent } from './md-blocks.js';

export const chatSharedMixin = {
  methods: {
    copyMessage: function() {
      if (this.selectedMsgIndex === null || !this.messages[this.selectedMsgIndex]) return;
      var text = this.getDisplayText(this.messages[this.selectedMsgIndex]);
      try {
        if (this.Dbase) {
          var arr = [];
          var r = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
          var idx = arr.indexOf(text);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(text);
          if (arr.length > 50) arr = arr.slice(0, 50);
          this.Dbase.write('tools_clipboard_history', arr);
        }
      } catch(e) {}
      this.selectedMsgIndex = null;
    },

    clearInput: function() {
      this.inputText = '';
      this.pendingImages = [];
      this.editingIndex = null;
    },

    touchChat: function(id, lastMsg) {
      var sid = String(id);
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { found = i; break; }
      }
      var time = Math.floor(Date.now() / 1000);
      if (found >= 0) {
        var c = this.chatList[found];
        if (lastMsg) c.lastMsg = String(lastMsg).slice(0, 30);
        c.lastTime = time;
        if (found > 0) { this.chatList.splice(found, 1); this.chatList.unshift(c); }
      } else {
        this.chatList.unshift({ id: sid, name: '对话', lastMsg: (lastMsg || '').slice(0, 30), lastTime: time });
      }
      this.chatList = this.chatList.slice();
      this.scheduleSave();
    },

    maybeRenameChat: function(text) {
      var sid = String(this.currentChatId);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) {
          var name = this.chatList[i].name || '';
          if (name.indexOf('对话') === 0 || name.indexOf('新对话') === 0) {
            var t = (text || '').trim();
            if (t.length > 14) t = t.slice(0, 14) + '...';
            if (t.length > 0) this.chatList[i].name = t;
          }
          break;
        }
      }
    },

    estimateReasoningTokens: function(reasoning) {
      var text = String(reasoning || '').replace(/\s+/g, '');
      if (!text) return 0;
      var cjkChars = (text.match(/[\u3400-\u9fff]/g) || []).length;
      var otherChars = text.length - cjkChars;
      return Math.max(1, Math.round(cjkChars + otherChars / 4));
    },

    formatThinkingTokens: function(count) {
      var num = Math.max(0, Number(count) || 0);
      if (num >= 1000) {
        var kilo = Math.round((num / 1000) * 10) / 10;
        return kilo + 'k tokens';
      }
      return num + ' tokens';
    },

    formatThinkingDuration: function(sec) {
      var total = Math.max(0, Math.floor(Number(sec) || 0));
      var h = Math.floor(total / 3600);
      var m = Math.floor((total % 3600) / 60);
      var s = total % 60;
      if (h > 0) return h + 'h ' + m + 'm ' + s + 's';
      if (m > 0) return m + 'm ' + s + 's';
      return s + 's';
    },

    getParsedMessageBlocks: function(msg) {
      if (!msg) {
        return [{ type: 'line', variant: 'paragraph', role: 'assistant', prefix: '', segments: [{ type: 'text', text: '' }] }];
      }
      var role = msg.role || 'assistant';
      var contentChanged = msg.__parsedContentRef !== msg.content || msg.__parsedReasoningRef !== msg.reasoning || msg.__parsedRole !== role;
      if (!contentChanged && msg.__parsedBlocks) {
        return msg.__parsedBlocks;
      }
      // 流式输出时对最后一条正在生成的消息做节流解析，避免每 30ms 全量重解析
      var isLive = this.isLoading && this.streamAssistantIndex !== null && this.messages[this.streamAssistantIndex] === msg;
      var now = Date.now();
      if (isLive && msg.__parsedBlocks && msg.__parsedAt && (now - msg.__parsedAt) < 180) {
        return msg.__parsedBlocks;
      }
      var blocks = parseMdContent(msg.content, role);
      msg.__parsedBlocks = blocks;
      msg.__parsedContentRef = msg.content;
      msg.__parsedReasoningRef = msg.reasoning;
      msg.__parsedRole = role;
      msg.__parsedAt = now;
      return blocks;
    },

    getLatexRenderKey: function(value, display) {
      return String(display || 'inline') + ':' + String(value || '');
    },

    openLink: function(url) {
      if (!url) return;
      try {
        if (this.Dbase) {
          var arr = [];
          var r = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
          var idx = arr.indexOf(url);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(url);
          if (arr.length > 50) arr = arr.slice(0, 50);
          this.Dbase.write('tools_clipboard_history', arr);
        }
      } catch(e) {}
      var self = this;
      this.linkToast = true;
      if (this._linkToastTimer) clearTimeout(this._linkToastTimer);
      this._linkToastTimer = setTimeout(function() { self.linkToast = false; }, 1200);
    },

    scheduleSave: function() {
      var self = this;
      if (self.saveTimer) clearTimeout(self.saveTimer);
      self.saveTimer = setTimeout(function() { self.saveData(); }, 300);
    },

    canSend: function() {
      var hasContent = this.inputText.trim().length > 0 || this.pendingImages.length > 0;
      return hasContent && !this.isLoading;
    },

    canRegenerate: function() {
      if (this.isLoading) return false;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') return true;
      }
      return false;
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },

    editMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.editingIndex = index;
      this.selectedMsgIndex = null;
      this.openKeyboard('edit'); // 传入 edit 模式，不再污染 inputText
    },

    saveAsPreset: function(index) {
      if (index === null || !this.messages[index]) return;
      this.editingIndex = index;
      this.openKeyboard('presetName');
    },

    isCurrentChat: function(chat) {
      return chat && String(chat.id) === String(this.currentChatId);
    },

    quickSend: function(q) {
      this.inputText = q;
      this.sendMessage();
    }
  }
};
