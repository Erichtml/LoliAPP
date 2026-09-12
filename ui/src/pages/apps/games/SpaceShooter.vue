<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '315px' }">
      <div class="game-canvas" @click.stop="onCanvasClick">
        <div v-for="(s, i) in stars" :key="'st'+i" class="star" :style="{ left: s.x+'px', top: s.y+'px', width: s.r+'px', height: s.r+'px' }"></div>
        <div class="player" :style="{ left: (px-27)+'px' }">
          <div class="player-body"></div>
          <div class="player-wing player-wing-l"></div>
          <div class="player-wing player-wing-r"></div>
        </div>
        <div v-for="(b, i) in bullets" :key="'b'+i" class="bullet" :style="{ left: (b.x-3)+'px', top: (b.y-10.5)+'px' }"></div>
        <div v-for="(e, i) in enemies" :key="'e'+i" class="enemy" :style="{ left: (e.x-27)+'px', top: (e.y-21)+'px' }"></div>
        <div v-for="(ex, i) in explosions" :key="'ex'+i" class="explosion" :style="{ left: (ex.x-21)+'px', top: (ex.y-21)+'px', opacity: ex.life/8 }"></div>
      </div>
      <div v-show="paused" class="hint-box" @click="togglePause"><text class="hint-t">已暂停</text></div>
      <div v-show="!running && !paused" class="hint-box" @click="onCanvasClick">
        <text class="hint-t">{{ over ? ('击毁'+score+'架  点击重来') : '点击开始' }}</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">点击战场移动+射击</text></div>
    </div>
  </div>
</template>

