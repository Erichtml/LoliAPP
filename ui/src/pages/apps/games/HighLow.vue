<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="card-area">
          <text class="card-label">当前牌 (筹码：{{ chips }})</text>
          <div class="card-display">
            <text :class="['card-val',current.suit==='♥'||current.suit==='♦'?'card-red':'card-black']">{{ current.display }}</text>
          </div>
          <text v-if="result" :class="['result-t',result==='win'?'result-win':'result-lose']">{{ resultText }}</text>
          <text class="streak-t">连赢：{{ streak }}</text>
        </div>
        <div class="bet-panel">
          <div class="bet-row">
            <div class="bet-btn" @click="bet=Math.max(10,bet-10)"><text class="bet-btn-t">-</text></div>
            <text class="bet-amount">{{ bet }}</text>
            <div class="bet-btn" @click="bet=Math.min(chips,bet+10)"><text class="bet-btn-t">+</text></div>
          </div>
          <div class="guess-row">
            <div class="guess-btn guess-high" @click="guess('high')"><text class="guess-t">大</text></div>
            <div class="guess-btn guess-low" @click="guess('low')"><text class="guess-t">小</text></div>
          </div>
          <text class="hint-t">A 最小，K 最大，同值平局返还</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">比大小：猜下一张牌比当前大还是小</text></div>
    </div>
  </div>
</template>

<script>
var VALS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
var SUITS=['♠','♥','♣','♦'];
function cardVal(v){return VALS.indexOf(v)+1;}
function shuffle(arr){for(var i=arr.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var tmp=arr[i];arr[i]=arr[j];arr[j]=tmp;}return arr;}

export default {
  name:'HighLowCanvas',
  data(){
    var deck=this.genDeck();
    return{deck:deck,chips:500,bet:50,current:deck.pop(),result:null,resultText:'',streak:0,score:500,scale:1,_timeouts:[]};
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
        this.scale = rect.width / 960;
      });
    },
    genDeck(){
      var deck=VALS.reduce(function(acc,v){return acc.concat(SUITS.map(function(s){return{val:v,suit:s,display:v+s};}))},[]);
      return shuffle(deck);
    },
    guess(dir){
      if(!this.deck.length)this.deck=this.genDeck();
      var next=this.deck.pop();
      var cv=cardVal(this.current.val),nv=cardVal(next.val);
      var win=(dir==='high'&&nv>cv)||(dir==='low'&&nv<cv);
      var push=nv===cv;
      if(push){this.result='push';this.resultText='平局！返还筹码';}
      else if(win){this.chips+=this.bet;this.streak++;this.result='win';this.resultText='赢了！+'+this.bet;this.score=this.chips;this.$emit('score',this.score);}
      else{this.chips-=this.bet;this.streak=0;this.result='lose';this.resultText='输了 -'+this.bet;this.score=this.chips;this.$emit('score',this.score);}
      this.current=next;
      if(this.chips<=0){this.chips=200;this.result='broke';this.resultText='破产！补充 200';this.score=this.chips;this.$emit('score',this.score);}
      var self=this;
      var _tid=setTimeout(function(){self.result=null;},1500);this._timeouts.push(_tid);
    },
    onShow(){this.updateScale();}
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
.main{width:960px;height:390px;flex-direction:row;background-color:#1a0a2e;border-radius: 12px;overflow:hidden;}
.card-area{flex:1;justify-content:center;align-items:center;background-color:#120820;}
.card-label{color:#aaa;font-size: 20px;margin-bottom: 8px;}
.card-display{background-color:#fff;border-radius: 16px;padding: 18px 30px;}
.card-val{font-size:78px;font-weight:bold;}
.card-red{color:#e74c3c;}
.card-black{color:#111;}
.result-t{font-size:24px;font-weight:bold;margin-top: 12px;}
.result-win{color:#27ae60;}
.result-lose{color:#e74c3c;}
.streak-t{color:#888;font-size:18px;margin-top: 8px;}
.bet-panel{width:360px;background-color:#0e0620;padding: 20px;flex-direction:column;justify-content:center;align-items:center;}
.bet-row{flex-direction:row;margin-bottom: 20px;}
.bet-btn{background-color: #777777;border-radius: 8px;padding: 12px 21px;}
.bet-btn:active{opacity:0.8;}
.bet-btn-t{color:#fff;font-size:27px;}
.bet-amount{color:#f0c040;font-size:33px;font-weight:bold;margin-left: 20px;margin-right: 20px;}
.guess-row{flex-direction:row;margin-bottom: 16px;}
.guess-btn{border-radius:12px;padding: 18px 36px;margin-right: 12px;}
.guess-btn:active{opacity:0.8;}
.guess-t{color:#fff;font-size:24px;font-weight:bold;}
.guess-high{background-color:#e74c3c;}
.guess-low{background-color:#3498db;}
.hint-t{color: #777777;font-size: 16px;text-align:center;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.guess-high:active { opacity: 0.65; }
.guess-low:active { opacity: 0.65; }
</style>
