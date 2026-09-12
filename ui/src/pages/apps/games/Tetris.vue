<template>
  <div class="root" ref="root" @ts="ts" @te="te">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '400px', height: '220px' }">
      <div class="body">
        <div class="board-canvas-wrap">
          <div class="board-canvas">
            <div v-for="(row, r) in displayBoard" :key="'r'+r" class="board-row">
              <div v-for="(cell, c) in row" :key="'c'+c" class="cell" :style="{ backgroundColor: cell||'#0d1117' }"></div>
            </div>
          </div>
        </div>
        <div class="panel">
          <text class="panel-lbl">下一个</text>
          <div class="next-canvas">
            <div v-for="(row, r) in nextDisplay" :key="'nr'+r" class="next-row">
              <div v-for="(cell, c) in row" :key="'nc'+c" class="next-cell" :style="{ backgroundColor: cell||'#0d1117' }"></div>
            </div>
          </div>
          <text class="panel-lbl" style="margin-top: 4px;">得分</text>
          <text class="panel-val">{{ score }}</text>
          <text class="panel-lbl" style="margin-top: 4px;">行数</text>
          <text class="panel-val">{{ lines }}</text>
            <div v-show="running&&!paused" class="ctrl-grid">
              <div class="cb" @click="move(-1)"><text class="ct">◀</text></div>
              <div class="cb" @click="move(1)"><text class="ct">▶</text></div>
              <div class="cb" @click="rotate"><text class="ct">↻</text></div>
              <div class="cb cb-drop" @click="drop"><text class="ct">▼ 下落</text></div>
              <div class="cb cb-pause" @click="togglePause"><text class="ct">⏸</text></div>
            </div>
            <div v-show="paused" class="pause-hint"><text class="pause-hint-t">已暂停</text></div>
            <div v-show="!running && !paused" class="start-btn" @click="start"><text class="start-t">{{ gameOver ? '重来' : '开始' }}</text></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
var BW=10,BH=13;
var PIECES=[
  {s:[[1,1,1,1]],c:'#58a6ff'},{s:[[1,1],[1,1]],c:'#f0e68c'},{s:[[0,1,0],[1,1,1]],c:'#da70d6'},
  {s:[[1,0,0],[1,1,1]],c:'#ffa500'},{s:[[0,0,1],[1,1,1]],c:'#1e90ff'},
  {s:[[0,1,1],[1,1,0]],c:'#3cb371'},{s:[[1,1,0],[0,1,1]],c:'#ff6347'}
];
function rotCW(s){var rows=s[0].length,cols=s.length,n=[];for(var i=0;i<rows;i++){n.push([]);for(var j=cols-1;j>=0;j--)n[i].push(s[j][i]);}return n;}
function newBoard(){var b=[];for(var r=0;r<BH;r++){var row=[];for(var c=0;c<BW;c++)row.push('');b.push(row);}return b;}
function cloneB(b){var out=[];for(var i=0;i<b.length;i++)out.push(b[i].slice());return out;}
export default {
  name:'TetrisDiv',
  data(){return{board:newBoard(),piece:null,next:null,px:0,py:0,score:0,lines:0,running:false,gameOver:false,paused:false,_t:null,_dropping:false,_animationId:null,_lastTime:0,_accumulator:0,_stepInterval:450,scale:1}},
  computed:{
    displayBoard(){
      var b=cloneB(this.board);
      if(this.piece){var s=this.piece.s,col=this.piece.c,x=this.px,y=this.py;for(var r=0;r<s.length;r++)for(var cc=0;cc<s[r].length;cc++){if(s[r][cc]&&y+r>=0&&y+r<BH&&x+cc>=0&&x+cc<BW)b[y+r][x+cc]=col;}}
      return b;
    },
    nextDisplay(){
      var ng=[['','','',''],['','','',''],['','','',''],['','','','']];
      if(this.next){var ns=this.next.s,nc=this.next.c;var or=Math.floor((4-ns.length)/2),oc=Math.floor((4-ns[0].length)/2);for(var rr=0;rr<ns.length;rr++)for(var cc=0;cc<ns[rr].length;cc++){if(ns[rr][cc])ng[or+rr][oc+cc]=nc;}}
      return ng;
    }
  },
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = Math.min(2.0, rect.width / 400);
      });
    },
    ts(e){if(!e||!e.touches||!e.touches[0])return;this._tx=e.touches[0].clientX;this._ty=e.touches[0].clientY;},
    te(e){if(this.paused||!this.running)return;if(!e||!e.changedTouches||!e.changedTouches[0])return;var dx=e.changedTouches[0].clientX-this._tx,dy=e.changedTouches[0].clientY-this._ty;if(Math.abs(dx)<15&&Math.abs(dy)<15)return;if(Math.abs(dx)>Math.abs(dy)){if(dx>0)this.move(1);else this.move(-1);}else{if(dy>0)this.drop();else this.rotate();}},
    randPiece(){var p=PIECES[Math.floor(Math.random()*PIECES.length)];var s=[];for(var i=0;i<p.s.length;i++)s.push(p.s[i].slice());return{s:s,c:p.c};},
    fits(s,x,y,b){for(var r=0;r<s.length;r++)for(var c=0;c<s[r].length;c++){if(!s[r][c])continue;var nx=x+c,ny=y+r;if(nx<0||nx>=BW||ny>=BH)return false;if(ny>=0&&b[ny][nx])return false;}return true;},
    start(){this.board=newBoard();this.score=0;this.lines=0;this.gameOver=false;this.paused=false;this._dropping=false;this.next=this.randPiece();this.running=true;this.spawn();if(this._t)clearInterval(this._t);if(this._animationId)cancelAnimationFrame(this._animationId);this._lastTime=Date.now();this._accumulator=0;this.gameLoop();},
    gameLoop(){var self=this;var now=Date.now();this._accumulator+=now-this._lastTime;this._lastTime=now;while(this._accumulator>=this._stepInterval){if(!this.running)break;this.tick();this._accumulator-=this._stepInterval;}if(this.running&&!this.paused)this._animationId=requestAnimationFrame(function(){self.gameLoop();});},
    spawn(){this.piece=this.next;this.next=this.randPiece();this.px=Math.floor((BW-this.piece.s[0].length)/2);this.py=-1;if(!this.fits(this.piece.s,this.px,this.py,this.board)){this.running=false;this.gameOver=true;if(this._t)clearInterval(this._t);if(this._animationId)cancelAnimationFrame(this._animationId);}},
    tick(){if(this.fits(this.piece.s,this.px,this.py+1,this.board))this.py++;else this.lock();},
    lock(){
      var s=this.piece.s,col=this.piece.c,x=this.px,y=this.py;
      for(var r=0;r<s.length;r++)for(var cc=0;cc<s[r].length;cc++){if(s[r][cc]&&y+r>=0)this.$set(this.board[y+r], x+cc, col);}
      var cleared=0;
      for(var row=BH-1;row>=0;row--){var full=true;for(var ci=0;ci<BW;ci++){if(!this.board[row][ci]){full=false;break;}}if(full){this.board.splice(row,1);var empty=[];for(var ci2=0;ci2<BW;ci2++)empty.push('');this.board.unshift(empty);cleared++;row++;}}
      if(cleared>0){this.lines+=cleared;var pts=[0,40,100,300,1200];this.score+=pts[Math.min(cleared,4)];this.$emit('score',this.score);}
      this._dropping=false;this.spawn();
    },
    move(dx){if(!this.running||this.paused)return;if(this.fits(this.piece.s,this.px+dx,this.py,this.board)){this.px+=dx;}},
    rotate(){if(!this.running||this.paused)return;var r=rotCW(this.piece.s);if(this.fits(r,this.px,this.py,this.board))this.piece.s=r;else if(this.fits(r,this.px-1,this.py,this.board)){this.px--;this.piece.s=r;}else if(this.fits(r,this.px+1,this.py,this.board)){this.px++;this.piece.s=r;}},
    drop(){if(!this.running||this.paused||this._dropping)return;this._dropping=true;while(this.fits(this.piece.s,this.px,this.py+1,this.board))this.py++;this.lock();},
    togglePause(){if(!this.running&&!this.paused)return;if(this.paused){this.paused=false;this.running=true;this._lastTime=Date.now();this._accumulator=0;this.gameLoop();}else{if(this._animationId)cancelAnimationFrame(this._animationId);this.paused=true;this.running=false;}},
    onShow(){
      this.updateScale();
      if(!this.running&&!this.gameOver)this.start();
    }
  },
  beforeDestroy(){
    if(this._animationId)cancelAnimationFrame(this._animationId);
    if(this._t)clearInterval(this._t);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
};
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.body{width:400px;flex:1;flex-direction:row;background-color:#0d1117;}
.board-canvas-wrap{flex:1;justify-content:center;align-items:center;}
.board-canvas{width:166px;height:214px;background-color:#0d1117;flex-direction:column;padding: 4px;border-width:1px;border-color:#30363d;}
.board-row{flex-direction:row;}
.cell{width:16px;height:16px;}
.panel{width:220px;padding-left: 12px;padding-top: 12px;flex-direction:column;overflow:hidden;border-left-width:1px;border-left-color:#30363d;}
.panel-lbl{color:#8b949e;font-size:12px;margin-bottom: 4px;}
.panel-val{color:#c9d1d9;font-size:14px;font-weight:bold;margin-bottom: 8px;}
.next-canvas{width:54px;height:54px;background-color:#0d1117;margin-top: 4px;margin-bottom: 8px;flex-direction:column;flex-shrink:0;border-width:1px;border-color:#30363d;}
.next-row{flex-direction:row;}
.next-cell{width:13px;height:13px;}
.start-btn{background-color:#238636;border-radius:8px;padding-left: 20px;padding-right: 20px;height:36px;justify-content:center;align-items:center;margin-top: 12px;}
.start-t{color:#ffffff;font-size:14px;font-weight:bold;}
.ctrl-grid{flex-direction:row;flex-wrap:wrap;width:200px;margin-top: 8px;}
.cb{width:54px;height:30px;background-color:#21262d;border-radius: 8px;margin-right: 8px;margin-bottom: 8px;justify-content:center;align-items:center;}
.cb-drop{width:114px;}
.cb-pause{background-color:#1f3a4a;}
.ct{color:#c9d1d9;font-size:12px;font-weight:bold;}
.pause-hint{margin-top: 12px;align-items:center;}
.pause-hint-t{color:#8b949e;font-size:14px;}

/* auto-added press states */
.cb:active { opacity: 0.65; }
.cb-drop:active { opacity: 0.65; }
.cb-pause:active { opacity: 0.65; }
.start-btn:active { opacity: 0.65; }
</style>
