<template>
  <div class="panel-page">
    <!-- 顶栏 -->
    <div class="panel-header">
      <div class="header-back" @click="goBack">
        <text class="header-back-icon">‹</text>
        <text class="header-back-txt">返回</text>
      </div>
      <text class="header-title">砂糖云面板</text>
      <div class="header-right">
        <div class="header-link" @click="openInQqbot">
          <text class="header-link-txt">打开 QQ 客户端</text>
        </div>
      </div>
    </div>

    <!-- 顶部 tab -->
    <div class="panel-tabs">
      <div :class="['ptab', tab === 'buy' ? 'ptab-active' : '']" @click="switchTab('buy')">
        <text :class="['ptab-txt', tab === 'buy' ? 'ptab-txt-active' : '']">购买</text>
      </div>
      <div :class="['ptab', tab === 'activate' ? 'ptab-active' : '']" @click="switchTab('activate')">
        <text :class="['ptab-txt', tab === 'activate' ? 'ptab-txt-active' : '']">激活</text>
      </div>
      <div :class="['ptab', tab === 'manage' ? 'ptab-active' : '']" @click="switchTab('manage')">
        <text :class="['ptab-txt', tab === 'manage' ? 'ptab-txt-active' : '']">管理</text>
      </div>
    </div>

    <scroller class="panel-scroll" show-scrollbar="false">
      <!-- ==================== 购买 ==================== -->
      <div v-if="tab === 'buy'" class="tab-body">
        <text class="section-title">套餐一览</text>
        <div class="plan-row">
          <div class="plan-card">
            <text class="plan-name">按条数卡</text>
            <text class="plan-price">价格：联系管理员</text>
            <text class="plan-desc">按消息条数计费，适合低频 / 尝鲜使用，用多少扣多少。</text>
            <div class="plan-btn" @click="redeemPlan('按条数卡')">
              <text class="plan-btn-txt">兑换卡密</text>
            </div>
          </div>
          <div class="plan-card">
            <text class="plan-name">按天卡</text>
            <text class="plan-price">价格：联系管理员</text>
            <text class="plan-desc">按使用天数计费，期限内不限条数，适合日常稳定使用。</text>
            <div class="plan-btn" @click="redeemPlan('按天卡')">
              <text class="plan-btn-txt">兑换卡密</text>
            </div>
          </div>
          <div class="plan-card plan-card-last">
            <text class="plan-name">NapCat 容器卡</text>
            <text class="plan-price">价格：联系管理员</text>
            <text class="plan-desc">激活后自动开通 NapCat 容器，开箱即用，无需自建环境。</text>
            <div class="plan-btn" @click="redeemPlan('NapCat 容器卡')">
              <text class="plan-btn-txt">兑换卡密</text>
            </div>
          </div>
        </div>

        <div class="help-box">
          <text class="help-title">如何获取卡密？</text>
          <text class="help-line">1. 联系管理员 / 砂糖云客服购买对应套餐，获取一串卡密（形如 XXXX-XXXX-XXXX-XXXX）。</text>
          <text class="help-line">2. 点击上方套餐的「兑换卡密」，输入卡密即可完成激活。</text>
          <text class="help-line">3. 激活成功后到「管理」页查询状态，或直接「保存为当前连接」返回 QQ 客户端自动连接。</text>
          <text class="help-line">4. NapCat 容器卡激活后会自动开容器，无需任何额外操作。</text>
        </div>
      </div>

      <!-- ==================== 激活 ==================== -->
      <div v-if="tab === 'activate'" class="tab-body">
        <div class="act-card">
          <text class="form-label">卡密（Card Code）</text>
          <div class="form-input" @click="promptCardCode">
            <text class="form-input-txt">{{ cardCode || '点此输入卡密，如 XXXX-XXXX-XXXX-XXXX' }}</text>
          </div>
          <div class="form-row">
            <div class="form-btn form-btn-secondary" @click="queryCardStatus">
              <text class="form-btn-txt">{{ checkingCard ? '查询中...' : '查询卡密状态' }}</text>
            </div>
          </div>
          <text v-if="cardStatusText" class="form-status-text">{{ cardStatusText }}</text>

          <text class="form-label form-label-gap">Access Key（可选，已激活过的账号可填）</text>
          <div class="form-input" @click="promptAccessKey">
            <text class="form-input-txt">{{ relayKey || '留空则自动创建新账号' }}</text>
          </div>

          <div class="form-btn form-btn-primary" @click="activateCard">
            <text class="form-btn-txt">{{ activating ? '激活中...' : '激活' }}</text>
          </div>
        </div>

        <div v-if="activateResult" class="result-card">
          <text class="result-title">激活成功</text>
          <div class="result-row">
            <text class="result-label">Access Key</text>
            <text class="result-value">{{ activateResult.access_key }}</text>
          </div>
          <div class="result-row">
            <text class="result-label">套餐</text>
            <text class="result-value">{{ formatPlan(activateResult.plan) }}</text>
          </div>
          <div class="result-row">
            <text class="result-label">卡类型</text>
            <text class="result-value">{{ formatCardType(activateResult.card) }}</text>
          </div>
          <div class="result-row" v-if="activateResult.card && activateResult.card.quota !== undefined && activateResult.card.quota !== null">
            <text class="result-label">额度</text>
            <text class="result-value">{{ activateResult.card.quota }}</text>
          </div>
          <div class="result-row">
            <text class="result-label">到期时间</text>
            <text class="result-value">{{ formatExpire(activateResult.card) }}</text>
          </div>
          <div class="result-actions">
            <div class="form-btn form-btn-primary" @click="autoDock(activateResult.access_key)">
              <text class="form-btn-txt">自动对接</text>
            </div>
            <div class="form-btn form-btn-secondary" @click="goManage">
              <text class="form-btn-txt">前往管理</text>
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== 管理 ==================== -->
      <div v-if="tab === 'manage'" class="tab-body">
        <div class="act-card">
          <text class="form-label">Access Key</text>
          <div class="form-input" @click="promptManageKey">
            <text class="form-input-txt">{{ manageKey || '点此输入 access_key（已从保存连接回填时直接显示）' }}</text>
          </div>
          <div class="form-btn form-btn-primary" @click="queryStatus">
            <text class="form-btn-txt">{{ querying ? '查询中...' : '查询状态' }}</text>
          </div>
        </div>

        <div v-if="infoResult" class="result-card">
          <text class="result-title">账号状态</text>
          <div class="result-row">
            <text class="result-label">用户名</text>
            <text class="result-value">{{ infoResult.username || '-' }}</text>
          </div>
          <div class="result-row">
            <text class="result-label">Access Key</text>
            <text class="result-value">{{ infoResult.access_key || '-' }}</text>
          </div>
          <div class="status-line">
            <div :class="['dot', infoResult.upstream_online ? 'dot-green' : 'dot-red']"></div>
            <text class="status-line-txt">Upstream 在线</text>
          </div>
          <div class="status-line">
            <div :class="['dot', infoResult.client_online ? 'dot-green' : 'dot-red']"></div>
            <text class="status-line-txt">客户端连接</text>
          </div>
          <div class="result-row">
            <text class="result-label">消息数</text>
            <text class="result-value">{{ infoResult.message_count !== undefined ? infoResult.message_count : '-' }}</text>
          </div>
          <div class="result-row">
            <text class="result-label">套餐</text>
            <text class="result-value">{{ formatPlan(infoResult.plan) }}</text>
          </div>
          <div class="result-row" v-if="infoResult.card && infoResult.card.expire_at">
            <text class="result-label">到期时间</text>
            <text class="result-value">{{ formatExpire(infoResult.card) }}</text>
          </div>
          <div class="result-actions">
            <div class="form-btn form-btn-primary" @click="autoDock(manageKey)">
              <text class="form-btn-txt">保存为当前连接并连接</text>
            </div>
          </div>
        </div>
      </div>

      <div class="foot-note">
        <text class="foot-note-txt">砂糖云中转 · relay.loliyc.com · 由 LoliAPP 接入</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';

