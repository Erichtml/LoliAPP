<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="game-board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(gem, c) in row" :key="'c'+c" class="cell"
            :style="{ backgroundColor: gem.color, opacity: gem.removing?0.2:1 }"
            :class="sel&&sel[0]===r&&sel[1]===c?'cell-sel':''"
            @click="tap(r,c)">
            <text class="cell-t">{{ gem.icon }}</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row">
        <div class="btn-reset" @click="init"><text class="btn-reset-t">重新开始</text></div>
        <text class="score-t">得分：{{ score }}</text>
        <text v-if="msg" class="msg-t">{{ msg }}</text>
      </div>
      <div class="ctrl-bar"><text class="ctrl-t">消消乐：交换相邻宝石，凑成三连以上消除</text></div>
    </div>
  </div>
</template>

<script>
var GEMS=[
  {icon:'★',color:'#1a5276'},{icon:'♥',color:'#922b21'},{icon:'◆',color:'#7d6608'},
  {icon:'♣',color:'#1e8449'},{icon:'●',color:'#6c3483'},{icon:'■',color:'#a04000'}
];
var ROWS=6,COLS=8;
export default {
  name:'Match3Div',
  data(){return{grid:[],sel:null,score:0,msg:'',animating:false,_timeouts:[],scale:1}},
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
        this.scale = Math.min(2.0, rect.width / 360);
      });
    },
    newGem(){var g=GEMS[Math.floor(Math.random()*GEMS.length)];return{icon:g.icon,color:g.color,removing:false};},
    init(){
      for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);this._timeouts=[];
      var self=this;
      this.grid=Array.from({length:ROWS},function(){return Array.from({length:COLS},function(){return self.newGem()});});
      this.score=0;this.sel=null;this.msg='';this.animating=false;
      this.removeMatches();
    },
    tap(r,c){
      if(this.animating)return;
      if(!this.sel){this.sel=[r,c];return;}
      var sr=this.sel[0],sc=this.sel[1];
      if(Math.abs(sr-r)+Math.abs(sc-c)===1){this.swap(sr,sc,r,c);this.sel=null;}
      else{this.sel=[r,c];}
    },
    cloneGrid(){
      var g=[];
      for(var i=0;i<ROWS;i++){var row=[];for(var j=0;j<COLS;j++)row.push(this.grid[i][j]);g.push(row);}
      return g;
    },
    swap(r1,c1,r2,c2){
      var grid=this.cloneGrid();
      var tmp=grid[r1][c1];grid[r1][c1]=grid[r2][c2];grid[r2][c2]=tmp;
      this.grid=grid;
      var matches=this.findMatches();
      if(!matches.length){
        var grid2=this.cloneGrid();
        var tmp2=grid2[r1][c1];grid2[r1][c1]=grid2[r2][c2];grid2[r2][c2]=tmp2;
        this.grid=grid2;
        this.msg='无效交换';var self=this;var _tid=setTimeout(function(){self.msg='';},800);this._timeouts.push(_tid);
      }else{this.removeMatches();}
    },
    findMatches(){
      var matches=[];
      for(var r=0;r<ROWS;r++){for(var c=0;c<COLS-2;c++){if(this.grid[r][c].icon===this.grid[r][c+1].icon&&this.grid[r][c].icon===this.grid[r][c+2].icon)matches.push([r,c],[r,c+1],[r,c+2]);}}
      for(var cc=0;cc<COLS;cc++){for(var rr=0;rr<ROWS-2;rr++){if(this.grid[rr][cc].icon===this.grid[rr+1][cc].icon&&this.grid[rr][cc].icon===this.grid[rr+2][cc].icon)matches.push([rr,cc],[rr+1,cc],[rr+2,cc]);}}
      var seen={},unique=[];matches.forEach(function(m){var k=m[0]+'-'+m[1];if(!seen[k]){seen[k]=true;unique.push(m);}});
      return unique;
    },
    removeMatches(){
      var matches=this.findMatches();
      if(!matches.length)return;
      this.animating=true;
      var self=this;
      matches.forEach(function(m){self.grid[m[0]][m[1]].removing=true;});
      this.score+=matches.length*10;this.$emit('score',this.score);
      this.msg=matches.length>=3?'连消!':'消除!';
      var _tid=setTimeout(function(){
        for(var c=0;c<COLS;c++){
          var stack=[];
          for(var r=ROWS-1;r>=0;r--)if(!self.grid[r][c].removing)stack.push(self.grid[r][c]);
          for(var rr=ROWS-1;rr>=0;rr--){self.grid[rr][c]=stack.length?stack.pop():self.newGem();self.grid[rr][c].removing=false;}
        }
        self.animating=false;self.msg='';self.sel=null;
        var newGrid=[];for(var i=0;i<ROWS;i++){var row=[];for(var j=0;j<COLS;j++)row.push(self.grid[i][j]);newGrid.push(row);}
        self.grid=newGrid;
        if(self.findMatches().length)self.removeMatches();
      },400);self._timeouts.push(_tid);
    },
    onRootClick(){},
    onShow(){this.updateScale();this.init();}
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
.game-scale-wrapper{flex-shrink:0;align-items:center;}
.game-board{background-color:#1a1a2e;border-radius:12px;padding: 12px;margin: 8px;flex-direction:column;flex-shrink:0;align-self:center;}
.board-row{flex-direction:row;}
.cell{width:36px;height:36px;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.cell-sel{border-width:3px;border-color:#f1c40f;border-style:solid;}
.cell-t{color:#fff;font-size: 20px;font-weight:bold;text-align:center;}
.ctrl-row{flex-direction:row;align-items:center;margin: 8px;justify-content:center;}
.btn-reset{background-color:#943126;border-radius:12px;padding-left: 32px;padding-right: 32px;height:39px;justify-content:center;align-items:center;}
.btn-reset-t{color:#fff;font-size:18px;}
.score-t{color:#4fc;font-size: 20px;margin-left: 16px;}
.msg-t{color:#4fc;font-size:18px;margin-left: 20px;}
.ctrl-bar{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-reset:active { opacity: 0.65; }
</style>
