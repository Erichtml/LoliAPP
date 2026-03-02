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

var script = {
  data() {
    return {
      bridgeReady: false,
      shell: null,
      adbState: false,
      logs: [],
      // 屏幕信息
      screenInfo: '检测中...',
      // 音频驱动
      audioDriver: {
        ready: false,
        name: '检测中...'
      },
      // 视频驱动
      videoDriver: {
        ready: false,
        name: '检测中...'
      }
    }
  },
  mounted() {
    setTimeout(() => { this.init(); }, 500);
  },
  methods: {
    init() {
      try {
        let M = null;
        try { M = __$_require_bridge__; } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          if (this.shell && this.shell.exec) {
            this.bridgeReady = true;
            this.log("系统就绪", "#00e676");
            this.checkAll();
          }
        } else {
          this.log("Bridge加载失败", "#ff5252");
          this.setOfflineDefaults();
        }
      } catch(e) {
        this.log("Err: " + e.message, "#ff5252");
        this.setOfflineDefaults();
      }
    },

    setOfflineDefaults() {
      this.screenInfo = '936 × 280';
      this.audioDriver = { ready: false, name: '未连接' };
      this.videoDriver = { ready: false, name: '未连接' };
    },

    run(cmd) {
      if (!this.bridgeReady) return null;
      try {
        let res = this.shell.exec(cmd);
        return (typeof res === 'object' ? res.output : res) || "";
      } catch(e) { return null; }
    },

    checkAll() {
      this.checkAdb();
      this.checkScreen();
      this.checkAudioDriver();
      this.checkVideoDriver();
    },

    // 检测屏幕尺寸
    checkScreen() {
      try {
        // 方法1: 通过 wm size 获取
        let out = this.run("wm size 2>/dev/null | grep -oE '[0-9]+x[0-9]+'");
        if (out && out.trim()) {
          this.screenInfo = out.trim().replace('x', ' × ');
          return;
        }
        
        // 方法2: 通过 dumpsys display 获取
        out = this.run("dumpsys display 2>/dev/null | grep -oE 'mDisplayWidth=[0-9]+' | head -1");
        let width = out ? out.replace('mDisplayWidth=', '') : '';
        out = this.run("dumpsys display 2>/dev/null | grep -oE 'mDisplayHeight=[0-9]+' | head -1");
        let height = out ? out.replace('mDisplayHeight=', '') : '';
        
        if (width && height) {
          this.screenInfo = `${width} × ${height}`;
          return;
        }

        // 方法3: 通过 /sys/class/graphics/fb0 获取
        out = this.run("cat /sys/class/graphics/fb0/virtual_size 2>/dev/null");
        if (out && out.includes(',')) {
          let parts = out.trim().split(',');
          this.screenInfo = `${parts[0]} × ${parts[1]}`;
          return;
        }

        // 默认值
        this.screenInfo = '936 × 280';
      } catch(e) {
        this.screenInfo = '936 × 280';
      }
    },

    // 检测音频驱动
    checkAudioDriver() {
      try {
        // 检查 ALSA 驱动
        let out = this.run("cat /proc/asound/cards 2>/dev/null | head -2");
        if (out && out.trim() && !out.includes('no soundcards')) {
          // 提取声卡名称
          let match = out.match(/\[([^\]]+)\]/);
          let name = match ? match[1].trim() : 'ALSA';
          this.audioDriver = { ready: true, name: name };
          return;
        }

        // 检查音频服务
        out = this.run("pgrep -x audioserver");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: 'AudioServer' };
          return;
        }

        // 检查 PulseAudio
        out = this.run("pgrep pulseaudio");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: 'PulseAudio' };
          return;
        }

        // 检查内核模块
        out = this.run("lsmod 2>/dev/null | grep -iE 'snd|audio|codec' | head -1 | awk '{print $1}'");
        if (out && out.trim()) {
          this.audioDriver = { ready: true, name: out.trim() };
          return;
        }

        this.audioDriver = { ready: false, name: '未加载' };
      } catch(e) {
        this.audioDriver = { ready: false, name: '检测失败' };
      }
    },

    // 检测视频驱动
    checkVideoDriver() {
      try {
        // 检查 DRM 驱动
        let out = this.run("cat /sys/class/drm/card0/device/driver/module/drivers 2>/dev/null | head -1");
        if (out && out.trim()) {
          let name = out.trim().split(':').pop() || 'DRM';
          this.videoDriver = { ready: true, name: name };
          return;
        }

        // 检查 framebuffer
        out = this.run("cat /proc/fb 2>/dev/null | head -1");
        if (out && out.trim()) {
          let name = out.split(' ').pop() || 'Framebuffer';
          this.videoDriver = { ready: true, name: name };
          return;
        }

        // 检查 SurfaceFlinger
        out = this.run("pgrep surfaceflinger");
        if (out && out.trim()) {
          this.videoDriver = { ready: true, name: 'SurfaceFlinger' };
          return;
        }

        // 检查显示相关内核模块
        out = this.run("lsmod 2>/dev/null | grep -iE 'drm|gpu|display|fb|hdmi' | head -1 | awk '{print $1}'");
        if (out && out.trim()) {
          this.videoDriver = { ready: true, name: out.trim() };
          return;
        }

        // 检查 /dev/graphics
        out = this.run("ls /dev/graphics/fb0 2>/dev/null");
        if (out && out.includes('fb0')) {
          this.videoDriver = { ready: true, name: 'FB0' };
          return;
        }

        this.videoDriver = { ready: false, name: '未加载' };
      } catch(e) {
        this.videoDriver = { ready: false, name: '检测失败' };
      }
    },

    // 重载音频驱动
    reloadAudio() {
      this.log("重载音频驱动...", "#fa0");
      
      // 尝试多种方式重载
      this.run("pkill audioserver 2>/dev/null");
      
      // 常见音频模块
      let modules = ['snd_soc_core', 'snd_pcm', 'snd_hda_intel', 'snd_usb_audio'];
      for (let mod of modules) {
        this.run(`modprobe ${mod} 2>/dev/null`);
      }
      
      // 重启音频服务
      this.run("start audioserver 2>/dev/null");
      
      setTimeout(() => {
        this.checkAudioDriver();
        this.log("音频驱动: " + this.audioDriver.name, this.audioDriver.ready ? "#00e676" : "#ff5252");
      }, 1500);
    },

    // 重载视频驱动
    reloadVideo() {
      this.log("重载视频驱动...", "#fa0");
      
      // 重启 SurfaceFlinger
      this.run("pkill surfaceflinger 2>/dev/null");
      this.run("start surfaceflinger 2>/dev/null");
      
      setTimeout(() => {
        this.checkVideoDriver();
        this.log("视频驱动: " + this.videoDriver.name, this.videoDriver.ready ? "#00e676" : "#ff5252");
      }, 1500);
    },

    checkAdb() {
      let out = this.run("pgrep adbd");
      this.adbState = (out && out.trim().length > 0);
    },

    toggleAdb() {
      if (this.adbState) {
        this.log("停止 ADB...", "#fa0");
        this.run("pkill -9 adbd");
        this.adbState = false;
        setTimeout(() => this.checkAdb(), 1000);
      } else {
        this.log("启动 ADB...", "#fa0");
        this.run("adbd &");
        this.adbState = true;
        setTimeout(() => this.checkAdb(), 1000);
      }
    },

    fixNetwork() {
      this.log("加载网卡驱动...", "#fff");
      this.run("insmod /system/lib/modules/bes2600.ko");
      this.log("指令已发送", "#00e676");
    },

    refreshAll() {
      this.logs = [];
      this.log("刷新中...", "#888");
      this.checkAll();
      setTimeout(() => {
        this.log("状态已更新", "#00e676");
      }, 500);
    },

    log(msg, color) {
      this.logs.push({ msg, color: color || '#ccc' });
      if (this.logs.length > 5) this.logs.shift();
    }
  }
};

var style_0 = { "_": {
  "app": {
    "backgroundColor": "#000000",
    "width": "936px",
    "height": "280px",
    "flexDirection": "row",
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px",
    "overflow": "hidden"
  },
  "log-area": {
    "width": "540px",
    "backgroundColor": "#111111",
    "borderRadius": "10px",
    "paddingTop": "10px",
    "paddingRight": "10px",
    "paddingBottom": "10px",
    "paddingLeft": "10px",
    "marginRight": "10px",
    "borderWidth": "1px",
    "borderColor": "#222222",
    "flexShrink": 0,
    "flexGrow": 0
  },
  "log-title": {
    "fontSize": "11px",
    "color": "#555555",
    "marginBottom": "4px",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333",
    "paddingBottom": "2px"
  },
  "log-box": {
    "flex": 1,
    "justifyContent": "flex-end"
  },
  "log-text": {
    "fontSize": "13px",
    "fontFamily": "monospace",
    "lines": 1,
    "textOverflow": "ellipsis",
    "marginBottom": "2px"
  },
  "info-bar": {
    "flexDirection": "row",
    "justifyContent": "space-between",
    "borderTopWidth": "1px",
    "borderTopColor": "#333333",
    "paddingTop": "8px",
    "marginTop": "6px"
  },
  "info-item": {
    "alignItems": "center"
  },
  "info-label": {
    "fontSize": "10px",
    "color": "#555555",
    "marginBottom": "2px"
  },
  "info-value": {
    "fontSize": "12px",
    "color": "#aaaaaa",
    "fontFamily": "monospace"
  },
  "driver-status": {
    "flexDirection": "row",
    "alignItems": "center"
  },
  "mini-dot": {
    "width": "6px",
    "height": "6px",
    "borderRadius": "3px",
    "marginRight": "4px"
  },
  "ctrl-area": {
    "width": "360px",
    "justifyContent": "space-between",
    "flexShrink": 0,
    "flexGrow": 0
  },
  "status-row": {
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "flex-end",
    "marginBottom": "6px",
    "height": "18px"
  },
  "dot": {
    "width": "10px",
    "height": "10px",
    "borderRadius": "5px",
    "marginRight": "8px"
  },
  "status-txt": {
    "fontSize": "13px",
    "color": "#bbbbbb"
  },
  "btn": {
    "backgroundColor": "#1e1e1e",
    "borderRadius": "8px",
    "paddingTop": "6px",
    "paddingRight": "12px",
    "paddingBottom": "6px",
    "paddingLeft": "12px",
    "marginBottom": "5px",
    "borderWidth": "1px",
    "borderColor": "#333333",
    "justifyContent": "center",
    "backgroundColor:active": "#333333"
  },
  "btn-title": {
    "fontSize": "15px",
    "color": "#ffffff",
    "fontWeight": "bold"
  },
  "btn-sub": {
    "fontSize": "11px",
    "color": "#666666",
    "marginTop": "1px"
  },
  "btn-row": {
    "flexDirection": "row",
    "justifyContent": "space-between",
    "marginBottom": "5px"
  },
  "half": {
    "width": "172px",
    "marginBottom": 0,
    "alignItems": "center",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px"
  },
  "small": {
    "backgroundColor": "#000000",
    "borderColor": "#222222",
    "alignItems": "center"
  },
  "small-txt": {
    "fontSize": "11px",
    "color": "#888888",
    "fontWeight": "normal"
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["app"]
  }, [_c('div', {
    staticClass: ["log-area"]
  }, [_c('text', {
    staticClass: ["log-title"]
  }, [_vm._v("SYSTEM LOGS")]), _c('div', {
    staticClass: ["log-box"]
  }, _vm._l((_vm.logs), function(item, i) {
    return _c('text', {
      key: i,
      staticClass: ["log-text"],
      style: {
        color: item.color
      }
    }, [_vm._v("> " + _vm._s(item.msg))])
  }), 0), _c('div', {
    staticClass: ["info-bar"]
  }, [_c('div', {
    staticClass: ["info-item"]
  }, [_c('text', {
    staticClass: ["info-label"]
  }, [_vm._v("屏幕")]), _c('text', {
    staticClass: ["info-value"]
  }, [_vm._v(_vm._s(_vm.screenInfo))])]), _c('div', {
    staticClass: ["info-item"]
  }, [_c('text', {
    staticClass: ["info-label"]
  }, [_vm._v("音频")]), _c('div', {
    staticClass: ["driver-status"]
  }, [_c('div', {
    staticClass: ["mini-dot"],
    style: {
      backgroundColor: _vm.audioDriver.ready ? '#00e676' : '#ff5252'
    }
  }), _c('text', {
    staticClass: ["info-value"]
  }, [_vm._v(_vm._s(_vm.audioDriver.name))])])]), _c('div', {
    staticClass: ["info-item"]
  }, [_c('text', {
    staticClass: ["info-label"]
  }, [_vm._v("视频")]), _c('div', {
    staticClass: ["driver-status"]
  }, [_c('div', {
    staticClass: ["mini-dot"],
    style: {
      backgroundColor: _vm.videoDriver.ready ? '#00e676' : '#ff5252'
    }
  }), _c('text', {
    staticClass: ["info-value"]
  }, [_vm._v(_vm._s(_vm.videoDriver.name))])])])])]), _c('div', {
    staticClass: ["ctrl-area"]
  }, [_c('div', {
    staticClass: ["status-row"]
  }, [_c('div', {
    staticClass: ["dot"],
    style: {
      backgroundColor: _vm.bridgeReady ? '#00e676' : '#ff5252'
    }
  }), _c('text', {
    staticClass: ["status-txt"]
  }, [_vm._v(_vm._s(_vm.bridgeReady ? 'Engine Ready' : 'Disconnected'))])]), _c('div', {
    staticClass: ["btn"],
    on: {
      "click": _vm.toggleAdb
    }
  }, [_c('text', {
    staticClass: ["btn-title"]
  }, [_vm._v("ADB: " + _vm._s(_vm.adbState ? 'ON' : 'OFF'))]), _c('text', {
    staticClass: ["btn-sub"]
  }, [_vm._v(_vm._s(_vm.adbState ? '点击关闭' : '点击开启'))])]), _c('div', {
    staticClass: ["btn"],
    on: {
      "click": _vm.fixNetwork
    }
  }, [_c('text', {
    staticClass: ["btn-title"]
  }, [_vm._v("修复网卡")]), _c('text', {
    staticClass: ["btn-sub"]
  }, [_vm._v("insmod bes2600")])]), _c('div', {
    staticClass: ["btn-row"]
  }, [_c('div', {
    staticClass: ["btn", "half"],
    on: {
      "click": _vm.reloadAudio
    }
  }, [_c('text', {
    staticClass: ["btn-title", "small-txt"]
  }, [_vm._v("重载音频")])]), _c('div', {
    staticClass: ["btn", "half"],
    on: {
      "click": _vm.reloadVideo
    }
  }, [_c('text', {
    staticClass: ["btn-title", "small-txt"]
  }, [_vm._v("重载视频")])])]), _c('div', {
    staticClass: ["btn", "small"],
    on: {
      "click": _vm.refreshAll
    }
  }, [_c('text', {
    staticClass: ["btn-title", "small-txt"]
  }, [_vm._v("刷新状态 / 清空日志")])])])])
};

var staticRenderFns=[];
render._withStripped = true;
  
const __file = 'src/pages/tools/settings.vue';
const _scopeId = 'data-v-d9e6cc4a';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };
