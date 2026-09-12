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
          <div v-for="(mole, c) in row" :key="'c'+c" class="hole" @click="whack(r,c)">
            <div class="hole-inner" :class="mole?'mole-active':''"></div>
          </div>
        </div>
      </div>
      <div v-show="!running" class="start-area">
        <div class="btn-start" @click="start"><text class="btn-start-t">{{ started?'重新开始':'开始游戏' }}</text></div>
      </div>
      <div v-if="started&&!running" class="final-score"><text class="final-t">最终得分：{{ score }}分</text></div>
    </div>
    <div class="ctrl-row"><text class="ctrl-t">打地鼠：点击冒出的地鼠得分</text></div>
  </div>
</div>
</template>

<script>
export default {
  name:'WhackAMoleDiv',
  data(){return{holes:Array.from({length:3},function(){return Array(3).fill(false);}),timeLeft:30,score:0,combo:0,running:false,started:false,moleTimer:null,exitTimer:null,_timeouts:[],scale:1}},
  methods:{
    start(){
      this.holes=Array.from({length:3},function(){return Array(3).fill(false);});
      this.timeLeft=30;this.score=0;this.combo=0;this.running=true;this.started=true;
      if(this.moleTimer)clearInterval(this.moleTimer);if(this.exitTimer)clearInterval(this.exitTimer);
      var self=this;
      this.moleTimer=setInterval(function(){self.showMole();},600);
      this.exitTimer=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){self.running=false;clearInterval(self.moleTimer);clearInterval(self.exitTimer);self.holes=Array.from({length:3},function(){return Array(3).fill(false);});}},1000);
    },
    showMole(){
      var r,c,attempts=0;do{r=Math.floor(Math.random()*3);c=Math.floor(Math.random()*3);attempts++;}while(this.holes[r][c]&&attempts<20);
      this.holes[r][c]=true;
      var newHoles=[];for(var i=0;i<3;i++){var row=[];for(var j=0;j<3;j++)row.push(this.holes[i][j]);newHoles.push(row);}this.holes=newHoles;
      var self=this;
      var _tw=setTimeout(function(){if(!self.running)return;var wasWhacked=!self.holes[r][c];self.holes[r][c]=false;if(!wasWhacked)self.combo=0;var nh=[];for(var i=0;i<3;i++){var row=[];for(var j=0;j<3;j++)row.push(self.holes[i][j]);nh.push(row);}self.holes=nh;},500);self._timeouts.push(_tw);
    },
    whack(r,c){
      if(!this.running||!this.holes[r][c])return;
      this.holes[r][c]=false;this.combo++;this.score+=10*Math.min(this.combo,5);
      this.$emit('score',this.score);
      var newHoles=[];for(var i=0;i<3;i++){var row=[];for(var j=0;j<3;j++)row.push(this.holes[i][j]);newHoles.push(row);}this.holes=newHoles;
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
    if(this.moleTimer)clearInterval(this.moleTimer);if(this.exitTimer)clearInterval(this.exitTimer);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);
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
.score-t{color:#4fc;font-size:20px;margin-left: 12px;}
.info-row{flex-direction:row;margin: 4px 12px;align-items:center;}
.info-t{color:#f0c040;font-size:20px;margin-right: 12px;}
.game-board{background-color:#5d4037;border-radius:12px;margin-left: 12px;margin-right: 12px;flex-direction:column;padding: 12px;}
.board-row{flex-direction:row;}
.hole{width:75px;height:75px;margin: 4px;justify-content:center;align-items:center;}
.hole-inner{width:60px;height:60px;border-radius:30px;background-color:#3e2723;border-width:3px;border-color:#4e342e;}
.mole-active{background-color:#8d6e63;border-color:#8d6e63;}
.start-area{margin: 8px;align-items:center;}
.btn-start{background-color:#795548;border-radius:12px;padding-left: 44px;padding-right: 44px;height:42px;justify-content:center;align-items:center;}
.btn-start-t{color:#fff;font-size:21px;font-weight:bold;}
.final-score{background-color:#5d4037;border-radius:12px;padding-left: 32px;padding-right: 32px;height:36px;justify-content:center;align-items:center;margin-left: 12px;margin-right: 12px;margin-top: 8px;}
.final-t{color:#fff;font-size:21px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.hole:active { opacity: 0.65; }
.btn-start:active { opacity: 0.65; }
</style>
