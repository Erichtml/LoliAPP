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
  data() {
    return {
      player: null,
      isPlaying: false,
      currentTime: 0,
      totalDuration: 1, 
      loading: true,
      showControls: true,
      isDarkMode: false,
      isDragging: false,
      isSeeking: false,
      dragTime: 0,
      videoPath: '',
      updateTimer: null,
      hideTimer: null,
      seekResetTimer: null,
      $page: {}
    };
  },

  computed: {
    videoName() {
      if (!this.videoPath) return '视频播放';
      var parts = this.videoPath.split('/');
      return parts[parts.length - 1] || '视频播放';
    },
    currentDisplayTime() {
      return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime;
    }
  },

  mounted() {
    this.videoPath = this.getVideoPath();
    var self = this;
    setTimeout(function() {
      self.initVideoPlayer();
    }, 300);
  },

  beforeDestroy() {
    this.cleanup();
  },

  methods: {
    getVideoPath() {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) {
        return this.$page.loadOptions.path;
      }
      if (this.$route && this.$route.query && this.$route.query.path) {
        return decodeURIComponent(this.$route.query.path);
      }
      return '/userdisk/My/a.mp4';
    },

    initVideoPlayer() {
      var videoModule = null;
      if (typeof bridge !== 'undefined') {
        videoModule = bridge;
      } else {
        try { videoModule = __$_require_bridge__; } catch (e) {}
      }

      if (videoModule && videoModule.Video) {
        this.player = videoModule.Video;
        var success = this.player.play(this.videoPath, 108, 244, 266, 472);
        if (success) {
          this.isPlaying = true;
          this.startUpdateTimer();
          this.scheduleHideControls();
        }
      }
      this.loading = false;
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (self.isDragging || self.isSeeking || !self.player) return;
        try {
          var info = self.player.getInfo();
          if (info) {
            if (typeof info.position === 'number') self.currentTime = info.position;
            if (typeof info.duration === 'number' && info.duration > 0) self.totalDuration = info.duration;
          }
        } catch (e) {}
      }, 500);
    },

    scheduleHideControls() {
      var self = this;
      if (this.hideTimer) clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function() {
        if (!self.isDragging) self.showControls = false;
      }, 4000);
    },

    onScreenTap() {
      this.showControls = !this.showControls;
      if (this.showControls) this.scheduleHideControls();
    },

    goBack() {
      this.cleanup();
      if (this.$page && this.$page.finish) {
        this.$page.finish();
      } else if (this.$router) {
        this.$router.back();
      }
    },

    toggleNightMode() {
      this.isDarkMode = !this.isDarkMode;
    },

    togglePlay() {
      if (!this.player) return;
      if (this.isPlaying) {
        this.player.pause();
      } else {
        this.player.resume();
      }
      this.isPlaying = !this.isPlaying;
      this.scheduleHideControls();
    },
    
    jump(offsetSeconds) {
      if (!this.player) return;
      
      var target = this.currentTime + offsetSeconds * 1000;
      if (target < 0) target = 0;
      if (target > this.totalDuration) target = this.totalDuration;
      
      this.onSeekChange({ value: target });
      this.scheduleHideControls();
    },

    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },

    onSeekChanging(e) {
      var val = this.getEventValue(e);
      if (val < 0) return;

      this.isDragging = true;
      this.isSeeking = true;
      if (this.hideTimer) clearTimeout(this.hideTimer);
      this.dragTime = val;
    },

    onSeekChange(e) {
      var val = this.getEventValue(e);
      if (val < 0) {
        this.isDragging = false;
        this.isSeeking = false;
        return;
      }
      
      this.dragTime = val;
      this.isDragging = false; 
      this.isSeeking = true; 

      if (this.player) {
        this.player.seek(this.dragTime);
        this.player.resume();
        this.isPlaying = true;
        this.currentTime = this.dragTime; 
      }

      this.scheduleHideControls();

      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      var self = this;
      this.seekResetTimer = setTimeout(function() {
        self.isSeeking = false;
      }, 1000);
    },

    formatTime(ms) {
      var s = Math.floor((ms || 0) / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    cleanup() {
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.hideTimer) clearTimeout(this.hideTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.player) { try { this.player.stop(); } catch(e){} }
    }
  }
};

