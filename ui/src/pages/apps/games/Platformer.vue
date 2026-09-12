<template>
  <div class="root" ref="root" @click="onFieldClick">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="game-field" @click="onFieldClick">
        <div v-for="(p, i) in platforms" :key="'p'+i" class="platform" :style="{ left: p.x+'px', top: p.y+'px', width: p.w+'px' }"></div>
        <div v-for="(c, i) in coins" :key="'c'+i" v-if="!c.collected" class="coin" :style="{ left: (c.x-7.5)+'px', top: (c.y-7.5)+'px' }"></div>
        <div class="player" :style="{ left: (px-15)+'px', top: py+'px' }"></div>
      </div>
      <div v-show="!running" class="hint-overlay">
        <text class="hint-t">{{ dead?('得分 '+score+'  点击重来'):'点击开始' }}</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">平台跳跃：控制角色越过障碍</text></div>
    </div>
  </div>
</template>

<script>
var FW=960,FH=273,PH=15;
function initPlatforms(){
  return [
    {x:0,y:258,w:300},{x:375,y:258,w:240},{x:690,y:258,w:270},
    {x:120,y:177,w:150},{x:420,y:162,w:135},{x:675,y:150,w:165},{x:900,y:177,w:60},
    {x:30,y:156,w:120},{x:300,y:144,w:150},{x:570,y:138,w:120},{x:810,y:141,w:120},
    {x:150,y:66,w:135},{x:450,y:57,w:150},{x:720,y:54,w:150},
    {x:300,y:54,w:120},{x:600,y:48,w:180}
  ];
}
function initCoins(plats){
  return plats.map(function(p){return{x:p.x+p.w/2-7.5,y:p.y-24,collected:false};});
}
export default {
  name:'PlatformerDiv',
  data(){return{px:100,targetPX:100,py:128,vx:0,vy:0,platforms:[],coins:[],score:0,running:false,dead:false,onGround:false,_t:null,_tx:0,_ty:0,scale:1}},
  methods:{
    getX(e){return e&&(e.clientX!==undefined)?e.clientX:(e&&e.changedTouches&&e.changedTouches[0]?e.changedTouches[0].clientX:(e&&e.touches&&e.touches[0]?e.touches[0].clientX:0));},
    onFieldClick(e){
      if(!this.running){this.start();return;}
      var rect = e.currentTarget.getBoundingClientRect();
      var x = this.getX(e) - rect.left;
      this.targetPX=Math.max(15,Math.min(FW-15,x));
      if(this.onGround)this.vy=-13.5;
    },
    goBack(e){if(e&&e.stopPropagation)e.stopPropagation();this.$emit('back');},
    start(){
      this.platforms=initPlatforms();this.coins=initCoins(this.platforms);
      this.px=150;this.targetPX=150;this.py=228;this.vx=0;this.vy=0;this.score=0;this.dead=false;this.running=true;
      var self=this;if(this._t)cancelAnimationFrame(this._t);
      (function loop(){if(!self.running||self.dead)return;self.tick();self._t=requestAnimationFrame(loop);})();
    },
    jump(){if(!this.running)return;if(this.onGround)this.vy=-13.5;},
    tick(){
      this.px+=(this.targetPX-this.px)*0.25;
      this.vy+=0.9;this.py+=this.vy;
      if(this.px<15)this.px=15;if(this.px>FW-15)this.px=FW-15;
      this.onGround=false;
      if(this.vy>0){for(var i=0;i<this.platforms.length;i++){var p=this.platforms[i];if(this.px-15<p.x+p.w&&this.px+15>p.x&&this.py+30>=p.y&&this.py+30<=p.y+PH+this.vy+1.5){this.py=p.y-30;this.vy=0;this.onGround=true;break;}}}
      for(var j=0;j<this.coins.length;j++){var c=this.coins[j];if(!c.collected&&Math.abs(this.px-c.x)<24&&Math.abs(this.py-c.y)<24){c.collected=true;this.score+=10;this.$emit('score',this.score);}}
      if(this.py>FH+30){this.dead=true;this.running=false;clearInterval(this._t);}
    },
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();}
  },
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  beforeDestroy(){
    if(this._t)cancelAnimationFrame(this._t);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-field{width:960px;height:273px;background-color:#0a0f1e;position:relative;overflow:hidden;}
.platform{position:absolute;height:15px;background-color:#22c55e;}
.coin{position:absolute;width:15px;height:15px;border-radius: 8px;background-color:#fbbf24;}
.player{position:absolute;width:30px;height:30px;background-color:#38bdf8;}
.hint-overlay{position:absolute;top:90px;left:0;width:960px;align-items:center;}
.hint-t{color:#e2e8f0;font-size: 20px;background-color:#2a2a2a;padding: 9px 21px;border-radius: 8px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.root:active { opacity: 0.65; }
.game-field:active { opacity: 0.65; }
</style>
