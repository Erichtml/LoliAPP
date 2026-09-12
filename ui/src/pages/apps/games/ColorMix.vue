<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main-field">
        <div class="target-panel">
          <text class="label">目标颜色</text>
          <div class="color-box" :style="{background:targetBg}">
            <text class="color-label">目标</text>
          </div>
          <text class="label">你的颜色</text>
          <div class="color-box" :style="{background:myBg}">
            <text class="color-label">{{myR}},{{myG}},{{myB}}</text>
          </div>
        </div>
        <div class="slider-panel">
          <div class="slider-row">
            <text class="slider-label r-color">R</text>
            <div class="slider-btn" @click="myR=Math.max(0,myR-16)"><text class="slider-btn-t">-</text></div>
            <slider :min="0" :max="255" v-model="myR" active-color="#e74c3c" class="slider-comp"></slider>
            <div class="slider-btn" @click="myR=Math.min(255,myR+16)"><text class="slider-btn-t">+</text></div>
            <text class="slider-val">{{myR}}</text>
          </div>
          <div class="slider-row">
            <text class="slider-label g-color">G</text>
            <div class="slider-btn" @click="myG=Math.max(0,myG-16)"><text class="slider-btn-t">-</text></div>
            <slider :min="0" :max="255" v-model="myG" active-color="#2ecc71" class="slider-comp"></slider>
            <div class="slider-btn" @click="myG=Math.min(255,myG+16)"><text class="slider-btn-t">+</text></div>
            <text class="slider-val">{{myG}}</text>
          </div>
          <div class="slider-row">
            <text class="slider-label b-color">B</text>
            <div class="slider-btn" @click="myB=Math.max(0,myB-16)"><text class="slider-btn-t">-</text></div>
            <slider :min="0" :max="255" v-model="myB" active-color="#3498db" class="slider-comp"></slider>
            <div class="slider-btn" @click="myB=Math.min(255,myB+16)"><text class="slider-btn-t">+</text></div>
            <text class="slider-val">{{myB}}</text>
          </div>
        </div>
        <div class="action-panel">
          <text class="score-label">相似度</text>
          <text class="score-val" :style="{color:similarity>90?'#27ae60':similarity>70?'#f0c040':'#e74c3c'}">{{ similarity }}%</text>
          <div class="submit-btn" @click="submit">
            <text class="submit-t">提交</text>
          </div>
          <div class="reset-btn" @click="newTarget">
            <text class="reset-t">新颜色</text>
          </div>
          <div v-if="lastResult" class="result-pop" :style="{background:lastResult>90?'#27ae60':'#e67e22'}">
            <text class="result-t">+{{ lastResult }}分!</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">调色大师：尝试调配出目标颜色</text></div>
    </div>
  </div>
