<template>
  <div class="page">
    <div class="top"><text class="title">更换 QQ</text><div class="btn" @click="goBack"><text class="btn-txt">返回</text></div></div>
    <scroller v-if="!inlineConfirmationVisible" class="body" scroll-direction="vertical" show-scrollbar="false">
      <text class="warning">不可逆删除：本设备旧 QQ 的登录数据、消息、归档、缓存及独占媒体将被清理，不保留旧数据。设备身份、会员和订单保留。目标 QQ 冲突请联系管理员。</text>
      <text class="hint">网站账号跟随新 QQ，需要独立设置本站密码，不使用 QQ 的登录密码。</text>
      <text class="notice">{{ notice }}</text>
      <text class="hint" v-if="operation">{{ operation.status }} · {{ operation.stage }} · {{ operation.fromQq }} → {{ operation.targetQq }}</text>
      <text class="warning" v-if="operation && operation.scanNotice">{{ operation.scanNotice }}</text>
      <text class="notice" v-if="operation && operation.reason">{{ operation.errorCode }}：{{ operation.reason }}</text>
      <text class="hint" v-if="operation && operation.cleanupProgress">清理进度：{{ cleanupText }}</text>
      <div v-if="step === 'switchconfirm' || step === 'cancelled'">
        <text class="hint" v-if="step === 'cancelled'">操作已取消，不代表旧数据已恢复。</text>
        <div class="field" @click="edit('targetQq')"><text class="label">目标 QQ（5~12 位数字）</text><text class="value">{{ targetQq || '点击输入' }}</text></div>
        <div class="row"><div class="btn" @click="setMode('official')"><text class="btn-txt">{{ mode === 'official' ? '已选官方' : '官方服务' }}</text></div><div class="btn" @click="setMode('custom')"><text class="btn-txt">{{ mode === 'custom' ? '已选自建' : '自建 NapCat' }}</text></div></div>
        <text class="notice" v-if="!localCleanupReady">本机清理能力未接入，暂不能发起换号：{{ cleanupError }}</text><div v-if="localCleanupReady" class="btn primary" @click="begin"><text class="btn-txt">确认更换并删除旧数据</text></div>
      </div>
      <div v-if="step === 'switch_scan'">
        <text class="hint">请用目标 QQ 扫码。二维码就绪不等于换号成功，身份由服务端核对。</text>
        <div class="btn" @click="refreshQr"><text class="btn-txt">二维码过期，换一张</text></div>
        <text class="hint" v-if="operation.stage === 'reset_wrong_login'">正在清除本次新实例的错误登录并准备新二维码，请稍候。旧账号数据不会在此阶段清理。</text>
        <image v-if="qrImage && operation.stage !== 'reset_wrong_login'" class="qr" :src="qrImage" resize="contain"></image>
      </div>
      <div v-if="step === 'switch_custom'">
        <text class="hint">先在自己的 NapCat 登录目标 QQ；本流程不删除你的服务器数据或他设备共享通道。</text>
        <div class="row"><div class="btn" @click="customMode = 'forward'"><text class="btn-txt">正向 WS</text></div><div class="btn" @click="customMode = 'reverse'"><text class="btn-txt">反向 WS</text></div></div>
        <text class="hint">当前：{{ customMode }}</text>
        <div v-if="customMode === 'forward'"><div class="field" @click="edit('endpoint')"><text class="label">NapCat WebSocket 地址</text><text class="value">{{ endpoint || '点击输入' }}</text></div><div class="field" @click="edit('token')"><text class="label">通道 Token</text><text class="value">{{ token ? '已输入（不保存）' : '点击输入' }}</text></div></div>
        <div class="btn" @click="submitCustom"><text class="btn-txt">配置新通道</text></div>
        <text class="hint" v-if="reverseUrl">一次性反向地址（仅本页内存）：{{ reverseUrl }}</text>
      </div>
      <div v-if="step === 'switch_credentials'">
        <div class="field" @click="edit('password')"><text class="label">新 QQ 的本站密码</text><text class="value">{{ password ? '已输入' : '点击输入' }}</text></div>
        <div class="field" @click="edit('passwordConfirm')"><text class="label">再次输入本站密码</text><text class="value">{{ passwordConfirm ? '已输入' : '点击输入' }}</text></div>
        <div class="btn" @click="submitCredentials"><text class="btn-txt">保存本站密码</text></div>
      </div>
      <div v-if="step === 'switch_cleaning'"><text class="hint">旧数据清理未完成前不能进入聊天，清理开始后不能退回旧号。</text><div class="btn" @click="cleanup"><text class="btn-txt">执行并核验本地清理</text></div></div>
      <text class="hint" v-if="step === 'switch_progress'">正在准备新实例，请稍候或刷新。不会调用旧部署重置入口。</text>
      <text class="hint" v-if="step === 'switch_ready'">服务端已确认换号完成。新聊天连接由主线程接线，本页不使用旧连接自动重连。</text>
      <div v-if="operation && operation.canRollback" class="btn" @click="rollback"><text class="btn-txt">返回原账号 {{ operation.fromQq }} 登录</text></div>
      <text class="hint" v-if="step === 'switch_failed'">操作未完成；请查看阶段和错误码，目标冲突须由管理员处理。</text>
      <div class="row"><div class="btn" @click="refresh"><text class="btn-txt">{{ busy ? '处理中…' : '刷新操作状态' }}</text></div><div class="btn" v-if="operation && operation.canRetry" @click="retry"><text class="btn-txt">重试</text></div><div class="btn" v-if="operation && operation.canCancel && operation.status !== 'cleaning_old_data'" @click="cancel"><text class="btn-txt">取消操作</text></div></div>
    </scroller>
    <scroller v-if="inlineConfirmationVisible" class="body" scroll-direction="vertical">
      <text class="title">{{ confirmationKind === 'rollback' ? '确认返回原账号' : '最后确认：不可逆删除' }}</text>
      <text class="hint" v-if="confirmationKind === 'rollback'">取消本次换号，返回原 QQ {{ confirmTargetQq }} 登录。旧账号数据和会员保留。</text><text v-if="confirmationKind !== 'rollback'" class="warning">目标 QQ：{{ confirmTargetQq }}。本设备旧 QQ 登录数据、消息、归档、缓存及独占媒体将被删除，不能恢复。设备身份、会员和订单保留。</text>
      <text class="hint">尚未发起换号。点击取消不执行任何删除。</text>
      <div class="row"><div class="btn" @click="cancelInlineConfirmation"><text class="btn-txt">取消，不更换</text></div><div class="btn primary" @click="acceptInlineConfirmation"><text class="btn-txt">{{ confirmationKind === 'rollback' ? '确认返回原账号' : '确认删除并换号' }}</text></div></div>
    </scroller>
  </div>
</template>
<script>
import { openKeyboard } from '../../../res/base.js';
import { loadHostModules, pageBridge, DEVICE_TOKEN_KEY, readStored, serverBaseUrl, confirmWith, createAccountClient, healDeviceCredential, readIdentityStored } from '../../../res/qq-account.js';
import { createQqSwitchClient, DecideQqSwitchStep } from '../../../res/qq-switch.js';
import { createQqNativeCleanupProvider, configureQqChatStore, stopQqRuntime } from '../../../res/qq-native-cleanup.js';
import { makeQrDataUrlAsync } from '../../../res/qr_async.js';
function pageRawBridge() {
  try { return require('bridge'); } catch (_) {}
  try { if (typeof bridge !== 'undefined') return bridge; } catch (_) {}
  return null;
}
export default {
  // Main thread injects a verified purge hook; absence fails closed.
  props: { performLocalCleanup: { type: Function, default: null }, cleanupReady: { type: Boolean, default: false } },
  data: function () { return { confirmationKind: 'switch', inlineConfirmationVisible: false, confirmTargetQq: '', cleanupError: '', nativeCleanup: null, nativeCleanupVerified: false, nativeBinding: null, operation: null, ready: false, busy: false, confirming: false, hidden: false, timer: null, confirmTimer: null, Fetch: null, Dbase: null, Modal: null, api: null, targetQq: '', mode: 'official', customMode: 'forward', endpoint: '', token: '', password: '', passwordConfirm: '', qrImage: '', qrValue: '', qrIdentity: '', qrChangedAt: 0, qrRefreshAt: 0, reverseUrl: '', requestId: '', notice: '正在恢复操作状态…' }; },
  computed: {
    localCleanupReady: function () { return (this.cleanupReady === true && typeof this.performLocalCleanup === 'function') || (this.nativeCleanupVerified === true && this.nativeCleanup && typeof this.nativeCleanup.cleanup === 'function'); },
    step: function () { return this.ready ? DecideQqSwitchStep(this.operation) : 'switch_progress'; },
    cleanupText: function () { return JSON.stringify(this.operation && this.operation.cleanupProgress || {}); },
  },
  mounted: function () {
    var self = this;
    this.timer = setTimeout(async function () {
      if (self.hidden) return;
      var modules = loadHostModules([pageRawBridge(), pageBridge(self), self, self.$page, self.$bridge, (typeof $falcon !== 'undefined' && $falcon)]);
      self.Fetch = modules && modules.Fetch; self.Dbase = modules && modules.Dbase; self.Modal = modules && modules.Modal;
      try {
        if (modules && modules.hydrate) await modules.hydrate([DEVICE_TOKEN_KEY, 'ob_ws_config', 'ob_account_session']);
        self.api = createQqSwitchClient({ fetchModule: self.Fetch, baseUrl: serverBaseUrl(self.Dbase), deviceToken: readIdentityStored(self.Dbase, modules.Native, DEVICE_TOKEN_KEY),
          onCredentialStale: function () { return healDeviceCredential({ client: createAccountClient({ fetchModule: self.Fetch, baseUrl: serverBaseUrl(self.Dbase) }), dbase: self.Dbase, nativeStore: modules.Native, shell: modules.Shell }); },
        });
        var session = readStored(self.Dbase, 'ob_account_session') || {};
        var connection = readStored(self.Dbase, 'ob_ws_config') || {};
        self.nativeBinding = { accountId: session.accountId, qqUin: session.qqUin, instanceId: connection.instanceId };
        self.nativeCleanup = createQqNativeCleanupProvider({ dbase: self.Dbase, nativeStore: modules.Native });
        try { var current = await self.api.get(); self.apply(current); self.nativeBinding = await self.resolveCleanupBinding(); await configureQqChatStore({ dbase: self.Dbase, nativeStore: modules.Native, binding: self.nativeBinding }); await self.nativeCleanup.verify(self.nativeBinding); self.nativeCleanupVerified = true; } catch (error) { self.nativeCleanupVerified = false; var code = String(error && (error.code || error.message) || ''); self.cleanupError = /^(QQ_|SCOPE_)[A-Z0-9_]+$/.test(code) ? code : 'QQ_CLEANUP_PREFLIGHT_FAILED'; }
        await self.refresh();
      } catch (_) { self.notice = '设备或网络模块不可用，无法恢复换号操作'; }
    }, 300);
  },


  beforeDestroy: function () { this.hidden = true; clearTimeout(this.timer); clearTimeout(this.confirmTimer); this.clearSecrets(); },
  methods: {
    onHide: function () { this.hidden = true; this.cancelInlineConfirmation(); clearTimeout(this.timer); this.clearSecrets(); },
    onShow: function () { this.hidden = false; if (this.api) this.refresh(); },
    openInlineConfirmation: function (target, action, kind) {
      this.confirmationKind = kind || 'switch';
      clearTimeout(this.confirmTimer); this.confirming = true; this.confirmTargetQq = target;
      this._inlineConfirmAction = action; this.inlineConfirmationVisible = true;
      var self = this; this.confirmTimer = setTimeout(function () { self.cancelInlineConfirmation(); }, 120000);
      this.notice = '请在页面内确认不可逆删除；尚未发起换号';
    },
    cancelInlineConfirmation: function () {
      clearTimeout(this.confirmTimer); this._inlineConfirmAction = null; this.inlineConfirmationVisible = false;
      this.confirming = false; this.confirmTargetQq = '';
    },
    acceptInlineConfirmation: function () {
      if (!this.inlineConfirmationVisible || !this.confirming || this.hidden || this.busy) return;
      var action = this._inlineConfirmAction; this.cancelInlineConfirmation();
      if (typeof action === 'function') action();
    },
    resolveCleanupBinding: async function () {
      var binding = this.nativeBinding || {};
      if (binding.accountId && binding.qqUin && binding.instanceId) return binding;
      if (!binding.accountId || !binding.qqUin || this.operation) throw new Error('QQ_BINDING_INCOMPLETE');
      var result = await this.api.instanceStatus(); var instance = result && result.instance;
      if (!instance || !instance.id) throw new Error('QQ_BINDING_INCOMPLETE');
      if (String(instance.accountQqUin || '') !== String(binding.qqUin)) throw new Error('QQ_BINDING_MISMATCH');
      return { accountId: binding.accountId, qqUin: String(binding.qqUin), instanceId: String(instance.id) };
    },
    clearSecrets: function () { this.password = ''; this.passwordConfirm = ''; this.token = ''; this.reverseUrl = ''; },
    setMode: function (mode) { if (!this.busy && !this.confirming) this.mode = mode; },
    edit: async function (field) { if (this.busy || this.confirming) return; try { var value = await openKeyboard(this[field] || ''); if (!this.hidden && value !== null && value !== undefined) this[field] = String(value); } catch (_) { this.notice = '键盘不可用'; } },
    apply: function (payload) { if (!payload || !Object.prototype.hasOwnProperty.call(payload, 'operation')) throw new Error('缺少操作状态'); this.operation = payload.operation; this.ready = true; if (this.operation) this.requestId = ''; },
    schedule: function () { clearTimeout(this.timer); if (!this.hidden && this.operation && ['preparing', 'waiting_identity', 'cleaning_old_data'].indexOf(this.operation.status) >= 0) { var self = this; this.timer = setTimeout(function () { self.refresh(); }, 2500); } },
    refreshQr: async function () {
      if (this.busy || this.hidden || !this.operation || this.operation.status !== 'waiting_identity' || this.operation.mode !== 'official') return;
      this.qrRefreshAt = Date.now(); var self = this;
      await this.submit(async function () { return self.api.refreshQr(self.operation.id); });
      if (!this.hidden) await this.refresh();
    },
    refresh: async function () {
      if (this.busy || !this.api || this.hidden) return;
      this.busy = true;
      try {
        this.apply(await this.api.get()); this.notice = '';
        if (this.operation && this.operation.status === 'waiting_identity' && this.operation.mode === 'official') {
          var identity = this.operation.id + ':' + this.operation.newInstanceId;
          if (this.qrIdentity !== identity) { this.qrImage = ''; this.qrValue = ''; this.qrIdentity = identity; }
          var status = this.operation.stage === 'reset_wrong_login' ? {instance:{}} : (this.operation.qrValue || this.operation.qrImage) ? {instance:{id:this.operation.newInstanceId,qrcode:this.operation.qrValue || this.operation.qrImage}} : await this.api.instanceStatus(); var instance = status.instance || {};
          if (this.operation.stage === 'reset_wrong_login') { this.qrImage = ''; this.qrValue = ''; }
          if (instance.id === this.operation.newInstanceId && instance.qrcode) {
            var value = typeof instance.qrcode === 'string' ? instance.qrcode : instance.qrcode.url || instance.qrcode.qrcode || '';
            if (value && (value !== this.qrValue || !this.qrImage)) {
              var image = value;
              if (!/^data:image\//i.test(value)) { var qr = await makeQrDataUrlAsync(value, { errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6 }); image = qr && qr.dataUrl || ''; }
              if (!this.hidden && this.qrIdentity === identity && image) { this.qrImage = image; this.qrValue = value; this.qrChangedAt = Date.now(); }
            }
          }
        }
        else { this.qrImage = ''; this.qrValue = ''; this.qrIdentity = ''; }
        if (this.operation && this.operation.status === 'cleaning_old_data' && !this.performLocalCleanup) this.notice = '尚未接入真实本地清理，无法完成换号；不会发送 cleanup_ack';
      } catch (error) { this.notice = error.code || '恢复失败，请刷新；不会开始新的换号操作'; }
      finally { this.busy = false; this.schedule(); }
      // Proactive renewal interval, not a claim about upstream QR expiry time.
      if (!this.hidden && this.qrChangedAt && Date.now() - Math.max(this.qrChangedAt, this.qrRefreshAt) >= 60000 && this.operation && this.operation.status === 'waiting_identity') await this.refreshQr();
    },
    begin: function () {
      if (!this.ready || this.busy || this.confirming || !this.api || ['switchconfirm', 'cancelled'].indexOf(this.step) < 0) return;
      if (!this.localCleanupReady) { this.notice = '本机清理能力未接入，暂不能发起换号'; return; }
      if (!/^\d{5,12}$/.test(this.targetQq)) { this.notice = '目标 QQ 必须是 5~12 位数字'; return; }
      var self = this; var targetQq = this.targetQq; var mode = this.mode;
      this.confirming = true;
      clearTimeout(this.confirmTimer);
      this.confirmTimer = setTimeout(function () { self.confirming = false; }, 10100);
      var confirmationOptions = { message: '不可逆删除：更换为 ' + targetQq + ' 后，本设备旧 QQ 登录数据、消息、归档、缓存及独占媒体不保留。确认继续？', okTitle: '确认删除并换号', cancelTitle: '取消' };
      var onConfirmed = function () {
        self.confirming = false;
        if (self.hidden || self.busy) return;
        if (!self.localCleanupReady) { self.notice = '本机清理能力未接入，暂不能发起换号'; return; }
        if (!self.requestId) self.requestId = 'qqswitch-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
        self.submit(async function () {
          if (self.nativeCleanupVerified) await self.nativeCleanup.verify(self.nativeBinding);
          var payload = await self.api.begin({ targetQq: targetQq, mode: mode, requestId: self.requestId, confirm: true });
          var op = payload.operation;
          if (op) { self.Dbase.write('qq_switch_fence', { active: true, operationId: op.id, oldScopeId: op.oldScopeId }); if (typeof self.Dbase.flush === 'function') await self.Dbase.flush(); await stopQqRuntime(op.oldScopeId); }
          return payload;
        });
      };
      var shown = confirmWith(this.Modal, confirmationOptions, onConfirmed);
      if (!shown) { this.openInlineConfirmation(targetQq, onConfirmed); }
    },
    submit: async function (action) {
      if (this.busy || this.hidden) return; this.busy = true;
      try { this.apply(await action()); this.notice = ''; }
      catch (error) { this.notice = error.code || error.message || '操作失败，请刷新状态'; }
      finally { this.busy = false; this.schedule(); }
    },
    rollback: function () {
      if (this.busy || this.hidden || this.confirming || !this.operation || !this.operation.canRollback) return;
      var self = this; var id = this.operation.id;
      var action = function () {
        self.confirming = false;
        if (self.hidden || !self.operation || self.operation.id !== id || !self.operation.canRollback) return;
        self.submit(async function () {
          var result = await self.api.rollback(id);
          if (result.operation && result.operation.status === 'cancelled' && result.operation.stage === 'rolled_back') {
            self.Dbase.write('qq_switch_fence', null);
            self.Dbase.write('ob_ws_config', null);
            self.Dbase.write('ob_account_session', null);
            if (typeof self.Dbase.flush === 'function') await self.Dbase.flush();
            try { if (typeof $falcon !== 'undefined' && $falcon.navTo) $falcon.navTo('apps_qqbot_entry'); } catch (_) {}
          }
          return result;
        });
      };
      this.confirming = true;
      if (!confirmWith(this.Modal, {message:'取消本次换号并返回原 QQ ' + this.operation.fromQq + ' 登录？仅停止本次新实例，旧账号数据和会员保留。',okTitle:'返回原账号',cancelTitle:'继续换号'},action)) {
        this.openInlineConfirmation(this.operation.fromQq, action, 'rollback');
      }
    },
    retry: function () { if (this.operation && this.operation.canRetry) { var self = this; this.submit(function () { return self.api.retry(self.operation.id); }); } },
    cancel: function () { if (this.operation && this.operation.canCancel && this.operation.status !== 'cleaning_old_data') { var self = this; this.submit(function () { return self.api.cancel(self.operation.id); }); } },
    submitCredentials: function () {
      if (this.step !== 'switch_credentials' || this.busy) return;
      if (!this.password || this.password !== this.passwordConfirm) { this.notice = '两次本站密码必须一致且不为空'; return; }
      var self = this; var credentials = { password: this.password, passwordConfirm: this.passwordConfirm };
      this.password = ''; this.passwordConfirm = '';
      this.submit(function () { return self.api.credentials(self.operation.id, credentials); });
    },
    submitCustom: function () {
      if (this.step !== 'switch_custom' || this.busy) return;
      var self = this; var config = { mode: this.customMode, endpoint: this.endpoint, token: this.token }; this.token = '';
      this.submit(async function () {
        var payload = await self.api.custom(self.operation.id, config);
        var channel = payload.channel || {};
        // Match the existing custom page channel envelope, keep issuedToken memory-only.
        if (!self.hidden && config.mode === 'reverse' && channel.reverseWsUrl && payload.issuedToken) self.reverseUrl = channel.reverseWsUrl + (channel.reverseWsUrl.indexOf('?') >= 0 ? '&' : '?') + 'access_token=' + encodeURIComponent(payload.issuedToken);
        return payload;
      });
    },
    cleanup: function () { if (this.step !== 'switch_cleaning' || this.busy) return; var self = this; this.submit(function () { return self.api.cleanup(self.operation, self.performLocalCleanup || (self.nativeCleanup && function (op) { return self.nativeCleanup.cleanup(op); })); }); },
    goBack: function () { try { if (typeof $falcon !== 'undefined' && $falcon.navBack) { $falcon.navBack(); return; } } catch (_) {} try { var nav = typeof weex !== 'undefined' && weex.requireModule && weex.requireModule('navigator'); if (nav && nav.push) { nav.push({ url: 'apps_qqbot_panel' }); return; } } catch (_) {} this.notice = '无法返回，请从桌面重新进入'; },
  },
};
</script>
<style>
.page { flex: 1; background-color: #1c1c1e; padding: 14px 18px; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.body { flex: 1; }
.warning { color: #ff9f0a; font-size: 13px; line-height: 19px; margin-top: 12px; }
.notice { color: #ff9f0a; font-size: 12px; margin-top: 10px; }
.hint { color: #aeaeb2; font-size: 12px; line-height: 18px; margin-top: 10px; }
.field { padding: 12px; margin-top: 10px; border-radius: 9px; background-color: #2c2c2e; }
.label { color: #8e8e93; font-size: 11px; }
.value { color: #f2f2f7; font-size: 13px; margin-top: 6px; }
.row { flex-direction: row; flex-wrap: wrap; margin-top: 10px; }
.btn { padding: 10px 14px; margin-right: 8px; margin-top: 8px; border-radius: 9px; background-color: #3a3a3c; }
.primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; }
.qr { width: 200px; height: 200px; margin-top: 12px; }
</style>


