<template>
  <div class="page">
    <div class="top">
      <text class="title">选择接入方式</text>
      <div class="top-actions"><div class="top-btn" @click="logout"><text class="top-btn-txt">退出登录</text></div><div class="top-btn" @click="goDesktop"><text class="top-btn-txt">返回桌面</text></div></div>
    </div>
    <div class="body">
      <div class="choices">
        <div class="choice" @click="chooseCustom">
          <text class="choice-tag">自有</text>
          <text class="choice-title">登录自有 NapCat</text>
          <text class="choice-sub">使用你自己服务器上的 NapCat，支持正向 / 反向 WebSocket</text>
          <div class="choice-btn"><text class="choice-btn-txt">去配置</text></div>
        </div>
        <div class="choice choice-official" @click="chooseOfficial">
          <text class="choice-tag">官方</text>
          <text class="choice-title">使用官方服务</text>
          <text class="choice-sub">由官方提供 NapCat 运行环境，购买会员后即可使用</text>
          <div class="choice-btn"><text class="choice-btn-txt">去开通</text></div>
        </div>
      </div>
      <text class="hint">两种方式都只连接自有服务器；设备不会保存你 NapCat 的令牌。</text>
    </div>
  </div>
</template>

<script>
import {
  MODE_CHOICE_KEY,
  MODE_CHOICE_OFFICIAL,
  MODE_CHOICE_CUSTOM,
  clearLocalQqSession,
  confirmLogout,
  flushStored,
  loadHostModules,
  writeStored,
} from '../../../res/qq-account.js';

export default {
  name: 'qqbot_mode',
  data: function () {
    return { Dbase: null, Modal: null };
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.ensureStore(); }, 200);
  },
  methods: {
    // 宿主模块是异步拿到的；用户可能在 mounted 的 setTimeout 之前就点按钮，
    // 那样 Dbase 还是 null，写入会丢（真机确认为「选了官方又弹回本页」的成因之一）。
    ensureStore: function () {
      if (this.Dbase) return true;
      var modules = loadHostModules(this);
      if (!modules || !modules.Fetch) modules = loadHostModules((typeof $falcon !== 'undefined' && $falcon) || this);
      if (!modules) return false;
      this.Dbase = modules.Dbase;
      this.Modal = modules.Modal;
      return Boolean(this.Dbase);
    },
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') { $falcon.navTo(route, { from: 'apps_qqbot_mode' }); return true; }
      return false;
    },
    // 自由部署：记下选择再去配置页。不记的话入口页每次都会把用户弹回本页
    // （主人 2026-09-25：「选自由部署则不管他」—— 不能再拦着他选第二遍）。
    chooseCustom: function () {
      this.ensureStore();
      writeStored(this.Dbase, MODE_CHOICE_KEY, MODE_CHOICE_CUSTOM);
      flushStored(this.Dbase);
      this.navTo('apps_qqbot_custom');
    },
    // 官方服务：记下选择，让入口状态机直接走原有流程，不再弹回本页。
    // 宿主 storage 写入是异步的，必须等落盘后再跳转，否则入口页 hydrate 读到的还是空值。
    chooseOfficial: function () {
      var self = this;
      this.ensureStore();
      var store = this.Dbase;
      writeStored(store, MODE_CHOICE_KEY, MODE_CHOICE_OFFICIAL);
      flushStored(store).then(function () { self.navTo('apps_qqbot_entry'); });
    },
    goDesktop: function () {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') $falcon.navTo('desktop');
    },
    logout: function () {
      var self = this;
      confirmLogout(this.Modal, function () { clearLocalQqSession(self.Dbase); self.navTo('apps_qqbot_login'); });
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
.body { flex: 1; padding-top: 10px; }
.choices { flex-direction: row; }
.choice { flex: 1; margin-right: 12px; padding: 16px; border-radius: 14px; background-color: #2c2c2e; border-width: 1px; border-color: #3a3a3c; }
.choice-official { margin-right: 0; border-color: #0a84ff; }
.choice-tag { color: #8e8e93; font-size: 11px; }
.choice-title { margin-top: 6px; color: #ffffff; font-size: 18px; font-weight: bold; }
.choice-sub { margin-top: 8px; color: #aeaeb2; font-size: 12px; line-height: 18px; }
.choice-btn { margin-top: 14px; height: 34px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.choice-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.hint { margin-top: 12px; color: #8e8e93; font-size: 11px; line-height: 16px; }
.choice:active { opacity: .8; }
</style>
