<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="game-container">
      <div class="info-row">
        <text class="info-t">{{ timeLeft }}秒</text>
        <text class="info-t">连击：{{ combo }}x</text>
        <text class="score-t">得分：{{ score }}</text>
      </div>
      <div class="game-board">
        <div v-for="(row, r) in holes" :key="'r'+r" class="board-row">
          <div v-for="(mole, c) in row" :key="'c'+c" class="hole" :class="mole?'hole-active':''" @click="whack(r,c)">
            <text v-show="mole" class="mole-t">●</text>
          </div>
        </div>
      </div>
      <div v-show="!running" class="start-area">
        <div class="btn-start" @click="start"><text class="btn-start-t">{{ started?'重新开始':'开始游戏' }}</text></div>
        <text v-if="started" class="final-t">最终：{{ score }}分</text>
      </div>
    </div>
    <div class="ctrl-row"><text class="ctrl-t">敲地鼠：快速点击冒出的地鼠</text></div>
  </div>
</div>
</template>

<script>
var GRID_SIZE=4;
export default {
  name:'WhackMoleDiv',
  data(){return{holes:[],timeLeft:20,score:0,combo:0,running:false,started:false,_mole:null,_timer:null,_timeouts:[],scale:1}},
  mounted(){this.updateScale();this.initHoles();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  methods:{
    initHoles(){this.holes=Array.from({length:GRID_SIZE},function(){return Array(GRID_SIZE).fill(false);});},
    start(){
      this.initHoles();this.timeLeft=20;this.score=0;this.combo=0;this.running=true;this.started=true;
      var self=this;clearInterval(this._mole);clearInterval(this._timer);
      this._mole=setInterval(function(){self.showMole();},350);
      this._timer=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){self.running=false;clearInterval(self._mole);clearInterval(self._timer);self.initHoles();}},1000);
    },
    showMole(){
      if(!this.running)return;
      var r,c,attempts=0;do{r=Math.floor(Math.random()*GRID_SIZE);c=Math.floor(Math.random()*GRID_SIZE);attempts++;}while(this.holes[r][c]&&attempts<40);
      this.holes[r][c]=true;
      var newHoles=[];for(var i=0;i<GRID_SIZE;i++){var row=[];for(var j=0;j<GRID_SIZE;j++)row.push(this.holes[i][j]);newHoles.push(row);}this.holes=newHoles;
      var self=this;
      var _tw=setTimeout(function(){if(!self.running)return;var wasWhacked=!self.holes[r][c];self.holes[r][c]=false;if(!wasWhacked)self.combo=0;var nh=[];for(var i=0;i<GRID_SIZE;i++){var row=[];for(var j=0;j<GRID_SIZE;j++)row.push(self.holes[i][j]);nh.push(row);}self.holes=nh;},300);self._timeouts.push(_tw);
    },
    whack(r,c){
      if(!this.running||!this.holes[r][c])return;
      this.holes[r][c]=false;this.combo++;this.score+=10*Math.min(this.combo,5);
      this.$emit('score',this.score);
      var newHoles=[];for(var i=0;i<GRID_SIZE;i++){var row=[];for(var j=0;j<GRID_SIZE;j++)row.push(this.holes[i][j]);newHoles.push(row);}this.holes=newHoles;
    },
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();this.initHoles();}
  },
  beforeDestroy(){
    clearInterval(this._mole);clearInterval(this._timer);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-container{flex:1;justify-content:center;align-items:center;}
.score-t{color:#4fc;font-size: 20px;margin-left: 12px;}
.info-row{flex-direction:row;margin-left: 12px;margin-right: 12px;margin-top: 4px;margin-bottom: 4px;align-items:center;}
.info-t{color:#f0c040;font-size:18px;margin-right: 16px;}
.game-board{background-color:#5d4037;border-radius:12px;padding: 8px;margin-left: 12px;margin-right: 12px;flex-direction:column;flex-shrink:0;}
.board-row{flex-direction:row;}
.hole{width:42px;height:42px;border-radius: 20px;background-color:#3e2723;border-width:3px;border-color:#4e342e;margin: 4px;justify-content:center;align-items:center;}
.hole-active{background-color:#a97c50;border-color:#f0c040;}
.mole-t{color:#1a0a00;font-size:24px;font-weight:bold;text-align:center;}
.start-area{flex-direction:row;margin-left: 12px;margin-right: 12px;margin-top: 8px;align-items:center;}
.btn-start{background-color:#7c3aed;border-radius:12px;padding-left: 36px;padding-right: 36px;height:42px;justify-content:center;align-items:center;}
.btn-start-t{color:#fff;font-size: 20px;font-weight:bold;}
.final-t{color:#fff;font-size: 20px;margin-left: 24px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.hole:active { opacity: 0.65; }
.btn-start:active { opacity: 0.65; }
</style>
