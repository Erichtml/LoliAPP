<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="game-container">
        <div class="main">
          <div class="game-area">
            <div class="current-word"><text class="cw-t">{{ current }}</text></div>
            <text class="hint-text">需以「{{ lastChar }}」开头</text>
            <div class="input-box"><text class="ib-t">{{ input||'点击输入成语' }}</text></div>
            <div v-if="hint" :class="['hint-box',hint==='ok'?'hint-ok':'hint-err']">
              <text class="hb-t">{{ hint==='ok'?'✓ 正确！':hintMsg }}</text>
            </div>
            <div class="history-list">
              <text v-for="(w,i) in history.slice().reverse()" :key="i" class="hl-t">{{ w }}</text>
            </div>
          </div>
          <div class="keypad">
            <scroller style="width:435px;height:255px;" scroll-direction="vertical" :show-scrollbar="false">
              <div v-for="(row,ri) in keyRows" :key="ri" class="key-row">
                <div v-for="ch in row" :key="ch" class="key-btn" @click="append(ch)">
                  <text class="key-t">{{ ch }}</text>
                </div>
              </div>
              <div class="action-row">
                <div class="key-btn key-del" @click="del"><text class="key-del-t">⌫删</text></div>
                <div class="key-btn key-submit" @click="submit"><text class="key-submit-t">确认</text></div>
                <div class="key-btn key-clear" @click="clearInput"><text class="key-clear-t">清空</text></div>
              </div>
            </scroller>
          </div>
        </div>
      </div>
    </div>
    <div class="ctrl-row"><text class="ctrl-t">词语接龙：以尾字开头继续接词</text></div>
  </div>
</div>
</template>

