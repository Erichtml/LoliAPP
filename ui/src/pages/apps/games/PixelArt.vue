<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div class="palette">
        <div v-for="(c,i) in palette" :key="i" :class="['color-dot',selColor===c?'color-selected':'']" :style="{backgroundColor:c}" @click="selColor=c;erasing=false;"></div>
        <div class="clear-btn" @click="undo"><text class="clear-t">撤销</text></div>
        <div class="clear-btn" @click="clearCanvas"><text class="clear-t">清空</text></div>
      </div>
      <div class="pixel-canvas" @touchstart="onTouch" @touchmove="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchEnd">
        <div v-for="(row, r) in grid" :key="'r'+r" class="pixel-row">
          <div v-for="(col, c) in row" :key="'c'+c" class="pixel" :style="{ backgroundColor: col||'#1e293b' }" @click="paint(r,c)"></div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">像素画：按照模板上色</text></div>
    </div>
  </div>
</template>

<script>
var COLS=40,ROWS=12;
var PAL=['#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#8b5cf6','#ec4899','#ffffff','#d1d5db','#6b7280','#111827','#92400e','#065f46','#1e40af','#581c87'];
export default {
  name:'PixelArtDiv',
  data(){return{
    grid:Array.from({length:ROWS},function(){return Array(COLS).fill('');}),
    selColor:'#ef4444',erasing:false,palette:PAL,painting:false,history:[],scale:1
  }},
  methods:{
    paint(r,c){
      var col=this.erasing?'':this.selColor;
      if(this.grid[r][c]===col)return;
      this.history.push(this.grid.map(function(row){return row.slice();}));
      if(this.history.length>20)this.history.shift();
      this.grid[r][c]=col;
      var newGrid=[];for(var i=0;i<ROWS;i++){var row=[];for(var j=0;j<COLS;j++)row.push(this.grid[i][j]);newGrid.push(row);}this.grid=newGrid;
    },
    onTouch(e){
      e.preventDefault();
      if(e.touches&&e.touches[0]){
        var rect = e.currentTarget.getBoundingClientRect();
        var x = e.touches[0].clientX - rect.left;
        var y = e.touches[0].clientY - rect.top;
        var r = Math.floor(y / 22.5);
        var c = Math.floor(x / 22.5);
        if(r>=0&&r<ROWS&&c>=0&&c<COLS){this.painting=true;this.paint(r,c);}
      }
    },
    onTouchMove(e){
      e.preventDefault();
      if(!this.painting||!e.touches||!e.touches[0])return;
      var rect = e.currentTarget.getBoundingClientRect();
      var x = e.touches[0].clientX - rect.left;
      var y = e.touches[0].clientY - rect.top;
      var r = Math.floor(y / 22.5);
      var c = Math.floor(x / 22.5);
      if(r>=0&&r<ROWS&&c>=0&&c<COLS)this.paint(r,c);
    },
    onTouchEnd(){this.painting=false;},
    clearCanvas(){this.history=[];this.grid=Array.from({length:ROWS},function(){return Array(COLS).fill('');});},
    undo(){if(this.history.length){this.grid=this.history.pop();}},
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();}
  },
  mounted(){
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },
  beforeDestroy(){
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.palette{height:36px;flex-direction:row;align-items:center;padding-left: 8px;background-color:#1e293b;flex-shrink:0;width:900px;}
.color-dot{width:24px;height:24px;border-radius:12px;margin-right: 4px;border-style:solid;border-width:1px;border-color:#374151;}
.color-selected{border-width:3px;border-color:#ffffff;}
.clear-btn{background-color:#374151;border-radius: 8px;padding-left: 8px;padding-right: 8px;height:24px;margin-left: 8px;justify-content:center;align-items:center;}
.clear-t{color:#9ca3af;font-size: 14px;}
.pixel-canvas{width:900px;height:270px;background-color:#1e293b;flex-direction:column;}
.pixel-row{flex-direction:row;}
.pixel{width:23px;height:23px;border-width:1px;border-color:#0f172a;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.color-dot:active { opacity: 0.65; }
.color-selected:active { opacity: 0.65; }
.clear-btn:active { opacity: 0.65; }
.pixel:active { opacity: 0.65; }
</style>
