<template>
  <div class="root" ref="root">
    <div class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '550px', height: '300px' }">
      <div class="body">
        <div class="board">
          <div v-for="(row, r) in board" :key="'r'+r" class="board-row">
            <div v-for="(val, c) in row" :key="'c'+c" class="cell" :style="cellStyle(val)">
              <text v-if="val" class="cell-t" :style="cellTextStyle(val)">{{ val }}</text>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="dpad">
            <div class="dpad-btn" @click="swipe(0,-1)"><text class="dpad-t">↑</text></div>
            <div class="dpad-row">
              <div class="dpad-btn" @click="swipe(-1,0)"><text class="dpad-t">←</text></div>
              <div class="dpad-btn" @click="swipe(1,0)"><text class="dpad-t">→</text></div>
            </div>
            <div class="dpad-btn" @click="swipe(0,1)"><text class="dpad-t">↓</text></div>
          </div>
          <div class="reset-btn" @click="init">
            <text class="reset-t">↺ 重来</text>
          </div>
          <text v-if="won" class="msg-won">★ 2048!</text>
          <text v-if="lost" class="msg-lost">游戏结束</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
var COLORS = {
  0:'#cdc1b4', 2:'#eee4da', 4:'#ede0c8', 8:'#f2b179',
  16:'#f59563', 32:'#f67c5f', 64:'#f65e3b', 128:'#edcf72',
  256:'#edcc61', 512:'#edc850', 1024:'#edc53f', 2048:'#edc22e'
};

function makeBoard() {
  var b = [];
  for(var r = 0; r < 4; r++) {
    var row = [];
    for(var c = 0; c < 4; c++) row.push(0);
    b.push(row);
  }
  return b;
}

export default {
  name: 'Puzzle2048Div',
  data: function() {
    return { board: makeBoard(), score: 0, won: false, lost: false, scale: 1 };
  },
  mounted: function() {
    this.updateScale();
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
    this.init();
  },
  methods: {
    updateScale() {
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = Math.min(2.0, rect.width / 550);
      });
    },
    cellStyle: function(val) {
      return { backgroundColor: COLORS[val] || '#3c3a32' };
    },
    cellTextStyle: function(val) {
      var size = val >= 1024 ? '24px' : val >= 100 ? '30px' : '36px';
      var color = val > 4 ? '#f9f6f2' : '#776e65';
      return { fontSize: size, color: color };
    },
    init: function() {
      this.board = makeBoard();
      this.score = 0; this.won = false; this.lost = false;
      this.addTile(); this.addTile();
    },
    addTile: function() {
      var empty = [];
      for(var r = 0; r < 4; r++) for(var c = 0; c < 4; c++) if (!this.board[r][c]) empty.push([r, c]);
      if (!empty.length) return;
      var pick = empty[Math.floor(Math.random() * empty.length)];
      this.board[pick[0]][pick[1]] = Math.random() < 0.9 ? 2 : 4;
      var newBoard = [];
      for(var r = 0; r < 4; r++) {
        var row = [];
        for(var c = 0; c < 4; c++) row.push(this.board[r][c]);
        newBoard.push(row);
      }
      this.board = newBoard;
    },
    slide: function(row) {
      var a = [];
      for(var i = 0; i < row.length; i++) { if (row[i]) a.push(row[i]); }
      var i = 0;
      while (i < a.length - 1) {
        if (a[i] === a[i + 1]) {
          a[i] *= 2;
          this.score += a[i];
          if (a[i] === 2048) this.won = true;
          a.splice(i + 1, 1);
        } else {
          i++;
        }
      }
      while (a.length < 4) a.push(0);
      return a;
    },
    swipe: function(dc, dr) {
      if (this.won || this.lost) return;
      var moved = false;
      var b = [];
      for(var r = 0; r < 4; r++) { var row = []; for(var c = 0; c < 4; c++) row.push(this.board[r][c]); b.push(row); }
      
      if (dc === 0) {
        for(var c = 0; c < 4; c++) {
          var line = [b[0][c], b[1][c], b[2][c], b[3][c]];
          if (dr > 0) line.reverse();
          line = this.slide(line);
          if (dr > 0) line.reverse();
          for(var r = 0; r < 4; r++) {
            if (b[r][c] !== line[r]) { moved = true; b[r][c] = line[r]; }
          }
        }
      } else {
        for(var r = 0; r < 4; r++) {
          var line = [b[r][0], b[r][1], b[r][2], b[r][3]];
          if (dc > 0) line.reverse();
          line = this.slide(line);
          if (dc > 0) line.reverse();
          for(var c = 0; c < 4; c++) {
            if (b[r][c] !== line[c]) { moved = true, b[r][c] = line[c]; }
          }
        }
      }
      this.board = b;
      if (moved) this.addTile();
      if (!this.won && !this.hasMove()) this.lost = true;
      this.$emit('score', this.score);
    },
    onShow: function() { 
      this.updateScale();
      this.init(); 
    },
    hasMove: function() {
      for(var r = 0; r < 4; r++) for(var c = 0; c < 4; c++) {
        if (!this.board[r][c]) return true;
        if (r < 3 && this.board[r][c] === this.board[r+1][c]) return true;
        if (c < 3 && this.board[r][c] === this.board[r][c+1]) return true;
      }
      return false;
    }
  },
  beforeDestroy: function() {
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  }
};
</script>

<style scoped>
.root{width:100%;height:100%;background-color:transparent;flex-direction:column;position:relative;overflow:hidden;align-items:center;}
.game-scale-wrapper{flex-shrink:0;}
.body{width:550px;flex-direction:row;align-items:center;}
.board{width:282px;height:282px;background-color:#bbada0;border-radius:12px;margin-left: 12px;margin-right: 12px;flex-direction:column;padding: 8px;}
.board-row{flex:1;flex-direction:row;}
.cell{flex:1;border-radius:6px;margin: 4px;justify-content:center;align-items:center;}
.cell-t{font-weight:bold;text-align:center;}
.panel{flex-direction:column;align-items:center;justify-content:center;width:240px;}
.dpad{width:180px;flex-direction:column;align-items:center;}
.dpad-btn{background-color:#8f7a66;border-radius:12px;width:66px;height:54px;justify-content:center;align-items:center;margin-bottom: 8px;}
.dpad-btn:active{opacity:0.8;}
.dpad-t{color:#fff;font-size:27px;}
.dpad-row{flex-direction:row;align-items:center;}
.reset-btn{background-color:#8f7a66;border-radius:12px;width:150px;height:42px;justify-content:center;align-items:center;margin-top: 16px;}
.reset-btn:active{opacity:0.8;}
.reset-t{color:#fff;font-size:18px;}
.msg-won{color:#f0c040;font-size: 20px;font-weight:bold;margin-top: 12px;text-align:center;}
.msg-lost{color:#f85149;font-size: 20px;font-weight:bold;margin-top: 12px;text-align:center;}
</style>
