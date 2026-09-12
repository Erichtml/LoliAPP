<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '960px', height: '430px' }">
      <div class="main-content">
        <div class="q-area">
          <text class="q-t">{{ current.q }}</text>
          <text v-if="answered!==null" class="ans-status" :style="{color:answered===current.a?'#27ae60':'#e74c3c'}">
            {{ answered===current.a?'✓ 正确！':'✗ 答案: '+current.a }}
          </text>
        </div>
        <div class="opt-area">
          <div v-for="(opt,i) in current.opts" :key="i"
            class="opt-btn"
            :style="{background:answered===null?'#3a1060':opt===current.a?'#27ae60':answered===opt?'#e74c3c':'#2a0a40'}"
            @click="pick(opt)">
            <text class="opt-t">{{ opt }}</text>
          </div>
          <div class="next-btn" @click="next">
            <text class="next-t">{{ answered===null?'跳过':qIdx<questions.length-1?'下一题':'完成！' }}</text>
          </div>
        </div>
      </div>
      <div class="ctrl-row"><text class="ctrl-t">知识问答：随机选择题挑战</text></div>
    </div>
  </div>
</template>
<script>
var QS=[
  {q:'太阳系中最大的行星是？',opts:['土星','木星','天王星','海王星'],a:'木星'},
  {q:'水的化学式是？',opts:['H2O2','CO2','H2O','NaCl'],a:'H2O'},
  {q:'中国最长的河流是？',opts:['黄河','珠江','淮河','长江'],a:'长江'},
  {q:'世界上面积最大的国家是？',opts:['中国','美国','俄罗斯','加拿大'],a:'俄罗斯'},
  {q:'光在真空中的速度约是多少？',opts:['30万km/s','3万km/s','300km/s','3000km/s'],a:'30万km/s'},
  {q:'DNA的中文名称是？',opts:['脱氧核糖核酸','核糖核酸','蛋白质','氨基酸'],a:'脱氧核糖核酸'},
  {q:'哪个国家发明了火药？',opts:['英国','美国','中国','法国'],a:'中国'},
  {q:'地球自转一圈约多少小时？',opts:['12小时','24小时','48小时','36小时'],a:'24小时'},
  {q:'π约等于多少？',opts:['3.14159','2.71828','1.41421','3.24159'],a:'3.14159'},
  {q:'人体最大的器官是？',opts:['肝脏','心脏','大脑','皮肤'],a:'皮肤'},
  {q:'世界上最高的山峰是？',opts:['乔戈里峰','珠穆朗玛峰','干城章嘉峰','洛子峰'],a:'珠穆朗玛峰'},
  {q:'月球绕地球一周大约需要多少天？',opts:['14天','27天','7天','365天'],a:'27天'},
  {q:'电的单位"伏特"是以谁命名的？',opts:['牛顿','伏打','法拉第','安培'],a:'伏打'},
  {q:'世界上最大的沙漠是？',opts:['戈壁沙漠','卡拉哈里沙漠','撒哈拉沙漠','阿拉伯沙漠'],a:'撒哈拉沙漠'},
  {q:'元素周期表中第一个元素是？',opts:['氦','锂','氢','碳'],a:'氢'},
  {q:'《三国演义》的作者是？',opts:['施耐庵','罗贯中','吴承恩','曹雪芹'],a:'罗贯中'},
  {q:'人体有多少块骨骼？',opts:['106块','206块','306块','186块'],a:'206块'},
  {q:'世界上使用人数最多的语言是？',opts:['英语','西班牙语','汉语','印地语'],a:'汉语'},
  {q:'万有引力定律是谁提出的？',opts:['爱因斯坦','伽利略','牛顿','开普勒'],a:'牛顿'},
  {q:'中国的首都是？',opts:['上海','广州','北京','深圳'],a:'北京'},
  {q:'地球上最大的海洋是？',opts:['大西洋','印度洋','太平洋','北冰洋'],a:'太平洋'},
  {q:'钻石的主要成分是什么？',opts:['碳','硅','铁','钙'],a:'碳'},
  {q:'一年有多少个星期？',opts:['48个','50个','52个','54个'],a:'52个'},
  {q:'谁的电话发明改变了通信？',opts:['爱迪生','贝尔','特斯拉','马可尼'],a:'贝尔'},
  {q:'世界上最早的文明出现在哪里？',opts:['中国','埃及','美索不达米亚','印度'],a:'美索不达米亚'},
  {q:'企鹅生活在哪里？',opts:['北极','南极','赤道','温带'],a:'南极'},
  {q:'血红蛋白的作用是什么？',opts:['消化食物','运输氧气','保护骨骼','调节体温'],a:'运输氧气'},
  {q:'世界上最高的建筑是？',opts:['上海中心大厦','哈利法塔','台北101','帝国大厦'],a:'哈利法塔'},
  {q:'黄金的化学符号是？',opts:['Ag','Fe','Au','Cu'],a:'Au'},
  {q:'世界上流量最大的河流是？',opts:['尼罗河','长江','密西西比河','亚马孙河'],a:'亚马孙河'},
  {q:'篮球每队上场几人？',opts:['4人','5人','6人','7人'],a:'5人'},
  {q:'《红楼梦》的作者是？',opts:['吴承恩','施耐庵','罗贯中','曹雪芹'],a:'曹雪芹'},
  {q:'地球上有几大洲？',opts:['5个','6个','7个','8个'],a:'7个'},
  {q:'正常人体温大约是多少？',opts:['35°C','36.5°C','38°C','39°C'],a:'36.5°C'},
  {q:'哪个星球被称为"红色星球"？',opts:['金星','木星','火星','土星'],a:'火星'},
  {q:'世界上第一台电子计算机叫什么？',opts:['ENIAC','UNIVAC','IBM 360','Apple I'],a:'ENIAC'},
  {q:'中国有多少个省级行政区？',opts:['28个','30个','32个','34个'],a:'34个'},
  {q:'光速是多少米每秒？',opts:['3×10⁶','3×10⁸','3×10¹⁰','3×10⁴'],a:'3×10⁸'},
  {q:'哪个动物被称为"百兽之王"？',opts:['老虎','大象','狮子','熊'],a:'狮子'},
  {q:'世界上最深的湖泊是？',opts:['里海','维多利亚湖','贝加尔湖','苏必利尔湖'],a:'贝加尔湖'},
  {q:'钢琴有多少个琴键？',opts:['66个','76个','88个','96个'],a:'88个'},
  {q:'《哈姆雷特》的作者是谁？',opts:['狄更斯','莎士比亚','雨果','托尔斯泰'],a:'莎士比亚'},
  {q:'哪个气体是植物光合作用的原料？',opts:['氧气','氮气','二氧化碳','氦气'],a:'二氧化碳'},
  {q:'人类有多少对染色体？',opts:['21对','22对','23对','24对'],a:'23对'},
  {q:'世界上最长的城墙是？',opts:['哈德良长城','柏林墙','万里长城','君士坦丁堡城墙'],a:'万里长城'},
  {q:'血液中的红细胞主要在哪个器官产生？',opts:['心脏','肝脏','骨髓','脾脏'],a:'骨髓'},
  {q:'哪个国家拥有最多的世界遗产？',opts:['中国','意大利','法国','西班牙'],a:'意大利'},
  {q:'一光年大约等于多少公里？',opts:['9.46万亿','1万亿','50万亿','100万亿'],a:'9.46万亿'},
  {q:'谁提出了相对论？',opts:['牛顿','波尔','爱因斯坦','霍金'],a:'爱因斯坦'},
  {q:'世界上最小的国家是？',opts:['摩纳哥','梵蒂冈','圣马力诺','列支敦士登'],a:'梵蒂冈'},
  {q:'人体中最大的细胞是什么？',opts:['红细胞','白细胞','卵细胞','神经细胞'],a:'卵细胞'},
]
function fyshuffle(arr){var a=arr.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}
export default{
  name:'Trivia',
  data(){return{questions:[],qIdx:0,answered:null,score:0,scale:1,_resizeHandler:null}},
  computed:{current(){return this.questions[this.qIdx]}},
  methods:{
    init(){var qs=fyshuffle(QS).slice(0,8);this.questions=qs;this.qIdx=0;this.answered=null;this.score=0},
    pick(opt){if(this.answered!==null)return;this.answered=opt;if(opt===this.current.a)this.score+=20},
    next(){if(this.qIdx<this.questions.length-1){this.qIdx++;this.answered=null}else{this.$emit('score',this.score);this.init()}},
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 960;
      });
    },
    onShow(){this.updateScale();this.init()}
  },
  mounted(){
    this.updateScale();
    this._resizeHandler = this.updateScale.bind(this);
    window.addEventListener('resize', this._resizeHandler);
  },
  beforeDestroy(){this._resizeHandler&&window.removeEventListener('resize',this._resizeHandler);}
}
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:960px;border-radius: 12px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
.main-content{flex-direction:row;width:960px;height:390px;}
.q-area{flex:1;justify-content:center;align-items:center;padding: 16px;background-color:#100820;border-radius:12px;margin-right: 12px;}
.q-t{color:#fff;font-size:21px;text-align:center;}
.ans-status{font-size:20px;margin-top: 12px;font-weight:bold;}
.opt-area{width:450px;padding: 8px;flex-direction:column;position:relative;overflow:hidden;justify-content:center;}
.opt-btn{height:54px;border-radius:12px;margin-bottom: 8px;justify-content:center;align-items:center;padding-left: 16px;padding-right: 16px;}
.opt-t{color:#fff;font-size:21px;}
.next-btn{background-color:#4a2080;border-radius:12px;padding: 12px;margin-top: 8px;align-items:center;}
.next-t{color:#fff;font-size:20px;}

/* auto-added press states */
.opt-btn:active { opacity: 0.65; }
.next-btn:active { opacity: 0.65; }
</style>