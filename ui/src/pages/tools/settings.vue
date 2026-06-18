<template>
  <div class="root">
    <scroller class="sidebar" show-scrollbar="false" over-scroll="60" over-fling="60">
      <div class="sidebar-content">
        <text class="header-title">Settings</text>

        <div class="search-bar" @click="openKeyboard('search')">
          <image class="search-icon" :src="require('./src/res/imgs/svg_search.png')"></image>
          <text class="search-text">{{ searchText || 'Search settings' }}</text>
        </div>

        <div class="account-card" @click="onAccountCardClick">
          <div v-if="!isLoggedIn" class="account-row">
            <div class="account-avatar-placeholder">
              <text class="avatar-placeholder-text">?</text>
            </div>
            <div class="account-info">
              <text class="account-name">Guest</text>
              <text class="account-hint">Tap to sign in</text>
            </div>
            <text class="arrow" style="color: #555;">></text>
          </div>
          <div v-else class="account-row">
            <image class="account-avatar" :src="userInfo.avatar || ''" v-if="userInfo.avatar"></image>
            <div class="account-avatar-placeholder" v-else style="background-color: #34C759;">
              <text class="avatar-placeholder-text">{{ (userInfo.nick || '?')[0] }}</text>
            </div>
            <div class="account-info">
              <text class="account-name">{{ userInfo.nick || 'Guest' }}</text>
              <text class="account-hint">{{ userInfo.id || '' }}</text>
            </div>
            <text class="arrow" style="color: #555;">></text>
          </div>
        </div>

        <div class="card">
          <div v-for="(item, i) in visibleNavItems" :key="item.id">
            <div class="item" @click="selectNav(item.id)" :style="{ backgroundColor: activeNav === item.id ? '#2c2c2e' : 'transparent' }">
              <div class="icon-box" :style="{ backgroundColor: item.bg }">
                <image class="icon-img" :src="item.icon" resize="contain"></image>
              </div>
              <div class="item-body">
                <text class="item-title">{{ item.label }}</text>
                <text class="item-subtitle" v-if="item.sub">{{ item.sub }}</text>
              </div>
              <div v-if="item.id === 1" class="mini-dot" :style="{ backgroundColor: bridgeReady ? '#34C759' : '#FF3B30' }"></div>
            </div>
            <div class="divider" v-if="i < visibleNavItems.length - 1"></div>
          </div>
        </div>
      </div>
    </scroller>

    <scroller class="main-panel" show-scrollbar="false" ref="mainScroller" over-scroll="60" over-fling="60">
      <div class="main-content">
        <div v-if="activeNav === 0" class="page">
          <text class="section-title">Bluetooth</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">SBC Quality</text>
                <text class="item-subtitle">Current Bluetooth audio quality level</text>
              </div>
              <text class="status-text" :style="{ color: btQuality >= 2 ? '#34C759' : '#8e8e93' }">{{ btQualityLabel }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">Bluetooth process</text></div>
              <text class="status-text">{{ btProcess }}</text>
            </div>
          </div>

          <text class="section-title">Quality Presets</text>
          <div class="card">
            <div class="item" @click="setBtQuality(0)">
              <div class="item-body">
                <text class="item-title">Quality 0</text>
                <text class="item-subtitle">Compatibility mode</text>
              </div>
              <text class="arrow">></text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setBtQuality(2)">
              <div class="item-body">
                <text class="item-title">Quality 2</text>
                <text class="item-subtitle">Balanced mode</text>
              </div>
              <div class="badge"><text class="badge-text">DEFAULT</text></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setBtQuality(3)">
              <div class="item-body">
                <text class="item-title">Quality 3</text>
                <text class="item-subtitle">High quality mode</text>
              </div>
              <div class="badge-orange"><text class="badge-text-orange">HIGH</text></div>
            </div>
          </div>
        </div>

        <div v-if="activeNav === 1" class="page">
          <text class="section-title">ADB</text>
          <div class="card">
            <div class="item" @click="toggleAdb">
              <div class="item-body">
                <text class="item-title">ADB service</text>
                <text class="item-subtitle">{{ adbState ? 'ADB connected' : 'ADB disconnected' }}</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adbState ? '#007aff' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adbState ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">Device Status</text>
          <div class="card">
            <div class="item"><div class="item-body"><text class="item-title">Audio driver</text></div><text class="status-text">{{ audioDriver.name }}</text></div>
            <div class="divider"></div>
            <div class="item"><div class="item-body"><text class="item-title">Video driver</text></div><text class="status-text">{{ videoDriver.name }}</text></div>
            <div class="divider"></div>
            <div class="item"><div class="item-body"><text class="item-title">Screen size</text></div><text class="status-text">{{ screenInfo }}</text></div>
            <div class="divider"></div>
            <div class="item"><div class="item-body"><text class="item-title">Screen rotation</text></div><text class="status-text">{{ screenRotation }}</text></div>
          </div>

          <text class="section-title">Driver Actions</text>
          <div class="card">
            <div class="item" @click="reloadDriver('network', 'Network driver')">
              <div class="item-body"><text class="item-title">Reload network driver</text><text class="item-subtitle">insmod bes2600.ko</text></div>
              <text class="arrow">></text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="reloadDriver('audio', 'Audio driver')">
              <div class="item-body"><text class="item-title">Reload audio driver</text><text class="item-subtitle">Restart audioserver</text></div>
              <text class="arrow">></text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="reloadDriver('video', 'Video driver')">
              <div class="item-body"><text class="item-title">Reload video driver</text><text class="item-subtitle">Restart surfaceflinger</text></div>
              <text class="arrow">></text>
            </div>
          </div>
        </div>

        <div v-if="activeNav === 2" class="page">
          <text class="section-title">Logs</text>
          <div class="card">
            <div v-if="logs.length === 0" class="log-empty"><text class="log-empty-text">No logs yet</text></div>
            <div v-for="(item, i) in logs" :key="i">
              <div class="log-item" :ref="'logRow' + i">
                <text class="log-time">{{ item.time }}</text>
                <div class="log-dot" :style="{ backgroundColor: item.color }"></div>
                <text class="log-msg" :style="{ color: item.color }">{{ item.msg }}</text>
              </div>
              <div class="divider" v-if="i < logs.length - 1"></div>
            </div>
          </div>
          <div class="card" style="margin-top: 14px;"><div class="item" @click="clearLogs"><div class="item-body"><text class="item-title" style="color: #FF3B30; text-align: center;">Clear logs</text></div></div></div>
        </div>

        <div v-if="activeNav === 3" class="page">
          <div class="update-header">
            <text class="app-brand">LoliAPP</text>
            <text class="app-version">Current version {{ currentVersion }}</text>
            <div v-if="updateStep === 'checking'" class="update-status"><text class="status-txt">Checking for updates...</text></div>
            <div v-if="updateStep === 'latest'" class="update-status"><text class="status-txt">Already up to date</text></div>
            <div v-if="updateStep === 'found'" class="update-btn" @click="startDownload"><text class="update-btn-txt">Download v{{ latestVersion }}</text></div>
            <div v-if="updateStep === 'downloading'" class="update-progress-box">
              <text class="status-txt">Downloading... {{ updateProgress }}%</text>
              <div class="progress-track"><div class="progress-bar" :style="{ width: updateProgress + '%' }"></div></div>
            </div>
            <div v-if="updateStep === 'ready'" class="update-btn ready-btn" @click="startInstall"><text class="update-btn-txt">Install update</text></div>
            <div v-if="updateStep === 'installing'" class="update-status"><text class="status-txt blink">Installing...</text></div>
          </div>
          <text class="section-title" v-if="changelogList.length > 0">Changelog</text>
          <div class="card" v-for="(block, idx) in changelogList" :key="'log'+idx" style="margin-bottom: 14px; padding: 14px 16px;">
            <text class="log-version-title">{{ block.version }}</text>
            <text class="log-line" v-for="(line, lidx) in block.lines" :key="'line'+lidx">{{ line }}</text>
          </div>
        </div>

        <div v-if="activeNav === 4" class="page">
          <text class="section-title">Databases ({{ dbFiles.length }})</text>
          <div class="card">
            <div v-if="dbFiles.length === 0" class="log-empty"><text class="log-empty-text">No database files found</text></div>
            <div v-for="(db, i) in dbFiles" :key="i">
              <div class="item" @click="confirmDeleteDb(db)"><div class="item-body"><text class="item-title">{{ db }}.db</text></div><text class="arrow" style="color: #FF3B30; font-size: 13px;">Delete</text></div>
              <div class="divider" v-if="i < dbFiles.length - 1"></div>
            </div>
          </div>
        </div>

        <div v-if="activeNav === 5" class="page">
          <text class="section-title">Desktop</text>
          <div class="card">
            <div class="item" @click="toggleAdaptationConfig('useDesktopImageBackground', 'Desktop background image')">
              <div class="item-body"><text class="item-title">Use desktop image background</text><text class="item-subtitle">Use a selected local image as the desktop background</text></div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useDesktopImageBackground ? '#34C759' : '#39393d' }"><div class="toggle-thumb" :style="{ transform: adaptationConfigs.useDesktopImageBackground ? 'translateX(18px)' : 'translateX(0px)' }"></div></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="selectDesktopBackgroundImage">
              <div class="item-body"><text class="item-title">Background image</text><text class="item-subtitle">{{ adaptationConfigs.desktopBackgroundImagePath ? ('Selected: ' + adaptationConfigs.desktopBackgroundImagePath) : 'No background image selected' }}</text></div>
              <text class="arrow">></text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="openKeyboard('desktopEntrySecret')">
              <div class="item-body"><text class="item-title">Desktop entry secret</text><text class="item-subtitle">Numeric unlock code</text></div>
              <div class="adapt-input-box"><text class="adapt-input-text">{{ adaptationConfigs.desktopEntrySecret || '1999' }}</text></div>
              <text class="arrow">></text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('pageTestSecretEnabled', 'Page test secret')">
              <div class="item-body"><text class="item-title">Page test secret</text><text class="item-subtitle">Enable hidden page test shortcuts</text></div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.pageTestSecretEnabled ? '#34C759' : '#39393d' }"><div class="toggle-thumb" :style="{ transform: adaptationConfigs.pageTestSecretEnabled ? 'translateX(18px)' : 'translateX(0px)' }"></div></div>
            </div>
          </div>

          <text class="section-title">Compatibility</text>
          <div class="card">
            <div class="item" @click="toggleAdaptationConfig('nativeSoftKeyboard', 'Native soft keyboard')">
              <div class="item-body"><text class="item-title">Native soft keyboard</text><text class="item-subtitle">Use the platform keyboard when available</text></div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.nativeSoftKeyboard ? '#34C759' : '#39393d' }"><div class="toggle-thumb" :style="{ transform: adaptationConfigs.nativeSoftKeyboard ? 'translateX(18px)' : 'translateX(0px)' }"></div></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('useSystemVideoPlayer', 'System video player')">
              <div class="item-body"><text class="item-title">System video player</text><text class="item-subtitle">Use the platform video player</text></div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useSystemVideoPlayer ? '#34C759' : '#39393d' }"><div class="toggle-thumb" :style="{ transform: adaptationConfigs.useSystemVideoPlayer ? 'translateX(18px)' : 'translateX(0px)' }"></div></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleDisableSystemWhitelist()">
              <div class="item-body"><text class="item-title">Disable system whitelist</text><text class="item-subtitle">Advanced networking compatibility option</text></div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.disableSystemWhitelist ? '#34C759' : '#39393d' }"><div class="toggle-thumb" :style="{ transform: adaptationConfigs.disableSystemWhitelist ? 'translateX(18px)' : 'translateX(0px)' }"></div></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('p5VideoCoords', 'P5 video coordinates')">
              <div class="item-body"><text class="item-title">P5 video coordinates</text><text class="item-subtitle">Use alternate video coordinates for P5 devices</text></div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.p5VideoCoords ? '#34C759' : '#39393d' }"><div class="toggle-thumb" :style="{ transform: adaptationConfigs.p5VideoCoords ? 'translateX(18px)' : 'translateX(0px)' }"></div></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="openKeyboard('desktopLyricOffset')">
              <div class="item-body"><text class="item-title">Desktop lyric offset</text><text class="item-subtitle">Adjust lyric timing in seconds</text></div>
              <div class="adapt-input-box"><text class="adapt-input-text">{{ formatSeconds(adaptationConfigs.desktopLyricOffsetSeconds) }}</text></div>
              <text class="arrow">></text>
            </div>
          </div>
        </div>

        <div v-if="activeNav === 6" class="page">
          <div v-if="!isLoggedIn">
            <div class="login-hero"><div class="login-logo-box"><text class="login-logo-text">?</text></div><text class="login-brand">Account</text><text class="login-slogan">Sign in to sync account data</text></div>
            <text class="section-title">Login</text>
            <div class="card">
              <div class="item" @click="openKeyboard('loginId')"><div class="item-body"><text class="item-title">Account</text></div><text class="login-input-display" :style="{ color: loginForm.id ? '#fff' : '#555' }">{{ loginForm.id || 'Enter account' }}</text></div>
              <div class="divider"></div>
              <div class="item" @click="openKeyboard('loginPw')"><div class="item-body"><text class="item-title">Password</text></div><text class="login-input-display" :style="{ color: loginForm.pw ? '#fff' : '#555' }">{{ loginForm.pw ? '********' : 'Enter password' }}</text></div>
            </div>
            <text v-if="loginError" class="login-error">{{ loginError }}</text>
            <div class="card" style="margin-top: 14px;"><div class="login-btn-item" @click="doLogin" :style="{ opacity: loginLoading ? 0.5 : 1 }"><text class="login-btn-text">{{ loginLoading ? 'Logging in...' : 'Login' }}</text></div></div>
            <text class="login-footer-hint">Credentials are stored locally for this app session.</text>
          </div>
          <div v-else>
            <div class="login-hero">
              <image class="profile-avatar-lg" :src="userInfo.avatar" v-if="userInfo.avatar"></image>
              <div class="login-logo-box" v-else style="background-color: #34C759;"><text class="login-logo-text">{{ (userInfo.nick || '?')[0] }}</text></div>
              <text class="login-brand">{{ userInfo.nick || 'Guest' }}</text>
              <text class="login-slogan">{{ userInfo.id || '' }}</text>
            </div>
            <text class="section-title">Account Info</text>
            <div class="card">
              <div class="item"><div class="item-body"><text class="item-title">Balance</text></div><text class="status-text">{{ userInfo.money || 0 }} g</text></div>
              <div class="divider"></div>
              <div class="item"><div class="item-body"><text class="item-title">Points</text></div><text class="status-text">{{ userInfo.point || 0 }}</text></div>
              <div class="divider"></div>
              <div class="item"><div class="item-body"><text class="item-title">Permission</text></div><text class="status-text">{{ userInfo.powerText || 'Normal' }}</text></div>
            </div>
            <text class="section-title">Session</text>
            <div class="card"><div class="item"><div class="item-body"><text class="item-title">Cookie</text><text class="item-subtitle">{{ userInfo.cookie ? (userInfo.cookie.substring(0, 12) + '...') : 'Not set' }}</text></div><div class="mini-dot" style="background-color: #34C759;"></div></div></div>
            <div class="card" style="margin-top: 14px;"><div class="login-btn-item" @click="doLogout" style="background-color: transparent;"><text class="login-btn-text" style="color: #FF3B30;">Logout</text></div></div>
          </div>
        </div>
      </div>
    </scroller>

    <div v-if="showDbDeleteModal" class="modal-overlay" @click="showDbDeleteModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">Delete database</text>
        <text class="popup-desc">Delete [{{ dbToDelete }}]. This action cannot be undone.</text>
        <div class="popup-actions"><text class="popup-btn btn-later" @click="showDbDeleteModal = false">Cancel</text><text class="popup-btn btn-now" style="background-color: #FF3B30;" @click="executeDeleteDb">Delete</text></div>
      </div>
    </div>

    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">Logout</text>
        <text class="popup-desc">Log out and clear the locally saved session.</text>
        <div class="popup-actions"><text class="popup-btn btn-later" @click="showLogoutModal = false">Cancel</text><text class="popup-btn btn-now" style="background-color: #FF3B30;" @click="executeLogout">Logout</text></div>
      </div>
    </div>
  </div>
</template>
<script>
import {
  AUTH_GET_URL,
  AUTH_LOGIN_URL,
  APP_VERSION2_URL,
  APP_VERSION_INFO_URL,
  createAppDownloadUrl,
  openKeyboard
} from '../../res/base.js';
import { nowVersion } from '../../res/version.js';

export default {
  data() {
    return {
      bridgeModule: null, 
      bridgeReady: false,
      shell: null,
      Dbase: null,
      activeNav: 0,
      
      navItems: [
        { id: 0, label: 'Bluetooth', sub: 'SBC quality and process status', icon: require('./src/res/imgs/bluetooth.png'), bg: '#3A9BFF' },
        { id: 1, label: 'Developer', sub: 'ADB, drivers and device status', icon: require('./src/res/imgs/developer.png'), bg: '#7D7AFF' },
        { id: 2, label: 'Logs', sub: 'Runtime operation log', icon: require('./src/res/imgs/log.png'), bg: '#4CD964' },
        { id: 3, label: 'Updates', sub: 'Version check and install', icon: require('./src/res/imgs/version.png'), bg: '#FFA726' },
        { id: 4, label: 'Database', sub: 'Local database files', icon: require('./src/res/imgs/files.png'), bg: '#FF2D55' },
        { id: 5, label: 'Adaptation', sub: 'Device compatibility options', icon: require('./src/res/imgs/settings.png'), bg: '#5856D6' }
      ],

      // ===== 缂傚倸鍊搁崐鎼佸磹閹间礁纾瑰瀣椤愪粙鏌ㄩ悢鍝勑㈤柛銊ュ€垮濠氬醇閻旀亽鈧帡鏌￠崱顓犵暤闁哄矉缍佹慨鈧柕鍫濇闁款參姊洪幖鐐插缂佽鍟伴幑銏犫槈濮楀棗鏅犲銈嗘瀹曠敻宕欒ぐ鎺撯拺缂佸顑欓崕鎰版煕閺冣偓閻熲晛顕ｆ繝姘у璺猴梗缁卞爼姊洪棃娑辨▓闁哥姵顨呰鐎光偓閸曨兘鎷虹紓浣割儐椤戞瑩宕曢幇鐗堢厵缂佸顑欓悡鍏碱殽閻愯尙绠荤€规洏鍔戦、娑樷槈濡崵鈧參姊绘担鍛婂暈婵炶绠撳畷婊堟晝閸屾氨鏌堥梺閫炲苯澧存慨?=====
      adbState: false,
      adbFilePath: '/tmp/.adb_auth_verified',
      btQuality: -1,
      btStartupQuality: null,
      btProcess: 'Checking...',
      btBusy: false,
      screenInfo: 'Checking...',
      screenRotation: 'Checking...',
      audioDriver: { ready: false, name: 'Checking...' },
      videoDriver: { ready: false, name: 'Checking...' },
      logs: [],

      // ===== 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偞鐗犻、鏇㈠煕濮橆厽銇濆┑陇鍩栧鍕偓锝庝簷濡叉劙姊绘笟鈧褑澧濋梺鍝勬噺閻╊垶骞忛幋锔藉亜閻忓繋鐒﹂弬鈧梻浣虹帛閿氱€殿喛鍩栧鍕礋椤栨稓鍘遍柟鑲╄ˉ閸撴繈骞戦敐鍥╃＜閺夊牄鍔岀粭褔鏌嶈閸撱劎绱為崱妯碱洸闁绘劕顕々鐑芥煏韫囧鐏柛?=====
      currentVersion: nowVersion || '1.0.0',
      latestVersion: '',
      updateStep: 'idle', 
      updateProgress: 0,
      updateTimer: null,
      dlHandle: null,
      dlPollTimer: null,
      dlShellPid: '',
      downloadSavedPath: '',
      changelogList: [],

      // ===== 闂傚倸鍊搁崐鎼佸磹瀹勬噴褰掑炊瑜滃ù鏍煏婵炵偓娅嗛柛銈呭閺屻倗绮欑捄銊ょ驳濠电偛鎳愭慨鍨┍婵犲洤围闁稿本鐭竟鏇㈡⒒娴ｉ涓茬紒韫矙閹ê顫濈捄铏诡唵闂佸憡绋戦悺銊╁箚閻愮儤鈷戞い鎰剁悼閵嗘帡鏌ｉ悢鍝ョ疄婵﹦绮幏鍛存偡闁箑娈濈紓鍌欑椤戝棝宕硅ぐ鎺戠劦妞ゆ帊绀侀崵顒勬煕濞嗗繐鏆欓柣锝囧厴楠炲洭鎮ч崼婵冨亾闁垮绠鹃柡澶嬪焾閸庢劖銇勯銏⑿ф慨濠冩そ瀹曠兘顢橀悙鏉款棜濠电姷鏁搁崑娑㈡晝椤忓嫮鏆﹂柨婵嗩槸缁€瀣亜閺嶃劎銆掗柛妯绘崌閹嘲顭ㄩ崟顓犵厜閻庤娲樼划宀勫煝鎼淬劌绠荤€规洖娴勭槐顕€姊绘担渚綊闁告洖鐏氶悾鍫曟⒑?=====
      dbFiles: [],
      showDbDeleteModal: false,
      dbToDelete: '',
      searchText: '',
      adaptationConfigs: {
        p5VideoCoords: false,
        nativeSoftKeyboard: false,
        useSystemVideoPlayer: false,
        disableSystemWhitelist: false,
        desktopLyricOffsetSeconds: -1.1,
        desktopEntrySecret: '1999',
        pageTestSecretEnabled: true,
        useDesktopImageBackground: false,
        desktopBackgroundImagePath: ''
      },

      // ===== 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偞鐗犻、鏇㈡晝閳ь剛澹曡ぐ鎺撶厽闁绘梻鍘ф禍浼存煟閺傛寧顥為柟渚垮妼椤啰鎷犻煫顓烆棜闂佽崵濮崇拃锕傚垂閸洖钃熸繛鎴欏灩缁犳盯姊婚崼鐔衡姇闁诲繐绉瑰娲传閸曨剙顎涢梺鍛婃尰瀹€鎼佺嵁閸儱惟闁靛娴烽崰鏍х暦缁嬭鏃堝焵椤掑嫬绠洪梻鍫熶緱濞撳鏌曢崼婵囧櫧缂佺姷鍋ら弻娑㈠Ω閵夘喚鍚嬪Δ鐘靛仜椤︾敻鐛弽銊﹀闁荤喖顣︾純鏇㈡⒒娴ｇ顥忛柛瀣瀹曚即骞橀崙鏉挎喘椤㈡﹢鎮欓埡鍌涙澑闂備胶绮崝鏇㈡偤閵娧呯闁瑰鍋戞禍婊堟煥閺囩偛鈧懓鈽夎閺?=====
      isLoggedIn: false,
      loginLoading: false,
      loginError: '',
      loginForm: {
        id: '',
        pw: ''
      },
      userInfo: {
        id: '',
        nick: '',
        avatar: '',
        money: 0,
        point: 0,
        power: 0,
        powerText: 'Normal',
        cookie: '',
        pw: ''
      },
      showLogoutModal: false
    };
  },
  computed: {
    btQualityLabel() {
      if (this.btQuality < 0) return 'Unknown';
      return 'Level ' + this.btQuality;
    },
    developerUnlocked() {
      return String(this.searchText || '').trim() === 'devtools';
    },
    visibleNavItems() {
      if (this.developerUnlocked) return this.navItems;
      return this.navItems.filter(it => it.id !== 1);
    }
  },
  mounted() {
    setTimeout(() => this.init(), 400);
  },
  beforeDestroy() {
    if (this.updateTimer) clearInterval(this.updateTimer);
    this.stopDlPoll();
    if (this.dlHandle) {
      try { this.dlHandle.abort(); } catch (e) {}
      try { this.dlHandle.destroy(); } catch (e2) {}
      this.dlHandle = null;
    }
  },
  methods: {
    init() {
      try {
        let M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          this.bridgeModule = M;
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          this.Dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
          
          this.loadAdaptationConfigs();
          this.loadBtStartupQuality();
          this.loadSavedLogin(); // 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偛顦甸崹楣冨箛娴ｅ湱绋佺紓鍌氬€烽悞锕佹懌闂佸憡鐟ョ换姗€寮婚悢纰辨晬闁挎繂娲ｅЧ妤呮偡濠婂懎顣奸悽顖涘浮閹瑦绻濋崟顒€鏋戝┑鐘诧工閻楀棝鎮块鈧弻娑樷槈濡吋鎲煎銈冨劚閿曘儵濡甸崟顖氱疀闂傚牊绋愮花璇参旈悩闈涗沪妞ゎ厼娲ㄥΣ鎰板箳濡や礁浜归柡澶婄墐閺呮繈鎮￠幘缁樷拺閻犲洠鈧櫕鐏嶅銈冨妼閹虫﹢宕洪妷锕€绶炲┑鐐靛亾閻庤鈹戦埥鍡楃仯闁告鍕弿闁绘垶顭囩弧鈧梺姹囧灲濞佳勭濠婂牊鐓熸俊銈傚亾闁挎洦浜滈悾鐤亹閹烘垿鏁滃┑掳鍊愰崑鎾剁磼閻樺啿鍝洪柡灞剧〒娴狅箓宕滆閻撲線鏌ｆ惔銏㈩暡鐎光偓閹间礁钃熼柕鍫濇搐閺嬪牓鏌涘Δ鍐ㄤ粶妞ゎ偒鍋婇弻娑樜旈埀顒傛崲濡警娼栫紓浣股戞刊鎾煣韫囨洘鍤€缂佹せ鈧剚娓婚柕鍫濋楠炴牠鏌ｅΔ浣瑰碍闁伙絽鍢茬叅妞ゅ繐瀚崬銊ヮ渻閵堝棙灏甸柛瀣枛瀹?
          if (this.shell && this.shell.getSystemStatus) {
            this.bridgeReady = true;
            this.rebuildSkipLoginSh();
            	this.log('Operation status updated', '#34C759');
            this.checkAll();
            return;
          }
        }
        this.log('Operation status updated', '#FF3B30');
      } catch (e) {
        this.log('Operation failed: ' + e.message, '#FF3B30');
      }
    },

    // ==========================================
    // 闂傚倸鍊搁崐宄懊归崶褏鏆﹂柛顭戝亝閸欏繘鏌ｉ姀銏╃劸缂佲偓婢跺本鍠愰煫鍥ㄦ礀閸ㄦ繂鈹戦悩瀹犲缂佺媴缍侀弻銊モ攽閸℃娈ㄥ┑顔款潐椤ㄥ﹤顫忛搹鍦煋闁糕剝顨呴瀛樼箾閸喐绀嬮柡灞剧⊕閹棃鏁嶉崟顓炲П闂備浇顕栭崰鏍礊婵犲倻鏆﹂柛顐ｆ处閺佸倿鏌涢弴銊ュ箺妞ゆ洘顨堢槐鎾诲磼濞嗘埈妲銈忓瘜閸ㄤ即鈥﹂崶顒佹櫢闁绘灏幗鏇㈡⒑閹稿海绠撴い锔诲灦閹€斥槈閵忥紕鍘遍梺褰掑亰閸撴瑩鍩涢弮鍫熺厱闁哄啠鍋撻柟顔煎€搁～蹇撁洪鍕獩婵犵數濮寸花鑲╂閳哄懏鈷戦柟鑲╁仜閸旀﹢鏌涢弬璺ㄐ㈤柍璇茬Ч瀵粙顢橀悢鍙夊闂備礁鎲￠幐鏄忋亹閸愨晝顩叉繝闈涚墢绾惧ジ鎮归崶銊ョ祷闁逞屽墯閹倿銆佸鑸垫櫜濠㈣泛锕弫婊冣攽鎺抽崐鎾舵媼閺屻儱绠柛婵嗗濞撳鏌曢崼婵囶棡闁绘挶鍎甸弻鐔哄枈閸楃偘绨兼繛锝呮搐閿曘儳绮嬮幒鏂哄亾閿濆骸浜為柛妯绘倐閺岋綀绠涢弴鐐版勃闂佸搫顑呴…宄邦嚕閵婏妇绡€婵﹩鍘鹃崢鎼佹⒑閸涘﹣绶遍柛姗€绠栧畷娲晲婢跺鍘靛銈嗘⒒閺咁偊鎯岄幒鏂哄亾鐟欏嫭绀€闁绘牕銈稿畷娲晸閻樿尙顦ㄩ梺缁樺姦閸?
    // ==========================================
    
    /** 闂傚倸鍊搁崐鎼佸磹閻戣姤鍤勯柛鎾茬閸ㄦ繃銇勯弽顐粶缂佲偓婢跺绻嗛柕鍫濇噺閸ｅ湱绱掗悩闈涒枅闁哄瞼鍠栭獮鎴﹀箛闂堟稒顔勯梻浣告啞娣囨椽锝炴径鎰﹂柛鏇ㄥ灠缁秹鏌涚仦鍓р姇闁绘繍浜娲嚒閵堝懏鐎诲┑鐘亾闂侇剙绉寸粻鐔兼煕濞戞﹫鏀婚柛搴ｅ枛閺屾洘绻濊箛鏇犳殸婵炲瓨绮犻崹浼粹€旈崘顔嘉ч柛鈩兦氶幏濠氭⒑缁嬫鍎愰柟鎼佺畺閸┾偓妞ゆ帊娴囨竟妯汇亜椤撶姴鍘寸€殿喖顭锋俊鎼佸煛娴ｇ绁繝寰锋澘鈧劙宕戦幘瓒佺懓顭ㄩ崼銏㈡毇闂佽鍠栭崲鏌モ€﹂妸鈺佺妞ゆ帒鍊搁崵鎺撶節閻㈤潧浠滈柣銊у厴閸┾偓妞ゆ巻鍋撶痪缁㈠弮瀵娊鏁冮崒娑氬弳闂佺粯鏌ㄩ幖顐ｇ墡闂備礁鎼幏瀣礈閻旂厧钃熸繛鎴欏灩閸楁娊鏌曟繛鍨姍闁煎壊浜?*/
    onAccountCardClick() {
      this.activeNav = 6;
      if (this.isLoggedIn) {
        this.fetchUserInfo();
      }
    },

    /** 濠电姷鏁告慨鐑藉极閹间礁纾绘繛鎴欏焺閺佸銇勯幘璺烘瀾闁告瑥绻橀幃妤呮偨閻㈢偣鈧﹪鏌涚€ｎ偅灏柍钘夘樀楠炴帡骞樼€电绲介梻鍌欑劍鐎笛兠鸿箛娑樺瀭闁惧繐鍘滈崑鎾绘濞戞牕浠悗娈垮枛閻栧ジ鐛€ｎ喗鍊烽柤纰卞厵閸嬬娀姊婚崒姘偓鐑芥嚄閸撲礁鍨濇い鏍亼閳ь剙鍟村畷銊р偓娑櫭禍杈ㄧ節閻㈤潧孝闁稿﹦鏁诲鎼佸籍閸喓鍘卞銈嗗姧缁插墽绮堥崘顔界厽闁规儳顕幊鍥煙椤旇偐绉虹€规洖鐖奸弫鎰板磼濮橆偄顥氶梻浣瑰劤濞存岸宕戦崱妯碱洸妞ゅ繐妫涚壕浠嬫煕鐏炲墽鎳囨俊鍓у厴閺屾盯寮埀顒勫垂閸撲胶鐭夌€广儱顦柋鍥煛閸モ晛孝缂佷緤闄勭换娑㈠箻閺夋垹鍔伴梺绋款儐閹告悂鍩為幋锔绘晩闁荤喖顣︽竟鏇㈡⒒閸屾瑨鍏岀紒顕呭灦閹兘濮€閵堝懐锛涢梺鐟板⒔缁绘繄鎹㈤崱娑欑厵缂備焦锚娣囶垶鏌ｉ幘鐐藉仮闁哄备鈧磭鏆嗛悗锝庡墰琚ｆ俊鐐€х粻鎺楀春閺嶎厼桅闁告洦鍨伴崡鎶芥煕閳╁喚娈曢柛锝囨櫕缁辨帡鍩€椤掍胶绡€闁告洏鍔屾禍鐐殽閻愯尙浠㈤柛鏃€纰嶉妵鍕晜鐠囪尙浠紓?*/
    loadSavedLogin() {
      if (!this.Dbase) return;
      try {
        let saved = this.Dbase.read('sys_login_session');
        if (saved && saved.cookie && saved.id) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.isLoggedIn = true;
          this.log('Loaded saved session: ' + saved.id, '#34C759');
          
          // 闂?闂傚倸鍊搁崐鎼佸磹瀹勬噴褰掑炊椤掑鏅梺鍝勭▉閸樺ジ宕掗妸褎鍠愰柣妤€鐗嗙粭鎺楁煕閵娿儱鈧骞夐幖浣瑰亱闁割偅绻傞幆鐐烘⒑閹肩偛鍔撮柛鎾寸懇閹锋垿鎮㈤崗鑲╁帾婵犮垼娉涢悧鍡涘礉閵壯勫仏婵犻潧顑嗛埛鎴犵棯椤撶偞鍣瑰ù婊冪秺閹泛鈽夐弽褍濮﹂梺绯曟杹閸嬫挸顪冮妶鍡楀潑闁稿鎸鹃惀顏嗙磼閵忕姴绫嶉悗瑙勬磸閸ㄤ粙寮婚崱妤婂悑闁糕€崇箲鐎氬ジ姊绘担鍛婂暈缂佽鍊婚埀顒佸嚬閸撶喖宕洪埀顒併亜閹烘垵鏋ゆ繛鍏煎姉缁辨帡寮崒姘亪閻庤娲栧畷顒勫煡婢跺á鐔兼嚒閵堝倸浜炬い鎺戝閳锋垿姊婚崼鐔恒€掑褎娲橀妵鍕晜鐠囪尙浠紓渚囧枛椤兘寮幇顓炵窞閻庯急鍕伖闂傚倷绀佹竟濠囨偂閸儱闂い鏇楀亾鐎规洘娲熼獮鍥敇閻樻鍟庨梻浣稿閸嬪懐鎹㈤崟顖氭槬闁挎繂顦伴悡?          setTimeout(() => this.fetchUserInfo(), 800);
        }
      } catch(e) {}
    },

    /** 濠电姷鏁告慨鐑藉极閹间礁纾块柟瀵稿Т缁躲倝鏌﹀Ο渚＆婵炲樊浜濋弲婊堟煟閹伴潧澧幖鏉戯躬濮婅櫣绮欑捄銊т紘闂佺顑囬崑銈呯暦閹达箑围濠㈣泛顑囬崢顏呯節閻㈤潧浠ч柛瀣尭閳诲秹宕卞☉娆戝幈闁硅壈鎻槐鏇㈡倿閹间焦鐓欐い鏃囧亹缁夎櫣鈧娲栭悥濂搞€侀弮鍫濈妞ゆ挾鍣ラ崵鍕磽閸屾艾鈧绮堟笟鈧棟妞ゆ牗鍑归悞浠嬫煥閻斿搫孝闁藉啰鍠栭弻锝夊籍閸屾瀚涢梺杞扮鐎氫即骞冪憴鍕懝妞ゆ牗绮岀敮銉モ攽閳ヨ櫕鈻曢柛锝忕到椤繘鎼归悷鏉款嚙闂佸搫娲ㄩ崰鎰版偟閺冨牊鈷戞繛鑼额嚙楠炴牠鏌涙繝鍐╁€愭い銏″哺閺佹劖寰勭€ｎ亙缂撻梻浣告啞閹哥顕ｉ崼鏇炵柧闁靛繈鍊栭埛鎴︽⒑椤愩倕浠滈柤娲诲灡閺呭爼顢氶埀顒勫蓟閵娾晛鍗虫俊顖濇娴煎牆螖閻橀潧浠﹂柨鏇樺灲閵嗕礁鈻庨幘宕囶槯闂佸吋绁撮弬渚€宕戦幘娲绘晢闁告洦鍏橀幏铏圭磽閸屾瑧鍔嶉柨鏇楁櫅閳绘捇寮崼鐔哄幗濠德板€愰崑鎾翠繆椤愶絿銆掗柛鎺撳笚缁绘繈宕堕妸锔界彇闂備胶顭堥張顒€顫濋妸鈺婃晩?*/
    saveLoginSession() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_login_session', {
          id: this.userInfo.id,
          nick: this.userInfo.nick,
          avatar: this.userInfo.avatar,
          money: this.userInfo.money,
          point: this.userInfo.point,
          power: this.userInfo.power,
          powerText: this.userInfo.powerText,
          cookie: this.userInfo.cookie,
          pw: this.userInfo.pw
        });
      } catch(e) {}
    },

    /** 婵犵數濮烽弫鍛婃叏閻戣棄鏋侀柟闂寸绾惧鏌ｉ幇顒佹儓缂佺姳鍗抽弻鐔兼⒒鐎靛壊妲紓浣哄Х婵灚绌辨繝鍥舵晬婵犻潧瀚ч崑鎾诲焵椤掑嫭鐓涢悗锝庝簽鏁堝Δ鐘靛仦閻楁洝褰佸銈嗗坊閸嬫挸鈹戦垾鐐藉仮闁诡喗顨呴～婵嬵敆婢跺瑩褔姊洪棃娑欐悙閻庢矮鍗抽悰顕€骞掑Δ鈧獮銏′繆閻愭潙鍔ゆい銉﹁壘閳规垿鎮╅崹顐ｆ瘎婵犳鍣崣鍐ㄧ暦閹达箑绠荤紓浣诡焽閸樼數绱撻崒娆撴闁搞劌缍婂鎼佹偄閸忚偐鍘遍柟鑹版彧缁辨洟鎮為幖浣圭厵妞ゆ棁鍋愮粔铏光偓瑙勬礀閻栧ジ銆侀弮鍫濈妞ゆ挾鍣ラ崵鍕磽閸屾艾鈧绮堟笟鈧棟妞ゆ牗鍑归悞浠嬫煥閻斿搫孝闁?*/
    clearLoginSession() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_login_session', null);
      } catch(e) {}
    },

    /** 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗ù锝夋交閼板潡姊洪鈧粔鐢稿磻閿熺姵鐓欓柟顖滃椤ュ顨ラ悙顏勭伈闁哄苯绉瑰畷顐﹀礋椤愮喎浜剧憸鐗堝笒缁狙囨煙闂傚鍔嶉柍閿嬪笒闇夐柨婵嗘处濞呮洘鎱ㄩ敐鍛枠闁哄本鐩崺锕傚焵椤掑嫬鐤炬繛鎴炃氶弸鏃€銇勯幘璺盒ョ痪?*/
    async doLogin() {
      if (this.loginLoading) return;
      
      if (!this.loginForm.id || !this.loginForm.id.trim()) {
        this.loginError = 'Login failed';
        return;
      }
      if (!this.loginForm.pw || !this.loginForm.pw.trim()) {
        this.loginError = 'Login failed';
        return;
      }
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        this.loginError = 'Login failed';
        return;
      }
      
      this.loginError = 'Login failed';
      this.loginLoading = true;
      this.log('Operation status updated', '#007aff');
      
      try {
        const requestBody = JSON.stringify({
          id: this.loginForm.id.trim(),
          pw: this.loginForm.pw
        });
        
        this.log('Operation status updated', '#8e8e93');
        this.log('Submitting login request', '#8e8e93');
        
        const res = await this.bridgeModule.Fetch.fetch(
          AUTH_LOGIN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
            timeout: 10,
            verifySSL: false
          }
        );
        
        // ====== 闂傚倸鍊搁崐鎼佸磹閹间礁纾瑰瀣椤愪粙鏌ㄩ悢鍝勑㈢痪鎯ь煼閺屾稑鈽夊▎鎰▏缂備讲鍋撳鑸靛姈閻撴稓鈧箍鍎辨绋款嚕妤ｅ啯鐓涘ù锝呮啞椤ャ垽鏌″畝瀣М妤犵偛娲、妤佹媴閻熸澘澹嶇紓鍌氬€烽懗鑸垫叏娴兼潙纾块柣銏㈩焾閽冪喖鏌ｉ弮鍌氬付缂佺姵姘ㄩ幉绋款吋婢跺﹥杈堥柡澶婄墐閺呮繄澹?res 闂傚倸鍊搁崐鎼佸磹閻戣姤鍊块柨鏇炲€归崕鎴犳喐閻楀牆绗掔紒鈧径灞稿亾閸忓浜鹃梺閫炲苯澧撮柛鈹惧亾濡炪倖甯婄粈渚€宕甸鍕厱婵炲棗绻愰弳锝嗩殽閻愬弶顥炵紒妤冨枛閸┾偓妞ゆ帒瀚弰銉╂煕閺囥劌鐏犵紒鈧崘鈹夸簻闊洤娴烽崝宥夋煟韫囨挸鏆炲ǎ鍥э躬閹瑩顢旈崟銊ヤ壕闁哄洨濮靛畷鏌ユ煙闁箑鏋撻柛瀣尭椤繈鎮℃惔銏㈠綆婵°倗濮烽崑鐐恒€冩繝鍥х畺闁靛繈鍊曟导鐘绘煏婢诡垰鑻弲?======        
        if (res) {          
          // 闂傚倸鍊搁崐宄懊归崶顒夋晪鐟滃繘骞戦姀銈呯疀妞ゆ棁妫勬惔濠囨⒑閻熼偊鍤熷┑顕€娼ч悾鐑藉蓟閵夛妇鍘遍梺鏂ユ櫅閸熶即鍩婇弴銏＄厱?text()
          let bodyText = '';
          try {
            bodyText = res.text();          } catch(e) {          }
          
          // 闂傚倸鍊搁崐宄懊归崶顒夋晪鐟滃繘骞戦姀銈呯疀妞ゆ棁妫勬惔濠囨⒑閻熼偊鍤熷┑顕€娼ч悾鐑藉蓟閵夛妇鍘遍梺鏂ユ櫅閸熶即鍩婇弴銏＄厱?json()
          let data = null;
          try {
            data = res.json();          } catch(e) {            // 闂傚倸鍊搁崐鎼佸磹閻戣姤鍊块柨鏇炲€哥粻鏍煕椤愶絾绀€缁炬儳娼￠弻鐔煎箚閻楀牜妫勭紒鐐劤椤兘寮婚弴銏犻唶婵犲灚鍔栫瑧闂備胶绮敮鎺楁倶濮樿泛桅闁告洦鍨扮粻锝夋煥濠靛棙锛嶆俊顐㈠缁绘稓鈧稒顭囬惌鎺旂磼閻樺磭澧い顐㈢箰鐓ゆい蹇撳椤斿洭鏌熼懝鐗堝涧缂佽尙鍎ら幈銊╁炊閳哄啰锛滈梺缁樺姦閸撴氨娆㈤懠顒傜＜濠㈣泛鏈弳顒傗偓娈垮枦鐏忔瑩骞戦崟顒傜懝妞ゆ牗绮屽鎶芥⒒娴ｇ顥忛柛瀣噽閹广垽宕熼鈧崶顒夋晪闁逞屽墮椤繐煤椤忓拋妫冨┑鐐村灱娴滎剟宕濋幖浣光拺闁告稑锕ュ畷灞矫瑰鍐煟闁绘侗鍣ｉ獮鎺楀箠閾忣偅顥堥柛鈹惧亾濡炪倖甯掔€氼剛绮?text
            if (bodyText) {
              try {
                data = JSON.parse(bodyText);              } catch(e2) {              }
            }
          }
          
          // ====== 濠电姷鏁告慨鐑藉极閸涘﹥鍙忓ù鍏兼綑閸ㄥ倿鏌ｉ幘宕囧哺闁哄鐗楃换娑㈠箣閻愯尙鍔伴梺绋款儐閹告悂锝炲┑瀣亗閹兼番鍨昏ぐ搴繆閵堝洤啸闁稿鐩畷顖烆敍濠婂嫬搴婂┑鐘绘涧椤戝懘鎮欐繝鍥ㄧ厪濠电偛鐏濋崝姘熆閻熸澘鏆ｆ慨濠冩そ閹筹繝濡堕崨鍛灪缁绘稑霉鐎ｎ偅鐝栨繛瀛樼矌椤牓鍩㈡惔銊ョ闁绘鏁搁崢鐘绘⒑閼姐倕校濞存粈绮欏畷婵囨償閿濆拋妫滈梺鑺ッˉ銏ｃ亹閹烘挻娅滈梺鍓插亽閸嬪懐绱為崼銉︾厽闊洦鎸剧粻锝夋煕濡や礁鈻曠€?======
          if (data && data.code === 1) {
            let qqNumber = this.loginForm.id.trim();
            let password = this.loginForm.pw;
            
            this.userInfo = {
              id: qqNumber + '@qq.com',
              nick: qqNumber,
              avatar: 'https://q1.qlogo.cn/g?b=qq&nk=' + qqNumber + '&s=100',
              money: 0,
              point: 0,
              power: 0,
              powerText: 'Normal',
              cookie: data.cookie || '',
              pw: password
            };
            
            this.isLoggedIn = true;
            this.loginForm.pw = '';
            this.saveLoginSession();
            	this.log('Operation status updated', '#34C759');
            
            this.fetchUserInfo();
          } else if (data) {
            	this.loginError = 'Login failed';
            this.log('Login failed: ' + this.loginError, '#FF3B30');
          } else {
            this.loginError = 'Login failed';
            	this.log('Operation status updated', '#FF3B30');
          }
          
        } else {
          this.loginError = 'Login failed';
        }
        
      } catch(e) {
        // Promise reject 闂傚倸鍊搁崐宄懊归崶褏鏆﹂柛顭戝亝閸欏繒鈧箍鍎遍ˇ顖滅矆鐎ｎ偁浜滈柟浼存涧娴滄劙鏌涚€ｎ偅灏い顓滃姂瀹曘劑顢涘鎰簥缂傚倸鍊搁崐鐑芥倿閿曞倵鈧箓宕堕妸锔界彿闂佹眹鍨归幉锟犳偂?        this.loginError = 'Login failed';
        this.log('catch: ' + (e.message || e), '#FF3B30');
        this.log('stack unavailable', '#FF3B30');
      }
      
      this.loginLoading = false;
    },

    /** 闂傚倸鍊搁崐鎼佸磹閻戣姤鍤勯柛鎾茬閸ㄦ繃銇勯弽顐粶缂佲偓婢跺绻嗛柕鍫濇噺閸ｅ湱绱掗悩闈涒枅闁哄瞼鍠栭獮鎴﹀箛闂堟稒顔勯梻浣告啞娣囨椽锝炴径鎰﹂柛鏇ㄥ灠閸楄櫕淇婇妶鍌氫壕婵炲瓨绮撶粻鏍ь潖濞差亜浼犻柛鏇ㄥ枛椤忣參姊虹涵鍛彧闁挎洏鍨归悾宄懊洪鍕姦濡炪倖甯婇梽宥嗙濠婂牊鐓欓柣鎴灻悘銉︺亜韫囧﹥娅囩紒杈ㄥ浮閸┾偓妞ゆ帒瀚粈瀣亜閺嶃劎銆掗柛娆忓濡懘顢曢姀鈥愁槱闂佸憡鍨归幊鎾烩€﹂崶顒€绠涙い鎾寸矆缁ㄥ妫呴銏℃悙妞ゆ垵鎳橀幃姗€顢氶埀顒勫蓟閻旂厧鐭楀璺侯儏閳ь剚鍔欓弻鐔碱敊閵娿儲鎼愰梺鍗炴喘閺岋綁寮崶銉㈠亾閳ь剟鏌℃担鍝バょ紒杈ㄦ崌瀹曟帒鈻庨幇顔哄仒濠碉紕鍋涢悺銊╁箖閸岀偛绠栭柣鎴ｆ鍞梺鍐叉惈閿曘儵寮查鍫熲拺闁圭娴风粻鎾淬亜閿旇鐏︽鐐村灴閹虫粓鎮欓柅娑氱泿闂備浇顫夐崕鎶筋敋椤撱垹鐓濋柟鍓х帛閻撴洟鎮楅敐搴′簼閻忓浚鍙冮幗鍫曟晲婢跺鍘遍棅顐㈡处濞叉牜鏁懜鐐逛簻閹兼番鍨诲ú瀛樻叏婵犲啯銇濇俊顐㈠暙閳藉顫濋澶嬫瘒濠电姷顣藉Σ鍛村磻閹烘鐭楅柛鎰电厛閸ゆ洟鏌曟繛鐐珕闁绘帟鍋愰埀顒€绠嶉崕鍗炍涘☉銏犵煑?*/
    doLogout() {
      this.showLogoutModal = true;
    },

    fetchUserInfo() {
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.userInfo.cookie) return;
      
      this.log('Operation status updated', '#8e8e93');
      
      this.bridgeModule.Fetch.fetch(
        AUTH_GET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: this.userInfo.cookie }),
          timeout: 10,
          verifySSL: false
        }
      ).then(res => {
        let result = null;
        try { result = res.json(); } catch(e) {
          try { result = JSON.parse(res.text()); } catch(e2) {}
        }
        
        this.log('User info response received', '#8e8e93');
        
        if (result && result.code === 1 && result.data) {
          let d = result.data;
          
          this.userInfo.nick = d.nick || this.userInfo.nick;
          this.userInfo.id = d.id || this.userInfo.id;
          this.userInfo.money = d.money !== undefined ? d.money : this.userInfo.money;
          this.userInfo.point = d.point !== undefined ? d.point : this.userInfo.point;
          this.userInfo.power = d.power !== undefined ? d.power : this.userInfo.power;
          this.userInfo.powerText = ['Normal', 'Admin'][parseInt(this.userInfo.power)] || 'Normal';
          
          // 濠电姷鏁告慨鐑藉极閸涘﹥鍙忓ù鍏兼綑閸ㄥ倸鈹戦崒婊庣劸闁哄嫨鍎甸弻鈥崇暤椤旇偐鐏遍柛鏂垮槻閳规垿鎮欓崣澶樻！闂佸湱顭堥幗婊勭珶閺囥垹绠伴幖娣灩瀵灝鈹戦埥鍡楃仩闁诲繑绻堥幃锟犲箛閻楀牏鍘搁梺鍛婄矆缁€浣规櫠椤栫偞鐓欏〒姘仢婵″吋銇勯锝囩煉鐎规洖宕—鍐礈瑜庨弲濂告⒒閸屾瑧顦﹂柟鑺ョ矋閹便劑鎮介崨濠冩珖闂侀潧绻堥崐鏇㈡嫅閻斿摜绠鹃柟瀵稿仧閻矂鏌ｉ妶鍌氫壕闂傚倷娴囬～澶婄暦濡　鏋栨繛鎴欏灩閻掑姊洪鈧粔鐢稿煕閹达箑绾ч柣鎰緲瀹撳棙淇婇崜褍鍘撮柡灞剧⊕缁绘繈宕橀鍡欐殼婵＄偑鍊栧ú鈺冪礊娴ｈ倽娑㈠礃閵娿垺顫嶉梺鍛婎殘閸嬬偤宕愰鐐粹拻濞达絽鎲￠崯鐐层€掑顓ф疁鐎规洩绲鹃幆鏃堝煡閸℃瑥濮洪梻浣筋潐閸庡吋鎱ㄩ妶澶婄厱闁硅揪闄勯埛鎺楁煕椤愶絿顣叉繛鍛川缁辨帗鎷呴崫鍕箣闂佸搫鏈惄顖氼嚕椤掑倹宕夐柕濞у苯鏁介梻鍌欒兌閹虫挾绮诲澶婂瀭濞寸姴顑囧畵渚€鎮楅敐搴℃灍闁哄懏绻堥弻宥堫檨闁告挾鍠栭獮鍐ㄢ枎閹邦喚鐦堥梺鎼炲劘閸斿酣宕㈡禒瀣拺鐟滅増甯掓禍浼存煕閹惧鈯曠紒鍌涘笒閳藉濮€閿涘嫬骞楅梻浣瑰缁诲倿藝椤曗偓楠炲銈ｉ崘鈺冨幐闁诲繒鍋犻褎淇婃總鍛婄厓闁芥ê顦藉Σ鎼佹懚閿濆鐓曟い顓熷灥濞呮ê霉閻撳骸鏆ｆ慨濠勭帛閹峰懐绮电€ｎ亝鐣伴梻浣稿閻撳牓宕归崘娴嬫瀻闁靛繒濯鈺傘亜閹烘垵鈧懓鈻撻幆褉鏀芥い鏃€鏋绘笟娑㈡煕韫囨棑鑰跨€殿喖鎲￠幆鏃堝Ω閿旀儳骞嶉梺璇叉捣閺佹悂鈥﹂崼鐔侯浄闁挎梻鏅粻楣冩煕椤愵偄浜濋柡鍡欏泛濠电姷鏁告慨鐑藉极閸涘﹥鍙忓ù鍏兼綑閸ㄥ倸鈹戦崒婊庣劸闁哄嫨鍎甸弻鈥崇暤椤旇偐鐏遍柛鏂垮槻閳规垿鎮欓崣澶樻！闂佸湱顭堥幗婊勭珶閺囥垹绠伴幖杈剧悼椤旀洟姊虹化鏇炲⒉闁荤噦绠撻幃鐢稿箥?
          if (d.avatar) {
            this.userInfo.avatar = d.avatar;
          } else {
            let qq = String(d.id || this.userInfo.id).replace('@qq.com', '');
            if (qq && /^\d+$/.test(qq)) {
              this.userInfo.avatar = 'https://q1.qlogo.cn/g?b=qq&nk=' + qq + '&s=100';
            }
          }
          
          this.saveLoginSession();
          this.log('User info updated: ' + this.userInfo.nick, '#34C759');
        } else {
          	this.log('Operation status updated', '#FF9500');
        }
      }).catch(err => {
        this.log('User info update failed: ' + err, '#FF9500');
      });
    },

    /** 缂傚倸鍊搁崐鎼佸磹閻戣姤鍤勯柛顐ｆ礃閹偤骞栧ǎ顒€濡奸柣顓燁殜楠炴牕菐椤掆偓婵¤偐绱掗幇顓ф畷缂佺粯鐩獮瀣枎韫囨洖濮堕梻浣芥〃缁€浣该洪妶澶婄厴闁硅揪闄勯崑鎰偓瑙勬礀濞村倿寮抽敓鐘斥拺缂備焦锚缁楁帗銇勯鐘插幋鐎殿喛顕ч濂稿醇椤愶綆鈧洭姊绘担鍛婂暈闁规悂绠栧畷鐗堟償閵婏箑浠奸悗鐟板婢瑰寮告惔銊︾厵闁诡垎鍛喖闂佺瀵掓禍顏堝蓟閿濆鍋勯柛婵勫劜閸Ｑ囨煟鎼淬垹鍝洪柡鈧潏鈺冪焿闁圭儤顨忛弫瀣煃瑜滈崜鐔肩嵁?*/
    executeLogout() {
      this.isLoggedIn = false;
      this.userInfo = {
        id: '', nick: '', avatar: '',
        money: 0, point: 0, power: 0,
        powerText: 'Normal',
      };
      this.loginForm = { id: '', pw: '' };
      this.showLogoutModal = false;
      this.clearLoginSession();
      	this.log('Operation status updated', '#FF9500');
    },

    // ==========================================
    // 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偛顦甸弫鎾绘偐椤愮喎浜鹃柨鏇炲€搁悙濠冦亜閹哄棗浜剧紓浣瑰姈椤ㄥ﹪寮婚悢鍏肩劷闁挎洍鍋撳褔绠栭弻銈夊级鐠恒劋铏庨梺闈涙鐢帡锝炲┑瀣櫜闁告侗鍓欓ˉ姘舵⒑鐠囨彃顒㈡い鏃€鐗犲畷鎶筋敋閳ь剙鐣峰鍐ｆ闁靛繒濮烽悿鍛存⒑閸︻叀妾搁柛鐘崇墱缁牏鈧綆鍋佹禍婊堟煙閻愵剚缍戞い銉﹀哺閺屾稓鈧綆鍋呯亸鎵磼缂佹绠炵€规洖鐖兼俊姝岊槻鐎殿喛娅曠换婵嬫偨闂堟稐娌梺鎼炲妼閻栧ジ鍨鹃敃鍌氱倞闁靛闄勯悵鐑芥⒑閸濆嫬鏆欓柛濠呭吹婢规洟鎳栭埡鍐紳婵炶揪绲介～鏍敂閸繀绱堕梺缁樺灦閿曗晛鈻撴禒瀣厽闁归偊鍘界紞鎴濃攽椤旇偐澧﹂柡宀€鍠庨悾锟犳偋閸繃顏℃俊鐐€ф俊鍥ㄦ櫠濡ゅ懎绠氶柡鍐ㄧ墛閺呮煡鏌涢埄鍐炬畷闁诲繆鍋撻梻鍌氬€搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偛顦甸弫鎾绘偐閸愯弓鐢婚梻浣瑰濞叉牠宕愯ぐ鎺戠柧婵犻潧娲㈡禍婊堟煙閹佃櫕娅呴柍褜鍓氶悧鐘绘晲?    // ==========================================

    checkAll() {
      if (!this.bridgeReady) return;
      try {
        let status = this.shell.getSystemStatus();
        let screenStr = 'Unknown';
        let rotationStr = 'Unknown';
        try {
          let size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            let w = Number(size.width) || 0;
            let h = Number(size.height) || 0;
            let r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              let t = w; w = h; h = t;
            }
            screenStr = String(w) + ' x ' + String(h);
          }
          if (size && size.rotation !== undefined && size.rotation !== null && size.rotation !== '') {
            rotationStr = String(size.rotation) + ' deg';
          }
        } catch(e) {}
        this.screenInfo = screenStr;
        this.screenRotation = rotationStr;

        try {
          let checkAdb = this.shell.exec(`ls ${this.adbFilePath}`);
          let out = (typeof checkAdb === 'object' ? checkAdb.output : checkAdb) || "";
          this.adbState = out.indexOf('No such file') === -1 && out.trim() !== '';
        } catch(e) {
          this.adbState = false;
        }

        if (status) {
          this.audioDriver = { ready: !!status.audioReady, name: status.audioName || 'Unknown' };
          this.videoDriver = { ready: !!status.videoReady, name: status.videoName || 'Unknown' };
          this.btQuality = typeof status.btQuality === 'number' ? status.btQuality : -1;
          this.btProcess = this.btQuality >= 0 ? 'Running' : 'Not running';
        }
      } catch (e) {
        	this.log('Operation status updated', '#FF3B30');
      }
    },

    selectNav(i) {
      this.activeNav = i;
      if (i === 2) {
        this.$nextTick(() => this.scrollLogToBottom());
      } else if (i === 3 && this.updateStep === 'idle') {
        this.checkUpdate();
      } else if (i === 4) {
        this.loadDbList();
      }
    },

    loadDbList() {
      if (!this.Dbase || typeof this.Dbase.list !== 'function') {
        	this.log('Operation status updated', '#FF3B30');
        return;
      }
      try {
        let list = this.Dbase.list();
        if (Array.isArray(list)) {
          this.dbFiles = list.sort();
        }
      } catch(e) {
        	this.log('Operation status updated', '#FF3B30');
      }
    },

    confirmDeleteDb(dbName) {
      this.dbToDelete = dbName;
      this.showDbDeleteModal = true;
    },

    executeDeleteDb() {
      if (!this.Dbase || !this.dbToDelete) return;
      try {
        this.Dbase.remove(this.dbToDelete);
        this.log('Database deleted: ' + this.dbToDelete, '#FF9500');
        this.showDbDeleteModal = false;
        this.dbToDelete = '';
        this.loadDbList();
      } catch(e) {
        	this.log('Operation status updated', '#FF3B30');
      }
    },

    loadAdaptationConfigs() {
      if (!this.Dbase) return;
      try {
        let configs = this.Dbase.read('sys_adaptation_configs');
        let oldP5 = this.Dbase.read('sys_p5_video');
        if (oldP5 !== undefined && oldP5 !== null) {
          if (!configs || typeof configs !== 'object') configs = {};
          configs.p5VideoCoords = !!oldP5;
          this.Dbase.write('sys_adaptation_configs', configs);
          this.Dbase.write('sys_p5_video', null);
        }
        if (configs && typeof configs === 'object') {
          this.adaptationConfigs = Object.assign({}, this.adaptationConfigs, configs);
        }
        let v = this.adaptationConfigs.desktopLyricOffsetSeconds;
        if (v === undefined || v === null || v === '') {
          this.adaptationConfigs.desktopLyricOffsetSeconds = -1.1;
        } else if (typeof v !== 'number') {
          let n = parseFloat(String(v));
          this.adaptationConfigs.desktopLyricOffsetSeconds = isNaN(n) ? -1.1 : n;
        }

        let secret = this.adaptationConfigs.desktopEntrySecret;
        this.adaptationConfigs.desktopEntrySecret = this.normalizeDesktopEntrySecret(secret, '1999');

        this.adaptationConfigs.pageTestSecretEnabled = !!this.adaptationConfigs.pageTestSecretEnabled;
        this.adaptationConfigs.disableSystemWhitelist = !!this.adaptationConfigs.disableSystemWhitelist;
        this.adaptationConfigs.useDesktopImageBackground = !!this.adaptationConfigs.useDesktopImageBackground;
        this.adaptationConfigs.desktopBackgroundImagePath = String(this.adaptationConfigs.desktopBackgroundImagePath || '').replace(/^file:\/\//, '');
      } catch(e) {}
    },

    selectDesktopBackgroundImage() {
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (!falcon || typeof falcon.navTo !== 'function' || typeof falcon.on !== 'function' || typeof falcon.off !== 'function') return;
      if (this._selectingDesktopBgImage) return;

      var self = this;
      this._selectingDesktopBgImage = true;
      try {
        falcon.navTo('tools_gallery', { from: 'tools_settings' });
        var handler = function(e) {
          self._selectingDesktopBgImage = false;
          try { falcon.off('tools_gallery', handler); } catch(err) {}

          var p = '';
          if (e && typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          p = String(p || '').replace(/^file:\/\//, '');
          if (!p) return;

          self.adaptationConfigs.desktopBackgroundImagePath = p;
          if (self.Dbase) {
            try { self.Dbase.write('sys_adaptation_configs', self.adaptationConfigs); } catch(writeErr) {}
          }
          // Removed corrupted text literal during cleanup.
        };
        falcon.on('tools_gallery', handler);
      } catch(e) {
        this._selectingDesktopBgImage = false;
      }
    },

    toggleAdaptationConfig(key, label) {
      if (!this.adaptationConfigs.hasOwnProperty(key)) return;
      this.adaptationConfigs[key] = !this.adaptationConfigs[key];
      if (this.Dbase) {
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      }
      this.log(label + ': ' + (this.adaptationConfigs[key] ? 'enabled' : 'disabled'), '#34C759');
    },

    loadBtStartupQuality() {
      if (!this.Dbase) return;
      try {
        let saved = this.Dbase.read('sys_bt_quality_startup');
        if (saved === undefined || saved === null || saved === '') {
          this.btStartupQuality = null;
          return;
        }
        let level = parseInt(saved, 10);
        this.btStartupQuality = isNaN(level) || level < 0 ? null : level;
      } catch(e) {}
    },

    saveBtStartupQuality(level) {
      this.btStartupQuality = typeof level === 'number' && level >= 0 ? level : null;
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_bt_quality_startup', this.btStartupQuality);
      } catch(e) {}
    },

    escapeShellDoubleQuoted(text) {
      return String(text)
        // Removed corrupted text literal during cleanup.
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    rebuildSkipLoginSh() {
      if (!this.shell) return;

      let lines = [];

      if (this.adaptationConfigs.disableSystemWhitelist) {
        lines.push('mount --bind /userdisk/myhosts /etc/hosts');
      }

      if (this.adbState) {
        lines.push(`touch ${this.adbFilePath}`);
      }

      if (typeof this.btStartupQuality === 'number' && this.btStartupQuality >= 0) {
        lines.push('mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom');
        lines.push('umount /usr/bin/bluealsa 2>/dev/null');
        lines.push('cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null');
        lines.push('chmod 755 /data/local/bluealsa_custom/bluealsa_orig');
        lines.push(`printf "%s\\n%s\\n" "#!/bin/sh" "exec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=${this.btStartupQuality}" > /data/local/bluealsa_custom/bluealsa_proxy`);
        lines.push('chmod 755 /data/local/bluealsa_custom/bluealsa_proxy');
        lines.push('mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa');
        lines.push('killall -9 bluealsa bluealsa_orig 2>/dev/null');
      }

      if (lines.length === 0) {
        try {
          this.shell.exec(`sh -c 'rm -f /userdisk/skip_re/skip_login.sh'`);
        } catch(e) {}
        return;
      }

      let escapedLines = lines.map(line => this.escapeShellDoubleQuoted(line));

      this.shell.exec(`sh -c 'mkdir -p /userdisk/skip_re && echo "${escapedLines[0]}" > /userdisk/skip_re/skip_login.sh'`);

      for (let i = 1; i < escapedLines.length; i++) {
        this.shell.exec(`sh -c 'echo "${escapedLines[i]}" >> /userdisk/skip_re/skip_login.sh'`);
      }

      this.shell.exec(`sh -c 'chmod +x /userdisk/skip_re/skip_login.sh'`);
    },

    toggleDisableSystemWhitelist() {
      if (!this.shell) {
        	this.log('Operation status updated', '#FF3B30');
        return;
      }

      let nextState = !this.adaptationConfigs.disableSystemWhitelist;
      this.adaptationConfigs.disableSystemWhitelist = nextState;

      try {
        if (nextState) {
          this.log('Operation status updated', '#007aff');

          this.shell.exec(
            "sh -c 'cp /etc/hosts /userdisk/myhosts; grep -q api-overmind.youdao.com /userdisk/myhosts || echo 127.0.0.1 api-overmind.youdao.com >> /userdisk/myhosts; mount --bind /userdisk/myhosts /etc/hosts'"
          );



          this.rebuildSkipLoginSh();
          	this.log('Operation status updated', '#34C759');
        } else {
          this.log('Operation status updated', '#007aff');
          try {
            this.shell.exec(`sh -c 'umount /etc/hosts || umount -l /etc/hosts'`);
          } catch(e) {}
          this.rebuildSkipLoginSh();
          	this.log('Operation status updated', '#FF9500');
        }

        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
      } catch (e) {
        this.adaptationConfigs.disableSystemWhitelist = !nextState;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(err) {}
        }
        this.log('Operation failed: ' + (e && e.message ? e.message : e), '#FF3B30');
      }
    },

    toggleAdb() {
      if (!this.bridgeReady || !this.shell) return;
      let nextState = !this.adbState;
      this.adbState = nextState;

      try {
        if (nextState) {
          this.shell.exec(`touch ${this.adbFilePath}`);
          this.rebuildSkipLoginSh();
          	this.log('Operation status updated', '#34C759');
        } else {
          this.shell.exec(`rm -f ${this.adbFilePath}`);
          this.rebuildSkipLoginSh();
          	this.log('Operation status updated', '#FF9500');
        }
      } catch (e) {
        this.adbState = !nextState;
        this.log('Operation failed: ' + (e && e.message ? e.message : e), '#FF3B30');
      }

      setTimeout(() => this.checkAll(), 300);
    },

    isNewerVersion(latest, current) {
      let a = latest.replace(/[^\d.]/g, '').split('.');
      let b = current.replace(/[^\d.]/g, '').split('.');
      let len = Math.max(a.length, b.length);
      for (let i = 0; i < len; i++) {
        let numA = parseInt(a[i] || 0, 10);
        let numB = parseInt(b[i] || 0, 10);
        if (numA > numB) return true;
        if (numA < numB) return false;
      }
      return false;
    },

    async checkUpdate() {
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        	this.log('Operation status updated', '#FF3B30');
        return;
      }
      this.updateStep = 'checking';
      this.log('Operation status updated', '#007aff');
      
      try {
        const res = await this.bridgeModule.Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 });
        if (res && res.ok) {
          let jsonStr = res.body || res.data;
          if (!jsonStr && typeof res.text === 'function') jsonStr = await res.text();
          let json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
          if (json && json.version) {
            this.latestVersion = json.version;
            if (this.isNewerVersion(this.latestVersion, this.currentVersion)) {
              this.updateStep = 'found';
              this.log('Operation status updated', '#34C759');
            } else {
              this.updateStep = 'latest';
              	this.log('Operation status updated', '#34C759');
            }
          }
        } else {
          this.updateStep = 'idle';
          	this.log('Operation status updated', '#FF3B30');
        }

        const logRes = await this.bridgeModule.Fetch.fetch(APP_VERSION_INFO_URL, { method: 'GET', timeout: 5000 });
        if (logRes && logRes.ok) {
          let text = logRes.body || logRes.data;
          if (!text && typeof logRes.text === 'function') text = await logRes.text();
          if (text) this.parseChangelog(text);
        }
      } catch (e) {
        this.updateStep = 'idle';
        this.log('Operation failed: ' + e.message, '#FF3B30');
      }
    },

    parseChangelog(text) {
      if (!text || typeof text !== 'string') return;
      let blocks = [];
      let lines = text.split(/\r?\n/);
      let currentBlock = null;
      for (let i = 0; i < lines.length; i++) {
        let line = lines[i].trim();
        if (!line) continue;
        if (line.match(/^#\s*v/i)) {
          if (currentBlock) blocks.push(currentBlock);
          currentBlock = { version: line.replace(/^#\s*/, ''), lines: [] };
        } else {
          if (!currentBlock) currentBlock = { version: 'Changelog', lines: [] };
          currentBlock.lines.push(line);
        }
      }
      if (currentBlock) blocks.push(currentBlock);
      this.changelogList = blocks;
    },

    startDownload() {
      if (!this.shell) return;
      const fileName = `loli_v${this.latestVersion}.amr`;
      const downloadUrl = createAppDownloadUrl(fileName);
      this.downloadSavedPath = `/userdisk/Favorite/${fileName}`;
      this.updateStep = 'downloading';
      this.updateProgress = 0;
      this.log('Operation status updated', '#007aff');

      this.updateTimer = setInterval(() => { 
        if (this.updateProgress < 95) this.updateProgress += 2; 
      }, 100);

      if (this.bridgeModule && this.bridgeModule.Fetch && typeof this.bridgeModule.Fetch.downloadFile === 'function') {
        this.dlHandle = this.bridgeModule.Fetch.downloadFile(downloadUrl, this.downloadSavedPath, { timeout: 600 });
        this.startDlPoll(fileName);
        return;
      }

      this.startShellDownload(downloadUrl, fileName);
    },

    startInstall() {
      if (!this.shell) return;
      this.updateStep = 'installing';
      this.log('Operation status updated', '#FF9500');
      try {
        if (typeof this.shell.execAsync === 'function') {
          this.shell.execAsync(`miniapp_cli install "${this.downloadSavedPath}"`);
        } else {
          this.shell.exec(`miniapp_cli install "${this.downloadSavedPath}" > /dev/null 2>&1 &`);
        }
      } catch(e) { 
        this.updateStep = 'ready'; 
        	this.log('Operation status updated', '#FF3B30');
      }
    },
    startShellDownload(downloadUrl, fileName) {
      const cmd = `curl -k -L "${downloadUrl}" -o "${this.downloadSavedPath}"`;

      if (typeof this.shell.execAsync === 'function') {
        setTimeout(async () => {
          try {
            await this.shell.execAsync(`rm -f "${this.downloadSavedPath}"`);
            await this.shell.execAsync(cmd);
            const check = await this.shell.execAsync(`ls -l "${this.downloadSavedPath}"`);
            const out = (typeof check === 'object' ? check.output : check) || "";
            this.finishDownloadByCheck(out.indexOf(fileName) !== -1);
          } catch (e) {
            this.finishDownloadByCheck(false);
          }
        }, 0);
        return;
      }

      try { this.shell.exec(`rm -f "${this.downloadSavedPath}"`); } catch (e) {}
      try {
        const res = this.shell.exec(`sh -c 'curl -k -L "${this.escapeShellDoubleQuoted(downloadUrl)}" -o "${this.escapeShellDoubleQuoted(this.downloadSavedPath)}" >/dev/null 2>&1 & echo $!'`);
        const pid = ((typeof res === 'object' ? res.output : res) || '').trim();
        if (!pid) throw new Error('no pid');
        this.dlShellPid = pid;
        this.startShellDlPoll(fileName);
      } catch (e2) {
        this.finishDownloadByCheck(false);
      }
    },
    startDlPoll(fileName) {
      this.stopDlPoll();
      this.dlPollTimer = setInterval(() => {
        if (!this.dlHandle) {
          this.stopDlPoll();
          return;
        }
        let events = [];
        try {
          events = this.dlHandle.poll();
        } catch (e) {
          this.finishDownloadByCheck(false);
          return;
        }
        let done = false;
        let hasErr = false;
        for (let i = 0; i < events.length; i++) {
          const event = events[i];
          if (event.type === 'progress' && event.total > 0) {
            this.updateProgress = Math.round((event.downloaded / event.total) * 100);
          } else if (event.type === 'done') {
            done = true;
          } else if (event.type === 'error') {
            done = true;
            hasErr = true;
          }
        }
        if (this.dlHandle.isFinished()) done = true;
        if (!done) return;

        if (this.dlHandle) {
          try { this.dlHandle.destroy(); } catch (e2) {}
          this.dlHandle = null;
        }
        this.stopDlPoll();
        this.finishDownloadByCheck(!hasErr);
      }, 200);
    },
    startShellDlPoll(fileName) {
      this.stopDlPoll();
      this.dlPollTimer = setInterval(() => {
        if (!this.dlShellPid) {
          this.stopDlPoll();
          return;
        }
        let running = '0';
        try {
          const check = this.shell.exec(`sh -c "kill -0 ${this.dlShellPid} 2>/dev/null && echo 1 || echo 0"`);
          running = ((typeof check === 'object' ? check.output : check) || '').trim();
        } catch (e) {}
        if (running === '1') return;

        let out = '';
        try {
          const check = this.shell.exec(`ls -l "${this.downloadSavedPath}"`);
          out = (typeof check === 'object' ? check.output : check) || "";
        } catch (e2) {}
        this.stopDlPoll();
        this.finishDownloadByCheck(out.indexOf(fileName) !== -1);
      }, 500);
    },
    stopDlPoll() {
      if (this.dlPollTimer) clearInterval(this.dlPollTimer);
      this.dlPollTimer = null;
      this.dlShellPid = '';
    },
    finishDownloadByCheck(ok) {
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = null;
      this.stopDlPoll();
      if (ok) {
        this.updateProgress = 100;
        this.updateStep = 'ready';
        	this.log('Operation status updated', '#34C759');
      } else {
        this.updateStep = 'found';
        	this.log('Operation status updated', '#FF3B30');
      }
    },
    escapeShellDoubleQuoted(text) {
      return String(text)
        // Removed corrupted text literal during cleanup.
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    setBtQuality(level) {
      if (!this.bridgeReady || this.btBusy) return;
      this.btBusy = true;
      this.log('Operation status updated', '#007aff');
      this.shell.setBtQuality(level);
      setTimeout(() => {
        this.checkAll();
        if (this.btQuality === level) {
          this.saveBtStartupQuality(level);
          this.rebuildSkipLoginSh();
          this.log('Operation status updated', '#34C759');
        } else {
          	this.log('Operation status updated', '#FF3B30');
        }
        this.btBusy = false;
      }, 1200);
    },

    reloadDriver(type, title) {
      if (!this.bridgeReady) return;
      this.log('Operation status updated', '#FF9500');
      let res = this.shell.reloadDriver(type);
      setTimeout(() => {
        this.checkAll();
        this.log('Operation status updated', '#34C759');
      }, 1500);
    },

    log(msg, color) {
      let now = new Date();
      let timeStr = String(now.getHours()).padStart(2, '0') + ':' + 
                    String(now.getMinutes()).padStart(2, '0') + ':' + 
                    String(now.getSeconds()).padStart(2, '0');
      this.logs.push({ msg, color: color || '#8e8e93', time: timeStr });
      if (this.logs.length > 100) this.logs.splice(0, this.logs.length - 100);
      this.$nextTick(() => this.scrollLogToBottom());
    },

    formatSeconds(v) {
      let n = typeof v === 'number' ? v : parseFloat(String(v));
      if (isNaN(n)) n = -1.1;
      if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n)) + 's';
      return String(n) + 's';
    },

    normalizeDesktopEntrySecret(input, fallback) {
      let secret = String(input === undefined || input === null ? '' : input)
        .replace(/[^0-9]/g, '')
        .substring(0, 12);

      // 濠电姷鏁告慨鐑藉极閸涘﹥鍙忓ù鍏兼綑閸ㄥ倸鈹戦崒婊庣劸闁哄嫨鍎甸弻鈥愁吋鎼粹€崇闂佺瀛╅〃鍡涘Φ閸曨垰妫橀柛顭戝枓閹稿啰绱撴担鎻掍壕婵犵數濮村ú锕傛偂閺囩喓绠鹃柟瀵稿仧閹冲嫮绱撳鍡楃伌闁哄矉绱曢埀顒婄岛閺呮繄绮ｉ弮鍫熺厸閻忕偟顭堟晶鑼偓鍨緲鐎氼參骞嗛弮鍫濐潊妞ゎ偒鍏橀崑鎾寸節閸ャ劉鎷洪梺闈╁瘜閸樿棄鈻嶉弴銏＄厱闁绘ê纾晶鐢碘偓娈垮枛椤攱淇婇崼鏇炲耿婵炲棙鎸婚宥呪攽閻橆喖鐏辨繛澶嬬洴钘濋梺顒€绉甸崕搴ㄥ箹濞ｎ剙鐏紒鈾€鍋撴繝鐢靛仜閻楀棝鎮樺┑瀣嚑闁瑰墽绮悡娑㈡煕濞戝崬鐏犵€涙繈姊烘导娆戞偧闁稿繑蓱閹便劑鍩€椤掑嫭鐓ユ繛鎴灻顐︽煟閿曗偓閻楀棝鍩為幋锔绘晩闁哄倶鍊撶欢鐢告⒑閸涘鎴濈暦濮椻偓婵＄敻骞囬弶璺吅闂佹寧妫佽闁归攱妞藉娲川婵犲嫧妲堥梺鎸庢磸閸庤櫕绂嶉幖渚囨晣闁绘鏁搁敍婊勭節閵忥絾纭炬い鎴濇娴滄悂鏁傛慨鎰盎?0闂傚倸鍊搁崐鎼佸磹閻戣姤鍊块柨鏃堟暜閸嬫挾绮☉妯诲櫧闁活厽鐟╅弻鐔兼倻濡儵鎷婚梺娲诲幗閻熲晠寮婚悢琛″亾濞戞瑯鐒界紒鐘筹耿閺岋繝宕遍鐘垫殼闂佸搫鐭夌紞浣割嚕椤掑嫬绠伴幖娣灩閺嬫垿姊?"0" 濠电姷鏁告慨鐑藉极閹间礁纾块柟瀵稿Т缁躲倝鏌﹀Ο渚＆婵炲樊浜濋弲婊堟煟閹伴潧澧幖鏉戯躬濮婃椽宕ㄦ繝鍌毿曟繛瀛樼矋閻楃姴鐣烽幋锕€绠婚悹鍥ㄥ絻閻庮厼顪冮妶鍡楀Ё缂佸弶妞介獮蹇涘捶椤撶姷锛濇繛杈剧到婢瑰﹪宕曡箛鏂讳簻闁挎棁顕ч悘锔姐亜閵忊埄鎴犵紦閻ｅ瞼鐭欓柛顭戝枤閻涒晜淇婇悙顏勨偓鏍箰閻愵剚鍙忛柣銈庡灙閸?
      if (secret.length >= 2) {
        secret = secret.replace(/^0+/, '');
        if (!secret) secret = '0';
      }

      if (!secret && fallback !== undefined) return fallback;
      return secret;
    },

    async openKeyboard(mode) {
      let initText = '';
      if (mode === 'search') {
        initText = this.searchText;
      } else if (mode === 'loginId') {
        initText = this.loginForm.id;
      } else if (mode === 'loginPw') {
        initText = this.loginForm.pw;
      } else if (mode === 'desktopLyricOffset') {
        initText = String(this.adaptationConfigs.desktopLyricOffsetSeconds);
      } else if (mode === 'desktopEntrySecret') {
        initText = String(this.adaptationConfigs.desktopEntrySecret || '');
      }

      const input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'search') {
        this.searchText = String(input || '').trim();
        this.log('Search changed: ' + this.searchText, '#007aff');
        var raw = String(this.searchText || '').trim();
        if (/^admin[0-9]{1,20}$/.test(raw)) {
          var token = raw.replace(/^admin/, '');
          var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
          if (falcon && typeof falcon.navTo === 'function') {
            falcon.navTo('tools_admin', { token: token, from: 'tools_settings' });
          } else {
            	this.log('Operation status updated', '#FF3B30');
          }
        }
        if (this.activeNav === 1 && !this.developerUnlocked) {
          this.activeNav = 0;
        }
      } else if (mode === 'loginId') {
        this.loginForm.id = String(input || '').replace(/[^0-9]/g, '').substring(0, 11);
        this.loginError = 'Login failed';
      } else if (mode === 'loginPw') {
        this.loginForm.pw = String(input || '');
        this.loginError = 'Login failed';
      } else if (mode === 'desktopLyricOffset') {
        let raw = String(input || '').trim();
        let num = parseFloat(raw.replace(/[^0-9+\-\.]/g, ''));
        if (isNaN(num)) num = -1.1;
        if (num > 60) num = 60;
        if (num < -60) num = -60;
        this.adaptationConfigs.desktopLyricOffsetSeconds = num;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.log('Lyric offset updated: ' + this.formatSeconds(num), '#34C759');
      } else if (mode === 'desktopEntrySecret') {
        let secret = this.normalizeDesktopEntrySecret(input, '1999');
        this.adaptationConfigs.desktopEntrySecret = secret;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.log('Desktop entry secret updated: ' + this.adaptationConfigs.desktopEntrySecret, '#34C759');
      }
    },

    scrollLogToBottom() {
      if (this.activeNav !== 2) return;
      let ref = this.$refs.mainScroller;
      let lastRow = this.$refs['logRow' + (this.logs.length - 1)];
      if (ref && lastRow) {
        let el = Array.isArray(lastRow) ? lastRow[0] : lastRow;
        try { ref.scrollToElement(el, { animated: true }); } catch (e) {}
      }
    },

    clearLogs() {
      this.logs = [];
    }
  }
};
</script>

