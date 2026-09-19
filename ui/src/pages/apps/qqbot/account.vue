<template>
  <div class="page">
    <div class="topbar">
      <div class="top-btn" @click="goBack"><text class="top-btn-txt">‹ 返回</text></div>
      <text class="title">QQ 账户连接</text>
      <div class="top-btn" @click="logout"><text class="top-btn-txt">退出账户</text></div>
    </div>

    <div class="body">
      <div class="login-card" v-if="!session">
        <text class="card-title">登录控制面账户</text>
        <div class="field" @click="editQq"><text class="field-label">QQ号</text><text class="field-value">{{ qq || '点击输入' }}</text></div>
        <div class="field" @click="editPassword"><text class="field-label">密码</text><text class="field-value">{{ passwordMask || '点击输入' }}</text></div>
        <div class="primary-btn" @click="login"><text class="primary-txt">{{ busy ? '登录中…' : '登录 / 注册' }}</text></div>
        <text class="hint">账户登录只用于获取你的实例连接；也可以返回 QQ 页面继续使用自定义 WebSocket。</text>
      </div>

      <div class="qr-card" v-if="session">
        <image v-if="qrImage" class="qr" :src="qrImage" resize="contain"></image>
        <div v-else class="qr-empty"><text class="qr-empty-txt">{{ stateText }}</text></div>
        <text class="qr-caption" v-if="qrImage">使用账号对应的手机 QQ 扫码</text>
      </div>

      <div class="status-card" v-if="session">
        <text class="card-title">{{ session.nickname || 'QQ账户' }}</text>
        <text class="line">QQ：{{ session.qqUin }}</text>
        <text class="line">实例：{{ instanceId || '尚未创建' }}</text>
        <text class="line">{{ stateText }}</text>
        <text class="warn" v-if="notice">{{ notice }}</text>
        <div class="actions">
          <div class="primary-btn action-btn" @click="deploy"><text class="primary-txt">{{ busy ? '处理中…' : '部署 / 刷新' }}</text></div>
          <div class="secondary-btn action-btn" @click="refresh"><text class="secondary-txt">刷新状态</text></div>
        </div>
      </div>
    </div>
    <text class="footer">{{ statusText }}</text>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';
