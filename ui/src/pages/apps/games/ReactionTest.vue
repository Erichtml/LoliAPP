<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div :class="['click-area',phase]" @click="handleClick">
          <text class="phase-icon">{{ phaseIcon }}</text>
          <text class="phase-text">{{ phaseText }}</text>
          <text v-if="lastTime" class="last-time">{{ lastTime }}ms</text>
        </div>
        <div class="history-panel">
          <text class="hist-title">历史记录</text>
          <div v-for="(t,i) in history" :key="i" class="hist-item">
            <text class="hist-num">第{{ i+1 }}次</text>
            <text :class="['hist-val',t<200?'hist-good':t<350?'hist-avg':'hist-poor']">{{ t }}ms</text>
          </div>
          <text v-if="history.length" class="hist-avg">平均：{{ avg }}ms</text>
          <div class="spacer"></div>
          <div class="btn-clear" @click="clearHistory"><text class="btn-clear-t">清除记录</text></div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">反应力测试：看到绿色后立即点击</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'ReactionTestCanvas',
  data(){return{phase:'ready',lastTime:null,startTime:0,history:[],best:'-',score:0,scale:1,_t:null,_timeouts:[],_resizeHandler:null}},
  computed:{
    phaseIcon(){return{ready:'[↑]',wait:'[红]',go:'[绿]',early:'😅'}[this.phase]||''},
    phaseText(){return{ready:'点击开始',wait:'等待绿色...',go:'现在点!',early:'太早了！'}[this.phase]||''},
    avg(){if(!this.history.length)return 0;return Math.round(this.history.reduce(function(a,b){return a+b;},0)/this.history.length)}
  },
  methods:{
    handleClick(){
      if(this.phase==='ready'||this.phase==='early'){
        this.phase='wait';
        var self=this;
        clearTimeout(this._t);
        var delay=1000+Math.random()*3000;
        this._t=setTimeout(function(){self.phase='go',self.startTime=Date.now();},delay);
      }else if(this.phase==='wait'){
        this.phase='early';
        var self2=this;
        clearTimeout(this._t);
        var _tr1=setTimeout(function(){self2.phase='ready';},1000);this._timeouts.push(_tr1);
      }else if(this.phase==='go'){
        var t=Date.now()-this.startTime;this.lastTime=t;
        this.history.unshift(t);
        if(this.history.length>8)this.history.pop();
        if(this.best==='-'||t<this.best)this.best=t;
        this.score=this.best;this.$emit('score',this.score);
        var self3=this;
        var _tr2=setTimeout(function(){self3.phase='ready';},1500);this._timeouts.push(_tr2);
      }
    },
    clearHistory(){this.history=[];this.best='-';this.score=0;},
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
  beforeDestroy(){clearTimeout(this._t);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.main{width:960px;height:273px;flex-direction:row;}
.click-area{flex:1;justify-content:center;align-items:center;padding: 20px;border-radius: 12px;margin-right: 12px;}
.ready{background-color:#2d2d50;}
.wait{background-color:#e74c3c;}
.go{background-color:#27ae60;}
.early{background-color:#5d4037;}
.phase-icon{font-size:84px;text-align:center;}
.phase-text{color:#fff;font-size:27px;font-weight:bold;text-align:center;marginTop: 12px;}
.last-time{color:#cccccc;font-size:24px;text-align:center;marginTop: 8px;}
.history-panel{width:330px;background-color:#111;padding: 12px;flex-direction:column;border-radius: 12px;}
.hist-title{color:#f0c040;font-size: 20px;font-weight:bold;marginBottom: 8px;}
.hist-item{flex-direction:row;justify-content:space-between;padding: 5px 0;border-bottom-width:1px;border-bottom-color:#222;border-bottom-style:solid;}
.hist-num{color:#aaa;font-size:18px;}
.hist-val{font-size: 20px;font-weight:bold;}
.hist-good{color:#27ae60;}
.hist-avg{color:#f0c040;}
.hist-poor{color:#e74c3c;}
.hist-avg{color:#aaa;font-size:18px;marginTop: 8px;}
.spacer{flex:1;}
.btn-clear{background-color:#333;border-radius: 8px;padding: 12px;marginTop: 8px;}
.btn-clear:active{opacity:0.8;}
.btn-clear-t{color:#fff;font-size:18px;text-align:center;}

/* auto-added press states */
.click-area:active { opacity: 0.65; }
</style>
