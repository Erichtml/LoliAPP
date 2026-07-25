<template>
  <div :class="['root', embedded ? 'embedded-root' : '']">

    <scroller v-if="!embedded" class="sidebar" show-scrollbar="false" over-scroll="60" over-fling="60">
      <div class="sidebar-content">
        <text class="header-title">设置</text>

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

    <scroller :class="['main-panel', embedded ? 'embedded-main-panel' : '']" show-scrollbar="false" ref="mainScroller" over-scroll="60" over-fling="60">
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
                <text class="item-title" style="color: #FF9500;">刷新蓝牙信息</text>
                <text class="item-subtitle">重新扫描 codec / 设备列表</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 8. 电源管理 ================= -->
        <div v-if="activeNav === 8" class="page power-page">
          <text class="section-title">电池与系统负载</text>
          <div class="card power-overview">
            <div class="power-level-block">
              <text class="power-level">{{ batteryLevelText }}</text>
              <text class="power-caption">{{ batteryStatusText }}</text>
            </div>
            <div class="power-overview-divider"></div>
            <div class="power-overview-body">
              <div class="power-stat-row">
                <text class="power-stat-label">CPU</text>
                <text class="power-stat-value">{{ systemCpuText }}</text>
              </div>
              <div class="power-stat-row power-stat-row-last">
                <text class="power-stat-label">内存</text>
                <text class="power-stat-value">{{ systemMemoryText }}</text>
              </div>
            </div>
          </div>

          <div v-if="snapshotError" class="system-state system-state-error" @click="refreshPowerSnapshot(false)">
            <text class="system-state-title system-state-title-error">状态读取失败</text>
            <text class="system-state-detail">{{ snapshotError }} · 点击重试</text>
          </div>
          <div v-else-if="snapshotLoading && !hasSystemSnapshot" class="system-state">
            <text class="system-state-title">正在读取电源状态</text>
            <text class="system-state-detail">首次采样约需 2 秒</text>
          </div>

          <text class="section-title">耗电模式</text>
          <div class="mode-segment">
            <div class="mode-option" :style="powerMode === 'high' ? { backgroundColor: '#FF9500' } : {}" @click="requestPowerMode('high')">
              <text class="mode-option-text" :style="{ color: powerMode === 'high' ? '#ffffff' : '#d1d1d6' }">高</text>
            </div>
            <div class="mode-option mode-option-middle" :style="powerMode === 'balanced' ? { backgroundColor: '#34C759' } : {}" @click="requestPowerMode('balanced')">
              <text class="mode-option-text" :style="{ color: powerMode === 'balanced' ? '#ffffff' : '#d1d1d6' }">中</text>
            </div>
            <div class="mode-option" :style="powerMode === 'low' ? { backgroundColor: '#0A84FF' } : {}" @click="requestPowerMode('low')">
              <text class="mode-option-text" :style="{ color: powerMode === 'low' ? '#ffffff' : '#d1d1d6' }">低</text>
            </div>
          </div>
          <div class="mode-detail">
            <div class="mode-detail-head">
              <text class="mode-detail-title">{{ powerModeLabel }}</text>
              <text v-if="powerModeBusy" class="mode-detail-busy">切换中</text>
            </div>
            <text class="mode-detail-text">{{ powerModeDetailText }}</text>
          </div>
          <div v-if="powerMode === 'high'" class="power-warning">
            <text class="power-warning-title">持续性能模式已开启</text>
            <text class="power-warning-text">其他非系统应用会被强制关闭，未保存的数据可能丢失。</text>
          </div>
          <text class="section-title">系统操作</text>
          <div class="card">
            <div class="item system-command" @click="confirmSystemAction('reboot')">
              <div class="item-body">
                <text class="item-title">重新启动设备</text>
                <text class="item-subtitle">同步磁盘后安全重启</text>
              </div>
              <text class="command-label">重启</text>
            </div>
            <div class="divider"></div>
            <div class="item system-command" @click="confirmSystemAction('poweroff')">
              <div class="item-body">
                <text class="item-title">关闭设备</text>
                <text class="item-subtitle">同步磁盘后安全关机</text>
              </div>
              <text class="command-label command-label-danger">关机</text>
            </div>
          </div>
        </div>

        <!-- ================= 9. 任务管理器 ================= -->
        <div v-if="activeNav === 9" class="page task-page">
          <text class="section-title">实时资源</text>
          <div class="card task-metrics">
            <div class="task-metric">
              <text class="task-metric-value">{{ systemCpuText }}</text>
              <text class="task-metric-label">系统 CPU</text>
            </div>
            <div class="task-metric-divider"></div>
            <div class="task-metric">
              <text class="task-metric-value">{{ memoryUsedPercentText }}</text>
              <text class="task-metric-label">内存占用</text>
            </div>
            <div class="task-metric-divider"></div>
            <div class="task-metric">
              <text class="task-metric-value">{{ falconCpuText }}</text>
              <text class="task-metric-label">计算器宿主</text>
            </div>
          </div>
          <text class="task-host-line">PID {{ systemSnapshot.falcon.pid || '--' }} · {{ formatBytes(systemSnapshot.falcon.rssBytes) }} · {{ systemSnapshot.falcon.threadCount || '--' }} 线程 · nice {{ formatSigned(systemSnapshot.falcon.nice) }}</text>

          <div class="task-toolbar">
            <div class="task-view-segment">
              <div class="task-view-option" :style="taskView === 'apps' ? { backgroundColor: '#3a3a3c' } : {}" @click="setTaskView('apps')">
                <text class="task-view-text" :style="{ color: taskView === 'apps' ? '#ffffff' : '#8e8e93' }">应用</text>
              </div>
              <div class="task-view-option" :style="taskView === 'processes' ? { backgroundColor: '#3a3a3c' } : {}" @click="setTaskView('processes')">
                <text class="task-view-text" :style="{ color: taskView === 'processes' ? '#ffffff' : '#8e8e93' }">进程</text>
              </div>
            </div>
            <div v-if="taskView === 'processes'" class="task-sort-segment">
              <div class="task-sort-option" :style="taskSort === 'cpu' ? { backgroundColor: '#0A84FF' } : {}" @click="setTaskSort('cpu')">
                <text class="task-sort-text" :style="{ color: taskSort === 'cpu' ? '#ffffff' : '#8e8e93' }">CPU</text>
              </div>
              <div class="task-sort-option" :style="taskSort === 'memory' ? { backgroundColor: '#0A84FF' } : {}" @click="setTaskSort('memory')">
                <text class="task-sort-text" :style="{ color: taskSort === 'memory' ? '#ffffff' : '#8e8e93' }">内存</text>
              </div>
            </div>
            <text v-else class="task-shared-label">CPU 由宿主共享</text>
          </div>

          <div v-if="snapshotError" class="system-state system-state-error" @click="refreshTaskSnapshot(false)">
            <text class="system-state-title system-state-title-error">任务列表读取失败</text>
            <text class="system-state-detail">{{ snapshotError }} · 点击重试</text>
          </div>
          <div v-else-if="snapshotLoading && !hasTaskSnapshot" class="system-state">
            <text class="system-state-title">正在采集任务数据</text>
            <text class="system-state-detail">CPU 首次采样会显示“采集中”</text>
          </div>
          <div v-else-if="snapshotWarning" class="system-state system-state-warning" @click="refreshTaskSnapshot(false)">
            <text class="system-state-title system-state-title-warning">部分数据暂不可用</text>
            <text class="system-state-detail">{{ snapshotWarning }} · 点击重试</text>
          </div>

          <div v-if="taskView === 'apps'" class="task-list">
            <div v-if="systemSnapshot.apps.length === 0 && !snapshotLoading && !snapshotError && !snapshotWarning" class="system-state">
              <text class="system-state-title">没有可显示的应用</text>
              <text class="system-state-detail">应用组件内存最多每 10 秒更新一次</text>
            </div>
            <div v-for="(app, appIndex) in systemSnapshot.apps" :key="app.appId || ('app-' + appIndex)" class="task-list-entry">
              <div class="task-row">
                <div class="task-row-main">
                  <div class="task-name-line">
                    <text class="task-name" lines="1">{{ app.isCalculator ? '计算器' : (app.name || app.appId || '未知应用') }}</text>
                    <text v-if="app.state" class="task-state">{{ formatTaskState(app.state) }}</text>
                  </div>
                  <text class="task-detail" lines="1">组件内存 {{ formatBytes(app.componentBytes) }} · {{ formatMemoryAge(app.memoryAgeMs) }}</text>
                  <text class="task-detail task-detail-muted" lines="1">{{ app.appId || '--' }} · CPU 共享</text>
                </div>
                <div v-if="app.canClose" class="task-action" @click="confirmCloseApp(app)">
                  <text class="task-action-text">关闭</text>
                </div>
                <div v-else class="task-protected">
                  <text class="task-protected-text">受保护</text>
                </div>
              </div>
              <div v-if="appIndex < systemSnapshot.apps.length - 1" class="divider"></div>
            </div>
          </div>

          <div v-else class="task-list">
            <div v-if="systemSnapshot.processes.length === 0 && !snapshotLoading && !snapshotError" class="system-state">
              <text class="system-state-title">没有可显示的进程</text>
              <text class="system-state-detail">当前系统没有返回可读取的进程</text>
            </div>
            <div v-for="(process, processIndex) in systemSnapshot.processes" :key="process.token || ('pid-' + process.pid)" class="task-list-entry">
              <div class="task-row">
                <div class="task-row-main">
                  <div class="task-name-line">
                    <text class="task-name" lines="1">{{ process.name || '未知进程' }}</text>
                    <text class="task-state">PID {{ process.pid || '--' }}</text>
                  </div>
                  <text class="task-detail" lines="1">CPU {{ formatPercent(process.cpuPercent) }} · {{ formatBytes(process.rssBytes) }} · {{ process.threadCount || '--' }} 线程 · nice {{ formatSigned(process.nice) }}</text>
                  <text class="task-detail task-detail-muted" lines="1">{{ process.commandLine || process.state || '无命令行信息' }}</text>
                </div>
                <div v-if="process.isFalconHost && (process.canManagePriority || process.canExitCalculator)" class="task-action" @click="openProcessManageModal(process)">
                  <text class="task-action-text">管理</text>
                </div>
                <div v-else-if="process.canTerminate" class="task-action task-action-danger" @click="confirmTerminateProcess(process)">
                  <text class="task-action-text task-action-text-danger">结束任务</text>
                </div>
                <div v-else class="task-protected">
                  <text class="task-protected-text">只读</text>
                </div>
              </div>
              <div v-if="processIndex < systemSnapshot.processes.length - 1" class="divider"></div>
            </div>
          </div>
          <text class="task-footnote">{{ taskView === 'processes' ? (snapshotLoading ? '正在刷新全部进程' : ('全部 ' + systemSnapshot.processes.length + ' 个进程 · 每 2 秒刷新')) : (snapshotLoading ? '正在刷新应用' : ('全部 ' + systemSnapshot.apps.length + ' 个应用')) }} · PSS {{ formatBytes(systemSnapshot.falcon.pssBytes) }} · governor {{ systemSnapshot.falcon.governor || '--' }}</text>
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
              <text class="status-text" :style="{ color: logLevel === 2 ? '#FF9500' : '#8e8e93' }">{{ logLevel === 2 ? '●' : '○' }}</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="setLogLevel(3)">
              <div class="item-body">
                <text class="item-title">WARN · 警告</text>
                <text class="item-subtitle">仅记录警告和错误</text>
              </div>
              <text class="status-text" :style="{ color: logLevel === 3 ? '#FFD93D' : '#8e8e93' }">{{ logLevel === 3 ? '●' : '○' }}</text>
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
                <text class="item-title" style="color: #FF9500;">复制日志到 Favorite</text>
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
            <div class="divider"></div>
            <div class="item">
              <div class="item-body"><text class="item-title">旋转角度</text></div>
              <text class="status-text">{{ screenRotation }}</text>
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
              <div class="item-body"><text class="item-title" style="color: #FF9500;">刷新信息</text></div>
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
            <text class="app-disclaimer">本APP的部分图标来自项目"补全计划-ONE"，部分图标采用 GPT-Image2 重绘。若侵权，请联系软件开发者。</text>
            <text class="status-txt" :style="{ marginTop: '10px', color: updateStatusColor }">{{ updateStatusText }}</text>
            <div class="update-btn" :style="updateActionDisabled ? { opacity: 0.55 } : {}" @click="refreshUpdateInfo">
              <text class="update-btn-txt">{{ updateChecking ? '检查中...' : '刷新版本列表' }}</text>
            </div>
            <text class="update-note">数据源：PStore (store.posc.net) · 工具链：{{ clib }}</text>
          </div>

          <text class="section-title">最新安装包</text>
          <div class="card">
            <div v-if="latestPackage" class="item" @click="confirmInstallPackage(latestPackage)">
              <div class="item-body">
                <text class="item-title">v{{ latestPackage.version }}</text>
                <text class="item-subtitle">{{ latestPackage.description || latestPackage.name }} · {{ formatSize(latestPackage.size) }}</text>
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
              <text class="log-empty-text">{{ updateChecking ? '正在读取版本列表...' : '没有发现可安装的包' }}</text>
            </div>
            <div v-for="(pkg, i) in remotePackages" :key="pkg.id || i">
              <div class="item" @click="confirmInstallPackage(pkg)">
                <div class="item-body">
                  <text class="item-title">v{{ pkg.version }}</text>
                  <text class="item-subtitle">{{ pkg.description || pkg.name }} · {{ formatSize(pkg.size) }}</text>
                </div>
                <text class="arrow" style="font-size: 13px; color: #FFA726;">{{ installActionLabel(pkg) }}</text>
              </div>
              <div class="divider" v-if="i < remotePackages.length - 1"></div>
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
            <div v-if="updateBusy" class="update-progress-box">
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

          <div class="update-header" style="margin-top: 40px;">
            <div v-if="updateStep === 'checking'" class="update-status">
              <text class="status-txt">正在检查更新...</text>
            </div>
            <div v-if="updateStep === 'latest'" class="update-status">
              <text class="status-txt">已是最新版本</text>
            </div>
            <div v-if="updateStep === 'found'" class="update-btn" @click="startDownload">
              <text class="update-btn-txt">点击更新 v{{ latestVersion }}</text>
            </div>
            <div v-if="updateStep === 'downloading'" class="update-progress-box">
              <text class="status-txt">正在下载新版本... {{ updateProgress }}%</text>
              <div class="progress-track">
                <div class="progress-bar" :style="{ width: updateProgress + '%' }"></div>
              </div>
            </div>
            <div v-if="updateStep === 'ready'" class="update-btn ready-btn" @click="startInstall">
              <text class="update-btn-txt">立即安装</text>
            </div>
            <div v-if="updateStep === 'installing'" class="update-status">
              <text class="status-txt blink">正在安装，请稍候...</text>
            </div>
          </div>

          <text class="section-title" v-if="changelogList.length > 0">版本更新记录</text>
          <div class="card" v-for="(block, idx) in changelogList" :key="'log'+idx" style="margin-bottom: 14px; padding: 14px 16px;">
            <text class="log-version-title">{{ block.version }}</text>
            <text class="log-line" v-for="(line, lidx) in block.lines" :key="'line'+lidx">{{ line }}</text>
          </div>
        </div>

        <!-- ================= 4. 数据管理 ================= -->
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

        <!-- ================= 5. 偏好设置 ================= -->
        <div v-if="activeNav === 5" class="page">
          <text class="section-title">个性化</text>
          <div class="card">
            <div class="item" @click="toggleAdaptationConfig('useDesktopImageBackground', '使用图片作为桌面背景')">
              <div class="item-body">
                <text class="item-title">使用图片作为桌面背景</text>
                <text class="item-subtitle">开启后桌面将显示自定义图片背景</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useDesktopImageBackground ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.useDesktopImageBackground ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="selectDesktopBackgroundImage">
              <div class="item-body">
                <text class="item-title">选择桌面背景图片</text>
                <text class="item-subtitle">{{ adaptationConfigs.desktopBackgroundImagePath ? ('已选择：' + adaptationConfigs.desktopBackgroundImagePath) : '从相册选择一张图片' }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="openKeyboard('desktopEntrySecret')">
              <div class="item-body">
                <text class="item-title">进入桌面暗号</text>
                <text class="item-subtitle">纯数字，用于计算器页面进入桌面</text>
              </div>
              <div class="adapt-input-box">
                <text class="adapt-input-text">{{ adaptationConfigs.desktopEntrySecret || '1999' }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('pageTestSecretEnabled', '页面测试暗号入口')">
              <div class="item-body">
                <text class="item-title">页面测试暗号入口</text>
                <text class="item-subtitle">关闭后，1998/1997 等暗号无法跳转页面</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.pageTestSecretEnabled ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.pageTestSecretEnabled ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">偏好设置</text>
          <div class="card">
            <div class="item" @click="toggleAdaptationConfig('nativeSoftKeyboard', '原生软键盘')">
              <div class="item-body">
                <text class="item-title">使用原生软键盘</text>
                <text class="item-subtitle">在输入框获得焦点时调用系统的虚拟键盘</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.nativeSoftKeyboard ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.nativeSoftKeyboard ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
            <div class="item" @click="toggleAdaptationConfig('useSystemVideoPlayer', '系统视频播放器')">
              <div class="item-body">
                <text class="item-title">使用系统视频播放器</text>
                <text class="item-subtitle">播放时跳转到系统播放器，支持倍速与缩放</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.useSystemVideoPlayer ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.useSystemVideoPlayer ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
          </div>

          <text class="section-title">适配选项</text>
          <div class="card">
            <div class="item" @click="toggleDisableSystemWhitelist()">
              <div class="item-body">
                <text class="item-title">禁用系统软件白名单</text>
                <text class="item-subtitle">开启后可防止第三方软件被系统删除</text>
              </div>
              <div class="toggle" :style="{ backgroundColor: adaptationConfigs.disableSystemWhitelist ? '#34C759' : '#39393d' }">
                <div class="toggle-thumb" :style="{ transform: adaptationConfigs.disableSystemWhitelist ? 'translateX(18px)' : 'translateX(0px)' }"></div>
              </div>
            </div>
            <div class="divider"></div>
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
            <div class="item" @click="openKeyboard('desktopLyricOffset')">
              <div class="item-body">
                <text class="item-title">桌面歌词时差同步值</text>
                <text class="item-subtitle">单位秒：正数延迟，负数提前</text>
              </div>
              <div class="adapt-input-box">
                <text class="adapt-input-text">{{ formatSeconds(adaptationConfigs.desktopLyricOffsetSeconds) }}</text>
              </div>
              <text class="arrow">›</text>
            </div>
          </div>
        </div>

        <!-- ================= 6. 账号登录页 (新增) ================= -->
        <div v-if="activeNav === 6" class="page">

          <!-- 未登录：登录表单 -->
          <div v-if="!isLoggedIn">
            <div class="login-hero">
              <div class="login-logo-box">
                <text class="login-logo-text">☁</text>
              </div>
              <text class="login-brand">砂糖云</text>
              <text class="login-slogan">登录以同步数据与管理余额</text>
            </div>

            <text class="section-title">账号信息</text>
            <div class="card">
              <div class="item" @click="openKeyboard('loginId')">
                <div class="item-body">
                  <text class="item-title">账号</text>
                </div>
                <text class="login-input-display" :style="{ color: loginForm.id ? '#fff' : '#555' }">
                  {{ loginForm.id || '请输入QQ号' }}
                </text>
              </div>
              <div class="divider"></div>
              <div class="item" @click="openKeyboard('loginPw')">
                <div class="item-body">
                  <text class="item-title">密码</text>
                </div>
                <text class="login-input-display" :style="{ color: loginForm.pw ? '#fff' : '#555' }">
                  {{ loginForm.pw ? '••••••••' : '请输入密码' }}
                </text>
              </div>
            </div>

            <!-- 错误提示 -->
            <text v-if="loginError" class="login-error">{{ loginError }}</text>

            <!-- 登录按钮 -->
            <div class="card" style="margin-top: 14px;">
              <div class="login-btn-item" @click="doLogin" :style="{ opacity: loginLoading ? 0.5 : 1 }">
                <text class="login-btn-text">{{ loginLoading ? '登录中...' : '登录' }}</text>
              </div>
            </div>

            <text class="login-footer-hint">账号为QQ号，密码为砂糖云密码</text>
          </div>

          <!-- 已登录：账号详情 -->
          <div v-else>
            <div class="login-hero">
              <image class="profile-avatar-lg" :src="userInfo.avatar" v-if="userInfo.avatar"></image>
              <div class="login-logo-box" v-else style="background-color: #34C759;">
                <text class="login-logo-text">{{ (userInfo.nick || '?')[0] }}</text>
              </div>
              <text class="login-brand">{{ userInfo.nick || '已登录' }}</text>
              <text class="login-slogan">{{ userInfo.id || '' }}</text>
            </div>

            <text class="section-title">账号资产</text>
            <div class="card">
              <div class="item">
                <div class="item-body">
                  <text class="item-title">砂糖余额</text>
                </div>
                <text class="status-text">{{ userInfo.money || 0 }} g</text>
              </div>
              <div class="divider"></div>
              <div class="item">
                <div class="item-body">
                  <text class="item-title">当前积分</text>
                </div>
                <text class="status-text">{{ userInfo.point || 0 }}</text>
              </div>
              <div class="divider"></div>
              <div class="item">
                <div class="item-body">
                  <text class="item-title">用户等级</text>
                </div>
                <text class="status-text">{{ userInfo.powerText || '普通用户' }}</text>
              </div>
            </div>

            <text class="section-title">会话管理</text>
            <div class="card">
              <div class="item">
                <div class="item-body">
                  <text class="item-title">登录凭证</text>
                  <text class="item-subtitle">{{ userInfo.cookie ? (userInfo.cookie.substring(0, 12) + '...') : '无' }}</text>
                </div>
                <div class="mini-dot" style="background-color: #34C759;"></div>
              </div>
            </div>

            <!-- 退出登录 -->
            <div class="card" style="margin-top: 14px;">
              <div class="login-btn-item" @click="doLogout" style="background-color: transparent;">
                <text class="login-btn-text" style="color: #FF3B30;">退出登录</text>
              </div>
            </div>
          </div>

        </div>

        <!-- ================= 7. 鸣谢 ================= -->
        <div v-if="activeNav === 7" class="page">
          <text class="section-title">开发团队</text>
          <div class="card">
            <div v-for="(person, i) in devTeamList" :key="'dev'+i">
              <div class="item">
                <image class="account-avatar" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + person.qq + '&s=100'"></image>
                <div class="item-body">
                  <text class="item-title">{{ person.name }}</text>
                  <text class="item-subtitle">{{ person.role }}</text>
                </div>
              </div>
              <div class="divider" v-if="i < devTeamList.length - 1"></div>
            </div>
          </div>

          <text class="section-title" style="margin-top: 20px;">鸣谢列表</text>
          <div class="card">
            <div v-for="(person, i) in thanksList" :key="'thanks'+i">
              <div class="item">
                <image class="account-avatar" :src="'https://q1.qlogo.cn/g?b=qq&nk=' + person.qq + '&s=100'"></image>
                <div class="item-body">
                  <text class="item-title">{{ person.name }}</text>
                  <text class="item-subtitle">{{ person.role }}</text>
                </div>
              </div>
              <div class="divider" v-if="i < thanksList.length - 1"></div>
            </div>
          </div>
        </div>

      </div>
    </scroller>

    <!-- 数据库删除确认弹窗 -->
    <div v-if="showDbDeleteModal" class="modal-overlay" @click="showDbDeleteModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">确认删除</text>
        <text class="popup-desc">确定要删除数据库 [{{ dbToDelete }}] 吗？此操作不可恢复。</text>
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

    <!-- 退出登录确认弹窗 -->
    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false">
      <div class="update-popup-card" @click.stop>
        <text class="popup-title">退出登录</text>
        <text class="popup-desc">退出后将清除本地登录凭证，需要重新输入账号密码登录。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="showLogoutModal = false">取消</text>
          <text class="popup-btn btn-now" style="background-color: #FF3B30;" @click="executeLogout">确认退出</text>
        </div>
      </div>
    </div>

    <!-- Falcon 宿主管理 -->
    <div v-if="showProcessManageModal" class="modal-overlay" @click="dismissProcessManageModal">
      <div class="update-popup-card process-manage-modal" @click.stop>
        <text class="popup-title process-manage-title">管理 Falcon 宿主</text>
        <text class="process-manage-meta" lines="1">{{ managedHostProcess ? ((managedHostProcess.name || 'miniapp') + ' · PID ' + (managedHostProcess.pid || '--') + ' · nice ' + formatSigned(managedHostProcess.nice)) : 'miniapp' }}</text>
        <div class="process-priority-row">
          <div class="process-priority-choice process-priority-high" @click="confirmHostPriority('high')">
            <text class="process-priority-label">提升</text>
            <text class="process-priority-value">nice -19</text>
          </div>
          <div class="process-priority-choice process-priority-normal" @click="confirmHostPriority('normal')">
            <text class="process-priority-label">普通</text>
            <text class="process-priority-value">nice 0</text>
          </div>
          <div class="process-priority-choice process-priority-low" @click="confirmHostPriority('low')">
            <text class="process-priority-label">降低</text>
            <text class="process-priority-value">nice 10</text>
          </div>
        </div>
        <div class="process-manage-actions">
          <text class="process-manage-btn process-manage-cancel" @click="dismissProcessManageModal">取消</text>
          <text class="process-manage-btn process-manage-exit" @click="confirmExitCalculator">退出计算器</text>
        </div>
      </div>
    </div>

    <!-- 电源模式与任务操作确认弹窗 -->
    <div v-if="showSystemActionModal" class="modal-overlay" @click="dismissSystemActionModal">
      <div class="update-popup-card system-action-modal" @click.stop>
        <text class="popup-title">{{ pendingSystemAction.title }}</text>
        <text class="popup-desc system-popup-desc">{{ pendingSystemAction.description }}</text>
        <text v-if="pendingSystemAction.detail" class="popup-target" lines="2">{{ pendingSystemAction.detail }}</text>
        <div class="popup-actions">
          <text class="popup-btn system-action-btn btn-later" :style="systemActionBusy ? { opacity: 0.45 } : {}" @click="dismissSystemActionModal">取消</text>
          <text class="popup-btn system-action-btn btn-now" :style="{ backgroundColor: pendingSystemAction.color || '#FF3B30', opacity: systemActionBusy ? 0.55 : 1 }" @click="executePendingSystemAction">{{ systemActionBusy ? '处理中...' : (pendingSystemAction.confirmLabel || '确认') }}</text>
        </div>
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
import { nowVersion, isCvi, buildCode as generatedBuildCode, clib, appid, pstoreBaseUrl } from '../../res/version.js';
import { DEFAULT_API_BASE, ROUTE_BEIJING, ROUTE_HK, ROUTE_CUSTOM, loadApiBase, saveApiBase, loadApiRoute, saveApiRoute, getApiRouteLabel } from '../../utils/api-config.js';

export default {
  props: {
    embedded: { type: Boolean, default: false },
    initialNav: { type: Number, default: 8 },
  },
  data() {
    return {
      bridgeModule: null,
      bridgeReady: false,
      shell: null,
      video: null,
      Dbase: null,
      activeNav: Number(this.initialNav) === 9 ? 9 : 8,

      navItems: [
        { id: 8, label: '电源管理', sub: '电池与耗电模式', icon: require('./src/res/imgs/settings.png'), bg: '#34C759' },
        { id: 9, label: '任务管理器', sub: '应用与进程占用', icon: require('./src/res/imgs/developer.png'), bg: '#0A84FF' }
      ],

      apiBase: '',
      apiRouteKey: '',

      buildCode: generatedBuildCode || 'dev',
      clib: clib || 'glibc',
      appid: appid || '8001768662037876',
      pstoreBaseUrl: pstoreBaseUrl || 'https://store.posc.net',
      sku: '',

      btCliReady: false,
      btPcmPath: '',
      btCodecs: [],
      btCodecItems: [],
      btSelectedCodec: '',
      btCodecBusy: false,
      btInfoLoaded: false,
      btInfoLoading: false,

      // ===== 电源管理与任务管理器 =====
      systemManager: null,
      systemManagerReady: false,
      appVisible: true,
      systemPageDestroyed: false,
      powerMode: 'balanced',
      powerModeDetail: '',
      powerModeBusy: false,
      snapshotLoading: false,
      snapshotError: '',
      snapshotWarning: '',
      hasSystemSnapshot: false,
      hasTaskSnapshot: false,
      snapshotRequestId: 0,
      taskView: 'apps',
      taskSort: 'cpu',
      taskPollTimer: null,
      powerPollTimer: null,
      actionRefreshTimer: null,
      showProcessManageModal: false,
      managedHostProcess: null,
      showSystemActionModal: false,
      systemActionBusy: false,
      pendingSystemAction: {
        type: '',
        action: '',
        target: null,
        title: '',
        description: '',
        detail: '',
        confirmLabel: '',
        color: '#FF3B30'
      },
      systemSnapshot: {
        sampledAt: 0,
        system: {
          cpuPercent: null,
          memoryTotal: 0,
          memoryAvailable: 0,
          batteryLevel: null,
          batteryStatus: 'unknown'
        },
        falcon: {
          pid: 0,
          cpuPercent: null,
          rssBytes: 0,
          pssBytes: 0,
          threadCount: 0,
          nice: null,
          governor: '',
          topAppId: ''
        },
        apps: [],
        processes: []
      },

      logLevel: -1,
      logFilePath: '/userdata/applog/loli_s6_dev.txt',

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

      updateWorkDir: '/userdisk/Favorite/loli_update',
      updateFeedFile: '/tmp/loli_update_feed.json',
      updateFeedStatusFile: '/tmp/loli_update_feed.status',
      updateDownloadStatusFile: '/tmp/loli_update_download.status',
      updateInstallStatusFile: '/tmp/loli_update_install.status',
      updateInstallLogFile: '/tmp/loli_update_install.log',
      updateChecksumFile: '/tmp/loli_update_checksum.status',
      updateChecking: false,
      updateDownloading: false,
      updateInstalling: false,
      updateStatusText: '未检查 PStore 远端安装包',
      updateStatusColor: '#8e8e93',
      updateTaskTitle: '暂无任务',
      updateTaskDetail: '点击"刷新版本列表"可检查 PStore 更新',
      remotePackages: [],
      latestPackage: null,
      pendingInstallPackage: null,
      showUpdateInstallModal: false,
      updateLastPackagePath: '',
      updatePollTimer: null,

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

      // ===== 鸣谢列表 =====
      devTeamList: [
        { name: '李子', qq: '3759823756', role: '框架奠基人' },
        { name: '洛神赋', qq: '241898129', role: '全栈开发者' },
        { name: '.', qq: '2779115061', role: 'Cvi开发者' },
        { name: 'skylight', qq: '3505763475', role: 'Q音开发者' },
        { name: 'KillerZ', qq: '3115216193', role: 'GST贡献者' },
        { name: '小爱', qq: '1329253961', role: '功能辅助开发' },
        { name: 'Huhu', qq: '3778463774', role: 'Android版 开发' }
      ],
      thanksList: [
        { name: '四夕', qq: '2815730361', role: '网易云贡献者 / 哔哩贡献者' }
      ]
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
      var prefix = '将下载安装包 v' + pkg.version;
      if (pkg.size > 0) prefix += '（' + this.formatSize(pkg.size) + '）';
      prefix += ' 并校验 SHA256 后执行 miniapp_cli install。';
      if (relation > 0) return prefix + ' 这是一次升级安装。';
      if (relation < 0) return prefix + ' 这个版本低于当前版本，属于降级安装。';
      return prefix + ' 这个版本与当前版本相同，会执行覆盖安装。';
    },
    developerUnlocked() {
      return String(this.searchText || '').trim() === '喵！';
    },
    visibleNavItems() {
      if (this.developerUnlocked) return this.navItems;
      return this.navItems.filter(it => it.id !== 1);
    },
    batteryLevelText() {
      var level = this.systemSnapshot.system.batteryLevel;
      if (level === null || level === undefined || level === '') return '--%';
      var numeric = Number(level);
      if (isNaN(numeric)) return String(level);
      if (numeric < 0) return '--%';
      if (numeric > 0 && numeric <= 1) numeric = numeric * 100;
      return Math.max(0, Math.min(100, Math.round(numeric))) + '%';
    },
    batteryStatusText() {
      var status = String(this.systemSnapshot.system.batteryStatus || '').toLowerCase();
      if (status === 'charging' || status === 'charge' || status === '充电中') return '正在充电';
      if (status === 'full' || status === '已充满') return '电量已充满';
      if (status === 'discharging' || status === 'discharge' || status === '放电中') return '使用电池';
      if (status === 'not-charging') return '已连接电源';
      return status && status !== 'unknown' ? String(this.systemSnapshot.system.batteryStatus) : '电池状态未知';
    },
    systemCpuText() {
      return this.formatPercent(this.systemSnapshot.system.cpuPercent);
    },
    falconCpuText() {
      return this.formatPercent(this.systemSnapshot.falcon.cpuPercent);
    },
    memoryUsedPercentText() {
      var total = Number(this.systemSnapshot.system.memoryTotal) || 0;
      var available = Number(this.systemSnapshot.system.memoryAvailable) || 0;
      if (total <= 0) return '--%';
      return Math.max(0, Math.min(100, Math.round((total - available) * 100 / total))) + '%';
    },
    systemMemoryText() {
      var total = Number(this.systemSnapshot.system.memoryTotal) || 0;
      var available = Number(this.systemSnapshot.system.memoryAvailable) || 0;
      if (total <= 0) return '--';
      return this.formatBytes(Math.max(0, total - available)) + ' / ' + this.formatBytes(total);
    },
    powerModeLabel() {
      var suffix = this.powerModeDetail && this.powerModeDetail.partial ? '（部分生效）' : '';
      if (this.powerMode === 'high') return '高耗电模式' + suffix;
      if (this.powerMode === 'low') return '低耗电模式' + suffix;
      return '中耗电模式' + suffix;
    },
    powerModeDetailText() {
      if (this.powerMode === 'high') {
        if (this.powerModeDetail && this.powerModeDetail.systemPolicyValid === false) {
          return '系统应用保护清单不可用；为避免误关系统应用，持续清理已暂停。';
        }
        if (this.powerModeDetail && this.powerModeDetail.appScanAvailable === false) {
          return '后台应用扫描暂不可用；前台应用检查仍继续，完整清理已暂停。';
        }
        if (this.powerModeDetail && this.powerModeDetail.partial) {
          return '持续清理已开启；CPU 调速或共享宿主优先级仅部分设置成功。';
        }
        return '共享宿主保持高性能，并持续关闭其他非系统应用。';
      }
      if (this.powerMode === 'low') {
        if (this.powerModeDetail && this.powerModeDetail.partial) return '低耗电已开启，但部分高性能基线设置未能恢复。';
        return '计算器进入后台后会彻底退出，下次打开时完整重启。';
      }
      if (this.powerModeDetail && this.powerModeDetail.partial) return '已停止持续清理，但部分高性能基线设置未能恢复。';
      return '保持系统当前调度与计算器原有后台行为。';
    }
  },
  watch: {
    initialNav(value) {
      if (this.embedded) {
        this.activeNav = Number(value) === 9 ? 9 : 8;
        this.updateSystemPolling();
      }
    }
  },
  mounted() {
    this.applyInitialNavOptions();
    try { var M = require('bridge'); if (M.__pageContext) M.__pageContext.setPageId(this.embedded ? 'tools_settings' : 'tools_settings_legacy'); } catch(e) {console.error(e)}
    setTimeout(() => this.init(), 400);
  },
  onNewOptions(options) {
    this.applyInitialNavOptions(options);
    this.updateSystemPolling();
  },
  onShow() {
    try {
      var M = this.bridgeModule || require('bridge');
      if (M && M.__pageContext) M.__pageContext.setPageId(this.embedded ? 'tools_settings' : 'tools_settings_legacy');
    } catch (e) {}
    this.appVisible = true;
    this.updateSystemPolling();
  },
  onHide() {
    this.appVisible = false;
    this.stopSystemPolling();
    this.showProcessManageModal = false;
    this.managedHostProcess = null;
  },
  beforeDestroy() {
    this.systemPageDestroyed = true;
    this.appVisible = false;
    this.stopSystemPolling();
    if (this.actionRefreshTimer) {
      clearTimeout(this.actionRefreshTimer);
      this.actionRefreshTimer = null;
    }
    if (this.updateTimer) clearInterval(this.updateTimer);
    this.stopDlPoll();
    if (this.dlHandle) {
      try { this.dlHandle.abort(); } catch (e) {console.error(e)}
      try { this.dlHandle.destroy(); } catch (e2) {console.error(e2)}
      this.dlHandle = null;
    }
    this.clearUpdatePoll();
  },
  methods: {
    applyInitialNavOptions(options) {
      if (this.embedded) {
        this.activeNav = Number(this.initialNav) === 9 ? 9 : 8;
        return;
      }
      var opts = options || (this.$page && (this.$page.options || this.$page.loadOptions)) || {};
      var nextNav = Number(opts.initialNav);
      this.activeNav = nextNav === 9 ? 9 : 8;
    },

    init() {
      try {
        let M = null;
        try { M = require('bridge'); } catch (e) {console.error(e)}
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M) {
          this.bridgeModule = M;
          this.systemManager = M.SystemManager || (M.default && M.default.SystemManager) || null;
          this.systemManagerReady = !!(this.systemManager && typeof this.systemManager.getSnapshotAsync === 'function');
          this.updateSystemPolling();
          return;
        }
        this.snapshotError = 'Bridge 加载失败';
      } catch (e) {
        this.snapshotError = '初始化异常: ' + e.message;
      }
    },

    resolveSystemManager() {
      if (this.systemManager && typeof this.systemManager.getSnapshotAsync === 'function') {
        this.systemManagerReady = true;
        return this.systemManager;
      }
      var M = this.bridgeModule;
      if (!M) {
        try { M = require('bridge'); } catch (e) { M = null; }
      }
      this.systemManager = M && (M.SystemManager || (M.default && M.default.SystemManager));
      this.systemManagerReady = !!(this.systemManager && typeof this.systemManager.getSnapshotAsync === 'function');
      return this.systemManagerReady ? this.systemManager : null;
    },

    invokeSystemManager(method, args) {
      var manager = this.resolveSystemManager();
      if (!manager || typeof manager[method] !== 'function') {
        return Promise.reject(new Error('SystemManager 模块不可用'));
      }
      try {
        var result = manager[method].apply(manager, args || []);
        if (result && typeof result.then === 'function') return result;
        return Promise.resolve(result);
      } catch (e) {
        return Promise.reject(e);
      }
    },

    stopSystemPolling() {
      if (this.taskPollTimer) {
        clearInterval(this.taskPollTimer);
        this.taskPollTimer = null;
      }
      if (this.powerPollTimer) {
        clearInterval(this.powerPollTimer);
        this.powerPollTimer = null;
      }
      this.snapshotRequestId += 1;
      this.snapshotLoading = false;
    },

    updateSystemPolling() {
      this.stopSystemPolling();
      if (!this.appVisible || this.systemPageDestroyed) return;
      if (this.activeNav !== 8 && this.activeNav !== 9) return;
      if (!this.resolveSystemManager()) {
        this.snapshotError = '当前安装包不包含系统管理模块';
        return;
      }
      var self = this;
      if (this.activeNav === 9) {
        this.refreshTaskSnapshot();
        this.taskPollTimer = setInterval(function() {
          if (self.appVisible && self.activeNav === 9) self.refreshTaskSnapshot(true);
        }, 2000);
      } else {
        this.refreshPowerSnapshot();
        this.powerPollTimer = setInterval(function() {
          if (self.appVisible && self.activeNav === 8) self.refreshPowerSnapshot(true);
        }, 5000);
      }
    },

    refreshPowerSnapshot(silent) {
      return this.refreshSystemSnapshot(false, !!silent);
    },

    refreshTaskSnapshot(silent) {
      return this.refreshSystemSnapshot(true, !!silent);
    },

    refreshSystemSnapshot(includeTasks, silent) {
      if (this.snapshotLoading || this.systemPageDestroyed) return Promise.resolve(false);
      if (!this.resolveSystemManager()) {
        this.snapshotError = 'SystemManager 模块不可用';
        return Promise.resolve(false);
      }
      var self = this;
      var requestId = ++this.snapshotRequestId;
      this.snapshotLoading = true;
      if (!silent) this.snapshotError = '';
      return this.invokeSystemManager('getSnapshotAsync', [{
        includeTasks: !!includeTasks,
        sort: this.taskSort
      }]).then(function(response) {
        if (requestId !== self.snapshotRequestId || self.systemPageDestroyed) return false;
        self.snapshotLoading = false;
        if (!response || response.ok === false) {
          throw new Error(response
            ? self.localizeSystemMessage(response.code, response.message, '系统状态读取失败')
            : '系统状态读取失败');
        }
        self.applySystemSnapshot(response, includeTasks);
        self.snapshotError = '';
        self.snapshotWarning = response.code === 'PARTIAL'
          ? self.localizeSystemMessage(response.code, response.message, '应用组件内存或系统应用清单读取失败')
          : '';
        return true;
      }, function(error) {
        if (requestId !== self.snapshotRequestId || self.systemPageDestroyed) return false;
        self.snapshotLoading = false;
        self.snapshotWarning = '';
        self.snapshotError = self.errorMessage(error, '系统状态读取失败');
        return false;
      }).then(function(ok) {
        return ok;
      }, function(error) {
        if (requestId === self.snapshotRequestId && !self.systemPageDestroyed) {
          self.snapshotLoading = false;
          self.snapshotWarning = '';
          self.snapshotError = self.errorMessage(error, '系统状态读取失败');
        }
        return false;
      });
    },

    applySystemSnapshot(response, includeTasks) {
      var payload = response && response.snapshot ? response.snapshot : response;
      if (payload && payload.data && typeof payload.data === 'object') payload = payload.data;
      if (!payload || typeof payload !== 'object') return;

      var oldSnapshot = this.systemSnapshot;
      var system = Object.assign({}, oldSnapshot.system, payload.system || {});
      var falcon = Object.assign({}, oldSnapshot.falcon, payload.falcon || {});
      if (payload.system && payload.system.memoryTotal === undefined && payload.system.memoryTotalBytes !== undefined) {
        system.memoryTotal = system.memoryTotalBytes;
      }
      if (payload.system && payload.system.memoryAvailable === undefined && payload.system.memoryAvailableBytes !== undefined) {
        system.memoryAvailable = system.memoryAvailableBytes;
      }
      if (payload.falcon && payload.falcon.rssBytes === undefined && payload.falcon.memoryBytes !== undefined) {
        falcon.rssBytes = falcon.memoryBytes;
      }
      this.systemSnapshot = {
        sampledAt: payload.sampledAt || Date.now(),
        system: system,
        falcon: falcon,
        apps: includeTasks && Array.isArray(payload.apps) ? payload.apps : oldSnapshot.apps,
        processes: includeTasks && Array.isArray(payload.processes) ? payload.processes : oldSnapshot.processes
      };
      var nextMode = payload.powerMode || response.powerMode;
      if (nextMode === 'high' || nextMode === 'balanced' || nextMode === 'low') this.powerMode = nextMode;
      if (payload.powerModeDetail !== undefined) this.powerModeDetail = payload.powerModeDetail;
      else if (response.powerModeDetail !== undefined) this.powerModeDetail = response.powerModeDetail;
      this.hasSystemSnapshot = true;
      if (includeTasks) this.hasTaskSnapshot = true;
    },

    requestPowerMode(mode) {
      if (this.powerModeBusy || this.systemActionBusy) return;
      if (mode !== 'high' && mode !== 'balanced' && mode !== 'low') return;
      if (mode === this.powerMode) return;
      if (mode === 'high') {
        this.openSystemActionModal({
          type: 'power-mode',
          action: 'high',
          target: null,
          title: '开启高耗电模式',
          description: '系统会持续关闭其他非系统应用，并将共享宿主保持在高性能状态。',
          detail: '其他应用未保存的数据可能丢失；切换为中档或低档前会持续清理。',
          confirmLabel: '强制开启',
          color: '#FF9500'
        });
        return;
      }
      this.setPowerModeNow(mode);
    },

    setPowerModeNow(mode) {
      if (this.powerModeBusy) return Promise.resolve(false);
      var self = this;
      this.powerModeBusy = true;
      return this.invokeSystemManager('setPowerMode', [mode]).then(function(response) {
        if (!response || response.ok === false) {
          throw new Error(response
            ? self.localizeSystemMessage(response.code, response.message, '耗电模式切换失败')
            : '耗电模式切换失败');
        }
        self.powerMode = response.powerMode || mode;
        if (response.powerModeDetail !== undefined) self.powerModeDetail = response.powerModeDetail;
        self.snapshotError = '';
        self.log('耗电模式已切换为' + self.powerModeLabel, '#34C759');
        self.showToast('已切换为' + self.powerModeLabel);
        self.powerModeBusy = false;
        self.refreshPowerSnapshot(true);
        return true;
      }, function(error) {
        self.powerModeBusy = false;
        self.snapshotError = self.errorMessage(error, '耗电模式切换失败');
        self.log(self.snapshotError, '#FF3B30');
        self.showToast(self.snapshotError);
        return false;
      }).then(function(ok) {
        return ok;
      }, function(error) {
        self.powerModeBusy = false;
        self.snapshotError = self.errorMessage(error, '耗电模式切换失败');
        self.showToast(self.snapshotError);
        return false;
      });
    },

    setTaskView(view) {
      if (view !== 'apps' && view !== 'processes') return;
      this.taskView = view;
      if (view === 'processes' && this.activeNav === 9) this.refreshTaskSnapshot(true);
    },

    setTaskSort(sort) {
      if (sort !== 'cpu' && sort !== 'memory') return;
      if (this.taskSort === sort) return;
      this.taskSort = sort;
      if (this.activeNav === 9) this.refreshTaskSnapshot();
    },

    confirmCloseApp(app) {
      if (!app || !app.canClose || !app.appId) return;
      this.openSystemActionModal({
        type: 'request-action',
        action: 'close-app',
        target: { appId: String(app.appId) },
        title: '关闭应用',
        description: '将立即关闭此应用的逻辑实例，未保存的数据可能丢失。',
        detail: (app.name || '未知应用') + ' · ' + app.appId,
        confirmLabel: '确认关闭',
        color: '#FF3B30'
      });
    },

    confirmTerminateProcess(process) {
      if (!process || !process.canTerminate || !process.token) return;
      this.openSystemActionModal({
        type: 'request-action',
        action: 'terminate-helper',
        target: { token: String(process.token) },
        title: '结束辅助进程',
        description: '先发送终止信号，超时后才会强制结束。共享宿主的派生关系不能完全证明该进程属于计算器。',
        detail: (process.name || '未知进程') + ' · PID ' + (process.pid || '--') + '\n' + (process.commandLine || '无命令行信息'),
        confirmLabel: '结束任务',
        color: '#FF3B30'
      });
    },

    openProcessManageModal(process) {
      if (!process || !process.isFalconHost || !process.token) return;
      if (!process.canManagePriority && !process.canExitCalculator) return;
      this.managedHostProcess = Object.assign({}, process);
      this.showProcessManageModal = true;
      this.stopSystemPolling();
    },

    dismissProcessManageModal() {
      if (this.systemActionBusy) return;
      this.showProcessManageModal = false;
      this.managedHostProcess = null;
      this.updateSystemPolling();
    },

    confirmHostPriority(level) {
      var process = this.managedHostProcess;
      if (!process || !process.token || !process.canManagePriority) return;
      var presets = {
        high: {
          title: '提升 Falcon 优先级',
          description: '将共享 Falcon 宿主主线程的 Linux nice 调整为 -19。所有正在运行的小程序都可能受影响，并会增加耗电。',
          confirmLabel: '确认提升',
          color: '#FF9500',
          targetNice: -19
        },
        normal: {
          title: '恢复普通优先级',
          description: '将共享 Falcon 宿主主线程的 Linux nice 调整为 0。此操作会影响同一宿主中的其他小程序。',
          confirmLabel: '恢复普通',
          color: '#0A84FF',
          targetNice: 0
        },
        low: {
          title: '降低 Falcon 优先级',
          description: '将共享 Falcon 宿主主线程的 Linux nice 调整为 10。所有小程序的响应速度都可能降低。',
          confirmLabel: '确认降低',
          color: '#0A84FF',
          targetNice: 10
        }
      };
      var preset = presets[level];
      if (!preset) return;
      this.showProcessManageModal = false;
      this.openSystemActionModal({
        type: 'request-action',
        action: 'set-priority',
        target: { token: String(process.token), level: level },
        title: preset.title,
        description: preset.description,
        detail: (process.name || 'miniapp') + ' · PID ' + (process.pid || '--') + ' · nice ' + this.formatSigned(process.nice) + ' → ' + this.formatSigned(preset.targetNice),
        confirmLabel: preset.confirmLabel,
        color: preset.color
      });
      this.managedHostProcess = null;
    },

    confirmExitCalculator() {
      var process = this.managedHostProcess;
      if (!process || !process.token || !process.canExitCalculator) return;
      this.showProcessManageModal = false;
      var highModeWarning = this.powerMode === 'high'
        ? ' 当前为高耗电模式，共享调度与持续清理会继续生效。'
        : '';
      this.openSystemActionModal({
        type: 'request-action',
        action: 'exit-calculator',
        target: { token: String(process.token) },
        title: '退出计算器',
        description: '将退出计算器，未保存的数据会立即丢失。只关闭计算器逻辑，不结束共享 miniapp 或其他系统应用。' + highModeWarning,
        detail: (process.name || 'miniapp') + ' · PID ' + (process.pid || '--') + '\n确认后约 250ms 执行退出。',
        confirmLabel: '确认退出',
        color: '#FF3B30'
      });
      this.managedHostProcess = null;
    },

    confirmSystemAction(action) {
      if (action === 'reboot') {
        this.openSystemActionModal({
          type: 'request-action',
          action: 'reboot',
          target: null,
          title: '重新启动设备',
          description: '设备会先同步磁盘，然后执行重启。正在运行的任务将被中断。',
          detail: '确认后设备会短暂离线。',
          confirmLabel: '确认重启',
          color: '#FF9500'
        });
      } else if (action === 'poweroff') {
        this.openSystemActionModal({
          type: 'request-action',
          action: 'poweroff',
          target: null,
          title: '关闭设备',
          description: '设备会先同步磁盘，然后安全关机。',
          detail: '关机后需要使用设备电源键重新启动。',
          confirmLabel: '确认关机',
          color: '#FF3B30'
        });
      }
    },

    openSystemActionModal(config) {
      if (this.systemActionBusy) return;
      this.pendingSystemAction = config;
      this.showSystemActionModal = true;
      this.stopSystemPolling();
    },

    dismissSystemActionModal() {
      if (this.systemActionBusy) return;
      this.showSystemActionModal = false;
      this.updateSystemPolling();
    },

    executePendingSystemAction() {
      if (this.systemActionBusy || !this.pendingSystemAction.action) return;
      var self = this;
      var pending = this.pendingSystemAction;
      this.systemActionBusy = true;
      var work;
      if (pending.type === 'power-mode') {
        work = this.setPowerModeNow(pending.action);
      } else {
        work = this.runSystemAction(pending.action, pending.target);
      }
      work.then(function(ok) {
        self.systemActionBusy = false;
        self.showSystemActionModal = false;
        if (ok && (pending.action === 'close-app' || pending.action === 'terminate-helper' || pending.action === 'set-priority')) {
          self.scheduleTaskRefresh();
        }
        if (!ok || (pending.action !== 'exit-calculator' && pending.action !== 'reboot' && pending.action !== 'poweroff')) {
          self.updateSystemPolling();
        }
      }, function(error) {
        self.systemActionBusy = false;
        self.showSystemActionModal = false;
        self.snapshotError = self.errorMessage(error, '系统操作失败');
        self.showToast(self.snapshotError);
        self.updateSystemPolling();
      });
    },

    runSystemAction(action, target) {
      var self = this;
      var args = target ? [action, target] : [action];
      return this.invokeSystemManager('requestAction', args).then(function(response) {
        if (!response || response.ok === false) {
          throw new Error(response
            ? self.localizeSystemMessage(response.code, response.message, '系统操作失败')
            : '系统操作失败');
        }
        self.snapshotError = '';
        var successMessage = self.systemActionSuccessMessage(action);
        self.log(successMessage, '#34C759');
        self.showToast(successMessage);
        return true;
      }, function(error) {
        self.snapshotError = self.errorMessage(error, '系统操作失败');
        self.log(self.snapshotError, '#FF3B30');
        self.showToast(self.snapshotError);
        return false;
      }).then(function(ok) {
        return ok;
      }, function(error) {
        self.snapshotError = self.errorMessage(error, '系统操作失败');
        self.showToast(self.snapshotError);
        return false;
      });
    },

    scheduleTaskRefresh() {
      if (this.actionRefreshTimer) clearTimeout(this.actionRefreshTimer);
      var self = this;
      this.actionRefreshTimer = setTimeout(function() {
        self.actionRefreshTimer = null;
        if (self.appVisible && self.activeNav === 9) self.refreshTaskSnapshot();
      }, 500);
    },

    errorMessage(error, fallback) {
      if (error && error.message) return String(error.message);
      if (typeof error === 'string' && error) return error;
      return fallback || '未知错误';
    },

    localizeSystemMessage(code, message, fallback) {
      var map = {
        PROC_UNAVAILABLE: '无法读取系统 CPU 状态',
        SYSTEM_POLICY_UNAVAILABLE: '系统应用保护清单不可用',
        BASELINE_UNAVAILABLE: '无法读取当前进程优先级',
        PERSIST_FAILED: '无法保存电源模式设置',
        PERMISSION_DENIED: '当前页面无权执行此操作',
        INVALID_TARGET: '操作目标无效',
        INVALID_APP_ID: '应用 ID 无效',
        INVALID_TOKEN: '进程令牌无效',
        INVALID_PRIORITY: '优先级档位无效',
        PROTECTED_APP: '该应用受系统保护',
        PROCESS_CHANGED: '进程已退出或 PID 已被复用',
        PROCESS_REJECTED: '进程身份校验未通过，操作已取消',
        PRIORITY_CHANGE_FAILED: '系统拒绝调整 Falcon 宿主优先级',
        PIDFD_UNAVAILABLE: '当前系统内核不支持安全结束进程',
        PIDFD_OPEN_FAILED: '无法锁定目标进程，操作已取消',
        PIDFD_WAIT_FAILED: '等待进程退出时发生错误',
        SIGNAL_FAILED: '无法向进程发送终止信号',
        MAIN_LOOPER_UNAVAILABLE: '系统主线程暂不可用',
        UNSUPPORTED: '当前设备不支持此操作',
        PARTIAL: '应用组件内存或系统应用清单读取失败'
      };
      return map[code] || (message ? String(message) : (fallback || '系统操作失败'));
    },

    systemActionSuccessMessage(action) {
      if (action === 'close-app') return '应用已关闭';
      if (action === 'terminate-helper') return '结束任务请求已提交';
      if (action === 'set-priority') return 'Falcon 宿主优先级已更新';
      if (action === 'exit-calculator') return '计算器即将退出';
      if (action === 'reboot') return '设备即将重新启动';
      if (action === 'poweroff') return '设备即将关闭';
      return '系统操作已提交';
    },

    formatPercent(value) {
      if (value === null || value === undefined || value === '') return '采集中';
      var number = Number(value);
      if (isNaN(number)) return String(value);
      if (number < 0) return '采集中';
      return number.toFixed(number >= 10 ? 0 : 1) + '%';
    },

    formatBytes(value) {
      if (value === null || value === undefined || value === '') return '--';
      if (typeof value === 'string' && isNaN(Number(value))) return value;
      var bytes = Number(value);
      if (!isFinite(bytes) || bytes < 0) return '--';
      if (bytes < 1024) return Math.round(bytes) + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes >= 1024 * 100 ? 0 : 1) + ' KB';
      if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(bytes >= 1024 * 1024 * 100 ? 0 : 1) + ' MB';
      return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
    },

    formatSigned(value) {
      if (value === null || value === undefined || value === '') return '--';
      var number = Number(value);
      if (isNaN(number)) return String(value);
      return number > 0 ? ('+' + number) : String(number);
    },

    formatMemoryAge(value) {
      var age = Number(value);
      if (!isFinite(age) || age < 0) return '等待采样';
      if (age < 1000) return '刚刚更新';
      return Math.max(1, Math.round(age / 1000)) + ' 秒前';
    },

    formatTaskState(state) {
      var value = String(state || '').toLowerCase();
      if (value === 'foreground' || value === 'top' || value === 'running') return '前台';
      if (value === 'background') return '后台';
      if (value === 'sleeping' || value === 's') return '休眠';
      if (value === 'stopped' || value === 't') return '停止';
      return state || '未知';
    },

    // ==========================================
    // 账号登录相关（全部新增）
    // ==========================================

    /** 点击侧栏账号卡片 */
    onAccountCardClick() {
      this.selectNav(6);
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
      } catch(e) {console.error(e)}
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
      } catch(e) {console.error(e)}
    },

    /** 清除本地登录态 */
    clearLoginSession() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_login_session', null);
      } catch(e) {console.error(e)}
    },

    /** 使用本地保存的账号密码刷新 cookie */
    async refreshCookieBySavedLogin() {
      if (this.loginRefreshLoading) return null;
      if (!this.bridgeModule || !this.bridgeModule.Fetch) return null;

      let session = null;
      if (this.Dbase) {
        try { session = this.Dbase.read('sys_login_session'); } catch (e) {console.error(e)}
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
          try { data = JSON.parse(res.text()); } catch(e2) {console.error(e2)}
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
          try { result = JSON.parse(res.text()); } catch(e2) {console.error(e2)}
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
        } catch(e) {console.error(e)}
        this.screenInfo = screenStr;
        this.screenRotation = rotationStr;

        try {
          let escapedPath = this.shellQuote(this.adbFilePath);
          let checkAdb = this.shell.exec('ls ' + escapedPath);
          let out = (typeof checkAdb === 'object' ? checkAdb.output : checkAdb) || "";
          this.adbState = out.indexOf('No such file') === -1 && out.trim() !== '';
        } catch(e) {
          this.adbState = false;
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
      if (i !== 8 && i !== 9) return;
      this.activeNav = i;
      if (i === 1) {
        var self = this;
        setTimeout(function() { self.refreshDeviceInfo(); }, 200);
      }
      if (i === 2) {
        this.$nextTick(() => this.scrollLogToBottom());
      } else if (i === 3) {
        if (this.updateStep === 'idle') {
          this.checkUpdate();
        }
        if (!this.remotePackages.length && !this.updateChecking) {
          this.refreshUpdateInfo();
        }
      } else if (i === 4) {
        this.loadDbList();
      }
      this.updateSystemPolling();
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
        this.adaptationConfigs.disableSystemWhitelist = !!this.adaptationConfigs.disableSystemWhitelist;
        this.adaptationConfigs.useDesktopImageBackground = !!this.adaptationConfigs.useDesktopImageBackground;
        this.adaptationConfigs.desktopBackgroundImagePath = String(this.adaptationConfigs.desktopBackgroundImagePath || '').replace(/^file:\/\//, '');
      } catch(e) {console.error(e)}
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
          try { falcon.off('tools_gallery', handler); } catch(err) {console.error(err)}

          var p = '';
          if (e && typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          p = String(p || '').replace(/^file:\/\//, '');
          if (!p) return;

          self.adaptationConfigs.desktopBackgroundImagePath = p;
          if (self.Dbase) {
            try { self.Dbase.write('sys_adaptation_configs', self.adaptationConfigs); } catch(writeErr) {console.error(writeErr)}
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
        try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {console.error(e)}
      }
      this.log(label + '已' + (this.adaptationConfigs[key] ? '开启' : '关闭'), '#34C759');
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
      } catch(e) {console.error(e)}
    },

    saveBtStartupQuality(level) {
      this.btStartupQuality = typeof level === 'number' && level >= 0 ? level : null;
      if (!this.Dbase) return;
      try {
        this.Dbase.write('sys_bt_quality_startup', this.btStartupQuality);
      } catch(e) {console.error(e)}
    },

    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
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
        } catch(e) {console.error(e)}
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
        this.log('Shell 不可用，无法执行该操作', '#FF3B30');
        return;
      }

      let nextState = !this.adaptationConfigs.disableSystemWhitelist;
      this.adaptationConfigs.disableSystemWhitelist = nextState;

      try {
        if (nextState) {
          this.log('正在应用 Hosts 覆盖规则...', '#007aff');

          this.shell.exec(
            `sh -c 'cp /etc/hosts /userdisk/myhosts; ` +
              `grep -q "api-overmind.youdao.com" /userdisk/myhosts || echo "127.0.0.1 api-overmind.youdao.com" >> /userdisk/myhosts; ` +
              `mount --bind /userdisk/myhosts /etc/hosts'`
          );

          this.rebuildSkipLoginSh();
          this.log('禁用系统软件白名单已开启', '#34C759');
        } else {
          this.log('正在恢复 Hosts...', '#007aff');
            try {
              this.shell.exec(`sh -c 'umount /etc/hosts || umount -l /etc/hosts'`);
            } catch(e) {console.error(e)}
            this.rebuildSkipLoginSh();
          this.log('禁用系统软件白名单已关闭', '#FF9500');
        }

        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {console.error(e)}
        }
      } catch (e) {
        this.adaptationConfigs.disableSystemWhitelist = !nextState;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(err) {console.error(err)}
        }
        this.log('执行失败: ' + (e && e.message ? e.message : e), '#FF3B30');
      }
    },

    toggleAdb() {
      if (!this.bridgeReady || !this.shell) return;
      let nextState = !this.adbState;
      this.adbState = nextState;

      try {
        if (nextState) {
          this.shell.exec('touch ' + this.shellQuote(this.adbFilePath));
          this.rebuildSkipLoginSh();
          this.log('ADB 跳过密码已开启', '#34C759');
        } else {
          this.shell.exec('rm -f ' + this.shellQuote(this.adbFilePath));
          this.rebuildSkipLoginSh();
          this.log('ADB 跳过密码已关闭', '#FF9500');
        }
      } catch (e) {
        this.adbState = !nextState;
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
          this.shell.execAsync(`miniapp_cli install ${this.shellQuote(this.downloadSavedPath)}`);
        } else {
          this.shell.exec(`miniapp_cli install ${this.shellQuote(this.downloadSavedPath)} > /dev/null 2>&1 &`);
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
              await this.shell.execAsync('rm -f ' + this.shellQuote(this.downloadSavedPath));
              await this.shell.execAsync(cmd);
              const check = await this.shell.execAsync('ls -l ' + this.shellQuote(this.downloadSavedPath));
            const out = (typeof check === 'object' ? check.output : check) || "";
            this.finishDownloadByCheck(out.indexOf(fileName) !== -1);
          } catch (e) {
            this.finishDownloadByCheck(false);
          }
        }, 0);
        return;
      }

      try { this.shell.exec('rm -f ' + this.shellQuote(this.downloadSavedPath)); } catch (e) {console.error(e)}
      try {
        const res = this.shell.exec('sh -c \'curl -k -L "' + this.escapeShellDoubleQuoted(downloadUrl) + '" -o "' + this.escapeShellDoubleQuoted(this.downloadSavedPath) + '" >/dev/null 2>&1 & echo $!\'');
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
          try { this.dlHandle.destroy(); } catch (e2) {console.error(e2)}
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
          var pid = String(this.dlShellPid || '').replace(/\D/g, '');
          if (!pid) { this.stopDlPoll(); return; }
          const check = this.shell.exec('sh -c "kill -0 ' + pid + ' 2>/dev/null && echo 1 || echo 0"');
          running = ((typeof check === 'object' ? check.output : check) || '').trim();
        } catch (e) {console.error(e)}
        if (running === '1') return;

        let out = '';
        try {
          const check = this.shell.exec('ls -l ' + this.shellQuote(this.downloadSavedPath));
          out = (typeof check === 'object' ? check.output : check) || "";
        } catch (e2) {console.error(e2)}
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
      this.log(`请求注入 SBC Quality=${level} ...`, '#007aff');
      this.shell.setBtQuality(level);
      setTimeout(() => {
        this.checkAll();
        if (this.btQuality === level) {
          this.saveBtStartupQuality(level);
          this.rebuildSkipLoginSh();
          this.log(`蓝牙已切换至 Quality=${level}`, '#34C759');
        } else {
          this.log('注入失败或服务未重启', '#FF3B30');
        }
        this.btBusy = false;
      }, 1200);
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

      const input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'search') {
        this.searchText = String(input || '').trim();
        this.log('搜索: ' + this.searchText, '#007aff');
        var raw = String(this.searchText || '').trim();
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
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {console.error(e)}
        }
        this.log('桌面歌词时差同步值已设置为 ' + this.formatSeconds(num), '#34C759');
      } else if (mode === 'desktopEntrySecret') {
        let secret = this.normalizeDesktopEntrySecret(input, '1999');
        this.adaptationConfigs.desktopEntrySecret = secret;
        if (this.Dbase) {
          try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {console.error(e)}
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
        try { ref.scrollToElement(el, { animated: true }); } catch (e) {console.error(e)}
      }
    },

    clearLogs() {
      this.logs = [];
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

    readSku() {
      if (!this.shell || !this.shell.exec) return '';
      try {
        var output = this.run('grep "^sku=" /userdata/cfg/sys_config.conf 2>/dev/null | cut -d= -f2 | tr -d "\\n"');
        return String(output || '').trim();
      } catch(e) { return ''; }
    },

    buildPackageDownloadUrl(pkg) {
      if (!pkg || !pkg.download_url) return '';
      var url = pkg.download_url;
      if (url.indexOf('://') >= 0) return url;
      var base = this.pstoreBaseUrl.replace(/\/+$/, '');
      return base + '/' + url.replace(/^\//, '');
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
      if (!raw || !Array.isArray(raw.packages)) return list;
      for (var i = 0; i < raw.packages.length; i++) {
        var item = raw.packages[i] || {};
        if (String(item.appid || '') !== this.appid) continue;
        list.push({
          id: item.id || '',
          name: item.app_name || 'LoliAPP',
          version: item.version || '0.0.0',
          size: parseInt(item.size || 0, 10) || 0,
          checksum: item.checksum || '',
          download_url: item.download_url || '',
          description: item.description || ''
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
      this.updateStatusText = '正在检查 PStore 更新...';
      this.updateStatusColor = '#0A84FF';
      this.updateTaskTitle = '正在检查更新';
      this.updateTaskDetail = '读取设备 SKU 并查询 PStore';
      this.updateProgress = 0;
      this.log('开始检查 PStore 更新', '#0A84FF');

      var sku = this.readSku();
      if (!sku) {
        this.updateChecking = false;
        this.updateStatusText = '读取设备 SKU 失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '检查失败';
        this.updateTaskDetail = '无法从 /userdata/cfg/sys_config.conf 获取 SKU';
        this.log('SKU 读取失败', '#FF3B30');
        return;
      }
      this.sku = sku;

      var base = this.pstoreBaseUrl.replace(/\/+$/, '');
      var listUrl = base + '/api/device/check-update?sku=' + encodeURIComponent(sku);
      var cmd = 'mkdir -p ' + this.shellQuote(this.updateWorkDir) +
        ' && rm -f ' + this.shellQuote(this.updateFeedFile) +
        ' ' + this.shellQuote(this.updateFeedStatusFile) +
        ' && (curl -L -k -s -f --connect-timeout 10 --max-time 20 ' +
        this.shellQuote(listUrl) +
        ' -o ' + this.shellQuote(this.updateFeedFile) +
        '; echo $? > ' + this.shellQuote(this.updateFeedStatusFile) +
        ') >/dev/null 2>&1 &';
      this.updateTaskDetail = 'PStore: SKU=' + sku;
      this.run('sh -c ' + this.shellQuote(cmd));
      this.scheduleUpdatePoll(this.pollUpdateFeed, 600);
    },

    pollUpdateFeed() {
      if (!this.updateChecking) return;
      var status = this.run('test -f ' + this.shellQuote(this.updateFeedStatusFile) + ' && cat ' + this.shellQuote(this.updateFeedStatusFile) + ' || echo ""').trim();
      if (!status) {
        this.scheduleUpdatePoll(this.pollUpdateFeed, 800);
        return;
      }
      this.updateChecking = false;
      if (status !== '0') {
        this.updateStatusText = 'PStore 查询失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '检查失败';
        this.updateTaskDetail = 'PStore API 请求失败，请稍后重试';
        this.log('PStore 更新查询失败，退出码=' + status, '#FF3B30');
        return;
      }
      var text = this.run('cat ' + this.shellQuote(this.updateFeedFile) + ' 2>/dev/null');
      try {
        var parsed = JSON.parse(String(text || '').trim() || '{}');
        var packages = this.parseRemotePackages(parsed);
        this.remotePackages = packages;
        this.latestPackage = packages.length ? packages[0] : null;
        if (!packages.length) {
          this.updateStatusText = 'PStore 无匹配的安装包';
          this.updateStatusColor = '#FFD93D';
          this.updateTaskTitle = '未发现安装包';
          this.updateTaskDetail = 'SKU=' + this.sku + ' 下无 appid=' + this.appid + ' 的包';
          this.log('PStore 无匹配包', '#FFD93D');
          return;
        }
        var rel = this.compareVersion(this.latestPackage.version, this.currentVersion);
        if (rel > 0) {
          this.updateStatusText = '发现新版本：v' + this.latestPackage.version;
          this.updateStatusColor = '#34C759';
        } else if (rel < 0) {
          this.updateStatusText = 'PStore 最新为 v' + this.latestPackage.version + '，当前版本更高';
          this.updateStatusColor = '#FFD93D';
        } else {
          this.updateStatusText = '当前已是最新版本';
          this.updateStatusColor = '#34C759';
        }
        this.updateTaskTitle = '版本列表已刷新';
        this.updateTaskDetail = '共发现 ' + packages.length + ' 个版本，最新为 v' + this.latestPackage.version;
        this.log('PStore 版本列表已刷新，最新 v' + this.latestPackage.version, '#34C759');
      } catch (e) {
        this.updateStatusText = 'PStore 返回解析失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '解析失败';
        this.updateTaskDetail = '返回内容不是预期的 JSON';
        this.log('PStore 响应解析失败: ' + (e.message || String(e)), '#FF3B30');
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
      var localPath = this.updateWorkDir + '/' + (pkg.id || 'package') + '.amr';
      this.showUpdateInstallModal = false;
      this.updateDownloading = true;
      this.updateInstalling = false;
      this.updateProgress = 0;
      this.updateLastPackagePath = localPath;
      this.updateTaskTitle = '正在下载 v' + pkg.version;
      this.updateTaskDetail = '下载完成后将校验 SHA256';
      this.updateStatusText = '正在下载安装包...';
      this.updateStatusColor = '#0A84FF';
      this.log('开始下载更新包: v' + pkg.version, '#0A84FF');
      var downloadUrl = this.buildPackageDownloadUrl(pkg);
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
      this.updateTaskDetail = '下载完成后校验 SHA256';
      this.run('sh -c ' + this.shellQuote(cmd));
      this.scheduleUpdatePoll(function() {
        this.pollDownloadProgress(pkg, localPath);
      }, 800);
    },

    pollDownloadProgress(pkg, localPath) {
      if (!this.updateDownloading) return;
      var status = this.run('test -f ' + this.shellQuote(this.updateDownloadStatusFile) + ' && cat ' + this.shellQuote(this.updateDownloadStatusFile) + ' || echo ""').trim();
      var partPath = localPath + '.part';
      var sizeText = this.run('test -f ' + this.shellQuote(partPath) + ' && stat -c %s ' + this.shellQuote(partPath) + ' || echo ""').trim();
      var downloaded = parseInt(sizeText || '0', 10);
      if (pkg && pkg.size > 0 && downloaded > 0) {
        this.updateProgress = Math.max(1, Math.min(99, Math.floor(downloaded * 100 / pkg.size)));
        this.updateTaskDetail = '已下载 ' + this.formatSize(downloaded) + ' / ' + this.formatSize(pkg.size);
      }
      if (!status) {
        this.scheduleUpdatePoll(function() {
          this.pollDownloadProgress(pkg, localPath);
        }, 1000);
        return;
      }
      if (status !== 'OK') {
        this.updateDownloading = false;
        this.updateProgress = 0;
        this.updateStatusText = '安装包下载失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '下载失败';
        this.updateTaskDetail = '下载 v' + pkg.version + ' 失败，状态=' + status;
        this.log('更新包下载失败: ' + status, '#FF3B30');
        return;
      }
      if (pkg.checksum) {
        this.updateProgress = 100;
        this.updateStatusText = '下载完成，正在校验 SHA256';
        this.updateStatusColor = '#0A84FF';
        this.updateTaskTitle = '校验中';
        this.updateTaskDetail = '比对 SHA256 校验和';
        this.log('下载完成，开始校验 SHA256', '#0A84FF');
        var verifyCmd = 'sha256sum ' + this.shellQuote(localPath) + ' 2>/dev/null | cut -d" " -f1 > ' + this.shellQuote(this.updateChecksumFile);
        this.run(verifyCmd);
        this.scheduleUpdatePoll(function() {
          this.pollChecksum(pkg, localPath);
        }, 500);
      } else {
        this.proceedInstall(pkg, localPath);
      }
    },

    pollChecksum(pkg, localPath) {
      var result = this.run('test -f ' + this.shellQuote(this.updateChecksumFile) + ' && cat ' + this.shellQuote(this.updateChecksumFile) + ' || echo ""').trim();
      if (!result) {
        this.scheduleUpdatePoll(function() {
          this.pollChecksum(pkg, localPath);
        }, 500);
        return;
      }
      if (result.toLowerCase() !== pkg.checksum.toLowerCase()) {
        this.updateDownloading = false;
        this.updateStatusText = 'SHA256 校验失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '校验失败';
        this.updateTaskDetail = '期望 ' + pkg.checksum + '，实际 ' + result;
        this.log('SHA256 校验失败: ' + result + ' != ' + pkg.checksum, '#FF3B30');
        this.run('rm -f ' + this.shellQuote(localPath));
        return;
      }
      this.log('SHA256 校验通过', '#34C759');
      this.proceedInstall(pkg, localPath);
    },

    proceedInstall(pkg, localPath) {
      this.updateDownloading = false;
      this.updateInstalling = true;
      this.updateProgress = 100;
      this.updateStatusText = '安装包校验通过，开始安装';
      this.updateStatusColor = '#0A84FF';
      this.updateTaskTitle = '正在安装 v' + pkg.version;
      this.updateTaskDetail = '执行 miniapp_cli install';
      this.log('安装包校验通过，开始安装: ' + localPath, '#34C759');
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
      var status = this.run('test -f ' + this.shellQuote(this.updateInstallStatusFile) + ' && cat ' + this.shellQuote(this.updateInstallStatusFile) + ' || echo ""').trim();
      if (!status) {
        var tail = this.run('test -f ' + this.shellQuote(this.updateInstallLogFile) + ' && tail -n 1 ' + this.shellQuote(this.updateInstallLogFile) + ' || echo ""').trim();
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
        this.showToast('安装完成，必要时请重新打开应用');
      } else {
        var logText = this.run('test -f ' + this.shellQuote(this.updateInstallLogFile) + ' && tail -n 5 ' + this.shellQuote(this.updateInstallLogFile) + ' || echo ""').trim();
        this.updateStatusText = '安装失败';
        this.updateStatusColor = '#FF3B30';
        this.updateTaskTitle = '安装失败';
        this.updateTaskDetail = logText ? logText.substring(0, 120) : ('miniapp_cli 退出码=' + status);
        this.log('软件更新安装失败，退出码=' + status, '#FF3B30');
      }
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
          try { $falcon.off('tools_keyboard', handler); } catch(ex) {console.error(ex)}
          var val = '';
          if (typeof e === 'string') {
            val = e;
          } else if (e && typeof e === 'object') {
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
            self.log('自定义路线未变更（输入为空或取消）', '#FFD93D');
          }
        };
        $falcon.on('tools_keyboard', handler);
      } catch(e) {console.error(e)}
    },

    resetApiBase() {
      this.apiBase = saveApiRoute(this.Dbase, ROUTE_HK);
      this.apiRouteKey = loadApiRoute(this.Dbase);
      this.log('已恢复默认路线：' + getApiRouteLabel(this.apiRouteKey), '#34C759');
    },

    refreshDeviceInfo() {
      var d = this.devInfo;
      var r = this.run.bind(this);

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

      try {
        if (typeof $falcon !== 'undefined' && $falcon.jsapi) {
          var self = this;
          $falcon.jsapi.system.getSystemInfo().then(function(info) {
            if (info) self.devInfo.sysInfoRaw = JSON.stringify(info).substring(0, 200);
          }).catch(function(e){console.error(e)});
          $falcon.jsapi.device.getBatteryInfo().then(function(b) {
            if (b) self.devInfo.battery = (b.level !== undefined ? b.level + '%' : '?') + (b.isCharging ? ' 充电中' : ' 放电中');
          }).catch(function(){ self.devInfo.battery = '不支持'; });
        }
      } catch(e) { d.sysInfoRaw = '不支持'; }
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
      } catch(e) {console.error(e)}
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

    copyLogToFavorite() {
      if (!this.bridgeReady || !this.shell) return;
      var src = this.logFilePath;
      var dst = '/userdisk/Favorite/loli_s6_dev.txt';
      var cmd = "mkdir -p /userdisk/Favorite && cp '" + src + "' '" + dst + "'";
      var out = this.run(cmd);
      var verify = this.run("ls -la '" + dst + "' 2>/dev/null");
      if (verify && verify.indexOf('No such file') === -1) {
        this.log('日志已复制到 ' + dst, '#34C759');
      } else {
        this.log('日志复制失败，请检查磁盘空间', '#FF3B30');
      }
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
.embedded-root {
  flex: 1;
  width: auto;
}
.embedded-main-panel {
  width: 100%;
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

.codec-title-row {
  flex-direction: row;
  align-items: center;
}
.codec-current-inline {
  color: #34C759;
  font-size: 10px;
  margin-left: 6px;
}

.app-disclaimer {
  width: 300px;
  color: #0A84FF;
  font-size: 12px;
  font-weight: bold;
  text-align: center;
  line-height: 17px;
  margin-top: 12px;
  margin-bottom: 12px;
}
.update-note {
  font-size: 11px;
  color: #8e8e93;
  margin-top: 8px;
  margin-bottom: 16px;
}

/* ===== 电源管理 ===== */
.power-page, .task-page { padding-bottom: 18px; }
.power-overview {
  min-height: 82px;
  flex-direction: row;
  align-items: center;
  padding: 12px 14px;
}
.power-level-block {
  width: 82px;
  height: 58px;
  justify-content: center;
  align-items: center;
}
.power-level { color: #ffffff; font-size: 25px; font-weight: bold; }
.power-caption { color: #8e8e93; font-size: 10px; margin-top: 3px; }
.power-overview-divider { width: 1px; height: 50px; background-color: #38383a; margin-left: 8px; margin-right: 14px; }
.power-overview-body { flex: 1; justify-content: center; }
.power-stat-row { flex-direction: row; align-items: center; min-height: 25px; }
.power-stat-row-last { margin-top: 4px; }
.power-stat-label { width: 42px; color: #8e8e93; font-size: 11px; }
.power-stat-value { flex: 1; color: #d1d1d6; font-size: 11px; text-align: right; lines: 1; text-overflow: ellipsis; }
.mode-segment {
  width: 100%;
  height: 50px;
  padding: 3px;
  flex-direction: row;
  background-color: #1c1c1e;
  border-radius: 10px;
}
.mode-option { flex: 1; height: 44px; align-items: center; justify-content: center; border-radius: 8px; }
.mode-option:active { opacity: 0.72; }
.mode-option-middle { margin-left: 3px; margin-right: 3px; }
.mode-option-text { font-size: 14px; font-weight: bold; }
.mode-detail { padding: 12px 14px; margin-top: 8px; background-color: #1c1c1e; border-radius: 10px; }
.mode-detail-head { flex-direction: row; align-items: center; min-height: 20px; }
.mode-detail-title { flex: 1; color: #ffffff; font-size: 14px; font-weight: bold; }
.mode-detail-busy { color: #0A84FF; font-size: 10px; }
.mode-detail-text { color: #a1a1a6; font-size: 11px; line-height: 16px; margin-top: 4px; }
.power-warning { padding: 10px 12px; margin-top: 8px; background-color: rgba(255, 149, 0, 0.14); border-radius: 8px; border-width: 1px; border-style: solid; border-color: rgba(255, 149, 0, 0.35); }
.power-warning-title { color: #FFB340; font-size: 12px; font-weight: bold; }
.power-warning-text { color: #d6a45b; font-size: 10px; line-height: 15px; margin-top: 3px; }
.system-command { min-height: 52px; }
.command-label { width: 58px; height: 36px; padding-top: 9px; border-radius: 8px; background-color: rgba(255, 149, 0, 0.16); color: #FFB340; font-size: 12px; font-weight: bold; text-align: center; }
.command-label-danger { background-color: rgba(255, 59, 48, 0.16); color: #FF6961; }

/* ===== 任务管理器 ===== */
.task-metrics { height: 72px; padding: 9px 4px; flex-direction: row; align-items: center; }
.task-metric { flex: 1; height: 54px; justify-content: center; align-items: center; }
.task-metric-value { color: #ffffff; font-size: 17px; font-weight: bold; }
.task-metric-label { color: #8e8e93; font-size: 9px; margin-top: 4px; }
.task-metric-divider { width: 1px; height: 36px; background-color: #38383a; }
.task-host-line { color: #77777c; font-size: 9px; margin-top: 6px; margin-left: 4px; margin-right: 4px; lines: 1; text-overflow: ellipsis; }
.task-toolbar { height: 56px; margin-top: 10px; flex-direction: row; align-items: center; }
.task-view-segment { width: 142px; height: 50px; padding: 3px; flex-direction: row; background-color: #1c1c1e; border-radius: 9px; }
.task-view-option { flex: 1; height: 44px; border-radius: 7px; justify-content: center; align-items: center; }
.task-view-option:active, .task-sort-option:active { opacity: 0.7; }
.task-view-text { font-size: 12px; font-weight: bold; }
.task-sort-segment { flex: 1; height: 50px; padding: 3px; margin-left: 8px; flex-direction: row; background-color: #1c1c1e; border-radius: 9px; }
.task-sort-option { flex: 1; height: 44px; border-radius: 7px; justify-content: center; align-items: center; }
.task-sort-text { font-size: 10px; font-weight: bold; }
.task-shared-label { flex: 1; color: #77777c; font-size: 10px; text-align: right; margin-left: 8px; }
.task-list { background-color: #1c1c1e; border-radius: 10px; overflow: hidden; }
.task-list-entry { width: 100%; }
.task-row { width: 100%; min-height: 76px; padding: 9px 10px 9px 12px; flex-direction: row; align-items: center; }
.task-row-main { flex: 1; min-width: 0px; justify-content: center; }
.task-name-line { flex-direction: row; align-items: center; height: 20px; }
.task-name { flex: 1; color: #ffffff; font-size: 13px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.task-state { color: #8e8e93; font-size: 9px; margin-left: 5px; }
.task-detail { color: #b0b0b5; font-size: 10px; margin-top: 3px; lines: 1; text-overflow: ellipsis; }
.task-detail-muted { color: #68686d; }
.task-action { width: 68px; height: 44px; margin-left: 8px; border-radius: 8px; justify-content: center; align-items: center; background-color: rgba(10, 132, 255, 0.17); border-width: 1px; border-style: solid; border-color: rgba(10, 132, 255, 0.34); }
.task-action:active { opacity: 0.62; }
.task-action-danger { background-color: rgba(255, 59, 48, 0.15); border-color: rgba(255, 59, 48, 0.34); }
.task-action-text { color: #409CFF; font-size: 11px; font-weight: bold; }
.task-action-text-danger { color: #FF6961; }
.task-protected { width: 68px; height: 44px; margin-left: 8px; justify-content: center; align-items: center; }
.task-protected-text { color: #66666b; font-size: 10px; }
.task-footnote { color: #66666b; font-size: 9px; margin-top: 7px; margin-left: 4px; lines: 1; text-overflow: ellipsis; }

/* ===== Falcon 宿主管理 ===== */
.process-manage-modal { width: 410px; padding: 14px 16px; border-radius: 12px; }
.process-manage-title { margin-bottom: 5px; }
.process-manage-meta { width: 100%; color: #8e8e93; font-size: 10px; text-align: center; margin-bottom: 10px; lines: 1; text-overflow: ellipsis; }
.process-priority-row { width: 100%; height: 48px; flex-direction: row; margin-bottom: 10px; }
.process-priority-choice { flex: 1; height: 48px; border-radius: 8px; justify-content: center; align-items: center; border-width: 1px; border-style: solid; }
.process-priority-choice:active { opacity: 0.62; }
.process-priority-high { margin-right: 5px; background-color: rgba(255, 149, 0, 0.16); border-color: rgba(255, 149, 0, 0.38); }
.process-priority-normal { margin-left: 3px; margin-right: 3px; background-color: rgba(10, 132, 255, 0.16); border-color: rgba(10, 132, 255, 0.38); }
.process-priority-low { margin-left: 5px; background-color: rgba(142, 142, 147, 0.16); border-color: rgba(142, 142, 147, 0.34); }
.process-priority-label { color: #ffffff; font-size: 12px; font-weight: bold; }
.process-priority-value { color: #a9a9ae; font-size: 9px; margin-top: 2px; }
.process-manage-actions { width: 100%; height: 44px; flex-direction: row; }
.process-manage-btn { flex: 1; height: 44px; border-radius: 8px; text-align: center; padding-top: 13px; font-size: 12px; font-weight: bold; }
.process-manage-btn:active { opacity: 0.62; }
.process-manage-cancel { color: #ffffff; background-color: #2c2c2e; margin-right: 5px; }
.process-manage-exit { color: #ffffff; background-color: #FF3B30; margin-left: 5px; }

/* ===== 系统状态与确认 ===== */
.system-state { min-height: 58px; padding: 11px 13px; margin-top: 8px; margin-bottom: 8px; justify-content: center; background-color: #1c1c1e; border-radius: 8px; }
.system-state:active { background-color: #2c2c2e; }
.system-state-error { background-color: rgba(255, 59, 48, 0.12); border-width: 1px; border-style: solid; border-color: rgba(255, 59, 48, 0.28); }
.system-state-warning { background-color: rgba(255, 149, 0, 0.12); border-width: 1px; border-style: solid; border-color: rgba(255, 149, 0, 0.28); }
.system-state-title { color: #d1d1d6; font-size: 12px; font-weight: bold; }
.system-state-detail { color: #8e8e93; font-size: 10px; margin-top: 4px; lines: 2; text-overflow: ellipsis; }
.system-state-title-error { color: #FF6961; }
.system-state-title-warning { color: #FFB340; }
.system-action-modal { width: 380px; padding: 16px 20px; border-radius: 12px; }
.system-action-btn { height: 44px; padding-top: 13px; padding-bottom: 0px; }
.system-popup-desc { margin-bottom: 10px; }
.popup-target { width: 100%; min-height: 34px; color: #d1d1d6; font-size: 11px; line-height: 16px; text-align: center; margin-bottom: 16px; lines: 2; text-overflow: ellipsis; }
</style>
