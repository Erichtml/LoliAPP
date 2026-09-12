<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div style="flex:1;justify-content:center;align-items:center;">
        <div class="game-container">
        <div class="main-field">
          <div class="top-row">
            <div class="card-pile stock" @click="drawCard()">
              <text class="pile-count">{{ stock.length > 0 ? stock.length + '牌' : '↩' }}</text>
            </div>
            <div class="card-pile waste" :style="{background:waste.length?'#fff':'#0d4a1e'}" @click="selectedCol=-1">
              <text v-if="waste.length" class="card-display" :style="{color:(topWaste&&(topWaste.suit==='♥'||topWaste.suit==='♦'))?'#e74c3c':'#111'}">{{ topWaste ? topWaste.display : '' }}</text>
              <text v-else class="empty-hint">↩</text>
            </div>
            <div v-for="(pile,i) in foundations" :key="'f'+i" class="card-pile foundation" :style="{background:pile.length?'#fff':'#1a3a2a'}" @click="autoMoveToFoundation()">
              <text v-if="pile.length" class="foundation-card" :style="{color:(pile[pile.length-1].suit==='♥'||pile[pile.length-1].suit==='♦')?'#e74c3c':'#111'}">{{ pile[pile.length-1].display }}</text>
              <text v-else class="suit-hint">{{ ['♠','♥','♣','♦'][i] }}</text>
            </div>
          </div>
          <scroller class="tableau-scroller" scroll-x :show-scrollbar="false">
            <div class="tableau-row">
              <div v-for="(col,ci) in tableau" :key="'t'+ci" class="tableau-col" @click="selectCol(ci)">
                <div v-if="col.length===0" class="empty-col"></div>
                <div v-for="(card,k) in col" :key="'c'+k" class="sol-card" :style="{height:k===col.length-1?'78px':'20px',background:card.hidden?'#1a5276':'#fff',border:selectedCol===ci&&k===col.length-1?'4px solid #f0c040':'2px solid #ccc'}">
                  <text v-if="!card.hidden" class="card-text" :style="{color:(card.suit==='♥'||card.suit==='♦')?'#e74c3c':'#111'}">{{ card.display }}</text>
                </div>
              </div>
            </div>
          </scroller>
        </div>
        <div class="sidebar">
          <div class="side-btn" @click="autoMoveToFoundation()">
            <text class="side-btn-t">自动整理</text>
          </div>
          <div class="side-btn restart-btn" @click="initGame()">
            <text class="side-btn-t">新游戏</text>
          </div>
          <text v-if="won" class="win-msg">★ 胜利!</text>
          <text class="hint-t">点纸牌选中 再点目标移动</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">纸牌接龙：经典单人纸牌游戏</text></div>
    </div>
  </div>
</div>
</template>
<script>
var VALS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'],SUITS=['♠','♥','♣','♦']
function makeCard(val,suit){return{val,suit,display:val+suit,hidden:false,color:(suit==='♥'||suit==='♦')?'r':'b'}}
function cardValue(v){return['A','2','3','4','5','6','7','8','9','10','J','Q','K'].indexOf(v)+1}
export default{
  name:'Solitaire',
  data(){return{stock:[],waste:[],foundations:[[],[],[],[]],tableau:[[],[],[],[],[],[],[]],selectedCol:null,score:0,won:false,scale:1}},
  computed:{topWaste(){return this.waste[this.waste.length-1]}},
  methods:{
    initGame(){
      var deck=[];for(var vi=0;vi<VALS.length;vi++)for(var si=0;si<SUITS.length;si++){deck.push(makeCard(VALS[vi],SUITS[si]))}
      for(var di=deck.length-1;di>0;di--){var ei=Math.floor(Math.random()*(di+1));var tmp=deck[di];deck[di]=deck[ei];deck[ei]=tmp}
      this.tableau=Array.from({length:7},(_,i)=>{var col=deck.splice(0,i+1);col.forEach((c,j)=>{c.hidden=j<i});return col})
      this.stock=deck;this.waste=[];this.foundations=[[],[],[],[]];this.selectedCol=null;this.score=0;this.won=false
    },
    drawCard(){
      if(this.stock.length===0){this.stock=this.waste.slice().reverse().map(function(c){return Object.assign({},c,{hidden:false})});this.waste=[];this.selectedCol=null;return}
      var c={...this.stock.pop(),hidden:false};this.waste.push(c)
    },
    selectCol(ci){
      if(this.selectedCol===null){
        if(this.tableau[ci].length===0&&this.waste.length&&this.waste[this.waste.length-1].val==='K'){this.tableau[ci].push({...this.waste.pop()});this.score+=5;return}
        var top=this.tableau[ci][this.tableau[ci].length-1]
        if(top&&!top.hidden){this.selectedCol=ci;return}
        if(this.waste.length){this.selectedCol=-1;return}
      } else if(this.selectedCol===-1){
        var dst2=this.tableau[ci],top2=dst2[dst2.length-1],card2=this.waste[this.waste.length-1];
        var ok2=dst2.length===0?(card2.val==='K'):(top2&&cardValue(card2.val)===cardValue(top2.val)-1&&card2.color!==top2.color);
        if(ok2){this.waste.pop(),dst2.push(card2);this.score+=5;}
        this.selectedCol=null;
      } else {
        var src=this.selectedCol===-1?null:this.tableau[this.selectedCol]
        var card=this.selectedCol===-1?this.waste[this.waste.length-1]:src[src.length-1]
        if(!card){this.selectedCol=null;return}
        var dst=this.tableau[ci],top=dst[dst.length-1]
        var ok=dst.length===0?(card.val==='K'):(top&&!top.hidden&&cardValue(card.val)===cardValue(top.val)-1&&card.color!==top.color)
        if(ok){
          if(this.selectedCol===-1)this.waste.pop();else src.pop()
          dst.push(card)
          if(src&&src.length>0&&src[src.length-1].hidden)src[src.length-1].hidden=false
          this.score+=5
        }
        this.selectedCol=null
      }
    },
    selectWaste(){
      if(this.waste.length){this.selectedCol=-1;}
    },
    moveWasteToTableau(){
      if(this.waste.length&&this.selectedCol===-1){
        var card=this.waste[this.waste.length-1];
        for(var i=0;i<this.tableau.length;i++){
          var dst=this.tableau[i],top=dst[dst.length-1];
          var ok=dst.length===0?(card.val==='K'):(top&&cardValue(card.val)===cardValue(top.val)-1&&card.color!==top.color);
          if(ok){this.waste.pop(),dst.push(card);this.score+=5;this.selectedCol=null;return}
        }
      }
    },
    autoMoveToFoundation(){
      var moved=true
      while(moved){moved=false
        // check waste top
        var wcard=this.waste.length?this.waste[this.waste.length-1]:null
        if(wcard&&!wcard.hidden){var wfi=SUITS.indexOf(wcard.suit),wpile=this.foundations[wfi],wtop=wpile[wpile.length-1],wok=!wtop?wcard.val==='A':cardValue(wcard.val)===cardValue(wtop.val)+1;if(wok){wpile.push(Object.assign({},wcard));this.waste.pop();this.score+=10;moved=true;this.selectedCol=null}}
        // check tableau tops
        for(var ti=0;ti<this.tableau.length;ti++){var tcol=this.tableau[ti],tcard=tcol[tcol.length-1];if(!tcard||tcard.hidden)continue;var tfi=SUITS.indexOf(tcard.suit),tpile=this.foundations[tfi],ttop=tpile[tpile.length-1],tok=!ttop?tcard.val==='A':cardValue(tcard.val)===cardValue(ttop.val)+1;if(tok){tpile.push(Object.assign({},tcard));tcol.pop();if(tcol.length&&tcol[tcol.length-1].hidden)tcol[tcol.length-1].hidden=false;this.score+=10;moved=true}}
      }
      var allDone=true;for(var fi=0;fi<this.foundations.length;fi++){if(this.foundations[fi].length!==13){allDone=false;break;}}
      if(allDone){this.won=true;this.$emit('score',this.score)}
    },
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();this.initGame()}
  },
  mounted(){
    this.updateScale();
    if(!this.stock.length)this.initGame();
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
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;}
.game-container{flex-direction:row;width:960px;height:273px;background-color:#0a2010;border-radius: 12px;padding: 8px;}
.main-field{flex:1;flex-direction:column;padding: 8px;}
.top-row{flex-direction:row;margin-bottom: 8px;}
.card-pile{width:69px;height:78px;border-radius: 8px;justify-content:center;align-items:center;border-width:2px;border-style:solid;}
.stock{background-color:#0d4a1e;border-color:#1a6a2e;margin-right: 8px;}
.pile-count{color:#fff;font-size: 16px;}
.waste{margin-right: 12px;border-color:#1a6a2e;}
.card-display{font-size:27px;font-weight:bold;}
.empty-hint{color:#3a6a4a;font-size: 16px;}
.foundation{margin-right: 4px;border-color:#2a5a3a;}
.foundation-card{font-size:24px;font-weight:bold;}
.suit-hint{color:#3a6a4a;font-size:30px;}
.tableau-scroller{width:930px;height:225px;}
.tableau-row{flex-direction:row;height:210px;}
.tableau-col{width:84px;margin-right: 4px;flex-direction:column;}
.empty-col{width:69px;height:78px;border-radius: 8px;border-width:2px;border-style:solid;border-color:#262626;}
.sol-card{width:78px;border-radius: 8px;justify-content:center;align-items:center;flex-shrink:0;}
.card-text{font-size:21px;font-weight:bold;}
.sidebar{width:180px;background-color:#052010;padding: 12px;flex-direction:column;justify-content:center;align-items:center;border-radius: 12px;margin-left: 12px;}
.side-btn{background-color:#1e8449;border-radius:12px;padding: 12px 21px;margin-bottom: 12px;}
.restart-btn{background-color:#333;}
.side-btn-t{color:#fff;font-size:18px;text-align:center;}
.win-msg{color:#f0c040;font-size:21px;font-weight:bold;text-align:center;margin-bottom: 12px;}
.hint-t{color: #777777;font-size:15px;text-align:center;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.card-pile:active { opacity: 0.65; }
.stock:active { opacity: 0.65; }
.waste:active { opacity: 0.65; }
.foundation:active { opacity: 0.65; }
.tableau-col:active { opacity: 0.65; }
.side-btn:active { opacity: 0.65; }
.restart-btn:active { opacity: 0.65; }
</style>