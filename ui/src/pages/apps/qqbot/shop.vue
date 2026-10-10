<template>
  <div class="page">
    <div class="top">
      <text class="title">购买 / 续费会员</text>
      <div class="top-actions"><div class="top-btn" @click="goBack"><text class="top-btn-txt">返回</text></div></div>
    </div>
    <div class="body">
      <scroller class="left" scroll-direction="vertical" show-scrollbar="false">
        <text class="member">{{ memberText }}</text>
        <!-- 付款期间把操作指引顶到最上面：左栏本身会滚动，塞在套餐列表下面用户根本看不到。 -->
        <text class="pay-hint" v-if="order">用手机扫右侧二维码付款，付完点「我已支付，查询结果」；二维码 15 分钟内有效。支付渠道可能另收费用，以支付页显示为准。</text>
        <text class="section">选择套餐</text>
        <div v-for="product in products" :key="product.id" class="product">
          <div class="product-copy">
            <text class="product-name">{{ product.name }}</text>
            <text class="product-detail">{{ product.durationDays }} 天 · ¥{{ money(product.amountCents) }}</text>
            <!-- 2026-09-25 定价：首次优惠价 + 之后常规价（服务端按设备判断，笔上只展示）。 -->
            <text class="product-detail" v-if="product.isFirstPurchase && product.regularAmountCents > product.amountCents">首次优惠价 · 之后 ¥{{ money(product.regularAmountCents) }}</text>
          </div>
          <div class="product-actions" v-if="product.available !== false">
            <div class="product-buy" @click="select(product, 'wxpay')"><text class="product-buy-txt">{{ payingKey === product.id + ':wxpay' ? '支付中…' : '微信购买' }}</text></div>
            <div class="product-buy-alipay" @click="select(product, 'alipay')"><text class="product-buy-txt">{{ payingKey === product.id + ':alipay' ? '支付中…' : '支付宝购买' }}</text></div>
          </div>
          <text class="product-off" v-else>暂不可用</text>
        </div>
        <text class="empty" v-if="!products.length">正在读取套餐…</text>
        <text class="status">{{ statusText }}</text>
        <div class="scroll-tail"></div>
      </scroller>
      <scroller class="right" scroll-direction="vertical" show-scrollbar="false">
        <!-- 2026-09-20 真机（936×280）：右栏内容区只有约 198px，网站卡(≈225px) + 付款卡(≈254px)
             放不下。付款时让网站卡退场，付款码排到最上面（码底边≈191px）才能被手机扫到；
             右栏同时是可滚动容器，任何情况下都不会再有「码在屏幕外够不到」的死角。 -->
        <div class="site-card" v-if="!order">
          <text class="site-title">用户网站</text>
          <image v-if="siteQr" class="site-qr" :src="siteQr" resize="contain"></image>
          <div v-else class="site-qr site-qr-empty"></div>
          <text class="site-url">{{ siteUrl }}</text>
          <text class="site-hint">手机上可查订单、开发票、看 QQ 登录状态</text>
        </div>
        <div class="pay-card" v-if="order">
          <text class="pay-title">应付 ¥{{ money(order.amountCents) }}</text>
          <text class="pay-sub">实付 ¥{{ order.money || money(order.payAmountCents) }}（{{ money(order.amountCents) }} × {{ feePercentText() }}%）</text>
          <image v-if="payQr" class="pay-qr" :src="payQr" resize="contain"></image>
          <div v-else class="pay-qr pay-qr-empty"><text class="pay-qr-empty-txt">{{ qrGenerating ? '正在生成二维码…' : '二维码暂不可用' }}</text></div>
          <text class="pay-status">{{ payStatus }}</text>
          <div class="row">
            <div class="btn btn-primary" @click="checkOrder"><text class="btn-txt">我已支付，查询结果</text></div>
            <div class="btn" @click="cancelPay"><text class="btn-txt">取消</text></div>
          </div>
        </div>
      </scroller>
    </div>
  </div>
</template>

