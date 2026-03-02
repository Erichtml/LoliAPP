//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

var script = {
  name: 'desktop',
  data() {
    return {
      time: '12:00',
      date: '10月24日 星期四',
      timer: null
    }
  },
  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },
  beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
  },
  methods: {
    onShow() {
      this.updateTime();
    },
    updateTime() {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      this.time = `${hours}:${minutes}`;

      const month = now.getMonth() + 1;
      const day = now.getDate();
      const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      const weekDay = weekDays[now.getDay()];
      this.date = `${month}月${day}日 ${weekDay}`;
    },
    openApp(type) {
      switch(type) {
        case 'files':
          $falcon.navTo('tools/files', { from: 'desktop' });
          break;
        case 'bilibili':
          $falcon.navTo('apps/bilis', { from: 'desktop' }); 
          break;
        case 'browser':
          $falcon.navTo('tools/browser', { from: 'desktop' });
          break;
        case 'settings':
          $falcon.navTo('tools/settings', { from: 'desktop' });
          break;
        case 'update':
          $falcon.navTo('tools/update', { from: 'desktop' }); 
          break;
      }
    }
  }
};

var style_0 = { "_": {
  "wrapper": {
    "backgroundColor": "#0b1120",
    "backgroundImage": "linear-gradient(to bottom right, #0f172a, #000000)",
    "width": "966px",
    "height": "280px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "launcher-container": {
    "flexDirection": "row",
    "width": "966px",
    "height": "280px",
    "paddingTop": "24px",
    "paddingRight": "24px",
    "paddingBottom": "24px",
    "paddingLeft": "24px"
  },
  "left-section": {
    "width": "240px",
    "justifyContent": "space-between",
    "marginRight": "24px"
  },
  "clock-widget": {
    "paddingLeft": "5px"
  },
  "time-text": {
    "color": "#f1f5f9",
    "fontSize": "64px",
    "fontWeight": "200",
    "lineHeight": "64px",
    "marginBottom": "5px"
  },
  "date-text": {
    "color": "#94a3b8",
    "fontSize": "18px",
    "letterSpacing": "1px"
  },
  "file-tile": {
    "height": "70px",
    "width": "240px",
    "backgroundColor": "#1e293b",
    "borderRadius": "12px",
    "flexDirection": "row",
    "alignItems": "center",
    "paddingLeft": "20px",
    "borderWidth": "1px",
    "borderStyle": "solid",
    "borderColor": "#334155",
    "opacity:active": 0.7,
    "transform:active": "scale(0.98)"
  },
  "file-icon-box": {
    "width": "32px",
    "height": "32px",
    "borderRadius": "8px",
    "backgroundColor": "#334155",
    "justifyContent": "center",
    "alignItems": "center",
    "marginRight": "15px"
  },
  "icon-img-small": {
    "width": "20px",
    "height": "20px",
    "opacity": 0.9
  },
  "tile-label-row": {
    "color": "#e2e8f0",
    "fontSize": "16px",
    "fontWeight": "bold"
  },
  "apps-section": {
    "flex": 1,
    "flexDirection": "row",
    "justifyContent": "space-between"
  },
  "app-tile": {
    "flex": 1,
    "marginLeft": "16px",
    "flexDirection": "column",
    "justifyContent": "center",
    "alignItems": "center",
    "borderRadius": "12px",
    "boxShadow": "0 4px 6px #000000",
    "opacity:active:active": 0.7,
    "transform:active:active": "scale(0.98)"
  },
  "tile-bilibili": {
    "marginLeft": 0,
    "backgroundColor": "#391c29",
    "borderWidth": "1px",
    "borderStyle": "solid",
    "borderColor": "#5a2d3e"
  },
  "tile-browser": {
    "backgroundColor": "#111f38",
    "borderWidth": "1px",
    "borderStyle": "solid",
    "borderColor": "#1e3a8a"
  },
  "tile-settings": {
    "backgroundColor": "#1c1c1e",
    "borderWidth": "1px",
    "borderStyle": "solid",
    "borderColor": "#3f3f46"
  },
  "tile-update": {
    "backgroundColor": "#0f292d",
    "borderWidth": "1px",
    "borderStyle": "solid",
    "borderColor": "#134e4a"
  },
  "tile-content": {
    "flexDirection": "column",
    "justifyContent": "center",
    "alignItems": "center",
    "width": "100%",
    "height": "100%"
  },
  "icon-img": {
    "width": "48px",
    "height": "48px",
    "marginBottom": "15px"
  },
  "tile-label": {
    "color": "#f8fafc",
    "fontSize": "14px",
    "fontWeight": "bold",
    "opacity": 0.9
  }
} };

var __$_require_src_res_desktop_files_png__ = "images/bbf2674e96f18fef2ee256cd560e2e80.png";

var __$_require_src_res_desktop_bili_png__ = "images/12920367bd883b89bb888b4d6aa0d1ee.png";

var __$_require_src_res_desktop_browser_png__ = "images/187b7696b9cc7b1b020af8ad698171bc.png";

var __$_require_src_res_desktop_settings_png__ = "images/59e119cabaa67409f35f48f5c8cdb87f.png";

var __$_require_src_res_desktop_update_png__ = "images/b69988f6395fdf02eef485c411ca3d87.png";

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["wrapper"]
  }, [_c('div', {
    staticClass: ["launcher-container"]
  }, [_c('div', {
    staticClass: ["left-section"]
  }, [_c('div', {
    staticClass: ["clock-widget"]
  }, [_c('text', {
    staticClass: ["time-text"]
  }, [_vm._v(_vm._s(_vm.time))]), _c('text', {
    staticClass: ["date-text"]
  }, [_vm._v(_vm._s(_vm.date))])]), _c('div', {
    staticClass: ["file-tile"],
    on: {
      "click": function($event) {
        return _vm.openApp('files')
      }
    }
  }, [_c('div', {
    staticClass: ["file-icon-box"]
  }, [_c('image', {
    staticClass: ["icon-img-small"],
    attrs: {
      "src": __$_require_src_res_desktop_files_png__
    }
  })]), _c('text', {
    staticClass: ["tile-label-row"]
  }, [_vm._v("文件管理")])])]), _c('div', {
    staticClass: ["apps-section"]
  }, [_c('div', {
    staticClass: ["app-tile", "tile-bilibili"],
    on: {
      "click": function($event) {
        return _vm.openApp('bilibili')
      }
    }
  }, [_c('div', {
    staticClass: ["tile-content"]
  }, [_c('image', {
    staticClass: ["icon-img"],
    attrs: {
      "src": __$_require_src_res_desktop_bili_png__
    }
  }), _c('text', {
    staticClass: ["tile-label"]
  }, [_vm._v("笔上哔哩")])])]), _c('div', {
    staticClass: ["app-tile", "tile-browser"],
    on: {
      "click": function($event) {
        return _vm.openApp('browser')
      }
    }
  }, [_c('div', {
    staticClass: ["tile-content"]
  }, [_c('image', {
    staticClass: ["icon-img"],
    attrs: {
      "src": __$_require_src_res_desktop_browser_png__
    }
  }), _c('text', {
    staticClass: ["tile-label"]
  }, [_vm._v("浏览器")])])]), _c('div', {
    staticClass: ["app-tile", "tile-settings"]
  }, [_c('div', {
    staticClass: ["tile-content"]
  }, [_c('image', {
    staticClass: ["icon-img"],
    attrs: {
      "src": __$_require_src_res_desktop_settings_png__
    }
  }), _c('text', {
    staticClass: ["tile-label"]
  }, [_vm._v("系统设置")])])]), _c('div', {
    staticClass: ["app-tile", "tile-update"],
    on: {
      "click": function($event) {
        return _vm.openApp('update')
      }
    }
  }, [_c('div', {
    staticClass: ["tile-content"]
  }, [_c('image', {
    staticClass: ["icon-img"],
    attrs: {
      "src": __$_require_src_res_desktop_update_png__
    }
  }), _c('text', {
    staticClass: ["tile-label"]
  }, [_vm._v("检查更新")])])])])])])
};

var staticRenderFns=[];
render._withStripped = true;
  
const __file = 'src/pages/index/desktop.vue';
const _scopeId = 'data-v-2276708b';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };
