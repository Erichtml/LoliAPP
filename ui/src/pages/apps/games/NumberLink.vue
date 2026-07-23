<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
      <text style="color: #aaa; font-size: 21px; margin: 9px;">连接相同数字，填满所有格子 (完成: {{ done }}/{{ total }})</text>
      <div style="background: #1a252f; border-radius: 12px; padding: 6px; margin: 9px;">
        <div v-for="(row,r) in grid" :key="r" style=" flex-direction: row;">
          <div v-for="(cell,c) in row" :key="c"
            :style="{width:'36px',height:'36px',background:cell.color||'#2c3e50',borderRadius:'6px',margin:'1.5px',alignItems:'center',justifyContent:'center',border:selected&&selected[0]===r&&selected[1]===c?'4.5px solid #f1c40f':'4.5px solid transparent'}"
            @click="tap(r,c)">
            <text style="color: #fff; font-size: 21px; font-weight: bold;">{{ cell.num||'' }}</text>
          </div>
        </div>
      </div>
      <div style="flex-direction: row; margin: 6px;">
        <div style="background: #1e8449; border-radius: 12px; padding: 9px 36px; margin: 0 9px;" @click="init">
          <text style="color:#fff;font-size:19.5px;">重新开始</text>
        </div>
      </div>
      <div v-if="won" style="background: #1e8449; border-radius: 12px; padding: 9px 36px; margin: 6px;">
        <text style="color: #fff; font-size: 21px; font-weight: bold;">★ 全部连通！</text>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">连连看数字：连接相同的数字对</text></div>
    </div>
  </div>
</template>
<script>
var COLORS=['#e74c3c','#3498db','#27ae60','#f39c12','#9b59b6']
var PUZZLE={size:5,pairs:[[[0,0],[4,4]],[[0,4],[4,0]],[[2,0],[2,4]],[[0,2],[4,2]],[[1,1],[3,3]]]}
export default{
  name:'NumberLink',
  data(){return{grid:[],selected:null,paths:[],total:5,won:false,score:0,scale:1}},
  computed:{done(){return this.paths.filter(p=>p.complete).length}},
  methods:{
    init(){
      this.grid=Array.from({length:5},()=>Array.from({length:5},()=>({num:0,color:null,path:-1})))
      this.paths=PUZZLE.pairs.map((pair,i)=>{var r1=pair[0][0],c1=pair[0][1],r2=pair[1][0],c2=pair[1][1];this.grid[r1][c1]={num:i+1,color:COLORS[i],path:i};this.grid[r2][c2]={num:i+1,color:COLORS[i],path:i};return{id:i,color:COLORS[i],cells:[],complete:false}})
      this.selected=null,this.won=false
    },
    tap(r,c){
      var cell=this.grid[r][c]
      if(this.selected){
        var _tmp=this.selected
        var sr=_tmp[0],sc=_tmp[1];
        if(Math.abs(sr-r)+Math.abs(sc-c)===1){
          var scell=this.grid[sr][sc];
          if(scell.path>=0&&!cell.num&&cell.path===-1){
            var row=this.grid[r].slice();row[c]=Object.assign({},cell,{color:scell.color,path:scell.path});this.$set(this.grid,r,row)
            this.paths[scell.path].cells.push([r,c])
            this.checkPathComplete(scell.path)
          }
        }
        this.selected=null
      } else {
        if(cell.num||cell.color)this.selected=[r,c]
      }
    },
    checkPathComplete(pathId){
      var path=this.paths[pathId]
      if(path.cells.length===0)return
      var pair=PUZZLE.pairs[pathId]
      var r1=pair[0][0],c1=pair[0][1],r2=pair[1][0],c2=pair[1][1]
      var first=path.cells[0],last=path.cells[path.cells.length-1]
      var a=Math.abs(first[0]-r1)+Math.abs(first[1]-c1)===1
      var b=Math.abs(last[0]-r2)+Math.abs(last[1]-c2)===1
      var c=Math.abs(first[0]-r2)+Math.abs(first[1]-c2)===1
      var d=Math.abs(last[0]-r1)+Math.abs(last[1]-c1)===1
      if(!((a&&b)||(c&&d))){path.complete=false;return}
      for(var i=1;i<path.cells.length;i++){
        var pr=path.cells[i-1][0],pc=path.cells[i-1][1]
        if(Math.abs(pr-path.cells[i][0])+Math.abs(pc-path.cells[i][1])!==1){path.complete=false;return}
      }
      var seen={};
      for(var si=0;si<path.cells.length;si++){
        var k=path.cells[si][0]+','+path.cells[si][1]
        if(seen[k]){path.complete=false;return}
        seen[k]=true
      }
      path.complete=true
      if(this.paths.every(function(p){return p.complete})){this.won=true;this.$emit('score',this.score)}
    },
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