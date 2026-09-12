<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="game-container">
      <div class="main">
        <div class="grid-board">
          <div v-for="(row, r) in grid" :key="'r'+r" class="grid-row">
            <div v-for="(ch, c) in row" :key="'c'+c" class="cell"
              :class="isHighlighted(r,c)?'cell-found':(isInDragPath(r,c)?'cell-drag':'')"
              @click="selectCell(r,c)">
              <text class="cell-t" :style="{ color: isHighlighted(r,c)?'#111':'#fff' }">{{ ch }}</text>
            </div>
          </div>
        </div>
        <div class="word-panel">
          <text class="wp-title">待找单词</text>
          <div v-for="(w,i) in words" :key="i" class="word-item">
            <text :class="foundWords.indexOf(w)>=0?'word-found':'word-t'">{{ foundWords.indexOf(w)>=0?'✓ '+w:w }}</text>
          </div>
          <div class="btn-new" @click="init"><text class="btn-new-t">新题目</text></div>
          <text v-show="found===words.length" class="msg-win">全部找到！</text>
        </div>
      </div>
    </div>
    <div class="ctrl-row"><text class="ctrl-t">找单词：在字母矩阵中找出隐藏单词</text></div>
  </div>
</div>
</template>

<script>
var WORD_LIST=[['CAT','DOG','SUN','MAP'],['RED','FAN','TEA','BIG'],['TOP','SIT','RUN','FLY']];
export default {
  name:'WordSearchDiv',
  data(){return{grid:[],words:[],foundWords:[],highlighted:[],sel:null,score:0,selStart:null,selPath:[],scale:1}},
  computed:{found(){return this.foundWords.length;}},
  methods:{
    init(){
      var idx=Math.floor(Math.random()*WORD_LIST.length);
      this.words=WORD_LIST[idx];this.foundWords=[];this.highlighted=[];
      this.grid=Array.from({length:10},function(){return Array.from({length:10},function(){return '';});});
      var self=this;
      this.words.forEach(function(w){self.placeWord(w);});
      for(var r=0;r<10;r++)for(var c=0;c<10;c++)if(!self.grid[r][c]){var ch='ABCDEFGHIJKLMNOPQRSTUVWXYZ';self.grid[r][c]=ch.charAt(Math.floor(Math.random()*26));}
      var newGrid=[];for(var i=0;i<10;i++){var row=[];for(var j=0;j<10;j++)row.push(self.grid[i][j]);newGrid.push(row);}self.grid=newGrid;
    },
    placeWord(w){
      var placed=false,attempts=0;
      while(!placed&&attempts<50){
        attempts++;
        var r=Math.floor(Math.random()*10),c=Math.floor(Math.random()*10);
        var dirs=[[0,1],[1,0],[1,1],[0,-1],[-1,0],[-1,-1],[1,-1],[-1,1]],dir=dirs[Math.floor(Math.random()*dirs.length)];
        var dr=dir[0],dc=dir[1],endR=r+(w.length-1)*dr,endC=c+(w.length-1)*dc;
        if(endR>=0&&endR<10&&endC>=0&&endC<10){
          var can=true,cells=[];
          for(var i=0;i<w.length;i++){var nr=r+i*dr,nc=c+i*dc;if(this.grid[nr][nc]!==''&&this.grid[nr][nc]!==w.charAt(i))can=false;cells.push([nr,nc]);}
          if(can){for(var ii=0;ii<w.length;ii++){var rr=r+ii*dr,cc=c+ii*dc;this.grid[rr][cc]=w.charAt(ii);}placed=true;}
        }
      }
    },
    selectCell(r,c){
      if(!this.selStart){this.selStart=[r,c];this.selPath=[[r,c]];return;}
      var sr=this.selStart[0],sc=this.selStart[1];
      var dr=r-sr,dc=c-sc;
      if(dr===0&&dc===0){this.selStart=null;this.selPath=[];return;}
      if(dr!==0&&dc!==0&&Math.abs(dr)!==Math.abs(dc)){this.selStart=null;this.selPath=[];return;}
      var path=[];var steps=Math.max(Math.abs(dr),Math.abs(dc));
      var stepR=dr===0?0:dr/Math.abs(dr),stepC=dc===0?0:dc/Math.abs(dc);
      for(var i=0;i<=steps;i++){path.push([sr+Math.round(i*stepR),sc+Math.round(i*stepC)]);}
      this.selPath=path;
      var str='';path.forEach(function(p){str+=this.grid[p[0]][p[1]];},this);
      var rev=str.split('').reverse().join('');
      var self=this;
      [str,rev].forEach(function(s){
        self.words.forEach(function(w){
          if(w===s&&self.foundWords.indexOf(w)<0){
            self.foundWords.push(w);self.score+=100;self.$emit('score',self.score);
            path.forEach(function(p){if(self.highlighted.indexOf(p[0]*10+p[1])<0)self.highlighted.push(p[0]*10+p[1]);});
          }
        });
      });
      this.selStart=null;this.selPath=[];
    },
    isHighlighted(r,c){return this.highlighted.indexOf(r*10+c)>=0;},
    isInDragPath(r,c){return this.selPath.some(function(p){return p[0]===r&&p[1]===c;});},
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();this.init();}
  },
  mounted(){
    this.updateScale();this.init();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  beforeDestroy(){
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-container{flex:1;justify-content:center;align-items:center;}
.main{flex-direction:row;width:960px;height:390px;}
.grid-board{background-color:#1a2a4e;border-radius: 8px;margin: 4px;flex-direction:column;padding: 4px;}
.grid-row{flex-direction:row;}
.cell{width:27px;height:27px;margin: 4px;justify-content:center;align-items:center;}
.cell-found{background-color:#f0c040;}
.cell-drag{background-color:#3498db;}
.cell-t{font-size:15px;font-weight:bold;text-align:center;}
.word-panel{flex:1;background-color:#060e20;padding: 8px;flex-direction:column;justify-content:center;margin-left: 12px;border-radius:12px;}
.wp-title{color:#f0c040;font-size:16px;font-weight:bold;margin-bottom: 8px;}
.word-item{padding: 3px 0;border-bottom-width:1px;border-bottom-color:#1a2a4e;border-bottom-style:solid;}
.word-t{font-size:15px;color:#fff;}
.word-found{color:#27ae60;font-weight:bold;font-size:15px;}
.btn-new{background-color:#0d2260;border-radius: 8px;padding: 8px;margin-top: 8px;justify-content:center;align-items:center;}
.btn-new-t{color:#fff;font-size:15px;}
.msg-win{color:#f0c040;font-size:16px;font-weight:bold;margin-top: 8px;text-align:center;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.cell:active { opacity: 0.65; }
.btn-new:active { opacity: 0.65; }
</style>
