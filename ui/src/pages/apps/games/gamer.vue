<template>
  <view class="game-page">
    <view class="canvas-shell" @touchstart="onCanvasTouch" @mousedown="onCanvasTouch">
      <canvas
        canvas-id="gameCanvas"
        id="gameCanvas"
        ref="gameCanvas"
        class="game-canvas"
        :width="canvasWidth"
        :height="canvasHeight"
        :style="{ width: canvasWidth + 'px', height: canvasHeight + 'px' }"
      />

      <!-- 顶部：时间与金币 -->
      <view class="hud-top">
        <text class="hud-time">{{ formatSeconds(elapsedSeconds) }}</text>
        <view class="hud-gold">
          <text class="gold-icon">G</text>
          <text class="gold-text">{{ player.gold }}</text>
        </view>
      </view>

      <!-- 玩家血蓝条 -->
      <view class="hud-player-bars">
        <view class="bar-container">
          <text class="bar-label">HP</text>
          <view class="bar-track">
            <view class="bar-fill bar-fill-hp" :style="{ width: percent(player.hp, player.maxHp) + '%' }"></view>
          </view>
          <text class="bar-num">{{ Math.ceil(player.hp) }}/{{ player.maxHp }}</text>
        </view>
        <view class="bar-container">
          <text class="bar-label">MP</text>
          <view class="bar-track">
            <view class="bar-fill bar-fill-mana" :style="{ width: percent(player.mana, player.maxMana) + '%' }"></view>
          </view>
          <text class="bar-num">{{ Math.ceil(player.mana) }}/{{ player.maxMana }}</text>
        </view>
      </view>

      <!-- 水晶血量条 -->
      <view class="hud-core-bars">
        <view class="core-bar">
          <text class="core-label">我方</text>
          <view class="bar-track bar-track-thin">
            <view class="bar-fill bar-fill-ally" :style="{ width: percent(allyCore.hp, allyCore.maxHp) + '%' }"></view>
          </view>
        </view>
        <view class="core-bar">
          <text class="core-label">敌方</text>
          <view class="bar-track bar-track-thin">
            <view class="bar-fill bar-fill-enemy" :style="{ width: percent(enemyCore.hp, enemyCore.maxHp) + '%' }"></view>
          </view>
        </view>
      </view>

      <!-- 技能按钮（圆形） -->
      <view class="skill-panel">
        <view
          class="skill-btn"
          :class="skillClass('q')"
          @click.stop="selectSkill('q')"
        >
          <text class="skill-icon">Q</text>
          <text class="skill-cd">{{ skillStatus('q') }}</text>
        </view>
        <view
          class="skill-btn"
          :class="skillClass('w')"
          @click.stop="castSpin"
        >
          <text class="skill-icon">W</text>
          <text class="skill-cd">{{ skillStatus('w') }}</text>
        </view>
        <view
          class="skill-btn"
          :class="skillClass('e')"
          @click.stop="selectSkill('e')"
        >
          <text class="skill-icon">E</text>
          <text class="skill-cd">{{ skillStatus('e') }}</text>
        </view>
      </view>

      <!-- 底部操作栏 -->
      <view class="action-bar">
        <view class="action-btn action-btn-start" @click.stop="startGame">
          <text class="btn-text">{{ stage === 'ready' ? '始' : '重' }}</text>
        </view>
        <view class="action-btn action-btn-pause" @click.stop="togglePause">
          <text class="btn-text">{{ stage === 'paused' ? '续' : '停' }}</text>
        </view>
        <view class="action-btn action-btn-home" @click.stop="centerPlayer">
          <text class="btn-text">城</text>
        </view>
      </view>

      <!-- 提示信息 -->
      <view class="hud-tip">
        <text class="tip-text">{{ canvasTip }}</text>
      </view>

      <!-- 弹窗 -->
      <view v-if="showOverlay" class="overlay">
        <view class="overlay-card">
          <text class="overlay-title">{{ overlayTitle }}</text>
          <text class="overlay-desc">{{ overlayDesc }}</text>
          <view class="overlay-actions">
            <view class="action-btn action-btn-big action-btn-start" @click.stop="startGame">
              <text class="btn-text">{{ primaryActionText }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
if(typeof weex==='undefined'){var weex={requireModule:function(){return null}}};
export default {
  name: 'gamer',
  data() {
    return {
      logicalWidth: 960,
      logicalHeight: 540,
      canvasWidth: 960,
      canvasHeight: 540,
      viewScale: 1,
      cameraX: 480,
      cameraY: 270,
      visibleWorldWidth: 960,
      visibleWorldHeight: 540,
      ctx: null,
      canvasReady: false,
      canvasError: '',
      stage: 'ready',
      selectedSkill: '',
      waveNumber: 0,
      elapsedSeconds: 0,
      playerKills: 0,
      message: '点击开始后进入战场',
      loopTimer: null,
      lastTickAt: 0,
      spawnTimer: 0,
      infoPulse: 0,
      canvasTip: '点击地面移动，点击技能后选择目标',
      player: {},
      enemyHero: {},
      allyCore: {},
      enemyCore: {},
      structures: [],
      minions: [],
      projectiles: [],
      effects: [],
      fallbackTimer: null
    };
  },
  computed: {
    showOverlay() {
      return this.stage !== 'playing';
    },
    overlayTitle() {
      if (this.stage === 'ready') return '准备出征';
      if (this.stage === 'paused') return '战局暂停';
      if (this.stage === 'victory') return '敌方水晶已摧毁';
      if (this.stage === 'defeat') return '我方水晶被击破';
      return '峡谷试炼';
    },
    overlayDesc() {
      if (this.stage === 'ready') return '这是一个类王者荣耀的单机 2D 原型，含兵线、塔、技能和敌方 AI。';
      if (this.stage === 'paused') return '保留当前战局，你可以继续推进或者重新开局。';
      if (this.stage === 'victory') return '继续挑战可以刷新兵线节奏和 AI 对抗。';
      if (this.stage === 'defeat') return '尝试更快清兵、避开防御塔并优先支援我方兵线。';
      return this.message;
    },
    primaryActionText() {
      if (this.stage === 'paused') return '继续战斗';
      if (this.stage === 'ready') return '开始游戏';
      return '再来一局';
    }
  },
  mounted() {
    this.resetGame();
    this.$nextTick(() => {
      this.fitCanvasToScreen();
      this.setupCanvas();
      this.startLoop();
    });
    // #ifdef H5
    window.addEventListener('resize', this.onResize);
    // #endif
  },
  beforeDestroy() {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    // #ifdef H5
    window.removeEventListener('resize', this.onResize);
    // #endif
    this.stopLoop();
  },
  methods: {
    onResize() {
      this.$nextTick(() => {
        this.fitCanvasToScreen();
        this.setupCanvas();
      });
    },
    toast(msg) {
      this.message = String(msg || '');
      try {
        const modal = weex.requireModule('modal');
        if (modal && modal.toast) modal.toast({ message: this.message, duration: 1.5 });
      } catch (e) {console.error(e)}
    },
    percent(value, max) {
      if (!max) return 0;
      const v = Math.max(0, Math.min(max, value || 0));
      return Math.floor((v / max) * 100);
    },
    formatSeconds(total) {
      const sec = Math.max(0, Math.floor(total || 0));
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return (m < 10 ? '0' + m : '' + m) + ':' + (s < 10 ? '0' + s : '' + s);
    },
    fitCanvasToScreen() {
      const canvas = this.getCanvasRef();
      let w = this.logicalWidth;
      let h = this.logicalHeight;
      // Use the canvas-shell container size when embedded
      try {
        const shell = this.$el && this.$el.querySelector ? this.$el.querySelector('.canvas-shell') : null;
        if (shell) {
          w = shell.offsetWidth || w;
          h = shell.offsetHeight || h;
        }
      } catch (e) {console.error(e)}
      if (canvas && canvas.parentNode) {
        w = canvas.parentNode.offsetWidth || w;
        h = canvas.parentNode.offsetHeight || h;
      }
      try {
        const sys = uni.getSystemInfoSync();
        if (sys && sys.windowWidth && sys.windowHeight) {
          // Only use window size if no container size found
          if (!w || w < 100) w = sys.windowWidth;
          if (!h || h < 100) h = sys.windowHeight;
        }
      } catch (e) {console.error(e)}
      try {
        if (typeof window !== 'undefined' && window.innerWidth) {
          if (!w || w < 100) w = window.innerWidth;
          if (!h || h < 100) h = window.innerHeight;
        }
      } catch (e) {console.error(e)}
      this.canvasWidth = w || this.logicalWidth;
      this.canvasHeight = h || this.logicalHeight;
      this.updateViewTransform();
    },
    updateViewTransform() {
      const scaleX = this.canvasWidth / this.logicalWidth;
      const scaleY = this.canvasHeight / this.logicalHeight;
      this.viewScale = Math.max(scaleX, scaleY) * 1.5; // 放大 1.5 倍以便相机可以移动
      this.visibleWorldWidth = this.canvasWidth / this.viewScale;
      this.visibleWorldHeight = this.canvasHeight / this.viewScale;
      this.updateCamera();
    },
    updateCamera() {
      const halfW = this.visibleWorldWidth / 2;
      const halfH = this.visibleWorldHeight / 2;
      const px = this.player && this.player.x ? this.player.x : this.logicalWidth / 2;
      const py = this.player && this.player.y ? this.player.y : this.logicalHeight / 2;
      const minX = Math.min(halfW, this.logicalWidth / 2);
      const maxX = Math.max(halfW, this.logicalWidth - halfW);
      const minY = Math.min(halfH, this.logicalHeight / 2);
      const maxY = Math.max(halfH, this.logicalHeight - halfH);
      this.cameraX = this.clamp(px, minX, maxX);
      this.cameraY = this.clamp(py, minY, maxY);
    },
    getCanvasRef() {
      let canvas = this.$refs.gameCanvas;
      if (Array.isArray(canvas)) canvas = canvas[0];
      if (canvas && canvas.$el) {
        if (canvas.$el.tagName === 'CANVAS') return canvas.$el;
        const htmlCanvas = canvas.$el.querySelector('canvas');
        if (htmlCanvas) return htmlCanvas;
      }
      return canvas || null;
    },
    setupCanvas() {
      const canvas = this.getCanvasRef();
      let ctx = null;
      try {
        if (typeof createCanvasContext === 'function' && canvas) {
          ctx = createCanvasContext(canvas);
        }
      } catch (e) {console.error(e)}
      if (!ctx && canvas && canvas.getContext) {
        try {
          ctx = canvas.getContext('2d');
        } catch (e) {console.error(e)}
      }
      this.ctx = ctx || null;
      this.canvasReady = !!this.ctx;
      this.canvasError = this.canvasReady ? '' : 'canvas 上下文初始化失败';
      if (this.canvasReady) {
        try {
          this.primeCanvas();
          this.drawScene();
        } catch (e) {console.error(e)}
      }
      if (!this.ctx && !this.fallbackTimer) {
        this.fallbackTimer = setTimeout(() => {
          this.fallbackTimer = null;
          this.setupCanvas();
        }, 120);
      }
    },
    primeCanvas() {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
      ctx.fillStyle = '#050912';
      ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
    },
    createHero(team, x, y, isPlayer) {
      return {
        id: 'hero_' + team,
        type: 'hero',
        team,
        x,
        y,
        radius: 18,
        speed: isPlayer ? 195 : 178,
        maxHp: isPlayer ? 520 : 500,
        hp: isPlayer ? 520 : 500,
        maxMana: 260,
        mana: 260,
        manaRegen: isPlayer ? 18 : 15,
        attackRange: isPlayer ? 126 : 118,
        attackDamage: isPlayer ? 34 : 28,
        attackInterval: isPlayer ? 0.62 : 0.78,
        attackCooldown: 0,
        level: 1,
        gold: 0,
        regen: isPlayer ? 4 : 3,
        targetX: x,
        targetY: y,
        homeX: x,
        homeY: y,
        facingX: team === 'ally' ? 1 : -1,
        facingY: team === 'ally' ? -0.2 : 0.2,
        aiIntent: 0,
        skills: {
          q: 0,
          w: 0,
          e: 0
        }
      };
    },
    createCore(team, x, y) {
      return {
        id: 'core_' + team,
        type: 'core',
        team,
        x,
        y,
        radius: 28,
        maxHp: 1500,
        hp: 1500,
        attackDamage: 32,
        attackRange: 200,
        detectRange: 220,
        attackInterval: 1.2,
        attackCooldown: 0
      };
    },
    createTower(team, laneOffset, idx) {
      const start = team === 'ally'
        ? { x: 188 + laneOffset * 28, y: 392 - laneOffset * 28 }
        : { x: 772 - laneOffset * 28, y: 148 + laneOffset * 28 };
      return {
        id: 'tower_' + team + '_' + idx,
        type: 'tower',
        team,
        x: start.x,
        y: start.y,
        radius: 20,
        maxHp: 580,
        hp: 580,
        attackDamage: 46,
        attackRange: 170,
        detectRange: 180,
        attackInterval: 0.95,
        attackCooldown: 0
      };
    },
    resetGame() {
      this.selectedSkill = '';
      this.waveNumber = 0;
      this.elapsedSeconds = 0;
      this.playerKills = 0;
      this.spawnTimer = 0;
      this.infoPulse = 0;
      this.player = this.createHero('ally', 170, 395, true);
      this.enemyHero = this.createHero('enemy', 790, 145, false);
      this.allyCore = this.createCore('ally', 92, 448);
      this.enemyCore = this.createCore('enemy', 868, 92);
      this.structures = [
        this.createTower('ally', 0, 1),
        this.createTower('ally', 3.4, 2),
        this.createTower('enemy', 0, 1),
        this.createTower('enemy', 3.4, 2)
      ];
      this.minions = [];
      this.projectiles = [];
      this.effects = [];
      this.message = '兵线尚未刷新';
      this.canvasTip = '点击战场空地移动，靠近敌人自动攻击';
      try {
        this.drawScene();
      } catch (e) {
        console.error(e);
      }
    },
    startGame() {
      if (this.stage === 'paused') {
        this.stage = 'playing';
        this.message = '战斗继续';
        return;
      }
      this.resetGame();
      this.stage = 'playing';
      this.spawnWave();
      this.message = '第一波兵线出发';
    },
    togglePause() {
      if (this.stage === 'playing') {
        this.stage = 'paused';
        this.message = '游戏已暂停';
      } else if (this.stage === 'paused') {
        this.stage = 'playing';
        this.message = '继续推进';
      }
    },
    centerPlayer() {
      this.player.x = this.player.homeX;
      this.player.y = this.player.homeY;
      this.player.targetX = this.player.homeX;
      this.player.targetY = this.player.homeY;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 90);
      this.player.mana = Math.min(this.player.maxMana, this.player.mana + 70);
      this.addEffect('pulse', this.player.x, this.player.y, '#7be7ff', 46, 0.45);
      this.toast('英雄回到泉水');
    },
    startLoop() {
      this.stopLoop();
      this.lastTickAt = Date.now();
      this.loopTimer = setInterval(() => {
        const now = Date.now();
        let dt = (now - this.lastTickAt) / 1000;
        this.lastTickAt = now;
        if (dt > 0.05) dt = 0.05;
        this.tick(dt);
      }, 16);
    },
    stopLoop() {
      if (this.loopTimer) {
        clearInterval(this.loopTimer);
        this.loopTimer = null;
      }
    },
    tick(dt) {
      if (this.stage === 'playing') {
        this.elapsedSeconds += dt;
        this.spawnTimer += dt;
        if (this.spawnTimer >= 8) {
          this.spawnTimer = 0;
          this.spawnWave();
        }
        this.updateHero(this.player, dt, true);
        this.updateHero(this.enemyHero, dt, false);
        this.updateMinions(dt);
        this.updateStructures(dt);
        this.updateProjectiles(dt);
        this.updateEffects(dt);
        this.checkRespawn();
        this.checkWinState();
      } else {
        this.updateEffects(dt);
      }
      try {
        this.drawScene();
      } catch (e) {console.error(e)}
    },
    spawnWave() {
      this.waveNumber += 1;
      const allyBase = { x: 128, y: 432 };
      const enemyBase = { x: 830, y: 108 };
      for (let i = 0; i < 3; i++) {
        this.minions.push(this.createMinion('ally', 'melee', allyBase.x - i * 16, allyBase.y + i * 16, i));
        this.minions.push(this.createMinion('enemy', 'melee', enemyBase.x + i * 16, enemyBase.y - i * 16, i));
      }
      this.minions.push(this.createMinion('ally', 'caster', allyBase.x - 36, allyBase.y + 12, 3));
      this.minions.push(this.createMinion('enemy', 'caster', enemyBase.x + 36, enemyBase.y - 12, 3));
      this.toast('第 ' + this.waveNumber + ' 波兵线到达');
    },
    createMinion(team, role, x, y, idx) {
      const isCaster = role === 'caster';
      return {
        id: 'minion_' + team + '_' + role + '_' + this.waveNumber + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
        type: 'minion',
        role,
        team,
        x,
        y,
        radius: isCaster ? 10 : 12,
        speed: isCaster ? 74 : 82,
        maxHp: isCaster ? 88 : 120,
        hp: isCaster ? 88 : 120,
        attackDamage: isCaster ? 18 : 14,
        attackRange: isCaster ? 115 : 34,
        attackInterval: isCaster ? 1.2 : 0.9,
        attackCooldown: 0,
        laneBias: idx * 0.1,
        targetX: team === 'ally' ? 860 : 100,
        targetY: team === 'ally' ? 96 : 444
      };
    },
    onCanvasTouch(e) {
      if (this.stage !== 'playing') return;
      const pos = this.extractWorldPoint(e);
      if (!pos) return;
      if (this.selectedSkill === 'q') {
        this.castFireball(pos.x, pos.y);
        return;
      }
      if (this.selectedSkill === 'e') {
        this.castDash(pos.x, pos.y);
        return;
      }
      this.player.targetX = pos.x;
      this.player.targetY = pos.y;
      this.canvasTip = '英雄正前往目标点';
      this.selectedSkill = '';
    },
    extractWorldPoint(e) {
      const canvas = this.getCanvasRef();
      if (!canvas) return null;
      let clientX = null;
      let clientY = null;
      const evt = e && e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e;
      if (evt) {
        clientX = evt.pageX || evt.clientX || (evt.detail ? evt.detail.x : null);
        clientY = evt.pageY || evt.clientY || (evt.detail ? evt.detail.y : null);
        if (clientX == null && evt.touches && evt.touches.length) {
          clientX = evt.touches[0].pageX || evt.touches[0].clientX;
          clientY = evt.touches[0].pageY || evt.touches[0].clientY;
        }
      }
      if (clientX == null || clientY == null) {
        clientX = e.x || e.offsetX || 0;
        clientY = e.y || e.offsetY || 0;
        if (clientX === 0 && clientY === 0) return null;
      }
      let rect = null;
      try {
        rect = canvas.getBoundingClientRect();
      } catch (e) {console.error(e)}
      if (!rect) {
        const w = canvas.offsetWidth || this.canvasWidth;
        const h = canvas.offsetHeight || this.canvasHeight;
        rect = { left: 0, top: 0, width: w, height: h };
      }
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const worldX = this.cameraX + (localX - this.canvasWidth / 2) / this.viewScale;
      const worldY = this.cameraY + (localY - this.canvasHeight / 2) / this.viewScale;
      return {
        x: this.clamp(worldX, 24, this.logicalWidth - 24),
        y: this.clamp(worldY, 24, this.logicalHeight - 24)
      };
    },
    selectSkill(code) {
      if (this.stage !== 'playing') {
        this.toast('请先开始游戏');
        return;
      }
      if (this.player.skills[code] > 0) {
        this.toast('技能冷却中');
        return;
      }
      if (code === 'q' && this.player.mana < 45) {
        this.toast('法力不足');
        return;
      }
      if (code === 'e' && this.player.mana < 55) {
        this.toast('法力不足');
        return;
      }
      this.selectedSkill = this.selectedSkill === code ? '' : code;
      this.canvasTip = this.selectedSkill ? '已选中 ' + code.toUpperCase() + '，点击战场施法' : '点击战场空地移动';
    },
    castSpin() {
      if (this.stage !== 'playing') {
        this.toast('请先开始游戏');
        return;
      }
      if (this.player.skills.w > 0) {
        this.toast('W 冷却中');
        return;
      }
      if (this.player.mana < 50) {
        this.toast('法力不足');
        return;
      }
      this.player.mana -= 50;
      this.player.skills.w = 5.5;
      this.addEffect('pulse', this.player.x, this.player.y, '#ffd36b', 88, 0.35);
      const targets = this.getUnitsInRange(this.player.x, this.player.y, 92, 'enemy');
      for (let i = 0; i < targets.length; i++) {
        this.applyDamage(targets[i], 72, this.player, 'skill');
      }
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 28 + targets.length * 8);
      this.toast('回旋斩命中 ' + targets.length + ' 个目标');
      this.selectedSkill = '';
    },
    castFireball(tx, ty) {
      if (this.player.skills.q > 0 || this.player.mana < 45) {
        this.selectedSkill = '';
        this.toast(this.player.mana < 45 ? '法力不足' : 'Q 冷却中');
        return;
      }
      const dir = this.normalize(tx - this.player.x, ty - this.player.y);
      this.player.skills.q = 4.2;
      this.player.mana -= 45;
      this.selectedSkill = '';
      this.projectiles.push({
        id: 'pq_' + Date.now(),
        from: 'player-q',
        team: 'ally',
        x: this.player.x + dir.x * 20,
        y: this.player.y + dir.y * 20,
        vx: dir.x * 320,
        vy: dir.y * 320,
        radius: 7,
        damage: 96,
        life: 1.5,
        color: '#ffb366',
        kind: 'spell'
      });
      this.addEffect('spark', this.player.x, this.player.y, '#ff9f55', 26, 0.2);
      this.canvasTip = '烈焰箭已发射';
    },
    castDash(tx, ty) {
      if (this.player.skills.e > 0 || this.player.mana < 55) {
        this.selectedSkill = '';
        this.toast(this.player.mana < 55 ? '法力不足' : 'E 冷却中');
        return;
      }
      const dir = this.normalize(tx - this.player.x, ty - this.player.y);
      this.player.skills.e = 7.5;
      this.player.mana -= 55;
      this.selectedSkill = '';
      this.player.x = this.clamp(this.player.x + dir.x * 108, 24, this.logicalWidth - 24);
      this.player.y = this.clamp(this.player.y + dir.y * 108, 24, this.logicalHeight - 24);
      this.player.targetX = this.player.x;
      this.player.targetY = this.player.y;
      this.addEffect('pulse', this.player.x, this.player.y, '#6bf3f9', 54, 0.28);
      const targets = this.getUnitsInRange(this.player.x, this.player.y, 58, 'enemy');
      for (let i = 0; i < targets.length; i++) {
        this.applyDamage(targets[i], 62, this.player, 'dash');
      }
      this.canvasTip = '突进完成';
    },
    skillClass(code) {
      const classes = [];
      if (this.selectedSkill === code) classes.push('skill-btn-selected');
      if (this.player && this.player.skills && this.player.skills[code] > 0) classes.push('skill-btn-cooling');
      return classes.join(' ');
    },
    skillStatus(code) {
      if (!this.player || !this.player.skills) return '-';
      const v = this.player.skills[code] || 0;
      if (v <= 0) return '就绪';
      return v.toFixed(1) + 's';
    },
    updateHero(hero, dt, isPlayer) {
      if (hero.hp <= 0) return;
      hero.attackCooldown = Math.max(0, hero.attackCooldown - dt);
      hero.mana = Math.min(hero.maxMana, hero.mana + hero.manaRegen * dt);
      hero.hp = Math.min(hero.maxHp, hero.hp + hero.regen * dt);
      hero.skills.q = Math.max(0, hero.skills.q - dt);
      hero.skills.w = Math.max(0, hero.skills.w - dt);
      hero.skills.e = Math.max(0, hero.skills.e - dt);
      if (!isPlayer) this.runEnemyAI(dt);
      const target = this.findBestTarget(hero, hero.team === 'ally' ? 'enemy' : 'ally');
      if (target && this.distance(hero, target) <= hero.attackRange) {
        this.tryAttack(hero, target);
      } else {
        this.moveTowardsTarget(hero, dt);
      }
    },
    runEnemyAI(dt) {
      const hero = this.enemyHero;
      hero.aiIntent -= dt;
      const playerDist = this.distance(hero, this.player);
      const allyWave = this.getNearestUnit(hero, 'ally');
      if (playerDist < 180 && hero.skills.q <= 0 && hero.mana >= 40) {
        hero.skills.q = 4.8;
        hero.mana -= 40;
        const dir = this.normalize(this.player.x - hero.x, this.player.y - hero.y);
        this.projectiles.push({
          id: 'eq_' + Date.now() + '_' + Math.random(),
          from: 'enemy-q',
          team: 'enemy',
          x: hero.x + dir.x * 20,
          y: hero.y + dir.y * 20,
          vx: dir.x * 290,
          vy: dir.y * 290,
          radius: 6,
          damage: 74,
          life: 1.6,
          color: '#ff5f8b',
          kind: 'spell'
        });
      }
      if (playerDist < 64 && hero.skills.w <= 0 && hero.mana >= 45) {
        hero.skills.w = 6.3;
        hero.mana -= 45;
        this.addEffect('pulse', hero.x, hero.y, '#ff77b7', 74, 0.3);
        const targets = this.getUnitsInRange(hero.x, hero.y, 74, 'ally');
        for (let i = 0; i < targets.length; i++) this.applyDamage(targets[i], 56, hero, 'skill');
      }
      if (hero.aiIntent <= 0) {
        hero.aiIntent = 0.6 + Math.random() * 0.5;
        if (playerDist < 210) {
          hero.targetX = this.player.x;
          hero.targetY = this.player.y;
        } else if (allyWave) {
          hero.targetX = allyWave.x;
          hero.targetY = allyWave.y;
        } else {
          hero.targetX = 540;
          hero.targetY = 270;
        }
      }
    },
    moveTowardsTarget(unit, dt) {
      const dx = unit.targetX - unit.x;
      const dy = unit.targetY - unit.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 2) return;
      const step = Math.min(dist, unit.speed * dt);
      unit.x += (dx / dist) * step;
      unit.y += (dy / dist) * step;
      unit.facingX = dx / dist;
      unit.facingY = dy / dist;
      unit.x = this.clamp(unit.x, 20, this.logicalWidth - 20);
      unit.y = this.clamp(unit.y, 20, this.logicalHeight - 20);
    },
    updateMinions(dt) {
      const alive = [];
      for (let i = 0; i < this.minions.length; i++) {
        const m = this.minions[i];
        if (m.hp <= 0) continue;
        m.attackCooldown = Math.max(0, m.attackCooldown - dt);
        const target = this.findBestTarget(m, m.team === 'ally' ? 'enemy' : 'ally');
        if (target && this.distance(m, target) <= m.attackRange) {
          this.tryAttack(m, target);
        } else {
          const laneTarget = m.team === 'ally'
            ? { x: 856 - m.laneBias * 60, y: 96 + m.laneBias * 40 }
            : { x: 104 + m.laneBias * 60, y: 444 - m.laneBias * 40 };
          m.targetX = laneTarget.x;
          m.targetY = laneTarget.y;
          this.moveTowardsTarget(m, dt);
        }
        if (m.hp > 0) alive.push(m);
      }
      this.minions = alive;
    },
    updateStructures(dt) {
      const allStructures = this.structures.concat([this.allyCore, this.enemyCore]);
      for (let i = 0; i < allStructures.length; i++) {
        const s = allStructures[i];
        if (s.hp <= 0) continue;
        s.attackCooldown = Math.max(0, s.attackCooldown - dt);
        const target = this.findTargetForStructure(s);
        if (!target || s.attackCooldown > 0) continue;
        s.attackCooldown = s.attackInterval;
        const dir = this.normalize(target.x - s.x, target.y - s.y);
        this.projectiles.push({
          id: 'tower_' + s.id + '_' + Date.now() + '_' + i,
          from: s.type,
          team: s.team,
          x: s.x + dir.x * 24,
          y: s.y + dir.y * 24,
          vx: dir.x * 240,
          vy: dir.y * 240,
          radius: 5,
          damage: s.attackDamage,
          life: 1.4,
          color: s.team === 'ally' ? '#7be7ff' : '#ff7b98',
          kind: 'structure'
        });
      }
    },
    updateProjectiles(dt) {
      const next = [];
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life <= 0) continue;
        const target = this.findProjectileHit(p);
        if (target) {
          this.applyDamage(target, p.damage, { team: p.team, type: p.from }, p.kind);
          this.addEffect('spark', p.x, p.y, p.color, 22, 0.15);
          continue;
        }
        if (p.x < -20 || p.x > this.logicalWidth + 20 || p.y < -20 || p.y > this.logicalHeight + 20) continue;
        next.push(p);
      }
      this.projectiles = next;
    },
    updateEffects(dt) {
      const next = [];
      for (let i = 0; i < this.effects.length; i++) {
        const fx = this.effects[i];
        fx.life -= dt;
        if (fx.life > 0) next.push(fx);
      }
      this.effects = next;
    },
    checkRespawn() {
      if (this.player.hp <= 0) {
        this.stage = 'defeat';
        this.message = '英雄已阵亡，战局失败';
      }
      if (this.enemyHero.hp <= 0) {
        this.playerKills += 1;
        this.player.gold += 80;
        this.enemyHero = this.createHero('enemy', 790, 145, false);
        this.enemyHero.level = Math.min(18, this.player.level + 1);
        this.message = '敌方英雄被击败';
      }
    },
    checkWinState() {
      if (this.enemyCore.hp <= 0) {
        this.enemyCore.hp = 0;
        this.stage = 'victory';
        this.message = '你赢下了这场对局';
      }
      if (this.allyCore.hp <= 0) {
        this.allyCore.hp = 0;
        this.stage = 'defeat';
        this.message = '我方水晶爆炸';
      }
    },
    tryAttack(attacker, target) {
      if (!target || attacker.attackCooldown > 0) return;
      attacker.attackCooldown = attacker.attackInterval;
      const dir = this.normalize(target.x - attacker.x, target.y - attacker.y);
      if (attacker.type === 'minion' && attacker.role !== 'caster' && attacker.attackRange < 40) {
        this.applyDamage(target, attacker.attackDamage, attacker, 'melee');
        this.addEffect('spark', target.x, target.y, attacker.team === 'ally' ? '#86e1ff' : '#ff9cb4', 18, 0.12);
        return;
      }
      this.projectiles.push({
        id: 'atk_' + attacker.id + '_' + Date.now() + '_' + Math.random(),
        from: attacker.type,
        team: attacker.team,
        x: attacker.x + dir.x * (attacker.radius + 4),
        y: attacker.y + dir.y * (attacker.radius + 4),
        vx: dir.x * 260,
        vy: dir.y * 260,
        radius: attacker.type === 'hero' ? 5 : 4,
        damage: attacker.attackDamage,
        life: 1.2,
        color: attacker.team === 'ally' ? '#7be7ff' : '#ff7b98',
        kind: 'attack'
      });
    },
    applyDamage(target, amount, source, kind) {
      if (!target || target.hp <= 0) return;
      target.hp -= amount;
      if (target.hp < 0) target.hp = 0;
      const burstColor = source && source.team === 'ally' ? '#7be7ff' : '#ff7b98';
      this.addEffect('text', target.x, target.y - 16, burstColor, amount, 0.45);
      if (target.hp > 0) return;
      if (target.type === 'minion') {
        if (source && source.team === 'ally') {
          this.player.gold += 18;
        }
      } else if (target.type === 'tower') {
        this.message = (source && source.team === 'ally' ? '我方' : '敌方') + '摧毁了一座防御塔';
      } else if (target.type === 'core') {
        this.message = target.team === 'enemy' ? '敌方水晶受损严重' : '我方水晶濒危';
      } else if (target.type === 'hero' && target.team === 'ally') {
        this.stage = 'defeat';
        this.message = '我方英雄阵亡';
      }
      if (kind === 'skill' && source && source.type === 'hero' && source.team === 'ally') {
        this.player.gold += 12;
      }
    },
    findBestTarget(unit, enemyTeam) {
      const candidates = [];
      if (enemyTeam === 'enemy') {
        if (this.enemyHero.hp > 0) candidates.push(this.enemyHero);
        for (let i = 0; i < this.structures.length; i++) {
          if (this.structures[i].team === 'enemy' && this.structures[i].hp > 0) candidates.push(this.structures[i]);
        }
        if (this.enemyCore.hp > 0) candidates.push(this.enemyCore);
      } else {
        if (this.player.hp > 0) candidates.push(this.player);
        for (let i = 0; i < this.structures.length; i++) {
          if (this.structures[i].team === 'ally' && this.structures[i].hp > 0) candidates.push(this.structures[i]);
        }
        if (this.allyCore.hp > 0) candidates.push(this.allyCore);
      }
      for (let i = 0; i < this.minions.length; i++) {
        if (this.minions[i].team === enemyTeam && this.minions[i].hp > 0) candidates.push(this.minions[i]);
      }
      let best = null;
      let bestDist = 999999;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const d = this.distance(unit, c);
        const rangePad = c.type === 'tower' || c.type === 'core' ? 50 : 22;
        if (d > unit.attackRange + rangePad + 80) continue;
        let score = d;
        if (c.type === 'hero') score -= 16;
        if (c.type === 'minion') score += 8;
        if (score < bestDist) {
          bestDist = score;
          best = c;
        }
      }
      return best;
    },
    getNearestUnit(unit, targetTeam) {
      let best = null;
      let dist = 999999;
      if (targetTeam === 'ally' && this.player.hp > 0) {
        dist = this.distance(unit, this.player);
        best = this.player;
      }
      for (let i = 0; i < this.minions.length; i++) {
        const m = this.minions[i];
        if (m.team !== targetTeam || m.hp <= 0) continue;
        const d = this.distance(unit, m);
        if (d < dist) {
          dist = d;
          best = m;
        }
      }
      return best;
    },
    findTargetForStructure(structure) {
      const enemyTeam = structure.team === 'ally' ? 'enemy' : 'ally';
      const list = [];
      if (enemyTeam === 'ally' && this.player.hp > 0) list.push(this.player);
      if (enemyTeam === 'enemy' && this.enemyHero.hp > 0) list.push(this.enemyHero);
      for (let i = 0; i < this.minions.length; i++) {
        if (this.minions[i].team === enemyTeam && this.minions[i].hp > 0) list.push(this.minions[i]);
      }
      let target = null;
      let best = 999999;
      for (let i = 0; i < list.length; i++) {
        const d = this.distance(structure, list[i]);
        if (d <= structure.detectRange && d < best) {
          best = d;
          target = list[i];
        }
      }
      return target;
    },
    findProjectileHit(projectile) {
      const targets = [];
      if (projectile.team === 'ally') {
        if (this.enemyHero.hp > 0) targets.push(this.enemyHero);
        for (let i = 0; i < this.structures.length; i++) {
          if (this.structures[i].team === 'enemy' && this.structures[i].hp > 0) targets.push(this.structures[i]);
        }
        if (this.enemyCore.hp > 0) targets.push(this.enemyCore);
      } else {
        if (this.player.hp > 0) targets.push(this.player);
        for (let i = 0; i < this.structures.length; i++) {
          if (this.structures[i].team === 'ally' && this.structures[i].hp > 0) targets.push(this.structures[i]);
        }
        if (this.allyCore.hp > 0) targets.push(this.allyCore);
      }
      for (let i = 0; i < this.minions.length; i++) {
        if (this.minions[i].team !== projectile.team && this.minions[i].hp > 0) targets.push(this.minions[i]);
      }
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const r = (t.radius || 12) + projectile.radius;
        const dx = projectile.x - t.x;
        const dy = projectile.y - t.y;
        if (dx * dx + dy * dy <= r * r) return t;
      }
      return null;
    },
    getUnitsInRange(x, y, radius, enemyTeam) {
      const list = [];
      const addIf = (obj) => {
        if (!obj || obj.hp <= 0 || obj.team !== enemyTeam) return;
        const dx = obj.x - x;
        const dy = obj.y - y;
        if (dx * dx + dy * dy <= radius * radius) list.push(obj);
      };
      addIf(enemyTeam === 'enemy' ? this.enemyHero : this.player);
      addIf(enemyTeam === 'enemy' ? this.enemyCore : this.allyCore);
      for (let i = 0; i < this.structures.length; i++) addIf(this.structures[i]);
      for (let i = 0; i < this.minions.length; i++) addIf(this.minions[i]);
      return list;
    },
    addEffect(kind, x, y, color, size, life) {
      this.effects.push({
        kind,
        x,
        y,
        color,
        size,
        life,
        maxLife: life
      });
    },
    clamp(val, min, max) {
      return Math.max(min, Math.min(max, val));
    },
    normalize(x, y) {
      const len = Math.sqrt(x * x + y * y) || 1;
      return { x: x / len, y: y / len };
    },
    distance(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    },
    drawScene() {
      const ctx = this.ctx;
      if (!ctx) return;
      this.updateCamera();
      ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
      ctx.fillStyle = '#050912';
      ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
      ctx.save();
      ctx.translate(this.canvasWidth / 2, this.canvasHeight / 2);
      ctx.scale(this.viewScale, this.viewScale);
      ctx.translate(-this.cameraX, -this.cameraY);
      this.drawMap(ctx);
      this.drawStructures(ctx);
      this.drawMinions(ctx);
      this.drawHero(ctx, this.player, '#3ab8ff', '#163349');
      this.drawHero(ctx, this.enemyHero, '#ff5f8b', '#4f1b30');
      this.drawProjectiles(ctx);
      this.drawEffects(ctx);
      ctx.restore();
    },
    drawMap(ctx) {
      ctx.fillStyle = '#101a2d';
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      const grd = ctx.createLinearGradient(0, this.logicalHeight, this.logicalWidth, 0);
      grd.addColorStop(0, '#17314f');
      grd.addColorStop(0.5, '#173622');
      grd.addColorStop(1, '#3d2338');
      ctx.fillStyle = grd;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(18, 18, this.logicalWidth - 36, this.logicalHeight - 36);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#6db597';
      ctx.lineWidth = 28;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(110, 438);
      ctx.lineTo(246, 360);
      ctx.lineTo(438, 282);
      ctx.lineTo(642, 192);
      ctx.lineTo(852, 92);
      ctx.stroke();
      ctx.strokeStyle = '#20364f';
      ctx.lineWidth = 1;
      for (let x = 24; x < this.logicalWidth; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 24);
        ctx.lineTo(x, this.logicalHeight - 24);
        ctx.stroke();
      }
      for (let y = 24; y < this.logicalHeight; y += 48) {
        ctx.beginPath();
        ctx.moveTo(24, y);
        ctx.lineTo(this.logicalWidth - 24, y);
        ctx.stroke();
      }
      ctx.fillStyle = '#95d89e';
      for (let i = 0; i < 18; i++) {
        const px = 60 + (i * 47) % 820;
        const py = 50 + (i * 79) % 420;
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.arc(px, py, 18 + (i % 3) * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    drawStructures(ctx) {
      for (let i = 0; i < this.structures.length; i++) {
        const s = this.structures[i];
        if (s.hp <= 0) continue;
        ctx.fillStyle = s.team === 'ally' ? '#5ccaf5' : '#f26b90';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(s.x - 6, s.y - 14, 12, 28);
        this.drawHealthBar(ctx, s.x - 28, s.y - 34, 56, 6, this.percent(s.hp, s.maxHp), s.team === 'ally' ? '#52d5ff' : '#ff7b98');
      }
      this.drawCore(ctx, this.allyCore, '#53e2ff', '我');
      this.drawCore(ctx, this.enemyCore, '#ff759a', '敌');
    },
    drawCore(ctx, core, color, label) {
      if (core.hp <= 0) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(core.x, core.y - 34);
      ctx.lineTo(core.x + 32, core.y);
      ctx.lineTo(core.x, core.y + 34);
      ctx.lineTo(core.x - 32, core.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, core.x, core.y + 6);
      this.drawHealthBar(ctx, core.x - 34, core.y + 42, 68, 7, this.percent(core.hp, core.maxHp), color);
    },
    drawMinions(ctx) {
      for (let i = 0; i < this.minions.length; i++) {
        const m = this.minions[i];
        if (m.hp <= 0) continue;
        ctx.fillStyle = m.team === 'ally' ? '#83e7ff' : '#ff9fb4';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = m.role === 'caster' ? '#fce38a' : '#ffffff';
        ctx.beginPath();
        ctx.arc(m.x, m.y, Math.max(3, m.radius - 6), 0, Math.PI * 2);
        ctx.fill();
        this.drawHealthBar(ctx, m.x - 16, m.y - 20, 32, 4, this.percent(m.hp, m.maxHp), m.team === 'ally' ? '#52d5ff' : '#ff7b98');
      }
    },
    drawHero(ctx, hero, fill, outline) {
      if (!hero || hero.hp <= 0) return;
      ctx.fillStyle = outline;
      ctx.beginPath();
      ctx.arc(hero.x, hero.y, hero.radius + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(hero.x, hero.y, hero.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(hero.x, hero.y);
      ctx.lineTo(hero.x + hero.facingX * 18, hero.y + hero.facingY * 18);
      ctx.stroke();
      this.drawHealthBar(ctx, hero.x - 26, hero.y - 34, 52, 6, this.percent(hero.hp, hero.maxHp), fill);
      this.drawHealthBar(ctx, hero.x - 26, hero.y - 25, 52, 4, this.percent(hero.mana, hero.maxMana), '#6f8dff');
    },
    drawProjectiles(ctx) {
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    drawEffects(ctx) {
      for (let i = 0; i < this.effects.length; i++) {
        const fx = this.effects[i];
        const alpha = Math.max(0, fx.life / fx.maxLife);
        ctx.globalAlpha = alpha;
        if (fx.kind === 'pulse') {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, fx.size * (1 - alpha * 0.4), 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'spark') {
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, fx.size * alpha * 0.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.kind === 'text') {
          ctx.fillStyle = fx.color;
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('-' + fx.size, fx.x, fx.y - (1 - alpha) * 16);
        }
        ctx.globalAlpha = 1;
      }
    },
    drawHealthBar(ctx, x, y, width, height, percent, color) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(x, y, width, height);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width * (percent / 100), height);
    },
    goBack() {
      if (this.fallbackTimer) {
        clearTimeout(this.fallbackTimer);
        this.fallbackTimer = null;
      }
      this.stopLoop();
      if (this.$page && this.$page.finish) this.$page.finish();
    },
    onShow() {
      this.$nextTick(() => {
        this.fitCanvasToScreen();
        if (this.canvasReady) {
          this.drawScene();
        } else {
          this.setupCanvas();
        }
      });
    }
  }
};
</script>

<style scoped>
.game-page {
  width: 100%;
  height: 100%;
  background-color: #09111f;
  overflow: hidden;
}
.canvas-shell {
  width: 100%;
  height: 100%;
  position: relative;
}
.game-canvas {
  position: absolute;
  top: 0;
  left: 0;
  background-color: #0c1525;
}

/* 顶部状态 */
.hud-top {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  z-index: 999;
}
.hud-time {
  font-size: 18px;
  font-weight: bold;
  color: #ffffff;
}
.hud-gold {
  display: flex;
  flex-direction: row;
  align-items: center;
  background-color: rgba(0, 0, 0, 0.5);
  border-radius: 8px;
  padding: 2px 10px;
}
.gold-icon {
  font-size: 16px;
  color: #ffd700;
  margin-right: 4px;
}
.gold-text {
  color: #ffd700;
  font-size: 14px;
  font-weight: bold;
}

/* 血蓝条 */
.hud-player-bars {
  position: absolute;
  top: 48px;
  left: 12px;
  width: 200px;
  z-index: 999;
}
.bar-container {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin-bottom: 4px;
}
.bar-label {
  width: 28px;
  font-size: 11px;
  font-weight: bold;
  color: #ccc;
}
.bar-track {
  flex: 1;
  height: 8px;
  background-color: rgba(0,0,0,0.5);
  border-radius: 8px;
  margin: 0 4px;
  overflow: hidden;
}
.bar-track-thin {
  height: 5px;
}
.bar-fill {
  height: 100%;
  border-radius: 8px;
}
.bar-fill-hp { background-color: #33d07c; }
.bar-fill-mana { background-color: #5f7cff; }
.bar-fill-ally { background-color: #3ab8ff; }
.bar-fill-enemy { background-color: #ff6e92; }
.bar-num {
  font-size: 11px;
  color: #ddd;
  min-width: 50px;
}

/* 水晶条 */
.hud-core-bars {
  position: absolute;
  top: 90px;
  left: 12px;
  width: 200px;
  z-index: 999;
}
.core-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin-bottom: 4px;
}
.core-label {
  width: 28px;
  font-size: 11px;
  color: #aaa;
}

/* 技能 */
.skill-panel {
  position: absolute;
  bottom: 24px;
  right: 16px;
  display: flex;
  flex-direction: row;
  z-index: 999;
}
.skill-btn {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background-color: rgba(20, 20, 40, 0.85);
  border-width: 2px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: 8px;
}
.skill-btn-selected {
  border-color: #ffd36b;
  background-color: rgba(40, 30, 50, 0.9);
}
.skill-btn-cooling {
  opacity: 0.7;
  border-color: #777777;
}
.skill-icon {
  font-size: 18px;
  font-weight: bold;
  color: #fff;
}
.skill-cd {
  position: absolute;
  bottom: 4px;
  font-size: 11px;
  color: #ffd36b;
  font-weight: bold;
}

/* 操作按钮 */
.action-bar {
  position: absolute;
  bottom: 24px;
  left: 16px;
  display: flex;
  flex-direction: row;
  z-index: 999;
}
.action-btn {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background-color: rgba(10, 10, 25, 0.8);
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255,255,255,0.25);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 8px;
}
.action-btn-start { background-color: rgba(10, 132, 255, 0.8); }
.action-btn-pause { background-color: rgba(142, 111, 255, 0.8); }
.action-btn-home { background-color: rgba(46, 64, 87, 0.85); }
.btn-text {
  font-size: 16px;
  font-weight: bold;
  color: #fff;
}

/* 提示 */
.hud-tip {
  position: absolute;
  bottom: 90px;
  left: 12px;
  max-width: 280px;
  background-color: rgba(0,0,0,0.6);
  border-radius: 8px;
  padding: 4px 10px;
  z-index: 999;
}
.tip-text {
  color: #e0e0e0;
  font-size: 11px;
}

/* 弹窗 */
.overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(3, 8, 16, 0.7);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}
.overlay-card {
  width: 320px;
  padding: 20px;
  border-radius: 12px;
  background-color: rgba(15, 15, 35, 0.95);
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255,255,255,0.2);
  display: flex;
  flex-direction: column;
  align-items: center;
}
.overlay-title {
  color: #fff;
  font-size: 22px;
  font-weight: bold;
}
.overlay-desc {
  color: #b7c2d6;
  font-size: 12px;
  margin-top: 8px;
  line-height: 18px;
  text-align: center;
}
.overlay-actions {
  margin-top: 16px;
  display: flex;
  flex-direction: row;
  justify-content: center;
}
.action-btn-big {
  width: auto;
  height: auto;
  border-radius: 8px;
  padding: 8px 24px;
  background-color: #0a84ff;
  border-width: 0;
}
</style>