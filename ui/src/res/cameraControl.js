// 词典笔摄像头控制工具（与 PenCourse 架构完全一致）
// 支持 Eric.Camera 原生极速管线与 bridge.Shell 兜底流水线

let _ericModule = null;
let _ericPromise = null;
let _customBridge = null;

export function setCameraBridge(b) {
  _customBridge = b;
}

async function loadEric() {
  if (_ericModule) return _ericModule;
  if (_ericPromise) return _ericPromise;
  _ericPromise = (async () => {
    try {
      const mod = await import('./ericNative.js');
      _ericModule = (mod && mod.default) || null;
    } catch (_) {
      _ericModule = null;
    }
    return _ericModule;
  })();
  return _ericPromise;
}

function getBridgeShell() {
  if (_customBridge) {
    return _customBridge.Shell || (_customBridge.default && _customBridge.default.Shell) || _customBridge.shell || _customBridge;
  }
  try {
    let M = null;
    try { M = require('bridge'); } catch (_) {}
    if (!M && typeof bridge !== 'undefined') M = bridge;
    if (M) return M.Shell || (M.default && M.default.Shell) || M.shell || M;
  } catch (_) {}
  return null;
}

async function resolveApis() {
  const eric = await loadEric();
  const Camera = eric && (eric.Camera || eric.camera);
  const Shell = getBridgeShell() || (eric && (eric.Shell || eric.shell));
  return { eric, Camera, Shell };
}

let _lastValidOrientation = 'reverse';

/**
 * 读取 Type-C 端口朝向 (normal: 正插自拍无需翻转; reverse: 反插扫描需翻转)
 */
export async function getUsbCameraOrientation() {
  const { eric, Shell } = await resolveApis();
  const FS = eric && (eric.FS || eric.fs);
  if (FS && typeof FS.readFile === 'function') {
    try {
      const c = await FS.readFile('/sys/class/typec/port0/orientation');
      if (typeof c === 'string') {
        const trim = c.trim().toLowerCase();
        if (trim.includes('reverse')) { _lastValidOrientation = 'reverse'; return 'reverse'; }
        if (trim.includes('normal')) { _lastValidOrientation = 'normal'; return 'normal'; }
      }
    } catch (_) {}
  }
  if (Shell && typeof Shell.exec === 'function') {
    try {
      const res = await Shell.exec('cat /sys/class/typec/port0/orientation 2>/dev/null');
      const out = String(res && (res.stdout || res.output || res) || '').trim().toLowerCase();
      if (out.includes('reverse')) { _lastValidOrientation = 'reverse'; return 'reverse'; }
      if (out.includes('normal')) { _lastValidOrientation = 'normal'; return 'normal'; }
    } catch (_) {}
  }
  return _lastValidOrientation;
}

/**
 * 实时列出系统可用摄像头
 */
export async function getCameraDeviceList() {
  const { Camera, Shell } = await resolveApis();
  const orientation = await getUsbCameraOrientation();
  const isSelfie = (orientation === 'normal');

  if (Camera && typeof Camera.listDevices === 'function') {
    try {
      const list = await Camera.listDevices();
      if (Array.isArray(list) && list.length > 0) {
        return list.map(item => {
          if (item.isUsb || item.type === 'usb' || item.type === 'selfie') {
            return {
              ...item,
              type: isSelfie ? 'selfie' : 'usb',
              name: isSelfie ? 'USB 相机 (自拍)' : 'USB 相机 (扫描)',
              rotate: isSelfie ? 180 : 0,
              isSelfie
            };
          }
          return item;
        });
      }
    } catch (_) {}
  }

  // Shell 扫描兜底
  const list = [];
  if (Shell && typeof Shell.exec === 'function') {
    try {
      const checkMacro = await Shell.exec('test -e /dev/video11 && echo yes || echo no');
      const outMacro = String(checkMacro && (checkMacro.stdout || checkMacro.output || checkMacro) || '').trim();
      if (outMacro === 'yes') {
        list.push({
          id: '/dev/video11',
          name: '微距相机',
          type: 'macro',
          isUsb: false,
          isMacro: true,
          rotate: -90
        });
      }

      const usbScan = await Shell.exec('ls /sys/class/video4linux/ | grep -v -E "^video([0-9]|1[0-7])$" | grep "^video" | head -n 1');
      const usbNode = String(usbScan && (usbScan.stdout || usbScan.output || usbScan) || '').trim();
      if (usbNode && usbNode.startsWith('video')) {
        list.push({
          id: `/dev/${usbNode}`,
          name: isSelfie ? 'USB 相机 (自拍)' : 'USB 相机 (扫描)',
          type: isSelfie ? 'selfie' : 'usb',
          isUsb: true,
          isMacro: false,
          rotate: isSelfie ? 180 : 0,
          isSelfie
        });
      }
    } catch (_) {}
  }

  if (list.length === 0) {
    list.push({
      id: '/dev/video11',
      name: '微距相机',
      type: 'macro',
      isUsb: false,
      isMacro: true,
      rotate: -90
    });
  }
  return list;
}