<script>
var FH=279;
function genStars(){var s=[];for(var i=0;i<40;i++)s.push({x:Math.random()*960,y:Math.random()*FH,r:1.5+Math.floor(Math.random()*3)});return s;}
export default {
  name:'SpaceShooterDiv',
  data(){return{px:480,targetX:480,bullets:[],enemies:[],explosions:[],stars:genStars(),score:0,lives:3,running:false,over:false,paused:false,started:false,frames:0,_animationId:null,_lastTime:0,_accumulator:0,_stepInterval:30,_tx:0,_ty:0,scale:1}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    getX(e){return e&&(e.clientX!==undefined)?e.clientX:(e&&e.changedTouches&&e.changedTouches[0]?e.changedTouches[0].clientX:(e&&e.touches&&e.touches[0]?e.touches[0].clientX:0));},
    onCanvasClick(e){
      if(!this.running&&!this.paused){this.start();return;}
      if(!this.running||this.paused)return;
      var rect = e.currentTarget.getBoundingClientRect();
      var x = this.getX(e) - rect.left;
      // Scale input back to virtual
      this.targetX=Math.max(27,Math.min(933, x / this.scale));
      this.fire();
    },
    goBack(e){if(e&&e.stopPropagation)e.stopPropagation();this.$emit('back');},
    togglePause(){
      if(this.paused){this.paused=false;this.running=true;this._lastTime=Date.now();this._accumulator=0;this.gameLoop();}
      else{if(this._animationId)cancelAnimationFrame(this._animationId);this.paused=true;this.running=false;}
    },
    start(){
      this.bullets=[];this.enemies=[];this.explosions=[];this.score=0;this.lives=3;this.frames=0;
      this.over=false;this.running=true;this.paused=false;this.started=true;this.stars=genStars();this.targetX=480;
      if(this._animationId)cancelAnimationFrame(this._animationId);
      this._lastTime=Date.now();this._accumulator=0;
      this.gameLoop();
    },
    fire(){if(!this.running||this.bullets.length>=12)return;this.bullets.push({x:this.px,y:FH-34.5,hit:false});},
    gameLoop(){
      var self=this;var now=Date.now();this._accumulator+=now-this._lastTime;this._lastTime=now;
      while(this._accumulator>=this._stepInterval){this.tick();this._accumulator-=this._stepInterval;}
      if(this.running&&!this.paused)this._animationId=requestAnimationFrame(function(){self.gameLoop();});
    },
    tick(){
      this.px+=(this.targetX-this.px)*0.25;
      this.frames++;
      for(var i=0;i<this.bullets.length;i++)this.bullets[i].y-=18;
      this.bullets=this.bullets.filter(function(b){return b.y>-15&&!b.hit;});
      if(this.frames%40===0&&this.enemies.length<8)this.enemies.push({x:Math.floor(Math.random()*855)+27,y:-30,vx:(Math.random()-0.5)*3,vy:1.5+Math.random()*1.5+this.score*0.015,hit:false});
      for(var j=0;j<this.enemies.length;j++){this.enemies[j].x+=this.enemies[j].vx;this.enemies[j].y+=this.enemies[j].vy;if(this.enemies[j].x<27)this.enemies[j].vx=Math.abs(this.enemies[j].vx);if(this.enemies[j].x>933)this.enemies[j].vx=-Math.abs(this.enemies[j].vx);}
      for(var bi=0;bi<this.bullets.length;bi++){for(var ei=0;ei<this.enemies.length;ei++){if(this.bullets[bi].hit||this.enemies[ei].hit)continue;if(Math.abs(this.bullets[bi].x-this.enemies[ei].x)<36&&Math.abs(this.bullets[bi].y-this.enemies[ei].y)<30){this.bullets[bi].hit=true;this.enemies[ei].hit=true;this.explosions.push({x:this.enemies[ei].x,y:this.enemies[ei].y,life:8});this.score++;this.$emit('score',this.score);}}}
      this.bullets=this.bullets.filter(function(b){return!b.hit;});this.enemies=this.enemies.filter(function(e){return!e.hit;});
      var dead=[];
      for(var k=0;k<this.enemies.length;k++){var en=this.enemies[k];if(en.y>FH){dead.push(k);this.lives--;if(this.lives<=0){this.running=false;this.over=true;return;}}else if(Math.abs(en.x-this.px)<36&&en.y>195){dead.push(k);this.lives--;if(this.lives<=0){this.running=false;this.over=true;return;}}}
      this.enemies=this.enemies.filter(function(_,i){return dead.indexOf(i)<0;});
      for(var l=0;l<this.explosions.length;l++)this.explosions[l].life--;
      this.explosions=this.explosions.filter(function(ex){return ex.life>0;});
      for(var si=0;si<this.stars.length;si++){this.stars[si].y+=0.75;if(this.stars[si].y>FH)this.stars[si].y=0;}
    },
    onShow(){
      this.updateScale();
      if(!this.running&&!this.over)this.start();
    }
  },
  beforeDestroy(){
    if(this._animationId)cancelAnimationFrame(this._animationId);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
};
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-canvas{width:960px;height:279px;background-color:#02040f;position:relative;overflow:hidden;border-radius: 12px;}
.star{position:absolute;background-color:#fff;}
.player{position:absolute;top:210px;width:54px;height:45px;}
.player-body{position:absolute;left:20px;top:0;width:15px;height:45px;background-color:#6366f1;}
.player-wing{position:absolute;top:21px;width:20px;height:14px;background-color:#818cf8;}
.player-wing-l{left:0;}
.player-wing-r{right:0;}
.bullet{position:absolute;width:6px;height:21px;background-color:#fde68a;}
.enemy{position:absolute;width:54px;height:42px;background-color:#ef4444;}
.explosion{position:absolute;width:42px;height:42px;border-radius: 20px;background-color:#f97316;}
.hint-box{position:absolute;top:83px;left:0;width:960px;align-items:center;}
.hint-t{color:#e0e7ff;font-size:21px;background-color:#1a1a3a;padding-left: 20px;padding-right: 20px;padding-top: 12px;padding-bottom: 12px;border-radius: 8px;}
.ctrl-row{height:36px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.game-canvas:active { opacity: 0.65; }
.hint-box:active { opacity: 0.65; }
</style>
