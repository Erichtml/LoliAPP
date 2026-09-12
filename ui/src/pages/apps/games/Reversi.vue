<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="status-row">
        <text class="count-t">黑:{{ count(1) }}  白:{{ count(2) }}</text>
        <text v-if="!gameOver" :class="turn===1?'turn-t-active':'turn-t'">{{ turn===1?'[黑] 你的回合':'[白] AI...' }}</text>
        <text v-if="gameOver" class="msg-t">{{ count(1)>count(2)?'你赢了!':count(1)<count(2)?'AI赢了':'平局' }}</text>
      </div>
      <div class="board">
        <div v-for="(row, r) in board" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell"
            :class="turn===1&&canPlace(r,c,1)?'cell-hint':''"
            @click="play(r,c)">
            <div v-if="cell===1" class="disc disc-black"></div>
            <div v-else-if="cell===2" class="disc disc-white"></div>
            <text v-else-if="turn===1&&canPlace(r,c,1)" class="hint-dot">·</text>
          </div>
        </div>
      </div>
      <div class="btn-restart" @click="init()"><text class="btn-restart-t">重来</text></div>
      <div class="ctrl-row"><text class="ctrl-t">黑白棋：与AI对弈翻棋</text></div>
    </div>
  </div>
</template>

<script>
var DIRS=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
export default {
  name:'ReversiDiv',
  data(){return{board:[],turn:1,gameOver:false,scale:1,_timeouts:[]}},
  mounted(){this.init();this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    init(){
      this.board=Array.from({length:8},function(){return Array(8).fill(0);});
      this.board[3][3]=2;this.board[3][4]=1;this.board[4][3]=1;this.board[4][4]=2;
      this.turn=1;this.gameOver=false;
    },
    count(p){var s=0;for(var r=0;r<8;r++)for(var c=0;c<8;c++)if(this.board[r][c]===p)s++;return s;},
    flip(r,c,p){
      var flipped=[];
      for(var di=0;di<DIRS.length;di++){
        var d=DIRS[di],tmp=[],nr=r+d[0],nc=c+d[1];
        while(nr>=0&&nr<8&&nc>=0&&nc<8&&this.board[nr][nc]===3-p){tmp.push([nr,nc]);nr+=d[0];nc+=d[1];}
        if(nr>=0&&nr<8&&nc>=0&&nc<8&&this.board[nr][nc]===p)flipped=flipped.concat(tmp);
      }
      return flipped;
    },
    canPlace(r,c,p){if(this.board[r][c])return false;return this.flip(r,c,p||this.turn).length>0;},
    hasMoves(p){for(var r=0;r<8;r++)for(var c=0;c<8;c++)if(this.canPlace(r,c,p))return true;return false;},
    play(r,c){
      if(this.gameOver||this.turn!==1||!this.canPlace(r,c,1))return;
      this.apply(r,c,1);
      this.turn=2;
      this.nextTurn();
    },
    apply(r,c,p){
      this.board[r][c]=p;
      var flipped=this.flip(r,c,p);
      for(var fi=0;fi<flipped.length;fi++){var pos=flipped[fi];this.board[pos[0]][pos[1]]=p;}
      var newBoard=[];for(var i=0;i<8;i++){var row=[];for(var j=0;j<8;j++)row.push(this.board[i][j]);newBoard.push(row);}this.board=newBoard;
    },
    nextTurn(){
      var self=this;
      if(this.turn===2){
        if(this.hasMoves(2)){var _tid1=setTimeout(function(){self.aiMove();},400);self._timeouts.push(_tid1);return;}
        if(!this.hasMoves(1)){this.gameOver=true;this.$emit('score',this.count(1));return;}
        this.turn=1;
        return;
      }
      if(!this.hasMoves(1)){if(!this.hasMoves(2)){this.gameOver=true;this.$emit('score',this.count(1));}else{this.turn=2;var _tid2=setTimeout(function(){self.aiMove();},400);self._timeouts.push(_tid2);}}
    },
    aiMove(){
      var moves=[];
      for(var r=0;r<8;r++)for(var c=0;c<8;c++)if(this.canPlace(r,c,2))moves.push([r,c]);
      if(!moves.length){this.turn=1;this.nextTurn();return;}
      var corners=[];
      for(var mi=0;mi<moves.length;mi++){var m=moves[mi];if((m[0]===0||m[0]===7)&&(m[1]===0||m[1]===7))corners.push(m);}
      if(corners.length){this.apply(corners[0][0],corners[0][1],2);this.turn=1;this.nextTurn();return;}
      var best=moves[0],self=this,maxFlip=0;
      for(var ii=0;ii<moves.length;ii++){var mm=moves[ii];var f=self.flip(mm[0],mm[1],2).length;if(f>maxFlip){maxFlip=f;best=mm;}}
      this.apply(best[0],best[1],2);this.turn=1;this.nextTurn();
    },
    onShow(){this.init();this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.btn-restart{background-color:#1e8449;border-radius: 8px;padding-left: 16px;padding-right: 16px;height:30px;justify-content:center;align-items:center;margin-top: 12px;}
.btn-restart-t{color:#fff;font-size: 16px;}
.status-row{height:27px;flex-direction:row;align-items:center;padding-left: 16px;flex-shrink:0;}
.count-t{color:#ccc;font-size: 16px;}
.turn-t{font-size: 16px;color:#eee;}
.turn-t-active{color:#aaa;}
.msg-t{color:#f0c040;font-size:18px;font-weight:bold;}
.board{background-color:#1e8449;border-radius:12px;padding: 4px;margin-left: 12px;margin-right: 12px;flex-direction:column;flex-shrink:0;}
.board-row{flex-direction:row;}
.cell{width:32px;height:32px;margin: 4px;justify-content:center;align-items:center;}
.cell-hint{background-color:#2a6a2a;}
.disc{width:24px;height:24px;border-radius:12px;}
.disc-black{background-color:#111;}
.disc-white{background-color:#f0f0f0;}
.hint-dot{color:#dd0;font-size:15px;text-align:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-restart:active { opacity: 0.65; }
</style>
