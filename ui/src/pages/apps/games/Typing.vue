<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="text-area">
          <div class="target-box"><text class="target-t">{{ target }}</text></div>
          <div class="typed-box">
            <text v-for="(ch,i) in typed" :key="i" :class="['typed-ch',ch===target[i]?'typed-correct':'typed-wrong']">{{ ch }}</text>
            <text class="typed-remain">{{ target.slice(typed.length) }}</text>
          </div>
          <div class="progress-row">
            <div class="progress-bg"><div :style="{width:progressWidth}" class="progress-bar"></div></div>
            <text class="progress-t">{{ typed.length }}/{{ target.length }}</text>
          </div>
          <div v-show="!running" class="btn-start" @click="start">
            <text class="btn-start-t">{{ started?'重新开始':'开始！' }}</text>
          </div>
        </div>
        <div class="keypad">
          <div v-for="(row,ri) in keyRows" :key="ri" class="key-row">
            <div v-for="k in row" :key="k" class="key-btn" @click="press(k)">
              <text class="key-t">{{ k }}</text>
            </div>
          </div>
          <div class="action-row">
            <div class="key-btn key-back" @click="bsp"><text class="key-back-t">退格</text></div>
            <div class="key-btn key-space" @click="press(' ')"><text class="key-space-t">空格</text></div>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">打字练习：限时输入目标文本</text></div>
    </div>
  </div>
</template>

<script>
var TEXTS=['The quick brown fox jumps.','Hello, World!','Open source software rocks!','Keyboard typing test.','Practice makes perfect.','Code is poetry today.','Simple is better than complex.','To be, or not to be?','I think, therefore I am.','All that glitters is not gold.','Know thyself.','Stay hungry, stay foolish.','The only way out is through.','Actions speak louder than words.','Time flies like an arrow.','Knowledge is power.','Less is more, really!','Hello again, nice to meet you!','Vue.js is a great framework.','JavaScript runs everywhere!','TypeScript adds type safety.','CSS makes things beautiful.','Never give up on your dreams.','Life is short, code long!','Read the docs, please.','Git commit, git push, deploy!','npm install, then run dev.','Console.log is not a bug.','Fix the bug, ship the feature.','Coffee is a developer\'s fuel.','Keep calm and code on!','Do one thing and do it well.','Where there is a will, there is a way.','A journey of a thousand miles begins with a single step.','Hello! How are you today?','The answer is 42, obviously.','What a wonderful world!'];
var ROWS=[['q','w','e','r','t','y','u'],['a','s','d','f','g','h','j'],['z','x','c','v','b','n','m'],['i','o','p','k','l']]
export default {
  name:'TypingCanvas',
  data(){return{target:'',typed:[],timeLeft:60,running:false,started:false,score:0,keyRows:ROWS,scale:1,_timer:null,_startTime:0,_resizeHandler:null}},
  computed:{progressWidth(){if(!this.target.length)return'0px';return Math.floor(this.typed.length/this.target.length*300)+'px';}},
  methods:{
    start(){
      this.target=TEXTS[Math.floor(Math.random()*TEXTS.length)];
      this.typed=[],this.timeLeft=60,this.running=true,this.started=true,this._startTime=Date.now();
      var self=this;
      clearInterval(this._timer);
      this._timer=setInterval(function(){
        self.timeLeft--;
        if(self.timeLeft<=0){
          clearInterval(self._timer);
          self.running=false;
          var correct=0;for(var i=0;i<self.typed.length;i++)if(self.typed[i]===self.target[i])correct++;
          var baseScore=Math.round(correct/self.target.length*100);
          var elapsed=(Date.now()-self._startTime)/1000;
          var timeBonus=Math.max(0,Math.round((60-elapsed)*0.5));
          self.score=baseScore+timeBonus;
          self.$emit('score',self.score);
        }
      },1000);
    },
    press(k){
      if(!this.running)return;
      if(this.typed.length>=this.target.length){
        this.complete();return;
      }
      var ch=this.target[this.typed.length];
      if(ch&&ch.toLowerCase()===k.toLowerCase()){
        this.typed.push(ch);
      }else{
        this.typed.push(k);
      }
      if(this.typed.length>=this.target.length){
        this.complete();
      }
    },
    complete(){
      clearInterval(this._timer);this.running=false;
      var correct=0;for(var i=0;i<this.typed.length;i++)if(this.typed[i]===this.target[i])correct++;
      var baseScore=Math.round(correct/this.target.length*100);
      var elapsed=(Date.now()-this._startTime)/1000;
      var timeBonus=Math.max(0,Math.round((60-elapsed)*0.5));
      this.score=baseScore+timeBonus;
      this.$emit('score',this.score);
    },
    bsp(){if(this.typed.length>0)this.typed.pop();},
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();this.start();}
  },
  mounted(){this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);this.start();},
  beforeDestroy(){clearInterval(this._timer);this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.main{flex-direction:row;width:960px;height:390px;}
.text-area{flex:1;padding: 12px;flex-direction:column;justify-content:center;background-color:#050516;border-radius:12px;}
.target-box{background-color:#0e0e2e;border-radius:12px;padding: 16px;margin-bottom: 12px;}
.target-t{color: #777777;font-size:22px;}
.typed-box{background-color:#0a1a0a;border-radius:12px;padding: 16px;margin-bottom: 8px;flex-wrap:wrap;}
.typed-ch{font-size:22px;font-weight:bold;}
.typed-correct{color:#27ae60;}
.typed-wrong{color:#e74c3c;}
.typed-remain{color:#888;font-size:22px;}
.progress-row{flex-direction:row;align-items:center;}
.progress-bg{flex:1;height:9px;background-color:#1a1a3e;border-radius: 4px;}
.progress-bar{height:9px;background-color:#27ae60;border-radius: 4px;}
.progress-t{color:#aaa;font-size:18px;margin-left: 12px;}
.btn-start{background-color:#1d4ed8;border-radius:12px;padding: 12px;margin-top: 12px;align-items:center;}
.btn-start:active{opacity:0.8;}
.btn-start-t{color:#fff;font-size:21px;font-weight:bold;}
.keypad{width:375px;background-color:#050512;padding: 4px;flex-direction:column;justify-content:center;margin-left: 12px;border-radius:12px;}
.key-row{flex-direction:row;justify-content:center;margin-bottom: 4px;}
.key-btn{width:45px;height:39px;background-color:#1a1a3e;border-radius: 8px;margin: 4px;justify-content:center;align-items:center;}
.key-btn:active{opacity:0.8;}
.key-t{color:#fff;font-size:16px;}
.action-row{flex-direction:row;justify-content:center;margin-top: 4px;}
.key-back{width:105px;height:36px;background-color:#2d2d5e;}
.key-back-t{color:#fff;font-size:16px;}
.key-space{width:66px;height:36px;background-color:#1a1a3e;}
.key-space-t{color:#777;font-size:15px;}

/* auto-added press states */
.key-back:active { opacity: 0.65; }
.key-space:active { opacity: 0.65; }
</style>
