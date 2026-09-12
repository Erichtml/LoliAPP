<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <text class="subtitle">从起点到终点，避开障碍 (步数：{{ steps }})</text>
      <div class="game-board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell"
            :class="cellClass(r,c)"
            @click="moveTo(c-pc,r-pr)">
            <text class="cell-t">{{ cellIcon(r,c) }}</text>
          </div>
        </div>
      </div>
      <div class="control-area">
        <div class="btn-new" @click="init"><text class="btn-new-t">重新生成地图</text></div>
        <div class="dpad-row">
          <div class="dpad-btn" @click="move(-1,0)"><text class="dpad-t">←</text></div>
          <div class="dpad-btn" @click="move(0,-1)"><text class="dpad-t">↑</text></div>
          <div class="dpad-btn" @click="move(0,1)"><text class="dpad-t">↓</text></div>
          <div class="dpad-btn" @click="move(1,0)"><text class="dpad-t">→</text></div>
        </div>
      </div>
      <div v-if="won" class="msg-win"><text class="msg-win-t">★ 到达终点！{{ steps }}步</text></div>
      <div class="ctrl-row"><text class="ctrl-t">寻路：找到从起点到终点的路径</text></div>
    </div>
  </div>
</template>

<script>
var N=7;
export default {
  name:'PathFinderDiv',
  data(){return{sliderH:50,sliderV:50,_sliderLock:false,grid:[],pr:0,pc:0,er:N-1,ec:N-1,steps:0,won:false,score:0,_timeouts:[],scale:1}},
  mounted(){this.init();this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  methods:{
    init(){
      this.grid=Array.from({length:N},function(){return Array(N).fill(0);});
      for(var i=0;i<8;i++){var r=1+Math.floor(Math.random()*(N-2)),c=1+Math.floor(Math.random()*(N-2));this.grid[r][c]=1;}
      this.grid[0][0]=0;this.grid[N-1][N-1]=0;
      this.pr=0;this.pc=0;this.steps=0;this.won=false;
    },
    onSliderH(val){
      if(this._sliderLock)return;
      var v=Number(val);
      if(v<30){this._sliderLock=true;this.move(-1,0);var s=this;var _tid1=setTimeout(function(){s.sliderH=50;s._sliderLock=false;},300);this._timeouts.push(_tid1);}
      else if(v>70){this._sliderLock=true;this.move(1,0);var s=this;var _tid2=setTimeout(function(){s.sliderH=50;s._sliderLock=false;},300);this._timeouts.push(_tid2);}
    },
    onSliderV(val){
      if(this._sliderLock)return;
      var v=Number(val);
      if(v<30){this._sliderLock=true;this.move(0,-1);var s=this;var _tid3=setTimeout(function(){s.sliderV=50;s._sliderLock=false;},300);this._timeouts.push(_tid3);}
      else if(v>70){this._sliderLock=true;this.move(0,1);var s=this;var _tid4=setTimeout(function(){s.sliderV=50;s._sliderLock=false;},300);this._timeouts.push(_tid4);}
    },
    moveTo(dc,dr){
      if(Math.abs(dc)>1||Math.abs(dr)>1||(dc===0&&dr===0))return;
      this.move(dc,dr);
    },
    move(dc,dr){
      if(this.won)return;
      var nr=this.pr+dr,nc=this.pc+dc;
      if(nr<0||nr>=N||nc<0||nc>=N||this.grid[nr][nc]===1)return;
      this.pr=nr;this.pc=nc;this.steps++;
      if(this.pr===this.er&&this.pc===this.ec){this.won=true;this.score=Math.max(100-this.steps*2,10);this.$emit('score',this.score);}
      var newGrid=[];for(var i=0;i<N;i++){var row=[];for(var j=0;j<N;j++)row.push(this.grid[i][j]);newGrid.push(row);}this.grid=newGrid;
    },
    cellClass(r,c){
      if(r===this.pr&&c===this.pc)return'cell-player';
      if(r===this.er&&c===this.ec)return'cell-end';
      return this.grid[r][c]===1?'cell-wall':'cell-empty';
    },
    cellIcon(r,c){
      if(r===this.pr&&c===this.pc)return'☺';
      if(r===this.er&&c===this.ec)return'★';
      if(this.grid[r][c]===1)return'■';
      return'';
    },
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();this.init();}
  },
  beforeDestroy(){
    for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.subtitle{color:#aaa;font-size:18px;margin: 4px 0;text-align:center;}
.game-board{background-color:#1a3a1a;border-radius:12px;padding: 4px;margin: 12px;flex-direction:column;}
.board-row{flex-direction:row;}
.cell{width:33px;height:33px;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.cell-empty{background-color:#2d5a2d;}
.cell-wall{background-color:#3a5a3a;}
.cell-player{background-color:#558b2f;}
.cell-end{background-color:#f0c040;}
.cell-t{color:#fff;font-size:21px;text-align:center;}
.control-area{width:450px;margin-top: 4px;flex-direction:column;align-items:center;}
.btn-new{background-color:#558b2f;border-radius: 8px;height:33px;justify-content:center;align-items:center;margin-top: 8px;padding-left: 16px;padding-right: 16px;}
.dpad-row{flex-direction:row;justify-content:center;margin-top: 8px;flex-wrap:wrap;}
.dpad-btn{width:54px;height:42px;background-color:#2d5a2d;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.dpad-btn:active{opacity:0.7;}
.dpad-t{color:#8bc34a;font-size:24px;font-weight:bold;}
.btn-new-t{color:#fff;font-size: 16px;}
.msg-win{background-color:#27ae60;border-radius:12px;padding: 9px 30px;margin-top: 8px;}
.msg-win-t{color:#fff;font-size:21px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-new:active { opacity: 0.65; }
</style>
