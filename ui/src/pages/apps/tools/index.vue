<template>
  <div :class="['toolbox-page', isMounted ? 'page-visible' : 'page-hidden', compactPortrait ? 'y07-portrait-page toolbox-y07-portrait' : '']">
    <slider id="toolboxSlider" ref="toolboxSlider" class="toolbox-slider" infinite="false" auto-play="false" show-indicators="false" @change="onSliderChange" :index="activeIndex" :current="activeIndex" :value="activeIndex" :class="y07Classes('toolbox-slider')">
      <!-- 工具 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <tool-panel :active="activeIndex === 0" />
      </div>

      <!-- 录音 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <record-panel :active="activeIndex === 1" />
      </div>

      <!-- 备忘录 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <memo-panel :active="activeIndex === 2" />
      </div>

      <!-- 日历 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <calendar-panel :active="activeIndex === 3" />
      </div>

      <!-- 天气 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <div :class="['page-wrapper', 'anim-base', activeIndex === 4 ? 'anim-active' : '']">
          <weather-info :active="activeIndex === 4" />
        </div>
      </div>

      <!-- 时间 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <time-panel :active="activeIndex === 5" />
      </div>

      <!-- 网络 -->
      <div class="topic-page" :class="y07Classes('topic-page')">
        <wifi-panel :active="activeIndex === 6" />
      </div>
    </slider>

    <div class="top-nav-bar" :class="y07Classes('top-nav-bar')">
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 0 }" @click="switchTab(0)">工具</text>
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 1 }" @click="switchTab(1)">录音</text>
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 2 }" @click="switchTab(2)">备忘</text>
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 3 }" @click="switchTab(3)">日历</text>
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 4 }" @click="switchTab(4)">天气</text>
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 5 }" @click="switchTab(5)">时间</text>
      <text class="nav-item" :class="{ 'nav-item-active': activeIndex === 6 }" @click="switchTab(6)">网络</text>
    </div>

    <div class="global-hint" :class="{ 'global-hint-hide': !showHint }">
      <text class="global-hint-text" :class="y07Classes('global-hint-text')">左右滑动切换功能</text>
    </div>
  </div>
</template>

<script>
import ToolPanel from './ToolPanel.vue';
import WeatherInfo from './WeatherInfo.vue';
import RecordPanel from './RecordPanel.vue';
import MemoPanel from './MemoPanel.vue';
import CalendarPanel from './CalendarPanel.vue';
import TimePanel from './TimePanel.vue';
import WifiPanel from './WifiPanel.vue';
import { compactPortraitPageMixin } from '../../../res/compact_portrait_page.js';

export default {
  mixins: [compactPortraitPageMixin],
  name: 'index',
  components: { 
    ToolPanel,
    WeatherInfo,
    RecordPanel,
    MemoPanel,
    CalendarPanel,
    TimePanel,
    WifiPanel
  },
  data() {
    return {
      isMounted: false,
      activeIndex: 2, // 默认显示备忘录
      showHint: true
    };
  },
  created() {
    this.initDbase();
    this.loadState();
  },
  mounted() {
    setTimeout(() => {
      this.isMounted = true;
      // 确保 slider 与当前 activeIndex 同步
      this.syncSlider(this.activeIndex);
    }, 100);
  },
  methods: {
    initDbase() {
      try {
        var M = null;
        if (typeof bridge !== 'undefined') M = bridge;
        if (!M) { try { M = require('bridge'); } catch(e) {} }
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
        }
      } catch (e) {}
    },
    loadState() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read('tyc/toolbox_page_state');
        if (saved && typeof saved === 'object') {
          if (typeof saved.activeIndex === 'number') this.activeIndex = saved.activeIndex;
          if (typeof saved.showHint === 'boolean') this.showHint = saved.showHint;
        }
      } catch (e) {}
    },
    saveState() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write('tyc/toolbox_page_state', {
          activeIndex: this.activeIndex,
          showHint: this.showHint
        });
      } catch (e) {}
    },
    syncSlider(index) {
      this.$nextTick(() => {
        try {
          var sliderRef = this.$refs.toolboxSlider;
          if (!sliderRef && typeof document !== 'undefined' && document.getElementById) {
            sliderRef = document.getElementById('toolboxSlider');
          }
          if (sliderRef) {
            var targets = [sliderRef, sliderRef.$el || null, sliderRef.node || null];
            for (var i = 0; i < targets.length; i++) {
              var target = targets[i];
              if (!target) continue;
              try { target.setIndex(index); } catch(e) {}
              try { target.setPage(index); } catch(e) {}
              try { target.slideTo(index); } catch(e) {}
              try { target.swipeTo({ index: index }); } catch(e) {}
              try { target.swipeTo(index); } catch(e) {}
            }
          }
        } catch (e) {}
      });
    },
    switchTab(index) {
      this.activeIndex = index;
      if (this.showHint) this.showHint = false;
      this.saveState();
      this.syncSlider(index);
    },
    onSliderChange(e) {
      var newIndex = e.index;
      if (typeof newIndex !== 'number') return;
      
      this.activeIndex = newIndex;
      if (this.showHint) this.showHint = false;
      this.saveState();
    }
  }
};
</script>

<style scoped>
@import "../../../styles/y07-portrait.css";
.toolbox-y07-portrait { width:936px; height:1994px; }
.y07-toolbox-slider { width:936px; height:1745px; }
.y07-topic-page { width:936px; height:1745px; padding-top:83px; padding-left:42px; padding-right:42px; }
.y07-top-nav-bar { position:absolute; left:0; right:0; top:auto; bottom:0; width:936px; height:249px; padding:10px 30px 83px; flex-direction:row; flex-wrap:wrap; background-color:#18181b; }
.y07-global-hint-text { font-size:29px; }
.toolbox-page {
  width: 100%;
  height: 100%;
  background-color: #000000;
  position: relative;
  transition-property: opacity;
  transition-duration: 800ms;
  transition-timing-function: ease-in-out;
}

.page-hidden {
  opacity: 0;
}

.page-visible {
  opacity: 1;
}

.top-nav-bar {
  position: absolute;
  top: 8px;
  left: 0;
  right: 0;
  height: 30px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  z-index: 100;
}

.nav-item {
  color: rgba(255, 255, 255, 0.4);
  font-size: 13px;
  margin: 0 16px;
  transition-property: transform, color;
  transition-duration: 0.25s;
  transform: scale(1);
}

.nav-item-active {
  color: #ffffff;
  transform: scale(1.2);
  font-weight: bold;
}

.toolbox-slider {
  width: 100%;
  height: 100%;
}

.topic-page {
  width: 100%;
  height: 100%;
  position: relative;
}

.page-wrapper {
  width: 100%;
  height: 100%;
}

/* ========== 底部提示 ========== */
.global-hint {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 5px;
  align-items: center;
  opacity: 1;
  transition-property: opacity;
  transition-duration: 0.5s;
}

.global-hint-hide {
  opacity: 0;
}

.global-hint-text {
  color: rgba(255, 255, 255, 0.2);
  font-size: 10px;
}

/* Animations */
.anim-base {
  opacity: 0;
  transition-property: opacity, transform;
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  transform: translateY(20px);
}

.anim-active {
  opacity: 1;
  transform: translateY(0);
}
</style>
