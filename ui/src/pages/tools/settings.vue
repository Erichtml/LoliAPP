<template>
  <div class="root" :class="compactPortrait ? 'y07-portrait-page settings-y07-portrait' : ''">

    <scroller v-if="!compactPortrait || !portraitSettingsDetail" class="sidebar" show-scrollbar="false" over-scroll="60" over-fling="60" :class="y07Classes('sidebar')">
      <div class="sidebar-content" :class="y07Classes('sidebar-content')">
        <text class="header-title" :class="y07Classes('header-title')">设置</text>

        <div class="search-bar" @click="openKeyboard('search')" :class="y07Classes('search-bar')">
          <image class="search-icon" :src="require('./src/res/imgs/svg_search.png')" :class="y07Classes('search-icon')"></image>
          <text class="search-text" :class="y07Classes('search-text')">{{ searchText || '搜索系统设置项' }}</text>
        </div>

        <!-- ========== 新增：账号卡片（小米风格） ========== -->
        <div class="account-card" @click="onAccountCardClick" :class="y07Classes('account-card')">
          <!-- 未登录状态 -->
          <div v-if="!isLoggedIn" class="account-row" :class="y07Classes('account-row')">
            <div class="account-avatar-placeholder" :class="y07Classes('account-avatar-placeholder')">
              <text class="avatar-placeholder-text" :class="y07Classes('avatar-placeholder-text')">未</text>
            </div>
            <div class="account-info" :class="y07Classes('account-info')">
              <text class="account-name" :class="y07Classes('account-name')">登录砂糖云账号</text>
              <text class="account-hint" :class="y07Classes('account-hint')">查看余额、同步数据</text>
            </div>
            <text class="arrow" style="color: #555;" :class="y07Classes('arrow')">›</text>
          </div>
          <!-- 已登录状态 -->
          <div v-else class="account-row" :class="y07Classes('account-row')">
            <image class="account-avatar" :src="userInfo.avatar || ''" mode="aspectFill" v-if="userInfo.avatar" :class="y07Classes('account-avatar')"></image>
            <div class="account-avatar-placeholder" v-else style="background-color: #34C759;" :class="y07Classes('account-avatar-placeholder')">
              <text class="avatar-placeholder-text" :class="y07Classes('avatar-placeholder-text')">{{ (userInfo.nick || '?')[0] }}</text>
            </div>
            <div class="account-info" :class="y07Classes('account-info')">
              <text class="account-name" :class="y07Classes('account-name')">{{ userInfo.nick || '已登录' }}</text>
              <text class="account-hint" :class="y07Classes('account-hint')">{{ userInfo.id || '' }}</text>
            </div>
            <text class="arrow" style="color: #555;" :class="y07Classes('arrow')">›</text>
          </div>
        </div>
        <!-- ========== 账号卡片结束 ========== -->

        <div class="card" :class="y07Classes('card')">
          <div v-for="(item, i) in visibleNavItems" :key="item.id">
            <div class="item" @click="selectNav(item.id)" :style="{ backgroundColor: activeNav === item.id ? '#2c2c2e' : 'transparent' }" :class="y07Classes('item')">
              <div class="icon-box" :style="{ backgroundColor: item.bg }" :class="y07Classes('icon-box')">
                <image class="icon-img" :src="item.icon" resize="contain" :class="y07Classes('icon-img')"></image>
              </div>
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">{{ item.label }}</text>
                <text class="item-subtitle" v-if="item.sub" :class="y07Classes('item-subtitle')">{{ item.sub }}</text>
              </div>
              <div v-if="item.id === 1" class="mini-dot" :style="{ backgroundColor: bridgeReady ? '#34C759' : '#FF3B30' }" :class="y07Classes('mini-dot')"></div>
            </div>
            <div class="divider" :class="y07Classes('divider')" v-if="i < visibleNavItems.length - 1"></div>
          </div>
        </div>
      </div>
    </scroller>

    <scroller v-if="!compactPortrait || portraitSettingsDetail" class="main-panel" show-scrollbar="false" ref="mainScroller" over-scroll="60" over-fling="60" :class="y07Classes('main-panel')">
      <div class="main-content" :class="y07Classes('main-content')">
        <div v-if="compactPortrait" class="portrait-settings-appbar" :class="y07Classes('portrait-settings-appbar')">
          <div class="portrait-settings-back" @click="portraitSettingsDetail = false" :class="y07Classes('portrait-settings-back')"><text class="portrait-settings-back-text" :class="y07Classes('portrait-settings-back-text')">‹</text></div>
          <text class="portrait-settings-title" :class="y07Classes('portrait-settings-title')">{{ activeSettingsTitle }}</text>
        </div>

        <!-- ================= 0. 蓝牙设置 ================= -->
        <div v-if="activeNav === 0" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">状态与信息</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">SBC Quality</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">当前蓝牙音频编码等级</text>
              </div>
              <text class="status-text" :style="{ color: btQuality >= 2 ? '#34C759' : '#8e8e93' }" :class="y07Classes('status-text')">{{ btQualityLabel }}</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">服务状态</text>
              </div>
              <text class="status-text" :class="y07Classes('status-text')">{{ btProcess }}</text>
            </div>
          </div>

          <text class="section-title" :class="y07Classes('section-title')">切换音质</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" @click="setBtQuality(0)" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">以 Quality 0 启动</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">标准质量 · 默认参数</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="setBtQuality(2)" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">以 Quality 2 启动</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">高音质 · 推荐使用</text>
              </div>
              <div class="badge" :class="y07Classes('badge')"><text class="badge-text" :class="y07Classes('badge-text')">推荐</text></div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="setBtQuality(3)" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">以 Quality 3 启动</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">极高音质 · 实验性</text>
              </div>
              <div class="badge-orange" :class="y07Classes('badge-orange')"><text class="badge-text-orange" :class="y07Classes('badge-text-orange')">实验</text></div>
            </div>
          </div>
        </div>

        <!-- ================= 9. 线路选择 ================= -->
        <div v-if="activeNav === 9" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">线路选择</text>
          <div class="card" :class="y07Classes('card')">
            <div v-for="(option, index) in networkRouteOptions" :key="option.value">
              <div class="item" @click="selectNetworkRoute(option.value)" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">{{ option.label }}</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ option.desc }}</text>
                </div>
                <div v-if="adaptationConfigs.networkRouteMode === option.value" class="mini-dot" style="background-color: #007AFF; width: 10px; height: 10px; border-radius: 5px;" :class="y07Classes('mini-dot')"></div>
              </div>
              <div v-if="index < networkRouteOptions.length - 1" class="divider" :class="y07Classes('divider')"></div>
            </div>
          </div>
        </div>

        <!-- ================= 8. 设备信息 ================= -->
        <div v-if="activeNav === 8" class="page" :class="y07Classes('page')">
          <div v-if="deviceInfoLoading" class="log-empty" :class="y07Classes('log-empty')">
            <text class="log-empty-text" :class="y07Classes('log-empty-text')">正在加载设备信息... {{ deviceInfoLoadingStep }}</text>
          </div>

          <div v-else-if="deviceInfoError" class="card" :class="y07Classes('card')">
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" style="color: #FF3B30;" :class="y07Classes('item-title')">错误</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ deviceInfoError }}</text>
              </div>
            </div>
          </div>

          <div v-else>
            <text class="section-title" :class="y07Classes('section-title')">基本信息</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">设备ID</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ deviceId || '未知' }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">IP 地址</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ ipAddress || '未知' }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">槽位信息</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ slotInfo || '未知' }}</text>
                </div>
              </div>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">系统信息</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">产品系列</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ productDisplayName }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">设备型号</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ systemInfo.model || '未知' }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">内核版本</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ systemInfo.kernel || '未知' }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">系统版本</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ systemInfo.version || '未知' }}</text>
                </div>
              </div>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">电池与电源</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">当前电量</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ batteryPercent }}</text>
                </div>
                <text class="status-text" :class="y07Classes('status-text')">{{ batteryStatus || '未知' }}</text>
              </div>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">根文件系统</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">挂载类型</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ rootFilesystem.type || '未知' }}</text>
                </div>
                <text class="status-text" :class="y07Classes('status-text')">{{ rootFilesystem.readWrite || '未知' }}</text>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">挂载选项</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ rootFilesystem.mountOptions || '未知' }}</text>
                </div>
              </div>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">资源利用率</text>
            <div class="card" style="padding: 14px 16px;" :class="y07Classes('card')">
              <!-- 存储 -->
              <div style="margin-bottom: 16px;">
                <div style="flex-direction: row; justify-content: space-between; margin-bottom: 8px;">
                  <text class="item-title" :class="y07Classes('item-title')">存储</text>
                  <text class="status-text" :class="y07Classes('status-text')">{{ storageLine }}</text>
                </div>
                <div class="progress-track" style="width: 100%; height: 8px; margin-top: 0;" :class="y07Classes('progress-track')">
                  <div class="progress-bar" :style="{ width: safePercent(storageInfo.percent) + '%', backgroundColor: '#1ECE9B' }" :class="y07Classes('progress-bar')"></div>
                </div>
                <text class="item-subtitle" style="margin-top: 6px;" :class="y07Classes('item-subtitle')">{{ storageSubLine }}</text>
              </div>
              <div class="divider" style="margin-left: -16px; margin-right: -16px; margin-bottom: 16px;" :class="y07Classes('divider')"></div>
              
              <!-- 内存 -->
              <div style="margin-bottom: 16px;">
                <div style="flex-direction: row; justify-content: space-between; margin-bottom: 8px;">
                  <text class="item-title" :class="y07Classes('item-title')">运行内存</text>
                  <text class="status-text" :class="y07Classes('status-text')">{{ memoryLine }}</text>
                </div>
                <div class="progress-track" style="width: 100%; height: 8px; margin-top: 0;" :class="y07Classes('progress-track')">
                  <div class="progress-bar" :style="{ width: safePercent(memoryInfo.mem.percent) + '%', backgroundColor: '#ff9f0a' }" :class="y07Classes('progress-bar')"></div>
                </div>
                <text class="item-subtitle" style="margin-top: 6px;" :class="y07Classes('item-subtitle')">{{ memorySubLine }}</text>
              </div>
              <div class="divider" style="margin-left: -16px; margin-right: -16px; margin-bottom: 16px;" :class="y07Classes('divider')"></div>

              <!-- Swap -->
              <div>
                <div style="flex-direction: row; justify-content: space-between; margin-bottom: 8px;">
                  <text class="item-title" :class="y07Classes('item-title')">交换空间 (Swap)</text>
                  <text class="status-text" :class="y07Classes('status-text')">{{ swapLine }}</text>
                </div>
                <div class="progress-track" style="width: 100%; height: 8px; margin-top: 0;" :class="y07Classes('progress-track')">
                  <div class="progress-bar" :style="{ width: safePercent(memoryInfo.swap.percent) + '%', backgroundColor: '#ff375f' }" :class="y07Classes('progress-bar')"></div>
                </div>
                <text class="item-subtitle" style="margin-top: 6px;" :class="y07Classes('item-subtitle')">{{ swapSubLine }}</text>
              </div>
            </div>

          </div>
        </div>

        <!-- ================= 1. 开发者选项 ================= -->
        <div v-if="activeNav === 1" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">系统调试</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" @click="toggleAdb" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">ADB 跳过密码</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ adbState ? '验证文件已存在' : '验证文件不存在' }}</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adbState ? '#007aff' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adbState ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="toggleAdaptationConfig('enableShell', '开启桌面终端')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">开启桌面终端</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">允许在桌面直接进入终端环境</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.enableShell ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.enableShell ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
          </div>

          <text class="section-title" :class="y07Classes('section-title')">驱动状态</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')"><text class="item-title" :class="y07Classes('item-title')">音频驱动</text></div>
              <text class="status-text" :class="y07Classes('status-text')">{{ audioDriver.name }}</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')"><text class="item-title" :class="y07Classes('item-title')">视频驱动</text></div>
              <text class="status-text" :class="y07Classes('status-text')">{{ videoDriver.name }}</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')"><text class="item-title" :class="y07Classes('item-title')">屏幕分辨率</text></div>
              <text class="status-text" :class="y07Classes('status-text')">{{ screenInfo }}</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')"><text class="item-title" :class="y07Classes('item-title')">旋转角度</text></div>
              <text class="status-text" :class="y07Classes('status-text')">{{ screenRotation }}</text>
            </div>
          </div>

          <text class="section-title" :class="y07Classes('section-title')">高级操作</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" @click="reloadDriver('network', '重载网卡')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">重载网卡</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">insmod bes2600.ko</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="reloadDriver('audio', '重载音频')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">重载音频</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">重启 audioserver</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="reloadDriver('video', '重载视频')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">重载视频</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">重启 surfaceflinger</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 2. 操作日志 ================= -->
        <div v-if="activeNav === 2" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">实时日志</text>
          <div class="card" :class="y07Classes('card')">
            <div v-if="logs.length === 0" class="log-empty" :class="y07Classes('log-empty')">
              <text class="log-empty-text" :class="y07Classes('log-empty-text')">暂无日志</text>
            </div>
            <div v-for="(item, i) in logs" :key="i">
              <div class="log-item" :ref="'logRow' + i" :class="y07Classes('log-item')">
                <text class="log-time" :class="y07Classes('log-time')">{{ item.time }}</text>
                <div class="log-dot" :style="{ backgroundColor: item.color }" :class="y07Classes('log-dot')"></div>
                <text class="log-msg" :style="{ color: item.color }" :class="y07Classes('log-msg')">{{ item.msg }}</text>
              </div>
              <div class="divider" :class="y07Classes('divider')" v-if="i < logs.length - 1"></div>
            </div>
          </div>

          <div class="card" style="margin-top: 14px;" :class="y07Classes('card')">
            <div class="item" @click="clearLogs" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')"><text class="item-title" style="color: #FF3B30; text-align: center;" :class="y07Classes('item-title')">清空全部日志</text></div>
            </div>
          </div>
        </div>

        <!-- ================= 3. 软件版本 ================= -->
        <div v-if="activeNav === 3" class="page" :class="y07Classes('page')">
          <div class="update-header" :class="y07Classes('update-header')">
            <text class="app-brand" :class="y07Classes('app-brand')">LoliAPP</text>
            <text class="app-version" :class="y07Classes('app-version')">当前版本：v{{ currentVersion }}</text>

            <div v-if="updateStep === 'checking'" class="update-status" :class="y07Classes('update-status')">
              <text class="status-txt" :class="y07Classes('status-txt')">正在检查更新...</text>
            </div>
            <div v-if="updateStep === 'latest'" class="update-status" :class="y07Classes('update-status')">
              <text class="status-txt" :class="y07Classes('status-txt')">已是最新版本</text>
            </div>
            <div v-if="updateStep === 'found'" class="update-btn" @click="startDownload" :class="y07Classes('update-btn')">
              <text class="update-btn-txt" :class="y07Classes('update-btn-txt')">点击更新 v{{ latestVersion }}</text>
            </div>
            <div v-if="updateStep === 'downloading'" class="update-progress-box" :class="y07Classes('update-progress-box')">
              <text class="status-txt" :class="y07Classes('status-txt')">正在下载新版本... {{ updateProgress }}%</text>
              <div class="progress-track" :class="y07Classes('progress-track')">
                <div class="progress-bar" :style="{ width: updateProgress + '%' }" :class="y07Classes('progress-bar')"></div>
              </div>
            </div>
            <div v-if="updateStep === 'ready'" class="update-btn ready-btn" @click="startInstall" :class="y07Classes('update-btn ready-btn')">
              <text class="update-btn-txt" :class="y07Classes('update-btn-txt')">立即安装</text>
            </div>
            <div v-if="updateStep === 'installing'" class="update-status" :class="y07Classes('update-status')">
              <text class="status-txt blink" :class="y07Classes('status-txt blink')">正在安装，请稍候...</text>
            </div>
          </div>

          <text class="section-title" v-if="changelogList.length > 0" :class="y07Classes('section-title')">版本更新记录</text>
          <div class="card" v-for="(block, idx) in changelogList" :key="'log'+idx" style="margin-bottom: 14px; padding: 14px 16px;" :class="y07Classes('card')">
            <text class="log-version-title" :class="y07Classes('log-version-title')">{{ block.version }}</text>
            <text class="log-line" v-for="(line, lidx) in block.lines" :key="'line'+lidx" :class="y07Classes('log-line')">{{ line }}</text>
          </div>
        </div>

        <!-- ================= 4. 数据管理 ================= -->
        <div v-if="activeNav === 4" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">本地数据库管理 ({{ dbFiles.length }})</text>
          <div class="card" :class="y07Classes('card')">
            <div v-if="dbFiles.length === 0" class="log-empty" :class="y07Classes('log-empty')">
              <text class="log-empty-text" :class="y07Classes('log-empty-text')">暂无数据库文件</text>
            </div>
            <div v-for="(db, i) in dbFiles" :key="i">
              <div class="item" @click="confirmDeleteDb(db)" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">{{ db }}.db</text>
                </div>
                <text class="arrow" style="color: #FF3B30; font-size: 13px;" :class="y07Classes('arrow')">删除</text>
              </div>
              <div class="divider" :class="y07Classes('divider')" v-if="i < dbFiles.length - 1"></div>
            </div>
          </div>
        </div>

        <!-- ================= 5. 偏好设置 ================= -->
        <div v-if="activeNav === 5" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">个性化</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" @click="toggleAdaptationConfig('useDesktopImageBackground', '使用图片作为桌面背景')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">使用图片作为桌面背景</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">开启后桌面将显示自定义图片背景</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useDesktopImageBackground ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.useDesktopImageBackground ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="selectDesktopBackgroundImage" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">选择桌面背景图片</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ adaptationConfigs.desktopBackgroundImagePath ? ('已选择：' + adaptationConfigs.desktopBackgroundImagePath) : '从相册选择一张图片' }}</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="item" @click="openKeyboard('desktopEntrySecret')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">进入桌面暗号</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">纯数字，用于计算器页面进入桌面</text>
              </div>
              <div class="adapt-input-box" :class="y07Classes('adapt-input-box')">
                <text class="adapt-input-text" :class="y07Classes('adapt-input-text')">{{ adaptationConfigs.desktopEntrySecret || '1999' }}</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="toggleAdaptationConfig('pageTestSecretEnabled', '页面测试暗号入口')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">页面测试暗号入口</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">关闭后，1998/1997 等暗号无法跳转页面</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.pageTestSecretEnabled ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.pageTestSecretEnabled ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
          </div>

          <text class="section-title" :class="y07Classes('section-title')">偏好设置</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" @click="toggleAdaptationConfig('nativeSoftKeyboard', '原生软键盘')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">使用原生软键盘</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">在输入框获得焦点时调用系统的虚拟键盘</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.nativeSoftKeyboard ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.nativeSoftKeyboard ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="toggleAdaptationConfig('keyboardKeyPreviewEnabled', '26键按键动画')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">26键按键动画</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">按下字母时显示上弹气泡；九宫格始终不显示</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.keyboardKeyPreviewEnabled ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.keyboardKeyPreviewEnabled ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="toggleAdaptationConfig('useSystemVideoPlayer', '系统视频播放器')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">使用系统视频播放器</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">播放时跳转到系统播放器，支持倍速与缩放</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useSystemVideoPlayer ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.useSystemVideoPlayer ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
          </div>

          <text class="section-title" :class="y07Classes('section-title')">适配选项</text>
          <div class="card" :class="y07Classes('card')">
            <div class="item" @click="toggleDisableSystemWhitelist()" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">禁用系统软件白名单</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">开启后可防止第三方软件被系统删除</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.disableSystemWhitelist ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.disableSystemWhitelist ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="toggleAdaptationConfig('p5VideoCoords', 'P5 视频坐标')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">P5 视频坐标</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">针对特定屏幕比例修复视频画面偏移问题</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.p5VideoCoords ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.p5VideoCoords ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div class="divider" :class="y07Classes('divider')"></div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="item" @click="toggleHidePasswordChangeEntry" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">隐藏密码修改入口</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">在搜索框重复输入密码两次可再次显示</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.hidePasswordChangeEntry ? '#34C759' : '#39393d' }" :class="y07Classes('toggle')">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.hidePasswordChangeEntry ? 'translateX(18px)' : 'translateX(0px)' }" :class="y07Classes('toggle-thumb')"></div>
              </div>
            </div>
            <div v-if="!adaptationConfigs.hidePasswordChangeEntry" class="divider" :class="y07Classes('divider')"></div>
            <div class="item" @click="openKeyboard('desktopLyricOffset')" :class="y07Classes('item')">
              <div class="item-body" :class="y07Classes('item-body')">
                <text class="item-title" :class="y07Classes('item-title')">桌面歌词时差同步值</text>
                <text class="item-subtitle" :class="y07Classes('item-subtitle')">单位秒：正数延迟，负数提前</text>
              </div>
              <div class="adapt-input-box" :class="y07Classes('adapt-input-box')">
                <text class="adapt-input-text" :class="y07Classes('adapt-input-text')">{{ formatSeconds(adaptationConfigs.desktopLyricOffsetSeconds) }}</text>
              </div>
              <text class="arrow" :class="y07Classes('arrow')">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 6. 账号登录页 (新增) ================= -->
        <div v-if="activeNav === 6" class="page" :class="y07Classes('page')">

          <!-- 未登录：登录表单 -->
          <div v-if="!isLoggedIn">
            <div class="login-hero" :class="y07Classes('login-hero')">
              <div class="login-logo-box" :class="y07Classes('login-logo-box')">
                <text class="login-logo-text" :class="y07Classes('login-logo-text')">☁</text>
              </div>
              <text class="login-brand" :class="y07Classes('login-brand')">砂糖云</text>
              <text class="login-slogan" :class="y07Classes('login-slogan')">登录以同步数据与管理余额</text>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">账号信息</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" @click="openKeyboard('loginId')" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">账号</text>
                </div>
                <text class="login-input-display" :style="{ color: loginForm.id ? '#fff' : '#555' }" :class="y07Classes('login-input-display')">
                  {{ loginForm.id || '请输入QQ号' }}
                </text>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" @click="openKeyboard('loginPw')" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">密码</text>
                </div>
                <text class="login-input-display" :style="{ color: loginForm.pw ? '#fff' : '#555' }" :class="y07Classes('login-input-display')">
                  {{ loginForm.pw ? '••••••••' : '请输入密码' }}
                </text>
              </div>
            </div>

            <!-- 错误提示 -->
            <text v-if="loginError" class="login-error" :class="y07Classes('login-error')">{{ loginError }}</text>

            <!-- 登录按钮 -->
            <div class="card" style="margin-top: 14px;" :class="y07Classes('card')">
              <div class="login-btn-item" @click="doLogin" :style="{ opacity: loginLoading ? 0.5 : 1 }" :class="y07Classes('login-btn-item')">
                <text class="login-btn-text" :class="y07Classes('login-btn-text')">{{ loginLoading ? '登录中...' : '登录' }}</text>
              </div>
            </div>

            <text class="login-footer-hint" :class="y07Classes('login-footer-hint')">账号为QQ号，密码为砂糖云密码</text>
          </div>

          <!-- 已登录：账号详情 -->
          <div v-else>
            <div class="login-hero" :class="y07Classes('login-hero')">
              <image class="profile-avatar-lg" :src="userInfo.avatar" mode="aspectFill" v-if="userInfo.avatar" :class="y07Classes('profile-avatar-lg')"></image>
              <div class="login-logo-box" v-else style="background-color: #34C759;" :class="y07Classes('login-logo-box')">
                <text class="login-logo-text" :class="y07Classes('login-logo-text')">{{ (userInfo.nick || '?')[0] }}</text>
              </div>
              <text class="login-brand" :class="y07Classes('login-brand')">{{ userInfo.nick || '已登录' }}</text>
              <text class="login-slogan" :class="y07Classes('login-slogan')">{{ userInfo.id || '' }}</text>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">账号资产</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">砂糖余额</text>
                </div>
                <text class="status-text" :class="y07Classes('status-text')">{{ userInfo.money || 0 }} g</text>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">当前积分</text>
                </div>
                <text class="status-text" :class="y07Classes('status-text')">{{ userInfo.point || 0 }}</text>
              </div>
              <div class="divider" :class="y07Classes('divider')"></div>
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">用户等级</text>
                </div>
                <text class="status-text" :class="y07Classes('status-text')">{{ userInfo.powerText || '普通用户' }}</text>
              </div>
            </div>

            <text class="section-title" :class="y07Classes('section-title')">会话管理</text>
            <div class="card" :class="y07Classes('card')">
              <div class="item" @click="copyCookieToClipboard" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">登录凭证</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ userInfo.cookie ? (userInfo.cookie.substring(0, 12) + '...') : '无' }}</text>
                </div>
                <div class="mini-dot" style="background-color: #34C759;" :class="y07Classes('mini-dot')"></div>
              </div>
            </div>

            <!-- 退出登录 -->
            <div class="card" style="margin-top: 14px;" :class="y07Classes('card')">
              <div class="login-btn-item" @click="doLogout" style="background-color: transparent;" :class="y07Classes('login-btn-item')">
                <text class="login-btn-text" style="color: #FF3B30;" :class="y07Classes('login-btn-text')">退出登录</text>
              </div>
            </div>
          </div>

        </div>

        <!-- ================= 7. 鸣谢 ================= -->
        <div v-if="activeNav === 7" class="page" :class="y07Classes('page')">
          <text class="section-title" :class="y07Classes('section-title')">开发团队</text>
          <div class="card" :class="y07Classes('card')">
            <div v-for="(person, i) in devTeamList" :key="'dev'+i">
              <div class="item" :class="y07Classes('item')">
                <image class="account-avatar" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + person.qq + '&s=100'" mode="aspectFill" :class="y07Classes('account-avatar')"></image>
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">{{ person.name }}</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ person.role }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')" v-if="i < devTeamList.length - 1"></div>
            </div>
          </div>

          <text class="section-title" style="margin-top: 20px;" :class="y07Classes('section-title')">鸣谢列表</text>
          <div class="card" :class="y07Classes('card')">
            <div v-for="(person, i) in thanksList" :key="'thanks'+i">
              <div class="item" :class="y07Classes('item')">
                <image class="account-avatar" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + person.qq + '&s=100'" mode="aspectFill" :class="y07Classes('account-avatar')"></image>
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">{{ person.name }}</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ person.role }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')" v-if="i < thanksList.length - 1"></div>
            </div>
          </div>

          <text class="section-title" style="margin-top: 20px;" :class="y07Classes('section-title')">开源使用声明</text>
          <div class="card" :class="y07Classes('card')">
            <div v-for="(project, i) in thirdPartyNotices" :key="'oss'+i">
              <div class="item" :class="y07Classes('item')">
                <div class="item-body" :class="y07Classes('item-body')">
                  <text class="item-title" :class="y07Classes('item-title')">{{ project.name }} · {{ project.license }}</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ project.notice }}</text>
                  <text class="item-subtitle" :class="y07Classes('item-subtitle')">{{ project.url }}</text>
                </div>
              </div>
              <div class="divider" :class="y07Classes('divider')" v-if="i < thirdPartyNotices.length - 1"></div>
            </div>
          </div>
        </div>

      </div>
    </scroller>

    <!-- 数据库删除确认弹窗 -->
    <div v-if="showDbDeleteModal" class="modal-overlay" @click="showDbDeleteModal = false" :class="y07Classes('modal-overlay')">
      <div class="update-popup-card" @click.stop :class="y07Classes('update-popup-card')">
        <text class="popup-title" :class="y07Classes('popup-title')">确认删除</text>
        <text class="popup-desc" :class="y07Classes('popup-desc')">确定要删除数据库 [{{ dbToDelete }}] 吗？此操作不可恢复。</text>
        <div class="popup-actions" :class="y07Classes('popup-actions')">
          <text class="popup-btn btn-later" @click="showDbDeleteModal = false" :class="y07Classes('popup-btn btn-later')">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF3B30;" @click="executeDeleteDb" :class="y07Classes('popup-btn btn-now')">确认删除</text>
        </div>
      </div>
    </div>

    <!-- 退出登录确认弹窗 -->
    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false" :class="y07Classes('modal-overlay')">
      <div class="update-popup-card" @click.stop :class="y07Classes('update-popup-card')">
        <text class="popup-title" :class="y07Classes('popup-title')">退出登录</text>
        <text class="popup-desc" :class="y07Classes('popup-desc')">退出后将清除本地登录凭证，需要重新输入账号密码登录。</text>
        <div class="popup-actions" :class="y07Classes('popup-actions')">
          <text class="popup-btn btn-later" @click="showLogoutModal = false" :class="y07Classes('popup-btn btn-later')">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF3B30;" @click="executeLogout" :class="y07Classes('popup-btn btn-now')">确认退出</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import {
  ACTIVE_NETWORK_ROUTE_MODE,
  AUTH_GET_URL,
  AUTH_LOGIN_URL,
  APP_VERSION2_URL,
  APP_VERSION_INFO_URL,
  NETWORK_ROUTE_OPTIONS,
  createAppDownloadUrl,
  openKeyboard,
  setActiveNetworkRoute
} from '../../res/base.js';
import { nowVersion, isCvi, nativeTarget } from '../../res/version.js';
import { compactPortraitPageMixin, y07SemanticClasses } from '../../res/compact_portrait_page.js';
import { platformDisplayName } from '../../res/ui_profile.js';

export default {
  mixins: [compactPortraitPageMixin],
  data() {
    return {
      bridgeModule: null,
      bridgeReady: false,
      shell: null,
      Dbase: null,
      activeNav: 0,
      portraitSettingsDetail: false,

      navItems: [
        { id: 0, label: '蓝牙', sub: '音频编码设置', icon: require('./src/res/imgs/bluetooth.png'), bg: '#3A9BFF' },
        { id: 9, label: '线路选择', sub: '接口访问线路', icon: require('./src/res/imgs/route.png'), bg: '#007AFF' },
        { id: 8, label: '设备信息', sub: '系统运行状态', icon: require('./src/res/imgs/device.png'), bg: '#007AFF' },
        { id: 1, label: '开发者选项', sub: '底层驱动与调试', icon: require('./src/res/imgs/developer.png'), bg: '#7D7AFF' },
        { id: 2, label: '操作日志', sub: '系统反馈记录', icon: require('./src/res/imgs/log.png'), bg: '#4CD964' },
        { id: 3, label: '软件版本', sub: '检查更新', icon: require('./src/res/imgs/version.png'), bg: '#FFA726' },
        { id: 4, label: '数据管理', sub: '本地存储与缓存', icon: require('./src/res/imgs/files.png'), bg: '#FF2D55' },
        { id: 5, label: '偏好设置', sub: '设备兼容性与个性化', icon: require('./src/res/imgs/settings.png'), bg: '#5856D6' },
        { id: 7, label: '鸣谢', sub: '致谢名单', icon: require('./src/res/imgs/thinks.png'), bg: '#FF9500' }
      ],

      // ===== 系统状态数据 =====
      adbState: false,
      adbFilePath: '/tmp/.adb_auth_verified',
      btQuality: -1,
      btStartupQuality: null,
      btProcess: '未运行',
      btBusy: false,
      screenInfo: '获取中...',
      screenRotation: '获取中...',
      audioDriver: { ready: false, name: '获取中...' },
      videoDriver: { ready: false, name: '获取中...' },
      logs: [],

      // ===== 更新相关 =====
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

      // ===== 数据管理与适配 =====
      dbFiles: [],
      showDbDeleteModal: false,
      dbToDelete: '',
      searchText: '',
      searchSecretRepeatCount: 0,
      lastSearchSecretInput: '',
      networkRouteOptions: NETWORK_ROUTE_OPTIONS.map(option => ({
        value: option.value,
        label: option.label,
        desc: option.value === 'cdn_cn2' ? '适合电信 / CN2 网络环境' : (option.value === 'suqian_bgp' ? '国内直连访问节点' : '默认推荐，适合大多数网络环境')
      })),
      adaptationConfigs: {
        networkRouteMode: ACTIVE_NETWORK_ROUTE_MODE,
        p5VideoCoords: false,
        nativeSoftKeyboard: false,
        keyboardKeyPreviewEnabled: true,
        useSystemVideoPlayer: false,
        disableSystemWhitelist: false,
        adbSkipPassword: false,
        developerPageUnlocked: false,
        desktopLyricOffsetSeconds: -1.1,
        desktopEntrySecret: '1999',
        pageTestSecretEnabled: true,
        useDesktopImageBackground: false,
        desktopBackgroundImagePath: '',
        hidePasswordChangeEntry: false,
        enableShell: false
      },

      // ===== 新增：登录相关 =====
      isLoggedIn: false,
      loginLoading: false,
      loginRefreshLoading: false,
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
        powerText: '普通用户',
        cookie: '',
        pw: '' // 保存密码用于自动重连
      },
      showLogoutModal: false,
      
      // ===== 设备信息数据 =====
      deviceInfoLoading: true,
      deviceInfoLoadingStep: '',
      deviceInfoRefreshing: false,
      deviceInfoError: '',
      deviceId: '',
      ipAddress: '',
      slotInfo: '',
      deviceInfoTimestamp: 0,
      systemInfo: { model: '', kernel: '', version: '' },
      storageInfo: { total: '未知', used: '未知', free: '未知', percent: 0, rootTotal: '未知', rootUsed: '未知', rootFree: '未知', mountCount: 0 },
      memoryInfo: { mem: { total: '未知', used: '未知', free: '未知', available: '未知', percent: 0 }, swap: { total: '未知', used: '未知', free: '未知', percent: 0 } },
      batteryLevel: -1,
      batteryStatus: '',
      rootFilesystem: { type: '', mountOptions: '', readWrite: '' },
      networkInterfaces: '',

      // ===== 鸣谢列表 =====
      devTeamList: [
        { name: '李子', qq: '3759823756', role: '创立POSC社区打通解锁安装全流程，为第三方开发提供可能' },
        { name: '洛神赋', qq: '241898129', role: '从无到有独立开发LoliAPP至1.12.x' },
        { name: '.', qq: '2779115061', role: '为v1.5、v1.10、v1.12.25开发对应cvi版本' },
        { name: 'skylight', qq: '3505763475', role: '协同开发cvi版本并提供Q音解析服务' },
        { name: '小爱', qq: '1329253961', role: '探索性开发更多实验性功能' },
        { name: 'Huhu', qq: '3778463774', role: 'Android 版同步开发' }
      ],
      thanksList: [
        { name: 'KillerZ', qq: '3115216193', role: '解决相机调用、视频播放等适配性难题' },
        { name: '四夕', qq: '2815730361', role: '网易云贡献值 / 哔哩贡献者' },
        { name: 'nval', qq: '1446153687', role: '离线浏览器开发者' },
        { name: 'Eric', qq: '738301754', role: '旋转竖屏阅读器' }
      ],
      thirdPartyNotices: [
        {
          name: 'librime 1.16.1',
          license: 'BSD-3-Clause',
          notice: '离线中文输入引擎；本项目针对 X7、S6 与 Space 静态构建。',
          url: 'https://github.com/rime/librime'
        },
        {
          name: '万象拼音 Pure 17.2.5',
          license: 'CC BY 4.0',
          notice: '使用 Pure 词库；移除语法模型与 Lua 依赖，并增加项目九键方案。',
          url: 'https://github.com/amzxyz/rime-wanxiang'
        },
        {
          name: 'miniz 3.1.2',
          license: 'MIT',
          notice: '用于校验并解压 miniapp 内置的 Rime 离线资源包。',
          url: 'https://github.com/richgel999/miniz'
        },
        {
          name: 'Boost 1.89.0',
          license: 'Boost Software License 1.0',
          notice: 'librime 静态依赖。',
          url: 'https://www.boost.org/'
        },
        {
          name: 'LevelDB',
          license: 'BSD-3-Clause',
          notice: 'librime 用户词典存储依赖；版本提交已锁定。',
          url: 'https://github.com/google/leveldb'
        },
        {
          name: 'OpenCC',
          license: 'Apache-2.0',
          notice: 'librime 字形转换依赖；版本提交已锁定。',
          url: 'https://github.com/BYVoid/OpenCC'
        },
        {
          name: 'yaml-cpp',
          license: 'MIT',
          notice: 'librime 配置解析依赖；版本提交已锁定。',
          url: 'https://github.com/jbeder/yaml-cpp'
        },
        {
          name: 'marisa-trie',
          license: 'BSD-2-Clause OR LGPL-2.1-or-later',
          notice: 'librime/OpenCC 词典索引依赖；本项目采用兼容的 BSD-2-Clause 条款。',
          url: 'https://github.com/s-yata/marisa-trie'
        },
        {
          name: 'cv182x-vcodec-compat 0.4.0',
          license: 'GPL-2.0',
          notice: '仅随 S6 包提供的 CV1826 H.264 VPU 兼容内核模块及完整源码；因当前固件存在 ISP 内核冲突，正式播放默认安全停用，不修改系统启动项。',
          url: ''
        },
        {
          name: 'LoliAPP S6 VDEC worker',
          license: 'MIT',
          notice: '隔离调用设备原厂 CVI SYS/VDEC 运行库；应用不复制或重新分发原厂动态库。',
          url: ''
        }
      ]
    };
  },
  computed: {
    productDisplayName() {
      return platformDisplayName('', nativeTarget);
    },
    activeSettingsTitle: function () {
      var id = this.activeNav;
      var item = (this.visibleNavItems || []).filter(function (entry) { return entry.id === id; })[0];
      return item ? item.label : '设置';
    },
    btQualityLabel() {
      if (this.btQuality < 0) return '未检测';
      return 'Level ' + this.btQuality;
    },
    developerUnlocked() {
      return !!this.adaptationConfigs.developerPageUnlocked || String(this.searchText || '').trim() === '喵！';
    },
    currentNetworkRouteLabel() {
      return this.getNetworkRouteLabel(this.adaptationConfigs.networkRouteMode);
    },
    visibleNavItems() {
      if (this.developerUnlocked) return this.navItems;
      return this.navItems.filter(it => it.id !== 1);
    },
    batteryPercent() {
      if (typeof this.batteryLevel !== 'number') return '未知';
      if (this.batteryLevel < 0) return '未知';
      return String(Math.min(100, Math.max(0, Math.round(this.batteryLevel)))) + '%';
    },
    storageLine() {
      const p = this.safePercent(this.storageInfo.percent);
      return (this.storageInfo.used || '未知') + ' / ' + (this.storageInfo.total || '未知') + ' (' + p + '%)';
    },
    storageSubLine() {
      const n = this.storageInfo.mountCount ? String(this.storageInfo.mountCount) : '0';
      return '挂载点: ' + n + '，根目录剩余: ' + (this.storageInfo.rootFree || '未知');
    },
    memoryLine() {
      const p = this.safePercent(this.memoryInfo.mem.percent);
      return (this.memoryInfo.mem.used || '未知') + ' / ' + (this.memoryInfo.mem.total || '未知') + ' (' + p + '%)';
    },
    memorySubLine() {
      const a = this.memoryInfo.mem.available || this.memoryInfo.mem.free;
      return '可用: ' + (a || '未知');
    },
    swapLine() {
      const p = this.safePercent(this.memoryInfo.swap.percent);
      return (this.memoryInfo.swap.used || '未知') + ' / ' + (this.memoryInfo.swap.total || '未知') + ' (' + p + '%)';
    },
    swapSubLine() {
      return '空闲: ' + (this.memoryInfo.swap.free || '未知');
    }
  },
  mounted() {
    setTimeout(() => this.init(), 400);
  },
  beforeDestroy() {
    if (this.updateTimer) clearInterval(this.updateTimer);
    this.killDlShellPid();
    this.stopDlPoll();
    if (this.dlHandle) {
      try { this.dlHandle.abort(); } catch (e) {}
      try { this.dlHandle.destroy(); } catch (e2) {}
      this.dlHandle = null;
    }
  },
  methods: {
    y07Classes: function (classNames) {
      if (!this.compactPortrait) return '';
      return y07SemanticClasses(classNames);
    },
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
          this.adbState = !!this.adaptationConfigs.adbSkipPassword;
          this.loadBtStartupQuality();
          this.loadSavedLogin(); // 加载已保存的登录状态

          if (this.shell && this.shell.getSystemStatus) {
            this.bridgeReady = true;
            this.reconcileStartupHookState(null, { silent: true, initialization: true });
            this.log('C++ 引擎就绪', '#34C759');
            this.checkAll();
            return;
          }
        }
        this.log('Bridge 加载失败', '#FF3B30');
      } catch (e) {
        this.log('初始化异常: ' + e.message, '#FF3B30');
      }
    },

    // ==========================================
    // 账号登录相关（全部新增）
    // ==========================================

    /** 点击侧栏账号卡片 */
    onAccountCardClick() {
      this.activeNav = 6;
      // ★ 如果已登录，点进来时刷新一下数据
      if (this.isLoggedIn) {
        this.fetchUserInfo();
      }
    },

    /** 从本地数据库恢复登录态 */
    loadSavedLogin() {
      if (!this.Dbase) return;
      try {
        let saved = this.Dbase.read('sys_login_session');
        if (saved && saved.id && saved.cookie) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.isLoggedIn = true;
          this.log('已恢复登录: ' + saved.id, '#34C759');

          // ★ 恢复后刷新用户数据
          setTimeout(() => this.fetchUserInfo(), 800);
        } else if (saved && saved.id && saved.pw) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.log('检测到本地账号密码，正在恢复登录...', '#FF9500');
          setTimeout(async () => {
            const newCookie = await this.refreshCookieBySavedLogin();
            this.loginRefreshLoading = false;
            if (newCookie) this.fetchUserInfo(true);
          }, 800);
        }
      } catch(e) {}
    },

    /** 保存登录态到本地数据库 */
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

    /** 清除本地登录态 */
    clearLoginSession() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_login_session', null);
      } catch(e) {}
    },

    /** 使用本地保存的账号密码刷新 cookie */
    async refreshCookieBySavedLogin() {
      if (this.loginRefreshLoading) return null;
      if (!this.bridgeModule || !this.bridgeModule.Fetch) return null;

      let session = null;
      if (this.Dbase) {
        try { session = this.Dbase.read('sys_login_session'); } catch (e) {}
      }

      let savedId = '';
      let savedPw = '';

      if (session && session.id && session.pw) {
        savedId = String(session.id || '');
        savedPw = String(session.pw || '');
      } else if (this.userInfo.id && this.userInfo.pw) {
        savedId = String(this.userInfo.id || '');
        savedPw = String(this.userInfo.pw || '');
      }

      if (!savedId || !savedPw) {
        this.log('本地未找到可用账号密码，无法自动刷新登录', '#FF9500');
        return null;
      }

      const account = savedId.replace('@qq.com', '').trim();
      if (!account) return null;

      this.loginRefreshLoading = true;
      this.log('检测到登录过期，正在自动刷新 cookie...', '#FF9500');

      try {
        const res = await this.bridgeModule.Fetch.fetch(
          AUTH_LOGIN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: account, pw: savedPw }),
            timeout: 15,
            verifySSL: false
          }
        );

        let data = null;
        try { data = res.json(); } catch(e) {
          try { data = JSON.parse(res.text()); } catch(e2) {}
        }

        if (data && data.code === 1 && data.cookie) {
          this.userInfo.id = savedId;
          this.userInfo.pw = savedPw;
          this.userInfo.cookie = data.cookie;
          this.isLoggedIn = true;
          this.saveLoginSession();
          this.log('cookie 已自动刷新', '#34C759');
          return data.cookie;
        }

        this.log('自动刷新 cookie 失败: ' + ((data && data.msg) || '账号或密码错误'), '#FF3B30');
      } catch (e) {
        this.log('自动刷新 cookie 异常: ' + (e && e.message ? e.message : e), '#FF3B30');
      }

      this.loginRefreshLoading = false;
      return null;
    },

    /** 执行登录 */
    async doLogin() {
      if (this.loginLoading) return;

      if (!this.loginForm.id || !this.loginForm.id.trim()) {
        this.loginError = '请输入账号（QQ号）';
        return;
      }
      if (!this.loginForm.pw || !this.loginForm.pw.trim()) {
        this.loginError = '请输入密码';
        return;
      }
      if (!this.bridgeModule || !this.bridgeModule.Fetch) {
        this.loginError = 'Fetch 模块不可用';
        return;
      }

      this.loginError = '';
      this.loginLoading = true;
      this.log('正在登录...', '#007aff');

      try {
        const requestBody = JSON.stringify({
          id: this.loginForm.id.trim(),
          pw: this.loginForm.pw
        });

        this.log('发送请求: POST /api/login', '#8e8e93');
        this.log('Body: ' + requestBody, '#8e8e93');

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

        // ====== 逐步打印 res 的每个字段 ======
        this.log('[1] typeof res = ' + typeof res, '#FF9500');
        this.log('[2] res = ' + JSON.stringify(res), '#FF9500');

        if (res) {
          this.log('[3] res.ok = ' + res.ok, '#FF9500');
          this.log('[4] res.status = ' + res.status, '#FF9500');
          this.log('[5] res.url = ' + res.url, '#FF9500');

          // 尝试 text()
          let bodyText = '';
          try {
            bodyText = res.text();
            this.log('[6] res.text() = ' + bodyText, '#FF9500');
          } catch(e) {
            this.log('[6] res.text() 异常: ' + e.message, '#FF3B30');
          }

          // 尝试 json()
          let data = null;
          try {
            data = res.json();
            this.log('[7] res.json() = ' + JSON.stringify(data), '#FF9500');
          } catch(e) {
            this.log('[7] res.json() 异常: ' + e.message, '#FF3B30');
            // 回退：手动解析 text
            if (bodyText) {
              try {
                data = JSON.parse(bodyText);
                this.log('[7b] JSON.parse 成功', '#FF9500');
              } catch(e2) {
                this.log('[7b] JSON.parse 也失败', '#FF3B30');
              }
            }
          }

          // ====== 处理登录结果 ======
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
              powerText: '普通用户',
              cookie: data.cookie || '',
              pw: password
            };

            this.isLoggedIn = true;
            this.loginForm.pw = '';
            this.saveLoginSession();
            this.log('登录成功', '#34C759');

            // ★ 立即拉取完整用户信息
            this.fetchUserInfo();
          } else if (data) {
            this.loginError = data.msg || '账号或密码错误';
            this.log('业务失败: ' + this.loginError, '#FF3B30');
          } else {
            this.loginError = '响应解析失败 (ok=' + res.ok + ', status=' + res.status + ')';
            this.log('无法解析响应体', '#FF3B30');
          }

        } else {
          this.loginError = 'fetch 返回 null';
          this.log('[!] res 为空', '#FF3B30');
        }

      } catch(e) {
        // Promise reject 走这里
        this.loginError = '请求失败: ' + (e.message || e || '未知');
        this.log('catch: ' + (e.message || e), '#FF3B30');
        this.log('stack: ' + (e.stack || '无'), '#FF3B30');
      }

      this.loginLoading = false;
    },

    /** 点击退出登录（弹确认框） */
    doLogout() {
      this.showLogoutModal = true;
    },

    async fetchUserInfo(retriedAfterRefresh) {
      if (!this.bridgeModule || !this.bridgeModule.Fetch || !this.userInfo.cookie) return;

      this.log('正在获取用户信息...', '#8e8e93');

      this.bridgeModule.Fetch.fetch(
        AUTH_GET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: this.userInfo.cookie }),
          timeout: 10,
          verifySSL: false
        }
      ).then(async res => {
        let result = null;
        try { result = res.json(); } catch(e) {
          try { result = JSON.parse(res.text()); } catch(e2) {}
        }

        this.log('用户接口返回: ' + JSON.stringify(result), '#8e8e93');

        if (result && result.code === 1 && result.data) {
          let d = result.data;

          this.userInfo.nick = d.nick || this.userInfo.nick;
          this.userInfo.id = d.id || this.userInfo.id;
          this.userInfo.money = d.money !== undefined ? d.money : this.userInfo.money;
          this.userInfo.point = d.point !== undefined ? d.point : this.userInfo.point;
          this.userInfo.power = d.power !== undefined ? d.power : this.userInfo.power;
          this.userInfo.powerText = ['普通用户', '管理员'][parseInt(this.userInfo.power)] || '普通用户';

          // 头像：优先用服务器返回的，否则用QQ头像API
          if (d.avatar) {
            this.userInfo.avatar = d.avatar;
          } else {
            // 从 id 中提取QQ号（去掉 @qq.com）
            let qq = String(d.id || this.userInfo.id).replace('@qq.com', '');
            if (qq && /^\d+$/.test(qq)) {
              this.userInfo.avatar = 'https://q1.qlogo.cn/g?b=qq&nk=' + qq + '&s=100';
            }
          }

          this.saveLoginSession();
          this.log('用户信息已更新: ' + this.userInfo.nick, '#34C759');
          this.loginRefreshLoading = false;
        } else if (result && result.code === 0 && String(result.msg || '').indexOf('登录已过期') !== -1) {
          if (retriedAfterRefresh) {
            this.loginRefreshLoading = false;
            this.log('cookie 刷新后仍获取失败，请重新登录', '#FF3B30');
            return;
          }

          const newCookie = await this.refreshCookieBySavedLogin();
          if (newCookie) {
            this.loginRefreshLoading = false;
            this.fetchUserInfo(true);
            return;
          }

          this.loginRefreshLoading = false;
          this.log('自动刷新 cookie 失败，请重新登录', '#FF3B30');
        } else {
          this.loginRefreshLoading = false;
          this.log('获取用户信息失败', '#FF9500');
        }
      }).catch(err => {
        this.loginRefreshLoading = false;
        this.log('用户信息请求异常: ' + err, '#FF9500');
      });
    },

    /** 确认退出登录 */
    executeLogout() {
      this.isLoggedIn = false;
      this.userInfo = {
        id: '', nick: '', avatar: '',
        money: 0, point: 0, power: 0,
        powerText: '普通用户', cookie: '', pw: ''
      };
      this.loginForm = { id: '', pw: '' };
      this.showLogoutModal = false;
      this.clearLoginSession();
      this.log('已退出登录', '#FF9500');
    },

    copyCookieToClipboard() {
      if (!this.userInfo.cookie) {
        this.log('暂无登录凭证', '#FF9500');
        return;
      }
      if (!this.Dbase) {
        this.log('数据库模块不可用', '#FF3B30');
        return;
      }
      try {
        let history = this.Dbase.read('tools_clipboard_history');
        if (!Array.isArray(history)) history = [];
        
        const cookieStr = String(this.userInfo.cookie);
        const idx = history.indexOf(cookieStr);
        if (idx >= 0) history.splice(idx, 1);
        history.unshift(cookieStr);
        
        if (history.length > 50) {
          history = history.slice(0, 50);
        }
        
        this.Dbase.write('tools_clipboard_history', history);
        this.log('Cookie 已复制到软键盘剪切板', '#34C759');
      } catch (e) {
        this.log('写入剪切板失败: ' + (e && e.message ? e.message : e), '#FF3B30');
      }
    },

    // ==========================================
    // 原有方法（保持不变）
    // ==========================================

    checkAll() {
      if (!this.bridgeReady) return;
      try {
        let status = this.shell.getSystemStatus();
        let screenStr = '未知';
        let rotationStr = '未知';
        try {
          let size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            let w = Number(size.width) || 0;
            let h = Number(size.height) || 0;
            let r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              let t = w; w = h; h = t;
            }
            screenStr = `${w} × ${h}`;
          }
          if (size && size.rotation !== undefined && size.rotation !== null && size.rotation !== '') {
            rotationStr = `${size.rotation}°`;
          }
        } catch(e) {}
        this.screenInfo = screenStr;
        this.screenRotation = rotationStr;

        try {
          let checkAdb = this.shell.exec(`ls ${this.adbFilePath}`);
          let out = (typeof checkAdb === 'object' ? checkAdb.output : checkAdb) || "";
          let fileExists = out.indexOf('No such file') === -1 && out.trim() !== '';
          this.adbState = !!this.adaptationConfigs.adbSkipPassword || fileExists;
          if (this.adbState && !fileExists) {
            try { this.shell.exec(`touch ${this.adbFilePath}`); } catch(syncErr) {}
          }
        } catch(e) {
          this.adbState = !!this.adaptationConfigs.adbSkipPassword;
        }

        if (status) {
          this.audioDriver = { ready: !!status.audioReady, name: status.audioName || '未加载' };
          this.videoDriver = { ready: !!status.videoReady, name: status.videoName || '未加载' };
          this.btQuality = typeof status.btQuality === 'number' ? status.btQuality : -1;
          this.btProcess = this.btQuality >= 0 ? '运行中' : '未运行';
        }
      } catch (e) {
        this.log('状态读取失败', '#FF3B30');
      }
    },

    selectNav(i) {
      this.activeNav = i;
      if (this.compactPortrait) this.portraitSettingsDetail = true;
      if (i === 2) {
        this.$nextTick(() => this.scrollLogToBottom());
      } else if (i === 3 && this.updateStep === 'idle') {
        this.checkUpdate();
      } else if (i === 4) {
        this.loadDbList();
      } else if (i === 8) {
        this.refreshDeviceInfo();
      }
    },

    loadDbList() {
      if (!this.Dbase || typeof this.Dbase.list !== 'function') {
        this.log('数据库模块不可用', '#FF3B30');
        return;
      }
      try {
        let list = this.Dbase.list();
        if (Array.isArray(list)) {
          this.dbFiles = list.sort();
        }
      } catch(e) {
        this.log('读取数据库列表失败', '#FF3B30');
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
        this.log('已删除数据库: ' + this.dbToDelete, '#FF9500');
        this.showDbDeleteModal = false;
        this.dbToDelete = '';
        this.loadDbList();
      } catch(e) {
        this.log('删除数据库失败', '#FF3B30');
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
        this.adaptationConfigs.keyboardKeyPreviewEnabled = this.adaptationConfigs.keyboardKeyPreviewEnabled !== false;
        this.adaptationConfigs.disableSystemWhitelist = !!this.adaptationConfigs.disableSystemWhitelist;
        this.adaptationConfigs.adbSkipPassword = !!this.adaptationConfigs.adbSkipPassword;
        this.adaptationConfigs.developerPageUnlocked = !!this.adaptationConfigs.developerPageUnlocked;
        this.adaptationConfigs.useDesktopImageBackground = !!this.adaptationConfigs.useDesktopImageBackground;
        this.adaptationConfigs.desktopBackgroundImagePath = String(this.adaptationConfigs.desktopBackgroundImagePath || '').replace(/^file:\/\//, '');
        this.adaptationConfigs.hidePasswordChangeEntry = !!this.adaptationConfigs.hidePasswordChangeEntry;
        this.adaptationConfigs.networkRouteMode = this.normalizeNetworkRouteMode(this.adaptationConfigs.networkRouteMode);
        setActiveNetworkRoute(this.adaptationConfigs.networkRouteMode);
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
          self.log('桌面背景图片已设置', '#34C759');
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
      this.log(label + '已' + (this.adaptationConfigs[key] ? '开启' : '关闭'), '#34C759');
    },

    toggleHidePasswordChangeEntry() {
      this.adaptationConfigs.hidePasswordChangeEntry = !this.adaptationConfigs.hidePasswordChangeEntry;
      if (this.Dbase) {
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      }
      this.searchSecretRepeatCount = 0;
      this.lastSearchSecretInput = '';
      this.log(
        this.adaptationConfigs.hidePasswordChangeEntry
          ? '密码修改入口已隐藏，可在搜索框重复输入密码两次恢复显示'
          : '密码修改入口已显示',
        this.adaptationConfigs.hidePasswordChangeEntry ? '#FF9500' : '#34C759'
      );
    },


    normalizeNetworkRouteMode(mode) {
      if (mode === 'cdn_cn2') return 'cdn_cn2';
      if (mode === 'suqian_bgp') return 'suqian_bgp';
      return 'direct';
    },

    getNetworkRouteLabel(mode) {
      let normalized = this.normalizeNetworkRouteMode(mode);
      for (let i = 0; i < this.networkRouteOptions.length; i++) {
        if (this.networkRouteOptions[i].value === normalized) {
          return this.networkRouteOptions[i].label;
        }
      }
      return '香港三网直连（CN2+CMI+CUG）';
    },

    selectNetworkRoute(mode) {
      let nextMode = this.normalizeNetworkRouteMode(mode);
      let currentMode = this.normalizeNetworkRouteMode(this.adaptationConfigs.networkRouteMode);

      if (currentMode === nextMode) {
        return;
      }

      this.adaptationConfigs.networkRouteMode = nextMode;
      if (this.Dbase) {
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      }
      setActiveNetworkRoute(nextMode);
      this.log('线路已切换为 ' + this.getNetworkRouteLabel(nextMode) + '，重新打开相关页面后生效', '#34C759');
    },
    tryRevealHiddenPasswordEntry(rawInput) {
      let raw = String(rawInput || '').trim();
      if (!this.adaptationConfigs.hidePasswordChangeEntry) {
        this.searchSecretRepeatCount = 0;
        this.lastSearchSecretInput = raw;
        return;
      }

      let secret = String(this.adaptationConfigs.desktopEntrySecret || '1999').trim();
      if (!raw || raw !== secret) {
        this.searchSecretRepeatCount = 0;
        this.lastSearchSecretInput = raw;
        return;
      }

      if (this.lastSearchSecretInput === raw) {
        this.searchSecretRepeatCount += 1;
      } else {
        this.lastSearchSecretInput = raw;
        this.searchSecretRepeatCount = 1;
      }

      if (this.searchSecretRepeatCount >= 2) {
        this.adaptationConfigs.hidePasswordChangeEntry = false;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.searchSecretRepeatCount = 0;
        this.lastSearchSecretInput = '';
        this.log('密码修改入口已重新显示', '#34C759');
      }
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

    writeSettingAtomic(tableName, value) {
      if (!this.Dbase) return false;
      try {
        if (typeof this.Dbase.writeAtomic === 'function') {
          return this.Dbase.writeAtomic(tableName, value) === true;
        }
        this.Dbase.write(tableName, value);
        return true;
      } catch (e) {
        return false;
      }
    },

    saveBtStartupQuality(level) {
      const nextValue = typeof level === 'number' && level >= 0 ? level : null;
      if (!this.writeSettingAtomic('sys_bt_quality_startup', nextValue)) return false;
      this.btStartupQuality = nextValue;
      return true;
    },

    applyHostsRuntime(enabled) {
      if (!this.shell) return false;
      try {
        const result = enabled
          ? this.shell.exec(
              `sh -c 'cp /etc/hosts /userdisk/myhosts; ` +
                `grep -q "api-overmind.youdao.com" /userdisk/myhosts || echo "127.0.0.1 api-overmind.youdao.com" >> /userdisk/myhosts; ` +
                `mount --bind /userdisk/myhosts /etc/hosts; ` +
                `grep -q " /etc/hosts " /proc/mounts'`
            )
          : this.shell.exec(
              `sh -c '(umount /etc/hosts || umount -l /etc/hosts) 2>/dev/null; ` +
                `! grep -q " /etc/hosts " /proc/mounts'`
            );
        return !!result && result.code === 0;
      } catch (e) {
        return false;
      }
    },

    startupHookOptions(overrides) {
      const source = overrides || {};
      const qualityValue = Object.prototype.hasOwnProperty.call(source, 'bluetoothQuality')
        ? source.bluetoothQuality
        : this.btStartupQuality;
      return {
        adbVerified: Object.prototype.hasOwnProperty.call(source, 'adbVerified')
          ? !!source.adbVerified
          : !!this.adbState,
        disableSystemWhitelist: Object.prototype.hasOwnProperty.call(source, 'disableSystemWhitelist')
          ? !!source.disableSystemWhitelist
          : !!this.adaptationConfigs.disableSystemWhitelist,
        bluetoothQuality: typeof qualityValue === 'number' && qualityValue >= 0
          ? Math.min(255, Math.floor(qualityValue))
          : null
      };
    },

    reconcileStartupHookState(overrides, behavior) {
      const opts = behavior || {};
      if (!this.shell || typeof this.shell.reconcileStartupHook !== 'function') {
        if (!opts.silent) this.log('开机配置保存失败，原启动脚本未修改', '#FF3B30');
        return { ok: false, result: 'error', errorCategory: 'bridge_unavailable' };
      }
      let result = null;
      try {
        result = this.shell.reconcileStartupHook(this.startupHookOptions(overrides));
      } catch (e) {
        result = { ok: false, result: 'error', errorCategory: 'bridge_exception' };
      }
      if (!result || result.ok !== true) {
        if (!opts.silent) this.log('开机配置保存失败，原启动脚本未修改', '#FF3B30');
        return result || { ok: false, result: 'error', errorCategory: 'empty_result' };
      }
      if (result.result === 'legacy_migrated') {
        this.log('检测到旧版启动脚本，已备份并迁移；更早被覆盖的内容无法自动恢复', '#FF9500');
      }
      return result;
    },

    toggleDisableSystemWhitelist() {
      if (!this.shell) {
        this.log('Shell 不可用，无法执行该操作', '#FF3B30');
        return;
      }

      const oldConfigs = Object.assign({}, this.adaptationConfigs);
      const oldState = !!oldConfigs.disableSystemWhitelist;
      const nextState = !oldState;
      const persisted = this.reconcileStartupHookState({ disableSystemWhitelist: nextState });
      if (!persisted.ok) return;

      try {
        if (!this.applyHostsRuntime(nextState)) throw new Error('runtime_apply_failed');
        this.adaptationConfigs.disableSystemWhitelist = nextState;
        if (!this.writeSettingAtomic('sys_adaptation_configs', this.adaptationConfigs)) {
          throw new Error('config_commit_failed');
        }
        if (nextState) {
          this.log('禁用系统软件白名单已开启', '#34C759');
        } else {
          this.log('禁用系统软件白名单已关闭', '#FF9500');
        }
      } catch (e) {
        this.applyHostsRuntime(oldState);
        this.reconcileStartupHookState({ disableSystemWhitelist: oldState }, { silent: true });
        this.adaptationConfigs = oldConfigs;
        this.log('执行失败: ' + (e && e.message ? e.message : e), '#FF3B30');
      }
    },

    toggleAdb() {
      if (!this.bridgeReady || !this.shell) return;
      const oldConfigs = Object.assign({}, this.adaptationConfigs);
      const oldState = !!this.adbState;
      const nextState = !oldState;
      const persisted = this.reconcileStartupHookState({ adbVerified: nextState });
      if (!persisted.ok) return;

      try {
        let applied = typeof this.shell.toggleAdb === 'function'
          ? this.shell.toggleAdb(nextState)
          : null;
        if (applied !== true) throw new Error('runtime_apply_failed');
        this.adbState = nextState;
        this.adaptationConfigs.adbSkipPassword = nextState;
        if (!this.writeSettingAtomic('sys_adaptation_configs', this.adaptationConfigs)) {
          throw new Error('config_commit_failed');
        }
        if (nextState) {
          this.log('ADB 跳过密码已开启', '#34C759');
        } else {
          this.log('ADB 跳过密码已关闭', '#FF9500');
        }
      } catch (e) {
        try { this.shell.toggleAdb(oldState); } catch (restoreError) {}
        this.reconcileStartupHookState({ adbVerified: oldState }, { silent: true });
        this.adbState = oldState;
        this.adaptationConfigs = oldConfigs;
        this.log('执行失败: ' + (e && e.message ? e.message : e), '#FF3B30');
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
        this.log('Fetch 模块不可用，无法检查更新', '#FF3B30');
        return;
      }
      this.updateStep = 'checking';
      this.log('正在获取版本信息...', '#007aff');

      try {
        const res = await this.bridgeModule.Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 });
        if (res && res.ok) {
          let jsonStr = res.body || res.data;
          if (!jsonStr && typeof res.text === 'function') jsonStr = await res.text();
          let json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
          let latestVer = json ? (isCvi ? json.version_cvi : json.version) : null;
          if (json && latestVer) {
            this.latestVersion = latestVer;
            if (this.isNewerVersion(this.latestVersion, this.currentVersion)) {
              this.updateStep = 'found';
              this.log(`发现新版本: v${this.latestVersion}`, '#34C759');
            } else {
              this.updateStep = 'latest';
              this.log('当前已是最新版本', '#34C759');
            }
          }
        } else {
          this.updateStep = 'idle';
          this.log('获取版本号失败', '#FF3B30');
        }

        const logRes = await this.bridgeModule.Fetch.fetch(APP_VERSION_INFO_URL, { method: 'GET', timeout: 5000 });
        if (logRes && logRes.ok) {
          let text = logRes.body || logRes.data;
          if (!text && typeof logRes.text === 'function') text = await logRes.text();
          if (text) this.parseChangelog(text);
        }
      } catch (e) {
        this.updateStep = 'idle';
        this.log('网络请求异常: ' + e.message, '#FF3B30');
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
          if (!currentBlock) currentBlock = { version: '更新内容', lines: [] };
          currentBlock.lines.push(line);
        }
      }
      if (currentBlock) blocks.push(currentBlock);
      this.changelogList = blocks;
    },

    startDownload() {
      if (!this.shell) return;
      const fileName = isCvi ? `cvi_v${this.latestVersion}.amr` : `loli_v${this.latestVersion}.amr`;
      const downloadUrl = createAppDownloadUrl(fileName);
      this.downloadSavedPath = `/userdisk/Favorite/${fileName}`;
      this.updateStep = 'downloading';
      this.updateProgress = 0;
      this.log(`开始下载: ${fileName}`, '#007aff');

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
      this.log('正在执行安装指令...', '#FF9500');
      try {
        if (typeof this.shell.execAsync === 'function') {
          this.shell.execAsync(`miniapp_cli install "${this.downloadSavedPath}"`);
        } else {
          this.shell.exec(`miniapp_cli install "${this.downloadSavedPath}" > /dev/null 2>&1 &`);
        }
      } catch(e) {
        this.updateStep = 'ready';
        this.log('安装指令执行失败', '#FF3B30');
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
      this._dlPollBusy = false;
      this.dlPollTimer = setInterval(async () => {
        if (!this.dlShellPid) {
          this.stopDlPoll();
          return;
        }
        // exec 会 popen 后等子进程退出，下载期间每 500ms 冻结一次 JS 线程
        if (this._dlPollBusy) return;
        this._dlPollBusy = true;
        try {
          let running = '0';
          try {
            const check = await this.shellExecMaybeAsync(`sh -c "kill -0 ${this.dlShellPid} 2>/dev/null && echo 1 || echo 0"`);
            running = ((typeof check === 'object' ? check.output : check) || '').trim();
          } catch (e) {}
          if (running === '1') return;
          if (!this.dlPollTimer) return;

          let out = '';
          try {
            const check = await this.shellExecMaybeAsync(`ls -l "${this.downloadSavedPath}"`);
            out = (typeof check === 'object' ? check.output : check) || "";
          } catch (e2) {}
          this.stopDlPoll();
          this.finishDownloadByCheck(out.indexOf(fileName) !== -1);
        } finally {
          this._dlPollBusy = false;
        }
      }, 500);
    },
    shellExecMaybeAsync(cmd) {
      // 旧 .so 没有 execAsync，退回同步 exec，保证装机顺序无关
      if (this.shell && typeof this.shell.execAsync === 'function') {
        return this.shell.execAsync(cmd);
      }
      return Promise.resolve(this.shell.exec(cmd));
    },
    stopDlPoll() {
      if (this.dlPollTimer) clearInterval(this.dlPollTimer);
      this.dlPollTimer = null;
      this.dlShellPid = '';
    },
    killDlShellPid() {
      if (!this.shell || !this.dlShellPid) return;
      try {
        this.shell.exec(`sh -c "kill ${this.dlShellPid} >/dev/null 2>&1 || true"`);
      } catch (e) {}
      this.dlShellPid = '';
    },
    finishDownloadByCheck(ok) {
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = null;
      this.stopDlPoll();
      if (ok) {
        this.updateProgress = 100;
        this.updateStep = 'ready';
        this.log('下载完成，准备安装', '#34C759');
      } else {
        this.updateStep = 'found';
        this.log('文件下载失败或未找到', '#FF3B30');
      }
    },
    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

    setBtQuality(level) {
      if (!this.bridgeReady || this.btBusy) return;
      this.btBusy = true;
      const oldQuality = this.btStartupQuality;
      const oldRuntimeQuality = this.btQuality;
      const persisted = this.reconcileStartupHookState({ bluetoothQuality: level });
      if (!persisted.ok) {
        this.btBusy = false;
        return;
      }
      this.log(`请求注入 SBC Quality=${level} ...`, '#007aff');
      let applyResult = null;
      try { applyResult = this.shell.setBtQuality(level); } catch (applyError) {}
      // setBtQuality restarts BlueALSA asynchronously; its shell status may be
      // non-zero merely because no old process existed for killall.  Treat a
      // missing bridge result as dispatch failure, then use checkAll() below as
      // the authoritative runtime verification.
      if (!applyResult || typeof applyResult !== 'object') {
        this.reconcileStartupHookState({ bluetoothQuality: oldQuality }, { silent: true });
        this.btBusy = false;
        this.log('注入失败或服务未重启', '#FF3B30');
        return;
      }
      setTimeout(() => {
        this.checkAll();
        if (this.btQuality === level) {
          if (this.saveBtStartupQuality(level)) {
            this.log(`蓝牙已切换至 Quality=${level}`, '#34C759');
          } else {
            this.reconcileStartupHookState({ bluetoothQuality: oldQuality }, { silent: true });
            if (typeof oldRuntimeQuality === 'number' && oldRuntimeQuality >= 0) {
              try { this.shell.setBtQuality(oldRuntimeQuality); } catch (restoreError) {}
            }
            this.log('开机配置保存失败，原启动脚本未修改', '#FF3B30');
          }
        } else {
          this.reconcileStartupHookState({ bluetoothQuality: oldQuality }, { silent: true });
          if (typeof oldRuntimeQuality === 'number' && oldRuntimeQuality >= 0) {
            try { this.shell.setBtQuality(oldRuntimeQuality); } catch (restoreError) {}
          }
          this.log('注入失败或服务未重启', '#FF3B30');
        }
        this.btBusy = false;
      }, 1200);
    },

    safePercent(p) {
      const n = typeof p === 'number' ? p : parseFloat(String(p));
      if (isNaN(n)) return 0;
      if (n < 0) return 0;
      if (n > 100) return 100;
      return Math.round(n);
    },
    getShellOutput(res) {
      if (res === undefined || res === null) return '';
      if (typeof res === 'string') return res;
      if (typeof res === 'object') {
        if (typeof res.output === 'string') return res.output;
        if (typeof res.text === 'string') return res.text;
        if (typeof res.body === 'string') return res.body;
      }
      return String(res);
    },
    execSafe(cmd) {
      if (!this.shell || typeof this.shell.exec !== 'function') return '';
      try {
        const res = this.shell.exec(cmd);
        return this.getShellOutput(res).trim();
      } catch (e) {
        return '';
      }
    },
    async refreshDeviceInfo() {
      if (this.deviceInfoRefreshing) return;
      this.deviceInfoRefreshing = true;
      this.deviceInfoLoading = true;
      this.deviceInfoError = '';
      try {
        await this.loadDeviceInfo();
      } catch (e) {
        this.deviceInfoError = String(e && e.message ? e.message : e);
      } finally {
        this.deviceInfoLoading = false;
        this.deviceInfoRefreshing = false;
      }
    },
    parseRootFilesystem(mountLine) {
      const trimmed = String(mountLine || '').trim();
      if (!trimmed) return { type: '未知', mountOptions: '未知', readWrite: '未知' };
      const parts = trimmed.split(/\s+/).filter(Boolean);
      const type = parts[0] || '未知';
      const mountOptions = parts[1] || '未知';
      let readWrite = '未知';
      if (mountOptions.indexOf('rw') >= 0) readWrite = '读写 (rw)';
      else if (mountOptions.indexOf('ro') >= 0) readWrite = '只读 (ro)';
      return { type, mountOptions, readWrite };
    },
    async loadDeviceInfo() {
      if (!this.shell || typeof this.shell.exec !== 'function') throw new Error('Shell.exec 不可用');

      this.deviceInfoLoadingStep = '(1/7) 获取设备标识';
      const deviceIdOut = this.execSafe('sh -c "cat /etc/machine-id 2>/dev/null || cat /proc/sys/kernel/random/uuid 2>/dev/null"');
      this.deviceId = deviceIdOut ? String(deviceIdOut).trim().substring(0, 32) : '';

      this.deviceInfoLoadingStep = '(2/7) 获取网络地址';
      const ipOut = this.execSafe('sh -c "ip addr show wlan0 2>/dev/null | awk \'/inet / {print $2}\' | head -n 1 | cut -d/ -f1"');
      this.ipAddress = ipOut || this.execSafe('sh -c "ip -4 addr show 2>/dev/null | awk \'/inet / {print $2}\' | head -n 1 | cut -d/ -f1"');

      const slotOut = this.execSafe('sh -c "cat /proc/cmdline 2>/dev/null | sed -n \\"s/.*slot_suffix=\\\\(\\\\S*\\\\).*/\\\\1/p\\""');
      this.slotInfo = slotOut || '';

      this.deviceInfoLoadingStep = '(3/7) 获取系统版本';
      const modelOut = this.execSafe('uname -m');
      const kernelOut = this.execSafe('uname -r');
      const versionOut = this.execSafe('uname -s');
      this.systemInfo = { model: modelOut || '', kernel: kernelOut || '', version: versionOut || '' };

      this.deviceInfoLoadingStep = '(4/7) 获取根文件系统';
      const rootFsOut = this.execSafe('sh -c "mount 2>/dev/null | awk \'$3==\\"/\\" {print $5, $6; exit}\'"');
      this.rootFilesystem = this.parseRootFilesystem(rootFsOut);

      this.deviceInfoLoadingStep = '(5/7) 获取存储状态';
      try {
        if (this.shell.getStorageInfo) {
          const st = this.shell.getStorageInfo();
          if (st && typeof st === 'object') this.storageInfo = st;
        }
      } catch (e) {}

      this.deviceInfoLoadingStep = '(6/7) 获取内存状态';
      try {
        if (this.shell.getMemoryInfo) {
          const mem = this.shell.getMemoryInfo();
          if (mem && typeof mem === 'object') {
            // 注意：C++ 返回的是 {total, used, free, percent}
            this.memoryInfo.mem = Object.assign({}, this.memoryInfo.mem, mem);
          }
        }
      } catch (e) {}

      this.deviceInfoLoadingStep = '(7/7) 获取电池信息';
      let level = -1;
      let status = '';
      try {
        if (typeof this.shell.getBatteryInfoAsync === 'function') {
          // 为防止 getBatteryInfoAsync 挂起，增加 3s 超时逻辑
          const batteryPromise = this.shell.getBatteryInfoAsync();
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ level: -1, status: '超时' }), 3000));
          const r = await Promise.race([batteryPromise, timeoutPromise]);
          if (r && typeof r === 'object') {
            if (typeof r.level === 'number') level = r.level;
            if (typeof r.status === 'string') status = r.status;
          }
        }
      } catch (e) {
        console.error('getBatteryInfoAsync error:', e);
      }
      this.batteryLevel = level;
      this.batteryStatus = status;

      this.networkInterfaces = this.execSafe('sh -c "ip -4 addr show 2>/dev/null | head -n 120"');

      this.deviceInfoTimestamp = Date.now();
      this.deviceInfoLoadingStep = '';
    },
    formatTimestamp(ts) {
      const t = typeof ts === 'number' ? ts : parseInt(String(ts), 10);
      if (!t || isNaN(t)) return new Date().toLocaleString();
      return new Date(t).toLocaleString();
    },

    reloadDriver(type, title) {
      if (!this.bridgeReady) return;
      this.log(`执行 ${title} ...`, '#FF9500');
      let res = this.shell.reloadDriver(type);
      setTimeout(() => {
        this.checkAll();
        this.log(`${title} 完成 (Code: ${res ? res.code : -1})`, res && res.code === 0 ? '#34C759' : '#FF3B30');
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

      // 多位数字自动去除前导 0；单个 "0" 保持不变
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

      var keyboardOptions = { loadOptions: { inputMode: 'text' } };
      if (mode === 'loginPw' || mode === 'desktopEntrySecret') keyboardOptions.loadOptions.inputMode = 'password';
      else if (mode === 'desktopLyricOffset') keyboardOptions.loadOptions.inputMode = 'number';
      else if (mode === 'loginId') keyboardOptions.loadOptions.inputMode = 'english';
      const input = await openKeyboard(initText, keyboardOptions);
      if (input === null) return;

      if (mode === 'search') {
        this.searchText = String(input || '').trim();
        this.log('搜索: ' + this.searchText, '#007aff');
        var raw = String(this.searchText || '').trim();
        this.tryRevealHiddenPasswordEntry(raw);
        if (raw === '喵！' && !this.adaptationConfigs.developerPageUnlocked) {
          this.adaptationConfigs.developerPageUnlocked = true;
          if (this.Dbase) {
            try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
          }
          this.log('开发者页面已永久解锁', '#34C759');
        }
        if (raw === 'admin123456' || /^admin[0-9]{1,20}$/.test(raw)) {
          var token = raw.replace(/^admin/, '') || '123456';
          var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
          if (falcon && typeof falcon.navTo === 'function') {
            falcon.navTo('tools_admin', { token: token, from: 'tools_settings' });
          } else {
            this.log('无法打开管理页：$falcon.navTo 不可用', '#FF3B30');
          }
        }
        if (this.activeNav === 1 && !this.developerUnlocked) {
          this.activeNav = 0;
        }
      } else if (mode === 'loginId') {
        this.loginForm.id = String(input || '').replace(/[^0-9]/g, '').substring(0, 11);
        this.loginError = '';
      } else if (mode === 'loginPw') {
        this.loginForm.pw = String(input || '');
        this.loginError = '';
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
        this.log('桌面歌词时差同步值已设置为 ' + this.formatSeconds(num), '#34C759');
      } else if (mode === 'desktopEntrySecret') {
        let secret = this.normalizeDesktopEntrySecret(input, '1999');
        this.adaptationConfigs.desktopEntrySecret = secret;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
        }
        this.log('进入桌面暗号已设置为 ' + this.adaptationConfigs.desktopEntrySecret, '#34C759');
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
@import "../../styles/y07-portrait.css";
.root {
  width: 100%;
  height: 100%;
  flex-direction: row;
  background-color: #000000;
}

/* ===== 左侧导航栏 ===== */
.sidebar { width: 288px; height: 100%; }
.sidebar-content { padding: 18px; padding-right: 9px; }
.header-title { font-size: 25px; font-weight: bold; color: #ffffff; margin-bottom: 14px; }
.search-bar { flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 18px; padding: 9px 13px; margin-bottom: 14px; }
.search-icon { width: 14px; height: 14px; margin-right: 6px; }
.search-text { color: #8e8e93; font-size: 13px; }

/* ===== 账号卡片（新增） ===== */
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

/* ===== 右侧主面板 ===== */
.main-panel { flex: 1; height: 100%; }
.main-content { padding: 18px; padding-left: 9px; padding-bottom: 36px; }
.page { flex-direction: column; }
.section-title { font-size: 13px; color: #8e8e93; margin-left: 13px; margin-bottom: 7px; margin-top: 9px; }

/* ===== 通用卡片与列表项 ===== */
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

/* ===== 开关 Toggle ===== */
.toggle { width: 40px; height: 22px; border-radius: 11px; justify-content: center; padding: 2px; transition-property: background-color; transition-duration: 0.2s; }
.toggle-thumb { width: 18px; height: 18px; border-radius: 9px; background-color: #ffffff; transition-property: transform; transition-duration: 0.2s; }

/* ===== 日志列表 ===== */
.log-empty { padding: 27px; align-items: center; }
.log-empty-text { color: #8e8e93; font-size: 13px; }
.log-item { flex-direction: row; align-items: center; padding: 11px 16px; }
.log-time { font-size: 11px; color: #8e8e93; font-family: monospace; width: 58px; }
.log-dot { width: 5px; height: 5px; border-radius: 2.5px; margin-right: 9px; }
.log-msg { font-size: 13px; flex: 1; lines: 1; text-overflow: ellipsis; }

/* ===== 设备信息专属样式 ===== */
.update-time { padding-top: 12px; align-items: center; }
.update-time-text { font-size: 11px; color: #8e8e93; opacity: 0.7; }

/* ===== 软件更新 ===== */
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

/* ===== 弹窗 ===== */
.update-popup-overlay, .modal-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; }
.update-popup-card { width: 320px; background-color: #1c1c1e; border-radius: 20px; padding: 24px; align-items: center; border-width: 1px; border-style: solid; border-color: rgba(255, 255, 255, 0.1); }
.popup-title { color: #ffffff; font-size: 18px; font-weight: bold; margin-bottom: 12px; }
.popup-desc { color: #8e8e93; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 12px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #2c2c2e; color: #ffffff; margin-right: 10px; }
.btn-later:active { background-color: #3a3a3c; }
.btn-now { background-color: #34C759; color: #ffffff; margin-left: 10px; }
.btn-now:active { opacity: 0.8; }
.modal-select-card { width: 100%; border-radius: 16px; }

/* ===== 登录页专属样式（新增） ===== */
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
}

/* Y07 compact portrait: list and detail are separate phone pages. */
.settings-y07-portrait { width: 936px; height: 1994px; flex-direction: column; background-color: #101012; }
.y07-sidebar { width: 936px; height: 1994px; border-right-width: 0; }
.y07-sidebar-content { width: 936px; padding-top: 83px; padding-left: 42px; padding-right: 42px; padding-bottom: 83px; }
.y07-header-title { font-size: 62px; line-height: 86px; margin-bottom: 30px; color: #ffffff; }
.y07-search-bar { width: 852px; min-height: 125px; border-radius: 28px; padding-left: 30px; padding-right: 30px; margin-bottom: 26px; }
.y07-search-icon { width: 52px; height: 52px; margin-right: 20px; }
.y07-search-text { font-size: 34px; }
.y07-account-card { width: 852px; border-radius: 32px; margin-bottom: 26px; }
.y07-account-row { min-height: 166px; padding: 24px 30px; }
.y07-account-avatar { width: 104px; height: 104px; border-radius: 52px; }
.y07-account-avatar-placeholder { width: 104px; height: 104px; border-radius: 52px; }
.y07-account-name { font-size: 44px; }
.y07-account-hint { font-size: 34px; }
.y07-card { width: 100%; border-radius: 28px; }
.y07-item { min-height: 146px; padding: 24px 30px; }
.y07-icon-box { width: 94px; height: 94px; border-radius: 22px; margin-right: 24px; }
.y07-icon-img { width: 52px; height: 52px; }
.y07-item-title { font-size: 42px; line-height: 56px; }
.y07-item-subtitle { font-size: 34px; line-height: 46px; }
.y07-main-panel { width: 936px; height: 1994px; }
.y07-main-content { width: 936px; padding-top: 229px; padding-left: 42px; padding-right: 42px; padding-bottom: 83px; }
.portrait-settings-appbar { position: absolute; left: 0; right: 0; top: 0; height: 208px; padding-top: 83px; padding-left: 42px; padding-right: 42px; flex-direction: row; align-items: center; background-color: #19191c; }
.portrait-settings-back { width: 125px; height: 125px; border-radius: 63px; align-items: center; justify-content: center; background-color: rgba(255,255,255,0.08); margin-right: 18px; }
.portrait-settings-back-text { color: #ffffff; font-size: 76px; line-height: 92px; }
.portrait-settings-title { color: #ffffff; font-size: 44px; lines: 1; text-overflow: ellipsis; flex: 1; }
.y07-section-title { font-size: 38px; margin-top: 28px; margin-bottom: 16px; margin-left: 14px; }
.y07-status-text { font-size: 36px; }
.y07-arrow { font-size: 52px; }
.y07-update-popup-card { width: 852px; border-radius: 32px; padding: 42px; }
.y07-modal-select-card { width: 852px; border-radius: 32px; }
.y07-popup-title { font-size: 42px; }
.y07-popup-desc { font-size: 32px; line-height: 46px; }
.y07-popup-btn { min-height: 125px; font-size: 32px; }
</style>
