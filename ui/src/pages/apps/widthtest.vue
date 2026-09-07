<template>
  <div class="wrapper">
    <div class="header">
      <div class="hdr-btn" @click="goBack"><text class="hdr-btn-txt">← 返回</text></div>
      <text class="hdr-title">宽度计算实验场</text>
      <div class="hdr-btn" @click="measureAll"><text class="hdr-btn-txt">重新测量</text></div>
    </div>

    <div class="body">
      <!-- 左列：各来源原始值 -->
      <scroller class="col">
        <text class="sec-title">① weex 环境（设计坐标）</text>
        <text class="kv">deviceWidth: {{ fmt(env.deviceWidth) }}</text>
        <text class="kv">deviceHeight: {{ fmt(env.deviceHeight) }}</text>
        <text class="kv">env.scale: {{ fmt(env.scale) }}</text>
        <text class="kv">dpr(env): {{ fmt(env.dpr) }}</text>
        <text class="kv">宽度方向基准: {{ env.deviceWidth >= env.deviceHeight ? 'deviceWidth(横屏)' : 'deviceHeight(竖屏?)' }}</text>

        <text class="sec-title mt12">② 实测渲染宽度（dom.getComponentRect）</text>
        <text class="kv">根容器实测: {{ fmt(rootRect.width) }} x {{ fmt(rootRect.height) }}</text>
        <text class="kv">测试盒({{ testW }}px)实测: {{ fmt(testBoxW) }}</text>
        <text class="kv">与声明值偏差: {{ fmt(testDeviation) }}px</text>
        <text class="kv">测量行(20个'0')实测: {{ fmt(measureLineW) }}</text>
        <text class="kv">单字符: {{ fmt(charW) }}px</text>

        <text class="sec-title mt12">③ 物理像素（Shell.getScreenSize）</text>
        <text class="kv">物理宽x高: {{ fmt(phys.w) }} x {{ fmt(phys.h) }}</text>
        <text class="kv">rotation: {{ fmt(phys.rotation) }}</text>
        <text class="kv" v-if="!shellAvail">Shell 不可用（仅显示设计坐标）</text>
      </scroller>

      <!-- 右列：换算实验 -->
      <scroller class="col">
        <text class="sec-title">④ 缩放比推算</text>
        <text class="kv hl">物理/设计(env宽): {{ fmt(ratioEnv) }}</text>
        <text class="kv hl">物理/实测(根容器): {{ fmt(ratioMeasured) }}</text>
        <text class="kv">测试盒偏差比: {{ fmt(testBoxRatio) }}</text>

        <text class="sec-title mt12">⑤ 换算实验：目标 114514</text>
        <text class="kv">A. 直接当设计px: 114514 px（不缩放）</text>
        <text class="kv">B. 物理px→设计px: {{ fmt(convPhysToDesign) }} px（÷实测比）</text>
        <text class="kv">C. 设计px→物理px: {{ fmt(convDesignToPhys) }} px（×实测比）</text>
        <text class="kv">D. env比换算: {{ fmt(convEnvBased) }} px</text>

        <text class="sec-title mt12">⑥ 视觉对照（100px 阶梯）</text>
        <div class="bar" :style="{ width: '100px' }"><text class="bar-txt">100px</text></div>
        <div class="bar" :style="{ width: (100 * ratioMeasured) + 'px' }"><text class="bar-txt">100×比</text></div>
        <div class="bar-phys" v-if="shellAvail" :style="{ width: physBarW }"><text class="bar-txt dark">物理100px→设计</text></div>

        <div class="row mt12">
          <div class="act-btn" @click="setTestW(50)"><text class="act-txt">50</text></div>
          <div class="act-btn" @click="setTestW(100)"><text class="act-txt">100</text></div>
          <div class="act-btn" @click="setTestW(200)"><text class="act-txt">200</text></div>
          <div class="act-btn" @click="setTestW(300)"><text class="act-txt">300</text></div>
        </div>
      </scroller>
    </div>

    <!-- 隐藏测量元素（absolute + 不透明度0，不占布局） -->
    <div ref="rootProbe" class="probe-root">
      <div ref="testBox" class="probe-box" :style="{ width: testW + 'px' }"></div>
      <text ref="measureLine" class="probe-line">00000000000000000000</text>
    </div>
  </div>
</template>

<script>
const MONO_CHARS = 20;

