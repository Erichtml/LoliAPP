<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <div style="flex-direction:row;background-color:#0f0f23;border-radius:12px;overflow:hidden;width:960px;height:390px;">
        <div style="padding:12px;flex-direction:column;justify-content:center;align-items:center;">
          <div style="flex-direction:row;margin-bottom:3px;margin-left:54px;">
            <div v-for="(col,c) in colHints" :key="c" style="width:45px;flex-direction:column;align-items:center;">
              <text v-for="(n,i) in col" :key="i" style="color:#f0c040;font-size:16.5px;font-weight:bold;">{{ n }}</text>
            </div>
          </div>
          <div v-for="(row,r) in grid" :key="r" style="flex-direction:row;align-items:center;">
            <div style="width:54px;flex-direction:row;justify-content:flex-end;padding-right:6px;">
              <text v-for="(n,i) in rowHints[r]" :key="i" style="color:#f0c040;font-size:16.5px;font-weight:bold;margin-left:1.5px;">{{ n }}</text>
            </div>
            <div v-for="(cell,c) in row" :key="c"
              :style="{width:'45px',height:'45px',background:cell===1?'#1f618d':cell===2?'#e74c3c':'#2c3e50',borderRadius:'4.5px',margin:'1.5px',borderWidth:'1.5px',borderStyle:'solid',borderColor:'#34495e'}"
              @click="tap(r,c)">
            </div>
          </div>
        </div>
        <div style="flex:1;background-color:#0a0a18;padding:15px;flex-direction:column;justify-content:center;align-items:center;">
          <text style="color:#4fc;font-size:19.5px;margin-bottom:15px;">进度：{{ filled }}/{{ total }}</text>
          <div :style="{background:markX?'#e74c3c':'#1f618d',borderRadius:'12px',padding:'15px 30px',marginBottom:'15px'}" @click="markX=!markX">
            <text style="color:#fff;font-size:21px;">{{ markX ? '[X] 插旗模式' : '[■] 填色模式' }}</text>
          </div>
          <div style="background-color:#1f618d;border-radius:12px;padding:15px 30px;marginBottom:15px;" @click="init">
            <text style="color:#fff;font-size:21px;">换个题目</text>
          </div>
          <text v-if="won" style="color:#27ae60;font-size:24px;font-weight:bold;">★ 完成！</text>
          <text style="color:#444;font-size:16.5px;margin-top:12px;text-align:center;">根据数字逻辑填满格子</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">数织：根据行列数字填充方格</text></div>
    </div>
  </div>
</template>
<script>
var PUZZLES=[
  {rows:5,cols:5,solution:[[1,0,0,0,1],[1,1,0,1,1],[1,1,1,1,1],[0,1,1,1,0],[0,0,1,0,0]]},
  {rows:5,cols:5,solution:[[0,1,1,1,0],[1,0,0,0,1],[1,0,1,0,1],[1,0,0,0,1],[0,1,1,1,0]]},
  {rows:5,cols:5,solution:[[1,1,1,1,1],[1,0,0,0,0],[1,1,1,1,0],[1,0,0,0,0],[1,1,1,1,1]]},
  {rows:5,cols:5,solution:[[1,1,1,1,1],[1,0,1,0,1],[1,1,1,1,1],[1,0,0,0,1],[1,0,0,0,1]]},
  {rows:5,cols:5,solution:[[0,0,1,0,0],[0,1,0,1,0],[1,1,1,1,1],[1,0,0,0,1],[1,0,0,0,1]]},
  {rows:5,cols:5,solution:[[0,1,0,1,0],[0,0,1,0,0],[0,1,1,1,0],[0,1,0,1,0],[0,1,0,1,0]]},
  {rows:5,cols:5,solution:[[0,0,0,0,0],[0,0,1,0,0],[0,1,1,1,0],[0,0,1,0,0],[0,0,0,0,0]]},
  {rows:5,cols:5,solution:[[0,1,0,1,0],[1,0,1,0,1],[1,1,1,1,1],[1,0,0,0,1],[1,0,0,0,1]]},
  {rows:5,cols:5,solution:[[0,1,1,1,0],[1,0,0,0,1],[1,0,0,0,1],[1,0,0,0,1],[0,1,1,1,0]]},
  {rows:5,cols:5,solution:[[0,0,0,0,1],[0,0,0,1,0],[0,0,1,0,0],[0,1,0,0,0],[1,0,0,0,0]]},
  {rows:5,cols:5,solution:[[0,0,1,0,0],[0,0,1,0,0],[1,1,1,1,1],[0,0,1,0,0],[0,0,1,0,0]]},
  {rows:5,cols:5,solution:[[1,1,1,1,1],[0,1,1,1,0],[0,0,1,0,0],[0,1,1,1,0],[1,1,1,1,1]]},
  {rows:5,cols:5,solution:[[1,1,1,1,1],[0,0,0,1,1],[0,0,1,1,0],[0,1,1,0,0],[1,1,0,0,0]]},
  {rows:5,cols:5,solution:[[1,0,0,0,1],[1,1,0,1,1],[1,1,0,1,1],[1,1,0,1,1],[1,0,0,0,1]]},
  {rows:5,cols:5,solution:[[1,0,0,0,1],[1,0,0,0,1],[1,1,1,1,1],[1,1,0,1,1],[1,0,0,0,1]]},
  {rows:5,cols:5,solution:[[1,0,1,0,1],[0,1,0,1,0],[1,0,0,0,1],[0,1,0,1,0],[1,0,1,0,1]]},
  {rows:5,cols:5,solution:[[1,0,0,0,1],[0,1,0,1,0],[0,0,1,0,0],[0,1,0,1,0],[1,0,0,0,1]]},
  {rows:5,cols:5,solution:[[1,1,0,0,0],[1,1,0,0,0],[1,1,1,1,0],[1,1,1,1,1],[1,1,1,1,1]]},
  {rows:5,cols:5,solution:[[1,1,1,1,1],[1,1,1,1,1],[1,1,0,1,1],[0,0,0,0,0],[0,0,1,0,0]]},
  {rows:5,cols:5,solution:[[1,0,0,0,1],[0,1,0,1,0],[0,0,1,0,0],[0,1,0,1,0],[0,0,1,0,0]]},
  {rows:5,cols:5,solution:[[1,1,0,1,1],[1,1,0,1,1],[1,1,0,1,1],[1,1,0,1,1],[0,0,0,0,0]]},
  {rows:5,cols:5,solution:[[1,1,1,1,1],[0,1,1,1,0],[0,0,0,0,0],[0,1,1,1,0],[1,1,1,1,1]]},
]
function calcHints(line){var h=[],c=0;line.forEach(v=>{if(v)c++;else if(c){h.push(c);c=0}});if(c)h.push(c);return h.length?h:[0]}
export default{
  name:'Nonogram',
  data(){return{grid:[],solution:[],rowHints:[],colHints:[],markX:false,won:false,score:0,scale:1}},
  computed:{
    filled(){return this.grid.reduce((s,r)=>s+r.filter(v=>v===1).length,0)},
    total(){return this.solution.reduce((s,r)=>s+r.reduce((a,v)=>a+v,0),0)}
  },
  methods:{
    init(){var p=PUZZLES[Math.floor(Math.random()*PUZZLES.length)];this.solution=p.solution;this.grid=Array.from({length:p.rows},()=>Array(p.cols).fill(0));this.rowHints=p.solution.map(row=>calcHints(row));this.colHints=Array.from({length:p.cols},(_,c)=>calcHints(p.solution.map(r=>r[c])));this.won=false;this.markX=false},
    tap(r,c){var row=this.grid[r].slice();if(this.markX){row[c]=row[c]===2?0:2}else{row[c]=row[c]===1?0:1};this.$set(this.grid,r,row);if(this.grid.every((row,ri)=>row.every((v,ci)=>(v===1)===!!this.solution[ri][ci]))){this.won=true;this.score=100;this.$emit('score',this.score)}},
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();this.init()}
  },
  mounted(){this.init();this.updateScale();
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
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius:0 0 15px 15px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>