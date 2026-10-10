<template>
  <div class="page">
    <div class="top">
      <text class="title">自有 NapCat</text>
      <div class="top-actions"><div class="top-btn" @click="goBack"><text class="top-btn-txt">返回</text></div></div>
    </div>
    <scroller class="body" scroll-direction="vertical" show-scrollbar="false">
      <div class="card">
        <text class="card-title">{{ stepTitle }}</text>
        <text class="card-sub">{{ stepHint }}</text>

        <!-- 0) 先填 QQ 号（2026-09-25 方案 A）
             自有通道在服务端**按 QQ 号**建（一个 QQ 一条），而账号登录已整条删除 ——
             所以这里让用户填一次自己的 QQ 号，只填号码、不需要密码。 -->
        <div v-if="step === 'need-qq'">
          <div class="field" @click="editQq">
            <text class="field-label">你的 QQ 号</text>
            <text class="field-value">{{ accountQq || '点击填写（5~12 位数字）' }}</text>
          </div>
          <div class="row">
            <div class="btn btn-primary" @click="editQq"><text class="btn-txt">{{ busy ? '处理中…' : '填写并继续' }}</text></div>
          </div>
          <text class="hint">自有部署要按 QQ 号建接入通道：填你要用哪个 QQ 连你自己的 NapCat，不需要密码。</text>
        </div>

        <!-- 1) 选协议 -->
        <div class="row" v-if="step === 'pick-mode'">
          <div class="btn btn-primary" @click="pickMode('forward')"><text class="btn-txt">正向 WS</text></div>
          <div class="btn" @click="pickDirect"><text class="btn-txt">正向笔端直连</text></div>
          <div class="btn" @click="pickMode('reverse')"><text class="btn-txt">反向 WS</text></div>
        </div>
        <text class="hint" v-if="forwardDirect">笔端直连收发消息，仍需本站登记及通道校验；不提供中转离线补拉和推送规则。</text>
        <text class="hint" v-if="step === 'pick-mode'">正向：你的 NapCat 开 WebSocket 服务，我们连过去。反向：你的 NapCat 反连我们。</text>
        <!-- 2026-09-25：把"正在用哪个 QQ 号"显示出来（原来页面不说，用户看不出为什么没让他填）。
             只要还没有通道/实例依赖它，点一下就能改；有依赖时服务端会明确拒绝并说明原因。 -->
        <div class="field" v-if="accountQq && step !== 'need-qq'" @click="editQq">
          <text class="field-label">当前 QQ 号</text>
          <text class="field-value">{{ accountQq }}（点击可改）</text>
        </div>

        <!-- 2a) 正向：填地址 + token -->
        <div v-if="step === 'forward-form'">
          <div class="field" @click="editEndpoint">
            <text class="field-label">NapCat 地址</text>
            <text class="field-value">{{ endpoint || '点击输入，例如 ws://1.2.3.4:3001' }}</text>
          </div>
          <div class="field" @click="editToken">
            <text class="field-label">访问令牌</text>
            <text class="field-value">{{ token ? '已填写' : '点击输入（NapCat 的 token）' }}</text>
          </div>
          <div class="row">
            <div class="btn btn-primary" @click="connectForward"><text class="btn-txt">{{ busy ? '连接中…' : '验证并连接' }}</text></div>
            <div class="btn" @click="switchMode"><text class="btn-txt">改用反向</text></div>
          </div>
          <text class="hint">在 NapCat 的配置里开启 websocketServers（host 填 0.0.0.0、设置 port 与 token）。</text>
        </div>

        <!-- 2b) 反向：显示我们生成的接入地址 -->
        <div v-if="step === 'reverse-setup'">
          <text class="field-label">把下面这行填进 NapCat 的 websocketClients.url</text>
          <div class="copy-box"><text class="copy-txt">{{ reverseUrl || '正在生成…' }}</text></div>
        <text class="hint" v-if="!reverseUrl && statusText">{{ statusText }}</text>
        <div class="row" v-if="!reverseUrl">
          <div class="btn btn-primary" @click="ensureReverseChannel"><text class="btn-txt">重新生成地址</text></div>
        </div>
          <div class="row">
            <div class="btn btn-primary" @click="confirmReverse"><text class="btn-txt">我已填好，连接</text></div>
            <div class="btn" @click="switchMode"><text class="btn-txt">改用正向</text></div>
          </div>
          <text class="hint">这串地址里的 token 只显示这一次；填好后 NapCat 会自动连上来。</text>
        </div>

        <!-- 3) 已配置好 -->
        <div v-if="step === 'ready'">
          <text class="info-line">当前模式：{{ modeText }}</text>
          <div class="row">
            <div class="btn btn-primary" @click="enterChat"><text class="btn-txt">进入聊天</text></div>
            <div class="btn" @click="switchMode"><text class="btn-txt">重新配置</text></div>
            <div class="btn" @click="removeChannel"><text class="btn-txt">删除接入</text></div>
          </div>
        </div>

        <text class="info-warn" v-if="statusText">{{ statusText }}</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import {probeDirectNapCat,writeVerifiedCustomDirect,stopCustomConnectionRuntime,syncVerifiedCustomAccount} from '../../../res/qq-custom-direct.js';
