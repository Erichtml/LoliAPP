<template>
  <div class="app" ref="appRoot">
    <!-- ★ 内嵌播放器 native 视频面：X7 平台只通过“页面根持有的 hole”暴露 KMS 视频面，
         弹窗/scroller 内嵌的 hole 无法穿透页面根渲染层、且会被不透明弹窗遮罩盖住（历史验证结论）。
         因此按详情弹窗左半屏(.dt-left)的屏幕矩形在页面根挂固定定位 hole，让视频面透出弹窗遮罩之上。 -->
    <!-- ★ hole：播放时挂载在视频矩形。穿透区域在该平台卸载后不重绘（遗留透明黑区），
         由关闭后的列表子树整体重挂（contentEpoch）以新绘制内容覆盖。 -->
    <hole v-if="embeddedVideo" class="bili-embed-video-hole" :style="embeddedHoleStyle"></hole>
    <!-- 启动动画罩子 -->
    <div v-if="showCover" class="startup-cover" :style="{ opacity: coverOpacity }">
      <image class="startup-icon" :src="require('../../res/desktop/bili5.png')" :style="{ transform: 'scale(' + iconScale + ')' }"></image>
    </div>
    
    <div class="rail" :key="'rail' + contentEpoch">
      <div class="rail-sp"></div>

      <!-- Home -->
      <div class="nav-item" @click="goNav('home')" @tap="goNav('home')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/home.png')" :style="{ opacity: isNavActive('home') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/home_chose.png')" :style="{ opacity: isNavActive('home') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('home') ? 0 : 1 }">首页</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('home') ? 1 : 0 }">首页</text>
        </div>
      </div>

      <!-- Search -->
      <div class="nav-item" @click="goNav('search')" @tap="goNav('search')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/search.png')" :style="{ opacity: isNavActive('search') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/search_chose.png')" :style="{ opacity: isNavActive('search') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('search') ? 0 : 1 }">搜索</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('search') ? 1 : 0 }">搜索</text>
        </div>
      </div>

      <!-- Local (More) -->
      <div class="nav-item" @click="goNav('local')" @tap="goNav('local')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/more.png')" :style="{ opacity: isNavActive('local') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/more_chose.png')" :style="{ opacity: isNavActive('local') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('local') ? 0 : 1 }">收藏</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('local') ? 1 : 0 }">收藏</text>
        </div>
      </div>

      <!-- Mine -->
      <div class="nav-item" @click="goNav('mine')" @tap="goNav('mine')">
        <div class="nav-icon-box">
          <image class="nav-icon" :src="require('../../res/bilis/mine.png')" :style="{ opacity: isNavActive('mine') ? 0 : 1 }"></image>
          <image class="nav-icon" :src="require('../../res/bilis/mine_chose.png')" :style="{ opacity: isNavActive('mine') ? 1 : 0 }"></image>
        </div>
        <div class="nav-text-box">
          <text class="nav-text" :style="{ opacity: isNavActive('mine') ? 0 : 1 }">我的</text>
          <text class="nav-text nav-text-active" :style="{ opacity: isNavActive('mine') ? 1 : 0 }">我的</text>
        </div>
      </div>

      <div class="rail-sp"></div>
    </div>

    <div class="main" :key="'main' + contentEpoch">
      <scroller v-if="tab === 'search_landing'" class="scroll">
        <div class="s-header">
          <div class="s-input-box" @click="openKeyboardForSearch" @tap="openKeyboardForSearch">
            <text class="s-input-txt" :style="keyword ? { color: '#ffffff' } : {}">{{ keyword || '点击输入搜索内容...' }}</text>
          </div>
          <div class="s-types">
            <div class="s-type-btn" :style="stbs('video')" @click="setSearchType('video')" @tap="setSearchType('video')">
              <text class="s-type-txt" :style="stfs('video')">视频</text>
            </div>
            <div class="s-type-btn" :style="stbs('user')" @click="setSearchType('user')" @tap="setSearchType('user')">
              <text class="s-type-txt" :style="stfs('user')">UP主</text>
            </div>
            <div class="s-type-btn" :style="stbs('bangumi')" @click="setSearchType('bangumi')" @tap="setSearchType('bangumi')">
              <text class="s-type-txt" :style="stfs('bangumi')">番剧</text>
            </div>
            <div class="s-go-btn" @click="onSearchBtnClick" @tap="onSearchBtnClick">
              <text class="s-go-txt">搜索</text>
            </div>
          </div>
        </div>
        <div class="s-history" v-if="searchHistory.length > 0">
          <div class="sh-head">
            <text class="sh-title">搜索历史</text>
            <text class="sh-clear" @click="clearSearchHistory" @tap="clearSearchHistory">清空</text>
          </div>
          <div class="sh-list">
            <div class="sh-tag" v-for="(item, idx) in searchHistory" :key="idx" @click="onHistoryClick(idx)" @tap="onHistoryClick(idx)">
              <text class="sh-tag-txt">{{ item }}</text>
            </div>
          </div>
        </div>
      </scroller>

      <scroller v-else-if="tab === 'mine'" class="scroll mine-page">
        <div class="mine-container">
          <div v-if="!isLoggedIn" class="mine-unlogin">
            <text class="mine-title">Bilibili 登录</text>
            <div v-if="qrLoading" class="mine-qr-zone"><text class="empty-txt">...</text></div>
            <div v-else-if="qrBase64" class="mine-qr-zone">
              <image class="mine-qr-img" :src="qrBase64" resize="contain" mode="aspectFit"></image>
              <text class="mine-qr-st" :style="{ color: qrStatusColor }">{{ qrStatusText }}</text>
            </div>
            <div v-else class="mine-qr-zone"><text class="empty-txt">{{ qrError || '点击生成二维码' }}</text></div>
            <div v-if="debugInfo" class="dbg"><text class="dbg-t">{{ debugInfo }}</text></div>
            <div class="mine-btns">
              <div class="mine-btn mine-btn-primary" @click="generateQrCode" @tap="generateQrCode">
                <text class="mine-btn-txt mine-btn-txt-dark">{{ qrBase64 ? '刷新二维码' : '生成二维码' }}</text>
              </div>
            </div>
          </div>
          <div v-else class="mine-userinfo">
            <div class="mine-user-header">
              <image class="mine-user-avatar" :src="userInfo.face || 'https://i0.hdslb.com/bfs/face/member/noface.jpg'" resize="cover" mode="aspectFill"></image>
              <div class="mine-user-meta">
                <text class="mine-user-name">{{ userInfo.uname || 'User' }}</text>
                <text class="mine-user-uid">UID: {{ userInfo.mid || '-' }} · Lv: {{ userInfo.level || 0 }}</text>
              </div>
            </div>
            <div v-if="debugInfo" class="dbg"><text class="dbg-t">{{ debugInfo }}</text></div>
            
            <div class="mine-menu">
              <div class="mine-menu-item" @click="goHistory" @tap="goHistory">
                <text class="mine-menu-txt">历史记录</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item" @click="goFav" @tap="goFav">
                <text class="mine-menu-txt">我的收藏</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item" @click="goFeed" @tap="goFeed">
                <text class="mine-menu-txt">我的动态</text>
                <text class="mine-menu-arrow">></text>
              </div>
              <div class="mine-menu-item" @click="testUserInfo" @tap="testUserInfo">
                <text class="mine-menu-txt">验证登录状态</text>
                <text class="mine-menu-arrow">></text>
              </div>
            </div>
            
            <div class="mine-btns">
              <div class="mine-btn mine-btn-danger" @click="doLogout" @tap="doLogout">
                <text class="mine-btn-txt">退出登录</text>
              </div>
            </div>
          </div>
        </div>
      </scroller>

      <scroller v-else-if="tab === 'local'" class="scroll" :scroll-top="healScrollTop" @scroll="onListScroll">
        <div class="fav-layout">
          <div class="fav-side">
            <div class="fav-side-item" :style="{ backgroundColor: localSubTab === 'downloads' ? '#2c2c2e' : 'transparent' }" @click="setLocalSubTab('downloads')" @tap="setLocalSubTab('downloads')">
              <text class="fav-side-txt" :style="{ color: localSubTab === 'downloads' ? '#CE4E7B' : '#8e8e93' }">本地下载</text>
            </div>
            <div class="fav-side-item" :style="{ backgroundColor: localSubTab === 'history' ? '#2c2c2e' : 'transparent' }" @click="setLocalSubTab('history')" @tap="setLocalSubTab('history')">
              <text class="fav-side-txt" :style="{ color: localSubTab === 'history' ? '#CE4E7B' : '#8e8e93' }">本地历史</text>
            </div>
            <div class="fav-side-item" :style="{ backgroundColor: localSubTab === 'fav_videos' ? '#2c2c2e' : 'transparent' }" @click="setLocalSubTab('fav_videos')" @tap="setLocalSubTab('fav_videos')">
              <text class="fav-side-txt" :style="{ color: localSubTab === 'fav_videos' ? '#CE4E7B' : '#8e8e93' }">本地收藏</text>
            </div>
            <div class="fav-side-item" :style="{ backgroundColor: localSubTab === 'fav_collections' ? '#2c2c2e' : 'transparent' }" @click="setLocalSubTab('fav_collections')" @tap="setLocalSubTab('fav_collections')">
              <text class="fav-side-txt" :style="{ color: localSubTab === 'fav_collections' ? '#CE4E7B' : '#8e8e93' }">合集收藏</text>
            </div>
          </div>

          <div class="fav-main">
            <div v-if="localSubTab === 'fav_collections'" class="fav-col-list">
              <div v-for="(col, ci) in favCollections" :key="ci" class="fav-col-item" @click="openSavedCollection(col)" @tap="openSavedCollection(col)">
                <image v-if="col.cover" class="fav-col-cover" :src="col.cover" resize="cover" mode="aspectFill"></image>
                <div v-else class="fav-col-cover fav-col-placeholder"><text class="fav-col-ph-txt">合集</text></div>
                <div class="fav-col-meta">
                  <text class="fav-col-title">{{ col.season_title || '未命名合集' }}</text>
                  <text class="fav-col-sub">共 {{ col.ep_count || 0 }} 集</text>
                </div>
                <text class="fav-col-del" @click.stop="removeSavedCollection(col)" @tap.stop="removeSavedCollection(col)">删除</text>
              </div>
              <div v-if="!favCollections.length" class="empty"><text class="empty-txt">{{ tipText }}</text></div>
            </div>

            <div v-else class="fav-vid-grid">
              <div v-for="(row, ri) in localVideoRows" :key="'l' + ri + '-' + contentEpoch" class="vrow">
                <div v-for="(v, ci) in row" :key="ci" class="vc" :style="cardBoxStyle3(ci)" @click="onCardClick(v)" @tap="onCardClick(v)">
                  <div class="vi-box" :style="localVideoImgStyle">
                    <image v-if="v.is_local && v.localCover" class="vi" :src="v.localCover" resize="cover" mode="aspectFill"></image>
                    <image v-else-if="!v.is_local && getBiliCoverUrl(v, 'list')" class="vi" :src="getBiliCoverUrl(v, 'list')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'list')"></image>
                    <div v-else class="vi vi-placeholder"><text class="vi-placeholder-txt">暂无封面</text></div>
                    <div class="vi-shadow"></div>
                    <div class="vi-stats">
                      <div class="vi-stat-item">
                        <image class="vi-stat-icon" :src="require('../../res/bilis/watch_count.png')" resize="contain" mode="aspectFit"></image>
                        <text class="vi-stat-txt">{{ v.is_local ? '本地' : formatPlay(v) }}</text>
                      </div>
                      <div v-if="!v.is_local && v.danmaku" class="vi-stat-item">
                        <image class="vi-stat-icon" :src="require('../../res/bilis/comment_count.png')" resize="contain" mode="aspectFit"></image>
                        <text class="vi-stat-txt">{{ formatNum(v.danmaku) }}</text>
                      </div>
                    </div>
                  </div>
                  <div class="vb">
                    <text class="vt">{{ v.title }}</text>
                    <text class="va">{{ v.author || '' }}</text>
                    <div class="pl-add-btn" @click.stop="openPlaylistPicker(v)" @tap.stop="openPlaylistPicker(v)">
                      <text class="pl-add-btn-txt">加入歌单</text>
                    </div>
                  </div>
                </div>
                <div v-if="row.length <= 2" class="vc vph" :style="cardBoxStyle3(row.length)"></div>
                <div v-if="row.length <= 1" class="vc vph" :style="cardBoxStyle3(row.length + 1)"></div>
              </div>
              <div v-if="!videos.length" class="empty"><text class="empty-txt">{{ tipText }}</text></div>
            </div>
          </div>
        </div>
      </scroller>

      <scroller
        v-else
        class="scroll"
        scrollToBegin="false"
        loadmoreoffset="240"
        :scroll-top="healScrollTop"
        @scroll="onListScroll"
        @loadmore="onMainLoadMore"
      >
        <div v-if="tab === 'up_space' && currentUp" class="up-head">
          <image class="up-face" :src="currentUp.face" resize="cover" mode="aspectFill"></image>
          <div class="up-info">
            <text class="up-name">{{ currentUp.uname }}</text>
            <text class="up-mid">UID: {{ currentUp.mid }}{{ currentUp.fans ? ' · ' + currentUp.fans : '' }}</text>
            <text v-if="currentUp.sign" class="up-sign">{{ currentUp.sign }}</text>
          </div>
          <div class="up-back" @click="goSearchLanding" @tap="goSearchLanding">
            <text class="up-back-txt">返回</text>
          </div>
        </div>

        <div v-if="tab === 'bangumi_eps' && currentBangumi" class="up-head">
          <div class="up-info">
            <text class="up-name">{{ currentBangumi.title }}</text>
            <text class="up-mid">共 {{ currentBangumi.total_ep || videos.length }} 集</text>
          </div>
          <div class="up-back" @click="closeBangumi" @tap="closeBangumi">
            <text class="up-back-txt">返回</text>
          </div>
        </div>

        <div v-if="tab === 'fav_videos' && currentFavFolder" class="up-head">
          <div class="up-info">
            <text class="up-name">{{ currentFavFolder.title }}</text>
            <text class="up-mid">共 {{ currentFavFolder.media_count || 0 }} 个视频</text>
          </div>
          <div class="up-back" @click="goFav" @tap="goFav">
            <text class="up-back-txt">返回</text>
          </div>
        </div>

        <div v-if="tab === 'collection' && currentCollection" class="up-head">
          <div class="up-info">
            <text class="up-name">{{ currentCollection.season_title }}</text>
            <text class="up-mid">合集 · {{ currentCollection.ep_count || 0 }} 集</text>
            <div class="up-act-row">
              <div class="up-act-btn" @click="toggleCollectionFav" @tap="toggleCollectionFav">
                <text class="up-act-txt" :style="{ color: collectionFaved ? '#FFD24A' : '#0a84ff' }">{{ collectionFaved ? '★ 已收藏' : '☆ 收藏此合集' }}</text>
              </div>
              <div class="up-act-btn" @click="toggleCollectionAutoPlay" @tap="toggleCollectionAutoPlay">
                <text class="up-act-txt" :style="{ color: autoPlayOn ? '#30d158' : '#0a84ff' }">{{ autoPlayOn ? ('连续播放·' + (autoPlayMode === 'random' ? '随机' : '顺序')) : '连续播放' }}</text>
              </div>
              <div v-if="autoPlayOn" class="up-act-btn" @click="setAutoPlayMode('seq')" @tap="setAutoPlayMode('seq')">
                <text class="up-act-txt" :style="{ color: autoPlayMode === 'seq' ? '#30d158' : '#8e8e93' }">顺序</text>
              </div>
              <div v-if="autoPlayOn" class="up-act-btn" @click="setAutoPlayMode('random')" @tap="setAutoPlayMode('random')">
                <text class="up-act-txt" :style="{ color: autoPlayMode === 'random' ? '#30d158' : '#8e8e93' }">随机</text>
              </div>
            </div>
          </div>
          <div class="up-back" @click="closeCollection" @tap="closeCollection">
            <text class="up-back-txt">返回</text>
          </div>
        </div>

        <div v-if="tab === 'pages'" class="up-head">
          <div class="up-info">
            <text class="up-name">分P列表</text>
            <text class="up-mid">共 {{ currentPages.length || 0 }} 个分P</text>
          </div>
          <div class="up-back" @click="closePages" @tap="closePages">
            <text class="up-back-txt">返回</text>
          </div>
        </div>

        <div v-if="tab === 'search_result'" class="sr-head">
          <text class="sr-kw">「{{ keyword }}」</text>
          <div class="up-back" @click="goSearchLanding" @tap="goSearchLanding">
            <text class="up-back-txt">返回</text>
          </div>
        </div>

        <div v-if="tab !== 'pages' && videos.length === 0" class="empty">
          <text class="empty-txt">{{ tipText }}</text>
        </div>

        <!-- 分P列表 -->
        <div v-if="tab === 'pages'" class="pages-list">
          <div v-for="(p, pi) in currentPages" :key="pi" class="pg-item" @click="playBiliVideoAt(pi)" @tap="playBiliVideoAt(pi)">
            <text class="pg-idx">P{{ p.page }}</text>
            <text class="pg-title">{{ p.title }}</text>
            <text class="pg-dur">{{ formatDuration(p.duration) }}</text>
          </div>
          <div v-if="!currentPages.length" class="empty">
            <text class="empty-txt">{{ tipText }}</text>
          </div>
        </div>

        <div v-if="tab !== 'pages'" v-for="(row, ri) in videoRows" :key="'r' + ri + '-' + contentEpoch" class="vrow">
          <div v-for="(v, ci) in row" :key="ci" class="vc" :style="cardBoxStyle(ci)" @click="onCardClick(v)" @tap="onCardClick(v)">
            <image v-if="v.is_user && getBiliCoverUrl(v, 'user')" class="vi-user" :src="getBiliCoverUrl(v, 'user')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'user')"></image>
            <div v-else-if="v.is_user" class="vi-user vi-placeholder"><text class="vi-placeholder-txt">暂无头像</text></div>
            <div v-else class="vi-box" :style="videoImgStyle">
              <image v-if="v.is_local" class="vi" :src="v.localCover" resize="cover" mode="aspectFill"></image>
              <image v-if="!v.is_local && getBiliCoverUrl(v, 'list')" class="vi" :src="getBiliCoverUrl(v, 'list')" resize="cover" mode="aspectFill" @error="onBiliCoverError(v, 'list')"></image>
              <div v-else-if="!v.is_local" class="vi vi-placeholder"><text class="vi-placeholder-txt">暂无封面</text></div>
              <div class="vi-shadow"></div>
              <div class="vi-stats">
                <div class="vi-stat-item">
                  <image class="vi-stat-icon" :src="require('../../res/bilis/watch_count.png')" resize="contain" mode="aspectFit"></image>
                  <text class="vi-stat-txt">{{ v.is_local ? '本地' : formatPlay(v) }}</text>
                </div>
                <div v-if="!v.is_local && v.danmaku" class="vi-stat-item">
                  <image class="vi-stat-icon" :src="require('../../res/bilis/comment_count.png')" resize="contain" mode="aspectFit"></image>
                  <text class="vi-stat-txt">{{ formatNum(v.danmaku) }}</text>
                </div>
              </div>
            </div>
            <div class="vb">
              <text class="vt">{{ v.title }}</text>
              <text class="va">{{ v.author || '' }}</text>
            </div>
          </div>
          <div v-if="row.length <= 3" class="vc vph" :style="cardBoxStyle(row.length)"></div>
          <div v-if="row.length <= 2" class="vc vph" :style="cardBoxStyle(row.length + 1)"></div>
          <div v-if="row.length <= 1" class="vc vph" :style="cardBoxStyle(row.length + 2)"></div>
        </div>

        <div v-if="tab !== 'pages' && bottomLoadText" class="loadmore-bar">
          <text class="loadmore-txt">{{ bottomLoadText }}</text>
        </div>
      </scroller>
    </div>

    <!-- 视频详情弹窗（全屏：左列信息+按钮，右列滚动评论区） -->
    <div v-if="showModal" class="ov" @click="eatEvent" @tap="eatEvent">
      <div class="pn pn-full">
        <div ref="dtLeft" class="dt-left" :class="{ 'dt-left-embed': !!embeddedVideo }">
          <!-- ★ 内嵌播放器已提至页面根层（见根层 <video-player>，与 .ov 弹窗平级），此处仅保留占位以维持左半屏布局 -->
          <div v-if="embeddedVideo" class="dt-cover-wrap" :style="detailCoverStyle"></div>
          <div v-else class="dt-cover-wrap" :style="detailCoverStyle" @click="onDetailCoverActivate" @tap="onDetailCoverActivate">
            <image v-if="detailCoverUrl" :key="detailCoverUrl" class="dt-cover-image" :style="detailCoverStyle" :src="detailCoverUrl" resize="contain" mode="aspectFit" @load="onDetailCoverLoad" @error="onDetailCoverError"></image>
            <div v-else class="dt-cover-image cover-placeholder" :style="detailCoverStyle"><text class="cover-placeholder-txt">暂无封面</text></div>
            <div v-if="detailCoverUrl && !detailCoverLoaded" class="dt-cover-pending" :style="detailCoverStyle"><text class="dt-cover-pending-txt">封面加载中</text></div>
            <div class="bili-cover-play">
              <image class="bili-cover-play-image" :src="require('../../res/bilis/bili_tv_play.png')" resize="contain" mode="aspectFit"></image>
            </div>
          </div>
        </div>
        <div class="dt-right" :style="{ display: biliFullscreen ? 'none' : 'flex' }">
          <div class="dt-tabs">
            <div class="dt-tab" :class="{ 'dt-tab-active': detailTab === 'detail' }" @click="onDetailTabClick('detail')" @tap="onDetailTabClick('detail')"><text class="dt-tab-txt" :style="{ color: detailTab === 'detail' ? '#FF6699' : '#8e8e93' }">详情</text></div>
            <div class="dt-tab" :class="{ 'dt-tab-active': detailTab === 'comments' }" @click="onDetailTabClick('comments')" @tap="onDetailTabClick('comments')"><text class="dt-tab-txt" :style="{ color: detailTab === 'comments' ? '#FF6699' : '#8e8e93' }">评论</text></div>
            <div class="dt-close" @click="closeVideoModal" @tap="closeVideoModal"><text class="dt-close-txt">关闭</text></div>
          </div>
          <div v-if="detailTab === 'detail'" class="dt-detail">
            <scroller class="dt-detail-scroll" scroll-direction="vertical">
              <div v-if="hasVideoOwner" class="dt-owner-row">
                <div class="dt-owner-identity" @click="onVideoOwnerClick" @tap="onVideoOwnerClick">
                  <image v-if="videoOwnerFaceUrl" class="dt-owner-avatar" :src="videoOwnerFaceUrl" resize="cover" mode="aspectFill" @error="onVideoOwnerAvatarError"></image>
                  <div v-else class="dt-owner-avatar dt-owner-avatar-placeholder"><text class="dt-owner-avatar-txt">{{ videoOwnerInitial }}</text></div>
                  <text class="dt-owner-name">{{ videoOwnerName }}</text>
                </div>
                <div v-if="isLoggedIn && videoOwnerMid" class="dt-follow-btn" :class="{ 'dt-follow-btn-active': videoFollowed }" @click="actionFollow" @tap="actionFollow">
                  <text class="dt-follow-btn-txt">{{ actionLocks.follow ? '处理中' : (videoFollowed ? '已关注' : '关注') }}</text>
                </div>
              </div>
              <text class="p-title p-title-l">{{ currentVideo.title }}</text>
              <text class="p-meta p-meta-s">{{ currentVideo.author }} · {{ currentVideo.bvid }} · {{ formatNum(currentVideo.play) }}</text>
              <div class="p-btns">
                <div class="pb pb-w" @click="getVideoUrl" @tap="getVideoUrl"><text class="pb-t pb-dark">播放</text></div>
                <div class="pb pb-g" @click="onBackgroundListenClick" @tap="onBackgroundListenClick"><text class="pb-t">{{ backgroundListenButtonText() }}</text></div>
                <div v-if="!currentVideo.is_local" class="pb pb-b" @click="onDownloadClick" @tap="onDownloadClick"><text class="pb-t">下载</text></div>
                <div v-if="currentVideo.is_local" class="pb pb-r" @click="onDeleteLocal" @tap="onDeleteLocal"><text class="pb-t">删除</text></div>
                <div v-if="hasUpMid" class="pb pb-b" @click="onUpBtnClick" @tap="onUpBtnClick"><text class="pb-t">UP主</text></div>
                <div class="pb pb-g" @click="closeVideoModal" @tap="closeVideoModal"><text class="pb-t">关闭</text></div>
              </div>
              <div class="p-btns" style="margin-top: 4px;">
                <div v-if="!currentVideo.is_local && currentVideo.bvid" class="pb pb-b" @click="onCollectionBtnClick" @tap="onCollectionBtnClick"><text class="pb-t">合集</text></div>
                <div v-if="!currentVideo.is_local && currentVideo.bvid" class="pb pb-b" @click="onPagesBtnClick" @tap="onPagesBtnClick"><text class="pb-t">分P</text></div>
                <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionLike" @tap="actionLike"><text class="pb-t">{{ videoLikeLoading ? '处理中' : (videoLiked ? '取消赞' : '点赞') }}</text></div>
                <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionCoin" @tap="actionCoin"><text class="pb-t">{{ actionLocks.coin ? '处理中' : '投币' }}</text></div>
                <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionTriple" @tap="actionTriple"><text class="pb-t">{{ actionLocks.triple ? '处理中' : '三连' }}</text></div>
                <div v-if="isLoggedIn && !currentVideo.is_local && !currentVideo.is_bangumi_ep && currentVideo.aid" class="pb pb-g" @click="actionFavorite" @tap="actionFavorite"><text class="pb-t">{{ actionLocks.favorite ? '处理中' : '收藏' }}</text></div>
              </div>
              <div v-if="videoUrl" class="p-url"><text class="p-url-t">{{ sanitizeUrl(videoUrl) }}</text></div>

              <div class="dt-rel-head"><text class="dt-rel-head-txt">推荐视频</text></div>
              <div v-if="detailRelatedLoading" class="dt-rel-tip"><text class="dt-rel-tip-txt">推荐加载中...</text></div>
              <div v-for="r in detailRelated" :key="r.bvid || r.aid" class="dt-rel-item" @click="onRelatedCardClick(r)" @tap="onRelatedCardClick(r)">
                <image class="dt-rel-cover" :src="getBiliCoverUrl(r, 'cover')" resize="cover" mode="aspectFill" @error="onBiliCoverError(r, 'cover')"></image>
                <div class="dt-rel-info">
                  <text class="dt-rel-title">{{ r.title }}</text>
                  <text class="dt-rel-meta">{{ r.author }} · {{ formatNum(r.play) }}</text>
                </div>
              </div>
              <div v-if="!detailRelatedLoading && detailRelated && !detailRelated.length" class="dt-rel-tip"><text class="dt-rel-tip-txt">暂无推荐</text></div>
            </scroller>
          </div>
          <div v-else class="dt-comment-col">
            <div class="cm-head">
              <text class="cm-head-title">评论</text>
              <div class="cm-mode cm-mode-a" :style="commentsMode === 3 ? modeActiveStyle() : {}" @click="switchCommentsMode(3)" @tap="switchCommentsMode(3)">
                <text class="cm-mode-txt" :style="commentsMode === 3 ? { color: '#FF6699' } : {}">热度</text>
              </div>
              <div class="cm-mode" :style="commentsMode === 2 ? modeActiveStyle() : {}" @click="switchCommentsMode(2)" @tap="switchCommentsMode(2)">
                <text class="cm-mode-txt" :style="commentsMode === 2 ? { color: '#FF6699' } : {}">最新</text>
              </div>
            </div>
            <div v-if="commentsMsg" class="cm-tip">
              <text class="cm-tip-txt">{{ commentsMsg }}{{ commentsLoading ? '（加载中，数据就绪后自动显示）' : '' }}</text>
            </div>
          <scroller v-if="!commentsLoading || comments.length || commentsTop.length" class="cm-scroll" scroll-direction="vertical">
            <div v-for="c in commentsTop" :key="'t' + (c.rpid || c.__idx)" class="cm-item">
              <div class="cm-row">
                <image class="cm-avatar" :src="c.avatar"></image>
                <div class="cm-body">
                  <div class="cm-meta">
                    <text class="cm-uname cm-uname-top">【置顶】{{ c.uname }}</text>
                    <text class="cm-time">{{ c.timeText }}</text>
                  </div>
                  <text class="cm-msg">{{ c.message }}</text>
                  <div v-if="c.pictures && c.pictures.length" class="cm-pictures">
                    <image v-for="pic in c.pictures" class="cm-picture" :src="getCommentImageUrl(pic.url, 'thumb')" resize="contain" mode="aspectFit" @click="openCommentImage(pic.url, 'click')" @tap="openCommentImage(pic.url, 'tap')" @touchstart="onCommentImageTouch('down', pic.url, $event)" @touchmove="onCommentImageTouch('move', pic.url, $event)" @touchend="onCommentImageTouch('up', pic.url, $event)" @touchcancel="onCommentImageTouch('cancel', pic.url, $event)"></image>
                  </div>
                  <div class="cm-sub">
                    <text class="cm-like" @click="likeComment(c)" @tap="likeComment(c)">赞 {{ c.likeText }}</text>
                  </div>
                </div>
              </div>
            </div>
            <div v-for="c in comments" :key="'c' + (c.rpid || c.__idx)" class="cm-item">
              <div class="cm-row">
                <image class="cm-avatar" :src="c.avatar"></image>
                <div class="cm-body">
                  <div class="cm-meta">
                    <text class="cm-uname">{{ c.uname }}</text>
                    <text class="cm-time">{{ c.timeText }}</text>
                  </div>
                  <text class="cm-msg">{{ c.message }}</text>
                  <div v-if="c.pictures && c.pictures.length" class="cm-pictures">
                    <image v-for="pic in c.pictures" class="cm-picture" :src="getCommentImageUrl(pic.url, 'thumb')" resize="cover" mode="aspectFill" @click="openCommentImage(pic.url, 'click')" @tap="openCommentImage(pic.url, 'tap')" @touchstart="onCommentImageTouch('down', pic.url, $event)" @touchmove="onCommentImageTouch('move', pic.url, $event)" @touchend="onCommentImageTouch('up', pic.url, $event)" @touchcancel="onCommentImageTouch('cancel', pic.url, $event)"></image>
                  </div>
                  <div class="cm-sub">
                    <text class="cm-like" @click="likeComment(c)" @tap="likeComment(c)">赞 {{ c.likeText }}</text>
                    <text v-if="c.rcount > 0" class="cm-rcount">{{ c.rcount }} 回复</text>
                  </div>
                  <div v-if="c.replies && c.replies.length" class="cm-children">
                    <div v-for="r in c.replies" :key="'r' + (r.rpid || r.__idx)" class="cm-child">
                      <text class="cm-child-txt">{{ r.uname }}：{{ r.message }}</text>
                      <text class="cm-child-like" @click="likeComment(r)" @tap="likeComment(r)">赞 {{ r.likeText }}</text>
                      <div v-if="r.pictures && r.pictures.length" class="cm-child-pictures">
                        <image v-for="pic in r.pictures" class="cm-child-picture" :src="getCommentImageUrl(pic.url, 'thumb')" resize="contain" mode="aspectFit" @click="openCommentImage(pic.url, 'click')" @tap="openCommentImage(pic.url, 'tap')" @touchstart="onCommentImageTouch('down', pic.url, $event)" @touchmove="onCommentImageTouch('move', pic.url, $event)" @touchend="onCommentImageTouch('up', pic.url, $event)" @touchcancel="onCommentImageTouch('cancel', pic.url, $event)"></image>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="commentsLoading" class="cm-foot">
              <text class="cm-foot-txt">加载中...</text>
            </div>
            <div v-else-if="!comments.length && !commentsTop.length && !commentsEnd" class="cm-foot">
              <text class="cm-foot-txt">上拉加载更多评论</text>
            </div>
            <div v-else-if="!commentsEnd" class="cm-foot cm-more" @click="loadComments(false)" @tap="loadComments(false)">
              <text class="cm-foot-txt cm-more-txt">加载更多</text>
            </div>
            <div v-else-if="comments.length > 0 || commentsTop.length > 0" class="cm-foot">
              <text class="cm-foot-txt">已显示全部评论</text>
            </div>
          </scroller>
          </div>
        </div>
      </div>
    </div>

    <!-- ★ 内嵌播放器（页面根层，与 .ov 弹窗平级）：X7 上组件根的内联 z-index 不参与页面根层叠，
         因此用页面根直接子元素的 shell（zIndex 11000 > root hole 10000 > 弹窗 9999）把整个 video-player
         组件抬到视频面/弹窗遮罩之上，控制栏即可见；shell 尺寸 = embeddedVideoRect（左半屏），
         配合根层 root hole（10000）透出 native 视频面。 -->
    <div v-if="embeddedVideo" class="bili-embed-shell" :style="embedShellStyle">
      <video-player ref="videoPlayer" :load-options="embeddedVideo" embedded :inline-rect="embeddedVideoRect" :render-hole="false" @video-state="onEmbeddedVideoState" />
    </div>

    <!-- ★ 内嵌弹幕层（页面根直接子元素，zIndex 11500 > shell 11000 > root hole 10000 > 弹窗 9999）：
         X7 上 video-player 组件内部子树会被 .ov 遮罩盖住（控制栏因此才搬到页面根层），
         弹幕同样必须在此渲染；渲染数据由 video.vue 弹幕引擎计算，经 $refs 每 33ms 同步。 -->
    <div v-if="embeddedVideo" class="bili-embed-danmaku" :style="biliDanmakuLayerStyle">
      <text
        v-for="dm in biliDanmakuItems"
        :key="dm._id"
        class="bili-embed-danmaku-item"
        :style="{
          top: dm._top + 'px',
          left: dm._left + 'px',
          color: dm.color || '#ffffff',
          fontSize: dm._fontSize + 'px',
          opacity: dm._opacity
        }"
      >{{ dm.text }}</text>
    </div>

    <!-- ★ 内嵌播放器控制栏（页面根直接子元素，zIndex 12000 > root hole 10000 > 弹窗 9999）：
         X7 上组件根内联 z-index 不参与页面根层叠，控制栏若留在 video.vue 组件内会被 .ov 遮罩盖住，
         因此整个控制栏 UI 提到页面根层渲染；状态通过 video-player 的 @video-state 事件同步。 -->
    <div v-if="embeddedVideo" class="bili-embed-ctrl" :style="biliCtrlBarStyle">
      <!-- 点击层：切换控制栏显隐 -->
      <div class="bili-ctrl-tap" @click="toggleBiliControls" @tap="toggleBiliControls"></div>
      <!-- 顶部控制栏 -->
      <div class="bili-ctrl-top" v-if="bCtrlShow">
        <text class="bili-ctrl-title" v-if="currentVideo && (bCtrlState.videoTitle || currentVideo.title)">{{ bCtrlState.videoTitle || (currentVideo && currentVideo.title) }}</text>
        <div class="bili-ctrl-top-right">
          <div class="bili-ctrl-jump-btns">
            <div class="bili-ctrl-jump-btn" @click="biliJump(-600)"><text class="bili-ctrl-jump-text">-10m</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(-60)"><text class="bili-ctrl-jump-text">-1m</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(-10)"><text class="bili-ctrl-jump-text">-10s</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(10)"><text class="bili-ctrl-jump-text">+10s</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(60)"><text class="bili-ctrl-jump-text">+1m</text></div>
            <div class="bili-ctrl-jump-btn" @click="biliJump(600)"><text class="bili-ctrl-jump-text">+10m</text></div>
          </div>
          <div class="bili-ctrl-action" v-if="bCtrlState.videoPages && bCtrlState.videoPages.length > 1" @click="biliTogglePagePicker">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlShowPagePicker ? '#FF6699' : '#ffffff' }">P{{ bCtrlState.currentPageIndex + 1 }}</text>
          </div>
          <div class="bili-ctrl-action" @click="biliToggleLoop">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlState.isLooping ? '#FF6699' : '#ffffff' }">循环</text>
          </div>
          <div class="bili-ctrl-action" @click="biliToggleNight">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlState.isDarkMode ? '#FF6699' : '#ffffff' }">夜间</text>
          </div>
          <div class="bili-ctrl-action" @click="biliCycleRate">
            <text class="bili-ctrl-action-text" :style="{ color: '#ffffff' }">{{ bCtrlState.playbackRateLabel }}</text>
          </div>
        </div>
      </div>
      <!-- 底部控制栏：左=播放+弹幕，中=进度，右=旋转+全屏 -->
      <div class="bili-ctrl-bottom" v-if="bCtrlShow">
        <div class="bili-ctrl-bottom-left">
          <div class="bili-ctrl-play" @click="biliTogglePlay">
            <image class="bili-ctrl-play-img" v-if="bCtrlState.isPlaying" :src="biliPlayIconPause" resize="contain" />
            <image class="bili-ctrl-play-img" v-else :src="biliPlayIconPlay" resize="contain" />
          </div>
          <div class="bili-ctrl-danmaku-btn" v-if="bCtrlState.hasDanmaku" @click="biliToggleDanmaku">
            <text class="bili-ctrl-danmaku-text" :style="{ color: bCtrlState.danmakuOn ? '#FF6699' : '#ffffff' }">弹</text>
          </div>
        </div>
        <text class="bili-ctrl-time">{{ biliFormatTime(bCtrlState.currentDisplayTime) }}</text>
        <seekbar class="bili-ctrl-seekbar" :min="0" :max="bCtrlState.totalDuration" :value="bCtrlState.currentDisplayTime"
          active-color="#FF6699" background-color="rgba(255,255,255,0.3)"
          :track-size="4" :handle-size="18" handle-color="#ffffff"
          @changing="biliSeekChanging" @change="biliSeekChange" />
        <text class="bili-ctrl-time">{{ biliFormatTime(bCtrlState.totalDuration) }}</text>
        <div class="bili-ctrl-bottom-right">
          <div class="bili-ctrl-action" @click="biliToggleRotation">
            <text class="bili-ctrl-action-text" :style="{ color: bCtrlState.rotationEnabled ? '#FF6699' : '#ffffff' }">旋转</text>
          </div>
          <div class="bili-ctrl-action" @click="biliToggleFullscreen">
            <text class="bili-ctrl-action-text" :style="{ color: biliFullscreen ? '#FF6699' : '#ffffff' }">全屏</text>
          </div>
        </div>
      </div>
      <!-- 分P选择弹窗（页面根层，避免被 .ov 遮罩盖住） -->
      <div class="bili-ctrl-pagepicker" v-if="bCtrlShowPagePicker && bCtrlState.videoPages && bCtrlState.videoPages.length > 0" @click="biliTogglePagePicker">
        <div class="bili-ctrl-pagepicker-box" @click.stop="eatEvent">
          <text class="bili-ctrl-pagepicker-title">选择分P</text>
          <scroller class="bili-ctrl-pagepicker-scroll" show-scrollbar="true">
            <div
              v-for="(pg, pidx) in bCtrlState.videoPages"
              :key="pidx"
              class="bili-ctrl-pagepicker-item"
              :class="pidx === bCtrlState.currentPageIndex ? 'bili-ctrl-pagepicker-item-active' : ''"
              @click="biliSwitchToPage(pidx)"
            >
              <text class="bili-ctrl-pagepicker-item-text">P{{ pg.page || (pidx + 1) }}: {{ pg.title || '未命名' }}</text>
            </div>
          </scroller>
          <div class="bili-ctrl-pagepicker-close" @click="biliTogglePagePicker">
            <text class="bili-ctrl-pagepicker-close-text">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 评论区图片查看器：骨架回到 1.14.25 真机验证过的拓扑（页面级 fixed 根 +
         absolute 各层）。1.14.26/27 的 scroller 嵌套树两版真机都不绘制，
         1.14.48 实锤元凶是 scroller（require 图标在本页导航栏一直正常），
         按钮换回 chaty/qqbot 同款图标（back/big/small.png） -->
    <div v-if="commentImageViewerUrl" class="comment-image-viewer">
      <div class="comment-image-viewer-backdrop" @click="closeCommentImage('backdrop')" @tap="closeCommentImage('backdrop')"></div>
      <image v-if="!commentImageViewerError" class="comment-image-viewer-img" :style="commentImageViewerStyle" :src="commentImageViewerUrl" resize="contain" @load="onCommentImageViewerLoad" @error="onCommentImageViewerError" @click="eatViewerEvent" @tap="eatViewerEvent" @touchstart="onViewerImageTouch('down', $event)" @touchmove="onViewerImageTouch('move', $event)" @touchend="onViewerImageTouch('up', $event)" @touchcancel="onViewerImageTouch('cancel', $event)"></image>
      <div v-else class="comment-image-viewer-error"><text class="comment-image-viewer-error-txt">图片加载失败</text></div>
      <div class="iv-controls-left">
        <div class="iv-zoom-btn" @click="closeCommentImage('button')" @tap="closeCommentImage('button')">
          <image class="iv-btn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
        </div>
        <div class="iv-zoom-btn" @click="viewerZoomIn" @tap="viewerZoomIn">
          <image class="iv-btn-icon" :src="require('../../res/svg/big.png')" resize="contain"></image>
        </div>
        <div class="iv-zoom-btn" @click="viewerZoomOut" @tap="viewerZoomOut">
          <image class="iv-btn-icon" :src="require('../../res/svg/small.png')" resize="contain"></image>
        </div>
      </div>
      <div class="iv-save-btn" @click="saveViewerImage" @tap="saveViewerImage">
        <text class="iv-save-txt">保存到相册</text>
      </div>
    </div>

    <!-- 登录弹窗 (已移除) -->

    <!-- 加入歌单弹层 -->
    <div v-if="showPlaylistPicker" class="pl-overlay" @click="closePlaylistPicker" @tap="closePlaylistPicker">
      <div class="pl-sheet" @click.stop="eatEvent" @tap.stop="eatEvent">
        <text class="pl-sheet-title">加入歌单</text>
        <scroller v-if="playlists.length" class="pl-sheet-scroll" scroll-direction="vertical">
          <div v-for="pl in playlists" :key="pl.id" class="pl-item" @click="onPlaylistItemClick(pl)" @tap="onPlaylistItemClick(pl)">
            <text class="pl-item-name">{{ pl.name }}</text>
            <text class="pl-item-count">{{ totalPlaylistSongs(pl) }} 首</text>
          </div>
        </scroller>
        <div v-else class="pl-empty"><text class="pl-empty-txt">暂无歌单，先新建一个吧</text></div>
        <div class="pl-new-btn" @click="onCreatePlaylistClick" @tap="onCreatePlaylistClick">
          <text class="pl-new-btn-txt">+ 新建歌单</text>
        </div>
        <div class="pl-cancel-btn" @click="closePlaylistPicker" @tap="closePlaylistPicker">
          <text class="pl-cancel-btn-txt">取消</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { BILI_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { BROWSER_UA, SEED_BUVID, encWbi, keyFromUrl, hmacSha256Hex } from '../../res/bili-api.js';
import { isValidQrDataUrl, makeQrDataUrlAsync } from '../../res/qr_async.js';
import { playlistMixin } from '../../res/playlist.js';
import VideoPlayer from '../tools/video.vue';

export default {
  components: { VideoPlayer },
  mixins: [playlistMixin],
  onShow: function () {
    markDesktopActivity(this, 'apps_bilis');
    if (this.restoreBackgroundAudioState) this.restoreBackgroundAudioState();
  },
  onHide: function () {
    clearDesktopActivity(this, 'apps_bilis');
  },
  onUnload: function () {
    clearDesktopActivity(this, 'apps_bilis');
  },
  data: function () {
    return {
      bridge: null, Fetch: null, Dbase: null, filesBridge: null,
      shell: null,
      baseUrl: BILI_API_URL,
      localBase: '/userdisk/Favorite/bili',
      keyword: '', videos: [], isLoading: false,
      tipText: '...', tab: 'hot',
      showModal: false, currentVideo: {}, videoUrl: '',
      detailTab: 'detail',
      detailRelated: [],
      detailRelatedLoading: false,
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
      commentsOffset: '',   // 最新tab(wbi/main)的翻页游标 pagination_reply.next_offset
      commentsEnd: false,
      commentsLoading: false,
      commentsMsg: '',
      commentImageViewerUrl: '',
      commentImageViewerError: false,
      commentImageViewerNaturalWidth: 0,
      commentImageViewerNaturalHeight: 0,
      // qqbot 同款查看器：缩放档位 1~3（步进 0.5），打开/关闭复位
      commentViewerScale: 1,
      // 放大后的拖拽平移量（触摸拖动；缩放<=1 或图片小于舞台时恒为 0）
      commentViewerPanX: 0,
      commentViewerPanY: 0,
      _savingViewerImage: false,
      _saveHandle: null,
      _savePollTimer: null,
      commentImageEventKey: '',
      commentImageEventAt: 0,
      commentImageTouchState: null,
      commentImageSuppressUntil: 0,
      // ★ 推荐卡片防连点时间戳（onRelatedCardClick 窗口期判定）
      relatedNavAt: 0,
      // ★ 评论请求代数：详情快速连切时丢弃旧详情的迟到响应（防数组叠加 OOM）
      commentsLoadGeneration: 0,
      coverFailures: {},
      detailCoverSnapshot: '',
      detailCoverFallback: '',
      detailCoverRetryCount: 0,
      detailCoverLoaded: false,
      detailCoverWidth: 300,
      detailCoverHeight: 169,
      detailOpenedAt: 0,
      isLoggedIn: false,
      credentials: null, userInfo: {}, debugInfo: '',
      // ★ 风控指纹/签名（参考 zspro/bilibili）
      buvidState: null,   // { buvid3, buvid4, b_nut, buvid_fp }
      wbiKeys: null,      // { imgKey, subKey }
      biliTicket: '',     // bili_ticket JWT（写接口降风控）
      ticketCreatedAt: 0,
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
      // ★ 内嵌播放器控制栏状态（页面根层控制栏用，video.vue 通过 @video-state 同步）
      bCtrlShow: true,
      bCtrlShowPagePicker: false,
      bCtrlHideTimer: null,
      biliFullscreen: false,
      embedLeftWidth: 0,
      biliPlayIconPlay: require('../../res/video/play.png'),
      biliPlayIconPause: require('../../res/video/bf.png'),
      bCtrlState: {
        isPlaying: false, currentTime: 0, totalDuration: 1, currentDisplayTime: 0,
        isLooping: false, danmakuOn: true, hasDanmaku: false, danmakuCount: 0,
        isDarkMode: false, rotationEnabled: false, playbackRateLabel: '1.0x',
        videoTitle: '', videoPages: [], currentPageIndex: 0,
        loading: false, errorPopup: false, showEndScreen: false
      },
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
      screenHeight: 280,
      viewportWidth: 0, // 实测视口宽（样式坐标）：966 设备 getScreenSize 返回物理宽≠视口宽，布局须用它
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
      // 本地收藏中心（Dbase 存储）
      localSubTab: 'downloads',
      favCollections: [],
      collectionFaved: false,
      autoPlayOn: false,
      autoPlayMode: 'seq',
      // ★ 详情弹窗左半屏内嵌播放器（{ path, title, autoNext }）
      embeddedVideo: null,
      embeddedHoleParked: false,
      contentEpoch: 0,
      // ★ 补洞重挂时的列表位置保留：@scroll 只记私有字段，healScrollTop 仅在
      //   关闭详情触发重挂前一次性赋值——新 scroller 出生即带位置，不与用户
      //   滚动对抗（qqbot 曾因持续绑定 scroll-top 被旧值拽回，这里只在重建时用）
      healScrollTop: null,
      // ★ 播放请求代数：closeVideoModal/onCardClick 时 +1，异步拉取播放地址完成后校验，
      //   代数不符说明用户已离开原详情（关弹窗/切推荐），丢弃迟到的 startEmbeddedPlayback，
      //   防止把上一个视频的流挂进新详情形成“半初始化/无属主”原生播放器（设备重启根因）
      playRequestGen: 0,
      // ★ 内嵌播放器是否已进入稳定播放态（收到 isPlaying && !loading 状态快照才置真）；
      //   评论 Tab 切换门控用：未稳定时延迟切换，避免右列重排撞上原生视频面初始化
      embedPlayerReady: false,
      detailTabDeferTimer: null,
      biliDanmakuItems: [],
      biliDanmakuTimer: null,
      // ★ 本地歌单选择弹层（playlistMixin）
      showPlaylistPicker: false,
      playlistPickerVideo: null,
    };
  },
  computed: {
    videoRows: function () {
      var rows = [];
      for (var i = 0; i < this.videos.length; i += 4) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) row.push(this.videos[i + 1]);
        if (i + 2 < this.videos.length) row.push(this.videos[i + 2]);
        if (i + 3 < this.videos.length) row.push(this.videos[i + 3]);
        rows.push(row);
      }
      return rows;
    },
    // ★ 收藏页（本地下载/历史/收藏）传统卡片：一行 3 个
    localVideoRows: function () {
      var rows = [];
      for (var i = 0; i < this.videos.length; i += 3) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) row.push(this.videos[i + 1]);
        if (i + 2 < this.videos.length) row.push(this.videos[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    // ★ 收藏页卡片宽度：屏宽 − 轨道56 − 边距 − scroll padding − 侧栏98 − 两个卡间距
    localCardWidth: function () {
      var w = Number(this.screenWidth) || 0;
      if (!w) w = 960;
      var available = w - 8 - 56 - 6 - 12 - 90 - 8 - 16;
      var cw = Math.floor(available / 3);
      if (!cw || cw < 60) cw = 60;
      return cw;
    },
    // ★ 收藏页卡片封面高度（16:9）
    localVideoImgStyle: function () {
      var w = this.localCardWidth;
      var h = Math.floor((w * 9) / 16);
      return { height: h + 'px' };
    },
    loginChar: function () {
      if (this.isLoggedIn && this.userInfo && this.userInfo.uname) return this.userInfo.uname.substring(0, 1);
      return '登';
    },
    loginBtnStyle: function () { return { backgroundColor: this.isLoggedIn ? '#ffffff' : '#2c2c2e' }; },
    loginTxtStyle: function () { return { color: this.isLoggedIn ? '#000000' : '#636366' }; },
    hasUpMid: function () {
      var v = this.currentVideo;
      return v && !v.is_local && (v.author_mid || v.mid);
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
      // 铺满左侧播放区（.dt-cover-wrap/.dt-cover-image 的 CSS 已是 width:100%/height:100%，
      // 这里不再塞固定 px 宽高，避免黑底只占一小块）；白底美化
      return {
        backgroundColor: '#1c1c1e',
        width: '100%',
        height: '100%'
      };
    },
    // ★ 内嵌播放器：root hole / 视频面的屏幕矩形（= 详情弹窗 .dt-left 实际区域：pn-full 无内边距，左列占满剩余 = 视口宽 − 右列280px；全屏时占满全屏）
    embeddedVideoRect: function () {
      var w = Math.max(1, Number(this.screenWidth) || 960);
      var vw = Math.max(0, Number(this.viewportWidth) || 0);
      var h = Math.max(1, Number(this.screenHeight) || 280);
      // 966 设备物理宽≠视口宽：高度同比例折回视口单位（hole 超高虽透明但会越界）
      if (vw > 0 && w > 0 && vw < w) h = Math.max(1, Math.floor(h * vw / w));
      var leftW;
      if (this.biliFullscreen) {
        leftW = vw > 0 ? vw : w;
      } else if (Number(this.embedLeftWidth) > 0) {
        // ★ 实测 .dt-left 渲染宽度（弹窗打开 120ms 后落地，最准）
        leftW = this.embedLeftWidth;
      } else if (vw > 0) {
        // ★ 实测视口宽 − 右栏固定 280：首帧即正确（966 上旧比例式会偏宽 21px 盖住右栏）
        leftW = Math.max(1, vw - 280);
      } else {
        // 兜底：右栏保持 280px 不动，左栏宽度按屏宽比例折算：左 = w − (280/936)×w（936 为基准屏宽）
        leftW = Math.max(1, w - Math.round(w * 280 / 936));
      }
      return { top: 0, left: 0, width: leftW, height: h };
    },
    // ★ 内嵌播放器：页面根持有的 native 视频 hole（固定定位 + 高于弹窗遮罩9999）。
    //   关闭时先"泊车"到 1x1 离屏：hole 的 alpha=0 区域靠几何更新触发重绘愈合，
    //   直接卸载不会重绘旧矩形，会留下透明黑区（残留黑屏根因）。
    embeddedHoleStyle: function () {
      if (this.embeddedHoleParked) {
        return { position: 'fixed', top: '-2px', left: '-2px', width: '1px', height: '1px', zIndex: 10000, backgroundColor: 'transparent' };
      }
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 10000,
        backgroundColor: 'transparent'
      };
    },
    // ★ 内嵌播放器：包裹 video-player 组件的页面根 shell（zIndex 11000 > root hole 10000 > 弹窗 9999），
    //    把组件整体抬到视频面/遮罩之上，控制栏才可见。尺寸 = embeddedVideoRect（左半屏），透明背景。
    embedShellStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 11000,
        backgroundColor: 'transparent', overflow: 'hidden'
      };
    },
    // ★ 内嵌弹幕层：与 embedShellStyle 同矩形，zIndex 11500（shell 之上、控制栏之下）
    biliDanmakuLayerStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 11500,
        backgroundColor: 'transparent', overflow: 'hidden'
      };
    },
    // ★ 内嵌播放器控制栏（页面根层）：fixed + zIndex 12000 > root hole 10000 > 弹窗 9999，
    //    同 embeddedVideoRect 尺寸（左半屏），透明背景，控制栏内部元素绝对定位
    biliCtrlBarStyle: function () {
      var r = this.embeddedVideoRect;
      return {
        position: 'fixed', top: r.top + 'px', left: r.left + 'px',
        width: r.width + 'px', height: r.height + 'px', zIndex: 12000,
        backgroundColor: 'transparent'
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
    // 查看器图片几何：contain 进整屏舞台后再乘缩放档位（1~3x），居中；放大后
    // 允许负 left/top（越界居中）并叠加触摸拖拽平移量 commentViewerPanX/Y。
    // 平移量按溢出量钳制：图片小于舞台的轴锁 0，大于舞台的轴最多拖到边缘对齐
    commentImageViewerStyle: function () {
      var g = this.commentViewerGeometry();
      var maxPanX = Math.max(0, (g.width - g.stageWidth) / 2);
      var maxPanY = Math.max(0, (g.height - g.stageHeight) / 2);
      var panX = Math.max(-maxPanX, Math.min(maxPanX, Number(this.commentViewerPanX) || 0));
      var panY = Math.max(-maxPanY, Math.min(maxPanY, Number(this.commentViewerPanY) || 0));
      return {
        width: g.width + 'px',
        height: g.height + 'px',
        left: Math.round((g.stageWidth - g.width) / 2 + panX) + 'px',
        top: Math.round((g.stageHeight - g.height) / 2 + panY) + 'px'
      };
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
      self.restoreBackgroundAudioState();
      self.updateCardLayout();
      self.measureViewportWidth();
      setTimeout(function () {
        self.updateCardLayout();
        self.measureViewportWidth();
        self.loadCredentials();
        self.loadSearchHistory();
        if (self.isLoggedIn) { self.tab = 'rcmd'; self.getRecommend(); }
        else { self.tab = 'hot'; self.getHot(); }
      }, 300);
    }, 600);
  },
  methods: {
    onShow: function () {
      this.consumePendingRelated();
      this.tryPlayPendingRelated();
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
    goLocal: function () { this.tab = 'local'; this.setLocalSubTab(this.localSubTab || 'downloads'); },

    setLocalSubTab: function (sub) {
      this.localSubTab = sub;
      if (sub === 'downloads') this.loadLocalVideos();
      else if (sub === 'history') this.loadLocalHistory();
      else if (sub === 'fav_videos') this.loadLocalFavVideos();
      else if (sub === 'fav_collections') this.loadLocalFavCollections();
    },
    loadLocalHistory: function () {
      var list = []; if (this.Dbase) { try { list = this.Dbase.read('bili_watch_history'); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.tipText = list.length ? '' : '暂无历史记录';
      this.videos = list.map(function (it) {
        return { bvid: it.bvid, title: it.title || '', author: it.author || '', cover: it.cover || '', play: it.play || 0, danmaku: it.danmaku || 0 };
      });
    },
    loadLocalFavVideos: function () {
      var list = []; if (this.Dbase) { try { list = this.Dbase.read('bili_fav_videos'); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.tipText = list.length ? '' : '暂无收藏视频';
      this.videos = list.map(function (it) {
        return { bvid: it.bvid, title: it.title || '', author: it.author || '', cover: it.cover || '', play: it.play || 0, danmaku: it.danmaku || 0 };
      });
    },
    loadLocalFavCollections: function () {
      var list = []; if (this.Dbase) { try { list = this.Dbase.read('bili_fav_collections'); } catch (e) {} }
      if (!Array.isArray(list)) list = [];
      this.favCollections = list;
      this.tipText = list.length ? '' : '暂无收藏合集';
    },
    refreshCollectionFavState: function () {
      var col = this.currentCollection;
      if (!col || !this.Dbase) { this.collectionFaved = false; return; }
      var list = []; try { list = this.Dbase.read('bili_fav_collections'); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      var faved = false;
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].season_id === col.season_id) { faved = true; break; } }
      this.collectionFaved = faved;
    },
    toggleCollectionFav: function () {
      var col = this.currentCollection;
      if (!col || !this.Dbase) return;
      var list = []; try { list = this.Dbase.read('bili_fav_collections'); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      var idx = -1;
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].season_id === col.season_id) { idx = i; break; } }
      if (idx >= 0) {
        list.splice(idx, 1);
        this.collectionFaved = false;
        try { this.Dbase.write('bili_fav_collections', list); } catch (e) {}
        try { if ($falcon && $falcon.toast) $falcon.toast('已取消收藏合集'); } catch (e) {}
      } else {
        var cover = '';
        if (this.videos && this.videos.length && this.videos[0]) cover = this.videos[0].cover || '';
        list.unshift({ season_id: col.season_id, season_title: col.season_title || '', ep_count: col.ep_count || 0, mid: col.mid || 0, parent_bvid: col.parent_bvid || '', cover: cover, time: Date.now() });
        this.collectionFaved = true;
        try { this.Dbase.write('bili_fav_collections', list); } catch (e) {}
        try { if ($falcon && $falcon.toast) $falcon.toast('已收藏合集'); } catch (e) {}
      }
    },
    openSavedCollection: function (col) {
      if (!col || !col.parent_bvid) { this.tipText = '合集信息不全'; return; }
      this.openCollectionFromVideo({ bvid: col.parent_bvid, author: '', author_mid: col.mid || 0 });
    },
    removeSavedCollection: function (col) {
      var self = this;
      if (!self.Dbase || !col) return;
      var list = []; try { list = self.Dbase.read('bili_fav_collections'); } catch (e) {}
      if (!Array.isArray(list)) list = [];
      var kept = [];
      for (var i = 0; i < list.length; i++) { if (list[i] && list[i].season_id !== col.season_id) kept.push(list[i]); }
      try { self.Dbase.write('bili_fav_collections', kept); } catch (e) {}
      self.favCollections = kept;
      self.tipText = kept.length ? '' : '暂无收藏合集';
      if (self.currentCollection && self.currentCollection.season_id === col.season_id) self.collectionFaved = false;
    },
    loadAutoPlayState: function () {
      var st = null;
      if (this.Dbase) { try { st = this.Dbase.read('bili_collection_auto_play'); } catch (e) {} }
      if (st && typeof st === 'object' && st.on) {
        this.autoPlayOn = true;
        this.autoPlayMode = (st.mode === 'random') ? 'random' : 'seq';
      } else {
        this.autoPlayOn = false;
        this.autoPlayMode = 'seq';
      }
    },
    writeAutoPlayState: function () {
      if (!this.Dbase) return;
      try { this.Dbase.write('bili_collection_auto_play', { on: this.autoPlayOn, mode: this.autoPlayMode }); } catch (e) {}
    },
    writeAutoNextQueue: function (currentBvid) {
      if (!this.Dbase) return;
      try {
        var list = [];
        var src = (this.tab === 'collection') ? this.videos : [];
        for (var i = 0; i < src.length; i++) {
          var it = src[i];
          if (it && it.bvid) list.push({ bvid: it.bvid, title: it.title || '', author: it.author || '', cover: it.cover || '', play: it.play || 0, danmaku: it.danmaku || 0, duration: it.duration || 0 });
        }
        var cur = currentBvid || '';
        if (!cur) {
          // 未指定当前视频时尽量保留旧队列的 currentBvid，避免顺序连播回跳
          try {
            var old = this.Dbase.read('bili_auto_next_queue');
            if (old && typeof old === 'object' && old.currentBvid) cur = old.currentBvid;
          } catch (e) {}
        }
        this.Dbase.write('bili_auto_next_queue', { mode: this.autoPlayMode || 'seq', videos: list, currentBvid: cur });
      } catch (e) {}
    },
    // ★ 后台听开始时对齐连播队列指针：本集在队列里才挪（不在=非本合集，保持原位）
    syncAutoNextQueueCurrent: function (v) {
      if (!this.Dbase || !v || !v.bvid) return;
      try {
        var q = this.Dbase.read('bili_auto_next_queue');
        if (!q || !Array.isArray(q.videos) || q.currentBvid === v.bvid) return;
        var hit = false;
        for (var i = 0; i < q.videos.length; i++) {
          if (q.videos[i] && q.videos[i].bvid === v.bvid) { hit = true; break; }
        }
        if (!hit) return;
        q.currentBvid = v.bvid;
        this.Dbase.write('bili_auto_next_queue', q);
      } catch (e) {}
    },
    toggleCollectionAutoPlay: function () {
      if (!this.currentCollection) return;
      this.autoPlayOn = !this.autoPlayOn;
      if (this.autoPlayOn) {
        this.writeAutoNextQueue();
        try { if ($falcon && $falcon.toast) $falcon.toast('已开启连续播放：' + (this.autoPlayMode === 'random' ? '随机' : '顺序')); } catch (e) {}
      } else {
        this.turnOffAutoPlay();
      }
      this.writeAutoPlayState();
    },
    setAutoPlayMode: function (mode) {
      if (!this.autoPlayOn) return;
      this.autoPlayMode = (mode === 'random') ? 'random' : 'seq';
      this.writeAutoPlayState();
      this.writeAutoNextQueue();
    },
    turnOffAutoPlay: function () {
      this.autoPlayOn = false;
      this.autoPlayMode = 'seq';
      if (this.Dbase) {
        try { this.Dbase.write('bili_collection_auto_play', { on: false, mode: 'seq' }); } catch (e) {}
        try { this.Dbase.write('bili_auto_next_queue', null); } catch (e) {}
      }
    },
    goSearchLanding: function () {
      this.tab = 'search_landing'; this.videos = []; this.tipText = ''; this.loadSearchHistory();
    },
    goFeed: function () { this.tab = 'feed'; this.resetListPage('feed'); this.pageMap.feed.offset = ''; this.getFeed(); },

    goHistoryFromModal: function () { this.goHistory(); },
    goFavFromModal: function () { this.goFav(); },
    goFeedFromModal: function () { this.goFeed(); },

    // ===== Bilibili Direct API Helpers =====
    getBiliCookies: function () {
      var parts = [];
      var c = this.credentials;
      if (c) {
        if (c.sessdata) parts.push('SESSDATA=' + c.sessdata);
        if (c.bili_jct) parts.push('bili_jct=' + c.bili_jct);
        if (c.dedeuserid) parts.push('DedeUserID=' + c.dedeuserid);
        if (c.ckMd5) parts.push('DedeUserID__ckMd5=' + c.ckMd5);
        if (c.sid) parts.push('sid=' + c.sid);
      }
      // 设备指纹 Cookie：未登录也要带，否则被风控（-352 / HTML 错误页）
      var b = this.buvidState;
      if (b) {
        if (b.buvid3) parts.push('buvid3=' + b.buvid3);
        if (b.buvid4) parts.push('buvid4=' + b.buvid4);
        if (b.b_nut) parts.push('b_nut=' + b.b_nut);
        if (b.buvid_fp) parts.push('buvid_fp=' + b.buvid_fp);
      } else if (c && c.buvid3) {
        parts.push('buvid3=' + c.buvid3);
      }
      if (this.biliTicket) parts.push('bili_ticket=' + this.biliTicket);
      return parts.join('; ');
    },
    getBiliHeaders: function (extra) {
      var h = {
        'User-Agent': BROWSER_UA,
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
      if (key === 'dedeuserid__ckmd5') return 'ckMd5';
      if (key === 'sid') return 'sid';
      return '';
    },
    parseBiliCredentialText: function (text, result, foundNames) {
      text = String(text || '');
      if (!text) return;
      var candidates = [text];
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
        var delimiters = ['?', '&', '#', ';', '\r', '\n', '\t', ' '];
        for (var si = 0; si < delimiters.length; si++) source = source.split(delimiters[si]).join(';');
        var parts = source.split(';');
        for (var pi = 0; pi < parts.length; pi++) {
          var equalAt = parts[pi].indexOf('=');
          if (equalAt <= 0) continue;
          var name = parts[pi].slice(0, equalAt);
          var rawValue = parts[pi].slice(equalAt + 1);
          try { name = decodeURIComponent(name); } catch (e2) {}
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
      var fields = ['sessdata', 'bili_jct', 'dedeuserid', 'buvid3', 'refresh_token', 'ckMd5', 'sid'];
      for (var i = 0; i < fields.length; i++) {
        if (!out[fields[i]] && extra[fields[i]]) out[fields[i]] = extra[fields[i]];
      }
      return out;
    },
    extractLoginCredentials: function (payload) {
      payload = payload && typeof payload === 'object' ? payload : {};
      var result = { sessdata: '', bili_jct: '', dedeuserid: '', buvid3: '', refresh_token: '', ckMd5: '', sid: '' };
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
        'User-Agent': BROWSER_UA,
        'Referer': 'https://passport.bilibili.com'
      };
    },
    getCsrf: function () {
      return (this.credentials && this.credentials.bili_jct) ? this.credentials.bili_jct : '';
    },
    // 持久化设备指纹（跨重启复用，等同于"这台笔永远是同一台设备"）
    saveBuvidState: function () {
      var b = this.buvidState;
      if (!b || !b.buvid3) return;
      if (this.Dbase) {
        try { this.Dbase.write('bili_buvid', b); } catch (e) {}
      }
      // 兼容旧的 credentials.buvid3 字段
      if (this.credentials && !this.credentials.buvid3) {
        this.credentials.buvid3 = b.buvid3;
        if (this.Dbase) try { this.Dbase.write('bili_credentials', this.credentials); } catch (e) {}
      }
    },
    // 从盘上恢复设备指纹（同步读盘，一次性）
    loadBuvidState: function () {
      if (this.buvidState && this.buvidState.buvid3) return true;
      if (this.Dbase) {
        try {
          var b = this.Dbase.read('bili_buvid');
          if (b && b.buvid3) {
            this.buvidState = { buvid3: b.buvid3, buvid4: b.buvid4 || '', b_nut: b.b_nut || '', buvid_fp: b.buvid_fp || '' };
            return true;
          }
        } catch (e) {}
      }
      // 旧数据里只有 buvid3
      if (this.credentials && this.credentials.buvid3) {
        this.buvidState = { buvid3: this.credentials.buvid3, buvid4: '', b_nut: '', buvid_fp: '' };
        return true;
      }
      return false;
    },
    /**
     * 备齐设备指纹 Cookie（buvid3/buvid4/b_nut/buvid_fp）。
     * 优先级：内存 → 盘 → 种子 → spi 现领（下策）。
     * 未登录也要带指纹，否则搜索/空间/写接口被风控。
     */
    ensureBuvid3: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      if (!this.Fetch) { cb(false); return; }
      if (this.loadBuvidState()) { cb(true); return; }
      var self = this;
      // 种子兜底：至少有个稳定的身份，避免每次现领换"新设备"
      if (SEED_BUVID && SEED_BUVID.buvid3) {
        self.buvidState = { buvid3: SEED_BUVID.buvid3, buvid4: SEED_BUVID.buvid4 || '', b_nut: SEED_BUVID.b_nut || '', buvid_fp: SEED_BUVID.buvid_fp || '' };
        self.saveBuvidState();
        cb(true);
        return;
      }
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
            // b_nut 是"首次访问时间戳"，服务端不下发，自己写
            self.buvidState = { buvid3: buvid3, buvid4: (data.data.b_4 || ''), b_nut: String(Math.round(Date.now() / 1000)), buvid_fp: '' };
            self.saveBuvidState();
            cb(true);
            return;
          }
        } catch (e) {}
        cb(false);
      }).catch(function () { cb(false); });
    },
    /**
     * 拿 wbi 签名密钥（img_key/sub_key，从 nav 的图片 URL 里抠文件名）。
     * nav 未登录也回 -101 但照样带 wbi_img，所以不校验 code。
     */
    ensureWbiKeys: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      if (this.wbiKeys && this.wbiKeys.imgKey && this.wbiKeys.subKey) { cb(true); return; }
      var self = this;
      self.Fetch.fetch('https://api.bilibili.com/x/web-interface/nav', {
        method: 'GET',
        timeout: 10,
        headers: self.getBiliHeaders()
      }).then(function (res) {
        try {
          var d = JSON.parse(self.resText(res));
          var img = d && d.data && d.data.wbi_img;
          if (img) {
            self.wbiKeys = { imgKey: keyFromUrl(img.img_url), subKey: keyFromUrl(img.sub_url) };
            cb(!!(self.wbiKeys.imgKey && self.wbiKeys.subKey));
            return;
          }
        } catch (e) {}
        cb(false);
      }).catch(function () { cb(false); });
    },
    /**
     * 生成带 wbi 签名的请求 URL。拿不到密钥时退回未签名（透传普通 query）。
     */
    signedBiliUrl: function (url, params, done) {
      var cb = (typeof done === 'function') ? done : function () {};
      var self = this;
      self.ensureBuvid3(function () {
        self.ensureWbiKeys(function (ok) {
          if (!ok) {
            var q = [];
            for (var k in params) {
              if (params[k] === undefined || params[k] === null) continue;
              q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
            }
            cb(url + (q.length ? '?' + q.join('&') : ''));
            return;
          }
          var query = encWbi(params, self.wbiKeys.imgKey, self.wbiKeys.subKey);
          cb(url + '?' + query);
        });
      });
    },
    /**
     * 备好 bili_ticket（Cookie 里的 JWT，3 天有效，写接口降风控概率）。
     * 算法：hexsign = HMAC-SHA256(key='XgwSnGZ1p', msg='ts'+ts)。
     * 拿不到不致命（只是少一个降分项），只记日志不抛。
     */
    ensureBiliTicket: function (done) {
      var cb = (typeof done === 'function') ? done : function () {};
      var nowSec = Math.round(Date.now() / 1000);
      var TTL = 259200 - 21600; // 3 天有效，提前 6 小时换新
      if (this.biliTicket && (nowSec - this.ticketCreatedAt) < TTL) { cb(true); return; }
      if (!this.Fetch) { cb(false); return; }
      var self = this;
      var hexsign = hmacSha256Hex('XgwSnGZ1p', 'ts' + nowSec);
      var url = 'https://api.bilibili.com/bapis/bilibili.api.ticket.v1.Ticket/GenWebTicket'
        + '?key_id=ec02&hexsign=' + hexsign
        + '&context%5Bts%5D=' + nowSec
        + '&csrf=' + (self.getCsrf() || '');
      self.Fetch.fetch(url, {
        method: 'POST',
        timeout: 20,
        headers: self.getBiliHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
        body: ''
      }).then(function (res) {
        try {
          var d = JSON.parse(self.resText(res));
          if (d && d.code === 0 && d.data && d.data.ticket) {
            self.biliTicket = d.data.ticket;
            self.ticketCreatedAt = d.data.created_at || nowSec;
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
      self.playBiliVideo(v);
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
          // ★ 合集连播对接后台听：音频播完取连播队列下一集继续后台放；
          //   没开连播/队列已空才走原有停止路径
          if (self.autoPlayOn && self.consumeAutoNextBackground()) return;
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
      // ★ 连播锚点对齐：直接对某合集视频开后台听时，把队列 currentBvid 拉到本集，
      //   后续后台连播从本集往后走（本集不在队列里不动；没队列不新建——没开过连播）
      if (this.autoPlayOn) this.syncAutoNextQueueCurrent(v);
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
      // 手动点「后台听」时详情弹窗必开着；后台连播自动续集时人可能正浏览别的
      // 详情——那时不关弹窗（closeVideoModal 会把用户正在看的详情一并拆掉）
      if (this.showModal) this.closeVideoModal();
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
        if (Array.isArray(dashAudio)) {
          for (var k = 0; k < dashAudio.length; k++) {
            var audioItem = dashAudio[k] || {};
            this.appendPlayableUrlCandidate(urls, audioItem.base_url || audioItem.baseUrl || audioItem.url);
            this.appendPlayableUrlCandidate(urls, audioItem.backup_url || audioItem.backupUrl);
          }
        }
        var dashVideo = payload.dash.video;
        if (Array.isArray(dashVideo)) {
          for (var m = 0; m < dashVideo.length; m++) {
            var videoItem = dashVideo[m] || {};
            this.appendPlayableUrlCandidate(urls, videoItem.base_url || videoItem.baseUrl || videoItem.url);
            this.appendPlayableUrlCandidate(urls, videoItem.backup_url || videoItem.backupUrl);
          }
        }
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
      if (!url) return '';
      if (url.indexOf('//') === 0) return 'https:' + url;
      return String(url).replace(/^http:\/\//i, 'https://');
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
    // ★ 列表滚动跟随：只记私有偏移，供关闭详情补洞重挂时恢复位置
    onListScroll: function (e) {
      if (!e) return;
      this._listScrollTop = e.scrollTop || 0;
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

    // ★ 加载同视频推荐列表（详情弹窗"详情"Tab 下方展示）
    loadDetailRelated: function (v) {
      if (!this.Fetch || !v || !v.bvid) { this.detailRelated = []; this.detailRelatedLoading = false; return; }
      var self = this;
      this.detailRelated = [];
      this.detailRelatedLoading = true;
      var url = this.baseUrl + '/bili/video/related/' + this.encodeBvidForUrl(v.bvid);
      this.Fetch.fetch(url, { method: 'GET', timeout: 10 })
        .then(function (res) {
          if (!res.ok) { self.detailRelatedLoading = false; return; }
          var raw = self.resText(res);
          try {
            var data = JSON.parse(raw) || {};
            var list = (data && data.data && data.data.videos) ? data.data.videos : [];
            self.detailRelated = (Array.isArray(list) ? list.slice(0, 12) : []).map(function (r) {
              return { bvid: r.bvid || '', aid: r.aid || r.av || 0, title: r.title || '', author: (r.author && r.author.name) ? r.author.name : (r.name || ''), cover: r.cover || r.pic || '', play: r.play || r.views || 0 };
            });
          } catch (e) { self.detailRelated = []; }
          self.detailRelatedLoading = false;
        })
        .catch(function () { self.detailRelated = []; self.detailRelatedLoading = false; });
    },
    encodeBvidForUrl: function (bvid) {
      try { return encodeURIComponent(bvid); } catch (e) { return bvid; }
    },
    // 点击详情页内推荐视频：先关闭当前弹窗再打开新视频详情
    onRelatedCardClick: function (v) {
      if (!v || !v.bvid) return;
      // ★ 防连点：详细弹窗正在关闭/重建的窗口内忽略后续点击，避免弹窗+评论 scroller
      //   在同一帧内卸载又重挂（右列整树重建 → 图片解码器堆积 → OOM 整机重启）
      var nowTs = Date.now();
      if (this.relatedNavAt && (nowTs - this.relatedNavAt) < 600) return;
      this.relatedNavAt = nowTs;
      this.closeVideoModal();
      var self = this;
      setTimeout(function () { self.onCardClick(v); }, 50);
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
    // ★ 只按宽度等比缩放，绝不带 _1c（裁剪标志）：_1c 不给高度时 B站 CDN 默认高=宽，
    //   会把 16:9 封面居中裁成正方形；裁剪交给渲染侧 resize="cover" 完成
    buildBiliImageVariant: function (value, width) {
      var url = this.normalizeBiliCoverUrl(value);
      if (!url) return '';
      var targetWidth = Math.max(64, Math.min(1600, Math.floor(Number(width) || 600)));
      if (!/^https:\/\/i[0-9]+\.hdslb\.com\/bfs\//i.test(url)) return url;
      var slash = url.lastIndexOf('/');
      var at = url.indexOf('@', slash >= 0 ? slash : 0);
      if (at >= 0) url = url.substring(0, at);
      return url + '@' + targetWidth + 'w.jpg';
    },
    biliImageWidthForLocation: function (location) {
      if (location === 'owner' || location === 'user') return 160;
      if (location === 'comment_thumb') return 360;
      if (location === 'comment_viewer') return 1280;
      // ★ 详情页推荐列表缩略图：列宽仅 72px，用小图变体（原 600px 变体一次解码
      //   约 600*338*4 ≈ 780KB，12 张 ≈ 9MB；352px 变体约 2.7MB）。图小不是为了
      //   省流量，是为了降低 native 图片缓存/解码内存尖峰（小内存设备 OOM 防御）
      if (location === 'cover') return 352;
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
      this.detailCoverWidth = width;
      // 封面高度按 16:9 算，但小屏下封顶 120px 以留出按钮空间
      var h = Math.round(width * 9 / 16);
      try {
        var screenH = (typeof weex !== 'undefined' && weex.config && weex.config.env && weex.config.env.deviceHeight) || 0;
        if (screenH > 0 && screenH <= 320) h = Math.min(h, 110);
        else if (screenH > 0 && screenH <= 480) h = Math.min(h, 130);
      } catch (e) {}
      this.detailCoverHeight = this.clampDetailCoverHeight(h);
    },
    clampDetailCoverHeight: function (height) {
      var candidate = Math.max(1, Math.round(Number(height) || 1));
      var width = Math.max(1, Number(this.detailCoverWidth) || 300);
      return Math.max(64, Math.min(candidate, Math.round(width * 1.5)));
    },
    prepareDetailCover: function (video) {
      var v = video || {};
      this.detailCoverRetryCount = 0;
      this.detailCoverLoaded = false;
      this.detailCoverSnapshot = v.is_local && v.localCover ? String(v.localCover) : this.buildBiliImageVariant(v.cover || '', 600);
      this.detailCoverFallback = v.is_local ? '' : this.buildBiliImageVariant(v.cover || '', 360);
      var key = this.biliCoverKey(v, 'detail');
      if (this.coverFailures && this.coverFailures[key]) {
        var next = {};
        for (var k in this.coverFailures) if (Object.prototype.hasOwnProperty.call(this.coverFailures, k) && k !== key) next[k] = this.coverFailures[k];
        this.coverFailures = next;
      }
    },
    onDetailCoverError: function () {
      var failed = this.detailCoverSnapshot;
      try { console.warn('[bili-cover] detail cover error, url=' + String(failed || '').substring(0, 80)); } catch (e) {}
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
      this.detailCoverLoaded = true;
      try { console.warn('[bili-cover] detail cover loaded'); } catch (e) {}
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
      // tap/click to the newly-mounted cover. Require a deliberate second
      // touch so merely opening a detail never starts playback.
      if (now - this.detailOpenedAt < 900) return;
      this.getVideoUrl();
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
    commentImageTouchPoint: function (event) {
      var touches = event && event.changedTouches && event.changedTouches.length ? event.changedTouches : (event && event.touches);
      var source = touches && touches.length ? touches[0] : event;
      if (!source) return null;
      var x = Number(source.pageX !== undefined ? source.pageX : (source.clientX !== undefined ? source.clientX : source.x));
      var y = Number(source.pageY !== undefined ? source.pageY : (source.clientY !== undefined ? source.clientY : source.y));
      return isFinite(x) && isFinite(y) ? { x: x, y: y } : null;
    },
    onCommentImageTouch: function (phase, url, event) {
      var point = this.commentImageTouchPoint(event);
      if (phase === 'down') {
        this.commentImageTouchState = point ? { url: String(url || ''), x: point.x, y: point.y, moved: false } : null;
        return;
      }
      var state = this.commentImageTouchState;
      if (!state || state.url !== String(url || '')) return;
      if (point && (Math.abs(point.x - state.x) > 10 || Math.abs(point.y - state.y) > 10)) state.moved = true;
      if (phase === 'up') {
        this.commentImageTouchState = null;
        if (!state.moved) this.openCommentImage(url, 'touch');
        else this.commentImageSuppressUntil = Date.now() + 500;
      } else if (phase === 'cancel') {
        this.commentImageTouchState = null;
        if (state.moved) this.commentImageSuppressUntil = Date.now() + 500;
      }
    },
    openCommentImage: function (url, source) {
      var normalized = this.getCommentImageUrl(url, 'viewer');
      if (!normalized) { this.viewerToast('查看器：图片地址无效'); return; }
      var now = Date.now();
      if (now < Number(this.commentImageSuppressUntil || 0)) { this.viewerToast('刚滚动过，稍等半秒再点'); return; }
      var key = 'open:' + String(url || '').length;
      if (this.commentImageEventKey === key && now - this.commentImageEventAt < 360) return;
      if ((source === 'click' || source === 'tap') && now - this.commentImageEventAt < 360 && this.commentImageEventKey === key) return;
      this.commentImageEventKey = key;
      this.commentImageEventAt = now;
      this.commentImageViewerError = false;
      this.commentImageViewerNaturalWidth = 0;
      this.commentImageViewerNaturalHeight = 0;
      this.commentViewerScale = 1; // qqbot 同款：每次打开复位 1x
      this.commentViewerPanX = 0;
      this.commentViewerPanY = 0;
      this.commentImageViewerUrl = normalized;
      this.recordBiliImageLog('viewer_open', 'comment', normalized);
    },
    // 查看器当前帧几何（舞台尺寸 + 缩放后图片尺寸），样式与平移钳制共用
    commentViewerGeometry: function () {
      var stageWidth = Math.max(1, Number(this.screenWidth) || 960);
      var stageHeight = Math.max(1, Number(this.screenHeight) || 280);
      var naturalWidth = Number(this.commentImageViewerNaturalWidth) || 0;
      var naturalHeight = Number(this.commentImageViewerNaturalHeight) || 0;
      var width = stageWidth;
      var height = stageHeight;
      if (naturalWidth > 0 && naturalHeight > 0) {
        var fit = Math.min(stageWidth / naturalWidth, stageHeight / naturalHeight);
        width = naturalWidth * fit;
        height = naturalHeight * fit;
      }
      var zoom = Math.max(1, Number(this.commentViewerScale) || 1);
      width = Math.max(1, Math.round(width * zoom));
      height = Math.max(1, Math.round(height * zoom));
      return { stageWidth: stageWidth, stageHeight: stageHeight, width: width, height: height };
    },
    // 缩放档位变化后把平移量钳回合法范围；回到 1x 直接归零
    clampViewerPan: function () {
      var g = this.commentViewerGeometry();
      var maxPanX = Math.max(0, (g.width - g.stageWidth) / 2);
      var maxPanY = Math.max(0, (g.height - g.stageHeight) / 2);
      this.commentViewerPanX = Math.max(-maxPanX, Math.min(maxPanX, Number(this.commentViewerPanX) || 0));
      this.commentViewerPanY = Math.max(-maxPanY, Math.min(maxPanY, Number(this.commentViewerPanY) || 0));
    },
    // 放大后触摸拖动平移：onCommentImageTouch 同款触点提取，拖动阈值 6px；
    // 未拖动视为点按，保持 eatViewerEvent 语义（不关查看器）
    onViewerImageTouch: function (phase, event) {
      var point = this.commentImageTouchPoint(event);
      if (phase === 'down') {
        this._viewerDrag = point ? {
          x: point.x, y: point.y,
          panX: Number(this.commentViewerPanX) || 0,
          panY: Number(this.commentViewerPanY) || 0,
          moved: false
        } : null;
        return;
      }
      var drag = this._viewerDrag;
      if (!drag) return;
      if (phase === 'up' || phase === 'cancel') { this._viewerDrag = null; return; }
      if (!point) return;
      var dx = point.x - drag.x;
      var dy = point.y - drag.y;
      if (!drag.moved && Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      drag.moved = true;
      this.commentViewerPanX = drag.panX + dx;
      this.commentViewerPanY = drag.panY + dy;
      this.clampViewerPan();
    },
    eatViewerEvent: function () {},
    viewerZoomIn: function () {
      this.commentViewerScale = Math.min(this.commentViewerScale + 0.5, 3);
      this.clampViewerPan();
    },
    viewerZoomOut: function () {
      this.commentViewerScale = Math.max(this.commentViewerScale - 0.5, 1);
      this.clampViewerPan();
    },
    stopSavePoll: function () {
      if (this._savePollTimer) { clearInterval(this._savePollTimer); this._savePollTimer = null; }
    },
    cleanupSaveHandle: function () {
      if (this._saveHandle) {
        try { this._saveHandle.destroy(); } catch (e) {}
        this._saveHandle = null;
      }
      this.stopSavePoll();
    },
    viewerToast: function (msg) {
      try { if (typeof $falcon !== 'undefined' && $falcon.toast) $falcon.toast(msg); } catch (e) {}
    },
    // qqbot 同款保存：轮询 poll() 事件 + isFinished 兜底，落 /userdisk/Pictures
    saveViewerImage: function () {
      var self = this;
      if (self._savingViewerImage) return;
      var src = String(self.commentImageViewerUrl || '').trim();
      if (!src) return;
      if (src.indexOf('data:') === 0 || src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0) {
        self.viewerToast('该图片来源暂不支持保存');
        return;
      }
      if (!self.Fetch || !self.Fetch.downloadFile) { self.viewerToast('当前环境不支持保存'); return; }
      self._savingViewerImage = true;
      self.cleanupSaveHandle();
      var n = new Date();
      var pad = function (v) { return v < 10 ? '0' + v : '' + v; };
      var ts = '' + n.getFullYear() + pad(n.getMonth() + 1) + pad(n.getDate()) + '_' + pad(n.getHours()) + pad(n.getMinutes()) + pad(n.getSeconds()) + '_' + String(n.getMilliseconds()).padStart(3, '0');
      var q = src.indexOf('?'); var pathOnly = q >= 0 ? src.substring(0, q) : src;
      var dot = pathOnly.lastIndexOf('.');
      var ext = dot > pathOnly.lastIndexOf('/') ? pathOnly.substring(dot).toLowerCase().slice(0, 5) : '';
      if (ext !== '.jpg' && ext !== '.jpeg' && ext !== '.png' && ext !== '.webp' && ext !== '.gif' && ext !== '.bmp') ext = '.jpg';
      if (ext === '.jpeg') ext = '.jpg';
      var savePath = '/userdisk/Pictures/IMG_' + ts + '_BILI' + ext;
      self.viewerToast('正在保存...');
      try {
        self._saveHandle = self.Fetch.downloadFile(src, savePath, { timeout: 60 });
      } catch (e) {
        self.viewerToast('下载失败');
        self._savingViewerImage = false;
        return;
      }
      self._savePollTimer = setInterval(function () {
        if (!self._saveHandle) { self.cleanupSaveHandle(); self._savingViewerImage = false; return; }
        var isDone = false;
        var isError = false;
        try {
          var events = self._saveHandle.poll() || [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') isDone = true;
            if (ev.type === 'error') isError = true;
          }
        } catch (e) {}
        if (!isDone && !isError) {
          try { if (self._saveHandle.isFinished && self._saveHandle.isFinished()) isDone = true; } catch (e) {}
        }
        if (isDone) {
          self.cleanupSaveHandle();
          self.viewerToast('已保存到相册');
          self._savingViewerImage = false;
          self.recordBiliImageLog('viewer_saved', 'comment', savePath);
        } else if (isError) {
          self.cleanupSaveHandle();
          self.viewerToast('保存失败');
          self._savingViewerImage = false;
        }
      }, 200);
    },
    onCommentImageViewerLoad: function (event) {
      this.commentImageViewerError = false;
      var size = event && event.size ? event.size : {};
      var naturalWidth = Number(size.naturalWidth || size.width || 0);
      var naturalHeight = Number(size.naturalHeight || size.height || 0);
      if (naturalWidth > 0 && naturalHeight > 0) {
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
      this.commentImageViewerError = false;
      this.commentImageViewerNaturalWidth = 0;
      this.commentImageViewerNaturalHeight = 0;
      this.commentViewerScale = 1;
      this.commentViewerPanX = 0;
      this.commentViewerPanY = 0;
      this._viewerDrag = null;
      this.commentImageTouchState = null;
      this.cleanupSaveHandle();
      this._savingViewerImage = false;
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
      // ★ 新详情 = 新的播放上下文：作废所有在途的播放地址拉取（防上一个详情的
      //   startEmbeddedPlayback 迟到后挂进本详情）
      this.playRequestGen = (this.playRequestGen || 0) + 1;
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
        this.resetDetailCoverSize();
        this.prepareDetailCover(v);
        this.videoUrl = '';
        this.videoLiked = false;
        this.videoFollowed = false;
        this.videoLikeLoading = false;
        this.detailTab = 'detail';
        this.detailRelated = [];
        this.detailRelatedLoading = false;
        this.detailOpenedAt = Date.now();
        this.relatedNavAt = 0;
        this.showModal = true;
        this.loadVideoOwner(v);
        this.prepareComments(v);
        this.loadVideoRelation();
        this.loadDetailRelated(v);
      }
    },
    closeVideoModal: function () {
      this.closeCommentImage();
      this.ownerLoadGeneration++;
      // ★ 弹窗关闭 = 播放上下文作废：在途的播放地址拉取完成后不得再启动内嵌播放器
      this.playRequestGen = (this.playRequestGen || 0) + 1;
      this.embedPlayerReady = false;
      if (this.detailTabDeferTimer) { clearInterval(this.detailTabDeferTimer); this.detailTabDeferTimer = null; }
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
      this.detailRelated = [];
      this.detailRelatedLoading = false;
      this.resetComments();
      // ★ 关闭详情弹窗：清理内嵌播放器 + 移除事件监听 + 停止弹幕同步
      this.removePlayerListener();
      this.stopBiliDanmakuSync();
      // ★ 修复黑屏：先复位全屏状态（防止 root hole 按全屏尺寸残留 native 视频面）
      this.biliFullscreen = false;
      this.embedLeftWidth = 0;
      // ★ 先把 hole 泊车到 1x1 离屏，触发框架重绘原矩形（愈合 alpha=0 区域）
      this.embeddedHoleParked = true;
      // ★ 再停原生管线（stop 内部等待状态迁移完成会阻塞，延后一拍让界面更新先渲染）
      var closingVp = this.$refs.videoPlayer;
      setTimeout(function () {
        if (closingVp) {
          try { if (closingVp.player && closingVp.player.stop) closingVp.player.stop(); } catch (e) {}
        }
      }, 0);
      this.bCtrlShow = false;
      this.bCtrlShowPagePicker = false;
      if (this.embeddedVideo) {
        var selfClose = this;
        var closeGen = (this.embeddedCloseGen || 0) + 1;
        this.embeddedCloseGen = closeGen;
        setTimeout(function () {
          if (selfClose.embeddedCloseGen !== closeGen) return;
          selfClose.embeddedVideo = null;
          selfClose.embeddedHoleParked = false;
          // ★ 该平台 hole 穿透区域对"属性修改/卸载"均不重绘，但新挂载元素可正常绘制
          //   （弹幕层实测）。播放器卸载完成后整体重挂列表子树，用真实内容覆盖透明像素。
          setTimeout(function () {
            if (selfClose.embeddedCloseGen !== closeGen) return;
            try { console.warn('[bili-embed] remount list content to heal hole region'); } catch (e) {}
            // 重挂前把记录的滚动位置交给新 scroller 的出生态：列表不再跳回顶部
            var st = selfClose._listScrollTop;
            if (typeof st === 'number' && st > 0) selfClose.healScrollTop = st;
            selfClose.contentEpoch++;
          }, 120);
        }, 200);
      } else {
        this.embeddedVideo = null;
        this.embeddedHoleParked = false;
      }
      // ★ 关闭时清理控制栏定时器与状态
      if (this.bCtrlHideTimer) { clearTimeout(this.bCtrlHideTimer); this.bCtrlHideTimer = null; }
    },

    // ★ 内嵌播放器控制栏：接收 video.vue 广播的状态快照
    onEmbeddedVideoState: function (s) {
      if (!s) return;
      this.bCtrlState = s;
      // ★ 稳定播放态标记：确认正在播放且已过加载期（首帧后）才认为原生会话稳定；
      //   播放失败（errorPopup）视为终态，同样放行评论 Tab 切换
      if ((s.isPlaying && !s.loading) || s.errorPopup) this.embedPlayerReady = true;
    },
    // ★ 详情/评论 Tab 切换门控：内嵌播放器半初始化（已挂载但未稳定播放）时，
    //   评论区的挂载会引发右列布局重排，撞上原生视频面初始化窗口可能触发 native 崩溃；
    //   此时延迟切换并重试（最多 ~3s），稳定/终态/播放器消失后立即切换。
    //   无内嵌播放器或已稳定时保持原有即时切换行为不变。
    onDetailTabClick: function (tab) {
      if (tab !== 'comments') {
        // ★ 用户主动点回「详情」：取消挂起的评论延迟切换，避免稍后把用户拽回评论
        if (this.detailTabDeferTimer) { clearInterval(this.detailTabDeferTimer); this.detailTabDeferTimer = null; }
        this.detailTab = tab;
        return;
      }
      if (!this.embeddedVideo || this.embedPlayerReady) { this.detailTab = 'comments'; return; }
      if (this.detailTabDeferTimer) return; // 已在延迟等待中，忽略重复点击
      var self = this;
      var tries = 0;
      try { console.warn('[bili-embed] comments tab deferred: player not stable yet'); } catch (e) {}
      this.detailTabDeferTimer = setInterval(function () {
        tries++;
        if (!self.showModal || !self.embeddedVideo || self.embedPlayerReady || tries >= 10) {
          clearInterval(self.detailTabDeferTimer);
          self.detailTabDeferTimer = null;
          if (tries >= 10 && self.showModal && self.embeddedVideo && !self.embedPlayerReady) {
            try { console.warn('[bili-embed] comments tab defer timeout, switching anyway'); } catch (e) {}
          }
          if (self.showModal) self.detailTab = 'comments';
        }
      }, 300);
    },
    // ★ 内嵌播放器控制栏：控制栏显隐切换 + 4 秒自动隐藏
    toggleBiliControls: function () {
      this.bCtrlShow = !this.bCtrlShow;
      if (this.bCtrlShow) this.startBiliCtrlHide();
    },
    showBiliControls: function () {
      this.bCtrlShow = true;
      this.startBiliCtrlHide();
    },
    startBiliCtrlHide: function () {
      var self = this;
      if (this.bCtrlHideTimer) clearTimeout(this.bCtrlHideTimer);
      this.bCtrlHideTimer = setTimeout(function () { self.bCtrlShow = false; }, 4000);
    },
    // ★ 内嵌播放器控制栏：透传控制方法到 video.vue 播放器实例
    biliGetPlayer: function () {
      return this.$refs.videoPlayer || null;
    },
    biliTogglePlay: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.togglePlay) vp.togglePlay();
      this.showBiliControls();
    },
    biliJump: function (sec) {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.jump) vp.jump(sec);
      this.showBiliControls();
    },
    biliTogglePagePicker: function () {
      this.bCtrlShowPagePicker = !this.bCtrlShowPagePicker;
      var vp = this.biliGetPlayer();
      if (vp && vp.togglePagePicker) vp.togglePagePicker();
      this.showBiliControls();
    },
    biliSwitchToPage: function (idx) {
      this.bCtrlShowPagePicker = false;
      var vp = this.biliGetPlayer();
      if (vp && vp.switchToPage) vp.switchToPage(idx);
      this.showBiliControls();
    },
    biliToggleDanmaku: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleDanmaku) vp.toggleDanmaku();
      this.showBiliControls();
    },
    biliToggleLoop: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleLoop) vp.toggleLoop();
      this.showBiliControls();
    },
    biliToggleNight: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleNightMode) vp.toggleNightMode();
      this.showBiliControls();
    },
    biliToggleRotation: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.toggleRotation) vp.toggleRotation();
      this.showBiliControls();
    },
    biliCycleRate: function () {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.cyclePlaybackRate) vp.cyclePlaybackRate();
      this.showBiliControls();
    },
    // ★ 内嵌播放器控制栏：全屏切换（隐藏右侧详情列，播放器铺满全屏）
    biliToggleFullscreen: function () {
      this.biliFullscreen = !this.biliFullscreen;
      // 全屏状态下强制显示控制栏（矩形变化后样式重算），短暂停留后自动隐藏
      this.bCtrlShow = true;
      var self = this;
      if (this.bCtrlHideTimer) clearTimeout(this.bCtrlHideTimer);
      this.bCtrlHideTimer = setTimeout(function () { self.bCtrlShow = false; }, 2500);
      // ★ 退出全屏后右栏恢复显示，左栏宽度变化，重新实测
      setTimeout(function () { self.measureEmbedLeftWidth(); }, 100);
    },
    biliSeekChanging: function (e) {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.onSeekChanging) vp.onSeekChanging(e);
    },
    biliSeekChange: function (e) {
      var vp = this.biliGetPlayer(); if (!vp) return;
      if (vp.onSeekChange) vp.onSeekChange(e);
    },
    biliFormatTime: function (ms) {
      if (typeof ms !== 'number' || isNaN(ms)) ms = 0;
      var s = Math.floor(ms / 1000);
      var h = Math.floor(s / 3600);
      var m = Math.floor((s % 3600) / 60);
      var sec = s % 60;
      var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
      return (h > 0 ? h + ':' : '') + pad(m) + ':' + pad(sec);
    },

    // ★ 详情弹窗左半屏内嵌播放：注册监听（连播/推荐换源）+ 设置 embeddedVideo 供内嵌播放器读取
    // ★ 读取"使用系统播放器"配置（settings.vue 的 sys_adaptation_configs.useSystemVideoPlayer）
    useSystemVideoPlayerConfig: function () {
      try {
        if (this.Dbase && typeof this.Dbase.read === 'function') {
          var configs = this.Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') return !!configs.useSystemVideoPlayer;
        }
      } catch (e) {}
      return false;
    },

    // ★ 实测详情弹窗左栏(.dt-left)实际渲染宽度：不同设备物理/逻辑像素比不同，
    //   getScreenSize 返回的物理宽度不能直接减右栏宽度，否则播放器会遮住右栏
    measureEmbedLeftWidth: function () {
      var self = this;
      try {
        // ★ dom 模块取法走 $page.$dom（chaty/chats 日用验证）；weex.requireModule 本引擎不存在
        var dom = (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) ? self.$page.$dom : null;
        if (!dom || !self.$refs.dtLeft) return;
        dom.getComponentRect(self.$refs.dtLeft, function (res) {
          if (res && res.size && Number(res.size.width) > 0) {
            var measured = Math.floor(Number(res.size.width));
            if (measured > 0) self.embedLeftWidth = measured;
          }
        });
      } catch (e) {}
    },

    // ★ 实测视口宽（样式坐标单位）：getScreenSize 在 966 设备返回物理宽（比视口宽约 30px），
    //   内嵌播放器等 fixed 布局若按物理宽算会超出右栏（偏宽根因）。根节点 .app 铺满视口，
    //   getComponentRect 量它即得样式坐标系下的真实视口宽，启动时测一次即可。
    measureViewportWidth: function () {
      var self = this;
      try {
        var dom = (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) ? self.$page.$dom : null;
        if (!dom || !self.$refs.appRoot) return;
        dom.getComponentRect(self.$refs.appRoot, function (res) {
          if (res && res.size && Number(res.size.width) > 0) {
            var measured = Math.floor(Number(res.size.width));
            if (measured > 0) self.viewportWidth = measured;
          }
        });
      } catch (e) {}
    },

    startEmbeddedPlayback: function (v, playUrl, extraOpts) {
      var self = this;
      self.stopBiliBackgroundAudio();

      // ★ 用户设置了"使用系统播放器" → 不走内嵌（内嵌会被 video.vue 强制压回内部播放器），
      //    改走全屏 tools_video 唤起系统播放器
      if (self.useSystemVideoPlayerConfig()) {
        var navTitle = (v && v.title) || '';
        self.closeVideoModal();
        self.clearPlayerContext();
        try {
          var falcon = typeof $falcon !== 'undefined' ? $falcon : self.$falcon;
          if (falcon && typeof falcon.navTo === 'function') {
            falcon.navTo('tools_video', { path: playUrl, title: navTitle, useSystemPlayer: true });
            return;
          }
        } catch (e) {}
      }

      // 重新注册监听（覆盖旧的）
      self.removePlayerListener();
      self.playerEventHandler = function (e) {
        var rawData = (e && e.data !== undefined) ? e.data : e;
        if (!rawData) return;
        var evtData = rawData;
        if (typeof rawData === 'string') {
          try { evtData = JSON.parse(rawData); } catch (ex) { return; }
        }
        if (evtData && evtData.action === 'auto_next') {
          self.consumeAutoNext();
          return;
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

      this.embeddedCloseGen = (this.embeddedCloseGen || 0) + 1;
      this.embeddedHoleParked = false;
      // 组装内嵌播放器入参：path/title/autoNext（video.vue 优先读 props.loadOptions）
      var autoNext = '';
      if (extraOpts && typeof extraOpts === 'object' && (extraOpts.autoNext === 'seq' || extraOpts.autoNext === 'random')) {
        autoNext = extraOpts.autoNext;
      }
      self.embeddedVideo = { path: playUrl, title: v.title || '', autoNext: autoNext };
      // ★ 新源 = 新的半初始化窗口：评论 Tab 门控复位，等 onEmbeddedVideoState 报稳定
      self.embedPlayerReady = false;
      // ★ 弹窗渲染完成后实测左栏宽度（966 设备 w-280 会超出右栏，必须用实测值）
      setTimeout(function () { self.measureEmbedLeftWidth(); }, 120);
      try { console.warn('[bili-embed] start embedded, bvid=' + (v.bvid || '') + ' url=' + String(playUrl).substring(0, 60)); } catch (e) {}
      self.startBiliDanmakuSync();
    },

    // ★ 内嵌弹幕同步：video.vue 弹幕引擎在组件内不可见（会被 .ov 盖住），
    //   页面根层弹幕直接共享播放器 activeDanmakus 的响应式引用——
    //   video.vue 已改为原地更新（splice/push 不换数组），位置/透明度变化经响应式
    //   自动驱动本层重渲染，这里只以 100ms 低频处理 开关/重置 的引用切换。
    startBiliDanmakuSync: function () {
      var self = this;
      self.stopBiliDanmakuSync();
      self.biliDanmakuTimer = setInterval(function () {
        var vp = self.$refs.videoPlayer;
        if (!vp || !vp.danmakuOn || !vp.hasDanmaku) {
          if (self.biliDanmakuItems.length) self.biliDanmakuItems = [];
          return;
        }
        var items = vp.activeDanmakus || [];
        if (self.biliDanmakuItems !== items) self.biliDanmakuItems = items;
      }, 100);
    },
    stopBiliDanmakuSync: function () {
      if (this.biliDanmakuTimer) { clearInterval(this.biliDanmakuTimer); this.biliDanmakuTimer = null; }
      this.biliDanmakuItems = [];
    },
    // ★ 打开详情时预载评论区（限流：只保留最近一次请求的结果，防止详情快速切换时
    //   多个评论响应在同一窗口内到达、数组反复增长导致图片节点/解码器堆积 OOM）
    prepareComments: function (v) {
      var oid = (v && v.aid) || (v && v.bvid ? this.bv2av(v.bvid) : 0);
      this.commentsOid = oid;
      this.commentsLoadGeneration = (this.commentsLoadGeneration || 0) + 1;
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

    updateCardLayout: function () {
      var w = 0;
      try {
        var shell = this.shell || null;
        if (!shell && this.bridge && this.bridge.Shell) shell = this.bridge.Shell;
        if (!shell && typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        if (shell && shell.getScreenSize) {
          var size = shell.getScreenSize();
          if (size && size.width && size.height) {
            var sw = Number(size.width) || 0;
            var sh = Number(size.height) || 0;
            w = Math.max(sw, sh);
            this.screenHeight = Math.min(sw, sh);
          }
        }
      } catch (e) {}

      if (!w) {
        try { if (typeof window !== 'undefined' && window.innerWidth) w = Number(window.innerWidth) || 0; } catch (e) {}
      }
      if (!w) w = 960;

      this.screenWidth = w;

      var columns = 4;
      var appPaddingX = 8;
      var railWidth = 56;
      var railMarginRight = 6;
      var scrollPaddingX = 12;
      var cardGap = 8;
      var gapsX = cardGap * (columns - 1);

      var available = w - appPaddingX - railWidth - railMarginRight - scrollPaddingX - gapsX;
      var cw = Math.floor(available / columns);
      if (!cw || cw < 60) cw = 60;
      this.cardWidth = cw;
      this.cardImgHeight = Math.floor((cw * 9) / 16);
    },

    cardBoxStyle: function (idx) {
      var i = Number(idx) || 0;
      var w = Number(this.cardWidth) || 0;
      if (!w) w = 200;
      var cardGap = 8;
      var mr = (i >= 3) ? 0 : cardGap;
      return { width: w + 'px', marginRight: mr + 'px' };
    },

    // ★ 收藏页 3 列卡片布局：每行第 3 个右边距为 0
    cardBoxStyle3: function (idx) {
      var i = Number(idx) || 0;
      var w = this.localCardWidth;
      var cardGap = 8;
      var mr = (i >= 2) ? 0 : cardGap;
      return { width: w + 'px', marginRight: mr + 'px' };
    },

    loadCredentials: function () {
      if (!this.Dbase) return;
      try {
        var c = this.Dbase.read('bili_credentials');
        if (c && c.sessdata) {
          c.sessdata = this.normalizeSessdata(c.sessdata);
          this.credentials = c; this.isLoggedIn = true; this.loginVerifyState = 'verifying'; this.softVerify();
        }
        // 设备指纹与登录态无关，始终备齐；ticket 延迟到写操作时再取
        this.ensureBuvid3();
        // ticket 延迟 2s 后台取，不阻塞页面加载
        if (c && c.sessdata) {
          var self = this;
          setTimeout(function () { self.ensureBiliTicket(); }, 2000);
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
      self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getLoginHeaders() }).then(function (res) {
        if (generation !== self.pollGeneration) return;
        if (!res || !res.ok) { self.qrLoading = false; self.qrError = '获取二维码失败（HTTP ' + (res ? res.status : 0) + '）'; return; }
        try {
          var data = JSON.parse(self.resText(res));
          var qrData = data && data.data ? data.data : {};
          var qrUrl = String(qrData.url || '');
          var qrKey = String(qrData.qrcode_key || '');
          if (!data || Number(data.code) !== 0 || !qrUrl || !qrKey) { self.qrLoading = false; self.qrError = '登录服务未返回完整二维码'; return; }
          self.$nextTick(function () {
            makeQrDataUrlAsync(qrUrl, {
              errorCorrection: 'M', moduleSize: 4, margin: 4, sliceBudgetMs: 6,
              generation: generation,
              isCancelled: function (value) { return Number(value) !== Number(self.pollGeneration); }
            }).then(function (result) {
              if (generation !== self.pollGeneration) return;
              self.qrLoading = false;
              self.qrBase64 = result && result.dataUrl ? result.dataUrl : '';
              if (!isValidQrDataUrl(self.qrBase64)) {
                self.qrBase64 = ''; self.qrError = '二维码本地生成失败'; self.qrStatusText = '生成失败'; self.qrStatusColor = '#ff453a'; return;
              }
              self.qrKey = qrKey;
              self.qrStatusText = '请扫码'; self.qrStatusColor = '#0a84ff'; self.startPolling(generation);
            }).catch(function (qrError) {
              if (generation !== self.pollGeneration || (qrError && qrError.message === 'cancelled')) return;
              self.qrLoading = false; self.qrBase64 = ''; self.qrError = '二维码本地生成失败'; self.qrStatusText = '生成失败'; self.qrStatusColor = '#ff453a';
            });
          });
        } catch (e) { self.qrLoading = false; self.qrError = '二维码响应解析失败'; }
      }).catch(function () {
        if (generation !== self.pollGeneration) return;
        self.qrLoading = false; self.qrError = '获取二维码网络失败';
      });
    },
    scheduleQrPoll: function (generation, delay) {
      var self = this;
      if (generation !== self.pollGeneration || !self.qrKey) return;
      self.pollTimer = setTimeout(function () { self.pollTimer = null; self.pollQrCode(generation); }, delay);
    },
    appendBiliLoginStage: function (stage, meta) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      var safe = { stage: String(stage || 'unknown').slice(0, 40) };
      meta = meta || {};
      ['httpStatus', 'setCookieCount', 'dataCode', 'shellCode'].forEach(function (key) {
        if (typeof meta[key] === 'number' && isFinite(meta[key])) safe[key] = meta[key];
      });
      ['hasShell', 'hasSessdata', 'hasCsrf', 'hasUserId'].forEach(function (key) {
        if (typeof meta[key] === 'boolean') safe[key] = meta[key];
      });
      try { this.Dbase.appendLog('bili_login', JSON.stringify(safe)); } catch (e) {}
    },
    parseOfficialCurlResponse: function (output) {
      var text = String(output || '');
      var marker = '\r\n\r\n';
      var splitAt = text.lastIndexOf(marker);
      if (splitAt < 0) { marker = '\n\n'; splitAt = text.lastIndexOf(marker); }
      if (splitAt < 0) return { ok: false, status: 0, headers: {}, data: '' };
      var headerText = text.slice(0, splitAt);
      var body = text.slice(splitAt + marker.length);
      var status = 0;
      var statusMatches = headerText.match(/HTTP\/\d(?:\.\d)?\s+(\d{3})/g) || [];
      if (statusMatches.length) {
        var statusMatch = statusMatches[statusMatches.length - 1].match(/(\d{3})$/);
        status = statusMatch ? Number(statusMatch[1]) : 0;
      }
      var setCookies = [];
      var lines = headerText.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var colon = lines[i].indexOf(':');
        if (colon <= 0) continue;
        if (lines[i].slice(0, colon).trim().toLowerCase() === 'set-cookie') {
          setCookies.push(lines[i].slice(colon + 1).trim());
        }
      }
      return {
        ok: status >= 200 && status < 300,
        status: status,
        headers: { 'set-cookie': setCookies.join('\n') },
        data: body,
        body: body,
        setCookieCount: setCookies.length
      };
    },
    pollQrCodeFromOfficialLocal: function (generation) {
      if (!this.shell || typeof this.shell.execAsync !== 'function') return null;
      var key = String(this.qrKey || '');
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(key) || generation !== this.pollGeneration) {
        return Promise.reject(new Error('invalid qrcode key'));
      }
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=' + key;
      // key is strictly allow-listed above; all remaining values are static.
      // -D - keeps every official Set-Cookie line in memory without a server,
      // cookie jar or persistent credential file.
      var command = "curl -sS --http1.1 --connect-timeout 5 --max-time 15 -D - "
        + "-H 'User-Agent: " + BROWSER_UA.replace(/'/g, '') + "' "
        + "-H 'Referer: https://passport.bilibili.com' '" + url + "'";
      var self = this;
      return this.shell.execAsync(command).then(function (result) {
        if (generation !== self.pollGeneration) throw new Error('cancelled');
        var code = result && typeof result === 'object' ? Number(result.code) : 0;
        var output = result && typeof result === 'object' ? result.output : result;
        var response = self.parseOfficialCurlResponse(output);
        // ShellExecutor on some X7 firmware returns -1 for a successfully
        // reaped asynchronous command. The authoritative result is curl's
        // captured HTTP response; reject only when no valid HTTP status exists.
        if (code !== 0 && !(response.status >= 100 && response.status <= 599)) {
          self.appendBiliLoginStage('official_curl_failed', { shellCode: code });
          throw new Error('official curl failed');
        }
        self.appendBiliLoginStage('official_curl_response', {
          httpStatus: Number(response.status) || 0,
          setCookieCount: Number(response.setCookieCount) || 0
        });
        return response;
      });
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
      self.appendBiliLoginStage('poll_start', {
        hasShell: !!(self.shell && typeof self.shell.execAsync === 'function')
      });
      var url = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=' + encodeURIComponent(self.qrKey);
      var localPoll = self.pollQrCodeFromOfficialLocal(generation);
      var request = localPoll || self.Fetch.fetch(url, { method: 'GET', timeout: 15, headers: self.getLoginHeaders() });
      request.then(function (res) {
        if (generation !== self.pollGeneration) return;
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        try {
          var data = JSON.parse(self.resText(res));
          if (!data || Number(data.code) !== 0 || !data.data) { self.qrError = '轮询服务异常'; self.scheduleQrPoll(generation, 3000); return; }
          var d = data.data;
          var code = Number(d.code);
          self.appendBiliLoginStage('poll_state', { dataCode: code, httpStatus: Number(res.status) || 0 });
          if (code === 86101) { self.qrStatusText = '等待扫码'; self.qrStatusColor = '#636366'; self.scheduleQrPoll(generation, 2500); }
          else if (code === 86090) { self.qrStatusText = '已扫码，请在手机确认'; self.qrStatusColor = '#ff9f0a'; self.scheduleQrPoll(generation, 1800); }
          else if (code === 86038) { self.qrStatusText = '已过期'; self.qrStatusColor = '#ff453a'; self.stopPolling(); }
          else if (code === 0) {
            var creds = self.extractLoginCredentials(data);
            if (!creds.sessdata) {
              creds = self.mergeBiliCredentials(creds, self.extractLoginCredentials({ cookies: self.getFetchResponseHeader(res, 'set-cookie') }));
            }
            self.appendBiliLoginStage('credential_shape', {
              hasSessdata: !!creds.sessdata,
              hasCsrf: !!creds.bili_jct,
              hasUserId: !!creds.dedeuserid,
              setCookieCount: Number(res.setCookieCount) || 0
            });
            if (!creds.sessdata) { self.qrStatusText = '登录失败'; self.qrStatusColor = '#ff453a'; self.qrError = '官方成功响应缺少 SESSDATA'; self.stopPolling(); return; }
            self.qrStatusText = '成功'; self.qrStatusColor = '#30d158';
            if (!self.saveCredentials(creds, function () { self.softVerify(); self.tab = 'rcmd'; self.getRecommend(); })) return;
            self.stopPolling();
          }
          else { self.qrStatusText = '未知状态'; self.qrStatusColor = '#ff9f0a'; self.scheduleQrPoll(generation, 2500); }
        } catch (e) { self.qrError = '轮询响应解析失败'; self.scheduleQrPoll(generation, 3000); }
      }).catch(function () {
        if (generation !== self.pollGeneration) return;
        self.appendBiliLoginStage('poll_request_failed', {
          hasShell: !!(self.shell && typeof self.shell.execAsync === 'function')
        });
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
      this.openCollectionFromVideo(v);
    },

    // ★ 打开合集（可复用：详情页按钮 / 本地收藏合集列表）
    openCollectionFromVideo: function (v) {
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
        self.refreshCollectionFavState();
        self.loadAutoPlayState();
        if (self.autoPlayOn) self.writeAutoNextQueue();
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

      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + v.bvid, { method: 'GET', timeout: 8, headers: self.getBiliHeaders() });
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
      if (!v) return;

      // 本地视频
      if (v.is_local && v.localVideo) {
        this.videoUrl = v.localVideo;
        if (this.showModal) {
          // ★ 详情弹窗内嵌播放：留在左半屏播，不 navTo 全屏
          this.clearPlayerContext();
          this.stopBiliBackgroundAudio();
          this.startEmbeddedPlayback(v, v.localVideo, null);
          return;
        }
        this.clearPlayerContext();
        this.stopBiliBackgroundAudio();
        $falcon.navTo('tools_video', { path: v.localVideo, title: v.title || '' });
        return;
      }

      // ★ 番剧分集
      if (v.is_bangumi_ep) {
        if (!this.Fetch) return;
        this.videoUrl = '获取中...';
        this.playBangumiEp(v);
        return;
      }

      if (!this.Fetch || !v.bvid) return;
      this.videoUrl = '获取中...';
      this.playBiliVideo(v);
    },

    // ★ 新增：播放番剧分集
    playBangumiEp: function (v) {
      var self = this;
      var reqGen = self.playRequestGen;  // ★ 同 playBiliVideo：异步完成后校验代数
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
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.play_url) {
          self.videoUrl = data.error || '无播放地址（可能需要大会员或登录）';
          return;
        }
        var playUrl = data.data.play_url;
        // ★ 代数校验：详情已关闭/已切换 → 丢弃迟到的播放启动
        if (reqGen !== self.playRequestGen) {
          try { console.warn('[bili-embed] drop stale bangumi play start, gen ' + reqGen + '->' + self.playRequestGen); } catch (e) {}
          return;
        }
        self.videoUrl = playUrl;

        // 番剧弹幕用 cid 取（复用已有 xml 接口）
        var danmakus = [];
        if (v.cid) {
          // 复用 /bili/video/danmaku/{bvid} 不行，因为没有 bvid
          // 用一个简单的 GET：直接请求 comment.bilibili.com，但前端有跨域问题
          // 这里偷懒：番剧暂不加载弹幕（或后端再加一个 by_cid 接口）
        }

        self.writePlayerContext(v, danmakus, []);  // 番剧不展示推荐
        if (self.showModal) {
          // ★ 详情弹窗内嵌播放：留在左半屏播
          self.startEmbeddedPlayback(v, playUrl, null);
          return;
        }
        self.closeVideoModal();
        self.openPlayerWithCallback(v, playUrl);
      }).catch(function (err) { self.videoUrl = err.message || String(err); });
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
      
      var p = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + bvid, { method: 'GET', timeout: 5, headers: self.getBiliHeaders() });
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
      var bvid = v.bvid;
      var pageIndex = self.pendingPageIndex || 0;
      self.pendingPageIndex = 0;  // 用后即重置，避免后续普通播放沿用分P索引
      // ★ 捕获请求代数：拉地址是异步的（数秒），期间用户可能关弹窗/切推荐/开新详情；
      //   完成时若代数已变，说明本次播放上下文已作废，必须丢弃（否则把旧流挂进新详情）
      var reqGen = self.playRequestGen;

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
        if (!res.ok) { self.videoUrl = 'HTTP ' + res.status; return; }
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.play_url) {
          self.videoUrl = '无播放地址';
          return;
        }

        var originalUrl = data.data.play_url;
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
          // ★ 代数校验：用户已离开发起时的详情 → 丢弃迟到的播放启动（设备重启/卡死防御）
          if (reqGen !== self.playRequestGen) {
            try { console.warn('[bili-embed] drop stale play start, bvid=' + (bvid || '') + ' gen ' + reqGen + '->' + self.playRequestGen); } catch (e) {}
            return;
          }
          try { console.warn('[bili-dm] context write, danmakus=' + (danmakus ? danmakus.length : 0) + ' pages=' + (pages ? pages.length : 0)); } catch (e) {}
          self.writePlayerContext(v, danmakus, related, pages, pageIndex, playUrl);
          var extraOpts = null;
          if (self.autoPlayOn && self.tab === 'collection' && self.videos.length > 1) {
            self.writeAutoNextQueue(v.bvid);
            extraOpts = { autoNext: self.autoPlayMode === 'random' ? 'random' : 'seq' };
            // 连播 armed 提示：真机排查"连播不生效"——能看到它说明本集播完会自动续
            try { if ($falcon && $falcon.toast) $falcon.toast('连播已就绪(' + (self.autoPlayMode === 'random' ? '随机' : '顺序') + ')，播完自动下一集'); } catch (e) {}
          } else if (self.autoPlayOn) {
            // 开着连播但本次没挂上：把原因说清楚，不再无声失效
            var why = (self.tab !== 'collection') ? '已离开合集页' : ((self.videos.length || 0) <= 1 ? '合集里只有1个视频' : '未知原因');
            try { if ($falcon && $falcon.toast) $falcon.toast('连播本次未生效：' + why); } catch (e) {}
          }
          if (self.showModal) {
            // ★ 详情弹窗打开状态：内嵌到左半屏播放，不 navTo 全屏（连播换源也走这里）
            self.startEmbeddedPlayback(v, playUrl, extraOpts);
            return;
          }
          self.closeVideoModal();
          self.openPlayerWithCallback(v, playUrl, extraOpts);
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

        // 拉分P列表（多P视频供播放器切换，带 bili headers 防风控）
        var pp = self.Fetch.fetch('https://api.bilibili.com/x/player/pagelist?bvid=' + bvid, { method: 'GET', timeout: 8, headers: self.getBiliHeaders() });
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

      }).catch(function (err) { self.videoUrl = err.message || String(err); });
    },

    // ★ 写入播放器上下文
    writePlayerContext: function (v, danmakus, related, pages, pageIndex, playUrl) {
      if (!this.Dbase) return;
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
        self.Dbase.write('bili_player_context', {
          bvid: v.bvid,
          aid: v.aid || 0,
          danmakus: danmakus,
          related: relatedList,
          pages: pageList,
          currentPageIndex: pi
        });
      } catch (e) {}
    },

    // ===== 评论区（只读+翻页，直连 B 站主评论接口） =====
    detailCover: function () {
      var v = this.currentVideo;
      if (!v) return '';
      var c = v.cover || v.localCover || '';
      return this.fixCover(c);
    },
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
      if (reset) {
        // ★ 新的 reset 请求作废在途旧请求（代数 +1）并接管 loading 标志，
        //   否则旧请求挂着 loading、新请求被 early-return 挡掉、旧响应又被 stale 丢弃 → 永久加载中
        if (this.commentsLoading) {
          this.commentsLoadGeneration = (this.commentsLoadGeneration || 0) + 1;
          this.commentsLoading = false;
        }
        this.commentsNext = 0;
        this.commentsOffset = '';
        this.comments = [];
        this.commentsTop = [];
        this.commentsEnd = false;
        this.commentsMsg = '';
      }
      if (this.commentsEnd || this.commentsLoading) return;
      this.commentsLoading = true;
      // ★ 请求代数：发起时捕获，响应到达时校验。旧详情的迟到响应/旧模式的重复响应
      //   直接丢弃，不 push 进数组（详情快速连切时防评论数组叠加 → 图片节点爆炸 OOM）
      var reqOid = this.commentsOid;
      var reqMode = this.commentsMode;
      var reqGen = (this.commentsLoadGeneration || 0);
      var stale = function () {
        return reqGen !== (self.commentsLoadGeneration || 0)
          || reqOid !== self.commentsOid
          || reqMode !== self.commentsMode;
      };

      // 统一处理响应（新旧两个接口结构一致：replies / top_replies / cursor）
      var handleData = function (d) {
        if (stale()) return;
        self.commentsLoading = false;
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
        // 新接口(wbi/main)翻页靠 pagination_reply.next_offset（字符串游标）
        var pag = cursor.pagination_reply;
        var hasNextOffset = !!(pag && typeof pag.next_offset === 'string' && pag.next_offset);
        if (hasNextOffset) self.commentsOffset = pag.next_offset;
        if (typeof cursor.next === 'number') self.commentsNext = cursor.next;
        self.commentsEnd = !!(cursor.is_end || (typeof cursor.next !== 'number' && !hasNextOffset));
      };
      var handleError = function () {
        if (stale()) return;
        self.commentsLoading = false;
        self.commentsMsg = '评论加载失败';
      };

      // 「最新」tab(mode=2)：老接口 sort=0 已废弃返回空，改走 wbi 签名新接口
      if (this.commentsMode === 2) {
        var params = {
          type: 1,
          oid: this.commentsOid,
          mode: 2,
          plat: 1,
          web_location: 1315875
        };
        if (this.commentsOffset) {
          params.pagination_str = '{"offset":' + JSON.stringify(this.commentsOffset) + '}';
        }
        this.signedBiliUrl('https://api.bilibili.com/x/v2/reply/wbi/main', params, function (url) {
          self.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
            .then(function (res) {
              if (!res.ok) { handleError(); return; }
              var d = null;
              try { d = JSON.parse(self.resText(res)); } catch (e) {}
              handleData(d);
            }).catch(handleError);
        });
        return;
      }

      var url = 'https://api.bilibili.com/x/v2/reply/main?type=1&oid=' + this.commentsOid +
        '&mode=' + this.commentsMode + '&plat=1&next=' + this.commentsNext;
      this.Fetch.fetch(url, { method: 'GET', timeout: 10, headers: self.getBiliHeaders() })
        .then(function (res) {
          if (!res.ok) { handleError(); return; }
          var d = null;
          try { d = JSON.parse(self.resText(res)); } catch (e) {}
          handleData(d);
        }).catch(handleError);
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
    openPlayerWithCallback: function (v, playUrl, extraOpts) {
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
        if (evtData && evtData.action === 'auto_next') {
          self.consumeAutoNext();
          return;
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

      // 打开播放器
      var opts = { path: playUrl, title: v.title || '' };
      if (extraOpts && typeof extraOpts === 'object') {
        for (var k in extraOpts) { if (extraOpts.hasOwnProperty(k)) opts[k] = extraOpts[k]; }
      }
      $falcon.navTo('tools_video', opts);
    },

    // ★ 连续播放：取下一个视频并重开播放器（防死循环：队列<=1 或顺序到末尾时自动停止）
    consumeAutoNext: function () {
      var self = this;
      if (!self.Dbase) return;
      var q = null;
      try { q = self.Dbase.read('bili_auto_next_queue'); } catch (e) {}
      if (!q || !Array.isArray(q.videos) || q.videos.length <= 1) {
        self.turnOffAutoPlay();
        try { if ($falcon && $falcon.toast) $falcon.toast('连续播放结束'); } catch (e) {}
        return;
      }
      var mode = (q.mode === 'random') ? 'random' : 'seq';
      var cur = q.currentBvid || '';
      var idx = -1;
      for (var i = 0; i < q.videos.length; i++) { if (q.videos[i] && q.videos[i].bvid === cur) { idx = i; break; } }
      var next = null;
      if (mode === 'random') {
        var candidates = [];
        for (var j = 0; j < q.videos.length; j++) { if (q.videos[j] && q.videos[j].bvid !== cur) candidates.push(q.videos[j]); }
        if (candidates.length === 0) { self.turnOffAutoPlay(); try { if ($falcon && $falcon.toast) $falcon.toast('连续播放结束'); } catch (e) {} return; }
        next = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        var nidx = idx + 1;
        if (nidx >= q.videos.length) {
          // 顺序播到末尾：回到开头再播一轮，避免直接停（列表>1 时）
          nidx = 0;
        }
        next = q.videos[nidx];
      }
      if (!next || !next.bvid) { self.turnOffAutoPlay(); return; }
      q.currentBvid = next.bvid || '';
      try { self.Dbase.write('bili_auto_next_queue', q); } catch (e) {}
      // 正向反馈 + 排查锚点：能看到它说明 auto_next 事件已到达且队列正常
      try { if ($falcon && $falcon.toast) $falcon.toast('连播：下一集 ' + String(next.title || next.bvid || '').substring(0, 24)); } catch (e) {}
      self.playBiliVideo({ bvid: next.bvid, title: next.title || '', author: next.author || '', cover: next.cover || '', play: next.play || 0, danmaku: next.danmaku || 0 });
    },

    // ★ 后台听连播：后台音频播完，按 bili_auto_next_queue 取下一集转后台音频续播。
    //   与前台 consumeAutoNext 共用同一队列/同一推进规则（随机剔除当前、顺序末尾回绕），
    //   但不重开内嵌/全屏播放器——人不在哔哩页时也能一集接一集听下去。
    //   返回 false = 无队列/推不动（调用方走原有停止路径，不动连播开关）
    consumeAutoNextBackground: function () {
      var self = this;
      if (!self.Dbase) return false;
      var q = null;
      try { q = self.Dbase.read('bili_auto_next_queue'); } catch (e) {}
      if (!q || !Array.isArray(q.videos) || q.videos.length <= 1) return false;
      var mode = (q.mode === 'random') ? 'random' : 'seq';
      var cur = q.currentBvid || (self.bgNowPlaying && self.bgNowPlaying.bvid) || '';
      var idx = -1;
      for (var i = 0; i < q.videos.length; i++) { if (q.videos[i] && q.videos[i].bvid === cur) { idx = i; break; } }
      var next = null;
      if (mode === 'random') {
        var candidates = [];
        for (var j = 0; j < q.videos.length; j++) { if (q.videos[j] && q.videos[j].bvid !== cur) candidates.push(q.videos[j]); }
        if (candidates.length === 0) return false;
        next = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        var nidx = idx + 1;
        if (nidx >= q.videos.length) nidx = 0; // 与前台连播一致：顺序到末尾回到开头
        next = q.videos[nidx];
      }
      if (!next || !next.bvid) return false;
      q.currentBvid = next.bvid;
      try { self.Dbase.write('bili_auto_next_queue', q); } catch (e) {}
      try { if ($falcon && $falcon.toast) $falcon.toast('连播：下一集 ' + String(next.title || next.bvid || '').substring(0, 24)); } catch (e) {}
      self.startBiliBackgroundAudio({ bvid: next.bvid, title: next.title || '', author: next.author || '', cover: next.cover || '', play: next.play || 0, danmaku: next.danmaku || 0, duration: next.duration || 0 });
      return true;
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
    },

    // ★ 本地歌单：加入歌单弹层
    openPlaylistPicker: function (v) {
      this.playlistPickerVideo = v || null;
      this.loadPlaylists();
      this.showPlaylistPicker = true;
    },
    closePlaylistPicker: function () {
      this.showPlaylistPicker = false;
      this.playlistPickerVideo = null;
    },
    buildBiliSongEntry: function (v) {
      if (!v) return null;
      var netCover = v.cover || '';
      if (netCover.indexOf('//') === 0) netCover = 'https:' + netCover;
      return {
        song_mid: v.bvid || ('bili_' + (v.localVideo || '')),
        bvid: v.bvid || '',
        title: v.title || 'Bilibili 视频',
        singer_text: v.author || 'Bilibili',
        cover: netCover,
        duration_ms: 0,
        duration: 0,
        local_path: v.localVideo || '',
        file_ext: 'mp4',
        is_local: true,
        sourceType: 'bili_video',
        platform: 'bili'
      };
    },
    onPlaylistItemClick: function (pl) {
      var v = this.playlistPickerVideo;
      if (!pl || !v) return;
      var song = this.buildBiliSongEntry(v);
      if (!song) return;
      var added = this.addBiliVideosToPlaylist(pl.id, [song]);
      this.closePlaylistPicker();
      try { if ($falcon && $falcon.toast) $falcon.toast(added > 0 ? '已加入歌单' : '已在歌单中'); } catch (e) {}
    },
    onCreatePlaylistClick: function () {
      var v = this.playlistPickerVideo;
      if (!v) return;
      var self = this;
      openKeyboard('', { loadOptions: { placeholder: '歌单名字' } }).then(function (name) {
        name = String(name || '').trim();
        if (!name) return;
        var plId = self.createPlaylist(name.slice(0, 40));
        var song = self.buildBiliSongEntry(v);
        if (song) self.addBiliVideosToPlaylist(plId, [song]);
        self.closePlaylistPicker();
        try { if ($falcon && $falcon.toast) $falcon.toast('已加入歌单'); } catch (e) {}
      });
    },
  },
  beforeDestroy: function () {
    clearDesktopActivity(this, 'apps_bilis');
    this.stopPolling();
    this.stopBackgroundAudioInfoPolling();
    this.removePlayerListener();
    this.clearPendingRelatedTimer();
    // ★ 页面销毁兜底：停弹幕同步/控制栏定时器/Tab 延迟定时器，
    //   并尽力停掉原生单例 Video（video-player 子组件 beforeDestroy 会 release，双保险）
    this.stopBiliDanmakuSync();
    this.cleanupSaveHandle(); // qqbot 同款查看器：退出页面时停掉保存轮询
    if (this.bCtrlHideTimer) { clearTimeout(this.bCtrlHideTimer); this.bCtrlHideTimer = null; }
    if (this.detailTabDeferTimer) { clearInterval(this.detailTabDeferTimer); this.detailTabDeferTimer = null; }
    try { if (this.videoPlayer && this.videoPlayer.stop) this.videoPlayer.stop(); } catch (e) {}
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
/* 合集页操作按钮 */
.up-act-row { flex-direction: row; margin-top: 6px; }
.up-act-btn { background-color: #2c2c2e; padding: 4px 10px; border-radius: 5px; margin-right: 8px; }
.up-act-txt { font-size: 12px; }
/* 收藏中心：左侧边栏 + 右侧列表 */
.fav-layout { flex-direction: row; align-items: flex-start; }
.fav-side { width: 90px; margin-right: 8px; }
.fav-side-item { padding: 12px 8px; border-radius: 6px; }
.fav-side-txt { font-size: 13px; font-weight: 500; }
.fav-main { flex: 1; }
.fav-vid-item { flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 8px; padding: 8px; margin-bottom: 8px; }
.fav-vid-cover { width: 120px; height: 68px; border-radius: 4px; background-color: #2c2c2e; flex-shrink: 0; }
.fav-vid-placeholder, .fav-col-placeholder { justify-content: center; align-items: center; }
.fav-vid-ph-txt, .fav-col-ph-txt { color: #636366; font-size: 11px; }
.fav-vid-meta { flex: 1; padding-left: 10px; justify-content: center; }
.fav-vid-title { color: #ffffff; font-size: 14px; font-weight: 500; lines: 2; text-overflow: ellipsis; }
.fav-vid-sub { color: #8e8e93; font-size: 12px; margin-top: 4px; }
.fav-vid-play { color: #8e8e93; font-size: 11px; width: 44px; text-align: right; }
.fav-col-item { flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 8px; padding: 8px; margin-bottom: 8px; }
.fav-col-cover { width: 120px; height: 68px; border-radius: 4px; background-color: #2c2c2e; flex-shrink: 0; }
.fav-col-meta { flex: 1; padding-left: 10px; justify-content: center; }
.fav-col-title { color: #ffffff; font-size: 14px; font-weight: 500; lines: 2; text-overflow: ellipsis; }
.fav-col-sub { color: #8e8e93; font-size: 12px; margin-top: 4px; }
.fav-col-del { color: #ff453a; font-size: 12px; padding: 6px 8px; }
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

.vi-placeholder { justify-content: center; align-items: center; background-color: #252528; }
.vi-placeholder-txt { color: #636366; font-size: 12px; }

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
/* 全屏详情弹窗：左半屏视频播放器(无内边距) + 右列 280px 详情 */
.pn-full { width: 100%; height: 100%; border-radius: 0; padding: 0; flex-direction: row; }
.dt-left { flex: 1; min-width: 0; padding-right: 0; border-right-width: 1px; border-right-color: #2c2c2e; justify-content: center; align-items: stretch; position: relative; }
.dt-left-embed { padding-right: 0; }
.dt-cover { width: 100%; height: 100px; border-radius: 8px; background-color: #2c2c2e; margin-bottom: 5px; }
/* 详情弹窗左侧改为半屏播放卡片（封面铺满 + 居中播放图标） */
.dt-cover-wrap { position: relative; width: 100%; height: 100%; border-radius: 8px; background-color: #1c1c1e; }
.dt-cover-image { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border-radius: 8px; background-color: #2c2c2e; }
.dt-cover-pending { position: absolute; top: 0; left: 0; width: 100%; height: 100%; justify-content: flex-end; align-items: center; padding-bottom: 10px; }
.dt-cover-pending-txt { color: #d1d1d6; font-size: 11px; background-color: rgba(0,0,0,0.58); border-radius: 9px; padding: 2px 8px; }
.bili-cover-play { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; }
.bili-cover-play-image { width: 82px; height: 68px; opacity: 0.85; }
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
.dt-right { width: 280px; flex-shrink: 0; padding-left: 10px; }

.dt-tabs { flex-direction: row; align-items: center; margin-bottom: 8px; }
.dt-tab { height: 30px; padding-left: 4px; padding-right: 4px; justify-content: center; align-items: center; margin-right: 4px; }
.dt-tab-txt { font-size: 14px; font-weight: 600; }
.dt-tab-active { border-bottom-width: 2px; border-bottom-color: #FF6699; }
.dt-close { margin-left: auto; height: 30px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; background-color: #2c2c2e; border-radius: 15px; }
.dt-close-txt { color: #ff453a; font-size: 12px; font-weight: 600; }
.dt-detail { flex: 1; margin-top: 2px; }
.dt-detail-scroll { flex: 1; }
.dt-rel-head { margin-top: 10px; margin-bottom: 6px; border-top-width: 1px; border-top-color: #2c2c2e; padding-top: 8px; }
.dt-rel-head-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.dt-rel-tip { padding: 12px; justify-content: center; align-items: center; }
.dt-rel-tip-txt { color: #8e8e93; font-size: 12px; }
.dt-rel-item { flex-direction: row; align-items: center; padding: 6px 0; border-bottom-width: 1px; border-bottom-color: #2c2c2e; }
.dt-rel-item:active { opacity: 0.7; }
.dt-rel-cover { width: 72px; height: 42px; border-radius: 6px; background-color: #2c2c2e; margin-right: 8px; flex-shrink: 0; }
.dt-rel-info { flex: 1; min-width: 0; }
.dt-rel-title { color: #ffffff; font-size: 12px; lines: 2; text-overflow: ellipsis; }
.dt-rel-meta { color: #8e8e93; font-size: 10px; margin-top: 2px; }
.dt-comment-col { flex: 1; margin-top: 2px; }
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
.cm-foot { height: 40px; justify-content: center; align-items: center; }
.cm-foot-txt { color: #636366; font-size: 12px; }
.cm-more { background-color: #2c2c2e; border-radius: 8px; margin-top: 8px; }
.cm-more-txt { color: #0a84ff; font-weight: 500; }
/* ========== 评论区图片查看器（骨架同 1.14.25；qqbot 同款按钮） ========== */
.comment-image-viewer { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: transparent; z-index: 40000; justify-content: center; align-items: center; }
.comment-image-viewer-backdrop { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.94); z-index: 40001; }
.comment-image-viewer-img { position: absolute; z-index: 40002; background-color: transparent; }
.comment-image-viewer-error { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 40002; justify-content: center; align-items: center; }
.comment-image-viewer-error-txt { color: #ffffff; font-size: 15px; }
.iv-controls-left { position: absolute; top: 0; bottom: 0; left: 8px; width: 64px; z-index: 40003; flex-direction: column; align-items: center; justify-content: flex-start; padding-top: 14px; }
.iv-zoom-btn { width: 48px; height: 48px; border-radius: 12px; justify-content: center; align-items: center; margin-top: 8px; margin-bottom: 8px; background-color: #1a1b1f; }
.iv-btn-icon { width: 22px; height: 22px; }
.iv-save-btn { position: absolute; right: 40px; bottom: 40px; height: 32px; background-color: rgba(44,48,54,0.92); padding-left: 14px; padding-right: 14px; border-radius: 6px; justify-content: center; align-items: center; z-index: 40003; }
.iv-save-txt { color: #f3f4f6; font-size: 12px; }

/* ===== 分P列表 ===== */
.pages-list { padding-bottom: 6px; }
.pg-item { flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 8px; padding: 10px 12px; margin-bottom: 6px; }
.pg-idx { width: 48px; color: #FF6699; font-size: 13px; font-weight: 600; }
.pg-title { flex: 1; color: #ffffff; font-size: 13px; lines: 1; text-overflow: ellipsis; margin-right: 8px; }
.pg-dur { color: #636366; font-size: 11px; }

/* ===== 内嵌弹幕层（页面根层，zIndex 11500，单类选择器） ===== */
.bili-embed-danmaku { }
.bili-embed-danmaku-item { position: absolute; font-weight: bold; lines: 1; text-overflow: clip; }

/* ===== 内嵌播放器控制栏（页面根层，zIndex 12000，单类选择器） ===== */
.bili-embed-ctrl { }
.bili-ctrl-tap { position: absolute; top: 60px; bottom: 60px; left: 0; right: 0; }
.bili-ctrl-top { position: absolute; top: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to bottom, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; justify-content: space-between; padding-top: 5px; }
.bili-ctrl-title { flex: 1; color: #ffffff; font-size: 15px; font-weight: 600; margin-left: 12px; margin-right: 8px; lines: 1; text-overflow: ellipsis; }
.bili-ctrl-top-right { flex-direction: row; align-items: center; }
.bili-ctrl-jump-btns { flex-direction: row; align-items: center; height: 60px; margin-right: 6px; }
.bili-ctrl-jump-btn { height: 60px; justify-content: center; align-items: center; background-color: transparent; margin-left: 3px; padding-left: 8px; padding-right: 8px; }
.bili-ctrl-jump-text { color: #ffffff; font-size: 12px; }
.bili-ctrl-action { height: 60px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.bili-ctrl-action-text { font-size: 14px; }
.bili-ctrl-bottom { position: absolute; bottom: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; padding-bottom: 10px; padding-left: 14px; padding-right: 14px; }
.bili-ctrl-bottom-left { flex-direction: row; align-items: center; }
.bili-ctrl-play { width: 44px; height: 48px; flex-direction: row; justify-content: center; align-items: center; }
.bili-ctrl-play-img { width: 24px; height: 24px; }
.bili-ctrl-danmaku-btn { height: 56px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.bili-ctrl-danmaku-text { font-size: 14px; }
.bili-ctrl-time { width: 42px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 4px; margin-right: 6px; }
.bili-ctrl-seekbar { flex: 1; height: 40px; margin-left: 6px; margin-right: 6px; }
.bili-ctrl-bottom-right { flex-direction: row; align-items: center; }
.bili-ctrl-pagepicker { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.6); padding-left: 20px; padding-right: 20px; }
.bili-ctrl-pagepicker-box { width: 100%; max-height: 70%; background-color: rgba(0,0,0,0.95); border-radius: 12px; padding: 16px; }
.bili-ctrl-pagepicker-title { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 12px; text-align: center; }
.bili-ctrl-pagepicker-scroll { flex: 1; width: 100%; max-height: 400px; }
.bili-ctrl-pagepicker-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.1); border-radius: 8px; }
.bili-ctrl-pagepicker-item-active { background-color: rgba(255,102,153,0.3); }
.bili-ctrl-pagepicker-item-text { color: #ffffff; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.bili-ctrl-pagepicker-close { height: 40px; justify-content: center; align-items: center; margin-top: 8px; }
.bili-ctrl-pagepicker-close-text { color: #0a84ff; font-size: 14px; }

/* ★ 本地歌单：加入歌单按钮 */
.pl-add-btn { align-self: flex-start; background-color: #2c2c2e; padding: 4px 10px; border-radius: 5px; margin-top: 6px; }
.pl-add-btn-txt { color: #FF6699; font-size: 11px; font-weight: 600; }

/* ★ 本地歌单：歌单选择弹层 */
.pl-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; width: 100%; background-color: rgba(0, 0, 0, 0.7); z-index: 9999; justify-content: center; align-items: center; }
.pl-sheet { width: 420px; max-height: 70%; background-color: #1c1c1e; border-radius: 14px; padding: 16px; }
.pl-sheet-title { color: #ffffff; font-size: 16px; font-weight: 600; text-align: center; margin-bottom: 12px; }
.pl-sheet-scroll { flex: 1; width: 100%; max-height: 400px; }
.pl-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: rgba(255, 255, 255, 0.08); border-radius: 8px; flex-direction: row; justify-content: space-between; align-items: center; }
.pl-item-name { color: #ffffff; font-size: 14px; flex: 1; }
.pl-item-count { color: #8e8e93; font-size: 12px; margin-left: 10px; }
.pl-empty { padding: 24px 0; align-items: center; }
.pl-empty-txt { color: #8e8e93; font-size: 13px; }
.pl-new-btn { height: 40px; justify-content: center; align-items: center; margin-top: 8px; background-color: rgba(255, 102, 153, 0.18); border-radius: 8px; }
.pl-new-btn-txt { color: #FF6699; font-size: 14px; font-weight: 600; }
.pl-cancel-btn { height: 40px; justify-content: center; align-items: center; margin-top: 4px; }
.pl-cancel-btn-txt { color: #0a84ff; font-size: 14px; }
</style>
