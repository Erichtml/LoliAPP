<template>
  <div class="dino-page">
    <canvas ref="gameCanvas" class="game-canvas" @click="onTap"></canvas>
  </div>
</template>

<script>
export default {
  name: 'dino-game',
  data() {
    return {
      W: 960,
      H: 320,
      groundY: 270,
    };
  },
  mounted() {
    var self = this;
    setTimeout(function() { self.init(); }, 50);
  },
  beforeDestroy() {
    this.stop();
  },
  methods: {
    init() {
      this.canvas = this.$refs.gameCanvas;
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      try { this.canvas.width = this.W; } catch(e) {}
      try { this.canvas.height = this.H; } catch(e) {}
      this.reset();
      this.running = true;
      this.lastT = 0;
      var self = this;
      this.raf = function(t) { self.tick(t); };
      if (typeof requestAnimationFrame === 'function') {
        this.rafId = requestAnimationFrame(this.raf);
      } else {
        this.iv = setInterval(function() { self.tick(Date.now()); }, 16);
      }
    },
    reset() {
      this.dino = { x: 60, y: this.groundY, vy: 0, w: 44, h: 50, jumping: false, frame: 0 };
      this.obstacles = [];
      this.clouds = [{ x: 200, y: 50, s: 1 }, { x: 700, y: 80, s: 0.7 }, { x: 450, y: 30, s: 1.3 }];
      this.score = 0;
      this.speed = 5;
      this.gameOver = false;
      this.spawnTimer = 0;
      this.nextGap = 90;
      this.groundOffset = 0;
    },
    stop() {
      this.running = false;
      if (this.rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.iv) { clearInterval(this.iv); this.iv = null; }
    },
    onTap() {
      if (this.gameOver) {
        this.reset();
        this.gameOver = false;
        return;
      }
      if (this.dino.y >= this.groundY) {
        this.dino.vy = -12.5;
        this.dino.jumping = true;
      } else {
        this.dino.vy = -12.5;
      }
    },
    tick(t) {
      if (!this.running) return;
      var dt = this.lastT ? Math.min(40, t - this.lastT) : 16;
      this.lastT = t;
      this.update(dt / 16);
      this.draw();
      if (this.rafId) this.rafId = requestAnimationFrame(this.raf);
    },
    update(f) {
      if (this.gameOver) return;
      this.score += 0.5 * f;
      if (this.score > 200) this.speed = 6;
      if (this.score > 500) this.speed = 7;
      // 恐龙物理
      var d = this.dino;
      d.vy += 0.7 * f;
      d.y += d.vy * f;
      if (d.y >= this.groundY) { d.y = this.groundY; d.vy = 0; d.jumping = false; }
      if (!d.jumping) d.frame += 0.3 * f;
      // 地面滚动
      this.groundOffset = (this.groundOffset + this.speed * f) % 20;
      // 云
      for (var i = 0; i < this.clouds.length; i++) {
        this.clouds[i].x -= 0.4 * f;
        if (this.clouds[i].x < -80) this.clouds[i].x = this.W + 80;
      }
      // 生成障碍
      this.spawnTimer += f;
      if (this.spawnTimer >= this.nextGap) {
        this.spawnTimer = 0;
        var h = 26 + Math.random() * 22;
        this.obstacles.push({ x: this.W + 10, y: this.groundY - h, w: 16, h: h });
        this.nextGap = 75 + Math.random() * 80;
      }
      // 移动障碍
      for (var j = this.obstacles.length - 1; j >= 0; j--) {
        var o = this.obstacles[j];
        o.x -= this.speed * f;
        if (o.x + o.w < -20) this.obstacles.splice(j, 1);
        // 碰撞
        var dLeft = d.x + 8, dRight = d.x + d.w - 8, dTop = d.y + 6, dBot = d.y + d.h;
        var oLeft = o.x + 2, oRight = o.x + o.w - 2, oTop = o.y + 2, oBot = o.y + o.h;
        if (dRight > oLeft && dLeft < oRight && dBot > oTop && dTop < oBot) {
          this.gameOver = true;
          return;
        }
      }
    },
    draw() {
      var ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, this.W, this.H);
      // 背景
      ctx.fillStyle = '#f7f7f7';
      ctx.fillRect(0, 0, this.W, this.H);
      // 云
      ctx.fillStyle = '#d8d8d8';
      for (var i = 0; i < this.clouds.length; i++) {
        var c = this.clouds[i];
        ctx.beginPath();
        ctx.arc(c.x, c.y, 14 * c.s, 0, 2 * Math.PI);
        ctx.arc(c.x + 18 * c.s, c.y - 6 * c.s, 11 * c.s, 0, 2 * Math.PI);
        ctx.arc(c.x + 36 * c.s, c.y, 13 * c.s, 0, 2 * Math.PI);
        ctx.fill();
      }
      // 地面
      ctx.strokeStyle = '#535353';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, this.groundY);
      ctx.lineTo(this.W, this.groundY);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (var g = -20; g < this.W + 20; g += 20) {
        var gx = g + this.groundOffset;
        ctx.beginPath();
        ctx.moveTo(gx, this.groundY + 4);
        ctx.lineTo(gx + 8, this.groundY + 4);
        ctx.stroke();
      }
      // 障碍物（仙人掌风格）
      ctx.fillStyle = '#535353';
      for (var j = 0; j < this.obstacles.length; j++) {
        var o = this.obstacles[j];
        ctx.fillRect(o.x, o.y + 6, o.w, o.h - 6);
        ctx.fillRect(o.x - 5, o.y + 10, 6, o.h - 16);
        ctx.fillRect(o.x + o.w - 1, o.y + 14, 6, o.h - 20);
      }
      // 恐龙
      this.drawDino();
      // 分数
      ctx.fillStyle = '#535353';
      ctx.font = '20px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('HI ' + String(Math.floor(this.score)).padStart(5, '0'), this.W - 20, 30);
      if (this.gameOver) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 34px monospace';
        ctx.fillStyle = '#535353';
        ctx.fillText('GAME OVER', this.W / 2, 120);
        ctx.font = '18px monospace';
        ctx.fillText('点击重新开始', this.W / 2, 150);
      } else if (this.dino.y < this.groundY - 1) {
        ctx.textAlign = 'center';
        ctx.font = '14px monospace';
        ctx.fillStyle = '#8a8a8a';
        ctx.fillText('点击跳跃', this.W / 2, 200);
      }
    },
    drawDino() {
      var ctx = this.ctx, d = this.dino;
      ctx.fillStyle = '#535353';
      var x = d.x, y = d.y;
      // 尾巴
      ctx.fillRect(x - 4, y + 8, 8, 6);
      // 身体
      ctx.fillRect(x, y + 10, 30, 22);
      // 头
      ctx.fillRect(x + 20, y, 20, 16);
      // 眼
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 32, y + 3, 5, 5);
      // 腿
      ctx.fillStyle = '#535353';
      if (d.jumping) {
        ctx.fillRect(x + 6, y + 30, 8, 12);
        ctx.fillRect(x + 20, y + 30, 8, 12);
      } else {
        var f = Math.floor(d.frame) % 2;
        if (f === 0) {
          ctx.fillRect(x + 6, y + 30, 8, 12);
          ctx.fillRect(x + 20, y + 30, 8, 14);
        } else {
          ctx.fillRect(x + 6, y + 30, 8, 14);
          ctx.fillRect(x + 20, y + 30, 8, 12);
        }
      }
    },
  },
};
</script>

<style scoped>
.dino-page { width: 100%; height: 100%; background-color: #f7f7f7; justify-content: center; align-items: center; }
.game-canvas { width: 960px; height: 320px; background-color: #f7f7f7; }
</style>
