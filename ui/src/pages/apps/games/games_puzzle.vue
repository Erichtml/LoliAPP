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
        <Puzzle2048 v-if="gameId==='puzzle2048'" ref="game" @back="goBack" @score="onScore" />
        <Minesweeper v-if="gameId==='minesweeper'" ref="game" @back="goBack" @score="onScore" />
        <Sudoku v-if="gameId==='sudoku'" ref="game" @back="goBack" @score="onScore" />
        <Sliding15 v-if="gameId==='sliding15'" ref="game" @back="goBack" @score="onScore" />
        <Sokoban v-if="gameId==='sokoban'" ref="game" @back="goBack" @score="onScore" />
        <LightsOut v-if="gameId==='lightsout'" ref="game" @back="goBack" @score="onScore" />
        <Maze v-if="gameId==='maze'" ref="game" @back="goBack" @score="onScore" />
        <Nonogram v-if="gameId==='nonogram'" ref="game" @back="goBack" @score="onScore" />
    </div>
  </div>
</template>

<script>
import Puzzle2048 from './Puzzle2048.vue';
import Minesweeper from './Minesweeper.vue';
import Sudoku from './Sudoku.vue';
import Sliding15 from './Sliding15.vue';
import Sokoban from './Sokoban.vue';
import LightsOut from './LightsOut.vue';
import Maze from './Maze.vue';
import Nonogram from './Nonogram.vue';

export default {
  name: 'games_puzzle',
  PAGE_KEY: 'apps_games_puzzle',
  components: { Puzzle2048, Minesweeper, Sudoku, Sliding15, Sokoban, LightsOut, Maze, Nonogram },
  data() {
    var opts = {};
    try { opts = (this.$page && this.$page.options) ? this.$page.options : {}; } catch(e) {console.error(e)}
    return {
      gameId:   opts.game || '',
      gameName: opts.name || '益智游戏',
      hdrColor: opts.c1   || '#0891b2',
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
