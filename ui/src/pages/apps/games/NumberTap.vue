<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <text class="subtitle">按顺序点击 1 → {{ maxNum }} (⏱{{ timeLeft }}s)</text>
      <text class="next-t">下一个目标：{{ next }}</text>
      <div class="game-board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(num, c) in row" :key="'c'+c" class="cell"
            :class="clicked.indexOf(num)>=0?'cell-clicked':'cell-hidden'"
            @click="tap(num)">
            <text class="cell-t">{{ num }}</text>
          </div>
        </div>
      </div>
      <div v-show="!running" class="start-area">
        <div class="btn-start" @click="start"><text class="btn-start-t">{{ started?'重新开始':'开始游戏' }}</text></div>
      </div>
      <div v-show="won||timeLeft<=0&&started&&!running" :class="['msg-box',won?'msg-win':'msg-lose']">
        <text class="msg-t">{{ won?'★ 完成！得分：'+score:'时间到！目标是'+next }}</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">按序点击：以正确顺序点击数字</text></div>
    </div>
  </div>
</template>

<script>
var N=4,MAX=16;
export default {
  name:'NumberTapDiv',
  data(){return{grid:[],clicked:[],next:1,maxNum:MAX,timeLeft:60,running:false,started:false,won:false,score:0,_t:null,scale:1}},
  methods:{
    start(){
      var nums=[];for(var i=0;i<MAX;i++)nums.push(i+1);nums.sort(function(){return Math.random()-0.5;});
      this.grid=Array.from({length:N},function(_,r){return nums.slice(r*N,(r+1)*N);});
      this.clicked=[];this.next=1;this.timeLeft=60;this.running=true;this.started=true;this.won=false;this.score=0;
      var self=this;clearInterval(this._t);
      this._t=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){self.running=false;clearInterval(self._t);}},1000);
    },
    tap(num){
      if(!this.running||num!==this.next)return;
      this.clicked.push(num);this.next++;this.score+=10;
      if(this.next>MAX){this.won=true;this.running=false;clearInterval(this._t);this.score+=this.timeLeft*5;this.$emit('score',this.score);}
    },
    updateScale() {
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
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.subtitle{color:#aaa;font-size: 16px;margin: 4px;text-align:center;}
.next-t{color:#f0c040;font-size:18px;font-weight:bold;margin: 4px;text-align:center;}
.game-board{background-color:#1a1a2e;border-radius:12px;padding: 8px;margin: 12px;flex-direction:column;flex-shrink:0;}
.board-row{flex-direction:row;}
.cell{width:36px;height:36px;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.cell-hidden{background-color:#00695c;}
.cell-clicked{background-color:#27ae60;}
.cell-t{color:#fff;font-size: 20px;font-weight:bold;text-align:center;}
.start-area{margin: 4px;align-items:center;}
.btn-start{background-color:#00695c;border-radius:12px;padding: 12px 36px;justify-content:center;align-items:center;}
.btn-start-t{color:#fff;font-size: 20px;font-weight:bold;}
.msg-box{border-radius:12px;padding: 9px 30px;margin-top: 8px;justify-content:center;align-items:center;}
.msg-win{background-color:#27ae60;}
.msg-lose{background-color:#e74c3c;}
.msg-t{color:#fff;font-size:18px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.btn-start:active { opacity: 0.65; }
</style>
