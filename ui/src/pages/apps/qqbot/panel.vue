<template>
  <div class="page">
    <div class="top">
      <text class="title">笔上 QQ 账号</text>
      <div class="top-actions"><div class="top-btn" @click="goBack"><text class="top-btn-txt">返回</text></div></div>
    </div>

    <div class="tabs">
      <div :class="['ptab', tab === 'account' ? 'ptab-active' : '']" @click="switchTab('account')">
        <text :class="['ptab-txt', tab === 'account' ? 'ptab-txt-active' : '']">账号</text>
      </div>
      <div :class="['ptab', tab === 'orders' ? 'ptab-active' : '']" @click="switchTab('orders')">
        <text :class="['ptab-txt', tab === 'orders' ? 'ptab-txt-active' : '']">订单</text>
      </div>
      <div :class="['ptab', tab === 'invoice' ? 'ptab-active' : '']" @click="switchTab('invoice')">
        <text :class="['ptab-txt', tab === 'invoice' ? 'ptab-txt-active' : '']">发票</text>
      </div>
    </div>

    <scroller class="body" scroll-direction="vertical" show-scrollbar="false">
      <div v-if="tab === 'account'" class="tab-body">
        <div class="info-card">
          <div class="info-row"><text class="info-label">账号 QQ</text><text class="info-value">{{ accountQq || '未登录' }}</text></div>
          <div class="info-row"><text class="info-label">会员到期</text><text class="info-value">{{ expireText }}</text></div>
          <div class="info-row"><text class="info-label">实例状态</text><text class="info-value">{{ instanceText }}</text></div>
          <div class="info-row"><text class="info-label">接入方式</text><text class="info-value">{{ accessText }}</text></div>
          <div class="info-row"><text class="info-label">服务器</text><text class="info-value">{{ baseUrl }}</text></div>
        </div>
        <text class="notice" v-if="notice">{{ notice }}</text>
        <div class="btn-row">
          <div class="form-btn form-btn-primary" @click="refreshAndReconnect"><text class="form-btn-txt">刷新并重新连接</text></div>
          <div class="form-btn" @click="openRoute('apps_qqbot_deploy')"><text class="form-btn-txt">重新扫码登录</text></div>
          <div class="form-btn" @click="openRoute('apps_qqbot_deploy')"><text class="form-btn-txt">准备 QQ 运行环境</text></div>
          <div class="form-btn" @click="openRoute('apps_qqbot_shop')"><text class="form-btn-txt">购买 / 续费会员</text></div>
          <div class="form-btn" @click="openRoute('apps_qqbot_switch')"><text class="form-btn-txt">更换 QQ（旧数据不保留）</text></div>
          <div class="form-btn" @click="openRoute('apps_qqbot_custom')"><text class="form-btn-txt">自有接入管理</text></div>
        </div>
      </div>

      <div v-if="tab === 'orders'" class="tab-body">
        <div v-for="order in orders" :key="order.id" class="list-card">
          <div class="list-row"><text class="list-label">{{ order.packageNameSnapshot || order.productId }}</text><text class="list-value">{{ order.status }}</text></div>
          <text class="list-sub">¥{{ order.money || order.amountCents }} · {{ timeText(order.createdAt) }}</text>
        </div>
        <text class="empty" v-if="!orders.length">暂无订单</text>
        <div class="btn-row"><div class="form-btn" @click="loadOrders"><text class="form-btn-txt">刷新订单</text></div></div>
      </div>

      <div v-if="tab === 'invoice'" class="tab-body">
        <div class="form-field">
          <text class="form-label">发票类型</text>
          <div class="form-input" @click="toggleInvoiceType"><text class="form-input-txt">{{ invoice.type === 'company' ? '公司' : '个人' }}</text></div>
        </div>
        <div class="form-field">
          <text class="form-label">发票抬头</text>
          <div class="form-input" @click="editInvoiceField('title', '发票抬头')"><text class="form-input-txt">{{ invoice.title || '点击输入' }}</text></div>
        </div>
        <div class="form-field">
          <text class="form-label">纳税人识别号（公司必填）</text>
          <div class="form-input" @click="editInvoiceField('taxNo', '纳税人识别号')"><text class="form-input-txt">{{ invoice.taxNo || '点击输入' }}</text></div>
        </div>
        <div class="form-field">
          <text class="form-label">接收邮箱</text>
          <div class="form-input" @click="editInvoiceField('email', '接收邮箱')"><text class="form-input-txt">{{ invoice.email || '点击输入' }}</text></div>
        </div>
        <div class="btn-row">
          <div class="form-btn form-btn-primary" @click="submitInvoice"><text class="form-btn-txt">提交申请</text></div>
          <div class="form-btn" @click="loadInvoices"><text class="form-btn-txt">刷新记录</text></div>
        </div>
        <div v-for="item in invoices" :key="item.id" class="list-card">
          <div class="list-row"><text class="list-label">{{ item.title }}</text><text class="list-value">{{ item.status }}</text></div>
          <text class="list-sub">{{ item.type === 'company' ? '公司' : '个人' }} · {{ timeText(item.createdAt) }}</text>
        </div>
      </div>

      <div class="foot-note">
        <text class="foot-note-txt">自有服务器 · {{ baseUrl }} · 无第三方中转</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';
