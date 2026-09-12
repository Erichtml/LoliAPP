<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '316px' }">
      <div class="game-field" @click="running?jump():start()">
        <div v-for="r in rings" :key="r.id" class="ring">
          <div v-for="s in 4" :key="s" class="ring-seg"
            :style="{ top: (r.y - 45 + (s-1)*22.5) + 'px', left: (r.x - 45) + 'px', backgroundColor: colors[(s-1+r.offset)%4] }">
          </div>
        </div>
        <div class="ball" :style="{ left: (bx-12) + 'px', top: (by-12) + 'px', backgroundColor: colors[colorIdx] }"></div>
        <div v-show="!running" class="hint-box">
          <text class="hint-t">{{ dead?('得分 '+score+'  点击重来'):'点击跳跃开始' }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">变色冲刺：穿过相同颜色的障碍物</text></div>
    </div>
  </div>
</template>

<script>
var COLORS=['#ef4444','#3b82f6','#22c55e','#f59e0b'];
var FW=960,FH=276;
var uid=0;
export default {
  name:'ColorSwitchDiv',
  data(){return{bx:120,by:FH/2,vy:0,colorIdx:0,rings:[],score:0,running:false,dead:false,frames:0,colors:COLORS,scale:1,_t:null}},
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
    start(){
      this.bx=120;this.by=FH/2;this.vy=0;this.colorIdx=0;
      this.rings=[{id:uid++,x:300,y:FH/2,offset:0},{id:uid++,x:570,y:FH/2,offset:1},{id:uid++,x:840,y:FH/2,offset:2}];
      this.score=0;this.dead=false;this.frames=0;this.running=true;
      clearInterval(this._t);
      var self=this;
      this._t=setInterval(function(){self.tick();},25);
    },
    jump(){
      if(!this.running)return;
      this.vy=-10.5;
      this.colorIdx=(this.colorIdx+1)%4;
    },
    tick(){
      this.frames++;
      this.vy+=0.75;this.by+=this.vy;
      if(this.by<12){this.by=12;this.vy=Math.abs(this.vy)*0.6;}
      if(this.by>FH-12){this.die();return;}
      if(this.frames%8===0){for(var i=0;i<this.rings.length;i++) this.rings[i].offset=(this.rings[i].offset+1)%4;}
      for(var j=0;j<this.rings.length;j++){
        this.rings[j].x-=3.75;
        if(this.rings[j].x<-60){
          this.rings[j].x=FW+60;
          this.rings[j].y=60+Math.random()*(FH-120);
          this.rings[j].offset=Math.floor(Math.random()*4);
          this.score++;this.$emit('score',this.score);
        }
        var r=this.rings[j];
        if(Math.abs(this.bx-r.x)<57){
          for(var s=0;s<4;s++){
            var segTop=r.y-45+s*22.5,segBottom=segTop+18;
            if(this.by>=segTop&&this.by<=segBottom){
              if((s+r.offset)%4!==this.colorIdx){this.die();return;}
              break;
            }
          }
        }
      }
    },
    die(){clearInterval(this._t);this.running=false;this.dead=true;},
    onBack(){this.$emit('back')},
    onShow(){
      this.updateScale();
      if(!this.running&&!this.dead)this.start();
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
.game-field{width:960px;height:276px;background-color:#0f0f1a;border-radius: 12px;position:relative;overflow:hidden;}
.ring{position:absolute;top:0;left:0;width:100%;height:100%;}
.ring-seg{position:absolute;width:90px;height:18px;border-radius: 8px;opacity:0.9;}
.ball{position:absolute;width:24px;height:24px;border-radius:12px;}
.hint-box{position:absolute;top:0;left:0;width:960px;height:276px;background-color:rgba(0,0,0,0.7);justify-content:center;align-items:center;border-radius: 12px;}
.hint-t{color:#f59e0b;font-size:20px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.game-field:active { opacity: 0.65; }
</style>
