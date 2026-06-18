<template>
  <div class="wrapper">
    <scroller
      class="games-scroller"
      scroll-direction="vertical"
      show-scrollbar="false"
      over-scroll="120"
      over-fling="120"
    >
      <div class="game-track">
        <div class="game-item">
          <div class="game-card" @click="openWuziq">
            <text class="game-tag">休闲博弈</text>
            <text class="game-title">五子棋</text>
            <text class="game-desc">经典双人对弈，随时来一局。</text>
            <div class="game-action">
              <text class="game-action-text">立即进入</text>
            </div>
          </div>
        </div>
        <div class="game-item">
          <div class="game-card" @click="openGamer()">
            <text class="game-tag">轻竞技</text>
            <text class="game-title">砂糖荣耀</text>
            <text class="game-desc">节奏更快的对抗玩法，开局即战。</text>
            <div class="game-action">
              <text class="game-action-text">立即进入</text>
            </div>
          </div>
        </div>
      </div>
    </scroller>
  </div>
</template>

<script>
export default {
  name: 'games',
  methods: {
    openWuziq() {
      if (typeof $falcon !== 'undefined') {
        $falcon.navTo('game_wuziq', { from: 'apps_games' });
      }
    },
    openGamer() {
      if (typeof $falcon !== 'undefined') {
        $falcon.navTo('game_gamer', { from: 'apps_games' });
      }
    }
  }
}
</script>

<style scoped>
.wrapper {
  width: 100%;
  height: 100%;
  background-color: #0f1115;
}

.games-scroller {
  width: 100%;
  height: 100%;
}

.game-track {
  align-items: center;
  min-height: 100%;
  padding: 32px 0;
}

.game-item {
  width: 80%;
  align-items: center;
  margin-bottom: 28px;
}

.game-card {
  width: 100%;
  border-radius: 28px;
  background-color: #1a1d24;
  border-width: 2px;
  border-style: solid;
  border-color: #2a2f38;
  justify-content: space-between;
  padding: 34px 30px;
  box-sizing: border-box;
}

.game-card:active {
  opacity: 0.9;
}

.game-tag {
  color: #8b93a7;
  font-size: 22px;
}

.game-title {
  color: #ffffff;
  font-size: 40px;
  font-weight: bold;
  margin-top: 12px;
}

.game-desc {
  color: #b4bbca;
  font-size: 24px;
  line-height: 34px;
  margin-top: 12px;
}

.game-action {
  margin-top: 28px;
  align-self: flex-start;
  padding: 12px 22px;
  border-radius: 999px;
  background-color: #2a2f38;
}

.game-action-text {
  color: #e7ebf3;
  font-size: 22px;
  font-weight: bold;
}
</style>
