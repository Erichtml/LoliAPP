<template>
  <div class="root">
    <div class="hdr">
      <div class="hdr-back" @click="goBack">
        <text class="hdr-back-t">← 返回</text>
      </div>
      <div class="hdr-mid">
        <text class="hdr-title">游戏中心</text>
        <text class="hdr-sub">共 {{ games.length }} 款游戏</text>
      </div>
      <div class="hdr-pills">
        <div class="pill pill-hot"><text class="pill-n">{{ hotCount }}</text><text class="pill-l"> 热门</text></div>
        <div class="pill pill-new"><text class="pill-n">{{ newCount }}</text><text class="pill-l"> 新游</text></div>
        <div class="pill pill-search" @click="toggleSearch"><text class="pill-search-t">搜</text></div>
      </div>
    </div>

    <div v-if="showSearch" class="search-bar" @click="openSearchKeyboard">
      <div class="search-input">
        <text v-if="searchQuery" class="search-input-t">{{ searchQuery }}</text>
        <text v-else class="search-placeholder">搜索游戏名或标签...</text>
      </div>
      <div class="search-clear" @click="function(e){if(e&&e.stopPropagation)e.stopPropagation();clearSearch()}"><text class="search-clear-t">✕</text></div>
    </div>

    <scroller class="catbar" :scroll-x="true" :scroll-y="false" :show-scrollbar="false">
      <div class="catrow">
        <div v-for="c in cats" :key="c.id"
          class="catbtn"
          :style="activecat===c.id ? { backgroundColor: c.ac } : { backgroundColor: '#1e293b' }"
          @click="activecat=c.id">
          <text class="catbtn-t" :style="activecat===c.id ? { color:'#ffffff' } : { color:'#64748b' }">{{ c.label }}</text>
        </div>
      </div>
    </scroller>

    <scroller v-if="activecat==='all'" class="banner-bar" :scroll-x="true" :scroll-y="false" :show-scrollbar="false">
      <div class="banner-row">
        <div class="banner-tag"><text class="banner-tag-t">精选</text></div>
        <div v-for="(g,i) in hotGames" :key="'bn'+i" class="bcard" @click="openGame(g)">
          <div class="bcard-cover" :style="{ backgroundColor: g.c1 }">
            <div class="bcard-badge-num"><text class="bcard-badge-t">{{ getGameNum(g) }}</text></div>
            <text class="bcard-letter">{{ (g.let || g.name.charAt(0)).toUpperCase() }}</text>
            <div class="bcard-badge-hot" v-if="g.hot"><text class="bcard-badge-t">热</text></div>
          </div>
          <div class="bcard-info">
            <text class="bcard-name">{{ g.name }}</text>
            <text class="bcard-plays">{{ g.tag }}</text>
          </div>
        </div>
      </div>
    </scroller>

    <scroller class="gscroll" :scroll-x="true" :scroll-y="false" :show-scrollbar="false">
      <div class="gwrap" v-if="filtered.length > 0">
        <template v-if="filtered.length > 8">
          <div class="grow">
            <div v-for="(g,i) in topRow" :key="'t'+i" class="gcard" @click="openGame(g)">
              <div class="gcard-cover" :style="{ backgroundColor: g.c1 }">
                <div class="badge-num"><text class="badge-t">{{ getGameNum(g) }}</text></div>
                <text class="gcard-letter">{{ (g.let || g.name.charAt(0)).toUpperCase() }}</text>
                <div v-if="g.hot" class="badge-hot"><text class="badge-t">H</text></div>
                <div v-if="g.isnew && !g.hot" class="badge-new"><text class="badge-t">N</text></div>
              </div>
              <div class="gcard-bot">
                <text class="gcard-name">{{ g.name }}</text>
                <text class="gcard-cat">{{ g.cat }}</text>
              </div>
            </div>
          </div>
          <div class="grow">
            <div v-for="(g,i) in bottomRow" :key="'b'+i" class="gcard" @click="openGame(g)">
              <div class="gcard-cover" :style="{ backgroundColor: g.c1 }">
                <div class="badge-num"><text class="badge-t">{{ getGameNum(g) }}</text></div>
                <text class="gcard-letter">{{ (g.let || g.name.charAt(0)).toUpperCase() }}</text>
                <div v-if="g.hot" class="badge-hot"><text class="badge-t">H</text></div>
                <div v-if="g.isnew && !g.hot" class="badge-new"><text class="badge-t">N</text></div>
              </div>
              <div class="gcard-bot">
                <text class="gcard-name">{{ g.name }}</text>
                <text class="gcard-cat">{{ g.cat }}</text>
              </div>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="grow">
            <div v-for="(g,i) in filtered" :key="'s'+i" class="gcard" @click="openGame(g)">
              <div class="gcard-cover" :style="{ backgroundColor: g.c1 }">
                <div class="badge-num"><text class="badge-t">{{ getGameNum(g) }}</text></div>
                <text class="gcard-letter">{{ (g.let || g.name.charAt(0)).toUpperCase() }}</text>
                <div v-if="g.hot" class="badge-hot"><text class="badge-t">H</text></div>
                <div v-if="g.isnew && !g.hot" class="badge-new"><text class="badge-t">N</text></div>
              </div>
              <div class="gcard-bot">
                <text class="gcard-name">{{ g.name }}</text>
                <text class="gcard-cat">{{ g.cat }}</text>
              </div>
            </div>
          </div>
        </template>
      </div>
      <div v-else class="empty-state">
        <text class="empty-state-t">未找到相关游戏</text>
      </div>
    </scroller>
  </div>
</template>

<script>
export default {
  name: 'games',

  data: function() {
    return {
      activecat: 'all',
      searchQuery: '',
      showSearch: false,
      _kbHandler: null,
      cats: [
        { id:'all',  label:'全部', ac:'#7c3aed' },
        { id:'动作', label:'动作', ac:'#dc2626' },
        { id:'益智', label:'益智', ac:'#0891b2' },
        { id:'棋牌', label:'棋牌', ac:'#059669' },
        { id:'反应', label:'反应', ac:'#d97706' },
        { id:'数学', label:'数学', ac:'#7c3aed' },
        { id:'创意', label:'创意', ac:'#db2777' },
        { id:'大型', label:'云端', ac:'#7c3aed' },
      ],
      games: [
        {id:'snake',       name:'#1 贪吃蛇',    let:'蛇',c1:'#059669',c2:'#064e3b', cat:'动作',hot:true, isnew:false,tag:'经典怀旧'},
        {id:'tetris',      name:'#2 俄罗斯方块',let:'块',c1:'#2563eb',c2:'#1e3a8a', cat:'动作',hot:true, isnew:false,tag:'益智经典'},
        {id:'flappybird',  name:'#3 飞翔小鸟',  let:'鸟',c1:'#16a34a',c2:'#14532d', cat:'动作',hot:true, isnew:false,tag:'虐心挑战'},
        {id:'breakout',    name:'#4 打砖块',    let:'砖',c1:'#dc2626',c2:'#7f1d1d', cat:'动作',hot:false,isnew:false,tag:'街机风格'},
        {id:'spaceshooter',name:'#5 太空战机',  let:'机',c1:'#4f46e5',c2:'#1e1b4b', cat:'动作',hot:false,isnew:true, tag:'射击新游'},
        {id:'pong',        name:'#6 弹球对决',  let:'弹',c1:'#475569',c2:'#0f172a', cat:'动作',hot:false,isnew:false,tag:'双人对战'},
        {id:'catchfruit',  name:'#7 接水果',    let:'果',c1:'#ea580c',c2:'#7c2d12', cat:'动作',hot:false,isnew:true,tag:'休闲新游'},
        {id:'dodge',       name:'#8 躲子弹',    let:'躲',c1:'#e11d48',c2:'#4c0519', cat:'动作',hot:false,isnew:false,tag:'极限闪避'},
        {id:'balloon',     name:'#9 打气球',    let:'球',c1:'#0ea5e9',c2:'#075985', cat:'动作',hot:false,isnew:true,tag:'轻松解压'},
        {id:'platformer',  name:'#10 跳跳乐',   let:'跳',c1:'#9333ea',c2:'#3b0764', cat:'动作',hot:false,isnew:false,tag:'平台跳跃'},
        {id:'puzzle2048',  name:'#11 2048',     let:'合',c1:'#f59e0b',c2:'#92400e', cat:'益智',hot:true, isnew:false,tag:'数字合并'},
        {id:'minesweeper', name:'#12 扫雷',     let:'雷',c1:'#16a34a',c2:'#052e16', cat:'益智',hot:true, isnew:false,tag:'逻辑推理'},
        {id:'sudoku',      name:'#13 数独',     let:'数',c1:'#0891b2',c2:'#0c4a6e', cat:'益智',hot:true, isnew:false,tag:'烧脑填数'},
        {id:'sliding15',   name:'#14 华容道',   let:'道',c1:'#be185d',c2:'#4c0519', cat:'益智',hot:false,isnew:false,tag:'滑块解谜'},
        {id:'sokoban',     name:'#15 推箱子',   let:'推',c1:'#65a30d',c2:'#1a2e05', cat:'益智',hot:false,isnew:false,tag:'策略规划'},
        {id:'lightsout',   name:'#16 关灯',     let:'灯',c1:'#44403c',c2:'#1c1917', cat:'益智',hot:false,isnew:false,tag:'思维挑战'},
        {id:'maze',        name:'#17 迷宫',     let:'迷',c1:'#334155',c2:'#0f172a', cat:'益智',hot:false,isnew:true,tag:'探索新游'},
        {id:'nonogram',    name:'#18 数字画',   let:'画',c1:'#1d4ed8',c2:'#1e3a8a', cat:'益智',hot:false,isnew:false,tag:'像素绘图'},
        {id:'gobang',      name:'#19 五子棋',   let:'五',c1:'#3f3f46',c2:'#18181b', cat:'棋牌',hot:true, isnew:false,tag:'策略对战'},
        {id:'blackjack',   name:'#20 21点',     let:'21',c1:'#b91c1c',c2:'#450a0a', cat:'棋牌',hot:true, isnew:false,tag:'卡牌博弈'},
        {id:'match3',      name:'#21 消消乐',   let:'消',c1:'#c026d3',c2:'#701a75', cat:'棋牌',hot:true, isnew:false,tag:'消除解压'},
        {id:'slots',       name:'#22 老虎机',   let:'机',c1:'#ea580c',c2:'#7c2d12', cat:'棋牌',hot:true, isnew:false,tag:'运气挑战'},
        {id:'tictactoe',   name:'#23 井字棋',   let:'井',c1:'#64748b',c2:'#1e293b', cat:'棋牌',hot:false,isnew:false,tag:'极简对战'},
        {id:'connectfour', name:'#24 四子棋',   let:'四',c1:'#ca8a04',c2:'#713f12', cat:'棋牌',hot:false,isnew:false,tag:'连线策略'},
        {id:'reversi',     name:'#25 黑白棋',   let:'黑',c1:'#0d9488',c2:'#134e4a', cat:'棋牌',hot:false,isnew:false,tag:'经典翻棋'},
        {id:'highlow',     name:'#26 猜大小',   let:'猜',c1:'#7c3aed',c2:'#2e1065', cat:'棋牌',hot:false,isnew:false,tag:'运气比拼'},
        {id:'solitaire',   name:'#27 纸牌龙',   let:'牌',c1:'#15803d',c2:'#052e16', cat:'棋牌',hot:false,isnew:false,tag:'单人纸牌'},
        {id:'stonepaper',  name:'#28 石头剪刀', let:'拳',c1:'#b45309',c2:'#451a03', cat:'棋牌',hot:false,isnew:false,tag:'经典猜拳'},
        {id:'dice',        name:'#29 骰子',     let:'骰',c1:'#059669',c2:'#052e16', cat:'棋牌',hot:false,isnew:false,tag:'随机乐趣'},
        {id:'numberlink',  name:'#30 数链',     let:'链',c1:'#0891b2',c2:'#164e63', cat:'益智',hot:false,isnew:false,tag:'连线解谜'},
        {id:'whackamole',  name:'#31 打地鼠',   let:'鼠',c1:'#e11d48',c2:'#4c0519', cat:'反应',hot:true, isnew:false,tag:'手速挑战'},
        {id:'whackmole',   name:'#32 打地鼠(地狱)',let:'难',c1:'#7c3aed',c2:'#2e1065', cat:'反应',hot:false,isnew:true, tag:'地狱难度'},
        {id:'memory',      name:'#33 翻牌记忆', let:'记',c1:'#6d28d9',c2:'#2e1065', cat:'反应',hot:false,isnew:false,tag:'记忆考验'},
        {id:'simonsays',   name:'#34 西蒙说',   let:'西',c1:'#1d4ed8',c2:'#1e3a8a', cat:'反应',hot:false,isnew:false,tag:'序列记忆'},
        {id:'reactiontest',name:'#35 反应测试', let:'反',c1:'#dc2626',c2:'#7f1d1d', cat:'反应',hot:false,isnew:false,tag:'极速反应'},
        {id:'numbertap',   name:'#36 点数字',   let:'点',c1:'#059669',c2:'#064e3b', cat:'反应',hot:false,isnew:true,tag:'顺序点击'},
        {id:'matchpairs',  name:'#37 配对连线', let:'配',c1:'#d97706',c2:'#78350f', cat:'反应',hot:false,isnew:false,tag:'配对考验'},
        {id:'flipcard',    name:'#38 翻牌对',   let:'翻',c1:'#0369a1',c2:'#0c4a6e', cat:'反应',hot:false,isnew:false,tag:'配对记忆'},
        {id:'quickmath',   name:'#39 速算',     let:'算',c1:'#dc2626',c2:'#7f1d1d', cat:'数学',hot:true, isnew:false,tag:'脑力运算'},
        {id:'guessnumber', name:'#40 猜数字',   let:'猜',c1:'#2563eb',c2:'#1e3a8a', cat:'数学',hot:false,isnew:false,tag:'逻辑推理'},
        {id:'twentyfour',  name:'#41 24点',     let:'24',c1:'#16a34a',c2:'#14532d', cat:'数学',hot:false,isnew:false,tag:'运算挑战'},
        {id:'mathfill',    name:'#42 运算填空', let:'填',c1:'#b91c1c',c2:'#7f1d1d', cat:'数学',hot:false,isnew:true,tag:'填空解谜'},
        {id:'colormix',    name:'#43 调色盘',   let:'色',c1:'#7c3aed',c2:'#3b0764', cat:'数学',hot:false,isnew:false,tag:'色彩混合'},
        {id:'trivia',      name:'#44 知识问答', let:'答',c1:'#7c3aed',c2:'#2e1065', cat:'创意',hot:true, isnew:false,tag:'知识考验'},
        {id:'hangman',     name:'#45 猜单词',   let:'词',c1:'#15803d',c2:'#052e16', cat:'创意',hot:false,isnew:false,tag:'单词挑战'},
        {id:'typing',      name:'#46 打字练习', let:'打',c1:'#1d4ed8',c2:'#1e3a8a', cat:'创意',hot:false,isnew:false,tag:'速度训练'},
        {id:'pixelart',    name:'#47 像素画',   let:'画',c1:'#a21caf',c2:'#4a044e', cat:'创意',hot:false,isnew:false,tag:'创作绘画'},
        {id:'wordchain',   name:'#48 成语接龙', let:'龙',c1:'#ea580c',c2:'#7c2d12', cat:'创意',hot:false,isnew:true,tag:'语文挑战'},
        {id:'pathfinder',  name:'#49 寻路',     let:'路',c1:'#4d7c0f',c2:'#1a2e05', cat:'创意',hot:false,isnew:false,tag:'路径规划'},
        {id:'counter',     name:'#50 计数挑战', let:'计',c1:'#92400e',c2:'#451a03', cat:'创意',hot:false,isnew:false,tag:'专注考验'},
        {id:'fortune',     name:'#51 占卜抽签', let:'签',c1:'#9d174d',c2:'#500724', cat:'创意',hot:false,isnew:false,tag:'趣味占卜'},
        {id:'gravity',     name:'#52 重力珠',   let:'珠',c1:'#075985',c2:'#0c4a6e', cat:'创意',hot:false,isnew:true,tag:'物理新游'},
        {id:'colorswitch', name:'#53 变色跳跳', let:'变',c1:'#0f766e',c2:'#042f2e', cat:'创意',hot:false,isnew:false,tag:'色彩跳跃'},
        {id:'flippuzzle',  name:'#54 翻转拼图', let:'转',c1:'#6d28d9',c2:'#2e1065', cat:'创意',hot:false,isnew:false,tag:'旋转解谜'},
        {id:'piano',       name:'#55 钢琴',     let:'琴',c1:'#1f2937',c2:'#111827', cat:'创意',hot:false,isnew:true,tag:'音乐创作'},
        {id:'wordsearch',  name:'#56 找单词',   let:'找',c1:'#0a2558',c2:'#060e20', cat:'创意',hot:false,isnew:true,tag:'单词搜索'},
        {id:'gamer',       name:'#57 RPG冒险',  let:'R',c1:'#7c3aed',c2:'#2e1065', cat:'大型',hot:true, isnew:true,tag:'角色扮演'},
        {id:'wuziq',       name:'#58 五子棋对战',let:'五',c1:'#0d9488',c2:'#134e4a', cat:'大型',hot:true, isnew:true,tag:'在线对战'}
      ]
    };
  },

  computed: {
    hotCount: function() { return this.games.filter(function(g){ return g.hot; }).length; },
    newCount: function() { return this.games.filter(function(g){ return g.isnew; }).length; },
    hotGames: function() { return this.games.filter(function(g){ return g.hot; }).slice(0, 10); },
    filtered: function() {
      var cat = this.activecat;
      var q = this.searchQuery.toLowerCase();
      var list = cat === 'all' ? this.games : this.games.filter(function(g){ return g.cat === cat; });
      if (q) {
        list = list.filter(function(g){ return g.name.toLowerCase().indexOf(q) !== -1 || g.tag.toLowerCase().indexOf(q) !== -1; });
      }
      return list;
    },
    topRow: function() {
      return this.filtered.filter(function(_,i){ return i%2===0; });
    },
    bottomRow: function() {
      return this.filtered.filter(function(_,i){ return i%2===1; });
    }
  },

  mounted: function() {
    try {
      var M = require('bridge');
      if (M.__pageContext) M.__pageContext.setPageId('apps_games');
    } catch(e) {console.error(e)}
  },

  beforeDestroy: function() {
    this.closeSearchKeyboard();
  },

  methods: {
    goBack: function() {
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        } else {
          $falcon.navTo('desktop');
        }
      } catch(e) {
        $falcon.navTo('desktop');
      }
    },

    openGame: function(g) {
      var CAT_ROUTE = {
        '动作': 'apps_games_action',
        '益智': 'apps_games_puzzle',
        '棋牌': 'apps_games_board',
        '反应': 'apps_games_react',
        '数学': 'apps_games_math',
        '创意': 'apps_games_creative',
        '大型': 'apps_games_full'
      };
      var route = CAT_ROUTE[g.cat];
      if (!route) return;
      if (typeof $falcon !== 'undefined') {
        $falcon.navTo(route, { game: g.id, name: g.name, c1: g.c1 || '#1e293b' });
      }
    },

    toggleSearch: function() {
      this.showSearch = !this.showSearch;
      if (!this.showSearch) {
        this.closeSearchKeyboard();
        this.searchQuery = '';
      } else {
        this.openSearchKeyboard();
      }
    },

    openSearchKeyboard: function() {
      var self = this;
      if (typeof $falcon === 'undefined') return;
      self.closeSearchKeyboard();
      $falcon.navTo('tools_keyboard', { data: self.searchQuery || '' });
      self._kbHandler = function(e) {
        $falcon.off('tools_keyboard', self._kbHandler);
        self._kbHandler = null;
        var val = '';
        if (typeof e === 'string') val = e;
        else if (e && typeof e === 'object') {
          if (typeof e.data === 'string') val = e.data;
          else if (e.data && typeof e.data === 'object' && typeof e.data.data === 'string') val = e.data.data;
          else if (typeof e.value === 'string') val = e.value;
          else if (typeof e.text === 'string') val = e.text;
        }
        self.searchQuery = val;
      };
      $falcon.on('tools_keyboard', self._kbHandler);
    },

    closeSearchKeyboard: function() {
      if (this._kbHandler) {
        if (typeof $falcon !== 'undefined') {
          try { $falcon.off('tools_keyboard', this._kbHandler); } catch(e) {console.error(e)}
        }
        this._kbHandler = null;
      }
    },

    clearSearch: function() {
      this.searchQuery = '';
    },

    getGameNum: function(g) {
      return this.games.indexOf(g) + 1;
    }
  }
};
</script>

