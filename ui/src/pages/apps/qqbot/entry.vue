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
        <!-- 真机回归（2026-09-20）：入口页出现过「只剩一行字、没有任何按钮」的死角
             （Falcon 复用页面实例时可能不触发 onShow，重查也就没发生）。这里**永远**
             留一个可点出口，卡在哪一步用户都能自己重来。 -->
        <div class="row">
          <div class="btn btn-primary" v-if="slowHint" @click="retryNav"><text class="btn-txt">{{ navLabel }}</text></div>
          <div class="btn" v-if="!failed" :class="{ 'btn-primary': !slowHint }" @click="bootstrap"><text class="btn-txt">重新检查</text></div>
        </div>
        <text class="card-sub" v-if="slowHint">等太久没反应了，点上面按钮继续。</text>
      </div>
      <!-- 方案 B：本机 ≥2 个账号时每次进入都先选账号（各账号历史/未读/实例互相独立）。 -->
      <div class="acct-list" v-if="accounts.length >= 2">
        <div class="acct-item" v-for="item in accounts" :key="item.qqUin" @click="enterAccount(item)">
          <text class="acct-qq">QQ {{ item.qqUin }}</text>
          <text class="acct-nick">{{ item.nickname || '（未设置昵称）' }}</text>
        </div>
        <div class="row">
          <div class="btn" @click="navTo('apps_qqbot_login')"><text class="btn-txt">＋ 添加账号</text></div>
        </div>
      </div>
      <text class="hint">笔上 QQ 只连接自有服务器；手机端可打开用户网站查看订单与发票。</text>
    </div>
  </div>
</template>

