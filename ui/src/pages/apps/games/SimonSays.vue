<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <text class="status-msg">{{ statusMsg }}</text>
      <text class="round-t">回合: {{ round }}</text>
      <div class="game-container">
        <div v-for="(btn,i) in btns" :key="i"
          class="simon-btn"
          :style="{background:active===i||flash===i?btn.bright:btn.dark,borderRadius:btn.radius}"
          @click="playerClick(i)">
          <text class="btn-icon">{{ btn.icon }}</text>
        </div>
      </div>
      <div v-show="!playing" class="start-btn-container">
        <div class="start-btn" @click="startGame">
          <text class="start-btn-t">{{ started?'重新开始':'开始' }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">记忆游戏：重复颜色序列</text></div>
    </div>
  </div>
</template>
<script>
var BTNS=[{dark:'#1a5e20',bright:'#4caf50',icon:'\uD83D\uDFE2',radius:'40px 8px 8px 8px',freq:329.6},{dark:'#1a237e',bright:'#3f51b5',icon:'\uD83D\uDD35',radius:'8px 40px 8px 8px',freq:261.6},{dark:'#7b1fa2',bright:'#9c27b0',icon:'\uD83D\uDFE3',radius:'8px 8px 8px 40px',freq:440.0},{dark:'#b71c1c',bright:'#f44336',icon:'\uD83D\uDD34',radius:'8px 8px 40px 8px',freq:392.0}]
function playTone(freq){
  if(typeof vid !== 'undefined' && vid && typeof vid.playAudio === 'function'){
    try{ vid.playAudio('sine', freq, 0.4); return; } catch(e){console.error(e)}
  }
  if(typeof Shell !== 'undefined' && Shell && typeof Shell.exec === 'function'){
    try{
      var sr=48000,ns=Math.floor(sr*0.4),buf=new ArrayBuffer(44+ns*2),v=new DataView(buf);
      function ws(o,s){for(var i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));}
      ws(0,'RIFF'),v.setUint32(4,36+ns*2,true),ws(8,'WAVE'),ws(12,'fmt '),v.setUint32(16,16,true);
      v.setUint16(20,1,true),v.setUint16(22,1,true),v.setUint32(24,sr,true),v.setUint32(28,sr*2,true);
      v.setUint16(32,2,true),v.setUint16(34,16,true),ws(36,'data'),v.setUint32(40,ns*2,true);
      for(var i=0;i<ns;i++){var t=i/sr,s=Math.sin(2*Math.PI*freq*t)*0.8*Math.exp(-t*4);
      v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.floor(s*32767))),true);}
      Shell.exec('aplay',['-D','null','-r','48000','-f','S16_LE','-c','1','--duration=0.4'],{stdin:buf});
      return;
    } catch(e){console.error(e)}
  }
  try{
    // P1-9: IoT不支持Web AudioContext，静默处理
  } catch(e){console.error(e)}
}
export default{
  name:'SimonSays',
  data(){return{btns:BTNS,sequence:[],playerSeq:[],active:null,flash:null,playing:false,started:false,round:0,statusMsg:'准备好了吗？',score:0,scale:1,_timeouts:[]}},
  mounted(){this.updateScale();this._resizeHandler=this.updateScale.bind(this);window.addEventListener('resize',this._resizeHandler);},
  methods:{
    updateScale(){var rect=this.$refs.root.getBoundingClientRect();this.scale=rect.width/360;},
    startGame(){
      for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);this._timeouts=[];
      this.sequence=[];this.playerSeq=[];this.round=0;this.score=0;this.started=true;this.addStep()
    },
    addStep(){
      this.round++;this.sequence.push(Math.floor(Math.random()*4));this.playerSeq=[];this.playing=false;this.statusMsg='看仔细！'
      this.playSequence()
    },
    playSequence(){
      var self=this,base=Date.now();
      self.sequence.forEach(function(idx,i){
        var onAt=base+500+i*900,offAt=onAt+600;
        var t1=setTimeout(function(){self.active=idx;playTone(self.btns[idx].freq);},Math.max(0,onAt-Date.now()));
        self._timeouts.push(t1);
        var t2=setTimeout(function(){
          self.active=null;
          if(i===self.sequence.length-1){var t3=setTimeout(function(){self.statusMsg='轮到你了！';self.playing=true;},300);self._timeouts.push(t3);}
        },Math.max(0,offAt-Date.now()));
        self._timeouts.push(t2);
      });
    },
    playerClick(i){
      if(!this.playing)return
      this.flash=i,playTone(this.btns[i].freq);var _tf=setTimeout(function(){this.flash=null}.bind(this),200);this._timeouts.push(_tf);
      var idx=this.playerSeq.length;this.playerSeq.push(i)
      if(i!==this.sequence[idx]){this.playing=false;this.statusMsg='错了！得分: '+this.score;this.$emit('score',this.score);this.started=false;return}
      this.score+=10
      if(this.playerSeq.length===this.sequence.length){var _ta=setTimeout(()=>this.addStep(),600);this._timeouts.push(_ta);}
    },
    onShow(){this.updateScale();}
  },
  beforeDestroy(){window.removeEventListener('resize',this._resizeHandler);for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.status-msg{color:#aaa;font-size:18px;margin-bottom: 8px;text-align:center;}
.round-t{color:#4fc;font-size: 20px;font-weight:bold;margin-bottom: 12px;}
.game-container{background-color:#1a1a2e;border-radius: 98px;width:195px;height:195px;margin: 8px auto;flex-direction:row;align-items:center;justify-content:center;position:relative;overflow:hidden;}
.simon-btn{width:69px;height:69px;margin: 4px;justify-content:center;align-items:center;}
.btn-icon{font-size:30px;}
.start-btn-container{margin-top: 12px;}
.start-btn{background-color:#283593;border-radius: 8px;padding: 6px 36px;}
.start-btn-t{color:#fff;font-size: 20px;font-weight:bold;text-align:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.simon-btn:active { opacity: 0.65; }
.start-btn:active { opacity: 0.65; }
</style>