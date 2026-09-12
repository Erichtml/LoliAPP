<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="game-board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell" :class="cell?'cell-on':'cell-off'" @click="toggle(r,c)">
            <text class="cell-t">{{ cell?'●':'○' }}</text>
          </div>
        </div>
      </div>
      <div class="btn-row">
        <div class="btn-reset" @click="init"><text class="btn-reset-t">重置</text></div>
        <div class="btn-random" @click="randomize"><text class="btn-random-t">随机</text></div>
        <text class="moves-t">步数：{{ moves }}</text>
        <text v-if="won" class="msg-win">全灭！{{ moves }}步</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">灭灯：点击格子翻转周围，全灭即胜利</text></div>
    </div>
  </div>
</template>

<script>
var N=5;
export default {
  name:'LightsOutDiv',
  data(){return{grid:[],moves:0,won:false,score:0,scale:1}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.randomize();
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = Math.min(2.0, rect.width / 360);
      });
    },
    init(){this.grid=Array.from({length:N},function(){return Array(N).fill(false);});this.moves=0;this.won=false;},
    randomize(){
      this.init();
      for(var i=0;i<10;i++){var r=Math.floor(Math.random()*N),c=Math.floor(Math.random()*N);this.applyToggle(r,c);}
      this.moves=0;this.won=false;
    },
    applyToggle(r,c){
      var self=this;
      [[0,0],[0,1],[0,-1],[1,0],[-1,0]].forEach(function(_p){
        var nr=r+_p[0],nc=c+_p[1];
        if(nr>=0&&nr<N&&nc>=0&&nc<N) self.grid[nr][nc]=!self.grid[nr][nc];
      });
    },
    toggle(r,c){
      this.applyToggle(r,c);this.moves++;
      if(this.grid.every(function(row){return row.every(function(v){return !v;});})){
        this.won=true;this.score=Math.max(0,500-this.moves*10);this.$emit('score',this.score);
      }
      var newGrid=[];
      for(var i=0;i<N;i++){var row=[];for(var j=0;j<N;j++)row.push(this.grid[i][j]);newGrid.push(row);}
      this.grid=newGrid;
    },
    onRootClick(){},
    onShow(){this.updateScale();this.randomize();}
  },
  beforeDestroy(){
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;align-items:center;}
.game-board{background-color:#212121;border-radius:12px;padding: 12px;margin: 12px;flex-direction:column;flex-shrink:0;align-self:center;}
.board-row{flex-direction:row;}
.cell{width:48px;height:48px;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.cell-on{background-color:#f1c40f;}
.cell-off{background-color:#424242;}
.cell-t{font-size:24px;text-align:center;}
.btn-row{flex-direction:row;margin: 8px;align-items:center;justify-content:center;}
.btn-reset{background-color:#616161;border-radius: 8px;padding: 9px 24px;height:33px;justify-content:center;align-items:center;margin-right: 8px;}
.btn-reset-t{color:#fff;font-size:18px;}
.btn-random{background-color:#b7950b;border-radius: 8px;padding: 9px 24px;height:33px;justify-content:center;align-items:center;margin-right: 8px;}
.btn-random-t{color:#fff;font-size:18px;}
.moves-t{color:#4fc;font-size: 20px;}
.msg-win{color:#f0c040;font-size:18px;font-weight:bold;margin-left: 16px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-reset:active { opacity: 0.65; }
.btn-random:active { opacity: 0.65; }
</style>
