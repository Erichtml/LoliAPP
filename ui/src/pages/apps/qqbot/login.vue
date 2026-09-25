<template>
  <div class="page">
    <div class="top">
      <text class="title">登录账号</text>
      <div class="top-actions"><div class="top-btn" @click="logout"><text class="top-btn-txt">退出登录</text></div><div class="top-btn" @click="goBack"><text class="top-btn-txt">稍后</text></div></div>
    </div>
    <div class="body">
      <div class="form-card">
        <div class="field" @click="editQq">
          <text class="field-label">QQ号</text>
          <text :class="qq ? 'field-value' : 'field-placeholder'">{{ qq || '点击输入 QQ 号' }}</text>
        </div>
        <div class="field" @click="editPassword">
          <text class="field-label">密码</text>
          <text :class="password ? 'field-value' : 'field-placeholder'">{{ passwordMask || '点击输入密码' }}</text>
        </div>
        <div class="row">
          <div class="btn btn-primary" @click="submit"><text class="btn-txt">{{ busy ? '登录中…' : '登录 / 注册' }}</text></div>
          <div class="btn" @click="goShop"><text class="btn-txt">购买会员</text></div>
        </div>
        <text class="info-text">{{ statusText }}</text>
        <text class="info-warn" v-if="notice">{{ notice }}</text>
        <text class="info-hint">账号就是 QQ 号：第一次登录会自动注册，会员充到这个 QQ 号上，同一 QQ 的多台设备共用会员。登录成功后还需要用同一个 QQ 登录笔上 QQ 才能聊天。</text>
      </div>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';
import {
  DEVICE_IDENTITY_KEY,
  DEVICE_TOKEN_KEY,
  createAccountClient,
  hasWritableStore,
  loadHostModules,
  pageBridge,
  persistQqLoginResult,
  readStored,
  readHardwareSerial,
  resolveDeviceIdentity,
  serverBaseUrl,
  toastWith,
  writeStored,
  writeIdentityStored,
  clearLocalQqSession,
  confirmLogout,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_login',
  data: function () {
    return {
      Fetch: null, Dbase: null, Shell: null, Modal: null, Native: null,
      baseUrl: '', deviceId: '', credential: '', identity: null,
      qq: '', password: '', statusText: '正在准备登录…', notice: '', busy: false, opened: false,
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
      var modules = loadHostModules(pageRawBridge() || pageBridge(this) || (typeof $falcon !== 'undefined' && $falcon) || resolvePageBridge(this) || this);
      if (!modules || !modules.Fetch) { this.statusText = '宿主网络模块不可用'; return; }
      if (modules.hydrate) await modules.hydrate([DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, 'ob_account_session', 'ob_ws_config']);
      if (!hasWritableStore(modules.Dbase)) {
        this.statusText = '宿主存储模块不可用，无法保存登录状态';
        return;
      }
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Shell = modules.Shell; this.Modal = modules.Modal;
      this.Native = modules.Native || null;
      this.baseUrl = serverBaseUrl(this.Dbase);
      var stored = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
      // 2026-09-25：把 shell 与**原生 Dbase** 一起传进去 —— 身份会同时落三处：
      // Falcon 存储、原生 Dbase（/userdisk/loli/datas，清空存储也不丢）、以及
      // 存储之外的身份文件；否则会重新登记成"新设备"、实例绑定漂移（真机事故复盘）。
      var selfId = this;
      this.identity = resolveDeviceIdentity(this.Dbase, readHardwareSerial(this.Shell, function (source, value, extra) {
        try {
          writeStored(selfId.Dbase, 'ob_identity_serial_src', {
            source: String(source),
            value: String(value).slice(0, 40),
            hasShell: Boolean(extra && extra.hasShell),
            attempts: (extra && extra.attempts ? extra.attempts : []).slice(0, 8),
          });
        } catch (e) {}
      }), this.Shell, this.Native);
      this.deviceId = String(stored.deviceId || '');
      this.credential = String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || '');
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
        var identity = this.identity || resolveDeviceIdentity(this.Dbase, readHardwareSerial(this.Shell), this.Shell, this.Native);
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
        else if (code === 'DEVICE_QQ_MISMATCH') this.statusText = '这台设备已绑定其他 QQ，请使用原绑定 QQ 登录';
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
  },
};

