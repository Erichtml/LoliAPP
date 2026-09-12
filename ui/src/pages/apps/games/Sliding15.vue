<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="game-board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(val, c) in row" :key="'c'+c" class="tile"
            :class="val?(val===r*4+c+1?'tile-correct':'tile-wrong'):''"
            @click="tap(r,c)">
            <text v-if="val" class="tile-t">{{ val }}</text>
          </div>
        </div>
      </div>
      <div class="btn-row">
        <div class="btn-shuffle" @click="init"><text class="btn-txt">打乱</text></div>
        <div class="btn-hint" @click="hint"><text class="btn-txt">下一步</text></div>
      </div>
      <div v-show="won" class="win-msg"><text class="win-txt">完成！用了{{ moves }}步</text></div>
      <div class="ctrl-row"><text class="ctrl-t">数字华容道：滑动方块还原顺序</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'Sliding15Div',
  data(){return{grid:[],moves:0,won:false,score:0,scale:1}},
  mounted(){this.init();this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    init(){
      var nums=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,0];
      this.grid=Array.from({length:4},function(_,r){return nums.slice(r*4,(r+1)*4);});
      this.moves=0;this.won=false;
      var emptyR=3,emptyC=3,dirs=[[-1,0],[1,0],[0,-1],[0,1]];
      for(var i=0;i<200;i++){
        var validMoves=[];
        for(var d=0;d<dirs.length;d++){var nr=emptyR+dirs[d][0],nc=emptyC+dirs[d][1];if(nr>=0&&nr<4&&nc>=0&&nc<4)validMoves.push([nr,nc]);}
        var move=validMoves[Math.floor(Math.random()*validMoves.length)];
        this.grid[emptyR][emptyC]=this.grid[move[0]][move[1]];this.grid[move[0]][move[1]]=0;
        emptyR=move[0];emptyC=move[1];
      }
      var newGrid=[];for(var i=0;i<4;i++){var row=[];for(var j=0;j<4;j++)row.push(this.grid[i][j]);newGrid.push(row);}this.grid=newGrid;
    },
    tap(r,c){
      if(this.won)return;
      var val=this.grid[r][c];if(!val)return;
      var dirs=[[-1,0],[1,0],[0,-1],[0,1]];
      for(var _di=0;_di<dirs.length;_di++){
        var dr=dirs[_di][0],dc=dirs[_di][1],nr=r+dr,nc=c+dc;
        if(nr>=0&&nr<4&&nc>=0&&nc<4&&!this.grid[nr][nc]){
          this.grid[nr][nc]=val;this.grid[r][c]=0;this.moves++;this.checkWin();break;
        }
      }
      var newGrid=[];for(var i=0;i<4;i++){var row=[];for(var j=0;j<4;j++)row.push(this.grid[i][j]);newGrid.push(row);}this.grid=newGrid;
    },
    checkWin(){
      this.won=this.grid.every(function(row,r){return row.every(function(v,c){return v===(r*4+c<15?r*4+c+1:0);});});
      if(this.won){this.score=Math.max(0,1000-this.moves*5);this.$emit('score',this.score);}
    },
    hint(){
      var flat=[];
      for(var r=0;r<4;r++)for(var c=0;c<4;c++)flat.push(this.grid[r][c]);
      var goal=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,0];
      var q=[],vis={},limit=20000,count=0;
      q.push({b:flat.slice(),moves:[]});
      vis[flat.join(',')]=true;
      var best=null;
      while(q.length&&count<limit){
        count++;
        var cur=q.shift();
        if(cur.moves.length>80)break;
        var eq=true;
        for(var i=0;i<16;i++)if(cur.b[i]!==goal[i]){eq=false;break;}
        if(eq){best=cur.moves;break;}
        var zi=cur.b.indexOf(0),zr=Math.floor(zi/4),zc=zi%4;
        var dirs=[[-1,0],[1,0],[0,-1],[0,1]];
        for(var d=0;d<dirs.length;d++){
          var nr=zr+dirs[d][0],nc=zc+dirs[d][1];
          if(nr<0||nr>=4||nc<0||nc>=4)continue;
          var nb=cur.b.slice();
          nb[zi]=nb[nr*4+nc];nb[nr*4+nc]=0;
          var key=nb.join(',');
          if(!vis[key]){vis[key]=true;var nm=cur.moves.slice();nm.push([nr,nc]);q.push({b:nb,moves:nm});}
        }
      }
      if(!best||!best.length){
        var emptyR,emptyC;
        for(var r=0;r<4;r++)for(var c=0;c<4;c++)if(!this.grid[r][c]){emptyR=r;emptyC=c;break;}
        var dirs=[[-1,0],[1,0],[0,-1],[0,1]];
        for(var d=0;d<dirs.length;d++){
          var nr=emptyR+dirs[d][0],nc=emptyC+dirs[d][1];
          if(nr>=0&&nr<4&&nc>=0&&nc<4&&this.grid[nr][nc]){best=[[nr,nc]];break;}
        }
      }
      if(best&&best.length){
        var mv=best[0];
        var val=this.grid[mv[0]][mv[1]];
        var emptyR,emptyC;
        for(var r=0;r<4;r++)for(var c=0;c<4;c++)if(!this.grid[r][c]){emptyR=r;emptyC=c;break;}
        this.grid[emptyR][emptyC]=val;
        this.grid[mv[0]][mv[1]]=0;
        this.moves++;this.checkWin();
        var newGrid=[];
        for(var i=0;i<4;i++){var row=[];for(var j=0;j<4;j++)row.push(this.grid[i][j]);newGrid.push(row);}
        this.grid=newGrid;
      }
    },
    onShow(){this.init();this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-board{background-color:#148f77;border-radius: 8px;padding: 8px;margin: 8px;flex-direction:column;flex-shrink:0;}
.board-row{flex-direction:row;}
.tile{width:60px;height:60px;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.tile-correct{background-color:#1abc9c;}
.tile-wrong{background-color:#0e6655;}
.tile-t{color:#fff;font-size: 26px;font-weight:bold;text-align:center;}
.btn-row{flex-direction:row;margin: 8px;margin-top: 4px;}
.btn-shuffle{background-color:#148f77;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:33px;justify-content:center;align-items:center;margin-right: 8px;}
.btn-txt{color:#fff;font-size: 16px;}
.btn-hint{background-color:#16a085;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:33px;justify-content:center;align-items:center;}
.win-msg{background-color:#27ae60;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:33px;justify-content:center;align-items:center;margin: 8px;margin-top: 4px;}
.win-txt{color:#fff;font-size:18px;font-weight:bold;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.tile:active { opacity: 0.65; }
.btn-shuffle:active { opacity: 0.65; }
.btn-hint:active { opacity: 0.65; }
</style>
