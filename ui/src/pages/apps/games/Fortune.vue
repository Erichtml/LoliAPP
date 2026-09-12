<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main">
        <div class="result-area" :class="result?'':'result-no-result'" :style="result?{backgroundColor:result.bg}:{}">
          <text v-if="result" class="result-icon">{{ result.icon }}</text>
          <text v-if="result" class="result-level">{{ result.level }}</text>
          <text v-if="result" class="result-text">{{ result.text }}</text>
          <text v-if="!result" class="no-result-t">点击右侧抽签...</text>
        </div>
        <div class="draw-panel">
          <div v-if="result" class="tags-row">
            <div v-for="(tag,i) in result.tags" :key="i" class="tag-box">
              <text class="tag-t">{{ tag }}</text>
            </div>
          </div>
          <div class="btn-draw" @click="draw">
            <text class="btn-draw-t">🎋 抽签！</text>
          </div>
          <text class="hint-t">每次结果随机</text>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">每日运势：看看今天的手气如何</text></div>
    </div>
  </div>
</template>

<script>
var FORTUNES=[
  {level:'大吉',icon:'🌟',bg:'#5d4037',text:'今日诸事皆宜，贵人相助，事业财运双旺，把握机会。',tags:['宜出行','宜谈判','宜投资']},
  {level:'吉',icon:'☀️',bg:'#1e4620',text:'运势平稳向好，保持积极心态，努力终将有所回报。',tags:['宜合作','宜学习']},
  {level:'中吉',icon:'🌸',bg:'#1a237e',text:'平稳顺遂，注意细节，避免粗心大意，循序渐进。',tags:['宜稳守','宜修身']},
  {level:'小吉',icon:'🌙',bg:'#311b4a',text:'小有波折，心平气和，不宜大动干戈，静待时机。',tags:['宜静待','宜休养']},
  {level:'凶',icon:'⚡',bg:'#7b1c1c',text:'今日多有不顺，保持冷静，广积善缘，否极泰来。',tags:['忌冲动','宜低调']},
]
export default {
  name:'FortuneCanvas',
  data(){return{result:null,drawCount:0,score:0,scale:1}},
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
    draw(){this.result=FORTUNES[Math.floor(Math.random()*FORTUNES.length)];this.drawCount++;this.score=this.drawCount;this.$emit('score',this.score);},
    onShow(){
      this.updateScale();
    }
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
.main{width:960px;height:390px;flex-direction:row;border-radius: 12px;overflow:hidden;background-color:#0f0f23;}
.result-area{flex:1;justify-content:center;align-items:center;padding: 20px;background-color:#3d0c1f;}
.result-no-result{background-color:#3d0c1f;}
.result-icon{font-size:80px;text-align:center;}
.result-level{color:#fff;font-size:36px;font-weight:bold;text-align:center;margin-top: 12px;}
.result-text{color:#ddd;font-size:20px;text-align:center;margin-top: 16px;line-height:28px;}
.no-result-t{color:#888;font-size:24px;text-align:center;}
.draw-panel{width:315px;background-color:#1a0a14;padding: 20px;flex-direction:column;justify-content:center;align-items:center;}
.tags-row{flex-direction:row;justify-content:center;margin-bottom: 20px;flex-wrap:wrap;}
.tag-box{background-color:#2a2a2a;border-radius: 12px;padding: 6px 15px;margin: 4px;}
.tag-t{color:#f0c040;font-size:18px;}
.btn-draw{background-color:#ad1457;border-radius: 16px;padding: 25px 45px;}
.btn-draw:active{opacity:0.8;}
.btn-draw-t{color:#fff;font-size:27px;font-weight:bold;}
.hint-t{color:#666;font-size: 16px;text-align:center;margin-top: 16px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>
