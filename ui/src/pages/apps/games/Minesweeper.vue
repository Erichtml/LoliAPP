<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '390px' }">
      <div class="main">
        <div class="board" :style="{ width: (cols*36+9) + 'px', height: (rows*36+9) + 'px' }">
          <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
            <div v-for="(cell, c) in row" :key="'c'+c" class="cell"
              :class="cell.revealed?(cell.mine?'cell-mine':'cell-revealed'):(cell.flagged?'cell-flagged':'cell-hidden')"
              @click="tap(r,c)">
              <text class="cell-t" :style="{ color: numColor(cell.count) }">{{ cellText(cell) }}</text>
            </div>
          </div>
        </div>
        <div class="control-panel">
          <text class="mines-t">剩余雷数：{{ minesLeft }}</text>
          <div :class="['mode-btn',flagMode?'flag-mode':'dig-mode']" @click="if(!gameOver)flagMode=!flagMode">
            <text class="mode-t">{{ flagMode?'[F] 插旗模式':'[D] 挖雷模式' }}</text>
          </div>
          <div class="diff-row">
            <div class="btn-diff" @click="init(8,8,8)"><text class="btn-diff-t">初级</text></div>
            <div class="btn-diff btn-diff-medium" @click="init(10,9,15)"><text class="btn-diff-t">中级</text></div>
            <div class="btn-diff btn-diff-hard" @click="init(10,10,20)"><text class="btn-diff-t">困难</text></div>
          </div>
          <text v-show="won" class="msg-won">★ 扫雷成功!</text>
          <text v-show="gameOver" class="msg-lose">[!] 踩雷了!</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
var NC=['','#3498db','#27ae60','#e74c3c','#8e44ad','#922b21','#1abc9c','#34495e','#7f8c8d'];
export default {
  name:'MinesweeperDiv',
  data(){return{grid:[],rows:9,cols:9,mines:10,minesLeft:10,flagMode:false,gameOver:false,won:false,started:false,score:0,scale:1}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.init(8,8,8);
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    init(r,c,m){
      this.rows=r;this.cols=c;this.mines=m;this.minesLeft=m;
      this.gameOver=false;this.won=false;this.started=false;
      this.grid=Array.from({length:r},function(){return Array.from({length:c},function(){return{mine:false,revealed:false,flagged:false,count:0};});});
    },
    placeMines(sr,sc){
      var placed=0;
      while(placed<this.mines){
        var r=Math.floor(Math.random()*this.rows),c=Math.floor(Math.random()*this.cols);
        if(!this.grid[r][c].mine&&!(Math.abs(r-sr)<=1&&Math.abs(c-sc)<=1)){this.grid[r][c].mine=true;placed++;}
      }
      for(var r=0;r<this.rows;r++){for(var c=0;c<this.cols;c++){
        if(this.grid[r][c].mine)continue;
        var cnt=0;
        for(var dr=-1;dr<=1;dr++){for(var dc=-1;dc<=1;dc++){var nr=r+dr,nc=c+dc;if(nr>=0&&nr<this.rows&&nc>=0&&nc<this.cols&&this.grid[nr][nc].mine)cnt++;}}
        this.grid[r][c].count=cnt;
      }}
    },
    tap(r,c){
      if(this.gameOver||this.won)return;
      var cell=this.grid[r][c];
      if(!this.started){this.placeMines(r,c);this.started=true;}
      if(this.flagMode){if(!cell.revealed){cell.flagged=!cell.flagged;this.minesLeft+=cell.flagged?-1:1;this.grid=this.grid.map(function(row){return row.slice();});}return;}
      if(cell.flagged||cell.revealed)return;
      if(cell.mine){this.grid.forEach(function(row){row.forEach(function(cl){if(cl.mine)cl.revealed=true;});});this.gameOver=true;this.minesLeft=0;this.grid=this.grid.map(function(row){return row.slice();});return;}
      this.reveal(r,c);this.checkWin();
      var newGrid=[];for(var i=0;i<this.rows;i++){var row=[];for(var j=0;j<this.cols;j++)row.push(Object.assign({},this.grid[i][j]));newGrid.push(row);}this.grid=newGrid;
    },
    reveal(r,c){
      var queue=[[r,c]],self=this;
      while(queue.length>0){
        var cur=queue.shift(),cr=cur[0],cc=cur[1],cell=self.grid[cr][cc];
        if(cell.revealed||cell.flagged||cell.mine)continue;
        cell.revealed=true;
        if(cell.count===0){for(var dr=-1;dr<=1;dr++){for(var dc=-1;dc<=1;dc++){var nr=cr+dr,nc=cc+dc;if(nr>=0&&nr<self.rows&&nc>=0&&nc<self.cols){var ncell=self.grid[nr][nc];if(!ncell.revealed&&!ncell.flagged&&!ncell.mine)queue.push([nr,nc]);}}}}
      }
    },
    checkWin(){
      var unrev=0;this.grid.forEach(function(row){row.forEach(function(c){if(!c.revealed&&!c.mine)unrev++;});});
      if(unrev===0){this.won=true;this.score=this.mines*10;this.$emit('score',this.score);}
    },
    cellText(cell){
      if(!cell.revealed)return cell.flagged?'F':'';
      if(cell.mine)return'X';
      return cell.count>0?cell.count:'';
    },
    numColor(n){return NC[n]||'#fff';},
    onRootClick(){},
    onShow(){
      this.updateScale();
      this.init(8,8,8);
    }
  },
  beforeDestroy() {
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.main{width:960px;height:390px;flex-direction:row;justify-content:center;align-items:center;background-color:#0f0f23;border-radius:12px;padding: 12px;}
.board{background-color:#2c3e50;flex-direction:column;padding: 4px;margin-right: 12px;border-radius: 8px;}
.board-row{flex-direction:row;}
.cell{width:33px;height:33px;margin: 4px;justify-content:center;align-items:center;border-radius: 4px;}
.cell-hidden{background-color:#95a5a6;}
.cell-revealed{background-color:#2c3e50;}
.cell-mine{background-color:#e74c3c;}
.cell-flagged{background-color:#e67e22;}
.cell-t{font-size: 20px;font-weight:bold;text-align:center;}
.control-panel{width:240px;background-color:#0a0a18;padding: 8px;flex-direction:column;justify-content:center;align-items:center;border-radius:12px;}
.mode-btn{border-radius: 8px;padding-left: 20px;padding-right: 20px;height:39px;justify-content:center;align-items:center;margin-bottom: 8px;}
.mode-t{color:#fff;font-size:18px;}
.flag-mode{background-color:#e74c3c;}
.dig-mode{background-color:#2980b9;}
.mines-t{color:#4fc;font-size: 20px;margin-bottom: 12px;}
.diff-row{flex-direction:row;justify-content:center;margin-bottom: 8px;}
.btn-diff{background-color:#2980b9;border-radius: 8px;padding-left: 12px;padding-right: 12px;height:30px;justify-content:center;align-items:center;margin: 4px;}
.btn-diff-t{color:#fff;font-size:15px;}
.btn-diff-medium{background-color:#e67e22;}
.btn-diff-hard{background-color:#e74c3c;}
.msg-won{color:#27ae60;font-size:18px;font-weight:bold;}
.msg-lose{color:#e74c3c;font-size:18px;font-weight:bold;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.mode-btn:active { opacity: 0.65; }
.flag-mode:active { opacity: 0.65; }
.dig-mode:active { opacity: 0.65; }
.btn-diff:active { opacity: 0.65; }
.btn-diff-medium:active { opacity: 0.65; }
.btn-diff-hard:active { opacity: 0.65; }
</style>
