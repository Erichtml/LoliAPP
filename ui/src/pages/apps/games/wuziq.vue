<template>
  <view class="game" ref="root">
    <view class="game-scale-wrapper" :style="{ transform: 'scale(' + scale + ')', transformOrigin: 'top center', width: '360px', height: '430px' }">
    <!-- ============ 大厅 ============ -->
    <view v-if="stage === 'lobby'" class="lobby-layout">
      <!-- 左：我的信息 + 操作 -->
      <view class="col-left">
        <view class="card my-card">
          <text class="my-nick">{{ myNick || '连接中...' }}</text>
          <text class="my-id">ID: {{ shortId }}</text>
          <!-- 积分行 -->
          <view class="rating-row">
            <text class="rating-lbl">积分</text>
            <text class="rating-val">{{ myRating }}</text>
          </view>
          <view class="stat-row">
            <view class="stat-cell">
              <text class="stat-num stat-win">{{ myWins }}</text>
              <text class="stat-lbl">胜</text>
            </view>
            <view class="stat-cell">
              <text class="stat-num stat-lose">{{ myLosses }}</text>
              <text class="stat-lbl">负</text>
            </view>
            <view class="stat-cell">
              <text class="stat-num stat-draw">{{ myDraws }}</text>
              <text class="stat-lbl">平</text>
            </view>
          </view>
          <text class="conn-status" :style="{ color: wsConnected ? '#32d74b' : '#ff453a' }">
            {{ wsConnected ? '● 已连接' : '● 离线' }}
          </text>
        </view>

        <view class="btn-col">
          <view class="action-btn action-btn-primary" @click="onCreateRoom">
            <text class="action-btn-t">＋ 创建房间</text>
          </view>
        </view>
      </view>

      <!-- 中：房间列表 -->
      <view class="col-mid">
        <view class="col-head">
          <text class="col-title">房间列表</text>
          <text class="col-count">{{ roomList.length }} 个等待中</text>
        </view>
        <scroller class="list-scroller">
          <view v-if="roomList.length === 0" class="empty-area">
            <text class="empty-icon"></text>
            <text class="empty-t">暂无房间，点击「创建房间」</text>
          </view>
          <view
            v-for="(r, i) in roomList"
            :key="'r' + i"
            class="room-item"
            @click="onJoinRoom(r)"
          >
            <view class="room-avatar">
              <text class="room-avatar-t">{{ (r.host_nick || '?').substr(0, 1) }}</text>
            </view>
            <view class="room-info">
              <text class="room-name">{{ r.name }}</text>
              <text class="room-sub">房主：{{ r.host_nick }}</text>
            </view>
            <view class="room-join-btn">
              <text class="room-join-t">加入 →</text>
            </view>
          </view>
        </scroller>
      </view>

      <!-- 右：排行榜 -->
      <view class="col-right">
        <view class="col-head">
          <text class="col-title">积分排行榜</text>
          <text class="col-count">Top {{ ranking.length }}</text>
        </view>
        <scroller class="list-scroller">
          <view v-if="ranking.length === 0" class="empty-small">
            <text class="empty-t">暂无数据</text>
          </view>
          <view v-for="(u, i) in ranking" :key="'rk' + i" class="rank-item">
            <text class="rank-pos" :style="{ color: rankColor(i) }">{{ i + 1 }}</text>
            <view class="rank-mid">
              <text class="rank-name">{{ u.nickname }}</text>
              <text class="rank-stat">{{ u.wins }}胜 {{ u.losses }}负 · {{ u.win_rate }}%</text>
            </view>
            <text class="rank-rating">{{ u.rating }}</text>
          </view>
        </scroller>
      </view>
    </view>

    <!-- ============ 等待对手 ============ -->
    <view v-else-if="stage === 'waiting'" class="wait-layout">
      <view class="wait-card">
        <text class="wait-icon"></text>
        <text class="wait-title">等待对手加入</text>
        <text class="wait-sub">房间：{{ currentRoom && currentRoom.name }}</text>
        <text class="wait-tip">已邀请其他在线玩家，请稍候...</text>
        <view class="action-btn action-btn-danger wait-btn" @click="onLeaveRoom">
          <text class="action-btn-t">取消等待</text>
        </view>
      </view>
    </view>

    <!-- ============ 对局中 / 结束 ============ -->
    <view v-else class="play-layout">
      <!-- 左：棋盘 -->
      <view class="board-wrap-rel">
        <scroller class="board-wrap" scroll-x="true" scroll-y="true">
          <view class="board-inner">
            <view class="board" :style="boardStyle">
              <view v-for="(row, ri) in board" :key="'r' + ri" class="board-row">
                <view
                  v-for="(cell, ci) in row"
                  :key="'c' + ri + '_' + ci"
                  class="board-cell"
                  @click="onBoardClick(ri, ci)"
                >
                  <view class="grid-h grid-h-r" v-if="ci < boardSize - 1"></view>
                  <view class="grid-h grid-h-l" v-if="ci > 0"></view>
                  <view class="grid-v grid-v-b" v-if="ri < boardSize - 1"></view>
                  <view class="grid-v grid-v-t" v-if="ri > 0"></view>
                  <view v-if="cell === 1" class="piece piece-black"></view>
                  <view v-if="cell === 2" class="piece piece-white"></view>
                  <view
                    v-if="lastMove && lastMove.row === ri && lastMove.col === ci"
                    class="piece-mark"
                  ></view>
                  <view
                    v-if="selectedPos && selectedPos.row === ri && selectedPos.col === ci"
                    class="piece-select"
                  ></view>
                </view>
              </view>
            </view>
          </view>
        </scroller>
        <view v-if="selectedPos && stage === 'playing'" class="confirm-btn" @click="confirmPlace">
          <text class="confirm-btn-t">确定</text>
        </view>
      </view>

      <!-- 右：竖向信息 + 按钮 -->
      <scroller class="side-wrap">
        <!-- VS 竖排 -->
        <view class="vs-col">
          <view class="vs-side">
            <view class="vs-circle" :class="myColor === 'black' ? 'vs-black' : 'vs-white'"></view>
            <view class="vs-text-col">
              <text class="vs-name">{{ myNick }}</text>
              <text class="vs-tag">我 · {{ myRating }}分</text>
            </view>
          </view>
          <text class="vs-vs">VS</text>
          <view class="vs-side">
            <view
              class="vs-circle"
              :class="myColor === 'black' ? 'vs-white' : 'vs-black'"
            ></view>
            <view class="vs-text-col">
              <text class="vs-name">{{ opponentNick || '对手' }}</text>
              <text class="vs-tag">对手</text>
            </view>
          </view>
        </view>

        <!-- 状态 -->
        <view v-if="stage === 'playing'" class="status-col">
          <text class="turn-big" :style="{ color: isMyTurn ? '#32d74b' : '#ff9f0a' }">
            {{ isMyTurn ? '你的回合' : '对方回合' }}
          </text>
          <view class="timer-box" :style="{ borderColor: timerColor }">
            <text class="timer-big" :style="{ color: timerColor }">{{ timerLeft }}s</text>
          </view>
        </view>

        <view v-if="stage === 'over'" class="result-col">
          <text class="result-big" :style="{ color: resultColor }">{{ gameOverText }}</text>
          <text
            class="result-delta"
            :style="{ color: lastRatingDelta > 0 ? '#32d74b' : (lastRatingDelta < 0 ? '#ff453a' : '#8e8e93') }"
          >
            {{ lastRatingDelta > 0 ? '+' : '' }}{{ lastRatingDelta }} 分（当前 {{ myRating }}）
          </text>
          <text class="result-stats">{{ myWins }}胜 / {{ myLosses }}负 / {{ myDraws }}平</text>
        </view>

        <!-- 按钮 -->
        <view class="ctrl-col">
          <view v-if="stage === 'playing'" class="action-btn ctrl-col-action-btn action-btn-danger" @click="onSurrender">
            <text class="action-btn-t">认输</text>
          </view>
          <view v-if="stage === 'playing'" class="action-btn ctrl-col-action-btn action-btn-back" @click="onLeaveRoom">
            <text class="action-btn-t">离开</text>
          </view>
          <view v-if="stage === 'over'" class="action-btn ctrl-col-action-btn action-btn-primary" @click="backToLobby">
            <text class="action-btn-t">返回大厅</text>
          </view>
        </view>

        <text class="conn-line-t" :style="{ color: wsConnected ? '#32d74b' : '#ff453a' }">
          {{ wsConnected ? '● 联机正常' : '● 连接断开' }}
        </text>
      </scroller>
    </view>
    <view class="ctrl-row"><text class="ctrl-t">五子棋：经典五子连珠对弈</text></view>
  </view>
</view>
</template>

<script>
if(typeof weex==='undefined'){var weex={requireModule:function(){return null}}};
import {  WUZIQ_WS_URL  } from '../../res/base.js';
import {  acquireFetchUpdater, releaseFetchUpdater  } from '../../base-page.js';

const DEFAULT_WS_URL = WUZIQ_WS_URL;

export default {
  data() {
    return {
      // ===== 配置 =====
      wsUrl: DEFAULT_WS_URL,
      token: '',
      nickname: '',

      // ===== UI 状态 =====
      stage: 'lobby', // lobby / waiting / playing / over
      boardSize: 15,
      cellSize: 34,
      board: [],
      lastMove: null,
      selectedPos: null,

      // ===== WS 内部 =====
      wsConnected: false,
      _ws: null,
      _wsMode: '',
      _wsPoller: null,
      _heartbeatTimer: null,
      _lobbyRefreshTimer: null,
      _Fetch: null,
      _fetchUpdateToken: null,
      _echoSeq: 1,
      _pending: {},
      _initialized: false,
      _wsClosedHandled: false,
      _reconnectTimer: null,
      _autoReconnect: true,

      // ===== 用户/房间 =====
      myUserId: '',
      myNick: '',
      myWins: 0,
      myLosses: 0,
      myDraws: 0,
      // 积分相关
      myRating: 1000,
       lastRatingDelta: 0,
       scale: 1,
       roomId: '',
      currentRoom: null,
      roomList: [],
      ranking: [],

      // ===== 对局 =====
      myColor: '',
      opponentNick: '',
      turn: '',
      deadline: 0,
      timerLeft: 0,
      _timerInterval: null,
      gameOverWinner: '',
      gameOverReason: ''
    };
  },

  computed: {
    boardStyle() {
      const s = this.cellSize * this.boardSize;
      return { width: s + 'px', height: s + 'px' };
    },
    isMyTurn() {
      return this.stage === 'playing' && this.myColor && this.turn === this.myColor;
    },
    timerColor() {
      if (this.timerLeft <= 5) return '#ff453a';
      if (this.timerLeft <= 10) return '#ff9f0a';
      return '#32d74b';
    },
    shortId() {
      const id = this.myUserId || this.token || '';
      if (!id) return '-';
      if (id.length <= 10) return id;
      return id.substr(0, 6) + '...' + id.substr(-4);
    },
    gameOverText() {
      const reasonMap = {
        five: '五子连珠',
        surrender: '认输',
        timeout: '超时',
        leave: '对方离开',
        disconnect: '对方掉线',
        draw: '棋盘已满'
      };
      const r = reasonMap[this.gameOverReason] || this.gameOverReason || '对局结束';
      if (this.gameOverWinner === 'me') return '你赢了！(' + r + ')';
      if (this.gameOverWinner === 'opp') return '你输了 (' + r + ')';
      if (this.gameOverWinner === 'draw') return '平局 (' + r + ')';
      return r;
    },
    resultColor() {
      if (this.gameOverWinner === 'me') return '#32d74b';
      if (this.gameOverWinner === 'opp') return '#ff453a';
      return '#ffd60a';
    }
  },

  created() {
    const opt = this.$page ? this.$page.loadOptions : {};
    if (opt && typeof opt.wsUrl === 'string' && opt.wsUrl.trim()) {
      this.wsUrl = opt.wsUrl.trim();
    }
    if (opt && typeof opt.token === 'string' && opt.token.trim()) {
      this.token = opt.token.trim();
    }
    this.initBoard(this.boardSize);
  },

  mounted() {
    this.updateScale();
    const self = this;
    setTimeout(() => {
      if (!self.wsConnected) {
        if (!self.token) {
          self.initDeviceTokenAndConnect();
        } else {
          self.connectWS();
        }
      }
    }, 200);
    // #ifdef H5
    window.addEventListener('resize', this.updateScale);
    // #endif
  },

  beforeDestroy() {
    this._autoReconnect = false;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this.stopTimer();
    this._stopPolling();
    this._stopHeartbeat();
    this._stopLobbyRefresh();
    this._stopFetchUpdate();
    this._closeWS();
    // #ifdef H5
    window.removeEventListener('resize', this.updateScale);
    // #endif
  },

  methods: {
    updateScale(){
      this.$nextTick(() => {
        if (!this.$refs.root) return;
        var rect = this.$refs.root.getBoundingClientRect();
        this.scale = rect.width / 360;
      });
    },
    onShow(){this.updateScale();},
    toast(msg) {
      try {
        const modal = weex.requireModule('modal');
        if (modal && modal.toast) modal.toast({ message: String(msg), duration: 1.5 });
      } catch (e) {console.error(e)}
    },

    rankColor(i) {
      if (i === 0) return '#ffd60a';
      if (i === 1) return '#c0c0c0';
      if (i === 2) return '#cd7f32';
      return '#8e8e93';
    },

    initDeviceTokenAndConnect() {
      const self = this;
      let macVal = '';

      try {
        let M = null;
        try { M = require('bridge'); } catch (e) {console.error(e)}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        const actual = M && M.default ? M.default : M;
        const shell = actual && (actual.shell || actual.Shell);
        if (shell && typeof shell.getWlan0Address === 'function') {
          macVal = shell.getWlan0Address();
        }
      } catch (e) {console.error(e)}

      const applyToken = (mac) => {
        if (mac && typeof mac === 'string' && mac.trim()) {
          self.token = 'mac_' + mac.trim().replace(/:/g, '');
        } else {
          try {
            let id = self.$qqDbase && self.$qqDbase.read('gomoku_uid');
            if (!id) {
              id = 'u_' + Math.random().toString(36).slice(2, 10);
              if (self.$qqDbase) self.$qqDbase.write('gomoku_uid', id);
            }
            self.token = id;
          } catch (e) {
            self.token = 'guest_' + Date.now();
          }
        }
        self.connectWS();
      };

      if (macVal && typeof macVal.then === 'function') {
        try {
          macVal.then(v => applyToken(v)).catch(() => applyToken(''));
        } catch (e) {
          applyToken('');
        }
      } else {
        applyToken(macVal);
      }
    },

    initBoard(size) {
      const n = Number(size) || 15;
      this.boardSize = n;
      const b = [];
      for (let i = 0; i < n; i++) {
        const row = [];
        for (let j = 0; j < n; j++) row.push(0);
        b.push(row);
      }
      this.board = b;
      this.lastMove = null;
    },

    updateBoardCell(row, col, value) {
      if (!this.board || !this.board[row]) return;
      const newBoard = this.board.slice();
      const newRow = newBoard[row].slice();
      newRow[col] = value;
      newBoard[row] = newRow;
      this.board = newBoard;
    },

    _getFetch() {
      if (this._Fetch) return this._Fetch;
      try {
        let M = null;
        try { M = require('bridge'); } catch (e) {console.error(e)}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        const actual = M && M.default ? M.default : M;
        if (actual && actual.Fetch) { this._Fetch = actual.Fetch; return this._Fetch; }
      } catch (e) {console.error(e)}
      try {
        const fb = weex.requireModule('fetchBridge');
        if (fb && fb.Fetch) { this._Fetch = fb.Fetch; return this._Fetch; }
      } catch (e) {console.error(e)}
      return null;
    },

    _startFetchUpdate() {
      this._stopFetchUpdate();
      const F = this._getFetch();
      if (!F || typeof F.__update !== 'function') return;
      this._fetchUpdateToken = acquireFetchUpdater(F, 32);
    },

    _stopFetchUpdate() {
      if (this._fetchUpdateToken) {
        releaseFetchUpdater(this._fetchUpdateToken);
        this._fetchUpdateToken = null;
      }
    },

    _getWSCtor() {
      try {
        let M = null;
        try { M = require('bridge'); } catch (e) {console.error(e)}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        const actual = M && M.default ? M.default : M;
        if (actual && actual.Fetch && actual.Fetch.WebSocket) {
          return { mode: 'bridge', Ctor: actual.Fetch.WebSocket };
        }
      } catch (e) {console.error(e)}
      try {
        const fb = weex.requireModule('fetchBridge');
        if (fb && fb.WebSocket) return { mode: 'bridge', Ctor: fb.WebSocket };
      } catch (e) {console.error(e)}
      try {
        if (typeof WebSocket === 'function') return { mode: 'native', Ctor: WebSocket };
      } catch (e) {console.error(e)}
      return null;
    },

    _buildUrl() {
      const base = (this.wsUrl || '').replace(/\/+$/, '');
      const t = String(this.token || '').trim();
      return base + '/?access_token=' + encodeURIComponent(t);
    },

    _resetState() {
      this._echoSeq = 1;
      this._pending = {};
      this._initialized = false;
      this._wsClosedHandled = false;
    },

    _startHeartbeat() {
      this._stopHeartbeat();
      this._heartbeatTimer = setInterval(() => {
        if (this.wsConnected) this.send('ping', {}).catch(() => {});
      }, 25000);
    },

    _stopHeartbeat() {
      if (this._heartbeatTimer) { clearInterval(this._heartbeatTimer); this._heartbeatTimer = null; }
    },

    _startLobbyRefresh() {
      this._stopLobbyRefresh();
      this._lobbyRefreshTimer = setInterval(() => {
        if (this.wsConnected && this.stage === 'lobby') this.refreshLobby();
      }, 30000);
    },

    _stopLobbyRefresh() {
      if (this._lobbyRefreshTimer) { clearInterval(this._lobbyRefreshTimer); this._lobbyRefreshTimer = null; }
    },

    _startPolling() {
      this._stopPolling();
      if (this._wsMode !== 'bridge') return;
      const self = this;
      this._wsPoller = setInterval(() => {
        if (!self._ws) return;
        let events = [];
        try { events = self._ws.poll() || []; }
        catch (e) { self._onWSClosed(1006); return; }
        for (let i = 0; i < events.length; i++) self._handleBridgeEvent(events[i]);
        let st = 3;
        try { st = self._ws.getReadyState(); } catch (e) {console.error(e)}
        if (st === 1) {
          if (!self.wsConnected) {
            self.wsConnected = true;
            if (!self._initialized) { self._initialized = true; self._onConnected(); }
          }
        } else if (st === 3 || st === 2) {
          if (self.wsConnected) { self.wsConnected = false; self._onWSClosed(1006); }
        }
      }, 50);
    },

    _stopPolling() {
      if (this._wsPoller) { clearInterval(this._wsPoller); this._wsPoller = null; }
    },

    _handleBridgeEvent(evt) {
      if (!evt) return;
      const t = evt.type;
      if (t === 'open') {
        if (!this._initialized) {
          this._initialized = true;
          this.wsConnected = true;
          this._onConnected();
        }
      } else if (t === 'message') {
        let data;
        try { data = JSON.parse(evt.data); } catch (e) { return; }
        this._handleMessageObj(data);
      } else if (t === 'close' || t === 'error') {
        this.wsConnected = false;
        this._onWSClosed(evt.code || 1006);
      }
    },

    _handleMessageObj(obj) {
      if (!obj) return;
      if (obj.echo && this._pending[obj.echo]) {
        const p = this._pending[obj.echo];
        delete this._pending[obj.echo];
        if (obj.status === 'ok') p.resolve(obj.data);
        else p.reject({ msg: obj.msg || '操作失败', code: obj.retcode });
        return;
      }
      if (obj.event) this.onEvent(obj.event, obj.data);
    },

    _onConnected() {
      const self = this;
      this.send('register', { nickname: this.nickname || '' })
        .then((info) => {
          if (info && typeof info === 'object') {
            self.myUserId = info.user_id || self.myUserId;
            self.myNick = info.nickname || self.myNick;
            self.myWins = info.wins || 0;
            self.myLosses = info.losses || 0;
            self.myDraws = info.draws || 0;
            if (info.rating !== undefined) self.myRating = info.rating;
          }
        })
        .catch(() => {});
      this.refreshLobby();
      this._startHeartbeat();
      this._startLobbyRefresh();
    },

    _onWSClosed(code) {
      if (this._wsClosedHandled) return;
      this._wsClosedHandled = true;
      this._stopPolling();
      this._stopHeartbeat();
      this._stopLobbyRefresh();
      this._stopFetchUpdate();
      this.wsConnected = false;
      Object.keys(this._pending).forEach((k) => {
        try { this._pending[k].reject({ msg: '连接已断开', code }); } catch (e) {console.error(e)}
        delete this._pending[k];
      });
      this._closeWS();

      if (this._autoReconnect) {
        if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
        this._reconnectTimer = setTimeout(() => {
          if (this._autoReconnect && !this.wsConnected) this.connectWS();
        }, 3000);
      }
    },

    _closeWS() {
      if (!this._ws) return;
      try {
        if (this._wsMode === 'bridge') {
          try { this._ws.close(1000, ''); } catch (e) {console.error(e)}
          try { this._ws.destroy(); } catch (e) {console.error(e)}
        } else {
          try { this._ws.close(); } catch (e) {console.error(e)}
        }
      } catch (e) {console.error(e)}
      this._ws = null;
    },

    connectWS() {
      const t = String(this.token || '').trim();
      if (!t) { this.toast('未配置 token'); return; }
      this._resetState();
      const url = this._buildUrl();
      const ctor = this._getWSCtor();
      if (!ctor || !ctor.Ctor) { this.toast('环境不支持 WebSocket'); return; }
      this._wsMode = ctor.mode;
      this._Fetch = null;
      if (this._wsMode === 'bridge') this._startFetchUpdate();

      try {
        if (this._wsMode === 'bridge') {
          this._ws = new ctor.Ctor(url, [], { verifySSL: false });
          this.wsConnected = false;
          this._startPolling();
        } else {
          this._ws = new ctor.Ctor(url);
          this._ws.onopen = () => {
            if (!this._initialized) {
              this._initialized = true;
              this.wsConnected = true;
              this._onConnected();
            }
          };
          this._ws.onmessage = (e) => {
            let obj;
            try { obj = JSON.parse(e.data); } catch (err) { return; }
            this._handleMessageObj(obj);
          };
          this._ws.onclose = (e) => {
            this.wsConnected = false;
            this._onWSClosed((e && e.code) || 1006);
          };
          this._ws.onerror = () => { this.wsConnected = false; this._onWSClosed(1006); };
        }
      } catch (e) { this.toast('连接失败'); }
    },

    send(action, params) {
      const self = this;
      return new Promise((resolve, reject) => {
        if (!self._ws) { reject({ msg: '未连接' }); return; }
        let ready = false;
        if (self._wsMode === 'bridge') {
          try { ready = self._ws.getReadyState() === 1; } catch (e) { ready = self.wsConnected; }
        } else {
          try { ready = self._ws.readyState === 1; } catch (e) { ready = self.wsConnected; }
        }
        if (!ready) { reject({ msg: '未连接' }); return; }
        const echo = 'e' + (self._echoSeq++);
        self._pending[echo] = { resolve, reject };
        const raw = JSON.stringify({ action, params: params || {}, echo });
        try {
          if (self._wsMode === 'bridge') self._ws.send(raw, false);
          else self._ws.send(raw);
        } catch (e) {
          delete self._pending[echo];
          reject({ msg: '发送失败' });
          return;
        }
        setTimeout(() => {
          if (self._pending[echo]) {
            self._pending[echo].reject({ msg: '请求超时' });
            delete self._pending[echo];
          }
        }, 8000);
      });
    },

    onEvent(event, data) {
      data = data || {};
      switch (event) {
        case 'welcome':
          this.myUserId = data.user_id || this.myUserId;
          this.myNick = data.nickname || this.myNick;
          if (data.wins !== undefined) {
            this.myWins = data.wins || 0;
            this.myLosses = data.losses || 0;
            this.myDraws = data.draws || 0;
          }
          if (data.rating !== undefined) this.myRating = data.rating;
          if (data.board_size) this.boardSize = data.board_size;
          break;
        case 'room_list_update':
          this.roomList = Array.isArray(data) ? data : [];
          break;
        case 'room_update':
          this.currentRoom = data;
          break;
        case 'room_closed':
          this.toast('房间已关闭');
          this.exitToLobby();
          break;
        case 'game_start':
          this.roomId = data.room_id || this.roomId;
          this.myColor = data.my_color || 'black';
          this.opponentNick = (data.opponent && data.opponent.nickname) || '对手';
          this.initBoard(data.board_size || 15);
          this.turn = data.first_turn || 'black';
          this.stage = 'playing';
          this.gameOverWinner = '';
          this.gameOverReason = '';
          this.deadline = 0;
          this.selectedPos = null;
          this.toast('对局开始！你执' + (this.myColor === 'black' ? '黑（先手）' : '白（后手）'));
          break;
        case 'move': {
          const r = Number(data.row), c = Number(data.col);
          const piece = data.color === 'black' ? 1 : 2;
          if (r >= 0 && c >= 0) {
            this.updateBoardCell(r, c, piece);
            this.lastMove = { row: r, col: c };
          }
          this.turn = data.next_turn || this.turn;
          this.selectedPos = null;
          try { this.$forceUpdate(); } catch (e) {console.error(e)}
          break;
        }
        case 'turn_update':
          this.turn = data.turn || this.turn;
          this.deadline = data.deadline || 0;
          this.startTimer();
          break;
        case 'game_over':
          this.stopTimer();
          this.stage = 'over';
          if (data.reason === 'draw') this.gameOverWinner = 'draw';
          else if (data.winner && data.winner === this.token) this.gameOverWinner = 'me';
          else if (data.winner) this.gameOverWinner = 'opp';
          else this.gameOverWinner = '';
          this.gameOverReason = data.reason || '';
          if (typeof data.rating === 'number') this.myRating = data.rating;
          if (typeof data.rating_delta === 'number') this.lastRatingDelta = data.rating_delta;
          if (data.board && Array.isArray(data.board)) {
            this.board = data.board;
            this.boardSize = data.board.length || this.boardSize;
          }
          this.send('register', { nickname: '' })
            .then((info) => {
              if (info) {
                this.myWins = info.wins || 0;
                this.myLosses = info.losses || 0;
                this.myDraws = info.draws || 0;
                if (info.rating !== undefined) this.myRating = info.rating;
              }
            })
            .catch(() => {});
          break;
        case 'kicked':
          this.toast('账号在其他设备登录');
          this._autoReconnect = false;
          this._onWSClosed(1000);
          break;
      }
    },

    refreshLobby() {
      this.send('get_room_list', {})
        .then((list) => { this.roomList = Array.isArray(list) ? list : []; })
        .catch(() => {});
      this.send('get_ranking', {})
        .then((list) => { this.ranking = Array.isArray(list) ? list : []; })
        .catch(() => {});
    },

    onCreateRoom() {
      if (!this.wsConnected) { this.toast('未连接'); return; }
      this.send('create_room', { name: '' })
        .then((room) => {
          this.currentRoom = room || null;
          this.roomId = (room && room.id) || '';
          this.stage = 'waiting';
        })
        .catch((e) => this.toast(e.msg || '创建失败'));
    },

    onJoinRoom(r) {
      if (!r || !r.id) return;
      this.send('join_room', { room_id: r.id })
        .then((room) => {
          this.currentRoom = room || null;
          this.roomId = (room && room.id) || r.id;
        })
        .catch((e) => { this.toast(e.msg || '加入失败'); this.refreshLobby(); });
    },

    onLeaveRoom() {
      this.send('leave_room', {}).catch(() => {});
      setTimeout(() => this.exitToLobby(), 150);
    },

    onSurrender() {
      this.send('surrender', {}).catch((e) => this.toast(e.msg || '认输失败'));
    },

    backToLobby() { this.exitToLobby(); },

    exitToLobby() {
      this.stopTimer();
      this.stage = 'lobby';
      this.roomId = '';
      this.currentRoom = null;
      this.opponentNick = '';
      this.myColor = '';
      this.turn = '';
      this.deadline = 0;
      this.gameOverWinner = '';
      this.gameOverReason = '';
      this.selectedPos = null;
      this.lastRatingDelta = 0;  // 退出时重置
      this.initBoard(this.boardSize);
      this.refreshLobby();
    },

    async goBack() {
      this._autoReconnect = false;
      if (this.stage !== 'lobby') {
        try { await this.send('leave_room', {}); } catch (e) {console.error(e)}
      }
      await new Promise((r) => setTimeout(r, 100));
      this._stopPolling();
      this._stopHeartbeat();
      this._stopFetchUpdate();
      this._closeWS();
      this.stopTimer();
      if (this.$page && this.$page.finish) this.$page.finish();
    },

    onBoardClick(row, col) {
      if (this.stage !== 'playing') return;
      if (!this.isMyTurn) { this.toast('还不到你的回合'); return; }
      if (this.board[row] && this.board[row][col] !== 0) return;

      if (this.selectedPos && this.selectedPos.row === row && this.selectedPos.col === col) {
        this.selectedPos = null;
        return;
      }
      this.selectedPos = { row, col };
      try { this.$forceUpdate(); } catch (e) {console.error(e)}
    },

    confirmPlace() {
      if (!this.selectedPos) return;
      const row = this.selectedPos.row;
      const col = this.selectedPos.col;
      this.selectedPos = null;
      try { this.$forceUpdate(); } catch (e) {console.error(e)}

      if (this.stage !== 'playing') return;
      if (!this.isMyTurn) return;
      if (this.board[row] && this.board[row][col] !== 0) return;

      const piece = this.myColor === 'black' ? 1 : 2;
      this.updateBoardCell(row, col, piece);
      this.lastMove = { row, col };
      const prevTurn = this.turn;
      this.turn = '';

      this.send('place_piece', { row, col }).catch((e) => {
        this.updateBoardCell(row, col, 0);
        this.lastMove = null;
        this.turn = prevTurn;
        try { this.$forceUpdate(); } catch (e2) {console.error(e2)}
        this.toast((e && e.msg) || '落子失败');
      });
    },

    startTimer() {
      this.stopTimer();
      const self = this;
      const tick = () => {
        const left = Math.max(0, self.deadline - Math.floor(Date.now() / 1000));
        self.timerLeft = left;
      };
      tick();
      this._timerInterval = setInterval(tick, 500);
    },

    stopTimer() {
      if (this._timerInterval) { clearInterval(this._timerInterval); this._timerInterval = null; }
      this.timerLeft = 0;
    }
  }
};
</script>

<style scoped>
/* =================== 全局 =================== */
.game {
  width: 100%;
  height: 100%;
  background-color: #1a1a2e;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.game-scale-wrapper{flex-shrink:0;}

/* =================== 大厅 三栏 =================== */
.lobby-layout {
  width: 100%;
  height: 100%;
  min-height: 260px;
  flex-direction: row;
  padding: 8px;
}

.col-left {
  width: 200px;
  height: 100%;
  flex-direction: column;
  margin-right: 8px;
}

.col-mid {
  flex: 1;
  height: 100%;
  margin-right: 8px;
  background-color: #0f0f23;
  border-radius: 8px;
  padding: 8px 10px;
}

.col-right {
  width: 220px;
  height: 100%;
  background-color: #0f0f23;
  border-radius: 8px;
  padding: 8px 10px;
}

.card { background-color: #0f0f23; border-radius: 8px; padding: 10px; }
.my-card { margin-bottom: 6px; }
.my-nick { color: #ffffff; font-size: 15px; font-weight: bold; }
.my-id { color: #6b7280; font-size: 10px; margin-top: 2px; }

/* 积分行 */
.rating-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
  padding: 4px 8px;
  background-color: #1c1c2e;
  border-radius: 8px;
}
.rating-lbl { color: #8e8e93; font-size: 11px; }
.rating-val { color: #ffd60a; font-size: 16px; font-weight: bold; }

.stat-row { flex-direction: row; margin-top: 6px; }
.stat-cell { flex: 1; align-items: center; }
.stat-num { font-size: 16px; font-weight: bold; }
.stat-win { color: #32d74b; }
.stat-lose { color: #ff453a; }
.stat-draw { color: #ffd60a; }
.stat-lbl { color: #8e8e93; font-size: 10px; margin-top: 1px; }
.conn-status { font-size: 10px; margin-top: 6px; }

.btn-col { flex-direction: column; flex: 1; justify-content: flex-end; }

.action-btn {
  height: 34px;
  border-radius: 8px;
  background-color: #2c2c2e;
  justify-content: center;
  align-items: center;
  margin-top: 6px;
  padding-left: 12px;
  padding-right: 12px;
}
.action-btn-primary { background-color: #0a84ff; }
.action-btn-danger { background-color: #c44569; }
.action-btn-back { background-color: #3d5a80; }
.action-btn-t { color: #ffffff; font-size: 13px; font-weight: 600; }

.col-head {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.col-title { color: #ffffff; font-size: 13px; font-weight: bold; }
.col-count { color: #8e8e93; font-size: 10px; }

.list-scroller { width: 100%; flex: 1; }

.empty-area {
  padding-top: 24px; padding-bottom: 24px;
  align-items: center; justify-content: center;
}
.empty-small {
  padding-top: 12px; padding-bottom: 12px;
  align-items: center; justify-content: center;
}
.empty-icon { font-size: 28px; margin-bottom: 6px; color: #555; }
.empty-t { color: #8e8e93; font-size: 11px; }

.room-item {
  flex-direction: row;
  align-items: center;
  background-color: #1c1c2e;
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: #2a2a4a;
}
.room-avatar {
  width: 32px; height: 32px;
  border-radius: 8px;
  background-color: #0a84ff;
  justify-content: center; align-items: center;
  margin-right: 10px;
}
.room-avatar-t { color: #ffffff; font-size: 14px; font-weight: bold; }
.room-info { flex: 1; flex-direction: column; }
.room-name { color: #ffffff; font-size: 13px; font-weight: 600; }
.room-sub { color: #8e8e93; font-size: 10px; margin-top: 2px; }
.room-join-btn {
  background-color: #0a84ff;
  border-radius: 8px;
  padding-left: 12px; padding-right: 12px;
  height: 26px;
  justify-content: center; align-items: center;
}
.room-join-t { color: #ffffff; font-size: 11px; font-weight: 600; }

/* 排行榜行 */
.rank-mid { flex: 1; flex-direction: column; margin-left: 4px; margin-right: 4px; }
.rank-rating {
  color: #ffd60a;
  font-size: 13px;
  font-weight: bold;
  width: 44px;
  text-align: right;
}

.rank-item {
  flex-direction: row;
  align-items: center;
  padding-top: 5px; padding-bottom: 5px;
  padding-left: 4px; padding-right: 4px;
  border-bottom-width: 1px;
  border-bottom-color: #1f1f3a;
}
.rank-pos { width: 24px; font-size: 13px; font-weight: bold; }
.rank-name { flex: 1; color: #ffffff; font-size: 11px; }
.rank-stat { color: #8e8e93; font-size: 10px; }

/* =================== 等待 =================== */
.wait-layout {
  width: 100%;
  height: 100%;
  min-height: 260px;
  justify-content: center; align-items: center;
  padding: 16px;
}
.wait-card {
  width: 480px; padding: 20px;
  background-color: #0f0f23;
  border-radius: 8px;
  align-items: center;
}
.wait-icon { font-size: 42px; color: #ffffff; }
.wait-title { color: #ffffff; font-size: 18px; font-weight: bold; margin-top: 6px; }
.wait-sub { color: #8e8e93; font-size: 13px; margin-top: 6px; }
.wait-tip { color: #6b7280; font-size: 11px; margin-top: 4px; }
.wait-btn { width: 200px; margin-top: 14px; }

/* =================== 对局 =================== */
.play-layout {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: row;
  padding: 10px;
  overflow: hidden;
}

.board-wrap-rel {
  flex: 1;
  position: relative;
  margin-right: 10px;
}

.board-wrap {
  width: 100%;
  height: 100%;
  background-color: #16213e;
  border-radius: 8px;
  overflow: hidden;
}

.board-inner {
  justify-content: center;
  align-items: center;
  padding: 20px;
}

.board {
  background-color: #DEB887;
  border-radius: 8px;
  padding: 0px;
}

.board-row { flex-direction: row; }

.board-cell {
  width: 34px;
  height: 34px;
  position: relative;
}

.grid-h {
  position: absolute;
  height: 1px;
  width: 17px;
  background-color: #5D4E37;
  top: 17px;
}
.grid-h-r { left: 17px; }
.grid-h-l { left: 0; }

.grid-v {
  position: absolute;
  width: 1px;
  height: 17px;
  background-color: #5D4E37;
  left: 17px;
}
.grid-v-b { top: 17px; }
.grid-v-t { top: 0; }

.piece {
  position: absolute;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  top: 3px;
  left: 3px;
  z-index: 10;
}
.piece-black { background-color: #1a1a1a; border-width: 1px; border-color: #000000; }
.piece-white { background-color: #f5f5f5; border-width: 1px; border-color: #cccccc; }

.piece-mark {
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 3px;
  top: 14px;
  left: 14px;
  background-color: #ff453a;
  z-index: 11;
}

.piece-select {
  position: absolute;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  top: 3px;
  left: 3px;
  border-width: 2px;
  border-color: #32d74b;
  z-index: 11;
}

.confirm-btn {
  position: absolute;
  top: 6px;
  left: 6px;
  height: 34px;
  padding-left: 16px;
  padding-right: 16px;
  border-radius: 8px;
  background-color: #32d74b;
  justify-content: center;
  align-items: center;
  z-index: 20;
}
.confirm-btn-t {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
}

.side-wrap {
  width: 180px;
  background-color: #0f0f23;
  border-radius: 8px;
  padding: 10px 12px;
  flex-direction: column;
}

.vs-col {
  flex-direction: column;
  align-items: center;
  padding-bottom: 10px;
  border-bottom-width: 1px;
  border-bottom-color: #2a2a4a;
}
.vs-side {
  flex-direction: row;
  align-items: center;
  width: 100%;
  padding-top: 4px; padding-bottom: 4px;
}
.vs-circle {
  width: 22px; height: 22px; border-radius: 11px;
  margin-right: 8px;
}
.vs-black { background-color: #1a1a1a; border-width: 1px; border-color: #000; }
.vs-white { background-color: #f5f5f5; border-width: 1px; border-color: #ccc; }
.vs-text-col { flex: 1; flex-direction: column; }
.vs-name { color: #ffffff; font-size: 13px; font-weight: 600; }
.vs-tag { color: #8e8e93; font-size: 10px; margin-top: 1px; }
.vs-vs {
  color: #ff9f0a;
  font-size: 14px;
  font-weight: bold;
  margin-top: 4px; margin-bottom: 4px;
}

.status-col {
  flex-direction: column;
  align-items: center;
  margin-top: 10px;
}
.turn-big { font-size: 14px; font-weight: bold; margin-bottom: 8px; }
.timer-box {
  border-width: 2px;
  border-radius: 8px;
  padding-left: 14px; padding-right: 14px;
  height: 40px;
  justify-content: center; align-items: center;
  min-width: 80px;
}
.timer-big { font-size: 20px; font-weight: bold; }

.result-col {
  flex-direction: column;
  align-items: center;
  margin-top: 10px;
}
.result-big { font-size: 15px; font-weight: bold; text-align: center; }
.result-delta {
  font-size: 13px;
  font-weight: bold;
  margin-top: 6px;
}
.result-stats { color: #8e8e93; font-size: 11px; margin-top: 6px; }

.ctrl-col {
  flex-direction: column;
  margin-top: 10px;
}
.ctrl-col-action-btn { width: 100%; }

.conn-line-t {
  font-size: 10px;
  margin-top: 8px;
  text-align: center;
}
.ctrl-row{height:40px;flex-direction:row;align-items:center;justify-content:center;background-color:#050818;flex-shrink:0;width:360px;border-radius:0 0 15px 15px;}
.ctrl-t{color:#a0a8e0;font-size:18px;}
</style>