</template>
<script>
export default{
  name:'ColorMix',
  data(){return{target:{r:128,g:64,b:200},myR:127,myG:127,myB:127,score:0,lastResult:null,scale:1,_timeouts:[]}},
  computed:{
    similarity(){var dr=this.target.r-this.myR,dg=this.target.g-this.myG,db=this.target.b-this.myB;return Math.max(0,Math.round(100-Math.sqrt(dr*dr+dg*dg+db*db)/4.41))},
    myBg(){return this.rgbToColor(this.myR,this.myG,this.myB)},
    targetBg(){return this.rgbToColor(this.target.r,this.target.g,this.target.b)}
  },
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.newTarget();
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    rgbToColor(r,g,b){
      var idx=Math.floor(r/32)*64+Math.floor(g/32)*8+Math.floor(b/32);
      var COLORS=['#000000','#000033','#000066','#000099','#0000cc','#0000ff','#003300','#003333','#003366','#003399','#0033cc','#0033ff','#006600','#006633','#006666','#006699','#0066cc','#0066ff','#009900','#009933','#009966','#009999','#0099cc','#0099ff','#00cc00','#00cc33','#00cc66','#00cc99','#00cccc','#00ccff','#00ff00','#00ff33','#00ff66','#00ff99','#00ffcc','#00ffff','#330000','#330033','#330066','#330099','#3300cc','#3300ff','#333300','#333333','#333366','#333399','#3333cc','#3333ff','#336600','#336633','#336666','#336699','#3366cc','#3366ff','#339900','#339933','#339966','#339999','#3399cc','#3399ff','#33cc00','#33cc33','#33cc66','#33cc99','#33cccc','#33ccff','#33ff00','#33ff33','#33ff66','#33ff99','#33ffcc','#33ffff','#660000','#660033','#660066','#660099','#6600cc','#6600ff','#663300','#663333','#663366','#663399','#6633cc','#6633ff','#666600','#666633','#666666','#666699','#6666cc','#6666ff','#669900','#669933','#669966','#669999','#6699cc','#6699ff','#66cc00','#66cc33','#66cc66','#66cc99','#66cccc','#66ccff','#66ff00','#66ff33','#66ff66','#66ff99','#66ffcc','#66ffff','#990000','#990033','#990066','#990099','#9900cc','#9900ff','#993300','#993333','#993366','#993399','#9933cc','#9933ff','#996600','#996633','#996666','#996699','#9966cc','#9966ff','#999900','#999933','#999966','#999999','#9999cc','#9999ff','#99cc00','#99cc33','#99cc66','#99cc99','#99cccc','#99ccff','#99ff00','#99ff33','#99ff66','#99ff99','#99ffcc','#99ffff','#cc0000','#cc0033','#cc0066','#cc0099','#cc00cc','#cc00ff','#cc3300','#cc3333','#cc3366','#cc3399','#cc33cc','#cc33ff','#cc6600','#cc6633','#cc6666','#cc6699','#cc66cc','#cc66ff','#cc9900','#cc9933','#cc9966','#cc9999','#cc99cc','#cc99ff','#cccc00','#cccc33','#cccc66','#cccc99','#cccccc','#ccccff','#ccff00','#ccff33','#ccff66','#ccff99','#ccffcc','#ccffff','#ff0000','#ff0033','#ff0066','#ff0099','#ff00cc','#ff00ff','#ff3300','#ff3333','#ff3366','#ff3399','#ff33cc','#ff33ff','#ff6600','#ff6633','#ff6666','#ff6699','#ff66cc','#ff66ff','#ff9900','#ff9933','#ff9966','#ff9999','#ff99cc','#ff99ff','#ffcc00','#ffcc33','#ffcc66','#ffcc99','#ffcccc','#ffccff','#ffff00','#ffff33','#ffff66','#ffff99','#ffffcc','#ffffff'];
      return COLORS[idx]||'#000000';
    },
    newTarget(){this.target={r:Math.floor(Math.random()*256),g:Math.floor(Math.random()*256),b:Math.floor(Math.random()*256)},this.lastResult=null},
    submit(){this.lastResult=this.similarity,this.score+=this.similarity,this.$emit('score',this.score);var _tid=setTimeout(()=>{this.lastResult=null;this.newTarget()},1500);this._timeouts.push(_tid)},
    onShow(){
      this.updateScale();
      this.newTarget();
    }
  },
  beforeDestroy(){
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
.main-field{width:960px;height:390px;background-color:#0f0f23;flex-direction:row;border-radius: 12px;overflow:hidden;}
.target-panel{width:270px;flex-direction:column;justify-content:center;align-items:center;padding: 12px;background-color:#0a0a18;}
.label{color:#aaa;font-size:16px;margin-bottom: 8px;}
.color-box{width:120px;height:102px;border-radius: 12px;margin-bottom: 12px;justify-content:center;align-items:center;}
.color-label{color:#fff;font-size:15px;}
.slider-panel{flex:1;padding: 12px 15px;flex-direction:column;justify-content:center;}
.slider-row{flex-direction:row;align-items:center;margin-bottom: 16px;}
.slider-label{font-size:22px;font-weight:bold;width:30px;}
.r-color{color:#e74c3c;}
.g-color{color:#2ecc71;}
.b-color{color:#3498db;}
.slider-btn{width:36px;height:36px;background-color: #777777;border-radius:8px;justify-content:center;align-items:center;margin: 0 8px;}
.slider-btn:active{opacity:0.8;}
.slider-btn-t{color:#fff;font-size:22px;}
.slider-comp{flex:1;height:48px;margin: 0 8px;}
.slider-val{color:#fff;font-size:20px;width:50px;text-align:right;}
.action-panel{width:240px;background-color:#0a0a18;padding: 16px;flex-direction:column;justify-content:center;align-items:center;}
.score-label{color:#aaa;font-size:20px;}
.score-val{font-size:48px;font-weight:bold;margin: 16px 0;}
.submit-btn{background-color:#4a148c;border-radius:12px;padding: 15px 30px;margin-bottom: 12px;width:160px;justify-content:center;align-items:center;}
.submit-btn:active{opacity:0.8;}
.submit-t{color:#fff;font-size:22px;font-weight:bold;}
.reset-btn{background-color:#333;border-radius:12px;padding: 12px 24px;width:140px;justify-content:center;align-items:center;}
.reset-btn:active{opacity:0.8;}
.reset-t{color:#fff;font-size:20px;}
.result-pop{border-radius: 8px;padding: 9px 20px;margin-top: 16px;}
.result-t{color:#fff;font-size:18px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>