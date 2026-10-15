<template>
  <div class="page">
    <div class="top">
      <text class="title">笔上 QQ</text>
      <div class="top-actions"><div class="top-btn" @click="goDesktop"><text class="top-btn-txt">返回桌面</text></div></div>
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
  MODE_CHOICE_OFFICIAL,
  createAccountClient,
  decideCachedEntry,
  decideDeviceEntry,
  describeDecision,
  describeEntryState,
  ensureCustomDirectReadable,
  ensureDeviceRegistered,
  formatExpireText,
  loadHostModules,
  pageBridge,
  readAccountSession,
  readCustomDirect,
  readBgEngineLive,
  backupIdentityFile,
  readHardwareSerial,
  readIdentityStored,
  readStored,
  rememberInstance,
  serverBaseUrl,
  toastWith,
  writeAccountSession,
  writeIdentityStored,
  writeStored,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_entry',
  data: function () {
    return {
      Fetch: null, Dbase: null, Shell: null, Modal: null, Native: null,
      baseUrl: '', busy: false, failed: false, slowHint: false, hidden: false,
      navTarget: '', navLabel: '',
      stateText: '正在检查账号状态', detailText: '', accountQq: '', expireText: '',
    };
  },
  mounted: function () {
    var self = this;
    // 2026-09-25 性能埋点：记录页面挂载时刻，后面算 mount → env → nav 各段耗时
    this._mountedAt = Date.now();
    this.recordEntryDiag('mount', {});
    setTimeout(function () { self.bootstrap(); }, 300);
  },
  // 登录页返回时，Falcon 通常复用此前隐藏的入口页实例，不会再次触发 mounted。
  // 每次页面重新显示都重新读取本地会话，避免继续展示登录前的旧状态。
  onShow: function () {
    this.recordEntryDiag('show', { busy: this.busy });
    this.hidden = false;
    this.slowHint = false;
    this.bootstrap();
  },
  // Falcon 的页面复用不一定触发 onShow；keep-alive 路线走 activated。两个都接上，
  // 保证「重新显示时一定重新读会话」，不再停在登录前的旧文字上。
  activated: function () {
    this.recordEntryDiag('activated', { busy: this.busy });
    this.hidden = false;
    this.slowHint = false;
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
    // 2026-09-25 性能：诊断环改落**原生 Dbase**（文件写，毫秒级），不再占 Falcon 存储的读配额
    // （入口页曾经为它单独花 500ms hydrate）。读取用 `adb pull /userdisk/loli/datas/ob_entry_diag.db`。
    flushEntryDiag: function () {
      var queue = this._diagQueue || (this._diagQueue = []);
      if (!queue.length) return;
      var store = this.Native || this.Dbase;
      if (!store) return;
      try {
        var list = readStored(store, 'ob_entry_diag');
        if (!Array.isArray(list)) list = [];
        while (queue.length) list.push(queue.shift());
        while (list.length > 12) list.shift();
        writeStored(store, 'ob_entry_diag', list);
      } catch (_) {}
    },
    // 真机回归：入口页只要「该跳走却没跳走」，就不能只剩一行字。任何一个跳转意图都
    // 先武装兜底出口，5 秒后页面还没被隐藏（没跳成 / 后台校验挂了），就露出可点的按钮。
    armEscape: function (route) {
      var labels = {
        apps_qqbot: '进入聊天', apps_qqbot_deploy: '去处理运行环境', apps_qqbot_mode: '去选择部署方式',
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
        var modules = loadHostModules([pageRawBridge(), pageBridge(this), this, resolvePageBridge(this), (typeof $falcon !== 'undefined' && $falcon)]);
        if (!modules || !modules.Fetch) { this.fail('宿主网络模块不可用'); return; }
        // 2026-09-25 性能：每个键的读取在真机上约 0.5s（hydrate 已改并发），
        // 所以这里只 hydrate **真正用得到的**：ob_ws_config 是聊天/部署页才用的，入口页不需要。
        // 2026-09-25 性能（真机量化）：宿主 storage 单键读取约 500ms，且**内部串行** ——
        // 并发并不能加速（7 键并发仍是 3.5s），所以只能**减少键数**。
        // 这里只留 1 个确实要读 Falcon 的键；身份/令牌/模式/自有通道/快照都走**原生 Dbase 优先**
        // （`readIdentityStored`，文件读，毫秒级），诊断环也改落原生存储（见 recordEntryDiag）。
        // 2026-09-25 性能：**不再 hydrate Falcon**。组合存储已改为"写入同时落两份"，
        // 入口页用到的键（身份/令牌/会话/模式/自有通道/快照）都从原生 Dbase 读（毫秒级），
        // 少了每键约 500ms 的 Falcon 读 —— mount → env 从 ~3.8s 降到近 0。
        // 一次性迁移（2026-09-25）：双写改造**之前**写的键只在 Falcon 里，而入口页已不 hydrate Falcon，
        // 直接原生优先会把这些键读成空（真机表现：模式选择被读空、跳到选择页）。
        // 这里在**首次**运行时把那几个键 hydrate 一次并补写进原生存储，然后用标记位保证只做一次。
        var MIRROR_FLAG = 'ob_native_mirror_v1';
        // 只迁移**真正决定路由**且可能只在 Falcon 里的两个键（模式 / 自有通道）：
        // 身份与令牌在更早的版本就已双写；快照会由第一次完整路径原生写回。
        // 少读 4 个键 = 一次性代价从 8.6s 降到 ~1-2s（这一步只在升级后的第一次运行发生）。
        var legacyKeys = [MODE_CHOICE_KEY, CUSTOM_CHANNEL_KEY];
        // 注意：这里必须用 modules.Native —— `this.Native` 在这几行之后才赋值（踩过：写成 this.Native 时
        // 迁移被整块跳过，表现就是老键读空、入口页跳去模式选择页）。
        var nativeStore = modules.Native || null;
        var alreadyMirrored = false;
        try { alreadyMirrored = readStored(nativeStore, MIRROR_FLAG) === true; } catch (e) {}
        var tMigrate0 = Date.now();
        if (!alreadyMirrored && nativeStore) {
          try { if (modules.hydrate) await modules.hydrate(legacyKeys); } catch (e) {}
          for (var mi = 0; mi < legacyKeys.length; mi += 1) {
            var mk = legacyKeys[mi];
            try {
              var mv = readStored(this.Dbase, mk);
              if (mv !== null && mv !== undefined && mv !== '') writeStored(nativeStore, mk, mv);
            } catch (e) {}
          }
          try { writeStored(nativeStore, MIRROR_FLAG, true); } catch (e) {}
        }
        this._msHydrate = Date.now() - tMigrate0;
        this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Shell = modules.Shell; this.Modal = modules.Modal;
        this.Native = modules.Native || null;
        try {
          this.recordEntryDiag('env', {
            msSinceMount: Date.now() - (this._mountedAt || Date.now()),
            msHydrate: Number(this._msHydrate || 0),
            via: String(pageRawBridge.lastVia || ''),
            weexFound: String(pageRawBridge.weexFound || ''),
            weexType: String(pageRawBridge.weexType || ''),
            weexHasRequire: Boolean(pageRawBridge.weexHasRequire),
            keys: String(pageRawBridge.lastKeys || '').slice(0, 140),
            datas: String(pageRawBridge.lastDatas || ''),
            datasRead: String(pageRawBridge.lastDatasRead || ''),
            dbase: String(pageRawBridge.lastDbase || ''),
            dbaseRead: String(pageRawBridge.lastDbaseRead || ''),
            shell: String(pageRawBridge.lastShell || ''),
            native: Boolean(modules.Native),
            nativeRead: modules.Native ? typeof modules.Native.read : "none",
            storeRead: modules.Dbase ? typeof modules.Dbase.read : "none",
          });
        } catch (e) {}
        this.flushEntryDiag();
        this.baseUrl = serverBaseUrl(this.Dbase);
        // ===== 直连早退（2026-10-05）=====
        // 自有接入已改成直连用户自己的 NapCat（配置只存本地）：这类用户不需要设备登记、
        // 不需要会员/购买凭证，更不需要任何控制面请求——直接进聊天页。
        // 2026-10-05 两轮真机回归：配置可能在 Falcon（保存页没写成原生副本）、也可能连
        // Falcon 都被更新清掉（1.15.8 只自愈存储层，真机照样弹回配置页）。这里走四层兜底
        // 读取：原生 → 单键 hydrate → /userdisk/loli 持久文件，命中即回补各层
        //（见 ensureCustomDirectReadable 注释）。
        var directCfg = null;
        try {
          directCfg = await ensureCustomDirectReadable({ dbase: this.Dbase, nativeStore: this.Native, hydrate: modules.hydrate, shell: this.Shell });
        } catch (e) { directCfg = null; }
        if (directCfg) {
          this.recordEntryDiag('direct_entry', { endpoint: String(directCfg.endpoint).slice(0, 60), from: String(directCfg.__directFrom || 'store') });
          this.beacon('direct_entry', String(directCfg.__directFrom || 'store'));
          this.stateText = '正在进入聊天…';
          this.detailText = '直连你的 NapCat';
          this.hidden = false;
          this.navTo('apps_qqbot');
          return;
        }
        // ===== 后台引擎活着 → 直接进聊天（2026-10-05 主人拍板）=====
        // 配置读不到 ≠ 没配置：后台自动连接开着、引擎已经连上（ob_bg_state.connected）时，
        // 连接是真的、消息在收 —— 入口页没有任何理由再把关，弹回配置页更不对。
        // 聊天页打开后走 fg_opened 握手直接接管后台连接（_fullSyncFromDB / qqbot_bg_state）。
        // 只对直连用户放开（见 readBgEngineLive 注释），官方部署仍走原校验。
        var bgLive = null;
        try {
          bgLive = readBgEngineLive(this.Dbase, this.Native, readIdentityStored(this.Dbase, this.Native, MODE_CHOICE_KEY));
        } catch (e) { bgLive = null; }
        // 存储读不到不代表引擎没连（更新清 Falcon + 入口页拿不到原生存储时正是如此）：
        // 直接在全局总线上问引擎一声，≤800ms 应答。引擎活着且连的是直连 → 进聊天。
        if (!bgLive) { try { bgLive = await this.probeBgEngine(); } catch (e) { bgLive = null; } }
        if (bgLive) {
          this.recordEntryDiag('bg_live_entry', { endpoint: String(bgLive.endpoint || '').slice(0, 60) });
          this.beacon('bg_live_entry', String(bgLive.endpoint || '').slice(0, 40));
          this.stateText = '正在进入聊天…';
          this.detailText = '后台已在连接，直接接管';
          this.hidden = false;
          this.navTo('apps_qqbot');
          return;
        }
        // ===== 设备优先入口（2026-09-25）=====
        // 主人定的流程：新用户打开笔上QQ → **自动把设备注册成新设备（不输账号密码）** →
        // 「自由部署 / 官方部署」选择页；官方部署 = 先充会员（充到设备）→ 部署官方实例 →
        // 最后扫码登 QQ。老用户凭设备（本地 deviceId + 设备令牌）直接进去。
        // 身份优先读原生 Dbase（Falcon 存储被清空时它是唯一活下来的那份）
        var identity = readIdentityStored(this.Dbase, this.Native, DEVICE_IDENTITY_KEY) || {}; // 原生优先（Falcon 不做 hydrate，省 500ms）
        var session = readAccountSession(this.Dbase, this.Native); // 原生优先（双写保证新鲜）
        var credential = this.deviceCredential();
        var client = createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl, deviceToken: credential, token: this.accountToken() });
        if (!String(identity.deviceId || '') || !credential) {
          this.stateText = '正在登记这台设备…';
          this.detailText = '不用输入账号密码，登记后自动绑定会员';
          var selfEnroll = this;
          try {
            await ensureDeviceRegistered({
              client: client,
              dbase: this.Dbase,
              shell: this.Shell,
              nativeStore: this.Native,
              appVersion: 'loliapp',
              onSource: function (source, value, extra) {
                try {
                  writeStored(selfEnroll.Dbase, 'ob_identity_serial_src', {
                    source: String(source),
                    value: String(value).slice(0, 40),
                    hasShell: Boolean(extra && extra.hasShell),
                    attempts: (extra && extra.attempts ? extra.attempts : []).slice(0, 8),
                  });
                } catch (e) {}
              },
              onStage: function (stage, info) {
                var payload = {};
                if (info) { for (var key in info) { if (Object.prototype.hasOwnProperty.call(info, key)) payload[key] = info[key]; } }
                payload.native = Boolean(selfEnroll.Native);
                payload.shell = Boolean(selfEnroll.Shell);
                selfEnroll.recordEntryDiag('enroll_' + stage, payload);
              },
            });
          } catch (error) {
            this.recordEntryDiag('enroll_error', { message: String((error && error.message) || error), code: String((error && error.code) || '') });
            this.fail((error && error.message) || '设备登记失败，请检查网络后重试');
            return;
          }
          identity = readIdentityStored(this.Dbase, this.Native, DEVICE_IDENTITY_KEY) || identity;
          credential = this.deviceCredential();
          client = createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl, deviceToken: credential, token: this.accountToken() });
        }
        // 硬件串号链的**真机验证**（不清存储也能证明）：每次都读一遍并记下来源。
        // 已存身份仍然优先（见 resolveDeviceIdentity 注释），所以这里只观测、绝不改身份 ——
        // 既能证明"新设备能拿到 machine-id / CPU Serial"，又不会让这台在用设备变成"新设备"。
        if (this.Shell) {
          var selfProbe = this;
          try {
            readHardwareSerial(this.Shell, function (source, value, extra) {
              try {
                writeStored(selfProbe.Dbase, 'ob_identity_serial_src', {
                  source: String(source),
                  value: String(value).slice(0, 40),
                  hasShell: Boolean(extra && extra.hasShell),
                  attempts: (extra && extra.attempts ? extra.attempts : []).slice(0, 8),
                  at: Date.now(),
                });
              } catch (e) {}
            });
          } catch (e) {}
        }
        // 身份文件第三份冗余（Shell 可用时维护；失败不影响主流程）
        var identityBackedUp = false;
        try { identityBackedUp = backupIdentityFile(this.Shell, this.Dbase, this.Native); } catch (e) {}
        var registered = Boolean(String(identity.deviceId || '') && credential);
        this.recordEntryDiag('identity_backup', { shell: Boolean(this.Shell), file: Boolean(identityBackedUp), native: Boolean(this.Native) });
        // 直连早退已经用自愈方式读过了（directCfg 在作用域内），这里直接复用，不再重读
        var hasCustomChannel = Boolean(directCfg);
        var modeChoice = readIdentityStored(this.Dbase, this.Native, MODE_CHOICE_KEY);
        // 兜底（2026-09-25 真机死循环复盘）：原生副本缺失时必须补一次**单键** hydrate。
        // 否则模式选择被读成空值 → 入口页把用户弹回"选择部署方式" → 点了官方又跳回来（无限循环）。
        // 只补这一个键（约 0.5s 且仅发生在原生缺失时），不恢复整表 hydrate 的 3.5s。
        if (!modeChoice && modules.hydrate) {
          try { await modules.hydrate([MODE_CHOICE_KEY]); } catch (e) {}
          modeChoice = readStored(this.Dbase, MODE_CHOICE_KEY) || '';
          if (modeChoice) { try { writeStored(this.Native, MODE_CHOICE_KEY, modeChoice); } catch (e) {} }
        }
        // 本地已有官方实例记录的老设备按官方走，不再弹模式选择（否则会在升级后被多问一次）
        var hasOfficialInstance = Boolean(String(identity.instanceId || ''));
        var deviceId = String(identity.deviceId || (session && session.deviceId) || '');
        // 接入模式分流：已配好自有接入直接进聊天；两者都没有（既没自有接入、也没有官方实例）
        // 时先让用户选模式 —— 这一步对**新用户**就是「自由部署 / 官方部署」选择页。
        if (registered && !hasCustomChannel && String(modeChoice || '') !== MODE_CHOICE_OFFICIAL && !hasOfficialInstance) {
          this.stateText = '请选择部署方式';
          this.detailText = '自由部署用你自己的服务，官方部署由官方提供运行环境';
          this.navTo('apps_qqbot_mode');
          return;
        }
        // 缓存优先：本地已有账号会话且上次校验没过期时，立刻进聊天页，
        // 账号/订阅/实例校验放到后台继续跑（发现问题再跳转）。
        // 否则每次打开都要等 2 个串行 HTTP 往返，这就是"进消息页超过 3 秒"的主因。
        // 设备主键后，老用户即使账号会话过期，只要服务端确认过会员+实例也能走这条捷径。
        var snapshot = readIdentityStored(this.Dbase, this.Native, 'ob_account_snapshot') || {};
        // 2026-09-20 真机回归：捷径只能用「服务端最近一次确认过的」快照实例，不能用
        // identity.instanceId —— 后者是本地记忆，通道失效后不会被清空，于是会走进一条
        // 「进不去聊天、页面也没有任何按钮」的死路。
        var snapshotInstanceId = String(snapshot.instanceId || '');
        var cachedOk = decideCachedEntry({ session: session, snapshot: snapshot, now: Date.now(), deviceRegistered: registered });
        this.recordEntryDiag('decide', {
          registered: registered,
          modeChoice: String(modeChoice || ''),
          hasCustomChannel: hasCustomChannel,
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
        var credentialBad = false;
        // 2026-09-25 性能：instanceStatus 与 accountMe 互不依赖，**并发发起**（省一趟往返 ~200ms）。
        // 包一层 catch，避免前面提前 return 时留下未处理的 rejection。
        var tMe0 = Date.now();
        var instancePromise = null;
        try { instancePromise = client.instanceStatus().catch(function () { return null; }); } catch (_) { instancePromise = null; }
        try { me = await client.accountMe(); } catch (error) {
          var meCode = String((error && error.code) || '');
          var meStatus = Number((error && error.status) || 0);
          this.recordEntryDiag('me_error', { code: meCode, status: meStatus, message: String((error && error.message) || error).slice(0, 90) });
          if (isAccountMissing(error)) {
            // 2026-09-25：账号登录已整条删除（设备即身份），这里不再跳"登录账号"页，
            // 给一个可点的重试出口即可。
            this.stateText = '账号状态未就绪';
            this.detailText = (error && error.message) || '请稍后点「重新检查」';
            this.fail(this.detailText);
            return;
          }
          // 凭据失效（真机：笔上设备令牌在多次重装 / 服务端重启后可能已失效，表现是入口页停在错误卡）
          credentialBad = meCode === 'TOKEN_INVALID' || meCode === 'BOOTSTRAP_INVALID'
            || meCode === 'DEVICE_NOT_FOUND' || meStatus === 401;
          if (!credentialBad) throw error;
        }
        // 自愈一次：清掉本地设备令牌 → 重新登记（服务端按 serialHash 认**同一台设备**，
        // 实例绑定不变）→ 换到新令牌 → 再查一次。只做一次，避免失败循环。
        if (!me && credentialBad) {
          this.stateText = '正在刷新设备凭据…';
          this.detailText = '重新登记这台设备（不影响实例绑定）';
          this.recordEntryDiag('credential_heal', {});
          var selfHeal = this;
          try {
            writeIdentityStored(this.Dbase, this.Native, DEVICE_TOKEN_KEY, '');
            credential = '';
            var healed = await ensureDeviceRegistered({
              client: client,
              dbase: this.Dbase,
              shell: this.Shell,
              nativeStore: this.Native,
              appVersion: 'loliapp',
              onStage: function (stage, info) { selfHeal.recordEntryDiag('heal_' + stage, info || {}); },
            });
            credential = healed.deviceToken || this.deviceCredential();
            client = createAccountClient({ fetchModule: this.Fetch, baseUrl: this.baseUrl, deviceToken: credential, token: this.accountToken() });
            // 换了新凭据，实例查询要重新发起（旧 promise 是旧令牌的）
            try { instancePromise = client.instanceStatus().catch(function () { return null; }); } catch (_) { instancePromise = null; }
            me = await client.accountMe();
            this.recordEntryDiag('credential_healed', { hasToken: Boolean(credential), deviceId: String(healed.deviceId || '') });
          } catch (healError) {
            this.recordEntryDiag('credential_heal_failed', { message: String((healError && healError.message) || healError).slice(0, 90) });
            this.fail((healError && healError.message) || '设备凭据刷新失败，请检查网络后重试');
            return;
          }
        }
        // 2026-09-25 性能：accountMe 与 instanceStatus 互不依赖，并发发起（省一趟往返 ~200ms）。
        // 2026-09-24 真机事故（我自己引入）：宿主 Fetch 在个别情况下会把一次失败的请求
        // 变成"空的 2xx"（body 丢失），于是 me = {} —— 旧代码会据此①把存储里的账号会话
        // 覆盖成空值、②把快照写成 authorized:false、③把用户直接送去商店页。
        // 结果是"一次网络抖动 = 会员看起来消失了"。现在严格区分"服务端明确说了什么"和
        // "这次没问到"：只有真拿到 account/subscription 才写存储与做会员判定。
        var meUsable = Boolean(me && (me.account || me.subscription));
        this.recordEntryDiag('me', {
          usable: meUsable,
          hasAccount: Boolean(me && me.account),
          hasSubscription: Boolean(me && me.subscription),
          qqUin: String((me && me.account && me.account.qqUin) || ''),
          authorized: String(Boolean(me && me.subscription && me.subscription.authorized)),
        });
        if (!meUsable) {
          // 没问到就什么都别改：保留原会话/快照，给一个可点的重试出口（不跳商店）
          this.fail('暂时没拿到账号与会员状态，请检查网络后点「重新检查」');
          return;
        }
        if (me) {
          var meQq = String((me.account && me.account.qqUin) || '');
          var meAccountId = String((me.account && me.account.id) || '');
          this.accountQq = meQq;
          this.expireText = me.subscription && me.subscription.authorized ? formatExpireText(me.subscription.expiresAt) : '';
          // 只在真拿到身份时才写会话：绝不能把一份好的会话覆盖成空值
          if (meQq || meAccountId) {
            writeAccountSession(this.Dbase, { qqUin: meQq, nickname: me.account && me.account.nickname || '', accountId: meAccountId, deviceId: deviceId, baseUrl: this.baseUrl });
          }
          // 用上面并发发起的那次请求（已被 catch 包过，失败给 null）
          try {
            var instResp = instancePromise ? await instancePromise : null;
            instance = (instResp && instResp.instance) || null;
          } catch (_) { instance = null; }
          if (instance && instance.id) rememberInstance(this.Dbase, instance.id, this.Native);
        }
        this.recordEntryDiag('perf', {
          msHydrate: Number(this._msHydrate || 0),
          msAccountMe: Date.now() - tMe0,
          msSinceMount: Date.now() - (this._mountedAt || Date.now()),
        });
        try {
          writeIdentityStored(this.Dbase, this.Native, 'ob_account_snapshot', {
            qqUin: this.accountQq || '',
            authorized: Boolean(me && me.subscription && me.subscription.authorized),
            expiresAt: Number(me && me.subscription && me.subscription.expiresAt || 0) || 0,
            instanceId: (instance && instance.id) || '',
            updatedAt: Date.now(),
          });
        } catch (_) {}

        // 设备优先决策：会员（设备口径）→ 官方实例 → 最后扫码登 QQ
        var decision = decideDeviceEntry({
          registered: registered,
          hasCustomChannel: hasCustomChannel,
          modeChoice: modeChoice,
          hasOfficialInstance: hasOfficialInstance || Boolean(instance && instance.id),
          subscription: me && me.subscription || null,
          instance: instance,
          account: me && me.account || null,
        });
        this.recordEntryDiag('decision', { step: String(decision.step || ''), route: String(decision.route || ''), action: String(decision.action || '') });
        this.beacon('decision_' + String(decision.route || ''), String(decision.step || ''));
        this.stateText = describeDecision(decision);
        this.detailText = decision.action === 'open_chat' ? '正在进入聊天…' : describeEntryState(decision.state);
        if (!decision.route) { this.fail('暂时无法判断下一步，请点「重新检查」'); return; }
        this.navTo(decision.route);
      } catch (error) {
        this.fail(error && error.message ? error.message : '连接失败');
      } finally {
        this.busy = false;
        if (this.bootAgain) { this.bootAgain = false; this.bootstrap(); }
      }
    },
    // 设备令牌同样原生优先（与服务端登记时写的是同一份）
    deviceCredential: function () { return String(readIdentityStored(this.Dbase, this.Native, DEVICE_TOKEN_KEY) || ''); },
    // 入口决策信标（2026-10-06，临时）：决策结果 GET 到商店站，nginx 日志落档，
    // "又弹回配置页"从此有远端证据（走哪个分支、什么时间）。
    beacon: function (tag, via) {
      try {
        if (!this.Fetch || typeof this.Fetch.fetch !== 'function') return;
        var p = { t: Date.now(), app: 'entry', tag: String(tag || '').slice(0, 32), via: String(via || '').slice(0, 40) };
        this.Fetch.fetch('https://sq.loliyc.com/d/' + encodeURIComponent(JSON.stringify(p)), { method: 'GET' })
          .then(function () {}, function () {});
      } catch (e) {}
    },
    // 全局总线探测后台引擎（2026-10-05）：trigger 'qqbot_bg_command'{action:'ping'}，
    // 桌面页的引擎无论前后台都会用 'qqbot_bg_alive' 应答（见 qqBgMixin handleQQBgCommand）。
    // 800ms 无应答（引擎没起 / 桌面页不在）返回 null，绝不能把入口页卡住。
    probeBgEngine: function () {
      return new Promise(function (resolve) {
        if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.on !== 'function' || typeof $falcon.trigger !== 'function') {
          resolve(null);
          return;
        }
        var done = false;
        var finish = function (value) {
          if (done) return;
          done = true;
          try { $falcon.off('qqbot_bg_alive', handler); } catch (e) {}
          resolve(value);
        };
        var handler = function (e) {
          var p = e && e.data !== undefined ? e.data : e;
          if (!p || typeof p !== 'object') { finish(null); return; }
          if (p.connected === true && p.direct === true) finish({ connected: true, endpoint: String(p.wsUrl || '') });
          else finish(null);
        };
        try {
          $falcon.on('qqbot_bg_alive', handler);
          $falcon.trigger('qqbot_bg_command', { action: 'ping', data: {} });
        } catch (e) { finish(null); return; }
        setTimeout(function () { finish(null); }, 800);
      });
    },
    // 后台校验：不阻塞进聊天页；发现账号失效/会员过期再跳转，并把快照写回本地。
    verifyInBackground: function (client, deviceId) {
      var self = this;
      setTimeout(async function () {
        try {
          var me = await client.accountMe();
          var instance = null;
          // 与前台同一条判据：没真拿到 account/subscription 就当"这次没问到"，
          // 什么都不写、也不跳转（否则一次响应异常就会把快照写成"未授权"并把用户送进商店）。
          if (!(me && (me.account || me.subscription))) {
            self.recordEntryDiag('bg_skipped', { reason: 'me-unusable' });
            return;
          }
          try { instance = (await client.instanceStatus()).instance || null; } catch (_) {}
          if (instance && instance.id) rememberInstance(self.Dbase, instance.id, self.Native);
          var subscription = (me && me.subscription) || null;
          // 会话自修（2026-09-25）：快速路径不查 me，所以存储里的账号会话可能停在旧值/空值上。
          // 后台校验既然真拿到了账号，就顺手把会话补回正确值（**仍然只在有身份时才写**）。
          try {
            var bgQq = String((me.account && me.account.qqUin) || '');
            var bgAccountId = String((me.account && me.account.id) || '');
            if (bgQq || bgAccountId) {
              writeAccountSession(self.Dbase, {
                qqUin: bgQq,
                nickname: String((me.account && me.account.nickname) || ''),
                accountId: bgAccountId,
                deviceId: String((me.account && me.account.deviceId) || ''),
                baseUrl: self.baseUrl,
              });
            }
          } catch (_) {}
          try {
            writeIdentityStored(self.Dbase, self.Native, 'ob_account_snapshot', {
              qqUin: (me && me.account && me.account.qqUin) || '',
              authorized: Boolean(subscription.authorized),
              expiresAt: Number(subscription.expiresAt || 0) || 0,
              instanceId: (instance && instance.id) || '',
              updatedAt: Date.now(),
            });
          } catch (_) {}
          // 只在"真的不能用"时才打断用户：设备/会员/实例走到哪一步就跳哪一步
          // （设备优先：不再因为"还没绑 QQ"就一律弹登录页）
          var identity = readIdentityStored(self.Dbase, self.Native, DEVICE_IDENTITY_KEY) || {};
          var decision = decideDeviceEntry({
            registered: true,
            // 2026-09-25：这里也必须**原生优先**读（入口页已不 hydrate Falcon，
            // 用 readStored 会读成空 → 后台校验又会把用户弹回选择页）。
            hasCustomChannel: Boolean(readCustomDirect(self.Dbase, self.Native)),
            modeChoice: readIdentityStored(self.Dbase, self.Native, MODE_CHOICE_KEY),
            hasOfficialInstance: Boolean(String(identity.instanceId || '')),
            subscription: subscription,
            instance: instance,
            account: (me && me.account) || null,
          });
          self.recordEntryDiag('bg', { route: String(decision.route || ''), action: String(decision.action || ''), state: String(decision.state || '') });
          // 也要接受 apps_qqbot_mode：没有有效会员时它会引导用户先选部署方式（2026-09-25 主人要求）
          if (decision.route === 'apps_qqbot_shop' || decision.route === 'apps_qqbot_deploy' || decision.route === 'apps_qqbot_mode') {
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
  // 静态 require（不要加 typeof 守卫：打包器只改写调用，不改 typeof，守卫会把可用路径挡掉）
  try {
    var mod = require('bridge');
    if (mod) { out = mod; via = 'require'; } else { via = 'require-empty'; }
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
