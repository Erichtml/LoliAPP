<template>
  <div class="page">
    <div class="top">
      <text class="title">新版代码</text>
    </div>
    <div class="body">
      <div class="card">
        <text class="card-title">是否使用新版代码？</text>
        <text class="card-sub">新版代码收发消息更流畅，可用于你自己的 NapCat。5 元 / 月，随时可停。</text>
        <div class="row">
          <div class="btn btn-primary" @click="chooseYes"><text class="btn-txt">{{ busy ? '跳转中…' : '是，去开通' }}</text></div>
          <div class="btn" @click="chooseNo"><text class="btn-txt">否，先这样用</text></div>
        </div>
        <text class="hint">之后也可以在「账号面板」里随时开通。</text>
      </div>
    </div>
  </div>
</template>

<script>
import { SHOP_FOCUS_KEY, SHOP_FOCUS_NEWCODE, flushStored, loadHostModules, writeStored } from '../../../res/qq-account.js';

export default {
  name: 'qqbot_newcode',
  data: function () {
    return { Dbase: null, busy: false };
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.ensureStore(); }, 200);
  },
  methods: {
    // 宿主模块异步就绪；早于它就点按钮会写丢标记（付款页就读不到聚焦项）。
    ensureStore: function () {
      if (this.Dbase) return true;
      var modules = loadHostModules(this);
      if (!modules || !modules.Fetch) modules = loadHostModules((typeof $falcon !== 'undefined' && $falcon) || this);
      if (!modules) return false;
      this.Dbase = modules.Dbase;
      return Boolean(this.Dbase);
    },
    navTo: function (route) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') { $falcon.navTo(route, { from: 'apps_qqbot_newcode' }); return true; }
      return false;
    },
    chooseYes: function () {
      if (this.busy) return;
      this.busy = true;
      var self = this;
      this.ensureStore();
      writeStored(this.Dbase, SHOP_FOCUS_KEY, SHOP_FOCUS_NEWCODE);
      flushStored(this.Dbase).then(function () { self.navTo('apps_qqbot_shop'); });
    },
    chooseNo: function () { this.navTo('apps_qqbot'); },
  },
};
</script>

<style>
.page { flex: 1; background-color: #1c1c1e; padding: 16px 20px; color: #f2f2f7; }
.top { flex-direction: row; align-items: center; height: 44px; }
.title { color: #f2f2f7; font-size: 20px; font-weight: bold; }
.body { flex: 1; padding-top: 8px; }
.card { padding: 18px; border-radius: 14px; background-color: #2c2c2e; }
.card-title { color: #ffffff; font-size: 18px; font-weight: bold; }
.card-sub { margin-top: 8px; color: #aeaeb2; font-size: 13px; line-height: 19px; }
.row { flex-direction: row; margin-top: 16px; }
.btn { height: 36px; margin-right: 10px; padding-left: 16px; padding-right: 16px; border-radius: 9px; background-color: #3a3a3c; justify-content: center; align-items: center; }
.btn-primary { background-color: #0a84ff; }
.btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.hint { margin-top: 12px; color: #8e8e93; font-size: 11px; line-height: 16px; }
.btn:active { opacity: .75; }
</style>
