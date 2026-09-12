<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '312px' }">
      <div class="game-field" @click="flap">
        <div class="cloud cloud1"></div>
        <div class="cloud cloud2"></div>
        <div v-for="p in pipes" :key="p.id" class="pipe-group">
          <div class="pipe pipe-top" :style="{ left: p.x + 'px', height: p.top + 'px' }"></div>
          <div class="pipe pipe-bottom" :style="{ left: p.x + 'px', top: (p.top + GAP) + 'px' }"></div>
        </div>
        <div class="ground"></div>
        <div class="bird" :style="{ top: (birdY - 21) + 'px' }"></div>
      </div>
      <div class="score-box"><text class="score-n">{{ score }}</text></div>
      <div class="pause-btn" @click.stop="togglePause" v-if="started">
        <text class="pause-t">{{ paused ? '▶' : '⏸' }}</text>
      </div>
      <div class="restart-btn" @click.stop="reset" v-if="dead">
        <text class="restart-t">再来一局</text>
      </div>
      <div v-show="!running && !paused && !dead && !started" class="msg-box">
        <text class="msg-t">轻触屏幕开始</text>
      </div>
      <div v-show="paused" class="msg-box">
        <text class="msg-t">已暂停 — 轻触⏸继续</text>
      </div>
      <div v-show="dead" class="dead-score" @click="flap">
        <text class="dead-score-t">得分 {{ score }}</text>
      </div>
    </div>
  </div>
</template>

<script>
var W = 960, H = 310.5, BIRD_X = 117, GAP = 135, PIPE_W = 66, PIPE_SPEED = 4.5;
var uid = 0;
export default {
  name: 'FlappyBirdDiv',
  data() {
    return {
      birdY: 120, vy: 0, pipes: [], score: 0,
      running: false, started: false, dead: false, paused: false,
      _animationId: null, _lastTime: 0, _accumulator: 0, _stepInterval: 30,
      _lastFlap: 0, GAP: GAP, scale: 1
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
    flap() {
      if (this.dead || this.paused) return;
      var now = Date.now();
      if (now - this._lastFlap < 150) return;
      this._lastFlap = now;
      if (!this.running) { if (!this.dead) this.begin(); return; }
      this.vy = -7.5;
    },
    togglePause() {
      if (this.paused) {
        this.paused = false; this.running = true;
        this._lastTime = Date.now(); this._accumulator = 0;
        this.gameLoop();
      } else {
        if (this._animationId) cancelAnimationFrame(this._animationId);
        this.paused = true; this.running = false;
      }
    },
    begin() {
      this.running = true; this.started = true; this.vy = -7.5; this.paused = false;
      this._lastTime = Date.now(); this._accumulator = 0;
      this.gameLoop();
    },
    reset() {
      if (this._animationId) cancelAnimationFrame(this._animationId);
      this.birdY = 120; this.vy = 0; this.pipes = []; this.score = 0;
      this.dead = false; this.paused = false; this.started = false;
      this.begin();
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
      this.vy += 0.6; this.birdY += this.vy;
      if (this.birdY > H - 52.5 || this.birdY < 0) { this.endGame(); return; }
      if (this.pipes.length === 0 || this.pipes[this.pipes.length - 1].x < W - 360) {
        var minTop = 60, maxTop = H - GAP - 75;
        this.pipes.push({ id: uid++, x: W, top: minTop + Math.floor(Math.random() * Math.max(1, maxTop - minTop)), passed: false });
      }
      for (var i = 0; i < this.pipes.length; i++) {
        this.pipes[i].x -= PIPE_SPEED;
        if (!this.pipes[i].passed && this.pipes[i].x + PIPE_W < BIRD_X) { this.pipes[i].passed = true; this.score++; this.$emit('score', this.score); }
        if (BIRD_X + 19.5 > this.pipes[i].x && BIRD_X - 19.5 < this.pipes[i].x + PIPE_W) {
          if (this.birdY - 19.5 < this.pipes[i].top || this.birdY + 19.5 > this.pipes[i].top + GAP) { this.endGame(); return; }
        }
      }
      if (this.pipes.length && this.pipes[0].x < -PIPE_W) this.pipes.shift();
    },
    endGame() {
      if (this._animationId) cancelAnimationFrame(this._animationId);
      this.running = false; this.dead = true; this.paused = false;
    },
    onShow(){
      this.updateScale();
    }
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
.root{width:100%;height:100%;background-color:transparent;overflow:hidden;position:relative;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-field{width:960px;height:311px;background-color:#87ceeb;position:relative;overflow:hidden;border-radius:12px;}
.cloud{position:absolute;background-color:#e0e0e0;border-radius: 8px;}
.cloud1{left:180px;top:45px;width:117px;height:36px;}
.cloud2{left:563px;top:77px;width:90px;height:21px;}
.pipe{position:absolute;width:66px;background-color:#4caf50;}
.pipe-top{top:0;}
.pipe-bottom{left:0;}
.ground{position:absolute;bottom:0;left:0;width:960px;height:32px;background-color:#5d4037;}
.bird{position:absolute;left:96px;width:42px;height:42px;border-radius: 20px;background-color:#ffd600;border-width:3px;border-color:#ff8f00;}
.score-box{position:absolute;top:14px;left:0;width:960px;align-items:center;}
.score-n{color:#ffffff;font-size:40px;font-weight:bold;}
.pause-btn{position:absolute;top:9px;right:9px;width:66px;height:66px;background-color:#3a3a3a;border-radius:33px;justify-content:center;align-items:center;}
.pause-t{color:#ffffff;font-size:24px;}
.restart-btn{position:absolute;bottom:42px;left:300px;width:360px;height:66px;background-color:#1a7b2a;border-radius:12px;justify-content:center;align-items:center;}
.restart-t{color:#ffffff;font-size:24px;font-weight:bold;}
.dead-score{position:absolute;top:90px;left:0;width:960px;align-items:center;}
.dead-score-t{color:#ffffff;font-size:30px;font-weight:bold;background-color:#3a3a3a;padding-left: 32px;padding-right: 32px;padding-top: 12px;padding-bottom: 12px;border-radius:12px;}
.msg-box{position:absolute;top:120px;left:0;width:960px;align-items:center;justify-content:center;}
.msg-t{color:#ffffff;font-size:24px;font-weight:bold;background-color:#3a3a3a;padding-left: 24px;padding-right: 24px;padding-top: 12px;padding-bottom: 12px;border-radius: 12px;}

/* auto-added press states */
.game-field:active { opacity: 0.65; }
.pause-btn:active { opacity: 0.65; }
.restart-btn:active { opacity: 0.65; }
.dead-score:active { opacity: 0.65; }
</style>
