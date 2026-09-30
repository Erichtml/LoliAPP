<template>
  <div class="page">
    <div class="top">
      <text class="title">{{ alreadySet ? '账号密码已设置' : '设置账号密码' }}</text>
      <div class="top-actions"><div class="top-btn" @click="goBack"><text class="top-btn-txt">返回</text></div></div>
    </div>
    <scroller class="body" scroll-direction="vertical" show-scrollbar="false">
      <!-- 已经设过本站密码（第二次/老用户点「官方部署」进来）：不再要求输密码，
           可直接继续去商店；想改密码再展开表单。主人 2026-09-25 踩坑：第一次设完没买就退，
           再点官方又被要求输一遍密码。 -->
      <div class="card" v-if="alreadySet">
        <text class="card-title">已设置（QQ {{ qq || '（未知）' }}）</text>
        <text class="card-sub">账号密码已经设过，不用重新输入。要继续进商店直接点「继续」；想改密码再点「修改账号密码」。</text>
        <div class="row">
          <div class="btn btn-primary" @click="continueToShop"><text class="btn-txt">继续</text></div>
          <div class="btn" @click="wantChange"><text class="btn-txt">修改账号密码</text></div>
        </div>
      </div>
      <div class="card" v-else>
        <text class="card-title">账号密码（登录用户网站用）</text>
        <text class="card-sub">填你的 QQ 号，并给用户网站设一个密码。之后用「QQ 号 + 这个密码」登录网站看会员、订单与发票。</text>

        <div class="field" @click="editQq">
          <text class="field-label">QQ 号</text>
          <text class="field-value">{{ qq || '点击填写（5~12 位数字）' }}</text>
        </div>
        <div class="field" @click="editPassword">
          <text class="field-label">设置密码</text>
          <text class="field-value">{{ passwordLabel }}</text>
        </div>
        <div class="field" @click="editConfirm">
          <text class="field-label">确认密码</text>
          <text class="field-value">{{ confirmLabel }}</text>
        </div>
        <text class="hint">这个密码只用于用户网站，和 QQ 密码无关；忘记密码可以回到这里重设。</text>

        <div class="row">
          <div class="btn btn-primary" @click="submit"><text class="btn-txt">{{ busy ? '正在保存…' : '保存并继续' }}</text></div>
        </div>
        <text class="info-warn" v-if="statusText">{{ statusText }}</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';
import {
  ACCOUNT_SESSION_KEY,
  createAccountClient,
  DEVICE_TOKEN_KEY,
  loadHostModules,
  pageBridge,
  readStored,
  serverBaseUrl,
} from '../../../res/qq-account.js';

// 页面作用域里取原生 bridge：静态 `require('bridge')` 才会被 Falcon 的模块解析接上
// （加 `typeof require === 'function'` 守卫反而会把可用路径挡掉 —— 2026-09-25 真机踩过）。
function pageRawBridge() {
  try { var mod = require('bridge'); if (mod) return mod; } catch (e) {}
  try { if (typeof bridge !== 'undefined' && bridge) return bridge; } catch (e) {}
  return null;
}

const SIGNUP_ERRORS = {
  QQ_NUMBER_INVALID: 'QQ 号需为 5~12 位数字',
  PASSWORD_INVALID: '密码长度需为 6~64 位',
  ACCOUNT_QQ_CONFLICT: '这台笔已经绑了其他 QQ 并建好了接入；换 QQ 需要管理员帮你改绑（把这条提示截图发给管理员即可）',
  DEVICE_NOT_FOUND: '设备身份异常，请返回重试',
  ACCOUNT_NOT_FOUND: '账号还没建立好，请返回重试',
};