<script>
var IDIOMS=['一心一意','意气风发','发愤图强','强词夺理','理所当然','后来居上','上下一心','心花怒放','放虎归山','山清水秀','秀外慧中','中流砥柱','柱石之坚','坚不可摧','摧枯拉朽','四海为家','家喻户晓','晓风残月','月明星稀','稀世之宝','宝刀未老','老马识途','途穷日暮','暮鼓晨钟','钟灵毓秀','秀色可餐','餐风露宿','宿弊一清','清风明月','月白风清','清心寡欲','欲罢不能','能屈能伸','伸张正义','义不容辞','辞不达意','意气用事','事半功倍','倍道而行','行云流水','水落石出','出生入死','死里逃生','生龙活虎','虎头蛇尾','尾大不掉','掉以轻心','心旷神怡','怡然自得','得意忘形','形影不离','离经叛道','道貌岸然','然荻读书','书香门第','第一夫人','人杰地灵','灵机一动','动如脱兔','兔死狐悲','悲欢离合','合情合理','理直气壮','壮志凌云','云开雾散','散兵游勇','勇往直前','前程似锦','锦上添花','花好月圆','圆颅方趾','趾高气扬','扬眉吐气','气吞山河','河东狮吼','吼天喊地','地久天长','长年累月','月下老人','人面桃花','花言巧语','语重心长','长治久安','安居乐业','业精于勤','勤能补拙','拙嘴笨舌','舌战群儒','儒雅风流','流连忘返','返璞归真','真相大白','白日做梦','梦寐以求','求之不得','得心应手','手到病除','除旧布新','新陈代谢'];
var ROWS=[['一','二','三','四','五','六','七','八'],['九','十','百','千','万','亿','兆','京'],['心','意','力','志','气','风','雨','雷'],['龙','凤','虎','马','鱼','鸟','虫','犬'],['天','地','水','火','山','云','日','月'],['春','夏','秋','冬','东','西','南','北'],['金','木','土','石','花','草','树','竹'],['大','小','长','短','高','低','新','旧'],['人','口','手','足','目','耳','鼻','舌'],['头','身','发','皮','骨','肉','血','筋'],['开','关','出','入','上','下','左','右'],['来','去','走','跑','飞','跳','立','坐'],['看','听','说','读','写','画','唱','舞'],['好','坏','美','丑','善','恶','真','假'],['红','黄','蓝','白','黑','绿','紫','青'],['生','死','老','病','苦','乐','哭','笑'],['爱','恨','情','仇','恩','怨','德','才'],['文','武','诗','词','书','画','琴','棋'],['吃','喝','拉','睡','醒','动','静','行'],['家','国','城','乡','村','路','桥','船']]
export default {
  name:'WordChainCanvas',
  data(){return{current:'',lastChar:'',input:'',history:[],hint:null,hintMsg:'',score:0,keyRows:ROWS,scale:1}},
  methods:{
    init(){
      var startWord=IDIOMS[Math.floor(Math.random()*IDIOMS.length)];
      this.current=startWord;
      this.lastChar=startWord.charAt(startWord.length-1);
      this.input='';
      this.history=[];
      this.hint=null;
      this.hintMsg='';
    },
    append(ch){if(this.input.length<4)this.input+=ch;},
    del(){this.input=this.input.slice(0,-1);},
    clearInput(){this.input='';this.hint=null;},
    submit(){
      if(this.input.length<4){this.hint='err';this.hintMsg='请输入四字成语';return;}
      if(this.input.charAt(0)!==this.lastChar){this.hint='err';this.hintMsg='必须以「'+this.lastChar+'」开头';return;}
      if(IDIOMS.indexOf(this.input)<0){this.hint='err';this.hintMsg='不是成语或不在词库';return;}
      this.hint='ok';
      this.history.push(this.current);
      this.current=this.input;
      this.lastChar=this.current.charAt(this.current.length-1);
      this.input='';
      this.score+=10;
      this.$emit('score',this.score);
    },
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();this.init();}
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
.game-container{flex:1;justify-content:center;align-items:center;}
.main{flex-direction:row;width:960px;height:390px;}
.game-area{flex:1;padding: 12px;flex-direction:column;justify-content:center;align-items:center;background-color:#0f0300;border-radius:12px;}
.current-word{background-color:#2a0f00;border-radius: 8px;padding: 6px 12px;margin-bottom: 8px;width:450px;align-items:center;}
.cw-t{color:#f0c040;font-size:24px;font-weight:bold;text-align:center;}
.hint-text{color:#aaa;font-size:16px;margin-bottom: 4px;}
.input-box{background-color:#1a0800;border-radius: 8px;padding: 6px 12px;margin-bottom: 8px;width:450px;align-items:center;}
.ib-t{color:#fff;font-size:21px;}
.hint-box{border-radius:8px;padding: 5px 15px;margin-bottom: 8px;}
.hint-ok{background-color:#27ae60;}
.hint-err{background-color:#e74c3c;}
.hb-t{color:#fff;font-size:16px;}
.history-list{width:450px;height:60px;flex-direction:column;overflow:hidden;}
.hl-t{color:#666;font-size:15px;padding: 2px 0;}
.keypad{width:450px;background-color:#0a0200;padding: 8px;flex-direction:column;justify-content:flex-start;margin-left: 12px;border-radius:12px;}
.key-row{flex-direction:row;justify-content:center;margin-bottom: 4px;}
.key-btn{width:45px;height:33px;background-color:#3a1500;border-radius: 4px;margin: 4px;justify-content:center;align-items:center;}
.key-btn:active{opacity:0.8;}
.key-t{color:#fff;font-size:16px;}
.action-row{flex-direction:row;justify-content:center;margin-top: 4px;}
.key-del{width:90px;height:33px;background-color:#5d3010;}
.key-del-t{color:#fff;font-size:16px;}
.key-submit{width:90px;height:33px;background-color:#27ae60;}
.key-submit-t{color:#fff;font-size:16px;font-weight:bold;}
.key-clear{width:90px;height:33px;background-color: #777777;}
.key-clear-t{color:#fff;font-size:16px;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}

/* auto-added press states */
.key-del:active { opacity: 0.65; }
.key-submit:active { opacity: 0.65; }
.key-clear:active { opacity: 0.65; }
</style>
