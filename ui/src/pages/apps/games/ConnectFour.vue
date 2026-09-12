<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '651px', height: '336px' }">
      <div class="game-board">
        <div v-for="(row, r) in board" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell" @click.stop="drop(c)">
            <div v-if="cell===1" class="disc disc-red"></div>
            <div v-else-if="cell===2" class="disc disc-yellow"></div>
            <div v-else class="disc disc-empty"></div>
          </div>
        </div>
      </div>
      <div class="status-bar">
        <text class="status-t" v-show="!winner" :style="{color:turn===1?'#e74c3c':'#f1c40f'}">{{ turn===1?'[红] 你的回合':'[黄] AI 思考...' }}</text>
        <text class="status-t-winner" v-show="winner">{{ winner===1?'你赢了!':winner===3?'平局':'AI 赢了' }}</text>
        <div class="btn-reset" @click.stop="init"><text class="btn-txt">重来</text></div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">四子棋：横竖斜连成四子即获胜</text></div>
    </div>
  </div>
</template>

<script>
var COLS=7,ROWS=6;
export default {
  name:'ConnectFourDiv',
  data(){return{board:[],turn:1,winner:null,scale:1,_timeouts:[]}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.init();
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 651;
      });
    },
    init(){
      while(this._timeouts.length)clearTimeout(this._timeouts.pop());
      this.board=Array.from({length:ROWS},function(){return Array(COLS).fill(0);});
      this.turn=1;this.winner=null;
    },
    setCell(r,c,val){
      var b=this.board.map(function(row){return row.slice();});
      b[r][c]=val;
      this.board=b;
    },
    drop(c){
      if(this.winner||this.turn!==1)return;
      var r=this.getRow(c);
      if(r<0)return;
      this.setCell(r,c,1);
      if(this.check(1)){this.winner=1;return;}
      if(this.board[0].every(function(v){return v;})){this.winner=3;return;}
      this.turn=2;
      var self=this;
      var _tid=setTimeout(function(){self.aiMove();},400);this._timeouts.push(_tid);
    },
    getRow(c){for(var r=ROWS-1;r>=0;r--){if(!this.board[r][c])return r;}return -1;},
    aiMove(){
      var best=-1,bestVal=-99,c,r;
      for(c=0;c<COLS;c++){
        r=this.getRow(c);if(r<0)continue;
        var sim=this.board.map(function(row){return row.slice();});
        sim[r][c]=2;if(this._check(2,sim)){this._doDrop(c,2);return;}
        sim[r][c]=1;var block=this._check(1,sim);
        var v=block?10:(3-Math.abs(c-3));
        if(v>bestVal){bestVal=v;best=c;}
      }
      if(best>=0){this._doDrop(best,2);}
      this.turn=1;
    },
    _doDrop(c,p){
      var r=this.getRow(c);if(r<0)return;
      var b=this.board.map(function(row){return row.slice();});
      b[r][c]=p;this.board=b;
      if(this.check(p)){this.winner=p;return;}
      if(this.board[0].every(function(v){return v;})){this.winner=3;}
    },
    _check(p,b){
      for(var r=0;r<ROWS;r++){for(var c=0;c<COLS;c++){
        if(c<=3&&[0,1,2,3].every(function(i){return b[r][c+i]===p;}))return true;
        if(r<=2&&[0,1,2,3].every(function(i){return b[r+i][c]===p;}))return true;
        if(r<=2&&c<=3&&[0,1,2,3].every(function(i){return b[r+i][c+i]===p;}))return true;
        if(r<=2&&c>=3&&[0,1,2,3].every(function(i){return b[r+i][c-i]===p;}))return true;
      }}
      return false;
    },
    check(p){
      var b=this.board;
      for(var r=0;r<ROWS;r++){for(var c=0;c<COLS;c++){
        if(c<=3&&[0,1,2,3].every(function(i){return b[r][c+i]===p;}))return true;
        if(r<=2&&[0,1,2,3].every(function(i){return b[r+i][c]===p;}))return true;
        if(r<=2&&c<=3&&[0,1,2,3].every(function(i){return b[r+i][c+i]===p;}))return true;
        if(r<=2&&c>=3&&[0,1,2,3].every(function(i){return b[r+i][c-i]===p;}))return true;
      }}
      return false;
    },
    onShow(){
      this.updateScale();
      this.init();
    }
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
.game-board{width:651px;height:246px;background-color:#2980b9;border-radius: 12px;flex-direction:column;padding: 12px;flex-shrink:0;}
.board-row{flex:1;flex-direction:row;}
.cell{flex:1;justify-content:center;align-items:center;}
.disc{width:39px;height:39px;border-radius: 12px;}
.disc-red{background-color:#e74c3c;}
.disc-yellow{background-color:#f1c40f;}
.disc-empty{background-color:#1a1a3e;}
.status-bar{width:651px;height:50px;flex-direction:row;align-items:center;justify-content:space-between;padding: 0 15px;margin-top: 12px;}
.status-t{font-size:18px;}
.status-t-winner{color:#f0c040;font-size:18px;font-weight:bold;}
.btn-reset{background-color:#2980b9;border-radius: 8px;padding: 8px 20px;height:36px;justify-content:center;align-items:center;}
.btn-reset:active{opacity:0.8;}
.btn-txt{color:#fff;font-size:16px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:651px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
</style>
