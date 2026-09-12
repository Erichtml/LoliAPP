<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <text class="status-t">{{ statusText }}</text>
      <div class="board">
        <div v-for="(row, r) in board" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell" :class="winner?'cell-disabled':''" @click="play(r,c)">
            <text class="cell-t" :style="{ color: cell==='X'?'#e74c3c':'#3498db' }">{{ cell }}</text>
          </div>
        </div>
      </div>
      <div class="btn-reset" @click="init"><text class="btn-reset-t">重新开始</text></div>
      <div class="score-row">
        <text class="score-x">X 你：{{ scoreX }}</text>
        <text class="score-draw">平：{{ scoreDraw }}</text>
        <text class="score-o">AI: {{ scoreO }}</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">井字棋：与AI对战三连棋</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'TicTacToeDiv',
  data(){return{board:[],turn:'X',winner:null,scoreX:0,scoreO:0,scoreDraw:0,score:0,scale:1,_timeouts:[]}},
  computed:{statusText(){if(this.winner==='draw')return'平局！';if(this.winner)return this.winner==='X'?'[!] 你赢了!':'[AI] AI 赢了';return this.turn==='X'?'你的回合 ❌':'AI 思考中...';}},
  mounted(){this.init();this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    init(){this.board=Array.from({length:3},function(){return Array(3).fill('');});this.turn='X';this.winner=null;},
    play(r,c){if(this.winner||this.board[r][c]||this.turn!=='X')return;this.set(r,c,'X');if(this.checkWin('X')){this.winner='X';this.scoreX++;this.score+=10;this.$emit('score',this.score);return;}if(this.full()){this.winner='draw';this.scoreDraw++;return;}this.turn='O';var self=this;var _tid=setTimeout(function(){self.aiMove();},300);this._timeouts.push(_tid);},
    set(r,c,v){this.board[r][c]=v;var newBoard=[];for(var i=0;i<3;i++){var row=[];for(var j=0;j<3;j++)row.push(this.board[i][j]);newBoard.push(row);}this.board=newBoard;},
    aiMove(){var best=null,bestScore=-99;for(var r=0;r<3;r++){for(var c=0;c<3;c++){if(!this.board[r][c]){this.board[r][c]='O';var s=this.minimax(0,false);this.board[r][c]='';if(s>bestScore){bestScore=s;best=[r,c];}}}}if(best)this.set(best[0],best[1],'O');if(this.checkWin('O')){this.winner='O';this.scoreO++;return;}if(this.full()){this.winner='draw';this.scoreDraw++;return;}this.turn='X';},
    minimax(depth,isMax){if(this.checkWin('O'))return 10-depth;if(this.checkWin('X'))return depth-10;if(this.full())return 0;if(isMax){var s=-99;for(var r=0;r<3;r++){for(var c=0;c<3;c++){if(!this.board[r][c]){this.board[r][c]='O';s=Math.max(s,this.minimax(depth+1,false));this.board[r][c]='';}}}return s;}else{var s=99;for(var r=0;r<3;r++){for(var c=0;c<3;c++){if(!this.board[r][c]){this.board[r][c]='X';s=Math.min(s,this.minimax(depth+1,true));this.board[r][c]='';}}}return s;}},
    checkWin(p){var b=this.board;for(var i=0;i<3;i++){if(b[i].every(function(v){return v===p;}))return true;if([0,1,2].every(function(j){return b[j][i]===p;}))return true;}if([0,1,2].every(function(i){return b[i][i]===p;}))return true;if([0,1,2].every(function(i){return b[i][2-i]===p;}))return true;return false;},
    full(){return this.board.every(function(r){return r.every(function(v){return v;});});},
    onShow(){this.init();this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.status-t{color:#aaa;font-size:18px;margin: 4px 12px;text-align:center;}
.board{background-color:#2e4057;border-radius:12px;padding: 8px;margin: 8px 12px;flex-direction:column;}
.board-row{flex-direction:row;}
.cell{width:60px;height:60px;background-color:#34495e;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.cell-disabled{opacity:0.5;}
.cell-t{font-size:42px;font-weight:bold;text-align:center;}
.btn-reset{background-color:#2e4057;border-radius: 8px;padding-left: 36px;padding-right: 36px;height:36px;justify-content:center;align-items:center;margin: 4px 12px;}
.btn-reset-t{color:#fff;font-size:18px;}
.score-row{flex-direction:row;margin: 4px 12px;justify-content:center;}
.score-x{color:#e74c3c;font-size:18px;margin-right: 12px;}
.score-draw{color:#aaa;font-size:18px;margin-right: 12px;}
.score-o{color:#3498db;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-reset:active { opacity: 0.65; }
</style>
