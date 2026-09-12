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
        <WhackAMole v-if="gameId==='whackamole'" @back="goBack" @score="onScore" />
        <WhackMole v-if="gameId==='whackmole'" @back="goBack" @score="onScore" />
        <Memory v-if="gameId==='memory'" @back="goBack" @score="onScore" />
        <SimonSays v-if="gameId==='simonsays'" @back="goBack" @score="onScore" />
        <ReactionTest v-if="gameId==='reactiontest'" @back="goBack" @score="onScore" />
        <NumberTap v-if="gameId==='numbertap'" @back="goBack" @score="onScore" />
        <MatchPairs v-if="gameId==='matchpairs'" @back="goBack" @score="onScore" />
        <FlipCard v-if="gameId==='flipcard'" @back="goBack" @score="onScore" />
    </div>
  </div>
</template>

<script>
import WhackAMole from './WhackAMole.vue';
import WhackMole from './WhackMole.vue';
import Memory from './Memory.vue';
import SimonSays from './SimonSays.vue';
import ReactionTest from './ReactionTest.vue';
import NumberTap from './NumberTap.vue';
import MatchPairs from './MatchPairs.vue';
import FlipCard from './FlipCard.vue';

export default {
  name: 'games_react',
  PAGE_KEY: 'apps_games_react',
  components: { WhackAMole, WhackMole, Memory, SimonSays, ReactionTest, NumberTap, MatchPairs, FlipCard },
  data() {
    var opts = {};
    try { opts = (this.$page && this.$page.options) ? this.$page.options : {}; } catch(e) {console.error(e)}
    return {
      gameId:   opts.game || '',
      gameName: opts.name || '反应游戏',
      hdrColor: opts.c1   || '#d97706',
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
    onShow() {
      this.$nextTick(() => {
        if (this.$refs.game && typeof this.$refs.game.onShow === 'function') {
          this.$refs.game.onShow();
        }
      });
    },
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
