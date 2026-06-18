<template>
    <div class="player-fullscreen-page">
        <div class="fullscreen-top-mask" @click="closeFullscreen"></div>
        <div class="ultra-shell">
            <section class="left-panel">
                <div class="left-panel-shell">
                    <image
                        v-if="playerState.currentTrackCover"
                        class="left-panel-cover"
                        :src="playerState.currentTrackCover"
                        resize="cover"
                    />
                    <div class="left-panel-overlay"></div>
                    <div class="left-panel-contrast-mask"></div>
                    <div class="left-panel-content">
                        <text class="song-title">{{ playerState.currentTrackName }}</text>
                        <text class="artist-name">{{ playerState.currentTrackArtist }}</text>
                        <text class="error-text" v-if="playerState.error">{{ playerState.error }}</text>

                        <div class="progress-container">
                            <text class="time-text">{{ formatPlaybackTime(playerState.currentTime) }}</text>
                            <div class="track-bar">
                                <div class="track-fill" :style="{ width: playerState.progressPercent + '%' }"></div>
                            </div>
                            <text class="time-text">{{ formatPlaybackTime(playerState.duration) }}</text>
                        </div>

                        <nav class="action-buttons">
                            <div class="icon-btn" @click="playPreviousTrack">
                                <image class="control-icon" :src="require('../images/icons/skip_previous.png')" resize="contain" />
                            </div>
                            <div class="icon-btn icon-btn-main" v-if="playerState.isPlaying" @click="pausePlayback">
                                <image class="control-icon control-icon-main" :src="require('../images/icons/pause_circle.png')" resize="contain" />
                            </div>
                            <div class="icon-btn icon-btn-main" v-else @click="resumePlayback">
                                <image class="control-icon control-icon-main" :src="require('../images/icons/play.png')" resize="contain" />
                            </div>
                            <div class="icon-btn" @click="playNextTrack">
                                <image class="control-icon" :src="require('../images/icons/skip_next.png')" resize="contain" />
                            </div>
                        </nav>
                        <div class="mode-actions">
                            <div class="mode-inline" @click="toggleViewMode">
                                <image class="control-icon control-icon-small" :src="viewMode === 'playlist' ? require('../images/icons/queue_music.png') : require('../images/icons/menu.png')" resize="contain" />
                            </div>
                            <text class="seek-adjust-btn seek-adjust-text" @click="seekBackward">-10s</text>
                            <div class="mode-inline" @click="cyclePlayMode">
                                <image v-if="playerState.playMode === 'single'" class="control-icon control-icon-small" :src="require('../images/icons/repeat_one.png')" resize="contain" />
                                <image v-else-if="playerState.playMode === 'shuffle'" class="control-icon control-icon-small" :src="require('../images/icons/shuffle.png')" resize="contain" />
                                <image v-else class="control-icon control-icon-small" :src="require('../images/icons/repeat.png')" resize="contain" />
                            </div>
                            <text class="seek-adjust-btn seek-adjust-text" @click="seekForward">+10s</text>
                        </div>
                        <div class="audio-device-row">
                            <text v-for="dev in audioDevices" :key="dev.name" :class="currentAudioDevice === dev.name ? 'audio-device-chip audio-device-chip-active' : 'audio-device-chip'" @click="switchAudioDevice(dev)">{{ dev.isBluetooth ? '蓝牙' : '扬声器' }}</text>
                        </div>
                        <text v-if="audioDeviceStatus" class="audio-device-status">{{ audioDeviceStatus }}</text>
                    </div>
                </div>
            </section>

            <section class="right-panel">
                <div class="right-panel-shell">
                    <div class="right-panel-overlay"></div>
                    <div v-if="viewMode === 'playlist'" class="playlist-container">
                        <text class="playlist-title">播放列表 ({{ playerState.playlist.length }})</text>
                        <scroller class="playlist-scroll">
                            <div v-for="(track, index) in playerState.playlist" :key="index" class="playlist-item" @click="playPlaylistItem(index)">
                                <text :class="index === playerState.playlistIndex ? 'playlist-item-name playlist-item-name-active' : 'playlist-item-name'">{{ track.name }}</text>
                                <text class="playlist-item-artist">{{ track.artist }}</text>
                            </div>
                        </scroller>
                    </div>
                    <div v-else class="lyrics-center-shell">
                        <div class="lyrics-wrapper" :style="{ transform: 'translateY(' + playerState.lyricOffset + 'px)' }">
                            <div v-for="(line, index) in playerState.lyricLines" :key="index" :class="line.motionClass || 'lyric-item'">
                                <text v-for="(segment, segmentIndex) in line.displayLines" :key="segmentIndex" :class="line.lineClass || (line.active ? 'lyric-line lyric-line-active' : 'lyric-line')">{{ segment }}</text>
                                <text :class="line.translationClass || 'lyric-translation'" v-if="line.translation">{{ line.translation }}</text>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    </div>
</template>

<style lang="less" scoped>
@import url('fullscreenPlayer.less');
</style>

<script>
import fullscreenPlayer from './fullscreenPlayer';
export default fullscreenPlayer;
</script>
