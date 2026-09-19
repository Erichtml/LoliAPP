<template>
  <div class="app">
    <div class="side-rail">
      <div class="rail-btn" @click="goBack">
        <text class="rail-btn-txt">返回</text>
      </div>
      <div class="rail-btn rail-btn-mid" @click="goSearch">
        <text class="rail-btn-txt">搜</text>
      </div>
      <div class="rail-btn rail-btn-queue" @click="openQueueDrawer">
        <text class="rail-btn-txt">播</text>
      </div>
    </div>

    <div class="main-shell">
      <div class="top-bar">
        <scroller class="top-tabs" scroll-direction="horizontal" show-scrollbar="false">
          <div class="top-tabs-inner">
            <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'local' }" @click="goLocal">
              <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'local' }">本地</text>
            </div>
            <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'playlists' }" @click="goPlaylists">
              <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'playlists' }">歌单</text>
            </div>
            <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'mine' }" @click="isLoggedIn ? goFav() : onLoginBtnClick()">
              <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'mine' }">我的</text>
            </div>
            <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'daily' }" @click="goHot">
              <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'daily' }">每日推荐</text>
            </div>
            <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'rank' }" @click="goRank">
              <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'rank' }">热榜</text>
            </div>
          </div>
        </scroller>

        <div class="top-right" :class="{ 'top-right-grow': activeTopTab === 'rank' }">
          <div v-if="activeTopTab === 'rank'" class="rank-top">
            <scroller class="rank-strip" scroll-direction="horizontal" show-scrollbar="false">
              <div class="rank-strip-inner">
                <div
                  v-for="(rk, ri) in rankList"
                  :key="'rk-chip' + ri"
                  class="rank-chip"
                  :class="{ 'rank-chip-active': selectedRank === rk.id }"
                  @click="loadRank(rk.id, rk.name)"
                >
                  <text class="rank-chip-txt" :class="{ 'rank-chip-txt-active': selectedRank === rk.id }">{{ rk.name }}</text>
                </div>
              </div>
            </scroller>
            <div v-if="displaySongs.length > 0" class="head-action rank-playall" @click="playAllCurrentView">
              <text class="head-action-txt">全部播放</text>
            </div>
          </div>
          <div v-else class="top-title-area">
            <!-- 标题只在播放面板收起（主区够宽）时显示；面板展开时主区仅约 326 设计 px，
                 标题会把 tabs 挤到只剩两三个，故此时让位给 tabs 和右侧操作按钮。 -->
            <text v-if="panelCollapsed" class="content-title">{{ viewTitle }}</text>
            <div class="head-actions">
              <div v-if="activeTopTab !== 'mine' && activeTopTab !== 'local' && activeTopTab !== 'playlists' && tab !== 'history'" class="head-action head-action-muted" @click="goHistory">
                <text class="head-action-txt">历史</text>
              </div>
              <div v-if="activeTopTab !== 'mine' && activeTopTab !== 'local' && activeTopTab !== 'playlists' && isLoggedIn && tab !== 'fav' && tab !== 'playlist_detail'" class="head-action head-action-muted" @click="goFav">
                <text class="head-action-txt">收藏</text>
              </div>
              <div v-if="activeTopTab === 'local'" class="head-action head-action-muted" @click="plOpenScan">
                <text class="head-action-txt">扫描文件夹</text>
              </div>
              <div v-if="activeTopTab === 'playlists' && plViewMode === 'list'" class="head-action" @click="plOpenCreate">
                <text class="head-action-txt">新建歌单</text>
              </div>
              <div v-if="activeTopTab === 'playlists' && plViewMode === 'detail'" class="head-action head-action-muted" @click="plBackToList">
                <text class="head-action-txt">返回</text>
              </div>
              <div v-if="activeTopTab === 'playlists' && plViewMode === 'detail'" class="head-action head-action-muted" @click="plDeleteCurrent">
                <text class="head-action-txt">删除</text>
              </div>
              <div v-if="activeTopTab === 'playlists' && plViewMode === 'detail'" class="head-action" @click="plPlayCurrent">
                <text class="head-action-txt">整单播放</text>
              </div>
              <div v-if="displaySongs.length > 0 && activeTopTab !== 'playlists'" class="head-action" @click="playAllCurrentView">
                <text class="head-action-txt">全部播放</text>
              </div>
              <div v-if="tab === 'playlist_detail'" class="head-action head-action-muted" @click="closePlaylistDetail">
                <text class="head-action-txt">返回</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <scroller class="content-scroll">
        <div v-if="activeTopTab === 'playlists' && plViewMode === 'list'" class="pl-view">
          <div class="pl-create-row">
            <div class="pl-create-btn" @click="plOpenCreate">
              <text class="pl-create-txt">＋ 新建歌单</text>
            </div>
          </div>
          <div v-if="plPlaylists.length === 0" class="empty">
            <text class="empty-txt">还没有本地歌单</text>
            <text class="empty-sub">点击右上角「新建歌单」创建</text>
          </div>
          <div v-for="(pl, pi) in plPlaylists" :key="'lpl' + (pl.id || pi)" class="pl-item" @click="plOpenDetail(pl)">
            <image class="pl-item-cover" :src="pl.cover || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=150&auto=format&fit=crop'" mode="aspectFill"></image>
            <div class="pl-item-meta">
              <text class="pl-item-name">{{ pl.name }}</text>
              <text class="pl-item-sub">{{ pl.songs && pl.songs.length ? pl.songs.length + ' 首' : '空歌单' }}</text>
            </div>
            <div class="pl-item-play" @click.stop="plQuickPlay(pl.id)">
              <text class="pl-item-play-txt">播放</text>
            </div>
          </div>
        </div>

        <div v-else-if="activeTopTab === 'playlists' && plViewMode === 'detail'" class="pl-view pl-detail">
          <div v-if="!plCurrent || !plCurrent.songs || plCurrent.songs.length === 0" class="empty">
            <text class="empty-txt">歌单暂无歌曲</text>
            <text class="empty-sub">在歌曲行点「存歌单」添加</text>
          </div>
          <div v-for="(s, si) in (plCurrent ? plCurrent.songs : [])" :key="'pls' + si" class="pl-song-row" @click="plPlaySongAt(si)">
            <div class="pl-song-main">
              <text class="pl-song-title">{{ s.title || '未知歌曲' }}</text>
              <text class="pl-song-sub">{{ s.singer_text || '未知歌手' }}</text>
            </div>
            <text class="pl-song-dur">{{ formatMs(getSongDurationMs(s)) }}</text>
            <div class="pl-song-remove" @click.stop="plRemoveAt(si)">
              <text class="pl-song-remove-txt">移除</text>
            </div>
          </div>
        </div>

        <div v-if="activeTopTab === 'mine'" class="mine-hero">
          <div class="mine-hero-main">
            <div class="mine-avatar">
              <text class="mine-avatar-txt">{{ isLoggedIn ? ((userInfo.nick || 'Q').slice(0, 1)) : 'Q' }}</text>
            </div>
            <div class="mine-meta">
              <text class="mine-name">{{ isLoggedIn ? (userInfo.nick || 'QQ 音乐用户') : '未登录 QQ 音乐' }}</text>
              <text class="mine-sub">{{ isLoggedIn ? ('账号 ' + (credentials && credentials.qq_number ? credentials.qq_number : '已连接') + qqCredentialStatusText) : '登录后可同步收藏歌单' }}</text>
            </div>
            <div v-if="isLoggedIn" class="mine-login-btn" style="background-color: rgba(30,206,155,0.15);" @click="manualRefreshCookie">
              <text class="mine-login-btn-txt" style="color: #1ece9b;">刷新</text>
            </div>
            <div class="mine-login-btn" @click="onLoginBtnClick">
              <text class="mine-login-btn-txt">{{ isLoggedIn ? '退出' : '登录' }}</text>
            </div>
          </div>
          <div class="mine-shortcuts">
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'fav' }" @click="isLoggedIn ? goFav() : onLoginBtnClick()">
              <text class="mine-shortcut-title">收藏</text>
              <text class="mine-shortcut-sub">{{ isLoggedIn ? '查看我的歌单' : '登录后查看' }}</text>
            </div>
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'history' }" @click="goHistory">
              <text class="mine-shortcut-title">历史</text>
              <text class="mine-shortcut-sub">最近播放记录</text>
            </div>
          </div>
        </div>

        <div v-if="tab === 'fav' && !isLoggedIn" class="empty">
          <text class="empty-txt">请先登录 QQ 音乐</text>
          <text class="empty-sub">账号信息卡片可进行登录</text>
        </div>

        <div v-else-if="activeTopTab !== 'playlists' && tab !== 'playlist_detail' && playlists.length > 0">
          <div v-for="(row, ri) in playlistRows" :key="'pl' + ri" class="content-row">
            <div
              v-for="(pl, ci) in row"
              :key="'plc' + ci"
              class="content-cell"
            >
              <div class="playlist-card" @click="onPlaylistClick(pl)">
                <image class="playlist-cover" :src="pl.cover" mode="aspectFill"></image>
                <div class="playlist-meta">
                  <text class="playlist-title">{{ pl.title }}</text>
                  <text class="playlist-sub">{{ pl.song_cnt ? pl.song_cnt + '首歌曲' : 'QQ音乐' }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
        </div>

        <div v-else-if="activeTopTab !== 'playlists' && displaySongs.length > 0">
          <div v-if="totalSongPages > 1" class="pagination-wrap">
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage <= 1 }" @click="setSongPage(currentSongPage - 1)">
              <text class="page-btn-txt">上一页</text>
            </div>
            <div
              v-for="(item, pi) in songPageItems"
              :key="'song-page-top-' + pi"
              class="page-chip"
              :class="{ 'page-chip-active': item.type === 'page' && item.number === currentSongPage, 'page-chip-ellipsis': item.type !== 'page' }"
              @click="item.type === 'page' && setSongPage(item.number)"
            >
              <text class="page-chip-txt" :class="{ 'page-chip-txt-active': item.type === 'page' && item.number === currentSongPage }">{{ item.label }}</text>
            </div>
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage >= totalSongPages }" @click="setSongPage(currentSongPage + 1)">
              <text class="page-btn-txt">下一页</text>
            </div>
          </div>
          <div v-for="(row, ri) in songRows" :key="'sr' + ri" class="content-row">
            <div
              v-for="(s, ci) in row"
              :key="'sc' + ci"
              class="content-cell"
            >
              <div
                class="song-card"
                :class="{ 'song-card-v': !panelCollapsed }"
                @click="onSongClick(s)"
                @longpress="onSongLongPress(s)"
              >
                <image v-if="!panelCollapsed" class="song-cover-v" :src="s.cover" mode="aspectFill"></image>
                <text v-if="!panelCollapsed" class="song-name-v" :class="{ 'song-name-v-active': nowPlaying.song_mid === s.song_mid }">{{ s.title }}</text>
                <image v-if="panelCollapsed" class="song-cover" :src="s.cover" mode="aspectFill"></image>
                <div v-if="panelCollapsed" class="song-meta">
                  <text class="song-name" :class="{ 'song-name-active': nowPlaying.song_mid === s.song_mid }">{{ s.title }}</text>
                  <text class="song-sub">{{ s.singer_text || '未知歌手' }}</text>
                <div class="song-bottom-row">
                  <text class="song-sub song-album">{{ formatMs(getSongDurationMs(s)) }}</text>
                </div>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
          <div v-if="totalSongPages > 1" class="pagination-wrap pagination-wrap-bottom">
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage <= 1 }" @click="setSongPage(currentSongPage - 1)">
              <text class="page-btn-txt">上一页</text>
            </div>
            <div
              v-for="(item, pi) in songPageItems"
              :key="'song-page-bottom-' + pi"
              class="page-chip"
              :class="{ 'page-chip-active': item.type === 'page' && item.number === currentSongPage, 'page-chip-ellipsis': item.type !== 'page' }"
              @click="item.type === 'page' && setSongPage(item.number)"
            >
              <text class="page-chip-txt" :class="{ 'page-chip-txt-active': item.type === 'page' && item.number === currentSongPage }">{{ item.label }}</text>
            </div>
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage >= totalSongPages }" @click="setSongPage(currentSongPage + 1)">
              <text class="page-btn-txt">下一页</text>
            </div>
          </div>
        </div>

        <div v-else-if="activeTopTab !== 'playlists' && isLoading" class="empty">
          <text class="empty-txt">正在从QQ音乐加载...</text>
        </div>

        <div v-else-if="activeTopTab !== 'playlists'" class="empty">
          <text class="empty-txt">{{ tipText || '暂无数据' }}</text>
          <text v-if="tab === 'search'" class="empty-sub">使用左侧搜索按钮查找歌曲</text>
        </div>
      </scroller>

      <div class="status-dot-wrap">
        <div class="bottom-status-dot" :style="{ backgroundColor: statusColor }"></div>
      </div>
    </div>

    <div class="panel-toggle" @click="togglePanel">
      <text class="panel-toggle-txt">{{ panelCollapsed ? '◀' : '▶' }}</text>
    </div>

    <div v-if="!panelCollapsed" class="player-panel">
      <div class="now-playing-info">
        <image class="cover-art" :src="nowPlaying.cover || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=150&auto=format&fit=crop'" mode="aspectFill"></image>
        <div class="track-details">
          <text class="track-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
          <text class="track-artist">{{ nowPlaying.singer_text || 'QQ音乐' }}</text>
          <div class="tags">
            <text class="tag-txt" :style="nowPlaying.quality === 'loading' ? { color: '#ff9f0a', borderColor: '#ff9f0a' } : {}">{{ qualityLabel }}</text>
          </div>
        </div>
      </div>

      <div class="progress-row">
        <text class="time-txt">{{ formatMs(audioPosition) }}</text>
        <div class="progress-bar">
          <div class="progress-current" :style="{ width: progressPercent + '%' }"></div>
        </div>
        <text class="time-txt">{{ formatMs(audioDuration) }}</text>
      </div>

      <div class="controls-row">
        <div class="ctrl-btn" @click="playPrev">
          <image class="ctrl-icon-img" :src="require('./src/res/svg/front.png')" mode="aspectFit"></image>
        </div>
        <div class="play-pause-btn" @click="togglePlayPause">
          <image class="play-pause-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" mode="aspectFit"></image>
        </div>
        <div class="ctrl-btn" @click="playNext">
          <image class="ctrl-icon-img ctrl-icon-img-next" :src="require('./src/res/svg/front.png')" mode="aspectFit"></image>
        </div>
      </div>

      <div class="bottom-actions">
        <div class="action-item" @click="togglePlayMode">
          <text class="action-icon">{{ playModeText }}</text>
        </div>
        <div class="volume-ctrl">
          <div class="vol-btn" @click="volDown"><text class="vol-txt">-</text></div>
          <text class="vol-val">{{ Math.round(audioVolume * 100) }}%</text>
          <div class="vol-btn" @click="volUp"><text class="vol-txt">+</text></div>
        </div>
        <div class="action-item" @click="openQueueDrawer">
          <text class="action-icon">队列</text>
        </div>
      </div>
    </div>

    <!-- ================= 浮层组件 ================= -->

    <!-- 长按歌曲的底部操作卡：点击卡片外任意处关闭 -->
    <div v-if="actionSheetSong" class="sheet-overlay" @click="closeActionSheet">
      <div class="action-sheet" @click.stop="eatEvent">
        <text class="sheet-song-title">{{ actionSheetSong.title || '未知歌曲' }}</text>
        <text class="sheet-song-sub">{{ actionSheetSong.singer_text || '未知歌手' }}</text>
        <div class="sheet-actions-row">
          <div class="sheet-action" @click="sheetPlayNext">
            <text class="sheet-action-txt">下一首播放</text>
          </div>
          <div class="sheet-action" @click="sheetAddQueue">
            <text class="sheet-action-txt">添加到播放列表</text>
          </div>
          <div class="sheet-action" @click="sheetAddPlaylist">
            <text class="sheet-action-txt">添加到歌单</text>
          </div>
          <div class="sheet-action" @click="sheetDownload">
            <text class="sheet-action-txt">下载</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 排行榜选择弹窗 -->
    <div v-if="showRankModal" class="modal-overlay" @click="showRankModal = false">
      <div class="modal-content" @click.stop="eatEvent">
        <text class="modal-title">选择排行榜</text>
        <scroller class="modal-scroll">
          <div v-for="(rk, ri) in rankList" :key="'rk' + ri" class="modal-list-item" @click="loadRank(rk.id, rk.name)">
            <text class="modal-list-txt" :style="selectedRank === rk.id ? { color: '#1ece9b' } : {}">{{ rk.name }}</text>
          </div>
        </scroller>
        <div class="modal-close-btn" @click="showRankModal = false"><text class="btn-txt">关闭</text></div>
      </div>
    </div>

    <!-- 歌单选择器弹窗 -->
    <div v-if="plPickOpen" class="modal-overlay" @click="plPickClose">
      <div class="modal-content" @click.stop="eatEvent">
        <text class="modal-title">加入歌单（{{ plPickSongs.length }} 首）</text>
        <scroller class="modal-scroll pl-pick-scroll">
          <div v-if="plPlaylists.length === 0" class="pl-pick-empty">
            <text class="modal-list-txt">还没有歌单，先新建一个吧</text>
          </div>
          <div v-for="(pl, pi) in plPlaylists" :key="'pk' + (pl.id || pi)" class="modal-list-item" @click="plPickAdd(pl.id)">
            <text class="modal-list-txt">{{ pl.name }}（{{ pl.songs && pl.songs.length ? pl.songs.length : 0 }}首）</text>
          </div>
        </scroller>
        <div class="modal-close-btn" style="background-color: rgba(29,125,242,0.25);" @click="plPickCreate">
          <text class="btn-txt" style="color: #5ea6ff;">新建歌单并加入</text>
        </div>
        <div class="modal-close-btn" @click="plPickClose"><text class="btn-txt">取消</text></div>
      </div>
    </div>

    <!-- 文件夹扫描预览弹窗 -->
    <div v-if="plScanOpen" class="modal-overlay" @click="plScanClose">
      <div class="modal-content" @click.stop="eatEvent">
        <text class="modal-title">{{ playlistScanning ? '扫描中...' : ('扫描结果 ' + plScanResults.length + ' 首') }}</text>
        <scroller class="modal-scroll pl-scan-scroll">
          <div v-if="playlistScanning" class="pl-scan-loading">
            <text class="modal-list-txt">正在扫描文件夹，请稍候...</text>
          </div>
          <div v-else-if="plScanResults.length === 0" class="pl-scan-loading">
            <text class="modal-list-txt">未发现音频文件</text>
          </div>
          <div v-for="(s, si) in plScanResults" :key="'sc' + si" class="pl-scan-item">
            <text class="pl-scan-name">{{ s.title || '未知歌曲' }}</text>
            <text class="pl-scan-sub">{{ s.singer_text || '未知歌手' }} · {{ formatMs(getSongDurationMs(s)) }}</text>
          </div>
        </scroller>
        <div v-if="!playlistScanning && plScanResults.length > 0" class="pl-scan-actions">
          <div class="modal-close-btn" style="margin-top:0;" @click="plScanPlayAll">
            <text class="btn-txt">直接播放</text>
          </div>
          <div class="modal-close-btn" style="margin-top:0; background-color: rgba(29,125,242,0.25);" @click="plScanAddAll">
            <text class="btn-txt" style="color: #5ea6ff;">全部加入歌单</text>
          </div>
        </div>
        <div class="modal-close-btn" @click="plScanClose"><text class="btn-txt">关闭</text></div>
      </div>
    </div>

    <!-- 播放队列弹窗 -->
    <div v-if="showQueueModal" class="queue-modal-overlay" :class="{'queue-modal-overlay-show': drawerVisible}" @click="closeQueueDrawer">
      <div class="queue-drawer" :class="{'queue-drawer-show': drawerVisible}" @click.stop="">
        <div class="queue-header">
          <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
          <div class="queue-header-actions">
            <text class="queue-clear" @click="clearQueue">清空</text>
          </div>
        </div>
        <scroller ref="queueScroller" class="queue-scroll">
          <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空</text></div>
          <div
            v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
            :key="'q' + qi"
            :ref="queueItemRef(qi)"
            class="queue-item"
            :class="{ 'queue-item-active': qi === playQueueIdx }"
            @click="jumpToQueue(qi)"
          >
            <div class="queue-item-main">
              <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#1ece9b' } : {}">{{ qs.title || '未知歌曲' }}</text>
              <text class="queue-item-sub">{{ qs.singer_text || '未知歌手' }}</text>
            </div>
            <div class="queue-remove-btn" @click.stop="removeQueueSong(qi)">
              <text class="queue-remove-txt">移除</text>
            </div>
          </div>
        </scroller>
      </div>
    </div>

    <!-- 登录弹窗 -->
    <div v-if="showLoginModal" class="modal-overlay" @click="closeLoginModal">
      <div class="modal-content" @click.stop="eatEvent">
        <text class="modal-title">QQ 扫码登录</text>
        <div v-if="qrcodeBase64" class="qrcode-wrap">
          <image class="qrcode-img" :src="qrcodeBase64"></image>
        </div>
        <div v-else class="qrcode-wrap" style="justify-content:center; align-items:center;">
          <text class="login-tip">加载二维码中...</text>
        </div>
        <text class="login-tip">{{ loginStatusText }}</text>
        <div class="modal-close-btn" @click="closeLoginModal"><text class="btn-txt">取消</text></div>
      </div>
    </div>

    <!-- 退出登录确认弹窗 (修复此处) -->
    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false">
      <div class="modal-content" @click.stop="eatEvent">
        <text class="modal-title">退出登录</text>
        <text class="login-tip" style="margin-bottom: 24px;">确定要退出当前账号吗？</text>
        <div style="flex-direction: row; justify-content: space-around; width: 100%;">
          <div class="modal-close-btn" style="background-color: rgba(255,69,58,0.2); margin-top:0;" @click="logout">
            <text class="btn-txt" style="color: #ff453a;">确认退出</text>
          </div>
          <div class="modal-close-btn" style="margin-top:0;" @click="showLogoutModal = false">
            <text class="btn-txt">取消</text>
          </div>
        </div>
      </div>
    </div>

    <!-- Toast 提示 -->
    <div v-if="toastMsg" class="toast-wrap">
      <div class="toast-pill">
        <text class="toast-txt">{{ toastMsg }}</text>
      </div>
    </div>

  </div>
</template>

<script>
import { MUSIC_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';
import { playlistMixin } from '../../res/playlist.js';
import { readSystemVolume, writeSystemVolume } from '../../res/system-volume.js';
import { installAutoTest } from '../../res/autotest.js';

export default {
  mixins: [playlistMixin],
  onShow() {
    markDesktopActivity(this, 'apps_music');
    if (this.tab === 'local') this.loadLocalSongs();
    this.plLoadPlaylists();
  },
  onHide() {
    clearDesktopActivity(this, 'apps_music');
  },
  onUnload() {
    clearDesktopActivity(this, 'apps_music');
  },
  data() {
    return {
      bridge: null, Fetch: null, Dbase: null, Shell: null,
      baseUrl: MUSIC_API_URL,

      songs: [], playlists: [], playlistSongs: [], playlistDetail: {},
      localSongs: [],
      isLoading: false, tipText: '...',
      tab: 'hot', prevTab: 'hot', viewTitle: '热门推荐', keyword: '',

      // 遥控器UI状态
      nowPlaying: { song_mid: '', title: '听你想听的音乐', singer_text: 'QQ音乐', quality: '' },
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioVolume: 1.0,
      playQueue: [], playQueueIdx: -1, playMode: 0,
      syncTimer: null,
      displayQueueLimit: 20, drawerVisible: false,

      showRankModal: false, showQueueModal: false, showLoginModal: false, showLogoutModal: false,
      selectedRank: 26,
      rankList: [ { id: 26, name: '热歌榜' }, { id: 27, name: '新歌榜' }, { id: 4, name: '流行指数' }, { id: 62, name: '飙升榜' }, { id: 57, name: '电音榜' }, { id: 28, name: '网络歌曲' } ],

      isLoggedIn: false, credentials: null, userInfo: {},
      credentialStatus: 'none', cookieRefreshPromise: null,
      qrcodeBase64: '', loginStatusText: '请使用手机 QQ 扫码', qrsig: '', ptqrtoken: '', pollTimer: null,
      toastMsg: '', toastTimer: null,
      downloadingMap: {},
      localDurationRepairing: false,
      currentSongPage: 1,
      songRowsPerPage: 10,
      songColumnsPerRow: 3,
      panelCollapsed: false,
      actionSheetSong: null,
      // 本地歌单（与远程歌单 this.playlists 隔离，避免覆盖）
      plPlaylists: [], plViewMode: 'list', plCurrentId: '',
      plPickOpen: false, plPickSongs: [],
      plScanOpen: false, plScanResults: [], plScanPath: ''
    };
  },

  watch: {
    songs() {
      this.resetSongPagination();
    },
    playlistSongs() {
      this.resetSongPagination();
    },
    tab() {
      this.resetSongPagination();
    }
  },

  computed: {
    statusColor() {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#1ece9b';
    },
    qqCredentialStatusText() {
      if (this.credentialStatus === 'refreshing') return ' · 验证中';
      if (this.credentialStatus === 'network_error') return ' · 暂未验证';
      if (this.credentialStatus === 'valid') return ' · 已验证';
      if (this.credentialStatus === 'invalid') return ' · 已失效';
      return '';
    },
    displaySongs() {
      return this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
    },
    paginatedSongs() {
      let start = (this.currentSongPage - 1) * this.songPageSize;
      return this.displaySongs.slice(start, start + this.songPageSize);
    },
    totalSongPages() {
      return this.displaySongs.length ? Math.ceil(this.displaySongs.length / this.songPageSize) : 0;
    },
    songPageSize() {
      return this.songRowsPerPage * this.songColumnsPerRow;
    },
    songPageItems() {
      let total = this.totalSongPages;
      let current = this.currentSongPage;
      let items = [];
      if (!total) return items;
      if (total <= 7) {
        for (let i = 1; i <= total; i++) items.push({ type: 'page', number: i, label: String(i) });
        return items;
      }
      items.push({ type: 'page', number: 1, label: '1' });
      let start = Math.max(2, current - 1);
      let end = Math.min(total - 1, current + 1);
      if (current <= 3) {
        start = 2;
        end = 4;
      } else if (current >= total - 2) {
        start = total - 3;
        end = total - 1;
      }
      if (start > 2) items.push({ type: 'ellipsis', label: '...' });
      for (let i = start; i <= end; i++) items.push({ type: 'page', number: i, label: String(i) });
      if (end < total - 1) items.push({ type: 'ellipsis', label: '...' });
      items.push({ type: 'page', number: total, label: String(total) });
      return items;
    },
    playlistRows() {
      let rows = [];
      for (let i = 0; i < this.playlists.length; i += 3) {
        let row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    songRows() {
      let rows = [];
      for (let i = 0; i < this.paginatedSongs.length; i += 3) {
        let row = [this.paginatedSongs[i]];
        if (i + 1 < this.paginatedSongs.length) row.push(this.paginatedSongs[i + 1]);
        if (i + 2 < this.paginatedSongs.length) row.push(this.paginatedSongs[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    activeTopTab() {
      if (this.tab === 'playlists') return 'playlists';
      if (this.tab === 'local') return 'local';
      if (this.showRankModal || this.tab === 'rank') return 'rank';
      if (this.tab === 'fav' || this.tab === 'history' || (this.tab === 'playlist_detail' && this.prevTab === 'fav')) return 'mine';
      return 'daily';
    },
    plCurrent() {
      if (!this.plCurrentId) return null;
      for (let i = 0; i < this.plPlaylists.length; i++) {
        if (this.plPlaylists[i] && this.plPlaylists[i].id === this.plCurrentId) return this.plPlaylists[i];
      }
      return null;
    },
    progressPercent() {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    playModeText() {
      if (this.playMode === 0) return '[列表]';
      if (this.playMode === 1) return '[单曲]';
      return '[随机]';
    },
    qualityLabel() {
      let q = this.nowPlaying.quality || '';
      if (q === 'loading') return '获取解析中...';
      if (q === 'error') return '解析失败';
      let m = { 'flac': 'FLAC 无损', '320': '320K', '128': '128K', 'm4a': 'M4A' };
      return (m[q] || 'HQ') + ' 音质';
    }
  },

  mounted() {
    this._pageAlive = true;
    this._activeDownloadTasks = [];
    // 自检驱动（默认关闭；bridge 必须从页面作用域传入，import 的模块里没有 require）
    try {
      var atBridge = null;
      try { atBridge = require('bridge'); } catch (e) {}
      if (!atBridge && typeof bridge !== 'undefined') atBridge = bridge;
      installAutoTest(this, 'music', atBridge);
    } catch (e) {}
    this._bridgeInitTimer = setTimeout(() => {
      this._bridgeInitTimer = null;
      if (!this._pageAlive) return;
      this.initBridge();
      if (typeof this.refreshSystemVolume === 'function') this.refreshSystemVolume();
      this._initialLoadTimer = setTimeout(() => {
        this._initialLoadTimer = null;
        if (!this._pageAlive) return;
        this.loadCredentials();
        this.goHot();
        // 核心：启动高频读取桌面状态
        this.startSyncDesktopState();
      }, 300);
    }, 600);
  },

  methods: {
    tbs(t) { let a = (this.tab === 'playlist_detail' || this.tab === 'search') ? this.prevTab : this.tab; return { backgroundColor: a === t ? 'rgba(255,255,255,0.1)' : 'transparent' }; },
    tfs(t) { let a = (this.tab === 'playlist_detail' || this.tab === 'search') ? this.prevTab : this.tab; return { color: a === t ? '#1ece9b' : '#a0a0a0', fontWeight: a === t ? 'bold' : 'normal' }; },
    eatEvent() {},
    showToast(msg, duration) { this.toastMsg = msg; if (this.toastTimer) clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { this.toastMsg = ''; }, duration || 2500); },
    resetSongPagination() { this.currentSongPage = 1; },
    setSongPage(page) {
      if (page < 1 || page > this.totalSongPages || page === this.currentSongPage) return;
      this.currentSongPage = page;
    },
    formatNum(n) { if (!n) return '0'; if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'; if (n >= 10000) return (n / 10000).toFixed(1) + '万'; return n.toString(); },
    formatDur(sec) { if (!sec) return '00:00'; return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0'); },
    formatMs(ms) { if (!ms || ms <= 0) return '00:00'; return this.formatDur(Math.floor(ms / 1000)); },
    normalizeDurationToMs(duration) {
      let value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    getSongDurationMs(song) {
      if (!song) return 0;
      if (song.is_local || song.local_path || song.localPath) {
        return Math.max(Number(song.duration_ms || song.duration || 0), 0);
      }
      return this.normalizeDurationToMs(song.duration);
    },
    normalizeKbData(d) { if (typeof d === 'string') return d; if (d && typeof d === 'object') { if (typeof d.data === 'string') return d.data; if (typeof d.value === 'string') return d.value; if (typeof d.text === 'string') return d.text; } return ''; },
    resText(r) { return r.text ? r.text() : (r.body || r._body || ''); },

    // ================= 导航 =================
    // 左上角「返回」：优先结束本页回到上一页（桌面），失败再显式跳桌面。
    // 与 tools/shell.vue 的 goBack 保持同一约定。
    goBack() {
      try {
        if (this.$page && typeof this.$page.finish === 'function') { this.$page.finish(); return; }
      } catch (e) {}
      try { $falcon.navTo('desktop', {}); } catch (e) {}
    },
    goHot() { this.tab = 'hot'; this.prevTab = 'hot'; this.viewTitle = '热门推荐'; this.playlists = []; this.getHot(); },
    async goSearch() {
      this.prevTab = this.tab;
      this.tab = 'search';
      let kw = await openKeyboard(this.keyword);
      if (kw === null) {
        this.tab = this.prevTab;
        return;
      }
      this.keyword = kw;
      if (kw && kw.trim()) {
        this.viewTitle = '搜索: ' + kw;
        this.doSearch();
      } else {
        this.tab = this.prevTab;
      }
    },
    goRank() { this.showRankModal = true; },
    goHistory() { this.tab = 'history'; this.prevTab = 'history'; this.viewTitle = '播放历史'; this.playlists = []; this.loadHistory(); },
    goFav() { this.tab = 'fav'; this.prevTab = 'fav'; this.viewTitle = '我的收藏歌单'; this.songs = []; this.getUserPlaylists(); },
    goLocal() { this.tab = 'local'; this.prevTab = 'local'; this.viewTitle = '本地音乐'; this.playlists = []; this.loadLocalSongs(); },
    goPlaylists() { this.tab = 'playlists'; this.prevTab = 'playlists'; this.viewTitle = '本地歌单'; this.songs = []; this.playlists = []; this.plViewMode = 'list'; this.plCurrentId = ''; this.plLoadPlaylists(); },

    // ================= 初始化 =================
    initBridge() {
      try {
        let M = null; try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          let actualM = M.default ? M.default : M;
          this.bridge = actualM;
          if (actualM.Fetch || M.Fetch) this.Fetch = actualM.Fetch || M.Fetch;
          this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null;
          this.Shell = actualM.Shell || M.Shell || null;
        }
      } catch (e) {}
      this.loadPanelCollapsed();
    },
    togglePanel() {
      this.panelCollapsed = !this.panelCollapsed;
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('music_panel_state', { collapsed: this.panelCollapsed ? 1 : 0 });
        }
      } catch (e) {}
    },
    loadPanelCollapsed() {
      try {
        if (!this.Dbase || typeof this.Dbase.read !== 'function') return;
        const st = this.Dbase.read('music_panel_state');
        if (st && typeof st === 'object') this.panelCollapsed = st.collapsed === 1;
      } catch (e) {}
    },
    onSongLongPress(s) {
      if (!s) return;
      this.actionSheetSong = s;
    },
    closeActionSheet() {
      this.actionSheetSong = null;
    },
    sheetPlayNext() {
      const s = this.actionSheetSong;
      this.closeActionSheet();
      if (!s) return;
      const cur = this.playQueue[this.playQueueIdx];
      if (cur && cur.song_mid === s.song_mid) { this.showToast('这首歌正在播放'); return; }
      this.sendMusicCommand({ action: 'play_next', song: s });
      this.showToast('已插入下一首播放');
    },
    sheetAddQueue() {
      const s = this.actionSheetSong;
      this.closeActionSheet();
      if (!s) return;
      const exists = (this.playQueue || []).some(q => q.song_mid === s.song_mid);
      this.sendMusicCommand({ action: 'add_queue', song: s });
      this.showToast(exists ? '已在播放列表中' : '已加入播放列表');
    },
    sheetAddPlaylist() {
      const s = this.actionSheetSong;
      this.closeActionSheet();
      if (!s) return;
      this.plOpenPickSong(s);
    },
    sheetDownload() {
      const s = this.actionSheetSong;
      this.closeActionSheet();
      if (!s) return;
      this.downloadSong(s);
    },
    getLocalMusicKey() {
      return 'qqmusic_local_songs';
    },
    getLocalMusicDir() {
      return '/userdisk/loli/music/qqmusic';
    },
    getShellOutput(result) {
      if (result === null || result === undefined) return '';
      if (typeof result === 'string') return result;
      if (result && typeof result.output === 'string') return result.output;
      if (result && typeof result.text === 'string') return result.text;
      return String(result || '');
    },
    async execShellText(cmd) {
      if (!this.Shell) return '';
      let result = '';
      if (typeof this.Shell.execAsync === 'function') result = await this.Shell.execAsync(cmd);
      else if (typeof this.Shell.exec === 'function') result = this.Shell.exec(cmd);
      return this.getShellOutput(result).trim();
    },
    escapeShellDoubleQuoted(text) {
      return String(text === null || text === undefined ? '' : text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },
    parseDurationOutput(raw) {
      const text = String(raw || '').trim();
      if (!text) return 0;
      if (/^\d+(\.\d+)?$/.test(text)) {
        return Math.max(Math.round(parseFloat(text) * 1000), 0);
      }
      const match = text.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
      if (!match) return 0;
      const h = parseInt(match[1], 10) || 0;
      const m = parseInt(match[2], 10) || 0;
      const s = parseInt(match[3], 10) || 0;
      const ms = match[4] ? Math.round(parseFloat('0.' + match[4]) * 1000) : 0;
      return (((h * 60) + m) * 60 + s) * 1000 + ms;
    },
    async probeLocalDurationMs(path) {
      if (!path || !this.Shell) return 0;
      try {
        const escapedPath = this.escapeShellDoubleQuoted(path);
        const raw = await this.execShellText(
          'sh -c \'if [ ! -s "' + escapedPath + '" ]; then exit 0; fi; ' +
          'if command -v ffprobe >/dev/null 2>&1; then ' +
          'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "' + escapedPath + '" 2>/dev/null; ' +
          'else ffmpeg -i "' + escapedPath + '" 2>&1 | sed -n "s/.*Duration: \\([0-9:.]*\\).*/\\1/p" | head -n 1; fi\''
        );
        return this.parseDurationOutput(raw);
      } catch (e) {
        return 0;
      }
    },
    buildLocalSongRecord(entry) {
      const durationMs = Math.max(Number(entry && entry.duration_ms || 0), 0);
      return {
        ...(entry || {}),
        is_local: true,
        duration_ms: durationMs,
        duration: durationMs > 0 ? durationMs : 0
      };
    },
    sanitizeFileName(name) {
      return String(name || '未知歌曲')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    },
    setSongDownloading(songMid, loading) {
      const next = { ...this.downloadingMap };
      if (loading) next[songMid] = true;
      else delete next[songMid];
      this.downloadingMap = next;
    },
    isSongDownloading(song) {
      return !!(song && song.song_mid && this.downloadingMap[song.song_mid]);
    },
    getCurrentDownloadSong() {
      if (!this.nowPlaying || !this.nowPlaying.song_mid) return null;
      let songMid = this.nowPlaying.song_mid;
      let sources = []
        .concat(Array.isArray(this.playQueue) ? this.playQueue : [])
        .concat(Array.isArray(this.playlistSongs) ? this.playlistSongs : [])
        .concat(Array.isArray(this.songs) ? this.songs : [])
        .concat(Array.isArray(this.localSongs) ? this.localSongs : []);
      let matched = sources.find(item => item && item.song_mid === songMid);
      return Object.assign({}, matched || {}, this.nowPlaying);
    },
    async downloadCurrentSong() {
      let song = this.getCurrentDownloadSong();
      if (!song || !song.song_mid) {
        this.showToast('当前没有可下载的歌曲');
        return;
      }
      if (this.isSongDownloading(song)) {
        this.showToast('当前歌曲正在下载');
        return;
      }
      await this.downloadSong(song);
    },
    async repairLocalSongDurations(list) {
      if (!this.Dbase || !Array.isArray(list) || !list.length || this.localDurationRepairing) return;
      this.localDurationRepairing = true;
      try {
        const next = list.slice();
        let changed = false;
        for (let i = 0; i < next.length; i++) {
          const entry = next[i];
          if (!entry) continue;
          const localPath = entry.local_path || entry.localPath || '';
          if (!localPath) continue;
          const durationMs = Math.max(Number(entry.duration_ms || 0), 0);
          if (durationMs > 0) {
            if (Number(entry.duration || 0) !== durationMs || !entry.is_local) {
              next[i] = { ...entry, is_local: true, duration_ms: durationMs, duration: durationMs };
              changed = true;
            }
            continue;
          }
          const probedDurationMs = await this.probeLocalDurationMs(localPath);
          if (probedDurationMs > 0) {
            next[i] = { ...entry, is_local: true, duration_ms: probedDurationMs, duration: probedDurationMs };
            changed = true;
          }
        }
        if (!changed) return;
        this.Dbase.write(this.getLocalMusicKey(), next);
        if (this.tab === 'local') {
          this.localSongs = next.map(item => this.buildLocalSongRecord(item));
          this.songs = this.localSongs.slice();
          this.tipText = this.songs.length ? '' : '暂无本地音乐';
        }
      } catch (e) {
      } finally {
        this.localDurationRepairing = false;
      }
    },
    loadLocalSongs() {
      if (!this.Dbase) {
        this.songs = [];
        this.tipText = '本地数据库不可用';
        return;
      }
      try {
        let list = this.Dbase.read(this.getLocalMusicKey());
        if (!Array.isArray(list)) list = [];
        this.localSongs = list.map(item => this.buildLocalSongRecord(item));
        this.songs = this.localSongs.slice();
        this.tipText = this.songs.length ? '' : '暂无本地音乐';
        this.repairLocalSongDurations(list);
      } catch (e) {
        this.localSongs = [];
        this.songs = [];
        this.tipText = '本地音乐读取失败';
      }
    },
    async saveLocalSongMeta(song, savedPath, ext) {
      if (!this.Dbase || !song || !savedPath) return;
      let key = this.getLocalMusicKey();
      let list = this.Dbase.read(key);
      if (!Array.isArray(list)) list = [];
      const durationMs = await this.probeLocalDurationMs(savedPath);
      let item = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '未知歌曲',
        singer_text: song.singer_text || '未知歌手',
        cover: song.cover || '',
        duration: durationMs > 0 ? durationMs : 0,
        duration_ms: durationMs > 0 ? durationMs : 0,
        local_path: savedPath,
        file_ext: ext || 'mp3',
        sourceType: 'qqmusic',
        platform: 'qqmusic',
        is_local: true,
        downloaded_at: Date.now()
      };
      let idx = list.findIndex(entry => entry && (entry.local_path === savedPath || (entry.song_mid && entry.song_mid === item.song_mid)));
      if (idx >= 0) list.splice(idx, 1);
      list.unshift(item);
      this.Dbase.write(key, list);
      if (this.tab === 'local') this.loadLocalSongs();
    },
    waitForDownload(handle, song, savedPath, ext) {
      return new Promise((resolve, reject) => {
        const task = { timer: null, handle: handle, reject: reject, settled: false };
        if (!Array.isArray(this._activeDownloadTasks)) this._activeDownloadTasks = [];
        this._activeDownloadTasks.push(task);
        const finishTask = (error) => {
          if (task.settled) return;
          task.settled = true;
          if (task.timer) clearInterval(task.timer);
          this._activeDownloadTasks = (this._activeDownloadTasks || []).filter(item => item !== task);
          if (handle && typeof handle.destroy === 'function') {
            try { handle.destroy(); } catch (e) {}
          }
          if (error) reject(error);
          else Promise.resolve(this.saveLocalSongMeta(song, savedPath, ext)).then(resolve).catch(reject);
        };
        task.timer = setInterval(() => {
          try {
            let events = handle && typeof handle.poll === 'function' ? handle.poll() : [];
            let done = false;
            let errorMsg = '';
            for (let i = 0; i < events.length; i++) {
              let evt = events[i];
              if (!evt) continue;
              if (evt.type === 'done') done = true;
              else if (evt.type === 'error') {
                done = true;
                errorMsg = String(evt.data || evt.message || 'download error');
              }
            }
            if (!done && handle && typeof handle.isFinished === 'function' && handle.isFinished()) done = true;
            if (!done) return;
            if (errorMsg) {
              finishTask(new Error(errorMsg));
              return;
            }
            finishTask(null);
          } catch (e) {
            finishTask(e);
          }
        }, 400);
      });
    },
    cancelActiveDownloads() {
      const tasks = Array.isArray(this._activeDownloadTasks) ? this._activeDownloadTasks.slice() : [];
      this._activeDownloadTasks = [];
      tasks.forEach(task => {
        if (!task || task.settled) return;
        task.settled = true;
        if (task.timer) clearInterval(task.timer);
        if (task.handle && typeof task.handle.abort === 'function') {
          try { task.handle.abort(); } catch (e) {}
        }
        if (task.handle && typeof task.handle.destroy === 'function') {
          try { task.handle.destroy(); } catch (e) {}
        }
        if (typeof task.reject === 'function') task.reject(new Error('page closed'));
      });
    },
    async resolveDownloadUrl(song) {
      if (!this.Fetch || !song || !song.song_mid) return null;
      const creds = this.credentials || null;
      const qualities = creds ? ['F000|flac', 'M800|mp3', 'M500|mp3', 'C400|m4a'] : ['M800|mp3', 'M500|mp3', 'C400|m4a'];
      // 服务端会把 /cache/music 直链写成 api.loliyc.com 等其它节点，本机固定走
      // 当前 MUSIC_API_URL；那些节点在设备上 DNS/证书不稳且缓存常 404，统一改写主机。
      const rewriteHost = (u) => {
        const base = String(this.baseUrl || '').replace(/\/+$/, '');
        if (!base || !u) return u;
        const m = String(u).match(/^https?:\/\/[^\/]+(\/.*)$/);
        if (!m || m[1].indexOf('/cache/music/') !== 0) return u;
        return base + m[1];
      };
      try {
        const res = await this.Fetch.fetch(this.baseUrl + '/music/song/url/multi', {
          method: 'POST',
          timeout: 15,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            song_mid: song.song_mid,
            media_mid: song.media_mid || '',
            qualities: qualities
          }, creds || {}))
        });
        if (res && res.ok) {
          const data = JSON.parse(this.resText(res));
          const urls = data && data.data && Array.isArray(data.data.urls) ? data.data.urls : [];
          const found = urls.find(item => item && item.has_url && item.play_url);
          if (found) {
            return {
              url: rewriteHost(found.play_url),
              ext: found.quality === 'F000|flac' ? 'flac' : (found.quality === 'C400|m4a' ? 'm4a' : 'mp3')
            };
          }
        }
      } catch (e) {}

      const fallbackQualities = creds ? ['flac', '320', '128', 'm4a'] : ['320', '128', 'm4a'];
      for (let i = 0; i < fallbackQualities.length; i++) {
        const quality = fallbackQualities[i];
        try {
          const res = await this.Fetch.fetch(this.baseUrl + '/music/song/url', {
            method: 'POST',
            timeout: 12,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({
              song_mid: song.song_mid,
              media_mid: song.media_mid || '',
              quality: quality
            }, creds || {}))
          });
          if (!res || !res.ok) continue;
          const data = JSON.parse(this.resText(res));
          if (data && data.code === 1 && data.data && data.data.has_url && data.data.play_url) {
            return {
              url: rewriteHost(data.data.play_url),
              ext: quality === 'flac' ? 'flac' : (quality === 'm4a' ? 'm4a' : 'mp3')
            };
          }
        } catch (e) {}
      }
      return null;
    },
    async downloadSong(song) {
      if (!song || !song.song_mid) return;
      if (this.isSongDownloading(song)) {
        this.showToast('当前歌曲正在下载');
        return;
      }
      if (!this.Fetch && !this.Shell) {
        this.showToast('下载环境不可用');
        return;
      }
      this.setSongDownloading(song.song_mid, true);
      try {
        this.showToast('开始下载: ' + (song.title || '当前歌曲'));
        const resolved = await this.resolveDownloadUrl(song);
        if (!resolved || !resolved.url) {
          this.showToast('无法获取下载地址');
          return;
        }
        const dir = this.getLocalMusicDir();
        const fileName = this.sanitizeFileName((song.title || '未知歌曲') + ' - ' + (song.singer_text || '未知歌手')) + '.' + (resolved.ext || 'mp3');
        const savedPath = dir + '/' + fileName;
        if (this.Fetch && typeof this.Fetch.downloadFile === 'function') {
          let handle = this.Fetch.downloadFile(resolved.url, savedPath, { timeout: 1800 });
          await this.waitForDownload(handle, song, savedPath, resolved.ext || 'mp3');
        } else if (this.Shell && typeof this.Shell.execAsync === 'function') {
          await this.Shell.execAsync('sh -c \'mkdir -p "' + this.escapeShellDoubleQuoted(dir) + '" && rm -f "' + this.escapeShellDoubleQuoted(savedPath) + '" && curl -k -L --connect-timeout 30 --max-time 1800 "' + this.escapeShellDoubleQuoted(resolved.url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '"\'');
          await this.saveLocalSongMeta(song, savedPath, resolved.ext || 'mp3');
        } else if (this.Shell && typeof this.Shell.exec === 'function') {
          this.Shell.exec('sh -c \'mkdir -p "' + this.escapeShellDoubleQuoted(dir) + '" && rm -f "' + this.escapeShellDoubleQuoted(savedPath) + '" && curl -k -L --connect-timeout 30 --max-time 1800 "' + this.escapeShellDoubleQuoted(resolved.url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '"\'');
          await this.saveLocalSongMeta(song, savedPath, resolved.ext || 'mp3');
        } else {
          throw new Error('download unavailable');
        }
        if (this._pageAlive) this.showToast('下载完成');
      } catch (e) {
        if (this._pageAlive) this.showToast('下载失败');
      } finally {
        if (this._pageAlive) this.setSongDownloading(song.song_mid, false);
      }
    },
    normalizeQqMusicCredentials(raw) {
      if (!raw || typeof raw !== 'object') return null;
      let musicKey = String(raw.music_key || raw.musickey || '').trim();
      let refreshKey = String(raw.refresh_key || '').trim();
      let refreshToken = String(raw.refresh_token || '').trim();
      let uin = String(raw.qq_number || raw.uin || '').trim();
      let nickname = String(raw.nickname || raw.nick || '').trim();
      if (!musicKey) return null;
      return Object.assign({}, raw, {
        music_key: musicKey,
        musickey: musicKey,
        qq_number: uin || String(raw.qq_number || '').trim(),
        uin: uin || String(raw.uin || '').trim(),
        refresh_key: refreshKey,
        refresh_token: refreshToken,
        nickname: nickname || String(raw.nickname || '').trim()
      });
    },
    extractRefreshCredentials(payload) {
      if (!payload || typeof payload !== 'object') return null;
      let data = payload.data && typeof payload.data === 'object' ? payload.data : null;
      let candidates = [];
      if (data) {
        if (data.credentials && typeof data.credentials === 'object') candidates.push(data.credentials);
        if (data.cookie && typeof data.cookie === 'object') candidates.push(data.cookie);
        candidates.push(data);
      }
      candidates.push(payload);
      for (let i = 0; i < candidates.length; i++) {
        let normalized = this.normalizeQqMusicCredentials(candidates[i]);
        if (normalized) return normalized;
      }
      return null;
    },
    getRefreshErrorMessage(payload) {
      if (!payload || typeof payload !== 'object') return '未知错误';
      return payload.error || payload.message || payload.msg || '未知错误';
    },
    describeQqRefreshPayload(payload) {
      let fields = [];
      const safeName = (name) => {
        let text = String(name || '').replace(/[^a-zA-Z0-9_.\[\]-]/g, '_');
        return text.slice(0, 48) || 'field';
      };
      const walk = (value, path, depth) => {
        if (fields.length >= 48 || depth > 5) return;
        if (Array.isArray(value)) {
          fields.push({ path: path || '$', type: 'array', length: value.length });
          for (let i = 0; i < value.length && i < 8; i++) walk(value[i], (path || '$') + '[' + i + ']', depth + 1);
          return;
        }
        if (value && typeof value === 'object') {
          fields.push({ path: path || '$', type: 'object', length: Object.keys(value).length });
          Object.keys(value).slice(0, 24).forEach((key) => {
            walk(value[key], (path ? path + '.' : '') + safeName(key), depth + 1);
          });
          return;
        }
        fields.push({
          path: path || '$',
          type: value === null ? 'null' : typeof value,
          length: typeof value === 'string' ? value.length : 0
        });
      };
      walk(payload, '', 0);
      return fields;
    },
    appendQqRefreshLog(stage, res, payload, result) {
      if (!this.Dbase || typeof this.Dbase.appendLog !== 'function') return;
      try {
        let rawCode = payload && typeof payload === 'object' ? payload.code : null;
        let numericCode = rawCode === null || rawCode === undefined || rawCode === '' ? null : Number(rawCode);
        this.Dbase.appendLog('qqmusic_refresh', JSON.stringify({
          time: new Date().toISOString(),
          stage: String(stage || 'unknown').slice(0, 32),
          http: res && Number.isFinite(Number(res.status)) ? Number(res.status) : 0,
          code: Number.isFinite(numericCode) ? numericCode : null,
          result: String(result || '').slice(0, 32),
          fields: this.describeQqRefreshPayload(payload)
        }));
      } catch (e) {}
    },
    isQqInPlaceRefreshSuccess(payload) {
      if (!payload || typeof payload !== 'object' || Number(payload.code) !== 0) return false;
      return String(payload.error || payload.message || payload.msg || '').trim() === '访问成功';
    },
    getQqRefreshState(uin) {
      if (!this.Dbase || !uin) return null;
      try {
        let state = this.Dbase.read('qqmusic_last_refresh_v2');
        if (!state || typeof state !== 'object') return null;
        if (String(state.uin || '') !== String(uin)) return null;
        let refreshedAt = Number(state.refreshed_at || 0);
        return refreshedAt > 0 ? { uin: String(uin), refreshed_at: refreshedAt } : null;
      } catch (e) { return null; }
    },
    saveQqRefreshState(uin, refreshedAt) {
      if (!this.Dbase || !uin) return;
      try {
        this.Dbase.write('qqmusic_last_refresh_v2', {
          uin: String(uin),
          refreshed_at: Number(refreshedAt || Date.now())
        });
      } catch (e) {}
    },
    clearQqRefreshState() {
      if (!this.Dbase) return;
      try { this.Dbase.delete('qqmusic_last_refresh'); } catch (e) {}
      try { this.Dbase.delete('qqmusic_last_refresh_v2'); } catch (e) {}
    },
    isConfirmedQqCredentialError(payload) {
      let message = this.getRefreshErrorMessage(payload).toLowerCase();
      return /cookie|music.?key|credential|token|登录|失效|过期|无效|凭证/.test(message);
    },
    loadCredentials() {
      if (!this.Dbase) return;
      try {
        let c = this.normalizeQqMusicCredentials(this.Dbase.read('qqmusic_credentials'));
        if (c && c.music_key) {
          this.credentials = c;
          this.isLoggedIn = true;
          this.credentialStatus = 'refreshing';
          this.userInfo = { nick: c.nickname || c.qq_number || '' };
          this.Dbase.write('qqmusic_credentials', c);
          this.refreshCookie();
        }
      } catch (e) {}
    },
    manualRefreshCookie() {
      if (this.cookieRefreshPromise) {
        this.showToast('Cookie 正在刷新，请稍候');
        return this.cookieRefreshPromise;
      }
      this.showToast('正在刷新 Cookie...');
      return this.refreshCookie(true);
    },
    refreshCookie(manual = false) {
      if (!this.Fetch || !this.credentials) return Promise.resolve(false);
      if (this.cookieRefreshPromise) return this.cookieRefreshPromise;
      let currentCreds = this.normalizeQqMusicCredentials(this.credentials);
      let uin = String((currentCreds && (currentCreds.qq_number || currentCreds.uin)) || '').trim();
      let musicKey = String((currentCreds && currentCreds.music_key) || '').trim();
      if (!uin || !musicKey) {
        this.credentialStatus = 'invalid';
        this.isLoggedIn = false;
        if (manual) this.showToast('刷新失败: 缺少账号或 music_key');
        return Promise.resolve(false);
      }
      if (!manual) {
        let refreshState = this.getQqRefreshState(uin);
        if (refreshState && Date.now() - refreshState.refreshed_at < 12 * 3600 * 1000) {
          this.credentialStatus = 'valid';
          return Promise.resolve(true);
        }
      }

      let requestBody = {
        uin: uin,
        musickey: musicKey,
        music_key: musicKey
      };
      // 兼容未来返回 refresh material 的服务端；空字段不发送。
      if (currentCreds && currentCreds.refresh_key) requestBody.refresh_key = currentCreds.refresh_key;
      if (currentCreds && currentCreds.refresh_token) requestBody.refresh_token = currentCreds.refresh_token;

      // 该接口仅 api.loliyc.com（direct 节点）有部署，宿迁等节点旧版后端无此路由，固定域名避免随路由模式漂移
      this.credentialStatus = 'refreshing';
      let task = this.Fetch.fetch('https://api.loliyc.com/music/cookie/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        timeout: 15
      }).then(res => {
        let data = null;
        try {
          data = JSON.parse(this.resText(res));
        } catch (e) {
          this.credentialStatus = 'network_error';
          this.appendQqRefreshLog('json_error', res, null, 'temporary_failure');
          if (manual) this.showToast('刷新服务返回异常');
          return false;
        }
        let creds = this.extractRefreshCredentials(data);
        if ((data.code === 1 || data.code === 200 || data.code === 0) && creds && creds.music_key) {
          if (!creds.nickname && currentCreds && currentCreds.nickname) creds.nickname = currentCreds.nickname;
          if (!creds.qq_number && currentCreds && currentCreds.qq_number) creds.qq_number = currentCreds.qq_number;
          if (!creds.uin && currentCreds && currentCreds.uin) creds.uin = currentCreds.uin;
          if (!creds.refresh_key && currentCreds && currentCreds.refresh_key) creds.refresh_key = currentCreds.refresh_key;
          if (!creds.refresh_token && currentCreds && currentCreds.refresh_token) creds.refresh_token = currentCreds.refresh_token;
          this.credentials = this.normalizeQqMusicCredentials(Object.assign({}, currentCreds || {}, this.credentials || {}, creds));
          this.isLoggedIn = true;
          this.credentialStatus = 'valid';
          if (this.Dbase) this.Dbase.write('qqmusic_credentials', this.credentials);
          this.saveQqRefreshState(uin, Date.now());
          this.userInfo = { nick: this.credentials.nickname || this.credentials.qq_number || '' };
          this.appendQqRefreshLog('response', res, data, 'success_credentials');
          if (manual) this.showToast('Cookie 刷新成功');
          return true;
        }
        // 当前代理会把 vkeys 的就地续期成功包装成 HTTP 500/code=0/“访问成功”，
        // 且不会返回新 musickey。此时保留原 key 即为正确结果。
        if (this.isQqInPlaceRefreshSuccess(data)) {
          this.credentials = this.normalizeQqMusicCredentials(Object.assign({}, currentCreds || {}, this.credentials || {}));
          this.isLoggedIn = true;
          this.credentialStatus = 'valid';
          if (this.Dbase) this.Dbase.write('qqmusic_credentials', this.credentials);
          this.saveQqRefreshState(uin, Date.now());
          this.userInfo = { nick: this.credentials.nickname || this.credentials.qq_number || '' };
          this.appendQqRefreshLog('response', res, data, 'success_in_place');
          if (manual) this.showToast('Cookie 刷新成功');
          return true;
        }
        if (this.isConfirmedQqCredentialError(data)) {
          this.credentialStatus = 'invalid';
          this.isLoggedIn = false;
        } else {
          this.credentialStatus = 'network_error';
        }
        this.appendQqRefreshLog(res && res.ok ? 'business_error' : 'http_error', res, data,
          this.credentialStatus === 'invalid' ? 'credential_invalid' : 'temporary_failure');
        if (manual || this.credentialStatus === 'invalid') {
          this.showToast(this.credentialStatus === 'invalid' ? 'Cookie 已失效，请重新登录' : '刷新服务暂时不可用');
        }
        return false;
      }).catch((e) => {
        this.credentialStatus = 'network_error';
        this.appendQqRefreshLog('network_error', null, null, 'temporary_failure');
        if (manual) this.showToast('刷新服务暂时不可用');
        return false;
      });
      this.cookieRefreshPromise = task.then((result) => {
        this.cookieRefreshPromise = null;
        return result;
      }, (error) => {
        this.cookieRefreshPromise = null;
        throw error;
      });
      return this.cookieRefreshPromise;
    },

    // 核心：读取桌面引擎的实时状态，刷新UI
    startSyncDesktopState() {
      if (!this.Dbase) return;
      // 进度锚点：desktop_player_state 里的 position 是低频落盘的（状态变化 / 每 2s），
      // 直接照抄会让进度条卡住不动。这里以落盘值为锚点，播放中按墙钟插值补齐。
      if (!this._posAnchor) this._posAnchor = { pos: 0, at: 0, song: '' };
      this.syncTimer = setInterval(() => {
        try {
          let state = this.Dbase.read('desktop_player_state');
          if (state) {
            // 修复 1：绝对服从桌面的 nowPlaying 状态，解决闪烁问题
            if (state.nowPlaying && state.nowPlaying.song_mid) {
              this.nowPlaying = state.nowPlaying;
            }

            this.audioPlaying = state.playing;
            this.audioPaused = state.paused;
            this.audioDuration = this.normalizeDurationToMs(state.duration);
            this.playMode = state.mode;
            // 音量不再照抄 desktop_player_state.volume（那是 App 自己写的副本，初值恒为
            // 1.0，进页面永远显示 100%）。改成读当前输出设备的**真实系统音量**，
            // 这样状态栏/设置里调过之后这里也跟着变。
            if (typeof this.refreshSystemVolume === 'function') this.refreshSystemVolume();

            // 进度：优先取原生 Audio 模块的实时状态（getState 返回 playing/paused/
            // position/duration，就是当前正在播放的引擎），最准且能立刻反映 seek；
            // 拿不到时退回 Dbase 的落盘值并按墙钟插值补齐（该表是低频落盘的，
            // 直接照抄会让进度条卡在旧值、看着像没在播放）。
            var live = null;
            try {
              var M = require('bridge');
              var A = M && (M.Audio || (M.default && M.default.Audio));
              if (A && typeof A.getState === 'function') live = A.getState();
            } catch (e) {}
            if (live && typeof live.position === 'number') {
              this.audioPosition = Number(live.position) || 0;
              if (Number(live.duration) > 0) this.audioDuration = Number(live.duration);
              this._posAnchor = { pos: this.audioPosition, at: Date.now(), song: (this.nowPlaying && this.nowPlaying.song_mid) || '' };
            } else {
              var songMid = (this.nowPlaying && this.nowPlaying.song_mid) || '';
              var rawPos = Number(state.position) || 0;
              var a = this._posAnchor;
              if (songMid !== a.song || rawPos !== a.pos) {
                a.song = songMid; a.pos = rawPos; a.at = Date.now();
              }
              if (state.playing && !state.paused) {
                var pos = a.pos + (Date.now() - a.at);
                if (this.audioDuration > 0) pos = Math.min(pos, this.audioDuration);
                this.audioPosition = Math.max(rawPos, pos);
              } else {
                this.audioPosition = rawPos;
              }
            }
          }

          let queue = this.Dbase.read('desktop_play_queue');
          if (Array.isArray(queue)) {
            this.playQueue = queue;
            this.playQueueIdx = this.nowPlaying.song_mid ? this.playQueue.findIndex(q => q.song_mid === this.nowPlaying.song_mid) : -1;
          } else {
            this.playQueue = [];
            this.playQueueIdx = -1;
          }
        } catch(e) {}
      }, 500);
    },

    // ================= 登录及注销 =================
    onLoginBtnClick() { if (this.isLoggedIn) { this.showLogoutModal = true; } else { this.showLoginModal = true; this.initLogin(); } },
    logout() { this.isLoggedIn = false; this.credentials = null; this.userInfo = {}; this.credentialStatus = 'none'; this.showLogoutModal = false; if (this.Dbase) { this.Dbase.delete('qqmusic_credentials'); } this.clearQqRefreshState(); this.showToast('已安全退出登录'); this.goHot(); },
    initLogin() {
      if (!this.Fetch) return; this.qrcodeBase64 = ''; this.loginStatusText = '正在获取二维码...';
      this.Fetch.fetch(this.baseUrl + '/music/login/qrcode/generate', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) {
          let data = JSON.parse(this.resText(res));
          if (data.code === 1 && data.data) { this.qrcodeBase64 = data.data.qrcode_base64; this.qrsig = data.data.qrsig; this.ptqrtoken = data.data.ptqrtoken; this.loginStatusText = '请使用手机 QQ 扫码'; this.pollLoginStatus(); } else { this.loginStatusText = '获取二维码失败'; }
        }
      }).catch(() => { this.loginStatusText = '网络请求失败'; });
    },
    pollLoginStatus() {
      this.stopPolling();
      this.pollTimer = setInterval(() => {
        if (!this.showLoginModal) { this.stopPolling(); return; }
        this.Fetch.fetch(this.baseUrl + '/music/login/qrcode/poll?qrsig=' + this.qrsig + '&ptqrtoken=' + this.ptqrtoken, { method: 'GET', timeout: 10 }).then(res => {
          if (res.ok) {
            let data = JSON.parse(this.resText(res));
            if (data.code === 1 && data.data) {
              let status = data.data.status;
              if (status === 'scanned') { this.loginStatusText = '已扫码，请在手机上确认'; }
              else if (status === 'expired') { this.loginStatusText = '二维码已失效，请重新打开'; this.stopPolling(); }
              else if (status === 'success') {
                this.loginStatusText = '登录成功！正在加载...';
                this.stopPolling();
                let creds = this.normalizeQqMusicCredentials(data.data.credentials);
                if (creds && creds.music_key) {
                  this.clearQqRefreshState();
                  this.credentials = creds;
                  this.isLoggedIn = true;
                  this.credentialStatus = 'valid';
                  this.userInfo = { nick: creds.nickname || creds.qq_number };
                  if (this.Dbase) this.Dbase.write('qqmusic_credentials', creds);
                  // ⚠️ 修复重点：强制关闭登录弹窗
                  this.showLoginModal = false;
                  this.showToast('登录成功');
                  this.goHot();
                } else {
                  this.loginStatusText = '授权失败，请重试';
                }
              }
            }
          }
        });
      }, 3000);
    },
    closeLoginModal() { this.showLoginModal = false; this.stopPolling(); },
    stopPolling() { if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; } },

    // ================= 数据请求 =================
    getHot() {
      if (!this.Fetch) return; this.isLoading = true; this.songs = []; this.tipText = '加载中...';
      this.Fetch.fetch(this.baseUrl + '/music/hot?limit=30', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; } }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    doSearch() {
      if (!this.Fetch || !this.keyword) return; this.isLoading = true; this.songs = []; this.playlists = []; this.tipText = '搜索中...';
      let body = { keyword: this.keyword, page: 1, page_size: 30 }; if (this.credentials) Object.assign(body, this.credentials);
      this.Fetch.fetch(this.baseUrl + '/music/search', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; if (this.songs.length === 0) this.tipText = '未搜索到相关歌曲'; } else { this.songs = []; this.tipText = data.error || '未搜索到结果'; } } else { this.tipText = '搜索请求失败'; }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; this.tipText = '网络请求异常，请重试'; });
    },
    loadRank(topId, name) {
      if (!this.Fetch) return; this.selectedRank = topId; this.showRankModal = false; this.tab = 'rank'; this.prevTab = 'rank'; this.viewTitle = '榜单: ' + name; this.isLoading = true; this.songs = []; this.playlists = [];
      this.Fetch.fetch(this.baseUrl + '/music/toplist?top_id=' + topId + '&num=50', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); this.songs = data.data ? data.data.songs : []; } this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    getUserPlaylists() {
      if (!this.Fetch || !this.isLoggedIn) return; this.isLoading = true; this.playlists = []; this.songs = [];
      this.Fetch.fetch(this.baseUrl + '/music/user/playlists', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.credentials) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.playlists = (data.data.playlists || []).map(item => ({ playlist_id: item.tid, dir_id: item.dir_id, title: item.diss_name, cover: item.diss_cover || '', song_cnt: item.song_cnt })); } }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    onPlaylistClick(pl) {
      if (!this.Fetch) return; this.prevTab = this.tab; this.tab = 'playlist_detail'; this.viewTitle = pl.title; this.isLoading = true; this.playlistDetail = pl; this.playlistSongs = [];
      let isFav = (pl.dir_id === 201 && this.credentials); let url = isFav ? (this.baseUrl + '/music/user/favorites') : (this.baseUrl + '/music/playlist/' + (pl.playlist_id || pl.tid) + '?num=1000');
      let opts = isFav ? { method: 'POST', timeout: 20, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, this.credentials, { page: 1, num: 1000 })) } : { method: 'GET', timeout: 15 };
      this.Fetch.fetch(url, opts).then(res => { this.isLoading = false; if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) this.playlistSongs = data.data.songs || []; } }).catch(() => { this.isLoading = false; });
    },
    closePlaylistDetail() { this.tab = this.prevTab; this.playlistSongs = []; let m = { hot: '热门推荐', fav: '我的收藏歌单', rank: '排行榜单', history: '播放历史' }; this.viewTitle = m[this.tab] || ''; },

    // ================= 本地歌单（pl 前缀：包装 playlistMixin，与远程歌单 this.playlists 隔离） =================
    plLoadPlaylists() {
      let db = this.Dbase || null;
      if (!db) return [];
      try {
        let list = db.read('desktop_playlists');
        this.plPlaylists = Array.isArray(list) ? list : [];
      } catch (e) {
        this.plPlaylists = [];
      }
      return this.plPlaylists;
    },
    plCreatePlaylist(name) {
      this.playlists = this.plPlaylists.slice(); // 混入方法操作 this.playlists，先同步为本地快照
      let id = this.createPlaylist(name);
      this.plLoadPlaylists();
      return id;
    },
    plPlaylistById(plId) {
      if (!plId) return null;
      for (let i = 0; i < this.plPlaylists.length; i++) {
        if (this.plPlaylists[i] && this.plPlaylists[i].id === plId) return this.plPlaylists[i];
      }
      return null;
    },
    plDeletePlaylist(plId) {
      this.playlists = this.plPlaylists.slice();
      this.deletePlaylist(plId);
      this.plLoadPlaylists();
    },
    plAddSongsToPlaylist(plId, songs) {
      this.playlists = this.plPlaylists.slice();
      let n = this.addSongsToPlaylist(plId, songs);
      this.plLoadPlaylists();
      return n;
    },
    plRemoveSongFromPlaylist(plId, index) {
      this.playlists = this.plPlaylists.slice();
      this.removeSongFromPlaylist(plId, index);
      this.plLoadPlaylists();
    },
    plPlayPlaylist(plId, startIndex) {
      let pl = this.plPlaylistById(plId);
      if (!pl || !pl.songs || !pl.songs.length) return false;
      this.sendMusicCommand({ action: 'play_list_at', list: pl.songs.slice(), index: typeof startIndex === 'number' ? startIndex : 0 });
      return true;
    },
    plPlayPlaylistSong(plId, index) {
      let pl = this.plPlaylistById(plId);
      if (!pl || !pl.songs || typeof index !== 'number' || index < 0 || index >= pl.songs.length) return false;
      this.sendMusicCommand({ action: 'play_song', song: pl.songs[index] });
      return true;
    },
    // 列表视图快捷播放
    plQuickPlay(plId) {
      let ok = this.plPlayPlaylist(plId, 0);
      this.showToast(ok ? '正在播放整个歌单' : '歌单为空，无法播放');
    },
    // 新建歌单（openKeyboard 输入，复用 base.js）
    async plOpenCreate() {
      let name = await openKeyboard('新歌单');
      if (name === null) return;
      name = String(name || '').trim();
      if (!name) name = '新建歌单';
      let id = this.plCreatePlaylist(name);
      this.plViewMode = 'detail';
      this.plCurrentId = id;
      this.showToast('已创建歌单「' + name + '」');
    },
    // 歌单详情
    plOpenDetail(pl) {
      if (!pl || !pl.id) return;
      this.plCurrentId = pl.id;
      this.plViewMode = 'detail';
    },
    plBackToList() { this.plViewMode = 'list'; this.plCurrentId = ''; },
    plDeleteCurrent() {
      if (!this.plCurrent) return;
      let name = this.plCurrent.name || '';
      this.plDeletePlaylist(this.plCurrent.id);
      this.plViewMode = 'list';
      this.plCurrentId = '';
      this.showToast('已删除歌单「' + name + '」');
    },
    plPlayCurrent() {
      if (!this.plCurrent) return;
      let ok = this.plPlayPlaylist(this.plCurrent.id, 0);
      this.showToast(ok ? '正在播放整个歌单' : '歌单为空，无法播放');
    },
    // 本地歌单里点某一行：同样从这首开始播整个歌单
    plPlaySongAt(index) {
      let ok = this.plPlayPlaylist(this.plCurrentId, index);
      if (ok) {
        let s = (this.plCurrent && this.plCurrent.songs && this.plCurrent.songs[index]) || {};
        this.showToast('正在播放：' + (s.title || ''));
      }
      return ok;
    },
    plRemoveAt(index) {
      this.plRemoveSongFromPlaylist(this.plCurrentId, index);
      if (!this.plCurrent || !this.plCurrent.songs || this.plCurrent.songs.length === 0) {
        this.plViewMode = 'list';
        this.plCurrentId = '';
      }
    },
    // 歌单选择器
    plOpenPickSong(s) {
      if (!s) return;
      this.plPickSongs = [s];
      this.plPickOpen = true;
    },
    plPickAdd(plId) {
      let n = this.plAddSongsToPlaylist(plId, this.plPickSongs);
      let pl = this.plPlaylistById(plId);
      this.plPickOpen = false;
      this.plPickSongs = [];
      this.showToast(n > 0 ? ('已加入「' + (pl ? pl.name : '') + '」' + n + ' 首') : '歌曲已在歌单中');
    },
    async plPickCreate() {
      let name = await openKeyboard('新歌单');
      if (name === null) return;
      name = String(name || '').trim();
      if (!name) name = '新建歌单';
      let id = this.plCreatePlaylist(name);
      let n = this.plAddSongsToPlaylist(id, this.plPickSongs);
      this.plPickOpen = false;
      this.plPickSongs = [];
      this.showToast('已创建「' + name + '」并加入 ' + n + ' 首');
    },
    plPickClose() { this.plPickOpen = false; this.plPickSongs = []; },
    // 本地文件夹扫描
    async plOpenScan() {
      let path = await openKeyboard('/userdisk/loli/music/qqmusic');
      if (path === null) return;
      path = String(path || '').trim();
      if (!path) { this.showToast('请输入文件夹路径'); return; }
      this.plScanPath = path;
      this.plScanResults = [];
      this.plScanOpen = true;
      this.playlistScanning = true;
      try {
        let list = await this.scanFolderForMusic(path, { recursive: true, includeVideo: true });
        this.plScanResults = Array.isArray(list) ? list : [];
        if (this.plScanResults.length > 0) this.addMusicFolder(path);
        else this.showToast('未发现音频文件');
      } catch (e) {
        this.plScanResults = [];
        this.showToast('扫描失败: ' + (e && e.message ? e.message : '未知错误'));
      } finally {
        this.playlistScanning = false;
      }
    },
    plScanPlayAll() {
      if (!this.plScanResults.length) return;
      this.sendMusicCommand({ action: 'play_list_at', list: this.plScanResults.slice(), index: 0 });
      this.plScanOpen = false;
      this.showToast('正在播放 ' + this.plScanResults.length + ' 首');
    },
    plScanAddAll() {
      if (!this.plScanResults.length) return;
      this.plPickSongs = this.plScanResults.slice();
      this.plPickOpen = true;
    },
    plScanClose() { this.plScanOpen = false; this.plScanResults = []; },


    // ================= 播放指令发送 (遥控器) =================
    playAllCurrentView() {
      let list = this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
      if (!list || !list.length) return;
      this.showToast('正在播放整个列表');
      this.sendMusicCommand({ action: 'play_list', list: list });
    },
    // 单击歌单/榜单/历史里的一首：从这首开始播**整个列表**（不是只播这一首），
    // 否则播完之后「下一首」走的是旧队列，跟 QQ 音乐的手感不一致。
    onSongClick(s) {
      this.nowPlaying = { ...s, quality: 'loading' }; // 乐观UI：先变黄字转菊花
      this.saveListenHistory(s);
      let list = this.displaySongs || [];
      let idx = list.indexOf(s);
      if (idx < 0 && s && s.song_mid) {
        for (let i = 0; i < list.length; i++) {
          if (list[i] && list[i].song_mid === s.song_mid) { idx = i; break; }
        }
      }
      if (idx >= 0) {
        this.sendMusicCommand({ action: 'play_list_at', list: list.slice(), index: idx });
      } else {
        this.sendMusicCommand({ action: 'play_song', song: s });
      }
      this.showToast('正在播放：' + (s.title || ''));
    },
    jumpToQueue(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let s = this.playQueue[idx];
      this.nowPlaying = { ...s, quality: 'loading' };
      this.sendMusicCommand({ action: 'play_song', song: s });
      this.showQueueModal = false;
    },
    sendMusicCommand(payload) {
      if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', payload);
    },
    queueItemRef(idx) {
      return 'queueItem' + idx;
    },
    openQueueDrawer() {
      this.showQueueModal = true;
      this.displayQueueLimit = 20;
      let self = this;
      setTimeout(() => {
        self.drawerVisible = true;
        setTimeout(() => {
          self.displayQueueLimit = 9999;
          self.scrollQueueToCurrent();
        }, 350);
      }, 30);
    },
    closeQueueDrawer() {
      this.drawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showQueueModal = false;
      }, 300);
    },
    scrollQueueToCurrent() {
      if (this.playQueueIdx < 0) return;
      let self = this;
      let run = function() {
        try {
          let scroller = self.$refs.queueScroller;
          let refs = self.$refs[self.queueItemRef(self.playQueueIdx)];
          let el = Array.isArray(refs) ? refs[0] : refs;
          if (scroller && el && scroller.scrollToElement) {
            scroller.scrollToElement(el, { animated: true });
          } else if (self.$page && self.$page.$dom && self.$page.$dom.scrollToElement && el) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      this.$nextTick(() => {
        setTimeout(run, 30);
        setTimeout(run, 90);
      });
    },
    clearQueue() {
      this.sendMusicCommand({ action: 'clear_queue' });
      this.closeQueueDrawer();
      this.showToast('播放队列已清空');
    },
    removeQueueSong(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let song = this.playQueue[idx];
      this.sendMusicCommand({ action: 'remove_queue_item', index: idx });
      this.showToast('已移除: ' + (song.title || '歌曲'));
    },

    // 发送控制指令
    togglePlayPause() { this.sendMusicCommand({ action: 'toggle' }); },
    playPrev() { this.sendMusicCommand({ action: 'prev' }); },
    playNext() { this.sendMusicCommand({ action: 'next' }); },
    togglePlayMode() { this.sendMusicCommand({ action: 'toggle_mode' }); },
    // 音量是系统级的：本地直接读写真实系统音量（见 res/system-volume.js），
    // 再把绝对值告诉桌面引擎做状态同步（不要再发 vol_up，否则会和本地的 +10 叠加）。
    volUp() { this.stepVolumeBy(10); },
    volDown() { this.stepVolumeBy(-10); },
    stepVolumeBy(delta) {
      var cur = Math.round((this.audioVolume || 0) * 100);
      var next = Math.max(0, Math.min(100, cur + delta));
      if (!writeSystemVolume(this.bridge, next)) return false;
      this.audioVolume = next / 100;
      this.sendMusicCommand({ action: 'volume_set', volume: next / 100 });
      return true;
    },
    // 进页面 / 轮询时读真实系统音量，替掉以前那个恒为 100% 的假值
    refreshSystemVolume() {
      var r = readSystemVolume(this.bridge);
      if (!r.ok) return false;
      this.audioVolume = r.volume / 100;
      if (!this._volLogged) {
        this._volLogged = true;
        console.log('[music.vue] 系统音量 device=' + (r.device || '?') + ' source=' + r.source +
                    ' volume=' + r.volume + '%');
      }
      return true;
    },

    saveListenHistory(s) {
      if (!this.Dbase || !s) return;
      try {
        let key = 'qqmusic_listen_history'; let list = this.Dbase.read(key) || []; let mid = s.song_mid;
        if (mid) { let idx = list.findIndex(item => item.song_mid === mid); if (idx > -1) list.splice(idx, 1); }
        list.unshift({ song_mid: mid, media_mid: s.media_mid || mid, title: s.title, singer_text: s.singer_text, cover: s.cover, duration: s.duration, time: Date.now() });
        if (list.length > 200) list = list.slice(0, 200); this.Dbase.write(key, list);
      } catch (e) {}
    },
    loadHistory() {
      if (!this.Dbase) { this.tipText = '无记录'; return; }
      try {
        let list = this.Dbase.read('qqmusic_listen_history');
        if (!list || !list.length) { this.tipText = '无记录'; this.songs = []; return; }
        this.songs = list; this.tipText = '';
      } catch (e) { this.tipText = '读取失败'; this.songs = []; }
    }
  },

  beforeDestroy() {
    this._pageAlive = false;
    clearDesktopActivity(this, 'apps_music');
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    if (this._initialLoadTimer) clearTimeout(this._initialLoadTimer);
    this._bridgeInitTimer = null;
    this._initialLoadTimer = null;
    this.cancelActiveDownloads();
    this.stopPolling();
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
};
</script>

<style scoped lang="less">
/* ================= 全局 & 布局 ================= */
.app {
  width: 100vw;
  height: 100vh;
  box-sizing: border-box;
  background-color: #06080d;
  background-image: linear-gradient(to bottom right, #0c1220, #000000);
  flex-direction: row;
  overflow: hidden;
}

.side-rail {
  width: 46px;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  padding-bottom: 8px;
}

.rail-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  background-color: #151b25;
}

.rail-btn:active {
  background-color: #202938;
}

.rail-btn-queue {
  width: 38px;
  height: 44px;
  border-radius: 12px;
}

.rail-btn-mid {
  flex: 1;
  margin-top: 6px;
  margin-bottom: 6px;
  justify-content: center;
}

.rail-btn-txt {
  color: #d8e0f2;
  font-size: 12px;
  font-weight: 600;
}

.main-shell {
  flex: 1;
  background-color: rgba(8, 11, 17, 0.92);
  margin-right: 8px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 0px;
  overflow: hidden;
  flex-direction: column;
}

.top-bar {
  height: 34px;
  flex-direction: row;
  align-items: center;
  margin-bottom: 8px;
}

.top-tabs {
  flex: 1;
  flex-shrink: 1;
  height: 34px;
  margin-right: 6px;
}

.top-tabs-inner {
  flex-direction: row;
  align-items: center;
}

.top-tab {
  height: 26px;
  padding-left: 8px;
  padding-right: 8px;
  justify-content: center;
  align-items: center;
  border-radius: 13px;
  margin-right: 3px;
  background-color: transparent;
}

.top-tab-active {
  background-color: #ffffff;
}

.top-tab-txt {
  color: #70788b;
  font-size: 11px;
  font-weight: 500;
}

.top-tab-txt-active {
  color: #000000;
  font-weight: 700;
}

.top-right {
  flex-shrink: 0;
  height: 34px;
  flex-direction: row;
  align-items: center;
  overflow: hidden;
}

/* 热榜页的榜单条需要占满剩余宽度（它自己横向滚动） */
.top-right-grow {
  flex: 1;
}

.rank-top {
  flex: 1;
  height: 34px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.rank-strip {
  flex: 1;
  height: 34px;
}

.rank-strip-inner {
  flex-direction: row;
  align-items: center;
}

.rank-chip {
  height: 24px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 12px;
  background-color: #151b25;
  justify-content: center;
  align-items: center;
  margin-right: 6px;
}

.rank-chip-active {
  background-color: #203759;
}

.rank-chip-txt {
  color: #7c8598;
  font-size: 10px;
}

.rank-chip-txt-active {
  color: #dce8ff;
  font-weight: 600;
}

.top-title-area {
  flex-direction: row;
  align-items: center;
}

.content-title {
  color: #eef2fb;
  font-size: 13px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  max-width: 80px;
  margin-right: 6px;
}

.head-actions {
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}

.head-action {
  height: 22px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 11px;
  background-color: #1d7df2;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
  flex-shrink: 0;
}

.head-action-muted {
  background-color: #1b2431;
}

.head-action-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}

.rank-playall {
  margin-left: 8px;
  background-color: #1d7df2;
  flex-shrink: 0;
}

.content-scroll {
  flex: 1;
}

.mine-hero {
  margin-bottom: 12px;
}

.mine-hero-main {
  flex-direction: row;
  align-items: center;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 12px;
  margin-bottom: 10px;
}

.mine-avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background-color: #1d7df2;
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}

.mine-avatar-txt {
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
}

.mine-meta {
  flex: 1;
  min-width: 0px;
}

.mine-name {
  color: #eef2fb;
  font-size: 13px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}

.mine-sub {
  color: #7b8599;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}

.mine-login-btn {
  height: 28px;
  min-width: 52px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 14px;
  background-color: #1b2431;
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}

.mine-login-btn-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}

.mine-shortcuts {
  flex-direction: row;
}

.mine-shortcut {
  flex: 1;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 12px;
  margin-right: 10px;
}

.mine-shortcut:last-child {
  margin-right: 0;
}

.mine-shortcut-active {
  border-color: #2d8cff;
  background-color: #131c2b;
}

.mine-shortcut-title {
  color: #eef2fb;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 4px;
}

.mine-shortcut-sub {
  color: #738096;
  font-size: 10px;
}

.content-row {
  flex-direction: row;
  margin-bottom: 10px;
}

.content-cell {
  flex: 1;
  margin-right: 10px;
}

.content-cell:last-child {
  margin-right: 0;
}

.content-cell-empty {
  background-color: transparent;
}

.pagination-wrap {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.pagination-wrap-bottom {
  margin-top: 2px;
}

.page-btn,
.page-chip {
  height: 26px;
  min-width: 26px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 13px;
  justify-content: center;
  align-items: center;
  margin-left: 3px;
  margin-right: 3px;
  margin-bottom: 4px;
  background-color: #151b25;
}

.page-btn-disabled {
  opacity: 0.35;
}

.page-chip-active {
  background-color: #1d7df2;
}

.page-chip-ellipsis {
  background-color: transparent;
}

.page-btn-txt,
.page-chip-txt {
  color: #cfd8ea;
  font-size: 10px;
  font-weight: 600;
}

.page-chip-txt-active {
  color: #ffffff;
}

.playlist-card,
.song-card {
  background-color: #11161f;
  border-radius: 14px;
  overflow: hidden;
}

.playlist-card {
  height: 82px;
  flex-direction: row;
  align-items: center;
}

.playlist-card:active,
.song-card:active {
  background-color: #182130;
}

.playlist-cover {
  width: 82px;
  height: 82px;
  background-color: #262d3a;
  flex-shrink: 0;
}

.playlist-meta {
  flex: 1;
  padding: 0 10px;
  justify-content: center;
  overflow: hidden;
}

.playlist-title {
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.playlist-sub {
  color: #70798b;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.song-card {
  height: 82px;
  flex-direction: row;
  align-items: center;
}

.song-card-active {
  border-color: #30d158;
}

.song-cover {
  width: 82px;
  height: 82px;
  background-color: #262d3a;
  flex-shrink: 0;
}

.song-meta {
  flex: 1;
  padding: 0 10px;
  justify-content: center;
  overflow: hidden;
}

/* 面板展开时的竖版形态：裸封面 + 下方歌名，无卡片壳（覆盖横版基础样式，靠定义顺序生效） */
.song-card-v {
  height: 120px;
  flex-direction: column;
  align-items: stretch;
  background-color: transparent;
  border-radius: 0;
}

.song-card-v:active {
  background-color: transparent;
  opacity: 0.7;
}

.song-cover-v {
  width: 100%;
  height: 96px;
  border-radius: 8px;
  background-color: #262d3a;
}

.song-name-v {
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-top: 6px;
  text-align: center;
}

.song-name-v-active,
.song-name-active {
  color: #30d158;
}

.song-bottom-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}

.song-name {
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.song-sub {
  color: #758095;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.song-album {
  color: #4e5a6e;
}

.song-download-btn {
  height: 22px;
  min-width: 40px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 11px;
  background-color: rgba(255,255,255,0.07);
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}

.song-download-txt {
  color: #d8e0f2;
  font-size: 9px;
  font-weight: 600;
}

.empty {
  justify-content: center;
  align-items: center;
  height: 180px;
}

.empty-txt {
  color: #8790a6;
  font-size: 14px;
  text-align: center;
}

.empty-sub {
  color: #5b6375;
  font-size: 10px;
  margin-top: 6px;
  text-align: center;
}

.player-panel {
  width: 240px;
  background-color: #121216;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.03);
  padding: 12px;
  justify-content: space-between;
}

/* 播放面板折叠开关（常驻竖条，点击切换面板显隐） */
.panel-toggle {
  width: 22px;
  justify-content: center;
  align-items: center;
  background-color: #121216;
}

.panel-toggle:active {
  opacity: 0.6;
}

.panel-toggle-txt {
  color: #5b6375;
  font-size: 12px;
}

/* 长按歌曲的底部操作卡 */
.sheet-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgba(0, 0, 0, 0.5);
  justify-content: flex-end;
}

.action-sheet {
  width: 100vw;
  background-color: #161b24;
  border-top-left-radius: 16px;
  border-top-right-radius: 16px;
  padding: 12px 14px 16px;
}

.sheet-song-title {
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
}

.sheet-song-sub {
  color: #70798b;
  font-size: 11px;
  margin-top: 2px;
}

.sheet-actions-row {
  flex-direction: row;
  margin-top: 12px;
}

.sheet-action {
  flex: 1;
  height: 56px;
  margin-right: 8px;
  justify-content: center;
  align-items: center;
  background-color: #1d2430;
  border-radius: 10px;
}

.sheet-action:active {
  background-color: #273041;
}

.sheet-action:last-child {
  margin-right: 0;
}

.sheet-action-txt {
  color: #d7deea;
  font-size: 12px;
  text-align: center;
}

.now-playing-info {
  flex-direction: row;
  align-items: center;
  margin-bottom: 10px;
}

.cover-art {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background-color: #2c2c2e;
  margin-right: 10px;
}

.track-details {
  flex: 1;
  justify-content: center;
}

.track-title {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.track-artist {
  color: #8e8e93;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.tags {
  flex-direction: row;
}

.tag-txt {
  color: #1ece9b;
  border-width: 1px;
  border-color: rgba(30,206,155,0.3);
  background-color: rgba(30,206,155,0.1);
  font-size: 8px;
  padding: 1px 4px;
  border-radius: 3px;
}

.progress-row {
  flex-direction: row;
  align-items: center;
  margin-bottom: 12px;
}

.time-txt {
  color: #8e8e93;
  font-size: 9px;
  width: 32px;
  text-align: center;
  font-family: monospace;
}

.progress-bar {
  flex: 1;
  height: 2px;
  background-color: #2c2c30;
  border-radius: 1px;
  margin: 0 6px;
  overflow: hidden;
}

.progress-current {
  height: 2px;
  background-color: #1ece9b;
  border-radius: 1px;
}

.controls-row {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
  opacity: 0.8;
}

.ctrl-btn {
  width: 28px;
  height: 28px;
  justify-content: center;
  align-items: center;
}

.ctrl-icon-img {
  width: 25px;
  height: 25px;
}

.ctrl-icon-img-next {
  transform: rotate(180deg);
}

.play-pause-btn {
  width: 40px;
  height: 40px;
  justify-content: center;
  align-items: center;
  margin: 0 20px;
}

.play-pause-icon {
  width: 40px;
  height: 40px;
}

.bottom-actions {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding: 0 2px;
}

.action-item {
  width: 32px;
  height: 24px;
  justify-content: center;
  align-items: center;
  background-color: #1c1c22;
  border-radius: 4px;
}

.action-icon {
  color: #8e8e93;
  font-size: 9px;
  font-weight: bold;
}

.volume-ctrl {
  flex-direction: row;
  align-items: center;
  background-color: #1c1c22;
  border-radius: 4px;
  padding: 2px;
}

.vol-btn {
  width: 20px;
  height: 20px;
  justify-content: center;
  align-items: center;
}

.vol-txt {
  color: #8e8e93;
  font-size: 12px;
  font-weight: bold;
}

.vol-val {
  color: #ebebf5;
  font-size: 9px;
  width: 26px;
  text-align: center;
  font-family: monospace;
}

.status-dot-wrap {
  position: absolute;
  right: 6px;
  bottom: 4px;
}

.bottom-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
}

/* ================= 浮层组件 ================= */
.modal-overlay {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0,0,0,0.85);
  justify-content: center;
  align-items: center;
}
.modal-content {
  width: 280px;
  background-color: #15151A;
  border-radius: 12px;
  padding: 16px;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}
.modal-title { color: #FFFFFF; font-size: 13px; font-weight: bold; margin-bottom: 12px; }
.modal-scroll { max-height: 130px; width: 100%; }
.modal-list-item { padding: 10px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.03); align-items: center; }
.modal-list-txt { color: #EBEBF5; font-size: 11px; }
.modal-close-btn { margin-top: 12px; padding: 6px 20px; background-color: #2C2C30; border-radius: 12px; }

/* 登录弹窗 */
.qrcode-wrap { width: 120px; height: 120px; background-color: #ffffff; border-radius: 6px; margin-bottom: 10px; overflow: hidden; }
.qrcode-img { width: 120px; height: 120px; }
.login-tip { color: #8E8E93; font-size: 11px; margin-bottom: 6px; text-align: center; }

/* 播放队列 */
.queue-modal-overlay {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0,0,0,0);
  justify-content: center;
  align-items: center;
  transition-property: background-color;
  transition-duration: 0.3s;
}
.queue-modal-overlay-show {
  background-color: rgba(0,0,0,0.85);
}
.queue-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 320px;
  height: 100%;
  background-color: #12161f;
  padding: 16px 14px 12px;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.06);
  transform: translateX(320px);
  transition-property: transform;
  transition-duration: 0.3s;
  transition-timing-function: ease-out;
}
.queue-drawer-show {
  transform: translateX(0);
}
.queue-header { flex-direction: row; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.05); padding-bottom: 10px; }
.queue-title { color: #FFFFFF; font-size: 13px; font-weight: bold; margin-top: 4px; }
.queue-header-actions { flex-direction: row; align-items: center; }
.queue-clear { color: #8E8E93; font-size: 11px; padding: 4px 8px; }
.queue-clear:active { opacity: 0.6; }
.queue-scroll { flex: 1; }
.queue-item { flex-direction: row; align-items: center; padding: 10px 10px 10px 12px; border-radius: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.03); border-width: 1px; border-color: transparent; }
.queue-item-active { background-color: rgba(30,206,155,0.12); border-color: rgba(30,206,155,0.24); }
.queue-item:active { background-color: #1C1C22; }
.queue-item-main { flex: 1; min-width: 0px; }
.queue-item-txt { color: #d8e0f2; font-size: 12px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.queue-item-sub { color: #77839b; font-size: 10px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.queue-remove-btn { height: 28px; min-width: 44px; padding-left: 10px; padding-right: 10px; border-radius: 14px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.06); margin-left: 10px; }
.queue-remove-txt { color: #f2f5fb; font-size: 10px; }

/* Toast 提示 */
.toast-wrap {
  position: absolute;
  bottom: 20px;
  left: 0;
  width: 100vw;
  align-items: center;
}

.toast-pill {
  background-color: #1ECE9B;
  border-radius: 12px;
  padding: 6px 16px;
}

.toast-txt { color: #000000; font-size: 11px; font-weight: bold; }

/* ================= 本地歌单 ================= */
.pl-view { padding-bottom: 8px; }
.pl-create-row { flex-direction: row; justify-content: flex-end; margin-bottom: 10px; }
.pl-create-btn { height: 26px; padding-left: 12px; padding-right: 12px; border-radius: 13px; background-color: #1d7df2; justify-content: center; align-items: center; }
.pl-create-txt { color: #ffffff; font-size: 11px; font-weight: 600; }
.pl-item { flex-direction: row; align-items: center; background-color: #11161f; border-radius: 14px; padding: 10px; margin-bottom: 10px; }
.pl-item:active { background-color: #182130; }
.pl-item-cover { width: 48px; height: 48px; border-radius: 8px; background-color: #262d3a; flex-shrink: 0; margin-right: 10px; }
.pl-item-meta { flex: 1; min-width: 0px; }
.pl-item-name { color: #ffffff; font-size: 13px; font-weight: 600; lines: 1; text-overflow: ellipsis; margin-bottom: 4px; }
.pl-item-sub { color: #70798b; font-size: 11px; lines: 1; text-overflow: ellipsis; }
.pl-item-play { height: 26px; min-width: 52px; padding-left: 10px; padding-right: 10px; border-radius: 13px; background-color: rgba(30,206,155,0.15); justify-content: center; align-items: center; margin-left: 10px; }
.pl-item-play-txt { color: #1ece9b; font-size: 11px; font-weight: 600; }
.pl-detail { padding-top: 2px; }
.pl-song-row { flex-direction: row; align-items: center; background-color: #11161f; border-radius: 12px; padding: 10px 12px; margin-bottom: 8px; }
.pl-song-row:active { background-color: #182130; }
.pl-song-main { flex: 1; min-width: 0px; }
.pl-song-title { color: #eef2fb; font-size: 12px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.pl-song-sub { color: #77839b; font-size: 10px; margin-top: 3px; lines: 1; text-overflow: ellipsis; }
.pl-song-dur { color: #4e5a6e; font-size: 10px; margin-left: 10px; }
.pl-song-remove { height: 24px; min-width: 44px; padding-left: 10px; padding-right: 10px; border-radius: 12px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.06); margin-left: 10px; }
.pl-song-remove-txt { color: #f2f5fb; font-size: 10px; }
.song-bottom-btns { flex-direction: row; align-items: center; }
.pl-save-btn { height: 22px; min-width: 44px; padding-left: 8px; padding-right: 8px; border-radius: 11px; background-color: rgba(30,206,155,0.15); justify-content: center; align-items: center; margin-left: 8px; }
.pl-save-txt { color: #1ece9b; font-size: 9px; font-weight: 600; }
.pl-pick-scroll { max-height: 180px; }
.pl-pick-empty { padding: 14px 0; align-items: center; }
.pl-scan-scroll { max-height: 180px; }
.pl-scan-loading { padding: 14px 0; align-items: center; }
.pl-scan-item { padding: 8px 2px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.03); }
.pl-scan-name { color: #ebebf5; font-size: 11px; lines: 1; text-overflow: ellipsis; }
.pl-scan-sub { color: #8e8e93; font-size: 10px; margin-top: 3px; lines: 1; text-overflow: ellipsis; }
.pl-scan-actions { flex-direction: row; justify-content: space-around; width: 100%; margin-top: 12px; }
</style>