var style_0 = { "_": {
  "page": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "bottom": 0,
    "backgroundColor": "#000000"
  },
  "video-hole": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "bottom": 0,
    "zIndex": 1
  },
  "dark-overlay": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "bottom": 0,
    "backgroundColor": "rgba(0,0,0,0.5)",
    "zIndex": 5
  },
  "loading-mask": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "bottom": 0,
    "justifyContent": "center",
    "alignItems": "center",
    "zIndex": 100
  },
  "loading-content": {
    "width": "120px",
    "height": "90px",
    "backgroundColor": "rgba(0,0,0,0.8)",
    "borderRadius": "10px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "loading-spinner": {
    "width": "24px",
    "height": "24px",
    "borderWidth": "3px",
    "borderStyle": "solid",
    "borderColor": "#ffffff",
    "borderTopColor": "rgba(0,0,0,0)",
    "borderRadius": "12px"
  },
  "loading-text": {
    "color": "#ffffff",
    "fontSize": "14px",
    "marginTop": "10px"
  },
  "tap-area": {
    "position": "absolute",
    "top": "50px",
    "bottom": "80px",
    "left": 0,
    "right": 0,
    "zIndex": 6
  },
  "top-bar": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "height": "50px",
    "backgroundColor": "rgba(0,0,0,0.6)",
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "space-between",
    "paddingLeft": "10px",
    "paddingRight": "10px",
    "zIndex": 10
  },
  "top-left": {
    "flexDirection": "row",
    "alignItems": "center",
    "height": "40px",
    "flexShrink": 0
  },
  "back-arrow": {
    "width": "12px",
    "height": "12px",
    "borderLeftWidth": "2px",
    "borderLeftStyle": "solid",
    "borderLeftColor": "#ffffff",
    "borderBottomWidth": "2px",
    "borderBottomStyle": "solid",
    "borderBottomColor": "#ffffff",
    "transform": "rotate(45deg)",
    "marginRight": "5px"
  },
  "back-text": {
    "color": "#ffffff",
    "fontSize": "16px"
  },
  "video-title": {
    "color": "#ffffff",
    "fontSize": "14px",
    "flex": 1,
    "textAlign": "center",
    "lines": 1,
    "textOverflow": "ellipsis",
    "marginLeft": "10px",
    "marginRight": "10px"
  },
  "top-right": {
    "flexDirection": "row",
    "alignItems": "center",
    "height": "40px",
    "flexShrink": 0
  },
  "night-label": {
    "color": "#ffffff",
    "fontSize": "14px",
    "marginRight": "5px"
  },
  "switch-track": {
    "width": "36px",
    "height": "20px",
    "backgroundColor": "#666666",
    "borderRadius": "10px",
    "paddingLeft": "2px",
    "paddingRight": "2px",
    "justifyContent": "center"
  },
  "switch-track-active": {
    "width": "36px",
    "height": "20px",
    "backgroundColor": "#4cd964",
    "borderRadius": "10px",
    "paddingLeft": "2px",
    "paddingRight": "2px",
    "justifyContent": "center"
  },
  "switch-thumb": {
    "width": "16px",
    "height": "16px",
    "backgroundColor": "#ffffff",
    "borderRadius": "8px",
    "alignSelf": "flex-start"
  },
  "switch-thumb-active": {
    "width": "16px",
    "height": "16px",
    "backgroundColor": "#ffffff",
    "borderRadius": "8px",
    "alignSelf": "flex-end"
  },
  "bottom-bar": {
    "position": "absolute",
    "bottom": 0,
    "left": 0,
    "right": 0,
    "height": "80px",
    "backgroundColor": "rgba(0,0,0,0.6)",
    "flexDirection": "row",
    "alignItems": "center",
    "zIndex": 10,
    "paddingRight": "10px"
  },
  "play-btn": {
    "width": "40px",
    "height": "40px",
    "marginLeft": "10px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "play-icon-img": {
    "width": "32px",
    "height": "32px"
  },
  "time-current": {
    "width": "50px",
    "color": "#dddddd",
    "fontSize": "12px",
    "textAlign": "center"
  },
  "time-total": {
    "width": "60px",
    "color": "#dddddd",
    "fontSize": "12px",
    "textAlign": "center",
    "marginRight": "5px"
  },
  "video-seekbar": {
    "flex": 1,
    "height": "40px"
  },
  "jump-buttons": {
    "flexDirection": "row",
    "alignItems": "center",
    "height": "40px"
  },
  "jump-btn": {
    "height": "30px",
    "justifyContent": "center",
    "alignItems": "center",
    "backgroundColor": "rgba(255,255,255,0.2)",
    "borderRadius": "4px",
    "marginLeft": "5px",
    "paddingLeft": "6px",
    "paddingRight": "6px",
    "backgroundColor:active": "rgba(255,255,255,0.4)"
  },
  "jump-text": {
    "color": "#ffffff",
    "fontSize": "10px"
  }
} };

var __$_require_res_video_zt_png__ = "images/cd3fa7a6df58d5930038174f62265f96.png";

