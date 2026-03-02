import __$_require_bridge__ from 'bridge';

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
  data() {
    return {
      bridge: null,
      Fetch: null,
      
      // 状态数据
      url: 'https://httpbin.org/get',
      content: '// Ready to fetch...',
      isFetching: false,
      responseCode: '-',
      responseTime: 0,
      isSelecting: false,
      
      // 预设书签 (方便测试，避免输入)
      bookmarks: [
        'https://httpbin.org/get',
        'https://httpbin.org/ip',
        'https://www.baidu.com',
        'http://connectivitycheck.gstatic.com/generate_204', // 测试网络连通性
        'https://jsonplaceholder.typicode.com/todos/1'
      ]
    }
  },
  computed: {
    statusText() {
      if (!this.Fetch) return 'No Bridge';
      if (this.isFetching) return 'Fetching...';
      return 'Ready';
    },
    statusColor() {
      if (!this.Fetch) return '#ff5252'; // Red
      if (this.isFetching) return '#fb8c00'; // Orange
      return '#00e676'; // Green
    },
    contentColor() {
      if (this.content.startsWith('Error:')) return '#ff5252';
      return '#a0a0a0';
    },
    shortUrl() {
      if (this.url.length > 28) return this.url.substring(0, 25) + '...';
      return this.url;
    }
  },
  mounted() {
    // 延时加载 Bridge，防止 C++ 模块未完全挂载
    setTimeout(() => { this.initBridge(); }, 600);
  },
  methods: {
    initBridge() {
      try {
        let M = null;
        try { M = __$_require_bridge__; } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M && M.Fetch) {
          this.bridge = M;
          this.Fetch = M.Fetch;
          // 启动心跳检测 (如果你的 bridge 需要手动 update)
          if (this.Fetch.__update) {
            setInterval(() => { this.Fetch.__update(); }, 16);
          }
          this.content = "// Bridge Loaded. Fetch Ready.";
        } else {
          this.content = "Error: Bridge or Fetch module not found.";
        }
      } catch (e) {
        this.content = "Error loading bridge: " + e.message;
      }
    },

    showBookmarks() {
      this.isSelecting = true;
    },

    selectLink(link) {
      this.url = link;
      this.isSelecting = false;
      this.doRequest(); // 选中直接请求
    },

    async doRequest() {
      if (!this.Fetch) return;
      if (this.isFetching) return;

      this.isFetching = true;
      this.content = "Loading...";
      this.responseCode = "...";
      
      const startTime = Date.now();

      try {
        // 核心请求逻辑
        // 注意：QuickJS 的 Promise 实现可能因版本而异，这里使用标准 await
        const res = await this.Fetch.fetch(this.url, {
          method: 'GET',
          timeout: 10, // 设置短超时防止卡死界面
          headers: {
            "User-Agent": "Falcon-Browser/1.0"
          }
        });

        const endTime = Date.now();
        this.responseTime = endTime - startTime;
        this.responseCode = res.status;

        if (res.ok) {
          // 尝试获取 JSON，如果失败则获取文本
          // 这里为了安全展示，优先 text()
          let text = "";
          if (res.text) {
             text = res.text(); // 假设 C++ 绑定了同步的 text() 方法
             // 或者如果是 Promise: text = await res.text();
          } else if (res.body) {
             text = res.body; // 兼容旧版绑定
          } else if (res._body) {
             text = res._body;
          }
          
          // 截断过长的内容防止 UI 线程卡死
          if (text.length > 10000) {
            text = text.substring(0, 10000) + "\n...[Content Truncated]";
          }
          this.content = text;
        } else {
          this.content = `Error: HTTP ${res.status}`;
        }

      } catch (err) {
        this.responseCode = "ERR";
        // 将错误对象转为字符串，防止 QuickJS 打印 [Object object]
        let errMsg = err ? (err.message || err.toString()) : "Unknown Error";
        this.content = "Error: " + errMsg;
      } finally {
        this.isFetching = false;
      }
    }
  }
};

var style_0 = { "_": {
  "browser-app": {
    "width": "966px",
    "height": "280px",
    "backgroundColor": "#000000",
    "flexDirection": "row",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px"
  },
  "sidebar": {
    "width": "240px",
    "backgroundColor": "#121212",
    "borderRightWidth": "1px",
    "borderRightColor": "#333333",
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px",
    "justifyContent": "flex-start",
    "borderRadius": "8px",
    "marginRight": "8px"
  },
  "header": {
    "flexDirection": "row",
    "justifyContent": "space-between",
    "alignItems": "center",
    "marginBottom": "12px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333",
    "paddingBottom": "8px"
  },
  "app-title": {
    "color": "#888888",
    "fontSize": "14px",
    "fontWeight": "bold"
  },
  "status-badge": {
    "paddingTop": "2px",
    "paddingRight": "6px",
    "paddingBottom": "2px",
    "paddingLeft": "6px",
    "borderRadius": "4px"
  },
  "status-text": {
    "color": "#000000",
    "fontSize": "10px",
    "fontWeight": "bold"
  },
  "input-box": {
    "backgroundColor": "#222222",
    "borderWidth": "1px",
    "borderColor": "#444444",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px",
    "marginBottom": "10px",
    "borderRadius": "4px"
  },
  "url-text": {
    "color": "#ffffff",
    "fontSize": "12px",
    "lines": 1,
    "textOverflow": "ellipsis"
  },
  "btn-group": {
    "marginBottom": "15px"
  },
  "btn": {
    "height": "36px",
    "justifyContent": "center",
    "alignItems": "center",
    "borderRadius": "4px",
    "marginBottom": "8px"
  },
  "primary": {
    "backgroundColor": "#2196f3",
    "backgroundColor:active": "#1976d2"
  },
  "secondary": {
    "backgroundColor": "#333333",
    "borderWidth": "1px",
    "borderColor": "#555555",
    "backgroundColor:active": "#444444"
  },
  "small": {
    "height": "28px",
    "backgroundColor": "#444444",
    "marginTop": "10px"
  },
  "btn-txt": {
    "color": "#ffffff",
    "fontSize": "14px",
    "fontWeight": "bold"
  },
  "meta-info": {
    "marginTop": "auto"
  },
  "meta-text": {
    "color": "#666666",
    "fontSize": "12px",
    "marginTop": "4px"
  },
  "content-area": {
    "flex": 1,
    "backgroundColor": "#080808",
    "borderRadius": "8px",
    "borderWidth": "1px",
    "borderColor": "#222222",
    "position": "relative"
  },
  "scroller": {
    "flex": 1,
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px"
  },
  "code-content": {
    "fontFamily": "monospace",
    "fontSize": "12px",
    "lineHeight": "18px"
  },
  "overlay": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "bottom": 0,
    "backgroundColor": "rgba(0,0,0,0.9)",
    "paddingTop": "20px",
    "paddingRight": "20px",
    "paddingBottom": "20px",
    "paddingLeft": "20px",
    "justifyContent": "center"
  },
  "overlay-title": {
    "color": "#ffffff",
    "fontSize": "16px",
    "marginBottom": "10px",
    "textAlign": "center"
  },
  "link-item": {
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333",
    "backgroundColor:active": "#222222"
  },
  "link-url": {
    "color": "#4fc3f7",
    "fontSize": "14px"
  }
} };

