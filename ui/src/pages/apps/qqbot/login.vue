<template>
  <div class="page">
    <div class="top">
      <text class="title">登录账号</text>
      <div class="top-actions"><div class="top-btn" @click="logout"><text class="top-btn-txt">退出登录</text></div><div class="top-btn" @click="goBack"><text class="top-btn-txt">稍后</text></div></div>
    </div>
    <scroller class="body" scroll-direction="vertical" show-scrollbar="false">
      <div class="form-card">
        <div class="field" @click="editQq">
          <text class="field-label">QQ号</text>
          <text :class="qq ? 'field-value' : 'field-placeholder'">{{ qq || '点击输入 QQ 号' }}</text>
        </div>
        <div class="field" @click="editPassword">
          <text class="field-label">密码</text>
          <text :class="password ? 'field-value' : 'field-placeholder'">{{ passwordMask || '点击输入密码' }}</text>
        </div>
        <div class="field" @click="editCustomWs">
          <text class="field-label">自定义连接</text>
          <text :class="customSaved ? 'field-value' : 'field-placeholder'">{{ customSaved || '自建 OneBot 地址，可不用账号' }}</text>
        </div>
        <div class="row">
          <div class="btn btn-primary" @click="submit"><text class="btn-txt">{{ busy ? '登录中…' : '登录 / 注册' }}</text></div>
          <div class="btn" @click="goShop"><text class="btn-txt">购买会员</text></div>
          <div class="btn" @click="showConnDiag"><text class="btn-txt">连接诊断</text></div>
        </div>
        <div v-if="diagLines.length" class="diag-box">
          <text class="diag-line" v-for="(line, i) in diagLines" :key="'diag'+i">{{ line }}</text>
          <div v-if="nativeWsUrl" class="btn btn-primary diag-fix-btn" @click="adoptNativeConnection"><text class="btn-txt">用原生连接修复并进入聊天</text></div>
          <text class="diag-tip">把上面各行读给客服对照排查</text>
        </div>
        <text class="info-text">{{ statusText }}</text>
        <text class="info-warn" v-if="notice">{{ notice }}</text>
        <text class="info-hint">自定义连接：自建 OneBot 服务（如 napcat）填 ws:// 地址与访问令牌直连，无需账号；已登录账号时账号连接优先。</text>
        <text class="info-hint">账号就是 QQ 号：第一次登录会自动注册，会员充到这个 QQ 号上，同一 QQ 的多台设备共用会员。登录成功后还需要用同一个 QQ 登录笔上 QQ 才能聊天。</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';
import {
  DEVICE_IDENTITY_KEY,
  DEVICE_TOKEN_KEY,
  createAccountClient,
  hasUsableStoredConnection,
  hasWritableStore,
  isOwnServerUrl,
  loadHostModules,
  persistQqLoginResult,
  readStored,
  readHardwareSerial,
  resolveDeviceIdentity,
  serverBaseUrl,
  toastWith,
  writeStored,
  clearLocalQqSession,
  confirmLogout,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_login',
  data: function () {
    return {
      Fetch: null, Dbase: null, Shell: null, Modal: null,
      baseUrl: '', deviceId: '', credential: '', identity: null,
      qq: '', password: '', statusText: '正在准备登录…', notice: '', busy: false, opened: false,
      customSaved: '',
      diagLines: [],
      nativeWsUrl: '',
      nativeWsToken: '',
      startupTimer: null,
    };
  },
  computed: {
    passwordMask: function () {
      var length = String(this.password || '').length;
      var out = '';
      for (var index = 0; index < length; index += 1) out += '•';
      return out;
    },
  },
  mounted: function () {
    var self = this;
    this.startupTimer = setTimeout(function () {
      self.startupTimer = null;
      if (self.opened) return;
      self.start();
    }, 300);
  },
  beforeDestroy: function () {
    if (this.startupTimer) { clearTimeout(this.startupTimer); this.startupTimer = null; }
  },
  methods: {
    toast: function (msg) { toastWith(this.Modal, msg); },
    logout: function () { confirmLogout(this.Modal, function () { clearLocalQqSession(this.Dbase); this.navTo('apps_qqbot_login'); }.bind(this)); },
    goBack: function () { this.navTo('apps_qqbot_entry'); },
    goShop: function () { this.navTo('apps_qqbot_shop'); },
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo(route, { from: 'apps_qqbot_login' });
    },
    client: function () {
      return createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl });
    },
    // 宿主键盘：QQ号用数字键盘，密码用掩码键盘（keyboard.vue 的 inputMode）。
    callKeyboard: function (initial, options, done) {
      openKeyboard(initial || '', options || {}).then(function (value) { done(value); })
        .catch(function () { done(null); });
    },
    editQq: function () {
      var self = this;
      this.callKeyboard(this.qq, { loadOptions: { inputMode: 'number' } }, function (value) {
        if (value === null || value === undefined) return;
        self.qq = String(value).replace(/\D/g, '').slice(0, 12);
      });
    },
    editPassword: function () {
      var self = this;
      this.callKeyboard('', { loadOptions: { inputMode: 'password' } }, function (value) {
        if (value === null || value === undefined) return;
        self.password = String(value);
      });
    },
    async start() {
      var modules = loadHostModules((typeof $falcon !== 'undefined' && $falcon) || resolvePageBridge(this) || this);
      if (!modules || !modules.Fetch) { this.statusText = '宿主网络模块不可用'; return; }
      if (modules.hydrate) await modules.hydrate([DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, 'ob_account_session', 'ob_ws_config']);
      if (!hasWritableStore(modules.Dbase)) {
        this.statusText = '宿主存储模块不可用，无法保存登录状态';
        return;
      }
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Shell = modules.Shell; this.Modal = modules.Modal;
      this.baseUrl = serverBaseUrl(this.Dbase);
      var stored = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
      this.identity = resolveDeviceIdentity(this.Dbase, readHardwareSerial(this.Shell));
      this.deviceId = String(stored.deviceId || '');
      this.credential = String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || '');
      // 已配置的自定义连接：仅展示真正的自定义 ws(s):// 地址（账号实例地址不算）
      var savedWs = readStored(this.Dbase, 'ob_ws_config') || {};
      if (savedWs && typeof savedWs.wsUrl === 'string' && /^wss?:\/\//i.test(savedWs.wsUrl)
          && !isOwnServerUrl(savedWs.wsUrl)) {
        this.customSaved = savedWs.wsUrl;
      }
      this.statusText = '请输入 QQ 号和密码（没有账号会自动注册）';
    },
    async submit() {
      if (this.busy) return;
      var qq = String(this.qq || '').replace(/\D/g, '');
      if (!/^\d{5,12}$/.test(qq)) { this.statusText = '请输入 5-12 位数字的 QQ 号'; return; }
      if (String(this.password || '').length < 6) { this.statusText = '密码至少 6 位'; return; }
      if (!this.Dbase || !this.Fetch) { this.statusText = '宿主模块未就绪，请稍后重试'; return; }
      this.busy = true;
      this.notice = '';
      this.statusText = '正在登录并登记设备…';
      try {
        var identity = this.identity || resolveDeviceIdentity(this.Dbase, readHardwareSerial(this.Shell));
        this.identity = identity;
        var result = await this.client().qqPasswordLogin({
          qq: qq,
          password: String(this.password || ''),
          serial: String(identity.serial || ''),
          connectionId: String(identity.connectionId || ''),
          appVersion: 'loliapp',
        });
        var saved = persistQqLoginResult(this.Dbase, result, identity, this.baseUrl);
        if (saved.valid === false || !saved.deviceId || !saved.account.qqUin || !saved.sessionToken) {
          this.statusText = saved.errorCode === 'LOCAL_STORAGE_UNAVAILABLE'
            ? '宿主存储模块不可用，无法保存登录状态'
            : '登录返回信息不完整，请重试';
          return;
        }
        if (this.Dbase && typeof this.Dbase.flush === 'function') await this.Dbase.flush();
        this.deviceId = saved.deviceId;
        this.credential = saved.deviceToken || this.credential;
        // 新设备在购买会员前只有 bootstrapToken；授权接口会返回 401，
        // 不应让用户等待一次无意义的网络超时。支付成功后由购买页换取设备令牌。
        if (saved.deviceToken) await this.refreshDeviceToken();
        var subscription = result && result.subscription || null;
        var warnings = result && result.warnings || [];
        this.statusText = subscription && subscription.authorized
          ? '登录成功，会员有效，正在进入下一步…'
          : '登录成功，正在进入下一步…';
        this.notice = warnings.length ? '这个 QQ 已在另一台设备上登录：会员共用，两边会互相挤下线。' : '';
        this.password = '';
        this.finish();
      } catch (error) {
        var code = String(error && error.code || '');
        if (code === 'QQ_PASSWORD_MISMATCH') this.statusText = 'QQ号或密码不正确';
        else if (code === 'QQ_PASSWORD_INVALID') this.statusText = '密码长度需为 6-64 位';
        else if (code === 'QQ_NUMBER_INVALID') this.statusText = 'QQ号需为 5-12 位数字';
        else if (code === 'ACCOUNT_DISABLED') this.statusText = '这个账号已被禁用，请联系管理员';
        else if (code === 'ACCOUNT_SESSION_INVALID' || code === 'ACCOUNT_REQUIRED') this.statusText = '登录状态异常，请重试';
        else this.statusText = '登录失败：' + ((error && error.message) || '请检查网络后重试');
      } finally {
        this.busy = false;
      }
    },
    // 支付完成后设备会被服务端激活；这里补一次设备令牌，供实例通道连接使用。
    async refreshDeviceToken() {
      var stored = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
      var bootstrapToken = String(stored.bootstrapToken || '');
      if (!bootstrapToken) return '';
      try {
        var issued = await createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl }).issueDeviceToken(this.deviceId, bootstrapToken);
        if (issued && issued.token) { writeStored(this.Dbase, DEVICE_TOKEN_KEY, issued.token); this.credential = issued.token; return issued.token; }
      } catch (_) { /* 未激活时继续用购买令牌 */ }
      return '';
    },
    finish: function () {
      var self = this;
      if (this.opened) return;
      this.opened = true;
      setTimeout(function () { self.navTo('apps_qqbot_entry'); }, 600);
    },
    // ===== 自定义 WebSocket 登录（自建 OneBot 服务，不走账号体系）=====
    // 连接诊断：Falcon storage 与原生 Dbase 是两条独立通道，固件上各存一份。
    // 灵动岛通知说明配置存在某条通道里——分开查，看哪条有数据，照读给客服。
    showConnDiag: function () {
      if (!this.Dbase) { this.statusText = '存储模块未就绪，请稍后'; return; }
      try {
        var readNative = (typeof this.Dbase.readNative === 'function') ? this.Dbase.readNative : null;
        var cfgF = readStored(this.Dbase, 'ob_ws_config') || {};
        var cfgN = readNative ? (readNative('ob_ws_config') || {}) : null;
        var urlF = String((cfgF && cfgF.wsUrl) || '');
        var urlN = cfgN ? String(cfgN.wsUrl || '') : '';
        var nativeBg = readNative ? readNative('ob_background_mode') : null;
        var usable = hasUsableStoredConnection(this.Dbase);
        var short = function (u) { return u ? (u.length > 40 ? u.slice(0, 37) + '…' : u) : '（空）'; };
        var lines = [
          'v=1.14.45  usable=' + usable,
          'Falcon通道 wsUrl=' + short(urlF),
          '原生通道 wsUrl=' + (readNative ? short(urlN) : '（无此通道）'),
          '原生 wsToken=' + (cfgN && cfgN.wsToken ? '有' : '无') + '  原生bgMode=' + (nativeBg === true ? '开' : '关/空')
        ];
        if (urlN && !urlF) {
          lines.push('→ 配置在原生通道，Falcon 是空的，点「用原生连接修复」');
        }
        this.diagLines = lines;
        this.nativeWsUrl = urlN;
        this.nativeWsToken = cfgN && cfgN.wsToken ? String(cfgN.wsToken) : '';
        this.statusText = (urlF || urlN) ? '检测到连接配置' : '两条通道都没读到连接配置';
      } catch (e) {
        this.diagLines = ['诊断读取失败: ' + ((e && e.message) || e)];
      }
    },
    // 原生通道有配置而 Falcon 空时，把它写回（compose 写入会先走 Falcon），
    // 让前台各页基于 Falcon 的判定也能读到，消除「后台连着前台说没连接」。
    adoptNativeConnection: async function () {
      if (!this.nativeWsUrl || !/^wss?:\/\//i.test(this.nativeWsUrl)) {
        this.statusText = '原生通道没有可用地址'; return;
      }
      if (!writeStored(this.Dbase, 'ob_ws_config', { wsUrl: this.nativeWsUrl, wsToken: this.nativeWsToken })) {
        this.statusText = '存储模块不可用，无法写入'; return;
      }
      if (typeof this.Dbase.flush === 'function') { try { await this.Dbase.flush(); } catch (_) {} }
      this.statusText = '已采用原生连接，正在进入聊天…';
      var self = this;
      setTimeout(function () {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
          $falcon.navTo('apps_qqbot', { relayApply: 1, relayAt: Date.now() });
        }
      }, 400);
    },
    // 键盘两步：地址 → 访问令牌（可空）；任一步取消即整体放弃（promptSeries 惯例）
    editCustomWs: function () {
      var self = this;
      if (!this.Dbase) { this.statusText = '正在初始化，请稍候再试'; return; }
      this.callKeyboard(this.customSaved || '', {}, function (value) {
        if (value === null || value === undefined) return;
        var url = String(value).trim();
        if (!/^wss?:\/\//i.test(url)) { self.statusText = '地址需以 ws:// 或 wss:// 开头'; return; }
        self.callKeyboard('', {}, function (tokenValue) {
          if (tokenValue === null || tokenValue === undefined) return;
          self.applyCustomConnection(url, String(tokenValue).trim());
        });
      });
    },
    applyCustomConnection: async function (url, token) {
      if (!writeStored(this.Dbase, 'ob_ws_config', { wsUrl: url, wsToken: token })) {
        this.statusText = '宿主存储模块不可用，无法保存连接';
        return;
      }
      if (typeof this.Dbase.flush === 'function') { try { await this.Dbase.flush(); } catch (_) {} }
      this.customSaved = url;
      this.statusText = '已保存自定义连接，正在进入聊天…';
      var self = this;
      setTimeout(function () {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
          // relayApply：聊天页 onOptions/onShow 消费后立即用新配置重连
          // （applyRelayConnectionFromPanel 无账号配置时回落 ob_ws_config）
          $falcon.navTo('apps_qqbot', { relayApply: 1, relayAt: Date.now() });
        }
      }, 500);
    },
  },
};

function resolvePageBridge(page) {
  var candidate = null;
  if (!candidate) {
    try { if (page && page.$falcon) candidate = page.$falcon; } catch (_) {}
  }
  if (!candidate) {
    try { if (typeof require === 'function') candidate = require('bridge'); } catch (_) {}
  }
  if (!candidate) {
    try { if (typeof bridge !== 'undefined' && bridge) candidate = bridge; } catch (_) {}
  }
  if (!candidate) {
    try { if (page && page.$page) candidate = page.$page; } catch (_) {}
  }
  if (!candidate) {
    try { if (page && page.$_page) candidate = page.$_page; } catch (_) {}
  }
  if (!candidate) {
    try { if (page && page.$bridge) candidate = page.$bridge; } catch (_) {}
  }
  if (!candidate) {
    try { if (page && page.bridge) candidate = page.bridge; } catch (_) {}
  }
  return candidate;
}
</script>

<style>
.page { flex: 1; background-color: #1c1c1e; padding: 16px 20px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.top-actions { flex-direction: row; align-items: center; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.top-btn { height: 30px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.top-btn-txt { color: #f2f2f7; font-size: 12px; }
.body { flex: 1; padding-top: 10px; }
.form-card { width: 100%; }
.field { height: 46px; margin-bottom: 10px; padding-left: 14px; padding-right: 14px; border-radius: 10px; background-color: #2c2c2e; flex-direction: row; align-items: center; justify-content: space-between; }
.field-label { color: #8e8e93; font-size: 12px; }
.field-value { color: #f2f2f7; font-size: 15px; }
.field-placeholder { color: #636366; font-size: 14px; }
.info-text { margin-top: 8px; color: #f2f2f7; font-size: 14px; line-height: 20px; }
.info-warn { margin-top: 6px; color: #ff9f0a; font-size: 11px; line-height: 16px; }
.row { flex-direction: row; margin-top: 14px; }
.btn { height: 34px; margin-right: 8px; padding-left: 14px; padding-right: 14px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.info-hint { margin-top: 12px; color: #8e8e93; font-size: 11px; line-height: 16px; }
.diag-box { margin-top: 14px; padding: 12px; border-radius: 10px; background-color: #1c1c1e; border-width: 1px; border-color: #3a3a3c; }
.diag-line { color: #d1d1d6; font-size: 11px; line-height: 17px; flex-wrap: wrap; }
.diag-tip { margin-top: 8px; color: #0a84ff; font-size: 10px; }
.diag-fix-btn { margin-top: 10px; }
.btn:active { opacity: .75; }
</style>
