<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="cards-area">
        <div v-for="row in 4" :key="'r'+row" class="card-row">
          <div v-for="col in 4" :key="'c'+col"
            :class="['card-box',cards[(row-1)*4+(col-1)].matched?'card-matched':'']"
            :style="{backgroundColor:cards[(row-1)*4+(col-1)].open||cards[(row-1)*4+(col-1)].matched?cards[(row-1)*4+(col-1)].color:'#37474f'}"
            @click="flip((row-1)*4+(col-1))">
            <text class="card-icon">{{ cards[(row-1)*4+(col-1)].open||cards[(row-1)*4+(col-1)].matched?cards[(row-1)*4+(col-1)].icon:'?' }}</text>
          </div>
        </div>
        <div v-show="!running" class="start-area">
          <div class="btn-start" @click="init">
            <text class="btn-start-t">{{ started?'重玩':'开始' }}</text>
          </div>
        </div>
        <div v-show="won||lost" :class="['msg-box',won?'msg-win':'msg-lose']">
          <text class="msg-t">{{ won?'[!] 全部配对！':'时间到！配了'+matched+'对' }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">翻翻看：寻找两两配对的相同图案</text></div>
    </div>
  </div>
</template>

<script>
var ITEMS=[{icon:'🦋',color:'#6c3483'},{icon:'🌸',color:'#922b21'},{icon:'⭐',color:'#b7950b'},{icon:'🍕',color:'#a04000'},{icon:'🎸',color:'#1a5276'},{icon:'🚀',color:'#0e6655'},{icon:'🎃',color:'#7b241c'},{icon:'🌈',color:'#1a5276'}]
export default {
  name:'FlipCardCanvas',
  data(){return{cards:[],open1:null,open2:null,matched:0,total:8,timeLeft:60,running:false,started:false,won:false,lost:false,score:0,scale:1,_t:null,_timeouts:[]}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.init();
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    init(){
      var self=this;
      var items=ITEMS.concat(ITEMS.slice()).sort(function(){return Math.random()-0.5;}).map(function(it){return Object.assign({},it,{open:false,matched:false});});
      this.cards=items,this.open1=null,this.open2=null,this.matched=0,this.timeLeft=60,this.running=true,this.started=true,this.won=false,this.lost=false,this.score=0;
      clearInterval(this._t);
      this._t=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){self.running=false;clearInterval(self._t);self.lost=true;}},1000);
    },
    flip(i){
      if(!this.running||this.cards[i].open||this.cards[i].matched||this.open2!==null)return;
      this.cards[i].open=true;
      var newCards=[];for(var j=0;j<this.cards.length;j++){newCards.push(Object.assign({},this.cards[j]));}this.cards=newCards;
      if(this.open1===null){this.open1=i;}
      else{
        this.open2=i;
        var self=this;
        if(this.cards[this.open1].icon===this.cards[i].icon){
          var _tf1=setTimeout(function(){
            self.cards[self.open1].matched=true,self.cards[self.open1].open=false;
            self.cards[i].matched=true,self.cards[i].open=false;
            self.matched++,self.score+=15+Math.min(self.timeLeft,30),self.open1=null,self.open2=null;
            if(self.matched===self.total){self.won=true,self.running=false,clearInterval(self._t);self.$emit('score', self.score);}
            var nc=[];for(var j=0;j<self.cards.length;j++){nc.push(Object.assign({},self.cards[j]));}self.cards=nc;
          },500);self._timeouts.push(_tf1);
        }else{
          var _tf2=setTimeout(function(){
            self.cards[self.open1].open=false,self.cards[i].open=false;
            self.open1=null,self.open2=null;
            var nc=[];for(var j=0;j<self.cards.length;j++){nc.push(Object.assign({},self.cards[j]));}self.cards=nc;
          },700);self._timeouts.push(_tf2);
        }
      }
    },
    onShow(){
      this.updateScale();
      this.init();
    }
  },
  beforeDestroy(){
    clearInterval(this._t);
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
.cards-area{width:960px;height:390px;background-color:#0f0f23;border-radius:15px;flex-direction:column;align-items:center;justify-content:center;position:relative;}
.card-row{flex-direction:row;justify-content:center;}
.card-box{width:64px;height:64px;border-radius:12px;margin:8px;justify-content:center;align-items:center;border-width:2px;border-style:solid;border-color:transparent;}
.card-box:active{opacity:0.8;}
.card-matched{border-color:#4caf50;}
.card-icon{font-size:36px;}
.start-area{position:absolute;bottom:30px;width:960px;justify-content:center;align-items:center;}
.btn-start{background-color:#37474f;border-radius:12px;padding:15px 45px;justify-content:center;align-items:center;}
.btn-start:active{opacity:0.8;}
.btn-start-t{color:#fff;font-size:21px;font-weight:bold;}
.msg-box{position:absolute;top:45px;width:960px;border-radius:12px;padding:12px 30px;justify-content:center;align-items:center;}
.msg-win{background-color:#2e7d32;}
.msg-lose{background-color:#c62828;}
.msg-t{color:#fff;font-size:22px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius:0 0 15px 15px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>