/**
 * 启动摄像头后台流 (输出至 /tmp/cam_feed.jpg)
 */
export async function startCameraStream(options = {}) {
  const { Camera, Shell } = await resolveApis();
  const opts = {
    device: options.device || '/dev/video11',
    led: !!options.led,
    isMacro: options.isMacro !== false && (options.type === 'macro' || String(options.device || '').includes('video11')),
    type: options.type || (options.isMacro ? 'macro' : 'usb')
  };

  if (Camera && typeof Camera.start === 'function') {
    try {
      const ok = await Camera.start(opts);
      if (ok) return true;
    } catch (_) {}
  }

  // Shell 兜底启动
  if (Shell && typeof Shell.exec === 'function') {
    try {
      const cleanCmd = 'killall -9 gst-launch-1.0 evtest 2>/dev/null; sed -i "/runCapFrame/d" /tmp/guard_list 2>/dev/null; killall -9 runCapFrame CaptureFrame 2>/dev/null; rm -f /tmp/cam_feed.jpg 2>/dev/null';
      await Shell.exec(cleanCmd);

      const ledCmd = opts.isMacro && opts.led ? '/usr/bin/len_onoff.sh on 2>/dev/null' : '/usr/bin/len_onoff.sh off 2>/dev/null';
      await Shell.exec(ledCmd);

      let gstCmd = '';
      if (opts.isMacro) {
        gstCmd = `v4l2-ctl -d ${opts.device} --set-ctrl 'exposure=74,analogue_gain=45' 2>/dev/null; gst-launch-1.0 -q v4l2src device=${opts.device} ! video/x-raw,format=NV12,width=640,height=480 ! jpegenc quality=75 ! multifilesink location=/tmp/cam_feed.jpg </dev/null >/dev/null 2>&1 &`;
      } else {
        gstCmd = `( gst-launch-1.0 -q v4l2src device=${opts.device} ! image/jpeg,width=1280,height=720 ! multifilesink location=/tmp/cam_feed.jpg || gst-launch-1.0 -q v4l2src device=${opts.device} ! video/x-raw,width=640,height=480 ! videoconvert ! jpegenc quality=75 ! multifilesink location=/tmp/cam_feed.jpg ) </dev/null >/dev/null 2>&1 &`;
      }
      await Shell.exec(gstCmd);
      return true;
    } catch (_) {}
  }
  return false;
}

/**
 * 切换补光灯开关
 */
export async function setCameraLed(isOn) {
  const { Camera, Shell } = await resolveApis();
  if (Camera && typeof Camera.setLed === 'function') {
    try {
      await Camera.setLed(!!isOn);
    } catch (_) {}
  }
  if (Shell && typeof Shell.exec === 'function') {
    try {
      await Shell.exec(isOn ? '/usr/bin/len_onoff.sh on 2>/dev/null' : '/usr/bin/len_onoff.sh off 2>/dev/null');
    } catch (_) {}
  }
}

/**
 * 高速拉取最新一帧画面 Base64
 */
export async function fetchLatestFrame() {
  const { Camera, Shell } = await resolveApis();
  if (Camera && typeof Camera.getFrame === 'function') {
    try {
      const res = await Camera.getFrame();
      if (res && typeof res === 'object' && res.uri && res.uri.length > 50) {
        return res;
      } else if (typeof res === 'string' && res.length > 50) {
        return { uri: res, width: 0, height: 0 };
      }
    } catch (_) {}
  }

  // Shell 读取 Base64 兜底
  if (Shell && typeof Shell.readFileChunkBase64Async === 'function') {
    try {
      const b64 = await Shell.readFileChunkBase64Async('/tmp/cam_feed.jpg', 0, 1048576);
      let rawStr = '';
      if (typeof b64 === 'string') rawStr = b64;
      else if (b64 && typeof b64.data === 'string') rawStr = b64.data;
      else if (b64 && typeof b64.content === 'string') rawStr = b64.content;

      if (rawStr && rawStr.length > 50) {
        const uri = rawStr.startsWith('data:') ? rawStr : ('data:image/jpeg;base64,' + rawStr);
        return { uri, width: 640, height: 480 };
      }
    } catch (_) {}
  }
  return null;
}

