<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '324px', height: '400px' }">
      <div class="board">
        <div v-for="(row, r) in board" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell" @click="place(r,c)">
            <div v-if="cell===1" class="stone stone-black">
              <div v-if="lastMove&&lastMove[0]===r&&lastMove[1]===c" class="last-mark"></div>
            </div>
            <div v-else-if="cell===2" class="stone stone-white">
              <div v-if="lastMove&&lastMove[0]===r&&lastMove[1]===c" class="last-mark"></div>
            </div>
          </div>
        </div>
      </div>
      <div class="footer">
        <text class="turn-t">{{ winner?(winner===1?'你赢了':winner===2?'AI 赢':'平局'):(turn===1?'你的回合':'AI 思考') }}</text>
        <div class="btn-reset" @click="init"><text class="btn-reset-t">重新开始</text></div>
        <text class="score-t">你赢 {{ winsB }}  AI 赢 {{ winsW }}</text>
      </div>
    </div>
  </div>
</template>

<script>
var N=13;
function newB(){var b=[];for(var i=0;i<N;i++){var r=[];for(var j=0;j<N;j++)r.push(0);b.push(r);}return b;}
function check5(b,r,c,p){
  var dirs=[[0,1],[1,0],[1,1],[1,-1]];
  for(var d=0;d<dirs.length;d++){
    var cnt=1,dr=dirs[d][0],dc=dirs[d][1];
    for(var k=1;k<5;k++){var nr=r+dr*k,nc=c+dc*k;if(nr<0||nr>=N||nc<0||nc>=N||b[nr][nc]!==p)break;cnt++;}
    for(var k2=1;k2<5;k2++){var nr2=r-dr*k2,nc2=c-dc*k2;if(nr2<0||nr2>=N||nc2<0||nc2>=N||b[nr2][nc2]!==p)break;cnt++;}
    if(cnt>=5)return true;
  }
  return false;
}
function aiMove(b){
  var best=null,bestS=-Infinity;
  for(var r=0;r<N;r++)for(var c=0;c<N;c++){
    if(b[r][c])continue;
    b[r][c]=2;if(check5(b,r,c,2)){b[r][c]=0;return [r,c];}
    b[r][c]=1;if(check5(b,r,c,1)){b[r][c]=0;best=[r,c];continue;}
    b[r][c]=0;
  }
  if(best)return best;
  for(var r2=0;r2<N;r2++)for(var c2=0;c2<N;c2++){
    if(b[r2][c2])continue;
    var near=false;
    for(var dr=-2;dr<=2&&!near;dr++)for(var dc=-2;dc<=2&&!near;dc++){var nr=r2+dr,nc=c2+dc;if(nr>=0&&nr<N&&nc>=0&&nc<N&&b[nr][nc])near=true;}
    if(!near)continue;
    b[r2][c2]=2;var s2=score(b,2)+score(b,1)*0.8;b[r2][c2]=0;
    if(s2>bestS){bestS=s2;best=[r2,c2];}
  }
  if(!best){var center=Math.floor(N/2);if(!b[center][center])return[center,center];for(var r3=0;r3<N;r3++)for(var c3=0;c3<N;c3++){if(!b[r3][c3])return[r3,c3];}}
  return best;
}
function score(b,p){
  var s=0,dirs=[[0,1],[1,0],[1,1],[1,-1]];
  for(var r=0;r<N;r++)for(var c=0;c<N;c++){
    if(b[r][c]!==p)continue;
    for(var d=0;d<dirs.length;d++){
      var pr=r-dirs[d][0],pc=c-dirs[d][1];
      if(pr>=0&&pr<N&&pc>=0&&pc<N&&b[pr][pc]===p)continue;
      var cnt=0,dr=dirs[d][0],dc=dirs[d][1];
      for(var k=0;k<5;k++){var nr=r+dr*k,nc=c+dc*k;if(nr<0||nr>=N||nc<0||nc>=N||b[nr][nc]!==p)break;cnt++;}
      if(cnt>=5)s+=100000;else if(cnt===4)s+=1000;else if(cnt===3)s+=100;else if(cnt===2)s+=10;
    }
  }
  return s;
}
function copyBoard(b){var out=[];for(var i=0;i<N;i++){out.push(b[i].slice());}return out;}
export default {
  name:'GobangDiv',
  data(){return{board:[],turn:1,winner:0,lastMove:null,winsB:0,winsW:0,score:0,_timeouts:[],scale:1}},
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
        this.scale = Math.min(2.0, rect.width / 324);
      });
    },
    init(){this.board=copyBoard(newB());this.turn=1;this.winner=0;this.lastMove=null;},
    isBoardFull(){for(var r=0;r<N;r++)for(var c=0;c<N;c++){if(!this.board[r][c])return false;}return true;},
    setCell(r,c,val){
      var b=copyBoard(this.board);
      b[r][c]=val;
      this.board=b;
    },
    place(r,c){
      if(this.winner||this.turn!==1||this.board[r][c])return;
      this.setCell(r,c,1);this.lastMove=[r,c];
      if(check5(this.board,r,c,1)){this.winner=1;this.winsB++;this.score+=1;this.$emit('score',this.score);return;}
      if(this.isBoardFull()){this.winner=3;return;}
      this.turn=2;
      var self=this;
      var _tid=setTimeout(function(){
        var m=aiMove(self.board);
        if(m){self.setCell(m[0],m[1],2);self.lastMove=m;if(check5(self.board,m[0],m[1],2)){self.winner=2;self.winsW++;self.$emit('score',self.score);return;}if(self.isBoardFull()){self.winner=3;return;}self.turn=1;}
      },300);this._timeouts.push(_tid);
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
.board{width:324px;background-color:#f0d9b5;border-radius: 8px;flex-direction:column;padding: 8px;flex-shrink:0;}
.board-row{flex-direction:row;}
.cell{width:24px;height:24px;justify-content:center;align-items:center;}
.stone{width:20px;height:20px;border-radius: 8px;justify-content:center;align-items:center;}
.stone-black{background-color:#111;}
.stone-white{background-color:#f0f0f0;}
.last-mark{width:5px;height:5px;border-radius: 2px;background-color:#f00;}
.footer{width:324px;flex-direction:column;align-items:center;justify-content:center;margin-top: 12px;}
.turn-t{color:#aaa;font-size: 16px;margin-bottom: 8px;}
.btn-reset{background-color:#5d4037;border-radius: 8px;padding: 9px 24px;margin-bottom: 8px;justify-content:center;align-items:center;}
.btn-reset-t{color:#fff;font-size: 16px;}
.score-t{color:#aaa;font-size: 16px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-reset:active { opacity: 0.65; }
</style>