const RELAY_BASE = 'https://relay.loliyc.com';
const RELAY_WS_PREFIX = 'wss://relay.loliyc.com/ws';

export default {
  name: 'qqbot_panel',
  data: function () {
    return {
      tab: 'buy',
      Fetch: null,
      Dbase: null,
      modal: null,
      // 激活
      cardCode: '',
      relayKey: '',
      activating: false,
      checkingCard: false,
      cardStatusText: '',
      activateResult: null,
      // 管理
      manageKey: '',
      querying: false,
      infoResult: null,
      savedWsUrl: '',
      statusMessage: ''
    };
  },
  mounted: function () {
    var self = this;
    try { self.modal = weex.requireModule('modal'); } catch (e) {}
    setTimeout(function () {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        var actualM = M.default ? M.default : M;
        if (actualM.Fetch) self.Fetch = actualM.Fetch;
        self.Dbase = actualM.Datas || actualM.Dbase || null;
      }
      self.loadSavedConfig();
    }, 500);
  },
  methods: {
    // ---------- 基础工具 ----------
    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },
    resText: function (r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      return r.body || r._body || '';
    },
    toast: function (msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: String(msg || ''), duration: 1.5 });
      }
    },
    buildQuery: function (params) {
      var parts = [];
      if (!params) return '';
      for (var k in params) {
        if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
        var v = params[k];
        if (v === undefined || v === null) continue;
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
      }
      return parts.length ? '?' + parts.join('&') : '';
    },
    relayPost: function (path, body, timeout) {
      if (!this.Fetch || !this.Fetch.fetch) return Promise.reject(new Error('无网络模块'));
      var url = RELAY_BASE + path;
      return this.Fetch.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
        timeout: timeout || 20
      });
    },
    relayGet: function (path, params, timeout) {
      if (!this.Fetch || !this.Fetch.fetch) return Promise.reject(new Error('无网络模块'));
      var url = RELAY_BASE + path + this.buildQuery(params);
      return this.Fetch.fetch(url, { method: 'GET', timeout: timeout || 20 });
    },
    parseRes: function (res) {
      if (!res) return { code: 0, error: '无响应' };
      if (!res.ok) return { code: 0, error: res.status ? ('HTTP ' + res.status) : '网络错误' };
      try {
        var data = JSON.parse(this.resText(res));
        return (data && typeof data === 'object') ? data : { code: 0, error: '响应格式异常' };
      } catch (e) {
        return { code: 0, error: '响应解析失败' };
      }
    },
    failToast: function (data, fallback) {
      var msg = data && (data.error || data.message || data.msg);
      this.toast(msg ? String(msg) : (fallback || '操作失败，请稍后重试'));
    },

    // ---------- 导航 ----------
    goBack: function () {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navBack === 'function') {
        try { $falcon.navBack(); return; } catch (e) {}
      }
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        $falcon.navTo('apps_qqbot', { from: 'apps_qqbot_panel' });
      }
    },
    openInQqbot: function () {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        $falcon.navTo('apps_qqbot', { from: 'apps_qqbot_panel' });
      } else {
        this.toast('无法跳转');
      }
    },
    switchTab: function (name) {
      this.tab = name;
      if (name === 'manage' && !this.manageKey) this.prefillManageKey();
      if (name === 'activate') this.cardStatusText = '';
    },
    goManage: function () {
      if (!this.manageKey && this.activateResult) this.manageKey = this.activateResult.access_key;
      this.switchTab('manage');
    },

    // ---------- 配置读写 ----------
    buildWsUrl: function (key) {
      return RELAY_WS_PREFIX + '?access_key=' + encodeURIComponent(String(key || '').trim()) + '&role=client&ack=1';
    },
    extractKeyFromWs: function (url) {
      try {
        var s = String(url || '');
        var m = s.match(/[?&]access_key=([^&]+)/);
        if (m && m[1]) return decodeURIComponent(m[1]);
      } catch (e) {}
      return '';
    },
    loadSavedConfig: function () {
      var self = this;
      if (!this.Dbase) return;
      try {
        var config = this.Dbase.read('ob_ws_config') || {};
        if (config && typeof config === 'object' && config.wsUrl) {
          self.savedWsUrl = String(config.wsUrl);
          self.manageKey = self.extractKeyFromWs(self.savedWsUrl);
        }
      } catch (e) {}
    },
    prefillManageKey: function () {
      var self = this;
      if (!this.Dbase) return;
      try {
        var config = this.Dbase.read('ob_ws_config') || {};
        if (config && typeof config === 'object' && config.wsUrl) {
          self.savedWsUrl = String(config.wsUrl);
          var k = self.extractKeyFromWs(self.savedWsUrl);
          if (k) self.manageKey = k;
        }
      } catch (e) {}
    },
    writeRelayConfig: function (key) {
      if (!key) { this.toast('没有可用的 Access Key'); return false; }
      if (!this.Dbase || !this.Dbase.write) { this.toast('存储组件不可用'); return false; }
      try {
        var prev = null;
        try { prev = this.Dbase.read('ob_ws_config') || {}; } catch (e) {}
        if (!prev || typeof prev !== 'object') prev = {};
        this.Dbase.write('ob_ws_config', {
          wsUrl: this.buildWsUrl(key),
          wsToken: '',
          selfId: prev.selfId || '',
          selfNick: prev.selfNick || ''
        });
        this.savedWsUrl = this.buildWsUrl(key);
        return true;
      } catch (e) {
        this.toast('保存失败');
        return false;
      }
    },

    // ---------- 输入 ----------
    promptCardCode: function () {
      var self = this;
      self.callKeyboard(self.cardCode || '', function (val) {
        if (val !== undefined && val !== null) self.cardCode = String(val).trim();
      });
    },
    promptAccessKey: function () {
      var self = this;
      self.callKeyboard(self.relayKey || '', function (val) {
        if (val !== undefined && val !== null) self.relayKey = String(val).trim();
      });
    },
    promptManageKey: function () {
      var self = this;
      self.callKeyboard(self.manageKey || '', function (val) {
        if (val !== undefined && val !== null) {
          self.manageKey = String(val).trim();
          self.infoResult = null;
        }
      });
    },

    // ---------- 购买：兑换卡密 ----------
    redeemPlan: function (planName) {
      var self = this;
      self.callKeyboard('', function (val) {
        var code = String(val || '').trim();
        if (!code) { self.toast('未输入卡密'); return; }
        self.cardCode = code;
        self.activateWithCode(code);
      });
    },

    // ---------- 激活 ----------
    activateCard: function () {
      var code = String(this.cardCode || '').trim();
      if (!code) { this.toast('请先输入卡密'); return; }
      this.activateWithCode(code);
    },
    activateWithCode: function (code) {
      var self = this;
      var key = String(this.relayKey || '').trim();
      self.activating = true;
      self.cardStatusText = '';
      self.relayPost('/api/user/activate', { card_code: code, access_key: key }, 25).then(function (res) {
        var data = self.parseRes(res);
        if (data.code === 1 && data.data && data.data.access_key) {
          self.activateResult = data.data;
          self.manageKey = data.data.access_key;
          self.relayKey = data.data.access_key;
          self.toast('激活成功');
          self.switchTab('activate');
        } else {
          self.activateResult = null;
          self.failToast(data, '激活失败，请检查卡密是否有效');
        }
      }).catch(function () {
        self.activateResult = null;
        self.toast('网络请求失败，请稍后重试');
      }).then(function () {
        self.activating = false;
      });
    },
    queryCardStatus: function () {
      var self = this;
      var code = String(this.cardCode || '').trim();
      if (!code) { this.toast('请先输入卡密'); return; }
      self.checkingCard = true;
      self.cardStatusText = '';
      self.relayPost('/api/card/query', { card_code: code }, 25).then(function (res) {
        var data = self.parseRes(res);
        var status = data.data && (data.data.status || data.data.state || data.status);
        if (data.code === 1 && status) {
          var map = { unused: '未使用（可激活）', active: '已激活使用中', disabled: '已停用/失效' };
          self.cardStatusText = '卡密状态：' + (map[status] || String(status));
        } else {
          self.failToast(data, '查询失败');
        }
      }).catch(function () {
        self.toast('网络请求失败，请稍后重试');
      }).then(function () {
        self.checkingCard = false;
      });
    },
    autoDock: function (key) {
      var k = String(key || '').trim();
      if (!k) { this.toast('没有可用的 Access Key'); return; }
      if (!this.writeRelayConfig(k)) return;
      // 通知后台引擎立即连接（后台模式开启时生效）
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.trigger === 'function') {
          $falcon.trigger('qqbot_bg_command', {
            action: 'connect',
            data: { wsUrl: this.buildWsUrl(k), wsToken: '' }
          });
        }
      } catch (e) {}
      this.toast('已保存，正在自动对接...');
      // 返回 QQ 客户端并触发前台重连（onShow 收到 relayApply 参数后调 connectWS）
      this.goToQqbotApply(k);
    },
    goToQqbotApply: function (key) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        $falcon.navTo('apps_qqbot', {
          from: 'apps_qqbot_panel',
          relayApply: '1',
          relayKey: String(key || ''),
          relayAt: Date.now()
        });
      } else {
        this.toast('已保存为当前连接，请返回 QQ 客户端连接');
      }
    },

    // ---------- 管理 ----------
    queryStatus: function () {
      var self = this;
      var key = String(this.manageKey || '').trim();
      if (!key) { this.toast('请先输入 Access Key'); return; }
      self.querying = true;
      self.relayGet('/api/user/info', { access_key: key }, 25).then(function (res) {
        var data = self.parseRes(res);
        if (data.code === 1 && data.data) {
          self.infoResult = data.data;
        } else {
          self.infoResult = null;
          self.failToast(data, '查询失败，请检查 Access Key 是否正确');
        }
      }).catch(function () {
        self.infoResult = null;
        self.toast('网络请求失败，请稍后重试');
      }).then(function () {
        self.querying = false;
      });
    },
    // ---------- 格式化 ----------
    formatPlan: function (plan) {
      if (!plan) return '-';
      if (typeof plan === 'object') {
        return plan.name || plan.label || plan.type || plan.title || '-';
      }
      return String(plan);
    },
    formatCardType: function (card) {
      if (!card) return '-';
      var t = card.type;
      if (!t) return '-';
      var map = { count: '按条数卡', day: '按天卡', time: '按天卡', napcat: 'NapCat 容器卡' };
      return map[t] || String(t);
    },
    formatExpire: function (card) {
      if (!card) return '-';
      var t = card.expire_at;
      if (t === undefined || t === null || t === '') return '长期/不限';
      if (typeof t === 'number') {
        var d = new Date(t * 1000);
        if (isNaN(d.getTime())) return String(t);
        var p = function (n) { return n < 10 ? '0' + n : '' + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
      }
      return String(t).slice(0, 10);
    }
  }
};
</script>

