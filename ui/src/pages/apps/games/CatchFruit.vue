<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '273px' }">
      <div class="game-field" @click="onFieldClick">
        <div v-for="f in fruits" :key="f.id" class="fruit"
          :style="{ left: (f.x-18) + 'px', top: (f.y-18) + 'px', backgroundColor: f.color }">
          <text class="fruit-t">{{ f.label }}</text>
        </div>
        <div class="basket" :style="{ left: (bx-52.5) + 'px' }"></div>
      </div>
      <div v-show="!running" class="hint-box" @click="onHintClick">
        <text class="hint-t">{{ over?('得分 '+score+' 点击重来'):'点击开始' }}</text>
      </div>
    </div>
  </div>
</template>

<script>
var FRUIT_TYPES=[{label:'苹',color:'#ef4444'},{label:'橙',color:'#f97316'},{label:'葡',color:'#7c3aed'},{label:'梨',color:'#eab308'},{label:'草',color:'#ef4444'}];
var BAD={label:'炸',color:'#1f2937'};
var FIELD_H=273;
var uid=0;
export default {
  name:'CatchFruitDiv',
  data(){return{fruits:[],bx:480,targetX:480,score:0,lives:3,running:false,over:false,frames:0,_t:null,scale:1}},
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
      this.fruits=[];this.bx=480;this.targetX=480;this.score=0;this.lives=3;this.over=false;this.frames=0;this.running=true;
      clearInterval(this._t);
      var self=this;
      this._t=setInterval(function(){self.tick();},30);
    },
    tick(){
      this.bx+=(this.targetX-this.bx)*0.3;
      this.frames++;
      if(this.frames%50===0){
        var isBad=Math.random()<0.2;
        var ft=isBad?BAD:FRUIT_TYPES[Math.floor(Math.random()*FRUIT_TYPES.length)];
        this.fruits.push({id:uid++,x:Math.floor(Math.random()*870)+30,y:0,vy:(2+Math.random()*2)*1.5,color:ft.color,label:ft.label,bad:isBad});
      }
      var spd=1+Math.floor(this.score/20)*0.3;
      var caught=[],missed=[];
      for(var i=0;i<this.fruits.length;i++){
        var f=this.fruits[i];f.y+=f.vy*spd;
        if(f.y>FIELD_H-45&&f.y<FIELD_H){
          if(Math.abs(f.x-this.bx)<57){
            if(f.bad){this.lives--;caught.push(i);if(this.lives<=0){this.endGame();return;}}
            else{this.score+=10;caught.push(i);this.$emit('score',this.score);}
          }
        }
      }
      for(var i=0;i<this.fruits.length;i++){
        if(caught.indexOf(i)>=0) continue;
        var f=this.fruits[i];
        if(f.y>FIELD_H){
          if(!f.bad){this.lives--;if(this.lives<=0){this.endGame();return;}}
          missed.push(i);
        }
      }
      this.fruits=this.fruits.filter(function(_,i){return caught.indexOf(i)<0&&missed.indexOf(i)<0;});
    },
    endGame(){
      clearInterval(this._t);this.running=false;this.over=true;
    },
    onHintClick(e){this.start();},
    onFieldClick(e){
      if(!this.running)return;
      var rect = e.currentTarget.getBoundingClientRect();
      var x = (e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0)) - rect.left;
      // Scale input back to virtual 0-960 range
      this.targetX=Math.max(52.5,Math.min(907.5, x / this.scale));
    },
    onShow(){
      this.updateScale();
      if(!this.running&&!this.over)this.start();
    }
  },
  beforeDestroy(){
    clearInterval(this._t);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-field{width:960px;height:273px;background-color:#87CEEB;border-radius:12px;position:relative;overflow:hidden;}
.fruit{position:absolute;width:36px;height:36px;border-radius: 16px;justify-content:center;align-items:center;}
.fruit-t{color:#fff;font-size:18px;font-weight:bold;text-align:center;}
.basket{position:absolute;bottom:3px;width:105px;height:30px;background-color:#92400e;border-radius: 8px;}
.hint-box{position:absolute;top:70px;left:240px;width:480px;height:120px;background-color:rgba(0,0,0,0.7);border-radius: 12px;justify-content:center;align-items:center;flex-direction:column;}
.hint-t{color:#bbf7d0;font-size:20px;margin-bottom: 12px;}

/* auto-added press states */
.game-field:active { opacity: 0.65; }
.hint-box:active { opacity: 0.65; }
</style>