<script>
import {
  ACCOUNT_SESSION_KEY,
  CUSTOM_CHANNEL_KEY,
  DEVICE_IDENTITY_KEY,
  DEVICE_TOKEN_KEY,
  MODE_CHOICE_KEY,
  createAccountClient,
  decideCachedEntry,
  decideEntryStep,
  decideModeRoute,
  describeDecision,
  describeEntryState,
  formatExpireText,
  loadHostModules,
  readAccountSession,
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
import { readAccounts, setCurrentAccount, currentAccountQq } from '../../../res/qq-multi-account.js';

export default {
  name: 'qqbot_entry',
  data: function () {
    return {
      Fetch: null, Dbase: null, Shell: null, Modal: null,
      baseUrl: '', busy: false, failed: false, slowHint: false, hidden: false,
      navTarget: '', navLabel: '',
      accounts: [], picked: false,
      stateText: '正在检查账号状态', detailText: '', accountQq: '', expireText: '',
    };
  },
  mounted: function () {
    var self = this;
    this.recordEntryDiag('mount', {});
    setTimeout(function () { self.bootstrap(); }, 300);
  },
  // 登录页返回时，Falcon 通常复用此前隐藏的入口页实例，不会再次触发 mounted。
  // 每次页面重新显示都重新读取本地会话，避免继续展示登录前的旧状态。
  onShow: function () {
    this.recordEntryDiag('show', { busy: this.busy });
    this.hidden = false;
    this.slowHint = false;
    // 每次重新显示入口页都要重新问一次（Falcon 会复用页面实例，不重跑 mounted）。
    this.picked = false;
    this.bootstrap();
  },
  // Falcon 的页面复用不一定触发 onShow；keep-alive 路线走 activated。两个都接上，
  // 保证「重新显示时一定重新读会话」，不再停在登录前的旧文字上。
  activated: function () {
    this.recordEntryDiag('activated', { busy: this.busy });
    this.hidden = false;
    this.slowHint = false;
    this.picked = false;
    this.bootstrap();
  },
  // 页面被隐藏 = 跳转确实生效了；据此取消「没跳走」的兜底提示。
  onHide: function () {
    this.hidden = true;
    this.slowHint = false;
    this.recordEntryDiag('hide', {});
    if (this._escapeTimer) { clearTimeout(this._escapeTimer); this._escapeTimer = null; }
  },
  methods: {
    toast: function (msg) { toastWith(this.Modal, msg); },
    // 入口页的诊断环，便于真机排查「到底走到哪个分支」（与聊天页的 ob_sync_diag 同款用法）。
    // mounted/onShow 触发时宿主存储还没拿到，所以先缓存在内存里，等 Dbase 就绪再一起落盘
    // ——否则最关键的「生命周期到底有没有触发」这类证据会丢，真机排查就变成猜。
    recordEntryDiag: function (stage, extra) {
      var item = { stage: String(stage || ''), ts: Date.now() };
      if (extra) { for (var key in extra) { if (Object.prototype.hasOwnProperty.call(extra, key)) item[key] = extra[key]; } }
      var queue = this._diagQueue || (this._diagQueue = []);
      queue.push(item);
      if (!this.Dbase) return;
      this.flushEntryDiag();
    },
    flushEntryDiag: function () {
      var queue = this._diagQueue || (this._diagQueue = []);
      if (!this.Dbase || !queue.length) return;
      try {
        var list = readStored(this.Dbase, 'ob_entry_diag');
        if (!Array.isArray(list)) list = [];
        while (queue.length) list.push(queue.shift());
        while (list.length > 12) list.shift();
        writeStored(this.Dbase, 'ob_entry_diag', list);
      } catch (_) {}
    },
    // 真机回归：入口页只要「该跳走却没跳走」，就不能只剩一行字。任何一个跳转意图都
    // 先武装兜底出口，5 秒后页面还没被隐藏（没跳成 / 后台校验挂了），就露出可点的按钮。
    armEscape: function (route) {
      var labels = {
        apps_qqbot: '进入聊天', apps_qqbot_deploy: '去处理运行环境', apps_qqbot_login: '去登录',
        apps_qqbot_shop: '购买 / 续费', apps_qqbot_mode: '选择接入方式', apps_qqbot_custom: '配置自有接入',
      };
      this.navTarget = String(route || 'apps_qqbot_deploy');
      this.navLabel = labels[this.navTarget] || '继续';
      var self = this;
      if (this._escapeTimer) { clearTimeout(this._escapeTimer); this._escapeTimer = null; }
      this._escapeTimer = setTimeout(function () {
        self._escapeTimer = null;
        if (self.hidden) return;
        self.slowHint = true;
        self.recordEntryDiag('escape_shown', { target: self.navTarget });
      }, 5000);
    },
    retryNav: function () { this.slowHint = false; this.navTo(this.navTarget || 'apps_qqbot_deploy'); },
    logout: function () { confirmLogout(this.Modal, function () { clearLocalQqSession(this.Dbase); this.navTo('apps_qqbot_login'); }.bind(this)); },
    goDesktop: function () {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo('desktop');
    },
    navTo: function (route) {
      this.armEscape(route);
      var hasNavTo = typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function';
      if (hasNavTo) {
        var ok = false;
        try {
          var returned = $falcon.navTo(route, { from: 'apps_qqbot_entry' });
          ok = returned !== false;
          this.recordEntryDiag('nav', { route: String(route), returned: String(returned === undefined ? 'undefined' : returned) });
        } catch (error) {
          this.recordEntryDiag('nav_error', { route: String(route), message: String((error && error.message) || error) });
        }
        if (ok) return true;
      } else {
        this.recordEntryDiag('nav_missing', { route: String(route) });
      }
      this.toast('无法跳转页面');
      return false;
    },
    async bootstrap() {
      // 真机回归：登录回来时 onShow 可能在上一轮校验还没跑完时触发。原来的写法直接
      // return，重查就被丢掉了，页面停在登录前的旧文字上。改成排队补跑一次。
      if (this.busy) { this.bootAgain = true; return; }
      this.bootAgain = false;
      this.busy = true;
      this.failed = false;
      this.stateText = '正在连接自有服务器';
      this.detailText = '';
      try {
        var modules = loadHostModules((typeof $falcon !== 'undefined' && $falcon) || resolvePageBridge(this) || this);
        if (!modules || !modules.Fetch) { this.fail('宿主网络模块不可用'); return; }
        if (modules.hydrate) await modules.hydrate([DEVICE_IDENTITY_KEY, DEVICE_TOKEN_KEY, ACCOUNT_SESSION_KEY, 'ob_ws_config', MODE_CHOICE_KEY, CUSTOM_CHANNEL_KEY, 'ob_account_snapshot', 'ob_entry_diag']);
        this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Shell = modules.Shell; this.Modal = modules.Modal;
        this.flushEntryDiag();
        this.baseUrl = serverBaseUrl(this.Dbase);
        // 方案 B：本机有 ≥2 个账号时，每次进入都先让主人选一个。选择即写会话，
        // 后续的实例解析、游标、消息命名空间全部按所选账号的口径走。
        var accountList = readAccounts(this.Dbase);
        this.recordEntryDiag('accounts', { count: accountList.length, picked: this.picked });
        if (accountList.length >= 2 && !this.picked) {
          this.accounts = accountList;
          this.stateText = '请选择要进入的账号';
          this.detailText = '每个 QQ 的历史、未读与实例各自独立';
          return;
        }
        this.accounts = [];
        var identity = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
        var session = readAccountSession(this.Dbase);
        var credential = this.deviceCredential();
        var bootstrapToken = String(identity.bootstrapToken || '');
        if (shouldStartQqLogin({ session: session, identity: identity, deviceToken: credential, bootstrapToken: bootstrapToken })) {
          this.stateText = '请先登录账号';
          this.detailText = '登录成功后会自动登记当前设备并继续';
          this.navTo('apps_qqbot_login');
          return;
        }
        // 接入模式分流（spec §7）：已配好自有接入直接进聊天；选过官方服务的照旧；
        // 两者都没有（既没自有接入、本地也没有官方实例）时先让用户选模式。
        var modeRoute = decideModeRoute({
          hasCustomChannel: Boolean(readStored(this.Dbase, CUSTOM_CHANNEL_KEY)),
          hasOfficialInstance: Boolean(String(identity.instanceId || '')),
          modeChoice: readStored(this.Dbase, MODE_CHOICE_KEY),
        });
        if (modeRoute) { this.stateText = '请选择接入方式'; this.detailText = ''; this.navTo(modeRoute); return; }
        var deviceId = String(session && session.deviceId || identity.deviceId || '');
        var client = createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl, deviceToken: credential, token: this.accountToken() });
        // 缓存优先：本地已有账号会话且上次校验没过期时，立刻进聊天页，
        // 账号/订阅/实例校验放到后台继续跑（发现问题再跳转）。
        // 否则每次打开都要等 2 个串行 HTTP 往返，这就是"进消息页超过 3 秒"的主因。
        var snapshot = readStored(this.Dbase, 'ob_account_snapshot') || {};
        // 2026-09-20 真机回归：捷径只能用「服务端最近一次确认过的」快照实例，不能用
        // identity.instanceId —— 后者是本地记忆，通道失效后不会被清空，于是会走进一条
        // 「进不去聊天、页面也没有任何按钮」的死路。
        var snapshotInstanceId = String(snapshot.instanceId || '');
        var cachedOk = decideCachedEntry({ session: session, snapshot: snapshot, now: Date.now() });
        this.recordEntryDiag('decide', {
          modeRoute: String(modeRoute || ''),
          hasSession: Boolean(session && (session.accountId || session.qqUin)),
          identityInstanceId: String(identity.instanceId || ''),
          snapshotInstanceId: snapshotInstanceId,
          snapshotAuthorized: String(snapshot.authorized),
          cachedOk: cachedOk,
        });
        if (cachedOk) {
          this.stateText = '正在进入聊天…';
          this.detailText = '后台校验账号与会员状态';
          this.hidden = false;
          // navTo 内部会武装兜底出口（armEscape），这里不再单独调用。
          this.navTo('apps_qqbot');
          this.verifyInBackground(client, deviceId);
          return;
        }
        var me = null;
        var instance = null;
        try { me = await client.accountMe(); } catch (error) {
          if (isAccountMissing(error)) {
            this.stateText = '请重新登录账号';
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
      } finally {
        this.busy = false;
        if (this.bootAgain) { this.bootAgain = false; this.bootstrap(); }
      }
    },
    deviceCredential: function () { return String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || ''); },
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
          self.recordEntryDiag('bg', { route: String(decision.route || ''), action: String(decision.action || ''), state: String(decision.state || '') });
          if (decision.route === 'apps_qqbot_login' || decision.route === 'apps_qqbot_shop' || decision.route === 'apps_qqbot_deploy') {
            self.navTo(decision.route);
          }
        } catch (error) {
          // 2026-09-20 真机回归：后台校验失败原来被静默吞掉，走捷径的页面就永远停在
          // 「正在进入聊天…」——没按钮、不自恢复。这里必须给出可点的出口：
          // 清掉可能过期的快照（让重试走完整网络校验）并露出重试按钮。
          self.recordEntryDiag('bg_error', { message: String((error && error.message) || error), code: String((error && error.code) || '') });
          try { writeStored(self.Dbase, 'ob_account_snapshot', null); } catch (_) {}
          self.fail((error && error.message) || '后台校验失败，请检查网络后重试');
        }
      }, 0);
    },
    accountToken: function () {
      var session = readStored(this.Dbase, ACCOUNT_SESSION_KEY);
      return session && session.sessionToken ? String(session.sessionToken) : '';
    },
    // 选账号进入：先把该账号写成「当前会话」，再走原有校验流程。
    // 不写会话就进聊天页，连接会带着上一个账号的令牌，两个 QQ 就会串在一起。
    enterAccount: function (item) {
      var qq = String((item && item.qqUin) || '').trim();
      if (!qq || !this.Dbase) return;
      var identity = readStored(this.Dbase, DEVICE_IDENTITY_KEY) || {};
      this.picked = true;
      this.recordEntryDiag('pick', { qqUin: qq });
      var previous = currentAccountQq(this.Dbase);
      // 实例/连接缓存是全局键：换账号必须清掉，否则新账号会拿着上一个账号的
      // 实例 id 去连通道（真机上表现为「连到别人的会话、一直重连」）。
      if (previous && previous !== qq) {
        try { this.Dbase.write('ob_ws_config', null); } catch (_) {}
        try { this.Dbase.write('ob_account_snapshot', null); } catch (_) {}
      }
      setCurrentAccount(this.Dbase, qq);
      writeAccountSession(this.Dbase, {
        qqUin: qq,
        nickname: String(item.nickname || ''),
        accountId: String(item.accountId || ''),
        sessionToken: String(item.sessionToken || ''),
        deviceId: String(item.deviceId || identity.deviceId || ''),
        baseUrl: this.baseUrl,
      });
      this.bootstrap();
    },
    openShop: function () { this.navTo('apps_qqbot_shop'); },
    fail: function (message) {
      this.failed = true;
      this.slowHint = false;
      if (this._escapeTimer) { clearTimeout(this._escapeTimer); this._escapeTimer = null; }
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
.acct-list { margin-top: 10px; }
.acct-item { flex-direction: row; align-items: center; justify-content: space-between; height: 40px; margin-bottom: 8px; padding-left: 14px; padding-right: 14px; border-radius: 10px; background-color: #2c2c2e; }
.acct-qq { color: #ffffff; font-size: 15px; font-weight: 600; }
.acct-nick { color: #aeaeb2; font-size: 12px; }
.btn:active { opacity: .75; }
</style>