<style>
/* ========== 页面基础 ========== */
.panel-page { width: 100%; height: 100%; background-color: #17181a; flex-direction: column; }

/* ========== 顶栏 ========== */
.panel-header { height: 52px; background-color: #22262b; flex-direction: row; align-items: center; padding-left: 14px; padding-right: 14px; border-bottom-width: 1px; border-bottom-color: #2c3036; }
.header-back { flex-direction: row; align-items: center; width: 110px; }
.header-back-icon { color: #0a84ff; font-size: 26px; margin-right: 4px; line-height: 28px; }
.header-back-txt { color: #0a84ff; font-size: 14px; font-weight: 600; }
.header-title { flex: 1; text-align: center; color: #f3f4f6; font-size: 16px; font-weight: 700; }
.header-right { width: 110px; flex-direction: row; justify-content: flex-end; }
.header-link { padding-top: 6px; padding-bottom: 6px; padding-left: 8px; padding-right: 8px; background-color: #2c3036; border-radius: 6px; }
.header-link-txt { color: #0a84ff; font-size: 12px; font-weight: 600; }

/* ========== 顶部 tab ========== */
.panel-tabs { height: 42px; background-color: #1d1f23; flex-direction: row; align-items: center; padding-left: 16px; padding-right: 16px; }
.ptab { height: 30px; padding-left: 18px; padding-right: 18px; margin-right: 8px; border-radius: 15px; justify-content: center; align-items: center; background-color: transparent; }
.ptab-active { background-color: #0a84ff; }
.ptab-txt { color: #8f949d; font-size: 14px; font-weight: 600; }
.ptab-txt-active { color: #ffffff; }

/* ========== 滚动区 ========== */
.panel-scroll { flex: 1; min-height: 0; }
.tab-body { padding: 18px; padding-bottom: 8px; }

/* ========== 区块标题 ========== */
.section-title { color: #f3f4f6; font-size: 15px; font-weight: 700; margin-bottom: 12px; }

/* ========== 套餐卡片 ========== */
.plan-row { flex-direction: row; }
.plan-card { flex: 1; background-color: #22262b; border-radius: 12px; padding: 16px; margin-right: 12px; }
.plan-card-last { margin-right: 0; }
.plan-name { color: #f3f4f6; font-size: 16px; font-weight: 700; margin-bottom: 6px; }
.plan-price { color: #0a84ff; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.plan-desc { color: #9197a1; font-size: 12px; line-height: 18px; flex-wrap: wrap; margin-bottom: 14px; height: 54px; }
.plan-btn { height: 34px; background-color: #0a84ff; border-radius: 8px; justify-content: center; align-items: center; }
.plan-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }

/* ========== 说明框 ========== */
.help-box { margin-top: 20px; background-color: #1d1f23; border-radius: 10px; padding: 14px; }
.help-title { color: #f3f4f6; font-size: 13px; font-weight: 700; margin-bottom: 8px; }
.help-line { color: #9197a1; font-size: 12px; line-height: 19px; flex-wrap: wrap; }

/* ========== 表单卡片 ========== */
.act-card { background-color: #22262b; border-radius: 12px; padding: 16px; }
.form-label { color: #9197a1; font-size: 12px; margin-bottom: 6px; font-weight: 500; }
.form-label-gap { margin-top: 14px; }
.form-input { height: 36px; background-color: #2c3036; border-radius: 8px; justify-content: center; padding-left: 12px; padding-right: 12px; }
.form-input-txt { color: #f3f4f6; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.form-row { flex-direction: row; margin-top: 10px; }
.form-btn { height: 36px; border-radius: 8px; justify-content: center; align-items: center; margin-top: 12px; }
.form-btn-primary { background-color: #0a84ff; }
.form-btn-secondary { background-color: #3a3f47; margin-right: 10px; }
.form-btn-txt { color: #ffffff; font-size: 14px; font-weight: 600; }
.form-status-text { color: #ff9f0a; font-size: 12px; margin-top: 10px; }

/* ========== 结果卡片 ========== */
.result-card { margin-top: 14px; background-color: #22262b; border-radius: 12px; padding: 16px; }
.result-title { color: #32d74b; font-size: 15px; font-weight: 700; margin-bottom: 10px; }
.result-row { flex-direction: row; justify-content: space-between; align-items: center; padding-top: 6px; padding-bottom: 6px; }
.result-label { color: #9197a1; font-size: 12px; margin-right: 12px; }
.result-value { color: #f3f4f6; font-size: 12px; font-weight: 600; flex: 1; text-align: right; flex-wrap: wrap; }
.status-line { flex-direction: row; align-items: center; padding-top: 6px; padding-bottom: 6px; }
.dot { width: 10px; height: 10px; border-radius: 5px; margin-right: 8px; }
.dot-green { background-color: #32d74b; }
.dot-red { background-color: #ff453a; }
.status-line-txt { color: #f3f4f6; font-size: 12px; font-weight: 500; }
.result-actions { flex-direction: row; margin-top: 8px; }

/* ========== 底部 ========== */
.foot-note { padding-top: 14px; padding-bottom: 24px; align-items: center; }
.foot-note-txt { color: #5a606b; font-size: 11px; }
</style>