import { openKeyboard } from '../../../res/base.js';
import {
  ACCOUNT_SESSION_KEY,
  CUSTOM_CHANNEL_KEY,
  createAccountClient,
  healDeviceCredential,
  readIdentityStored,
  decideCustomStep,
  describeCustomChannelError,
  DEVICE_TOKEN_KEY,
  loadHostModules,
  readStored,
  rememberInstance,
  serverBaseUrl,
  toWebSocketOrigin,
  writeConnectionConfig,
  writeStored,
  pageBridge,
  flushStored,
  writeIdentityStored,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_custom',
  data: function () {
    return {
      Fetch: null, Dbase: null, Modal: null,
      baseUrl: '', session: null, channel: null, accountQq: '',
      forwardDirect: false, bindingBlocked: false,
      mode: '', endpoint: '', token: '', issuedToken: '', reverseUrl: '',
      step: 'pick-mode', busy: false, statusText: '',
    };
  },
  computed: {
    stepTitle: function () {
      if (this.step === 'need-qq') return '先填你的 QQ 号';
      if (this.step === 'pick-mode') return '选择连接方式';
      if (this.step === 'forward-form') return '正向 WebSocket';
      if (this.step === 'reverse-setup') return '反向 WebSocket';
      return '自有接入已配置';
    },
    stepHint: function () {
      if (this.step === 'need-qq') return '自有部署按 QQ 号建通道，只需要号码，不需要密码';
      if (this.step === 'pick-mode') return '请选择你的 NapCat 用哪种方式对接';
      if (this.step === 'forward-form') return '填写你 NapCat 的 WebSocket 地址与令牌';
      if (this.step === 'reverse-setup') return '把你的 NapCat 指向下面的地址';
      return '可以直接进入聊天，或重新配置';
    },
    modeText: function () {
      if (String(this.mode || (this.channel && this.channel.mode) || '') === 'forward') return this.forwardDirect ? '正向笔端直连' : '正向 WS';
      return '反向 WS';
    },
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.start(); }, 300);
  },
  methods: {
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') { $falcon.navTo(route, { from: 'apps_qqbot_custom' }); return true; }
      return false;
    },
    goBack: function () { this.navTo('apps_qqbot_entry'); },
    toast: function (message) {
      if (this.Modal && typeof this.Modal.toast === 'function') { try { this.Modal.toast({ message: String(message || '') }); return; } catch (_) {} }
      this.statusText = String(message || '');
    },
    client: function () {
      var self = this;
      return createAccountClient({
        fetchModule: this.Fetch,
        baseUrl: this.baseUrl,
        token: String((this.session && this.session.sessionToken) || ''),
        deviceToken: String(readIdentityStored(this.Dbase, this.Native, DEVICE_TOKEN_KEY) || ''),
        onCredentialStale: function () {
          return healDeviceCredential({
            client: createAccountClient({ fetchModule: self.Fetch, baseUrl: self.baseUrl }),
            dbase: self.Dbase, nativeStore: self.Native, shell: self.Shell, appVersion: 'loliapp',
          });
        },
      });
    },
    edit: function (initial, options, apply) {
      openKeyboard(initial || '', options || {}).then(function (value) { apply(value); }).catch(function () {});
    },
    async start() {
      var modules = loadHostModules([pageRawBridge(), pageBridge(this), this, (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) modules = loadHostModules([pageRawBridge(), this, (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Fetch) { this.statusText = '宿主网络模块不可用'; return; }
      if (modules.hydrate) await modules.hydrate([ACCOUNT_SESSION_KEY, DEVICE_TOKEN_KEY, 'ob_ws_config']);
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Modal = modules.Modal; this.Native = modules.Native; this.Shell = modules.Shell;
      this.baseUrl = serverBaseUrl(this.Dbase);
      this.session = readStored(this.Dbase, ACCOUNT_SESSION_KEY) || null;
    // 2026-09-25 方案 A：账号行的 QQ 号是权威来源（设备主体可能还没绑 QQ）。
    try {
      var me = await this.client().accountMe();
      this.accountQq = String((me && me.account && me.account.qqUin) || '');
      this.cacheVerifiedAccount(me && me.account);
    } catch (error) {
      // 只有"这次没问到"才回落到本地会话（服务端是权威：它说没绑 QQ 就不能拿旧会话兜底，
      // 否则页面以为有 QQ、直接去建通道又被 QQ_REQUIRED 拒掉，界面只剩「正在生成…」）。
      this.accountQq = String((this.session && this.session.qqUin) || '');
    }
      var savedDirect = readIdentityStored(this.Dbase, this.Native, 'ob_ws_config');
      if (savedDirect && savedDirect.direct === true && String(savedDirect.verifiedQq || '') === this.accountQq) {
        this.forwardDirect = true; this.endpoint = String(savedDirect.wsUrl || ''); this.token = String(savedDirect.wsToken || '');
      }
      await this.refreshChannel();
    },
    async refreshChannel() {
      try {
        var payload = await this.client().customChannel();
        this.channel = payload && payload.channel ? payload.channel : null;
      } catch (error) {
        this.channel = null;
        this.statusText = this.describe(error);
      }
      this.mode = String((this.channel && this.channel.mode) || this.mode || '');
      this.step = decideCustomStep({ channel: this.channel, mode: this.mode, qqUin: this.accountQq });
    },
    cacheVerifiedAccount: function (account) {
      try {this.session = syncVerifiedCustomAccount({dbase:this.Dbase,nativeStore:this.Native,account});this.bindingBlocked = false;return true;}
      catch(error) {this.bindingBlocked = true;this.statusText = error.message;return false;}
    },
    pickDirect: function () {this.pickMode('forward');this.forwardDirect = true;this.step = 'forward-form';},
    pickMode: function (mode) {
      this.forwardDirect = false;
      this.mode = mode;
      this.statusText = '';
      this.step = decideCustomStep({ channel: this.channel, mode: this.mode, qqUin: this.accountQq });
      if (this.step === 'reverse-setup') this.ensureReverseChannel();
    },
    switchMode: function () { this.forwardDirect = false; this.mode = ''; this.step = 'pick-mode'; this.statusText = ''; },
    // 2026-09-25 方案 A：填一次自己的 QQ 号（只填号码），写进这台设备的账号行。
    editQq: function () {
      var self = this;
      this.edit(this.accountQq, { loadOptions: { inputMode: 'number' } }, function (value) {
        if (value === null || value === undefined) return;
        self.bindQq(String(value).trim());
      });
    },
    bindQq: async function (qq) {
      if (!/^\d{5,12}$/.test(String(qq || ''))) { this.toast('QQ 号应为 5~12 位数字'); return; }
      if (this.busy) return;
      this.busy = true;
      this.statusText = '正在记住 QQ 号…';
      try {
        var payload = await this.client().bindAccountQq({ qqUin: String(qq) });
        this.accountQq = String((payload && payload.account && payload.account.qqUin) || qq);
        if (!this.cacheVerifiedAccount(payload && payload.account)) return;
        await flushStored(this.Dbase);
        this.statusText = '';
        await this.refreshChannel();
      } catch (error) {
        this.statusText = this.describe(error);
        this.toast(this.statusText);
      } finally { this.busy = false; }
    },
    editEndpoint: function () {
      var self = this;
      this.edit(this.endpoint, {}, function (value) { if (value !== null && value !== undefined) self.endpoint = String(value).trim(); });
    },
    editToken: function () {
      var self = this;
      this.edit('', { loadOptions: { inputMode: 'password' } }, function (value) { if (value !== null && value !== undefined) self.token = String(value).trim(); });
    },
    describe: function (error) {
      var code = String((error && error.code) || '');
      return String((error && error.message) || '') || describeCustomChannelError(code);
    },
    async connectForward() {
      if (this.busy) return;
      if (this.bindingBlocked) {this.toast('请先返回入口完成账号绑定恢复');return;}
      if (!this.endpoint) { this.toast('请先填写 NapCat 地址'); return; }
      this.busy = true;
      this.statusText = '正在验证并保存…';
      try {
        // 2026-10-01 线上反馈修：原来是「先建通道、再验证」，验证失败也会在服务端留下
        // 一个从没连通的 custom-forward 通道（之后被网关永久重连）。改成先用本次填的
        // 地址验证连通，通过了才保存。
        var verified = await this.client().verifyCustomChannel({ endpoint: this.endpoint, token: this.token });
        if (!verified || verified.verified !== true) {
          this.statusText = verified && verified.reason ? verified.reason : describeCustomChannelError(verified && verified.code);
          this.toast(this.statusText);
          return;
        }
        var penVerified = null;
        if (this.forwardDirect) {
          this.statusText = '正在从笔端验证NapCat身份…';
          penVerified = await probeDirectNapCat({fetchModule:this.Fetch,endpoint:this.endpoint,token:this.token,expectedQq:this.accountQq});
        }
        await this.client().createCustomChannel({ mode: 'forward', endpoint: this.endpoint, token: this.token });
        await this.refreshChannel();
        var directConfig = null;
        if (this.forwardDirect) {
          await stopCustomConnectionRuntime(this.Dbase);
          directConfig = writeVerifiedCustomDirect({dbase:this.Dbase,nativeStore:this.Native,baseUrl:this.baseUrl,channel:this.channel,endpoint:this.endpoint,token:this.token,verified:penVerified,expectedQq:this.accountQq});
          await flushStored(this.Dbase);
        }
        this.afterReady(this.forwardDirect ? '连接成功（笔端直连）' : '连接成功', directConfig);
      } catch (error) {
        this.statusText = this.describe(error);
        this.toast(this.statusText);
      } finally { this.busy = false; }
    },
    async ensureReverseChannel() {
      // 2026-09-25 真机事故（主人报「一直显示正在生成」）：反向地址里的明文 token **只在创建时下发**。
      // 原来这里只要内存里有一个 custom-reverse 通道就直接 buildReverseUrl() —— 于是「重进页面」
      // 或「通道被删过」时拼不出地址，界面永远停在「正在生成…」，既不报错也不重试。
      // 服务端对同一通道重复 createCustomChannel 是**幂等**的，并且会再次返回 token，
      // 所以这里改成：没有内存 token 就重新要一次。
      if (this.channel && this.channel.kind === 'custom-reverse' && this.issuedToken) { this.buildReverseUrl(); return; }
      this.statusText = '正在生成接入地址…';
      try {
        var payload = await this.client().createCustomChannel({ mode: 'reverse' });
        this.channel = payload && payload.channel ? payload.channel : null;
        this.issuedToken = String((payload && payload.issuedToken) || '');
        this.buildReverseUrl();
        this.statusText = this.reverseUrl ? '' : '服务端没有返回接入地址，请重试';
      } catch (error) {
        this.statusText = this.describe(error);
        // 缺 QQ 号是自有部署最常见的失败（账号登录已删除，QQ 由用户自己填）→ 直接把人引导去填号，
        // 而不是让他对着「正在生成…」发呆。
        if (String((error && error.code) || '') === 'QQ_REQUIRED') {
          this.step = 'need-qq';
        }
      }
    },
    buildReverseUrl: function () {
      var channel = this.channel || {};
      var suffix = this.issuedToken ? ('?token=' + encodeURIComponent(this.issuedToken)) : '';
      this.reverseUrl = channel.endpoint ? (toWebSocketOrigin(this.baseUrl) + channel.endpoint + suffix) : '';
    },
    confirmReverse: async function () {
      if (!this.channel) { this.toast('还没有生成接入地址，请稍后重试'); return; }
      this.afterReady('已配置，等待你的 NapCat 连入');
    },
    afterReady: function (message, directConfig) {
      var channel = this.channel || {};
      if (!channel.id) { this.toast('通道信息不完整，请重试'); return; }
      // 让聊天页按该通道连接：记住实例并写连接参数（与部署页 finish() 同款）。
      try { rememberInstance(this.Dbase, channel.id); } catch (_) {}
      // 本地标记「当前是自有接入」，入口页据此分流，不必多发一次网络请求。
      try { writeStored(this.Dbase, CUSTOM_CHANNEL_KEY, channel.id); } catch (_) {}
      try {
        if (!directConfig) writeConnectionConfig(this.Dbase, {
          baseUrl: this.baseUrl,
          instanceId: channel.id,
          deviceToken: String(readStored(this.Dbase, DEVICE_TOKEN_KEY) || ''),
        });
      } catch (_) {}
      this.step = 'ready';
      this.statusText = message || '';
      this.toast(message || '已配置');
    },
    enterChat: function () { if(this.bindingBlocked){this.goBack();return;}this.navTo('apps_qqbot'); },
    async removeChannel() {
      var channel = this.channel || {};
      if (!channel.id) { this.switchMode(); return; }
      try {
        await this.client().deleteCustomChannel(channel.id);
        if (this.forwardDirect) {
          await stopCustomConnectionRuntime(this.Dbase);
          writeIdentityStored(this.Dbase,this.Native,'ob_ws_config',null);
          await flushStored(this.Dbase);
        }
        this.forwardDirect = false;
        try { writeStored(this.Dbase, CUSTOM_CHANNEL_KEY, null); } catch (_) {}
        this.channel = null; this.mode = ''; this.endpoint = ''; this.token = ''; this.issuedToken = ''; this.reverseUrl = '';
        this.step = 'pick-mode';
        this.statusText = '已删除自有接入';
      } catch (error) {
        this.statusText = this.describe(error);
      }
    },
  },
};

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
.body { flex: 1; min-height: 0; padding-top: 8px; }
.card { padding: 16px; border-radius: 14px; background-color: #2c2c2e; }
.card-title { color: #ffffff; font-size: 17px; font-weight: bold; }
.card-sub { margin-top: 6px; color: #aeaeb2; font-size: 12px; line-height: 18px; }
.field { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background-color: #1c1c1e; }
.field-label { color: #8e8e93; font-size: 11px; }
.field-value { margin-top: 4px; color: #f2f2f7; font-size: 13px; }
.copy-box { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background-color: #1c1c1e; border-width: 1px; border-color: #3a3a3c; }
.copy-txt { color: #32d74b; font-size: 12px; }
.row { flex-direction: row; margin-top: 14px; }
.btn { height: 34px; margin-right: 8px; padding-left: 14px; padding-right: 14px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.info-line { margin-top: 8px; color: #32d74b; font-size: 12px; }
.info-warn { margin-top: 10px; color: #ff9f0a; font-size: 12px; line-height: 17px; }
.hint { margin-top: 10px; color: #8e8e93; font-size: 11px; line-height: 16px; }
.btn:active { opacity: .75; }
</style>
