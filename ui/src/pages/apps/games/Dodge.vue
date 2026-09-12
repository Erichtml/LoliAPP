<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '276px' }">
      <div class="game-field" @click="onFieldClick">
        <div class="ground"></div>
        <div v-for="o in obs" :key="o.id" class="obstacle" :style="{ left: o.x + 'px', bottom: '30px', height: o.h + 'px' }"></div>
        <div v-for="to in topObs" :key="to.id" class="obstacle-top" :style="{ left: to.x + 'px', top: '0px', height: to.h + 'px' }"></div>
        <div class="player" :style="{ left: px + 'px', bottom: (FH - py) + 'px' }"></div>
      </div>
      <div v-show="!running" class="hint-overlay" @click="onFieldClick">
        <text class="hint-t">{{ died?('得分 '+score+'  点击重来'):'点击开始  点击跳跃' }}</text>
      </div>
    </div>
  </div>
</template>

<script>
var FW=960,FH=276;
var uid=0;
export default {
  name:'DodgeDiv',
  data(){return{px:90,targetPX:90,py:30,vy:0,obs:[],topObs:[],score:0,running:false,died:false,frames:0,_t:null,FH:FH,scale:1}},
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
    onFieldClick(e){
      if(!this.running){this.start();return;}
      var rect = e.currentTarget.getBoundingClientRect();
      var x = (e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0)) - rect.left;
      // Scale input back to virtual
      this.targetPX=Math.max(0,Math.min(930, x / this.scale));
      if(this.py<=31.5)this.vy=18;
    },
    goBack(e){if(e&&e.stopPropagation)e.stopPropagation();this.$emit('back');},
    start(){
      this.py=30;this.vy=0;this.obs=[];this.topObs=[];
      this.score=0;this.died=false;this.frames=0;this.running=true;this.targetPX=this.px;
      var self=this;clearInterval(this._t);
      this._t=setInterval(function(){self.tick();},25);
    },
    tick(){
      this.px+=(this.targetPX-this.px)*0.3;
      this.vy-=(0.8*1.5);this.py+=this.vy;
      if(this.py<30){this.py=30;this.vy=0;}
      if(this.py>FH*1.05){this.die();return;}
      this.frames++;
      if(this.frames%80===0)this.obs.push({id:uid++,x:960,h:(30+Math.floor(Math.random()*50))*1.5});
      if(this.frames%120===0&&this.score>5)this.topObs.push({id:uid++,x:960,h:(20+Math.floor(Math.random()*40))*1.5});
      var spd=(3+Math.floor(this.score/10)*0.5)*1.5;
      for(var i=0;i<this.obs.length;i++)this.obs[i].x-=spd;
      for(var j=0;j<this.topObs.length;j++)this.topObs[j].x-=spd;
      this.obs=this.obs.filter(function(o){return o.x>-45;});
      this.topObs=this.topObs.filter(function(o){return o.x>-45;});
      var px1=this.px,px2=this.px+30,pTop=this.py-30,pBot=this.py;
      for(var k=0;k<this.obs.length;k++){var o=this.obs[k];if(o.x<px2&&o.x+36>px1&&pTop<FH-30&&pBot>FH-30-o.h){this.die();return;}}
      for(var l=0;l<this.topObs.length;l++){var to=this.topObs[l];if(to.x<px2&&to.x+36>px1&&pTop<to.h&&pBot>0){this.die();return;}}
      if(this.frames%20===0){this.score++;this.$emit('score',this.score);}
    },
    die(){this.running=false;this.died=true;clearInterval(this._t);},
    onShow(){
      this.updateScale();
      if(!this.running&&!this.died)this.start();
    }
  },
  beforeDestroy(){
    clearInterval(this._t);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-field{width:960px;height:276px;background-color:#1a1a2e;position:relative;overflow:hidden;border-radius:12px;}
.ground{position:absolute;bottom:0;left:0;width:960px;height:30px;background-color:#3a5a3a;}
.obstacle{position:absolute;width:36px;background-color:#e74c3c;}
.obstacle-top{position:absolute;width:36px;background-color:#e74c3c;}
.player{position:absolute;width:30px;height:30px;background-color:#3498db;}
.hint-overlay{position:absolute;top:90px;left:0;width:960px;align-items:center;}
.hint-t{color:#e2e8f0;font-size:20px;background-color:#2a2a2a;padding: 9px 21px;border-radius: 8px;}

/* auto-added press states */
.game-field:active { opacity: 0.65; }
.hint-overlay:active { opacity: 0.65; }
</style>