var __$_require_res_video_bf_png__ = "images/2b1805f006a4698450ae6ce870ada4e1.png";

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["page"]
  }, [_c('hole', {
    staticClass: ["video-hole"]
  }), (_vm.isDarkMode) ? _c('div', {
    staticClass: ["dark-overlay"],
    on: {
      "click": _vm.onScreenTap
    }
  }) : _vm._e(), (_vm.loading) ? _c('div', {
    staticClass: ["loading-mask"]
  }, [_vm._m(0)]) : _vm._e(), _c('div', {
    staticClass: ["tap-area"],
    on: {
      "click": _vm.onScreenTap
    }
  }), (_vm.showControls) ? _c('div', {
    staticClass: ["top-bar"]
  }, [_c('div', {
    staticClass: ["top-left"],
    on: {
      "click": _vm.goBack
    }
  }, [_c('div', {
    staticClass: ["back-arrow"]
  }), _c('text', {
    staticClass: ["back-text"]
  }, [_vm._v("返回")])]), _c('text', {
    staticClass: ["video-title"]
  }, [_vm._v(_vm._s(_vm.videoName))]), _c('div', {
    staticClass: ["top-right"],
    on: {
      "click": _vm.toggleNightMode
    }
  }, [_c('text', {
    staticClass: ["night-label"]
  }, [_vm._v("夜间")]), _c('div', {
    class: [_vm.isDarkMode ? 'switch-track-active' : 'switch-track']
  }, [_c('div', {
    class: [_vm.isDarkMode ? 'switch-thumb-active' : 'switch-thumb']
  })])])]) : _vm._e(), (_vm.showControls) ? _c('div', {
    staticClass: ["bottom-bar"]
  }, [_c('div', {
    staticClass: ["play-btn"],
    on: {
      "click": _vm.togglePlay
    }
  }, [_c('image', {
    staticClass: ["play-icon-img"],
    attrs: {
      "src": _vm.isPlaying ? __$_require_res_video_zt_png__ : __$_require_res_video_bf_png__
    }
  })]), _c('text', {
    staticClass: ["time-current"]
  }, [_vm._v(_vm._s(_vm.formatTime(_vm.currentDisplayTime)))]), _c('seekbar', {
    staticClass: ["video-seekbar"],
    attrs: {
      "min": 0,
      "max": _vm.totalDuration,
      "value": _vm.currentDisplayTime,
      "activeColor": "#e54d42",
      "backgroundColor": "rgba(255,255,255,0.3)",
      "trackSize": 4,
      "handleSize": 18,
      "handleColor": "#ffffff"
    },
    on: {
      "changing": _vm.onSeekChanging,
      "change": _vm.onSeekChange
    }
  }), _c('text', {
    staticClass: ["time-total"]
  }, [_vm._v(_vm._s(_vm.formatTime(_vm.totalDuration)))]), _c('div', {
    staticClass: ["jump-buttons"]
  }, [_c('div', {
    staticClass: ["jump-btn"],
    on: {
      "click": function($event) {
        return _vm.jump(-600)
      }
    }
  }, [_c('text', {
    staticClass: ["jump-text"]
  }, [_vm._v("-10m")])]), _c('div', {
    staticClass: ["jump-btn"],
    on: {
      "click": function($event) {
        return _vm.jump(-60)
      }
    }
  }, [_c('text', {
    staticClass: ["jump-text"]
  }, [_vm._v("-1m")])]), _c('div', {
    staticClass: ["jump-btn"],
    on: {
      "click": function($event) {
        return _vm.jump(-10)
      }
    }
  }, [_c('text', {
    staticClass: ["jump-text"]
  }, [_vm._v("-10s")])]), _c('div', {
    staticClass: ["jump-btn"],
    on: {
      "click": function($event) {
        return _vm.jump(10)
      }
    }
  }, [_c('text', {
    staticClass: ["jump-text"]
  }, [_vm._v("+10s")])]), _c('div', {
    staticClass: ["jump-btn"],
    on: {
      "click": function($event) {
        return _vm.jump(60)
      }
    }
  }, [_c('text', {
    staticClass: ["jump-text"]
  }, [_vm._v("+1m")])]), _c('div', {
    staticClass: ["jump-btn"],
    on: {
      "click": function($event) {
        return _vm.jump(600)
      }
    }
  }, [_c('text', {
    staticClass: ["jump-text"]
  }, [_vm._v("+10m")])])])], 1) : _vm._e()], 1)
};

var staticRenderFns=[function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["loading-content"]
  }, [_c('div', {
    staticClass: ["loading-spinner"]
  }), _c('text', {
    staticClass: ["loading-text"]
  }, [_vm._v("加载中...")])])
}];
render._withStripped = true;
  
const __file = 'src/pages/tools/video.vue';
const _scopeId = 'data-v-32d93e1a';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };
