<template>
  <div class="page">
    <div class="top">
      <text class="title">笔上 QQ</text>
      <div class="top-actions"><div class="top-btn" @click="logout"><text class="top-btn-txt">退出登录</text></div><div class="top-btn" @click="goDesktop"><text class="top-btn-txt">返回桌面</text></div></div>
    </div>
    <div class="body">
      <div class="card">
        <text class="card-title">{{ stateText }}</text>
        <text class="card-sub">{{ detailText }}</text>
        <text class="card-line" v-if="accountQq">账号 QQ {{ accountQq }}</text>
        <text class="card-line" v-if="expireText">会员到期 {{ expireText }}</text>
        <div class="row" v-if="failed">
          <div class="btn btn-primary" @click="bootstrap"><text class="btn-txt">重试</text></div>
          <div class="btn" @click="openShop"><text class="btn-txt">购买 / 续费</text></div>
        </div>
      </div>
      <text class="hint">笔上 QQ 只连接自有服务器；手机端可打开用户网站查看订单与发票。</text>
    </div>
  </div>
</template>

<script>
import {
  ACCOUNT_SESSION_KEY,
  DEVICE_IDENTITY_KEY,
  DEVICE_TOKEN_KEY,
  createAccountClient,
  decideEntryStep,
  describeDecision,
  describeEntryState,
  formatExpireText,
  isOwnServerUrl,
  loadHostModules,
  readAccountSession,
  readConnectionConfig,
  readStored,
  rememberInstance,
  serverBaseUrl,
  shouldStartQqLogin,
  toastWith,
  clearLocalQqSession,
  confirmLogout,
  writeAccountSession,
  writeStored,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_entry',
  data: function () {
    return {
      Fetch: null, Dbase: null, Shell: null, Modal: null,
      baseUrl: '', busy: false, failed: false,
      stateText: '正在检查账号状态', detailText: '', accountQq: '', expireText: '',
    };
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.bootstrap(); }, 300);
  },
  // 登录页返回时，Falcon 通常复用此前隐藏的入口页实例，不会再次触发 mounted。
  // 每次页面重新显示都重新读取本地会话，避免继续展示登录前的旧状态。
  onShow: function () {
    if (this.busy) return;
    this.bootstrap();
  },
  methods: {
    toast: function (msg) { toastWith(this.Modal, msg); },
    logout: function () { confirmLogout(this.Modal, function () { clearLocalQqSession(this.Dbase); this.navTo('apps_qqbot_login'); }.bind(this)); },
    goDesktop: function () {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo('desktop');
    },
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') { $falcon.navTo(route, { from: 'apps_qqbot_entry' }); return true; }
      this.toast('无法跳转页面');
      return false;
    },
    async bootstrap() {
      if (this.busy) return;
      this.busy = true;
      this.failed = false;
      this.stateText = '正在连接自有服务器';
      this.detailText = '';
      try {
        var modules = loadHostModules((typeof $falcon !== 'undefined' && $falcon) || resolvePageBridge(this) || this);
        if (!modules || !modules.Fetch) { this.fail('宿主网络模块不可用'); return; }
        if (modules.hydrate) await modules.hydrate([DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, ACCOUNT_SESSION_KEY, 'ob_ws_config']);
        this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Shell = modules.Shell; this.Modal = modules.Modal;
        this.baseUrl = serverBaseUrl(this.Dbase);
        var identity = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
        var session = readAccountSession(this.Dbase);
        var credential = this.deviceCredential();
        var bootstrapToken = String(identity.bootstrapToken || '');
        if (shouldStartQqLogin({ session: session, identity: identity, deviceToken: credential, bootstrapToken: bootstrapToken })) {
          // 账号会话丢了/失效 ≠ 连接不可用：设备身份 + deviceToken + 实例 ID
          // 还在时后台正靠它收消息，聊天页 bootstrapOwnConnection 也能照常连。
          // 先放行进聊天页，别把已连接的用户踢去登录页重新输地址
          // （2026-09-14 用户实踩"明明连上了还要求我"）。
          if (this.usableDeviceConnection()) {
            this.stateText = '正在进入聊天…';
            this.detailText = '使用已登记设备连接';
            this.navTo('apps_qqbot');
            return;
          }
          // 无账号但已配置自定义 WS（自建 OneBot）：直接进聊天页用旧配置连，
          // 不强制走账号登录；要改地址可从聊天页设置进登录页的「自定义连接」
          var savedWs = readStored(this.Dbase, 'ob_ws_config') || {};
          if (savedWs && typeof savedWs.wsUrl === 'string' && /^wss?:\/\//i.test(savedWs.wsUrl)
              && !isOwnServerUrl(savedWs.wsUrl)) {
            this.stateText = '正在进入聊天…';
            this.detailText = '使用自定义连接';
            this.navTo('apps_qqbot');
            return;
          }
          this.stateText = '请先扫码登录账号';
          this.detailText = '登录成功后会自动登记当前设备并继续';
          this.navTo('apps_qqbot_login');
          return;
        }
        var deviceId = String(session && session.deviceId || identity.deviceId || '');
        var client = createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl, deviceToken: credential, token: this.accountToken() });
        // 缓存优先：本地已有账号会话且上次校验没过期时，立刻进聊天页，
        // 账号/订阅/实例校验放到后台继续跑（发现问题再跳转）。
        // 否则每次打开都要等 2 个串行 HTTP 往返，这就是"进消息页超过 3 秒"的主因。
        var snapshot = readStored(this.Dbase, 'ob_account_snapshot') || {};
        var cachedOk = Boolean(session && (session.accountId || session.qqUin))
          && snapshot.authorized !== false
          && (!snapshot.expiresAt || Number(snapshot.expiresAt) > Date.now());
        if (cachedOk) {
          this.stateText = '正在进入聊天…';
          this.detailText = '后台校验账号与会员状态';
          this.navTo('apps_qqbot');
          this.verifyInBackground(client, deviceId);
          return;
        }
        var me = null;
        var instance = null;
        try { me = await client.accountMe(); } catch (error) {
          if (isAccountMissing(error)) {
            if (this.usableDeviceConnection()) {
              // 账号会话被服务端判失效，但设备连接仍可用：先进聊天页保持可用，
              // 重新登录账号的入口在聊天页设置的「账号与服务器」里
              this.stateText = '正在进入聊天…';
              this.detailText = '账号需重新登录，现有连接不受影响';
              this.navTo('apps_qqbot');
              return;
            }
            this.stateText = '请重新扫码登录账号';
            this.detailText = error && error.message ? error.message : '账号会话已失效';
            this.navTo('apps_qqbot_login');
            return;
          }
          throw error;
        }
        if (me) {
          this.accountQq = me.account && me.account.qqUin || '';
          this.expireText = me.subscription && me.subscription.authorized ? formatExpireText(me.subscription.expiresAt) : '';
          writeAccountSession(this.Dbase, { qqUin: this.accountQq, nickname: me.account && me.account.nickname || '', accountId: me.account && me.account.id || '', deviceId: deviceId, baseUrl: this.baseUrl });
          try { instance = (await client.instanceStatus()).instance || null; } catch (_) { instance = null; }
          if (instance && instance.id) rememberInstance(this.Dbase, instance.id);
        }
        try {
          writeStored(this.Dbase, 'ob_account_snapshot', {
            qqUin: this.accountQq || '',
            authorized: Boolean(me && me.subscription && me.subscription.authorized),
            expiresAt: Number(me && me.subscription && me.subscription.expiresAt || 0) || 0,
            instanceId: (instance && instance.id) || '',
            updatedAt: Date.now(),
          });
        } catch (_) {}

        var decision = decideEntryStep({ account: me && me.account || null, subscription: me && me.subscription || null, instance: instance });
        this.stateText = describeDecision(decision);
        this.detailText = decision.action === 'open_chat' ? '正在进入聊天…' : describeEntryState(decision.state);
        this.navTo(decision.route);
      } catch (error) {
        this.fail(error && error.message ? error.message : '连接失败');
      } finally { this.busy = false; }
    },
    deviceCredential: function () { return String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || ''); },
    usableDeviceConnection: function () {
      // 设备连接可用 = deviceToken + 实例 ID 都在（后台引擎就靠它们连着收消息）。
      // 与账号会话无关：会话失效只影响账号管理/会员校验，不影响实例 WebSocket。
      try {
        var cfg = readConnectionConfig(this.Dbase);
        return !!(cfg && typeof cfg.wsUrl === 'string' && /^wss?:\/\//i.test(cfg.wsUrl));
      } catch (e) { return false; }
    },
    // 后台校验：不阻塞进聊天页；发现账号失效/会员过期再跳转，并把快照写回本地。
    verifyInBackground: function (client, deviceId) {
      var self = this;
      setTimeout(async function () {
        try {
          var me = await client.accountMe();
          var instance = null;
          try { instance = (await client.instanceStatus()).instance || null; } catch (_) {}
          if (instance && instance.id) rememberInstance(self.Dbase, instance.id);
          var subscription = (me && me.subscription) || {};
          try {
            writeStored(self.Dbase, 'ob_account_snapshot', {
              qqUin: (me && me.account && me.account.qqUin) || '',
              authorized: Boolean(subscription.authorized),
              expiresAt: Number(subscription.expiresAt || 0) || 0,
              instanceId: (instance && instance.id) || '',
              updatedAt: Date.now(),
            });
          } catch (_) {}
          // 只在"真的不能用"时才打断用户：账号失效 → 登录页；会员过期 → 购买页
          var decision = decideEntryStep({ account: (me && me.account) || null, subscription: subscription, instance: instance });
          // 账号会话失效但设备连接还在时，不把正在聊天的用户拽去登录页；
          // 重新登录的入口留在聊天页设置的「账号与服务器」
          if (decision.route === 'apps_qqbot_login' && self.usableDeviceConnection()) {
            return;
          }
          if (decision.route === 'apps_qqbot_login' || decision.route === 'apps_qqbot_shop' || decision.route === 'apps_qqbot_deploy') {
            self.navTo(decision.route);
          }
        } catch (_) {
          // 后台校验失败不影响已进入的聊天页（下次打开会用新快照再判）
        }
      }, 0);
    },
    accountToken: function () {
      var session = readStored(this.Dbase, ACCOUNT_SESSION_KEY);
      return session && session.sessionToken ? String(session.sessionToken) : '';
    },
    openShop: function () { this.navTo('apps_qqbot_shop'); },
    fail: function (message) {
      this.failed = true;
      this.stateText = '暂时无法进入 QQ';
      this.detailText = message || '请稍后重试';
    },
  },
};

function isAccountMissing(error) {
  var code = error && error.code;
  return code === 'ACCOUNT_REQUIRED' || code === 'ACCOUNT_NOT_CONFIGURED';
}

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
</script>

<style>
.page { flex: 1; background-color: #1c1c1e; padding: 16px 20px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; justify-content: space-between; height: 44px; }
.top-actions { flex-direction: row; align-items: center; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.top-btn { height: 30px; padding-left: 12px; padding-right: 12px; border-radius: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.top-btn-txt { color: #f2f2f7; font-size: 12px; }
.body { flex: 1; padding-top: 6px; }
.card { padding: 18px; border-radius: 14px; background-color: #2c2c2e; }
.card-title { color: #ffffff; font-size: 18px; font-weight: bold; }
.card-sub { margin-top: 8px; color: #aeaeb2; font-size: 13px; line-height: 19px; }
.card-line { margin-top: 6px; color: #32d74b; font-size: 12px; }
.row { flex-direction: row; margin-top: 14px; }
.btn { height: 34px; margin-right: 8px; padding-left: 14px; padding-right: 14px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.hint { margin-top: 12px; color: #8e8e93; font-size: 11px; line-height: 16px; }
.btn:active { opacity: .75; }
</style>
