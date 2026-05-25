<template>
  <div class="root">
    
    <scroller class="sidebar" show-scrollbar="false" over-scroll="60" over-fling="60">
      <div class="sidebar-content">
        <text class="header-title">设置</text>
        
        <div class="search-bar">
          <image class="search-icon" :src="require('./src/res/imgs/svg_search.png')"></image>
          <text class="search-text">搜索系统设置项</text>
        </div>

        <div class="card">
          <div v-for="(item, i) in navItems" :key="i">
            <div class="item" @click="selectNav(i)" :style="{ backgroundColor: activeNav === i ? '#2c2c2e' : 'transparent' }">
              <div class="icon-box" :style="{ backgroundColor: item.bg }">
                <image class="icon-img" :src="item.icon" resize="contain"></image>
              </div>
              <div class="item-body">
                <text class="item-title">{{ item.label }}</text>
                <text class="item-subtitle" v-if="item.sub">{{ item.sub }}</text>
              </div>
              <div v-if="i === 1" class="mini-dot" :style="{ backgroundColor: bridgeReady ? '#34C759' : '#FF3B30' }"></div>
            </div>
            <div class="divider" v-if="i < navItems.length - 1"></div>
          </div>
        </div>
      </div>
    </scroller>

    <scroller class="main-panel" show-scrollbar="false" ref="mainScroller" over-scroll="60" over-fling="60">
      <div class="main-content">
        
        <!-- ================= 0. 蓝牙设置 ================= -->
        <div v-if="activeNav === 0" class="page">
          <text class="section-title">状态与信息</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">SBC Quality</text>
                <text class="item-subtitle">当前蓝牙音频编码等级</text>
              </div>
              <text class="status-text" :style="{ color: btQuality >= 2 ? '#34C759' : '#8e8e93' }">{{ btQualityLabel }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">服务状态</text>
              </div>
              <text class="status-text">{{ btProcess }}</text>
            </div>
          </div>

          <text class="section-title">切换音质</text>
          <div class="card">
            <div class="item" @click="setBtQuality(0)">
              <div class="item-body">
                <text class="item-title">以 Quality 0 启动</text>
                <text class="item-subtitle">标准质量 · 默认参数</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setBtQuality(2)">
              <div class="item-body">
                <text class="item-title">以 Quality 2 启动</text>
                <text class="item-subtitle">高音质 · 推荐使用</text>
              </div>
              <div class="badge"><text class="badge-text">推荐</text></div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setBtQuality(3)">
              <div class="item-body">
                <text class="item-title">以 Quality 3 启动</text>
                <text class="item-subtitle">极高音质 · 实验性</text>
              </div>
              <div class="badge-orange"><text class="badge-text-orange">实验</text></div>
            </div>
          </div>

          <text class="section-title">蓝牙编码</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">当前编码</text>
                <text class="item-subtitle">bluealsa-cli 状态</text>
              </div>
              <text v-if="btInfoLoading" class="status-text">刷新中</text>
              <text v-else-if="!btInfoLoaded" class="status-text">未刷新</text>
              <text v-else-if="!btCliReady" class="status-text">未安装</text>
              <text v-else-if="btCodecs.length === 0" class="status-text">未连接</text>
              <text v-else class="status-text" style="color: #34C759">{{ btSelectedCodec }}</text>
            </div>
            <div v-for="(codec, ci) in btCodecItems" :key="codec.id || ('codec-' + ci)">
              <div class="divider"></div>
              <div class="item" @click="switchBtCodec(codec.name)">
                <div class="item-body">
                  <div class="codec-title-row">
                    <text class="item-title">{{ codec.name }}</text>
                    <text v-if="codec.active" class="codec-current-inline">当前</text>
                  </div>
                  <text class="item-subtitle">{{ codec.desc }}</text>
                </div>
                <text v-if="codec.active" class="status-text" style="color: #34C759">当前</text>
                <text v-else class="arrow">›</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="refreshBtInfo">
              <div class="item-body">
                <text class="item-title" style="color: #007aff;">刷新蓝牙信息</text>
                <text class="item-subtitle">重新扫描 codec / 设备列表</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 1. 开发者选项 ================= -->
        <div v-if="activeNav === 1" class="page">
          <text class="section-title">路线选择</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">{{ apiRouteLabel }}</text>
                <text class="item-subtitle">{{ apiRouteDesc }} · 影响漫画、Iwara、AI、音乐、B站</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="selectApiRoute('beijing')">
              <div class="item-body">
                <div class="codec-title-row">
                  <text class="item-title">北京路线</text>
                  <text v-if="apiRouteKey === 'beijing'" class="codec-current-inline">当前</text>
                </div>
                <text class="item-subtitle">大陆节点，通常延迟更低</text>
              </div>
              <text v-if="apiRouteKey === 'beijing'" class="status-text" style="color: #34C759">已选</text>
              <text v-else class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="selectApiRoute('hk')">
              <div class="item-body">
                <div class="codec-title-row">
                  <text class="item-title">HK路线</text>
                  <text v-if="apiRouteKey === 'hk'" class="codec-current-inline">当前</text>
                </div>
                <text class="item-subtitle">香港节点，适合部分跨境网络环境</text>
              </div>
              <text v-if="apiRouteKey === 'hk'" class="status-text" style="color: #34C759">已选</text>
              <text v-else class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="editCustomApiRoute">
              <div class="item-body">
                <div class="codec-title-row">
                  <text class="item-title">自定义路线</text>
                  <text v-if="apiRouteKey === 'custom'" class="codec-current-inline">当前</text>
                </div>
                <text class="item-subtitle">{{ apiRouteKey === 'custom' ? '已启用自定义地址' : '手动输入自定义地址' }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="resetApiBase">
              <div class="item-body"><text class="item-title" style="color: #8e8e93;">恢复默认路线</text></div>
              <text class="arrow">›</text>
            </div>
          </div>

          <text class="section-title">系统调试</text>
          <div class="card">
            <div class="item" @click="toggleAdb">
              <div class="item-body">
                <text class="item-title">ADB 跳过密码</text>
                <text class="item-subtitle">{{ adbState ? '验证文件已存在' : '验证文件不存在' }}</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adbState ? '#007aff' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adbState ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">日志等级</text>
          <div class="card">
            <div class="item" @click="setLogLevel(0)">
              <div class="item-body">
                <text class="item-title">NET · 全部</text>
                <text class="item-subtitle">记录所有日志（含网络请求）</text>
              </div>
              <text class="status-text" :style="{ color: logLevel === 0 ? '#34C759' : '#8e8e93' }">{{ logLevel === 0 ? '●' : '○' }}</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setLogLevel(1)">
              <div class="item-body">
                <text class="item-title">DEBUG · 调试</text>
                <text class="item-subtitle">记录调试及以上级别</text>
              </div>
              <text class="status-text" :style="{ color: logLevel === 1 ? '#34C759' : '#8e8e93' }">{{ logLevel === 1 ? '●' : '○' }}</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setLogLevel(2)">
              <div class="item-body">
                <text class="item-title">INFO · 信息</text>
                <text class="item-subtitle">记录普通信息及以上级别</text>
              </div>
              <text class="status-text" :style="{ color: logLevel === 2 ? '#007aff' : '#8e8e93' }">{{ logLevel === 2 ? '●' : '○' }}</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setLogLevel(3)">
              <div class="item-body">
                <text class="item-title">WARN · 警告</text>
                <text class="item-subtitle">仅记录警告和错误</text>
              </div>
              <text class="status-text" :style="{ color: logLevel === 3 ? '#FF9500' : '#8e8e93' }">{{ logLevel === 3 ? '●' : '○' }}</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setLogLevel(4)">
              <div class="item-body">
                <text class="item-title">ERROR · 错误</text>
                <text class="item-subtitle">仅记录错误（默认）</text>
              </div>
              <text class="status-text" :style="{ color: logLevel === 4 ? '#FF3B30' : '#8e8e93' }">{{ logLevel === 4 ? '●' : '○' }}</text>
            </div>
          </div>

          <text class="section-title">日志操作</text>
          <div class="card">
            <div class="item" @click="copyLogToFavorite">
              <div class="item-body">
                <text class="item-title" style="color: #007aff;">复制日志到 Favorite</text>
                <text class="item-subtitle">将 loli_s6_dev.txt 复制到 /userdisk/Favorite</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>

          <text class="section-title">驱动状态</text>
          <div class="card">
            <div class="item">
              <div class="item-body"><text class="item-title">音频驱动</text></div>
              <text class="status-text">{{ audioDriver.name }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">视频驱动</text></div>
              <text class="status-text">{{ videoDriver.name }}</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">屏幕分辨率</text></div>
              <text class="status-text">{{ screenInfo }}</text>
            </div>
          </div>
          <text class="section-title">高级操作</text>
          <div class="card">
            <div class="item" @click="reloadDriver('network', '重载网卡')">
              <div class="item-body">
                <text class="item-title">重载网卡</text>
                <text class="item-subtitle">insmod bes2600.ko</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="reloadDriver('audio', '重载音频')">
              <div class="item-body">
                <text class="item-title">重载音频</text>
                <text class="item-subtitle">重启 audioserver</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="reloadDriver('video', '重载视频')">
              <div class="item-body">
                <text class="item-title">重载视频</text>
                <text class="item-subtitle">重启 surfaceflinger</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>

          <text class="section-title">设备信息</text>
          <div class="card">
            <div class="item" @click="refreshDeviceInfo">
              <div class="item-body"><text class="item-title" style="color: #007aff;">刷新信息</text></div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">主机名</text>
                <text class="item-subtitle">{{ devInfo.hostname }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">内核版本</text>
                <text class="item-subtitle">{{ devInfo.kernel }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">系统架构</text>
                <text class="item-subtitle">{{ devInfo.arch }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">CPU 型号</text>
                <text class="item-subtitle">{{ devInfo.cpu }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">CPU 核心数</text>
                <text class="item-subtitle">{{ devInfo.cpuCores }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">内存总量</text>
                <text class="item-subtitle">{{ devInfo.memTotal }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">可用内存</text>
                <text class="item-subtitle">{{ devInfo.memFree }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">磁盘使用</text>
                <text class="item-subtitle">{{ devInfo.disk }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">系统负载</text>
                <text class="item-subtitle">{{ devInfo.loadavg }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">运行时间</text>
                <text class="item-subtitle">{{ devInfo.uptime }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">IP 地址</text>
                <text class="item-subtitle">{{ devInfo.ip }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">MAC 地址</text>
                <text class="item-subtitle">{{ devInfo.mac }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">温度</text>
                <text class="item-subtitle">{{ devInfo.temp }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">进程数</text>
                <text class="item-subtitle">{{ devInfo.procs }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">系统时间</text>
                <text class="item-subtitle">{{ devInfo.datetime }}</text>
              </div>
            </div>
          </div>

          <text class="section-title">硬件唯一标识</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">设备原厂 SN</text>
                <text class="item-subtitle">{{ devInfo.sn }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">eMMC CID</text>
                <text class="item-subtitle">{{ devInfo.emmcCid }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">WiFi MAC</text>
                <text class="item-subtitle">{{ devInfo.wifiMac }}</text>
              </div>
            </div>
          </div>

          <text class="section-title">框架信息（$falcon.env）</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">运行平台</text>
                <text class="item-subtitle">{{ devInfo.falconPlatform }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">HaaS UI 版本</text>
                <text class="item-subtitle">{{ devInfo.falconFwVer }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">Vue 版本</text>
                <text class="item-subtitle">{{ devInfo.falconVueVer }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">屏幕分辨率</text>
                <text class="item-subtitle">{{ devInfo.falconScreen }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">硬件型号</text>
                <text class="item-subtitle">{{ devInfo.falconDevice }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">应用 ID</text>
                <text class="item-subtitle">{{ devInfo.falconAppId }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">应用名称</text>
                <text class="item-subtitle">{{ devInfo.falconAppName }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">应用版本</text>
                <text class="item-subtitle">{{ devInfo.falconAppVer }}</text>
              </div>
            </div>
          </div>

          <text class="section-title">框架 JSAPI 查询</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">电池状态</text>
                <text class="item-subtitle">{{ devInfo.battery }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">系统信息（原始）</text>
                <text class="item-subtitle">{{ devInfo.sysInfoRaw || '刷新后显示' }}</text>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item">
              <div class="item-body">
                <text class="item-title">设备信息（原始）</text>
                <text class="item-subtitle">{{ devInfo.devInfoRaw || '刷新后显示' }}</text>
              </div>
            </div>
          </div>
        </div>

        <!-- ================= 2. 操作日志 ================= -->
        <div v-if="activeNav === 2" class="page">
          <text class="section-title">实时日志</text>
          <div class="card">
            <div v-if="logs.length === 0" class="log-empty">
              <text class="log-empty-text">暂无日志</text>
            </div>
            <div v-for="(item, i) in logs" :key="i">
              <div class="log-item" :ref="'logRow' + i">
                <text class="log-time">{{ item.time }}</text>
                <div class="log-dot" :style="{ backgroundColor: item.color }"></div>
                <text class="log-msg" :style="{ color: item.color }">{{ item.msg }}</text>
              </div>
              <div class="divider" v-if="i < logs.length - 1"></div>
            </div>
          </div>
          
          <div class="card" style="margin-top: 14px;">
            <div class="item" @click="clearLogs">
              <div class="item-body"><text class="item-title" style="color: #FF3B30; text-align: center;">清空全部日志</text></div>
            </div>
          </div>
        </div>

        <!-- ================= 3. 软件版本 ================= -->
        <div v-if="activeNav === 3" class="page">
          <div class="update-header">
            <text class="app-brand">LoliAPP</text>
            <text class="app-version">当前版本：v{{ currentVersion }}</text>
            <text class="app-version">构建数字代码：{{ buildCode }}</text>
            <text class="app-disclaimer">本APP的部分图标来自项目“补全计划-ONE”，部分图标采用 GPT-Image2 重绘。若侵权，请联系软件开发者。</text>
            <text class="status-txt" :style="{ marginTop: '10px', color: updateStatusColor }">{{ updateStatusText }}</text>
            <div class="update-btn" :style="updateActionDisabled ? { opacity: 0.55 } : {}" @click="refreshUpdateInfo">
              <text class="update-btn-txt">{{ updateChecking ? '检查中...' : '刷新版本列表' }}</text>
            </div>
            <text class="update-note">数据源：GitHub `app/cvi-ffmpeg/{{ updateDir }}` · 设备型号：{{ deviceModel }}</text>
          </div>

          <text class="section-title">最新安装包</text>
          <div class="card">
            <div v-if="latestPackage" class="item" @click="confirmInstallPackage(latestPackage)">
              <div class="item-body">
                <text class="item-title">v{{ latestPackage.version }}</text>
                <text class="item-subtitle">{{ latestPackage.name }} · {{ formatSize(latestPackage.size) }}</text>
              </div>
              <text class="arrow" style="font-size: 13px; color: #34C759;">{{ installActionLabel(latestPackage) }}</text>
            </div>
            <div v-else class="log-empty">
              <text class="log-empty-text">{{ updateChecking ? '正在读取版本列表...' : '还没有拿到远端版本列表' }}</text>
            </div>
          </div>

          <text class="section-title">可用安装包</text>
          <div class="card">
            <div v-if="remotePackages.length === 0" class="log-empty">
              <text class="log-empty-text">{{ updateChecking ? '正在读取版本列表...' : '没有发现可安装的 .amr 包' }}</text>
            </div>
            <div v-for="(pkg, i) in remotePackages" :key="pkg.name">
              <div class="item" @click="confirmInstallPackage(pkg)">
                <div class="item-body">
                  <text class="item-title">v{{ pkg.version }}</text>
                  <text class="item-subtitle">{{ pkg.name }} · {{ formatSize(pkg.size) }}</text>
                </div>
                <text class="arrow" style="font-size: 13px; color: #FFA726;">{{ installActionLabel(pkg) }}</text>
              </div>
              <div class="divider" v-if="i < remotePackages.length - 1"></div>
            </div>
          </div>

          <text class="section-title">下载加速</text>
          <div class="card">
            <div v-for="(item, i) in updateProxyOptions" :key="item.key">
              <div class="item" @click="selectUpdateProxy(item.key)">
                <div class="item-body">
                  <div class="codec-title-row">
                    <text class="item-title">{{ item.label }}</text>
                    <text v-if="selectedUpdateProxy === item.key" class="codec-current-inline">当前</text>
                  </div>
                  <text class="item-subtitle">{{ item.desc }}</text>
                </div>
                <text v-if="selectedUpdateProxy === item.key" class="status-text" style="color: #34C759">已选</text>
                <text v-else class="arrow">›</text>
              </div>
              <div class="divider" v-if="i < updateProxyOptions.length - 1"></div>
            </div>
          </div>

          <text class="section-title">更新任务</text>
          <div class="card">
            <div class="item">
              <div class="item-body">
                <text class="item-title">{{ updateTaskTitle }}</text>
                <text class="item-subtitle">{{ updateTaskDetail }}</text>
              </div>
            </div>
            <div v-if="updateBusy" class="update-progress-box" style="align-self: stretch;">
              <div class="progress-track">
                <div class="progress-bar" :style="{ width: updateProgress + '%' }"></div>
              </div>
              <text class="status-txt" style="margin-top: 8px;">{{ updateProgress }}%</text>
            </div>
            <div v-if="updateLastPackagePath" class="item">
              <div class="item-body">
                <text class="item-subtitle">本地包路径：{{ updateLastPackagePath }}</text>
              </div>
            </div>
          </div>

        </div>

        <!-- ================= 4. 数据管理 (新增) ================= -->
        <div v-if="activeNav === 4" class="page">
          <text class="section-title">本地数据库管理 ({{ dbFiles.length }})</text>
          <div class="card">
            <div v-if="dbFiles.length === 0" class="log-empty">
              <text class="log-empty-text">暂无数据库文件</text>
            </div>
            <div v-for="(db, i) in dbFiles" :key="i">
              <div class="item" @click="confirmDeleteDb(db)">
                <div class="item-body">
                  <text class="item-title">{{ db }}.db</text>
                </div>
                <text class="arrow" style="color: #FF3B30; font-size: 13px;">删除</text>
              </div>
              <div class="divider" v-if="i < dbFiles.length - 1"></div>
            </div>
          </div>
        </div>

        <!-- ================= 5. 适配选项 (新增) ================= -->
        <div v-if="activeNav === 5" class="page">
          <text class="section-title">设备适配与兼容性</text>
          <div class="card">
            <!-- P5 视频坐标 -->
            <div class="item" @click="toggleAdaptationConfig('p5VideoCoords', 'P5 视频坐标')">
              <div class="item-body">
                <text class="item-title">P5 视频坐标</text>
                <text class="item-subtitle">针对特定屏幕比例修复视频画面偏移问题</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.p5VideoCoords ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.p5VideoCoords ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            
            <div class="divider"></div>

            <!-- 使用原生软键盘 -->
            <div class="item" @click="toggleAdaptationConfig('nativeSoftKeyboard', '原生软键盘')">
              <div class="item-body">
                <text class="item-title">使用原生软键盘</text>
                <text class="item-subtitle">在输入框获得焦点时调用系统的虚拟键盘</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.nativeSoftKeyboard ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.nativeSoftKeyboard ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </scroller>

    <!-- 数据库删除确认弹窗 -->
    <div v-if="showDbDeleteModal" class="modal-overlay" @click="showDbDeleteModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">确认删除</text>
        <text class="popup-desc">确定要删除数据库 [{{ dbToDelete }}] 吗？此操作不可恢复，可能导致应用对应的数据丢失。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showDbDeleteModal = false">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF3B30;" @click="executeDeleteDb">确认删除</text>
        </div>
      </div>
    </div>

    <div v-if="showUpdateInstallModal" class="modal-overlay" @click="showUpdateInstallModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">安装更新</text>
        <text class="popup-desc">{{ updateInstallDesc }}</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showUpdateInstallModal = false">取消</text>
          <text class="popup-btn btn-now" @click="startInstallPackage">开始安装</text>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
import { nowVersion, buildCode as generatedBuildCode, deviceModel, updateDir } from '../../res/version.js';
import {
  DEFAULT_API_BASE,
  ROUTE_BEIJING,
  ROUTE_HK,
  ROUTE_CUSTOM,
  loadApiBase,
  saveApiBase,
  loadApiRoute,
  saveApiRoute,
  getApiRouteLabel
} from '../../utils/api-config.js';

export default {
  data() {
    return {
      bridgeModule: null, 
      bridgeReady: false,
      shell: null,
      video: null,
      Dbase: null,
      activeNav: 0,
      apiBase: DEFAULT_API_BASE,
      apiRouteKey: ROUTE_HK,
      
      navItems: [
        { label: '蓝牙', sub: '音频编码设置', icon: require('./src/res/imgs/bluetooth.png'), bg: '#3A9BFF' },
        { label: '开发者选项', sub: '底层驱动与调试', icon: require('./src/res/imgs/developer.png'), bg: '#7D7AFF' },
        { label: '操作日志', sub: '系统反馈记录', icon: require('./src/res/imgs/log.png'), bg: '#4CD964' },
        { label: '软件版本', sub: '关于应用', icon: require('./src/res/imgs/version.png'), bg: '#FFA726' },
        // 新增的导航
        { label: '数据管理', sub: '本地存储与缓存', icon: require('./src/res/imgs/files.png'), bg: '#FF2D55' },
        { label: '适配选项', sub: '设备兼容性设置', icon: require('./src/res/imgs/settings.png'), bg: '#5856D6' }
      ],

      // ===== 系统状态数据 =====
      adbState: false,
      adbFilePath: '/tmp/.adb_auth_verified',
      logLevel: -1, 
      btQuality: -1,
      btProcess: '未运行',
      btBusy: false,
      btCliReady: false,
      btPcmPath: '',
      btCodecs: [],
      btCodecItems: [],
      btSelectedCodec: '',
      btCodecBusy: false,
      btInfoLoaded: false,
      btInfoLoading: false,
      screenInfo: '获取中...',
      audioDriver: { ready: false, name: '获取中...' },
      videoDriver: { ready: false, name: '获取中...' },
      logs: [],

      devInfo: {
        hostname: '获取中...',
        kernel: '获取中...',
        arch: '获取中...',
        cpu: '获取中...',
        cpuCores: '获取中...',
        memTotal: '获取中...',
        memFree: '获取中...',
        disk: '获取中...',
        loadavg: '获取中...',
        uptime: '获取中...',
        ip: '获取中...',
        mac: '获取中...',
        temp: '获取中...',
        procs: '获取中...',
        datetime: '获取中...',
        sn: '获取中...',
        emmcCid: '获取中...',
        wifiMac: '获取中...',
        falconPlatform: '获取中...',
        falconFwVer: '获取中...',
        falconVueVer: '获取中...',
        falconScreen: '获取中...',
        falconDevice: '获取中...',
        falconAppId: '获取中...',
        falconAppName: '获取中...',
        falconAppVer: '获取中...',
        sysInfoRaw: '',
        devInfoRaw: '',
        battery: '获取中...'
      },

      // ===== 软件版本 =====
      currentVersion: nowVersion || '1.0.0',
      buildCode: generatedBuildCode || 'dev',
      deviceModel: deviceModel || 's6',
      updateDir: updateDir || 'x5-s6-s7',
      updateApiUrl: 'https://api.github.com/repos/penosext/youdao-pen-loli/contents/app/cvi-ffmpeg/' + updateDir + '?ref=main',
      updateWorkDir: '/userdisk/Favorite/loli_update',
      updateFeedFile: '/tmp/loli_update_feed.json',
      updateFeedStatusFile: '/tmp/loli_update_feed.status',
      updateDownloadStatusFile: '/tmp/loli_update_download.status',
      updateInstallStatusFile: '/tmp/loli_update_install.status',
      updateInstallLogFile: '/tmp/loli_update_install.log',
      updateChecking: false,
      updateDownloading: false,
      updateInstalling: false,
      updateProxyOptions: [
        { key: 'direct', label: 'GitHub 直连', prefix: '', desc: '直接访问 GitHub 原始安装包地址' },
        { key: 'gh_proxy', label: 'gh-proxy', prefix: 'https://gh-proxy.org/', desc: '通用加速线路' },
        { key: 'hk_gh_proxy', label: 'hk.gh-proxy', prefix: 'https://hk.gh-proxy.org/', desc: '香港加速线路' },
        { key: 'cdn_gh_proxy', label: 'cdn.gh-proxy', prefix: 'https://cdn.gh-proxy.org/', desc: 'CDN 加速线路' },
        { key: 'v6_gh_proxy', label: 'v6.gh-proxy', prefix: 'https://v6.gh-proxy.org/', desc: 'IPv6 加速线路' }
      ],
      selectedUpdateProxy: 'direct',
      updateProgress: 0,
      updateStatusText: '未检查远端安装包',
      updateStatusColor: '#8e8e93',
      updateTaskTitle: '暂无任务',
      updateTaskDetail: '点击“刷新版本列表”后可查看 GitHub 上的安装包',
      remotePackages: [],
      latestPackage: null,
      pendingInstallPackage: null,
      showUpdateInstallModal: false,
      updateLastPackagePath: '',
      updatePollTimer: null,
      logFilePath: '/userdata/applog/loli_s6_dev.txt',

      // ===== 数据管理与适配选项 =====
      dbFiles: [],
      showDbDeleteModal: false,
      dbToDelete: '',
      adaptationConfigs: {
        p5VideoCoords: false,
        nativeSoftKeyboard: false
      }
    };
  },
  computed: {
    btQualityLabel() {
      if (this.btQuality < 0) return '未检测';
      return 'Level ' + this.btQuality;
    },
    apiRouteLabel() {
      return getApiRouteLabel(this.apiRouteKey);
    },
    apiRouteDesc() {
      if (this.apiRouteKey === ROUTE_BEIJING) return '大陆节点，通常延迟更低';
      if (this.apiRouteKey === ROUTE_HK) return '香港节点，适合部分跨境网络环境';
      return '已启用自定义地址，不显示具体域名';
    },
    updateBusy() {
      return !!(this.updateChecking || this.updateDownloading || this.updateInstalling);
    },
    updateActionDisabled() {
      return !!(this.updateChecking || this.updateDownloading || this.updateInstalling);
    },
    updateInstallDesc() {
      if (!this.pendingInstallPackage) return '没有选中的安装包';
      var pkg = this.pendingInstallPackage;
      var relation = this.compareVersion(pkg.version, this.currentVersion);
      var prefix = '将下载安装包 v' + pkg.version + ' 并执行 miniapp_cli install。';
      var proxy = this.getSelectedUpdateProxy();
      if (proxy && proxy.label) prefix += ' 当前线路：' + proxy.label + '。';
      if (relation > 0) return prefix + ' 这是一次升级安装。';
      if (relation < 0) return prefix + ' 这个版本低于当前版本，属于降级安装。';
      return prefix + ' 这个版本与当前版本相同，会执行覆盖安装。';
    }
  },
  mounted() {
    setTimeout(() => this.init(), 400);
  },
  beforeDestroy() {
    this.clearUpdatePoll();
  },
  methods: {
    init() {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridgeModule = M;
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          this.video = M.Video || (M.default && M.default.Video) || null;
          this.Dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
          this.apiBase = loadApiBase(this.Dbase);
          this.apiRouteKey = loadApiRoute(this.Dbase);
          this.loadAdaptationConfigs();
          this.loadUpdateProxyConfig();
          if (this.shell && typeof this.shell.exec === 'function') {
            this.bridgeReady = true;
            this.log('C++ 引擎就绪', '#34C759');
            this.checkAll();
            return;
          }
        }
        this.log('Bridge 加载失败', '#FF3B30');
      } catch (e) {
        this.log('初始化异常: ' + (e.message || String(e)), '#FF3B30');
      }
    },

    run(cmd) {
      if (!this.shell || !this.shell.exec) return '';
      try {
        var res = this.shell.exec(cmd);
        return (typeof res === 'object' ? res.output : res) || '';
      } catch(e) { return ''; }
    },

    shellQuote(value) {
      return "'" + String(value).replace(/'/g, "'\\''") + "'";
    },

    logToFile(msg) {
      if (!this.shell || !this.shell.exec) return;
      try {
        var ts = new Date().toISOString().replace('T', ' ').substring(0, 19);
        var line = '[' + ts + '] ' + String(msg).replace(/'/g, "'\\''");
        this.shell.exec("mkdir -p /userdata/applog && echo '" + line + "' >> " + this.logFilePath);
      } catch(e) {}
    },

    runDetached(cmd) {
      if (!this.shell || !this.shell.exec || !cmd) return '';
      var wrapped = "trap '' HUP; " + cmd + " >/dev/null 2>&1 < /dev/null &";
      return this.run('sh -c ' + this.shellQuote(wrapped));
    },

    clearUpdatePoll() {
      if (this.updatePollTimer) {
        clearTimeout(this.updatePollTimer);
        this.updatePollTimer = null;
      }
    },

    scheduleUpdatePoll(fn, delay) {
      var self = this;
      this.clearUpdatePoll();
      this.updatePollTimer = setTimeout(function() {
        self.updatePollTimer = null;
        fn.call(self);
      }, delay || 1000);
    },

    compareVersion(a, b) {
      var pa = String(a || '').split('.');
      var pb = String(b || '').split('.');
      var len = Math.max(pa.length, pb.length);
      for (var i = 0; i < len; i++) {
        var na = parseInt(pa[i] || '0', 10);
        var nb = parseInt(pb[i] || '0', 10);
        if (na > nb) return 1;
        if (na < nb) return -1;
      }
      return 0;
    },

    formatSize(size) {
      var n = parseInt(size || 0, 10);
      if (!n || n < 0) return '未知大小';
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      return (n / (1024 * 1024)).toFixed(1) + ' MB';
    },

    loadUpdateProxyConfig() {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('sys_update_proxy');
        if (saved && this.findUpdateProxy(saved)) {
          this.selectedUpdateProxy = saved;
        }
      } catch (e) {}
    },

    findUpdateProxy(key) {
      var list = this.updateProxyOptions || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].key === key) return list[i];
      }
      return null;
    },

    getSelectedUpdateProxy() {
      return this.findUpdateProxy(this.selectedUpdateProxy) || this.findUpdateProxy('direct') || { key: 'direct', label: 'GitHub 直连', prefix: '' };
    },

    selectUpdateProxy(key) {
      if (!this.findUpdateProxy(key)) return;
      this.selectedUpdateProxy = key;
      if (this.Dbase) {
        try { this.Dbase.write('sys_update_proxy', key); } catch (e) {}
      }
      var proxy = this.getSelectedUpdateProxy();
      this.log('更新下载线路已切换为: ' + proxy.label, '#34C759');
      if (this.activeNav === 3 && !this.updateBusy) {
        this.refreshUpdateInfo();
      }
    },

    buildPackageSourceUrl(name) {
      return 'https://github.com/penosext/youdao-pen-loli/raw/refs/heads/main/app/cvi-ffmpeg/' + this.updateDir + '/' + encodeURIComponent(name);
    },

    buildUpdateListUrl() {
      var proxy = this.getSelectedUpdateProxy();
      if (proxy && proxy.prefix) {
        return proxy.prefix + this.updateApiUrl;
      }
      return this.updateApiUrl;
    },

    buildPackageDownloadUrl(pkg) {
      var sourceUrl = (pkg && pkg.sourceUrl) ? String(pkg.sourceUrl) : this.buildPackageSourceUrl(pkg ? pkg.name : '');
      var proxy = this.getSelectedUpdateProxy();
      return (proxy && proxy.prefix) ? (proxy.prefix + sourceUrl) : sourceUrl;
    },

    installActionLabel(pkg) {
      if (!pkg) return '安装';
      var rel = this.compareVersion(pkg.version, this.currentVersion);
      if (rel > 0) return '升级';
      if (rel < 0) return '降级';
      return '重装';
    },

    parseRemotePackages(raw) {
      var list = [];
      if (!Array.isArray(raw)) return list;
      for (var i = 0; i < raw.length; i++) {
        var item = raw[i] || {};
        var name = String(item.name || '');
        var m = name.match(/^loli_v(\d+(?:\.\d+)*)\.amr$/i);
        if (!m) continue;
        list.push({
          name: name,
          version: m[1],
          size: parseInt(item.size || 0, 10) || 0,
          sourceUrl: this.buildPackageSourceUrl(name),
          url: item.download_url || ('https://raw.githubusercontent.com/penosext/youdao-pen-loli/main/app/cvi-ffmpeg/' + this.updateDir + '/' + name)
        });
      }
      list.sort((a, b) => this.compareVersion(b.version, a.version));
      return list;
    },

    refreshUpdateInfo() {
      if (!this.bridgeReady || this.updateActionDisabled) return;
      this.remotePackages = [];
      this.latestPackage = null;
      this.updateChecking = true;
      this.updateStatusText = '正在读取远端安装包列表...';
      this.updateStatusColor = '#0A84FF';
      this.updateTaskTitle = '正在检查更新';
      this.updateTaskDetail = '后台拉取目录清单，完成后会自动刷新列表';
      this.updateProgress = 0;
      this.log('开始刷新软件更新列表', '#0A84FF');
      this.logToFile('[刷新列表] 开始');
      var proxy = this.getSelectedUpdateProxy();
      var listUrl = this.buildUpdateListUrl();
      this.logToFile('[刷新列表] 线路=' + proxy.label + ' URL=' + listUrl);
      var cmd = 'mkdir -p ' + this.shellQuote(this.updateWorkDir) +
        ' && rm -f ' + this.shellQuote(this.updateFeedFile) +
        ' ' + this.shellQuote(this.updateFeedStatusFile) +
        ' && (curl -L -k -s --connect-timeout 10 --max-time 20 ' +
        this.shellQuote(listUrl) +
        ' -o ' + this.shellQuote(this.updateFeedFile) +
        '; echo $? > ' + this.shellQuote(this.updateFeedStatusFile) +
        ') >/dev/null 2>&1 &';
      this.updateTaskDetail = '当前线路：' + proxy.label + '，后台拉取目录清单中';
      this.run('sh -c ' + this.shellQuote(cmd));
      this.scheduleUpdatePoll(this.pollUpdateFeed, 600);
    },

    pollUpdateFeed() {
      if (!this.updateChecking) return;
      var status = this.run('[ -f ' + this.shellQuote(this.updateFeedStatusFile) + ' ] && cat ' + this.shellQuote(this.updateFeedStatusFile) + ' || echo ""').trim();
      if (!status) {
        this.scheduleUpdatePoll(this.pollUpdateFeed, 800);
        return;
      }
      this.updateChecking = false;
      if (status !== '0') {
        this.updateStatusText = '远端版本列表读取失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '检查失败';
        this.updateTaskDetail = 'GitHub 列表请求失败，请稍后重试';
        this.log('软件更新列表读取失败，退出码=' + status, '#FF3B30');
        this.logToFile('[刷新列表] 失败 curl退出码=' + status);
        return;
      }
      var text = this.run('cat ' + this.shellQuote(this.updateFeedFile) + ' 2>/dev/null');
      this.logToFile('[刷新列表] 响应长度=' + (text ? text.length : 0) + ' 前200字符=' + String(text || '').substring(0, 200));
      try {
        var parsed = JSON.parse(String(text || '').trim() || '[]');
        var packages = this.parseRemotePackages(parsed);
        this.remotePackages = packages;
        this.latestPackage = packages.length ? packages[0] : null;
        if (!packages.length) {
          this.updateStatusText = '没有发现符合命名规则的安装包';
          this.updateStatusColor = '#FF9500';
          this.updateTaskTitle = '未发现安装包';
          this.updateTaskDetail = '需要形如 loli_vx.x.amr 的文件名';
          this.log('远端目录中没有匹配的 loli_vx.x.amr', '#FF9500');
          this.logToFile('[刷新列表] 未匹配到安装包 目录=' + this.updateDir);
          return;
        }
        this.logToFile('[刷新列表] 找到' + packages.length + '个包 最新=v' + packages[0].version);
        var rel = this.compareVersion(this.latestPackage.version, this.currentVersion);
        if (rel > 0) {
          this.updateStatusText = '发现新版本：v' + this.latestPackage.version;
          this.updateStatusColor = '#34C759';
        } else if (rel < 0) {
          this.updateStatusText = 'GitHub 最新包为 v' + this.latestPackage.version + '，当前版本更高';
          this.updateStatusColor = '#FF9500';
        } else {
          this.updateStatusText = '当前版本与 GitHub 最新安装包一致';
          this.updateStatusColor = '#34C759';
        }
        this.updateTaskTitle = '版本列表已刷新';
        this.updateTaskDetail = '共发现 ' + packages.length + ' 个安装包，最新为 v' + this.latestPackage.version;
        this.log('软件更新列表已刷新，最新版本 v' + this.latestPackage.version, '#34C759');
      } catch (e) {
        this.updateStatusText = '远端版本列表解析失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '解析失败';
        this.updateTaskDetail = '返回内容不是预期的 GitHub JSON';
        this.log('软件更新列表解析失败: ' + (e.message || String(e)), '#FF3B30');
        this.logToFile('[刷新列表] JSON解析失败 ' + (e.message || String(e)));
      }
    },

    confirmInstallPackage(pkg) {
      if (!pkg || this.updateBusy) return;
      this.pendingInstallPackage = pkg;
      this.showUpdateInstallModal = true;
    },

    startInstallPackage() {
      if (!this.pendingInstallPackage || this.updateBusy) return;
      var pkg = this.pendingInstallPackage;
      var localPath = this.updateWorkDir + '/' + pkg.name;
      this.showUpdateInstallModal = false;
      this.updateDownloading = true;
      this.updateInstalling = false;
      this.updateProgress = 0;
      this.updateLastPackagePath = localPath;
      this.updateTaskTitle = '正在下载 v' + pkg.version;
      this.updateTaskDetail = '下载完成后会自动执行 miniapp_cli install';
      this.updateStatusText = '正在下载安装包...';
      this.updateStatusColor = '#0A84FF';
      this.log('开始下载更新包: ' + pkg.name, '#0A84FF');
      this.logToFile('[下载] 开始 包=' + pkg.name + ' 版本=v' + pkg.version + ' 大小=' + this.formatSize(pkg.size));
      var downloadUrl = this.buildPackageDownloadUrl(pkg);
      var proxy = this.getSelectedUpdateProxy();
      this.logToFile('[下载] URL=' + downloadUrl + ' 线路=' + proxy.label);
      var partPath = localPath + '.part';
      var cmd = 'mkdir -p ' + this.shellQuote(this.updateWorkDir) +
        ' && rm -f ' + this.shellQuote(partPath) +
        ' ' + this.shellQuote(this.updateDownloadStatusFile) +
        ' && (curl -L -k --retry 2 --connect-timeout 15 --max-time 600 ' +
        this.shellQuote(downloadUrl) +
        ' -o ' + this.shellQuote(partPath) +
        ' >/dev/null 2>&1; rc=$?; ' +
        'if [ "$rc" = "0" ] && [ -s ' + this.shellQuote(partPath) + ' ]; then mv ' +
        this.shellQuote(partPath) + ' ' + this.shellQuote(localPath) +
        '; echo OK > ' + this.shellQuote(this.updateDownloadStatusFile) +
        '; else rm -f ' + this.shellQuote(partPath) + ' ' + this.shellQuote(localPath) +
        '; echo FAIL:$rc > ' + this.shellQuote(this.updateDownloadStatusFile) +
        '; fi) >/dev/null 2>&1 &';
      this.updateTaskDetail = '当前线路：' + proxy.label + '，下载完成后会自动执行 miniapp_cli install';
      this.run('sh -c ' + this.shellQuote(cmd));
      this.scheduleUpdatePoll(function() {
        this.pollDownloadProgress(pkg, localPath);
      }, 800);
    },

    pollDownloadProgress(pkg, localPath) {
      if (!this.updateDownloading) return;
      var status = this.run('[ -f ' + this.shellQuote(this.updateDownloadStatusFile) + ' ] && cat ' + this.shellQuote(this.updateDownloadStatusFile) + ' || echo ""').trim();
      var partPath = localPath + '.part';
      var sizeText = this.run('stat -c %s ' + this.shellQuote(partPath) + ' 2>/dev/null').trim();
      var downloaded = parseInt(sizeText || '0', 10);
      if (pkg && pkg.size > 0 && downloaded > 0) {
        this.updateProgress = Math.max(1, Math.min(99, Math.floor(downloaded * 100 / pkg.size)));
        this.updateTaskDetail = '已下载 ' + this.formatSize(downloaded) + ' / ' + this.formatSize(pkg.size);
      }
      if (!status) {
        var self = this;
        this.scheduleUpdatePoll(function() {
          self.pollDownloadProgress(pkg, localPath);
        }, 800);
        return;
      }
      if (status !== 'OK') {
        this.updateDownloading = false;
        this.updateProgress = 0;
        this.updateStatusText = '安装包下载失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '下载失败';
        this.updateTaskDetail = '下载 ' + pkg.name + ' 失败，状态=' + status;
        this.log('更新包下载失败: ' + status, '#FF3B30');
        this.logToFile('[下载] 失败 status=' + status + ' localPath=' + localPath);
        return;
      }
      this.updateDownloading = false;
      this.updateInstalling = true;
      this.updateProgress = 100;
      this.updateStatusText = '安装包下载完成，开始安装';
      this.updateStatusColor = '#0A84FF';
      this.updateTaskTitle = '正在安装 v' + pkg.version;
      this.updateTaskDetail = '执行 miniapp_cli install ' + localPath;
      this.log('更新包下载完成，开始安装: ' + localPath, '#34C759');
      this.logToFile('[下载] 完成 localPath=' + localPath);
      var installCmd = 'rm -f ' + this.shellQuote(this.updateInstallStatusFile) +
        ' ' + this.shellQuote(this.updateInstallLogFile) +
        ' && (miniapp_cli install ' + this.shellQuote(localPath) +
        ' > ' + this.shellQuote(this.updateInstallLogFile) +
        ' 2>&1; echo $? > ' + this.shellQuote(this.updateInstallStatusFile) +
        ') >/dev/null 2>&1 &';
      this.run('sh -c ' + this.shellQuote(installCmd));
      this.scheduleUpdatePoll(this.pollInstallProgress, 1000);
    },

    pollInstallProgress() {
      if (!this.updateInstalling) return;
      var status = this.run('[ -f ' + this.shellQuote(this.updateInstallStatusFile) + ' ] && cat ' + this.shellQuote(this.updateInstallStatusFile) + ' || echo ""').trim();
      if (!status) {
        var tail = this.run('tail -n 1 ' + this.shellQuote(this.updateInstallLogFile) + ' 2>/dev/null').trim();
        if (tail) this.updateTaskDetail = tail.substring(0, 80);
        this.scheduleUpdatePoll(this.pollInstallProgress, 1200);
        return;
      }
      this.updateInstalling = false;
      if (status === '0') {
        this.updateStatusText = '安装命令执行完成';
        this.updateStatusColor = '#34C759';
        this.updateTaskTitle = '安装完成';
        this.updateTaskDetail = 'miniapp_cli install 执行成功，必要时可手动重进应用';
        this.log('软件更新安装完成', '#34C759');
        this.logToFile('[安装] 成功');
        this.showToast('安装完成，必要时请重新打开应用');
      } else {
        var logText = this.run('tail -n 5 ' + this.shellQuote(this.updateInstallLogFile) + ' 2>/dev/null').trim();
        this.updateStatusText = '安装失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '安装失败';
        this.updateTaskDetail = logText ? logText.substring(0, 120) : ('miniapp_cli 退出码=' + status);
        this.log('软件更新安装失败，退出码=' + status, '#FF3B30');
        this.logToFile('[安装] 失败 退出码=' + status + ' 日志=' + (logText || '(无)'));
      }
    },

    checkAll() {
      if (!this.bridgeReady) return;
      // 屏幕分辨率
      try {
        var fbSize = this.run('cat /sys/class/graphics/fb0/virtual_size 2>/dev/null');
        if (fbSize && fbSize.indexOf(',') >= 0) {
          var parts = fbSize.trim().split(',');
          this.screenInfo = parts[0] + ' × ' + parts[1];
        } else { this.screenInfo = '640 × 260 (S6)'; }
      } catch(e) { this.screenInfo = '640 × 260'; }

      // ADB
      try {
        var adbOut = this.run('ls ' + this.adbFilePath + ' 2>/dev/null');
        this.adbState = !!(adbOut && adbOut.trim() && adbOut.indexOf('No such file') === -1);
      } catch(e) { this.adbState = false; }

      // 日志等级
      try {
        if (this.video && typeof this.video.getLogLevel === 'function') {
          this.logLevel = this.video.getLogLevel();
        }
      } catch(e) { this.logLevel = -1; }

      // 音频驱动
      try {
        var audioOut = this.run('cat /proc/asound/cards 2>/dev/null | head -2');
        if (audioOut && audioOut.trim() && audioOut.indexOf('no soundcards') === -1) {
          var match = audioOut.match(/\[([^\]]+)\]/);
          this.audioDriver = { ready: true, name: match ? match[1].trim() : 'ALSA' };
        } else {
          var btPid = this.run('pgrep bluealsa 2>/dev/null');
          this.audioDriver = btPid && btPid.trim()
            ? { ready: true, name: 'BlueALSA' }
            : { ready: false, name: '未加载' };
        }
      } catch(e) { this.audioDriver = { ready: false, name: '检测失败' }; }

      // 视频驱动
      try {
        var fbOut = this.run('ls /dev/fb0 2>/dev/null');
        this.videoDriver = fbOut && fbOut.indexOf('fb0') >= 0
          ? { ready: true, name: 'FB0 (ffmpeg)' }
          : { ready: false, name: '未加载' };
      } catch(e) { this.videoDriver = { ready: false, name: '检测失败' }; }

      // 蓝牙音质
      try {
        var btProc = this.run("ps 2>/dev/null | grep 'sbc-quality'");
        if (btProc && btProc.trim()) {
          var qm = btProc.match(/sbc-quality=(\d)/);
          this.btQuality = qm ? parseInt(qm[1]) : 0;
          this.btProcess = '运行中';
        } else {
          var btRunning = this.run('pgrep bluealsa 2>/dev/null');
          if (btRunning && btRunning.trim()) {
            this.btQuality = 0; this.btProcess = '运行中(Q0)';
          } else {
            this.btQuality = -1; this.btProcess = '未运行';
          }
        }
      } catch(e) { this.btQuality = -1; this.btProcess = '未知'; }
    },

    refreshDeviceInfo() {
      var d = this.devInfo;
      var r = this.run.bind(this);

      // ── Shell 采集 ──────────────────────────────────────────
      if (this.shell) {
        try { d.hostname = r('hostname 2>/dev/null').trim() || '未知'; } catch(e) { d.hostname = '未知'; }
        try { d.kernel   = r('uname -r 2>/dev/null').trim() || '未知'; } catch(e) { d.kernel = '未知'; }
        try { d.arch     = r('uname -m 2>/dev/null').trim() || '未知'; } catch(e) { d.arch = '未知'; }
        try {
          var cpuLine = r("grep -m1 'model name\\|Hardware\\|cpu model\\|Processor' /proc/cpuinfo 2>/dev/null | cut -d: -f2").trim();
          d.cpu = cpuLine || '未知';
        } catch(e) { d.cpu = '未知'; }
        try {
          var cores = r("grep -c '^processor' /proc/cpuinfo 2>/dev/null").trim();
          d.cpuCores = cores ? cores + ' 核' : '未知';
        } catch(e) { d.cpuCores = '未知'; }
        try {
          var mt = r("awk '/MemTotal/{print $2}' /proc/meminfo 2>/dev/null").trim();
          var mf = r("awk '/MemAvailable/{print $2}' /proc/meminfo 2>/dev/null").trim();
          d.memTotal = mt ? Math.round(parseInt(mt) / 1024) + ' MB' : '未知';
          d.memFree  = mf ? Math.round(parseInt(mf) / 1024) + ' MB' : '未知';
        } catch(e) { d.memTotal = '未知'; d.memFree = '未知'; }
        try {
          var df = r("df -h / 2>/dev/null | awk 'NR==2{print $3\"/\"$2\" (\"$5\" 已用)\"}'").trim();
          d.disk = df || '未知';
        } catch(e) { d.disk = '未知'; }
        try {
          var la = r('cat /proc/loadavg 2>/dev/null').trim().split(' ');
          d.loadavg = (la[0]||'?') + '  ' + (la[1]||'?') + '  ' + (la[2]||'?') + '  (1/5/15分)';
        } catch(e) { d.loadavg = '未知'; }
        try {
          d.uptime = r('uptime -p 2>/dev/null || uptime 2>/dev/null').trim().substring(0, 60) || '未知';
        } catch(e) { d.uptime = '未知'; }
        try {
          var ip = r("ip addr 2>/dev/null | awk '/inet /{print $2}' | grep -v '^127' | head -3").trim();
          if (!ip) ip = r("ifconfig 2>/dev/null | awk '/inet /{print $2}' | sed 's/addr://' | grep -v '^127' | head -3").trim();
          d.ip = ip || '未获取';
        } catch(e) { d.ip = '未知'; }
        try {
          var mac = r("ip link 2>/dev/null | awk '/link\\/ether/{print $2}' | head -2").trim();
          if (!mac) mac = r('cat /sys/class/net/eth0/address 2>/dev/null').trim();
          d.mac = mac || '未获取';
        } catch(e) { d.mac = '未知'; }
        try {
          var t = r('cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null').trim();
          if (t && !isNaN(parseInt(t))) { d.temp = (parseInt(t)/1000).toFixed(1) + ' °C'; }
          else {
            t = r('cat /sys/class/hwmon/hwmon0/temp1_input 2>/dev/null').trim();
            d.temp = (t && !isNaN(parseInt(t))) ? (parseInt(t)/1000).toFixed(1) + ' °C' : '无传感器';
          }
        } catch(e) { d.temp = '未知'; }
        try {
          var ps = r('ps 2>/dev/null | wc -l').trim();
          d.procs = ps ? (parseInt(ps) - 1) + ' 个进程' : '未知';
        } catch(e) { d.procs = '未知'; }
        try { d.datetime = r('date "+%Y-%m-%d %H:%M:%S %Z" 2>/dev/null').trim() || new Date().toString(); }
        catch(e) { d.datetime = new Date().toString(); }

        // ── 硬件唯一标识 ─────────────────────────────────────
        try {
          var sn = r("cat /proc/cmdline 2>/dev/null | grep -oE 'serialno=[a-zA-Z0-9]+' | cut -d= -f2").trim();
          d.sn = sn || '未找到';
        } catch(e) { d.sn = '未知'; }
        try {
          d.emmcCid = r('cat /sys/block/mmcblk0/device/cid 2>/dev/null').trim() || '未找到';
        } catch(e) { d.emmcCid = '未知'; }
        try {
          d.wifiMac = r('cat /sys/class/net/wlan0/address 2>/dev/null').trim() || '未找到';
        } catch(e) { d.wifiMac = '未知'; }
      } else {
        d.hostname = 'Bridge 未就绪'; d.kernel = '-'; d.arch = '-'; d.cpu = '-';
        d.cpuCores = '-'; d.memTotal = '-'; d.memFree = '-'; d.disk = '-';
        d.loadavg = '-'; d.uptime = '-'; d.ip = '-'; d.mac = '-';
        d.temp = '-'; d.procs = '-'; d.datetime = '-';
        d.sn = '-'; d.emmcCid = '-'; d.wifiMac = '-';
      }

      // ── $falcon.env（框架内置环境信息，同步可用）────────────
      try {
        var env = (typeof $falcon !== 'undefined') ? $falcon.env : null;
        if (env) {
          d.falconPlatform = env.platform       || '未知';
          d.falconFwVer    = env.frameworkVersion|| '未知';
          d.falconVueVer   = env.vueVersion      || '未知';
          d.falconScreen   = (env.screenWidth || '?') + ' × ' + (env.screenHeight || '?');
          d.falconDevice   = env.deviceModel     || '未知';
          d.falconAppId    = env.appId           || '未知';
          d.falconAppName  = env.appName         || '未知';
          d.falconAppVer   = env.appVersion      || '未知';
        } else {
          d.falconPlatform = '$falcon 不可用';
        }
      } catch(e) { d.falconPlatform = '读取失败'; }

      // ── $falcon.jsapi 异步查询（系统信息 + 设备信息 + 电池）──
      try {
        if (typeof $falcon !== 'undefined' && $falcon.jsapi) {
          var self = this;
          // 系统信息
          $falcon.jsapi.system.getSystemInfo().then(function(info) {
            if (info) self.devInfo.sysInfoRaw = JSON.stringify(info).substring(0, 200);
          }).catch(function(){});
          // 设备硬件信息
          $falcon.jsapi.device.getDeviceInfo().then(function(info) {
            if (info) self.devInfo.devInfoRaw = JSON.stringify(info).substring(0, 200);
          }).catch(function(){});
          // 电池
          $falcon.jsapi.device.getBatteryInfo().then(function(b) {
            if (b) self.devInfo.battery = (b.level !== undefined ? b.level + '%' : '?') + (b.isCharging ? ' 充电中' : ' 放电中');
          }).catch(function(){ self.devInfo.battery = '不支持'; });
        }
      } catch(e) { d.sysInfoRaw = '不支持'; }
    },


    selectNav(i) {
      this.activeNav = i;
      if (i === 1) {
        // 进入开发者页时刷新设备信息
        var self = this;
        setTimeout(function() { self.refreshDeviceInfo(); }, 200);
      }
      if (i === 2) {
        this.$nextTick(() => this.scrollLogToBottom());
      } else if (i === 3) {
        if (!this.remotePackages.length && !this.updateChecking) {
          this.refreshUpdateInfo();
        }
      } else if (i === 4) {
        this.loadDbList();
      }
    },

    // ==========================================
    // 新增：数据管理逻辑
    // ==========================================
    loadDbList() {
      if (!this.Dbase || typeof this.Dbase.list !== 'function') {
        this.log('数据库模块不可用', '#FF3B30');
        return;
      }
      try {
        let list = this.Dbase.list();
        if (Array.isArray(list)) {
          // 排除掉系统隐藏的库，按字母排序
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
        // 刷新列表
        this.loadDbList();
      } catch(e) {
        this.log('删除数据库失败', '#FF3B30');
      }
    },

    // ==========================================
    // 新增：适配选项逻辑
    // ==========================================
    loadAdaptationConfigs() {
      if (!this.Dbase) return;
      try {
        let configs = this.Dbase.read('sys_adaptation_configs');
        
        // 迁移旧数据 (如果存在)
        let oldP5 = this.Dbase.read('sys_p5_video');
        if (oldP5 !== undefined && oldP5 !== null) {
          if (!configs || typeof configs !== 'object') configs = {};
          configs.p5VideoCoords = !!oldP5;
          // 写入新库并清除旧库
          this.Dbase.write('sys_adaptation_configs', configs);
          this.Dbase.write('sys_p5_video', null);
        }

        if (configs && typeof configs === 'object') {
          // 确保新属性也能正确初始化
          this.adaptationConfigs = Object.assign({}, this.adaptationConfigs, configs);
        }
      } catch(e) {}
    },

    toggleAdaptationConfig(key, label) {
      if (!this.adaptationConfigs.hasOwnProperty(key)) return;
      this.adaptationConfigs[key] = !this.adaptationConfigs[key];
      if (this.Dbase) {
        try { 
          this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); 
        } catch(e) {}
      }
      this.log(label + '已' + (this.adaptationConfigs[key] ? '开启' : '关闭'), '#34C759');
    },

    selectApiRoute(routeKey) {
      if (routeKey !== ROUTE_BEIJING && routeKey !== ROUTE_HK) return;
      this.apiBase = saveApiRoute(this.Dbase, routeKey);
      this.apiRouteKey = loadApiRoute(this.Dbase);
      this.log('已切换到' + getApiRouteLabel(this.apiRouteKey), '#34C759');
    },

    editCustomApiRoute() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.apiBase });
        var handler = function(e) {
          try { $falcon.off('tools_keyboard', handler); } catch(ex) {}
          var val = '';
          if (typeof e === 'string') {
            val = e;
          } else if (e && typeof e === 'object') {
            // 兼容不同事件封装：
            // 1) { data: "xxx" }
            // 2) { data: { data: "xxx" } }
            // 3) { value: "xxx" } / { text: "xxx" }
            if (typeof e.data === 'string') val = e.data;
            else if (e.data && typeof e.data === 'object' && typeof e.data.data === 'string') val = e.data.data;
            else if (typeof e.value === 'string') val = e.value;
            else if (typeof e.text === 'string') val = e.text;
          }
          if (typeof val === 'string' && val.trim()) {
            self.apiBase = saveApiBase(self.Dbase, val.trim());
            self.apiRouteKey = loadApiRoute(self.Dbase);
            self.log('已切换到自定义路线', '#34C759');
          } else {
            self.log('自定义路线未变更（输入为空或取消）', '#FF9500');
          }
        };
        $falcon.on('tools_keyboard', handler);
      } catch(e) {}
    },

    resetApiBase() {
      this.apiBase = saveApiRoute(this.Dbase, ROUTE_HK);
      this.apiRouteKey = loadApiRoute(this.Dbase);
      this.log('已恢复默认路线：' + getApiRouteLabel(this.apiRouteKey), '#34C759');
    },

    // ==========================================
    // 日志等级切换
    // ==========================================
    setLogLevel(level) {
      if (!this.video || typeof this.video.setLogLevel !== 'function') {
        this.log('Video 桥接不可用，无法设置日志等级', '#FF3B30');
        return;
      }
      var names = ['NET', 'DEBUG', 'INFO', 'WARN', 'ERROR'];
      try {
        this.video.setLogLevel(level);
        this.logLevel = level;
        this.log('日志等级已切换为 ' + (names[level] || level), '#34C759');
      } catch(e) {
        this.log('设置日志等级失败: ' + (e.message || String(e)), '#FF3B30');
      }
    },

    // ==========================================
    // 日志操作
    // ==========================================
    copyLogToFavorite() {
      if (!this.bridgeReady || !this.shell) return;
      var src = this.logFilePath;
      var dst = '/userdisk/Favorite/loli_s6_dev.txt';
      var cmd = "mkdir -p /userdisk/Favorite && cp '" + src + "' '" + dst + "'";
      var out = this.run(cmd);
      var verify = this.run("ls -la '" + dst + "' 2>/dev/null");
      if (verify && verify.indexOf('No such file') === -1) {
        this.log('日志已复制到 ' + dst, '#34C759');
        this.logToFile('[日志操作] 复制成功: ' + src + ' → ' + dst);
      } else {
        this.log('日志复制失败，请检查磁盘空间', '#FF3B30');
      }
    },

    // ==========================================
    // ADB 纯文件控制逻辑
    // ==========================================
    toggleAdb() {
      if (!this.bridgeReady || !this.shell) return;
      let nextState = !this.adbState;
      
      if (nextState) {
        this.shell.exec(`touch ${this.adbFilePath}`);
        this.log('已创建 ADB 跳过密码文件', '#34C759');
      } else {
        this.shell.exec(`rm -f ${this.adbFilePath}`);
        this.log('已删除 ADB 跳过密码文件', '#FF9500');
      }
      setTimeout(() => this.checkAll(), 300);
    },


    // ==========================================
    // 其他底层方法
    // ==========================================
    setBtQuality(level) {
      if (!this.bridgeReady || this.btBusy) return;
      this.btBusy = true;
      this.log('注入 SBC Quality=' + level + ' ...', '#007aff');
      var script = "mkdir -p /data/bin && " +
        "echo '#!/bin/sh\\nexec /usr/bin/bluealsa --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=" + level + "' > /data/my_bluealsa && " +
        "chmod +x /data/my_bluealsa && " +
        "umount /usr/bin/bluealsa 2>/dev/null; " +
        "mount --bind /data/my_bluealsa /usr/bin/bluealsa && " +
        "killall -9 bluealsa 2>/dev/null; sleep 1; bluealsa &";
      this.run(script);
      var self = this;
      setTimeout(function() {
        self.checkAll();
        if (self.btQuality === level) {
          self.log('蓝牙已切换至 Quality=' + level, '#34C759');
        } else {
          self.log('注入失败或服务未重启', '#FF3B30');
        }
        self.btBusy = false;
      }, 1500);
    },

    checkBtCodec() {
      this.btCliReady = false;
      this.btPcmPath = '';
      this.btCodecs = [];
      this.btCodecItems = [];
      this.btSelectedCodec = '';
      if (!this.bridgeReady) return;
      this.btInfoLoaded = true;
      try {
        var cliPath = this.run('command -v bluealsa-cli 2>/dev/null');
        if (!cliPath || !cliPath.trim() || cliPath.indexOf('bluealsa-cli') === -1) {
          return;
        }
        this.btCliReady = true;
        var pcms = this.run('bluealsa-cli list-pcms 2>/dev/null');
        if (!pcms || !pcms.trim()) return;
        var pcmLine = pcms.trim().split('\n')[0].trim();
        if (!pcmLine || pcmLine.charAt(0) !== '/') return;
        this.btPcmPath = pcmLine;
        var info = this.run('bluealsa-cli info ' + this.shellQuote(pcmLine) + ' 2>/dev/null');
        if (!info) return;
        var availMatch = info.match(/Available codecs:\s*(.+)/);
        var parsedCodecs = [];
        if (availMatch) {
          parsedCodecs = availMatch[1].trim().split(/\s+/);
        }
        var selMatch = info.match(/Selected codec:\s*(\S+)/);
        var selected = '';
        if (selMatch) {
          selected = selMatch[1].trim();
        }
        this.btCodecs = parsedCodecs;
        this.btSelectedCodec = selected;
        this.btCodecItems = parsedCodecs.map((name, index) => ({
          id: 'bt-codec-' + index,
          name: String(name || ''),
          desc: this.codecDesc(name),
          active: name === selected
        }));
      } catch(e) {}
    },

    refreshBtInfo() {
      if (!this.bridgeReady || this.btInfoLoading) return;
      this.btInfoLoading = true;
      var self = this;
      setTimeout(function() {
        try {
          self.checkBtCodec();
          self.log('蓝牙信息已刷新', '#34C759');
        } catch (e) {
          self.log('蓝牙信息刷新失败', '#FF3B30');
        } finally {
          self.btInfoLoading = false;
        }
      }, 0);
    },

    switchBtCodec(codec) {
      if (!this.btCliReady || !this.btPcmPath || this.btCodecBusy) return;
      if (codec === this.btSelectedCodec) return;
      var self = this;
      this.btCodecBusy = true;
      this.log('切换蓝牙编码至 ' + codec + ' ...', '#007aff');
      this.runDetached('bluealsa-cli codec ' + this.shellQuote(this.btPcmPath) + ' ' + this.shellQuote(codec));
      setTimeout(function() {
        self.checkBtCodec();
        if (self.btSelectedCodec === codec) {
          self.log('蓝牙编码已切换至 ' + codec, '#34C759');
          self.showToast('切换编码可能会重置蓝牙音量。请注意检查');
        } else {
          self.log('编码切换失败', '#FF3B30');
        }
        self.btCodecBusy = false;
      }, 1500);
    },

    codecDesc(codec) {
      var map = { 'SBC': '标准编码 · 兼容性最好', 'AAC': '高质量 · Apple 设备常用', 'LDAC': '索尼高清 · 音质最佳', 'aptX': '高通低延迟', 'aptX-HD': '高通高清', 'aptX-TWS': '高通真无线' };
      return map[codec] || codec;
    },

    showToast(msg) {
      if (typeof $falcon !== 'undefined' && $falcon.showToast) {
        $falcon.showToast({ title: msg, icon: 'none', duration: 4000 });
      }
    },

    reloadDriver(type, title) {
      if (!this.bridgeReady) return;
      this.log('执行 ' + title + ' ...', '#FF9500');
      if (type === 'network') {
        this.run('insmod /lib/modules/$(uname -r)/bes2600.ko 2>/dev/null || insmod /lib/modules/bes2600.ko 2>/dev/null');
      } else if (type === 'audio') {
        this.run('killall bluealsa 2>/dev/null; sleep 0.5; bluealsa --profile=a2dp-source &');
      } else if (type === 'video') {
        this.run('echo 0 > /sys/class/graphics/fb0/blank 2>/dev/null');
      }
      var self = this;
      setTimeout(function() {
        self.checkAll();
        self.log(title + ' 完成', '#34C759');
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
/* 根容器：物理宽高不变，内部元素缩放 10% */
.root {
  width: 100%;
  height: 100%;
  flex-direction: row;
  background-color: #000000;
}

/* ===== 左侧导航栏 ===== */
.sidebar {
  width: 288px;
  height: 100%;
}
.sidebar-content {
  padding: 18px;
  padding-right: 9px;
}
.header-title {
  font-size: 25px;
  font-weight: bold;
  color: #ffffff;
  margin-bottom: 14px;
}
.search-bar {
  flex-direction: row;
  align-items: center;
  background-color: #1c1c1e;
  border-radius: 18px;
  padding: 9px 13px;
  margin-bottom: 14px;
}
.search-icon {
  width: 14px;
  height: 14px;
  margin-right: 6px;
}
.search-text {
  color: #8e8e93;
  font-size: 13px;
}

/* ===== 右侧主面板 ===== */
.main-panel {
  flex: 1;
  height: 100%;
}
.main-content {
  padding: 18px;
  padding-left: 9px;
  padding-bottom: 36px;
}
.page {
  flex-direction: column;
}
.section-title {
  font-size: 13px;
  color: #8e8e93;
  margin-left: 13px;
  margin-bottom: 7px;
  margin-top: 9px;
}

/* ===== 通用卡片与列表项 ===== */
.card {
  background-color: #1c1c1e;
  border-radius: 22px;
  overflow: hidden;
}
.item {
  flex-direction: row;
  align-items: center;
  padding: 14px 16px;
}
.item:active {
  background-color: #2c2c2e;
}
.icon-box {
  width: 28px; 
  height: 28px;
  border-radius: 7px;
  align-items: center;
  justify-content: center;
  margin-right: 14px;
}
.icon-img {
  width: 16px; 
  height: 16px;
}
.item-body {
  flex: 1;
  justify-content: center;
}
.item-title {
  font-size: 14px;
  color: #ffffff;
}
.item-subtitle {
  font-size: 11px;
  color: #8e8e93;
  margin-top: 3px;
}
.divider {
  height: 1px;
  background-color: #222020;
}

/* ===== 装饰元素 ===== */
.arrow {
  font-size: 18px;
  color: #555555;
  margin-left: 9px;
}
.status-text {
  font-size: 13px;
  color: #8e8e93;
}
.mini-dot {
  width: 7px;
  height: 7px;
  border-radius: 3.5px;
  margin-left: 9px;
}
.badge {
  background-color: #007aff;
  padding-top: 3px; padding-bottom: 3px;
  padding-left: 7px; padding-right: 7px;
  border-radius: 11px;
}
.badge-text {
  font-size: 9px;
  color: #ffffff;
  font-weight: bold;
}
.badge-orange {
  background-color: rgba(255, 149, 0, 0.2);
  padding-top: 3px; padding-bottom: 3px;
  padding-left: 7px; padding-right: 7px;
  border-radius: 11px;
}
.badge-text-orange {
  font-size: 9px;
  color: #FF9500;
  font-weight: bold;
}
.codec-title-row {
  flex-direction: row;
  align-items: center;
}
.codec-current-inline {
  color: #34C759;
  font-size: 10px;
  margin-left: 6px;
}

/* ===== 开关 Toggle ===== */
.toggle {
  width: 40px;
  height: 22px;
  border-radius: 11px;
  justify-content: center;
  padding: 2px;
  transition-property: background-color;
  transition-duration: 0.2s;
}
.toggle-thumb {
  width: 18px;
  height: 18px;
  border-radius: 9px;
  background-color: #ffffff;
  transition-property: transform;
  transition-duration: 0.2s;
}

/* ===== 日志列表 ===== */
.log-empty {
  padding: 27px;
  align-items: center;
}
.log-empty-text {
  color: #8e8e93;
  font-size: 13px;
}
.log-item {
  flex-direction: row;
  align-items: center;
  padding: 11px 16px;
}
.log-time {
  font-size: 11px;
  color: #8e8e93;
  font-family: monospace;
  width: 58px;
}
.log-dot {
  width: 5px;
  height: 5px;
  border-radius: 2.5px;
  margin-right: 9px;
}
.log-msg {
  font-size: 13px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

/* ===== 软件更新页专属样式 ===== */
.update-header {
  align-items: center;
}
.app-brand {
  font-size: 28px;
  font-weight: bold;
  color: #D0B0FF;
  margin-top: 54px;
  margin-bottom: 8px; 
}
.app-version {
  font-size: 12px;
  color: #8e8e93;
  margin-bottom: 62px;
}
.app-disclaimer {
  width: 300px;
  color: #0A84FF;
  font-size: 12px;
  font-weight: bold;
  text-align: center;
  line-height: 17px;
  margin-top: -48px;
  margin-bottom: 18px;
}
.update-status {
  padding-top: 8px; padding-bottom: 8px;
  padding-left: 18px; padding-right: 18px;
  background-color: #1c1c1e;
  border-radius: 16px;
}
.status-txt {
  font-size: 13px;
  color: #8e8e93;
}
.update-note {
  font-size: 11px;
  color: #636366;
  margin-top: 10px;
  margin-bottom: 20px;
}
.update-btn {
  background-color: #2c2c2e;
  border-width: 1px;
  border-color: #48484a;
  border-style: solid;
  padding-top: 11px;
  padding-bottom: 11px;
  padding-left: 22px; 
  padding-right: 22px;
  border-radius: 8px; 
  
  align-items: center;
  justify-content: center;
}
.update-btn:active {
  background-color: #3a3a3c;
}
.ready-btn {
  background-color: #34C759;
  border-color: #34C759;
}
.ready-btn:active {
  background-color: #248a3d;
}
.update-btn-txt {
  font-size: 12px;
  color: #d1d1d6;
  font-weight: bold;
}
.update-progress-box {
  align-items: center;
  padding-left: 16px;
  padding-right: 16px;
  margin-top: 6px;
  margin-bottom: 16px;
}
.progress-track {
  flex: 1;
  align-self: stretch;
  height: 6px;
  background-color: #2c2c2e;
  border-radius: 3px;
  margin-top: 10px;
  overflow: hidden;
}
.progress-bar {
  height: 6px;
  background-color: #007aff;
}
.blink {
  opacity: 0.7;
}

.log-version-title {
  font-size: 15px;
  font-weight: bold;
  color: #ffffff;
  margin-bottom: 8px;
}
.log-line {
  font-size: 13px;
  color: #8e8e93;
  margin-bottom: 4px;
  line-height: 18px;
}

/* ===== 弹窗样式 (复用更新弹窗) ===== */
.update-popup-overlay, .modal-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0, 0, 0, 0.7);
  justify-content: center;
  align-items: center;
}
.update-popup-card {
  width: 320px;
  background-color: #1c1c1e;
  border-radius: 20px;
  padding: 24px;
  align-items: center;
  border-width: 1px; border-style: solid; border-color: rgba(255,255,255,0.1);
}
.popup-title {
  color: #ffffff;
  font-size: 18px;
  font-weight: bold;
  margin-bottom: 12px;
}
.popup-desc {
  color: #8e8e93;
  font-size: 14px;
  text-align: center;
  margin-bottom: 24px;
  line-height: 20px;
}
.popup-actions {
  flex-direction: row;
  width: 100%;
  justify-content: space-between;
}
.popup-btn {
  flex: 1;
  text-align: center;
  padding: 12px 0;
  border-radius: 12px;
  font-size: 14px;
  font-weight: bold;
}
.btn-later {
  background-color: #2c2c2e;
  color: #ffffff;
  margin-right: 10px;
}
.btn-later:active {
  background-color: #3a3a3c;
}
.btn-now {
  background-color: #34C759;
  color: #ffffff;
  margin-left: 10px;
}
.btn-now:active {
  opacity: 0.8;
}
</style>
