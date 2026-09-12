<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main-field">
        <div class="game-area">
          <text class="label">庄家 ({{ dealerShowing?dealerTotal:'?' }})</text>
          <div class="card-row">
            <div v-for="(card,i) in dealerCards" :key="i" class="card" :style="{background:i===0&&!dealerShowing?'#1a5276':'#fff'}">
              <text class="card-t" :style="{color:i===0&&!dealerShowing?'#fff':(card.suit==='♥'||card.suit==='♦')?'#e74c3c':'#111'}">{{ i===0&&!dealerShowing?'?':card.display }}</text>
            </div>
          </div>
          <text class="label">你 ({{ playerTotal }})</text>
          <div class="card-row">
            <div v-for="(card,i) in playerCards" :key="i" class="card">
              <text class="card-t" :style="{color:(card.suit==='♥'||card.suit==='♦')?'#e74c3c':'#111'}">{{ card.display }}</text>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="bet-row">
            <div class="bet-btn" @click="bet=Math.max(10,bet-10)"><text class="bet-btn-t">-</text></div>
            <text class="bet-val">{{ bet }}</text>
            <div class="bet-btn" @click="bet=Math.min(chips,bet+10)"><text class="bet-btn-t">+</text></div>
          </div>
          <div v-show="!playing" class="action-btn deal-btn" @click="deal">
            <text class="action-t">发牌</text>
          </div>
          <div v-if="playing" class="btn-group">
            <div class="action-btn hit-btn" @click="hit"><text class="action-t">要牌</text></div>
            <div class="action-btn stand-btn" @click="stand"><text class="action-t">停牌</text></div>
          </div>
          <div v-if="msg" class="msg-box" :style="{background:msgColor}">
            <text class="msg-t">{{ msg }}</text>
          </div>
          <text class="chips-t">筹码: {{ chips }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">Blackjack：接近21点且不爆牌</text></div>
    </div>
  </div>
</template>
<script>
var VALS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'],SUITS=['♠','♣','♥','♦']
function cardVal(c){if(['J','Q','K'].indexOf(c.val)!==-1)return 10;if(c.val==='A')return 11;return parseInt(c.val)}
function total(cards){var t=0;for(var i=0;i<cards.length;i++)t+=cardVal(cards[i]);var aces=0;for(var i=0;i<cards.length;i++){if(cards[i].val==='A')aces++}while(t>21&&aces){t-=10;aces--}return t}
export default{
  name:'Blackjack',
  data(){return{chips:500,bet:50,deck:[],playerCards:[],dealerCards:[],playing:false,dealerShowing:false,msg:'',msgColor:'#27ae60',score:500,scale:1}},
  computed:{playerTotal(){return total(this.playerCards)},dealerTotal(){return total(this.dealerCards)}},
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
    newDeck(){
      var self=this;
      this.deck=VALS.reduce(function(acc,v){return acc.concat(SUITS.map(function(s){return {val:v,suit:s,display:v+s}}));},[]);
      for(var i=this.deck.length-1;i>0;i--){
        var j=Math.floor(Math.random()*(i+1));
        var tmp=this.deck[i];this.deck[i]=this.deck[j];this.deck[j]=tmp;
      }
    },
    draw(){
      if(this.deck.length===0) this.newDeck();
      return this.deck.pop();
    },
    deal(){if(this.chips<this.bet){this.msg='筹码不足!';this.msgColor='#e74c3c';return}
      this.newDeck();this.playerCards=[this.draw(),this.draw()];this.dealerCards=[this.draw(),this.draw()]
      this.playing=true;this.dealerShowing=false;this.msg='';if(this.playerTotal===21)this.stand()},
    hit(){if(!this.playing)return;this.playerCards.push(this.draw());if(this.playerTotal>21)this.end('bust')},
    stand(){this.dealerShowing=true;while(this.dealerTotal<17)this.dealerCards.push(this.draw())
      var pt=this.playerTotal,dt=this.dealerTotal
      if(pt===21&&this.playerCards.length===2&&!(dt===21&&this.dealerCards.length===2)){this.end('bj');return}
      if(dt>21||pt>dt)this.end('win');else if(pt===dt)this.end('push');else this.end('lose')},
    end(r){this.playing=false;this.dealerShowing=true;
      if(r==='bust'){this.chips-=this.bet;this.msg='bust -'+this.bet;this.msgColor='#e74c3c'}
      else if(r==='bj'){var w=Math.floor(this.bet*1.5);this.chips+=w;this.msg='BJ +'+w;this.msgColor='#f0c040'}
      else if(r==='win'){this.chips+=this.bet;this.msg='win +'+this.bet;this.msgColor='#27ae60'}
      else if(r==='push'){this.msg='push';this.msgColor='#f39c12'}
      else{this.chips-=this.bet;this.msg='lose -'+this.bet;this.msgColor='#e74c3c'}
      this.score=this.chips;this.$emit('score',this.score);if(this.chips<=0){this.chips=200;this.bet=Math.min(this.bet,200);this.msg='restart +200'}},
    onShow(){
      this.updateScale();
    }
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
.main-field{width:960px;height:390px;background-color:#0a2010;flex-direction:row;border-radius: 12px;overflow:hidden;}
.game-area{flex:1;padding: 12px;flex-direction:column;position:relative;overflow:hidden;}
.label{color:#aaa;font-size:16px;margin-bottom: 8px;}
.card-row{flex-direction:row;margin-bottom: 12px;flex-wrap:wrap;}
.card{background-color:#fff;border-radius:8px;padding: 8px 12px;margin: 4px;min-width:40px;align-items:center;justify-content:center;}
.card-t{font-size:24px;font-weight:bold;}
.panel{width:300px;background-color:#052010;padding: 16px;flex-direction:column;position:relative;overflow:hidden;justify-content:center;align-items:center;}
.bet-row{flex-direction:row;align-items:center;margin-bottom: 20px;}
.bet-btn{background-color: #777777;border-radius:8px;padding: 8px 20px;justify-content:center;align-items:center;}
.bet-btn:active{opacity:0.8;}
.bet-btn-t{color:#fff;font-size:24px;}
.bet-val{color:#f0c040;font-size:30px;font-weight:bold;margin-left: 16px;margin-right: 16px;}
.action-btn{border-radius:12px;padding: 15px 30px;margin-bottom: 12px;justify-content:center;align-items:center;}
.action-btn:active{opacity:0.8;}
.deal-btn{background-color:#27ae60;width:160px;}
.btn-group{flex-direction:row;margin-bottom: 12px;}
.hit-btn{background-color:#2980b9;margin-right: 12px;padding-left: 20px;padding-right: 20px;}
.stand-btn{background-color:#e74c3c;padding-left: 20px;padding-right: 20px;}
.action-t{color:#fff;font-size:22px;font-weight:bold;}
.msg-box{border-radius:12px;padding: 12px 24px;margin-bottom: 12px;}
.msg-t{color:#fff;font-size:20px;font-weight:bold;}
.chips-t{color:#f0c040;font-size:18px;margin-top: 12px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.deal-btn:active { opacity: 0.65; }
.hit-btn:active { opacity: 0.65; }
.stand-btn:active { opacity: 0.65; }
</style>
