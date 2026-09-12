<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '276px' }">
      <div class="game-field" @click="onFieldClick">
        <div v-for="(row, r) in bricks" :key="'r'+r" class="brick-row">
          <template v-for="(alive, c) in row">
            <div v-if="alive" :key="'c'+c" class="brick"
              :style="{ backgroundColor: rowColors[r] }">
            </div>
            <div v-else :key="'e'+c" class="brick-empty"></div>
          </template>
        </div>
        <div class="ball" :style="{ left: (bx-10.5) + 'px', top: (by-10.5) + 'px' }"></div>
        <div class="paddle" :style="{ left: (px-72) + 'px' }"></div>
      </div>
      <div v-show="!running && !paused" class="hint-box" @click="onRootClick">
        <text class="hint-t">{{ over?('游戏结束 '+score+'分'):won?'过关！点击继续':'点击开始' }}</text>
      </div>
      <div v-show="paused && !over" class="hint-box">
        <text class="hint-t">已暂停</text>
      </div>
    </div>
  </div>
</template>

<script>
var FW = 960, FH = 276;
var ROWS = 5, COLS = 10;
var BW = 93, BH = 16.5, BGAP = 3;
var BSTART_Y = 3;
var ROW_COLORS = ['#ef4444','#f97316','#eab308','#22c55e','#3b82f6'];

function newBricks() {
  var b = [];
  for(var r = 0; r < ROWS; r++) {
    var row = [];
    for(var c = 0; c < COLS; c++) row.push(true);
    b.push(row);
  }
  return b;
}

export default {
  name: 'BreakoutDiv',
  data() {
    return {
      bricks: newBricks(), bx: 480, by: 210, vx: 4.5, vy: -6,
      px: 480, targetPX: 480, score: 0, level: 1, lives: 3,
      running: false, over: false, won: false, paused: false,
      _animationId: null, _lastTime: 0, _accumulator: 0,
      _stepInterval: 16, _lastClick: 0,
      rowColors: ROW_COLORS,
      scale: 1
    }
  },
  mounted() {
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  methods: {
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onRootClick() {
      if (this.paused) return;
      if (!this.running) this.start();
    },
    onFieldClick(e) {
      if (!this.running) { this.start(); return; }
      if (this.paused) return;
      var rect = e.currentTarget.getBoundingClientRect();
      var x = (e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0)) - rect.left;
      // Scale input back to virtual
      this.targetPX = Math.max(72, Math.min(FW - 72, x / this.scale));
    },
    goBack(e){if(e&&e.stopPropagation)e.stopPropagation();this.$emit('back');},
    togglePause() {
      if (this.paused) {
      this.targetPX = this.px; this.paused = false; this.running = true;
        this._lastTime = Date.now(); this._accumulator = 0;
        this.gameLoop();
      } else {
        if (this._animationId) cancelAnimationFrame(this._animationId);
        this.paused = true; this.running = false;
      }
    },
    start() {
      if (this.won) { this.level++; this.bricks = newBricks(); this.won = false; }
      else if (this.over) { this.bricks = newBricks(); this.score = 0; this.level = 1; this.lives = 3; this.over = false; }
      this.bx = 480; this.by = 210;
      this.vx = (3 + this.level * 0.5) * 1.5;
      this.vy = -(4 + this.level * 0.3) * 1.5;
      this.paused = false; this.running = true;
      if (this._animationId) cancelAnimationFrame(this._animationId);
      this._lastTime = Date.now(); this._accumulator = 0;
      this.gameLoop();
    },
    gameLoop() {
      var self = this;
      var now = Date.now();
      this._accumulator += now - this._lastTime;
      this._lastTime = now;
      while (this._accumulator >= this._stepInterval) { this.tick(); this._accumulator -= this._stepInterval; }
      if (this.running && !this.paused) this._animationId = requestAnimationFrame(function() { self.gameLoop(); });
    },
    tick() {
      if(!this.running)return;
      this.px += (this.targetPX - this.px) * 0.3;
      this.bx += this.vx; this.by += this.vy;
      if (this.bx < 10.5) { this.bx = 10.5; this.vx = Math.abs(this.vx); }
      if (this.bx > FW - 10.5) { this.bx = FW - 10.5; this.vx = -Math.abs(this.vx); }
      if (this.by < 10.5) { this.by = 10.5; this.vy = Math.abs(this.vy); }
      if (this.by - 10.5 > FH) {
        this.lives--;
        if (this.lives <= 0) { this.running = false; this.over = true; return; }
        this.bx = this.px; this.by = 210; this.vy = -Math.abs(this.vy); return;
      }
      var padTop = FH - 30;
      if (this.by + 10.5 >= padTop && this.by - 10.5 <= padTop + 18 && this.bx + 10.5 >= this.px - 72 && this.bx - 10.5 <= this.px + 72) {
        this.vy = -Math.abs(this.vy);
        this.vx += (this.bx - this.px) * 0.06;
        if (this.vx > 12) this.vx = 12; if (this.vx < -12) this.vx = -12;
      }
      for(var r = 0; r < ROWS; r++) {
        for(var c = 0; c < COLS; c++) {
          if (!this.bricks[r][c]) continue;
          var bLeft = c * (BW + BGAP) + 1.5, bRight = bLeft + BW;
          var bTop = BSTART_Y + r * (BH + BGAP), bBot = bTop + BH;
          if (this.bx + 10.5 > bLeft && this.bx - 10.5 < bRight && this.by + 10.5 > bTop && this.by - 10.5 < bBot) {
            this.bricks[r].splice(c, 1, false);
            var dx = this.bx - (bLeft + BW/2), dy = this.by - (bTop + BH/2);
            if (Math.abs(dx)/BW > Math.abs(dy)/BH) this.vx = dx > 0 ? Math.abs(this.vx) : -Math.abs(this.vx);
            else this.vy = dy > 0 ? Math.abs(this.vy) : -Math.abs(this.vy);
            this.score += (ROWS - r) * 10;
            this.$emit('score', this.score);
            var allGone = true;
            for(var rr = 0; rr < ROWS && allGone; rr++) for(var cc = 0; cc < COLS && allGone; cc++) if (this.bricks[rr][cc]) allGone = false;
            if (allGone) { this.won = true; this.running = false; }
            return;
          }
        }
      }
    }
  },
  onShow(){
    this.updateScale();
    if(!this.running&&!this.over)this.start();
  },
  beforeDestroy() {
    if (this._animationId) cancelAnimationFrame(this._animationId);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
};
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-field{width:960px;height:276px;background-color:#000;position:relative;overflow:hidden;border-radius:12px;}
.brick-row{flex-direction:row;margin-left: 4px;}
.brick{width:93px;height:17px;margin-right: 4px;margin-bottom: 4px;}
.brick-empty{width:93px;height:17px;margin-right: 4px;margin-bottom: 4px;}
.ball{position:absolute;width:21px;height:21px;border-radius: 8px;background-color:#fff;}
.paddle{position:absolute;bottom:6px;width:144px;height:12px;background-color:#fff;}
.hint-box{position:absolute;top:75px;left:0;width:960px;align-items:center;background-color:rgba(0,0,0,0.7);padding-top: 32px;padding-bottom: 32px;border-radius:12px;}
.hint-t{color:#fff;font-size:24px;}

/* auto-added press states */
.game-field:active { opacity: 0.65; }
.hint-box:active { opacity: 0.65; }
</style>