<script>
import { makeQrDataUrlAsync } from '../../../res/qr_async.js';
import {
  DEVICE_IDENTITY_KEY,
  DEVICE_TOKEN_KEY,
  ACCOUNT_SESSION_KEY,
  createAccountClient,
  healDeviceCredential,
  readIdentityStored,
  formatExpireText,
  loadHostModules,
  paymentPayloadOf,
  readStored,
  serverBaseUrl,
  toastWith,
  websiteCredential,
  websiteUrl,
  writeStored,
  pageBridge,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_shop',
  data: function () {
    return {
      Fetch: null, Dbase: null, Modal: null,
      baseUrl: '', products: [], memberText: '正在读取会员状态…',
      payingKey: '', order: null, payQr: '', payStatus: '',
      // 生成二维码是异步分片渲染的：必须有独立状态位，否则点了购买到码出来之间
      // 页面什么都不说，用户只会以为卡死了（主人 2026-09-20 要求有「正在生成二维码」）。
      qrGenerating: false,
      siteQr: '', siteUrl: '',
      // statusText 必须在 data 里声明：以前写成 this.statusText 只在实例上挂了个不可响应的字段，
      // 结果「创建订单失败：…」这类提示页面上一个字都看不到，用户只觉得点了没反应。
      statusText: '',
      ready: false, timer: null, count: 0, busy: false, done: false,
    };
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.start(); }, 300);
  },
  beforeDestroy: function () { this.stopPoll(); },
  methods: {
    toast: function (msg) { toastWith(this.Modal, msg); },
    money: function (cents) { return (Number(cents || 0) / 100).toFixed(2); },
    goBack: function () { this.stopPoll(); this.navTo('apps_qqbot_entry'); },
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo(route, { from: 'apps_qqbot_shop' });
    },
    stopPoll: function () { if (this.timer) { clearTimeout(this.timer); this.timer = null; } },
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
    async start() {
      if (this.ready) return true;
      var modules = loadHostModules([pageRawBridge(), pageBridge(this), this, resolvePageBridge(this), (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) { this.memberText = '宿主网络模块不可用'; this.statusText = '宿主网络模块不可用，请重启应用后重试'; return false; }
      if (modules.hydrate) await modules.hydrate([DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, ACCOUNT_SESSION_KEY, 'ob_ws_config', 'ob_shop_products']);
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Modal = modules.Modal; this.Native = modules.Native; this.Shell = modules.Shell;
      this.baseUrl = serverBaseUrl(this.Dbase);
      var stored = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
      this.siteUrl = websiteUrl(this.baseUrl, stored.deviceId || '', websiteCredential(this.Dbase));
      this.renderSiteQr();
      this.ready = true;
      // 先渲染本地缓存套餐，再并行刷新账号与套餐：原来 accountMe 与 paymentProducts
      // 是串行两次 HTTP 往返，用户必须等完才看到套餐 —— 这就是购买/续费页加载慢的原因。
      var cachedProducts = readStored(this.Dbase, 'ob_shop_products');
      if (Array.isArray(cachedProducts) && cachedProducts.length) this.products = cachedProducts;
      var self = this;
      var accountPromise = this.client().accountMe().then(function (me) {
        self.memberText = me.subscription && me.subscription.authorized
          ? ('会员有效期至 ' + formatExpireText(me.subscription.expiresAt))
          : '尚未开通或已到期';
      }).catch(function () { if (!self.memberText) self.memberText = '请先扫码登录账号'; });
      var productPromise = this.client().paymentProducts().then(function (payload) {
        var list = (payload.products || []).filter(function (item) { return item.enabled !== false; });
        if (list.length) {
          self.products = list;
          try { writeStored(self.Dbase, 'ob_shop_products', self.products); } catch (_) {}
        }
      }).catch(function (error) {
        if (!self.products || !self.products.length) {
          self.products = [];
          self.statusText = '套餐读取失败：' + (error.message || '请稍后重试');
        }
      });
      await Promise.all([accountPromise, productPromise]);
    },
    renderSiteQr() {
      var self = this;
      // 与设备端一致：把控制面同域的用户网站地址渲染成本地二维码。
      makeQrDataUrlAsync(this.siteUrl, { errorCorrection: 'M', moduleSize: 3, margin: 3, sliceBudgetMs: 6 })
        .then(function (result) { self.siteQr = result && result.dataUrl ? result.dataUrl : ''; })
        .catch(function () { self.siteQr = ''; });
    },
    // 系数必须动态来自订单数据：服务端 BIXIA_PAYMENT_FEE_RATE 一改，界面跟着变，不会自相矛盾。
    feePercentText() {
      var order = this.order || {};
      var rate = Number(order.feeRate);
      if (!isFinite(rate) || rate < 0) {
        var base = Number(order.amountCents || 0);
        var pay = Number(order.payAmountCents || 0);
        rate = base > 0 && pay > 0 ? (pay / base - 1) : 0;
      }
      return ((1 + rate) * 100).toFixed(1);
    },
    payMethodText() {
      return String((this.order && (this.order.type || this.order.paymentType)) || '') === 'alipay'
        ? '请使用支付宝扫码支付' : '请使用微信扫码支付';
    },
    async select(product, type) {
      var method = type === 'alipay' ? 'alipay' : 'wxpay';
      if (this.busy || !product || product.available === false) { if (product && product.available === false) this.statusText = '该地区套餐暂不可用，请选择大陆套餐'; return; }
      this.busy = true;
      this.payingKey = product.id + ':' + method;
      this.statusText = '正在创建订单…';
      try {
        // 页面刚打开就点套餐：start() 可能还没跑完（宿主模块未就绪），
        // 这时直接下单必然拿到一个说不清的失败，所以先等就绪。
        if (!this.ready) {
          var ready = await this.start();
          if (!ready) { this.payingKey = ''; this.statusText = '页面尚未就绪，请稍后重试'; return; }
        }
        var created = await this.client().createOrder(product.id, method);
        this.order = created.order || null;
        this.payQr = '';
        this.qrGenerating = true;
        this.payStatus = '正在生成二维码…';
        this.statusText = '';
        this.renderPayQr();
        if (!this.payQr && !paymentPayloadOf(this.order)) {
          // 渠道没给付款码：明确告诉用户可以重试，而不是一直显示「生成中」。
          this.qrGenerating = false;
          this.payStatus = '暂时没有拿到付款码，请点击「我已支付」重试，或取消后重新下单';
          this.statusText = (created.providerError && created.providerError.message) ? ('支付渠道返回：' + created.providerError.message) : '';
        }
        this.startPoll();
      } catch (error) {
        this.payingKey = '';
        this.order = null;
        this.payQr = '';
        this.qrGenerating = false;
        this.statusText = '创建订单失败：' + (error.message || '请稍后重试');
      } finally { this.busy = false; }
    },
    renderPayQr() {
      var self = this;
      var payload = paymentPayloadOf(this.order);
      if (!payload) { this.qrGenerating = false; this.payStatus = '正在生成付款码…'; this.payQr = ''; return; }
      // 已经有码就别再退回「生成中」（轮询会反复调用这里）。
      if (!this.payQr) { this.qrGenerating = true; this.payStatus = '正在生成二维码…'; }
      makeQrDataUrlAsync(String(payload), { errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6 })
        .then(function (result) {
          self.qrGenerating = false;
          self.payQr = result && result.dataUrl ? result.dataUrl : '';
          // 二维码是异步渲染的：渲染成功后要把「生成中」改成可支付，否则第一次购买
          // 会出现「码已经在了、文案还写着生成中」的错位。
          if (self.payQr) self.payStatus = self.payMethodText();
          else self.payStatus = '二维码生成失败，请点「我已支付，查询结果」重试';
        })
        .catch(function () { self.qrGenerating = false; self.payQr = ''; self.payStatus = '二维码生成失败，请点「我已支付，查询结果」重试'; });
    },
    startPoll: function () {
      var self = this;
      this.stopPoll();
      this.count = 0;
      this.timer = setTimeout(function () { self.timer = null; self.tick(); }, 2000);
    },
    async tick() {
      this.count += 1;
      if (!this.order || !this.order.id || this.count > 40) { this.payStatus = '支付较慢，请点击查询结果'; return; }
      await this.checkOrder(true);
    },
    async checkOrder(silent) {
      if (!this.order || !this.order.id) return;
      try {
        var refreshed = await this.client().refreshOrder(this.order.id);
        this.order = refreshed.order || this.order;
        if (this.order.status === 'expired' || this.order.status === 'cancelled') { this.stopPoll(); this.payStatus = '订单已过期，请重新下单'; return; }
        if (this.order.status === 'paid') { this.onPaid(); return; }
        this.renderPayQr();
        if (!silent) this.payStatus = paymentPayloadOf(this.order) ? this.payMethodText() : '支付码生成中，请稍后再查询';
        this.startPoll();
      } catch (error) {
        if (error && error.code === 'ORDER_EXPIRED') { this.stopPoll(); this.payStatus = '订单已过期，请重新下单'; return; }
        if (!silent) this.payStatus = '订单查询失败：' + (error.message || '请稍后重试');
        this.startPoll();
      }
    },
    async onPaid() {
      this.stopPoll();
      this.payingKey = '';
      this.payStatus = '支付成功，正在开通会员…';
      try {
        var stored = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
        var deviceId = String(stored.deviceId || '');
        var bootstrapToken = String(stored.bootstrapToken || '');
        if (deviceId && bootstrapToken) {
          // 支付成功后服务端已激活设备，这里换取设备令牌，供实例通道连接。
          var issued = await createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl }).issueDeviceToken(deviceId, bootstrapToken);
          if (issued && issued.token) writeStored(this.Dbase, DEVICE_TOKEN_KEY, issued.token);
        }
      } catch (_) { /* 令牌换取失败不阻塞后续部署重试 */ }
      this.order = null; this.payQr = '';
      this.payStatus = '支付成功，正在进入部署…';
      var self = this;
      if (this.done) return;
      this.done = true;
      setTimeout(function () { self.navTo('apps_qqbot_deploy'); }, 800);
    },
    cancelPay: function () { this.stopPoll(); this.order = null; this.payQr = ''; this.qrGenerating = false; this.payingKey = ''; this.payStatus = ''; this.statusText = ''; },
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
.page { flex: 1; background-color: #1c1c1e; padding: 16px 20px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.top-actions { flex-direction: row; align-items: center; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.top-btn { height: 30px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.top-btn-txt { color: #f2f2f7; font-size: 12px; }
.body { flex: 1; flex-direction: row; padding-top: 6px; }
/* 280px 高的屏上套餐列表要能滑动：宿主 scroller + flex 高度约束。 */
.left { flex: 1; min-height: 0; padding-right: 4px; }
.scroll-tail { height: 24px; }
.member { color: #32d74b; font-size: 13px; }
.section { margin-top: 14px; color: #8e8e93; font-size: 11px; }
.product { flex-direction: row; align-items: center; justify-content: space-between; margin-top: 8px; padding: 12px 14px; border-radius: 12px; background-color: #2c2c2e; }
.product-copy { flex-direction: column; }
.product-name { color: #ffffff; font-size: 15px; font-weight: bold; }
.product-detail { margin-top: 4px; color: #8e8e93; font-size: 12px; }
.product-buy { height: 30px; margin-left: 8px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #0a84ff; justify-content: center; align-items: center; }
.product-buy-alipay { height: 30px; margin-left: 8px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #1677ff; justify-content: center; align-items: center; }
.product-buy-txt { color: #ffffff; font-size: 12px; font-weight: 600; }
.product-actions { flex-direction: row; align-items: center; }
.product-off { color: #8e8e93; font-size: 13px; }
/* 付款时的操作指引：放左栏顶部，不占右栏二维码的空间。 */
.pay-hint { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background-color: #2c2c2e; color: #d1d1d6; font-size: 11px; line-height: 15px; }
.empty { margin-top: 10px; color: #8e8e93; font-size: 12px; }
.status { margin-top: 12px; color: #aeaeb2; font-size: 12px; line-height: 17px; }
.right { width: 210px; margin-left: 16px; min-height: 0; }
.site-card { padding: 12px; border-radius: 12px; background-color: #2c2c2e; align-items: center; }
.site-title { color: #f2f2f7; font-size: 12px; font-weight: bold; }
.site-qr { width: 140px; height: 140px; margin-top: 8px; border-radius: 8px; background-color: #ffffff; }
.site-qr-empty { background-color: #3a3a3c; }
.site-url { margin-top: 6px; color: #8e8e93; font-size: 10px; text-align: center; }
.site-hint { margin-top: 4px; color: #636366; font-size: 10px; line-height: 14px; text-align: center; }
.pay-card { margin-top: 10px; padding: 12px; border-radius: 12px; background-color: #2c2c2e; align-items: center; }
.pay-title { color: #32d74b; font-size: 13px; font-weight: bold; }
.pay-sub { color: #aeaeb2; font-size: 11px; text-align: center; }
.pay-qr { width: 130px; height: 130px; margin-top: 4px; border-radius: 8px; background-color: #ffffff; }
.pay-qr-empty { background-color: #3a3a3c; justify-content: center; align-items: center; }
.pay-qr-empty-txt { color: #aeaeb2; font-size: 11px; text-align: center; }
.pay-status { margin-top: 4px; color: #aeaeb2; font-size: 11px; text-align: center; }
.row { flex-direction: row; margin-top: 10px; }
.btn { height: 30px; margin-right: 6px; padding-left: 10px; padding-right: 10px; border-radius: 8px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 11px; font-weight: 600; }
.btn:active, .product:active { opacity: .75; }
</style>
