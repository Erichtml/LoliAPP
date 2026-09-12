<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <text class="subtitle">找出动物和它的声音配对 (得分：{{ score }})</text>
      <div class="cards-board">
        <div v-for="(card, i) in cards" :key="i" class="card"
          :class="card.matched?'card-matched':(card.selected?'card-selected':'card-hidden')"
          @click="select(i)">
          <text class="card-t">{{ (card.selected||card.matched)?card.display:'?' }}</text>
        </div>
      </div>
      <div class="btn-row">
        <div v-show="won" class="msg-win"><text class="msg-win-t">配对完成！{{ score }}分</text></div>
        <div class="btn-restart" @click="init"><text class="btn-restart-t">重新开始</text></div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">配对游戏：找出动物和声音的对应</text></div>
    </div>
  </div>
</template>

<script>
var PAIRS=[{a:'犬',b:'汪汪'},{a:'猫',b:'喵喵'},{a:'牛',b:'哞哞'},{a:'鸡',b:'咯咯'},{a:'蛙',b:'呱呱'},{a:'鸭',b:'嘎嘎'},{a:'蜂',b:'嗡嗡'},{a:'蛇',b:'嘶嘶'}];
export default {
  name:'MatchPairsDiv',
  data(){return{cards:[],sel1:null,sel2:null,matched:0,tries:0,won:false,score:0,scale:1,_timeouts:[]}},
  mounted(){this.init();this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    init(){
      var items=[];
      PAIRS.forEach(function(p,idx){items.push({display:p.a,group:idx,selected:false,matched:false});items.push({display:p.b,group:idx,selected:false,matched:false});});
      items.sort(function(){return Math.random()-0.5;});
      this.cards=items;this.sel1=null;this.sel2=null;this.matched=0;this.tries=0;this.won=false;this.score=0;
    },
    select(i){
      if(this.cards[i].matched||this.cards[i].selected||this.sel2!==null)return;
      this.cards[i].selected=true;
      if(this.sel1===null){this.sel1=i;}
      else{
        this.sel2=i;this.tries++;
        var self=this;
        if(this.cards[this.sel1].group===this.cards[i].group){
          var _tid1=setTimeout(function(){
            self.cards[self.sel1].matched=true;self.cards[self.sel1].selected=false;
            self.cards[i].matched=true;self.cards[i].selected=false;
            self.matched++;self.score+=20;self.sel1=null;self.sel2=null;
            if(self.matched===PAIRS.length)self.won=true;
            self.$emit('score',self.score);
          },500);self._timeouts.push(_tid1);
        }else{
          var _tid2=setTimeout(function(){
            self.cards[self.sel1].selected=false;self.cards[i].selected=false;
            self.sel1=null;self.sel2=null;
          },800);self._timeouts.push(_tid2);
        }
      }
      var newCards=[];
      for(var j=0;j<this.cards.length;j++){newCards.push(Object.assign({},this.cards[j]));}
      this.cards=newCards;
    },
    onShow(){this.init();this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.subtitle{color:#aaa;font-size:18px;margin: 8px;text-align:center;}
.cards-board{background-color:#1a1a3e;border-radius: 8px;margin: 4px auto;flex-direction:row;flex-wrap:wrap;width:240px;padding: 8px;}
.card{width:51px;height:51px;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.card-hidden{background-color:#2c3e50;}
.card-selected{background-color:#2980b9;}
.card-matched{background-color:#27ae60;}
.card-t{color:#fff;font-size: 16px;font-weight:bold;text-align:center;}
.btn-row{flex-direction:row;margin-top: 4px;align-items:center;justify-content:center;}
.msg-win{background-color:#27ae60;border-radius: 8px;padding-left: 16px;padding-right: 16px;height:33px;justify-content:center;align-items:center;margin-right: 8px;}
.msg-win-t{color:#fff;font-size: 16px;font-weight:bold;}
.btn-restart{background-color:#e65100;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:33px;justify-content:center;align-items:center;margin-left: 8px;}
.btn-restart-t{color:#fff;font-size: 16px;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.card:active { opacity: 0.65; }
.btn-restart:active { opacity: 0.65; }
</style>