<style scoped>
.root {
  width: 100%;
  height: 100%;
  flex-direction: row;
  background-color: #000000;
}

/* ===== 闂傚倸鍊峰ù鍥敋瑜庨〃銉╁传閵壯咁槸婵犵數濮撮崑鍡涙倿娴犲鐓犲┑顔藉姇閳ь剚顨堟竟鏇㈡嚍閵夛箑寮垮┑鈽嗗灡鐎笛呮兜妤ｅ啯鐓熼柕鍫濐槺閻ｆ椽鏌＄仦鍓ф创妤犵偞锕㈤幊鐘筹紣濠靛棙鏆梻鍌欒兌椤牓顢栭崱娑樼濠电姵鑹剧粻顖炴煕濞戞瑦缍戠紒鈧崘鈹夸簻妞ゆ挾鍠庨悘锔姐亜閵夈儳效婵﹦绮幏鍛存惞楠炲簱鍋撴繝鍥ㄧ厸闁告侗鍠氬ú瀛橆殽閻愯宸ラ摶锝呫€掑鐓庣仩婵?===== */
.sidebar { width: 288px; height: 100%; }
.sidebar-content { padding: 18px; padding-right: 9px; }
.header-title { font-size: 25px; font-weight: bold; color: #ffffff; margin-bottom: 14px; }
.search-bar { flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 18px; padding: 9px 13px; margin-bottom: 14px; }
.search-icon { width: 14px; height: 14px; margin-right: 6px; }
.search-text { color: #8e8e93; font-size: 13px; }

/* ===== 闂傚倸鍊搁崐宄懊归崶褏鏆﹂柛顭戝亝閸欏繘鏌ｉ姀銏╃劸缂佲偓婢跺本鍠愰煫鍥ㄦ礀閸ㄦ繂鈹戦悩瀹犲缂佺媴缍侀弻銊モ攽閸℃娈ㄥ┑顔款潐椤ㄥ﹤顫忛搹鍦煋闁糕剝顨呴瀛樼箾閸喐鈷掗柣銉邯椤㈡ê鈽夊Ο鐟邦棜闂傚倸鍊搁崐鐑芥倿閿旈敮鍋撶粭娑樻噽閻瑩鏌熺€电袥闁稿鎸搁～婵嬫偂鎼粹檧鎷梻渚€娼уΛ妤呭磹閸︻厽宕叉繝闈涙－濞尖晜銇勯幘璺盒㈢€殿喛娅曠换婵嬫偨闂堟稐娌梺鎼炲妼閻栧ジ鍨鹃敃鍌氱倞闁靛闄勯悵宄扳攽閻愭潙鐏熼柛銊︽そ閹€斥槈閵忊€斥偓鍫曟煟閹邦剛鎽犻柣蹇ｅ櫍閺岋繝鍩€椤掍胶绡€婵﹩鍘鹃崢鎼佹⒑閸涘﹣绶遍柛姗€绠栧畷娲晲婢跺鍘靛銈嗘⒒閺咁偊鎯岄幒鏂哄亾鐟欏嫭绀€闁绘牕銈稿畷娲晸閻樿尙顦ㄩ梺缁樺姦閸?===== */
.account-card {
  background-color: #1c1c1e;
  border-radius: 18px;
  padding: 12px 14px;
  margin-bottom: 14px;
}
.account-card:active {
  background-color: #2c2c2e;
}
.account-row {
  flex-direction: row;
  align-items: center;
}
.account-avatar-placeholder {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  background-color: #39393d;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
}
.avatar-placeholder-text {
  font-size: 15px;
  color: #8e8e93;
  font-weight: bold;
}
.account-avatar {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  margin-right: 12px;
  object-fit: cover;
}
.account-info {
  flex: 1;
  justify-content: center;
}
.account-name {
  font-size: 14px;
  color: #ffffff;
  font-weight: 600;
}
.account-hint {
  font-size: 11px;
  color: #8e8e93;
  margin-top: 2px;
}

/* ===== 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偛顦甸弫鎾绘偐閸愯弓鐢婚梻渚€娼чˇ顐﹀疾濞戙垹纾奸柕濞炬櫆閻撴稓鈧箍鍎辨鎼佺嵁閺嶎厽鐓熼柕鍫濐槺閻ｆ椽鏌＄仦璇测偓婵嗙暦椤愶箑唯闁挎棁濮ら惁搴ㄦ⒒娴ｅ摜锛嶇紒顕呭灦瀵濡搁埡浣哄幋闂佺鎻梽鍕磻閹邦喒鍋撶憴鍕婵炴潙鍊垮鎶藉灳閺傘儲鏂€闂佹枼鏅涢崯銊︾閻樼粯鐓曢柡鍐ｅ亾闁搞劌鐏濋?===== */
.main-panel { flex: 1; height: 100%; }
.main-content { padding: 18px; padding-left: 9px; padding-bottom: 36px; }
.page { flex-direction: column; }
.section-title { font-size: 13px; color: #8e8e93; margin-left: 13px; margin-bottom: 7px; margin-top: 9px; }

/* ===== 闂傚倸鍊搁崐鎼佸磹閹间礁纾瑰瀣椤愪粙鏌ㄩ悢鍝勑㈢痪鎯ь煼閺屾稑鈽夐崡鐐插濠电偛鐨烽弲鐘诲蓟閺囩喓绠鹃柣鎰靛墯閻濇棃姊洪崫鍕靛剮缂佽埖宀稿濠氬即閵忕娀鍞跺┑鐘茬仛閸旀牜鐟х紓鍌欒兌閾忓酣宕㈤幖浣哥；闁瑰墽绮埛鎺懨归敐鍥ㄥ殌妞ゆ洘绮庣槐鎺斺偓锝庡亜閻忊晠鏌嶈閸撴岸宕欒ぐ鎺戠闁绘梻鍘ц繚闂佺鏈划宥団偓姘缁绘盯寮堕幋顓炲壉濡炪値鍋勭粔鐟邦潖濞差亜鎹舵い鎾跺仒婢规洘绻濋悽闈涗粶闁挎洦浜妴渚€骞樺鍕瀹曘劑顢欓幆褍绠炲┑锛勫亼閸娿倝宕㈡禒瀣瀭鐎规洖娲╂慨鍐裁归悩宸剱闁绘挻鐟﹂妵鍕籍閸ヨ泛娈悗瑙勬尭濡鍩為幋锕€鐒洪柛鎰ㄦ櫅閳ь剚鍔欓弻娑㈠煛閸愩劋娌梺璇″灡濡啴鐛鈧畷妤呭川椤撗勵棥?===== */
.card { background-color: #1c1c1e; border-radius: 22px; overflow: hidden; }
.item { flex-direction: row; align-items: center; padding: 14px 16px; }
.item:active { background-color: #2c2c2e; }
.icon-box { width: 28px; height: 28px; border-radius: 7px; align-items: center; justify-content: center; margin-right: 14px; }
.icon-img { width: 16px; height: 16px; }
.item-body { flex: 1; justify-content: center; }
.item-title { font-size: 14px; color: #ffffff; }
.item-subtitle { font-size: 11px; color: #8e8e93; margin-top: 3px; }
.divider { height: 1px; background-color: #222020; }
.arrow { font-size: 18px; color: #555555; margin-left: 9px; }
.status-text { font-size: 13px; color: #8e8e93; }
.adapt-input-box {
  min-width: 70px;
  padding-left: 10px;
  padding-right: 10px;
  height: 28px;
  border-radius: 8px;
  background-color: #2c2c2e;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.08);
}
.adapt-input-text { font-size: 13px; color: #d1d1d6; }
.mini-dot { width: 7px; height: 7px; border-radius: 3.5px; margin-left: 9px; }
.badge { background-color: #007aff; padding-top: 3px; padding-bottom: 3px; padding-left: 7px; padding-right: 7px; border-radius: 11px; }
.badge-text { font-size: 9px; color: #ffffff; font-weight: bold; }
.badge-orange { background-color: rgba(255, 149, 0, 0.2); padding-top: 3px; padding-bottom: 3px; padding-left: 7px; padding-right: 7px; border-radius: 11px; }
.badge-text-orange { font-size: 9px; color: #FF9500; font-weight: bold; }

/* ===== 闂傚倸鍊峰ù鍥敋瑜忛埀顒佺▓閺呯娀銆佸▎鎾冲唨妞ゆ挾鍋熼悰銉╂⒑閸︻厼鍔嬫い銊ユ噽婢规洘绻濆顓犲幍闂佸憡鎸嗛崨顓狀偧闂?Toggle ===== */
.toggle { width: 40px; height: 22px; border-radius: 11px; justify-content: center; padding: 2px; transition-property: background-color; transition-duration: 0.2s; }
.toggle-thumb { width: 18px; height: 18px; border-radius: 9px; background-color: #ffffff; transition-property: transform; transition-duration: 0.2s; }

/* ===== 闂傚倸鍊搁崐鎼佸磹妞嬪海鐭嗗〒姘ｅ亾妤犵偞鐗犻、鏇㈡晝閳ь剟鎮块鈧弻鏇熺箾閻愵剚鐝旂紒鐐劤濞尖€愁嚕閸洖閱囨慨姗嗗幗閻濇洟鎮楃憴鍕闁绘搫绻濆濠氭晸閻樿尙顦ㄩ梺闈浤涢崘鐐瘒缂傚倸鍊风拋鏌ュ磻閹剧粯鐓曢柍鈺佸幘閼测晜宕查柛鈩冪⊕閻撳繘鏌涢锝囩畺闁革綀顫夐妵鍕疀鐎ｎ亜濮﹂梺?===== */
.log-empty { padding: 27px; align-items: center; }
.log-empty-text { color: #8e8e93; font-size: 13px; }
.log-item { flex-direction: row; align-items: center; padding: 11px 16px; }
.log-time { font-size: 11px; color: #8e8e93; font-family: monospace; width: 58px; }
.log-dot { width: 5px; height: 5px; border-radius: 2.5px; margin-right: 9px; }
.log-msg { font-size: 13px; flex: 1; lines: 1; text-overflow: ellipsis; }

/* ===== 闂傚倸鍊搁崐椋庣矆娓氣偓楠炴牠顢曚綅閸ヮ剚鐒肩€广儱鎳愰敍鐔兼⒑閸︻厼顣兼繝銏★耿瀹曞綊宕掑☉鏍︾盎闂佸搫绉查崝宀勬倿瑜版帗鐓涢悗锝庝邯閸欏嫰鏌＄仦鐐缂佺姵绋撻埀顒婄秵娴滄牠宕戦幘璇插嵆闁靛繒濮烽、鍛存⒑鐟欏嫬鍔跺┑顔哄€濆畷鎰板垂椤愩倗顔曢梺鐟邦嚟閸庢劖瀵奸崱娑欑厵閺夊牓绠栧顕€鏌涚€ｎ亜鈧潡寮?===== */
.update-header { align-items: center; }
.app-brand { font-size: 28px; font-weight: bold; color: #D0B0FF; margin-top: 54px; margin-bottom: 8px; }
.app-version { font-size: 12px; color: #8e8e93; margin-bottom: 62px; }
.update-status { padding-top: 8px; padding-bottom: 8px; padding-left: 18px; padding-right: 18px; background-color: #1c1c1e; border-radius: 16px; }
.status-txt { font-size: 13px; color: #8e8e93; }
.update-btn { background-color: #2c2c2e; border-width: 1px; border-color: #48484a; border-style: solid; padding-top: 11px; padding-bottom: 11px; padding-left: 22px; padding-right: 22px; border-radius: 8px; box-shadow: 0px 4px 10px #000000; align-items: center; justify-content: center; }
.update-btn:active { background-color: #3a3a3c; }
.ready-btn { background-color: #34C759; border-color: #34C759; }
.ready-btn:active { background-color: #248a3d; }
.update-btn-txt { font-size: 12px; color: #d1d1d6; font-weight: bold; }
.update-progress-box { align-items: center; width: 260px; }
.progress-track { width: 260px; height: 6px; background-color: #2c2c2e; border-radius: 3px; margin-top: 10px; overflow: hidden; }
.progress-bar { height: 6px; background-color: #007aff; }
.blink { opacity: 0.7; }
.log-version-title { font-size: 15px; font-weight: bold; color: #ffffff; margin-bottom: 8px; }
.log-line { font-size: 13px; color: #8e8e93; margin-bottom: 4px; line-height: 18px; }

/* ===== 闂傚倸鍊峰ù鍥敋瑜忛埀顒佺▓閺呯娀銆佸▎鎾冲唨妞ゆ挾鍋熼悰銉╂⒑閸濆嫯鐧佺€广儱鐗冮崑鎾诲锤濡や讲鎷哄銈嗗坊閸嬫挾绱掓径灞炬毈鐎?===== */
.update-popup-overlay, .modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; }
.update-popup-card { width: 320px; background-color: #1c1c1e; border-radius: 20px; padding: 24px; align-items: center; border: 1px solid rgba(255, 255, 255, 0.1); }
.popup-title { color: #ffffff; font-size: 18px; font-weight: bold; margin-bottom: 12px; }
.popup-desc { color: #8e8e93; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 12px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #2c2c2e; color: #ffffff; margin-right: 10px; }
.btn-later:active { background-color: #3a3a3c; }
.btn-now { background-color: #34C759; color: #ffffff; margin-left: 10px; }
.btn-now:active { opacity: 0.8; }

/* ===== 闂傚倸鍊搁崐鎼佸磹瀹勬噴褰掑炊椤掍礁鍓銈嗗姧缁犳垿鐛姀銈嗙厓閺夌偞澹嗛崝宥嗐亜閺傚灝顏紒杈ㄦ崌瀹曟帒顫濋钘変壕闁告縿鍎抽惌鎾绘倵闂堟稒鎲搁柣顓熸崌閺岋綁濮€閵忊晝鍔告俊妤€鎳樺娲川婵犲啫顦╅梺鎼炲妽婢瑰棛鍒掗崼銉ョ＜闁绘劕顕崢鍗炩攽閻樼粯娑ч悗姘煎墴瀹曟繈濡舵径瀣幍闂佸憡鍔曞鍫曞窗濮椻偓閺屸€崇暆鐎ｎ剛袣缂備胶濮甸惄顖氼嚕閹绢喗鍊烽柣妤€鐗嗛悡鏇㈡⒒閸屾瑨鍏屾い顓炵墦椤㈡牠宕堕鈧壕濠氭煏閸繍妲哥紒鐘崇墱閹叉悂寮捄銊︽闂佽法鍠撴慨鐢稿磹婵犳碍鐓曢柍鈺佸枤濞堟洘銇勯幘铏仴婵﹦绮换婵囨償閳ヨ尙鐩庢繝鐢靛仜閻即宕归挊澶屾殾闁哄洨鍋熼弳锕傛煕閵夈垺娅囬柣鎺戙偢濮婃椽宕ㄦ繝鍐槱闂佹悶鍔戞禍鍫曞箖閳ユ枼妲堥柕蹇ョ磿閸橀亶鏌ｈ箛鏇炰粶濠⒀傜矙閸╁﹪寮撮悩鐢碉紲闁荤姴鎼幖顐ょ棯瑜旈弻鏇㈠炊瑜嶉顓炩攽閳ュ磭鍩ｇ€规洏鍔戦、姗€鎮㈤崜鎻掓櫔闂?===== */
.login-hero {
  align-items: center;
  padding-top: 20px;
  padding-bottom: 8px;
}
.login-logo-box {
  width: 52px;
  height: 52px;
  border-radius: 26px;
  background-color: #007aff;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
}
.login-logo-text {
  font-size: 24px;
  color: #ffffff;
}
.login-brand {
  font-size: 20px;
  font-weight: bold;
  color: #ffffff;
  margin-bottom: 4px;
}
.login-slogan {
  font-size: 12px;
  color: #8e8e93;
  margin-bottom: 8px;
}
.login-input-display {
  font-size: 14px;
  color: #555;
  max-width: 200px;
  lines: 1;
  text-overflow: ellipsis;
}
.login-error {
  font-size: 12px;
  color: #FF3B30;
  margin-top: 8px;
  margin-left: 16px;
}
.login-btn-item {
  padding: 13px 16px;
  align-items: center;
  justify-content: center;
  background-color: #007aff;
  border-radius: 22px;
}
.login-btn-item:active {
  opacity: 0.8;
}
.login-btn-text {
  font-size: 15px;
  color: #ffffff;
  font-weight: 600;
}
.login-footer-hint {
  font-size: 11px;
  color: #555;
  text-align: center;
  margin-top: 14px;
}
.profile-avatar-lg {
  width: 52px;
  height: 52px;
  border-radius: 26px;
  margin-bottom: 10px;
  object-fit: cover;
}
</style>
