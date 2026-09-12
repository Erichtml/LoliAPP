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
        <Gobang v-if="gameId==='gobang'" ref="game" @back="goBack" @score="onScore" />
        <Blackjack v-if="gameId==='blackjack'" ref="game" @back="goBack" @score="onScore" />
        <Match3 v-if="gameId==='match3'" ref="game" @back="goBack" @score="onScore" />
        <Slots v-if="gameId==='slots'" ref="game" @back="goBack" @score="onScore" />
        <TicTacToe v-if="gameId==='tictactoe'" ref="game" @back="goBack" @score="onScore" />
        <ConnectFour v-if="gameId==='connectfour'" ref="game" @back="goBack" @score="onScore" />
        <Reversi v-if="gameId==='reversi'" ref="game" @back="goBack" @score="onScore" />
        <HighLow v-if="gameId==='highlow'" ref="game" @back="goBack" @score="onScore" />
        <Solitaire v-if="gameId==='solitaire'" ref="game" @back="goBack" @score="onScore" />
        <StonePaper v-if="gameId==='stonepaper'" ref="game" @back="goBack" @score="onScore" />
        <Dice v-if="gameId==='dice'" ref="game" @back="goBack" @score="onScore" />
        <NumberLink v-if="gameId==='numberlink'" ref="game" @back="goBack" @score="onScore" />
    </div>
  </div>
</template>

<script>
import Gobang from './Gobang.vue';
import Blackjack from './Blackjack.vue';
import Match3 from './Match3.vue';
import Slots from './Slots.vue';
import TicTacToe from './TicTacToe.vue';
import ConnectFour from './ConnectFour.vue';
import Reversi from './Reversi.vue';
import HighLow from './HighLow.vue';
import Solitaire from './Solitaire.vue';
import StonePaper from './StonePaper.vue';
import Dice from './Dice.vue';
import NumberLink from './NumberLink.vue';

export default {
  name: 'games_board',
  PAGE_KEY: 'apps_games_board',
  components: { Gobang, Blackjack, Match3, Slots, TicTacToe, ConnectFour, Reversi, HighLow, Solitaire, StonePaper, Dice, NumberLink },
  data() {
    var opts = {};
    try { opts = (this.$page && this.$page.options) ? this.$page.options : {}; } catch(e) {console.error(e)}
    return {
      gameId:   opts.game || '',
      gameName: opts.name || '棋牌游戏',
      hdrColor: opts.c1   || '#059669',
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
