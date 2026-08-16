<template>
  <div ref="appRoot" class="app" :class="isY07Portrait ? 'bili-y07-portrait' : ''">
    <VideoPlayerSurface :key="'bili-player-' + inlinePlayerGeneration" ref="inlineVideoPlayer" v-if="inlinePlayerSession" :embedded-session="inlinePlayerSession" :inline-rect="inlinePlayerRect" :ui-viewport-width="uiViewportWidth" :ui-viewport-height="uiViewportHeight" :render-hole="false" :danmaku-mode="inlineDanmakuMode" @falcon-inline-request="onFalconInlineRequest" @fullscreen-surface-ready="onInlineFullscreenSurfaceReady" @fullscreen-change="onInlineFullscreenChange" @player-state="onInlinePlayerState" @render-geometry="onInlineRenderGeometry" @native-hole-touch="onInlineNativeHoleTouch" @seek-result="onInlineSeekResult" @embedded-close="stopInlinePlayer"></VideoPlayerSurface>
    <div v-if="inlinePlayerFullscreen && !inlinePlayerHasFrame && (inlinePlayerState === 'resolving' || inlinePlayerState === 'loading')" class="bili-fullscreen-loading" :style="inlineFullscreenLoadingStyle" :class="y07Classes('bili-fullscreen-loading')">
      <div class="bili-fullscreen-loading-spinner" :class="y07Classes('bili-fullscreen-loading-spinner')"></div><text class="bili-fullscreen-loading-txt" :class="y07Classes('bili-fullscreen-loading-txt')">加载中...</text>
    </div>
    <!-- Keep every interactive control above the root-owned hole.  Placing
         these controls inside the detail scroller makes X7 route touches to
         the hole/scroller instead of the buttons. -->
    <div v-if="inlinePlayerSession && inlinePlayerFullscreen && inlineFullscreenControlsMounted" class="bili-player-interaction" :style="inlineInteractionStyle" :class="y07Classes('bili-player-interaction')">
      <div class="bili-player-gesture-layer" @click="onInlineSurfaceGesture('click')" @tap="onInlineSurfaceGesture('tap')" @touchstart="onInlineDomTouch('down', $event)" @touchmove="onInlineDomTouch('move', $event)" @touchend="onInlineDomTouch('up', $event)" @touchcancel="onInlineDomTouch('cancel', $event)" :class="y07Classes('bili-player-gesture-layer')"></div>
      <div v-if="inlineSwipeState.phase === 'swiping'" class="bili-player-swipe-preview" :class="y07Classes('bili-player-swipe-preview')">
        <text class="bili-player-swipe-arrow" :class="y07Classes('bili-player-swipe-arrow')">{{ inlineSwipeDelta >= 0 ? '▶▶' : '◀◀' }}</text>
        <text class="bili-player-swipe-delta" :class="y07Classes('bili-player-swipe-delta')">{{ inlineSwipeDelta >= 0 ? '+' : '' }}{{ Math.round(inlineSwipeDelta / 1000) }}秒</text>
        <text class="bili-player-swipe-time" :class="y07Classes('bili-player-swipe-time')">{{ formatInlinePlayerTime(inlineSwipeTarget) }} / {{ formatInlinePlayerTime(inlinePlayerDuration) }}</text>
      </div>
      <div v-if="inlineSwipeState.phase === 'adjusting'" class="bili-player-system-preview" :class="y07Classes('bili-player-system-preview')">
        <text class="bili-player-system-icon" :class="y07Classes('bili-player-system-icon')">{{ inlineSystemGestureKind === 'brightness' ? '☀' : '♪' }}</text>
        <text class="bili-player-system-label" :class="y07Classes('bili-player-system-label')">{{ inlineSystemGestureKind === 'brightness' ? '亮度' : '音量' }}</text>
        <text class="bili-player-system-value" :class="y07Classes('bili-player-system-value')">{{ inlineSystemGestureValue }}%</text>
        <div class="bili-player-system-track" :class="y07Classes('bili-player-system-track')"><div class="bili-player-system-fill" :style="{ width: Math.max(0, Math.min(100, inlineSystemGestureValue)) + '%' }" :class="y07Classes('bili-player-system-fill')"></div></div>
      </div>
      <div v-if="!inlinePlayerFullscreen && inlineControlsVisible" class="bili-player-window-back bili-player-icon-btn" @click="leaveInlinePlayerDetail" @tap="leaveInlinePlayerDetail" @touchend="leaveInlinePlayerDetail" :class="y07Classes('bili-player-window-back bili-player-icon-btn')"><image class="bili-player-back-icon" :src="inlineBackIcon" mode="aspectFit" :class="y07Classes('bili-player-back-icon')"></image></div>
      <div v-if="inlineControlsVisible && inlinePlayerFullscreen" class="bili-player-topbar" :style="inlineFullscreenBarStyle" :class="y07Classes('bili-player-topbar')">
        <div class="bili-player-bar-content" :style="inlineFullscreenBarContentStyle" :class="y07Classes('bili-player-bar-content')">
          <div class="bili-player-small-btn bili-player-icon-btn" @touchstart="exitInlineFullscreen" @click="exitInlineFullscreen" :class="y07Classes('bili-player-small-btn bili-player-icon-btn')"><image class="bili-player-back-icon" :src="inlineBackIcon" resize="contain" :class="y07Classes('bili-player-back-icon')"></image></div>
          <text class="bili-player-title" :class="y07Classes('bili-player-title')">{{ currentVideo.title }}</text>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('jumpBack')" @tap="inlinePlayerAction('jumpBack')" @touchend="inlinePlayerAction('jumpBack')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">-10s</text></div>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('jumpForward')" @tap="inlinePlayerAction('jumpForward')" @touchend="inlinePlayerAction('jumpForward')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">+10s</text></div>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('pages')" @tap="inlinePlayerAction('pages')" @touchend="inlinePlayerAction('pages')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">分P</text></div>
          <div class="bili-player-small-btn" :style="inlineDanmakuButtonStyle" @click="inlinePlayerAction('danmaku')" @tap="inlinePlayerAction('danmaku')" @touchend="inlinePlayerAction('danmaku')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">{{ inlineDanmakuLabel }}</text></div>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('loop')" @tap="inlinePlayerAction('loop')" @touchend="inlinePlayerAction('loop')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">循环</text></div>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('night')" @tap="inlinePlayerAction('night')" @touchend="inlinePlayerAction('night')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">夜间</text></div>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('rotate')" @tap="inlinePlayerAction('rotate')" @touchend="inlinePlayerAction('rotate')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">旋转</text></div>
          <div class="bili-player-small-btn" @click="inlinePlayerAction('rate')" @tap="inlinePlayerAction('rate')" @touchend="inlinePlayerAction('rate')" :class="y07Classes('bili-player-small-btn')"><text class="bili-player-small-txt" :class="y07Classes('bili-player-small-txt')">倍速</text></div>
        </div>
      </div>
      <div v-if="inlineControlsVisible && inlinePlayerFullscreen" class="bili-player-bottombar" :style="inlineFullscreenBarStyle" :class="y07Classes('bili-player-bottombar')">
        <div class="bili-player-bar-content" :style="inlineFullscreenBarContentStyle" :class="y07Classes('bili-player-bar-content')">
          <div class="bili-player-play-btn bili-player-icon-btn" @touchstart="toggleInlinePlayback(false)" @click="toggleInlinePlayback(false)" :class="y07Classes('bili-player-play-btn bili-player-icon-btn')"><image class="bili-player-play-icon" :src="inlinePlayerState === 'playing' ? inlinePauseIcon : inlinePlayIcon" resize="contain" :class="y07Classes('bili-player-play-icon')"></image></div>
          <text class="bili-player-time" :class="y07Classes('bili-player-time')">{{ formatInlinePlayerTime(inlinePlayerPosition) }}</text>
          <seekbar class="bili-player-seek" :min="0" :max="inlinePlayerDuration || 1" :value="inlinePlayerPosition" active-color="#FF6699" background-color="rgba(255,255,255,0.3)" :track-size="4" :handle-size="16" handle-color="#ffffff" @changing="onInlineSeekChanging" @change="onInlineSeekChange" :class="y07Classes('bili-player-seek')"></seekbar>
          <text class="bili-player-time" :class="y07Classes('bili-player-time')">{{ formatInlinePlayerTime(inlinePlayerDuration) }}</text>
        </div>
      </div>
      <div v-if="inlineControlsVisible && !inlinePlayerFullscreen" class="bili-window-play-float bili-player-icon-btn" @touchstart="toggleInlinePlayback(false)" @click="toggleInlinePlayback(false)" :class="y07Classes('bili-window-play-float bili-player-icon-btn')"><image class="bili-player-play-icon" :src="inlinePlayerState === 'playing' ? inlinePauseIcon : inlinePlayIcon" resize="contain" :class="y07Classes('bili-player-play-icon')"></image></div>
      <div v-if="inlineControlsVisible && !inlinePlayerFullscreen" class="bili-window-progress-float" :style="inlineWindowProgressStyle" :class="y07Classes('bili-window-progress-float')">
        <div class="bili-window-time-row" :class="y07Classes('bili-window-time-row')"><text class="bili-window-time-pill" :class="y07Classes('bili-window-time-pill')">{{ formatInlinePlayerTime(inlinePlayerPosition) }}</text><text class="bili-window-time-pill" :class="y07Classes('bili-window-time-pill')">{{ formatInlinePlayerTime(inlinePlayerDuration) }}</text></div>
        <seekbar class="bili-window-seek" :min="0" :max="inlinePlayerDuration || 1" :value="inlinePlayerPosition" active-color="#FF6699" background-color="rgba(255,255,255,0.42)" :track-size="3" :handle-size="14" handle-color="#ffffff" @changing="onInlineSeekChanging" @change="onInlineSeekChange" :class="y07Classes('bili-window-seek')"></seekbar>
      </div>
      <div v-if="inlineControlsVisible && !inlinePlayerFullscreen" class="bili-window-full-float bili-player-icon-btn" @touchstart="enterInlineFullscreen" @click="enterInlineFullscreen" :class="y07Classes('bili-window-full-float bili-player-icon-btn')">
        <div class="bili-fullscreen-icon" :class="y07Classes('bili-fullscreen-icon')"><div class="bili-fullscreen-corner bili-fullscreen-tl" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-tl')"></div><div class="bili-fullscreen-corner bili-fullscreen-tr" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-tr')"></div><div class="bili-fullscreen-corner bili-fullscreen-bl" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-bl')"></div><div class="bili-fullscreen-corner bili-fullscreen-br" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-br')"></div></div>
      </div>
    </div>
    <!-- 启动动画罩子 -->
    <div v-if="showCover" class="startup-cover" :style="{ opacity: coverOpacity }" :class="y07Classes('startup-cover')">
      <image class="startup-icon" :src="require('../../res/desktop/bili5.png')" :style="{ transform: 'scale(' + iconScale + ')' }" :class="y07Classes('startup-icon')"></image>
    </div>
    
    <div v-if="!inlinePlayerFullscreen" class="rail" :class="y07Classes('rail')">
      <div v-if="!isY07Portrait" class="rail-sp" :class="y07Classes('rail-sp')"></div>

      <!-- Home -->
      <div class="nav-item" @click="goNav('home')" @tap="goNav('home')" :class="y07Classes('nav-item')">
        <div class="nav-icon-box" :class="y07Classes('nav-icon-box')">
          <image class="nav-icon" :src="require('../../res/bilis/home.png')" :style="{ opacity: isNavActive('home') ? 0 : 1 }" :class="y07Classes('nav-icon')"></image>
          <image class="nav-icon" :src="require('../../res/bilis/home_chose.png')" :style="{ opacity: isNavActive('home') ? 1 : 0 }" :class="y07Classes('nav-icon')"></image>
        </div>
        <div class="nav-text-box" :class="y07Classes('nav-text-box')">
          <text class="nav-text" :style="{ opacity: isNavActive('home') ? 0 : 1 }" :class="y07Classes('nav-text')">首页</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('home') ? 1 : 0 }" :class="y07Classes('nav-text nav-text-active')">首页</text>
        </div>
      </div>

      <!-- Search -->
      <div class="nav-item" @click="goNav('search')" @tap="goNav('search')" :class="y07Classes('nav-item')">
        <div class="nav-icon-box" :class="y07Classes('nav-icon-box')">
          <image class="nav-icon" :src="require('../../res/bilis/search.png')" :style="{ opacity: isNavActive('search') ? 0 : 1 }" :class="y07Classes('nav-icon')"></image>
          <image class="nav-icon" :src="require('../../res/bilis/search_chose.png')" :style="{ opacity: isNavActive('search') ? 1 : 0 }" :class="y07Classes('nav-icon')"></image>
        </div>
        <div class="nav-text-box" :class="y07Classes('nav-text-box')">
          <text class="nav-text" :style="{ opacity: isNavActive('search') ? 0 : 1 }" :class="y07Classes('nav-text')">搜索</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('search') ? 1 : 0 }" :class="y07Classes('nav-text nav-text-active')">搜索</text>
        </div>
      </div>

      <!-- Local (More) -->
      <div class="nav-item" @click="goNav('local')" @tap="goNav('local')" :class="y07Classes('nav-item')">
        <div class="nav-icon-box" :class="y07Classes('nav-icon-box')">
          <image class="nav-icon" :src="require('../../res/bilis/more.png')" :style="{ opacity: isNavActive('local') ? 0 : 1 }" :class="y07Classes('nav-icon')"></image>
          <image class="nav-icon" :src="require('../../res/bilis/more_chose.png')" :style="{ opacity: isNavActive('local') ? 1 : 0 }" :class="y07Classes('nav-icon')"></image>
        </div>
        <div class="nav-text-box" :class="y07Classes('nav-text-box')">
          <text class="nav-text" :style="{ opacity: isNavActive('local') ? 0 : 1 }" :class="y07Classes('nav-text')">本地</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('local') ? 1 : 0 }" :class="y07Classes('nav-text nav-text-active')">本地</text>
        </div>
      </div>

      <!-- Mine -->
      <div class="nav-item" @click="goNav('mine')" @tap="goNav('mine')" :class="y07Classes('nav-item')">
        <div class="nav-icon-box" :class="y07Classes('nav-icon-box')">
          <image class="nav-icon" :src="require('../../res/bilis/mine.png')" :style="{ opacity: isNavActive('mine') ? 0 : 1 }" :class="y07Classes('nav-icon')"></image>
          <image class="nav-icon" :src="require('../../res/bilis/mine_chose.png')" :style="{ opacity: isNavActive('mine') ? 1 : 0 }" :class="y07Classes('nav-icon')"></image>
        </div>
        <div class="nav-text-box" :class="y07Classes('nav-text-box')">
          <text class="nav-text" :style="{ opacity: isNavActive('mine') ? 0 : 1 }" :class="y07Classes('nav-text')">我的</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('mine') ? 1 : 0 }" :class="y07Classes('nav-text nav-text-active')">我的</text>
        </div>
      </div>

      <div v-if="!isY07Portrait" class="rail-sp" :class="y07Classes('rail-sp')"></div>
    </div>

    <div v-if="!inlinePlayerFullscreen" class="main" :class="y07Classes('main')">
      <scroller v-if="tab === 'search_landing'" class="scroll" :class="y07Classes('scroll')">
        <div class="s-header" :class="y07Classes('s-header')">
          <div class="s-input-box" @click="openKeyboardForSearch" @tap="openKeyboardForSearch" :class="y07Classes('s-input-box')">
            <text class="s-input-txt" :style="keyword ? { color: '#ffffff' } : {}" :class="y07Classes('s-input-txt')">{{ keyword || '点击输入搜索内容...' }}</text>
          </div>
          <div class="s-types" :class="y07Classes('s-types')">
            <div class="s-type-btn" :style="stbs('video')" @click="setSearchType('video')" @tap="setSearchType('video')" :class="y07Classes('s-type-btn')">
              <text class="s-type-txt" :style="stfs('video')" :class="y07Classes('s-type-txt')">视频</text>
            </div>
            <div class="s-type-btn" :style="stbs('user')" @click="setSearchType('user')" @tap="setSearchType('user')" :class="y07Classes('s-type-btn')">
              <text class="s-type-txt" :style="stfs('user')" :class="y07Classes('s-type-txt')">UP主</text>
            </div>
            <div class="s-type-btn" :style="stbs('bangumi')" @click="setSearchType('bangumi')" @tap="setSearchType('bangumi')" :class="y07Classes('s-type-btn')">
              <text class="s-type-txt" :style="stfs('bangumi')" :class="y07Classes('s-type-txt')">番剧</text>
            </div>
            <div class="s-go-btn" @click="onSearchBtnClick" @tap="onSearchBtnClick" :class="y07Classes('s-go-btn')">
              <text class="s-go-txt" :class="y07Classes('s-go-txt')">搜索</text>
            </div>
          </div>
        </div>
        <div class="s-history" v-if="searchHistory.length > 0" :class="y07Classes('s-history')">
          <div class="sh-head" :class="y07Classes('sh-head')">
            <text class="sh-title" :class="y07Classes('sh-title')">搜索历史</text>
            <text class="sh-clear" @click="clearSearchHistory" @tap="clearSearchHistory" :class="y07Classes('sh-clear')">清空</text>
          </div>
          <div class="sh-list" :class="y07Classes('sh-list')">
            <div class="sh-tag" v-for="(item, idx) in searchHistory" :key="idx" @click="onHistoryClick(idx)" @tap="onHistoryClick(idx)" :class="y07Classes('sh-tag')">
              <text class="sh-tag-txt" :class="y07Classes('sh-tag-txt')">{{ item }}</text>
            </div>
          </div>
        </div>
      </scroller>

      <scroller v-else-if="tab === 'mine'" class="scroll mine-page" :class="y07Classes('scroll mine-page')">
        <div class="mine-container" :class="y07Classes('mine-container')">
          <div v-if="!isLoggedIn" class="mine-unlogin" :class="y07Classes('mine-unlogin')">
            <text class="mine-title" :class="y07Classes('mine-title')">Bilibili 登录</text>
            <div v-if="qrLoading" class="mine-qr-zone" :class="y07Classes('mine-qr-zone')"><text class="empty-txt" :class="y07Classes('empty-txt')">...</text></div>
            <div v-else-if="qrBase64" class="mine-qr-zone" :class="y07Classes('mine-qr-zone')">
              <image class="mine-qr-img" :src="qrBase64" mode="aspectFit" :class="y07Classes('mine-qr-img')"></image>
              <text class="mine-qr-st" :style="{ color: qrStatusColor }" :class="y07Classes('mine-qr-st')">{{ qrStatusText }}</text>
            </div>
            <div v-else class="mine-qr-zone" :class="y07Classes('mine-qr-zone')"><text class="empty-txt" :class="y07Classes('empty-txt')">{{ qrError || '点击生成二维码' }}</text></div>
            <div v-if="debugInfo" class="dbg" :class="y07Classes('dbg')"><text class="dbg-t" :class="y07Classes('dbg-t')">{{ debugInfo }}</text></div>
            <div class="mine-btns" :class="y07Classes('mine-btns')">
              <div class="mine-btn mine-btn-primary" @click="generateQrCode" @tap="generateQrCode" :class="y07Classes('mine-btn mine-btn-primary')">
                <text class="mine-btn-txt mine-btn-txt-dark" :class="y07Classes('mine-btn-txt mine-btn-txt-dark')">{{ qrBase64 ? '刷新二维码' : '生成二维码' }}</text>
              </div>
            </div>
          </div>
          <div v-else class="mine-userinfo" :class="y07Classes('mine-userinfo')">
            <div class="mine-user-header" :class="y07Classes('mine-user-header')">
              <image class="mine-user-avatar" :src="userInfo.face || 'https://i0.hdslb.com/bfs/face/member/noface.jpg'" mode="aspectFill" :class="y07Classes('mine-user-avatar')"></image>
              <div class="mine-user-meta" :class="y07Classes('mine-user-meta')">
                <text class="mine-user-name" :class="y07Classes('mine-user-name')">{{ userInfo.uname || 'User' }}</text>
                <text class="mine-user-uid" :class="y07Classes('mine-user-uid')">UID: {{ userInfo.mid || '-' }} · Lv: {{ userInfo.level || 0 }}</text>
              </div>
            </div>
            <div v-if="debugInfo" class="dbg" :class="y07Classes('dbg')"><text class="dbg-t" :class="y07Classes('dbg-t')">{{ debugInfo }}</text></div>
            
            <div class="mine-menu" :class="y07Classes('mine-menu')">
              <div class="mine-menu-item" @click="goHistory" @tap="goHistory" :class="y07Classes('mine-menu-item')">
                <text class="mine-menu-txt" :class="y07Classes('mine-menu-txt')">历史记录</text>
                <text class="mine-menu-arrow" :class="y07Classes('mine-menu-arrow')">></text>
              </div>
              <div class="mine-menu-item" @click="goFav" @tap="goFav" :class="y07Classes('mine-menu-item')">
                <text class="mine-menu-txt" :class="y07Classes('mine-menu-txt')">我的收藏</text>
                <text class="mine-menu-arrow" :class="y07Classes('mine-menu-arrow')">></text>
              </div>
              <div class="mine-menu-item" @click="goFeed" @tap="goFeed" :class="y07Classes('mine-menu-item')">
                <text class="mine-menu-txt" :class="y07Classes('mine-menu-txt')">我的动态</text>
                <text class="mine-menu-arrow" :class="y07Classes('mine-menu-arrow')">></text>
              </div>
              <div class="mine-menu-item" @click="testUserInfo" @tap="testUserInfo" :class="y07Classes('mine-menu-item')">
                <text class="mine-menu-txt" :class="y07Classes('mine-menu-txt')">验证登录状态</text>
                <text class="mine-menu-arrow" :class="y07Classes('mine-menu-arrow')">></text>
              </div>
            </div>
            
            <div class="mine-btns" :class="y07Classes('mine-btns')">
              <div class="mine-btn mine-btn-danger" @click="doLogout" @tap="doLogout" :class="y07Classes('mine-btn mine-btn-danger')">
                <text class="mine-btn-txt" :class="y07Classes('mine-btn-txt')">退出登录</text>
              </div>
            </div>
          </div>
        </div>
      </scroller>

      <scroller
        v-else
        class="scroll"
        scrollToBegin="false"
        loadmoreoffset="240"
        @loadmore="onMainLoadMore"
       :class="y07Classes('scroll')">
        <div v-if="tab === 'up_space' && currentUp" class="up-head" :class="y07Classes('up-head')">
          <image class="up-face" :src="currentUp.face" mode="aspectFill" :class="y07Classes('up-face')"></image>
          <div class="up-info" :class="y07Classes('up-info')">
            <text class="up-name" :class="y07Classes('up-name')">{{ currentUp.uname }}</text>
            <text class="up-mid" :class="y07Classes('up-mid')">UID: {{ currentUp.mid }}{{ currentUp.fans ? ' · ' + currentUp.fans : '' }}</text>
            <text v-if="currentUp.sign" class="up-sign" :class="y07Classes('up-sign')">{{ currentUp.sign }}</text>
          </div>
          <div class="up-back" @click="goSearchLanding" @tap="goSearchLanding" :class="y07Classes('up-back')">
            <text class="up-back-txt" :class="y07Classes('up-back-txt')">返回</text>
          </div>
        </div>

        <div v-if="tab === 'bangumi_eps' && currentBangumi" class="up-head" :class="y07Classes('up-head')">
          <div class="up-info" :class="y07Classes('up-info')">
            <text class="up-name" :class="y07Classes('up-name')">{{ currentBangumi.title }}</text>
            <text class="up-mid" :class="y07Classes('up-mid')">共 {{ currentBangumi.total_ep || videos.length }} 集</text>
          </div>
          <div class="up-back" @click="closeBangumi" @tap="closeBangumi" :class="y07Classes('up-back')">
            <text class="up-back-txt" :class="y07Classes('up-back-txt')">返回</text>
          </div>
        </div>

        <div v-if="tab === 'fav_videos' && currentFavFolder" class="up-head" :class="y07Classes('up-head')">
          <div class="up-info" :class="y07Classes('up-info')">
            <text class="up-name" :class="y07Classes('up-name')">{{ currentFavFolder.title }}</text>
            <text class="up-mid" :class="y07Classes('up-mid')">共 {{ currentFavFolder.media_count || 0 }} 个视频</text>
          </div>
          <div class="up-back" @click="goFav" @tap="goFav" :class="y07Classes('up-back')">
            <text class="up-back-txt" :class="y07Classes('up-back-txt')">返回</text>
          </div>
        </div>

        <div v-if="tab === 'collection' && currentCollection" class="up-head" :class="y07Classes('up-head')">
          <div class="up-info" :class="y07Classes('up-info')">
            <text class="up-name" :class="y07Classes('up-name')">{{ currentCollection.season_title }}</text>
            <text class="up-mid" :class="y07Classes('up-mid')">合集 · {{ currentCollection.ep_count || 0 }} 集</text>
          </div>
          <div class="up-back" @click="closeCollection" @tap="closeCollection" :class="y07Classes('up-back')">
            <text class="up-back-txt" :class="y07Classes('up-back-txt')">返回</text>
          </div>
        </div>

        <div v-if="tab === 'pages'" class="up-head" :class="y07Classes('up-head')">
          <div class="up-info" :class="y07Classes('up-info')">
            <text class="up-name" :class="y07Classes('up-name')">分P列表</text>
            <text class="up-mid" :class="y07Classes('up-mid')">共 {{ currentPages.length || 0 }} 个分P</text>
          </div>
          <div class="up-back" @click="closePages" @tap="closePages" :class="y07Classes('up-back')">
            <text class="up-back-txt" :class="y07Classes('up-back-txt')">返回</text>
          </div>
        </div>

        <div v-if="tab === 'search_result'" class="sr-head" :class="y07Classes('sr-head')">
          <text class="sr-kw" :class="y07Classes('sr-kw')">「{{ keyword }}」</text>
          <div class="up-back" @click="goSearchLanding" @tap="goSearchLanding" :class="y07Classes('up-back')">
            <text class="up-back-txt" :class="y07Classes('up-back-txt')">返回</text>
          </div>
        </div>

        <div v-if="tab !== 'pages' && videos.length === 0" class="empty" :class="y07Classes('empty')">
          <text class="empty-txt" :class="y07Classes('empty-txt')">{{ tipText }}</text>
        </div>

        <!-- 分P列表 -->
        <div v-if="tab === 'pages'" class="pages-list" :class="y07Classes('pages-list')">
          <div v-for="(p, pi) in currentPages" :key="pi" class="pg-item" @click="playBiliVideoAt(pi)" @tap="playBiliVideoAt(pi)" :class="y07Classes('pg-item')">
            <text class="pg-idx" :class="y07Classes('pg-idx')">P{{ p.page }}</text>
            <text class="pg-title" :class="y07Classes('pg-title')">{{ p.title }}</text>
            <text class="pg-dur" :class="y07Classes('pg-dur')">{{ formatDuration(p.duration) }}</text>
          </div>
          <div v-if="!currentPages.length" class="empty" :class="y07Classes('empty')">
            <text class="empty-txt" :class="y07Classes('empty-txt')">{{ tipText }}</text>
          </div>
        </div>

        <div v-if="tab !== 'pages'" v-for="(row, ri) in videoRows" :key="ri" class="vrow" :class="y07Classes('vrow')">
          <div v-for="(v, ci) in row" :key="ci" class="vc" :style="cardBoxStyle(ci)" @click="onCardClick(v)" @tap="onCardClick(v)" :class="y07Classes('vc')">
            <image v-if="v.is_user && getBiliCoverUrl(v, 'user')" class="vi-user" :src="getBiliCoverUrl(v, 'user')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'user')" :class="y07Classes('vi-user')"></image>
            <div v-else-if="v.is_user" class="vi-user vi-placeholder" :class="y07Classes('vi-user vi-placeholder')"><text class="vi-placeholder-txt" :class="y07Classes('vi-placeholder-txt')">暂无头像</text></div>
            <div v-else class="vi-box" :style="videoImgStyle" :class="y07Classes('vi-box')">
              <image v-if="v.is_local" class="vi" :src="v.localCover" resize="cover" mode="aspectFill" :class="y07Classes('vi')"></image>
              <image v-if="!v.is_local && getBiliCoverUrl(v, 'list')" class="vi" :src="getBiliCoverUrl(v, 'list')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'list')" :class="y07Classes('vi')"></image>
              <div v-else-if="!v.is_local" class="vi vi-placeholder" :class="y07Classes('vi vi-placeholder')"><text class="vi-placeholder-txt" :class="y07Classes('vi-placeholder-txt')">暂无封面</text></div>
              <div class="vi-shadow" :class="y07Classes('vi-shadow')"></div>
              <div class="vi-stats" :class="y07Classes('vi-stats')">
                <div class="vi-stat-item" :class="y07Classes('vi-stat-item')">
                  <image class="vi-stat-icon" :src="require('../../res/bilis/watch_count.png')" mode="aspectFit" :class="y07Classes('vi-stat-icon')"></image>
                  <text class="vi-stat-txt" :class="y07Classes('vi-stat-txt')">{{ v.is_local ? '本地' : formatPlay(v) }}</text>
                </div>
                <div v-if="!v.is_local && v.danmaku" class="vi-stat-item" :class="y07Classes('vi-stat-item')">
                  <image class="vi-stat-icon" :src="require('../../res/bilis/comment_count.png')" mode="aspectFit" :class="y07Classes('vi-stat-icon')"></image>
                  <text class="vi-stat-txt" :class="y07Classes('vi-stat-txt')">{{ formatNum(v.danmaku) }}</text>
                </div>
              </div>
            </div>
            <div class="vb" :class="y07Classes('vb')">
              <text class="vt" :class="y07Classes('vt')">{{ v.title }}</text>
              <text class="va" :class="y07Classes('va')">{{ v.author || '' }}</text>
            </div>
          </div>
          <div v-if="isY07Portrait && row.length === 1" class="vc vph" :class="y07Classes('vc vph')" :style="cardBoxStyle(1)"></div>
          <div v-if="!isY07Portrait && row.length <= 3" class="vc vph" :class="y07Classes('vc vph')" :style="cardBoxStyle(row.length)"></div>
          <div v-if="!isY07Portrait && row.length <= 2" class="vc vph" :class="y07Classes('vc vph')" :style="cardBoxStyle(row.length + 1)"></div>
          <div v-if="!isY07Portrait && row.length <= 1" class="vc vph" :class="y07Classes('vc vph')" :style="cardBoxStyle(row.length + 2)"></div>
        </div>

        <div v-if="tab !== 'pages' && bottomLoadText" class="loadmore-bar" :class="y07Classes('loadmore-bar')">
          <text class="loadmore-txt" :class="y07Classes('loadmore-txt')">{{ bottomLoadText }}</text>
        </div>
      </scroller>
    </div>

    <!-- 视频详情弹窗（全屏：左列信息+按钮，右列滚动评论区） -->
    <div v-if="showModal && !inlinePlayerFullscreen" class="ov" :class="y07Classes('ov')">
      <div class="pn pn-full" :style="detailPanelStyle" :class="y07Classes('pn pn-full')">
        <scroller class="dt-left" :style="detailLeftStyle" scroll-direction="vertical" show-scrollbar="true" :scrollable="!inlinePlayerFullscreen" :scrollEventInterval="34" @scroll="onDetailLeftScroll" @scrollstart="onDetailLeftScrollStart" @scrollend="onDetailLeftScrollEnd" :class="y07Classes('dt-left')">
          <div class="dt-cover-wrap" :style="detailCoverStyle" @click="onDetailCoverActivate" :class="y07Classes('dt-cover-wrap')">
            <image v-if="!inlinePlayerHasFrame && detailCoverUrl" :key="detailCoverUrl" class="dt-cover-image" :style="detailCoverStyle" :src="detailCoverUrl" resize="contain" mode="aspectFit" @load="onDetailCoverLoad" @error="onDetailCoverError" :class="y07Classes('dt-cover-image')"></image>
            <div v-else-if="!inlinePlayerHasFrame && !detailCoverUrl" class="dt-cover-image cover-placeholder" :style="detailCoverStyle" :class="y07Classes('dt-cover-image cover-placeholder')"><text class="cover-placeholder-txt" :class="y07Classes('cover-placeholder-txt')">暂无封面</text></div>
            <div v-if="!inlinePlayerSession && detailCoverUrl && !detailCoverLoaded" class="dt-cover-pending" :style="detailCoverOverlayStyle" :class="y07Classes('dt-cover-pending')"><text class="dt-cover-pending-txt" :class="y07Classes('dt-cover-pending-txt')">封面加载中</text></div>
            <div v-if="(!inlinePlayerSession && inlinePlayerState !== 'resolving') || inlinePlayerState === 'ended'" class="bili-cover-play" :style="detailCoverOverlayStyle" :class="y07Classes('bili-cover-play')">
              <image class="bili-cover-play-image" :src="biliCoverPlayIcon" resize="contain" :class="y07Classes('bili-cover-play-image')"></image>
            </div>
            <!-- Falcon paints sibling native views in tree order and does not
                 reliably honor web-style z-index/alpha composition. Mount the
                 video Canvas after the cover layers so a decoded frame can
                 never remain hidden behind a stale cover node. -->
            <FalconVideoCanvasHost v-if="inlineFalconHostVisible" :key="inlineFalconHostRequest.hostToken" class="bili-inline-falcon-canvas" :generation="inlineFalconHostRequest.generation" :host-token="inlineFalconHostRequest.hostToken" :width="inlineFalconHostRequest.width" :height="inlineFalconHostRequest.height" :visible="true" :capture-move="false" :canvas-style="inlineFalconCanvasStyle" @ready="onInlineFalconReady" @first-frame="onInlineFalconFirstFrame" @error="onInlineFalconError" @surface-click="onInlineFalconClick" @surface-touch="onInlineFalconTouch" :class="y07Classes('bili-inline-falcon-canvas')"></FalconVideoCanvasHost>
            <div v-if="!inlinePlayerFullscreen && ((!inlinePlayerSession && inlinePlayerState === 'resolving') || (inlinePlayerSession && !inlinePlayerHoleVisible && inlinePlayerState !== 'ended' && !inlinePlayerHasFrame))" class="bili-cover-loading" :style="detailCoverLoadingStyle" :class="y07Classes('bili-cover-loading')"><text class="bili-cover-loading-txt" :class="y07Classes('bili-cover-loading-txt')">{{ inlinePlayerSession ? '加载视频中...' : '获取视频中...' }}</text></div>
            <!-- Falcon treats a full-size transparent sibling as a real paint
                 layer on X7. Keep every control as its own small overlay so
                 no invisible 300xN rectangle can cover the video Canvas. -->
            <div v-if="inlinePlayerSession && inlineFalconHostReady && !inlinePlayerFullscreen && inlineControlsVisible && inlinePlayerState !== 'ended'" class="bili-player-window-back bili-player-icon-btn" @touchstart="leaveInlinePlayerDetail" @click="leaveInlinePlayerDetail" :class="y07Classes('bili-player-window-back bili-player-icon-btn')"><image class="bili-player-back-icon" :src="inlineBackIcon" resize="contain" :class="y07Classes('bili-player-back-icon')"></image></div>
            <div v-if="inlinePlayerSession && inlineFalconHostReady && !inlinePlayerFullscreen && inlineControlsVisible && inlinePlayerState !== 'ended'" class="bili-window-play-float bili-player-icon-btn" @touchstart="toggleInlinePlayback(false)" @click="toggleInlinePlayback(false)" :class="y07Classes('bili-window-play-float bili-player-icon-btn')"><image class="bili-player-play-icon" :src="inlinePlayerState === 'playing' ? inlinePauseIcon : inlinePlayIcon" resize="contain" :class="y07Classes('bili-player-play-icon')"></image></div>
            <div v-if="inlinePlayerSession && inlineFalconHostReady && !inlinePlayerFullscreen && inlineControlsVisible && inlinePlayerState !== 'ended'" class="bili-window-progress-float" :style="inlineWindowProgressStyle" :class="y07Classes('bili-window-progress-float')">
              <div class="bili-window-time-row" :class="y07Classes('bili-window-time-row')"><text class="bili-window-time-pill" :class="y07Classes('bili-window-time-pill')">{{ formatInlinePlayerTime(inlinePlayerPosition) }}</text><text class="bili-window-time-pill" :class="y07Classes('bili-window-time-pill')">{{ formatInlinePlayerTime(inlinePlayerDuration) }}</text></div>
              <seekbar class="bili-window-seek" :min="0" :max="inlinePlayerDuration || 1" :value="inlinePlayerPosition" active-color="#FF6699" background-color="rgba(255,255,255,0.42)" :track-size="3" :handle-size="14" handle-color="#ffffff" @changing="onInlineSeekChanging" @change="onInlineSeekChange" :class="y07Classes('bili-window-seek')"></seekbar>
            </div>
            <div v-if="inlinePlayerSession && inlineFalconHostReady && !inlinePlayerFullscreen && inlineControlsVisible && inlinePlayerState !== 'ended'" class="bili-window-full-float bili-player-icon-btn" @touchstart="enterInlineFullscreen" @click="enterInlineFullscreen" :class="y07Classes('bili-window-full-float bili-player-icon-btn')">
              <div class="bili-fullscreen-icon" :class="y07Classes('bili-fullscreen-icon')"><div class="bili-fullscreen-corner bili-fullscreen-tl" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-tl')"></div><div class="bili-fullscreen-corner bili-fullscreen-tr" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-tr')"></div><div class="bili-fullscreen-corner bili-fullscreen-bl" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-bl')"></div><div class="bili-fullscreen-corner bili-fullscreen-br" :class="y07Classes('bili-fullscreen-corner bili-fullscreen-br')"></div></div>
            </div>
            <div v-if="inlinePlayerSession && !inlinePlayerFullscreen && inlineSwipeState.phase === 'swiping'" class="bili-player-swipe-preview bili-inline-preview-local" :class="y07Classes('bili-player-swipe-preview bili-inline-preview-local')">
              <text class="bili-player-swipe-arrow" :class="y07Classes('bili-player-swipe-arrow')">{{ inlineSwipeDelta >= 0 ? '▶▶' : '◀◀' }}</text>
              <text class="bili-player-swipe-delta" :class="y07Classes('bili-player-swipe-delta')">{{ inlineSwipeDelta >= 0 ? '+' : '' }}{{ Math.round(inlineSwipeDelta / 1000) }}秒</text>
              <text class="bili-player-swipe-time" :class="y07Classes('bili-player-swipe-time')">{{ formatInlinePlayerTime(inlineSwipeTarget) }} / {{ formatInlinePlayerTime(inlinePlayerDuration) }}</text>
            </div>
          </div>
          <div v-if="hasVideoOwner" class="dt-owner-row" :class="y07Classes('dt-owner-row')">
            <div class="dt-owner-identity" @click="onVideoOwnerClick" @tap="onVideoOwnerClick" :class="y07Classes('dt-owner-identity')">
              <image v-if="videoOwnerFaceUrl" class="dt-owner-avatar" :src="videoOwnerFaceUrl" mode="aspectFill" @error="onVideoOwnerAvatarError" :class="y07Classes('dt-owner-avatar')"></image>
              <div v-else class="dt-owner-avatar dt-owner-avatar-placeholder" :class="y07Classes('dt-owner-avatar dt-owner-avatar-placeholder')"><text class="dt-owner-avatar-txt" :class="y07Classes('dt-owner-avatar-txt')">{{ videoOwnerInitial }}</text></div>
              <text class="dt-owner-name" :class="y07Classes('dt-owner-name')">{{ videoOwnerName }}</text>
            </div>
            <div v-if="isLoggedIn && videoOwnerMid" class="dt-follow-btn" :class="{ 'dt-follow-btn-active': videoFollowed }" @click="actionFollow" @tap="actionFollow">
              <text class="dt-follow-btn-txt" :class="y07Classes('dt-follow-btn-txt')">{{ actionLocks.follow ? '处理中' : (videoFollowed ? '已关注' : '关注') }}</text>
            </div>
          </div>
          <text class="p-title p-title-l" :class="y07Classes('p-title p-title-l')">{{ currentVideo.title }}</text>
          <text class="p-meta p-meta-s" :class="y07Classes('p-meta p-meta-s')">{{ currentVideo.author }} · {{ currentVideo.bvid }} · {{ formatNum(currentVideo.play) }}</text>
          <div class="p-btns" :class="y07Classes('p-btns')">
            <div class="pb pb-g" @click="onBackgroundListenClick" @tap="onBackgroundListenClick" :class="y07Classes('pb pb-g')">
              <text class="pb-t" :class="y07Classes('pb-t')">{{ backgroundListenButtonText() }}</text>
            </div>
            <div v-if="!currentVideo.is_local" class="pb pb-b" @click="onDownloadClick" @tap="onDownloadClick" :class="y07Classes('pb pb-b')">
              <text class="pb-t" :class="y07Classes('pb-t')">下载</text>
            </div>
            <div v-if="currentVideo.is_local" class="pb pb-r" @click="onDeleteLocal" @tap="onDeleteLocal" :class="y07Classes('pb pb-r')">
              <text class="pb-t" :class="y07Classes('pb-t')">删除</text>
            </div>
            <div class="pb pb-g" @click="closeVideoModal" @tap="closeVideoModal" :class="y07Classes('pb pb-g')">
              <text class="pb-t" :class="y07Classes('pb-t')">关闭</text>
            </div>
          </div>
          <div class="p-btns" style="margin-top: 4px;" :class="y07Classes('p-btns')">
            <div v-if="!currentVideo.is_local && currentVideo.bvid" class="pb pb-b" @click="onCollectionBtnClick" @tap="onCollectionBtnClick" :class="y07Classes('pb pb-b')">
              <text class="pb-t" :class="y07Classes('pb-t')">合集</text>
            </div>
            <div v-if="!currentVideo.is_local && currentVideo.bvid" class="pb pb-b" @click="onPagesBtnClick" @tap="onPagesBtnClick" :class="y07Classes('pb pb-b')">
              <text class="pb-t" :class="y07Classes('pb-t')">分P</text>
            </div>
            <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionLike" @tap="actionLike" :class="y07Classes('pb pb-g')">
              <text class="pb-t" :class="y07Classes('pb-t')">{{ videoLikeLoading ? '处理中' : (videoLiked ? '取消赞' : '点赞') }}</text>
            </div>
            <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionCoin" @tap="actionCoin" :class="y07Classes('pb pb-g')">
              <text class="pb-t" :class="y07Classes('pb-t')">{{ actionLocks.coin ? '处理中' : '投币' }}</text>
            </div>
            <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionTriple" @tap="actionTriple" :class="y07Classes('pb pb-g')">
              <text class="pb-t" :class="y07Classes('pb-t')">{{ actionLocks.triple ? '处理中' : '三连' }}</text>
            </div>
            <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionFavorite" @tap="actionFavorite" :class="y07Classes('pb pb-g')">
              <text class="pb-t" :class="y07Classes('pb-t')">{{ actionLocks.favorite ? '处理中' : '收藏' }}</text>
            </div>
          </div>
          <div v-if="videoUrl" class="p-url" :class="y07Classes('p-url')">
            <text class="p-url-t" :class="y07Classes('p-url-t')">{{ sanitizeUrl(videoUrl) }}</text>
          </div>
          <div class="dt-left-bottom-space" :class="y07Classes('dt-left-bottom-space')"></div>
        </scroller>
        <div class="dt-right" :class="y07Classes('dt-right')">
          <div class="cm-head" :class="y07Classes('cm-head')">
            <text class="cm-head-title" :class="y07Classes('cm-head-title')">评论</text>
            <div class="cm-mode cm-mode-a" :style="commentsMode === 3 ? modeActiveStyle() : {}" @click="switchCommentsMode(3)" @tap="switchCommentsMode(3)" :class="y07Classes('cm-mode cm-mode-a')">
              <text class="cm-mode-txt" :style="commentsMode === 3 ? { color: '#FF6699' } : {}" :class="y07Classes('cm-mode-txt')">热度</text>
            </div>
            <div class="cm-mode" :style="commentsMode === 2 ? modeActiveStyle() : {}" @click="switchCommentsMode(2)" @tap="switchCommentsMode(2)" :class="y07Classes('cm-mode')">
              <text class="cm-mode-txt" :style="commentsMode === 2 ? { color: '#FF6699' } : {}" :class="y07Classes('cm-mode-txt')">最新</text>
            </div>
            <div class="cm-close" @click="closeVideoModal" @tap="closeVideoModal" :class="y07Classes('cm-close')">
              <text class="cm-close-txt" :class="y07Classes('cm-close-txt')">关闭</text>
            </div>
          </div>
          <div v-if="commentsMsg" class="cm-tip" :class="y07Classes('cm-tip')">
            <text class="cm-tip-txt" :class="y07Classes('cm-tip-txt')">{{ commentsMsg }}</text>
          </div>
          <scroller class="cm-scroll" scroll-direction="vertical" :class="y07Classes('cm-scroll')">
            <div v-for="c in commentsTop" class="cm-item" :class="y07Classes('cm-item')">
              <div class="cm-row" :class="y07Classes('cm-row')">
                <image class="cm-avatar" :src="c.avatar" :class="y07Classes('cm-avatar')"></image>
                <div class="cm-body" :class="y07Classes('cm-body')">
                  <div class="cm-meta" :class="y07Classes('cm-meta')">
                    <text class="cm-uname cm-uname-top" :class="y07Classes('cm-uname cm-uname-top')">【置顶】{{ c.uname }}</text>
                    <text class="cm-time" :class="y07Classes('cm-time')">{{ c.timeText }}</text>
                  </div>
                  <text class="cm-msg" :class="y07Classes('cm-msg')">{{ c.message }}</text>
                  <div v-if="c.pictures && c.pictures.length" class="cm-pictures" :class="y07Classes('cm-pictures')">
                    <image v-for="pic in c.pictures" class="cm-picture" :src="getCommentImageUrl(pic.url, 'thumb')" mode="aspectFit" @click="openCommentImage(pic, 'click')" @tap="openCommentImage(pic, 'tap')" @touchstart="onCommentImageTouch('down', pic, $event)" @touchmove="onCommentImageTouch('move', pic, $event)" @touchend="onCommentImageTouch('up', pic, $event)" @touchcancel="onCommentImageTouch('cancel', pic, $event)" :class="y07Classes('cm-picture')"></image>
                  </div>
                  <div class="cm-sub" :class="y07Classes('cm-sub')">
                    <text class="cm-like" @click="likeComment(c)" @tap="likeComment(c)" :class="y07Classes('cm-like')">赞 {{ c.likeText }}</text>
                  </div>
                </div>
              </div>
            </div>
            <div v-for="c in comments" class="cm-item" :class="y07Classes('cm-item')">
              <div class="cm-row" :class="y07Classes('cm-row')">
                <image class="cm-avatar" :src="c.avatar" :class="y07Classes('cm-avatar')"></image>
                <div class="cm-body" :class="y07Classes('cm-body')">
                  <div class="cm-meta" :class="y07Classes('cm-meta')">
                    <text class="cm-uname" :class="y07Classes('cm-uname')">{{ c.uname }}</text>
                    <text class="cm-time" :class="y07Classes('cm-time')">{{ c.timeText }}</text>
                  </div>
                  <text class="cm-msg" :class="y07Classes('cm-msg')">{{ c.message }}</text>
                  <div v-if="c.pictures && c.pictures.length" class="cm-pictures" :class="y07Classes('cm-pictures')">
                    <image v-for="pic in c.pictures" class="cm-picture" :src="getCommentImageUrl(pic.url, 'thumb')" mode="aspectFit" @click="openCommentImage(pic, 'click')" @tap="openCommentImage(pic, 'tap')" @touchstart="onCommentImageTouch('down', pic, $event)" @touchmove="onCommentImageTouch('move', pic, $event)" @touchend="onCommentImageTouch('up', pic, $event)" @touchcancel="onCommentImageTouch('cancel', pic, $event)" :class="y07Classes('cm-picture')"></image>
                  </div>
                  <div class="cm-sub" :class="y07Classes('cm-sub')">
                    <text class="cm-like" @click="likeComment(c)" @tap="likeComment(c)" :class="y07Classes('cm-like')">赞 {{ c.likeText }}</text>
                    <text v-if="c.rcount > 0" class="cm-rcount" :class="y07Classes('cm-rcount')">{{ c.rcount }} 回复</text>
                  </div>
                  <div v-if="c.replies && c.replies.length" class="cm-children" :class="y07Classes('cm-children')">
                    <div v-for="r in c.replies" class="cm-child" :class="y07Classes('cm-child')">
                      <text class="cm-child-txt" :class="y07Classes('cm-child-txt')">{{ r.uname }}：{{ r.message }}</text>
                      <text class="cm-child-like" @click="likeComment(r)" @tap="likeComment(r)" :class="y07Classes('cm-child-like')">赞 {{ r.likeText }}</text>
                      <div v-if="r.pictures && r.pictures.length" class="cm-child-pictures" :class="y07Classes('cm-child-pictures')">
                        <image v-for="pic in r.pictures" class="cm-child-picture" :src="getCommentImageUrl(pic.url, 'thumb')" mode="aspectFit" @click="openCommentImage(pic, 'click')" @tap="openCommentImage(pic, 'tap')" @touchstart="onCommentImageTouch('down', pic, $event)" @touchmove="onCommentImageTouch('move', pic, $event)" @touchend="onCommentImageTouch('up', pic, $event)" @touchcancel="onCommentImageTouch('cancel', pic, $event)" :class="y07Classes('cm-child-picture')"></image>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="commentsLoading" class="cm-foot" :class="y07Classes('cm-foot')">
              <text class="cm-foot-txt" :class="y07Classes('cm-foot-txt')">加载中...</text>
            </div>
            <div v-else-if="!commentsEnd" class="cm-foot cm-more" @click="loadComments(false)" @tap="loadComments(false)" :class="y07Classes('cm-foot cm-more')">
              <text class="cm-foot-txt cm-more-txt" :class="y07Classes('cm-foot-txt cm-more-txt')">加载更多</text>
            </div>
            <div v-else-if="comments.length > 0 || commentsTop.length > 0" class="cm-foot" :class="y07Classes('cm-foot')">
              <text class="cm-foot-txt" :class="y07Classes('cm-foot-txt')">已显示全部评论</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <div v-if="commentImageViewerUrl && !inlinePlayerFullscreen" class="comment-image-viewer" :style="inlineFullscreenStageStyle" :class="y07Classes('comment-image-viewer')">
      <div class="comment-image-viewer-backdrop" :style="inlineFullscreenStageStyle" @click="closeCommentImage('backdrop')" @tap="closeCommentImage('backdrop')" :class="y07Classes('comment-image-viewer-backdrop')"></div>
      <image v-if="!commentImageViewerError" :key="'comment-viewer-' + commentImageLoadGeneration" class="comment-image-viewer-img" :style="commentImageViewerStyle" :src="commentImageViewerUrl" resize="contain" mode="aspectFit" @load="onCommentImageViewerLoad" @error="onCommentImageViewerError" @click="acceptCommentViewerImage" @tap="acceptCommentViewerImage" :class="y07Classes('comment-image-viewer-img')"></image>
      <div v-else class="comment-image-viewer-error" :class="y07Classes('comment-image-viewer-error')"><text class="comment-image-viewer-error-txt" :class="y07Classes('comment-image-viewer-error-txt')">图片加载失败</text></div>
      <div class="comment-image-viewer-close" @click="closeCommentImage('button')" @tap="closeCommentImage('button')" :class="y07Classes('comment-image-viewer-close')">
        <text class="comment-image-viewer-close-txt" :class="y07Classes('comment-image-viewer-close-txt')">×</text>
      </div>
    </div>

    <!-- 登录弹窗 (已移除) -->
  </div>
