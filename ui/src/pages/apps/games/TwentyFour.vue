<template>
  <div class="root" ref="root" @click="onTap">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="game-board">
        <div class="btns-area">
          <div class="btns-row">
            <div class="op-btn" @click="addOp('+')"><text class="op-t">+</text></div>
            <div class="op-btn" @click="addOp('-')"><text class="op-t">-</text></div>
            <div class="op-btn" @click="addOp('×')"><text class="op-t">×</text></div>
            <div class="op-btn" @click="addOp('÷')"><text class="op-t">÷</text></div>
          </div>
          <div class="btns-row">
            <div class="op-btn op-btn-red" @click="addOp('(')"><text class="op-t">(</text></div>
            <div class="op-btn op-btn-red" @click="addOp(')')"><text class="op-t">)</text></div>
            <div class="op-btn op-btn-brown" @click="clearExpr"><text class="op-t">清除</text></div>
            <div class="op-btn op-btn-green" @click="check"><text class="op-t">验证</text></div>
          </div>
        </div>
        <div class="expr-area">
          <text class="expr-t">{{ expr||'选数字和运算符' }}</text>
        </div>
        <div v-if="result" class="result-area" :class="result==='correct'?'result-correct':'result-wrong'">
          <text class="result-t">{{ result==='correct'?'✓ 正确！+20':result==='wrong'?'✗ 不等于 24':'已跳过' }}</text>
        </div>
        <div class="cards-area">
          <div v-for="(n, i) in nums" :key="i" class="card" :class="selected===i||used[i]?'card-selected':''" @click="selectNum(i)">
            <text class="card-t">{{ n }}</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">24点：用四张数字运算得出24</text></div>
    </div>
  </div>
</template>

