<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '273px' }">
      <div class="field" @click="onFieldClick">
        <div class="divider"></div>
        <div class="paddle paddle-player" :style="{ top: (py-54)+'px' }"></div>
        <div class="paddle paddle-ai" :style="{ top: (ay-54)+'px' }"></div>
        <div class="ball" :style="{ left: (bx-10.5)+'px', top: (by-10.5)+'px' }"></div>
      </div>
      <div v-show="!running && !paused" class="start-hint" @click="onFieldClick">
        <text class="hint-t">{{ started ? '点击继续' : '点击开始' }}</text>
      </div>
      <div v-show="paused" class="start-hint"><text class="hint-t">已暂停</text></div>
      <div class="ctrl"><text class="ctrl-t">点击场地控制挡板上下</text></div>
    </div>
  </div>
</template>

<script>
var FW=960,FH=273,PADDLE_H=108;
export default {
  name:'PongDiv',
  data(){return{bx:480,by:136.5,vx:6,vy:4.5,py:136.5,targetPY:136.5,ay:136.5,pScore:0,aScore:0,running:false,started:false,paused:false,_animationId:null,_lastTime:0,_accumulator:0,_stepInterval:16,scale:1}},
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
    getY(e){return e&&(e.clientY!==undefined)?e.clientY:(e&&e.changedTouches&&e.changedTouches[0]?e.changedTouches[0].clientY:(e&&e.touches&&e.touches[0]?e.touches[0].clientY:0));},
    onFieldClick(e){
      if(!this.running){this.start_();return;}
      if(this.paused)return;
      var rect = e.currentTarget.getBoundingClientRect();
      var y = this.getY(e) - rect.top;
      // Scale input back to virtual
      this.targetPY=Math.max(54,Math.min(FH-54, y / this.scale));
    },
    goBack(e){if(e&&e.stopPropagation)e.stopPropagation();this.$emit('back');},
    togglePause(){
      if(this.paused){this.paused=false;this.running=true;this._lastTime=Date.now();this._accumulator=0;this.gameLoop();}
      else{if(this._animationId)cancelAnimationFrame(this._animationId);this.paused=true;this.running=false;}
    },
    start_(){this.running=true;this.started=true;this.paused=false;this.targetPY=this.py;if(this._animationId)cancelAnimationFrame(this._animationId);this._lastTime=Date.now();this._accumulator=0;this.gameLoop();},
    gameLoop(){
      var self=this;var now=Date.now();this._accumulator+=now-this._lastTime;this._lastTime=now;
      while(this._accumulator>=this._stepInterval){this.tick();this._accumulator-=this._stepInterval;}
      if(this.running&&!this.paused)this._animationId=requestAnimationFrame(function(){self.gameLoop();});
    },
    tick(){
      this.py+=(this.targetPY-this.py)*0.3;
      this.bx+=this.vx;this.by+=this.vy;
      if(this.by<10.5){this.by=10.5;this.vy=Math.abs(this.vy);}
      if(this.by>FH-10.5){this.by=FH-10.5;this.vy=-Math.abs(this.vy);}
      if(this.ay<this.by-7.5)this.ay=Math.min(this.ay+6,FH-54);else if(this.ay>this.by+7.5)this.ay=Math.max(this.ay-6,54);
      if(this.bx<=37.5&&this.bx>=27&&Math.abs(this.by-this.py)<64.5){this.bx=39;this.vx=Math.abs(this.vx);if(this.vx<12)this.vx=Math.min(12,this.vx*1.03);}
      if(this.bx>=921&&this.bx<=945&&Math.abs(this.by-this.ay)<64.5){this.bx=919.5;this.vx=-Math.abs(this.vx);}
      if(this.bx<0){this.aScore++;this.reset();}if(this.bx>FW){this.pScore++;this.$emit('score', this.pScore);this.reset();}
    },
    reset(){this.bx=480;this.by=136.5;this.vx=(this.vx<0?1:-1)*6;this.vy=(this.vy>0?1:-1)*4.5;},
    onShow(){
      this.updateScale();
      this.pScore=0;this.aScore=0;this.started=false;this.running=false;this.paused=false;this.reset();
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
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;overflow:hidden;position:relative;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.field{width:960px;height:273px;background-color:#07090f;position:relative;overflow:hidden;}
.divider{position:absolute;left:477px;top:0;width:6px;height:273px;background-color:#2c3e50;}
.paddle{position:absolute;width:12px;height:108px;}
.paddle-player{left:15px;background-color:#3498db;}
.paddle-ai{right:15px;background-color:#e74c3c;}
.ball{position:absolute;width:21px;height:21px;border-radius: 8px;background-color:#f39c12;}
.start-hint{position:absolute;top:75px;left:0;width:960px;align-items:center;}
.hint-t{color:#ecf0f1;font-size:24px;background-color:#1a1a3e;padding-left: 20px;padding-right: 20px;padding-top: 12px;padding-bottom: 12px;border-radius: 8px;}
.ctrl{height:30px;flex-direction:row;align-items:center;justify-content:center;background-color:#0a0d1a;flex-shrink:0;width:960px;}
.ctrl-t{color:#7f8c8d;font-size:15px;}

/* auto-added press states */
.field:active { opacity: 0.65; }
.start-hint:active { opacity: 0.65; }
</style>
