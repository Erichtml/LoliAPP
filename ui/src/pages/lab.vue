<template>
  <div class="screen" :style="{width:canvasWidth+'px',height:canvasHeight+'px'}">
    <text class="inputSurface" :style="{width:canvasWidth+'px',height:canvasHeight+'px'}" @touchstart="touch">{{' '}}</text>
    <div v-if="message" class="notice" @click="restart"><text class="message">{{message}}</text></div>
  </div>
</template>
<script>
import { Frame } from '../compat/falcon/native-frame';
import { lifecycle } from '../system/lifecycle';
export default {
  data() { let size={width:0,height:0};try{size=Frame.displayConfig();}catch(e){}return {canvasWidth:size.width,canvasHeight:size.height,message:'正在初始化原生显示…'}; },
  mounted() {
    this._disposed=false; this._hidden=false; this._attempt=0; this._point=null;
    lifecycle.hide=()=>{this._hidden=true;this.halt();};
    lifecycle.show=()=>{if(this._hidden&&!this._disposed){this._hidden=false;this.restart();}};
    try{const c=Frame.displayConfig();this.canvasWidth=c.width;this.canvasHeight=c.height;this.later(()=>this.setup(),150);}catch(e){this.message='读取 cfg.json 失败';}
  },
  beforeDestroy() { this._disposed=true;this.halt();lifecycle.hide=null;lifecycle.show=null; },
  methods: {
    halt() { if(this._timer){clearTimeout(this._timer);this._timer=null;}try{Frame.stop();}catch(e){} },
    later(fn,ms) { if(!this._disposed&&!this._hidden)this._timer=setTimeout(()=>{this._timer=null;fn();},ms); },
    restart() {this.halt();this._attempt=0;this._point=null;this.later(()=>this.setup(),150);},
    setup() {
      if(this._disposed||this._hidden)return;
      try{
        const s=Frame.start(this.canvasWidth,this.canvasHeight);if(!s.running)throw new Error('渲染器未启动');
        this.message='';this._last=Date.now();this.frame();
      }catch(e){this._attempt++;if(this._attempt<15){this.message='正在准备原生显示…';this.later(()=>this.setup(),150);}else{this.halt();this.message=(e.message||'初始化失败')+'，点击重试';}}
    },
    frame() {
      if(this._disposed||this._hidden)return;
      try{
        const now=Date.now(),p=this._point;this._point=null;
        const running=Frame.render(null,p?p.x:-1,p?p.y:-1,Math.min(250,now-this._last),0);
        this._last=now;
        if(!running){this.halt();this.message='实验已退出，点击重新打开';return;}
        this.later(()=>this.frame(),Math.max(1,33-(Date.now()-now)));
      }catch(e){this.halt();this.message=(e.message||'渲染失败')+'，点击重试';}
    },
    touch(e) {
      if(this.message)return;
      const sources=[e,e&&e.data,e&&e.detail,e&&e.detail&&e.detail.data];let t=null;
      for(let i=0;i<sources.length;i++){const s=sources[i];if(!s)continue;const a=s.touches||s.changedTouches;if(a&&a.length){t=a[0];break;}}
      if(!t)return;
      const x=Number(t.pageX!==undefined?t.pageX:(t.clientX!==undefined?t.clientX:t.x));
      const y=Number(t.pageY!==undefined?t.pageY:(t.clientY!==undefined?t.clientY:t.y));
      if(Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&y>=0&&x<this.canvasWidth&&y<this.canvasHeight)this._point={x:Math.floor(x),y:Math.floor(y)};
    }
  }
};
</script>
<style>
.screen{background-color:#10141f;}
.inputSurface{position:absolute;left:0px;top:0px;font-size:1px;color:#10141f;background-color:#10141f;}
.notice{position:absolute;left:30px;top:90px;width:876px;height:100px;background-color:#293347;border-radius:12px;align-items:center;justify-content:center;}
.message{font-size:22px;color:#f1f4fc;}
</style>
