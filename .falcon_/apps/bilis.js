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
  data: function() {
    return {
      bridge: null,
      Fetch: null,

      baseUrl: 'https://api.loliyc.com',
      keyword: '',
      videos: [],
      isLoading: false,
      responseTime: 0,
      resultCount: 0,
      tipText: '加载中...',

      showModal: false,
      currentVideo: {},
      videoUrl: ''
    }
  },
  computed: {
    statusColor: function() {
      if (!this.Fetch) return '#ff5252';
      if (this.isLoading) return '#fb8c00';
      return '#00e676';
    },
    videoRows: function() {
      var rows = [];
      for (var i = 0; i < this.videos.length; i += 2) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) {
          row.push(this.videos[i + 1]);
        }
        rows.push(row);
      }
      return rows;
    }
  },
  mounted: function() {
    var self = this;
    setTimeout(function() {
      self.initBridge();
      setTimeout(function() { self.getHot(); }, 300);
    }, 600);
  },
  methods: {
    initBridge: function() {
      try {
        var M = null;
        try { M = __$_require_bridge__; } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M && M.Fetch) {
          this.bridge = M;
          this.Fetch = M.Fetch;
          if (this.Fetch.__update) {
            var F = this.Fetch;
            setInterval(function() { F.__update(); }, 16);
          }
        }
      } catch (e) {
        console.log("Bridge Error: " + e.message);
      }
    },

    formatNum: function(num) {
      if (!num) return '0';
      if (num >= 10000) return (num / 10000).toFixed(1) + '万';
      return num.toString();
    },

    normalizeKbData: function(data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    openKeyboardForSearch: function() {
      var self = this;
      $falcon.navTo('tools/keyboard', { data: self.keyword });

      var handler = function(e) {
        $falcon.off('tools/keyboard', handler);
        var newKeyword = self.normalizeKbData(e.data);
        self.keyword = newKeyword;
        if (newKeyword && newKeyword.trim && newKeyword.trim().length > 0) {
          self.doSearch();
        }
      };
      $falcon.on('tools/keyboard', handler);
    },

    doSearch: function() {
      if (!this.Fetch) return;
      if (!this.keyword || !this.keyword.trim()) return;
      if (this.isLoading) return;

      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.tipText = '搜索 "' + self.keyword + '" ...';

      var startTime = Date.now();

      var p = self.Fetch.fetch(self.baseUrl + '/bili/search', {
        method: 'POST',
        timeout: 15,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword: self.keyword, page: 1 })
      });

      p.then(function(res) {
        self.responseTime = Date.now() - startTime;
        if (res.ok) {
          var text = '';
          if (res.text) { text = res.text(); }
          else { text = res.body || res._body || ''; }
          var data = JSON.parse(text);

          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            self.resultCount = self.videos.length;
            if (self.videos.length === 0) {
              self.tipText = '未找到相关视频';
            }
          } else {
            self.tipText = data.error || '请求失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function(err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    getHot: function() {
      if (!this.Fetch) return;
      if (this.isLoading) return;

      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.keyword = '';
      self.tipText = '加载热门...';

      var startTime = Date.now();

      var p = self.Fetch.fetch(self.baseUrl + '/bili/hot?limit=20', {
        method: 'GET',
        timeout: 15,
        headers: { "User-Agent": "Falcon-Bili/1.0" }
      });

      p.then(function(res) {
        self.responseTime = Date.now() - startTime;
        if (res.ok) {
          var text = '';
          if (res.text) { text = res.text(); }
          else { text = res.body || res._body || ''; }
          var data = JSON.parse(text);

          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            self.resultCount = self.videos.length;
            if (self.videos.length === 0) {
              self.tipText = '暂无热门视频';
            }
          } else {
            self.tipText = data.error || '请求失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function(err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    showDetail: function(video) {
      this.currentVideo = video;
      this.videoUrl = '';
      this.showModal = true;
    },

    getVideoUrl: function() {
      if (!this.Fetch || !this.currentVideo.bvid) return;
      var self = this;

      var p = self.Fetch.fetch(
        self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid,
        { method: 'GET', timeout: 15 }
      );

      p.then(function(res) {
        if (res.ok) {
          var text = '';
          if (res.text) { text = res.text(); }
          else { text = res.body || res._body || ''; }
          var data = JSON.parse(text);

          if (data.code === 1 && data.data && data.data.play_url) {
            self.videoUrl = data.data.play_url;
            $falcon.navTo('tools/video', { path: data.data.play_url });
          } else {
            self.videoUrl = '无可用播放地址';
          }
        }
      }).catch(function(err) {
        self.videoUrl = err.message || String(err);
      });
    }
  }
};

var style_0 = { "_": {
  "bili-app": {
    "width": "966px",
    "height": "280px",
    "backgroundColor": "#000000",
    "flexDirection": "row",
    "paddingTop": "6px",
    "paddingRight": "6px",
    "paddingBottom": "6px",
    "paddingLeft": "6px",
    "position": "relative"
  },
  "sidebar": {
    "width": "48px",
    "backgroundColor": "#121212",
    "borderRadius": "8px",
    "marginRight": "6px",
    "paddingTop": "10px",
    "paddingRight": "4px",
    "paddingBottom": "10px",
    "paddingLeft": "4px",
    "alignItems": "center"
  },
  "nav-btn": {
    "width": "40px",
    "height": "40px",
    "borderRadius": "8px",
    "justifyContent": "center",
    "alignItems": "center",
    "marginBottom": "10px"
  },
  "hot-btn": {
    "backgroundColor": "#fb7299"
  },
  "search-btn": {
    "backgroundColor": "#333333",
    "borderWidth": "1px",
    "borderColor": "#555555"
  },
  "nav-icon": {
    "color": "#ffffff",
    "fontSize": "17px",
    "fontWeight": "bold"
  },
  "status-dot": {
    "width": "12px",
    "height": "12px",
    "borderRadius": "6px",
    "marginTop": "14px"
  },
  "content-area": {
    "flex": 1,
    "backgroundColor": "#0a0a0a",
    "borderRadius": "8px"
  },
  "scroller": {
    "flex": 1,
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px"
  },
  "empty-tip": {
    "justifyContent": "center",
    "alignItems": "center",
    "height": "220px"
  },
  "tip-text": {
    "color": "#555555",
    "fontSize": "16px"
  },
  "video-row": {
    "flexDirection": "row",
    "marginBottom": "8px"
  },
  "video-card": {
    "flex": 1,
    "backgroundColor": "#1a1a1a",
    "borderRadius": "8px",
    "marginRight": "8px",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px",
    "flexDirection": "row"
  },
  "placeholder": {
    "backgroundColor": "rgba(0,0,0,0)"
  },
  "video-cover": {
    "width": "110px",
    "height": "70px",
    "borderRadius": "6px",
    "backgroundColor": "#2a2a2a"
  },
  "video-info": {
    "flex": 1,
    "marginLeft": "10px",
    "justifyContent": "center"
  },
  "video-title": {
    "color": "#eeeeee",
    "fontSize": "15px",
    "lines": 2,
    "textOverflow": "ellipsis",
    "marginBottom": "4px"
  },
  "video-author": {
    "color": "#fb7299",
    "fontSize": "13px",
    "marginBottom": "3px"
  },
  "video-meta-row": {
    "flexDirection": "row"
  },
  "video-stat": {
    "color": "#666666",
    "fontSize": "12px",
    "marginRight": "12px"
  },
  "full-overlay": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "width": "966px",
    "height": "280px",
    "backgroundColor": "rgba(0,0,0,0.95)",
    "zIndex": 999,
    "justifyContent": "center",
    "alignItems": "center"
  },
  "overlay-content": {
    "width": "620px",
    "backgroundColor": "#1a1a1a",
    "borderWidth": "1px",
    "borderColor": "#333333",
    "borderRadius": "12px",
    "paddingTop": "18px",
    "paddingRight": "18px",
    "paddingBottom": "18px",
    "paddingLeft": "18px"
  },
  "overlay-title": {
    "color": "#ffffff",
    "fontSize": "17px",
    "fontWeight": "bold",
    "marginBottom": "14px",
    "lines": 2,
    "textOverflow": "ellipsis"
  },
  "detail-info": {
    "marginBottom": "14px"
  },
  "detail-text": {
    "color": "#999999",
    "fontSize": "14px",
    "marginBottom": "5px"
  },
  "btn-row": {
    "flexDirection": "row"
  },
  "btn": {
    "height": "38px",
    "justifyContent": "center",
    "alignItems": "center",
    "borderRadius": "6px",
    "flex": 1,
    "marginRight": "8px"
  },
  "primary": {
    "backgroundColor": "#fb7299"
  },
  "cancel-btn": {
    "backgroundColor": "#333333"
  },
  "btn-txt": {
    "color": "#ffffff",
    "fontSize": "15px",
    "fontWeight": "bold"
  },
  "url-box": {
    "marginTop": "12px",
    "backgroundColor": "#222222",
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px",
    "borderRadius": "6px"
  },
  "url-text": {
    "color": "#4fc3f7",
    "fontSize": "12px",
    "lines": 3,
    "textOverflow": "ellipsis"
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["bili-app"]
  }, [_c('div', {
    staticClass: ["sidebar"]
  }, [_c('div', {
    staticClass: ["nav-btn", "hot-btn"],
    on: {
      "click": _vm.getHot
    }
  }, [_c('text', {
    staticClass: ["nav-icon"]
  }, [_vm._v("热")])]), _c('div', {
    staticClass: ["nav-btn", "search-btn"],
    on: {
      "click": _vm.openKeyboardForSearch
    }
  }, [_c('text', {
    staticClass: ["nav-icon"]
  }, [_vm._v("搜")])]), _c('div', {
    staticClass: ["status-dot"],
    style: {
      backgroundColor: _vm.statusColor
    }
  })]), _c('div', {
    staticClass: ["content-area"]
  }, [_c('scroller', {
    staticClass: ["scroller"]
  }, [(_vm.videos.length === 0) ? _c('div', {
    staticClass: ["empty-tip"]
  }, [_c('text', {
    staticClass: ["tip-text"]
  }, [_vm._v(_vm._s(_vm.tipText))])]) : _vm._e(), _vm._l((_vm.videoRows), function(row, ri) {
    return _c('div', {
      key: ri,
      staticClass: ["video-row"]
    }, [_vm._l((row), function(video, ci) {
      return _c('div', {
        key: ci,
        staticClass: ["video-card"],
        on: {
          "tap": function($event) {
            return _vm.showDetail(video)
          },
          "click": function($event) {
            return _vm.showDetail(video)
          }
        }
      }, [_c('image', {
        staticClass: ["video-cover"],
        attrs: {
          "src": video.cover,
          "mode": "aspectFill"
        }
      }), _c('div', {
        staticClass: ["video-info"]
      }, [_c('text', {
        staticClass: ["video-title"]
      }, [_vm._v(_vm._s(video.title))]), _c('text', {
        staticClass: ["video-author"]
      }, [_vm._v("UP: " + _vm._s(video.author))]), _c('div', {
        staticClass: ["video-meta-row"]
      }, [_c('text', {
        staticClass: ["video-stat"]
      }, [_vm._v(_vm._s(_vm.formatNum(video.play)) + "播放")]), _c('text', {
        staticClass: ["video-stat"]
      }, [_vm._v(_vm._s(_vm.formatNum(video.danmaku)) + "弹幕")])])])])
    }), (row.length === 1) ? _c('div', {
      staticClass: ["video-card", "placeholder"]
    }) : _vm._e()], 2)
  })], 2)]), (_vm.showModal) ? _c('div', {
    staticClass: ["full-overlay"]
  }, [_c('div', {
    staticClass: ["overlay-content"]
  }, [_c('text', {
    staticClass: ["overlay-title"]
  }, [_vm._v(_vm._s(_vm.currentVideo.title))]), _c('div', {
    staticClass: ["detail-info"]
  }, [_c('text', {
    staticClass: ["detail-text"]
  }, [_vm._v("UP主: " + _vm._s(_vm.currentVideo.author))]), _c('text', {
    staticClass: ["detail-text"]
  }, [_vm._v("BV号: " + _vm._s(_vm.currentVideo.bvid))]), _c('text', {
    staticClass: ["detail-text"]
  }, [_vm._v("播放: " + _vm._s(_vm.formatNum(_vm.currentVideo.play)))]), _c('text', {
    staticClass: ["detail-text"]
  }, [_vm._v("弹幕: " + _vm._s(_vm.formatNum(_vm.currentVideo.danmaku)))])]), _c('div', {
    staticClass: ["btn-row"]
  }, [_c('div', {
    staticClass: ["btn", "primary"],
    on: {
      "click": _vm.getVideoUrl
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("播放")])]), _c('div', {
    staticClass: ["btn", "cancel-btn"],
    on: {
      "click": function($event) {
        _vm.showModal = false;
      }
    }
  }, [_c('text', {
    staticClass: ["btn-txt"]
  }, [_vm._v("关闭")])])]), (_vm.videoUrl) ? _c('div', {
    staticClass: ["url-box"]
  }, [_c('text', {
    staticClass: ["url-text"]
  }, [_vm._v(_vm._s(_vm.videoUrl))])]) : _vm._e()])]) : _vm._e()])
};

var staticRenderFns=[];
render._withStripped = true;
  
const __file = 'src/pages/apps/bilis.vue';
const _scopeId = 'data-v-1e2920d4';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };
