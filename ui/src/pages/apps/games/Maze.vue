<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="maze-canvas" @click="onFieldClick">
        <div v-for="(row, r) in maze" :key="'r'+r" class="maze-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="maze-cell" :style="{ backgroundColor: cellColor(r,c) }"></div>
        </div>
      </div>
      <div class="ctrl-row">
        <div class="btn-new" @click="newMaze"><text class="btn-new-t">新迷宫</text></div>
        <text class="steps-t">步数 {{ steps }}</text>
        <text v-if="won" class="win-msg">通关！{{steps}}步</text>
        <text class="hint-t">← 点击迷宫控制方向 →</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">走迷宫：点击方向控制移动</text></div>
    </div>
  </div>
</template>

<script>
var MW=21,MH=11;
function genMaze(){
  var grid=[];
  for(var r=0;r<MH;r++){var row=[];for(var c=0;c<MW;c++)row.push('W');grid.push(row);}
  function carve(r,c){
    grid[r][c]='P';
    var dirs=[[0,2],[2,0],[0,-2],[-2,0]].sort(function(){return Math.random()-0.5;});
    for(var i=0;i<dirs.length;i++){
      var nr=r+dirs[i][0],nc=c+dirs[i][1];
      if(nr>0&&nr<MH-1&&nc>0&&nc<MW-1&&grid[nr][nc]==='W'){
        grid[r+dirs[i][0]/2][c+dirs[i][1]/2]='P';
        carve(nr,nc);
      }
    }
  }
  carve(1,1);
  return grid;
}
export default {
  name:'MazeDiv',
  data(){return{maze:[],pr:1,pc:1,won:false,steps:0,scale:1,_tx:0,_ty:0}},
  mounted(){this.newMaze();},
  methods:{
    onFieldClick(e){
      if(this.won)return;
      var getX=function(ev){return ev&&(ev.clientX!==undefined)?ev.clientX:(ev&&ev.changedTouches&&ev.changedTouches[0]?ev.changedTouches[0].clientX:(ev&&ev.touches&&ev.touches[0]?ev.touches[0].clientX:0));};
      var getY=function(ev){return ev&&(ev.clientY!==undefined)?ev.clientY:(ev&&ev.changedTouches&&ev.changedTouches[0]?ev.changedTouches[0].clientY:(ev&&ev.touches&&ev.touches[0]?ev.touches[0].clientY:0));};
      var rect = this.$el.getBoundingClientRect();
      var canvas = this.$el.querySelector('.maze-canvas');
      var crect = canvas ? canvas.getBoundingClientRect() : rect;
      var cx = crect.left + crect.width/2 - rect.left;
      var cy = crect.top + crect.height/2 - rect.top;
      var dx=getX(e)-rect.left-cx, dy=getY(e)-rect.top-cy;
      if(Math.abs(dx)>Math.abs(dy)){
        if(dx>0)this.move(1,0);else this.move(-1,0);
      }else{
        if(dy>0)this.move(0,1);else this.move(0,-1);
      }
    },
    newMaze(){
      this.maze=genMaze();this.pr=1;this.pc=1;this.won=false;this.steps=0;
      this.maze[MH-2][MW-2]='G';
    },
    cellColor(r,c){
      if(r===this.pr&&c===this.pc)return'#38bdf8';
      var cell=this.maze[r][c];
      if(cell==='W')return'#1e293b';
      if(cell==='G')return'#f59e0b';
      if(cell==='V')return'#1d3a4d';
      return'#334155';
    },
    move(dc,dr){
      if(this.won)return;
      var nr=this.pr+dr,nc=this.pc+dc;
      if(nr<0||nr>=MH||nc<0||nc>=MW)return;
      if(this.maze[nr][nc]==='W')return;
      this.maze[this.pr][this.pc]='V';
      this.pr=nr;this.pc=nc;this.steps++;
      if(this.maze[nr][nc]==='G'){this.won=true;this.$emit('score',Math.max(0,500-this.steps));}
      var newMaze=[];
      for(var i=0;i<MH;i++){var row=[];for(var j=0;j<MW;j++)row.push(this.maze[i][j]);newMaze.push(row);}
      this.maze=newMaze;
    },
    onShow(){this.newMaze();this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.maze-canvas{background-color:#0f172a;flex-direction:column;border-radius:12px;overflow:hidden;}
.maze-row{flex-direction:row;}
.maze-cell{width:14px;height:14px;}
.ctrl-row{height:33px;flex-direction:row;align-items:center;justify-content:center;background-color:#1e293b;flex-shrink:0;padding-left: 12px;padding-right: 12px;margin-top: 12px;border-radius: 8px;}
.steps-t{color:#38bdf8;font-size: 16px;margin-left: 12px;}
.hint-t{color: #94a3b8;font-size: 14px;margin-left: 12px;}
.btn-new{width:75px;height:27px;background-color:#1d4ed8;border-radius: 8px;justify-content:center;align-items:center;}
.btn-new-t{color:#94a3b8;font-size:15px;font-weight:bold;}
.win-msg{color:#27ae60;font-size: 16px;font-weight:bold;margin-left: 8px;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.maze-canvas:active { opacity: 0.65; }
.btn-new:active { opacity: 0.65; }
</style>
