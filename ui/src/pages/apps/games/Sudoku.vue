<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="difficulty">
        <div class="btn-diff" @click="init('easy')"><text class="btn-diff-t">简单</text></div>
        <div class="btn-diff-hard" @click="init('hard')"><text class="btn-diff-t">困难</text></div>
      </div>
      <div class="board">
        <div v-for="(row, r) in display" :key="'r'+r" class="board-row">
          <div v-for="(val, c) in row" :key="'c'+c" class="cell"
            :class="cellClass(r,c)" @click="select(r,c)">
            <text class="cell-t" :style="{ color: cellTextColor(r,c) }">{{ val||'' }}</text>
          </div>
        </div>
      </div>
      <div class="control-panel">
        <div class="num-pad">
          <div v-for="n in 9" :key="n" class="num-btn" @click="input(n)"><text class="num-t">{{ n }}</text></div>
          <div class="num-btn num-btn-erase" @click="input(0)"><text class="num-t">×</text></div>
        </div>
      </div>
      <div v-show="completed" class="win-msg"><text class="win-t">完成!</text></div>
      <div class="ctrl-row"><text class="ctrl-t">数独：填入数字完成九宫格</text></div>
    </div>
  </div>
</template>

<script>
var EASY=25,HARD=52;
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var temp=a[i];a[i]=a[j];a[j]=temp;}return a;}
function solve(b){for(var i=0;i<81;i++){if(!b[i]){var ns=shuffle([1,2,3,4,5,6,7,8,9]);for(var ni=0;ni<ns.length;ni++){var n=ns[ni];if(valid(b,i,n)){b[i]=n;if(solve(b))return true;b[i]=0;}}return false;}}return true;}
function valid(b,pos,n){var r=Math.floor(pos/9),c=pos%9,br=Math.floor(r/3)*3,bc=Math.floor(c/3)*3;for(var i=0;i<9;i++){if(b[r*9+i]===n||b[i*9+c]===n||b[(br+Math.floor(i/3))*9+(bc+i%3)]===n)return false;}return true;}
export default {
  name:'SudokuDiv',
  data(){return{display:Array.from({length:9},function(){return Array(9).fill(0);}),given:Array.from({length:9},function(){return Array(9).fill(false);}),errors:Array(81).fill(false),sel:null,score:0,completed:false,solution:[],puzzle:[],scale:1}},
  mounted(){this.init('easy');this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    init(diff){
      var b=Array(81).fill(0);solve(b);
      var rem=diff==='easy'?EASY:HARD,puzzle=null,attempts=0;
      while(attempts<50){attempts++;var _b=b.slice();var idxs=[];for(var ii=0;ii<81;ii++)idxs.push(ii);shuffle(idxs);idxs.slice(0,rem).forEach(function(i){_b[i]=0;});if(this.countSolutions(_b,2)===1){puzzle=_b;break;}}
      if(!puzzle){var _fb2=b.slice();var idxs3=[];for(var ii3=0;ii3<81;ii3++)idxs3.push(ii3);shuffle(idxs3);idxs3.slice(0,Math.floor(rem*0.7)).forEach(function(i){_fb2[i]=0;});puzzle=_fb2;}
      this.solution=b;this.puzzle=puzzle;
      this.display=Array.from({length:9},function(_,r){return Array.from({length:9},function(_,c){return puzzle[r*9+c];});});
      this.given=Array.from({length:9},function(_,r){return Array.from({length:9},function(_,c){return puzzle[r*9+c]!==0;});});
      this.errors=Array(81).fill(false);this.sel=null;this.score=0;this.completed=false;
    },
    countSolutions(b,max){
      var count=0,self=this;
      function _solve(board){if(count>=max)return;for(var i=0;i<81;i++){if(!board[i]){var nums=[1,2,3,4,5,6,7,8,9];for(var ni=0;ni<nums.length;ni++){var n=nums[ni];if(valid(board,i,n)){board[i]=n;_solve(board);board[i]=0;}}return;}}count++;}
      _solve(b.slice());return count;
    },
    select(r,c){if(!this.given[r][c])this.sel=[r,c];},
    input(n){
      if(!this.sel)return;
      var r=this.sel[0],c=this.sel[1];
      this.display[r][c]=n||0;
      this.$set(this.errors, r*9+c, n!==0&&n!==this.solution[r*9+c]);
      var done=true;
      for(var ri=0;ri<9;ri++){for(var ci=0;ci<9;ci++){if(this.display[ri][ci]!==this.solution[ri*9+ci]){done=false;break;}}if(!done)break;}
      if(done){this.completed=true;this.score=1000;this.$emit('score',this.score);}
      var newDisplay=[];for(var i=0;i<9;i++){var row=[];for(var j=0;j<9;j++)row.push(this.display[i][j]);newDisplay.push(row);}this.display=newDisplay;
    },
    cellClass(r,c){
      if(this.sel&&this.sel[0]===r&&this.sel[1]===c)return'cell-sel';
      if(this.errors[r*9+c])return'cell-error';
      if(this.given[r][c])return'cell-given';
      return((Math.floor(r/3)+Math.floor(c/3))%2===0)?'cell-even':'cell-odd';
    },
    cellTextColor(r,c){if(this.errors[r*9+c])return'#e74c3c';if(this.given[r][c])return'#f0c040';return'#7fd';},
    onShow(){this.init('easy');this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-container{flex:1;justify-content:center;align-items:center;}
.difficulty{flex-direction:row;margin-bottom: 12px;}
.btn-diff{background-color:#27ae60;border-radius:8px;padding-left: 12px;padding-right: 12px;height:30px;justify-content:center;align-items:center;margin-left: 8px;}
.btn-diff-t{color:#fff;font-size:16px;}
.btn-diff-hard{background-color:#e74c3c;border-radius:8px;padding-left: 12px;padding-right: 12px;height:30px;justify-content:center;align-items:center;margin-left: 8px;}
.board{background-color:#2e4057;border-radius: 8px;padding: 4px;margin: 4px 12px;flex-direction:column;flex-shrink:0;}
.board-row{flex-direction:row;}
.cell{width:24px;height:24px;margin: 4px;justify-content:center;align-items:center;}
.cell-sel{background-color:#2980b9;}
.cell-error{background-color:#922b21;}
.cell-given{background-color:#2c3e50;}
.cell-even{background-color:#1a3a5c;}
.cell-odd{background-color:#162e4a;}
.cell-t{font-size:18px;font-weight:bold;text-align:center;}
.control-panel{padding: 4px;flex-direction:column;justify-content:center;align-items:center;margin-top: 12px;}
.num-pad{flex-direction:row;flex-wrap:nowrap;width:auto;justify-content:center;}
.num-btn{width:36px;height:30px;background-color:#2c3e50;border-radius: 4px;margin: 4px;justify-content:center;align-items:center;}
.num-t{color:#fff;font-size:16px;font-weight:bold;}
.num-btn-erase{background-color:#7f8c8d;}
.win-msg{background-color:#27ae60;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:33px;justify-content:center;align-items:center;margin: 4px 12px;}
.win-t{color:#fff;font-size:18px;font-weight:bold;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.btn-diff:active { opacity: 0.65; }
.btn-diff-hard:active { opacity: 0.65; }
.cell:active { opacity: 0.65; }
.num-btn:active { opacity: 0.65; }
.num-btn-erase:active { opacity: 0.65; }
</style>
