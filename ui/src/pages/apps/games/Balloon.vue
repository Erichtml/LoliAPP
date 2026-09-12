<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '936px', height: '310px' }">
      <div class="game-field" @click="onFieldClick">
        <div v-for="b in balloons" :key="b.id" class="balloon"
          :style="{ left: (b.x - b.r) + 'px', top: (b.y - b.r) + 'px', width: (b.r*2) + 'px', height: (b.r*2) + 'px', backgroundColor: b.color, borderRadius: b.r + 'px' }">
          <text class="balloon-pts">{{ b.pts }}</text>
        </div>
      </div>
      <div v-show="!running" class="hint-box">
        <text class="hint-t">{{ over?('得分 '+score):'点击气球得分' }}</text>
        <div class="start-btn" @click="start"><text class="start-t">{{ over?'重来':'开始' }}</text></div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">点击气球得分</text></div>
    </div>
  </div>
</template>

<script>
var COLORS=['#ef4444','#f97316','#eab308','#22c55e','#3b82f6','#a855f7','#ec4899'];
var uid=0;
export default {
  name:'BalloonDiv',
  data(){return{balloons:[],score:0,timeLeft:30,running:false,over:false,scale:1,_spawn:null,_anim:null,_timer:null}},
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
        this.scale = rect.width / 936;
      });
    },
    start(){
      this.balloons=[];this.score=0;this.timeLeft=30;this.over=false;this.running=true;
      clearInterval(this._spawn);clearInterval(this._anim);clearInterval(this._timer);
      var self=this;
      this._spawn=setInterval(function(){ self.addBalloon(); },800);
      this._anim=setInterval(function(){
        for(var i=0;i<self.balloons.length;i++) self.balloons[i].y-=self.balloons[i].spd;
        self.balloons=self.balloons.filter(function(b){return b.y>-90;});
      },50);
      this._timer=setInterval(function(){
        self.timeLeft--;
        if(self.timeLeft<=0){
          clearInterval(self._spawn);clearInterval(self._anim);clearInterval(self._timer);
          self.running=false;self.over=true;
        }
      },1000);
    },
    addBalloon(){
      var r=(22+Math.floor(Math.random()*16))*1.5;
      var pts=r<42?20:r<51?10:5;
      this.balloons.push({
        id:uid++,x:Math.floor(Math.random()*(936-r*2))+r,y:270,r:r,
        color:COLORS[Math.floor(Math.random()*COLORS.length)],
        spd:(1+Math.random()*1.5)*1.5,pts:pts
      });
    },
    onFieldClick(e){
      if(!this.running){this.start();return;}
      var rect = e.currentTarget.getBoundingClientRect();
      var x = ((e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0)) - rect.left) / this.scale;
      var y = ((e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 0)) - rect.top) / this.scale;

      for(var i=this.balloons.length-1;i>=0;i--){
        var b=this.balloons[i];
        var dx=x-b.x,dy=y-b.y;
        if(dx*dx+dy*dy<=b.r*b.r){
          this.score+=b.pts;
          this.balloons.splice(i,1);
          this.$emit('score',this.score);
          break;
        }
      }
    },
    onShow(){
      this.updateScale();
      if(!this.running&&!this.over)this.start();
    }
  },
  beforeDestroy(){
    clearInterval(this._spawn);clearInterval(this._anim);clearInterval(this._timer);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-field{width:936px;height:270px;background-color:#87CEEB;border-radius: 12px;position:relative;overflow:hidden;}
.balloon{position:absolute;justify-content:center;align-items:center;}
.balloon-pts{color:#fff;font-size:18px;font-weight:bold;text-align:center;}
.hint-box{position:absolute;top:0;left:0;width:936px;height:270px;background-color:rgba(0,0,0,0.7);justify-content:center;align-items:center;flex-direction:column;border-radius: 12px;}
.hint-t{color:#fff;font-size:24px;margin-bottom: 20px;}
.start-btn{background-color:#22c55e;border-radius:12px;padding-left: 44px;padding-right: 44px;height:54px;justify-content:center;align-items:center;}
.start-t{color:#fff;font-size:22px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:936px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.game-field:active { opacity: 0.65; }
.start-btn:active { opacity: 0.65; }
</style>
