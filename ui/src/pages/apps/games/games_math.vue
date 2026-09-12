<template>
  <div class="root">
    <div class="hdr" :style="{ backgroundColor: hdrColor }">
      <div class="hdr-exit" @click="goBack">
        <text class="hdr-exit-t">← 退出</text>
      </div>
      <text class="hdr-title">{{ gameName }}</text>
      <div v-if="score !== null" class="hdr-score">
        <text class="hdr-score-v">{{ score }} 分</text>
      </div>
    </div>
    <div class="garea">
        <QuickMath v-if="gameId==='quickmath'" ref="game" @back="goBack" @score="onScore" />
        <GuessNumber v-if="gameId==='guessnumber'" ref="game" @back="goBack" @score="onScore" />
        <TwentyFour v-if="gameId==='twentyfour'" ref="game" @back="goBack" @score="onScore" />
        <MathFill v-if="gameId==='mathfill'" ref="game" @back="goBack" @score="onScore" />
        <ColorMix v-if="gameId==='colormix'" ref="game" @back="goBack" @score="onScore" />
    </div>
  </div>
</template>

<script>
import QuickMath from './QuickMath.vue';
import GuessNumber from './GuessNumber.vue';
import TwentyFour from './TwentyFour.vue';
import MathFill from './MathFill.vue';
import ColorMix from './ColorMix.vue';

export default {
  name: 'games_math',
  PAGE_KEY: 'apps_games_math',
  components: { QuickMath, GuessNumber, TwentyFour, MathFill, ColorMix },
  data() {
    var opts = {};
    try { opts = (this.$page && this.$page.options) ? this.$page.options : {}; } catch(e) {console.error(e)}
    return {
      gameId:   opts.game || '',
      gameName: opts.name || '数学游戏',
      hdrColor: opts.c1   || '#7c3aed',
      score: null
    };
  },
  mounted() {
    try {
      var M = require('bridge');
      if (M.__pageContext) M.__pageContext.setPageId(this.$options.PAGE_KEY);
    } catch(e) {console.error(e)}
    try {
      var opts = (this.$page && this.$page.options) ? this.$page.options : {};
      if (opts.game && !this.gameId) this.gameId = opts.game;
      if (opts.name && !this.gameName) this.gameName = opts.name;
      if (opts.c1 && !this.hdrColor) this.hdrColor = opts.c1;
    } catch(e) {console.error(e)}
  },
  methods: {
    onShow() {},
    goBack() {
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        } else {
          $falcon.navTo('apps_games', { from: 'runner' });
        }
      } catch(e) {
        $falcon.navTo('apps_games', { from: 'runner' });
      }
    },
    onScore(v) { this.score = v; }
  }
};
</script>

<style scoped>
.root { width:100vw; height:100vh; background-color:#06080d; flex-direction:column; }
.hdr { width:100%; height:44px; flex-direction:row; align-items:center; padding-left: 16px; padding-right: 16px; flex-shrink:0; }
.hdr-exit { height:28px; padding-left: 16px; padding-right: 16px; background-color:rgba(0,0,0,0.4); border-radius: 12px; justify-content:center; align-items:center; margin-right: 12px; }
.hdr-exit:active { background-color:rgba(0,0,0,0.6); }
.hdr-exit-t { color:#ffffff; font-size:14px; font-weight:bold; }
.hdr-title { color:#ffffff; font-size:16px; font-weight:bold; flex:1; }
.hdr-score { background-color:rgba(0,0,0,0.4); border-radius:12px; padding-left: 12px; padding-right: 12px; height:28px; justify-content:center; align-items:center; }
.hdr-score-v { color:#fbbf24; font-size:15px; font-weight:bold; }
.garea { flex:1; width:100%; overflow:hidden; }
</style>
