<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="record-bar">
        <text class="rec-lbl">记录：</text>
        <text class="rec-t">{{ recorded.slice(-8).join(' ') }}</text>
        <div class="btn-clear" @click="recorded=[]">
          <text class="btn-clear-t">清除</text>
        </div>
      </div>
      <div class="keyboard">
        <div v-for="key in KEYS" :key="key.note"
          :class="['piano-key',key.black?'black-key':'white-key',activeKey===key.note?'piano-active':'']"
          :style="{width:key.black?'39px':whiteKeyWidth,height:key.black?'150px':'255px',marginLeft:key.black?'-19px':'0',marginRight:key.black?'-19px':'0',zIndex:key.black?2:1}"
          @click="play(key)">
          <text :class="['key-label',key.black?'black-lbl':'white-lbl']">{{ key.black?'':key.label }}</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">虚拟钢琴：点击琴键演奏</text></div>
    </div>
  </div>
</template>

<script>
var KEYS=[
  {note:'C4',label:'C4',black:false},
  {note:'Cs4',label:'',black:true},
  {note:'D4',label:'D4',black:false},
  {note:'Ds4',label:'',black:true},
  {note:'E4',label:'E4',black:false},
  {note:'F4',label:'F4',black:false},
  {note:'Fs4',label:'',black:true},
  {note:'G4',label:'G4',black:false},
  {note:'Gs4',label:'',black:true},
  {note:'A4',label:'A4',black:false},
  {note:'As4',label:'',black:true},
  {note:'B4',label:'B4',black:false},
  {note:'C5',label:'C5',black:false},
  {note:'Cs5',label:'',black:true},
  {note:'D5',label:'D5',black:false},
  {note:'Ds5',label:'',black:true},
  {note:'E5',label:'E5',black:false}
]
export default {
  name:'PianoCanvas',
  data(){return{KEYS:KEYS,activeKey:null,lastNote:'',recorded:[],scale:1,_ctx:null,_timeouts:[],_resizeHandler:null}},
  computed:{whiteKeyWidth(){return Math.floor((960-18)/10)+'px';}},
  mounted(){
    this.updateScale();
    this._resizeHandler = this.updateScale.bind(this);
    window.addEventListener('resize', this._resizeHandler);
  },
  methods:{
    play(key){
      this.activeKey=key.note;
      this.lastNote=key.note;
      this.recorded.push(key.note);
      if(this.recorded.length>20)this.recorded.splice(0,this.recorded.length-20);
      var freq={C4:261.6,Cs4:277.2,D4:293.7,Ds4:311.1,E4:329.6,F4:349.2,Fs4:370.0,G4:392.0,Gs4:415.1,A4:440.0,As4:466.2,B4:493.9,C5:523.3,Cs5:554.4,D5:587.3,Ds5:622.3,E5:659.3}[key.note];
      if(!this._ctx){
        try{var AC=window.AudioContext||window.webkitAudioContext;if(AC)this._ctx=new AC();}catch(e){this._ctx=null;}
      }
      if(this._ctx){
        if(this._ctx.state==='suspended')this._ctx.resume();
        try {
          var osc=this._ctx.createOscillator();
          var gain=this._ctx.createGain();
          osc.connect(gain);
          gain.connect(this._ctx.destination);
          osc.frequency.value=freq;
          osc.type='sine';
          gain.gain.setValueAtTime(0.3,this._ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01,this._ctx.currentTime+0.5);
          osc.start(this._ctx.currentTime);
          osc.stop(this._ctx.currentTime+0.5);
        } catch(e) { console.error(e)}
      }
      var self=this;
      var _tid=setTimeout(function(){self.activeKey=null;},150);this._timeouts.push(_tid);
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
  beforeDestroy(){
    for(var i=0;i<this._timeouts.length;i++)clearTimeout(this._timeouts[i]);
    if(this._ctx)this._ctx.close();
    this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.record-bar{height:33px;background-color:#111;flex-direction:row;align-items:center;padding-left: 12px;padding-right: 12px;flex-shrink:0;}
.rec-lbl{color:#888;font-size:16px;}
.rec-t{color:#f0c040;font-size:16px;flex:1;}
.btn-clear{background-color:#333;border-radius: 8px;padding-left: 12px;padding-right: 12px;height:24px;justify-content:center;align-items:center;}
.btn-clear:active{opacity:0.8;}
.btn-clear-t{color:#aaa;font-size:15px;}
.keyboard{flex-direction:row;background-color:#111;padding-top: 8px;padding-bottom: 8px;padding-left: 8px;padding-right: 8px;align-items:flex-start;}
.piano-key{border-radius:8px;justify-content:flex-end;align-items:center;padding-bottom: 8px;border-width:1px;border-style:solid}
.white-key{background-color:#f5f5f0;border-color:#bbb}
.black-key{background-color:#1a1a1a;border-color: #777777}
.piano-active{background-color:#f0c040}
.key-label{font-size:14px;text-align:center}
.white-lbl{color: #777777}
.black-lbl{color:#666}

/* auto-added press states */
.piano-key:active { opacity: 0.65; }
.black-key:active { opacity: 0.65; }
.white-key:active { opacity: 0.65; }
.piano-active:active { opacity: 0.65; }
</style>