import {
  ACCOUNT_SESSION_KEY,
  CUSTOM_CHANNEL_KEY,
  DEVICE_TOKEN_KEY,
  createAccountClient,
  healDeviceCredential,
  readIdentityStored,
  formatExpireText,
  flushStored,
  describeInstanceState,
  loadHostModules,
  readStored,
  rememberInstance,
  serverBaseUrl,
  shouldAutoNavigate,
  toastWith,
  credentialText,
  writeAccountSession,
  writeConnectionConfig,
  writeStored,
  pageBridge,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_panel',
  data: function () {
    return {
      tab: 'account',
      Fetch: null, Dbase: null, Modal: null,
      baseUrl: '', accountQq: '', expireText: '未开通', instanceText: '未准备', notice: '',
      accessText: '官方服务',
      orders: [], invoices: [],
      invoice: { type: 'personal', title: '', taxNo: '', email: '' },
      busy: false,
      // 2026-09-20 真机回归：面板自己排的「重连后回消息页」跳转必须知道用户有没有先跳走。
      hidden: false,
    };
  },
  // 页面被隐藏 = 用户已经自己跳走了；此刻任何排队中的跳转都要作废，
  // 否则会把用户刚打开的商店顶回消息页。


  beforeDestroy: function () { this.cancelPendingNav(); },
  mounted: function () {
    var self = this;
    setTimeout(async function () {
        var modules = loadHostModules([pageRawBridge(), pageBridge(self), self, resolvePageBridge(self), (typeof $falcon !== 'undefined' && $falcon)]);
      if (modules) { self.Fetch = modules.Fetch; self.Dbase = modules.Dbase; self.Modal = modules.Modal; self.Native = modules.Native; self.Shell = modules.Shell; }
      if (modules && modules.hydrate) await modules.hydrate(['ob_qqbot_device_identity', DEVICE_TOKEN_KEY, ACCOUNT_SESSION_KEY, 'ob_ws_config', CUSTOM_CHANNEL_KEY]);
      self.baseUrl = serverBaseUrl(self.Dbase);
      self.accessText = readStored(self.Dbase, CUSTOM_CHANNEL_KEY) ? '自有 NapCat' : '官方服务';
      // 打开面板只同步账号 / 连接参数，不自动跳走：以前这里会排一个 500ms 的
      // navTo('apps_qqbot')，结果刚点开「购买 / 续费会员」就被顶回消息页。
      self.refreshAccount(false);
      self.loadOrders();
      self.loadInvoices();
    }, 300);
  },
  methods: {
    onHide: function () {
      this.hidden = true;
      this.cancelPendingNav();
    },
    onShow: function () { this.hidden = false; },
    toast: function (msg) { toastWith(this.Modal, msg); },
    callKeyboard: function (initial, done) {
      openKeyboard(initial || '').then(function (value) { if (done) done(value); })
        .catch(function () { if (done) done(null); });
    },
    client: function () {
      var self = this;
      var session = readStored(this.Dbase, ACCOUNT_SESSION_KEY) || {};
      return createAccountClient({
        fetchModule: this.Fetch,
        baseUrl: this.baseUrl,
        token: String(session.sessionToken || ''),
        deviceToken: String(readIdentityStored(this.Dbase, this.Native, DEVICE_TOKEN_KEY) || ''),
        onCredentialStale: function () {
          return healDeviceCredential({
            client: createAccountClient({ fetchModule: self.Fetch, baseUrl: self.baseUrl }),
            dbase: self.Dbase, nativeStore: self.Native, shell: self.Shell, appVersion: 'loliapp',
          });
        },
      });
    },
    timeText: function (value) {
      var stamp = Number(value || 0);
      if (!stamp) return '-';
      var date = new Date(stamp);
      var pad = function (n) { return String(n).padStart(2, '0'); };
      return pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    },
    goBack: function () {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navBack === 'function') { try { $falcon.navBack(); return; } catch (_) {} }
      this.openRoute('apps_qqbot');
    },
    openRoute: function (route) {      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') { $falcon.navTo(route, { from: 'apps_qqbot_panel' }); return true; }
      } catch (_) {}
      try {
        var nav = (typeof weex !== 'undefined' && weex.requireModule) ? weex.requireModule('navigator') : null;
        if (nav && typeof nav.push === 'function') { nav.push({ url: route }); return true; }
      } catch (_) {}
      try { if (this.toast) this.toast('无法跳转，请返回桌面重进'); } catch (_) {}
      return false;
    },
    switchTab: function (name) {
      this.tab = name;
      if (name === 'orders') this.loadOrders();
      if (name === 'invoice') this.loadInvoices();
    },
    async refreshAccount(reconnect) {
      if (this.busy) return;
      this.busy = true;
      this.notice = '';
      try {
        var me = await this.client().accountMe();
        // 与入口页同一条判据（2026-09-25 真机事故）：**没真拿到 account/subscription 就什么都不写**。
        // 本页 mounted 会自动调 refreshAccount，原来无条件 writeAccountSession —— 一次响应异常
        // 就会把存储里的账号会话覆盖成空值，表现为"账号/会员没了"。
        var account = (me && me.account) || null;
        var subscription = (me && me.subscription) || null;
        if (!account && !subscription) {
          this.busy = false;
          this.notice = '暂时没拿到账号信息，请稍后重试';
          return;
        }
        var meQq = String((account && account.qqUin) || '');
        var meAccountId = String((account && account.id) || '');
        this.accountQq = meQq;
        this.expireText = subscription && subscription.authorized ? formatExpireText(subscription.expiresAt) : '未开通或已到期';
        if (meQq || meAccountId) {
          writeAccountSession(this.Dbase, {
            qqUin: meQq,
            nickname: String((account && account.nickname) || ''),
            accountId: meAccountId,
            deviceId: String((account && account.deviceId) || ''),
            baseUrl: this.baseUrl,
          });
        }
        var status = await this.client().instanceStatus();
        var instance = status.instance || {};
        if (instance.id) rememberInstance(this.Dbase, instance.id);
        if (instance.isLogin === true && instance.matchesAccount === false) {
          this.instanceText = 'QQ 不一致，已拒绝进入聊天';
          this.notice = '当前登录的 QQ 与账号不一致，请到“准备 QQ 运行环境”用账号 QQ 重新扫码。';
        } else if (instance.isLogin === true) {
          this.instanceText = 'QQ 已登录';
          // 连接参数缓存后，聊天页可以直接按实例通道连接自有服务器。
          writeConnectionConfig(this.Dbase, { baseUrl: this.baseUrl, instanceId: instance.id, deviceToken: credentialText(readStored(this.Dbase, DEVICE_TOKEN_KEY)) || credentialText((readStored(this.Dbase, ACCOUNT_SESSION_KEY) || {}).sessionToken) });
          // 只有用户显式点「刷新并重新连接」才跳回聊天页；打开面板时只写连接参数。
          if (reconnect === true) this.notifyChatReconnect();
        } else {
          // 不再直接印 provisioning / stopped 这类内部状态码。
          this.instanceText = describeInstanceState(instance);
        }
      } catch (error) {
        this.notice = error && error.message ? error.message : '账号信息读取失败';
      } finally { this.busy = false; }
    },
    // 清掉排队中的「重连后回消息页」跳转：页面已经销毁 / 已经被隐藏时它只会抢用户当前页。
    cancelPendingNav: function () {
      if (this._chatNavTimer) { clearTimeout(this._chatNavTimer); this._chatNavTimer = null; }
    },
    // 只由「刷新并重新连接」按钮触发：用户明确要求重连，才允许跳回聊天页。
    refreshAndReconnect: function () { this.refreshAccount(true); },
    notifyChatReconnect: function () {
      var self = this;
      this.cancelPendingNav();
      var options = { relayApply: 1, relayAt: Date.now() };
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        // 半秒后要再确认「面板仍是当前页」：否则用户中途打开的商店会被这个跳转顶掉。
        this._chatNavTimer = setTimeout(function () {
          self._chatNavTimer = null;
          if (!shouldAutoNavigate({ pageVisible: !self.hidden, targetRoute: 'apps_qqbot' })) return;
          $falcon.navTo('apps_qqbot', options);
        }, 500);
      }
    },
    async loadOrders() {
      try { this.orders = (await this.client().orders()).orders || []; } catch (_) { this.orders = []; }
    },
    async loadInvoices() {
      try { this.invoices = (await this.client().invoices()).invoices || []; } catch (_) { this.invoices = []; }
    },
    toggleInvoiceType: function () {
      this.invoice.type = this.invoice.type === 'company' ? 'personal' : 'company';
    },
    editInvoiceField: function (field, label) {
      var self = this;
      this.callKeyboard(this.invoice[field] || '', function (value) {
        if (value !== undefined && value !== null) self.invoice[field] = String(value).trim();
      });
    },
    async submitInvoice() {
      if (!this.invoice.title) { this.toast('请先填写发票抬头'); return; }
      if (this.invoice.type === 'company' && !this.invoice.taxNo) { this.toast('公司发票需要纳税人识别号'); return; }
      try {
        await this.client().createInvoice(this.invoice);
        this.toast('发票申请已提交');
        this.loadInvoices();
      } catch (error) { this.toast(error && error.message ? error.message : '提交失败'); }
    },
  },
};

function resolvePageBridge(page) {
  var candidate = null;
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

// 页面作用域里取原生 bridge：`require('bridge')` 只在**页面**的 require 作用域里可用，
// 在 res/*.js 这种被 import 的资源模块作用域里拿不到。有它才能拿到 Shell / 原生 Dbase
// （组合存储的"双写"后一半依赖 modules.Native，缺它就是这套流程页读到陈旧/空值）。
function pageRawBridge() {
  try { var mod = require('bridge'); if (mod) return mod; } catch (e) {}
  try { if (typeof bridge !== 'undefined' && bridge) return bridge; } catch (e) {}
  return null;
}
</script>

<style>
.page { flex: 1; background-color: #1c1c1e; padding: 14px 18px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.top-actions { flex-direction: row; align-items: center; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.top-btn { height: 30px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.top-btn-txt { color: #f2f2f7; font-size: 12px; }
.tabs { flex-direction: row; margin-top: 6px; }
.ptab { height: 30px; margin-right: 8px; padding-left: 14px; padding-right: 14px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.ptab-active { background-color: #0a84ff; }
.ptab-txt { color: #aeaeb2; font-size: 13px; }
.ptab-txt-active { color: #ffffff; font-weight: 600; }
.body { flex: 1; margin-top: 10px; }
.tab-body { flex-direction: column; }
.info-card { padding: 14px; border-radius: 12px; background-color: #2c2c2e; }
.info-row { flex-direction: row; justify-content: space-between; margin-top: 6px; }
.info-label { color: #8e8e93; font-size: 12px; }
.info-value { color: #f2f2f7; font-size: 12px; }
.notice { margin-top: 10px; color: #ff9f0a; font-size: 12px; line-height: 17px; }
.btn-row { flex-direction: row; margin-top: 12px; flex-wrap: wrap; }
.form-btn { height: 34px; margin-right: 8px; margin-bottom: 8px; padding-left: 14px; padding-right: 14px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.form-btn-primary { background-color: #0a84ff; }
.form-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.form-field { margin-top: 10px; }
.form-label { color: #8e8e93; font-size: 11px; }
.form-input { height: 34px; margin-top: 5px; padding-left: 12px; padding-right: 12px; border-radius: 9px; background-color: #2c2c2e; justify-content: center; }
.form-input-txt { color: #f2f2f7; font-size: 13px; }
.list-card { margin-top: 8px; padding: 12px 14px; border-radius: 10px; background-color: #2c2c2e; }
.list-row { flex-direction: row; justify-content: space-between; }
.list-label { color: #f2f2f7; font-size: 13px; }
.list-value { color: #32d74b; font-size: 12px; }
.list-sub { margin-top: 4px; color: #8e8e93; font-size: 11px; }
.empty { margin-top: 12px; color: #8e8e93; font-size: 12px; }
.foot-note { margin-top: 16px; align-items: center; }
.foot-note-txt { color: #636366; font-size: 10px; }
.form-btn:active, .ptab:active { opacity: .75; }
</style>
