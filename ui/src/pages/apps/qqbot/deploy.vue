<template>
  <div class="page">
    <div class="top">
      <text class="title">准备 QQ 运行环境</text>
      <div class="top-actions"><div class="top-btn" @click="goBack"><text class="top-btn-txt">返回</text></div></div>
    </div>
    <div class="body">
      <div class="qr-card">
        <image v-if="qrImage" class="qr" :src="qrImage" resize="contain"></image>
        <div v-else class="qr-empty"><text class="qr-empty-txt">{{ statusText }}</text></div>
        <text class="qr-caption" v-if="qrImage">用手机 QQ 扫一扫登录</text>
      </div>
      <div class="info">
        <text class="info-title">部署进度</text>
        <text class="info-text">{{ statusText }}</text>
        <text class="info-warn" v-if="notice">{{ notice }}</text>
        <text class="info-line" v-if="instanceId">实例 {{ instanceId }}</text>
        <text class="info-line" v-if="accountQq">账号 QQ {{ accountQq }}</text>
        <div class="row">
          <div class="btn btn-primary" :class="{ 'btn-disabled': cooldownLeft > 0 || busy }" @click="deploy"><text class="btn-txt">部署 / 刷新二维码</text></div>
          <div class="btn" @click="refresh"><text class="btn-txt">刷新状态</text></div>
          <div class="btn" @click="goShop"><text class="btn-txt">购买 / 续费</text></div>
        </div>
        <div class="row row-secondary">
          <div class="btn btn-danger" :class="{ 'btn-disabled': resetBusy || cooldownLeft > 0 }" @click="askReset"><text class="btn-txt">重置实例数据</text></div>
          <text class="reset-hint">扫码一直失败时用它：清掉这台笔的 QQ 登录数据后重新登记（需重新扫码）</text>
        </div>
        <text class="info-hint">登录的 QQ 必须与购买时用的 QQ 一致；不一致会被服务端拒绝并要求重新扫码。</text>
      </div>
    </div>
  </div>
</template>

<script>
import { makeQrDataUrlAsync } from '../../../res/qr_async.js';
import { mapDeployError } from '../../../res/qq-deploy-state.js';
import {
  ACCOUNT_SESSION_KEY,
  DEVICE_IDENTITY_KEY,
  DEVICE_TOKEN_KEY,
  createAccountClient,
  confirmWith,
  healDeviceCredential,
  describeInstanceState,
  loadHostModules,
  readStored,
  rememberInstance,
  serverBaseUrl,
  toastWith,
  writeConnectionConfig,
  pageBridge,
} from '../../../res/qq-account.js';

var POLL_INTERVAL_MS = 4000;

// 部署失败的常见原因 → 用户能照着做的提示（服务端消息偏"管理台口径"，普通用户做不了）。
const DEPLOY_ERRORS = {
  INSTANCE_BOUND_TO_OTHER_DEVICE: '这个 QQ 已经在另一台设备上用过了：请换一个没在笔上用过的新 QQ，或联系管理员把实例改绑到这台设备',
  WORKER_BINDING_REQUIRED: '暂时没有可用的 QQ 运行环境节点，请稍后重试或联系管理员',
  WORKER_CONTROL_UNAVAILABLE: 'QQ 运行环境节点暂时不可用，请稍后重试',
  INSTANCE_UNAVAILABLE: '实例服务未配置，请联系管理员',
  SUBSCRIPTION_REQUIRED: '请先购买会员，再部署运行环境',
  INSTANCE_RESET_COOLDOWN: '实例正在重置，请等倒计时结束再获取二维码',
};
function describeDeployError(error) {
  var mapped = mapDeployError(error);
  if (mapped && mapped.title) return mapped.title;
  const code = String((error && error.code) || '');
  return DEPLOY_ERRORS[code] || String((error && error.message) || '') || '部署失败，请稍后重试';
}

// 自助重置的警告文案：必须把代价讲清楚（清掉登录数据 + 一段时间拿不到二维码），
// 否则用户以为只是"刷新一下"，登录态就被清掉了。
const RESET_CONFIRM = {
  message: '重置会清除这台笔的 QQ 登录数据与设备指纹，之后必须用手机 QQ 重新扫码；重置后 1 分钟内无法获取二维码。确定重置？',
  okTitle: '确认重置',
  cancelTitle: '取消',
};
// 服务端没给秒数时的兜底（服务端规则同样是 60 秒）。
const RESET_COOLDOWN_FALLBACK_SECONDS = 60;

export default {
  name: 'qqbot_deploy',
  data: function () {
    return {
      Fetch: null, Dbase: null, Modal: null,
      baseUrl: '', deviceId: '', accountQq: '', instanceId: '',
      qrImage: '', qrValue: '', statusText: '正在检查账号与会员…', notice: '', timer: null, busy: false, opened: false,
      // 自助重置：resetBusy 防重复点击；cooldownLeft 是"距离能取码还剩几秒"，
      // 秒数以服务端为准（重进页面也绕不过），本地计时器只让它平滑走动。
      resetBusy: false, cooldownLeft: 0, cooldownTimer: null,
      // 部署失败的原因（优先展示，别被随后的状态刷新覆盖 —— 2026-09-25 真机踩坑）
      deployError: '',
      statusError: '',
    };
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.start(); }, 300);
  },
  beforeDestroy: function () { this.stopPoll(); this.stopCooldown(); },
  methods: {
    toast: function (msg) { toastWith(this.Modal, msg); },
    goBack: function () { this.stopPoll(); this.stopCooldown(); this.navTo('apps_qqbot_entry'); },
    goShop: function () { this.stopPoll(); this.navTo('apps_qqbot_shop'); },
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo(route, { from: 'apps_qqbot_deploy' });
    },
    stopPoll: function () { if (this.timer) { clearTimeout(this.timer); this.timer = null; } },
    credential: function () { return String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || ''); },
    client: function () {
      var self = this;
      var session = readStored(this.Dbase, ACCOUNT_SESSION_KEY) || {};
      return createAccountClient({
        fetchModule: this.Fetch,
        baseUrl: this.baseUrl,
        token: String(session.sessionToken || ''),
        deviceToken: this.credential(),
        // 凭据失效自愈（2026-10-01 事故）：设备令牌服务端不认时（401），当场重新登记换新令牌
        // 并重试一次 —— 否则部署页会永远停在「正在准备 QQ 运行环境，请稍候（可点「重新检查」）」，
        // 点什么都没反应（真机上就是这么卡死的）。
        // 登记用 auth:'' 的裸 client，不吃旧凭据，因此不会递归触发自愈。
        onCredentialStale: function () {
          return healDeviceCredential({
            client: createAccountClient({ fetchModule: self.Fetch, baseUrl: self.baseUrl }),
            dbase: self.Dbase,
            shell: self.Shell,
            nativeStore: self.Native,
          });
        },
      });
    },
    async start() {
      // 部署页在部分 Falcon 页面栈里只把网络模块注入组件/$page，不能只依赖全局 $falcon 占位对象。
      var modules = loadHostModules([pageRawBridge(), pageBridge(this), this, resolvePageBridge(this), (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) modules = loadHostModules([pageRawBridge(), this, resolvePageBridge(this), (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) { this.statusText = '宿主网络模块不可用'; return; }
      if (modules.hydrate) await modules.hydrate([DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, ACCOUNT_SESSION_KEY, 'ob_ws_config']);
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Modal = modules.Modal;
      // 原生存储/Shell 也要留住：凭据自愈要用它们把「已存串号」读回来，否则重新登记
      // 可能按当前硬件串号漂移成新设备（实例绑定与会员都会丢）。
      this.Shell = modules.Shell || null; this.Native = modules.Native || null;
      this.baseUrl = serverBaseUrl(this.Dbase);
      var session = readStored(this.Dbase, ACCOUNT_SESSION_KEY) || {};
      this.deviceId = String(session.deviceId || '');
      this.accountQq = String(session.qqUin || '');
      // 2026-09-20 真机修正：设备令牌要等会员激活后才换发，首次部署时账号会话令牌
      // 同样可用（client() 本身就是 sessionToken 优先）。原来的守卫只看设备令牌，
      // 导致首次部署一进页就报「设备尚未登记」，用户必须手点按钮才能绕过。
      if (!this.deviceId || !(this.credential() || String(session.sessionToken || ''))) {
        // 原来的文案「设备尚未登记」是口径 #2 之前的说法：现在不登记设备，
        // 真实原因是本地凭据缺失，必须让用户知道下一步是回上一页重新登录。
        this.statusText = '本地登录凭据缺失，请返回上一页重新登录后再来部署';
        return;
      }
      this.deploy();
    },
    async deploy() {
      if (this.busy) return;
      // 冷却期不给码：服务端同样会拦（重进页面也拿不到），这里只是别让用户白点。
      if (this.cooldownLeft > 0) {
        this.toast('重置中，' + this.cooldownLeft + ' 秒后可获取二维码');
        return;
      }
      this.busy = true;
      this.statusText = '正在准备 QQ 运行环境…';
      try {
        var result = await this.client().deployInstance();
        this.deployError = '';
        this.statusError = '';
        if (result.action === 'reset_login') this.notice = result.reason || '当前登录的 QQ 与账号不一致，已清除登录态';
        else if (result.action === 'already_logged_in') this.notice = '';
        this.instanceId = result.instance && result.instance.id || this.instanceId;
        if (this.instanceId) rememberInstance(this.Dbase, this.instanceId);
      } catch (error) {
        // 2026-09-25 真机：部署失败的原因会被紧接着的 refresh() 状态错误覆盖掉，
        // 用户在屏幕上只看到"实例不存在"，看不到真正的原因（例如 QQ 已在别的设备上用过）。
        this.deployError = describeDeployError(error);
        this.statusText = this.deployError;
      } finally { this.busy = false; }
      await this.refresh();
      if (this.deployError) this.statusText = this.deployError;
    },
    async refresh() {
      this.stopPoll();
      try {
        var payload = await this.client().instanceStatus();
        var instance = payload.instance || {};
        this.instanceId = instance.id || this.instanceId;
        if (this.instanceId) rememberInstance(this.Dbase, this.instanceId);
        this.applyStatus(instance);
      } catch (error) {
        this.statusError = describeDeployError(error);
        if (String((error && error.code) || '') === 'INSTANCE_NOT_FOUND') {
          // 还没创建实例是**正常状态**（刚买完会员还没部署），别吓人。
          this.statusText = this.deployError || '还没有创建实例：点「部署 / 刷新二维码」开始创建';
        } else {
          this.statusText = this.deployError || '状态读取失败：' + (error.message || '请稍后重试');
        }
      }
      this.schedulePoll();
    },
    // 重置是不可逆的（这台笔的 QQ 登录数据会被清掉），必须先过警告确认；
    // 拿不到宿主弹窗时**绝不放行**（fail-closed）：宁可让用户重试，也不能没警告就清数据。
    askReset: function () {
      if (this.resetBusy || this.cooldownLeft > 0) return;
      var confirmed = confirmWith(this.Modal, RESET_CONFIRM, this.doReset);
      if (!confirmed) this.toast('无法弹出确认框，请稍后再试');
    },
    async doReset() {
      if (this.resetBusy) return;
      this.resetBusy = true;
      this.stopPoll();
      this.qrImage = ''; this.qrValue = '';
      this.deployError = '';
      this.notice = '';
      this.statusText = '正在重置实例数据…';
      var started = false;
      try {
        var result = await this.client().resetInstance();
        started = true;
        this.notice = '已重置：倒计时结束后请用手机 QQ 重新扫码';
        this.startCooldown(Number(result && result.cooldownSecondsLeft) || RESET_COOLDOWN_FALLBACK_SECONDS);
      } catch (error) {
        this.statusText = describeDeployError(error);
      } finally { this.resetBusy = false; }
      // 没进入冷却（例如重置失败）就恢复正常轮询，别让页面停在"正在重置"。
      if (!started) await this.refresh();
    },
    // 倒计时秒数以服务端为准（服务端那条闸拦得住重进页面/重启 App），
    // 本地秒表只负责让显示平滑走动；归零后自动去取新二维码。
    startCooldown: function (seconds) {
      var self = this;
      this.stopCooldown();
      this.cooldownLeft = Math.max(1, Math.ceil(Number(seconds) || RESET_COOLDOWN_FALLBACK_SECONDS));
      this.paintCooldown();
      this.cooldownTimer = setInterval(function () {
        self.cooldownLeft = Math.max(0, self.cooldownLeft - 1);
        self.paintCooldown();
        if (self.cooldownLeft <= 0) { self.stopCooldown(); self.refresh(); }
      }, 1000);
    },
    paintCooldown: function () {
      if (this.cooldownLeft <= 0) return false;
      this.qrImage = ''; this.qrValue = '';
      this.statusText = '重置中，' + this.cooldownLeft + ' 秒后可获取二维码';
      return true;
    },
    stopCooldown: function () {
      if (this.cooldownTimer) { clearInterval(this.cooldownTimer); this.cooldownTimer = null; }
    },
    applyStatus(instance) {
      var state = String(instance.state || '');
      var cooldownSeconds = Number(instance.cooldownSecondsLeft || 0);
      // 服务端在重置冷却期内返回 state=resetting + cooldownSecondsLeft，一律以它为准。
      if (cooldownSeconds > 0 || state === 'resetting') {
        this.startCooldown(cooldownSeconds > 0 ? cooldownSeconds : RESET_COOLDOWN_FALLBACK_SECONDS);
        return;
      }
      if (this.cooldownLeft > 0) { this.stopCooldown(); this.cooldownLeft = 0; }
      if (instance.matchesAccount === false) {
        this.notice = '当前登录的 QQ 与账号不一致，请用账号 QQ 重新扫码';
      }
      if (instance.isLogin === true) {
        if (instance.matchesAccount === false) { this.statusText = 'QQ 不一致，已拒绝进入聊天'; return; }
        this.statusText = 'QQ 已登录，正在进入聊天…';
        this.finish();
        return;
      }
      if (state === 'waiting_scan' || state === 'waiting_qr' || state === 'expired') {
        this.statusText = state === 'expired' ? '二维码已过期，正在换一张…' : '请使用手机 QQ 扫描二维码';
      } else if (state === 'starting') {
        this.statusText = '正在准备 QQ 运行环境…';
      } else if (state === 'failed') {
        this.statusText = '准备失败：' + (instance.loginError || '请点「重新检查」再试一次');
      } else {
        // 不再把 provisioning / stopped 这类内部状态码直接印给用户。
        this.statusText = describeInstanceState(instance);
      }
      this.paintQr(instance.qrcode);
    },
    paintQr(payload) {
      var self = this;
      var value = String(payload || '');
      if (!value) { this.qrImage = ''; this.qrValue = ''; return; }
      if (value === this.qrValue && this.qrImage) return;
      this.qrValue = value;
      // NapCat 返回的是二维码登录地址，不是保证可被词典笔图片组件加载的图片 URL。
      // 在设备本地重新编码，避免远程图片策略、证书或重定向导致二维码空白。
      if (/^data:image\//i.test(value)) { this.qrImage = value; return; }
      makeQrDataUrlAsync(value, { errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6 })
        .then(function (result) { self.qrImage = result && result.dataUrl ? result.dataUrl : ''; })
        .catch(function () { self.qrImage = ''; });
    },
    schedulePoll: function () {
      var self = this;
      this.stopPoll();
      this.timer = setTimeout(function () { self.timer = null; self.refresh(); }, POLL_INTERVAL_MS);
    },
    finish() {
      if (this.opened) return;
      this.opened = true;
      this.stopPoll();
      // 连接参数一次解析后缓存，聊天页只读，不再重复请求服务端。
      writeConnectionConfig(this.Dbase, { baseUrl: this.baseUrl, instanceId: this.instanceId, deviceToken: this.credential() });
      var self = this;
      setTimeout(function () { self.navTo('apps_qqbot'); }, 600);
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
.page { flex: 1; background-color: #1c1c1e; padding: 16px 20px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.top-actions { flex-direction: row; align-items: center; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.top-btn { height: 30px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.top-btn-txt { color: #f2f2f7; font-size: 12px; }
.body { flex: 1; flex-direction: row; align-items: center; padding-top: 8px; }
.qr-card { width: 190px; align-items: center; }
.qr { width: 180px; height: 180px; border-radius: 12px; background-color: #ffffff; }
.qr-empty { width: 180px; height: 180px; border-radius: 12px; background-color: #2c2c2e; align-items: center; justify-content: center; padding: 12px; }
.qr-empty-txt { color: #8e8e93; font-size: 12px; text-align: center; }
.qr-caption { margin-top: 6px; color: #8e8e93; font-size: 11px; }
.info { flex: 1; margin-left: 18px; }
.info-title { color: #8e8e93; font-size: 11px; }
.info-text { margin-top: 4px; color: #f2f2f7; font-size: 14px; line-height: 20px; }
.info-warn { margin-top: 6px; color: #ff9f0a; font-size: 11px; line-height: 16px; }
.info-line { margin-top: 4px; color: #8e8e93; font-size: 11px; }
.row { flex-direction: row; margin-top: 14px; }
.row-secondary { margin-top: 10px; align-items: center; }
.btn-danger { background-color: #4a2b2b; }
.btn-disabled { opacity: .4; }
.reset-hint { margin-left: 10px; color: #636366; font-size: 10px; }
.btn { height: 34px; margin-right: 8px; padding-left: 14px; padding-right: 14px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.info-hint { margin-top: 12px; color: #636366; font-size: 11px; line-height: 16px; }
.btn:active { opacity: .75; }
</style>