/**
 * 拍摄照片并保存至 /userdisk/Pictures/
 */
export async function capturePhoto(customPath, flipMode = 'none') {
  const { Camera, Shell } = await resolveApis();
  if (Camera && typeof Camera.takePicture === 'function') {
    try {
      const res = await Camera.takePicture(customPath || '', flipMode);
      if (res && res.success) return res;
    } catch (_) {}
  }

  // Shell 兜底拍照保存
  if (Shell && typeof Shell.exec === 'function') {
    try {
      await Shell.exec('mkdir -p /userdisk/Pictures');
      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const timeStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const filename = `IMG_${timeStr}_${now.getMilliseconds()}.jpg`;
      const outPath = customPath || `/userdisk/Pictures/${filename}`;

      // 若有实时帧直接复制并旋转，若无则抓取单帧
      if (flipMode === 'scan' || flipMode === 'vflip') {
        await Shell.exec(`ffmpeg -y -i /tmp/cam_feed.jpg -vf "vflip" -q:v 2 "${outPath}" 2>/dev/null || cp -f /tmp/cam_feed.jpg "${outPath}"`);
      } else if (flipMode === 'selfie' || flipMode === '180') {
        await Shell.exec(`ffmpeg -y -i /tmp/cam_feed.jpg -vf "hflip,vflip" -q:v 2 "${outPath}" 2>/dev/null || cp -f /tmp/cam_feed.jpg "${outPath}"`);
      } else if (flipMode === 'macro' || flipMode === 'transpose') {
        await Shell.exec(`ffmpeg -y -i /tmp/cam_feed.jpg -vf "transpose=2" -q:v 2 "${outPath}" 2>/dev/null || cp -f /tmp/cam_feed.jpg "${outPath}"`);
      } else {
        await Shell.exec(`cp -f /tmp/cam_feed.jpg "${outPath}"`);
      }
      return { success: true, path: outPath, filename, width: 640, height: 480 };
    } catch (e) {
      return { success: false, path: '', filename: '', width: 0, height: 0 };
    }
  }
  return { success: false, path: '', filename: '', width: 0, height: 0 };
}

/**
 * 彻底关闭摄像头后台流与释放硬件句柄
 */
export async function stopCameraStream() {
  const { Camera, Shell } = await resolveApis();
  if (Camera && typeof Camera.stop === 'function') {
    try {
      await Camera.stop();
    } catch (_) {}
  }
  if (Shell && typeof Shell.exec === 'function') {
    try {
      await Shell.exec(
        'killall -9 gst-launch-1.0 evtest 2>/dev/null; ' +
        '/usr/bin/len_onoff.sh off 2>/dev/null; ' +
        'grep -q "/usr/bin/runCapFrame" /tmp/guard_list 2>/dev/null || echo "/usr/bin/runCapFrame" >> /tmp/guard_list; ' +
        'rm -f /tmp/cam_feed.jpg 2>/dev/null'
      );
    } catch (_) {}
  }
  return true;
}

/**
 * 实时检测系统是否处于休眠/熄屏状态 (支持手动熄屏与自动超时休眠)
 * @returns {Promise<boolean>} true: 正在休眠/熄屏; false: 正常亮屏
 */
export async function checkScreenSleeping() {
  const { eric, Shell } = await resolveApis();
  const FS = eric && (eric.FS || eric.fs);
  let fsChecked = false;
  if (FS && typeof FS.readFile === 'function') {
    try {
      const bl = await FS.readFile('/sys/class/backlight/backlight/bl_power');
      if (typeof bl === 'string') {
        fsChecked = true;
        if (bl.trim() !== '0') return true;
      }
    } catch (_) {}
    try {
      const st = await FS.readFile('/tmp/screen_status');
      if (typeof st === 'string') {
        fsChecked = true;
        if (st.trim().length > 0) return true;
      }
    } catch (_) {}
    try {
      const ss = await FS.readFile('/tmp/.screen_state');
      if (typeof ss === 'string') {
        fsChecked = true;
        if (ss.includes('screen_on=0')) return true;
      }
    } catch (_) {}
  }
  if (fsChecked) {
    return false;
  }
  if (Shell && typeof Shell.exec === 'function') {
    try {
      const res = await Shell.exec(
        '[ -f /tmp/screen_status ] || grep -q "screen_on=0" /tmp/.screen_state 2>/dev/null || [ "$(cat /sys/class/backlight/backlight/bl_power 2>/dev/null)" != "0" ] && echo sleep || echo wake'
      );
      const out = String(res && (res.stdout || res.output || res) || '').trim();
      return out.includes('sleep');
    } catch (_) {}
  }
  return false;
}
