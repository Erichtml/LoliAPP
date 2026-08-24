<template>
  <scroller class="root">
    <div class="header">
      <div class="title-box">
        <text class="title">Chaty 管理页</text>
        <text class="sub">{{ subtitle }}</text>
      </div>
      <div class="actions">
        <div class="btn" @click="fetchDevices" @tap="fetchDevices">
          <text class="btn-text">立即刷新</text>
        </div>
      </div>
    </div>

    <div v-if="errorMsg" class="error">
      <text class="error-text">{{ errorMsg }}</text>
    </div>

    <div class="grid">
      <div class="card">
        <text class="label">设备总数</text>
        <text class="value">{{ String(totalCount) }}</text>
      </div>
      <div class="card">
        <text class="label">在线设备</text>
        <text class="value">{{ String(onlineCount) }}</text>
      </div>
      <div class="card">
        <text class="label">心跳超时阈值</text>
        <text class="value">{{ String(heartbeatTimeout) + 's' }}</text>
      </div>
    </div>

    <div class="table-wrap">
      <div class="table-head">
        <text class="th th-status">状态</text>
        <text class="th th-nick">设备昵称</text>
        <text class="th th-id">设备 ID</text>
        <text class="th th-battery">电量</text>
        <text class="th th-last">最后心跳</text>
        <text class="th th-on">上次上线</text>
        <text class="th th-off">上次离线</text>
        <text class="th th-seq">已同步序号</text>
      </div>

      <div class="table-body">
        <div v-if="devices.length === 0" class="empty-row">
          <text class="muted">暂无设备</text>
        </div>

        <div v-for="(item, idx) in devices" :key="(item && item.token) ? item.token : idx" class="tr">
          <div class="td td-status">
            <div class="status">
              <div class="dot" :class="(item && item.online) ? 'online' : 'offline'"></div>
              <text class="status-text">{{ (item && item.online) ? '在线' : '离线' }}</text>
            </div>
          </div>
          <text class="td td-nick">{{ displayNick(item) }}</text>
          <text class="td td-id muted">{{ (item && item.token) ? String(item.token) : '-' }}</text>
          <div class="td td-battery">
            <text class="battery">{{ batteryText(item) }}</text>
            <text v-if="item && item.battery_status" class="muted battery-sub">{{ String(item.battery_status) }}</text>
          </div>
          <text class="td td-last">{{ formatTs(item && item.last_seen) }}</text>
          <text class="td td-on">{{ formatTs(item && (item.last_online_at || item.connected_at)) }}</text>
          <text class="td td-off">{{ formatTs(item && item.last_offline_at) }}</text>
          <text class="td td-seq">{{ String((item && item.last_seq) || 0) }}</text>
        </div>
      </div>
    </div>
  </scroller>
</template>

<script>
import { CHATY_WS_URL } from '../../res/base.js';

export default {
  data() {
    return {
      token: '',
      errorMsg: '',
      subtitle: '正在加载设备状态...',
      devices: [],
      totalCount: 0,
      onlineCount: 0,
      heartbeatTimeout: 45,
      refreshTimer: null,
      httpBaseUrl: '',
      bridgeModule: null
    };
  },
  mounted() {
    this.token = this.readTokenFromOptions();
    this.httpBaseUrl = this.resolveHttpBaseUrl();
    if (!this.token) {
      this.errorMsg = '缺少 token，请在设置页搜索 admin123456 进入';
      return;
    }
    this.initBridge();
    this.fetchDevices();
    this.refreshTimer = setInterval(() => this.fetchDevices(), 5000);
  },
  beforeDestroy() {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = null;
  },
  methods: {
    initBridge() {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        this.bridgeModule = M;
      } catch (e) {
        this.bridgeModule = null;
      }
    },
    readTokenFromOptions() {
      let opt = null;
      if (this.$page && this.$page.loadOptions) opt = this.$page.loadOptions;
      else if (this.$route && this.$route.query) opt = this.$route.query;
      const raw = opt && (opt.token || opt.t || opt.secret || opt.s) ? String(opt.token || opt.t || opt.secret || opt.s) : '';
      const trimmed = raw.trim();
      if (!trimmed) return '';
      if (/^admin[0-9]{1,20}$/.test(trimmed)) return trimmed.replace(/^admin/, '');
      return trimmed;
    },

    resolveHttpBaseUrl() {
      const raw = typeof CHATY_WS_URL === 'string' ? CHATY_WS_URL : '';
      const wsBase = raw.replace(/\/ws.*$/, '');
      if (/^wss:\/\//.test(wsBase)) return wsBase.replace(/^wss:\/\//, 'https://');
      if (/^ws:\/\//.test(wsBase)) return wsBase.replace(/^ws:\/\//, 'http://');
      return wsBase || '';
    },

    formatTs(ts) {
      const n = Number(ts);
      if (!n) return '-';
      const d = new Date(n * 1000);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
    },

    displayNick(item) {
      if (!item || typeof item !== 'object') return '-';
      const nick = item.nickname || item.token;
      if (!nick) return '-';
      return String(nick);
    },

    batteryText(item) {
      if (!item || typeof item !== 'object') return '未知';
      const b = item.battery;
      if (b === undefined || b === null) return '未知';
      const n = Number(b);
      if (isNaN(n) || n < 0) return '未知';
      return `${n}%`;
    },

    fetchDevices() {
      if (!this.token) {
        this.errorMsg = '缺少 token，请在设置页搜索 admin123456 进入';
        return;
      }
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.bridgeModule.Fetch.fetch) {
        this.errorMsg = '网络模块不可用';
        return;
      }
      const base = this.httpBaseUrl || '';
      const url = `${base}/admin/api/devices?token=${encodeURIComponent(this.token)}`;
      this.bridgeModule.Fetch.fetch(url, { method: 'GET', timeout: 10, verifySSL: false })
        .then((resp) => {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          var bodyText = '';
          try { bodyText = resp.text(); } catch (e) {}
          if (!bodyText) throw new Error('empty response');
          var payload = JSON.parse(bodyText);
          if (!payload || payload.ok === false) {
            throw new Error((payload && payload.error) || '加载失败');
          }
          const data = payload && payload.data ? payload.data : {};
          const devices = Array.isArray(data.devices) ? data.devices : [];
          this.devices = devices;
          this.totalCount = Number(data.total_count || devices.length || 0);
          this.onlineCount = Number(data.online_count || 0);
          this.heartbeatTimeout = Number(data.heartbeat_timeout || 45);
          this.subtitle = '最近刷新: ' + this.formatTs(data.now || 0);
          this.errorMsg = '';
        })
        .catch((err) => {
          this.errorMsg = '加载设备列表失败: ' + (err && err.message ? err.message : String(err));
        });
    }
  }
};
</script>

<style scoped>
.root {
  width: 100%;
  min-height: 100%;
  padding: 18px;
  background-color: #0f1115;
  flex-direction: column;
}

.header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.title-box {
  flex-direction: column;
}

.title {
  font-size: 26px;
  font-weight: bold;
  color: #edf2f7;
}

.sub {
  margin-top: 6px;
  font-size: 12px;
  color: #94a3b8;
}

.actions {
  flex-direction: row;
  align-items: center;
}

.btn {
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 14px;
  padding-right: 14px;
  border-radius: 10px;
  background-color: #3b82f6;
}

.btn:active {
  opacity: 0.85;
}

.btn-text {
  font-size: 13px;
  color: #ffffff;
}

.error {
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 14px;
  padding-right: 14px;
  border-radius: 10px;
  background-color: rgba(127, 29, 29, 0.35);
  border-width: 1px;
  border-color: rgba(248, 113, 113, 0.35);
  margin-bottom: 14px;
}

.error-text {
  font-size: 13px;
  color: #fecaca;
}

.grid {
  flex-direction: row;
  justify-content: space-between;
  margin-bottom: 14px;
}

.card {
  flex: 1;
  background-color: #171a21;
  border-width: 1px;
  border-color: #2b3342;
  border-radius: 14px;
  padding-top: 14px;
  padding-bottom: 14px;
  padding-left: 14px;
  padding-right: 14px;
  margin-right: 10px;
}

.card:last-child {
  margin-right: 0px;
}

.label {
  font-size: 12px;
  color: #94a3b8;
}

.value {
  margin-top: 8px;
  font-size: 26px;
  font-weight: bold;
  color: #edf2f7;
}

.table-wrap {
  background-color: #171a21;
  border-width: 1px;
  border-color: #2b3342;
  border-radius: 14px;
  margin-top: 14px;
}

.table-head {
  flex-direction: row;
  background-color: #1f2430;
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #2b3342;
}

.th {
  font-size: 12px;
  color: #edf2f7;
  font-weight: bold;
}

.table-body {
  min-height: 400px;
}

.tr {
  flex-direction: row;
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 12px;
  padding-right: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #2b3342;
}

.tr:active {
  background-color: rgba(255, 255, 255, 0.03);
}

.td {
  font-size: 12px;
  color: #edf2f7;
}

.muted {
  color: #94a3b8;
}

.status {
  flex-direction: row;
  align-items: center;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 5px;
  margin-right: 8px;
}

.online {
  background-color: #22c55e;
}

.offline {
  background-color: #f97316;
}

.status-text {
  font-size: 12px;
  color: #edf2f7;
  font-weight: bold;
}

.battery {
  font-size: 12px;
  font-weight: bold;
  color: #edf2f7;
}

.battery-sub {
  margin-top: 2px;
  font-size: 10px;
}

.empty-row {
  padding-top: 18px;
  padding-bottom: 18px;
  padding-left: 12px;
  padding-right: 12px;
}

.th-status, .td-status { width: 70px; }
.th-nick, .td-nick { width: 120px; }
.th-id, .td-id { width: 120px; }
.th-battery, .td-battery { width: 90px; }
.th-last, .td-last { width: 130px; }
.th-on, .td-on { width: 130px; }
.th-off, .td-off { width: 130px; }
.th-seq, .td-seq { flex: 1; }
</style>