import { makeQrDataUrlAsync } from '../../../res/qr_async.js';
import {
  QQ_ACCOUNT_BASE_URL, createAccountApi, ensureAccountDevice, readAccountSession,
  saveAccountLogin, accountCredential, saveAccountConnection, clearAccountSession,
  isAccountSessionExpired, accountQrImage
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_account',
  data: function () {
    return {
      Fetch: null, Dbase: null, Shell: null, modal: null,
      baseUrl: QQ_ACCOUNT_BASE_URL, session: null, identity: null,
      qq: '', password: '', busy: false, statusText: '正在初始化…',
      stateText: '尚未检查实例', notice: '', instanceId: '', qrValue: '', qrImage: '',
      pollTimer: null, opened: false
    };
  },
  computed: {
    passwordMask: function () {
      var out = '';
      for (var i = 0; i < String(this.password || '').length; i++) out += '•';
      return out;
    }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.initPage(); }, 300);
  },
  beforeDestroy: function () { this.stopPoll(); },
  methods: {
    initPage: function () {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      M = M && M.default ? M.default : M;
      if (M) {
        this.Fetch = M.Fetch || null;
        this.Dbase = M.Datas || M.Dbase || null;
        this.Shell = M.Shell || null;
      }
      try { this.modal = weex.requireModule('modal'); } catch (e2) {}
      if (!this.Fetch || !this.Dbase) { this.statusText = '设备网络或存储组件不可用'; return; }
      var serial = '';
      try { if (this.Shell && this.Shell.getWlan0Address) serial = this.Shell.getWlan0Address(); } catch (e3) {}
      this.identity = ensureAccountDevice(this.Dbase, serial);
      this.session = readAccountSession(this.Dbase);
      if (this.session && isAccountSessionExpired(this.session)) {
        this.logout();
        this.statusText = '账户登录已过期，请重新登录';
        return;
      }
      if (this.session) {
        this.statusText = '已恢复账户登录，正在检查实例';
        this.refresh();
      } else this.statusText = '请输入控制面账户信息';
    },
    toast: function (message) {
      try { if (this.modal && this.modal.toast) this.modal.toast({ message: String(message || ''), duration: 1.5 }); } catch (e) {}
    },
    goBack: function () {
      this.stopPoll();
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navBack === 'function') {
          var result = $falcon.navBack();
          if (result !== false) return;
        }
      } catch (e) {}
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
          return;
        }
      } catch (e2) {}
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        $falcon.navTo('apps_qqbot', { from: 'apps_qqbot_account_fallback' });
      }
    },
    editQq: function () {
      var self = this;
      openKeyboard(this.qq || '', { loadOptions: { inputMode: 'number' } }).then(function (value) {
        if (value !== null && value !== undefined) self.qq = String(value).replace(/\D/g, '').slice(0, 12);
      }).catch(function () {});
    },
    editPassword: function () {
      var self = this;
      openKeyboard('', { loadOptions: { inputMode: 'password' } }).then(function (value) {
        if (value !== null && value !== undefined) self.password = String(value);
      }).catch(function () {});
    },
    token: function () { return accountCredential(this.Dbase); },
    handleSessionError: function (error) {
      if (!this.session || !(isAccountSessionExpired(this.session) || Number(error && error.status) === 401)) return false;
      this.logout();
      this.statusText = '账户登录已过期，请重新登录';
      return true;
    },
    api: function () {
      var self = this;
      return createAccountApi(this.Fetch, this.baseUrl, function () {
        return (self.session && self.session.sessionToken) || self.token();
      });
    },
    login: function () {
      if (this.busy) return;
      var qq = String(this.qq || '').replace(/\D/g, '');
      if (!/^\d{5,12}$/.test(qq)) { this.statusText = '请输入正确的 QQ 号'; return; }
      if (String(this.password || '').length < 6 || String(this.password || '').length > 64) {
        this.statusText = '密码长度需为 6–64 位'; return;
      }
      var self = this;
      this.busy = true;
      this.statusText = '正在登录并登记设备…';
      this.api().passwordLogin({
        qq: qq, password: String(this.password),
        serial: this.identity.serial, connectionId: this.identity.connectionId, appVersion: 'loliapp'
      }).then(function (result) {
        if (result && result.data && typeof result.data === 'object') result = result.data;
        var saved = saveAccountLogin(self.Dbase, result, self.identity, self.baseUrl);
        if (!saved) throw new Error('登录返回缺少必要字段');
        self.session = saved.session;
        self.identity = saved.device;
        self.password = '';
        self.statusText = '登录成功，正在检查实例';
        self.refresh();
      }).catch(function (error) {
        var code = String(error && error.code || '');
        self.statusText = code === 'QQ_PASSWORD_MISMATCH' ? 'QQ号或密码不正确' : '登录失败：' + ((error && error.message) || '网络错误');
      }).then(function () { self.busy = false; });
    },
    logout: function () {
      this.stopPoll();
      clearAccountSession(this.Dbase);
      this.session = null; this.instanceId = ''; this.qrImage = ''; this.qrValue = '';
      this.stateText = '尚未登录'; this.statusText = '账户已退出；如有旧的自定义连接，已自动恢复';
    },
    deploy: function () {
      if (!this.session || this.busy) return;
      var self = this;
      this.busy = true; this.statusText = '正在准备 QQ 实例…';
      this.api().deployInstance().then(function (result) {
        if (result && result.data && typeof result.data === 'object') result = result.data;
        if (result && result.action === 'reset_login') self.notice = result.reason || '实例账号不一致，已清除旧登录态';
        var instance = result && result.instance || {};
        if (instance.id) self.instanceId = String(instance.id);
        return self.refresh();
      }).catch(function (error) {
        if (self.handleSessionError(error)) return;
        self.statusText = '部署失败：' + ((error && error.message) || '网络错误');
      }).then(function () { self.busy = false; });
    },
    refresh: function () {
      if (!this.session) return Promise.resolve();
      var self = this;
      this.stopPoll();
      return this.api().instanceStatus().then(function (payload) {
        if (payload && payload.data && typeof payload.data === 'object') payload = payload.data;
        var instance = payload && payload.instance || {};
        self.applyInstance(instance);
      }).catch(function (error) {
        if (self.handleSessionError(error)) return;
        self.statusText = '状态读取失败：' + ((error && error.message) || '网络错误');
      });
    },
    applyInstance: function (instance) {
      var state = String(instance.state || instance.status || 'not_deployed');
      if (instance.id) this.instanceId = String(instance.id);
      if (instance.matchesAccount === false) this.notice = '实例中的 QQ 与账户不一致，请重新扫码';
      if (instance.isLogin === true && instance.matchesAccount !== false) {
        var config = saveAccountConnection(this.Dbase, this.baseUrl, this.instanceId, this.token());
        if (!config) { this.statusText = '连接配置保存失败'; return; }
        this.stateText = 'QQ 已登录';
        this.statusText = '账户连接已保存，正在打开 QQ';
        this.openQq();
        return;
      }
      if (state === 'not_deployed') this.stateText = '尚未部署实例';
      else if (state === 'starting') this.stateText = '实例正在启动';
      else if (state === 'expired') this.stateText = '二维码已过期，请刷新';
      else if (state === 'failed') this.stateText = '实例失败：' + String(instance.loginError || '未知错误');
      else this.stateText = '请扫码登录 QQ';
      this.paintQr(instance.qrcode || '');
      if (state !== 'failed' && state !== 'not_deployed') this.schedulePoll();
    },
    paintQr: function (value) {
      var raw = String(value || '');
      if (!raw) { this.qrValue = ''; this.qrImage = ''; return; }
      if (raw === this.qrValue && this.qrImage) return;
      this.qrValue = raw;
      this.qrImage = '';
      var image = accountQrImage(raw);
      if (image) { this.qrImage = image; return; }
      var self = this;
      makeQrDataUrlAsync(raw, { errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6 })
        .then(function (result) { if (self.qrValue === raw) self.qrImage = result && result.dataUrl ? result.dataUrl : ''; })
        .catch(function () { if (self.qrValue === raw) self.qrImage = ''; });
    },
    schedulePoll: function () {
      var self = this;
      this.stopPoll();
      this.pollTimer = setTimeout(function () { self.pollTimer = null; self.refresh(); }, 4000);
    },
    stopPoll: function () { if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; } },
    openQq: function () {
      if (this.opened) return;
      this.opened = true;
      this.stopPoll();
      this.goBack();
    }
  }
};
</script>

