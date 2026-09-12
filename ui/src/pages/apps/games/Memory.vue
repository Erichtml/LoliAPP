<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="info-row">
        <text class="info-t">配对：{{ matched }}/{{ total }}</text>
        <text class="info-t">翻牌：{{ flips }}</text>
        <text class="info-t">耗时：{{ timeStr }}</text>
      </div>
      <div class="board">
        <div v-for="(row, r) in grid" :key="'r'+r" class="board-row">
          <div v-for="(card, c) in row" :key="'c'+c" class="card"
            :class="card.matched?'card-matched':(card.flipped?'card-flipped':'card-back')"
            :style="card.flipped||card.matched?{backgroundColor:card.color}:{}"
            @click="flip(r,c)">
            <text class="card-t">{{ (card.flipped||card.matched)?card.icon:'?' }}</text>
          </div>
        </div>
      </div>
      <div class="btn-row">
        <div :class="['btn-diff',cols===4?'btn-diff-active':'']" @click="init(4)"><text class="btn-diff-t">4×4</text></div>
        <div :class="['btn-diff',cols===6?'btn-diff-active':'']" @click="init(6)"><text class="btn-diff-t">6×4</text></div>
        <div v-if="won" class="win-msg"><text class="win-t">全部配对！</text></div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">记忆翻牌：配对相同的图案</text></div>
    </div>
  </div>
</template>

<script>
var PAIRS=[
  {icon:'★',color:'#e67e22'},{icon:'♥',color:'#3498db'},{icon:'◆',color:'#95a5a6'},
  {icon:'●',color:'#27ae60'},{icon:'▲',color:'#34495e'},{icon:'■',color:'#e74c3c'},
  {icon:'✿',color:'#f39c12'},{icon:'♦',color:'#7f8c8d'},{icon:'♠',color:'#d4ac0d'},
  {icon:'♣',color:'#e6b8a2'},{icon:'❀',color:'#ff69b4'},{icon:'◈',color:'#f0c040'}
];
export default {
  name:'MemoryDiv',
  data(){return{grid:[],flipped:[],matched:0,total:0,flips:0,time:0,running:false,won:false,score:0,cols:6,rows:4,selected:null,animating:false,scale:1,_t:null,_timeouts:[]}},
  computed:{timeStr(){var m=Math.floor(this.time/60),s=this.time%60;return m+':'+(s<10?'0'+s:s);}},
  mounted(){this.init(4);this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    init(cols){
      this.cols=cols;this.rows=4;
      var pairs=this.cols*this.rows/2;
      var tmp=PAIRS.slice(0,pairs);
      var items=tmp.concat(tmp).sort(function(){return Math.random()-0.5;});
      this.grid=[];
      for(var r=0;r<this.rows;r++){var row=[];for(var c=0;c<this.cols;c++){row.push({icon:items[r*this.cols+c].icon,color:items[r*this.cols+c].color,flipped:false,matched:false});}this.grid.push(row);}
      this.flipped=[];this.matched=0;this.total=pairs;this.flips=0;this.time=0;this.won=false;this.selected=null;this.animating=false;
      clearInterval(this._t);this.running=true;
      var self=this;this._t=setInterval(function(){self.time++;},1000);
    },
    flip(r,c){
      if(this.animating)return;
      var card=this.grid[r][c];
      if(card.flipped||card.matched||this.flipped.length>=2)return;
      card.flipped=true;this.flipped.push([r,c]);this.flips++;
      if(this.flipped.length===2){
        this.animating=true;
        var self=this;
        var r1=this.flipped[0][0],c1=this.flipped[0][1];
        var r2=this.flipped[1][0],c2=this.flipped[1][1];
        if(this.grid[r1][c1].icon===this.grid[r2][c2].icon){
          var _tm1=setTimeout(function(){
            self.grid[r1][c1].matched=true;self.grid[r2][c2].matched=true;
            self.matched++;self.flipped=[];self.animating=false;
            if(self.matched===self.total){self.won=true;self.running=false;clearInterval(self._t);self.score=Math.max(0,1000-self.flips*10-self.time);self.$emit('score',self.score);}
            var newGrid=[];for(var i=0;i<self.rows;i++){var row=[];for(var j=0;j<self.cols;j++)row.push(Object.assign({},self.grid[i][j]));newGrid.push(row);}self.grid=newGrid;
          },300);self._timeouts.push(_tm1);
        }else{
          var _tm2=setTimeout(function(){
            self.grid[r1][c1].flipped=false;self.grid[r2][c2].flipped=false;
            self.flipped=[];self.animating=false;
            var newGrid=[];for(var i=0;i<self.rows;i++){var row=[];for(var j=0;j<self.cols;j++)row.push(Object.assign({},self.grid[i][j]));newGrid.push(row);}self.grid=newGrid;
          },800);self._timeouts.push(_tm2);
        }
      }
      var newGrid2=[];for(var i=0;i<this.rows;i++){var row2=[];for(var j=0;j<this.cols;j++)row2.push(Object.assign({},this.grid[i][j]));newGrid2.push(row2);}this.grid=newGrid2;
    },
    onShow(){this.init(4);this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);clearInterval(this._t);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.info-row{flex-direction:row;margin: 4px 12px;align-items:center;}
.info-t{color:#aaa;font-size:18px;margin-right: 12px;}
.board{background-color:#2c3e50;border-radius:12px;margin: 0 12px 9px 12px;flex-direction:column;padding: 4px;}
.board-row{flex-direction:row;}
.card{width:39px;height:39px;margin: 4px;justify-content:center;align-items:center;border-width:2px;border-color:#5d6d7e;}
.card-back{background-color:#2c3e50;}
.card-flipped{border-color:#fff;}
.card-matched{border-color:#f1c40f;border-width:3px;}
.card-t{color:#fff;font-size:21px;font-weight:bold;text-align:center;}
.btn-row{flex-direction:row;margin: 8px 12px;align-items:center;}
.btn-diff{background-color:#7d3c98;border-radius: 8px;padding-left: 24px;padding-right: 24px;height:42px;justify-content:center;align-items:center;margin-right: 8px;}
.btn-diff-t{color:#fff;font-size:18px;}
.btn-diff-active{background-color:#9b59b6;}
.win-msg{background-color:#9b59b6;border-radius:12px;padding-left: 32px;padding-right: 32px;height:42px;justify-content:center;align-items:center;margin-left: 8px;}
.win-t{color:#fff;font-size:21px;font-weight:bold;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.card:active { opacity: 0.65; }
.btn-diff:active { opacity: 0.65; }
.btn-diff-active:active { opacity: 0.65; }
</style>
