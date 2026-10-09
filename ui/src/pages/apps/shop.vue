<template>
  <div class="app">
    <!-- 主内容区 -->
    <div class="main">
      <div class="shop-notice">
        <text class="shop-notice-text">软件来源于第三方，与计算器及其开发者无关，如需反馈请自行联系作者。闭源软件无法审核安全性，本应用不承担任何责任。</text>
      </div>

      <!-- ========== 精选页 ========== -->
      <scroller v-if="tab === 'featured'" class="scroll">
        <div v-if="isLoadingShops" class="empty">
          <text class="empty-txt">正在加载应用列表...</text>
        </div>
        <div v-if="!isLoadingShops && shopsError" class="empty">
          <text class="empty-txt">{{ shopsError }}</text>
        </div>
        <div v-if="!isLoadingShops && !shopsError && allApps.length === 0" class="empty">
          <text class="empty-txt">暂无应用</text>
        </div>
        <div v-for="(row, ri) in appRows" :key="ri" class="card-row">
          <div v-for="(app, ai) in row" :key="ai" class="card" @click="showDetail(app)" @tap="showDetail(app)">
            <div class="card-icon">
              <image v-if="app.img" class="card-icon-img" :src="app.img"></image>
              <text v-else class="card-icon-txt">{{ app.icon }}</text>
            </div>
            <div class="card-body">
              <text class="card-name">{{ app.name }}</text>
              <text class="card-desc">{{ app.desc }}</text>
            </div>
          </div>
          <div v-if="row.length < 2" class="card card-ph"></div>
        </div>
      </scroller>

      <!-- ========== 搜索结果页 ========== -->
      <scroller v-if="tab === 'search_result'" class="scroll">
        <div class="sr-header">
          <text class="sr-kw">搜索: {{ keyword }}</text>
          <div class="sr-close" @click="closeSearch" @tap="closeSearch">
            <text class="sr-close-txt">清除并返回</text>
          </div>
        </div>

        <div v-if="searchResults.length > 0">
          <div v-for="(row, ri) in searchRows" :key="ri" class="card-row">
            <div v-for="(app, ai) in row" :key="ai" class="card" @click="showDetail(app)" @tap="showDetail(app)">
              <div class="card-icon">
                <image v-if="app.img" class="card-icon-img" :src="app.img"></image>
                <text v-else class="card-icon-txt">{{ app.icon }}</text>
              </div>
              <div class="card-body">
                <text class="card-name">{{ app.name }}</text>
                <text class="card-desc">{{ app.desc }}</text>
              </div>
            </div>
            <div v-if="row.length < 2" class="card card-ph"></div>
          </div>
        </div>

        <div v-if="searchResults.length === 0" class="empty">
          <text class="empty-txt">未找到相关应用</text>
        </div>
      </scroller>

      <!-- ========== 管理页 ========== -->
      <scroller v-if="tab === 'manage'" class="scroll">
        <div class="sr-header">
          <div class="sr-header-main">
            <text class="sr-kw">已安装软件</text>
            <text class="sr-sub" v-if="deviceAppsLoaded">设备 {{ deviceApps.length }} 个 · 商店匹配 {{ installedShopCount }} 个</text>
            <text class="sr-sub" v-else>从设备软件列表读取安装状态</text>
          </div>
          <div class="sr-chip-group">
            <div class="sr-close sr-chip-lead" @click="toggleAutoUpdate" @tap="toggleAutoUpdate">
              <text class="sr-close-txt">自动更新: {{ autoUpdate ? '开' : '关' }}</text>
            </div>
            <div class="sr-close" @click="reloadDeviceApps" @tap="reloadDeviceApps">
              <text class="sr-close-txt">{{ isLoadingDeviceApps ? '刷新中' : '刷新设备' }}</text>
            </div>
          </div>
        </div>

        <div v-if="deviceAppsError" class="empty">
          <text class="empty-txt">{{ deviceAppsError }}</text>
        </div>

        <div v-else-if="isLoadingDeviceApps && installedApps.length === 0" class="empty">
          <text class="empty-txt">正在读取设备软件...</text>
        </div>

        <div v-else-if="installedApps.length > 0">
          <div v-for="(row, ri) in installedRows" :key="ri" class="card-row">
            <div v-for="(app, ai) in row" :key="ai" class="card" @click="showDetail(app)" @tap="showDetail(app)">
              <div class="card-icon">
                <image v-if="app.img" class="card-icon-img" :src="app.img"></image>
                <text v-else class="card-icon-txt">{{ app.icon }}</text>
              </div>
              <div class="card-body">
                <text class="card-name">{{ app.name }}</text>
                <text class="card-desc">{{ app.desc }}</text>
                <text v-if="hasStoreUpdate(app)" class="card-update">⟳ 可更新到 {{ shopVersionOf(app) }}</text>
              </div>
            </div>
            <div v-if="row.length < 2" class="card card-ph"></div>
          </div>
        </div>

        <div v-else class="empty">
          <text class="empty-txt">暂无已安装应用</text>
        </div>
      </scroller>

      <!-- ========== 详情页 ========== -->
      <div v-if="showModalDetail" class="detail-full">
        <div class="detail-left">
          <scroller class="detail-left-scroll">
            <div class="dl-icon-wrap">
              <div class="dl-icon">
                <image v-if="currentApp.img" class="dl-icon-img" :src="currentApp.img"></image>
                <text v-else class="dl-icon-txt">{{ currentApp.icon }}</text>
              </div>
            </div>
            <text class="dl-title">{{ currentApp.name }}</text>
            <text class="dl-sub">{{ currentApp.developer }}</text>

            <div class="dl-kv-box" v-if="currentApp.version || currentApp.id || currentApp.remark || currentApp.developer || currentApp.sourceLabel || currentApp.category">
              <div class="dl-kv-row border-b" v-if="currentApp.id">
                <text class="dl-kv-k">状态</text>
                <text class="dl-kv-v">{{ getInstallStateText(currentApp) }}</text>
              </div>
              <div class="dl-kv-row border-b" v-if="currentApp.version">
                <text class="dl-kv-k">版本</text>
                <text class="dl-kv-v">{{ currentApp.version }}</text>
              </div>
              <div class="dl-kv-row border-b" v-if="hasStoreUpdate(currentApp)">
                <text class="dl-kv-k">更新</text>
                <text class="dl-kv-v">{{ shopVersionOf(currentApp) }} 可更新</text>
              </div>
              <div class="dl-kv-row border-b" v-if="currentApp.id">
                <text class="dl-kv-k">AppID</text>
                <text class="dl-kv-v">{{ currentApp.id }}</text>
              </div>
              <div class="dl-kv-row border-b" v-if="currentApp.sourceLabel">
                <text class="dl-kv-k">来源</text>
                <text class="dl-kv-v">{{ currentApp.sourceLabel }}</text>
              </div>
              <div class="dl-kv-row border-b" v-if="currentApp.category">
                <text class="dl-kv-k">分类</text>
                <text class="dl-kv-v">{{ currentApp.category }}</text>
              </div>
              <div class="dl-kv-row border-b" v-if="currentApp.remark">
                <text class="dl-kv-k">备注</text>
                <text class="dl-kv-v">{{ currentApp.remark }}</text>
              </div>
              <div class="dl-kv-row" v-if="currentApp.developer">
                <text class="dl-kv-k">作者</text>
                <text class="dl-kv-v">{{ currentApp.developer }}</text>
              </div>
            </div>
          </scroller>
        </div>

        <div class="detail-right">
          <scroller class="detail-right-scroll">
            <div class="dr-block">
              <text class="dr-sec-title">应用介绍</text>
              <text class="dr-desc">{{ currentApp.description }}</text>
            </div>

            <div class="dr-block" v-if="canOperateApp(currentApp)">
              <text class="dr-sec-title">操作</text>
              <div class="dr-actions">
                <div v-if="canOpenApp(currentApp)" class="dr-action-btn" @click="onOpenCurrent" @tap="onOpenCurrent">
                  <text class="dr-action-txt">打开</text>
                </div>
                <div v-if="canUninstallApp(currentApp)" class="dr-action-btn dr-action-danger" @click="onUninstallCurrent" @tap="onUninstallCurrent">
                  <text class="dr-action-txt dr-action-txt-danger">卸载</text>
                </div>
              </div>
            </div>

            <div class="dr-block" v-if="showDownloadSection(currentApp)">
              <text class="dr-sec-title">下载渠道</text>
              <div class="dr-list">
                <div v-for="(ch, chi) in (currentApp.channels || [])" :key="chi" class="dr-list-item" :class="[chi === (currentApp.channels || []).length - 1 ? 'no-border' : '']">
                  <text class="dr-list-name">{{ ch.name }}</text>
                  <div v-if="dlActive && dlCurrentCh === ch" class="dr-list-dl">
                    <text class="dr-list-dl-txt">{{ dlProgress }}%</text>
                    <div class="dr-list-dl-track"><div class="dr-list-dl-fill" :style="{ width: dlProgress + '%' }"></div></div>
                  </div>
                  <div v-else class="dr-list-btn" @click="onDownload(ch)" @tap="onDownload(ch)">
                    <text class="dr-list-btn-txt">{{ ch._downloading ? '下载中' : (isInstalled(currentApp) ? '更新' : '获取') }}</text>
                  </div>
                </div>
              </div>
            </div>

            <div class="dr-close-btn" @click="closeDetail" @tap="closeDetail">
              <text class="dr-close-txt">返回</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <!-- 右侧选项卡栏：包裹内容 + 竖直居中 -->
    <div class="rail">
      <div class="rail-inner">
        <div class="rb" :style="tbs('featured')" @click="goFeatured" @tap="goFeatured">
          <text class="rl" :style="tfs('featured')">荐</text>
        </div>
        <div class="rb" :style="tbs('search')" @click="goSearch" @tap="goSearch">
          <text class="rl" :style="tfs('search')">搜</text>
        </div>
        <div class="rb" :style="tbs('manage')" @click="goManage" @tap="goManage">
          <text class="rl" :style="tfs('manage')">管</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { SHOP_LIST_URL, openKeyboard } from '../../res/base.js';

export default {
  data: function () {
    return {
      bridge: null, Fetch: null, Dbase: null, Shell: null,
      tab: 'featured',
      keyword: '', searchResults: [],
      showModalDetail: false, currentApp: {},
      allApps: [],
      installedApps: [],
      installedIds: [],
      deviceApps: [],
      deviceAppIds: [],
      packageListPath: '',
      localFileBaseUrl: '',
      isLoadingDeviceApps: false,
      deviceAppsLoaded: false,
      deviceAppsError: '',
      isLoadingShops: false,
      shopsError: '',

      // 商店自动更新：已安装的商店应用落后于商店版本时，进店自动下载安装
      autoUpdate: true,
      autoUpdateTried: {},
      autoUpdateBusy: false,

      dlHandle: null,
      dlPollTimer: null,
      dlTimeoutTimer: null,
      deviceReloadTimer: null,
      dlShellPid: '',
      dlActive: false,
      dlProgress: 0,
      dlCurrentCh: null
    };
  },
  computed: {
    appRows: function () { return this.getRows(this.allApps); },
    searchRows: function () { return this.getRows(this.searchResults); },
    installedRows: function () { return this.getRows(this.installedApps); },
    installedShopCount: function () {
      var count = 0;
      for (var i = 0; i < this.installedApps.length; i++) {
        if (this.installedApps[i] && this.installedApps[i].fromStore) count++;
      }
      return count;
    }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
      self.loadInstalledIds();
      self.loadAutoUpdatePref();
      self.loadDeviceApps(true);
      self.fetchShopList();
    }, 300);
  },
  beforeDestroy: function () {
    this.stopDlPoll();
    this.stopDlTimeout();
    if (this.dlHandle) {
      try { this.dlHandle.abort(); } catch (e) {}
      try { this.dlHandle.destroy(); } catch (e) {}
      this.dlHandle = null;
    }
    if (this.deviceReloadTimer) {
      clearTimeout(this.deviceReloadTimer);
      this.deviceReloadTimer = null;
    }
  },
  methods: {
    tbs: function (t) {
      var active = this.tab === t || (t === 'search' && this.tab === 'search_result');
      return { backgroundColor: active ? '#3a3a3c' : 'transparent' };
    },
    tfs: function (t) {
      var active = this.tab === t || (t === 'search' && this.tab === 'search_result');
      return { color: active ? '#ffffff' : '#8e8e93' };
    },
    goFeatured: function () { this.tab = 'featured'; this.showModalDetail = false; },
    goManage: function () {
      this.loadInstalledIds();
      this.loadDeviceApps(true);
      this.tab = 'manage';
      this.showModalDetail = false;
    },
    eatEvent: function () {},
    normalizeKbData: function (d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text === 'string') return d.text;
        if (typeof d.data === 'string') return d.data;
        if (typeof d.key === 'string') return d.key;
      }
      return '';
    },
    getRows: function (list) {
      var rows = [];
      for (var i = 0; i < list.length; i += 2) {
        var row = [list[i]];
        if (i + 1 < list.length) row.push(list[i + 1]);
        rows.push(row);
      }
      return rows;
    },
    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          this.Shell = M.Shell || (M.default && M.default.Shell) || this.Shell;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
          }
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
    },
    getShell: function () {
      return this.Shell || (this.bridge && this.bridge.Shell) || null;
    },
    ensureLocalFileServer: function () {
      var shell = this.getShell();
      if (!shell) return false;
      if (this.localFileBaseUrl) return true;
      try {
        if (typeof shell.startLocalHttpServer === 'function') {
          var info = shell.startLocalHttpServer({ rootPath: '/', host: '127.0.0.1', port: 18080 });
          if (info && info.baseUrl) this.localFileBaseUrl = this.normalizeText(info.baseUrl).trim();
          if (info && info.ready) return true;
        }
        if (!this.localFileBaseUrl && typeof shell.getLocalHttpServerInfo === 'function') {
          var current = shell.getLocalHttpServerInfo();
          if (current && current.baseUrl) this.localFileBaseUrl = this.normalizeText(current.baseUrl).trim();
          if (current && current.ready) return true;
        }
      } catch (e) {}
      return !!this.localFileBaseUrl;
    },
    toast: function (msg) {
      try { if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast(String(msg || '')); } catch (e) {}
    },
    normalizeText: function (v) {
      if (v === null || v === undefined) return '';
      if (typeof v === 'string') return v;
      if (typeof v === 'number' || typeof v === 'boolean') return String(v);
      try { return JSON.stringify(v); } catch (e) { return String(v); }
    },
    cleanUrl: function (u) {
      var s = this.normalizeText(u).trim();
      if (!s) return '';
      s = s.replace(/`/g, '').trim();
      if ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'")) {
        s = s.slice(1, -1).trim();
      }
      return s;
    },
    getResText: function (res) {
      if (!res) return '';
      if (typeof res.body === 'string') return res.body;
      if (typeof res.data === 'string') return res.data;
      if (typeof res.text === 'function') {
        try { return res.text(); } catch (e) {}
      }
      if (typeof res.body === 'object' && res.body) {
        try { return JSON.stringify(res.body); } catch (e) {}
      }
      return '';
    },
    getShellOutput: function (result) {
      if (result === null || result === undefined) return '';
      if (typeof result === 'string') return result;
      if (result && typeof result.output === 'string') return result.output;
      return this.normalizeText(result);
    },
    makeId: function (item, idx) {
      var base = this.normalizeText((item && item.name) || '').trim();
      if (!base) base = 'app_' + idx;
      var s = base.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_\-]+/g, '');
      if (!s) s = 'app_' + idx;
      return s;
    },
    escapeShellDoubleQuoted: function (text) {
      return String(text === null || text === undefined ? '' : text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },
    hasRecordedInstall: function (appId) {
      var ids = this.installedIds || [];
      var id = this.normalizeText(appId).trim();
      if (!id || !Array.isArray(ids)) return false;
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i]) === id) return true;
      }
      return false;
    },
    hasDeviceRecord: function (appId) {
      var ids = this.deviceAppIds || [];
      var id = this.normalizeText(appId).trim();
      if (!id || !Array.isArray(ids)) return false;
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i]) === id) return true;
      }
      return false;
    },
    getPackagesJsonPaths: function () {
      return [
        '/userdata/miniapp/data/mini_app/pkg/packages.json',
        '/userdisk/secondary/miniapp/data/mini_app/pkg/packages.json',
        '/userdisk/miniapp/data/mini_app/pkg/packages.json'
      ];
    },
    parsePackagesJson: function (raw) {
      var text = this.normalizeText(raw).trim();
      if (!text) return [];
      var start = text.indexOf('[');
      var end = text.lastIndexOf(']');
      if (start > -1 && end > start) text = text.slice(start, end + 1);
      var json = JSON.parse(text);
      return Array.isArray(json) ? json : [];
    },
    normalizeDeviceApp: function (item, idx) {
      item = item || {};
      var appId = this.normalizeText(item.appid || item.appId || item.id || '').trim();
      var name = this.normalizeText(item.name || '').trim() || ('设备应用 ' + (idx + 1));
      var category = this.normalizeText(item.category || '').trim();
      var version = this.normalizeText(item.version || '').trim();
      var installPath = this.normalizeText(item.installPath || '').trim();
      var packageDir = this.normalizeText(item.packageDir || '').trim();
      var props = item.props && typeof item.props === 'object' ? item.props : {};
      var supportUnInstall = !!(item.props && item.props.supportUnInstall);
      var descParts = [];
      if (category) descParts.push(category);
      if (installPath) descParts.push(installPath.indexOf('/userdata/') === 0 ? '系统分区' : '用户分区');
      descParts.push(supportUnInstall ? '可卸载' : '内置');
      return {
        id: appId || this.makeId(item, idx),
        name: name,
        icon: supportUnInstall ? '📦' : '🛠',
        img: '',
        desc: descParts.join(' · '),
        remark: packageDir || installPath,
        developer: '设备软件',
        description: '从设备安装列表读取' + (installPath ? '：' + installPath : ''),
        version: version,
        channels: [],
        category: category,
        installPath: installPath,
        packageDir: packageDir,
        packageIcon: this.normalizeText(item.icon || '').trim(),
        iconCandidates: this.collectDeviceIconCandidates(installPath, packageDir, this.normalizeText(item.icon || '').trim(), props.Icons),
        supportUnInstall: supportUnInstall,
        existsOnDevice: true,
        fromStore: false,
        sourceLabel: '设备软件'
      };
    },
    collectDeviceIconCandidates: function (installPath, packageDir, iconName, iconsMap) {
      var candidates = [];
      var seen = {};
      var self = this;
      function pushPath(p) {
        var s = self.normalizeText(p).trim();
        if (!s || seen[s]) return;
        seen[s] = true;
        candidates.push(s);
      }
      function joinPath(base, rel) {
        var b = self.normalizeText(base).trim();
        var r = self.normalizeText(rel).trim();
        if (!b || !r) return '';
        if (r.charAt(0) === '/') return r;
        if (b.charAt(b.length - 1) !== '/') b += '/';
        return b + r.replace(/^\.?\//, '');
      }

      if (iconName) {
        pushPath(joinPath(installPath, iconName));
        pushPath(joinPath(packageDir, iconName));
      }
      if (iconsMap && typeof iconsMap === 'object') {
        for (var key in iconsMap) {
          if (!Object.prototype.hasOwnProperty.call(iconsMap, key)) continue;
          var rel = this.normalizeText(iconsMap[key]).trim();
          if (!rel) continue;
          pushPath(joinPath(installPath, rel));
          pushPath(joinPath(packageDir, rel));
        }
      }
      if (installPath) {
        pushPath(joinPath(installPath, 'app_icon.png'));
        pushPath(joinPath(installPath, 'icon.png'));
      }
      if (packageDir) {
        pushPath(joinPath(packageDir, 'app_icon.png'));
        pushPath(joinPath(packageDir, 'icon.png'));
      }
      return candidates;
    },
    fileExists: function (filePath) {
      var shell = this.getShell();
      var path = this.normalizeText(filePath).trim();
      if (!shell || !shell.exec || !path) return false;
      try {
        var res = shell.exec('sh -c "test -f \\"' + this.escapeShellDoubleQuoted(path) + '\\" && echo 1 || echo 0"');
        return this.getShellOutput(res).trim() === '1';
      } catch (e) {
        return false;
      }
    },
    getAbsoluteFileUrlSafe: function (filePath) {
      var shell = this.getShell();
      var path = this.normalizeText(filePath).trim();
      if (!shell || !path) return '';
      try {
        if (typeof shell.getAbsoluteFileUrl === 'function') {
          return this.normalizeText(shell.getAbsoluteFileUrl(path)).trim();
        }
      } catch (e) {}
      return this.localFileBaseUrl ? (this.localFileBaseUrl + '/@file' + path) : '';
    },
    resolveDeviceIconUrl: function (app) {
      if (!app || app.img) return;
      if (!app.iconCandidates || !app.iconCandidates.length) return;
      if (!this.ensureLocalFileServer()) return;
      for (var i = 0; i < app.iconCandidates.length; i++) {
        var iconPath = app.iconCandidates[i];
        if (!this.fileExists(iconPath)) continue;
        var url = this.getAbsoluteFileUrlSafe(iconPath);
        if (!url) continue;
        app.img = url;
        return;
      }
    },
    mergeInstalledAppInfo: function (deviceApp, shopApp) {
      if (!shopApp) return deviceApp;
      return {
        id: deviceApp.id,
        name: shopApp.name || deviceApp.name,
        icon: shopApp.icon || deviceApp.icon,
        img: shopApp.img || deviceApp.img || '',
        desc: shopApp.desc || deviceApp.desc,
        remark: shopApp.remark || deviceApp.remark,
        developer: shopApp.developer || deviceApp.developer,
        description: shopApp.description || deviceApp.description,
        version: deviceApp.version || shopApp.version,
        channels: Array.isArray(shopApp.channels) ? shopApp.channels : [],
        category: deviceApp.category || '',
        installPath: deviceApp.installPath || '',
        packageDir: deviceApp.packageDir || '',
        packageIcon: deviceApp.packageIcon || '',
        iconCandidates: Array.isArray(deviceApp.iconCandidates) ? deviceApp.iconCandidates.slice() : [],
        supportUnInstall: deviceApp.supportUnInstall,
        existsOnDevice: true,
        fromStore: true,
        sourceLabel: '商店已安装'
      };
    },
    loadDeviceApps: function (silent) {
      var shell = this.getShell();
      if (!shell || !shell.exec) {
        this.deviceAppsLoaded = false;
        this.deviceApps = [];
        this.deviceAppIds = [];
        this.packageListPath = '';
        this.deviceAppsError = 'JSAPI Shell 不可用，无法读取设备软件';
        this.refreshInstalledApps();
        return;
      }

      this.isLoadingDeviceApps = true;
      if (!silent) this.deviceAppsError = '';

      var raw = '';
      var sourcePath = '';
      var paths = this.getPackagesJsonPaths();
      for (var i = 0; i < paths.length; i++) {
        try {
          var res = shell.exec('cat "' + this.escapeShellDoubleQuoted(paths[i]) + '" 2>/dev/null');
          var out = this.getShellOutput(res).trim();
          if (out && out.indexOf('No such file') === -1 && out.indexOf('not found') === -1) {
            raw = out;
            sourcePath = paths[i];
            break;
          }
        } catch (e) {}
      }

      if (!raw) {
        this.isLoadingDeviceApps = false;
        this.deviceAppsLoaded = false;
        this.deviceApps = [];
        this.deviceAppIds = [];
        this.packageListPath = '';
        this.deviceAppsError = '未找到设备软件列表';
        this.refreshInstalledApps();
        if (!silent) this.toast('读取设备软件失败');
        return;
      }

      try {
        var json = this.parsePackagesJson(raw);
        var list = [];
        var ids = [];
        for (var j = 0; j < json.length; j++) {
          var app = this.normalizeDeviceApp(json[j], j);
          this.resolveDeviceIconUrl(app);
          list.push(app);
          ids.push(app.id);
        }
        this.deviceApps = list;
        this.deviceAppIds = ids;
        this.packageListPath = sourcePath;
        this.deviceAppsLoaded = true;
        this.deviceAppsError = '';
        this.refreshInstalledApps();
      } catch (e2) {
        this.deviceAppsLoaded = false;
        this.deviceApps = [];
        this.deviceAppIds = [];
        this.packageListPath = '';
        this.deviceAppsError = '设备软件列表解析失败';
        this.refreshInstalledApps();
        if (!silent) this.toast('设备软件列表解析失败');
      } finally {
        this.isLoadingDeviceApps = false;
      }
    },
    reloadDeviceApps: function () {
      if (this.isLoadingDeviceApps) return;
      this.loadDeviceApps(false);
    },
    queueDeviceAppsReload: function (delay) {
      var self = this;
      if (this.deviceReloadTimer) clearTimeout(this.deviceReloadTimer);
      this.deviceReloadTimer = setTimeout(function () {
        self.deviceReloadTimer = null;
        self.loadDeviceApps(true);
      }, delay || 1200);
    },
    loadInstalledIds: function () {
      var ids = [];
      try {
        if (this.Dbase && this.Dbase.read) {
          var val = this.Dbase.read('apps_shop_installed');
          if (Array.isArray(val)) ids = val;
        }
      } catch (e) {}
      this.installedIds = ids;
      this.refreshInstalledApps();
    },
    saveInstalledIds: function () {
      try { if (this.Dbase && this.Dbase.write) this.Dbase.write('apps_shop_installed', this.installedIds || []); } catch (e) {}
    },
    refreshInstalledApps: function () {
      if (this.deviceAppsLoaded) {
        var shopMap = {};
        for (var i = 0; i < this.allApps.length; i++) {
          var shopApp = this.allApps[i];
          if (shopApp && shopApp.id) shopMap[String(shopApp.id)] = shopApp;
        }
        var list = [];
        for (var j = 0; j < this.deviceApps.length; j++) {
          var deviceApp = this.deviceApps[j];
          list.push(this.mergeInstalledAppInfo(deviceApp, shopMap[String(deviceApp.id)] || null));
        }
        list.sort(function (a, b) {
          var sa = a && a.fromStore ? 1 : 0;
          var sb = b && b.fromStore ? 1 : 0;
          if (sa !== sb) return sb - sa;
          var an = a && a.name ? a.name : '';
          var bn = b && b.name ? b.name : '';
          return an > bn ? 1 : (an < bn ? -1 : 0);
        });
        this.installedApps = list;
        this.maybeAutoUpdate();
        return;
      }

      var ids = this.installedIds || [];
      if (!Array.isArray(ids) || ids.length === 0) { this.installedApps = []; return; }
      var set = {};
      for (var k = 0; k < ids.length; k++) set[String(ids[k])] = true;
      var localList = [];
      for (var m = 0; m < this.allApps.length; m++) {
        var a = this.allApps[m];
        if (a && a.id && set[String(a.id)]) localList.push(a);
      }
      this.installedApps = localList;
    },
    // ===== 商店自动更新 =====
    loadAutoUpdatePref: function () {
      try {
        if (this.Dbase && this.Dbase.read) {
          var v = this.Dbase.read('apps_shop_auto_update');
          if (v === false || v === 'false') this.autoUpdate = false;
        }
      } catch (e) {}
    },
    toggleAutoUpdate: function () {
      this.autoUpdate = !this.autoUpdate;
      try {
        if (this.Dbase && this.Dbase.write) this.Dbase.write('apps_shop_auto_update', this.autoUpdate);
      } catch (e) {}
      this.toast(this.autoUpdate ? '自动更新已开启' : '自动更新已关闭');
      if (this.autoUpdate) this.maybeAutoUpdate();
    },
    compareVersion: function (a, b) {
      var pa = String(a || '').split('.');
      var pb = String(b || '').split('.');
      var n = Math.max(pa.length, pb.length);
      for (var i = 0; i < n; i++) {
        var x = parseInt(pa[i], 10) || 0;
        var y = parseInt(pb[i], 10) || 0;
        if (x !== y) return x > y ? 1 : -1;
      }
      return 0;
    },
    getShopAppById: function (appId) {
      var id = this.normalizeText(appId).trim();
      if (!id) return null;
      for (var i = 0; i < this.allApps.length; i++) {
        if (this.allApps[i] && String(this.allApps[i].id) === id) return this.allApps[i];
      }
      return null;
    },
    shopVersionOf: function (app) {
      var shop = this.getShopAppById(app && app.id) || app;
      return this.normalizeText(shop && shop.version).trim();
    },
    hasStoreUpdate: function (app) {
      if (!app || !app.id || !this.deviceAppsLoaded) return false;
      var shop = this.getShopAppById(app.id) || app;
      var shopVersion = this.normalizeText(shop.version).trim();
      if (!shopVersion) return false;
      var urls = Array.isArray(shop.channels) ? shop.channels : [];
      if (!urls.length || !this.cleanUrl(urls[0].url)) return false;
      var dev = null;
      for (var j = 0; j < this.deviceApps.length; j++) {
        if (String(this.deviceApps[j].id) === String(app.id)) { dev = this.deviceApps[j]; break; }
      }
      if (!dev) return false;
      var devVersion = this.normalizeText(dev.version).trim();
      if (!devVersion) return false;
      return this.compareVersion(shopVersion, devVersion) > 0;
    },
    maybeAutoUpdate: function () {
      if (!this.autoUpdate || this.autoUpdateBusy || this.dlActive || this.showModalDetail) return;
      if (!this.deviceAppsLoaded || !this.allApps.length) return;
      var cand = null;
      for (var i = 0; i < this.allApps.length; i++) {
        var app = this.allApps[i];
        if (!app || !app.id || this.autoUpdateTried[String(app.id)]) continue;
        if (!this.hasStoreUpdate(app)) continue;
        cand = app;
        break;
      }
      if (!cand) return;
      // 本次进店只试一次，失败不重试风暴，详情页仍可手动更新
      this.autoUpdateTried[String(cand.id)] = true;
      var chUrl = this.cleanUrl(cand.channels[0].url);
      if (!chUrl) return;
      var self = this;
      this.autoUpdateBusy = true;
      this.toast('发现 ' + cand.name + ' 新版本 ' + this.shopVersionOf(cand) + '，自动更新中');
      setTimeout(function () {
        self.autoUpdateBusy = false;
        if (self.dlActive || !self.autoUpdate) return;
        self.downloadAndInstall(chUrl, cand, null);
      }, 600);
    },
    fetchShopList: async function () {      var url = SHOP_LIST_URL;
      this.isLoadingShops = true;
      this.shopsError = '';
      try {
        if (!this.Fetch || !this.Fetch.fetch) {
          this.shopsError = 'JSAPI Fetch 不可用';
          this.allApps = [];
          this.refreshInstalledApps();
          return;
        }
        var res = await this.Fetch.fetch(url, { method: 'GET', timeout: 5000 });
        if (!res || !res.ok) {
          this.shopsError = '获取列表失败';
          this.allApps = [];
          this.refreshInstalledApps();
          return;
        }
        var raw = this.getResText(res);
        var json = null;
        try { json = JSON.parse(raw); } catch (e) { json = null; }
        if (!Array.isArray(json)) {
          this.shopsError = '列表数据无效';
          this.allApps = [];
          this.refreshInstalledApps();
          return;
        }
        var apps = [];
        for (var i = 0; i < json.length; i++) {
          var item = json[i] || {};
          var channels = [];
          var urls = item.urls;
          if (Array.isArray(urls)) {
            for (var n = 0; n < urls.length; n++) {
              var u = urls[n] || {};
              var chUrl = this.cleanUrl(u.url || u.href || u.link || u.path);
              var chName = this.normalizeText(u.name || '下载').trim() || '下载';
              channels.push({ name: chName, url: chUrl, _downloading: false });
            }
          }
          var appId = this.normalizeText(item.appid || item.appId || item.id || '').trim();
          apps.push({
            id: appId || this.makeId(item, i),
            name: this.normalizeText(item.name || '').trim() || '未命名应用',
            icon: '📦',
            img: this.cleanUrl(item.img),
            desc: this.normalizeText(item.remark || item.info || '').trim(),
            remark: this.normalizeText(item.remark || '').trim(),
            developer: this.normalizeText(item.creator || '').trim(),
            description: this.normalizeText(item.info || item.remark || '').trim(),
            version: this.normalizeText(item.version || '').trim(),
            channels: channels,
            supportUnInstall: true
          });
        }
        this.allApps = apps;
        this.refreshInstalledApps();
      } catch (e2) {
        this.shopsError = '网络异常';
        this.allApps = [];
        this.refreshInstalledApps();
      } finally {
        this.isLoadingShops = false;
      }
    },
    goSearch: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw === null || !kw.trim || kw.trim() === '') return;
      this.keyword = kw.trim();
      this.doSearch();
      this.tab = 'search_result';
      this.showModalDetail = false;
    },
    doSearch: function () {
      var kw = this.keyword.toLowerCase();
      var results = [];
      for (var i = 0; i < this.allApps.length; i++) {
        var app = this.allApps[i];
        var match = false;
        if (app.name.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.desc.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.developer && app.developer.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.description && app.description.toLowerCase().indexOf(kw) > -1) match = true;
        if (match) results.push(app);
      }
      this.searchResults = results;
    },
    closeSearch: function () { this.keyword = ''; this.searchResults = []; this.tab = 'featured'; },
    showDetail: function (app) {
      if (!app) return;
      this.currentApp = app;
      this.showModalDetail = true;
    },
    closeDetail: function () { this.showModalDetail = false; },
    pickFileNameFromUrl: function (url) {
      var u = this.cleanUrl(url);
      if (!u) return '';
      var q = u.split('?')[0].split('#')[0];
      var parts = q.split('/');
      var name = parts[parts.length - 1] || '';
      name = name.trim();
      return name;
    },
    isAmrFile: function (name) {
      var s = this.normalizeText(name).toLowerCase();
      return s.endsWith('.amr');
    },
    isInstalled: function (app) {
      if (!app || !app.id) return false;
      if (this.deviceAppsLoaded) return this.hasDeviceRecord(app.id);
      return this.hasRecordedInstall(app.id);
    },
    getInstallStateText: function (app) {
      if (!app || !app.id) return '未知';
      if (this.deviceAppsLoaded) {
        if (this.hasDeviceRecord(app.id)) return '已安装';
        if (this.hasRecordedInstall(app.id)) return '安装记录已失效';
        return '未安装';
      }
      if (this.hasRecordedInstall(app.id)) return '已记录';
      return '未安装';
    },
    canOpenApp: function (app) {
      return !!(app && app.id && this.isInstalled(app));
    },
    canUninstallApp: function (app) {
      return !!(this.canOpenApp(app) && app.supportUnInstall);
    },
    canOperateApp: function (app) {
      return this.canOpenApp(app) || this.canUninstallApp(app);
    },
    showDownloadSection: function (app) {
      return !!(app && Array.isArray(app.channels) && app.channels.length > 0);
    },
    startApp: function (appId) {
      var shell = this.getShell();
      var id = this.normalizeText(appId).trim();
      if (!id) { this.toast('AppID 无效'); return; }
      if (!shell || !shell.exec) { this.toast('JSAPI Shell 不可用'); return; }
      try {
        shell.exec('miniapp_cli start "' + this.escapeShellDoubleQuoted(id) + '" > /dev/null 2>&1 &');
        this.toast('已打开: ' + id);
      } catch (e) {
        this.toast('打开失败');
      }
    },
    uninstallApp: function (appId) {
      var shell = this.getShell();
      var id = this.normalizeText(appId).trim();
      if (!id) { this.toast('AppID 无效'); return; }
      if (!shell || !shell.exec) { this.toast('JSAPI Shell 不可用'); return; }
      try {
        shell.exec('miniapp_cli uninstall "' + this.escapeShellDoubleQuoted(id) + '" > /dev/null 2>&1 &');
        var ids = Array.isArray(this.installedIds) ? this.installedIds.slice() : [];
        var next = [];
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i]) !== id) next.push(ids[i]);
        }
        this.installedIds = next;
        this.saveInstalledIds();
        this.refreshInstalledApps();
        this.queueDeviceAppsReload(1800);
        this.toast('已卸载: ' + id);
      } catch (e2) {
        this.toast('卸载失败');
      }
    },
    downloadAndInstall: function (downloadUrl, app, ch) {
      var self = this;
      var url = this.cleanUrl(downloadUrl);
      if (!url) { this.toast('下载地址无效'); return; }

      var fileName = this.pickFileNameFromUrl(url);
      if (!fileName) fileName = (app && app.id ? app.id : 'app') + '.amr';
      if (!this.isAmrFile(fileName)) fileName = fileName + '.amr';
      var savedPath = '/userdisk/Favorite/' + fileName;

      if (ch) {
        try { if (ch._downloading) return; } catch (e) {}
        try { this.$set(ch, '_downloading', true); } catch (e2) { ch._downloading = true; }
      }
      self.dlActive = true;
      self.dlProgress = 0;
      self.dlCurrentCh = ch;
      this.toast('开始下载: ' + fileName);

      if (!this.Fetch || !this.Fetch.downloadFile) {
        var shell = this.getShell();
        if (!shell || !shell.exec) { this.toast('JSAPI Shell 不可用'); self._cleanDownloadState(ch); return; }
        self.startShellDownload(url, savedPath, fileName, app, ch);
        return;
      }

      self.dlHandle = self.Fetch.downloadFile(url, savedPath, { timeout: 600 });
      self.startDlPoll(fileName, savedPath, app, ch);
    },
    _finishInstall: function (savedPath, app, ch) {
      var self = this;
      var shell = this.getShell();
      if (shell && shell.exec) {
        setTimeout(function () {
          try {
            shell.exec('miniapp_cli install "' + self.escapeShellDoubleQuoted(savedPath) + '" > /dev/null 2>&1 &');
          } catch (e) {}
        }, 0);
      }
      if (app && app.id) {
        var ids = Array.isArray(self.installedIds) ? self.installedIds.slice() : [];
        var exist = false;
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i]) === String(app.id)) { exist = true; break; }
        }
        if (!exist) ids.push(app.id);
        self.installedIds = ids;
        self.saveInstalledIds();
        self.refreshInstalledApps();
      }
      self.queueDeviceAppsReload(2200);
      // 同应用内广播：桌面监听后立即刷新 LoliMedio 联动入口
      // （packages.json 真正写入可能还要几秒，桌面侧自带重试兜底）
      try {
        if (typeof $falcon !== 'undefined' && typeof $falcon.trigger === 'function') {
          $falcon.trigger('shop_app_installed', { appid: app && app.id });
        }
      } catch (eTrig) {}
      self.toast('安装完成');
      self._cleanDownloadState(ch);
      self.closeDetail();
    },
    _cleanDownloadState: function (ch) {
      this.dlActive = false;
      this.dlProgress = 0;
      this.dlCurrentCh = null;
      this.dlShellPid = '';
      if (ch) {
        try { this.$set(ch, '_downloading', false); } catch (e) { ch._downloading = false; }
      }
    },
    startShellDownload: function (url, savedPath, fileName, app, ch) {
      var self = this;
      var shell = this.getShell();
      var cmd = 'curl -k -L --connect-timeout 30 --max-time 600 "' + url + '" -o "' + savedPath + '"';

      if (typeof shell.execAsync === 'function') {
        setTimeout(async function () {
          try {
            await shell.execAsync('rm -f "' + savedPath + '"');
            await shell.execAsync(cmd);
            var check = await shell.execAsync('ls -l "' + savedPath + '"');
            var out = self.getShellOutput(check);
            if (out.indexOf(fileName) === -1) {
              self.toast('下载失败');
              self._cleanDownloadState(ch);
              self.closeDetail();
              return;
            }
            self.dlProgress = 100;
            self.toast('下载完成，开始安装');
            self._finishInstall(savedPath, app, ch);
          } catch (e) {
            self.toast('下载失败');
            self._cleanDownloadState(ch);
            self.closeDetail();
          }
        }, 0);
        return;
      }

      try {
        shell.exec('rm -f "' + savedPath + '"');
      } catch (e2) {}
      try {
        var pidRes = shell.exec('sh -c \'curl -k -L --connect-timeout 30 --max-time 600 "' + this.escapeShellDoubleQuoted(url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '" >/dev/null 2>&1 & echo $!\'');
        var pid = this.getShellOutput(pidRes).trim();
        if (!pid) throw new Error('no pid');
        this.dlShellPid = pid;
        this.startShellDlPoll(pid, fileName, savedPath, app, ch);
      } catch (e3) {
        this.toast('下载失败');
        this._cleanDownloadState(ch);
        this.closeDetail();
      }
    },
    startShellDlPoll: function (pid, fileName, savedPath, app, ch) {
      var self = this;
      var shell = this.getShell();
      self.stopDlPoll();
      self.stopDlTimeout();
      self.dlShellPid = String(pid || '');
      self.dlTimeoutTimer = setTimeout(function () {
        if (!self.dlShellPid) return;
        try {
          shell.exec('kill ' + self.dlShellPid + ' >/dev/null 2>&1');
        } catch (e) {}
        self.stopDlPoll();
        self.stopDlTimeout();
        self.toast('下载超时，请检查网络');
        self._cleanDownloadState(ch);
        self.closeDetail();
      }, 120000);
      self._dlPollBusy = false;
      self.dlPollTimer = setInterval(function () {
        if (!self.dlShellPid) {
          self.stopDlPoll();
          self.stopDlTimeout();
          return;
        }
        if (self.dlProgress < 95) self.dlProgress += 3;
        // exec 会 popen 后等子进程退出，下载期间每 500ms 冻结一次 JS 线程
        if (self._dlPollBusy) return;
        self._dlPollBusy = true;
        self.shellExecMaybeAsync('sh -c "kill -0 ' + self.dlShellPid + ' 2>/dev/null && echo 1 || echo 0"')
          .then(function (res) {
            return self.getShellOutput(res).trim();
          }, function () {
            return '0';
          })
          .then(function (running) {
            self._dlPollBusy = false;
            if (running === '1') return;
            if (!self.dlPollTimer) return;
            self._onShellDlFinished(fileName, savedPath, app, ch);
          });
      }, 500);
    },
    shellExecMaybeAsync: function (cmd) {
      // 旧 .so 没有 execAsync，退回同步 exec，保证装机顺序无关
      var shell = this.getShell();
      if (shell && typeof shell.execAsync === 'function') {
        return shell.execAsync(cmd);
      }
      return Promise.resolve(shell.exec(cmd));
    },
    _onShellDlFinished: function (fileName, savedPath, app, ch) {
      var self = this;
      self.stopDlPoll();
      self.stopDlTimeout();
      var fail = function () {
        self.toast('下载失败');
        self._cleanDownloadState(ch);
        self.closeDetail();
      };
      self.shellExecMaybeAsync('ls -l "' + savedPath + '"').then(function (check) {
        if (self.getShellOutput(check).indexOf(fileName) === -1) {
          fail();
          return;
        }
        self.dlProgress = 100;
        self.toast('下载完成，开始安装');
        self._finishInstall(savedPath, app, ch);
      }, fail);
    },
    startDlPoll: function (fileName, savedPath, app, ch) {
      var self = this;
      self.stopDlPoll();
      self.stopDlTimeout();
      self.dlTimeoutTimer = setTimeout(function () {
        if (self.dlPollTimer) {
          self.stopDlPoll();
          if (self.dlHandle) {
            try { self.dlHandle.abort(); } catch (e) {}
            try { self.dlHandle.destroy(); } catch (e2) {}
            self.dlHandle = null;
          }
          self.dlActive = false;
          self.toast('下载超时，请检查网络');
          self._cleanDownloadState(ch);
          self.closeDetail();
        }
      }, 120000);
      self.dlPollTimer = setInterval(function () {
        if (!self.dlHandle) { self.stopDlPoll(); self.stopDlTimeout(); return; }
        var events = [];
        try {
          events = self.dlHandle.poll();
        } catch (e3) {
          self.stopDlPoll();
          self.stopDlTimeout();
          if (self.dlHandle) {
            try { self.dlHandle.abort(); } catch (e4) {}
            try { self.dlHandle.destroy(); } catch (e5) {}
            self.dlHandle = null;
          }
          self.dlActive = false;
          self.toast('下载异常');
          self._cleanDownloadState(ch);
          self.closeDetail();
          return;
        }
        if (!Array.isArray(events)) events = [];
        var done = false;
        var hasError = false;
        for (var i = 0; i < events.length; i++) {
          var e = events[i];
          if (e.type === 'progress') {
            if (e.total > 0) self.dlProgress = Math.round((e.downloaded / e.total) * 100);
          } else if (e.type === 'done') {
            done = true;
          } else if (e.type === 'error') {
            done = true;
            hasError = true;
          }
        }
        if (self.dlHandle.isFinished()) done = true;
        if (done) {
          self.stopDlPoll();
          self.stopDlTimeout();
          if (self.dlHandle) {
            try { self.dlHandle.destroy(); } catch (e6) {}
            self.dlHandle = null;
          }
          if (hasError) {
            self.dlActive = false;
            self.toast('下载失败');
            self._cleanDownloadState(ch);
            self.closeDetail();
            return;
          }
          self.dlProgress = 100;
          self.toast('下载完成，开始安装');
          self._finishInstall(savedPath, app, ch);
        }
      }, 200);
    },
    stopDlPoll: function () {
      if (this.dlPollTimer) { clearInterval(this.dlPollTimer); this.dlPollTimer = null; }
      this.dlShellPid = '';
    },
    stopDlTimeout: function () {
      if (this.dlTimeoutTimer) { clearTimeout(this.dlTimeoutTimer); this.dlTimeoutTimer = null; }
    },
    onDownload: function (ch) {
      if (!ch) return;
      this.downloadAndInstall(ch.url, this.currentApp, ch);
    },
    onOpenCurrent: function () {
      if (!this.currentApp || !this.canOpenApp(this.currentApp)) return;
      this.startApp(this.currentApp.id);
    },
    onUninstallCurrent: function () {
      if (!this.currentApp || !this.canUninstallApp(this.currentApp)) return;
      this.uninstallApp(this.currentApp.id);
      this.closeDetail();
    }
  }
};
</script>

<style scoped>
/* ===== 全局基础 ===== */
.app {
  width: 100%;
  height: 100%;
  background-color: #0a0a0c;
  flex-direction: row;
  padding: 12px;
}

/* ===== 右侧导航栏 ===== */
.rail {
  width: 56px;
  margin-left: 10px;
  justify-content: center;
  align-items: center;
}

.rail-inner {
  background-color: rgba(28, 28, 30, 0.95);
  border-radius: 28px;
  padding: 8px;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.06);
}

.rb {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  justify-content: center;
  align-items: center;
  margin-bottom: 6px;
}

.rb:last-child {
  margin-bottom: 0;
}

.rl {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 1px;
}

/* ===== 主内容区 ===== */
.main {
  flex: 1;
  background-color: transparent;
  position: relative;
}

.shop-notice {
  margin: 0 6px 10px;
  padding: 10px 14px;
  border-radius: 14px;
  background-color: rgba(255, 196, 0, 0.12);
  border-width: 1px;
  border-color: rgba(255, 196, 0, 0.28);
  opacity: 0.6;
}

.shop-notice-text {
  color: #ffd76a;
  font-size: 13px;
  line-height: 18px;
}

.scroll {
  flex: 1;
  padding: 6px;
}

/* ===== 应用卡片 ===== */
.card-row {
  flex-direction: row;
  margin-bottom: 12px;
}

.card {
  flex: 1;
  flex-direction: row;
  align-items: center;
  background-color: #161618;
  border-radius: 20px;
  padding: 14px;
  margin-right: 12px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.card-ph {
  background-color: transparent;
  border-width: 0;
}

.card-icon {
  width: 80px;
  height: 80px;
  border-radius: 20px;
  background-color: #252528;
  justify-content: center;
  align-items: center;
  margin-right: 14px;
}

.card-icon-txt {
  font-size: 32px;
}

.card-icon-img {
  width: 80px;
  height: 80px;
  border-radius: 20px;
}

.card-body {
  flex: 1;
  justify-content: center;
}

.card-name {
  color: #f5f5f7;
  font-size: 18px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 8px;
  letter-spacing: 0.3px;
}

.card-desc {
  color: #6e6e73;
  font-size: 14px;
  lines: 2;
  text-overflow: ellipsis;
  line-height: 20px;
}

/* ===== 搜索/管理结果头部 ===== */
.sr-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  background-color: #161618;
  border-radius: 16px;
  padding: 16px 20px;
  margin-bottom: 12px;
  margin-right: 12px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.sr-header-main {
  flex: 1;
}

.sr-kw {
  color: #f5f5f7;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.3px;
}

.sr-sub {
  color: #6e6e73;
  font-size: 12px;
  margin-top: 4px;
}

.sr-close {
  background-color: #252528;
  padding: 10px 18px;
  border-radius: 20px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.06);
}

.sr-chip-group {
  flex-direction: row;
  align-items: center;
}

.sr-chip-lead {
  margin-right: 8px;
}

.card-update {
  color: #c2e7ff;
  font-size: 11px;
  margin-top: 4px;
}

.sr-close-txt {
  color: #8e8e93;
  font-size: 13px;
  font-weight: 600;
}

/* ===== 空状态 ===== */
.empty {
  justify-content: center;
  align-items: center;
  height: 280px;
}

.empty-txt {
  color: #48484a;
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.5px;
}

/* ===== 详情页 ===== */
.detail-full {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #0a0a0c;
  flex-direction: row;
  border-radius: 16px;
  overflow: hidden;
}

/* ===== 详情页左侧 ===== */
.detail-left {
  width: 280px;
  background-color: #161618;
  border-radius: 20px;
  margin: 8px 6px 8px 8px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.detail-left-scroll {
  flex: 1;
  padding: 24px 20px;
  align-items: center;
}

.dl-icon-wrap {
  margin-bottom: 16px;
}

.dl-icon {
  width: 88px;
  height: 88px;
  border-radius: 22px;
  background-color: #252528;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.06);
}

.dl-icon-txt {
  font-size: 36px;
}

.dl-icon-img {
  width: 88px;
  height: 88px;
  border-radius: 22px;
}

.dl-title {
  color: #f5f5f7;
  font-size: 20px;
  font-weight: 700;
  text-align: center;
  margin-bottom: 6px;
  letter-spacing: 0.3px;
}

.dl-sub {
  color: #6e6e73;
  font-size: 13px;
  text-align: center;
  margin-bottom: 20px;
}

.dl-kv-box {
  width: 230px;
  background-color: #1c1c1e;
  border-radius: 16px;
  margin-bottom: 16px;
  overflow: hidden;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.dl-kv-row {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
}

.border-b {
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.04);
}

.dl-kv-k {
  color: #6e6e73;
  font-size: 13px;
  font-weight: 500;
}

.dl-kv-v {
  color: #f5f5f7;
  font-size: 13px;
  font-weight: 500;
  flex: 1;
  text-align: right;
  lines: 1;
  text-overflow: ellipsis;
  margin-left: 12px;
}

/* ===== 详情页右侧 ===== */
.detail-right {
  flex: 1;
  margin: 8px 8px 8px 0;
}

.detail-right-scroll {
  flex: 1;
  padding: 0 6px;
}

.dr-block {
  background-color: #161618;
  border-radius: 20px;
  padding: 20px;
  margin-bottom: 12px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.04);
}

.dr-sec-title {
  color: #f5f5f7;
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 14px;
  letter-spacing: 0.3px;
}

.dr-desc {
  color: #a1a1a6;
  font-size: 14px;
  line-height: 22px;
}

/* ===== 下载列表 ===== */
.dr-list {
  flex-direction: column;
}

.dr-list-item {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.04);
}

.no-border {
  border-bottom-width: 0;
}

.dr-list-name {
  color: #f5f5f7;
  font-size: 15px;
  font-weight: 600;
}

.dr-list-btn {
  background-color: #0a84ff;
  padding: 10px 24px;
  border-radius: 20px;
}

.dr-list-btn-txt {
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
}

/* ===== 下载进度 ===== */
.dr-list-dl {
  flex-direction: row;
  align-items: center;
}

.dr-list-dl-txt {
  color: #0a84ff;
  font-size: 14px;
  font-weight: 700;
  margin-right: 12px;
  min-width: 44px;
  text-align: right;
}

.dr-list-dl-track {
  width: 80px;
  height: 4px;
  background-color: #252528;
  border-radius: 2px;
  overflow: hidden;
}

.dr-list-dl-fill {
  height: 4px;
  background-color: #0a84ff;
  border-radius: 2px;
}

/* ===== 操作按钮 ===== */
.dr-actions {
  flex-direction: row;
}

.dr-action-btn {
  flex: 1;
  background-color: #0a84ff;
  padding: 14px 0;
  border-radius: 16px;
  justify-content: center;
  align-items: center;
  margin-right: 12px;
}

.dr-action-btn:last-child {
  margin-right: 0;
}

.dr-action-txt {
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
}

.dr-action-danger {
  background-color: #1c1c1e;
  border-width: 1px;
  border-color: #ff453a;
}

.dr-action-txt-danger {
  color: #ff453a;
}

/* ===== 返回按钮 ===== */
.dr-close-btn {
  background-color: #252528;
  height: 50px;
  border-radius: 16px;
  justify-content: center;
  align-items: center;
  margin-top: 4px;
  margin-bottom: 12px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.06);
}

.dr-close-txt {
  color: #f5f5f7;
  font-size: 15px;
  font-weight: 600;
}
</style>
