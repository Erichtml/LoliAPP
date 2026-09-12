<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div style="flex:1;justify-content:center;align-items:center;">
        <div class="field" @click="addBall">
        <div v-for="(b,i) in balls" :key="b.id"
          class="ball"
          :style="{position:'absolute',left:(b.x-b.r)+'px',top:(b.y-b.r)+'px',width:(b.r*2)+'px',height:(b.r*2)+'px',borderRadius:b.r+'px',backgroundColor:b.color}"
           @click="removeBallHandler(i,$event)">
        </div>
        <!-- 重力方向提示 -->
        <div class="grav-hint">
          <text class="grav-t">方向 {{ gravLabel }}</text>
        </div>
        <div v-show="balls.length===0" class="hint-box">
          <text class="hint-t">点击屏幕添加弹珠</text>
          <text class="hint-t2">点击弹珠删除</text>
        </div>
      </div>
      <div class="ctrl-row">
        <div class="cbtn" @click="grav='up'"><text class="ct">重力向上</text></div>
        <div class="cbtn" @click="grav='down'"><text class="ct">向下</text></div>
        <div class="cbtn" @click="grav='left'"><text class="ct">向左</text></div>
        <div class="cbtn" @click="grav='right'"><text class="ct">向右</text></div>
        <div class="cbtn" @click="togglePause"><text class="ct">{{ paused?'继续':'暂停' }}</text></div>
        <div class="cbtn clear-btn" @click="balls=[]"><text class="ct">清空</text></div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">重力球：倾斜控制小球到达目标</text></div>
    </div>
  </div>
</div>
</template>
<script>
var COLORS=['#ef4444','#f97316','#eab308','#22c55e','#3b82f6','#a855f7','#ec4899','#06b6d4'];
var FW=960,FH=276,uid=0;
export default{
  name:'Gravity',
  data(){return{balls:[],grav:'down',_t:null,paused:false,score:0,scale:1}},
  computed:{
    gravLabel:function(){return{up:'上',down:'下',left:'左',right:'右'}[this.grav]||'下';}
  },
  methods:{
    addBall(e){
      var r=18+Math.floor(Math.random()*18);
      var rect=e.currentTarget.getBoundingClientRect();
      var x=e.clientX-rect.left;
      var y=e.clientY-rect.top;
      this.balls.push({id:uid++,x:x,y:y,vx:(Math.random()-0.5)*6,vy:(Math.random()-0.5)*6,r:r,color:COLORS[Math.floor(Math.random()*COLORS.length)]});
      // 第一次添加球时才启动物理计时器（BUG-66）
      if(!this._t){var self=this;this._t=setInterval(function(){if(self.balls.length&&!self.paused)self.tick();},20);}
      this.score=this.balls.length;this.$emit('score',this.score);
    },
    togglePause(){this.paused=!this.paused;},
    removeBallHandler(i,e){if(e&&e.stopPropagation)e.stopPropagation();this.balls.splice(i,1);this.score=this.balls.length;this.$emit('score',this.score);},
    tick(){
      var g=0.4,restitution=0.75;
      for(var i=0;i<this.balls.length;i++){
        var b=this.balls[i];
        if(this.grav==='down')b.vy+=g;
        else if(this.grav==='up')b.vy-=g;
        else if(this.grav==='left')b.vx-=g;
        else if(this.grav==='right')b.vx+=g;
        b.x+=b.vx,b.y+=b.vy;
        // walls
        if(b.x-b.r<0){b.x=b.r,b.vx=-b.vx*restitution;}
        if(b.x+b.r>FW){b.x=FW-b.r,b.vx=-b.vx*restitution;}
        if(b.y-b.r<0){b.y=b.r,b.vy=-b.vy*restitution;}
        if(b.y+b.r>FH){b.y=FH-b.r,b.vy=-b.vy*restitution;}
        b.vx*=0.99,b.vy*=0.99;
      }
      // ball-ball collision
      for(var a=0;a<this.balls.length;a++){
        for(var bb=a+1;bb<this.balls.length;bb++){
          var ba=this.balls[a],bbb=this.balls[bb];
          var dx=bbb.x-ba.x,dy=bbb.y-ba.y,dist=Math.sqrt(dx*dx+dy*dy);
          var minD=ba.r+bbb.r;
          if(dist<minD&&dist>0){
            var nx=dx/dist,ny=dy/dist,overlap=(minD-dist)/2;
            ba.x-=nx*overlap,ba.y-=ny*overlap;
            bbb.x+=nx*overlap,bbb.y+=ny*overlap;
            var rv=(ba.vx-bbb.vx)*nx+(ba.vy-bbb.vy)*ny;
            if(rv>0){ba.vx-=rv*nx*restitution,ba.vy-=rv*ny*restitution,bbb.vx+=rv*nx*restitution,bbb.vy+=rv*ny*restitution;}
          }
        }
      }
      this.balls=this.balls.slice();
    },
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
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
    clearInterval(this._t);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
};
</script>
<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.field{width:960px;height:276px;overflow:hidden;background-color:#0c1a2e;position:relative;border-radius:12px;}
.ball{}
.ball:active{opacity:0.6;}
.grav-hint{position:absolute;top:6px;right:12px;}
.grav-t{color: #94a3b8;font-size:15px;}
.hint-box{position:absolute;top:75px;left:0;width:960px;align-items:center;flex-direction:column;}
.hint-t{color:#93c5fd;font-size: 20px;}
.hint-t2{color: #94a3b8;font-size: 16px;margin-top: 8px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.cbtn{width:87px;height:27px;background-color:#1e3a5f;border-radius: 4px;margin-left: 8px;justify-content:center;align-items:center;}
.cbtn:active{opacity:0.6;}
.clear-btn{background-color:#7f1d1d;width:66px;}
.ct{color:#60a5fa;font-size: 14px;font-weight:bold;}

/* auto-added press states */
.field:active { opacity: 0.65; }
.clear-btn:active { opacity: 0.65; }
</style>
