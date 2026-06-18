export function getOtherShell(ctx) {
  return (ctx && (ctx.otherShell || ctx.Shell || ctx.shell || ctx.$qqShell)) || null;
}

export function readLocalApps(ctx) {
  var shell = getOtherShell(ctx);
  if (!shell || !shell.exec) return [];
  
  var paths = [
    '/userdata/miniapp/data/mini_app/pkg/packages.json',
    '/userdisk/secondary/miniapp/data/mini_app/pkg/packages.json'
  ];
  
  var raw = '';
  for (var i = 0; i < paths.length; i++) {
    try {
      var res = shell.exec('cat "' + paths[i] + '" 2>/dev/null');
      var out = (res && typeof res === 'object' ? res.output : res) || '';
      out = String(out).trim();
      if (out && out.indexOf('No such file') === -1 && out.indexOf('not found') === -1) {
        raw = out;
        break;
      }
    } catch (e) {}
  }
  
  if (!raw) return [];
  
  try {
    var start = raw.indexOf('[');
    var end = raw.lastIndexOf(']');
    if (start > -1 && end > start) raw = raw.slice(start, end + 1);
    return JSON.parse(raw) || [];
  } catch (e) {
    return [];
  }
}

export const otherMixin = {
  data: function() {
    return {
      otherShell: null,
      otherFetch: null,
      missingApps: [],
      showMissingAppsPopup: false,
      installingAppId: '',
      installProgress: 0,
      installHandle: null,
      installPollTimer: null,
      installShellPid: '',
      installSavedPath: ''
    };
  },
  beforeDestroy: function() {
    this.stopInstallPoll();
  },
  methods: {
    initOther(M) {
      if (M) {
        var actualM = M.default ? M.default : M;
        this.otherShell = actualM.Shell || M.Shell;
        this.otherFetch = actualM.Fetch || M.Fetch;
      }
      this.checkRequiredApps();
    },
    checkRequiredApps(force) {
      // 检查当前版本是否已跳过提示
      if (!force) {
        var dbase = this.Dbase || this.$Dbase || (this.$qqBridge && this.$qqBridge.Datas);
        if (dbase && typeof dbase.read === 'function') {
          var skipVersion = dbase.read('missing_apps_skip_version');
          if (skipVersion === this.appVersion) return;
        }
      }

      var apps = readLocalApps(this);
      var hasToolbox = false;
      var hasOnion = false;
      for (var i = 0; i < apps.length; i++) {
        var appId = String(apps[i].appid || apps[i].appId || apps[i].id || '');
        if (appId === '800999911110001') hasToolbox = true;
        if (appId === '800999911110002') hasOnion = true;
      }
      
      var missing = [];
      if (!hasToolbox) missing.push({ id: '800999911110001', name: '工具箱' });
      if (!hasOnion) missing.push({ id: '800999911110002', name: '洋葱视频' });
      
      if (missing.length > 0) {
        this.missingApps = missing;
        this.showMissingAppsPopup = true;
      }
    },
    isAppInstalled(appId) {
      var apps = readLocalApps(this);
      for (var i = 0; i < apps.length; i++) {
        var id = String(apps[i].appid || apps[i].appId || apps[i].id || '');
        if (id === String(appId)) return true;
      }
      return false;
    },
    skipMissingApps() {
      var dbase = this.Dbase || this.$Dbase || (this.$qqBridge && this.$qqBridge.Datas);
      if (dbase && typeof dbase.write === 'function') {
        dbase.write('missing_apps_skip_version', this.appVersion);
      }
      this.showMissingAppsPopup = false;
    },
    installMissingApps() {
      if (this.missingApps.length === 0) {
        this.showMissingAppsPopup = false;
        return;
      }
      if (this.installingAppId) return; // already installing
      
      var appToInstall = this.missingApps[0];
      this.installingAppId = appToInstall.id;
      this.installProgress = 0;
      
      var downloadUrl = 'http://sq.loliyo.cc/posc/a/plugs/' + appToInstall.id + '.amr';
      var fileName = appToInstall.id + '.amr';
      this.installSavedPath = '/userdisk/Favorite/' + fileName;
      
      if (!this.otherFetch || !this.otherFetch.downloadFile) {
        var shell = getOtherShell(this);
        if (!shell) {
          if (typeof $falcon !== 'undefined') $falcon.toast('环境异常，无法下载');
          this.installingAppId = '';
          return;
        }
        var cmd = 'curl -k -L "' + downloadUrl + '" -o "' + this.installSavedPath + '"';
        var self = this;
        setTimeout(async function() {
          try {
            if (typeof shell.execAsync === 'function') {
              var t = setInterval(function() { if (self.installProgress < 95) self.installProgress += 5; }, 200);
              await shell.execAsync(cmd);
              clearInterval(t);
              self.installProgress = 100;
              var check = await shell.execAsync('ls -l "' + self.installSavedPath + '"');
              var out = (typeof check === 'object' ? check.output : check) || "";
              if (out.indexOf(fileName) !== -1) { self.finishInstall(); }
              else { self.installingAppId = ''; }
            } else {
              try { shell.exec('rm -f "' + self.installSavedPath + '"'); } catch (e2) {}
              var pidRes = shell.exec('sh -c \'curl -k -L "' + downloadUrl + '" -o "' + self.installSavedPath + '" >/dev/null 2>&1 & echo $!\'');
              var pid = ((typeof pidRes === 'object' ? pidRes.output : pidRes) || "").trim();
              if (!pid) throw new Error('no pid');
              self.startInstallShellPoll(pid, fileName);
            }
          } catch(e) { self.installingAppId = ''; }
        }, 100);
        return;
      }
      
      this.installHandle = this.otherFetch.downloadFile(downloadUrl, this.installSavedPath, { timeout: 600 });
      this.startInstallPoll(fileName);
    },
    startInstallPoll(fileName) {
      var self = this;
      self.stopInstallPoll();
      self.installPollTimer = setInterval(function() {
        if (!self.installHandle) { self.stopInstallPoll(); return; }
        var events = self.installHandle.poll();
        var done = false, hasErr = false;
        for (var i = 0; i < events.length; i++) {
          var e = events[i];
          if (e.type === 'progress') {
            if (e.total > 0) self.installProgress = Math.round((e.downloaded / e.total) * 100);
          } else if (e.type === 'done') {
            done = true;
          } else if (e.type === 'error') {
            done = true; hasErr = true;
          }
        }
        if (self.installHandle.isFinished()) done = true;
        if (done) {
          self.stopInstallPoll();
          if (!hasErr) {
            self.installProgress = 100;
            self.finishInstall();
          } else {
            self.installingAppId = '';
            if (typeof $falcon !== 'undefined') $falcon.toast('下载失败');
          }
          if (self.installHandle) { try { self.installHandle.destroy(); } catch(e) {} self.installHandle = null; }
        }
      }, 200);
    },
    stopInstallPoll() {
      if (this.installPollTimer) { clearInterval(this.installPollTimer); this.installPollTimer = null; }
      this.installShellPid = '';
    },
    startInstallShellPoll(pid, fileName) {
      var self = this;
      self.stopInstallPoll();
      self.installShellPid = String(pid || '');
      self.installPollTimer = setInterval(function() {
        if (!self.installShellPid) { self.stopInstallPoll(); return; }
        var shell = getOtherShell(self);
        var running = '0';
        try {
          running = ((typeof shell.exec === 'function'
            ? shell.exec('sh -c "kill -0 ' + self.installShellPid + ' 2>/dev/null && echo 1 || echo 0"')
            : '0'));
          running = (typeof running === 'object' ? running.output : running) || '0';
          running = String(running).trim();
        } catch (e) {}
        
        if (self.installProgress < 95) self.installProgress += 2;
        if (running === '1') return;

        self.stopInstallPoll();
        self.installProgress = 100;
        try {
          var check = shell.exec('ls -l "' + self.installSavedPath + '"');
          var out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(fileName) !== -1) { self.finishInstall(); }
          else { self.installingAppId = ''; if (typeof $falcon !== 'undefined') $falcon.toast('下载失败'); }
        } catch (e2) {
          self.installingAppId = '';
        }
      }, 500);
    },
    finishInstall() {
      var shell = getOtherShell(this);
      if (shell) {
        try {
          if (typeof shell.execAsync === 'function') {
            shell.execAsync('miniapp_cli install "' + this.installSavedPath + '" && rm -f "' + this.installSavedPath + '"');
          } else {
            shell.exec('sh -c \'miniapp_cli install "' + this.installSavedPath + '" && rm -f "' + this.installSavedPath + '"\' > /dev/null 2>&1 &');
          }
        } catch (e) {}
      }
      
      var self = this;
      setTimeout(function() {
        var nextMissing = [];
        for (var i = 0; i < self.missingApps.length; i++) {
          if (self.missingApps[i].id !== self.installingAppId) {
            nextMissing.push(self.missingApps[i]);
          }
        }
        self.missingApps = nextMissing;
        self.installingAppId = '';
        
        if (self.missingApps.length === 0) {
          self.showMissingAppsPopup = false;
        } else {
          // automatically install next missing app
          self.installMissingApps();
        }
      }, 1000); // give it a little time to install
    }
  }
};