export default {
  name: 'qqbot_signup',
  data: function () {
    return {
      Fetch: null, Dbase: null, Modal: null, Native: null,
      baseUrl: '', session: null, qq: '', password: '', confirm: '',
      alreadySet: false, busy: false, statusText: '',
    };
  },
  computed: {
    passwordLabel: function () {
      return this.password ? '已填写（' + String(this.password.length) + ' 位）' : '点击设置（6~64 位）';
    },
    confirmLabel: function () {
      return this.confirm ? '已填写' : '再输一次';
    },
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.start(); }, 300);
  },
  methods: {
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo(route, { from: 'apps_qqbot_signup' });
    },
    goBack: function () { this.navTo('apps_qqbot_mode'); },
    // 已设过：不再问密码，直接去商店（官方分支的下一步）
    continueToShop: function () { this.navTo('apps_qqbot_shop'); },
    // 想改密码：展开表单重新设置（服务端把同一设备重复调用当作「修改密码」）
    wantChange: function () { this.alreadySet = false; },
    toast: function (message) {
      if (this.Modal && typeof this.Modal.toast === 'function') { try { this.Modal.toast({ message: String(message || '') }); return; } catch (_) {} }
      this.statusText = String(message || '');
    },
    client: function () {
      return createAccountClient({
        fetchModule: this.Fetch,
        baseUrl: this.baseUrl,
        token: String((this.session && this.session.sessionToken) || ''),
        deviceToken: String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || ''),
      });
    },
    edit: function (initial, options, apply) {
      openKeyboard(initial || '', options || {}).then(function (value) { apply(value); }).catch(function () {});
    },
    async start() {
      var modules = loadHostModules([pageRawBridge(), pageBridge(this), this, (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) modules = loadHostModules([pageRawBridge(), this, (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) { this.statusText = '宿主网络模块不可用'; return; }
      if (modules.hydrate) await modules.hydrate([ACCOUNT_SESSION_KEY, DEVICE_TOKEN_KEY]);
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Modal = modules.Modal;
      this.Native = modules.Native || null;
      this.baseUrl = serverBaseUrl(this.Dbase);
      this.session = readStored(this.Dbase, ACCOUNT_SESSION_KEY) || null;
      // 设备已经绑过 QQ 就把它填出来（一台设备一个 QQ）；读不到就让用户自己填。
      try {
        var me = await this.client().accountMe();
        this.qq = String((me && me.account && me.account.qqUin) || '');
        // 已经设过本站密码：不强制重设，按钮直接继续（想去商店就继续、想改密码就改）。
        this.alreadySet = Boolean(me && me.sitePasswordSet);
      } catch (error) { /* 交给用户手填 */ }
    },
    editQq: function () {
      var self = this;
      this.edit(this.qq, { loadOptions: { inputMode: 'number' } }, function (value) {
        if (value === null || value === undefined) return;
        self.qq = String(value).replace(/\D/g, '').slice(0, 12);
      });
    },
    editPassword: function () {
      var self = this;
      this.edit('', { loadOptions: { inputMode: 'password' } }, function (value) {
        if (value === null || value === undefined) return;
        self.password = String(value);
      });
    },
    editConfirm: function () {
      var self = this;
      this.edit('', { loadOptions: { inputMode: 'password' } }, function (value) {
        if (value === null || value === undefined) return;
        self.confirm = String(value);
      });
    },
    describe: function (error) {
      var code = String((error && error.code) || '');
      return SIGNUP_ERRORS[code] || String((error && error.message) || '') || '保存失败，请重试';
    },
    submit: function () {
      var self = this;
      var qq = String(this.qq || '').trim();
      if (!/^\d{5,12}$/.test(qq)) { this.statusText = 'QQ 号需为 5~12 位数字'; return; }
      if (this.password.length < 6 || this.password.length > 64) { this.statusText = '密码长度需为 6~64 位'; return; }
      if (this.password !== this.confirm) { this.statusText = '两次输入的密码不一致，请重新输入'; return; }
      if (this.busy) return;
      this.busy = true;
      this.statusText = '正在保存…';
      this.client().saveCredentials({ qqUin: qq, password: this.password }).then(function () {
        self.statusText = '';
        // 官方部署分支的下一步就是商店（主人定的顺序：先设账号密码 → 再前往商店）。
        self.navTo('apps_qqbot_shop');
      }).catch(function (error) {
        self.statusText = self.describe(error);
        self.toast(self.statusText);
      }).then(function () { self.busy = false; });
    },
  },
};
</script>

<style>
.page { flex: 1; background-color: #1c1c1e; padding: 16px 20px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.top-actions { flex-direction: row; align-items: center; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.top-btn { height: 30px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.top-btn-txt { color: #f2f2f7; font-size: 12px; }
.body { flex: 1; min-height: 0; padding-top: 8px; }
.card { padding: 16px; border-radius: 14px; background-color: #2c2c2e; }
.card-title { color: #ffffff; font-size: 17px; font-weight: bold; }
.card-sub { margin-top: 6px; color: #aeaeb2; font-size: 12px; line-height: 18px; }
.field { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background-color: #1c1c1e; }
.field-label { color: #8e8e93; font-size: 11px; }
.field-value { margin-top: 4px; color: #f2f2f7; font-size: 13px; }
.row { flex-direction: row; margin-top: 14px; }
.btn { height: 34px; margin-right: 8px; padding-left: 14px; padding-right: 14px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.info-warn { margin-top: 10px; color: #ff9f0a; font-size: 12px; line-height: 17px; }
.hint { margin-top: 10px; color: #8e8e93; font-size: 11px; line-height: 16px; }
.btn:active { opacity: .75; }
</style>
