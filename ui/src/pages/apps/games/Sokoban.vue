<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="game-board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(cell, c) in row" :key="'c'+c" class="cell"
            :class="cellClass(cell)" @click="move(c-pc,r-pr)">
            <text class="cell-t">{{ cellIcon(cell) }}</text>
          </div>
        </div>
      </div>
      <div class="control-area">
        <div class="slider-row">
          <text class="arrow-lbl">← →</text>
          <slider :min="0" :max="100" v-model="sliderH" active-color="#795548" background-color="#2d1e18" style="width:300px;height:48px;" @moving="onSliderH" @change="onSliderH"/>
        </div>
        <div class="slider-row">
          <text class="arrow-lbl">↑ ↓</text>
          <slider :min="0" :max="100" v-model="sliderV" active-color="#795548" background-color="#2d1e18" style="width:300px;height:48px;" @moving="onSliderV" @change="onSliderV"/>
        </div>
        <div class="btn-reset" @click="restart"><text class="btn-reset-t">重置</text></div>
      </div>
      <div v-if="won" class="msg-win"><text class="msg-win-t">通关！下一关自动加载</text></div>
      <div class="ctrl-row"><text class="ctrl-t">推箱子：将箱子推到目标位置</text></div>
    </div>
  </div>
</template>

<script>
var LEVELS=[
  ['WWWWWWW','W    GW','W B   W','W P   W','WWWWWWW'],
  ['WWWWWWWW','WG   W W','W B  B W','W   PG W','WWWWWWWW'],
  ['WWWWWWWW','WP B G W','W  W  W','WG B  W','WWWWWWWW'],
  ['WWWWW','W   W','W B W','W P W','W G W','W   W','WWWWW'],
  ['WWWWWWWWW','W  P    W','W  W    W','W B  B GW','W    W  W','W      WW','WWWWWWWW'],
  ['WWWWWWWW','W   W  W','W B    W','W  PBGW','W  B   W','WG  W  W','WWWWWWWW'],
];
export default {
  name:'SokobanDiv',
  data(){return{sliderH:50,sliderV:50,_sliderLock:false,grid:[],pr:0,pc:0,moves:0,won:false,level:0,score:0,levels:LEVELS,_timeouts:[],scale:1}},
  mounted(){this.loadLevel(0);this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  methods:{
    loadLevel(idx){
      var L=this.levels[idx];this.grid=[];
      var maxW=0;
      for(var ri=0;ri<L.length;ri++){if(L[ri].length>maxW)maxW=L[ri].length;}
      for(var ri2=0;ri2<L.length;ri2++){
        var row=L[ri2],cells=[];
        for(var ci=0;ci<maxW;ci++){var ch=ci<row.length?row[ci]:' ';cells.push({t:ch==='W'?'W':(ch==='G'||ch==='X')?'G':'E',box:ch==='B'||ch==='X',player:ch==='P'});}
        this.grid.push(cells);
      }
      this.pr=0;this.pc=0;
      for(var _ri=0;_ri<this.grid.length;_ri++)for(var _ci=0;_ci<this.grid[_ri].length;_ci++){if(this.grid[_ri][_ci].player){this.pr=_ri;this.pc=_ci;}}
      this.moves=0;this.won=false;this.level=idx;
    },
    onSliderH(val){
      if(this._sliderLock)return;
      var v=Number(val);
      if(v<30){this._sliderLock=true;this.move(-1,0);var s=this;var t1=setTimeout(function(){s.sliderH=50;s._sliderLock=false;},300);this._timeouts.push(t1);}
      else if(v>70){this._sliderLock=true;this.move(1,0);var s=this;var t2=setTimeout(function(){s.sliderH=50;s._sliderLock=false;},300);this._timeouts.push(t2);}
    },
    onSliderV(val){
      if(this._sliderLock)return;
      var v=Number(val);
      if(v<30){this._sliderLock=true;this.move(0,-1);var s=this;var t3=setTimeout(function(){s.sliderV=50;s._sliderLock=false;},300);this._timeouts.push(t3);}
      else if(v>70){this._sliderLock=true;this.move(0,1);var s=this;var t4=setTimeout(function(){s.sliderV=50;s._sliderLock=false;},300);this._timeouts.push(t4);}
    },
    move(dc,dr){
      if(this.won)return;
      if(dr!==0&&dc!==0){if(Math.abs(dr)>=Math.abs(dc))dc=0;else dr=0;}
      dr=Math.max(-1,Math.min(1,dr));dc=Math.max(-1,Math.min(1,dc));
      if(dr===0&&dc===0)return;
      var nr=this.pr+dr,nc=this.pc+dc;
      if(nr<0||nr>=this.grid.length||nc<0||nc>=this.grid[0].length)return;
      var next=this.grid[nr][nc];
      if(next.t==='W')return;
      if(next.box){
        var br=nr+dr,bc=nc+dc;
        if(br<0||br>=this.grid.length||bc<0||bc>=this.grid[0].length)return;
        var beyond=this.grid[br][bc];
        if(beyond.t==='W'||beyond.box)return;
        next.box=false;beyond.box=true;
      }
      this.grid[this.pr][this.pc].player=false;
      next.player=true;
      this.pr=nr;this.pc=nc;this.moves++;
      this.checkWin();
      var newGrid=[];for(var i=0;i<this.grid.length;i++){var row=[];for(var j=0;j<this.grid[i].length;j++)row.push(Object.assign({},this.grid[i][j]));newGrid.push(row);}this.grid=newGrid;
    },
    checkWin(){
      var won=true;
      for(var wi=0;wi<this.grid.length;wi++){for(var wj=0;wj<this.grid[wi].length;wj++){var cc=this.grid[wi][wj];if(cc.box&&cc.t!=='G'){won=false;break;}}if(!won)break;}
      if(won){for(var wi2=0;wi2<this.grid.length;wi2++){for(var wj2=0;wj2<this.grid[wi2].length;wj2++){var cc2=this.grid[wi2][wj2];if(cc2.t==='G'&&!cc2.box){won=false;break;}}if(!won)break;}}
      if(won){this.won=true;this.score+=100;this.$emit('score',this.score);var self=this;var t5=setTimeout(function(){self.level=(self.level+1)%self.levels.length;self.loadLevel(self.level);},1500);this._timeouts.push(t5);}
    },
    restart(){this.loadLevel(this.level);},
    cellClass(c){if(c.t==='W')return'cell-wall';if(c.t==='G')return'cell-goal';return'cell-empty';},
    cellIcon(c){if(c.player)return'@';if(c.box&&c.t==='G')return'★';if(c.box)return'■';if(c.t==='G')return'·';return'';},
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();this.loadLevel(0);}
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
.game-board{background-color:#0f0f23;border-radius: 8px;margin-left: 12px;margin-right: 12px;margin-top: 8px;flex-direction:column;flex-shrink:0;}
.board-row{flex-direction:row;}
.cell{width:36px;height:36px;border-radius: 4px;margin: 4px;justify-content:center;align-items:center;}
.cell-wall{background-color:#6d4c41;}
.cell-goal{background-color:#1a472a;}
.cell-empty{background-color:#263238;}
.cell-t{color:#fff;font-size:18px;font-weight:bold;text-align:center;}
.control-area{width:330px;margin-top: 4px;flex-direction:column;align-items:center;}
.slider-row{flex-direction:row;align-items:center;margin-bottom: 4px;width:100%;}
.arrow-lbl{color:#bcaaa4;font-size:18px;width:48px;text-align:center;}
.btn-reset{background-color:#795548;border-radius: 8px;height:30px;justify-content:center;align-items:center;margin-top: 8px;padding-left: 24px;padding-right: 24px;}
.btn-reset-t{color:#fff;font-size: 16px;}
.msg-win{background-color:#27ae60;border-radius:12px;padding: 6px 30px;margin-left: 12px;margin-right: 12px;margin-top: 8px;}
.msg-win-t{color:#fff;font-size: 20px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-reset:active { opacity: 0.65; }
</style>
