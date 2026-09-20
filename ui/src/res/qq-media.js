// 图片容错：QQ 的图片 URL 带时效（rkey/key），过期后会「概率性」加载不出来。
// 这里放纯逻辑：重试次数/退避、缓存穿透用的 token、失败占位文案。
// 页面只负责把状态画出来，判断都在这里，便于设备外自动化验证。

export const IMAGE_MAX_RETRIES = 2;

// 每个 part 的稳定键：消息 ID + 部件下标（同一条消息里可能有多张图）。
export function imageStateKey(messageId, partIndex) {
  return String(messageId || '') + '#' + String(partIndex);
}

// 指数退避，最长 4 秒；attempt 从 0 开始。
export function imageRetryDelay(attempt) {
  const step = Math.max(0, Math.floor(Number(attempt) || 0));
  return Math.min(4000, 600 * Math.pow(2, step));
}

export function shouldRetryImage(attempt) {
  return (Number(attempt) || 0) < IMAGE_MAX_RETRIES;
}

// 重试时给 URL 加一个变化量，绕过宿主对失败 URL 的缓存；原 URL 不动。
export function withRetryToken(url, attempt) {
  const text = String(url || '');
  const step = Number(attempt) || 0;
  if (!text || step <= 0) return text;
  const token = 'bixia_r' + step;
  return text.indexOf('#') >= 0 ? `${text}${token}` : `${text}#${token}`;
}

// QQ 图床/带时效参数的 URL：加载失败时值得重试（URL 过期要靠 get_msg/get_file 重新取）。
export function isLikelyExpiredImageUrl(url) {
  const text = String(url || '');
  if (!text) return false;
  if (/[?&#](rkey|key|is_origin|term)=\d+/i.test(text)) return true;
  return /(multimedia\.nt\.qq\.com|gchat\.qpic\.cn|qpic\.cn|qlogo\.cn|\.qq\.com\/)/i.test(text);
}

export function imagePlaceholderText(failed) {
  return failed ? '图片加载失败，点击重试' : '图片加载中…';
}

// 2026-09-20 真机修复：这台设备上宿主 <image> 直接加载 QQ 的 rkey 直链画不出来
// （同一条 URL 用 curl 能下到 200 + 合法 JPEG，但 <image> 既不触发 load 也不触发 error，
// 只留一个灰底）。所以改成先用宿主下载 API 落盘，再以 file:// 渲染本地文件。
export const MEDIA_CACHE_DIR = '/userdisk/loli/qqbot-media';

// 缓存文件名：消息键只保留可辨认字符，后缀按来源 URL 推断（只允许常见图片扩展名）。
export function mediaCacheFileName(stateKey, src, fallbackExt) {
  const base = String(stateKey || 'media').replace(/[^A-Za-z0-9]/g, '_');
  const text = String(src || '').split(/[?#]/)[0];
  const match = /\.([A-Za-z0-9]{2,5})$/.exec(text);
  let ext = match ? `.${match[1].toLowerCase()}` : String(fallbackExt || '.jpg');
  if (!/^\.(jpg|jpeg|png|gif|webp|bmp|mp4|amr|silk|wav|mp3)$/.test(ext)) ext = String(fallbackExt || '.jpg');
  return `m_${base}${ext}`;
}

// 视频消息里可能带首帧缩略图的字段（按优先级）。QQ 各版本字段名不统一，
// 列表集中在这里，解析处只按这个顺序取值。
export const VIDEO_THUMBNAIL_KEYS = Object.freeze(['thumbnail', 'thumb', 'thumbnailUrl', 'thumbUrl', 'cover', 'coverUrl', 'pic']);

// 预览角标：「视频」或「视频 00:12」。
export function videoDurationLabel(durationMs) {
  const ms = Number(durationMs) || 0;
  if (!(ms > 0)) return '视频';
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (value) => (value < 10 ? '0' : '') + value;
  return '视频 ' + pad(Math.floor(total / 60)) + ':' + pad(total % 60);
}

// 视频首帧：QQ 自己会存一张 PNG，
//   .../nt_data/Video/<YYYY-MM>/Ori/<md5>.mp4
//   .../nt_data/Video/<YYYY-MM>/Thumb/<md5>_0.png
// 已用生产数据核对：某条视频段 url 以 20753d7e6f1e385a6fea59a4dc3fcff5.mp4 结尾，
// 同月 Thumb 下正好有 20753d7e6f1e385a6fea59a4dc3fcff5_0.png。
// 拿到这条路径就能直接取封面，不必下载整个视频，也不用在设备上跑 ffmpeg。
export function videoThumbPathFromOrigin(containerPath) {
  const text = String(containerPath || '');
  const match = /^(.*\/nt_data\/Video\/[^/]+)\/Ori\/([^/]+?)(?:\.[A-Za-z0-9]+)?$/.exec(text);
  if (!match) return '';
  return `${match[1]}/Thumb/${match[2]}_0.png`;
}