var style_1 = { "_": {
  "browser-app": {
    "width": "966px",
    "height": "280px",
    "backgroundColor": "#000000",
    "flexDirection": "row",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px",
    "position": "relative"
  },
  "full-overlay": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "width": "966px",
    "height": "280px",
    "backgroundColor": "#1a1a1a",
    "zIndex": 999,
    "justifyContent": "center",
    "alignItems": "center"
  },
  "overlay-content": {
    "width": "600px",
    "backgroundColor": "#222222",
    "borderWidth": "1px",
    "borderColor": "#444444",
    "borderRadius": "12px",
    "paddingTop": "20px",
    "paddingRight": "20px",
    "paddingBottom": "20px",
    "paddingLeft": "20px"
  },
  "bookmark-list": {
    "marginBottom": "15px"
  },
  "link-item": {
    "paddingTop": "12px",
    "paddingRight": "12px",
    "paddingBottom": "12px",
    "paddingLeft": "12px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333",
    "backgroundColor:active": "#333333"
  },
  "link-url": {
    "color": "#4fc3f7",
    "fontSize": "16px",
    "lines": 1,
    "textOverflow": "ellipsis"
  },
  "cancel-btn": {
    "backgroundColor": "#444444",
    "height": "40px",
    "justifyContent": "center",
    "alignItems": "center",
    "borderRadius": "6px"
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["browser-app"]
  }, [_c('div', {
    staticClass: ["sidebar"]
  }, [_c('div', {
    staticClass: ["header"]
  }, [_c('text', {
    staticClass: ["app-title"]
  }, [_vm._v("MINI BROWSER")]), _c('div', {
    staticClass: ["status-badge"],
    style: {
      backgroundColor: _vm.statusColor
    }
  }, [_c('text', {
    staticClass: ["status-text"]
  }, [_vm._v(_vm._s(_vm.statusText))])])]), _c('div', {
    staticClass: ["input-box"]
  }, [_c('text', {
    staticClass: ["url-text"]
  }, [_vm._v(_vm._s(_vm.shortUrl))])]), _c('div', {
    staticClass: ["btn-group"]
  }, [_c('div', {
    staticClass: ["btn", "primary"],
    on: {
      "click": _vm.doRequest
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("GO (GET)")])]), _c('div', {
    staticClass: ["btn", "secondary"],
    on: {
      "click": _vm.showBookmarks
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("BOOKMARKS")])])]), _c('div', {
    staticClass: ["meta-info"]
  }, [_c('text', {
    staticClass: ["meta-text"]
  }, [_vm._v("Status: " + _vm._s(_vm.responseCode))]), _c('text', {
    staticClass: ["meta-text"]
  }, [_vm._v("Time: " + _vm._s(_vm.responseTime) + "ms")])])]), _c('div', {
    staticClass: ["content-area"]
  }, [_c('scroller', {
    staticClass: ["scroller"]
  }, [_c('text', {
    staticClass: ["code-content"],
    style: {
      color: _vm.contentColor
    }
  }, [_vm._v(_vm._s(_vm.content))])])]), (_vm.isSelecting) ? _c('div', {
    staticClass: ["full-overlay"]
  }, [_c('div', {
    staticClass: ["overlay-content"]
  }, [_c('text', {
    staticClass: ["overlay-title"]
  }, [_vm._v("SELECT URL")]), _c('div', {
    staticClass: ["bookmark-list"]
  }, _vm._l((_vm.bookmarks), function(link, i) {
    return _c('div', {
      key: i,
      staticClass: ["link-item"],
      on: {
        "click": function($event) {
          return _vm.selectLink(link)
        }
      }
    }, [_c('text', {
      staticClass: ["link-url"]
    }, [_vm._v("> " + _vm._s(link))])])
  }), 0), _c('div', {
    staticClass: ["btn", "cancel-btn"],
    on: {
      "click": function($event) {
        _vm.isSelecting = false;
      }
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("CLOSE")])])])]) : _vm._e()])
};

var staticRenderFns=[];
render._withStripped = true;
  
const __file = 'src/pages/tools/browser.vue';
const _scopeId = 'data-v-61d70120';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_'] ,style_1['_']);
_exports.__file = __file;

export { _exports as default };
