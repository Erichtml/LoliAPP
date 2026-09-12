<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="dice-area">
          <div v-for="(d, i) in dice" :key="i" class="dice" :class="held[i]?'dice-held':''" @click="toggleHold(i)">
            <text class="dice-icon">{{ icons[d] }}</text>
          </div>
        </div>
        <div class="control-panel">
          <text class="info-t">点击骰子保留</text>
          <text class="info-t">剩余投掷：{{ rollsLeft }}</text>
          <div :class="rollsLeft<=0?'btn-roll-disabled':'btn-roll'" @click="roll">
            <text class="btn-roll-t">🎲 投掷</text>
          </div>
          <div class="btn-next" @click="newRound">
            <text class="btn-next-t">下一轮</text>
          </div>
          <div v-if="roundScore!==null" class="score-popup">
            <text class="score-popup-t">+{{ roundScore }}分</text>
          </div>
          <div class="score-rules">
            <text class="rule-t">全同 50| 四同 30| 葫芦 25</text>
            <text class="rule-t">三同 20| 顺子 25| 两对 10</text>
          </div>
          <text class="score-t">总分：{{ score }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">骰子大师：策略保留骰子获取高分组合</text></div>
    </div>
  </div>
</template>

<script>
var ICONS=['','⚀','⚁','⚂','⚃','⚄','⚅'];
export default {
  name:'DiceDiv',
  data(){return{
    dice:[1,1,1,1,1],held:[false,false,false,false,false],
    rollsLeft:3,score:0,roundScore:null,started:false,icons:ICONS,scale:1
  }},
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
    roll(){
      if(this.rollsLeft<=0)return;
      this.dice=this.dice.map((d,i)=>this.held[i]?d:Math.ceil(Math.random()*6));
      this.rollsLeft--;this.started=true;this.roundScore=null;
      if(this.rollsLeft===0)this.calcScore();
    },
    toggleHold(i){if(this.started) this.$set(this.held,i,!this.held[i]);},
    calcScore(){
      var cnt={};this.dice.forEach(function(d){cnt[d]=(cnt[d]||0)+1});
      var vals=Object.values(cnt).sort(function(a,b){return b-a});
      var sorted=this.dice.slice().sort(function(a,b){return a-b});
      var s=0;
      if(vals[0]===5)s=50;
      else if(vals[0]===4)s=30;
      else if(vals[0]===3&&vals[1]===2)s=25;
      else if(vals[0]===3)s=20;
      else if((sorted[0]===1&&sorted[1]===2&&sorted[2]===3&&sorted[3]===4&&sorted[4]===5)||(sorted[0]===2&&sorted[1]===3&&sorted[2]===4&&sorted[3]===5&&sorted[4]===6))s=25;
      else if(vals[0]===2&&vals[1]===2)s=10;
      this.roundScore=s;this.score+=s;
      this.$emit('score',this.score);
    },
    newRound(){
      this.dice=[1,1,1,1,1];this.held=Array(5).fill(false);
      this.rollsLeft=3;this.started=false;this.roundScore=null;
    },
    onShow(){
      this.updateScale();
      if(!this.started)this.newRound();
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
.main{width:960px;height:390px;flex-direction:row;border-radius: 12px;overflow:hidden;background-color:#0f2a20;}
.dice-area{flex:1;background-color:#0f2a20;flex-direction:row;justify-content:center;align-items:center;padding: 20px;}
.dice{width:90px;height:90px;background-color:#fff;border-radius: 12px;border-width:3px;border-color:#ccc;justify-content:center;align-items:center;margin: 0 10px;}
.dice:active{opacity:0.8;}
.dice-held{background-color:#f0c040;border-color:#b7950b;}
.dice-icon{font-size:60px;color:#333;text-align:center;}
.control-panel{width:300px;background-color:#052010;padding: 20px;flex-direction:column;justify-content:center;align-items:center;}
.info-t{color:#aaa;font-size:16px;margin-bottom: 8px;}
.btn-roll{background-color:#1e8449;border-radius: 12px;padding: 15px 45px;height:54px;justify-content:center;align-items:center;margin-bottom: 12px;}
.btn-roll:active{opacity:0.8;}
.btn-roll-disabled{background-color: #777777;opacity:0.5;height:54px;border-radius: 12px;justify-content:center;align-items:center;margin-bottom: 12px;padding: 15px 45px;}
.btn-roll-t{color:#fff;font-size:24px;font-weight:bold;}
.btn-next{background-color:#333;border-radius:12px;padding: 12px 30px;height:48px;justify-content:center;align-items:center;margin-bottom: 12px;}
.btn-next:active{opacity:0.8;}
.btn-next-t{color:#fff;font-size:21px;}
.score-popup{background-color:#b7950b;border-radius:12px;padding: 10px 30px;height:42px;justify-content:center;align-items:center;margin-bottom: 12px;}
.score-popup-t{color:#fff;font-size:21px;font-weight:bold;}
.score-rules{color:#666;font-size:15px;text-align:center;margin-top: 12px;margin-bottom: 12px;}
.rule-t{color:#666;font-size:14px;margin-bottom: 4px;}
.score-t{color:#f0c040;font-size:20px;font-weight:bold;margin-top: 4px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>
