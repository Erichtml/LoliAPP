import __$_require_bridge__ from 'bridge';

const nowVersion = '1.2';

var script = {
  data() {
    return {
      currentTabs: nowVersion || '0.1', 
      latestVersion: '',
      step: 'checking', 
      downloadUrl: '', savedPath: '', downloadFileName: '',
      fakeProgress: 0, progressTimer: null,
      isError: false, errorMsg: '',
      bridge: null, Shell: null, Fetch: null
    }
  },
  mounted() {
    setTimeout(() => { this.initBridge(); this.checkUpdate(); }, 500);
  },
  beforeDestroy() { if (this.progressTimer) clearInterval(this.progressTimer); },
  methods: {
    initBridge() {
      try {
        let M = null; try { M = __$_require_bridge__; } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) { this.bridge = M; this.Fetch = M.Fetch; this.Shell = M.Shell || (M.default && M.default.Shell) || M; }
      } catch (e) { this.error("环境加载失败"); }
    },
    error(msg) { this.isError = true; this.errorMsg = msg; setTimeout(() => { this.isError = false; }, 3000); },
    refreshPage() { this.checkUpdate(); },
    async checkUpdate() {
      if (!this.Fetch) this.initBridge();
      this.step = 'checking'; this.isError = false; this.fakeProgress = 0;
      try {
        const res = await this.Fetch.fetch('https://sq.loliyc.com/a/posc/version.json', { method: 'GET', timeout: 5000 });
        if (res.ok) {
          let json = JSON.parse(res.body || await res.text());
          if (json && json.version) {
            this.latestVersion = json.version;
            this.step = (this.latestVersion !== this.currentTabs) ? 'found' : 'latest';
          } else { this.step = 'latest'; this.error("版本信息无效"); }
        } else { this.step = 'latest'; this.error("请求失败"); }
      } catch (e) { this.step = 'latest'; this.error("网络连接超时"); }
    },
    startDownload() {
      if (!this.Shell) return;
      const fileName = `loli_v${this.latestVersion}.amr`;
      this.downloadFileName = fileName;
      this.downloadUrl = `https://sq.loliyc.com/a/posc/${fileName}`;
      this.savedPath = `/userdisk/Favorite/${fileName}`;
      this.step = 'downloading';
      //this.Shell.exec('mkdir -p /userdisk/Favorite/');
      this.fakeProgress = 0;
      this.progressTimer = setInterval(() => { if (this.fakeProgress < 95) this.fakeProgress += 2; }, 100);
      const cmd = `curl -k -L "${this.downloadUrl}" -o "${this.savedPath}"`;
      setTimeout(() => {
        try {
          this.Shell.exec(cmd);
          clearInterval(this.progressTimer);
          this.fakeProgress = 100;
          const check = this.Shell.exec(`ls -l "${this.savedPath}"`);
          const out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(fileName) !== -1) { this.step = 'ready'; } 
          else { this.error("文件未找到"); this.step = 'found'; }
        } catch(e) { this.error("下载出错"); this.step = 'found'; }
      }, 200);
    },
    startInstall() {
      if (!this.Shell) return;
      this.step = 'installing';
      try { this.Shell.exec(`miniapp_cli install "${this.savedPath}"`); } 
      catch(e) { this.step = 'ready'; this.error("安装指令失败"); }
    }
  }
};