<style>
.page { flex: 1; background-color: #15171b; padding: 12px 18px; }
.topbar { height: 38px; flex-direction: row; align-items: center; justify-content: space-between; }
.title { color: #f2f2f7; font-size: 18px; font-weight: 600; }
.top-btn { height: 28px; min-width: 72px; padding-left: 10px; padding-right: 10px; border-radius: 7px; background-color: #2c3036; align-items: center; justify-content: center; }
.top-btn-txt { color: #d8dce3; font-size: 12px; }
.body { flex: 1; flex-direction: row; align-items: center; justify-content: center; }
.login-card { width: 430px; padding: 14px; border-radius: 12px; background-color: #202329; }
.status-card { width: 430px; padding: 14px; border-radius: 12px; background-color: #202329; }
.status-card { margin-left: 18px; }
.card-title { color: #ffffff; font-size: 17px; font-weight: 600; margin-bottom: 10px; }
.field { height: 40px; margin-bottom: 9px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c3036; flex-direction: row; align-items: center; justify-content: space-between; }
.field-label { color: #aeb4be; font-size: 12px; }
.field-value { color: #ffffff; font-size: 13px; }
.primary-btn { height: 34px; border-radius: 8px; align-items: center; justify-content: center; }
.secondary-btn { height: 34px; border-radius: 8px; align-items: center; justify-content: center; }
.primary-btn { background-color: #2f6fe4; }
.secondary-btn { background-color: #353941; }
.primary-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.secondary-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.hint { color: #8f96a3; font-size: 11px; line-height: 16px; }
.footer { color: #8f96a3; font-size: 11px; line-height: 16px; }
.hint { margin-top: 9px; }
.footer { height: 18px; text-align: center; }
.qr-card { width: 188px; align-items: center; }
.qr { width: 176px; height: 176px; border-radius: 10px; background-color: #ffffff; }
.qr-empty { width: 176px; height: 176px; border-radius: 10px; background-color: #ffffff; }
.qr-empty { background-color: #202329; align-items: center; justify-content: center; padding: 12px; }
.qr-empty-txt { color: #aeb4be; font-size: 12px; text-align: center; }
.qr-caption { color: #8f96a3; font-size: 10px; margin-top: 5px; }
.line { color: #d8dce3; font-size: 13px; margin-top: 5px; }
.warn { color: #ffb020; font-size: 11px; margin-top: 7px; }
.actions { flex-direction: row; margin-top: 12px; }
.action-btn { flex: 1; margin-right: 8px; }
</style>
