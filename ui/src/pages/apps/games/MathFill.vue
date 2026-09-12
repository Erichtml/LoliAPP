<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="eq-area">
          <text class="eq-subtitle">填入缺少的数字 (⏱{{ timeLeft }}s | {{ score }}分)</text>
          <div class="eq-row">
            <text class="eq-num">{{ eq.a }}</text>
            <text class="eq-op">{{ eq.op }}</text>
            <text v-if="eq.slot!=='b'" class="eq-num">{{ eq.b }}</text>
            <div v-if="eq.slot==='b'" class="slot-box">
              <text class="slot-t">{{ input||'?' }}</text>
            </div>
            <text class="eq-eq">=</text>
            <text v-if="eq.slot!=='result'" class="eq-num">{{ eq.result }}</text>
            <div v-if="eq.slot==='result'" class="slot-box">
              <text class="slot-t">{{ input||'?' }}</text>
            </div>
          </div>
          <div v-if="feedback" :class="['fb-box',feedback==='correct'?'fb-correct':'fb-wrong']">
            <text class="fb-t">{{ feedback==='correct'?'✓ 正确！':'✗ 是'+eq.ans }}</text>
          </div>
        </div>
        <div class="keypad">
          <div class="key-row">
            <div v-for="n in [1,2,3]" :key="n" class="key-btn" @click="press(n)">
              <text class="key-t">{{ n }}</text>
            </div>
          </div>
          <div class="key-row">
            <div v-for="n in [4,5,6]" :key="n" class="key-btn" @click="press(n)">
              <text class="key-t">{{ n }}</text>
            </div>
          </div>
          <div class="key-row">
            <div v-for="n in [7,8,9]" :key="n" class="key-btn" @click="press(n)">
              <text class="key-t">{{ n }}</text>
            </div>
          </div>
          <div class="key-row">
            <div class="key-btn key-del" @click="del"><text class="key-del-t">⌫</text></div>
            <div class="key-btn" @click="press(0)"><text class="key-t">0</text></div>
            <div class="key-btn key-enter" @click="submit"><text class="key-enter-t">确认</text></div>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">算式填空：填入正确的运算符</text></div>
    </div>
  </div>
</template>

<script>
export default {
  name:'MathFillCanvas',
  data(){return{
    eq:{a:0,b:0,op:'+',result:0,slot:'b',ans:0},
    input:'',feedback:null,score:0,timeLeft:90,started:false,running:false,_timer:null,_timeouts:[],scale:1
  }},
  methods:{
    gen(){
      var ops=['+','-'];
      var op=ops[Math.floor(Math.random()*ops.length)];
      var a=Math.floor(Math.random()*10)+1;
      var b=Math.floor(Math.random()*10)+1;
      if(op==='-'&&a<b){var t=a;a=b;b=t;}
      var result=op==='+'?a+b:a-b;
      var slots=['b','result'];
      var slot=slots[Math.floor(Math.random()*slots.length)];
      var ans=slot==='b'?b:result;
      this.eq={a:a,b:b,op:op,result:result,slot:slot,ans:ans};
      this.input='',this.feedback=null;
    },
    press(n){if(!this.running)return;if(String(this.input).length<3)this.input=String(this.input)+n},
    del(){this.input=String(this.input).slice(0,-1)},
    submit(){
      if(!this.running||!this.input)return;
      var ok=parseInt(this.input)===this.eq.ans;
      this.feedback=ok?'correct':'wrong';
      if(ok){this.score+=10;this.$emit('score', this.score);}
      var self=this;
      var _tm=setTimeout(function(){if(self.running)self.gen()},800);self._timeouts.push(_tm);
    },
    start(){
      this.score=0,this.timeLeft=90,this.running=true,this.started=true;
      this.gen();
      var self=this;
      clearInterval(this._timer);
      this._timer=setInterval(function(){self.timeLeft--;if(self.timeLeft<=0){clearInterval(self._timer);self.running=false}},1000);
    },
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();this.start()}
  },
  mounted(){this.start();this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  beforeDestroy(){
    clearInterval(this._timer);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.main{width:960px;height:390px;flex-direction:row;background-color:#1a0500;border-radius:12px;overflow:hidden;}
.eq-area{flex:1;justify-content:center;align-items:center;background-color:#0f0200;}
.eq-subtitle{color:#aaa;font-size: 20px;margin-bottom: 12px;}
.eq-row{flex-direction:row;align-items:center;}
.eq-num{color:#f0c040;font-size:54px;font-weight:bold;}
.eq-op{color:#fff;font-size:54px;font-weight:bold;margin-left: 8px;margin-right: 8px;}
.slot-box{width:75px;height:66px;background-color:#4a1500;border-radius:12px;justify-content:center;align-items:center;margin-left: 8px;margin-right: 8px;}
.slot-t{color:#ff9;font-size:42px;font-weight:bold;}
.eq-eq{color:#fff;font-size:54px;font-weight:bold;margin-left: 8px;margin-right: 8px;}
.fb-box{border-radius:12px;padding: 9px 24px;margin-top: 16px;}
.fb-correct{background-color:#27ae60;}
.fb-wrong{background-color:#e74c3c;}
.fb-t{color:#fff;font-size:21px;font-weight:bold;}
.keypad{width:360px;background-color:#0a0200;padding: 8px;flex-direction:column;justify-content:center;align-items:center;}
.key-row{flex-direction:row;margin-bottom: 8px;}
.key-btn{width:102px;height:51px;background-color:#6d2a00;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.key-btn:active{opacity:0.8;}
.key-t{color:#fff;font-size:27px;font-weight:bold;}
.key-del{background-color:#5d4037;}
.key-del-t{color:#fff;font-size:24px;}
.key-enter{background-color:#27ae60;}
.key-enter-t{color:#fff;font-size:21px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.key-del:active { opacity: 0.65; }
.key-enter:active { opacity: 0.65; }
</style>
