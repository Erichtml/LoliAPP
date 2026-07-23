<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="body">
        <!-- 左：绞刑台图形（纯div模拟） -->
        <div class="gallows">
          <div class="g-base"></div>
          <div class="g-pole"></div>
          <div class="g-arm"></div>
          <div class="g-rope"></div>
          <!-- 小人：按错误数量显示 -->
          <div v-if="wrong>=1" class="g-head"></div>
          <div v-if="wrong>=2" class="g-body"></div>
          <div v-if="wrong>=3" class="g-larm"></div>
          <div v-if="wrong>=4" class="g-rarm"></div>
          <div v-if="wrong>=5" class="g-lleg"></div>
          <div v-if="wrong>=6" class="g-rleg"></div>
        </div>
        <!-- 右：猜词区 -->
        <div class="right-panel">
          <text class="category-t">{{ category }} (错误 {{ wrong }}/6)</text>
          <!-- 单词格 -->
          <div class="word-row">
            <div v-for="(ch,i) in word" :key="i" class="letter-box">
              <text class="letter-t">{{ guessed.indexOf(ch)>=0 ? ch : (ch===' '?'':' ') }}</text>
              <div v-if="ch!==' '" class="letter-line"></div>
            </div>
          </div>
          <!-- 结果提示 -->
          <text v-if="won" class="result-t won-t">猜对了！+{{ score }} 分</text>
          <text v-if="lost" class="result-t lost-t">失败！答案：{{ word.join('') }}</text>
          <!-- 错误字母 -->
          <div class="wrong-row">
            <text class="wrong-lbl">已猜错：</text>
            <text class="wrong-letters">{{ wrongLetters.join(' ') }}</text>
          </div>
          <!-- 新游戏 -->
          <div v-if="won||lost" class="new-btn" @click="newGame">
            <text class="new-t">下一题</text>
          </div>
        </div>
      </div>
      <!-- 键盘 -->
      <div class="keyboard">
        <div v-for="(row,ri) in keyRows" :key="ri" class="key-row">
          <div v-for="k in row" :key="k"
            :class="['key', guessed.indexOf(k)>=0?(word.indexOf(k)>=0?'key-hit':'key-miss'):'']"
            @click="guess(k)">
            <text class="key-t">{{ k }}</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">猜词游戏：按字母猜出隐藏的单词，6次错误机会</text></div>
    </div>
  </div>
