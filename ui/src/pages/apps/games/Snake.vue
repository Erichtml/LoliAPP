<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '442px', height: '146px' }">
      <div class="game-area" @click="onFieldClick">
        <div class="game-canvas">
          <div v-for="(s, i) in snake" :key="'s'+i" class="snake-seg"
            :style="{ left: (s.x*22+1)+'px', top: (s.y*16+1)+'px' }"
            :class="i===0?'snake-head':'snake-body'"></div>
          <div class="food" :style="{ left: (food.x*22+1)+'px', top: (food.y*16+1)+'px' }"></div>
        </div>
      </div>
    </div>
    <div v-show="!running && !paused" class="overlay-msg" @click="start">
      <div class="start-btn" @click="start"><text class="start-t">{{ died ? '再来一局' : '开始游戏' }}</text></div>
      <text v-if="died" class="dead-t">得分 {{ score }}</text>
    </div>
    <div v-show="paused" class="overlay-msg" @click="togglePause">
      <text class="dead-t">已暂停</text>
      <div class="start-btn" @click="togglePause()" style="margin-top: 12px;"><text class="start-t">继续</text></div>
    </div>
    <div class="dpad">
      <div class="dpad-pause" @click="togglePause()" v-if="running || paused"><text class="dpad-t">{{ paused ? '▶' : '⏸' }}</text></div>
      <text class="dpad-hint">点击场地：上下左右控制方向</text>
    </div>
  </div>
</template>

<script>
var W=20,H=9;
export default {
  name:'SnakeDiv',
  data(){return{snake:[],dir:{x:1,y:0},nextDir:{x:1,y:0},food:{x:10,y:4},score:0,running:false,died:false,paused:false,_tx:0,_ty:0,speedLevel:1,_animationId:null,_lastTime:0,_accumulator:0,_stepInterval:150,scale:1}},
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.start();
  },
  methods:{
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = Math.min(2.0, rect.width / 442);
      });
    },
    getX(e){return e&&(e.clientX!==undefined)?e.clientX:(e&&e.changedTouches&&e.changedTouches[0]?e.changedTouches[0].clientX:(e&&e.touches&&e.touches[0]?e.touches[0].clientX:0));},
    getY(e){return e&&(e.clientY!==undefined)?e.clientY:(e&&e.changedTouches&&e.changedTouches[0]?e.changedTouches[0].clientY:(e&&e.touches&&e.touches[0]?e.touches[0].clientY:0));},
    onFieldClick(e){
      if(this.paused)return;
      if(!this.running){this.start();return;}
      var rect=e.currentTarget.getBoundingClientRect();
      var cx=this.getX(e)-rect.left,cy=this.getY(e)-rect.top;
      var midX=rect.width/2,midY=rect.height/2;
      var dx=cx-midX,dy=cy-midY;
      if(dx===0&&dy===0)return;
      if(Math.abs(dx)>Math.abs(dy)){
        if(dx>0)this.turn(1,0);else this.turn(-1,0);
      }else{
        if(dy>0)this.turn(0,1);else this.turn(0,-1);
      }
    },
    spawnFood(){
      var occupied={};
      for(var k=0;k<this.snake.length;k++)occupied[this.snake[k].y*W+this.snake[k].x]=true;
      var empty=[];
      for(var y=0;y<H;y++)for(var x=0;x<W;x++)if(!occupied[y*W+x])empty.push({x:x,y:y});
      if(!empty.length)return;
      this.food=empty[Math.floor(Math.random()*empty.length)];
    },
    start(){
      this.snake=[{x:10,y:4},{x:9,y:4},{x:8,y:4}];
      this.dir={x:1,y:0};this.nextDir={x:1,y:0};
      this.score=0;this.died=false;this.running=true;this.paused=false;
      this.speedLevel=1;this._stepInterval=150;
      this.spawnFood();
      if(this._animationId)cancelAnimationFrame(this._animationId);
      this._lastTime=Date.now();this._accumulator=0;
      this.gameLoop();
    },
    gameLoop(){
      var self=this;var now=Date.now();this._accumulator+=now-this._lastTime;this._lastTime=now;
      while(this._accumulator>=this._stepInterval){if(!this.running)break;this.step();this._accumulator-=this._stepInterval;}
      if(this.running&&!this.paused)this._animationId=requestAnimationFrame(function(){self.gameLoop();});
    },
    step(){
      this.dir={x:this.nextDir.x,y:this.nextDir.y};
      var head={x:this.snake[0].x+this.dir.x,y:this.snake[0].y+this.dir.y};
      if(head.x<0||head.x>=W||head.y<0||head.y>=H){this.die();return;}
      for(var i=0;i<this.snake.length-1;i++){if(this.snake[i].x===head.x&&this.snake[i].y===head.y){this.die();return;}}
      var ate=(head.x===this.food.x&&head.y===this.food.y);
      this.snake.unshift(head);
      if(ate){this.score+=10;this.$emit('score',this.score);this.spawnFood();var newLevel=Math.min(5,1+Math.floor(this.score/50));if(newLevel!==this.speedLevel){this.speedLevel=newLevel;this._stepInterval=Math.max(80,150-(this.speedLevel-1)*18);}}
      else{this.snake.pop();}
    },
    die(){if(this._animationId)cancelAnimationFrame(this._animationId);this.running=false;this.died=true;},
    turn(dx,dy){if(this.paused||!this.running)return;if(dx!==0&&this.nextDir.x===-dx)return;if(dy!==0&&this.nextDir.y===-dy)return;if(dx!==0&&this.nextDir.x!==0)return;if(dy!==0&&this.nextDir.y!==0)return;this.nextDir={x:dx,y:dy};},
    togglePause(){
      if(!this.running&&!this.paused)return;
      if(this.paused){this.paused=false;this.running=true;this._lastTime=Date.now();this._accumulator=0;this.gameLoop();}
      else{if(this._animationId)cancelAnimationFrame(this._animationId);this.paused=true;this.running=false;}
    },
    onShow(){
      this.updateScale();
      if(!this.running&&!this.died)this.start();
    }
  },
  beforeDestroy(){
    if(this._animationId)cancelAnimationFrame(this._animationId);
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
};
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.game-area{width:442px;height:146px;justify-content:center;align-items:center;background-color:#0d1117;}
.game-canvas{width:442px;height:146px;background-color:#161b22;position:relative;overflow:hidden;border-width:1px;border-color:#30363d;}
.snake-seg{position:absolute;width:21px;height:15px;}
.snake-head{background-color:#3fb950;}
.snake-body{background-color:#238636;}
.food{position:absolute;width:21px;height:15px;border-radius: 8px;background-color:#f85149;}
.overlay-msg{position:absolute;top:0;left:0;right:0;bottom:0;background-color:rgba(0,0,0,0.8);justify-content:center;align-items:center;flex-direction:column;}
.start-btn{background-color:#238636;border-radius:8px;padding-left: 32px;padding-right: 32px;height:40px;justify-content:center;align-items:center;}
.start-t{color:#ffffff;font-size:16px;font-weight:bold;}
.dead-t{color:#8b949e;font-size:13px;margin-top: 8px;}
.dpad{height:46px;background-color:#0d1117;flex-direction:row;align-items:center;justify-content:center;flex-shrink:0;padding-left: 4px;padding-right: 4px;border-top-width:1px;border-top-color:#30363d;}
.dpad-pause{width:60px;height:36px;background-color:#21262d;border-radius: 8px;justify-content:center;align-items:center;}
.dpad-t{color:#c9d1d9;font-size:18px;font-weight:bold;}
.dpad-hint{color:#8b949e;font-size:12px;margin-left: 12px;}

/* auto-added press states */
.game-area:active { opacity: 0.65; }
.overlay-msg:active { opacity: 0.65; }
.start-btn:active { opacity: 0.65; }
.dpad-pause:active { opacity: 0.65; }
</style>
