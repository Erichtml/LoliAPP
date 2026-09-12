<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '420px' }">
      <div class="game-board" :style="{ width: boardW + 'px', height: boardH + 'px' }">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell" :class="cell?'cell-on':'cell-off'" @click="flip(r,c)">
            <text class="cell-t">{{ cell?'□':'■' }}</text>
          </div>
        </div>
      </div>
      <div class="btn-row">
        <div class="btn-easy" @click="init('easy')"><text class="btn-easy-t">简单 4×4</text></div>
        <div class="btn-hard" @click="init('hard')"><text class="btn-hard-t">挑战 5×5</text></div>
      </div>
      <div v-if="won" class="msg-win"><text class="msg-win-t">完成！共{{ moves }}步</text></div>
      <div class="ctrl-row"><text class="ctrl-t">点灯：让所有方块都亮起来</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'FlipPuzzleDiv',
  data(){return{grid:[],moves:0,won:false,score:0,N:4,boardW:0,boardH:0,scale:1}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.init('easy');
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = Math.min(2.0, rect.width / 360);
      });
    },
    init(diff){
      var n=diff==='hard'?5:4;
      this.N=n;this.moves=0;this.won=false;
      this.grid=Array.from({length:n},function(){return Array(n).fill(true)});
      for(var i=0;i<n*2;i++){var r=Math.floor(Math.random()*n),c=Math.floor(Math.random()*n);this.applyFlip(r,c);}
      var newGrid=[];for(var i=0;i<this.N;i++){var row=[];for(var j=0;j<this.N;j++)row.push(this.grid[i][j]);newGrid.push(row);}this.grid=newGrid;
      this.moves=0;
      this.boardW=n*54+12;this.boardH=n*54+12;
    },
    applyFlip(r,c){
      var self=this,N=this.N;
      [[0,0],[0,1],[0,-1],[1,0],[-1,0]].forEach(function(_p){
        var nr=r+_p[0],nc=c+_p[1];
        if(nr>=0&&nr<N&&nc>=0&&nc<N) self.grid[nr][nc]=!self.grid[nr][nc];
      });
    },
    flip(r,c){
      this.applyFlip(r,c);this.moves++;
      if(this.grid.every(function(row){return row.every(function(v){return v;});})){
        this.won=true;this.score=Math.max(0,500-this.moves*10);
        this.$emit('score',this.score);
      }
      var newGrid=[];
      for(var i=0;i<this.N;i++){var row=[];for(var j=0;j<this.N;j++)row.push(this.grid[i][j]);newGrid.push(row);}
      this.grid=newGrid;
    },
    onShow(){
      this.updateScale();
      this.init('easy');
    }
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
.game-board{background-color:#880e4f;border-radius: 12px;padding: 12px;margin: 16px;flex-direction:column;flex-shrink:0;justify-content:center;align-items:center;}
.board-row{flex-direction:row;}
.cell{width:48px;height:48px;border-radius:12px;margin: 8px;justify-content:center;align-items:center;border-width:3px;border-style:solid;}
.cell-on{background-color:#e91e63;border-color:#f48fb1;}
.cell-off{background-color:#4a0e2e;border-color:#880e4f;}
.cell-t{font-size:21px;font-weight:bold;text-align:center;color:#fff;}
.btn-row{flex-direction:row;margin: 12px;justify-content:center;}
.btn-easy{background-color:#880e4f;border-radius: 8px;padding: 10px 24px;margin: 0 8px;justify-content:center;align-items:center;}
.btn-easy:active{opacity:0.8;}
.btn-easy-t{color:#fff;font-size:18px;}
.btn-hard{background-color:#6a1b9a;border-radius: 8px;padding: 10px 24px;margin: 0 8px;justify-content:center;align-items:center;}
.btn-hard:active{opacity:0.8;}
.btn-hard-t{color:#fff;font-size:18px;}
.msg-win{background-color:#2e7d32;border-radius:12px;padding: 10px 30px;margin: 12px;}
.msg-win-t{color:#fff;font-size:21px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;margin-top: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
</style>