</template>
<script>
var WORDS=[
  {w:'APPLE',cat:'水果'},{w:'BANANA',cat:'水果'},{w:'ORANGE',cat:'水果'},{w:'GRAPE',cat:'水果'},
  {w:'MANGO',cat:'水果'},{w:'LEMON',cat:'水果'},{w:'PEACH',cat:'水果'},{w:'CHERRY',cat:'水果'},
  {w:'STRAWBERRY',cat:'水果'},{w:'WATERMELON',cat:'水果'},{w:'PINEAPPLE',cat:'水果'},{w:'COCONUT',cat:'水果'},
  {w:'PYTHON',cat:'编程'},{w:'JAVASCRIPT',cat:'编程'},{w:'LINUX',cat:'编程'},{w:'ANDROID',cat:'编程'},
  {w:'COMPILER',cat:'编程'},{w:'DATABASE',cat:'编程'},{w:'VARIABLE',cat:'编程'},{w:'FUNCTION',cat:'编程'},
  {w:'ALGORITHM',cat:'编程'},{w:'NETWORK',cat:'编程'},{w:'PROTOCOL',cat:'编程'},{w:'KEYBOARD',cat:'编程'},
  {w:'ELEPHANT',cat:'动物'},{w:'TIGER',cat:'动物'},{w:'DOLPHIN',cat:'动物'},{w:'PENGUIN',cat:'动物'},
  {w:'GIRAFFE',cat:'动物'},{w:'CROCODILE',cat:'动物'},{w:'BUTTERFLY',cat:'动物'},{w:'SQUIRREL',cat:'动物'},
  {w:'FLAMINGO',cat:'动物'},{w:'KANGAROO',cat:'动物'},{w:'CHEETAH',cat:'动物'},{w:'OCTOPUS',cat:'动物'},
  {w:'MOUNTAIN',cat:'地理'},{w:'OCEAN',cat:'地理'},{w:'RIVER',cat:'地理'},{w:'DESERT',cat:'地理'},
  {w:'VOLCANO',cat:'地理'},{w:'GLACIER',cat:'地理'},{w:'PENINSULA',cat:'地理'},{w:'CONTINENT',cat:'地理'},
  {w:'ARCHIPELAGO',cat:'地理'},{w:'PLATEAU',cat:'地理'},{w:'WATERFALL',cat:'地理'},{w:'CANYON',cat:'地理'},
  {w:'GUITAR',cat:'乐器'},{w:'VIOLIN',cat:'乐器'},{w:'TRUMPET',cat:'乐器'},{w:'PIANO',cat:'乐器'},
  {w:'FLUTE',cat:'乐器'},{w:'CLARINET',cat:'乐器'},{w:'SAXOPHONE',cat:'乐器'},{w:'CELLO',cat:'乐器'},
  {w:'HARMONICA',cat:'乐器'},{w:'TROMBONE',cat:'乐器'},{w:'ACCORDION',cat:'乐器'},{w:'XYLOPHONE',cat:'乐器'},
  {w:'ASTRONAUT',cat:'职业'},{w:'ARCHITECT',cat:'职业'},{w:'SURGEON',cat:'职业'},{w:'CHEMIST',cat:'职业'},
  {w:'DETECTIVE',cat:'职业'},{w:'JOURNALIST',cat:'职业'},{w:'PHILOSOPHER',cat:'职业'},{w:'ENGINEER',cat:'职业'},
  {w:'THUNDER',cat:'天气'},{w:'BLIZZARD',cat:'天气'},{w:'TORNADO',cat:'天气'},{w:'HURRICANE',cat:'天气'},
  {w:'LIGHTNING',cat:'天气'},{w:'MONSOON',cat:'天气'},{w:'AVALANCHE',cat:'天气'},{w:'DROUGHT',cat:'天气'},
  {w:'DIAMOND',cat:'宝石'},{w:'EMERALD',cat:'宝石'},{w:'SAPPHIRE',cat:'宝石'},{w:'RUBY',cat:'宝石'},
  {w:'AMETHYST',cat:'宝石'},{w:'TOPAZ',cat:'宝石'},{w:'OPAL',cat:'宝石'},{w:'GARNET',cat:'宝石'},
  {w:'COMPASS',cat:'工具'},{w:'TELESCOPE',cat:'工具'},{w:'MICROSCOPE',cat:'工具'},{w:'THERMOMETER',cat:'工具'},
  {w:'CALCULATOR',cat:'工具'},{w:'SYRINGE',cat:'工具'},{w:'WRENCH',cat:'工具'},{w:'SCISSORS',cat:'工具'},
  {w:'ECLIPSE',cat:'天文'},{w:'GALAXY',cat:'天文'},{w:'NEBULA',cat:'天文'},{w:'COMET',cat:'天文'},
  {w:'ASTEROID',cat:'天文'},{w:'SATELLITE',cat:'天文'},{w:'SUPERNOVA',cat:'天文'},{w:'CONSTELLATION',cat:'天文'},
];
export default{
  name:'Hangman',
  data(){return{word:[],category:'',guessed:[],wrong:0,won:false,lost:false,score:0,_usedIdx:null,scale:1,
    keyRows:[
      ['Q','W','E','R','T','Y','U','I','O','P'],
      ['A','S','D','F','G','H','J','K','L'],
      ['Z','X','C','V','B','N','M']
    ]
  }},
  computed:{
    wrongLetters:function(){return this.guessed.filter(function(g){return this.word.indexOf(g)<0;}.bind(this));}
  },
  methods:{
    newGame(){
      if(!this._usedIdx)this._usedIdx=[];
      if(this._usedIdx.length>=WORDS.length)this._usedIdx=[];
      var idx;
      var tries=0;
      do{idx=Math.floor(Math.random()*WORDS.length),tries++;}
      while(this._usedIdx.indexOf(idx)>=0&&tries<WORDS.length*2);
      this._usedIdx.push(idx);
      var entry=WORDS[idx];
      this.word=entry.w.split(''),this.category=entry.cat;
      this.guessed=[],this.wrong=0,this.won=false,this.lost=false;
    },
    guess(k){
      if(this.won||this.lost||this.guessed.indexOf(k)>=0)return;
      this.guessed.push(k);
      if(this.word.indexOf(k)<0){this.wrong++;if(this.wrong>=6){this.lost=true;return;}}
      // check win
      var allGuessed=this.word.every(function(ch){return ch===' '||this.guessed.indexOf(ch)>=0;}.bind(this));
      if(allGuessed){this.won=true;this.score+=Math.max(10,(6-this.wrong)*20);this.$emit('score',this.score);}
    },
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();this.newGame();}
  },
  mounted(){
    this.newGame();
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
};
</script>
<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.body{width:960px;height:240px;flex-direction:row;padding:6px;background-color:#111827;border-radius:12px 12px 0 0;}
/* 绞刑台 */
.gallows{width:135px;height:180px;flex-shrink:0;position:relative;margin-left:30px;margin-top:12px;}
.g-base{position:absolute;bottom:0;left:7.5px;width:120px;height:9px;background-color:#6b7280;border-radius:3px;}
.g-pole{position:absolute;bottom:9px;left:30px;width:9px;height:165px;background-color:#6b7280;}
.g-arm{position:absolute;top:0;left:30px;width:75px;height:9px;background-color:#6b7280;}
.g-rope{position:absolute;top:9px;left:94.5px;width:4.5px;height:27px;background-color:#9ca3af;}
.g-head{position:absolute;top:36px;left:82.5px;width:27px;height:27px;border-radius:13.5px;border-width:4.5px;border-style:solid;border-color:#f87171;}
.g-body{position:absolute;top:63px;left:94.5px;width:4.5px;height:39px;background-color:#f87171;}
.g-larm{position:absolute;top:69px;left:72px;width:4.5px;height:21px;background-color:#f87171;}
.g-rarm{position:absolute;top:69px;left:115.5px;width:4.5px;height:21px;background-color:#f87171;}
.g-lleg{position:absolute;top:102px;left:72px;width:4.5px;height:24px;background-color:#f87171;}
.g-rleg{position:absolute;top:102px;left:115.5px;width:4.5px;height:24px;background-color:#f87171;}
/* 猜词区 */
.right-panel{flex:1;padding-left:12px;flex-direction:column;}
.category-t{color:#6b7280;font-size:15px;margin-bottom:6px;}
.word-row{flex-direction:row;margin-bottom:6px;flex-wrap:wrap;}
.letter-box{width:27px;flex-direction:column;align-items:center;margin-right:3px;margin-bottom:3px;}
.letter-t{color:#f9fafb;font-size:19.5px;font-weight:bold;height:27px;}
.letter-line{width:24px;height:3px;background-color:#4b5563;}
.result-t{font-size:18px;font-weight:bold;margin-bottom:6px;}
.won-t{color:#22c55e;}
.lost-t{color:#ef4444;}
.wrong-row{flex-direction:row;align-items:center;margin-top:3px;}
.wrong-lbl{color:#6b7280;font-size:15px;}
.wrong-letters{color:#f87171;font-size:15px;font-weight:bold;}
.new-btn{background-color:#1d4ed8;border-radius:7.5px;padding-left:18px;padding-right:18px;height:33px;justify-content:center;align-items:center;margin-top:6px;}
.new-btn:active{opacity:0.8;}
.new-t{color:#ffffff;font-size:16.5px;font-weight:bold;}
/* 键盘 */
.keyboard{width:960px;background-color:#1f2937;padding-top:8px;padding-bottom:8px;flex-shrink:0;border-radius:0 0 12px 12px;}
.key-row{flex-direction:row;justify-content:center;margin-bottom:4px;}
.key{width:48px;height:39px;background-color:#374151;border-radius:6px;margin-left:2px;justify-content:center;align-items:center;min-width:36px;}
.key:active{opacity:0.6;}
.key-hit{background-color:#166534;}
.key-miss{background-color:#7f1d1d;}
.key-t{color:#f9fafb;font-size:16.5px;font-weight:bold;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius:0 0 15px 15px;margin-top:0;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>