<script>
var SOLVABLE=[[1,2,3,4],[1,2,3,6],[1,2,4,5],[1,2,4,6],[1,2,5,6],[1,3,4,5],[1,3,4,6],[1,3,5,6],[1,4,5,6],[2,3,4,5],[2,3,4,6],[2,3,5,6],[2,4,5,6],[3,4,5,6],[1,1,2,3],[1,1,2,4],[1,1,2,5],[1,1,2,6],[1,1,3,4],[1,1,3,5],[1,1,3,6],[1,1,4,5],[1,1,4,6],[1,1,5,6],[1,2,2,3],[1,2,2,4],[1,2,2,5],[1,2,2,6],[1,2,3,3],[1,2,3,5],[1,2,5,5],[1,2,6,6],[1,3,3,4],[1,3,3,5],[1,3,3,6],[1,3,4,4],[1,3,5,5],[1,3,6,6],[1,4,4,5],[1,4,4,6],[1,4,5,5],[1,4,6,6],[1,5,5,6],[1,5,6,6],[2,2,3,4],[2,2,3,5],[2,2,3,6],[2,2,4,5],[2,2,4,6],[2,2,5,6],[2,3,3,4],[2,3,3,5],[2,3,3,6],[2,3,4,4],[2,3,5,5],[2,3,6,6],[2,4,4,5],[2,4,4,6],[2,4,5,5],[2,4,6,6],[2,5,5,6],[2,5,6,6],[3,3,4,5],[3,3,4,6],[3,3,5,6],[3,4,4,5],[3,4,4,6],[3,4,5,5],[3,4,6,6],[3,5,5,6],[3,5,6,6],[4,4,5,6],[4,5,5,6],[4,5,6,6],[1,1,1,4],[1,1,1,5],[1,1,1,6],[1,2,3,4],[1,1,4,6],[2,2,2,3],[2,2,2,6],[2,2,3,4],[2,3,4,4],[3,3,3,3],[1,3,8,8],[2,2,4,4],[1,1,5,5],[2,3,3,3],[1,1,6,6],[4,4,4,3],[3,3,4,4],[1,2,4,4],[2,4,4,4],[1,3,3,3],[1,4,4,4],[2,2,6,6],[3,4,4,4],[2,3,6,6],[1,5,5,5],[3,3,6,6],[2,4,5,6],[1,2,6,6],[5,5,5,4],[4,5,6,6],[5,5,6,6]];var _seen=new Set();SOLVABLE=SOLVABLE.filter(function(a){var k=JSON.stringify(a);if(_seen.has(k))return false;_seen.add(k);return true;});
function shuffle(arr){var a=arr.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}
export default {
  name:'TwentyFourDiv',
  data(){return{nums:[],used:[],selected:null,expr:'',result:null,score:0,timeLeft:120,started:false,scale:1,_timer:null,_timeouts:[],_resizeHandler:null}},
  methods:{
    newGame(){
      var self=this;
      for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);this._timeouts=[];
      var combo=SOLVABLE[Math.floor(Math.random()*SOLVABLE.length)];
      this.nums=shuffle(combo);this.used=[false,false,false,false];this.selected=null;this.expr='';this.result=null;
      clearInterval(this._timer);this.timeLeft=120;this.started=true;
      this._timer=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){clearInterval(self._timer);self.started=false;}},1000);
    },
    selectNum(i){
      if(this.selected===i){this.$set(this.used,i,false);var marker='_N'+i+'_';var idx=this.expr.indexOf(marker);if(idx>=0)this.expr=this.expr.substring(0,idx)+this.expr.substring(idx+marker.length);this.selected=null;}
      else if(!this.used[i]){if(this.selected!==null){this.expr+='_N'+i+'_';this.$set(this.used,i,true);this.selected=null;}else{this.selected=i;this.expr+='_N'+i+'_';this.$set(this.used,i,true);}}
      else{this.selected=null;}
    },
    addOp(op){this.expr+=op;},
    clearExpr(){this.expr='';this.used=[false,false,false,false];this.selected=null;this.result=null;},
    check(){
      var self=this;
      try{var e=this.expr.replace(/_N(\d+)_/g,function(m,p1){return self.nums[parseInt(p1)];}).replace(/×/g,'*').replace(/÷/g,'/');var r=this.calcExp(e);if(r!==null&&Math.abs(r-24)<0.001){this.result='correct';this.score+=20;this.$emit('score',this.score);var _tt=setTimeout(function(){self.newGame();},1000);self._timeouts.push(_tt);}else{this.result='wrong';}}catch(e){this.result='wrong';}
    },
    calcExp(expr){expr=expr.replace(/\s+/g,'');try{if(/[^0-9+\-*/().]/.test(expr))return null;var pos={i:0};var result=this.parseExpr(expr,pos);if(pos.i!==expr.length)return null;return result;}catch(e){return null;}},
    parseExpr(expr,pos){var left=this.parseTerm(expr,pos);while(pos.i<expr.length&&(expr[pos.i]==='+'||expr[pos.i]==='-')){var op=expr[pos.i++];var right=this.parseTerm(expr,pos);if(op==='+')left=left+right;else left=left-right;}return left;},
    parseTerm(expr,pos){var left=this.parseFactor(expr,pos);while(pos.i<expr.length&&(expr[pos.i]==='*'||expr[pos.i]==='/')){var op=expr[pos.i++];var right=this.parseFactor(expr,pos);if(op==='*')left=left*right;else{if(right===0)return null;left=left/right;}}return left;},
    parseFactor(expr,pos){if(expr[pos.i]==='('){pos.i++;var val=this.parseExpr(expr,pos);if(expr[pos.i]===')')pos.i++;return val;}var num='';while(pos.i<expr.length&&expr[pos.i]>='0'&&expr[pos.i]<='9'){num+=expr[pos.i++];}return num===''?null:parseFloat(num);},
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onTap(){},
    onShow(){this.updateScale();this.newGame();}
  },
  mounted(){this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);this.newGame();},
  beforeDestroy(){clearInterval(this._timer);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.game-board{flex-direction:column;padding: 12px;}
.btns-area{flex-direction:row;margin-bottom: 8px;}
.btns-row{flex-direction:row;margin-right: 12px;}
.op-btn{width:84px;height:60px;background-color:#1a5c1a;border-radius: 8px;justify-content:center;align-items:center;margin-right: 8px;}
.op-btn-red{background-color:#3a1010;}
.op-btn-brown{background-color:#5d4037;}
.op-btn-green{background-color:#27ae60;}
.op-t{color:#fff;font-size:30px;font-weight:bold;text-align:center;}
.expr-area{height:60px;border-width:3px;border-color:#f0c040;border-radius:12px;justify-content:center;align-items:center;margin-bottom: 8px;}
.expr-t{color:#f0c040;font-size:30px;font-weight:bold;text-align:center;}
.result-area{height:42px;border-radius: 8px;justify-content:center;align-items:center;margin-bottom: 8px;}
.result-correct{background-color:#27ae60;}
.result-wrong{background-color:#e74c3c;}
.result-t{color:#fff;font-size:21px;font-weight:bold;text-align:center;}
.cards-area{flex-direction:row;justify-content:center;}
.card{width:96px;height:81px;background-color:#1e5c1e;border-radius:12px;margin: 8px;justify-content:center;align-items:center;}
.card-selected{background-color:#f0c040;}
.card-t{color:#fff;font-size:39px;font-weight:bold;text-align:center;}

/* auto-added press states */
.root:active { opacity: 0.65; }
.op-btn:active { opacity: 0.65; }
.op-btn-red:active { opacity: 0.65; }
.op-btn-brown:active { opacity: 0.65; }
.op-btn-green:active { opacity: 0.65; }
.card:active { opacity: 0.65; }
</style>