<style scoped>
.root { width:100vw; height:100vh; background-color:#06080d; background-image:linear-gradient(to bottom right, #0c1220, #000000); overflow:hidden; position:relative; flex-direction:column; }
.hdr { width:100%; height:54px; background-color:transparent; flex-direction:row; align-items:center; padding-left: 16px; padding-right: 16px; border-bottom-width:1px; border-bottom-style:solid; border-bottom-color:rgba(255,255,255,0.05); flex-shrink:0; }
.hdr-back { height:32px; padding-left: 16px; padding-right: 16px; background-color:#1e293b; border-radius: 12px; justify-content:center; align-items:center; margin-right: 16px; }
.hdr-back:active { background-color:#334155; }
.hdr-back-t { color:#cbd5e1; font-size:15px; font-weight:bold; }
.hdr-mid { flex:1; flex-direction:column; justify-content:center; }
.hdr-title { color:#f8fafc; font-size:16px; font-weight:bold; }
.hdr-sub { color:#94a3b8; font-size:12px; margin-top: 4px; }
.hdr-pills { flex-direction:row; }
.pill { height:26px; padding-left: 12px; padding-right: 12px; border-radius: 12px; flex-direction:row; align-items:center; margin-left: 8px; }
.pill-hot { background-color:#dc2626; }
.pill-new { background-color:#059669; }
.pill-search { background-color:#334155; width:36px; height:26px; padding: 0; justify-content:center; align-items:center; }
.pill-search:active { background-color: #94a3b8; }
.pill-search-t { color:#fff; font-size:14px; font-weight:bold; }
.pill-n { color:#ffffff; font-size:14px; font-weight:bold; }
.pill-l { color:rgba(255,255,255,0.85); font-size:11px; margin-left: 4px; }
.search-bar { width:100%; height:44px; background-color:rgba(0,0,0,0.2); flex-direction:row; align-items:center; padding-left: 16px; padding-right: 16px; flex-shrink:0; }
.search-input { flex:1; height:32px; background-color:#1e293b; border-radius: 12px; padding-left: 12px; padding-right: 12px; justify-content:center; }
.search-input-t { color:#f8fafc; font-size:14px; }
.search-placeholder { color:#64748b; font-size:14px; }
.search-clear { width:24px; height:24px; background-color: #94a3b8; border-radius:12px; justify-content:center; align-items:center; margin-left: 8px; }
.search-clear:active { background-color:#64748b; }
.search-clear-t { color:#fff; font-size:12px; }
.catbar { width:100%; height:44px; background-color:transparent; flex-shrink:0; }
.catrow { flex-direction:row; align-items:center; height:44px; padding-left: 12px; }
.catbtn { height:28px; padding-left: 16px; padding-right: 16px; border-radius: 12px; margin-right: 12px; justify-content:center; align-items:center; flex-shrink:0; }
.catbtn:active { opacity:0.8; }
.catbtn-t { font-size:14px; font-weight:bold; }
.banner-bar { width:100%; height:80px; background-color:transparent; flex-shrink:0; margin-top: 4px; margin-bottom: 4px; }
.banner-row { flex-direction:row; align-items:center; height:80px; padding-left: 12px; }
.banner-tag { width:36px; height:64px; background-color:#f97316; border-radius:8px; justify-content:center; align-items:center; margin-right: 12px; flex-shrink:0; }
.banner-tag-t { color:#fff; font-size:13px; font-weight:bold; }
.bcard { width:180px; height:64px; background-color:#1e293b; border-radius:12px; margin-right: 12px; flex-direction:row; overflow:hidden; flex-shrink:0; border-width:1px; border-color:rgba(255,255,255,0.05); }
.bcard:active { background-color:#334155; }
.bcard-cover { width:64px; height:64px; justify-content:center; align-items:center; position:relative; flex-shrink:0; }
.bcard-letter { color:rgba(255,255,255,0.9); font-size:28px; font-weight:bold; }
.bcard-badge-hot { position:absolute; top:4px; right:4px; width:16px; height:16px; border-radius:8px; background-color:#ef4444; justify-content:center; align-items:center; }
.bcard-badge-num { position:absolute; top:4px; left:4px; width:16px; height:16px; border-radius:8px; background-color:#7c3aed; justify-content:center; align-items:center; }
.bcard-badge-t { color:#fff; font-size: 11px; font-weight:bold; }
.bcard-info { flex:1; padding-left: 12px; justify-content:center; }
.bcard-name { color:#f8fafc; font-size:15px; font-weight:bold; }
.bcard-plays { color:#94a3b8; font-size:12px; margin-top: 4px; }
.gscroll { flex:1; width:100%; background-color:transparent; }
.gwrap { flex-direction:column; padding-top: 12px; padding-left: 12px; padding-bottom: 12px; }
.grow { flex-direction:row; margin-bottom: 12px; }
.gcard { width:120px; height:116px; background-color:#1e293b; border-radius: 12px; margin-right: 12px; flex-direction:column; overflow:hidden; flex-shrink:0; border-width:1px; border-style:solid; border-color:rgba(255,255,255,0.05); }
.gcard:active { background-color:#334155; }
.gcard-cover { width:120px; height:76px; justify-content:center; align-items:center; position:relative; }
.gcard-letter { color:rgba(255,255,255,0.88); font-size:32px; font-weight:bold; }
.badge-hot { position:absolute; top:6px; right:6px; width:18px; height:18px; border-radius: 8px; background-color:#ef4444; justify-content:center; align-items:center; }
.badge-new { position:absolute; top:6px; right:6px; width:18px; height:18px; border-radius: 8px; background-color:#f97316; justify-content:center; align-items:center; }
.badge-num { position:absolute; top:6px; left:6px; width:18px; height:18px; border-radius: 8px; background-color:#7c3aed; justify-content:center; align-items:center; }
.badge-t { color:#fff; font-size: 11px; font-weight:bold; }
.gcard-bot { flex:1; padding-left: 12px; padding-right: 8px; padding-top: 8px; flex-direction:column; justify-content:center; }
.gcard-name { color:#f8fafc; font-size:14px; font-weight:bold; lines:1; text-overflow:ellipsis; }
.gcard-cat { color:#94a3b8; font-size:11px; margin-top: 4px; }
.empty-state { width:100%; flex:1; justify-content:center; align-items:center; padding-top: 40px; }
.empty-state-t { color:#64748b; font-size:16px; }

/* auto-added press states */
.pill:active { opacity: 0.65; }
.search-bar:active { opacity: 0.65; }
</style>
