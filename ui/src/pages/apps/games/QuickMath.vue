<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="question-area">
          <text class="question-t">{{ question }}</text>
          <text class="time-t">⏱ {{ timeLeft }}s</text>
        </div>
        <div class="options-area">
          <div class="opt-row">
            <div v-for="(opt,i) in options.slice(0,2)" :key="i"
              :class="answered===i?(opt===answer?'opt-box-correct':'opt-box-wrong'):'opt-box'"
              @click="pick(i)">
              <text class="opt-t">{{ opt }}</text>
            </div>
          </div>
          <div class="opt-row">
            <div v-for="(opt,i) in options.slice(2,4)" :key="i+2"
              :class="answered===i+2?(opt===answer?'opt-box-correct':'opt-box-wrong'):'opt-box'"
              @click="pick(i+2)">
              <text class="opt-t">{{ opt }}</text>
            </div>
          </div>
          <div v-show="!running" class="btn-start" @click="start">
            <text class="btn-start-t">{{ started?'重玩 - '+score+'分':'开始！' }}</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">速算挑战：限时答题，测试你的心算能力</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'QuickMathCanvas',
  data(){return{question:'',answer:0,options:[],answered:null,score:0,streak:0,timeLeft:90,running:false,started:false,scale:1,_timer:null,_timeouts:[],_resizeHandler:null}},
  methods:{
    gen(){
      var ops=['+','-','×'];
      var op=ops[Math.floor(Math.random()*ops.length)];
      var a=Math.floor(Math.random()*12)+1,b=Math.floor(Math.random()*12)+1;
      if(op==='×'){a=Math.floor(Math.random()*9)+1,b=Math.floor(Math.random()*9)+1;}
      this.question=a+' '+op+' '+b;
      this.answer=op==='+'?a+b:op==='-'?a-b:a*b;
      var wrongs=new Set();
      while(wrongs.size<3){var w=this.answer+Math.floor(Math.random()*10)-5;if(w!==this.answer)wrongs.add(w);}
      this.options=[this.answer].concat(Array.from(wrongs)).sort(function(){return Math.random()-0.5;});
      this.answered=null;
    },
    pick(i){
      if(this.answered!==null||!this.running)return;
      this.answered=i;
      if(this.options[i]===this.answer){this.score+=10+(this.streak*2);this.streak++;}
      else{this.streak=0;}
      var self=this;
      var _tq=setTimeout(function(){if(self.running)self.gen();},600);self._timeouts.push(_tq);
    },
    start(){
      this.score=0,this.streak=0,this.timeLeft=90,this.running=true,this.started=true;
      this.gen();
      var self=this;
      clearInterval(this._timer);
      this._timer=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){clearInterval(self._timer);self.running=false;self.$emit('score',self.score);}},1000);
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
  beforeDestroy(){clearInterval(this._timer);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius:0 0 15px 15px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.main{flex-direction:row;width:960px;height:273px;}
.question-area{flex:1;justify-content:center;align-items:center;background-color:#2a0000;border-radius:15px;}
.question-t{color:#fff;font-size:78px;font-weight:bold;text-align:center;}
.time-t{color:#aaa;font-size:19.5px;margin-top:12px;}
.options-area{width:420px;padding:12px;flex-direction:column;justify-content:center;}
.opt-row{flex-direction:row;margin-bottom:9px;}
.opt-box{flex:1;height:120px;background-color:#7f1c1c;border-radius:15px;margin-right:9px;justify-content:center;align-items:center;}
.opt-box:active{opacity:0.8;}
.opt-box-correct{background-color:#27ae60;}
.opt-box-wrong{background-color:#e74c3c;}
.opt-t{color:#fff;font-size:42px;font-weight:bold;}
.btn-start{background-color:#b71c1c;border-radius:12px;padding:15px;margin-top:9px;align-items:center;}
.btn-start:active{opacity:0.8;}
.btn-start-t{color:#fff;font-size:24px;font-weight:bold;}
</style>