</template>

<script>
import { BILI_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { isValidQrDataUrl, makeQrDataUrlAsync } from '../../res/qr_async.js';
import VideoPlayerSurface from '../../components/video/VideoSurface.vue';
import FalconVideoCanvasHost from '../../components/video/FalconVideoCanvasHost.vue';
import { calculateFalconDesignViewport, calculateSwipeSeek, containVideoRect, portraitPointToLandscape, swipeActivationThreshold } from '../../res/video_geometry.js';
import { isCvi, nativeTarget } from '../../res/version.js';
import brightnessNative from 'brightness';
import * as volumeNative from 'volume';

function pickNativeManager(source, names) {
  if (!source) return null;
  var candidates = [source, source.default];
  for (var c = 0; c < candidates.length; c++) {
    var candidateSource = candidates[c];
    if (!candidateSource) continue;
    for (var i = 0; i < names.length; i++) {
      if (candidateSource[names[i]]) {
        var exported = candidateSource[names[i]];
        try { return typeof exported === 'function' ? new exported() : exported; } catch (e) { return exported; }
      }
    }
  }
  try { return typeof source === 'function' ? new source() : source; } catch (e) { return source; }
}

function clampSystemPercent(value) {
  if (value === null || value === undefined || value === '') return null;
  var number = Math.round(Number(value));
  if (!isFinite(number)) return null;
  return Math.max(0, Math.min(100, number));
}

function nativePercent(value, keys) {
  if (value && typeof value === 'object') {
    var names = keys || [];
    for (var i = 0; i < names.length; i++) {
      if (value[names[i]] !== undefined) return clampSystemPercent(value[names[i]]);
    }
    if (value.data !== undefined) return nativePercent(value.data, keys);
  }
  return clampSystemPercent(value);
}

export default {
  components: { VideoPlayerSurface: VideoPlayerSurface, FalconVideoCanvasHost: FalconVideoCanvasHost },
  onShow: function () {
    markDesktopActivity(this, 'apps_bilis');
    if (this.restoreBackgroundAudioState) this.restoreBackgroundAudioState();
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_bilis');
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_bilis');
    if (this.cleanupInlineSystemControls) this.cleanupInlineSystemControls();
    if (this.stopPolling) this.stopPolling();
    if (this.closeCommentImage) this.closeCommentImage('unload');
  },
  data: function () {
    return {
      isY07Portrait: nativeTarget === 'y07',
      bridge: null, Fetch: null, Dbase: null, filesBridge: null,
      shell: null,
      baseUrl: BILI_API_URL,
      localBase: '/userdisk/Favorite/bili',
      keyword: '', videos: [], isLoading: false,
      tipText: '...', tab: 'hot',
      showModal: false, currentVideo: {}, videoUrl: '',
      videoLiked: false,
      videoLikeLoading: false,
      videoFollowed: false,
      currentVideoOwner: {},
      ownerLoadGeneration: 0,
      actionLocks: { like: false, coin: false, triple: false, favorite: false, follow: false },
      // ★ 评论区（内嵌于详情弹窗右列）
      commentsMode: 3,
      commentsOid: 0,
      comments: [],
      commentsTop: [],
      commentsNext: 0,
      commentsEnd: false,
      commentsLoading: false,
      commentsMsg: '',
      commentsGeneration: 0,
      commentImageViewerUrl: '',
      commentImageViewerError: false,
      commentImageViewerNaturalWidth: 0,
      commentImageViewerNaturalHeight: 0,
      commentImageEventKey: '',
      commentImageEventAt: 0,
      commentImageTouchState: null,
      commentImageSuppressUntil: 0,
      commentImageLoadGeneration: 0,
      coverFailures: {},
      detailCoverSnapshot: '',
      detailCoverFallback: '',
      detailCoverRetryCount: 0,
      detailCoverLoaded: false,
      detailCoverWidth: 300,
      detailCoverHeight: 169,
      inlinePlayerSession: null,
      inlineFalconHostRequest: null,
      inlineFalconHostReady: false,
      inlinePlayerHasFrame: false,
      inlinePlayerState: 'idle',
      inlineNativeScrollHidden: false,
      inlinePauseIcon: require('../../res/video/bf.png'),
      inlinePlayIcon: require('../../res/video/play.png'),
      inlineBackIcon: require('../../res/video/back.png'),
      biliCoverPlayIcon: require('../../res/bilis/bili_tv_play.png'),
      inlinePlayerGeneration: 0,
      inlineCoverEventAt: 0,
      inlinePlayerFirstFrameAt: 0,
      inlinePostFramePointerReady: false,
      detailOpenedAt: 0,
      inlinePlayerFullscreen: false,
      inlineControlsVisible: true,
      inlineFullscreenControlsMounted: false,
      inlinePlayerPosition: 0,
      inlinePlayerDuration: 1,
      inlineSurfaceGestureAt: 0,
      inlineSurfaceGestureTimer: null,
      inlineSurfacePrimaryType: '',
      inlineControlsTimer: null,
      inlineProgressTimer: null,
      inlineControlKey: '',
      inlineControlAt: 0,
      inlineFullscreenTransitionAt: 0,
      inlineFullscreenTransitionTarget: '',
      inlineRenderGeometry: null,
      inlineSwipeState: { phase: 'idle' },
      inlineSwipeTarget: 0,
      inlineSwipeDelta: 0,
      inlineLastPointerAt: 0,
      inlineLastPointerSource: '',
      inlineDomPointerId: 1,
      inlineDomControlPointerIgnored: false,
      inlinePendingSeekLog: null,
      inlineBrightnessManager: null,
      inlineVolumeManager: null,
      inlineBrightnessValue: null,
      inlineVolumeValue: null,
      inlineSystemGestureKind: '',
      inlineSystemGestureValue: 0,
      inlineSystemGestureLastApplyAt: 0,
      inlineVolumeSignal: null,
      inlineVolumeSignalHandler: null,
      inlineDanmakuEnabled: true,
      inlineDanmakuMode: 'full',
      inlineDanmakuBackend: 'dom',
      inlineDanmakuError: '',
      inlineRotationGeneration: 0,
      inlineRotationLocked: false,
      inlineRotationFullscreen: false,
      detailScrollOffsetY: 0,
      detailScrollRawOffsetY: 0,
      detailScrollCommittedOffsetY: 0,
      detailScrollTimer: null,
      detailScrollPending: false,
      detailScrollUpdateCount: 0,
      detailScrollCoalescedCount: 0,
      isLoggedIn: false,
      credentials: null, userInfo: {}, debugInfo: '',
      qrLoading: false, qrBase64: '', qrKey: '', qrError: '',
      qrStatusText: '', qrStatusColor: '#636366', pollTimer: null,
      pollGeneration: 0, pollInFlight: false, loginVerifyState: 'idle',
      freshIdx: 1, followOffset: '', followPage: 1,
      searchType: 'video', searchHistory: [],
      currentUp: null,
      // ★ 分P列表
      currentPages: [],
      prevTabBeforePages: '',
      prevVideosBeforePages: [],
      pendingPageIndex: 0,
      // ★ 播放器回调监听
      playerEventHandler: null,
      videoPlayer: null,
      audioInfoTimer: null,
      bgAudioPlaying: false,
      bgAudioPaused: false,
      bgAudioPosition: 0,
      bgAudioDuration: 0,
      bgNowPlaying: {},
      bgStateCache: '',
      pendingRelatedVideo: null,
      pendingRelatedTry: 0,
      pendingRelatedTimer: null,
      screenWidth: 0,
      screenHeight: 0,
      screenPlatform: 'unknown',
      uiViewportWidth: 0,
      uiViewportHeight: 0,
      cardWidth: 0,
      cardImgHeight: 130,
      recommendNoMore: false,
      recommendAutoRetry: 0,
      // 收藏夹
      favFolders: [],
      currentFavFolder: null,
      // 合集
      currentCollection: null,
      prevTabBeforeCollection: '',
      prevVideosBeforeCollection: [],

      hotLoadLimit: 20,

      pageMap: {
        search_result: { page: 1, hasMore: true },
        up_space:      { page: 1, hasMore: true },
        fav_videos:    { page: 1, hasMore: true },
        collection:    { page: 1, hasMore: true },
        feed:          { page: 1, hasMore: true, offset: '' },
        history:       { page: 1, hasMore: true, max: 0, view_at: 0 },
      },
      listNoMore: false,

      // 番剧
      currentBangumi: null,
      prevTabBeforeBangumi: '',
      prevVideosBeforeBangumi: [],

      showCover: true,
      coverOpacity: 1,
      iconScale: 0.5,
      localVideosLoadGeneration: 0,
      initialContentStarted: false,
      initialContentTimer: null,
      initialContentAttempt: 0,
    };
  },
  computed: {
    videoRows: function () {
      var rows = [];
      var columns = this.isY07Portrait ? 2 : 4;
      for (var i = 0; i < this.videos.length; i += columns) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) row.push(this.videos[i + 1]);
        if (columns > 2 && i + 2 < this.videos.length) row.push(this.videos[i + 2]);
        if (columns > 3 && i + 3 < this.videos.length) row.push(this.videos[i + 3]);
        rows.push(row);
      }
      return rows;
    },
    loginChar: function () {
      if (this.isLoggedIn && this.userInfo && this.userInfo.uname) return this.userInfo.uname.substring(0, 1);
      return '登';
    },
    loginBtnStyle: function () { return { backgroundColor: this.isLoggedIn ? '#ffffff' : '#2c2c2e' }; },
    loginTxtStyle: function () { return { color: this.isLoggedIn ? '#000000' : '#636366' }; },
    hasUpMid: function () {
      var v = this.currentVideo;
      return v && !v.is_local && (this.videoOwnerMid || v.author_mid || v.mid);
    },
    videoImgStyle: function () {
      var h = Number(this.cardImgHeight) || 130;
      return { height: h + 'px' };
    },
    detailCoverUrl: function () {
      if (this.currentVideo && this.currentVideo.is_local && this.currentVideo.localCover) return this.currentVideo.localCover;
      if (this.detailCoverRetryCount >= 2) return '';
      return this.detailCoverSnapshot || this.getBiliCoverUrl(this.currentVideo, 'detail');
    },
    detailCoverStyle: function () {
      return {
        width: (Number(this.detailCoverWidth) || 300) + 'px',
        height: (Number(this.detailCoverHeight) || 169) + 'px',
        backgroundColor: this.inlinePlayerHoleVisible ? 'transparent' : '#000000'
      };
    },
    detailCoverOverlayStyle: function () {
      return {
        width: (Number(this.detailCoverWidth) || 300) + 'px',
        height: (Number(this.detailCoverHeight) || 169) + 'px',
        backgroundColor: 'transparent'
      };
    },
    detailCoverLoadingStyle: function () {
      var coverWidth = Number(this.detailCoverWidth) || 300;
      var coverHeight = Number(this.detailCoverHeight) || 169;
      var width = Math.min(132, Math.max(100, coverWidth - 32));
      var height = 32;
      return {
        left: Math.max(0, Math.round((coverWidth - width) / 2)) + 'px',
        top: Math.max(0, Math.round((coverHeight - height) / 2)) + 'px',
        width: width + 'px',
        height: height + 'px',
        backgroundColor: 'rgba(0,0,0,0.48)'
      };
    },
    detailPanelStyle: function () {
      return {
        width: this.fullscreenLogicalWidth + 'px',
        height: this.fullscreenLogicalHeight + 'px'
      };
    },
    detailLeftStyle: function () {
      if (this.isY07Portrait) return { width: this.fullscreenLogicalWidth + 'px' };
      return { width: Math.max(220, (Number(this.detailCoverWidth) || 300) + 20) + 'px' };
    },
    inlinePlayerRect: function () {
      var insetLeft = this.isY07Portrait ? 42 : 10;
      var insetTop = this.isY07Portrait ? 83 : 10;
      var scrolledTop = insetTop - Math.max(0, Number(this.detailScrollOffsetY) || 0);
      return { left: insetLeft, top: scrolledTop, width: Number(this.detailCoverWidth) || 300, height: Number(this.detailCoverHeight) || 169 };
    },
    inlinePlayerLocksScroll: function () {
      return !!this.inlinePlayerFullscreen;
    },
    inlinePlayerHoleVisible: function () {
      var rect = this.inlinePlayerRect;
      var inViewport = this.inlinePlayerFullscreen || (Number(rect.top) + Number(rect.height) > 0 && Number(rect.top) < this.fullscreenLogicalHeight);
      return !!this.inlinePlayerSession && !this.inlineNativeScrollHidden && !!this.inlinePlayerHasFrame && inViewport &&
        ['playing', 'paused'].indexOf(this.inlinePlayerState) >= 0;
    },
    inlineFalconHostVisible: function () {
      var request = this.inlineFalconHostRequest;
      return !!(request && this.inlinePlayerSession && !this.inlinePlayerFullscreen &&
        Number(request.generation) === Number(this.inlinePlayerSession.generation));
    },
    inlineFalconCanvasStyle: function () {
      return {
        // Device-proven CanvasView::postFrame only repaints a Canvas that
        // participates in Falcon's normal layout tree. Keep the video Canvas
        // in flow; cover/loading/control siblings remain absolutely overlaid.
        position: 'relative',
        width: (Number(this.detailCoverWidth) || 300) + 'px',
        height: (Number(this.detailCoverHeight) || 169) + 'px',
        // Falcon's native CanvasView does not reliably repaint when a Vue
        // opacity transition changes it from 0 to 1. Keep the native view
        // visible from construction and place the cover/loading layers above
        // it until the first decoded frame is confirmed instead.
        opacity: 1,
        backgroundColor: '#000000'
      };
    },
    inlinePlayerVisibleRect: function () {
      var geometry = this.inlineRenderGeometry;
      var expectedFullscreen = !!this.inlinePlayerFullscreen;
      var geometryFullscreen = geometry && geometry.logicalTarget && Number(geometry.logicalTarget.width) > 500;
      if (!expectedFullscreen) {
        var target = this.inlinePlayerRect;
        var local = geometry && geometry.logicalVisibleLocal;
        if (local) {
          return {
            left: Number(target.left) + (Number(local.left) || 0),
            top: Number(target.top) + (Number(local.top) || 0),
            width: Math.max(1, Number(local.width) || Number(target.width) || 1),
            height: Math.max(1, Number(local.height) || Number(target.height) || 1)
          };
        }
        return target;
      }
      if (geometry && geometry.logicalVisible && expectedFullscreen === geometryFullscreen && Number(geometry.sessionGeneration) === Number(this.inlinePlayerSession && this.inlinePlayerSession.generation)) {
        return geometry.logicalVisible;
      }
      if (this.inlinePlayerFullscreen) return this.inlineFullscreenContentRect;
      return this.inlinePlayerRect;
    },
    inlineVideoHoleStyles: function () {
      // Mount the page-owned hole as soon as the native surface session starts.
      // Waiting for getInfo() to report a duration/position creates a deadlock
      // on Falcon: the first KMS frame exists, but the opaque UI plane still
      // hides it, so users observe audio with a permanently black cover area.
      // S6 draws directly to the framebuffer and does not support Falcon
      // holes. X7 needs a root-owned hole in both inline and fullscreen mode.
      if (isCvi || !this.inlinePlayerSession || this.inlineNativeScrollHidden) return [];
      var targetRect = this.inlinePlayerRect;
      var inViewport = this.inlinePlayerFullscreen || (Number(targetRect.top) + Number(targetRect.height) > 0 && Number(targetRect.top) < this.fullscreenLogicalHeight);
      if (!inViewport) return [];
      var full = !!this.inlinePlayerFullscreen;
      var visibleRect = this.inlinePlayerVisibleRect;
      var left = Number(visibleRect.left) || 0;
      var top = Number(visibleRect.top) || 0;
      var width = Math.max(1, Number(visibleRect.width) || 1);
      var height = Math.max(1, Number(visibleRect.height) || 1);
      var makeHole = function (x, y, w, h) {
        return {
          position: 'fixed', left: x + 'px', top: y + 'px',
          width: Math.max(1, w) + 'px', height: Math.max(1, h) + 'px', zIndex: 10010
        };
      };
      if (!this.inlineControlsVisible) return [makeHole(left, top, width, height)];
      if (full) {
        // Fullscreen top and bottom bars are opaque and remain outside the
        // hole so every control receives touch directly.
        var visibleTop = Math.max(top, 54);
        var visibleBottom = Math.min(top + height, this.fullscreenLogicalHeight - 54);
        return visibleBottom > visibleTop ? [makeHole(left, visibleTop, width, visibleBottom - visibleTop)] : [];
      }
      // Falcon punches every UI pixel covered by a hole, regardless of Vue
      // z-index. Subtract only the small floating controls so they stay
      // clickable without restoring the old full-width black bar.
      var pieces = [{ left: left, top: top, right: left + width, bottom: top + height }];
      var excluded = [
        { left: left + 6, top: top + 6, right: Math.min(left + width, left + 42), bottom: Math.min(top + height, top + 42) },
        { left: left + 8, top: Math.max(top, top + height - 44), right: Math.min(left + width, left + 44), bottom: top + height - 8 },
        { left: left + 52, top: Math.max(top, top + height - 30), right: Math.max(left + 52, left + width - 52), bottom: top + height - 6 },
        { left: left + 52, top: Math.max(top, top + height - 46), right: Math.min(left + width, left + 94), bottom: top + height - 30 },
        { left: Math.max(left, left + width - 94), top: Math.max(top, top + height - 46), right: left + width - 52, bottom: top + height - 30 },
        { left: Math.max(left, left + width - 44), top: Math.max(top, top + height - 44), right: left + width - 8, bottom: top + height - 8 }
      ];
      excluded.forEach(function (cut) {
        var next = [];
        pieces.forEach(function (p) {
          var ix1 = Math.max(p.left, cut.left), iy1 = Math.max(p.top, cut.top);
          var ix2 = Math.min(p.right, cut.right), iy2 = Math.min(p.bottom, cut.bottom);
          if (ix2 <= ix1 || iy2 <= iy1) { next.push(p); return; }
          if (p.top < iy1) next.push({ left: p.left, top: p.top, right: p.right, bottom: iy1 });
          if (iy2 < p.bottom) next.push({ left: p.left, top: iy2, right: p.right, bottom: p.bottom });
          if (p.left < ix1) next.push({ left: p.left, top: iy1, right: ix1, bottom: iy2 });
          if (ix2 < p.right) next.push({ left: ix2, top: iy1, right: p.right, bottom: iy2 });
        });
        pieces = next;
      });
      return pieces.filter(function (p) { return p.right - p.left >= 1 && p.bottom - p.top >= 1; })
        .map(function (p) { return makeHole(p.left, p.top, p.right - p.left, p.bottom - p.top); });
    },
    inlineFullscreenContentRect: function () {
      var geometry = this.inlineRenderGeometry;
      var geometryFullscreen = geometry && geometry.logicalTarget && Number(geometry.logicalTarget.width) > 500;
      if (geometry && geometry.logicalVisible && geometryFullscreen && Number(geometry.sessionGeneration) === Number(this.inlinePlayerSession && this.inlinePlayerSession.generation)) {
        return geometry.logicalVisible;
      }
      var sourceWidth = Math.max(1, Number(this.detailCoverWidth) || 300);
      var sourceHeight = Math.max(1, Number(this.detailCoverHeight) || 169);
      var sourceAspect = sourceWidth / sourceHeight;
      var targetWidth = this.fullscreenLogicalWidth;
      var targetHeight = this.fullscreenLogicalHeight;
      var width = targetWidth;
      var height = Math.round(width / sourceAspect);
      if (height > targetHeight) {
        height = targetHeight;
        width = Math.round(height * sourceAspect);
      }
      return {
        left: Math.max(0, Math.floor((targetWidth - width) / 2)),
        top: Math.max(0, Math.floor((targetHeight - height) / 2)),
        width: Math.max(1, width),
        height: Math.max(1, height)
      };
    },
    inlineInteractionStyle: function () {
      if (this.inlinePlayerFullscreen) {
        var style = { position: 'fixed', top: '0px', left: '0px', width: this.fullscreenLogicalWidth + 'px', height: this.fullscreenLogicalHeight + 'px', zIndex: 30020 };
        if (this.isY07Portrait) {
          style.transformOrigin = '0px 0px';
          style.transform = 'translateX(' + this.fullscreenLogicalHeight + 'px) rotate(90deg)';
        }
        return style;
      }
      return {
        position: 'fixed', top: this.inlinePlayerRect.top + 'px', left: this.inlinePlayerRect.left + 'px',
        width: (Number(this.detailCoverWidth) || 300) + 'px',
        height: (Number(this.detailCoverHeight) || 169) + 'px', zIndex: 10020
      };
    },
    fullscreenLogicalWidth: function () {
      var width = Math.max(1, Number(this.uiViewportWidth) || Number(this.screenWidth) || 960);
      var height = Math.max(1, Number(this.uiViewportHeight) || Number(this.screenHeight) || 266);
      return this.isY07Portrait && this.inlinePlayerFullscreen ? Math.max(width, height) : width;
    },
    fullscreenLogicalHeight: function () {
      var width = Math.max(1, Number(this.uiViewportWidth) || Number(this.screenWidth) || 960);
      var height = Math.max(1, Number(this.uiViewportHeight) || Number(this.screenHeight) || 266);
      return this.isY07Portrait && this.inlinePlayerFullscreen ? Math.min(width, height) : height;
    },
    inlineDanmakuLabel: function () {
      if (this.inlineDanmakuBackend === 'unsupported') return '弹幕不可用';
      if (this.inlineDanmakuMode === 'half') return '弹幕半屏';
      if (this.inlineDanmakuMode === 'full') return '弹幕全屏';
      return '弹幕关';
    },
    inlineDanmakuButtonStyle: function () {
      return this.inlineDanmakuMode !== 'off' && this.inlineDanmakuBackend !== 'unsupported' ? { backgroundColor: 'rgba(255,102,153,0.32)' } : {};
    },
    inlineFullscreenStageStyle: function () {
      return { width: this.fullscreenLogicalWidth + 'px', height: this.fullscreenLogicalHeight + 'px' };
    },
    inlineFullscreenLoadingStyle: function () {
      var rect = this.inlinePlayerVisibleRect || { left: 0, top: 0, width: this.fullscreenLogicalWidth, height: this.fullscreenLogicalHeight };
      var style = {
        left: Math.max(0, Number(rect.left) || 0) + 'px',
        top: Math.max(0, Number(rect.top) || 0) + 'px',
        width: Math.max(1, Number(rect.width) || this.fullscreenLogicalWidth) + 'px',
        height: Math.max(1, Number(rect.height) || this.fullscreenLogicalHeight) + 'px'
      };
      if (this.isY07Portrait && this.inlinePlayerFullscreen) {
        style.transformOrigin = '0px 0px';
        style.transform = 'translateX(' + this.fullscreenLogicalHeight + 'px) rotate(90deg)';
      }
      return style;
    },
    inlineFullscreenBarStyle: function () {
      return { width: this.fullscreenLogicalWidth + 'px', height: (this.isY07Portrait ? 146 : 54) + 'px' };
    },
    inlineFullscreenBarContentStyle: function () {
      if (this.isY07Portrait) return { left: '83px', width: Math.max(1, this.fullscreenLogicalWidth - 166) + 'px', height: '146px' };
      return { width: Math.max(1, this.fullscreenLogicalWidth - 16) + 'px' };
    },
    inlineWindowProgressStyle: function () {
      return { width: Math.max(1, (Number(this.detailCoverWidth) || 300) - 104) + 'px' };
    },
    commentImageViewerStyle: function () {
      var safeX = this.isY07Portrait ? 42 : 16;
      var safeY = this.isY07Portrait ? 83 : 12;
      var availableWidth = Math.max(1, this.fullscreenLogicalWidth - safeX * 2);
      var availableHeight = Math.max(1, this.fullscreenLogicalHeight - safeY * 2);
      var naturalWidth = Number(this.commentImageViewerNaturalWidth) || 0;
      var naturalHeight = Number(this.commentImageViewerNaturalHeight) || 0;
      var fitted = containVideoRect({ left: safeX, top: safeY, width: availableWidth, height: availableHeight }, naturalWidth, naturalHeight, 1, 1);
      return {
        width: fitted.width + 'px',
        height: fitted.height + 'px',
        left: fitted.left + 'px',
        top: fitted.top + 'px'
      };
    },
    hasVideoOwner: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      if (v.is_local) return false;
      return !!(owner.mid || owner.name || owner.uname || owner.face || v.author_mid || v.mid || v.author || v.author_face || v.face);
    },
    videoOwnerMid: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      return String(owner.mid || v.author_mid || v.mid || '');
    },
    videoOwnerName: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      return String(owner.name || owner.uname || v.author || 'UP主');
    },
    videoOwnerFaceUrl: function () {
      var owner = this.currentVideoOwner || {};
      var v = this.currentVideo || {};
      var item = { mid: owner.mid || v.author_mid || v.mid || '', cover: owner.face || v.author_face || v.face || '' };
      return this.getBiliCoverUrl(item, 'owner');
    },
    videoOwnerInitial: function () {
      var name = this.videoOwnerName;
      return name ? name.substring(0, 1) : '?';
    },
    recommendLoadText: function () {
      if (this.tab !== 'rcmd' || this.videos.length === 0) return '';
      if (this.isLoading) return '加载更多推荐中...';
      if (this.recommendNoMore) return '没有更多推荐了';
      return '继续下滑自动加载更多推荐';
    },
    bottomLoadText: function () {
      var t = this.tab;
      if (!['hot', 'rcmd', 'search_result', 'up_space', 'fav_videos', 'collection', 'bangumi_eps', 'feed', 'history'].includes(t)) return '';
      if (this.videos.length === 0) return '';
      if (this.isLoading) return '加载更多中...';
      if (t === 'rcmd' && this.recommendNoMore) return '没有更多推荐了';
      if (t !== 'rcmd' && this.listNoMore) return '— 到底了 —';
      return '继续下滑加载更多';
    }
  },
  mounted: function () {
    var self = this;
    this.initInlineSystemControls();
    
    // 启动动画逐渐隐藏 (提早执行，不等待 bridge 初始化)
    setTimeout(function() {
      self.iconScale = 1;
    }, 350); // 延迟0.3s (300ms + 原有50ms) 弹出图标

    setTimeout(function() {
      var fadeTimer = setInterval(function() {
        self.coverOpacity -= 0.05;
        if (self.coverOpacity <= 0) {
          clearInterval(fadeTimer);
          self.showCover = false;
        }
      }, 30);
    }, 700); // 相应地把罩子隐藏时间也往后推迟 (400ms + 300ms)

    setTimeout(function () {
      self.initBridge();
      // onShow can run before the native bridge is ready.  Consume a pending
      // related item again after Datas/Fetch have been initialized so a page
      // recreated by the runtime cannot silently lose the requested video.
      self.consumePendingRelated();
      self.tryPlayPendingRelated();
      self.loadDanmakuMode();
      self.restoreBackgroundAudioState();
      self.updateCardLayout();
      self.measureUiViewport();
      setTimeout(function () { self.startInitialContentLoad(0); }, 300);
    }, 600);
  },
  methods: {
    y07Classes: function (classNames) {
      if (!this.isY07Portrait) return '';
      return String(classNames || '').split(/\s+/).filter(Boolean).map(function (name) { return 'y07-' + name; }).join(' ');
    },
    onShow: function () {
      this.consumePendingRelated();
      this.tryPlayPendingRelated();
      if (!this.initialContentStarted && !this.initialContentTimer) this.startInitialContentLoad(this.initialContentAttempt || 0);
    },
    startInitialContentLoad: function (attempt) {
      if (this.initialContentStarted) return;
      if (this.initialContentTimer) {
        clearTimeout(this.initialContentTimer);
        this.initialContentTimer = null;
      }
      this.initialContentAttempt = Math.max(0, Number(attempt) || 0);
      this.initBridge();
      this.updateCardLayout();
      this.measureUiViewport();
      if (!this.Fetch || typeof this.Fetch.fetch !== 'function') {
        this.tipText = '正在初始化网络组件...';
        if (this.initialContentAttempt < 16) {
          var self = this;
          this.initialContentTimer = setTimeout(function () {
            self.initialContentTimer = null;
            self.startInitialContentLoad(self.initialContentAttempt + 1);
          }, 250);
        } else {
          this.tipText = '网络组件初始化失败，请返回后重试';
        }
        return;
      }
      this.initialContentStarted = true;
      this.loadCredentials();
      this.loadSearchHistory();
      if (this.isLoggedIn) { this.tab = 'rcmd'; this.getRecommend(); }
      else { this.tab = 'hot'; this.getHot(); }
    },

    normalizeBiliCoverUrl: function (value) {
      if (typeof value !== 'string') return '';
      var url = value.trim();
      if (!url) return '';
      if (url.indexOf('//') === 0) url = 'https:' + url;
      else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
      if (!/^https:\/\//i.test(url)) return '';
      return url;
    },
    buildBiliImageVariant: function (value, width) {
      var url = this.normalizeBiliCoverUrl(value);
      if (!url) return '';
      var targetWidth = Math.max(64, Math.min(1600, Math.floor(Number(width) || 600)));
      if (!/^https:\/\/i[0-9]+\.hdslb\.com\/bfs\//i.test(url)) return url;
      var slash = url.lastIndexOf('/');
      var at = url.indexOf('@', slash >= 0 ? slash : 0);
      if (at >= 0) url = url.substring(0, at);
      // Width-only resizing preserves the source aspect ratio.  The previous
      // `_1c` crop mode is interpreted inconsistently by older S6 image
      // decoders and could stretch or crop the first detail cover.
      return url + '@' + targetWidth + 'w.jpg';
    },
    biliImageWidthForLocation: function (location) {
      if (location === 'owner' || location === 'user') return 160;
      if (location === 'comment_thumb') return 360;
      if (location === 'comment_viewer') return 1280;
      return 600;
    },
    biliCoverKey: function (item, location) {
      var v = item || {};
      var identity = v.bvid || v.ep_id || v.media_id || v.mid || v.cover || '';
      return String(location || 'cover') + ':' + String(identity);
    },
    getBiliCoverUrl: function (item, location) {
      var v = item || {};
      var url = this.buildBiliImageVariant(v.cover || '', this.biliImageWidthForLocation(location));
      if (!url) return '';
      var key = this.biliCoverKey(v, location);
      var failed = this.coverFailures[key];
      return failed && failed.url === url ? '' : url;
    },
    onBiliCoverError: function (item, location) {
      var v = item || {};
      var url = this.buildBiliImageVariant(v.cover || '', this.biliImageWidthForLocation(location));
      if (!url) return;
      var next = {};
      var old = this.coverFailures || {};
      for (var k in old) {
        if (Object.prototype.hasOwnProperty.call(old, k)) next[k] = old[k];
      }
      var failureKey = this.biliCoverKey(v, location);
      next[failureKey] = { url: url, at: Date.now() };
      this.coverFailures = next;
      this.recordBiliImageLog('cover_error', location, url);
      var self = this;
      setTimeout(function () {
        var current = self.coverFailures && self.coverFailures[failureKey];
        if (!current || current.url !== url) return;
        var refreshed = {};
        var failures = self.coverFailures || {};
        for (var key in failures) {
          if (Object.prototype.hasOwnProperty.call(failures, key) && key !== failureKey) refreshed[key] = failures[key];
        }
        self.coverFailures = refreshed;
      }, 10000);
    },
    resetDetailCoverSize: function () {
      var width = 300;
      if (this.isY07Portrait) {
        width = Math.max(300, (Number(this.uiViewportWidth) || 936) - 84);
      } else if (isCvi) {
        var viewport = Math.max(1, Number(this.uiViewportWidth) || 960);
        width = Math.max(300, Math.min(450, Math.floor(viewport * 0.47) - 20));
      }
      this.detailCoverWidth = width;
      this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(width * 9 / 16));
    },
    clampDetailCoverHeight: function (height) {
      var candidate = Math.max(1, Math.round(Number(height) || 1));
      var width = Math.max(1, Number(this.detailCoverWidth) || 300);
      // Keep the requested fixed width while deriving height from the decoded
      // bitmap.  Falcon's image mode is not consistent across X7/S6, so a
      // forced 16:9 box visibly stretches non-16:9 covers on some runtimes.
      // The generous upper bound only rejects corrupt decoder dimensions.
      return Math.max(64, Math.min(candidate, Math.round(width * 1.5)));
    },
    detailCoverAspect: function (video) {
      var v = video || {};
      var dimension = v.dimension && typeof v.dimension === 'object' ? v.dimension : {};
      var width = Number(dimension.width || v.cover_width || v.pic_width || 0);
      var height = Number(dimension.height || v.cover_height || v.pic_height || 0);
      if (!(width > 0) || !(height > 0)) return 0;
      var aspect = height / width;
      return aspect > 0.1 && aspect < 4 ? aspect : 0;
    },
    prepareDetailCover: function (video) {
      var v = video || {};
      this.detailCoverRetryCount = 0;
      this.detailCoverLoaded = false;
      this.detailCoverSnapshot = v.is_local && v.localCover ? String(v.localCover) : this.buildBiliImageVariant(v.cover || '', 600);
      this.detailCoverFallback = v.is_local ? '' : this.buildBiliImageVariant(v.cover || '', 360);
      var knownAspect = this.detailCoverAspect(v);
      if (knownAspect > 0) this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * knownAspect));
      var key = this.biliCoverKey(v, 'detail');
      if (this.coverFailures && this.coverFailures[key]) {
        var next = {};
        for (var k in this.coverFailures) if (Object.prototype.hasOwnProperty.call(this.coverFailures, k) && k !== key) next[k] = this.coverFailures[k];
        this.coverFailures = next;
      }
    },
    onDetailCoverError: function () {
      var failed = this.detailCoverSnapshot;
      this.detailCoverLoaded = false;
      if (this.detailCoverRetryCount === 0 && this.detailCoverFallback && this.detailCoverFallback !== failed) {
        this.detailCoverRetryCount = 1;
        this.detailCoverSnapshot = this.detailCoverFallback;
        this.recordBiliImageLog('cover_retry', 'detail', failed);
        return;
      }
      this.detailCoverRetryCount = 2;
      this.recordBiliImageLog('cover_error', 'detail', failed);
      this.detailCoverSnapshot = '';
    },
    onDetailCoverLoad: function (event) {
      if (this.inlinePlayerSession) return;
      this.detailCoverLoaded = true;
      var size = event && event.size ? event.size : {};
      var naturalWidth = Number(size.naturalWidth || size.width || 0);
      var naturalHeight = Number(size.naturalHeight || size.height || 0);
      if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
        this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * 9 / 16));
        return;
      }
      this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * naturalHeight / naturalWidth));
    },
    onDetailCoverActivate: function () {
      var now = Date.now();
      // The card tap that creates the detail modal can deliver its trailing
      // tap/click to the newly-mounted cover on X7. Require a deliberate
      // second touch so merely opening a detail never starts playback.
      if (now - this.detailOpenedAt < 900) return;
      if (now - this.inlineCoverEventAt < 100) return;
      this.inlineCoverEventAt = now;
      if (this.inlinePlayerSession && this.inlinePlayerState === 'ended') {
        var existingPlayer = this.getInlinePlayerRef();
        if (existingPlayer && typeof existingPlayer.replayVideo === 'function') {
          this.inlinePlayerHasFrame = false;
          this.inlinePlayerState = 'loading';
          existingPlayer.replayVideo();
        }
        return;
      }
      if (this.inlinePlayerSession || this.inlinePlayerState === 'resolving' || this.inlinePlayerState === 'loading') return;
      this.inlinePlayerState = 'resolving';
      this.inlinePlayerGeneration++;
      this.getVideoUrl();
    },
    onFalconInlineRequest: function (payload) {
      if (!this.inlinePlayerSession || !payload) return;
      if (Number(payload.generation) !== Number(this.inlinePlayerSession.generation)) return;
      this.inlineFalconHostRequest = {
        generation: Number(payload.generation),
        hostToken: String(payload.hostToken || ''),
        width: Math.max(2, Number(payload.width) || Number(this.detailCoverWidth) || 300),
        height: Math.max(2, Number(payload.height) || Number(this.detailCoverHeight) || 169)
      };
      // Falcon seekbar is Canvas-backed too. Keep all progress controls
      // unmounted while the process-wide constructor hook is armed so the
      // next CanvasView can only be the video host created above.
      this.inlineFalconHostReady = false;
    },
    onInlineFalconReady: function (payload) {
      if (!this.inlinePlayerSession || Number(payload && payload.generation) !== Number(this.inlinePlayerSession.generation)) return;
      if (!this.inlineFalconHostRequest || String(payload && payload.hostToken || '') !== String(this.inlineFalconHostRequest.hostToken || '')) return;
      this.inlineFalconHostReady = true;
      var player = this.getInlinePlayerRef();
      if (!player || typeof player.onFalconHostReady !== 'function') return;
      player.onFalconHostReady(payload);
    },
    onInlineFalconFirstFrame: function (payload) {
      if (!this.inlinePlayerSession || Number(payload && payload.generation) !== Number(this.inlinePlayerSession.generation)) return;
      if (this.inlinePlayerFullscreen || !this.inlineFalconHostRequest || String(payload && payload.hostToken || '') !== String(this.inlineFalconHostRequest.hostToken || '')) return;
      this.inlinePlayerHasFrame = true;
      this.inlinePlayerFirstFrameAt = Date.now();
      this.inlinePostFramePointerReady = false;
      // Fetch/proxy startup on the embedded devices can take longer than the
      // normal four-second controls timeout.  Keep the controls available
      // until a real frame has arrived, then start the timeout from that
      // moment instead of hiding every entry point over a loading cover.
      this.inlineControlsVisible = true;
      this.scheduleInlineControlsHide();
      var player = this.getInlinePlayerRef();
      if (player && typeof player.onFalconFirstFrame === 'function') player.onFalconFirstFrame(payload);
    },
    onInlineFalconError: function (payload) {
      if (!this.inlinePlayerSession || Number(payload && payload.generation) !== Number(this.inlinePlayerSession.generation)) return;
      if (this.inlinePlayerFullscreen || !this.inlineFalconHostRequest || String(payload && payload.hostToken || '') !== String(this.inlineFalconHostRequest.hostToken || '')) return;
      this.videoUrl = '当前固件不支持窗口播放，可进入全屏播放';
      this.inlineFalconHostReady = false;
      var player = this.getInlinePlayerRef();
      if (player && typeof player.onFalconHostError === 'function') player.onFalconHostError(payload);
    },
    onInlineFalconClick: function (payload) {
      // Inline Canvas input belongs to the Bili page gesture state machine.
      // VideoSurface.onOwnedScreenGesture intentionally ignores embedded
      // sessions, so forwarding there made every click/tap disappear.
      // A click synthesized from the cover touch can arrive only after the
      // slow S6 VPU/Falcon first-frame hand-off.  Never accept a click-only
      // event until this Canvas has observed a fresh post-frame DOWN; the
      // normal touch UP path already owns that physical gesture.
      if (!this.inlinePostFramePointerReady) return;
      this.onInlineSurfaceGesture(String(payload && payload.type || 'click'));
    },
    onInlineFalconTouch: function (payload) {
      var player = this.getInlinePlayerRef();
      if (!player || typeof player.onFallbackSurfaceTouch !== 'function') return;
      player.onFallbackSurfaceTouch(String(payload && payload.phase || ''), payload && payload.event,
        payload && payload.scaleX, payload && payload.scaleY);
    },
    onInlineFullscreenChange: function (payload) {
      if (!this.inlinePlayerSession || Number(payload && payload.generation) !== Number(this.inlinePlayerSession.generation)) return;
      this.inlinePlayerFullscreen = !!(payload && payload.fullscreen);
      if (this.inlinePlayerFullscreen) {
        this.inlineFalconHostRequest = null;
        this.inlineFullscreenControlsMounted = false;
      } else {
        this.inlineFullscreenControlsMounted = false;
      }
    },
    onInlineFullscreenSurfaceReady: function (payload) {
      if (!this.inlinePlayerSession || !this.inlinePlayerFullscreen) return;
      if (Number(payload && payload.generation) !== Number(this.inlinePlayerSession.generation)) return;
      // Force these native control views to be created after the fullscreen
      // CanvasView. Falcon does not honor web z-index for Canvas postFrame.
      this.inlineFullscreenControlsMounted = false;
      var self = this;
      this.$nextTick(function () {
        if (!self.inlinePlayerSession || !self.inlinePlayerFullscreen) return;
        self.inlineFullscreenControlsMounted = true;
        self.inlineControlsVisible = true;
        self.scheduleInlineControlsHide();
      });
    },
    onInlinePlayerState: function (payload) {
      if (!this.inlinePlayerSession) return;
      var sessionGeneration = Number(payload && payload.sessionGeneration) || 0;
      if (sessionGeneration && sessionGeneration !== Number(this.inlinePlayerSession.generation)) return;
      var state = payload && payload.state ? String(payload.state) : '';
      if (!state) return;
      this.inlinePlayerState = state;
      if (payload && Number(payload.position) >= 0) this.inlinePlayerPosition = Number(payload.position);
      if (payload && Number(payload.duration) > 0) this.inlinePlayerDuration = Number(payload.duration);
      if (payload && payload.hasFrame === true) this.inlinePlayerHasFrame = true;
      var payloadRotationGeneration = Number(payload && payload.rotationGeneration) || 0;
      var payloadRotationTransition = !!(payload && payload.rotationTransition);
      if (!this.inlineRotationLocked || payloadRotationGeneration >= this.inlineRotationGeneration) {
        this.inlinePlayerFullscreen = this.inlineRotationLocked ? this.inlineRotationFullscreen : !!(payload && payload.fullscreen);
      }
      if (this.inlineRotationLocked && !payloadRotationTransition && payloadRotationGeneration >= this.inlineRotationGeneration && payload && payload.hasFrame === true) {
        this.inlineRotationLocked = false;
        this.inlinePlayerFullscreen = this.inlineRotationFullscreen;
      }
      if (payload && payload.danmakuEnabled !== undefined) this.inlineDanmakuEnabled = !!payload.danmakuEnabled;
      if (payload && ['off', 'half', 'full'].indexOf(payload.danmakuMode) >= 0) {
        this.inlineDanmakuMode = payload.danmakuMode;
        this.inlineDanmakuEnabled = payload.danmakuMode !== 'off';
      }
      if (payload && payload.danmakuBackend) this.inlineDanmakuBackend = String(payload.danmakuBackend);
      this.inlineDanmakuError = payload && payload.danmakuError ? String(payload.danmakuError).slice(0, 40) : '';
      if (['loading', 'playing', 'paused'].indexOf(state) >= 0) this.startInlineProgressTimer();
      if ((state === 'playing' || state === 'paused') && this.inlinePlayerHasFrame) this.scheduleInlineControlsHide();
      if (state === 'error') {
        this.videoUrl = (payload && payload.message) ? String(payload.message).split('\n')[0] : '视频播放失败，请点击封面重试';
        this.inlinePlayerSession = null;
        this.inlineFalconHostReady = false;
        this.inlinePlayerHasFrame = false;
      }
    },
    detailScrollValue: function (event) {
      var offset = event && event.contentOffset ? event.contentOffset : event;
      var raw = Number(offset && offset.y);
      if (!isFinite(raw)) raw = Number(event && event.scrollTop);
      if (!isFinite(raw)) return this.detailScrollOffsetY;
      return Math.max(0, raw < 0 ? -raw : raw);
    },
    onDetailLeftScroll: function (event) {
      var value = this.detailScrollValue(event);
      this.detailScrollOffsetY = value;
      this.detailScrollRawOffsetY = value;
    },
    onDetailLeftScrollStart: function (event) {
      var value = this.detailScrollValue(event);
      this.detailScrollOffsetY = value;
      this.detailScrollRawOffsetY = value;
      this.detailScrollPending = true;
      this.detailScrollUpdateCount = 0;
      this.detailScrollCoalescedCount = 0;
      // The Falcon Canvas is a real scroller child.  Scrolling moves and clips
      // it in the normal UI tree; no native rectangle or decoder update is
      // allowed on scroll start.
    },
    onDetailLeftScrollEnd: function (event) {
      var value = this.detailScrollValue(event);
      this.detailScrollOffsetY = value;
      this.detailScrollRawOffsetY = value;
      this.detailScrollPending = false;
      this.inlineNativeScrollHidden = false;
      this.detailScrollCommittedOffsetY = value;
      this.recordInlineScroll('end');
    },
    scheduleInlineViewportUpdate: function (immediate, finalSync) {
      if (!this.inlinePlayerSession || this.inlinePlayerFullscreen || this.inlinePlayerState !== 'paused') return;
      var self = this;
      var apply = function () {
        self.detailScrollTimer = null;
        var nextOffset = Math.max(0, Number(self.detailScrollRawOffsetY) || 0);
        if (!finalSync && Math.abs(nextOffset - Number(self.detailScrollCommittedOffsetY || 0)) < 1) return;
        self.detailScrollCommittedOffsetY = nextOffset;
        self.detailScrollUpdateCount++;
      };
      if (this.detailScrollTimer) {
        if (!immediate) { this.detailScrollCoalescedCount++; return; }
        clearTimeout(this.detailScrollTimer); this.detailScrollTimer = null;
      }
      if (immediate) this.$nextTick(apply);
      else this.detailScrollTimer = setTimeout(apply, 33);
    },
    commitInlinePlayerAtFixedPosition: function () {
      if (!this.inlinePlayerSession || this.inlinePlayerFullscreen) return;
      if (this.detailScrollTimer) clearTimeout(this.detailScrollTimer);
      this.detailScrollTimer = null;
      this.detailScrollCommittedOffsetY = Math.max(0, Number(this.detailScrollRawOffsetY) || 0);
    },
    recordInlineScroll: function (stage) {
      try {
        var M = null; try { M = require('bridge'); } catch (e) {}
        var Dbase = M && (M.Dbase || M.Datas);
        if (!Dbase || typeof Dbase.appendLog !== 'function') return;
        var offset = Math.max(0, Number(this.detailScrollCommittedOffsetY) || 0);
        var height = Math.max(1, Number(this.detailCoverHeight) || 169);
        Dbase.appendLog('video_inline_scroll', JSON.stringify({ stage: String(stage || '').slice(0, 12), state: String(this.inlinePlayerState || '').slice(0, 12), offset: offset >= height ? 'offscreen' : (offset > 0 ? 'partial' : 'top'), visible: offset < height, updates: Math.max(0, Number(this.detailScrollUpdateCount) || 0), coalesced: Math.max(0, Number(this.detailScrollCoalescedCount) || 0), generation: Math.max(0, Number(this.inlinePlayerGeneration) || 0) }));
      } catch (e) {}
    },
    getInlinePlayerRef: function () {
      return this.$refs && this.$refs.inlineVideoPlayer ? this.$refs.inlineVideoPlayer : null;
    },
    acceptInlineControlEvent: function (key) {
      var now = Date.now();
      var normalized = String(key || 'control');
      if (this.inlineControlKey === normalized && now - this.inlineControlAt < 360) return false;
      this.inlineControlKey = normalized;
      this.inlineControlAt = now;
      return true;
    },
    acceptInlineFullscreenTransition: function (target) {
      var normalized = String(target || '');
      var now = Date.now();
      if (!normalized) return false;
      if (now - this.inlineFullscreenTransitionAt < 500) return false;
      if (normalized === 'fullscreen' && this.inlinePlayerFullscreen) return false;
      if (normalized === 'inline' && !this.inlinePlayerFullscreen) return false;
      this.inlineFullscreenTransitionAt = now;
      this.inlineFullscreenTransitionTarget = normalized;
      return true;
    },
    startInlineProgressTimer: function () {
      if (this.inlineProgressTimer) return;
      var self = this;
      this.inlineProgressTimer = setInterval(function () {
        var player = self.getInlinePlayerRef();
        if (!player || !self.inlinePlayerSession) return;
        var position = Number(player.currentDisplayTime);
        var duration = Number(player.totalDuration);
        if (position >= 0 && (!self.inlineSwipeState || self.inlineSwipeState.phase !== 'swiping')) self.inlinePlayerPosition = position;
        if (duration > 0) self.inlinePlayerDuration = duration;
        if (player.hasReceivedFrame) {
          self.inlinePlayerHasFrame = true;
          self.inlinePlayerState = player.isPlaying ? 'playing' : 'paused';
        } else if (!self.inlinePlayerHasFrame) {
          self.inlinePlayerState = 'loading';
        }
        self.inlinePlayerFullscreen = !!player.isFullscreen;
      }, 500);
    },
    stopInlineProgressTimer: function () {
      if (this.inlineProgressTimer) clearInterval(this.inlineProgressTimer);
      this.inlineProgressTimer = null;
    },
    scheduleInlineControlsHide: function () {
      if (this.inlineControlsTimer) clearTimeout(this.inlineControlsTimer);
      // Do not consume the visibility window while only the cover/loading
      // state is visible. onInlineFalconFirstFrame() schedules the timer once
      // the video can actually be interacted with.
      if (!this.inlinePlayerHasFrame) {
        this.inlineControlsTimer = null;
        this.inlineControlsVisible = true;
        return;
      }
      var self = this;
      this.inlineControlsTimer = setTimeout(function () {
        self.inlineControlsVisible = false;
        var player = self.getInlinePlayerRef();
        if (player && typeof player.setControlsVisible === 'function') player.setControlsVisible(false);
      }, 4000);
    },
    onInlineSurfaceGesture: function (eventType) {
      var source = String(eventType || 'tap');
      if (source !== 'native' && Date.now() - Number(this.inlineLastPointerAt || 0) < 450) return;
      if (source !== 'native') {
        if (!this.inlineSurfacePrimaryType) this.inlineSurfacePrimaryType = source;
        if (source !== this.inlineSurfacePrimaryType) return;
      }
      var now = Date.now();
      if (this.inlineSurfaceGestureAt && now - this.inlineSurfaceGestureAt <= 300) {
        this.inlineSurfaceGestureAt = 0;
        if (this.inlineSurfaceGestureTimer) clearTimeout(this.inlineSurfaceGestureTimer);
        this.inlineSurfaceGestureTimer = null;
        this.toggleInlinePlayback(true);
        return;
      }
      this.inlineSurfaceGestureAt = now;
      var self = this;
      if (this.inlineSurfaceGestureTimer) clearTimeout(this.inlineSurfaceGestureTimer);
      this.inlineSurfaceGestureTimer = setTimeout(function () {
        self.inlineSurfaceGestureTimer = null;
        self.inlineSurfaceGestureAt = 0;
        self.inlineControlsVisible = !self.inlineControlsVisible;
        var player = self.getInlinePlayerRef();
        if (player && typeof player.setControlsVisible === 'function') player.setControlsVisible(self.inlineControlsVisible);
        if (self.inlineControlsVisible) self.scheduleInlineControlsHide();
      }, 280);
    },
    onInlineRenderGeometry: function (geometry) {
      if (!geometry || !this.inlinePlayerSession) return;
      if (Number(geometry.sessionGeneration) !== Number(this.inlinePlayerSession.generation)) return;
      var generation = Number(geometry.geometryGeneration) || 0;
      if (this.inlineRenderGeometry && generation < Number(this.inlineRenderGeometry.geometryGeneration || 0)) return;
      this.inlineRenderGeometry = geometry;
    },
    getInlineTargetRect: function () {
      return this.inlinePlayerFullscreen
        ? { left: 0, top: 0, width: this.fullscreenLogicalWidth, height: this.fullscreenLogicalHeight }
        : this.inlinePlayerRect;
    },
    pointInsideRect: function (x, y, rect) {
      return !!rect && x >= Number(rect.left) && y >= Number(rect.top) &&
        x < Number(rect.left) + Number(rect.width) && y < Number(rect.top) + Number(rect.height);
    },
    getInlineControlHit: function (x, y) {
      if (!this.inlineControlsVisible) return '';
      var rect = this.getInlineTargetRect();
      if (!this.pointInsideRect(x, y, rect)) return '';
      var localX = x - rect.left;
      var localY = y - rect.top;
      if (!this.inlinePlayerFullscreen) {
        if (localX >= 6 && localX < 44 && localY >= 6 && localY < 44) return 'close_detail';
        var windowButtonTop = rect.height - 44;
        var windowButtonBottom = rect.height - 6;
        if (localY >= windowButtonTop && localY < windowButtonBottom) {
          if (localX >= 6 && localX < 46) return 'play';
          if (localX >= rect.width - 46 && localX < rect.width - 6) return 'fullscreen';
        }
        if (localX >= 52 && localX <= rect.width - 52 && localY >= rect.height - 48 && localY < rect.height - 4) return 'seekbar';
        return '';
      }
      if (localY < 54) {
        if (localX < 55) return 'exit_fullscreen';
        return 'topbar';
      }
      if (localY >= rect.height - 54) {
        if (localX < 58) return 'play';
        var seekStart = 95;
        var seekEnd = rect.width - 52;
        if (localX >= seekStart && localX <= seekEnd && seekEnd > seekStart) return 'seekbar';
        return 'bottombar';
      }
      return '';
    },
    runInlineControlHit: function (action, x) {
      if (action === 'exit_fullscreen') this.exitInlineFullscreen();
      else if (action === 'close_detail') this.leaveInlinePlayerDetail();
      else if (action === 'play') this.toggleInlinePlayback(false);
      else if (action === 'fullscreen') this.enterInlineFullscreen();
      else if (action === 'seekbar') {
        var rect = this.getInlineTargetRect();
        var seekStart = rect.left + (this.inlinePlayerFullscreen ? 95 : 52);
        var seekEnd = rect.left + rect.width - 52;
        if (seekEnd > seekStart && this.inlinePlayerDuration > 0) {
          var seekValue = this.inlinePlayerDuration * (x - seekStart) / (seekEnd - seekStart);
          this.onInlineSeekChange({ value: Math.max(0, Math.min(this.inlinePlayerDuration, seekValue)) });
        }
      }
    },
    initInlineSystemControls: function () {
      this.inlineBrightnessManager = pickNativeManager(brightnessNative, ['Brightness', 'brightness']);
      this.inlineVolumeManager = pickNativeManager(volumeNative, ['Volume', 'volume']);
      try {
        var brightnessRaw = this.inlineBrightnessManager && typeof this.inlineBrightnessManager.getBrightness === 'function'
          ? this.inlineBrightnessManager.getBrightness() : null;
        this.inlineBrightnessValue = nativePercent(brightnessRaw, ['brightness', 'brightnessValue', 'percent']);
      } catch (e) { this.inlineBrightnessValue = null; }
      try {
        var custom = this.$falcon && this.$falcon.env && this.$falcon.env.custom;
        this.inlineVolumeValue = nativePercent(custom && custom.volumeValue, ['volume', 'volumeValue', 'percent']);
      } catch (e) { this.inlineVolumeValue = null; }
      var manager = this.inlineVolumeManager;
      var signal = manager && (manager.callBackVolumeValue || manager.volumeChanged);
      if (signal && typeof signal.on === 'function') {
        var self = this;
        this.inlineVolumeSignal = signal;
        this.inlineVolumeSignalHandler = function (payload) {
          var value = nativePercent(payload, ['volume', 'volumeValue', 'percent', 'value']);
          if (value !== null) {
            self.inlineVolumeValue = value;
            self.syncInlinePlayerVolume(value);
          }
        };
        try { signal.on(this.inlineVolumeSignalHandler); } catch (e) {}
      }
      try { if (manager && typeof manager.getVolume === 'function') manager.getVolume(); } catch (e) {}
    },
    cleanupInlineSystemControls: function () {
      if (this.inlineVolumeSignal && this.inlineVolumeSignalHandler && typeof this.inlineVolumeSignal.off === 'function') {
        try { this.inlineVolumeSignal.off(this.inlineVolumeSignalHandler); } catch (e) {}
      }
      this.inlineVolumeSignal = null;
      this.inlineVolumeSignalHandler = null;
    },
    readInlineSystemValue: function (kind) {
      if (kind === 'brightness') {
        try {
          var raw = this.inlineBrightnessManager && typeof this.inlineBrightnessManager.getBrightness === 'function'
            ? this.inlineBrightnessManager.getBrightness() : null;
          var current = nativePercent(raw, ['brightness', 'brightnessValue', 'percent']);
          if (current !== null) this.inlineBrightnessValue = current;
        } catch (e) {}
        return this.inlineBrightnessValue;
      }
      try {
        var custom = this.$falcon && this.$falcon.env && this.$falcon.env.custom;
        var environmentValue = nativePercent(custom && custom.volumeValue, ['volume', 'volumeValue', 'percent']);
        if (environmentValue !== null) this.inlineVolumeValue = environmentValue;
      } catch (e) {}
      return this.inlineVolumeValue;
    },
    applyInlineSystemValue: function (kind, value) {
      var normalized = clampSystemPercent(value);
      if (normalized === null) return false;
      var manager = kind === 'brightness' ? this.inlineBrightnessManager : this.inlineVolumeManager;
      var method = kind === 'brightness' ? 'setBrightness' : 'setVolume';
      if (!manager || typeof manager[method] !== 'function') return false;
      try {
        manager[method](normalized);
        if (kind === 'brightness') this.inlineBrightnessValue = normalized;
        else {
          this.inlineVolumeValue = normalized;
          this.syncInlinePlayerVolume(normalized);
          try {
            var custom = this.$falcon && this.$falcon.env && this.$falcon.env.custom;
            if (custom) custom.volumeValue = normalized;
          } catch (e) {}
        }
        return true;
      } catch (e) { return false; }
    },
    syncInlinePlayerVolume: function (value) {
      var normalized = clampSystemPercent(value);
      var player = this.getInlinePlayerRef();
      if (normalized === null || !player || !player.player || typeof player.player.setAudioVolume !== 'function') return false;
      try { player.player.setAudioVolume(normalized / 100); return true; } catch (e) { return false; }
    },
    recordInlineSystemGesture: function (stage, state, result) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var bucket = function (value) {
        var number = clampSystemPercent(value);
        if (number === null) return 'unknown';
        if (number === 0) return 'zero';
        if (number <= 25) return 'low';
        if (number <= 75) return 'medium';
        return 'high';
      };
      try {
        this.Dbase.appendLog('video_gesture', JSON.stringify({
          mode: this.inlinePlayerFullscreen ? 'fullscreen' : 'inline',
          stage: String(stage || '').slice(0, 16), result: String(result || '').slice(0, 16),
          control: state && state.systemKind === 'brightness' ? 'brightness' : 'volume',
          origin: state && state.startedInsideVisible ? 'content' : 'letterbox',
          from: bucket(state && state.systemStartValue), to: bucket(state && state.systemValue),
          direction: Number(state && state.systemValue) >= Number(state && state.systemStartValue) ? 'up' : 'down',
          generation: Number(state && state.geometryGeneration) || 0
        }));
      } catch (e) {}
    },
    updateInlineSystemPreview: function (state, y, timestamp, force) {
      var height = Math.max(1, Number(state && state.targetRect && state.targetRect.height) || Number(state && state.visibleRect && state.visibleRect.height) || 1);
      var value = clampSystemPercent(Number(state.systemStartValue) - ((Number(y) - Number(state.startY)) / height) * 100);
      if (value === null) return;
      state.systemValue = value;
      state.lastY = y;
      this.inlineSwipeState = Object.assign({}, state);
      this.inlineSystemGestureKind = state.systemKind;
      this.inlineSystemGestureValue = value;
      if (force || timestamp - Number(this.inlineSystemGestureLastApplyAt || 0) >= 33) {
        this.inlineSystemGestureLastApplyAt = timestamp;
        this.applyInlineSystemValue(state.systemKind, value);
      }
    },
    clearInlineSwipe: function (restorePlayback) {
      var state = this.inlineSwipeState || { phase: 'idle' };
      var player = this.getInlinePlayerRef();
      if (restorePlayback && state.pausedForGesture && state.wasPlaying && player && player.resumeAfterGesture) {
        player.resumeAfterGesture();
      }
      this.inlineSwipeState = { phase: 'idle' };
      this.inlineSwipeTarget = 0;
      this.inlineSwipeDelta = 0;
      this.inlineSystemGestureKind = '';
      this.inlineSystemGestureLastApplyAt = 0;
    },
    updateInlineSwipePreview: function (state, x, timestamp) {
      var samples = Array.isArray(state.samples) ? state.samples.slice() : [];
      samples.push({ x: x, time: timestamp });
      while (samples.length > 2 && timestamp - samples[0].time > 120) samples.shift();
      if (samples.length > 8) samples = samples.slice(samples.length - 8);
      var first = samples[0] || { x: state.startX, time: state.startedAt };
      var result = calculateSwipeSeek({
        duration: Number(this.inlinePlayerDuration) || 0,
        width: Number(state.visibleRect && state.visibleRect.width) || 1,
        start: Number(state.startPosition) || 0,
        dx: x - state.startX,
        elapsedMs: timestamp - state.startedAt,
        velocityDx: x - first.x,
        velocityElapsedMs: timestamp - first.time
      });
      state.samples = samples;
      state.target = result.target;
      state.delta = result.delta;
      state.speedFactor = result.speedFactor;
      this.inlineSwipeState = Object.assign({}, state);
      this.inlineSwipeTarget = result.target;
      this.inlineSwipeDelta = result.delta;
      this.inlinePlayerPosition = result.target;
    },
    onInlinePointerEvent: function (payload, source) {
      if (!this.inlinePlayerSession || !this.inlinePlayerHoleVisible) return;
      var phase = String(payload && payload.phase || '');
      var x = Number(payload && payload.x);
      var y = Number(payload && payload.y);
      var timestamp = Number(payload && payload.timestamp) || Date.now();
      var pointerId = Number(payload && payload.pointerId) || 1;
      if (!isFinite(x) || !isFinite(y) || !phase) return;
      this.inlineLastPointerAt = Date.now();
      this.inlineLastPointerSource = source || '';
      var state = this.inlineSwipeState || { phase: 'idle' };

      if (phase === 'down') {
        if (state.phase !== 'idle') return;
        if (!this.inlinePlayerHasFrame || !this.inlinePlayerFirstFrameAt ||
            Date.now() - this.inlinePlayerFirstFrameAt < 600) return;
        this.inlinePostFramePointerReady = true;
        var geometry = this.inlineRenderGeometry;
        var expectedGeneration = Number(this.inlinePlayerSession && this.inlinePlayerSession.generation) || 0;
        if (source === 'native' && expectedGeneration && Number(payload.generation) !== expectedGeneration) return;
        var visibleRect = geometry && geometry.logicalVisible ? geometry.logicalVisible : this.inlinePlayerVisibleRect;
        var targetRect = geometry && geometry.logicalTarget ? geometry.logicalTarget : (this.inlinePlayerFullscreen ? { left: 0, top: 0, width: this.fullscreenLogicalWidth, height: this.fullscreenLogicalHeight } : this.inlinePlayerRect);
        // Fullscreen gestures own the complete control viewport, including
        // letterbox areas. Inline clicks, double-clicks and seeks remain
        // limited to the decoded video pixels so page scrolling stays natural.
        var insideVisible = this.inlinePlayerFullscreen
          ? this.pointInsideRect(x, y, targetRect)
          : this.pointInsideRect(x, y, visibleRect);
        var insideTarget = this.pointInsideRect(x, y, targetRect);
        var control = this.getInlineControlHit(x, y);
        if (!insideTarget && !control) return;
        this.inlineSwipeState = {
          phase: control ? 'control' : 'pending', pointerId: pointerId,
          source: source || '', generation: Number(payload.generation) || expectedGeneration,
          geometryGeneration: Number(geometry && geometry.geometryGeneration) || 0, visibleRect: Object.assign({}, visibleRect), targetRect: Object.assign({}, targetRect), startedInsideVisible: !!insideVisible,
          startX: x, startY: y, lastX: x, lastY: y, startedAt: timestamp,
          startPosition: Number(this.inlinePlayerPosition) || 0,
          wasPlaying: this.inlinePlayerState === 'playing', pausedForGesture: false,
          control: control, samples: [{ x: x, time: timestamp }]
        };
        return;
      }
      if (state.phase === 'idle' || state.pointerId !== pointerId || state.source !== (source || '')) return;
      if (phase === 'cancel') { this.clearInlineSwipe(true); return; }
      if (phase === 'move') {
        state.lastX = x; state.lastY = y;
        if (state.phase === 'control' || state.phase === 'cancelled') { this.inlineSwipeState = Object.assign({}, state); return; }
        var dx = x - state.startX;
        var dy = y - state.startY;
        var threshold = swipeActivationThreshold(Number(state.visibleRect && state.visibleRect.width) || 1);
        if (state.phase === 'pending') {
          var verticalThreshold = swipeActivationThreshold(Number(state.targetRect && state.targetRect.height) || 1);
          if (Math.abs(dy) >= verticalThreshold && Math.abs(dy) >= Math.abs(dx) * 1.25) {
            if (!this.inlinePlayerFullscreen) {
              state.phase = 'cancelled';
              this.inlineSwipeState = Object.assign({}, state);
              this.recordInlineSystemGesture('scroll', state, 'delegated');
              return;
            }
            var targetMidpoint = Number(state.targetRect.left) + Number(state.targetRect.width) / 2;
            var systemKind = state.startX < targetMidpoint ? 'brightness' : 'volume';
            var systemStartValue = this.readInlineSystemValue(systemKind);
            if (systemStartValue === null || systemStartValue === undefined) {
              state.phase = 'cancelled';
              state.systemKind = systemKind;
              this.inlineSwipeState = Object.assign({}, state);
              this.recordInlineSystemGesture('adjust', state, 'unavailable');
              return;
            }
            state.phase = 'adjusting';
            state.systemKind = systemKind;
            state.systemStartValue = systemStartValue;
            state.systemValue = systemStartValue;
            if (this.inlineSurfaceGestureTimer) clearTimeout(this.inlineSurfaceGestureTimer);
            this.inlineSurfaceGestureTimer = null;
            this.inlineSurfaceGestureAt = 0;
            this.inlineSystemGestureLastApplyAt = 0;
            this.inlineSystemGestureKind = systemKind;
            this.inlineSystemGestureValue = systemStartValue;
            this.recordInlineSystemGesture('adjust_start', state, 'accepted');
            this.updateInlineSystemPreview(state, y, timestamp, false);
            return;
          }
          if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.25) return;
          if (!state.startedInsideVisible) { state.phase = 'cancelled'; this.inlineSwipeState = Object.assign({}, state); return; }
          if (!(Number(this.inlinePlayerDuration) > 1)) { state.phase = 'cancelled'; this.inlineSwipeState = Object.assign({}, state); return; }
          state.phase = 'swiping';
          if (this.inlineSurfaceGestureTimer) clearTimeout(this.inlineSurfaceGestureTimer);
          this.inlineSurfaceGestureTimer = null;
          this.inlineSurfaceGestureAt = 0;
          if (this.inlineControlsTimer) clearTimeout(this.inlineControlsTimer);
          var player = this.getInlinePlayerRef();
          if (state.wasPlaying && player && player.pauseForGesture) {
            player.pauseForGesture();
            state.pausedForGesture = true;
          }
          this.inlineControlsVisible = true;
          this.recordVideoGesture('start', 'accepted', state, dx, timestamp);
        }
        if (state.phase === 'swiping') this.updateInlineSwipePreview(state, x, timestamp);
        else if (state.phase === 'adjusting') this.updateInlineSystemPreview(state, y, timestamp, false);
        return;
      }
      if (phase === 'up') {
        if (state.phase === 'control') {
          this.clearInlineSwipe(false);
          this.runInlineControlHit(state.control, x);
          return;
        }
        if (state.phase === 'pending') {
          var pendingDx = x - state.startX;
          var pendingDy = y - state.startY;
          var pendingThreshold = swipeActivationThreshold(Number(state.visibleRect && state.visibleRect.width) || 1);
          var pendingVerticalThreshold = swipeActivationThreshold(Number(state.targetRect && state.targetRect.height) || 1);
          // Inline Canvas intentionally has no touchmove listener, allowing
          // Falcon's parent scroller to own vertical MOVE events. Reconstruct
          // a horizontal gesture once from DOWN/UP so seek remains available
          // without stealing vertical scrolling.
          if (!this.inlinePlayerFullscreen && Math.abs(pendingDy) >= pendingVerticalThreshold && Math.abs(pendingDy) >= Math.abs(pendingDx) * 1.25) {
            this.recordInlineSystemGesture('scroll', state, 'delegated');
            this.clearInlineSwipe(false);
            return;
          }
          if (!this.inlinePlayerFullscreen && state.startedInsideVisible && Number(this.inlinePlayerDuration) > 1 &&
              Math.abs(pendingDx) >= pendingThreshold && Math.abs(pendingDx) >= Math.abs(pendingDy) * 1.25) {
            this.onInlinePointerEvent(Object.assign({}, payload, { phase: 'move' }), source);
            this.onInlinePointerEvent(payload, source);
            return;
          }
          this.clearInlineSwipe(false);
          if (state.startedInsideVisible) this.onInlineSurfaceGesture('native');
          return;
        }
        if (state.phase === 'swiping') {
          this.updateInlineSwipePreview(state, x, timestamp);
          var target = Number(this.inlineSwipeTarget) || 0;
          var wasPlaying = !!state.wasPlaying;
          var playerRef = this.getInlinePlayerRef();
          this.recordVideoGesture('release', 'seek', state, x - state.startX, timestamp);
          this.inlinePendingSeekLog = Object.assign({}, state, { visibleRect: Object.assign({}, state.visibleRect || {}) });
          this.inlineSwipeState = { phase: 'idle' };
          this.inlineSwipeDelta = 0;
          this.inlinePlayerPosition = target;
          if (playerRef && playerRef.performSeek) playerRef.performSeek(target, { resumeAfterSeek: wasPlaying });
          this.inlinePlayerState = wasPlaying ? 'playing' : 'paused';
          this.inlineControlsVisible = true;
          this.scheduleInlineControlsHide();
          return;
        }
        if (state.phase === 'adjusting') {
          this.updateInlineSystemPreview(state, y, timestamp, true);
          this.recordInlineSystemGesture('adjust_end', state, 'applied');
          var controlsWereVisible = this.inlineControlsVisible;
          this.clearInlineSwipe(false);
          if (controlsWereVisible) this.scheduleInlineControlsHide();
          return;
        }
        this.clearInlineSwipe(false);
      }
    },
    extractInlineTouchPoint: function (event, phase) {
      var source = null;
      if (phase === 'up' || phase === 'cancel') source = event && event.changedTouches && event.changedTouches[0];
      if (!source) source = event && event.touches && event.touches[0];
      if (!source && event && event.detail) source = event.detail;
      if (!source) source = event;
      if (!source) return null;
      var x = source.pageX !== undefined ? Number(source.pageX) : (source.clientX !== undefined ? Number(source.clientX) : Number(source.x));
      var y = source.pageY !== undefined ? Number(source.pageY) : (source.clientY !== undefined ? Number(source.clientY) : Number(source.y));
      if (!isFinite(x) || !isFinite(y)) return null;
      return { x: x, y: y };
    },
    onInlineDomTouch: function (phase, event) {
      if (Date.now() - Number(this.inlineLastPointerAt || 0) < 80 && this.inlineLastPointerSource === 'native') return;
      var point = this.extractInlineTouchPoint(event, phase);
      if (!point) return;
      if (this.isY07Portrait && this.inlinePlayerFullscreen) {
        point = portraitPointToLandscape(point, this.fullscreenLogicalHeight);
      }
      if (phase === 'down') {
        // Buttons are small Vue siblings above this root gesture surface. Let
        // their own click/touch dispatcher own those touches exactly once.
        this.inlineDomControlPointerIgnored = !!this.getInlineControlHit(point.x, point.y);
      }
      if (this.inlineDomControlPointerIgnored) {
        if (phase === 'up' || phase === 'cancel') this.inlineDomControlPointerIgnored = false;
        return;
      }
      var gestureRect = this.inlinePlayerFullscreen ? this.getInlineTargetRect() : this.inlinePlayerVisibleRect;
      this.onInlinePointerEvent({
        version: 2, phase: phase, pointerId: this.inlineDomPointerId,
        x: point.x, y: point.y, timestamp: Date.now(), generation: Number(this.inlinePlayerSession && this.inlinePlayerSession.generation) || 0,
        insideVisible: this.pointInsideRect(point.x, point.y, gestureRect)
      }, 'dom');
      if (phase === 'up' || phase === 'cancel') this.inlineDomPointerId++;
    },
    onInlineNativeHoleTouch: function (payload) {
      if (!this.inlinePlayerSession || !this.inlinePlayerHoleVisible) return;
      if (Number(payload && payload.version) === 2 && payload.phase) {
        this.onInlinePointerEvent(payload, 'native');
        return;
      }
      var x = Number(payload && payload.x);
      var y = Number(payload && payload.y);
      if (!isFinite(x) || !isFinite(y)) return;
      var controlHit = this.getInlineControlHit(x, y);
      if (controlHit) {
        if (controlHit === 'seekbar' && !this.acceptInlineControlEvent('native_seek')) return;
        this.runInlineControlHit(controlHit, x);
        return;
      }
      var holes = this.inlineVideoHoleStyles || [];
      for (var i = 0; i < holes.length; i++) {
        var style = holes[i] || {};
        var left = parseFloat(style.left) || 0;
        var top = parseFloat(style.top) || 0;
        var width = parseFloat(style.width) || 0;
        var height = parseFloat(style.height) || 0;
        if (x >= left && y >= top && x < left + width && y < top + height) {
          this.onInlineSurfaceGesture('native');
          return;
        }
      }
    },
    onInlineSeekResult: function (payload) {
      if (!payload) return;
      var sessionGeneration = Number(payload.sessionGeneration) || 0;
      if (!this.inlinePlayerSession || (sessionGeneration && sessionGeneration !== Number(this.inlinePlayerSession.generation))) return;
      var logState = this.inlinePendingSeekLog || { geometryGeneration: Number(this.inlineRenderGeometry && this.inlineRenderGeometry.geometryGeneration) || 0 };
      this.inlinePendingSeekLog = null;
      if (payload.ok === false) {
        var player = this.getInlinePlayerRef();
        if (player && Number(player.currentTime) >= 0) this.inlinePlayerPosition = Number(player.currentTime);
        this.recordVideoGesture('seek', 'failed', logState, 0, Date.now());
      } else {
        this.recordVideoGesture('seek', 'success', logState, Number(logState.lastX) - Number(logState.startX), Date.now());
      }
    },
    recordVideoGesture: function (stage, result, state, dx, timestamp) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var visibleWidth = Math.max(1, Number(state && state.visibleRect && state.visibleRect.width) || 1);
      var distanceRatio = Math.abs(Number(dx) || 0) / visibleWidth;
      var distanceBucket = distanceRatio < 0.15 ? 'short' : (distanceRatio < 0.5 ? 'medium' : 'long');
      var speedFactor = Number(state && state.speedFactor) || 0;
      var speedBucket = speedFactor < 1 ? 'slow' : (speedFactor < 1.45 ? 'normal' : 'fast');
      var deltaSeconds = Math.abs(Number(state && state.delta) || 0) / 1000;
      var deltaBucket = deltaSeconds < 10 ? 'under10' : (deltaSeconds < 60 ? 'under60' : 'over60');
      try {
        this.Dbase.appendLog('video_gesture', JSON.stringify({
          mode: this.inlinePlayerFullscreen ? 'fullscreen' : 'inline',
          stage: String(stage || '').slice(0, 16), result: String(result || '').slice(0, 16),
          logicalSize: [Number(state && state.visibleRect && state.visibleRect.width) || 0, Number(state && state.visibleRect && state.visibleRect.height) || 0],
          distance: distanceBucket, speed: speedBucket, delta: deltaBucket,
          generation: Number(state && state.geometryGeneration) || 0,
          elapsed: Math.max(0, Date.now() - Number(state && state.startedAt || timestamp || Date.now()))
        }));
      } catch (e) {}
    },
    toggleInlinePlayback: function (fromGesture) {
      if (!fromGesture && !this.acceptInlineControlEvent('play')) return;
      // Native play/probe is synchronous on the embedded runtime. A physical
      // cover tap may therefore leave a delayed click/tap in Falcon's queue;
      // once the loading tree is replaced that stale event can land on the
      // newly-mounted pause button. Never let an input toggle playback before
      // the first real frame, and leave one short render turn after it so the
      // initiating touch sequence is fully drained.
      if (!this.inlinePlayerHasFrame || !this.inlinePlayerFirstFrameAt ||
          Date.now() - this.inlinePlayerFirstFrameAt < 600) return;
      var player = this.getInlinePlayerRef();
      if (!player || typeof player.togglePlay !== 'function') return;
      player.togglePlay();
      this.inlinePlayerState = player.isPlaying ? 'playing' : 'paused';
      if (this.inlinePlayerState === 'playing') this.commitInlinePlayerAtFixedPosition();
      else this.scheduleInlineViewportUpdate(true);
      this.inlineControlsVisible = true;
      this.scheduleInlineControlsHide();
    },
    enterInlineFullscreen: function () {
      if (this.inlineSwipeState && this.inlineSwipeState.phase !== 'idle') { this.clearInlineSwipe(true); return; }
      if (!this.acceptInlineControlEvent('fullscreen')) return;
      if (!this.acceptInlineFullscreenTransition('fullscreen')) return;
      var player = this.getInlinePlayerRef();
      if (!player || typeof player.enterFullscreen !== 'function') return;
      if (this.detailScrollTimer) clearTimeout(this.detailScrollTimer);
      this.detailScrollTimer = null;
      player.enterFullscreen();
      this.inlinePlayerFullscreen = true;
      this.inlineFullscreenControlsMounted = false;
      this.inlineControlsVisible = true;
      this.scheduleInlineControlsHide();
    },
    exitInlineFullscreen: function () {
      if (this.inlineSwipeState && this.inlineSwipeState.phase !== 'idle') { this.clearInlineSwipe(true); return; }
      if (!this.acceptInlineControlEvent('back')) return;
      if (!this.acceptInlineFullscreenTransition('inline')) return;
      var player = this.getInlinePlayerRef();
      if (!player || typeof player.exitFullscreen !== 'function') return;
      player.exitFullscreen();
      this.inlinePlayerFullscreen = false;
      this.inlineFullscreenControlsMounted = false;
      this.inlineControlsVisible = true;
      if (this.inlinePlayerState === 'paused') this.scheduleInlineViewportUpdate(true, true);
      else this.commitInlinePlayerAtFixedPosition();
      this.scheduleInlineControlsHide();
    },
    leaveInlinePlayerDetail: function () {
      if (!this.acceptInlineControlEvent('window_back')) return;
      this.closeVideoModal();
    },
    inlinePlayerAction: function (action) {
      if (!this.acceptInlineControlEvent(action)) return;
      var player = this.getInlinePlayerRef();
      if (!player) return;
      if (action === 'jumpBack' && player.jump) player.jump(-10);
      else if (action === 'jumpForward' && player.jump) player.jump(10);
      else if (action === 'pages' && player.togglePagePicker) player.togglePagePicker();
      else if (action === 'danmaku') {
        var mode = this.nextDanmakuMode();
        if (player.setDanmakuMode) player.setDanmakuMode(mode);
      }
      else if (action === 'loop' && player.toggleLoop) player.toggleLoop();
      else if (action === 'night' && player.toggleNightMode) player.toggleNightMode();
      else if (action === 'rotate' && player.toggleRotation) {
        if (this.inlineRotationLocked) return;
        this.inlineRotationGeneration++;
        this.inlineRotationLocked = true;
        this.inlineRotationFullscreen = !!this.inlinePlayerFullscreen;
        player.toggleRotation(this.inlineRotationGeneration);
      }
      else if (action === 'rate' && player.cyclePlaybackRate) player.cyclePlaybackRate();
      this.inlineControlsVisible = true;
      this.scheduleInlineControlsHide();
    },
    onInlineSeekChanging: function (event) {
      var value = Number(event && event.value);
      if (!(value >= 0)) return;
      this.inlinePlayerPosition = value;
      var player = this.getInlinePlayerRef();
      if (player && player.onSeekChanging) player.onSeekChanging({ value: value });
    },
    onInlineSeekChange: function (event) {
      var value = Number(event && event.value);
      if (!(value >= 0)) return;
      this.inlinePlayerPosition = value;
      var player = this.getInlinePlayerRef();
      if (player && player.onSeekChange) player.onSeekChange({ value: value });
      this.inlineControlsVisible = true;
      this.scheduleInlineControlsHide();
    },
    formatInlinePlayerTime: function (ms) {
      var total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
      var minutes = Math.floor(total / 60);
      var seconds = total % 60;
      return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
    },
    stopInlinePlayer: function () {
      this.inlinePlayerGeneration++;
      this.clearInlineSwipe(false);
      this.stopInlineProgressTimer();
      if (this.inlineControlsTimer) clearTimeout(this.inlineControlsTimer);
      if (this.inlineSurfaceGestureTimer) clearTimeout(this.inlineSurfaceGestureTimer);
      this.inlineControlsTimer = null;
      this.inlineSurfaceGestureTimer = null;
      this.inlinePlayerSession = null;
      this.inlineFalconHostRequest = null;
      this.inlineFalconHostReady = false;
      this.inlinePlayerHasFrame = false;
      this.inlinePlayerFirstFrameAt = 0;
      this.inlinePostFramePointerReady = false;
      this.inlinePlayerState = 'idle';
      this.inlineNativeScrollHidden = false;
      this.inlinePlayerFullscreen = false;
      this.inlineFullscreenControlsMounted = false;
      this.inlineControlsVisible = true;
      this.inlinePlayerPosition = 0;
      this.inlinePlayerDuration = 1;
      this.inlineSurfacePrimaryType = '';
      this.inlineFullscreenTransitionAt = 0;
      this.inlineFullscreenTransitionTarget = '';
      this.inlineRotationLocked = false;
      this.inlineRotationFullscreen = false;
      this.inlineRenderGeometry = null;
      this.inlinePendingSeekLog = null;
      this.detailScrollOffsetY = 0;
      this.detailScrollRawOffsetY = 0;
      this.detailScrollCommittedOffsetY = 0;
      this.detailScrollPending = false;
      this.detailScrollUpdateCount = 0;
      this.detailScrollCoalescedCount = 0;
      if (this.detailScrollTimer) clearTimeout(this.detailScrollTimer);
      this.detailScrollTimer = null;
      this.inlineDanmakuEnabled = this.inlineDanmakuMode !== 'off';
      this.inlineDanmakuBackend = 'dom';
      this.inlineDanmakuError = '';
    },
    failInlinePlayer: function (message) {
      this.inlinePlayerSession = null;
      this.inlineFalconHostRequest = null;
      this.inlineFalconHostReady = false;
      this.inlinePlayerHasFrame = false;
      this.inlinePostFramePointerReady = false;
      this.inlinePlayerState = 'error';
      this.videoUrl = message || '视频播放失败，请点击封面重试';
    },
    startInlinePlayer: function (v, playUrl, context, sourceInfo) {
      if (!this.showModal || !v || !playUrl) return;
      this.stopBiliBackgroundAudio();
      this.inlineFalconHostReady = false;
      this.inlinePlayerFirstFrameAt = 0;
      this.inlinePostFramePointerReady = false;
      this.inlinePlayerSession = {
        id: String(v.bvid || v.ep_id || v.localVideo || Date.now()),
        path: playUrl,
        title: v.title || '',
        duration: this.videoDurationToMs(v.duration || (context && context.pages && context.pages[context.currentPageIndex || 0] && context.pages[context.currentPageIndex || 0].duration)),
        context: context || null,
        sourceInfo: sourceInfo || null,
        generation: ++this.inlinePlayerGeneration
      };
      this.inlineFalconHostRequest = null;
      this.inlinePlayerHasFrame = false;
      this.inlinePlayerState = 'loading';
      this.inlineNativeScrollHidden = false;
      this.inlineControlsVisible = true;
      this.inlinePlayerFullscreen = false;
      this.inlinePlayerPosition = 0;
      this.inlinePlayerDuration = Math.max(1, Number(this.inlinePlayerSession.duration) || 1);
      this.inlineFullscreenTransitionAt = 0;
      this.inlineFullscreenTransitionTarget = '';
      this.inlineRenderGeometry = null;
      this.inlinePendingSeekLog = null;
      this.clearInlineSwipe(false);
    },
    onVideoOwnerAvatarError: function () {
      var owner = this.currentVideoOwner || {};
      this.onBiliCoverError({ mid: owner.mid || this.videoOwnerMid, cover: owner.face || '' }, 'owner');
    },
    recordBiliImageLog: function (stage, location, url) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var hostClass = 'other';
      if (/^https:\/\/i[0-9]+\.hdslb\.com\//i.test(url)) hostClass = 'hdslb';
      else if (/bilibili\.com/i.test(url)) hostClass = 'bilibili';
      try {
        this.Dbase.appendLog('bili_image', JSON.stringify({
          stage: String(stage || '').slice(0, 24),
          location: String(location || '').slice(0, 16),
          host: hostClass,
          length: String(url || '').length
        }));
      } catch(e) {}
    },
    getCommentImageUrl: function (url, mode) {
      return this.buildBiliImageVariant(url, mode === 'viewer' ? 1280 : 360);
    },
    normalizeCommentImageInput: function (input) {
      var source = input && typeof input === 'object' ? input : { url: input };
      var url = String(source.url || source.img_src || source.src || '');
      return {
        url: url,
        width: Math.max(0, Number(source.width || source.img_width || 0)),
        height: Math.max(0, Number(source.height || source.img_height || 0))
      };
    },
    commentImageIdentity: function (input) {
      var descriptor = this.normalizeCommentImageInput(input);
      var value = descriptor.url;
      var hash = 2166136261;
      for (var i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul ? Math.imul(hash, 16777619) : ((hash * 16777619) >>> 0);
      }
      return (hash >>> 0).toString(16) + ':' + value.length;
    },
    commentImageTouchPoint: function (event) {
      var touches = event && event.changedTouches && event.changedTouches.length ? event.changedTouches : (event && event.touches);
      var source = touches && touches.length ? touches[0] : event;
      if (!source) return null;
      var x = Number(source.pageX !== undefined ? source.pageX : (source.clientX !== undefined ? source.clientX : source.x));
      var y = Number(source.pageY !== undefined ? source.pageY : (source.clientY !== undefined ? source.clientY : source.y));
      return isFinite(x) && isFinite(y) ? { x: x, y: y } : null;
    },
    onCommentImageTouch: function (phase, input, event) {
      var descriptor = this.normalizeCommentImageInput(input);
      var identity = this.commentImageIdentity(descriptor);
      var point = this.commentImageTouchPoint(event);
      if (phase === 'down') {
        this.commentImageTouchState = point ? { identity: identity, picture: descriptor, x: point.x, y: point.y, moved: false } : null;
        return;
      }
      var state = this.commentImageTouchState;
      if (!state || state.identity !== identity) return;
      if (point && (Math.abs(point.x - state.x) > 10 || Math.abs(point.y - state.y) > 10)) state.moved = true;
      if (phase === 'up') {
        this.commentImageTouchState = null;
        if (!state.moved) this.openCommentImage(state.picture, 'touch');
        else this.commentImageSuppressUntil = Date.now() + 500;
      } else if (phase === 'cancel') {
        this.commentImageTouchState = null;
        if (state.moved) this.commentImageSuppressUntil = Date.now() + 500;
      }
    },
    openCommentImage: function (input, source) {
      var descriptor = this.normalizeCommentImageInput(input);
      var normalized = this.getCommentImageUrl(descriptor.url, 'viewer');
      if (!normalized) return;
      var now = Date.now();
      if (now < Number(this.commentImageSuppressUntil || 0)) return;
      var key = 'open:' + this.commentImageIdentity(descriptor);
      if (this.commentImageEventKey === key && now - this.commentImageEventAt < 360) return;
      if ((source === 'click' || source === 'tap') && now - this.commentImageEventAt < 360 && this.commentImageEventKey === key) return;
      this.commentImageEventKey = key;
      this.commentImageEventAt = now;
      this.commentImageViewerError = false;
      this.commentImageViewerNaturalWidth = descriptor.width;
      this.commentImageViewerNaturalHeight = descriptor.height;
      this.commentImageLoadGeneration++;
      this.commentImageViewerUrl = normalized;
      this.recordBiliImageLog('viewer_open', 'comment', normalized);
    },
    acceptCommentViewerImage: function () {
      this.commentImageEventKey = 'viewer_image';
      this.commentImageEventAt = Date.now();
    },
    onCommentImageViewerLoad: function (event) {
      this.commentImageViewerError = false;
      var size = event && event.size ? event.size : {};
      var naturalWidth = Number(size.naturalWidth || size.width || 0);
      var naturalHeight = Number(size.naturalHeight || size.height || 0);
      // The Bilibili reply payload already carries the source dimensions.  On
      // older Falcon image implementations the load event can report the
      // resized bitmap dimensions instead; do not let that distort the viewer.
      if (!(this.commentImageViewerNaturalWidth > 0 && this.commentImageViewerNaturalHeight > 0)
          && naturalWidth > 0 && naturalHeight > 0) {
        this.commentImageViewerNaturalWidth = naturalWidth;
        this.commentImageViewerNaturalHeight = naturalHeight;
      }
      this.recordBiliImageLog('viewer_loaded', 'comment', this.commentImageViewerUrl);
    },
    onCommentImageViewerError: function () {
      this.commentImageViewerError = true;
      this.recordBiliImageLog('viewer_error', 'comment', this.commentImageViewerUrl);
    },
    closeCommentImage: function (source) {
      var now = Date.now();
      var key = 'close:' + String(source || 'direct');
      if (this.commentImageEventKey === key && now - this.commentImageEventAt < 300) return;
      this.commentImageEventKey = key;
      this.commentImageEventAt = now;
      this.commentImageViewerUrl = '';
      this.commentImageLoadGeneration++;
      this.commentImageViewerError = false;
      this.commentImageViewerNaturalWidth = 0;
      this.commentImageViewerNaturalHeight = 0;
      this.commentImageTouchState = null;
    },
    setBiliActionLock: function (name, value) {
      var next = {};
      var old = this.actionLocks || {};
      var keys = ['like', 'coin', 'triple', 'favorite', 'follow'];
      for (var i = 0; i < keys.length; i++) next[keys[i]] = !!old[keys[i]];
      next[name] = !!value;
      this.actionLocks = next;
      if (name === 'like') this.videoLikeLoading = !!value;
    },
    beginBiliAction: function (name, pendingText) {
      if (!this.Fetch || !this.isLoggedIn || !this.credentials) {
        this.videoUrl = '请先登录';
        return false;
      }
      if (this.actionLocks && this.actionLocks[name]) return false;
      if (!this.getCsrf()) {
        this.videoUrl = '操作失败: 登录凭据缺少 bili_jct';
        return false;
      }
      this.setBiliActionLock(name, true);
      this.videoUrl = pendingText || '处理中...';
      return true;
    },
    finishBiliAction: function (name, message) {
      this.setBiliActionLock(name, false);
      if (message) this.videoUrl = message;
    },
    loadVideoOwner: function (video) {
      var v = video || {};
      var generation = ++this.ownerLoadGeneration;
      this.currentVideoOwner = {
        mid: v.author_mid || v.mid || '',
        name: v.author || '',
        face: v.author_face || v.face || ''
      };
      if (!this.Fetch || !v.bvid || v.is_local) return;
      var self = this;
      var url = 'https://api.bilibili.com/x/web-interface/view?bvid=' + encodeURIComponent(v.bvid);
      this.Fetch.fetch(url, {
        method: 'GET',
        timeout: 10,
        headers: this.getBiliHeaders({ 'Referer': 'https://www.bilibili.com/video/' + v.bvid })
      }).then(function (res) {
        if (generation !== self.ownerLoadGeneration || !self.showModal) return;
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) {}
        var owner = data && data.code === 0 && data.data ? data.data.owner : null;
        if (!owner) return;
        self.currentVideoOwner = {
          mid: owner.mid || self.currentVideoOwner.mid || '',
          name: owner.name || self.currentVideoOwner.name || '',
          face: self.fixCover(owner.face || self.currentVideoOwner.face || '')
        };
      }).catch(function () {});
    },
    onVideoOwnerClick: function () {
      var mid = this.videoOwnerMid;
      if (!mid) return;
      var name = this.videoOwnerName;
      var face = this.videoOwnerFaceUrl;
      this.closeVideoModal();
      this.goToUpSpace(mid, name, face);
    },
    
    // UI Navigation Mapping
    isNavActive: function (navKey) {
      var t = this.tab;
      if (navKey === 'home') return t === 'hot' || t === 'rcmd' || t === 'feed';
      if (navKey === 'search') return t === 'search_landing' || t === 'search_result' || t === 'up_space' || t === 'bangumi_eps' || t === 'collection';
      if (navKey === 'local') return t === 'local';
      if (navKey === 'mine') return t === 'mine' || t === 'history' || t === 'fav_folders' || t === 'fav_videos';
      return false;
    },
    goNav: function (navKey) {
      if (navKey === 'home') {
        if (this.isLoggedIn) {
          // You could choose to go to feed or rcmd. Let's go to rcmd by default for home.
          this.goRcmd();
        } else {
          this.goHot();
        }
      } else if (navKey === 'search') {
        this.goSearchLanding();
      } else if (navKey === 'local') {
        this.goLocal();
      } else if (navKey === 'mine') {
        this.tab = 'mine';
        if (this.isLoggedIn) {
          this.testUserInfo();
        } else if (!this.qrBase64) {
          this.generateQrCode();
        }
      }
    },

    tbs: function (t) {
      var isS = (t === 'search') && (
        this.tab === 'search_landing' ||
        this.tab === 'search_result' ||
        this.tab === 'up_space' ||
        this.tab === 'bangumi_eps'   // ← 加上
      );
      var isF = (t === 'fav') && (this.tab === 'fav_folders' || this.tab === 'fav_videos');
      return { backgroundColor: (this.tab === t || isS || isF) ? '#ffffff' : '#2c2c2e' };
    },
    tfs: function (t) {
      var isS = (t === 'search') && (
        this.tab === 'search_landing' ||
        this.tab === 'search_result' ||
        this.tab === 'up_space' ||
        this.tab === 'bangumi_eps'   // ← 加上
      );
      var isF = (t === 'fav') && (this.tab === 'fav_folders' || this.tab === 'fav_videos');
      return { color: (this.tab === t || isS || isF) ? '#000000' : '#636366' };
    },
    stbs: function (t) { return { backgroundColor: this.searchType === t ? '#ffffff' : '#3a3a3c' }; },
    stfs: function (t) { return { color: this.searchType === t ? '#000000' : '#8e8e93' }; },

    goHot: function () { this.tab = 'hot'; this.getHot(); },
    goRcmd: function () { this.tab = 'rcmd'; this.resetRecommendState(); this.getRecommend(); },
    goHistory: function () { this.tab = 'history'; this.resetListPage('history'); this.pageMap.history.max = 0; this.pageMap.history.view_at = 0; this.loadHistory(); },
    goLocal: function () { this.tab = 'local'; this.loadLocalVideos(); },
    goSearchLanding: function () {
      this.tab = 'search_landing'; this.videos = []; this.tipText = ''; this.loadSearchHistory();
    },
    goFeed: function () { this.tab = 'feed'; this.resetListPage('feed'); this.pageMap.feed.offset = ''; this.getFeed(); },

    goHistoryFromModal: function () { this.goHistory(); },
    goFavFromModal: function () { this.goFav(); },
    goFeedFromModal: function () { this.goFeed(); },

    // ===== Bilibili Direct API Helpers =====
    getBiliCookies: function () {
      if (!this.credentials) return '';
      var c = this.credentials;
      var parts = [];
      if (c.sessdata) parts.push('SESSDATA=' + c.sessdata);
      if (c.bili_jct) parts.push('bili_jct=' + c.bili_jct);
      if (c.dedeuserid) parts.push('DedeUserID=' + c.dedeuserid);
      if (c.buvid3) parts.push('buvid3=' + c.buvid3);
      return parts.join('; ');
    },
    getBiliHeaders: function (extra) {
      var h = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.bilibili.com'
      };
      var ck = this.getBiliCookies();
      if (ck) h['Cookie'] = ck;
      if (extra) for (var k in extra) h[k] = extra[k];
      return h;
    },
    // 回调 URL 里 SESSDATA 的编码层数不固定，先解到底再按 Cookie 规范重新转义。
    // 裸逗号在 Cookie 头里非法，B站 CDN 会直接返回 400。
    normalizeSessdata: function (raw) {
      if (!raw) return '';
      var v = String(raw);
      for (var i = 0; i < 3; i++) {
        var d;
        try { d = decodeURIComponent(v); } catch (e) { break; }
        if (d === v) break;
        v = d;
      }
      return v.replace(/%/g, '%25').replace(/,/g, '%2C').replace(/\*/g, '%2A');
    },
    decodeBiliCookieValue: function (value) {
      value = String(value || '');
      try { return decodeURIComponent(value); } catch (e) { return value; }
    },
    getBiliCredentialFieldName: function (name) {
      var key = String(name || '').replace(/[-\s]/g, '_').toLowerCase();
      if (key === 'sessdata') return 'sessdata';
      if (key === 'bili_jct') return 'bili_jct';
      if (key === 'dedeuserid' || key === 'dede_user_id') return 'dedeuserid';
      if (key === 'buvid3') return 'buvid3';
      if (key === 'refresh_token' || key === 'refreshtoken') return 'refresh_token';
      return '';
    },
    parseBiliCredentialText: function (text, result, foundNames) {
      text = String(text || '');
      if (!text) return;
      var candidates = [text];
      // 某些官方成功回调会把整个 query/fragment 再编码一层。先解析原文以保留
      // Cookie 值的原始百分号编码；原文无法识别时再逐层解码整个 URL。
      var decoded = text;
      for (var di = 0; di < 2; di++) {
        var next;
        try { next = decodeURIComponent(decoded); } catch (e) { break; }
        if (!next || next === decoded) break;
        candidates.push(next);
        decoded = next;
      }
      for (var ci = 0; ci < candidates.length; ci++) {
        var source = candidates[ci].replace(/&amp;/ig, '&');
        // The same parser handles callback URLs and Set-Cookie response
        // headers. Normalize delimiters explicitly so it does not depend on a
        // browser URL implementation or QuickJS regexp whitespace behavior.
        var delimiters = ['?', '&', '#', ';', '\r', '\n', '\t', ' '];
        for (var si = 0; si < delimiters.length; si++) source = source.split(delimiters[si]).join(';');
        var parts = source.split(';');
        for (var pi = 0; pi < parts.length; pi++) {
          var part = parts[pi];
          var equalAt = part.indexOf('=');
          if (equalAt <= 0) continue;
          var rawName = part.slice(0, equalAt);
          var rawValue = part.slice(equalAt + 1);
          var name = rawName;
          try { name = decodeURIComponent(name); } catch (e) {}
          var field = this.getBiliCredentialFieldName(name);
          if (!field) continue;
          if (foundNames && foundNames.indexOf(name) < 0) foundNames.push(name);
          if (!result[field] && rawValue) result[field] = rawValue;
        }
      }
    },
    getFetchResponseHeader: function (response, wantedName) {
      var headers = response && response.headers;
      if (!headers || typeof headers !== 'object') return '';
      var wanted = String(wantedName || '').toLowerCase();
      var keys = Object.keys(headers);
      for (var i = 0; i < keys.length; i++) {
        if (String(keys[i]).toLowerCase() === wanted) return String(headers[keys[i]] || '');
      }
      return '';
    },
    mergeBiliCredentials: function (base, extra) {
      var out = base || {};
      extra = extra || {};
      var fields = ['sessdata', 'bili_jct', 'dedeuserid', 'buvid3', 'refresh_token'];
      for (var i = 0; i < fields.length; i++) {
        var field = fields[i];
        if (!out[field] && extra[field]) out[field] = extra[field];
      }
      return out;
    },
    extractLoginCredentials: function (payload) {
      payload = payload && typeof payload === 'object' ? payload : {};
      var result = { sessdata: '', bili_jct: '', dedeuserid: '', buvid3: '', refresh_token: '' };
      var seen = [];
      var self = this;
      var preferred = ['credentials', 'data', 'result', 'cookie_info', 'cookies'];
      function setValue(field, value) {
        if (!field || result[field] || value === null || typeof value === 'undefined') return;
        value = String(value).trim();
        if (value) result[field] = value;
      }
      function visit(value, depth) {
        if (!value || depth > 8) return;
        if (Array.isArray(value)) {
          for (var ai = 0; ai < value.length; ai++) visit(value[ai], depth + 1);
          return;
        }
        if (typeof value !== 'object' || seen.indexOf(value) >= 0) return;
        seen.push(value);
        var keys = Object.keys(value);
        for (var i = 0; i < keys.length; i++) {
          var field = self.getBiliCredentialFieldName(keys[i]);
          if (field && typeof value[keys[i]] !== 'object') setValue(field, value[keys[i]]);
        }
        if (typeof value.name === 'string' && typeof value.value !== 'undefined') {
          setValue(self.getBiliCredentialFieldName(value.name), value.value);
        }
        for (var ti = 0; ti < keys.length; ti++) {
          var textKey = String(keys[ti]).toLowerCase();
          var textValue = value[keys[ti]];
          if (typeof textValue === 'string' &&
              (textKey === 'url' || textKey === 'cookie' || textKey === 'cookies' || textKey === 'cookie_string')) {
            self.parseBiliCredentialText(textValue, result);
          }
        }
        for (var pi = 0; pi < preferred.length; pi++) {
          if (Object.prototype.hasOwnProperty.call(value, preferred[pi])) visit(value[preferred[pi]], depth + 1);
        }
        for (var ri = 0; ri < keys.length; ri++) {
          if (preferred.indexOf(keys[ri]) < 0) visit(value[keys[ri]], depth + 1);
        }
      }
      visit(payload, 0);
      result.sessdata = this.normalizeSessdata(result.sessdata);
      result.bili_jct = this.decodeBiliCookieValue(result.bili_jct);
      result.dedeuserid = this.decodeBiliCookieValue(result.dedeuserid);
      result.buvid3 = this.decodeBiliCookieValue(result.buvid3);
      result.refresh_token = this.decodeBiliCookieValue(result.refresh_token);
      return result;
    },
    // 扫码登录不能带旧 Cookie，否则会拿到上一个账号的会话
    getLoginHeaders: function () {
      return {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Referer': 'https://passport.bilibili.com'
      };
    },
    getCsrf: function () {
      return (this.credentials && this.credentials.bili_jct) ? this.credentials.bili_jct : '';
    },
    ensureBuvid3: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      if (!this.Fetch || !this.credentials) { cb(false); return; }
      if (this.credentials.buvid3) { cb(true); return; }
      var self = this;
      self.Fetch.fetch('https://api.bilibili.com/x/frontend/finger/spi', {
        method: 'GET',
        timeout: 10,
        headers: self.getBiliHeaders({
          'Referer': 'https://www.bilibili.com'
        })
      }).then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          var buvid3 = data && data.data ? (data.data.b_3 || data.data.buvid || '') : '';
          if (buvid3) {
            self.credentials.buvid3 = buvid3;
            if (self.Dbase) try { self.Dbase.write('bili_credentials', self.credentials); } catch (e) {}
            cb(true);
            return;
          }
        } catch (e) {}
        cb(false);
      }).catch(function () { cb(false); });
    },
    formatBiliActionError: function (prefix, data, fallback) {
      var code = (data && typeof data.code !== 'undefined') ? data.code : '';
      var msg = (data && data.message) ? data.message : (fallback || '请求失败');
      return prefix + ': ' + msg + (code !== '' ? ' (code=' + code + ')' : '');
    },

    eatEvent: function () {},
    clearPendingRelatedTimer: function () {
      if (this.pendingRelatedTimer) { clearTimeout(this.pendingRelatedTimer); this.pendingRelatedTimer = null; }
    },
    setPendingRelated: function (v) {
      if (!v || !v.bvid) return;
      this.pendingRelatedVideo = v;
      this.pendingRelatedTry = 0;
      this.clearPendingRelatedTimer();
      if (this.Dbase) {
        try { this.Dbase.write('bili_pending_related', { bvid: v.bvid, title: v.title || '', author: v.author || '', cover: v.cover || '', play: v.play || 0 }); } catch (e) {}
      }
    },
    consumePendingRelated: function () {
      if (!this.Dbase || this.pendingRelatedVideo) return;
      try {
        var v = this.Dbase.read('bili_pending_related');
        if (v && typeof v === 'object' && v.bvid) {
          try { this.Dbase.write('bili_pending_related', null); } catch (e) {}
          this.pendingRelatedVideo = { bvid: v.bvid, title: v.title || '', author: v.author || '', cover: v.cover || '', play: v.play || 0, danmaku: 0 };
        }
      } catch (e) {}
    },
    tryPlayPendingRelated: function () {
      var self = this;
      if (!self.pendingRelatedVideo) return;
      if (!self.Fetch || self.isLoading) {
        self.pendingRelatedTry++;
        if (self.pendingRelatedTry > 25) { self.pendingRelatedVideo = null; self.pendingRelatedTry = 0; self.clearPendingRelatedTimer(); return; }
        self.clearPendingRelatedTimer();
        self.pendingRelatedTimer = setTimeout(function () { self.consumePendingRelated(); self.tryPlayPendingRelated(); }, 200);
        return;
      }
      var v = self.pendingRelatedVideo;
      self.pendingRelatedVideo = null;
      self.pendingRelatedTry = 0;
      self.clearPendingRelatedTimer();
      // A pending related item is consumed after the standalone player returns
      // or when the Bili page is recreated.  In both cases there may be no
      // active detail modal/currentVideo yet.  Open the normal detail flow
      // first so the async play response is owned by a live player session.
      self.onCardClick(v);
      if (!self.showModal || self.currentVideo !== v) return;
      self.getVideoUrl();
    },
    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatPlay: function (v) {
      if (!v || v.is_user) return '';
      if (v.is_fav_folder) return '';
      if (v.is_bangumi) return v.ep_size ? (v.ep_size + ' 集') : '';
      return this.formatNum(v.play);
    },
    resText: function (r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    normalizeKbData: function (d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text === 'string') return d.text;
        if (typeof d.data === 'string') return d.data;
        if (typeof d.key === 'string') return d.key;
      }
      return '';
    },
    safeName: function (s) {
      if (!s) return 'untitled';
      return s.replace(/[\/\\:*?"<>|]/g, '_').substring(0, 80);
    },
    sanitizeUrl: function (url) {
      return url;
    },
    normalizeDurationToMs: function (duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    videoDurationToMs: function (duration) {
      if (typeof duration === 'string' && duration.indexOf(':') >= 0) {
        var parts = duration.trim().split(':');
        var seconds = 0;
        for (var i = 0; i < parts.length; i++) {
          var part = Number(parts[i]);
          if (!isFinite(part) || part < 0) return 0;
          seconds = seconds * 60 + part;
        }
        return Math.max(0, Math.round(seconds * 1000));
      }
      var value = Number(duration || 0);
      if (!isFinite(value) || value <= 0) return 0;
      // Bilibili list, history, episode and pagelist payloads use seconds.
      // Convert once while creating the VideoSurface session; subsequent
      // restart/handoff code keeps this normalized millisecond value intact.
      return Math.round(value * 1000);
    },
    backgroundListenButtonText: function () {
      var v = this.currentVideo;
      if (!v) return '后台听';
      if (this.isCurrentVideoBackgroundAudio(v) && (this.bgAudioPlaying || this.bgAudioPaused)) {
        return '停止后台听';
      }
      return '后台听';
    },
    readDesktopPlayerState: function () {
      if (!this.Dbase) return null;
      try {
        var state = this.Dbase.read('desktop_player_state');
        return state && typeof state === 'object' ? state : null;
      } catch (e) {}
      return null;
    },
    isBiliBackgroundAudio: function (song) {
      return !!(song && (song.sourceType === 'bili_video' || song.platform === 'bili'));
    },
    getBackgroundAudioKeyForVideo: function (v) {
      if (!v) return '';
      if (v.is_local && v.localVideo) return 'local:' + v.localVideo;
      if (v.is_bangumi_ep && v.ep_id) return 'ep:' + v.ep_id;
      if (v.bvid) return 'bvid:' + v.bvid;
      if (v.aid) return 'aid:' + v.aid;
      return '';
    },
    getBackgroundAudioKeyForNowPlaying: function (song) {
      if (!song) return '';
      if (song.bg_key) return song.bg_key;
      if (song.is_local && song.local_path) return 'local:' + song.local_path;
      if (song.ep_id) return 'ep:' + song.ep_id;
      if (song.bvid) return 'bvid:' + song.bvid;
      if (song.aid) return 'aid:' + song.aid;
      if (song.song_mid) return String(song.song_mid);
      return '';
    },
    isCurrentVideoBackgroundAudio: function (v) {
      if (!v || !this.isBiliBackgroundAudio(this.bgNowPlaying)) return false;
      var currentKey = this.getBackgroundAudioKeyForVideo(v);
      var playingKey = this.getBackgroundAudioKeyForNowPlaying(this.bgNowPlaying);
      return !!currentKey && currentKey === playingKey;
    },
    resetBackgroundAudioLocalState: function () {
      this.bgAudioPlaying = false;
      this.bgAudioPaused = false;
      this.bgAudioPosition = 0;
      this.bgAudioDuration = 0;
      this.bgNowPlaying = {};
      this.bgStateCache = '';
    },
    restoreBackgroundAudioState: function () {
      var state = this.readDesktopPlayerState();
      if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) {
        this.stopBackgroundAudioInfoPolling();
        this.resetBackgroundAudioLocalState();
        return;
      }
      this.bgNowPlaying = state.nowPlaying || {};
      this.bgAudioPlaying = !!state.playing;
      this.bgAudioPaused = !!state.paused;
      this.bgAudioPosition = Number(state.position || 0);
      this.bgAudioDuration = this.normalizeDurationToMs(state.duration || this.bgNowPlaying.duration || 0);
      if (this.bgNowPlaying) {
        this.bgNowPlaying.duration = this.normalizeDurationToMs(this.bgNowPlaying.duration);
      }
      this.bgStateCache = JSON.stringify(state);
      if (this.videoPlayer && this.bgAudioPlaying) {
        try {
          if (this.videoPlayer.isAudioPlaying && this.videoPlayer.isAudioPlaying()) {
            this.startBackgroundAudioInfoPolling();
          }
        } catch (e) {}
      }
    },
    syncBackgroundAudioState: function () {
      if (!this.Dbase || !this.isBiliBackgroundAudio(this.bgNowPlaying)) return;
      var state = {
        playing: this.bgAudioPlaying,
        paused: this.bgAudioPaused,
        position: this.bgAudioPosition,
        duration: this.bgAudioDuration,
        mode: 0,
        volume: 1,
        nowPlaying: this.bgNowPlaying
      };
      var nextStr = JSON.stringify(state);
      if (nextStr === this.bgStateCache) return;
      this.bgStateCache = nextStr;
      try { this.Dbase.write('desktop_player_state', state); } catch (e) {}
    },
    clearBackgroundAudioStoredState: function () {
      if (!this.Dbase) return;
      try {
        var state = this.Dbase.read('desktop_player_state');
        if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) return;
      } catch (e) {}
      try { this.Dbase.write('desktop_player_state', null); } catch (e) {}
      try { this.Dbase.write('system_current_song', null); } catch (e) {}
    },
    stopBackgroundAudioInfoPolling: function () {
      if (this.audioInfoTimer) {
        clearInterval(this.audioInfoTimer);
        this.audioInfoTimer = null;
      }
    },
    startBackgroundAudioInfoPolling: function () {
      this.stopBackgroundAudioInfoPolling();
      if (!this.videoPlayer || !this.isBiliBackgroundAudio(this.bgNowPlaying)) return;
      var self = this;
      var lastPosition = Number(this.bgAudioPosition || 0);
      var lastPlayingState = !!this.bgAudioPlaying;
      this.audioInfoTimer = setInterval(function () {
        if (!self.videoPlayer || !self.isBiliBackgroundAudio(self.bgNowPlaying)) return;
        var info = null;
        var isPlaying = false;
        try {
          info = self.videoPlayer.getAudioInfo ? self.videoPlayer.getAudioInfo() : null;
          isPlaying = self.videoPlayer.isAudioPlaying ? self.videoPlayer.isAudioPlaying() : false;
        } catch (e) {
          return;
        }
        if (info) {
          self.bgAudioPosition = Number(info.position || 0);
          if (info.duration && info.duration > 0) self.bgAudioDuration = self.normalizeDurationToMs(info.duration);
        }
        if (isPlaying) {
          self.bgAudioPlaying = true;
          self.bgAudioPaused = false;
          if (self.bgAudioPosition > 0) lastPosition = self.bgAudioPosition;
          lastPlayingState = true;
          self.syncBackgroundAudioState();
          return;
        }
        var stored = self.readDesktopPlayerState();
        if (stored && self.isBiliBackgroundAudio(stored.nowPlaying) &&
          self.getBackgroundAudioKeyForNowPlaying(stored.nowPlaying) === self.getBackgroundAudioKeyForNowPlaying(self.bgNowPlaying)) {
          if (stored.paused && !stored.playing) {
            self.bgAudioPlaying = false;
            self.bgAudioPaused = true;
            self.bgAudioPosition = Number(stored.position || self.bgAudioPosition || 0);
            self.bgAudioDuration = self.normalizeDurationToMs(stored.duration || self.bgAudioDuration || 0);
            lastPlayingState = false;
            self.syncBackgroundAudioState();
            return;
          }
        }
        var durationMs = self.normalizeDurationToMs(self.bgAudioDuration);
        var ended = false;
        if (self.bgAudioPosition <= 500 && lastPosition > 3000) ended = true;
        if (!ended && durationMs > 0 && self.bgAudioPosition > 0 && self.bgAudioPosition >= durationMs - 2000) ended = true;
        if (!ended && lastPlayingState && lastPosition > 10000) ended = true;
        self.bgAudioPlaying = false;
        self.bgAudioPaused = false;
        if (ended) {
          self.stopBackgroundAudioInfoPolling();
          self.clearBackgroundAudioStoredState();
          self.resetBackgroundAudioLocalState();
          return;
        }
        self.syncBackgroundAudioState();
      }, 500);
    },
    stopBiliBackgroundAudio: function () {
      var state = this.readDesktopPlayerState();
      if (!state || !this.isBiliBackgroundAudio(state.nowPlaying)) return;
      this.stopBackgroundAudioInfoPolling();
      if (!this.videoPlayer) this.initBridge();
      if (this.videoPlayer && this.videoPlayer.stopAudio) {
        try { this.videoPlayer.stopAudio(); } catch (e) {}
      }
      this.clearBackgroundAudioStoredState();
      this.resetBackgroundAudioLocalState();
    },
    buildBackgroundAudioMeta: function (v, playUrl) {
      return {
        song_mid: v.bvid || String(v.aid || v.ep_id || Date.now()),
        bvid: v.bvid || '',
        aid: v.aid || 0,
        ep_id: v.ep_id || 0,
        title: v.title || 'Bilibili 视频',
        singer_text: v.author || (v.is_bangumi_ep ? '番剧' : 'Bilibili'),
        cover: this.fixCover(v.localCover || v.cover || ''),
        duration: v.duration || 0,
        play_url: playUrl,
        quality: 'video-audio',
        sourceType: 'bili_video',
        platform: 'bili',
        bg_key: this.getBackgroundAudioKeyForVideo(v),
        is_local: !!v.is_local,
        local_path: v.localVideo || ''
      };
    },
    startBackgroundAudioPlayback: function (v, playUrls) {
      if (!v || !playUrls) return;
      if (!this.videoPlayer) this.initBridge();
      if (!this.videoPlayer || !this.videoPlayer.playAudio) {
        this.videoUrl = '后台音频模块不可用';
        return;
      }
      var candidates = this.buildBackgroundAudioCandidates(playUrls);
      if (!candidates.length) {
        this.videoUrl = '未找到可用音频地址';
        return;
      }
      this.stopBackgroundAudioInfoPolling();
      var ok = false;
      var usedUrl = '';
      var durationMs = this.normalizeDurationToMs(v.duration || 0);
      for (var i = 0; i < candidates.length; i++) {
        try {
          if (this.videoPlayer.stopAudio) this.videoPlayer.stopAudio();
        } catch (e) {}
        try {
          ok = !!this.videoPlayer.playAudio(candidates[i], durationMs);
        } catch (e2) {
          ok = false;
        }
        if (ok) {
          usedUrl = candidates[i];
          break;
        }
      }
      if (!ok) {
        this.videoUrl = '后台播放启动失败';
        return;
      }
      this.bgNowPlaying = this.buildBackgroundAudioMeta(v, usedUrl);
      this.bgAudioPlaying = true;
      this.bgAudioPaused = false;
      this.bgAudioPosition = 0;
      this.bgAudioDuration = this.normalizeDurationToMs(this.bgNowPlaying.duration || 0);
      this.bgNowPlaying.duration = this.bgAudioDuration;
      if (this.Dbase) {
        try {
          this.Dbase.write('system_current_song', {
            ...this.bgNowPlaying,
            id: this.bgNowPlaying.song_mid,
            name: this.bgNowPlaying.title + ' - ' + this.bgNowPlaying.singer_text,
            cover: this.bgNowPlaying.cover,
            url: usedUrl,
            duration: this.bgNowPlaying.duration,
            quality: this.bgNowPlaying.quality,
            sourceType: this.bgNowPlaying.sourceType,
            platform: this.bgNowPlaying.platform,
            localPath: this.bgNowPlaying.local_path
          });
        } catch (e) {}
      }
      this.syncBackgroundAudioState();
      this.startBackgroundAudioInfoPolling();
      this.videoUrl = '已转为后台播放';
      this.closeVideoModal();
      if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('已开始后台听视频');
    },
    onBackgroundListenClick: function () {
      var v = this.currentVideo;
      if (!v) return;
      this.restoreBackgroundAudioState();
      if (this.isCurrentVideoBackgroundAudio(v) && (this.bgAudioPlaying || this.bgAudioPaused)) {
        this.stopBiliBackgroundAudio();
        this.videoUrl = '已停止后台播放';
        if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast('已停止后台听视频');
        return;
      }
      if (v.is_local && v.localVideo) {
        this.startBackgroundAudioPlayback(v, v.localVideo);
        return;
      }
      if (v.is_bangumi_ep) {
        this.startBangumiBackgroundAudio(v);
        return;
      }
      this.startBiliBackgroundAudio(v);
    },
    startBangumiBackgroundAudio: function (v) {
      if (!this.Fetch) return;
      var self = this;
      var body = {};
      self.videoUrl = '获取中...';
      if (v.ep_id) body.ep_id = Number(v.ep_id);
      if (v.cid) body.cid = Number(v.cid);
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }
      self.Fetch.fetch(self.baseUrl + '/bili/bangumi/url', {
        method: 'POST',
        timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        var playUrls = self.collectPlayableUrls(data.data, true);
        if (data.code !== 1 || !data.data || !playUrls.length) {
          self.videoUrl = data.error || '无播放地址（可能需要大会员或登录）';
          return;
        }
        self.saveWatchHistory(v, playUrls[0]);
        self.startBackgroundAudioPlayback(v, playUrls);
      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },
    startBiliBackgroundAudio: function (v) {
      if (!this.Fetch || !v || !v.bvid) return;
      var self = this;
      self.videoUrl = '获取中...';
      var body = {
        bvid: v.bvid,
        page_index: 0,
        force_quality: 16
      };
      self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
        method: 'POST',
        timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) {
          self.videoUrl = '无播放地址';
          return;
        }
        var primaryUrls = self.collectPlayableUrls(data.data, true);
        var startPlayback = function (extraUrls) {
          var mergedUrls = primaryUrls.slice();
          if (Array.isArray(extraUrls)) {
            for (var i = 0; i < extraUrls.length; i++) {
              if (extraUrls[i] && mergedUrls.indexOf(extraUrls[i]) === -1) mergedUrls.push(extraUrls[i]);
            }
          }
          if (!mergedUrls.length) {
            self.videoUrl = '无可用音频地址';
            return;
          }
          self.saveWatchHistory(v, mergedUrls[0]);
          self.startBackgroundAudioPlayback(v, mergedUrls);
        };
        if (primaryUrls.length > 0 && self.looksLikeAudioUrl(primaryUrls[0])) {
          startPlayback([]);
          return;
        }
        self.fetchBiliBackgroundFallbackUrls(v).then(function (extraUrls) {
          startPlayback(extraUrls);
        }).catch(function () {
          startPlayback([]);
        });
      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },
    unwrapProxyUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      var current = url.trim();
      for (var i = 0; i < 3; i++) {
        var isProxyLike = /proxy|__video_proxy__/i.test(current) || /127\.0\.0\.1|localhost/i.test(current);
        if (!isProxyLike) break;
        var match = current.match(/[?&](?:url|target|target_url|video_url|play_url|download_url)=([^&]+)/i);
        if (!match || !match[1]) break;
        try {
          var decoded = decodeURIComponent(match[1]);
          if (!decoded || decoded === current) break;
          current = decoded;
        } catch (e) {
          break;
        }
      }
      return current;
    },
    appendPlayableUrlCandidate: function (list, raw) {
      if (!Array.isArray(list) || raw === undefined || raw === null) return;
      if (Array.isArray(raw)) {
        for (var i = 0; i < raw.length; i++) this.appendPlayableUrlCandidate(list, raw[i]);
        return;
      }
      if (typeof raw !== 'string') return;
      var current = raw.trim();
      if (!current) return;
      var variants = [current, this.unwrapProxyUrl(current)];
      for (var j = 0; j < variants.length; j++) {
        var url = variants[j];
        if (!url || typeof url !== 'string') continue;
        if (url.indexOf('http') !== 0 && url.indexOf('file://') !== 0 && url.indexOf('/') !== 0) continue;
        if (list.indexOf(url) === -1) list.push(url);
      }
    },
    looksLikeAudioUrl: function (url) {
      if (!url || typeof url !== 'string') return false;
      return /\.(m4a|mp3|aac|flac|wav)(\?|$)/i.test(url) ||
        /[?&](?:mime|type)=audio/i.test(url) ||
        /\/audio\//i.test(url) ||
        /audio/i.test(url);
    },
    collectPlayableUrls: function (payload, preferAudio) {
      if (!payload || typeof payload !== 'object') return [];
      var urls = [];
      var audioFirst = [
        payload.audio_url,
        payload.audio_play_url,
        payload.direct_audio_url,
        payload.original_audio_url,
        payload.background_audio_url
      ];
      var general = [
        payload.download_url,
        payload.direct_url,
        payload.original_url,
        payload.url,
        payload.play_url
      ];
      var lists = preferAudio ? [audioFirst, general] : [general, audioFirst];
      for (var i = 0; i < lists.length; i++) {
        for (var j = 0; j < lists[i].length; j++) {
          this.appendPlayableUrlCandidate(urls, lists[i][j]);
        }
      }
      if (payload.dash && typeof payload.dash === 'object') {
        var dashAudio = payload.dash.audio;
        var appendDashAudio = function () {
          if (!Array.isArray(dashAudio)) return;
          for (var k = 0; k < dashAudio.length; k++) {
            var audioItem = dashAudio[k] || {};
            this.appendPlayableUrlCandidate(urls, audioItem.base_url || audioItem.baseUrl || audioItem.url);
            this.appendPlayableUrlCandidate(urls, audioItem.backup_url || audioItem.backupUrl);
          }
        }.bind(this);
        var dashVideo = payload.dash.video;
        var appendDashVideo = function () {
          if (!Array.isArray(dashVideo)) return;
          // 同清晰度优先 AVC/H.264（B站 codecid=7），避免低内存设备
          // 因 HEVC/AV1 走软件解码。保持服务端原顺序作为稳定次级排序。
          var ordered = dashVideo.map(function (item, index) { return { item: item || {}, index: index }; });
          ordered.sort(function (a, b) {
            var avcA = Number(a.item.codecid) === 7 || /avc1|h264/i.test(String(a.item.codecs || ''));
            var avcB = Number(b.item.codecid) === 7 || /avc1|h264/i.test(String(b.item.codecs || ''));
            var qualityA = Number(a.item.id || a.item.quality || 0);
            var qualityB = Number(b.item.id || b.item.quality || 0);
            if (qualityA === qualityB && avcA !== avcB) return avcA ? -1 : 1;
            return a.index - b.index;
          });
          for (var m = 0; m < ordered.length; m++) {
            var videoItem = ordered[m].item;
            this.appendPlayableUrlCandidate(urls, videoItem.base_url || videoItem.baseUrl || videoItem.url);
            this.appendPlayableUrlCandidate(urls, videoItem.backup_url || videoItem.backupUrl);
          }
        }.bind(this);
        if (preferAudio) { appendDashAudio(); appendDashVideo(); }
        else { appendDashVideo(); appendDashAudio(); }
      }
      if (Array.isArray(payload.urls)) {
        for (var n = 0; n < payload.urls.length; n++) {
          var item = payload.urls[n];
          if (!item) continue;
          if (preferAudio) {
            this.appendPlayableUrlCandidate(urls, item.audio_url || item.audio_play_url);
          }
          this.appendPlayableUrlCandidate(urls, item.download_url);
          this.appendPlayableUrlCandidate(urls, item.direct_url);
          this.appendPlayableUrlCandidate(urls, item.original_url);
          this.appendPlayableUrlCandidate(urls, item.url);
          this.appendPlayableUrlCandidate(urls, item.play_url);
        }
      }
      if (Array.isArray(payload.durl)) {
        for (var p = 0; p < payload.durl.length; p++) {
          var d = payload.durl[p];
          if (!d) continue;
          this.appendPlayableUrlCandidate(urls, d.url);
          this.appendPlayableUrlCandidate(urls, d.backup_url);
        }
      }
      return urls;
    },
    extractVideoSourceInfo: function (payload, selectedUrl, quality16Fallback) {
      payload = payload && typeof payload === 'object' ? payload : {};
      var selected = payload;
      var videos = payload.dash && Array.isArray(payload.dash.video) ? payload.dash.video : [];
      for (var i = 0; i < videos.length; i++) {
        var item = videos[i] || {};
        var urls = [item.base_url, item.baseUrl, item.url].concat(item.backup_url || item.backupUrl || []);
        if (selectedUrl && urls.indexOf(selectedUrl) !== -1) { selected = item; break; }
      }
      var codecid = Number(selected.codecid !== undefined ? selected.codecid : payload.codecid);
      var rawCodec = String(selected.codecs || selected.codec || payload.codecs || payload.codec || '').toLowerCase();
      var codec = codecid === 7 || /avc1|h264|h\.264/.test(rawCodec) ? 'h264' :
        (codecid === 12 || /hev1|hvc1|hevc|h265/.test(rawCodec) ? 'hevc' :
          (/vp9/.test(rawCodec) ? 'vp9' : (/mpeg4|mp4v/.test(rawCodec) ? 'mpeg4' : '')));
      var width = Number(selected.width || payload.width || 0);
      var height = Number(selected.height || payload.height || 0);
      var fpsRaw = selected.frameRate || selected.frame_rate || selected.fps ||
        payload.frameRate || payload.frame_rate || payload.fps || '';
      var fpsN = 0;
      var fpsD = 1;
      var fpsMatch = String(fpsRaw).match(/^\s*(\d+)(?:\s*\/\s*(\d+))?/);
      if (fpsMatch) {
        fpsN = Number(fpsMatch[1]) || 0;
        fpsD = Math.max(1, Number(fpsMatch[2]) || 1);
      }
      // The legacy /bili/video/url quality-16 response only contains play_url.
      // That endpoint is the app's bounded AVC compatibility stream; use a
      // 640x360 decoder envelope so S6 can start its isolated VDEC worker
      // without synchronously probing the network on QuickJS's UI thread.
      // The worker still validates the real H.264 bitstream and publishes the
      // decoded frame's actual width/height, so this is not treated as exact
      // display geometry (notably 640x290 sources remain aspect-correct).
      if (quality16Fallback) {
        if (!codec) codec = 'h264';
        if (width < 16) width = 640;
        if (height < 16) height = 360;
      }
      if (!codec || width < 16 || height < 16) return null;
      return { codec: codec, width: width, height: height, fpsNumerator: fpsN || 25, fpsDenominator: fpsD || 1 };
    },
    buildBackgroundAudioCandidates: function (urls) {
      var list = Array.isArray(urls) ? urls : [urls];
      var expanded = [];
      for (var i = 0; i < list.length; i++) {
        var raw = list[i];
        if (!raw || typeof raw !== 'string') continue;
        var direct = this.unwrapProxyUrl(raw);
        var candidates = [];
        if (direct && direct.indexOf('http') === 0) {
          var proxiedAudio = this.buildBiliAudioProxyUrl(direct);
          if (proxiedAudio) candidates.push(proxiedAudio);
        }
        if (raw) candidates.push(raw);
        if (direct) candidates.push(direct);
        for (var j = 0; j < candidates.length; j++) {
          var item = candidates[j];
          if (!item) continue;
          if (expanded.indexOf(item) === -1) expanded.push(item);
        }
      }
      return expanded;
    },
    fetchBiliBackgroundFallbackUrls: function (v) {
      var self = this;
      return new Promise(function (resolve) {
        if (!self.Fetch || !v || !v.bvid) { resolve([]); return; }
        self.Fetch.fetch(self.baseUrl + '/bili/video/url/' + v.bvid, { method: 'GET', timeout: 15 }).then(function (res) {
          if (!res || !res.ok) { resolve([]); return; }
          var data = null;
          try { data = JSON.parse(self.resText(res)); } catch (e) { data = null; }
          if (!data || data.code !== 1 || !data.data) { resolve([]); return; }
          resolve(self.collectPlayableUrls(data.data, true));
        }).catch(function () { resolve([]); });
      });
    },
    pickDirectVideoUrl: function (payload) {
      var candidates = this.collectPlayableUrls(payload, false);
      for (var i = 0; i < candidates.length; i++) {
        var direct = this.unwrapProxyUrl(candidates[i]);
        if (direct && direct.indexOf('http') === 0) return direct;
      }
      return '';
    },
    buildBiliProxyDownloadUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      var bridgeModule = this.bridge;
      if (!bridgeModule) {
        try { bridgeModule = require('bridge'); } catch (e) {}
      }
      try {
        if (bridgeModule && bridgeModule.Video && typeof bridgeModule.Video.getProxyUrl === 'function') {
          return bridgeModule.Video.getProxyUrl(
            url,
            'https://www.bilibili.com',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
            'https://www.bilibili.com'
          );
        }
      } catch (e) {}
      return '';
    },
    buildBiliAudioProxyUrl: function (url) {
      if (!url || typeof url !== 'string') return '';
      var shellModule = this.shell;
      var bridgeModule = this.bridge;
      if (!shellModule && bridgeModule && bridgeModule.Shell) shellModule = bridgeModule.Shell;
      if (!shellModule && typeof bridge !== 'undefined' && bridge.Shell) shellModule = bridge.Shell;
      if (!bridgeModule) {
        try { bridgeModule = require('bridge'); } catch (e) {}
      }
      try {
        if (shellModule && typeof shellModule.getAudioProxyUrl === 'function') {
          return shellModule.getAudioProxyUrl(
            url,
            'https://www.bilibili.com',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
            'https://www.bilibili.com'
          );
        }
        if (bridgeModule && bridgeModule.Video) {
          if (typeof bridgeModule.Video.getAudioProxyUrl === 'function') {
            return bridgeModule.Video.getAudioProxyUrl(
              url,
              'https://www.bilibili.com',
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
              'https://www.bilibili.com'
            );
          }
          if (typeof bridgeModule.Video.getProxyUrl === 'function') {
            return bridgeModule.Video.getProxyUrl(
              url,
              'https://www.bilibili.com',
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
              'https://www.bilibili.com'
            );
          }
        }
      } catch (e) {}
      return '';
    },
    fixCover: function (url) {
      return this.normalizeBiliCoverUrl(url);
    },
    getVideoUniqueKey: function (v) {
      if (!v || typeof v !== 'object') return '';
      if (v.bvid) return 'bvid:' + v.bvid;
      if (v.aid) return 'aid:' + v.aid;
      if (v.is_user && v.mid) return 'user:' + v.mid;
      if (v.is_fav_folder && v.media_id) return 'fav:' + v.media_id;
      if (v.is_bangumi && v.url) return 'bgm:' + v.url;
      if (v.title || v.author) return 'meta:' + (v.title || '') + '|' + (v.author || '');
      return '';
    },
    mergeUniqueVideos: function (existing, incoming) {
      var result = Array.isArray(existing) ? existing.slice() : [];
      if (!Array.isArray(incoming) || incoming.length === 0) return { list: result, added: 0 };
      var seen = {};
      for (var i = 0; i < result.length; i++) {
        var oldKey = this.getVideoUniqueKey(result[i]);
        if (oldKey) seen[oldKey] = true;
      }
      var added = 0;
      for (var j = 0; j < incoming.length; j++) {
        var item = incoming[j];
        var key = this.getVideoUniqueKey(item);
        if (key && seen[key]) continue;
        if (key) seen[key] = true;
        result.push(item);
        added++;
      }
      return { list: result, added: added };
    },
    resetRecommendState: function () {
      this.recommendNoMore = false;
      this.recommendAutoRetry = 0;
      this.freshIdx = 1;
      this.videos = [];
      this.tipText = '...';
    },
    onMainLoadMore: function () {
      if (this.isLoading) return;
      switch (this.tab) {
        case 'hot':
          if (this.listNoMore) return;
          this.getHot(true);
          break;
        case 'rcmd':
          if (this.recommendNoMore) return;
          this.getRecommend(true);
          break;
        case 'search_result':
          if (this.pageMap.search_result.hasMore) this.doSearch(true);
          break;
        case 'up_space':
          if (this.pageMap.up_space.hasMore) this.loadUpVideos(true);
          break;
        case 'fav_videos':
          if (this.pageMap.fav_videos.hasMore && this.currentFavFolder)
            this.loadFavVideos(this.currentFavFolder.media_id, true);
          break;
        case 'collection':
          if (this.pageMap.collection.hasMore && this.currentCollection)
            this.loadCollectionPage(true);
          break;
        case 'feed':
          if (this.pageMap.feed.hasMore) this.getFeed(true);
          break;
        case 'history':
          if (this.isLoggedIn && this.pageMap.history.hasMore) this.loadCloudHistory(true);
          break;
        case 'bangumi_eps': /* 不分页 */ break;
      }
    },

    resetListPage: function (key) {
      this.pageMap[key] = { page: 1, hasMore: true };
      this.listNoMore = false;
    },

    setSearchType: function (t) { this.searchType = t; },
    onSearchBtnClick: function () { this.doSearch(); },
    onHistoryClick: function (idx) {
      var kw = this.searchHistory[idx];
      if (kw) { this.keyword = kw; this.doSearch(); }
    },
    onUpBtnClick: function () {
      var v = this.currentVideo;
      if (v) this.goToUpSpace(v.author_mid || v.mid, v.author, '');
    },
    onDownloadClick: function () { this.downloadVideo(); },
    onDeleteLocal: function () { this.deleteLocalVideo(); },

    loadVideoRelation: function () {
      if (!this.Fetch || !this.isLoggedIn || !this.currentVideo.aid) {
        this.videoLiked = false;
        return;
      }
      var self = this;
      var aid = this.currentVideo.aid;
      var url = 'https://api.bilibili.com/x/web-interface/archive/relation?aid=' + encodeURIComponent(aid);
      this.Fetch.fetch(url, {
        method: 'GET',
        timeout: 10,
        headers: this.getBiliHeaders({
          'Referer': 'https://www.bilibili.com/video/' + (this.currentVideo.bvid || '')
        })
      }).then(function (res) {
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) {}
        if (data && data.code === 0 && data.data) {
          self.videoLiked = !!data.data.like;
          self.videoFollowed = !!data.data.attention;
        }
      }).catch(function () {});
    },
    actionLike: function () {
      if (!this.currentVideo.aid || !this.beginBiliAction('like', this.videoLiked ? '取消点赞中...' : '点赞中...')) return;
      var self = this;
      var targetLiked = !this.videoLiked;
      self.ensureBuvid3(function () {
        var csrf = self.getCsrf();
        if (!csrf) {
          self.finishBiliAction('like', '点赞失败: 登录凭据缺少 bili_jct');
          return;
        }
        var body = 'aid=' + encodeURIComponent(self.currentVideo.aid) + '&like=' + (targetLiked ? '1' : '2') + '&csrf=' + encodeURIComponent(csrf);
        var url = 'https://api.bilibili.com/x/web-interface/archive/like';
        var headers = self.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '')
        });
        self.Fetch.fetch(url, {
          method: 'POST',
          timeout: 10,
          headers: headers,
          body: body
        }).then(function (res) {
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw);
            if (data.code === 0 || (targetLiked && data.code === 65006)) {
              self.videoLiked = targetLiked;
              self.finishBiliAction('like', targetLiked ? '点赞成功' : '已取消点赞');
            } else {
              self.finishBiliAction('like', self.formatBiliActionError(targetLiked ? '点赞失败' : '取消点赞失败', data, '账号异常'));
            }
          } catch (e) { self.finishBiliAction('like', '点赞失败: 响应解析失败'); }
        }).catch(function () { self.finishBiliAction('like', '点赞失败: 网络错误'); });
      });
    },
    actionCoin: function () {
      if (!this.currentVideo.aid || !this.beginBiliAction('coin', '投币中...')) return;
      var self = this;
      self.ensureBuvid3(function () {
        var csrf = self.getCsrf();
        var body = 'aid=' + encodeURIComponent(self.currentVideo.aid) + '&multiply=1&select_like=0&csrf=' + encodeURIComponent(csrf);
        var url = 'https://api.bilibili.com/x/web-interface/coin/add';
        var headers = self.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '')
        });
        var p = self.Fetch.fetch(url, {
          method: 'POST',
          timeout: 10,
          headers: headers,
          body: body
        });
        p.then(function (res) {
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw);
            if (data.code === 0) self.finishBiliAction('coin', '投币成功');
            else self.finishBiliAction('coin', self.formatBiliActionError('投币失败', data, '账号异常'));
          } catch (e) { self.finishBiliAction('coin', '投币失败: 响应解析失败'); }
        }).catch(function () { self.finishBiliAction('coin', '投币失败: 网络错误'); });
      });
    },
    actionTriple: function () {
      if (!this.currentVideo.aid || !this.currentVideo.bvid || !this.beginBiliAction('triple', '三连中...')) return;
      var self = this;
      self.ensureBuvid3(function () {
        var csrf = self.getCsrf();
        var body = 'aid=' + encodeURIComponent(self.currentVideo.aid) + '&bvid=' + encodeURIComponent(self.currentVideo.bvid) + '&eab_x=2&ramval=0&source=web_normal&ga=1&spmid=333.788.0.0&statistics=' + encodeURIComponent('{"appId":100,"platform":5}') + '&csrf=' + encodeURIComponent(csrf);
        var url = 'https://api.bilibili.com/x/web-interface/archive/like/triple';
        var headers = self.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '')
        });
        var p = self.Fetch.fetch(url, {
          method: 'POST',
          timeout: 10,
          headers: headers,
          body: body
        });
        p.then(function (res) {
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw);
            if (data.code === 0) {
              self.videoLiked = true;
              self.finishBiliAction('triple', '三连成功');
            } else self.finishBiliAction('triple', self.formatBiliActionError('三连失败', data, '账号异常'));
          } catch (e) { self.finishBiliAction('triple', '三连失败: 响应解析失败'); }
        }).catch(function () { self.finishBiliAction('triple', '三连失败: 网络错误'); });
      });
    },
    actionFavorite: function () {
      if (!this.currentVideo.aid || !this.beginBiliAction('favorite', '获取收藏夹...')) return;
      var self = this;
      var mid = self.userInfo.mid || (self.credentials && self.credentials.dedeuserid);
      if (!mid) { self.finishBiliAction('favorite', '收藏失败: 未获取到用户信息'); return; }
      var url = 'https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + encodeURIComponent(mid);
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data && data.data.list && data.data.list.length > 0) {
            var folder = data.data.list[0];
            self.doFavoriteTo(folder.id);
          } else { self.finishBiliAction('favorite', self.formatBiliActionError('收藏失败', data, '无可用收藏夹')); }
        } catch (e) { self.finishBiliAction('favorite', '收藏失败: 响应解析失败'); }
      }).catch(function () { self.finishBiliAction('favorite', '收藏失败: 网络错误'); });
    },
    doFavoriteTo: function (folderId) {
      var self = this;
      self.videoUrl = '收藏中...';
      var csrf = self.getCsrf();
      var body = 'rid=' + encodeURIComponent(self.currentVideo.aid) + '&type=2&add_media_ids=' + encodeURIComponent(folderId) + '&del_media_ids=&csrf=' + encodeURIComponent(csrf);
      var url = 'https://api.bilibili.com/x/v3/fav/resource/deal';
      var p = self.Fetch.fetch(url, { 
        method: 'POST', 
        timeout: 10, 
        headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded', 'Origin': 'https://www.bilibili.com', 'Referer': 'https://www.bilibili.com/video/' + (self.currentVideo.bvid || '') }),
        body: body 
      });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0) self.finishBiliAction('favorite', '收藏成功');
          else self.finishBiliAction('favorite', self.formatBiliActionError('收藏失败', data, '账号异常'));
        } catch (e) { self.finishBiliAction('favorite', '收藏失败: 响应解析失败'); }
      }).catch(function () { self.finishBiliAction('favorite', '收藏失败: 网络错误'); });
    },
    actionFollow: function () {
      var mid = this.videoOwnerMid;
      if (!mid || !this.beginBiliAction('follow', this.videoFollowed ? '取消关注中...' : '关注中...')) return;
      var self = this;
      var csrf = self.getCsrf();
      var targetFollowed = !self.videoFollowed;
      var body = 'fid=' + encodeURIComponent(mid) + '&act=' + (targetFollowed ? '1' : '2') + '&re_src=11&csrf=' + encodeURIComponent(csrf);
      var url = 'https://api.bilibili.com/x/relation/modify';
      var p = self.Fetch.fetch(url, { 
        method: 'POST', 
        timeout: 10, 
        headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded', 'Origin': 'https://www.bilibili.com', 'Referer': 'https://space.bilibili.com/' }),
        body: body 
      });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0) {
            self.videoFollowed = targetFollowed;
            self.finishBiliAction('follow', targetFollowed ? '关注成功' : '已取消关注');
          } else self.finishBiliAction('follow', self.formatBiliActionError(targetFollowed ? '关注失败' : '取消关注失败', data, '账号异常'));
        } catch (e) { self.finishBiliAction('follow', '关注失败: 响应解析失败'); }
      }).catch(function () { self.finishBiliAction('follow', '关注失败: 网络错误'); });
    },

    onCardClick: function (v) {
      if (this.showModal) return;
      if (!v) return;
      this.restoreBackgroundAudioState();
      if (v.is_user) {
        this.goToUpSpace(v.mid, v.title, v.cover);
      } else if (v.is_fav_folder) {
        this.openFavFolder(v);
      } else if (v.is_bangumi) {
        this.openBangumi(v);
      } else if (v.is_bangumi_ep) {
        // ★ 点击番剧某一集 → 直接播放
        this.currentVideo = v;
        this.stopInlinePlayer();
        this.resetDetailCoverSize();
        this.prepareDetailCover(v);
        this.videoFollowed = false;
        this.videoUrl = '';
        this.detailOpenedAt = Date.now();
        this.showModal = true;
        this.loadVideoOwner(v);
        this.prepareComments(v);
      } else {
        this.currentVideo = v;
        this.stopInlinePlayer();
        this.resetDetailCoverSize();
        this.prepareDetailCover(v);
        this.videoUrl = '';
        this.videoLiked = false;
        this.videoFollowed = false;
        this.videoLikeLoading = false;
        this.detailOpenedAt = Date.now();
        this.showModal = true;
        this.loadVideoOwner(v);
        this.prepareComments(v);
        this.loadVideoRelation();
      }
    },
    closeVideoModal: function () {
      this.closeCommentImage();
      this.stopInlinePlayer();
      this.ownerLoadGeneration++;
      this.showModal = false;
      this.videoLiked = false;
      this.videoFollowed = false;
      this.videoLikeLoading = false;
      this.currentVideoOwner = {};
      this.detailCoverSnapshot = '';
      this.detailCoverFallback = '';
      this.detailCoverRetryCount = 0;
      this.detailCoverLoaded = false;
      this.actionLocks = { like: false, coin: false, triple: false, favorite: false, follow: false };
      this.resetComments();
    },
    // ★ 打开详情时预载评论区
    prepareComments: function (v) {
      this.commentsGeneration++;
      var oid = (v && v.aid) || (v && v.bvid ? this.bv2av(v.bvid) : 0);
      this.commentsOid = oid;
      if (oid && this.Fetch) {
        this.loadComments(true);
      } else {
        this.comments = [];
        this.commentsTop = [];
        this.commentsEnd = true;
        this.commentsLoading = false;
        this.commentsMsg = oid ? '' : '该视频暂无评论';
      }
    },
    resetComments: function () {
      this.commentsGeneration++;
      this.comments = [];
      this.commentsTop = [];
      this.commentsNext = 0;
      this.commentsEnd = false;
      this.commentsLoading = false;
      this.commentsMsg = '';
      this.commentsMode = 3;
      this.commentsOid = 0;
    },

    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var actualM = M.default ? M.default : M;
          this.bridge = actualM;
          this.shell = actualM.Shell || M.Shell || actualM;
          if (actualM.Fetch || M.Fetch) {
            this.Fetch = actualM.Fetch || M.Fetch;
          }
          this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null;
          this.videoPlayer = actualM.Video || M.Video || null;
          try {
            var FilesCtor = actualM.Files || M.Files;
            this.filesBridge = FilesCtor ? new FilesCtor() : actualM;
          } catch (e) {
            this.filesBridge = actualM.Files || M.Files || actualM;
          }
        }
      } catch (e) {}
    },

    loadDanmakuMode: function () {
      var mode = 'full';
      if (this.Dbase && typeof this.Dbase.read === 'function') {
        try {
          var stored = this.Dbase.read('bili_danmaku_mode_v1');
          if (stored === false || stored === 'off') mode = 'off';
          else if (stored === 'half') mode = 'half';
          else if (stored === true || stored === 'full') mode = 'full';
        } catch (e) {}
      }
      this.inlineDanmakuMode = mode;
      this.inlineDanmakuEnabled = mode !== 'off';
    },
    saveDanmakuMode: function (mode) {
      if (['off', 'half', 'full'].indexOf(mode) < 0) return;
      this.inlineDanmakuMode = mode;
      this.inlineDanmakuEnabled = mode !== 'off';
      if (this.Dbase && typeof this.Dbase.write === 'function') {
        try { this.Dbase.write('bili_danmaku_mode_v1', mode); } catch (e) {}
      }
    },
    nextDanmakuMode: function () {
      if (this.inlineDanmakuBackend === 'unsupported') return this.inlineDanmakuMode;
      var next = this.inlineDanmakuMode === 'off' ? 'half' : (this.inlineDanmakuMode === 'half' ? 'full' : 'off');
      this.saveDanmakuMode(next);
      return next;
    },

    applyUiViewport: function (width, height) {
      var w = Math.round(Number(width) || 0);
      var h = Math.round(Number(height) || 0);
      if (w < 1 || h < 1) return false;
      if (this.screenPlatform !== 'rk3562-y07' && w < h) { var swap = w; w = h; h = swap; }
      this.uiViewportWidth = w;
      this.uiViewportHeight = h;
      if (isCvi) {
        // The S6 page and native player both use the rotated 640x260 logical
        // viewport. Keep roughly half of it for the detail/player column.
        var oldCoverWidth = Math.max(1, Number(this.detailCoverWidth) || 300);
        var coverWidth = Math.floor(w * 0.47) - 20;
        this.detailCoverWidth = Math.max(300, Math.min(450, coverWidth));
        if (!this.detailCoverLoaded || !(this.detailCoverHeight > 0)) {
          this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * 9 / 16));
        } else {
          var currentAspect = Number(this.detailCoverHeight) / oldCoverWidth;
          if (!(currentAspect > 0.3 && currentAspect < 2.5)) currentAspect = 9 / 16;
          this.detailCoverHeight = this.clampDetailCoverHeight(Math.round(this.detailCoverWidth * currentAspect));
        }
      }
      return true;
    },

    measureUiViewport: function () {
      var self = this;
      // Keep UI layout in Falcon's global 936px design coordinate space.  A
      // hard-coded 1.5 multiplier made the S6 canvas 960px wide although the
      // app declares 936px, pushing the right column and fullscreen controls
      // beyond the visible edge. VideoPlayerSurface owns the separate mapping
      // from these design coordinates to Shell/cfg native coordinates.
      if ((isCvi || self.screenPlatform === 'rk3562-y07') && self.screenWidth > 0 && self.screenHeight > 0) {
        var cviViewport = calculateFalconDesignViewport(self.screenWidth, self.screenHeight, 936, self.screenPlatform === 'rk3562-y07');
        if (self.applyUiViewport(cviViewport.width, cviViewport.height)) self.updateCardLayout(true);
        return;
      }
      var measured = false;
      try {
        var dom = self.$page && self.$page.$dom;
        var root = self.$refs && self.$refs.appRoot;
        if (dom && typeof dom.getComponentRect === 'function' && root) {
          dom.getComponentRect(root, function (rect) {
            var size = rect && rect.size ? rect.size : rect;
            var width = size && Number(size.width);
            var height = size && Number(size.height);
            if (!(width > 0) && size) width = Number(size.right) - Number(size.left);
            if (!(height > 0) && size) height = Number(size.bottom) - Number(size.top);
            if (self.applyUiViewport(width, height)) self.updateCardLayout(true);
          });
          measured = true;
        }
      } catch (e) {}
      if (measured) return;
      var windowWidth = 0;
      var windowHeight = 0;
      try {
        if (typeof window !== 'undefined') {
          windowWidth = Number(window.innerWidth) || 0;
          windowHeight = Number(window.innerHeight) || 0;
        }
      } catch (e2) {}
      if (this.applyUiViewport(windowWidth, windowHeight)) return;
      this.applyUiViewport(this.screenWidth || 936, this.screenHeight || 266);
    },

    updateCardLayout: function (keepMeasuredViewport) {
      var w = 0;
      var logicalHeight = 0;
      try {
        var shell = this.shell || null;
        if (!shell && this.bridge && this.bridge.Shell) shell = this.bridge.Shell;
        if (!shell && typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        if (shell && shell.getScreenSize) {
          var size = shell.getScreenSize();
          if (size && size.width && size.height) {
            var sw = Number(size.width) || 0;
            var sh = Number(size.height) || 0;
            this.screenPlatform = typeof size.platform === 'string' ? size.platform : 'unknown';
            if (this.screenPlatform === 'rk3562-y07') {
              w = sw;
              logicalHeight = sh;
            } else {
              w = Math.max(sw, sh);
              logicalHeight = Math.min(sw, sh);
            }
          }
        }
      } catch (e) {}

      if (!w) {
        try { if (typeof window !== 'undefined' && window.innerWidth) w = Number(window.innerWidth) || 0; } catch (e) {}
      }
      if (!w) w = 960;

      this.screenWidth = w;
      this.screenHeight = logicalHeight || 266;

      if (!keepMeasuredViewport && !(this.uiViewportWidth > 0 && this.uiViewportHeight > 0)) {
        if (isCvi || this.screenPlatform === 'rk3562-y07') {
          var cviViewport = calculateFalconDesignViewport(this.screenWidth, this.screenHeight, 936, this.screenPlatform === 'rk3562-y07');
          this.applyUiViewport(cviViewport.width, cviViewport.height);
        }
        else this.applyUiViewport(this.screenWidth, this.screenHeight);
      }

      var columns = this.isY07Portrait ? 2 : 4;
      var appPaddingX = 8;
      var railWidth = this.isY07Portrait ? 0 : 56;
      var railMarginRight = this.isY07Portrait ? 0 : 6;
      var scrollPaddingX = this.isY07Portrait ? 84 : 12;
      var cardGap = this.isY07Portrait ? 24 : 8;
      var gapsX = cardGap * (columns - 1);

      var layoutWidth = Math.max(1, Number(this.uiViewportWidth) || w);
      var available = layoutWidth - appPaddingX - railWidth - railMarginRight - scrollPaddingX - gapsX;
      var cw = Math.floor(available / columns);
      if (!cw || cw < 60) cw = 60;
      this.cardWidth = cw;
      this.cardImgHeight = Math.floor((cw * 9) / 16);
    },

    cardBoxStyle: function (idx) {
      var i = Number(idx) || 0;
      var w = Number(this.cardWidth) || 0;
      if (!w) w = 200;
      var cardGap = this.isY07Portrait ? 24 : 8;
      var mr = this.isY07Portrait ? (i % 2 === 0 ? cardGap : 0) : ((i >= 3) ? 0 : cardGap);
      return { width: w + 'px', marginRight: mr + 'px' };
    },

    loadCredentials: function () {
      if (!this.Dbase) return;
      try {
        var c = this.Dbase.read('bili_credentials');
        if (c && c.sessdata) {
          c.sessdata = this.normalizeSessdata(c.sessdata);
          this.credentials = c; this.isLoggedIn = true; this.loginVerifyState = 'verifying'; this.softVerify();
          if (!c.buvid3) this.ensureBuvid3();
        }
      } catch (e) {}
    },
    saveCredentials: function (c, done) {
      if (!c || !String(c.sessdata || '').trim()) return false;
      c.sessdata = this.normalizeSessdata(c.sessdata);
      this.credentials = c; this.isLoggedIn = true; this.loginVerifyState = 'valid';
      if (this.Dbase) try { this.Dbase.write('bili_credentials', c); } catch (e) {}
      this.ensureBuvid3(done);
      return true;
    },
    clearCredentials: function () {
      this.credentials = null; this.isLoggedIn = false; this.userInfo = {}; this.debugInfo = ''; this.loginVerifyState = 'idle';
      if (this.Dbase) try { this.Dbase.write('bili_credentials', null); } catch (e) {}
    },
    describeBiliLoginPayload: function (payload) {
      var entries = [];
      var cookieNames = [];
      var seen = [];
      var self = this;
      function addCookieNamesFromText(text) {
        self.parseBiliCredentialText(text, { sessdata: '', bili_jct: '', dedeuserid: '', buvid3: '', refresh_token: '' }, cookieNames);
      }
      function visit(value, path, depth) {
        if (entries.length >= 100 || depth > 8) return;
        if (value === null) { entries.push({ path: path, type: 'null' }); return; }
        if (Array.isArray(value)) {
          entries.push({ path: path, type: 'array', length: value.length });
          for (var ai = 0; ai < value.length && entries.length < 100; ai++) visit(value[ai], path + '[' + ai + ']', depth + 1);
          return;
        }
        if (typeof value === 'object') {
          if (seen.indexOf(value) >= 0) return;
          seen.push(value);
          var keys = Object.keys(value).sort();
          entries.push({ path: path, type: 'object', keys: keys });
          if (typeof value.name === 'string' && typeof value.value !== 'undefined' && self.getBiliCredentialFieldName(value.name)) {
            if (cookieNames.indexOf(value.name) < 0) cookieNames.push(value.name);
          }
          for (var oi = 0; oi < keys.length && entries.length < 100; oi++) {
            visit(value[keys[oi]], path ? path + '.' + keys[oi] : keys[oi], depth + 1);
          }
          return;
        }
        if (typeof value === 'string') {
          entries.push({ path: path, type: 'string', length: value.length });
          if (/(?:^|\.)(url|cookie|cookies|cookie_string)$/i.test(path)) addCookieNamesFromText(value);
          return;
        }
        entries.push({ path: path, type: typeof value });
      }
      visit(payload, '$', 0);
      cookieNames.sort();
      return { entries: entries, cookie_names: cookieNames };
    },
    appendBiliLoginLog: function (stage, payload, meta) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var safeMeta = {};
      meta = meta || {};
      var allowed = ['outer_code', 'data_code', 'http_status'];
      for (var i = 0; i < allowed.length; i++) {
        var key = allowed[i];
        if (typeof meta[key] === 'number' && isFinite(meta[key])) safeMeta[key] = meta[key];
      }
      var status = String(meta.status || '').toLowerCase();
      if (['waiting', 'scanned', 'success', 'expired', 'unknown'].indexOf(status) >= 0) safeMeta.status = status;
      try {
        this.Dbase.appendLog('bili_login', JSON.stringify({
          stage: String(stage || 'unknown'),
          meta: safeMeta,
          shape: this.describeBiliLoginPayload(payload)
        }));
      } catch (e) {}
    },
    failBiliQrLogin: function (generation, stage, code, payload, meta) {
      if (generation !== this.pollGeneration) return false;
      this.appendBiliLoginLog('official_direct_failed', payload || {}, meta || {});
      var safeCode = (typeof code === 'number' && isFinite(code)) ? String(code) : '';
      this.stopPolling();
      this.qrError = stage + (safeCode ? '（code=' + safeCode + '）' : '');
      this.qrStatusText = '登录失败'; this.qrStatusColor = '#ff453a';
      return false;
    },
    finishBiliQrLogin: function (credentials, generation, payload, meta) {
      if (generation !== this.pollGeneration || !this.saveCredentials(credentials)) return false;
      this.appendBiliLoginLog('official_direct_success', payload || {}, meta || {});
      this.qrStatusText = '成功'; this.qrStatusColor = '#30d158'; this.qrError = '';
      this.stopPolling();
      var self = this;
      setTimeout(function () { self.softVerify(); self.tab = 'rcmd'; self.getRecommend(); }, 500);
      return true;
    },
    softVerify: function () {
      if (!this.Fetch || !this.credentials) return;
      var self = this; self.debugInfo = '...'; self.loginVerifyState = 'verifying';
      var url = 'https://api.bilibili.com/x/web-interface/nav';
      var p = self.Fetch.fetch(url, {
        method: 'GET', timeout: 10, headers: self.getBiliHeaders()
      });
      p.then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data && data.data.isLogin) {
            var d = data.data;
            self.userInfo = {
              uname: d.uname,
              mid: d.mid,
              level: d.level_info ? d.level_info.current_level : 0,
              face: d.face,
              is_login: true
            };
            self.isLoggedIn = true; self.loginVerifyState = 'valid'; self.debugInfo = '';
          } else if (data && (data.code === -101 || (data.code === 0 && data.data && data.data.isLogin === false))) {
            self.isLoggedIn = false; self.userInfo = {}; self.loginVerifyState = 'invalid'; self.debugInfo = data.message || '登录已失效';
          } else {
            self.loginVerifyState = 'verify_error'; self.debugInfo = (data && data.message) || '验证暂不可用';
          }
        } catch (e) { self.loginVerifyState = 'verify_error'; self.debugInfo = '验证响应解析失败'; }
      }).catch(function (err) { self.loginVerifyState = 'network_error'; self.debugInfo = '验证失败: ' + (err.message || String(err)); });
    },
    testUserInfo: function () { this.debugInfo = '...'; this.softVerify(); },
    closeLogin: function () { this.stopPolling(); },
    doLogout: function () { this.clearCredentials(); this.tab = 'mine'; this.generateQrCode(); },

    generateQrCode: function () {
      if (!this.Fetch) return;
      var self = this; self.stopPolling(); self.qrLoading = true; self.qrBase64 = ''; self.qrError = ''; self.debugInfo = '';
      self.qrKey = ''; self.qrStatusText = '正在生成二维码'; self.qrStatusColor = '#636366';
      var generation = self.pollGeneration;
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate';
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getLoginHeaders() });
      p.then(function (res) {
        if (generation !== self.pollGeneration) return;
        if (!res || !res.ok) { self.qrLoading = false; self.qrError = '获取二维码失败（HTTP ' + (res ? res.status : 0) + '）'; return; }
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          var qrData = data && data.data ? data.data : {};
          var qrUrl = String(qrData.url || '');
          var qrKey = String(qrData.qrcode_key || '');
          if (!data || Number(data.code) !== 0 || !qrUrl || !qrKey) { self.qrLoading = false; self.qrError = '登录服务未返回完整二维码'; return; }
          self.qrStatusText = '正在生成二维码'; self.qrStatusColor = '#636366';
          self.$nextTick(function () {
            makeQrDataUrlAsync(qrUrl, {
              errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6,
              generation: generation,
              isCancelled: function (value) { return Number(value) !== Number(self.pollGeneration); }
            }).then(function (result) {
              if (generation !== self.pollGeneration) return;
              self.qrLoading = false;
              self.qrBase64 = result && result.dataUrl ? result.dataUrl : '';
              self.recordQrPerformance('complete', result && result.stats);
              if (!isValidQrDataUrl(self.qrBase64)) {
                self.qrBase64 = ''; self.qrError = '二维码本地生成失败'; self.qrStatusText = '生成失败'; self.qrStatusColor = '#ff453a'; return;
              }
              self.qrKey = qrKey;
              self.qrStatusText = '请扫码'; self.qrStatusColor = '#0a84ff'; self.startPolling(generation);
            }).catch(function (qrError) {
              if (generation !== self.pollGeneration || (qrError && qrError.message === 'cancelled')) return;
              self.qrLoading = false; self.qrBase64 = ''; self.qrError = '二维码本地生成失败'; self.qrStatusText = '生成失败'; self.qrStatusColor = '#ff453a';
              self.recordQrPerformance('failed', null);
            });
          });
        } catch (e) { self.qrLoading = false; self.qrError = '二维码响应解析失败'; }
      }).catch(function () {
        if (generation !== self.pollGeneration) return;
        self.qrLoading = false; self.qrError = '获取二维码网络失败';
      });
    },
    recordQrPerformance: function (stage, stats) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var maxSlice = Math.max(0, Number(stats && stats.maxSliceMs) || 0);
      var matrix = Math.max(0, Number(stats && stats.matrixMs) || 0);
      var bucket = function (value) { return value <= 6 ? 'under6' : (value <= 16 ? 'under16' : 'over16'); };
      try {
        this.Dbase.appendLog('bili_qr_perf', JSON.stringify({
          stage: String(stage || '').slice(0, 16), slices: Math.max(0, Number(stats && stats.slices) || 0),
          maxSlice: bucket(maxSlice), matrix: bucket(matrix), elapsed: Math.max(0, Number(stats && stats.elapsedMs) || 0)
        }));
      } catch (e) {}
    },
    scheduleQrPoll: function (generation, delay) {
      var self = this;
      if (generation !== self.pollGeneration || !self.qrKey) return;
      self.pollTimer = setTimeout(function () { self.pollTimer = null; self.pollQrCode(generation); }, delay);
    },
    startPolling: function (generation) {
      if (typeof generation !== 'number') generation = this.pollGeneration;
      if (generation !== this.pollGeneration) return;
      if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
      this.pollInFlight = false;
      this.scheduleQrPoll(generation, 300);
    },
    stopPolling: function () {
      this.pollGeneration += 1;
      if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
      this.pollInFlight = false;
      this.qrLoading = false;
    },
    pollQrCode: function (generation) {
      if (!this.Fetch || !this.qrKey || generation !== this.pollGeneration || this.pollInFlight) return;
      var self = this;
      self.pollInFlight = true;
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=' + encodeURIComponent(self.qrKey);
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getLoginHeaders() });
      p.then(function (res) {
        if (generation !== self.pollGeneration) return;
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (!data || Number(data.code) !== 0 || !data.data) {
            self.qrError = '轮询服务异常'; self.scheduleQrPoll(generation, 3000); return;
          }
          var d = data.data;
          var code = Number(d.code);
          if (code === 86101) { self.qrStatusText = '等待扫码'; self.qrStatusColor = '#636366'; self.scheduleQrPoll(generation, 2500); }
          else if (code === 86090) { self.qrStatusText = '已扫码，请在手机确认'; self.qrStatusColor = '#ff9f0a'; self.scheduleQrPoll(generation, 1800); }
          else if (code === 86038) { self.qrStatusText = '已过期'; self.qrStatusColor = '#ff453a'; self.stopPolling(); }
          else if (code === 0) {
            var credentials = self.extractLoginCredentials(data);
            // Current Bilibili responses may return a success URL without
            // credentials and deliver the session in Set-Cookie on this same
            // poll. Do not issue a second poll: consume the captured headers.
            if (!credentials.sessdata) {
              var setCookie = self.getFetchResponseHeader(res, 'set-cookie');
              if (setCookie) {
                credentials = self.mergeBiliCredentials(
                  credentials,
                  self.extractLoginCredentials({ cookies: setCookie })
                );
              }
            }
            var meta = { outer_code: Number(data.code), data_code: code, status: 'success', http_status: Number(res.status) };
            if (!credentials.sessdata) return self.failBiliQrLogin(generation, '官方成功响应缺少 SESSDATA', code, data, meta);
            return self.finishBiliQrLogin(credentials, generation, data, meta);
          } else {
            self.qrStatusText = '未知状态'; self.qrStatusColor = '#ff9f0a'; self.scheduleQrPoll(generation, 2500);
          }
        } catch (e) { self.qrError = '轮询响应解析失败'; self.scheduleQrPoll(generation, 3000); }
      }).catch(function () {
        if (generation !== self.pollGeneration) return;
        self.qrError = '轮询网络失败'; self.scheduleQrPoll(generation, 3000);
      }).then(function () {
        if (generation === self.pollGeneration) self.pollInFlight = false;
      });
    },

    loadHistory: function () {
      if (this.isLoggedIn && this.credentials) {
        this.loadCloudHistory(false);
        return;
      }
      this.listNoMore = true;
      if (!this.Dbase) { this.tipText = '无历史记录'; this.videos = []; return; }
      try {
        var list = this.Dbase.read('bili_watch_history');
        if (!Array.isArray(list) || list.length === 0) { this.tipText = '无历史记录'; this.videos = []; return; }
        this.videos = list.map(function (item) {
          return { bvid: item.bvid, title: item.title, author: item.author, author_mid: item.author_mid || '', cover: item.cover, play: item.play, danmaku: item.danmaku };
        });
        this.tipText = '';
      } catch (e) { this.tipText = '读取失败'; this.videos = []; }
    },

    pickHistoryCover: function (item) {
      if (!item || typeof item !== 'object') return '';
      var cover = item.cover || '';
      if (!cover && Array.isArray(item.covers) && item.covers.length > 0) cover = item.covers[0] || '';
      if (!cover) cover = item.pic || '';
      return this.fixCover(cover);
    },

    pickHistoryPlay: function (item) {
      if (!item || typeof item !== 'object') return 0;
      var stat = item.stat || item.cnt_info || {};
      var play = stat.view;
      if (play === undefined || play === null || play === '') play = stat.play;
      if (play === undefined || play === null || play === '') play = item.play;
      play = parseInt(play || 0, 10);
      return isNaN(play) ? 0 : play;
    },

    enrichHistoryVideos: function (items) {
      var self = this;
      var list = Array.isArray(items) ? items : [];
      if (!self.Fetch || list.length === 0) return Promise.resolve(list);
      var tasks = [];
      for (var i = 0; i < list.length; i++) {
        (function (item) {
          if (!item) return;
          var needCover = !item.cover;
          var needPlay = !item.play;
          var needDanmaku = !item.danmaku;
          if (!needCover && !needPlay && !needDanmaku) return;
          if (!item.bvid && !item.aid) return;
          var url = 'https://api.bilibili.com/x/web-interface/view';
          if (item.bvid) url += '?bvid=' + encodeURIComponent(item.bvid);
          else url += '?aid=' + encodeURIComponent(String(item.aid || '0'));
          var task = self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
            .then(function (res) {
              if (!res || !res.ok) return;
              var raw = self.resText(res);
              var data = JSON.parse(raw);
              if (!data || data.code !== 0 || !data.data) return;
              var detail = data.data;
              if (needCover && !item.cover) item.cover = self.fixCover(detail.pic || detail.cover || '');
              if (needPlay && !item.play) {
                var play = detail.stat ? (detail.stat.view || detail.stat.play || 0) : 0;
                item.play = parseInt(play || 0, 10) || 0;
              }
              if (needDanmaku && !item.danmaku) {
                var danmaku = detail.stat ? (detail.stat.danmaku || 0) : 0;
                item.danmaku = parseInt(danmaku || 0, 10) || 0;
              }
              if (!item.author) item.author = (detail.owner && detail.owner.name) || item.author || '';
              if (!item.author_mid) item.author_mid = (detail.owner && detail.owner.mid) || item.author_mid || '';
            })
            .catch(function () {});
          tasks.push(task);
        })(list[i]);
      }
      if (tasks.length === 0) return Promise.resolve(list);
      return Promise.all(tasks).then(function () { return list; });
    },

    loadCloudHistory: function (append) {
      if (!this.Fetch) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.history;
      self.isLoading = true;

      if (!isAppend) {
        self.videos = []; self.tipText = '...'; self.listNoMore = false;
        st.page = 1; st.max = 0; st.view_at = 0; st.hasMore = true;
      }

      var url = 'https://api.bilibili.com/x/web-interface/history/cursor?ps=20&business=archive';
      if (st.max > 0) url += '&max=' + st.max + '&view_at=' + st.view_at;

      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var list = data.data.list || [];
            var incoming = list.map(function (v) {
              return {
                bvid: v.history ? v.history.bvid : '',
                aid: v.history ? v.history.oid : 0,
                title: v.title,
                cover: self.pickHistoryCover(v),
                author: v.author_name || '',
                author_mid: v.author_mid || '',
                play: self.pickHistoryPlay(v),
                danmaku: v.stat ? (v.stat.danmaku || 0) : 0,
                duration: v.duration || 0
              };
            });

            self.enrichHistoryVideos(incoming).then(function (readyList) {
              if (data.data.cursor) {
                st.max = data.data.cursor.max;
                st.view_at = data.data.cursor.view_at;
              }
              var hasMore = (list.length > 0) && (st.max > 0);

              if (isAppend) {
                var merged = self.mergeUniqueVideos(self.videos, readyList);
                self.videos = merged.list;
                if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
                else st.page++;
              } else {
                self.videos = readyList;
                if (!readyList.length) { self.tipText = '暂无云端历史'; st.hasMore = false; self.listNoMore = true; }
                else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
              }
              self.isLoading = false;
            }).catch(function () {
              if (data.data.cursor) {
                st.max = data.data.cursor.max;
                st.view_at = data.data.cursor.view_at;
              }
              var hasMore = (list.length > 0) && (st.max > 0);
              if (isAppend) {
                var merged = self.mergeUniqueVideos(self.videos, incoming);
                self.videos = merged.list;
                if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
                else st.page++;
              } else {
                self.videos = incoming;
                if (!incoming.length) { self.tipText = '暂无云端历史'; st.hasMore = false; self.listNoMore = true; }
                else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
              }
              self.isLoading = false;
            });
            return;
          } else { if (!isAppend) self.tipText = data.message || '获取失败'; }
        } catch (e) { if (!isAppend) self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },
    getRecommend: function (append) {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) { this.tipText = '请先登录'; this.goNav('mine'); return; }
      var self = this;
      var isAppend = !!append;
      self.isLoading = true;
      if (!isAppend) {
        self.recommendNoMore = false;
        self.recommendAutoRetry = 0;
        self.videos = [];
        self.tipText = '...';
      }
      var body = { sessdata: self.credentials.sessdata, bili_jct: self.credentials.bili_jct, dedeuserid: self.credentials.dedeuserid, fresh_idx: self.freshIdx, ps: 20 };
      var p = self.Fetch.fetch(self.baseUrl + '/bili/recommend', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = data.data.videos || [];
            self.freshIdx++;
            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added > 0) {
                self.recommendAutoRetry = 0;
                self.tipText = '';
              } else if (incoming.length > 0 && self.recommendAutoRetry < 2) {
                self.recommendAutoRetry++;
                self.isLoading = false;
                self.getRecommend(true);
                return;
              } else {
                self.recommendNoMore = true;
                if (!self.videos.length) self.tipText = '暂无推荐';
              }
            } else {
              self.videos = incoming;
              self.tipText = self.videos.length ? '' : '暂无推荐';
            }
          } else {
            self.tipText = data.error || '失败';
            if (!isAppend && self.tab === 'rcmd') { self.isLoading = false; self.tab = 'hot'; self.getHot(); return; }
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
          if (!isAppend && self.tab === 'rcmd') { self.isLoading = false; self.tab = 'hot'; self.getHot(); return; }
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.isLoading = false;
        self.tipText = err.message || String(err);
        if (!isAppend && self.tab === 'rcmd') { self.tab = 'hot'; self.getHot(); }
      });
    },
    getHot: function (append) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      var isAppend = !!append;
      self.isLoading = true;
      if (!isAppend) {
        self.videos = []; self.keyword = ''; self.tipText = '...';
        self.listNoMore = false;
        self.hotLoadLimit = 20;
      } else {
        self.hotLoadLimit += 40;
      }
      var p = self.Fetch.fetch(self.baseUrl + '/bili/hot?limit=' + self.hotLoadLimit, { method: 'GET', timeout: 15 });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = data.data.videos || [];
            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added === 0 || self.hotLoadLimit >= 100) self.listNoMore = true;
            } else {
              self.videos = incoming;
              if (!self.videos.length) self.tipText = '暂无热门';
            }
          } else { if (!isAppend) self.tipText = data.error || '失败'; }
        } else { if (!isAppend) self.tipText = 'HTTP ' + res.status; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    getFeed: function (append) {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) { this.tipText = '请先登录'; this.goNav('mine'); return; }
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.feed;
      self.isLoading = true;

      if (!isAppend) {
        self.videos = []; self.tipText = '...'; self.listNoMore = false;
        st.page = 1; st.offset = ''; st.hasMore = true;
      }

      var url = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video';
      if (st.offset) url += '&offset=' + encodeURIComponent(st.offset);

      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var items = data.data.items || [];
            var incoming = [];
            for (var i = 0; i < items.length; i++) {
              var item = items[i];
              if (!item || !item.modules || !item.modules.module_dynamic) continue;
              var major = item.modules.module_dynamic.major;
              if (!major || !major.archive) continue;
              var v = major.archive;
              var author = item.modules.module_author || {};
              incoming.push({
                bvid: v.bvid,
                aid: v.aid,
                title: v.title,
                cover: self.fixCover(v.cover || ''),
                author: author.name || '',
                author_mid: author.mid || '',
                play: v.stat ? v.stat.play : 0,
                danmaku: v.stat ? v.stat.danmaku : 0,
                duration: v.duration_text || ''
              });
            }
            
            if (data.data.offset) st.offset = data.data.offset;
            var hasMore = !!data.data.has_more;

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
              else st.page++;
            } else {
              self.videos = incoming;
              if (!incoming.length) { self.tipText = '暂无动态'; st.hasMore = false; self.listNoMore = true; }
              else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
            }
          } else { if (!isAppend) self.tipText = data.message || '获取失败'; }
        } catch (e) { if (!isAppend) self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    loadSearchHistory: function () {
      if (!this.Dbase) return;
      try { var h = this.Dbase.read('bili_search_history'); if (Array.isArray(h)) this.searchHistory = h; } catch (e) {}
    },
    saveSearchHistory: function (kw) {
      if (!this.Dbase || !kw) return;
      try {
        var idx = this.searchHistory.indexOf(kw); if (idx > -1) this.searchHistory.splice(idx, 1);
        this.searchHistory.unshift(kw); if (this.searchHistory.length > 20) this.searchHistory = this.searchHistory.slice(0, 20);
        this.Dbase.write('bili_search_history', this.searchHistory);
      } catch (e) {}
    },
    clearSearchHistory: function () { this.searchHistory = []; if (this.Dbase) try { this.Dbase.write('bili_search_history', []); } catch (e) {} },
    openKeyboardForSearch: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw !== null) this.keyword = kw;
    },
    doSearch: function (append) {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      var isAppend = !!append;

      if (!isAppend) {
        self.saveSearchHistory(self.keyword);
        self.tab = 'search_result';
        self.videos = [];
        self.tipText = '搜索中...';
        self.resetListPage('search_result');
      }

      var st = self.pageMap.search_result;
      self.isLoading = true;

      var p = self.Fetch.fetch(self.baseUrl + '/bili/search', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyword: self.keyword, page: st.page, type: self.searchType }) });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = [];
            if (self.searchType === 'user') {
              incoming = (data.data.users || []).map(function (u) { return { is_user: true, mid: u.mid, cover: u.face, title: u.uname, author: '粉丝: ' + self.formatNum(u.fans) }; });
            } else if (self.searchType === 'bangumi') {
              incoming = (data.data.bangumis || []).map(function (b) {
                return {
                  is_bangumi: true,
                  season_id: b.season_id,    // ← 补
                  media_id: b.media_id,      // ← 补
                  title: b.title,
                  cover: self.fixCover(b.cover || ''),
                  author: (b.areas || '') + (b.score ? ' · ★' + b.score : ''),
                  play: 0,
                  ep_size: b.ep_size,
                  score: b.score,
                  url: b.url,
                  cv: b.cv
                };
              });
            } else {
              incoming = data.data.videos || [];
            }

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added === 0 || incoming.length === 0) {
                st.hasMore = false;
                self.listNoMore = true;
              } else {
                st.page++;
              }
            } else {
              self.videos = incoming;
              if (incoming.length === 0) {
                self.tipText = '未找到';
                st.hasMore = false;
                self.listNoMore = true;
              } else {
                self.tipText = '';
                st.page = 2;
              }
            }
            if (st.page > 50) { st.hasMore = false; self.listNoMore = true; }
          } else { if (!isAppend) self.tipText = data.error || '失败'; }
        } else { if (!isAppend) self.tipText = 'HTTP ' + res.status; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    goToUpSpace: function (mid, uname, face) {
      if (!mid || !this.Fetch) return;
      this.closeVideoModal();
      this.tab = 'up_space';
      this.currentUp = { mid: mid, uname: uname || 'UP主', face: face || '', fans: '', sign: '' };
      this.videos = [];
      this.tipText = '加载中...';
      this.resetListPage('up_space');
      this.loadUpProfile(mid);
      this.loadUpVideos(false);
    },

    loadUpProfile: function (mid) {
      var self = this;
      var url = 'https://api.bilibili.com/x/web-interface/card?mid=' + mid;
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var card = data.data.card || {};
            if (self.currentUp && self.currentUp.mid == mid) {
              self.currentUp.uname = card.name || self.currentUp.uname;
              self.currentUp.face = self.fixCover(card.face || self.currentUp.face);
              self.currentUp.fans = self.formatNum(data.data.follower || 0) + ' 粉丝';
              self.currentUp.sign = card.sign || '';
            }
          }
        } catch (e) {}
      }).catch(function () {});
    },

    loadUpVideos: function (append) {
      if (!this.Fetch || !this.currentUp || this.isLoading) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.up_space;
      self.isLoading = true;

      var body = { mid: Number(self.currentUp.mid), page: st.page, page_size: 50 };
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }

      var p = self.Fetch.fetch(self.baseUrl + '/bili/up/videos', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var incoming = data.data.videos || [];
            var total = data.data.total || 0;

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (merged.added === 0 || incoming.length === 0) {
                st.hasMore = false; self.listNoMore = true;
              } else { st.page++; }
            } else {
              self.videos = incoming;
              if (!incoming.length) {
                self.tipText = '暂无投稿'; st.hasMore = false; self.listNoMore = true;
              } else {
                self.tipText = ''; st.page = 2;
              }
            }
            if (total > 0 && self.videos.length >= total) {
              st.hasMore = false; self.listNoMore = true;
            }
          } else { if (!isAppend) self.tipText = data.error || '获取失败'; }
        } else { if (!isAppend) self.tipText = 'HTTP ' + res.status; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    // ===== 收藏夹 =====
    goFav: function () {
      if (!this.isLoggedIn || !this.credentials) {
        this.tab = 'fav_folders'; this.tipText = '请先登录'; this.videos = [];
        this.goNav('mine'); return;
      }
      this.tab = 'fav_folders';
      this.currentFavFolder = null;
      this.loadFavFolders();
    },
    loadFavFolders: function () {
      if (!this.Fetch) return;
      var self = this;
      self.isLoading = true; self.videos = []; self.tipText = '加载收藏夹...';
      
      var mid = this.userInfo.mid || (this.credentials ? this.credentials.dedeuserid : '');
      var url = 'https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + mid;
      
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var folders = data.data.list || [];
            self.favFolders = folders;
            self.videos = folders.map(function (f) {
              return {
                is_fav_folder: true,
                media_id: f.id,
                title: f.title,
                cover: self.fixCover(f.cover || ''),
                author: '共 ' + (f.media_count || 0) + ' 个视频',
                play: 0
              };
            });
            if (!self.videos.length) self.tipText = '暂无收藏夹';
          } else { self.tipText = data.message || '失败'; }
        } catch (e) { self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { self.tipText = err.message || String(err); self.isLoading = false; });
    },
    openFavFolder: function (folder) {
      if (!folder || !folder.media_id) return;
      this.tab = 'fav_videos';
      this.currentFavFolder = { media_id: folder.media_id, title: folder.title, media_count: folder.author };
      this.resetListPage('fav_videos');
      this.loadFavVideos(folder.media_id, false);
    },
    loadFavVideos: function (media_id, append) {
      if (!this.Fetch) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.fav_videos;
      self.isLoading = true;

      if (!isAppend) { self.videos = []; self.tipText = '加载中...'; }

      var url = 'https://api.bilibili.com/x/v3/fav/resource/list?media_id=' + media_id + '&pn=' + st.page + '&ps=20&keyword=&order=mtime&type=0&tid=0&platform=web';
      
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getBiliHeaders() });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 0 && data.data) {
            var info = data.data.info || {};
            if (self.currentFavFolder && info.title)
              self.currentFavFolder.title = info.title;

            var list = data.data.medias || [];
            var incoming = list.map(function (v) {
              var upper = v.upper || {};
              return { bvid: v.bvid, aid: v.id, title: v.title,
                       cover: self.fixCover(v.cover || ''),
                       author: upper.name || '', author_mid: upper.mid || '',
                       play: v.cnt_info ? v.cnt_info.play : 0, 
                       danmaku: v.cnt_info ? v.cnt_info.danmaku : 0, 
                       duration: v.duration };
            });
            var hasMore = !!data.data.has_more;

            if (isAppend) {
              var merged = self.mergeUniqueVideos(self.videos, incoming);
              self.videos = merged.list;
              if (!hasMore || merged.added === 0) { st.hasMore = false; self.listNoMore = true; }
              else st.page++;
            } else {
              self.videos = incoming;
              if (!incoming.length) { self.tipText = '收藏夹为空'; st.hasMore = false; self.listNoMore = true; }
              else { self.tipText = ''; st.page = 2; if (!hasMore) { st.hasMore = false; self.listNoMore = true; } }
            }
          } else { if (!isAppend) self.tipText = data.message || '失败'; }
        } catch (e) { if (!isAppend) self.tipText = '解析失败'; }
        self.isLoading = false;
      }).catch(function (err) { if (!isAppend) self.tipText = err.message || String(err); self.isLoading = false; });
    },

    // ===== 视频合集 =====
    onCollectionBtnClick: function () {
      var v = this.currentVideo;
      if (!v || !v.bvid || !this.Fetch) return;
      var self = this;
      self.videoUrl = '获取合集中...';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/collection/' + v.bvid, { method: 'GET', timeout: 15 });
      p.then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) { self.videoUrl = '获取合集失败'; return; }
        if (!data.data.is_collection) { self.videoUrl = '该视频不属于任何合集'; return; }

        self.prevTabBeforeCollection = self.tab;
        self.prevVideosBeforeCollection = self.videos.slice();
        self.currentCollection = {
          season_id: data.data.season_id,
          mid: data.data.mid,
          season_title: data.data.season_title,
          ep_count: data.data.ep_count,
          parent_bvid: v.bvid
        };
        self.tab = 'collection';
        self.resetListPage('collection');

        var allEps = [];
        var sections = data.data.sections || [];
        sections.forEach(function (sec) {
          if (sec.episodes && Array.isArray(sec.episodes)) {
            allEps = allEps.concat(sec.episodes);
          }
        });

        if (allEps.length > 0) {
          self.videos = allEps.map(function (ep) {
            return {
              bvid: ep.bvid,
              aid: ep.aid,
              title: ep.title,
              cover: self.fixCover(ep.cover || ''),
              author: v.author || '',
              author_mid: v.author_mid || '',
              play: ep.play,
              danmaku: ep.danmaku,
              duration: ep.duration,
            };
          });
          self.pageMap.collection.hasMore = false;
          self.listNoMore = true;
        } else {
          self.videos = [];
          self.tipText = '合集为空';
          self.pageMap.collection.hasMore = false;
          self.listNoMore = true;
        }

        self.closeVideoModal();
      }).catch(function (err) {
        self.videoUrl = err.message || String(err);
      });
    },

    loadCollectionPage: function (append) {
      if (!this.Fetch || !this.currentCollection || this.isLoading) return;
      var self = this;
      var isAppend = !!append;
      var st = self.pageMap.collection;
      self.isLoading = true;

      var parentBvid = self.currentCollection.parent_bvid;
      if (!parentBvid) {
        self.tipText = '合集已全部加载';
        st.hasMore = false;
        self.listNoMore = true;
        self.isLoading = false;
        return;
      }

      var body = {
        bvid: parentBvid
      };
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/collection', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var allEps = data.data.episodes || [];
            if (Array.isArray(allEps) && allEps.length) {
              var incoming = allEps.map(function (ep) {
                return { bvid: ep.bvid, aid: ep.aid, title: ep.title,
                         cover: self.fixCover(ep.cover || ''),
                         play: ep.play, danmaku: ep.danmaku, duration: ep.duration };
              });
              if (isAppend) {
                var merged = self.mergeUniqueVideos(self.videos, incoming);
                self.videos = merged.list;
              } else {
                self.videos = incoming;
              }
              if (self.currentCollection) {
                self.currentCollection.ep_count = allEps.length;
              }
            } else {
              if (!isAppend) { self.tipText = '合集为空'; self.videos = []; }
            }
          }
        }
        st.hasMore = false;
        self.listNoMore = true;
        self.isLoading = false;
      }).catch(function () { st.hasMore = false; self.listNoMore = true; self.isLoading = false; });
    },

    closeCollection: function () {
      this.currentCollection = null;
      if (this.prevTabBeforeCollection) {
        this.tab = this.prevTabBeforeCollection;
        this.videos = this.prevVideosBeforeCollection || [];
        this.prevTabBeforeCollection = '';
        this.prevVideosBeforeCollection = [];
      } else {
        this.tab = 'hot'; this.getHot();
      }
    },

    // ===== 分P列表（类似合集） =====
    onPagesBtnClick: function () {
      var v = this.currentVideo;
      if (!v || !v.bvid || !this.Fetch) return;
      var self = this;
      self.tipText = '获取分P列表中...';
      self.isLoading = true;
      self.currentPages = [];
      self.prevTabBeforePages = self.tab;
      self.prevVideosBeforePages = self.videos.slice();
      self.tab = 'pages';

      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + v.bvid, { method: 'GET', timeout: 8 });
      p.then(function (res) {
        self.isLoading = false;
        if (!res.ok) { self.tipText = '分P列表加载失败'; self.closeVideoModal(); return; }
        var d = null;
        try { d = JSON.parse(self.resText(res)); } catch (e) {}
        if (!d || d.code !== 0 || !Array.isArray(d.data)) { self.tipText = '分P列表加载失败'; self.closeVideoModal(); return; }
        var arr = [];
        for (var i = 0; i < d.data.length; i++) {
          var pg = d.data[i];
          if (!pg || !pg.cid) continue;
          arr.push({
            cid: pg.cid,
            page: pg.page || (i + 1),
            title: pg.part || ('P' + (pg.page || (i + 1))),
            duration: pg.duration || 0
          });
        }
        if (arr.length <= 1) {
          self.tipText = '该视频为单P';
          self.currentPages = [];
        } else {
          self.currentPages = arr;
          self.tipText = '';
        }
        self.closeVideoModal();
      }).catch(function () {
        self.isLoading = false;
        self.tipText = '分P列表加载失败';
        self.closeVideoModal();
      });
    },

    closePages: function () {
      this.currentPages = [];
      this.pendingPageIndex = 0;
      if (this.prevTabBeforePages) {
        this.tab = this.prevTabBeforePages;
        this.videos = this.prevVideosBeforePages || [];
        this.prevTabBeforePages = '';
        this.prevVideosBeforePages = [];
      } else {
        this.tab = 'hot'; this.getHot();
      }
    },

    playBiliVideoAt: function (pi) {
      var pg = this.currentPages[pi];
      if (!pg || !this.currentVideo) return;
      this.pendingPageIndex = pi;
      this.playBiliVideo(this.currentVideo);
    },

    formatDuration: function (sec) {
      if (!sec) return '';
      var s = Math.floor(sec % 60);
      var m = Math.floor(sec / 60) % 60;
      var h = Math.floor(sec / 3600);
      var sStr = s < 10 ? '0' + s : '' + s;
      if (h > 0) return h + ':' + (m < 10 ? '0' + m : m) + ':' + sStr;
      return m + ':' + sStr;
    },

    // ===== 番剧 =====
    openBangumi: function (b) {
      if (!b || !this.Fetch) return;
      if (!b.season_id && !b.media_id) {
        this.tipText = '番剧信息不全';
        return;
      }
      var self = this;
      // 保存当前列表，便于返回
      self.prevTabBeforeBangumi = self.tab;
      self.prevVideosBeforeBangumi = self.videos.slice();

      self.tab = 'bangumi_eps';
      self.currentBangumi = {
        season_id: b.season_id,
        media_id: b.media_id,
        title: b.title,
        cover: b.cover
      };
      self.videos = [];
      self.tipText = '加载剧集中...';

      var body = {};
      if (b.season_id) body.season_id = Number(b.season_id);
      else if (b.media_id) body.media_id = Number(b.media_id);
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }

      var p = self.Fetch.fetch(self.baseUrl + '/bili/bangumi/detail', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (!res.ok) { self.tipText = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) { self.tipText = data.error || '加载失败'; return; }

        var d = data.data;
        if (self.currentBangumi) {
          self.currentBangumi.title = d.title || self.currentBangumi.title;
          self.currentBangumi.total_ep = d.total_ep;
        }
        var eps = d.episodes || [];
        if (!eps.length) { self.tipText = '暂无剧集'; return; }

        self.videos = eps.map(function (ep) {
          return {
            is_bangumi_ep: true,
            ep_id: ep.ep_id,
            cid: ep.cid,
            bvid: ep.bvid,
            aid: ep.aid,
            title: (ep.title ? ('第' + ep.title + '话') : '') + (ep.long_title ? (' ' + ep.long_title) : ''),
            cover: self.fixCover(ep.cover || d.cover || ''),
            author: d.title || '',
            play: 0,
            danmaku: 0,
            duration: ep.duration ? Math.round(ep.duration / 1000) : 0,
            badge: ep.badge || ''
          };
        });
        self.tipText = '';
      }).catch(function (err) { self.tipText = err.message || String(err); });
    },
    
    closeBangumi: function () {
      this.currentBangumi = null;
      if (this.prevTabBeforeBangumi) {
        this.tab = this.prevTabBeforeBangumi;
        this.videos = this.prevVideosBeforeBangumi || [];
        this.prevTabBeforeBangumi = '';
        this.prevVideosBeforeBangumi = [];
      } else {
        this.goSearchLanding();
      }
    },

    // ===== 播放记录 =====
    saveWatchHistory: function (v, url) {
      if (!this.Dbase || !v) return;
      try {
        var key = 'bili_watch_history'; var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var bvid = v.bvid || '';
        if (bvid) { for (var i = 0; i < list.length; i++) { if (list[i] && list[i].bvid === bvid) { list.splice(i, 1); break; } } }
        list.unshift({ bvid: bvid, title: v.title || '', author: v.author || '', author_mid: v.author_mid || v.mid || '', cover: v.cover || '', play: v.play || 0, danmaku: v.danmaku || 0, playUrl: url || '', time: Date.now() });
        if (list.length > 200) list = list.slice(0, 200);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    // ===== ★ 核心：B站视频播放流程 =====

    getVideoUrl: function () {
      var v = this.currentVideo;
      if (!v) { this.failInlinePlayer('未选择视频'); return; }

      // 本地视频
      if (v.is_local && v.localVideo) {
        this.videoUrl = v.localVideo;
        this.clearPlayerContext();
        this.stopBiliBackgroundAudio();
        this.startInlinePlayer(v, v.localVideo, null);
        return;
      }

      // ★ 番剧分集
      if (v.is_bangumi_ep) {
        if (!this.Fetch) { this.failInlinePlayer('网络组件未就绪'); return; }
        this.videoUrl = '获取中...';
        this.playBangumiEp(v);
        return;
      }

      if (!this.Fetch || !v.bvid) { this.failInlinePlayer('视频信息不完整'); return; }
      this.videoUrl = '获取中...';
      this.playBiliVideo(v);
    },

    // ★ 新增：播放番剧分集
    playBangumiEp: function (v) {
      var self = this;
      var generation = self.inlinePlayerGeneration;
      var body = {};
      if (v.ep_id) body.ep_id = Number(v.ep_id);
      if (v.cid) body.cid = Number(v.cid);
      if (self.credentials && self.credentials.sessdata) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }

      var p = self.Fetch.fetch(self.baseUrl + '/bili/bangumi/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        if (generation !== self.inlinePlayerGeneration || !self.showModal) return;
        if (!res.ok) { self.failInlinePlayer('获取播放地址失败: HTTP ' + res.status); return; }
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) { self.failInlinePlayer('播放地址响应解析失败'); return; }
        if (data.code !== 1 || !data.data || !data.data.play_url) {
          self.failInlinePlayer(data.error || '无播放地址（可能需要大会员或登录）');
          return;
        }
        var playUrl = data.data.play_url;
        var sourceInfo = self.extractVideoSourceInfo(data.data, playUrl, false);
        self.videoUrl = playUrl;

        // 番剧弹幕用 cid 取（复用已有 xml 接口）
        var danmakus = [];
        if (v.cid) {
          // 复用 /bili/video/danmaku/{bvid} 不行，因为没有 bvid
          // 用一个简单的 GET：直接请求 comment.bilibili.com，但前端有跨域问题
          // 这里偷懒：番剧暂不加载弹幕（或后端再加一个 by_cid 接口）
        }

        var context = self.writePlayerContext(v, danmakus, []);  // 番剧不展示推荐
        self.openPlayerWithCallback(v, playUrl, context, sourceInfo);
      }).catch(function (err) { if (generation === self.inlinePlayerGeneration) self.failInlinePlayer(err && err.message ? err.message : '获取播放地址失败'); });
    },

    // ===== Heartbeat =====
    bv2av: function (bvid) {
      if (!bvid || bvid.length !== 12) return 0;
      var table = 'fZodR9XQDSUm21yCkr6zBqiveYah8bt4xsWpHnJE7jL5VG3guMTKNPAwcF';
      var tr = {};
      for (var i = 0; i < 58; i++) tr[table[i]] = i;
      var s = [11, 10, 3, 8, 4, 6];
      var xor = 177451812;
      var add = 8728348608;
      var r = 0;
      for (var j = 0; j < 6; j++) r += tr[bvid[s[j]]] * Math.pow(58, j);
      return (r - add) ^ xor;
    },
    reportHeartbeat: function (v, pageIndex) {
      if (!this.Fetch || !this.isLoggedIn) return;
      var self = this;
      var pi = pageIndex || 0;
      var bvid = v.bvid;
      var aid = v.aid || (bvid ? self.bv2av(bvid) : 0);
      
      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + bvid, { method: 'GET', timeout: 5 });
      p.then(function(res) {
        var raw = self.resText(res);
        var cid = 0;
        try {
          var d = JSON.parse(raw);
          if (d.code === 0 && d.data && d.data.length > 0) {
            var pg = d.data[pi] || d.data[0];
            cid = pg ? pg.cid : 0;
          }
        } catch(e) {}
        
        var csrf = self.getCsrf();
        var hbBody = 'aid=' + aid + '&bvid=' + bvid + '&cid=' + cid + '&type=3&dt=2&played_time=1&real_played_time=1&realtime=1&play_type=1&csrf=' + csrf + '&spmid=333.788.0.0';
        self.Fetch.fetch('https://api.bilibili.com/x/click-interface/web/heartbeat', {
          method: 'POST',
          timeout: 5,
          headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded', 'Origin': 'https://www.bilibili.com', 'Referer': 'https://www.bilibili.com/video/' + bvid }),
          body: hbBody
        }).catch(function() {});
      }).catch(function() {});
    },

    // ★ 完整B站播放流程：获取地址 → 并行拉弹幕+推荐 → 写 context → 打开播放器 → 监听回调
    playBiliVideo: function (v) {
      var self = this;
      var generation = self.inlinePlayerGeneration;
      var bvid = v.bvid;
      var pageIndex = self.pendingPageIndex || 0;
      self.pendingPageIndex = 0;  // 用后即重置，避免后续普通播放沿用分P索引

      self.reportHeartbeat(v, pageIndex);

      var body = {
        bvid: bvid,
        page_index: pageIndex,
        force_quality: 16
      };

      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
        method: 'POST',
        timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      p.then(function (res) {
        if (generation !== self.inlinePlayerGeneration || !self.showModal) return;
        if (!res.ok) { self.failInlinePlayer('获取播放地址失败: HTTP ' + res.status); return; }
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) { self.failInlinePlayer('播放地址响应解析失败'); return; }
        if (data.code !== 1 || !data.data || !data.data.play_url) {
          self.failInlinePlayer('无播放地址');
          return;
        }

        var originalUrl = data.data.play_url;
        var sourceInfo = self.extractVideoSourceInfo(data.data, originalUrl, true);
        var playUrl = originalUrl;
        self.videoUrl = playUrl;
        self.saveWatchHistory(v, playUrl);

        // 后续拉弹幕、推荐等逻辑不变...
        var danmakus = [];
        var related = [];
        var pages = [];
        var done = 0;
        var total = 3;

        var onAllDone = function () {
          if (generation !== self.inlinePlayerGeneration || !self.showModal) return;
          var context = self.writePlayerContext(v, danmakus, related, pages, pageIndex, playUrl);
          self.openPlayerWithCallback(v, playUrl, context, sourceInfo);
        };

        var checkDone = function () {
          done++;
          if (done >= total) onAllDone();
        };

        // 拉弹幕
        var dp = self.Fetch.fetch(self.baseUrl + '/bili/video/danmaku/' + bvid, { method: 'GET', timeout: 8 });
        dp.then(function (r) {
          if (r.ok) {
            try {
              var dd = JSON.parse(self.resText(r));
              if (dd.code === 1 && dd.data && Array.isArray(dd.data.danmakus)) {
                danmakus = dd.data.danmakus;
              }
            } catch (e) {}
          }
          checkDone();
        }).catch(function () { checkDone(); });

        // 拉推荐
        var rp = self.Fetch.fetch(self.baseUrl + '/bili/video/related/' + bvid, { method: 'GET', timeout: 8 });
        rp.then(function (r) {
          if (r.ok) {
            try {
              var rd = JSON.parse(self.resText(r));
              if (rd.code === 1 && rd.data && Array.isArray(rd.data.videos)) {
                related = rd.data.videos.slice(0, 12);
              }
            } catch (e) {}
          }
          checkDone();
        }).catch(function () { checkDone(); });

        // 拉分P列表（多P视频供播放器切换）
        var pp = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + bvid, { method: 'GET', timeout: 8 });
        pp.then(function (r) {
          if (r.ok) {
            try {
              var pd = JSON.parse(self.resText(r));
              if (pd.code === 0 && Array.isArray(pd.data)) {
                var arr = [];
                for (var pi = 0; pi < pd.data.length; pi++) {
                  var pg = pd.data[pi];
                  if (!pg || !pg.cid) continue;
                  arr.push({
                    cid: pg.cid,
                    page: pg.page || (pi + 1),
                    title: pg.part || ('P' + (pg.page || (pi + 1))),
                    duration: pg.duration || 0
                  });
                }
                pages = arr;
              }
            } catch (e) {}
          }
          checkDone();
        }).catch(function () { checkDone(); });

      }).catch(function (err) { if (generation === self.inlinePlayerGeneration) self.failInlinePlayer(err && err.message ? err.message : '获取播放地址失败'); });
    },

    // ★ 写入播放器上下文
    writePlayerContext: function (v, danmakus, related, pages, pageIndex, playUrl) {
      var self = this;
      var pi = pageIndex || 0;
      try {
        // 精简推荐数据，只保留播放器需要的字段
        var relatedList = [];
        for (var i = 0; i < related.length; i++) {
          var r = related[i];
          if (!r || !r.bvid) continue;
          relatedList.push({
            bvid: r.bvid,
            title: r.title || '',
            cover: self.fixCover(r.cover || ''),
            author: r.author || '',
            play: r.play || 0,
            duration: r.duration || 0
          });
        }
        // 精简分P数据（url 由播放器按需向后端拉取，避免为全部P预取播放地址）
        var pageList = [];
        if (Array.isArray(pages)) {
          for (var j = 0; j < pages.length; j++) {
            var pg = pages[j];
            if (!pg || !pg.cid) continue;
            pageList.push({
              cid: pg.cid,
              page: pg.page || (j + 1),
              title: pg.title || ('P' + (pg.page || (j + 1))),
              duration: pg.duration || 0
            });
          }
        }
        // 当前播放分P的地址直接带进 context，播放器以此开播
        if (playUrl && pageList[pi]) {
          pageList[pi].url = playUrl;
        }
        var context = {
          bvid: v.bvid,
          aid: v.aid || 0,
          danmakus: danmakus,
          related: relatedList,
          pages: pageList,
          currentPageIndex: pi
        };
        if (self.Dbase) self.Dbase.write('bili_player_context', context);
        return context;
      } catch (e) { return null; }
    },

    // ===== 评论区（只读+翻页，直连 B 站主评论接口） =====
    modeActiveStyle: function () {
      return { backgroundColor: 'rgba(255, 102, 153, 0.16)' };
    },
    switchCommentsMode: function (mode) {
      if (this.commentsMode === mode) return;
      this.commentsMode = mode;
      this.loadComments(true);
    },
    loadComments: function (reset) {
      if (!this.Fetch || !this.commentsOid) return;
      var self = this;
      var generation = reset ? ++this.commentsGeneration : this.commentsGeneration;
      var requestOid = this.commentsOid;
      var requestMode = this.commentsMode;
      if (reset) {
        this.commentsNext = 0;
        this.comments = [];
        this.commentsTop = [];
        this.commentsEnd = false;
        this.commentsMsg = '';
        // A reset supersedes any in-flight request. Its completion is guarded
        // by generation, so it must not block the replacement request.
        this.commentsLoading = false;
      }
      if (this.commentsEnd || this.commentsLoading) return;
      this.commentsLoading = true;
      var url = 'https://api.bilibili.com/x/v2/reply/main?type=1&oid=' + requestOid +
        '&mode=' + requestMode + '&plat=1&next=' + this.commentsNext;
      this.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
        .then(function (res) {
          if (generation !== self.commentsGeneration || requestOid !== self.commentsOid || requestMode !== self.commentsMode) return;
          self.commentsLoading = false;
          if (!res.ok) { self.commentsMsg = '评论加载失败'; return; }
          var d = null;
          try { d = JSON.parse(self.resText(res)); } catch (e) {}
          if (!d || d.code !== 0 || !d.data) { self.commentsMsg = '评论加载失败'; return; }
          if (reset && Array.isArray(d.data.top_replies)) {
            for (var i = 0; i < d.data.top_replies.length; i++) {
              self.commentsTop.push(self.normalizeComment(d.data.top_replies[i], true));
            }
          }
          var arr = Array.isArray(d.data.replies) ? d.data.replies : [];
          for (var j = 0; j < arr.length; j++) {
            self.comments.push(self.normalizeComment(arr[j], false));
          }
          var cursor = d.data.cursor || {};
          if (typeof cursor.next === 'number') self.commentsNext = cursor.next;
          self.commentsEnd = !!(cursor.is_end || typeof cursor.next !== 'number');
        }).catch(function () {
          if (generation !== self.commentsGeneration || requestOid !== self.commentsOid || requestMode !== self.commentsMode) return;
          self.commentsLoading = false;
          self.commentsMsg = '评论加载失败';
        });
    },
    likeComment: function (comment) {
      if (!this.Fetch || !this.commentsOid || !comment || !comment.rpid || comment.likeLoading) return;
      var self = this;
      comment.likeLoading = true;
      var csrf = this.getCsrf();
      if (!csrf) {
        comment.likeLoading = false;
        this.commentsMsg = '评论点赞失败: 登录凭据缺少 bili_jct';
        return;
      }
      var body = 'type=1&oid=' + encodeURIComponent(this.commentsOid) + '&rpid=' + encodeURIComponent(comment.rpid) + '&action=1&csrf=' + encodeURIComponent(csrf);
      this.Fetch.fetch('https://api.bilibili.com/x/v2/reply/action', {
        method: 'POST',
        timeout: 10,
        headers: this.getBiliHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          'Origin': 'https://www.bilibili.com',
          'Referer': 'https://www.bilibili.com/video/' + (this.currentVideo.bvid || '')
        }),
        body: body
      }).then(function (res) {
        comment.likeLoading = false;
        var data = null;
        try { data = JSON.parse(self.resText(res)); } catch (e) {}
        if (data && data.code === 0) {
          comment.like = Number(comment.like || 0) + 1;
          comment.likeText = self.formatNum(comment.like);
          self.commentsMsg = '评论已点赞';
        } else {
          self.commentsMsg = self.formatBiliActionError('评论点赞失败', data, '账号异常');
        }
      }).catch(function (err) {
        comment.likeLoading = false;
        self.commentsMsg = err.message || '评论点赞失败';
      });
    },
    normalizeCommentPictures: function (content) {
      var source = content && Array.isArray(content.pictures) ? content.pictures : [];
      var pictures = [];
      for (var i = 0; i < source.length; i++) {
        var item = source[i] || {};
        var url = String(item.img_src || item.src || item.url || '');
        if (!url) continue;
        if (url.indexOf('//') === 0) url = 'https:' + url;
        else url = url.replace(/^http:\/\//i, 'https://');
        pictures.push({
          url: url,
          width: Number(item.img_width || item.width || 0),
          height: Number(item.img_height || item.height || 0)
        });
      }
      return pictures;
    },
    normalizeComment: function (c, isTop) {
      var member = (c && c.member) || {};
      var content = (c && c.content) || {};
      var msg = String(content.message || '');
      var replies = [];
      if (c && Array.isArray(c.replies)) {
        for (var i = 0; i < c.replies.length; i++) {
          var r = c.replies[i] || {};
          var rm = r.member || {};
          var rc = r.content || {};
          var rmsg = String(rc.message || '');
          if (rmsg.length > 120) rmsg = rmsg.substring(0, 120);
          replies.push({
            rpid: Number(r.rpid || 0),
            rootId: Number(r.root || c.rpid || 0),
            parentId: Number(r.parent || r.root || c.rpid || 0),
            uname: rm.uname || '',
            message: rmsg,
            like: Number(r.like || 0),
            likeText: this.formatNum(r.like || 0),
            pictures: this.normalizeCommentPictures(rc)
          });
        }
      }
      if (msg.length > 500) msg = msg.substring(0, 500);
      return {
        isTop: !!isTop,
        rpid: Number(c && c.rpid || 0),
        rootId: Number(c && (c.root || c.rpid) || 0),
        parentId: Number(c && (c.parent || c.rpid) || 0),
        avatar: this.fixCover(member.avatar || ''),
        uname: member.uname || '',
        message: msg,
        pictures: this.normalizeCommentPictures(content),
        like: c.like || 0,
        likeText: this.formatNum(c.like || 0),
        rcount: c.rcount || 0,
        ctime: c.ctime || 0,
        timeText: this.formatCommentTime(c.ctime || 0),
        replies: replies
      };
    },
    formatCommentTime: function (ts) {
      if (!ts) return '';
      var now = Date.now() / 1000;
      var diff = now - ts;
      if (diff < 60) return '刚刚';
      if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
      if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
      if (diff < 2592000) return Math.floor(diff / 86400) + '天前';
      var d = new Date(ts * 1000);
      var y = d.getFullYear();
      var m = d.getMonth() + 1;
      var day = d.getDate();
      return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
    },

    // ★ 清空播放器上下文（非B站视频时调用）
    clearPlayerContext: function () {
      if (!this.Dbase) return;
      try { this.Dbase.write('bili_player_context', null); } catch (e) {}
    },

    // ★ 打开播放器并监听推荐回调
    openPlayerWithCallback: function (v, playUrl, context, sourceInfo) {
      var self = this;
      self.stopBiliBackgroundAudio();

      // 清除旧的监听
      self.removePlayerListener();

      // 注册一次性监听
      self.playerEventHandler = function (e) {
        self.removePlayerListener();
        var rawData = (e && e.data !== undefined) ? e.data : e;
        if (!rawData) return;
        // 兼容：rawData 可能是对象或 JSON 字符串
        var evtData = rawData;
        if (typeof rawData === 'string') {
          try { evtData = JSON.parse(rawData); } catch (ex) { return; }
        }
        if (evtData && evtData.action === 'play_related' && evtData.bvid) {
          var newVideo = {
            bvid: evtData.bvid,
            title: evtData.title || '',
            author: evtData.author || '',
            cover: evtData.cover || '',
            play: evtData.play || 0,
            danmaku: 0
          };
          self.setPendingRelated(newVideo);
        }
      };
      $falcon.on('tools_video', self.playerEventHandler);

      // 在详情封面区域启动同一个播放器实例，全屏只切换其矩形。
      self.startInlinePlayer(v, playUrl, context, sourceInfo);
    },

    // ★ 移除播放器事件监听
    removePlayerListener: function () {
      if (this.playerEventHandler) {
        try { $falcon.off('tools_video', this.playerEventHandler); } catch (e) {}
        this.playerEventHandler = null;
      }
    },

    // ===== 下载 =====
    downloadVideo: function () {
      var v = this.currentVideo;
      if (!v || !v.bvid || !this.Fetch || typeof this.Fetch.fetch !== 'function') return;
      var self = this;
      self.videoUrl = '获取下载地址...';
      
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/url/' + v.bvid, { method: 'GET', timeout: 15 });
      if (!p || typeof p.then !== 'function') {
        self.videoUrl = 'Fetch 模块不支持 Promise';
        return;
      }

      p.then(function (res) {
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        
        var rawText = '';
        try { rawText = self.resText(res); } catch (e) { rawText = ''; }
        
        var data = null;
        try {
          data = typeof rawText === 'object' ? rawText : JSON.parse(rawText);
        } catch (e) {
          self.videoUrl = '解析返回数据失败';
          return;
        }

        if (!data || data.code !== 1 || !data.data) { self.videoUrl = '无法获取下载地址'; return; }
        
        var directUrl = '';
        try { directUrl = self.pickDirectVideoUrl(data.data); } catch (e) { directUrl = ''; }
        if (!directUrl) { self.videoUrl = '无法获取直链下载地址'; return; }
        
        var playUrl = directUrl;
        try { playUrl = self.buildBiliProxyDownloadUrl(directUrl) || directUrl; } catch (e) {}
        
        var name = 'video';
        try { name = self.safeName(v.title || v.bvid); } catch (e) {}
        
        var dir = self.localBase + '/' + v.bvid;
        
        var coverUrl = '';
        try { coverUrl = self.fixCover(v.cover || ''); } catch (e) {}
        if (coverUrl && coverUrl.indexOf('http') !== 0) coverUrl = '';
        
        var taskPayload = {
          v: v,
          localMeta: {
            bvid: v.bvid,
            title: v.title || '',
            author: v.author || '',
            author_mid: v.author_mid || v.mid || '',
            cover: coverUrl,
            play: v.play || 0,
            danmaku: v.danmaku || 0
          },
          playUrl: playUrl,
          coverUrl: coverUrl,
          dir: dir,
          name: name,
          partVideoPath: dir + '/' + name + '.mp4.part',
          finalVideoPath: dir + '/' + name + '.mp4'
        };
        var dispatched = false;
        if (typeof $falcon !== 'undefined') {
          try {
            if (typeof $falcon.trigger === 'function') {
              $falcon.trigger('bili_download_task', taskPayload);
              dispatched = true;
            } else if (typeof $falcon.emit === 'function') {
              $falcon.emit('bili_download_task', taskPayload);
              dispatched = true;
            }
            if (dispatched && $falcon.toast) $falcon.toast('已加入下载队列，请到桌面查看进度');
          } catch (e) {
            dispatched = false;
          }
        }
        if (!dispatched) {
          self.videoUrl = '下载事件派发失败';
          return;
        }
        try { self.closeVideoModal(); } catch (e) {}
      }).catch(function (err) {
        self.videoUrl = err.message || String(err);
        if (typeof $falcon !== 'undefined' && $falcon.toast) {
          try { $falcon.toast('获取下载地址失败: ' + self.videoUrl); } catch (e) {}
        }
      });
    },

    loadLocalVideos: function () {
      var generation = ++this.localVideosLoadGeneration;
      if (!this.Dbase) { this.tipText = '无本地视频'; this.videos = []; return; }
      var list = null;
      try { list = this.Dbase.read('bili_local_videos'); } catch (e) {}
      if (!Array.isArray(list) || list.length === 0) { this.tipText = '无本地视频'; this.videos = []; return; }
      var shell = this.shell;
      if (!shell || typeof shell.getFileSizeAsync !== 'function') {
        this.videos = this.mapLocalVideoItems(list);
        this.tipText = '';
        return;
      }

      var self = this;
      this.tipText = '检查本地视频...';
      Promise.all(list.map(function(item) {
        if (!item || !item.videoFile) return Promise.resolve({ item: item, size: -1 });
        return Promise.resolve(shell.getFileSizeAsync(item.videoFile))
          .then(function(size) { return { item: item, size: Number(size) }; })
          .catch(function() { return { item: item, size: null }; });
      })).then(function(results) {
        if (generation !== self.localVideosLoadGeneration || self.tab !== 'local') return;
        var invalid = [];
        for (var i = 0; i < results.length; i++) {
          var size = results[i].size;
          if (size !== null && isFinite(size) && size <= 0 && results[i].item) invalid.push(results[i].item);
        }

        var displayList = list;
        try {
          var latest = self.Dbase.read('bili_local_videos');
          if (Array.isArray(latest)) displayList = latest;
          if (invalid.length > 0) {
            var cleaned = displayList.filter(function(item) {
              for (var j = 0; j < invalid.length; j++) {
                if (item && item.bvid === invalid[j].bvid && item.videoFile === invalid[j].videoFile) return false;
              }
              return true;
            });
            if (cleaned.length !== displayList.length) self.Dbase.write('bili_local_videos', cleaned);
            displayList = cleaned;
          }
        } catch (e) {}
        self.videos = self.mapLocalVideoItems(displayList);
        self.tipText = displayList.length ? '' : '无本地视频';
      }).catch(function() {
        if (generation !== self.localVideosLoadGeneration || self.tab !== 'local') return;
        self.tipText = '读取失败';
        self.videos = [];
      });
    },
    mapLocalVideoItems: function (list) {
      return list.map(function (item) {
        var netCover = item.cover || ''; if (netCover.indexOf('//') === 0) netCover = 'https:' + netCover;
        var localCover = ''; if (item.coverFile) localCover = 'file://' + item.coverFile;
        return { is_local: true, bvid: item.bvid, title: item.title, author: item.author, cover: netCover, localCover: localCover, localVideo: item.videoFile, play: item.play, danmaku: item.danmaku, dir: item.dir, name: item.name };
      });
    },
    deleteLocalVideo: function () {
      var v = this.currentVideo; if (!v || !v.bvid || !this.Dbase) return;
      try {
        if (this.filesBridge && this.filesBridge.fsAction && v.dir) this.filesBridge.fsAction({ cmd: 'rm', path: v.dir });
        var key = 'bili_local_videos'; var list = this.Dbase.read(key); if (!Array.isArray(list)) list = [];
        for (var i = 0; i < list.length; i++) { if (list[i] && list[i].bvid === v.bvid) { list.splice(i, 1); break; } }
        this.Dbase.write(key, list);
      } catch (e) {}
      this.closeVideoModal(); this.loadLocalVideos();
    }
  },
  beforeDestroy: function () {
    if (this.initialContentTimer) {
      clearTimeout(this.initialContentTimer);
      this.initialContentTimer = null;
    }
    clearDesktopActivity(this, 'apps_bilis');
    this.cleanupInlineSystemControls();
    this.stopInlinePlayer();
    this.stopPolling();
    this.stopBackgroundAudioInfoPolling();
    this.removePlayerListener();
    this.clearPendingRelatedTimer();
  }
};
</script>

<style scoped>
.app { width: 100%; height: 100%; background-color: #000000; flex-direction: row; padding: 0 4px 0 0; }
.startup-cover { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #1c1c1e; z-index: 9999; justify-content: center; align-items: center; }
.startup-icon { width: 80px; height: 80px; transition-property: transform; transition-duration: 300ms; transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.rail { width: 56px; background-color: #1c1c1e; margin-right: 6px; padding: 20px 0; align-items: center; justify-content: center; }
.rail-sp { flex: 1; }

.nav-item { width: 56px; height: 50px; justify-content: center; align-items: center; margin-bottom: 12px; }
.nav-icon-box { width: 34px; height: 34px; position: relative; margin-bottom: 0px; }
.nav-icon { width: 34px; height: 34px; position: absolute; top: 0; left: 0; transition-property: opacity; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.nav-text-box { position: relative; width: 56px; height: 14px; align-items: center; justify-content: center; }
.nav-text { font-size: 10px; font-weight: 500; color: #9FA2AA; position: absolute; top: 0; transition-property: opacity; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.nav-text-active { color: #CE4E7B; }

.main { flex: 1; background-color: #000000; border-radius: 12px; padding-top: 4px; padding-bottom: 4px; }
.scroll { flex: 1; padding: 6px; }
.empty { justify-content: center; align-items: center; height: 240px; }
.empty-txt { color: #636366; font-size: 14px; }
.s-header { background-color: #1c1c1e; border-radius: 10px; padding: 12px; margin-bottom: 12px; }
.s-input-box { background-color: #2c2c2e; height: 44px; border-radius: 8px; justify-content: center; padding-left: 14px; margin-bottom: 12px; }
.s-input-txt { color: #8e8e93; font-size: 14px; }
.s-types { flex-direction: row; align-items: center; }
.s-type-btn { padding: 6px 12px; border-radius: 6px; margin-right: 6px; }
.s-type-txt { font-size: 13px; font-weight: 500; }
.s-go-btn { flex: 1; background-color: #0a84ff; height: 34px; border-radius: 6px; justify-content: center; align-items: center; margin-left: 8px; }
.s-go-txt { color: #ffffff; font-size: 13px; font-weight: bold; }
.s-history { padding: 4px; }
.sh-head { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.sh-title { color: #ffffff; font-size: 14px; font-weight: bold; }
.sh-clear { color: #636366; font-size: 12px; padding: 4px; }
.sh-list { flex-direction: row; flex-wrap: wrap; }
.sh-tag { background-color: #2c2c2e; padding: 6px 12px; border-radius: 16px; margin-right: 8px; margin-bottom: 8px; }
.sh-tag-txt { color: #d1d1d6; font-size: 12px; }
.sr-head { flex-direction: row; align-items: center; justify-content: space-between; background-color: #1c1c1e; padding: 10px 14px; border-radius: 10px; margin-bottom: 10px; }
.sr-kw { color: #ffffff; font-size: 14px; font-weight: bold; }
.up-head { flex-direction: row; align-items: center; background-color: #1c1c1e; padding: 16px; border-radius: 10px; margin-bottom: 12px; }
.up-face { width: 60px; height: 60px; border-radius: 30px; background-color: #2c2c2e; margin-right: 14px; }
.up-info { flex: 1; justify-content: center; }
.up-name { color: #ffffff; font-size: 18px; font-weight: bold; margin-bottom: 4px; }
.up-mid { color: #8e8e93; font-size: 12px; margin-bottom: 2px; }
.up-sign { color: #636366; font-size: 11px; lines: 1; text-overflow: ellipsis; }
.up-back { background-color: #2c2c2e; padding: 6px 14px; border-radius: 6px; }
.up-back-txt { color: #0a84ff; font-size: 12px; }
.dl-bar { background-color: #1c1c1e; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; }
.dl-bar-title { color: #ffffff; font-size: 12px; margin-bottom: 6px; lines: 1; text-overflow: ellipsis; }
.dl-bar-track { height: 6px; background-color: #2c2c2e; border-radius: 3px; overflow: hidden; margin-bottom: 4px; }
.dl-bar-fill { height: 6px; background-color: #5e5ce6; border-radius: 3px; }
.dl-bar-pct { color: #8e8e93; font-size: 11px; }
.vrow {
  flex-direction: row;
  margin-bottom: 10px;
}

.loadmore-bar {
  justify-content: center;
  align-items: center;
  padding: 16px 0 24px 0;
}

.loadmore-txt {
  color: #48484a;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.5px;
}

.vc {
  background-color: #161618;
  border-radius: 6px;
  margin-right: 0;
  padding: 0;
  overflow: hidden;
  flex-shrink: 0;
  opacity: 1;
  transform: translateY(0);
  animation: fadeInUp 0.4s ease-out 1;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.vc:active {
  opacity: 0.8;
}

.vph {
  background-color: transparent;
  border-width: 0;
}

.vi-box {
  width: 100%;
  position: relative;
  background-color: #252528;
}

.vi {
  width: 100%;
  height: 100%;
  border-top-left-radius: 6px;
  border-top-right-radius: 6px;
}
.vi-placeholder { justify-content: center; align-items: center; background-color: #252528; }
.vi-placeholder-txt { color: #636366; font-size: 12px; }

.vi-shadow {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 48px;
  background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0));
  z-index: 10;
}

.vi-stats {
  position: absolute;
  bottom: 6px;
  left: 8px;
  right: 8px;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  z-index: 11;
}

.vi-stat-item {
  flex-direction: row;
  align-items: center;
  margin-right: 12px;
}

.vi-stat-icon {
  width: 26px;
  height: 26px;
  margin-right: 2px;
}

.vi-stat-txt {
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
}

.vi-user {
  width: 80px;
  height: 80px;
  border-radius: 40px;
  background-color: #252528;
  margin-top: 24px;
  margin-bottom: 10px;
  margin-left: 45px;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.08);
}

.vb {
  flex: 1;
  padding: 10px 10px 12px 10px;
}

.vt {
  color: #f5f5f7;
  font-size: 13px;
  font-weight: 600;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 6px;
  line-height: 18px;
  letter-spacing: 0.2px;
}

.va {
  color: #8e8e93;
  font-size: 11px;
  font-weight: 500;
  margin-bottom: 3px;
}

.vs {
  color: #6e6e73;
  font-size: 10px;
  font-weight: 500;
}

.mine-page { flex: 1; }
.mine-container { padding: 24px; align-items: center; }
.mine-unlogin { width: 380px; background-color: #1c1c1e; border-radius: 14px; padding: 24px; align-items: center; }
.mine-title { color: #ffffff; font-size: 18px; font-weight: 600; margin-bottom: 20px; }
.mine-qr-zone { justify-content: center; align-items: center; width: 180px; height: 180px; background-color: #2c2c2e; border-radius: 12px; margin-bottom: 20px; }
.mine-qr-img { width: 160px; height: 160px; border-radius: 8px; background-color: #ffffff; margin-bottom: 10px; }
.mine-qr-st { font-size: 13px; font-weight: 500; text-align: center; }
.mine-btns { width: 100%; flex-direction: row; justify-content: center; }
.mine-btn { height: 44px; justify-content: center; align-items: center; border-radius: 10px; flex: 1; }
.mine-btn:active { opacity: 0.8; }
.mine-btn-primary { background-color: #ffffff; }
.mine-btn-danger { background-color: #ff453a; }
.mine-btn-txt { color: #ffffff; font-size: 15px; font-weight: 600; }
.mine-btn-txt-dark { color: #000000; }

.mine-userinfo { width: 420px; align-items: center; }
.mine-user-header { flex-direction: row; background-color: #1c1c1e; border-radius: 14px; padding: 20px; width: 100%; align-items: center; margin-bottom: 20px; }
.mine-user-avatar { width: 80px; height: 80px; border-radius: 40px; background-color: #2c2c2e; margin-right: 16px; border-width: 2px; border-color: rgba(255,255,255,0.1); }
.mine-user-meta { flex: 1; justify-content: center; }
.mine-user-name { color: #ffffff; font-size: 22px; font-weight: bold; margin-bottom: 6px; }
.mine-user-uid { color: #8e8e93; font-size: 13px; }

.mine-menu { width: 100%; background-color: #1c1c1e; border-radius: 14px; padding: 8px 16px; margin-bottom: 24px; }
.mine-menu-item { flex-direction: row; justify-content: space-between; align-items: center; height: 56px; border-bottom-width: 1px; border-bottom-color: #2c2c2e; }
.mine-menu-item:active { opacity: 0.7; }
.mine-menu-txt { color: #ffffff; font-size: 16px; font-weight: 500; }
.mine-menu-arrow { color: #636366; font-size: 16px; font-weight: bold; }

.ov { position: fixed; top: 0; left: 0; right: 0; bottom: 0; width: 100%; background-color: rgba(0, 0, 0, 0.88); z-index: 9999; justify-content: center; align-items: center; }

.pn { width: 520px; background-color: #1c1c1e; border-radius: 14px; padding: 16px; }
.pn-sm { width: 380px; }
/* 全屏详情弹窗：左信息右评论 */
.pn-full { width: 100%; height: 100%; border-radius: 0; padding: 10px; flex-direction: row; }
.dt-left { width: 320px; height: 100%; padding-right: 10px; border-right-width: 1px; border-right-color: #2c2c2e; }
.dt-cover-wrap { position: relative; width: 300px; height: 169px; border-radius: 8px; background-color: #000000; margin-bottom: 5px; }
.bili-inline-falcon-canvas { width: 100%; height: 100%; }
.dt-cover-image { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 3; border-radius: 8px; background-color: #2c2c2e; }
.dt-cover-pending { position: absolute; top: 0; left: 0; z-index: 4; justify-content: flex-end; align-items: center; padding-bottom: 10px; }
.dt-cover-pending-txt { color: #d1d1d6; font-size: 11px; background-color: rgba(0,0,0,0.58); border-radius: 9px; padding: 2px 8px; }
.bili-cover-play { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 4; justify-content: center; align-items: center; }
.bili-cover-play-image { width: 82px; height: 68px; }
.bili-cover-loading { position: absolute; z-index: 4; background-color: rgba(0,0,0,0.62); justify-content: center; align-items: center; border-radius: 16px; }
.bili-cover-loading-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.bili-player-interaction { background-color: transparent; }
.bili-inline-preview-local { z-index: 9; }
.bili-fullscreen-underlay { position: fixed; top: 0; left: 0; z-index: 10000; background-color: #000000; }
.bili-fullscreen-loading { position: fixed; top: 0; left: 0; z-index: 30050; justify-content: center; align-items: center; background-color: transparent; }
.bili-fullscreen-loading-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #ffffff; border-top-color: transparent; border-radius: 12px; animation: biliFullscreenSpin 0.8s linear infinite; }
.bili-fullscreen-loading-txt { color: #ffffff; font-size: 13px; margin-top: 8px; }
@keyframes biliFullscreenSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.bili-player-gesture-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 5; background-color: rgba(0,0,0,0.01); }
.bili-player-swipe-preview { position: absolute; left: 50%; top: 50%; width: 190px; height: 82px; margin-left: -95px; margin-top: -41px; z-index: 30045; border-radius: 12px; background-color: rgba(0,0,0,0.78); justify-content: center; align-items: center; }
.bili-player-swipe-arrow { color: #ffffff; font-size: 16px; line-height: 20px; }
.bili-player-swipe-delta { color: #ffffff; font-size: 17px; font-weight: 600; line-height: 24px; }
.bili-player-swipe-time { color: #d1d1d6; font-size: 12px; line-height: 18px; }
.bili-player-system-preview { position: absolute; left: 50%; top: 50%; width: 132px; height: 82px; margin-left: -66px; margin-top: -41px; z-index: 30045; border-radius: 12px; background-color: rgba(0,0,0,0.76); justify-content: center; align-items: center; }
.bili-player-system-icon { color: #ffffff; font-size: 18px; line-height: 20px; }
.bili-player-system-label { color: #ffffff; font-size: 12px; line-height: 18px; }
.bili-player-system-value { color: #ffffff; font-size: 15px; font-weight: 600; line-height: 20px; }
.bili-player-system-track { width: 104px; height: 4px; border-radius: 2px; background-color: rgba(255,255,255,0.28); overflow: hidden; }
.bili-player-system-fill { height: 4px; border-radius: 2px; background-color: #ffffff; }
.bili-player-topbar { position: absolute; top: 0; left: 0; height: 54px; z-index: 30030; background-color: rgba(0,0,0,0.72); }
.bili-player-bar-content { position: absolute; top: 0; left: 8px; height: 54px; flex-direction: row; align-items: center; }
.bili-player-title { flex: 1; min-width: 0; color: #ffffff; font-size: 13px; lines: 1; text-overflow: ellipsis; margin-left: 8px; margin-right: 6px; }
.bili-player-small-btn { height: 38px; min-width: 45px; padding-left: 7px; padding-right: 7px; justify-content: center; align-items: center; flex-shrink: 0; }
.bili-player-small-txt { color: #ffffff; font-size: 11px; }
.bili-player-bottombar { position: absolute; bottom: 0; left: 0; height: 54px; z-index: 30030; background-color: rgba(0,0,0,0.72); }
.bili-player-play-btn { width: 45px; height: 38px; justify-content: center; align-items: center; }
.bili-player-full-btn { width: 45px; height: 38px; border-radius: 5px; background-color: rgba(255,255,255,0.12); justify-content: center; align-items: center; }
.bili-player-icon-btn { justify-content: center; align-items: center; }
.bili-player-play-icon { width: 18px; height: 18px; }
.bili-player-back-icon { width: 18px; height: 18px; }
.bili-player-window-back { position: absolute; top: 6px; left: 6px; width: 36px; height: 36px; border-radius: 18px; z-index: 30040; background-color: rgba(0,0,0,0.62); }
.bili-window-play-float { position: absolute; left: 8px; bottom: 8px; width: 36px; height: 36px; border-radius: 18px; z-index: 30040; background-color: rgba(0,0,0,0.58); }
.bili-window-full-float { position: absolute; right: 8px; bottom: 8px; width: 36px; height: 36px; border-radius: 18px; z-index: 30040; background-color: rgba(0,0,0,0.58); }
.bili-window-progress-float { position: absolute; left: 52px; bottom: 6px; height: 40px; z-index: 30040; background-color: transparent; }
.bili-window-time-row { width: 100%; height: 16px; flex-direction: row; align-items: center; justify-content: space-between; }
.bili-window-time-pill { min-width: 32px; height: 14px; padding-left: 4px; padding-right: 4px; border-radius: 7px; background-color: rgba(0,0,0,0.52); color: #ffffff; font-size: 9px; line-height: 14px; text-align: center; }
.bili-window-seek { width: 100%; height: 24px; }
.bili-fullscreen-icon { position: relative; width: 19px; height: 15px; }
.bili-fullscreen-corner { position: absolute; width: 7px; height: 6px; border-color: #ffffff; }
.bili-fullscreen-tl { top: 0; left: 0; border-top-width: 2px; border-left-width: 2px; }
.bili-fullscreen-tr { top: 0; right: 0; border-top-width: 2px; border-right-width: 2px; }
.bili-fullscreen-bl { bottom: 0; left: 0; border-bottom-width: 2px; border-left-width: 2px; }
.bili-fullscreen-br { bottom: 0; right: 0; border-bottom-width: 2px; border-right-width: 2px; }
.bili-player-play-txt { color: #ffffff; font-size: 11px; }
.bili-player-time { width: 42px; color: #ffffff; font-size: 10px; text-align: center; }
.bili-player-seek { flex: 1; height: 38px; }
.dt-left-bottom-space { width: 300px; height: 12px; }
.cover-placeholder { justify-content: center; align-items: center; }
.cover-placeholder-txt { color: #636366; font-size: 13px; }
.dt-owner-row { height: 38px; flex-direction: row; align-items: center; margin-bottom: 5px; }
.dt-owner-identity { flex: 1; height: 38px; flex-direction: row; align-items: center; min-width: 0; }
.dt-owner-avatar { width: 32px; height: 32px; border-radius: 16px; background-color: #2c2c2e; margin-right: 8px; flex-shrink: 0; }
.dt-owner-avatar-placeholder { justify-content: center; align-items: center; }
.dt-owner-avatar-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.dt-owner-name { flex: 1; color: #ffffff; font-size: 13px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.dt-follow-btn { height: 30px; min-width: 72px; padding-left: 12px; padding-right: 12px; border-radius: 15px; background-color: #FF6699; justify-content: center; align-items: center; margin-left: 8px; }
.dt-follow-btn-active { background-color: #3a3a3c; }
.dt-follow-btn-txt { color: #ffffff; font-size: 12px; font-weight: 600; }
.p-title-l { font-size: 14px; margin-bottom: 2px; lines: 2; text-overflow: ellipsis; }
.p-meta-s { color: #8e8e93; font-size: 11px; margin-bottom: 6px; }
.dt-right { flex: 1; padding-left: 10px; }
.p-title { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 8px; lines: 2; text-overflow: ellipsis; }
.p-meta { color: #8e8e93; font-size: 12px; margin-bottom: 12px; }
.p-btns { flex-direction: row; }
.pb { height: 36px; justify-content: center; align-items: center; border-radius: 8px; flex: 1; margin-right: 6px; }
.pb:active { opacity: 0.7; }
.pb-w { background-color: #ffffff; }
.pb-g { background-color: #2c2c2e; }
.pb-b { background-color: #0a84ff; }
.pb-r { background-color: #ff453a; }
.pb-t { color: #ffffff; font-size: 13px; font-weight: 500; }
.pb-dark { color: #000000; }
.p-url { margin-top: 10px; background-color: #2c2c2e; padding: 8px; border-radius: 8px; }
.p-url-t { color: #0a84ff; font-size: 11px; lines: 2; text-overflow: ellipsis; }
.qr-zone { justify-content: center; align-items: center; margin-bottom: 12px; height: 110px; background-color: #2c2c2e; border-radius: 10px; }
.qr-img { width: 90px; height: 90px; border-radius: 8px; background-color: #ffffff; margin-bottom: 6px; }
.qr-st { font-size: 11px; text-align: center; }
.dbg { background-color: #2c2c2e; border-radius: 8px; padding: 6px; margin-bottom: 10px; max-height: 50px; }
.dbg-t { color: #636366; font-size: 10px; lines: 4; text-overflow: ellipsis; }

/* ===== 评论区 ===== */
.cm-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.cm-head-title { flex: 1; color: #ffffff; font-size: 15px; font-weight: 600; }
.cm-mode { padding: 5px 12px; border-radius: 14px; margin-left: 8px; justify-content: center; align-items: center; }
.cm-mode-a { margin-left: 0; }
.cm-mode-txt { color: #8e8e93; font-size: 12px; font-weight: 500; }
.cm-close { padding: 5px 12px; border-radius: 14px; margin-left: 8px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.cm-close-txt { color: #ffffff; font-size: 12px; font-weight: 500; }
.cm-tip { background-color: rgba(255, 102, 153, 0.12); border-radius: 8px; padding: 8px; margin-bottom: 8px; }
.cm-tip-txt { color: #FF6699; font-size: 12px; }
.cm-scroll { flex: 1; }
.cm-item { padding: 10px 4px; border-bottom-width: 1px; border-bottom-color: #2c2c2e; }
.cm-row { flex-direction: row; }
.cm-avatar { width: 34px; height: 34px; border-radius: 17px; background-color: #2c2c2e; margin-right: 10px; }
.cm-body { flex: 1; }
.cm-meta { flex-direction: row; align-items: center; }
.cm-uname { color: #8e8e93; font-size: 12px; font-weight: 500; }
.cm-uname-top { color: #FF6699; }
.cm-time { color: #636366; font-size: 11px; margin-left: 8px; }
.cm-msg { color: #ffffff; font-size: 13px; margin-top: 5px; lines: 6; text-overflow: ellipsis; }
.cm-pictures { flex-direction: row; flex-wrap: wrap; margin-top: 6px; }
.cm-picture { width: 96px; height: 96px; border-radius: 6px; background-color: #2c2c2e; margin-right: 6px; margin-bottom: 6px; }
.cm-sub { flex-direction: row; align-items: center; margin-top: 5px; }
.cm-like { color: #636366; font-size: 11px; }
.cm-rcount { color: #0a84ff; font-size: 11px; margin-left: 12px; }
.cm-children { background-color: #2c2c2e; border-radius: 8px; padding: 6px 8px; margin-top: 6px; }
.cm-child { margin-bottom: 3px; }
.cm-child-txt { color: #b0b0b5; font-size: 12px; lines: 3; text-overflow: ellipsis; }
.cm-child-like { color: #636366; font-size: 11px; margin-top: 3px; }
.cm-child-pictures { flex-direction: row; flex-wrap: wrap; margin-top: 4px; }
.cm-child-picture { width: 72px; height: 72px; border-radius: 5px; background-color: #1c1c1e; margin-right: 5px; margin-bottom: 5px; }
.comment-image-viewer { position: fixed; top: 0; left: 0; background-color: transparent; z-index: 40000; justify-content: center; align-items: center; }
.comment-image-viewer-backdrop { position: absolute; top: 0; left: 0; background-color: rgba(0,0,0,0.94); z-index: 40001; }
.comment-image-viewer-img { position: absolute; z-index: 40002; }
.comment-image-viewer-error { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 40002; justify-content: center; align-items: center; }
.comment-image-viewer-error-txt { color: #ffffff; font-size: 15px; }
.comment-image-viewer-close { position: absolute; top: 10px; right: 14px; width: 36px; height: 36px; border-radius: 18px; background-color: rgba(44,44,46,0.92); justify-content: center; align-items: center; z-index: 40003; }
.comment-image-viewer-close-txt { color: #ffffff; font-size: 24px; font-weight: 500; }
.cm-foot { height: 40px; justify-content: center; align-items: center; }
.cm-foot-txt { color: #636366; font-size: 12px; }
.cm-more { background-color: #2c2c2e; border-radius: 8px; margin-top: 8px; }
.cm-more-txt { color: #0a84ff; font-weight: 500; }

/* ===== 分P列表 ===== */
.pages-list { padding-bottom: 6px; }
.pg-item { flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 8px; padding: 10px 12px; margin-bottom: 6px; }
.pg-idx { width: 48px; color: #FF6699; font-size: 13px; font-weight: 600; }
.pg-title { flex: 1; color: #ffffff; font-size: 13px; lines: 1; text-overflow: ellipsis; margin-right: 8px; }
.pg-dur { color: #636366; font-size: 11px; }

/* Y07 compact portrait.  Full-bleed media remains edge-to-edge; interactive
 * controls use the 42px/83px Falcon equivalents of the 16dp/32dp safe area. */
.bili-y07-portrait { flex-direction: column; padding: 0; }
.y07-rail {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 8000;
  width: 100%; height: 249px; margin: 0; padding: 10px 42px 83px;
  flex-direction: row; align-items: center; justify-content: space-around;
  background-color: rgba(28,28,30,0.97);
}
.y07-nav-item { width: 190px; height: 146px; margin: 0; }
.y07-nav-icon-box { width: 76px; height: 76px; }
.y07-nav-icon { width: 76px; height: 76px; }
.y07-nav-text-box { width: 190px; height: 48px; }
.y07-nav-text { font-size: 36px; }
.y07-main { width: 100%; flex: 1; border-radius: 0; padding: 0 0 249px; }
.y07-scroll { padding: 83px 42px 42px; }
.y07-vrow { flex-wrap: wrap; margin-bottom: 0; }
.y07-vc { margin-bottom: 24px; border-radius: 20px; }
.y07-vi { border-top-left-radius: 20px; border-top-right-radius: 20px; }
.y07-vb { padding: 20px 18px 24px; }
.y07-vt { font-size: 34px; line-height: 46px; margin-bottom: 12px; }
.y07-va { font-size: 34px; }
.y07-vs { font-size: 32px; }
.y07-vi-stat-icon { width: 44px; height: 44px; }
.y07-vi-stat-txt { font-size: 34px; }
.y07-s-header { padding: 30px; border-radius: 26px; }
.y07-s-input-box { height: 125px; border-radius: 24px; padding-left: 34px; }
.y07-s-input-txt { font-size: 36px; }
.y07-s-type-btn,
.y07-s-go-btn { min-height: 125px; border-radius: 22px; justify-content: center; align-items: center; }
.y07-s-type-txt,
.y07-s-go-txt { font-size: 38px; }
.y07-mine-container { padding: 83px 42px 249px; }
.y07-mine-unlogin,
.y07-mine-userinfo { width: 100%; border-radius: 36px; }
.y07-mine-title { font-size: 48px; }
.y07-mine-qr-zone { width: 520px; height: 600px; border-radius: 32px; }
.y07-mine-qr-img { width: 470px; height: 470px; }
.y07-mine-qr-st { font-size: 36px; }
.y07-mine-btn,
.y07-mine-menu-item { min-height: 125px; }
.y07-mine-btn-txt,
.y07-mine-menu-txt { font-size: 36px; }

.y07-pn-full { flex-direction: column; padding: 0; background-color: #111113; }
.y07-dt-left {
  width: 100%; height: 1180px; flex-shrink: 0;
  padding: 83px 42px 30px; border-right-width: 0;
  border-bottom-width: 2px; border-bottom-color: #2c2c2e;
}
.y07-dt-cover-wrap { border-radius: 28px; margin-bottom: 22px; }
.y07-dt-cover-image { border-radius: 28px; }
.y07-bili-cover-play-image { width: 180px; height: 149px; }
.y07-dt-owner-row { height: 125px; margin-bottom: 12px; }
.y07-dt-owner-identity { height: 125px; }
.y07-dt-owner-avatar { width: 94px; height: 94px; border-radius: 47px; margin-right: 22px; }
.y07-dt-owner-name { font-size: 36px; }
.y07-dt-follow-btn { min-width: 190px; height: 104px; border-radius: 52px; }
.y07-dt-follow-btn-txt { font-size: 38px; }
.y07-p-title-l { font-size: 42px; line-height: 54px; margin-bottom: 12px; }
.y07-p-meta-s { font-size: 34px; margin-bottom: 20px; }
.y07-p-btns { flex-wrap: wrap; }
.y07-pb { min-width: 190px; height: 104px; border-radius: 24px; margin: 6px; }
.y07-pb-t { font-size: 38px; }
.y07-dt-right { width: 100%; min-height: 900px; flex: 1; padding: 30px 42px 83px; }
.y07-cm-head { min-height: 125px; }
.y07-cm-head-title { font-size: 42px; }
.y07-cm-mode,
.y07-cm-close { min-width: 125px; min-height: 94px; border-radius: 47px; }
.y07-cm-mode-txt,
.y07-cm-close-txt { font-size: 29px; }
.y07-cm-item { padding: 26px 0; }
.y07-cm-avatar { width: 94px; height: 94px; border-radius: 47px; margin-right: 22px; }
.y07-cm-uname { font-size: 31px; }
.y07-cm-time { font-size: 26px; }
.y07-cm-msg { font-size: 34px; line-height: 48px; }
.y07-cm-picture { width: 250px; height: 250px; border-radius: 18px; }
.y07-cm-child-picture { width: 190px; height: 190px; }
.y07-comment-image-viewer-close { top: 83px; right: 42px; width: 125px; height: 125px; border-radius: 63px; }
.y07-comment-image-viewer-close-txt { font-size: 70px; }
.y07-bili-player-topbar,
.y07-bili-player-bottombar { height: 146px; }
.y07-bili-player-bar-content { height: 146px; }
.y07-bili-player-small-btn,
.y07-bili-player-play-btn { min-width: 125px; height: 125px; }
.y07-bili-player-small-txt { font-size: 29px; }
.y07-bili-player-title { font-size: 34px; }
.y07-bili-player-play-icon,
.y07-bili-player-back-icon { width: 52px; height: 52px; }
.y07-bili-player-time { width: 110px; font-size: 28px; }
.y07-bili-player-seek { height: 100px; }
</style>
