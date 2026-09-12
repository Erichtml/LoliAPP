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
        <Trivia v-if="gameId==='trivia'" @back="goBack" @score="onScore" />
        <Hangman v-if="gameId==='hangman'" @back="goBack" @score="onScore" />
        <Typing v-if="gameId==='typing'" @back="goBack" @score="onScore" />
        <PixelArt v-if="gameId==='pixelart'" @back="goBack" @score="onScore" />
        <WordChain v-if="gameId==='wordchain'" @back="goBack" @score="onScore" />
        <PathFinder v-if="gameId==='pathfinder'" @back="goBack" @score="onScore" />
        <Counter v-if="gameId==='counter'" @back="goBack" @score="onScore" />
        <Fortune v-if="gameId==='fortune'" @back="goBack" @score="onScore" />
        <Gravity v-if="gameId==='gravity'" @back="goBack" @score="onScore" />
        <ColorSwitch v-if="gameId==='colorswitch'" @back="goBack" @score="onScore" />
        <FlipPuzzle v-if="gameId==='flippuzzle'" @back="goBack" @score="onScore" />
        <Piano v-if="gameId==='piano'" @back="goBack" @score="onScore" />
        <WordSearch v-if="gameId==='wordsearch'" @back="goBack" @score="onScore" />
    </div>
  </div>
</template>

<script>
import Trivia from './Trivia.vue';
import Hangman from './Hangman.vue';
import Typing from './Typing.vue';
import PixelArt from './PixelArt.vue';
import WordChain from './WordChain.vue';
import PathFinder from './PathFinder.vue';
import Counter from './Counter.vue';
import Fortune from './Fortune.vue';
import Gravity from './Gravity.vue';
import ColorSwitch from './ColorSwitch.vue';
import FlipPuzzle from './FlipPuzzle.vue';
import Piano from './Piano.vue';
import WordSearch from './WordSearch.vue';

export default {
  name: 'games_creative',
  PAGE_KEY: 'apps_games_creative',
  components: { Trivia, Hangman, Typing, PixelArt, WordChain, PathFinder, Counter, Fortune, Gravity, ColorSwitch, FlipPuzzle, Piano, WordSearch },
  data() {
    var opts = {};
    try { opts = (this.$page && this.$page.options) ? this.$page.options : {}; } catch(e) {console.error(e)}
    return {
      gameId:   opts.game || '',
      gameName: opts.name || '创意游戏',
      hdrColor: opts.c1   || '#db2777',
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
