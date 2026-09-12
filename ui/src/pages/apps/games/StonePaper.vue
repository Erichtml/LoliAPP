<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="game-area">
        <div class="choice-row">
          <div class="player-col">
            <text class="col-lbl">你</text>
            <text class="choice-icon">{{ playerChoice||'[?]' }}</text>
          </div>
          <text class="vs-t">VS</text>
          <div class="ai-col">
            <text class="col-lbl">AI</text>
            <text class="choice-icon">{{ aiChoice||'[?]' }}</text>
          </div>
        </div>
        <div v-if="result" :class="['result-box',result==='win'?'result-win':result==='lose'?'result-lose':'result-draw']">
          <text class="result-t">{{ resultText }}</text>
        </div>
        <div class="options-row">
          <div v-for="(opt,i) in options" :key="i" class="opt-btn" @click="play(opt)">
            <text class="opt-icon">{{ opt.icon }}</text>
            <text class="opt-name">{{ opt.name }}</text>
          </div>
        </div>
      </div>
      <div class="stats-row">
        <text class="stat-t stat-win">赢:{{ wins }}</text>
        <text class="stat-t">平:{{ draws }}</text>
        <text class="stat-t stat-lose">输:{{ losses }}</text>
        <text class="stat-t stat-streak">连赢:{{ streak }}</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">石头剪刀布：与AI对战</text></div>
    </div>
  </div>
</template>

<script>
var OPTS=[{icon:'✊',name:'石头'},{icon:'✌️',name:'剪刀'},{icon:'🖐️',name:'布'}]
export default {
  name:'StonePaperCanvas',
  data(){return{options:OPTS,playerChoice:null,aiChoice:null,result:null,resultText:'',wins:0,draws:0,losses:0,streak:0,score:0,scale:1,_resizeHandler:null}},
  methods:{
    play(opt){
      this.playerChoice=opt.icon;
      var ai=OPTS[Math.floor(Math.random()*3)];
      this.aiChoice=ai.icon;
      var pi=OPTS.indexOf(opt),ai2=OPTS.indexOf(ai);
      var diff=(pi-ai2+3)%3;
      if(diff===0){this.result='draw';this.resultText='平局！';this.draws++;this.streak=0;}
      else if(diff===2){this.result='win';this.resultText='你赢了！🎉';this.wins++;this.streak++;this.score+=10*(1+Math.floor(this.streak/3));this.$emit('score',this.score);}
      else{this.result='lose';this.resultText='你输了';this.losses++;this.streak=0;}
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
  beforeDestroy(){this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.game-area{background-color:#b7950b;border-radius: 16px;padding: 8px;margin-left: 12px;margin-right: 12px;margin-bottom: 8px;width:960px;height:273px;flex-direction:column;align-items:center;justify-content:center;}
.choice-row{flex-direction:row;margin-bottom: 8px;align-items:center;}
.player-col{flex-direction:column;align-items:center;margin: 0 18px;}
.ai-col{flex-direction:column;align-items:center;margin: 0 18px;}
.col-lbl{color:#aaa;font-size:15px;}
.choice-icon{font-size:54px;}
.vs-t{color:#f0c040;font-size:27px;font-weight:bold;}
.result-box{border-radius:12px;padding: 6px 24px;margin-bottom: 8px;justify-content:center;align-items:center;}
.result-win{background-color:#27ae60;}
.result-lose{background-color:#e74c3c;}
.result-draw{background-color:#666;}
.result-t{color:#fff;font-size:21px;font-weight:bold;}
.options-row{flex-direction:row;margin-top: 8px;}
.opt-btn{background-color:#333;border-radius:12px;padding: 9px 15px;margin: 0 6px;flex-direction:column;align-items:center;}
.opt-btn:active{opacity:0.8;}
.opt-icon{font-size:36px;}
.opt-name{color:#aaa;font-size:15px;}
.stats-row{flex-direction:row;margin-left: 12px;margin-right: 12px;margin-top: 8px;}
.stat-t{color:#aaa;font-size:18px;margin: 0 12px;}
.stat-win{color:#27ae60;}
.stat-lose{color:#e74c3c;}
.stat-streak{color:#f0c040;}
</style>
