<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="emoji-area">
          <text class="target-label">数出 {{ target }} 的数量</text>
          <div class="emoji-box">
            <div class="emoji-row">
              <text v-for="(item,i) in items.slice(0,6)" :key="'a'+i" class="emoji-t">{{ item }}</text>
            </div>
            <div class="emoji-row">
              <text v-for="(item,i) in items.slice(6)" :key="'b'+i" class="emoji-t">{{ item }}</text>
            </div>
          </div>
        </div>
        <div class="answer-panel">
          <div class="answer-row">
            <div class="ans-btn" @click="answer=Math.max(0,answer-1)"><text class="ans-btn-t">-</text></div>
            <text class="ans-num">{{ answer }}</text>
            <div class="ans-btn" @click="answer++"><text class="ans-btn-t">+</text></div>
          </div>
          <div v-if="running" class="btn-submit" @click="submit">
            <text class="btn-submit-t">确认</text>
          </div>
          <div v-show="!running" class="btn-start" @click="start">
            <text class="btn-start-t">{{ started?'重玩':'开始' }}</text>
          </div>
          <div v-if="result!==null" :class="['result-box',result?'result-ok':'result-err']">
            <text class="result-t">{{ result?'✓ 正确！+50':'✗ 答案:'+correctCount }}</text>
          </div>
          <text class="score-t">总分：{{ score }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">眼力测试：快速数出特定物品的数量</text></div>
    </div>
  </div>
</template>

<script>
var EMOJIS=['🍎','🍊','🍋','🍇','🍓','🍑','🍒','🍍']
export default {
  name:'CounterCanvas',
  data(){return{items:[],target:'',answer:0,correctCount:0,running:false,started:false,timeLeft:30,result:null,score:0,scale:1,_timer:null,_timeouts:[]}},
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
    start(){
      this.running=true,this.started=true,this.result=null,this.answer=0,this.score=this.score||0;
      var t=EMOJIS[Math.floor(Math.random()*EMOJIS.length)];this.target=t;
      var others=EMOJIS.filter(function(e){return e!==t;});
      var cnt=Math.floor(Math.random()*6)+3;this.correctCount=cnt;
      var pool=Array(cnt).fill(t).slice();
      for(var i=0;i<12-cnt;i++)pool.push(others[Math.floor(Math.random()*others.length)]);
      this.items=pool.sort(function(){return Math.random()-0.5;});
      this.timeLeft=30;
      var self=this;
      clearInterval(this._timer);
      this._timer=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){clearInterval(self._timer);self.running=false;self.result=false;}},1000);
    },
    submit(){
      if(!this.running)return;
      clearInterval(this._timer),this.running=false;
      this.result=this.answer===this.correctCount;
      if(this.result){this.score+=50;this.$emit('score',this.score);}
      var self=this;
      var _tc=setTimeout(function(){self.result=null,self.start();},1500);self._timeouts.push(_tc);
    },
    onShow(){
      this.updateScale();
      if(!this.running&&!this.started)this.start();
    }
  },
  beforeDestroy(){
    clearInterval(this._timer);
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
.main{width:960px;height:390px;flex-direction:row;border-radius: 12px;overflow:hidden;background-color:#1a0a00;}
.emoji-area{flex:1;background-color:#0a0500;padding: 12px;justify-content:center;align-items:center;}
.target-label{color:#aaa;font-size:18px;margin-bottom: 12px;}
.emoji-box{background-color:#1a0f00;border-radius:12px;padding: 12px;}
.emoji-row{flex-direction:row;}
.emoji-t{font-size:48px;margin: 8px;}
.answer-panel{width:330px;background-color:#0f0700;padding: 20px;flex-direction:column;justify-content:center;align-items:center;}
.answer-row{flex-direction:row;align-items:center;margin-bottom: 20px;}
.ans-btn{background-color:#5d4037;border-radius:12px;padding: 15px 30px;justify-content:center;align-items:center;}
.ans-btn:active{opacity:0.8;}
.ans-btn-t{color:#fff;font-size:30px;}
.ans-num{color:#f0c040;font-size:54px;font-weight:bold;margin-left: 20px;margin-right: 20px;min-width:60px;text-align:center;}
.btn-submit{background-color:#6d4c41;border-radius:12px;padding: 15px 45px;margin-bottom: 12px;justify-content:center;align-items:center;}
.btn-submit:active{opacity:0.8;}
.btn-submit-t{color:#fff;font-size:24px;font-weight:bold;}
.btn-start{background-color:#2e7d32;border-radius:12px;padding: 15px 45px;margin-bottom: 12px;justify-content:center;align-items:center;}
.btn-start:active{opacity:0.8;}
.btn-start-t{color:#fff;font-size:24px;font-weight:bold;}
.result-box{border-radius:12px;padding: 12px 24px;margin-bottom: 12px;justify-content:center;align-items:center;width:200px;}
.result-ok{background-color:#2e7d32;}
.result-err{background-color:#c62828;}
.result-t{color:#fff;font-size:21px;font-weight:bold;}
.score-t{color:#888;font-size:18px;margin-top: 12px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>
