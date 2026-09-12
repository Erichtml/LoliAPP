<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="input-area">
          <div class="num-display"><text class="num-t">{{ inputNum||'__' }}</text></div>
          <div class="keypad">
            <div class="key-row">
              <div v-for="n in [1,2,3]" :key="n" class="key-btn" @click="press(n)"><text class="key-t">{{ n }}</text></div>
            </div>
            <div class="key-row">
              <div v-for="n in [4,5,6]" :key="n" class="key-btn" @click="press(n)"><text class="key-t">{{ n }}</text></div>
            </div>
            <div class="key-row">
              <div v-for="n in [7,8,9]" :key="n" class="key-btn" @click="press(n)"><text class="key-t">{{ n }}</text></div>
            </div>
            <div class="key-row">
              <div class="key-btn key-del" @click="del"><text class="key-del-t">⌫</text></div>
              <div class="key-btn" @click="press(0)"><text class="key-t">0</text></div>
              <div class="key-btn key-guess" @click="guess"><text class="key-guess-t">猜!</text></div>
            </div>
          </div>
        </div>
        <div class="history-panel">
          <div v-if="hint" :class="['hint-box',hint==='hit'?'hint-hit':hint==='big'?'hint-big':'hint-small']">
            <text class="hint-t">{{ hint==='big'?'⬇ 太大了!':hint==='small'?'⬆ 太小了!':'[!] 猜对了!' }}</text>
          </div>
          <text class="hist-title">猜测记录 (剩{{ guessLeft }}次)</text>
          <div v-for="(g,i) in guesses.slice().reverse()" :key="i" class="hist-item">
            <text class="hist-num">{{ g.num }}</text>
            <text :class="['hist-res',g.result==='hit'?'res-hit':g.result==='big'?'res-big':'res-small']">{{ g.result==='hit'?'✓':g.result==='big'?'↓大':'↑小' }}</text>
          </div>
          <div v-if="won||lost" class="btn-replay" @click="newGame">
            <text class="btn-replay-t">{{ won?'赢了！点击重玩':'答案:'+secret+' 重玩' }}</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">猜数字：在有限次数内猜出 1-50 之间的数字</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'GuessNumberCanvas',
  data(){return{secret:Math.floor(Math.random()*50)+1,inputNum:'',guessLeft:10,guesses:[],hint:null,won:false,lost:false,score:0}},
  methods:{
    press(n){if(this.won||this.lost)return;if(String(this.inputNum).length<3)this.inputNum=String(this.inputNum)+n;},
    del(){this.inputNum=String(this.inputNum).slice(0,-1);},
    guess(){
      if(this.won||this.lost||!this.inputNum)return;
      var n=parseInt(this.inputNum);this.inputNum='';this.guessLeft--;
      var r=n===this.secret?'hit':n>this.secret?'big':'small';
      this.guesses.push({num:n,result:r}),this.hint=r;
      if(r==='hit'){this.won=true;this.score=this.guessLeft*10;this.$emit('score',this.score);}
      else if(this.guessLeft===0){this.lost=true;}
    },
    newGame(){this.secret=Math.floor(Math.random()*50)+1;this.inputNum='';this.guessLeft=10;this.guesses=[];this.hint=null;this.won=false;this.lost=false;},
    onShow(){this.newGame();}
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;}
.main{width:960px;height:390px;flex-direction:row;background-color:#0a1a3e;border-radius:12px;overflow:hidden;}
.input-area{width:480px;padding: 8px;flex-direction:column;justify-content:center;align-items:center;}
.num-display{background-color:#1a1a2e;border-radius: 12px;padding: 12px 30px;margin-bottom: 12px;}
.num-t{color:#f0c040;font-size:42px;font-weight:bold;}
.keypad{flex-direction:column;}
.key-row{flex-direction:row;margin-bottom: 8px;}
.key-btn{width:108px;height:54px;background-color:#1565c0;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.key-btn:active{opacity:0.8;}
.key-t{color:#fff;font-size:27px;font-weight:bold;}
.key-del{background-color:#7f8c8d;}
.key-del-t{color:#fff;font-size:24px;}
.key-guess{background-color:#27ae60;}
.key-guess-t{color:#fff;font-size: 22px;font-weight:bold;}
.history-panel{flex:1;background-color:#060e20;padding: 12px;flex-direction:column;}
.hint-box{border-radius:12px;padding: 12px;margin-bottom: 12px;align-items:center;}
.hint-hit{background-color:#27ae60;}
.hint-big{background-color:#c62828;}
.hint-small{background-color:#1565c0;}
.hint-t{color:#fff;font-size: 22px;font-weight:bold;}
.hist-title{color:#f0c040;font-size:18px;margin-bottom: 8px;}
.hist-item{flex-direction:row;justify-content:space-between;padding: 5px 0;border-bottom-width:2px;border-bottom-color:#1a2e50;border-bottom-style:solid;}
.hist-num{color:#aaa;font-size:18px;}
.hist-res{font-size:18px;}
.res-hit{color:#27ae60;}
.res-big{color:#e74c3c;}
.res-small{color:#3498db;}
.btn-replay{background-color:#1a1a3e;border-radius:12px;padding: 12px;margin-top: 8px;align-items:center;}
.btn-replay:active{opacity:0.8;}
.btn-replay-t{color:#4fc;font-size: 20px;}

/* auto-added press states */
.key-del:active { opacity: 0.65; }
.key-guess:active { opacity: 0.65; }
</style>
