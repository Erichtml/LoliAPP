<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="reels-area">
          <div class="reels">
            <div v-for="(sym, i) in reels" :key="i" class="reel" :class="spinning?'reel-spinning':''">
              <text class="reel-t" :class="spinning?'reel-t-spinning':''">{{ sym }}</text>
            </div>
          </div>
          <div v-if="win" :class="winAmount>0?'win-display-win':'win-display-lose'">
            <text class="win-t">{{ winAmount>0?'赢了 +'+winAmount:'再接再厉！' }}</text>
          </div>
        </div>
        <div class="control-panel">
          <text class="label-t">下注金额</text>
          <div class="bet-control">
            <div class="btn-bet" @click="bet=Math.max(10,bet-10)"><text class="btn-bet-t">-</text></div>
            <text class="bet-val">{{ bet }}</text>
            <div class="btn-bet" @click="bet=Math.min(chips,bet+10)"><text class="btn-bet-t">+</text></div>
          </div>
          <div :class="spinning?'btn-spin-spinning':'btn-spin'" @click="spin"><text class="btn-spin-t">SPIN</text></div>
          <text class="rule-t">三同:10x 两同:2x</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">老虎机：下注旋转，三同10倍！</text></div>
    </div>
  </div>
</template>

<script>
var SYMS=['🍒','🍋','🍊','🍇','⭐','💎'];
export default {
  name:'SlotsDiv',
  data(){return{chips:500,bet:50,reels:['🎰','🎰','🎰'],win:false,winAmount:0,spinning:false,score:500,scale:1,_spinIv:null,_resizeHandler:null}},
  methods:{
    spin(){
      if(this.spinning||this.chips<this.bet)return;
      this.chips-=this.bet;this.spinning=true;this.win=false;
      var self=this,spins=0;
      if(this._spinIv){clearInterval(this._spinIv);this._spinIv=null;}
      this._spinIv=setInterval(function(){
        self.reels=Array.from({length:3},function(){return SYMS[Math.floor(Math.random()*SYMS.length)];});
        spins++;
        if(spins>12){clearInterval(self._spinIv);self._spinIv=null;self.spinning=false;self.calc();}
      },80);
    },
    calc(){
      var a=this.reels[0],b=this.reels[1],c=this.reels[2],mul=0;
      if(a===b&&b===c)mul=10;else if(a===b||b===c||a===c)mul=2;
      this.winAmount=mul>0?this.bet*mul:0;
      if(this.winAmount)this.chips+=this.winAmount;
      this.win=true;this.score=this.chips;
      if(this.chips<=0){this.chips=200;this.win=true;this.winAmount=-1;}
      this.$emit('score',this.score);
    },
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();}
  },
  mounted(){
    this.updateScale();
    this._resizeHandler = this.updateScale.bind(this);
    window.addEventListener('resize', this._resizeHandler);
  },
  beforeDestroy(){if(this._spinIv){clearInterval(this._spinIv);this._spinIv=null;}this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.main{width:960px;height:273px;flex-direction:row;}
.reels-area{flex:1;justify-content:center;align-items:center;background-color:#0f0000;border-radius: 12px;}
.reels{flex-direction:row;justify-content:center;align-items:center;}
.reel{width:105px;height:105px;background-color:#fff;border-radius: 8px;margin: 8px;justify-content:center;align-items:center;border-width:3px;border-color:#8b1a1a;}
.reel-spinning{border-color:#c0392b;border-width:5px;}
.reel-t{font-size:72px;font-weight:bold;text-align:center;color:#000;}
.reel-t-spinning{font-size:48px;color:#e74c3c;}
.win-display-win{background-color:#b7950b;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:39px;justify-content:center;align-items:center;margin-top: 12px;}
.win-display-lose{background-color: #777777;border-radius: 8px;padding-left: 20px;padding-right: 20px;height:39px;justify-content:center;align-items:center;margin-top: 12px;}
.win-t{color:#fff;font-size: 20px;font-weight:bold;}
.control-panel{width:270px;background-color:#0a0000;padding: 8px;flex-direction:column;justify-content:center;align-items:center;border-radius: 12px;margin-left: 12px;}
.label-t{color:#aaa;font-size: 16px;margin-bottom: 8px;}
.bet-control{flex-direction:row;align-items:center;margin-bottom: 8px;}
.btn-bet{background-color: #777777;border-radius: 8px;padding-left: 16px;padding-right: 16px;height:42px;justify-content:center;align-items:center;}
.btn-bet-t{color:#fff;font-size: 20px;}
.bet-val{color:#f0c040;font-size:27px;font-weight:bold;margin-left: 12px;margin-right: 12px;}
.btn-spin{background-color:#c0392b;border-radius:12px;padding-left: 32px;padding-right: 32px;height:54px;justify-content:center;align-items:center;margin-bottom: 8px;}
.btn-spin-spinning{background-color: #777777;height:54px;justify-content:center;align-items:center;margin-bottom: 8px;border-radius:12px;padding-left: 32px;padding-right: 32px;}
.btn-spin-t{color:#fff;font-size:21px;font-weight:bold;}
.rule-t{color:#666;font-size:15px;text-align:center;}

/* auto-added press states */
.btn-bet:active { opacity: 0.65; }
</style>
