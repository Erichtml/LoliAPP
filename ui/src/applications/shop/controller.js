
import { SHOP_LIST_URL, openKeyboard } from '../legacy/original/res/base.js';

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
        try { M = globalThis.__frameLabAppsBridge; } catch (e) {}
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
            videoUrl: this.cleanUrl(item.videoUrl || item.video_url || item.previewVideo || item.preview_video || item.demoVideo || item.demo_video),
            videoTitle: this.normalizeText(item.videoTitle || item.video_title || '').trim(),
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
      if(!this._localInstaller){this.toast('本地安装服务未就绪');return;}
      return this._localInstaller.operate('start',String(appId)).then(()=>{if(this._pageAlive)this.toast('启动请求已确认');}).catch(e=>{if(this._pageAlive)this.toast(e.message);});
    },

    uninstallApp: function (appId) {
      if(!this._localInstaller){this.toast('本地安装服务未就绪');return;}
      return this._localInstaller.operate('uninstall',String(appId)).then(()=>{if(this._pageAlive){this.loadInstalledIds();this.loadDeviceApps(true);this.toast('卸载已确认');}}).catch(e=>{if(this._pageAlive)this.toast(e.message);});
    },

    downloadAndInstall: function (downloadUrl, app, ch) {
      var self = this;
      var url = this.cleanUrl(downloadUrl);
      if (!url) { this.toast('下载地址无效'); return; }

      if(this.dlActive){this.toast('已有下载进行中');return;}
      var fileName = this.pickFileNameFromUrl(url).replace(/[\x00-\x1f\x7f\/\\]/g,'_').slice(0,160);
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

      if (!/^https?:\/\//i.test(url) || /[\0\r\n]/.test(url)) { this.toast('下载地址无效'); self._cleanDownloadState(ch); return; }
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
      if(!this._localInstaller){this._cleanDownloadState(ch);this.toast('本地安装服务未就绪');return;}
      return this._localInstaller.install(savedPath,{appid:app&&app.id,fromStore:true}).then(result=>{if(this._pageAlive){this.loadInstalledIds();this.loadDeviceApps(true);this.toast('安装已确认 · '+result.version);this.closeDetail();}}).catch(e=>{if(this._pageAlive){this._labError=e.message;this.toast(e.message);}}).finally(()=>this._cleanDownloadState(ch));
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
      if(!this._localInstaller){this._cleanDownloadState(ch);this.toast('本地下载服务未就绪');return;}
      return this._localInstaller.download(url,savedPath).then(()=>{if(!this._pageAlive){this._cleanDownloadState(ch);return;}this.dlProgress=100;return this._finishInstall(savedPath,app,ch);}).catch(e=>{this._cleanDownloadState(ch);if(this._pageAlive)this.toast(e.message);});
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
