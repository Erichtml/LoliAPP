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

        <!-- 直连配置（2026-10-05）：不再经过控制面，endpoint + token 只存本地，笔直连 NapCat。 -->
        <div v-if="step === 'form'">
          <div class="field" @click="editEndpoint">
            <text class="field-label">NapCat 地址</text>
            <text class="field-value">{{ endpoint || '点击输入，例如 ws://1.2.3.4:3001' }}</text>
          </div>
          <div class="field" @click="editToken">
            <text class="field-label">访问令牌</text>
            <text class="field-value">{{ token ? '已填写' : '点击输入（NapCat 的 token，可留空）' }}</text>
          </div>
          <div class="row">
            <div class="btn btn-primary" @click="connectDirect"><text class="btn-txt">{{ busy ? '保存中…' : '保存并进入聊天' }}</text></div>
          </div>
          <text class="hint">在 NapCat 的配置里开启 websocketServers（host 填 0.0.0.0、设置 port 与 token）。笔会直连这个地址，无需会员、无需注册。</text>
        </div>

        <!-- 已配置好 -->
        <div v-if="step === 'ready'">
          <text class="info-line">直连：{{ endpoint }}</text>
          <div class="row">
            <div class="btn btn-primary" @click="enterChat"><text class="btn-txt">进入聊天</text></div>
            <div class="btn" @click="step = 'form'"><text class="btn-txt">修改配置</text></div>
            <div class="btn" @click="removeChannel"><text class="btn-txt">删除接入</text></div>
          </div>
        </div>

        <text class="info-warn" v-if="statusText">{{ statusText }}</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';
import {
  clearCustomDirect,
  ensureCustomDirectReadable,
  flushStored,
  loadHostModules,
  readDirectChannelFile,
  writeCustomDirect,
  pageBridge,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_custom',
  data: function () {
    return {
      Fetch: null, Dbase: null, Modal: null, Native: null, Shell: null,
      endpoint: '', token: '',
      step: 'form', busy: false, statusText: '',
    };
  },
  computed: {
    stepTitle: function () {
      if (this.step === 'form') return '连接你的 NapCat';
      return '自有接入已配置';
    },
    stepHint: function () {
      if (this.step === 'form') return '填写你 NapCat 的 WebSocket 地址与令牌，笔直连它';
      return '可以直接进入聊天，或重新配置';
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
    edit: function (initial, options, apply) {
      openKeyboard(initial || '', options || {}).then(function (value) { apply(value); }).catch(function () {});
    },
    async start() {
      var modules = loadHostModules([pageRawBridge(), pageBridge(this), this, (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Dbase) modules = loadHostModules([pageRawBridge(), this, (typeof $falcon !== 'undefined' && $falcon)]);
      if (!modules || !modules.Dbase) { this.statusText = '宿主存储模块不可用'; return; }
      this.Fetch = modules.Fetch; this.Dbase = modules.Dbase; this.Modal = modules.Modal; this.Native = modules.Native || null; this.Shell = modules.Shell || null;
      // 已配置过 → 直接进就绪态（不再请求控制面：直连模式下配置只存在本地）。
      // 2026-10-05 真机回归：存储各层可能缺副本（原生写不成 / Falcon 被更新清掉），
      // 这里走五层兜底读取（原生 → hydrate → 后台引擎的 ob_ws_config → 持久文件），
      // 命中即回补各层 —— 页面不再"明明配好了还显示空表单"。
      var saved = null;
      try {
        saved = await ensureCustomDirectReadable({ dbase: this.Dbase, nativeStore: this.Native, hydrate: modules.hydrate, shell: this.Shell });
      } catch (e) { saved = null; }
      if (saved) {
        this.endpoint = saved.endpoint;
        this.token = saved.token || '';
        this.step = 'ready';
      }
    },
    editEndpoint: function () {
      var self = this;
      this.edit(this.endpoint, {}, function (value) { if (value !== null && value !== undefined) self.endpoint = String(value).trim(); });
    },
    editToken: function () {
      var self = this;
      this.edit('', { loadOptions: { inputMode: 'password' } }, function (value) { if (value !== null && value !== undefined) self.token = String(value).trim(); });
    },
    // 直连（2026-10-05）：只做本地校验与保存，不再 verify/create 通道 —— 服务器链路整体删掉。
    connectDirect: async function () {
      var ep = String(this.endpoint || '').trim();
      if (!ep) { this.toast('请先填写 NapCat 地址'); return; }
      if (!/^wss?:\/\//i.test(ep)) { this.toast('地址必须以 ws:// 或 wss:// 开头'); return; }
      this.busy = true;
      try {
        var tok = String(this.token || '').trim();
        writeCustomDirect(this.Dbase, this.Native, ep, tok, this.Shell);
        // 文件层写完内部会 cat 回来验证：拿不到 Shell / 只读 fs 时给一句提示，
        // 不算失败（存储各层已写），但要让用户知道持久底线没落地。
        var fileOk = readDirectChannelFile(this.Shell) !== null;
        this.step = 'ready';
        this.statusText = fileOk ? '' : '已保存到应用存储；本机持久备份没写成（下次更新后可能需要重配一次）';
        this.toast('已保存，正在进入聊天');
        // 跨页交接必须先 flush：Falcon 存储写入是异步落盘，不等落盘就跳转，
        // 聊天页/后台引擎 hydrate 可能读到旧值（真机表现："选了又像没选"）。
        try { await flushStored(this.Dbase); } catch (_) {}
        var self = this;
        setTimeout(function () { self.enterChat(); }, 400);
      } catch (e) {
        this.statusText = '保存失败，请重试';
      } finally { this.busy = false; }
    },
    enterChat: function () { this.navTo('apps_qqbot'); },
    removeChannel: function () {
      try { clearCustomDirect(this.Dbase, this.Native, this.Shell); } catch (_) {}
      this.endpoint = ''; this.token = '';
      this.step = 'form';
      this.statusText = '已删除自有接入';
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