// 页面作用域里取原生 bridge：require(bridge) 只在**页面**的 require 作用域里可用，
// 在 res/*.js 这种被 import 的资源模块作用域里拿不到（真机证据：native:false / shell:false）。
// 聊天页就是这么拿的，M.Shell（ffmpeg / 文件操作）与 M.Datas（原生 Dbase）都在它上面。
function pageWeexModule(name) {
  try {
    if (typeof weex !== 'undefined' && weex && typeof weex.requireModule === 'function') {
      var mod = weex.requireModule(name);
      if (mod) return mod;
    }
  } catch (e) {}
  return null;
}

// 原生模块名（`RimeRegisterModule` 注册）：Dbase / storage / Shell / Fetch / fetch / bridge。
var PAGE_BRIDGE_MODULE_NAMES = ["bridge", "Dbase", "dbase", "Datas", "datas", "Shell", "shell", "storage", "Fetch", "fetch"];

// 页面作用域里取原生 bridge。真机取证（2026-09-24）：
//   1.14.123：入口页 typeof require !== "function"、全局 bridge 不存在（via=no-require）；
//   1.14.124：weex.requireModule('Dbase'|'Datas'|'Shell'|'storage'|'Fetch') 全空；
// 但聊天页确实拿到了 M.Shell / M.Datas，而原生侧注册的模块里**有一个就叫 bridge**。
// 所以这里补上：① 记录 weex 到底在不在；② 把 bridge 这个名字也试一遍；③ 命中就用它当 bridge。
function pageRawBridge() {
  var out = null;
  var via = "none";
  try {
    if (typeof require === 'function') {
      var mod = require('bridge');
      if (mod) { out = mod; via = 'require'; } else { via = 'require-empty'; }
    } else { via = 'no-require'; }
  } catch (e) { via = 'require-threw:' + String((e && e.message) || e).slice(0, 24); }
  if (!out) { try { if (typeof bridge !== 'undefined' && bridge) { out = bridge; via = 'global'; } } catch (e) {} }
  var weexType = "none";
  var weexHasRequire = false;
  try { weexType = typeof weex; if (weexType !== 'undefined' && weex && typeof weex.requireModule === 'function') weexHasRequire = true; } catch (e) { weexType = 'threw'; }
  var found = [];
  if (!out && weexHasRequire) {
    var probe = {};
    for (var i = 0; i < PAGE_BRIDGE_MODULE_NAMES.length; i += 1) {
      var name = PAGE_BRIDGE_MODULE_NAMES[i];
      var got = pageWeexModule(name);
      if (!got) continue;
      var shape = typeof got.read === "function" ? "read" : (typeof got.exec === "function" ? "exec" : (typeof got.fetch === "function" ? "fetch" : Object.keys(got || {}).slice(0, 6).join("+")));
      found.push(name + ":" + shape);
      probe[name] = got;
    }
    if (probe.bridge) { out = probe.bridge; via = "weex-bridge"; }
    else if (Object.keys(probe).length) { out = probe; via = "weex"; }
  }
  pageRawBridge.weexFound = found.join("|").slice(0, 200);
  pageRawBridge.weexType = weexType;
  pageRawBridge.weexHasRequire = weexHasRequire;
  var real = out && out.default ? out.default : out;
  pageRawBridge.lastVia = via;
  pageRawBridge.lastKeys = out ? Object.keys(out).join(String.fromCharCode(44)).slice(0, 160) : "";
  pageRawBridge.lastDatas = real ? typeof real.Datas : "none";
  pageRawBridge.lastDatasRead = real && real.Datas ? typeof real.Datas.read : "none";
  pageRawBridge.lastDbase = real ? typeof real.Dbase : "none";
  pageRawBridge.lastDbaseRead = real && real.Dbase ? typeof real.Dbase.read : "none";
  pageRawBridge.lastShell = real ? typeof real.Shell : "none";
  return out;
}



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
.btn:active { opacity: .75; }
</style>