export default {
  name: 'widthtest',
  data() {
    return {
      env: { deviceWidth: 0, deviceHeight: 0, scale: 0, dpr: 0 },
      rootRect: { width: 0, height: 0 },
      testW: 100,
      testBoxW: 0,
      measureLineW: 0,
      phys: { w: 0, h: 0, rotation: -1 },
      shellAvail: false,
      shell: null
    };
  },
  computed: {
    testDeviation() {
      if (!this.testBoxW) return 0;
      return Math.round((this.testBoxW - this.testW) * 10) / 10;
    },
    charW() {
      // getComponentRect 返回的就是设计坐标 px，直接除字符数即可
      if (!this.measureLineW) return 0;
      return Math.round(this.measureLineW / MONO_CHARS * 100) / 100;
    },
    testBoxRatio() {
      if (!this.testBoxW || !this.testW) return 0;
      return Math.round(this.testBoxW / this.testW * 1000) / 1000;
    },
    ratioEnv() {
      if (!this.env.deviceWidth || !this.phys.w) return 0;
      return Math.round(this.phys.w / this.env.deviceWidth * 1000) / 1000;
    },
    ratioMeasured() {
      if (!this.rootRect.width || !this.phys.w) return 0;
      return Math.round(this.phys.w / this.rootRect.width * 1000) / 1000;
    },
    convPhysToDesign() {
      if (!this.ratioMeasured) return '-';
      return Math.round(114514 / this.ratioMeasured);
    },
    convDesignToPhys() {
      if (!this.ratioMeasured) return '-';
      return Math.round(114514 * this.ratioMeasured);
    },
    convEnvBased() {
      if (!this.ratioEnv) return '-';
      return Math.round(114514 / this.ratioEnv);
    },
    physBarW() {
      if (!this.ratioMeasured) return '0px';
      var w = Math.round(100 / this.ratioMeasured);
      return (w > 400 ? 400 : w) + 'px';
    }
  },
  mounted() {
    this.initShell();
    this.initEnv();
    var self = this;
    setTimeout(function () { self.measureAll(); }, 300);
  },
  methods: {
    initShell() {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M && M.Shell && typeof M.Shell.getScreenSize === 'function') {
          this.shell = M.Shell;
          this.shellAvail = true;
        }
      } catch (e) { this.shellAvail = false; }
    },
    initEnv() {
      try {
        if (typeof weex !== 'undefined' && weex.config && weex.config.env) {
          var e = weex.config.env;
          this.env = {
            deviceWidth: Number(e.deviceWidth) || 0,
            deviceHeight: Number(e.deviceHeight) || 0,
            scale: Number(e.scale) || 0,
            dpr: Number(e.devicePixelRatio || e.dpr) || 0
          };
        }
      } catch (e) {}
    },
    measureAll() {
      this.readPhys();
      this.measureRects();
    },
    readPhys() {
      if (!this.shellAvail) return;
      try {
        var size = this.shell.getScreenSize();
        if (size && size.width && size.height) {
          var w = Number(size.width) || 0;
          var h = Number(size.height) || 0;
          var r = Number(size.rotation) || 0;
          if ((r === 90 || r === 270) && w < h) { var t = w; w = h; h = t; }
          this.phys = { w: w, h: h, rotation: r };
        }
      } catch (e) {}
    },
    measureRects() {
      var self = this;
      try {
        var dom = (typeof weex !== 'undefined') ? weex.requireModule('dom') : null;
        if (!dom || !dom.getComponentRect) return;
        var got = 0;
        var done = function () { got++; };
        if (this.$refs.rootProbe) {
          dom.getComponentRect(this.$refs.rootProbe, function (res) {
            if (res && res.result && res.size) self.rootRect = { width: res.size.width, height: res.size.height };
            done();
          });
        }
        if (this.$refs.testBox) {
          dom.getComponentRect(this.$refs.testBox, function (res) {
            if (res && res.result && res.size) self.testBoxW = Math.round(res.size.width * 10) / 10;
            done();
          });
        }
        if (this.$refs.measureLine) {
          dom.getComponentRect(this.$refs.measureLine, function (res) {
            if (res && res.result && res.size) self.measureLineW = Math.round(res.size.width * 10) / 10;
            done();
          });
        }
      } catch (e) {}
    },
    setTestW(w) { this.testW = w; var self = this; setTimeout(function () { self.measureRects(); }, 120); },
    fmt(v) {
      if (v === '-' ) return '-';
      if (v === 0 || v === undefined || v === null) return String(v === 0 ? 0 : '-');
      return String(v);
    },
    goBack() {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        $falcon.navTo('desktop', { from: 'apps_widthtest' });
      }
    }
  }
};
</script>

<style lang="less" scoped>
.wrapper { background-color: #0d0f13; width: 100%; height: 100%; }
.header { height: 44px; flex-direction: row; align-items: center; padding-left: 12px; padding-right: 12px; border-bottom-width: 1px; border-bottom-color: #23262c; }
.hdr-title { flex: 1; color: #f3f4f6; font-size: 17px; font-weight: 600; text-align: center; }
.hdr-btn { padding: 6px 12px; }
.hdr-btn-txt { color: #6ea8ff; font-size: 14px; }
.body { flex: 1; flex-direction: row; }
.col { flex: 1; padding: 10px; }
.sec-title { color: #8f949d; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.mt12 { margin-top: 12px; }
.kv { color: #d6dae1; font-size: 13px; line-height: 20px; }
.hl { color: #6dd58c; }
.bar { height: 24px; background-color: #2f6fe4; border-radius: 4px; margin-bottom: 6px; justify-content: center; padding-left: 6px; }
.bar-phys { height: 24px; background-color: #32d74b; border-radius: 4px; margin-bottom: 6px; justify-content: center; padding-left: 6px; }
.bar-txt { color: #ffffff; font-size: 12px; }
.bar-txt.dark { color: #06210e; }
.row { flex-direction: row; }
.act-btn { width: 56px; height: 30px; background-color: #2c3036; border-radius: 6px; justify-content: center; align-items: center; margin-right: 8px; }
.act-txt { color: #f3f4f6; font-size: 13px; }
.probe-root { position: absolute; top: 0px; left: 0px; width: 100%; height: 10px; opacity: 0; flex-direction: row; }
.probe-box { height: 8px; background-color: #ff0000; }
.probe-line { font-size: 16px; font-family: monospace; }
</style>