var style_0 = { "_": {
  "app": {
    "width": "966px",
    "height": "280px",
    "backgroundColor": "#0F172A",
    "alignItems": "center",
    "paddingTop": "30px"
  },
  "header": {
    "width": "600px",
    "flexDirection": "row",
    "justifyContent": "space-between",
    "alignItems": "center",
    "marginBottom": "30px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#1e293b",
    "paddingBottom": "10px"
  },
  "title": {
    "color": "#ffffff",
    "fontSize": "18px",
    "fontWeight": "bold"
  },
  "refresh-btn": {
    "paddingTop": "4px",
    "paddingRight": "10px",
    "paddingBottom": "4px",
    "paddingLeft": "10px",
    "backgroundColor": "#1e293b",
    "borderRadius": "4px",
    "backgroundColor:active": "#334155"
  },
  "refresh-txt": {
    "color": "#94a3b8",
    "fontSize": "14px"
  },
  "content": {
    "width": "600px",
    "alignItems": "center"
  },
  "row": {
    "flexDirection": "row",
    "width": "300px",
    "justifyContent": "space-between",
    "marginBottom": "12px"
  },
  "label": {
    "color": "#94a3b8",
    "fontSize": "16px"
  },
  "val": {
    "color": "#ffffff",
    "fontSize": "16px",
    "fontWeight": "bold"
  },
  "msg-bar": {
    "marginTop": "10px",
    "paddingTop": "6px",
    "paddingRight": "12px",
    "paddingBottom": "6px",
    "paddingLeft": "12px",
    "backgroundColor": "#1e293b",
    "borderRadius": "4px"
  },
  "msg-txt": {
    "color": "#94a3b8",
    "fontSize": "14px"
  },
  "highlight-row": {
    "marginBottom": "24px"
  },
  "btn-group": {
    "flexDirection": "row",
    "width": "360px",
    "justifyContent": "space-between"
  },
  "btn": {
    "width": "160px",
    "height": "36px",
    "borderRadius": "4px",
    "alignItems": "center",
    "justifyContent": "center",
    "opacity:active": 0.8
  },
  "btn-blue": {
    "backgroundColor": "#0ea5e9"
  },
  "btn-purple": {
    "backgroundColor": "#8b5cf6"
  },
  "btn-green": {
    "backgroundColor": "#10b981",
    "width": "200px",
    "height": "40px",
    "marginTop": "20px"
  },
  "btn-txt": {
    "color": "#ffffff",
    "fontSize": "14px"
  },
  "center-col": {
    "alignItems": "center"
  },
  "status-text": {
    "color": "#ffffff",
    "fontSize": "18px",
    "marginBottom": "10px"
  },
  "status-sub-text": {
    "color": "#64748b",
    "fontSize": "14px"
  },
  "progress-track": {
    "width": "400px",
    "height": "6px",
    "backgroundColor": "#1e293b",
    "borderRadius": "3px",
    "marginBottom": "10px",
    "overflow": "hidden"
  },
  "progress-bar": {
    "height": "6px",
    "backgroundColor": "#0ea5e9"
  },
  "toast": {
    "position": "absolute",
    "bottom": "20px",
    "backgroundColor": "#b91c1c",
    "paddingTop": "6px",
    "paddingRight": "12px",
    "paddingBottom": "6px",
    "paddingLeft": "12px",
    "borderRadius": "4px"
  },
  "toast-txt": {
    "color": "#ffffff",
    "fontSize": "12px"
  },
  "blink": {
    "opacity": 0.8
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["app"]
  }, [_c('div', {
    staticClass: ["header"]
  }, [_c('text', {
    staticClass: ["title"]
  }, [_vm._v("软件更新")]), (_vm.step !== 'downloading' && _vm.step !== 'installing') ? _c('div', {
    staticClass: ["refresh-btn"],
    on: {
      "click": _vm.refreshPage
    }
  }, [_c('text', {
    staticClass: ["refresh-txt"]
  }, [_vm._v("刷新")])]) : _vm._e()]), _c('div', {
    staticClass: ["content"]
  }, [(_vm.step === 'checking') ? _c('div', {
    staticClass: ["center-col"]
  }, [_c('text', {
    staticClass: ["status-text"]
  }, [_vm._v("正在获取版本信息...")])]) : _vm._e(), (_vm.step === 'latest') ? _c('div', {
    staticClass: ["info-box"]
  }, [_c('div', {
    staticClass: ["row"]
  }, [_c('text', {
    staticClass: ["label"]
  }, [_vm._v("当前版本：")]), _c('text', {
    staticClass: ["val"]
  }, [_vm._v(_vm._s(_vm.currentTabs))])]), _c('div', {
    staticClass: ["row"]
  }, [_c('text', {
    staticClass: ["label"]
  }, [_vm._v("最新版本：")]), _c('text', {
    staticClass: ["val"]
  }, [_vm._v(_vm._s(_vm.latestVersion || _vm.currentTabs))])]), _vm._m(0)]) : _vm._e(), (_vm.step === 'found') ? _c('div', {
    staticClass: ["info-box"]
  }, [_c('div', {
    staticClass: ["row"]
  }, [_c('text', {
    staticClass: ["label"]
  }, [_vm._v("当前版本：")]), _c('text', {
    staticClass: ["val"]
  }, [_vm._v(_vm._s(_vm.currentTabs))])]), _c('div', {
    staticClass: ["row", "highlight-row"]
  }, [_c('text', {
    staticClass: ["label"]
  }, [_vm._v("最新版本：")]), _c('text', {
    staticClass: ["val"]
  }, [_vm._v(_vm._s(_vm.latestVersion))])]), _c('div', {
    staticClass: ["btn-group"]
  }, [_c('div', {
    staticClass: ["btn", "btn-purple"],
    on: {
      "click": function($event) {
        return _vm.startDownload('64')
      }
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("下载 aarch64")])])])]) : _vm._e(), (_vm.step === 'downloading') ? _c('div', {
    staticClass: ["center-col"]
  }, [_c('text', {
    staticClass: ["status-text"]
  }, [_vm._v("正在下载新版本...")]), _c('div', {
    staticClass: ["progress-track"]
  }, [_c('div', {
    staticClass: ["progress-bar"],
    style: {
      width: _vm.fakeProgress + '%'
    }
  })]), _c('text', {
    staticClass: ["status-sub-text"]
  }, [_vm._v(_vm._s(_vm.fakeProgress) + "%")])]) : _vm._e(), (_vm.step === 'ready') ? _c('div', {
    staticClass: ["center-col"]
  }, [_c('text', {
    staticClass: ["status-text"]
  }, [_vm._v("已确认文件下载完成")]), _c('div', {
    staticClass: ["btn", "btn-green"],
    on: {
      "click": _vm.startInstall
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("立即安装软件")])])]) : _vm._e(), (_vm.step === 'installing') ? _c('div', {
    staticClass: ["center-col"]
  }, [_c('text', {
    staticClass: ["status-text", "blink"]
  }, [_vm._v("正在安装...")])]) : _vm._e()]), (_vm.isError) ? _c('div', {
    staticClass: ["toast"]
  }, [_c('text', {
    staticClass: ["toast-txt"]
  }, [_vm._v("提示: " + _vm._s(_vm.errorMsg))])]) : _vm._e()])
};

var staticRenderFns=[function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["msg-bar"]
  }, [_c('text', {
    staticClass: ["msg-txt"]
  }, [_vm._v("当前已是最新版本")])])
}];
render._withStripped = true;
  
const __file = 'src/pages/tools/update.vue';
const _scopeId = 'data-v-3d43fb81';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };
