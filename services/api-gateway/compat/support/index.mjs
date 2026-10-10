// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StateStore } from '../state-store.mjs';
import { AuthService } from '../auth-service.mjs';
import { DonationPaymentService } from './payment.mjs';
import { SupportService } from './service.mjs';
import { createSupportHttpServer } from './http.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
function httpsOrigin(value, label) {
  if (!value) return '';
  let parsed; try { parsed = new URL(value); } catch { throw new Error(label + ' 必须为 HTTPS 地址'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') throw new Error(label + ' 必须为不含路径和凭据的 HTTPS 地址');
  return parsed.origin;
}
export function supportConfig(env = process.env) {
  const username = String(env.CALCULATOR_SUPPORT_ADMIN_USER || '');
  const password = String(env.CALCULATOR_SUPPORT_ADMIN_PASSWORD || '');
  const secret = String(env.CALCULATOR_SUPPORT_SESSION_SECRET || '');
  if (!username || password.length < 12) throw new Error('请配置独立管理员账号和至少 12 位密码');
  if (secret.length < 32) throw new Error('管理员会话密钥至少 32 位');
  const publicOrigin = httpsOrigin(env.CALCULATOR_SUPPORT_PUBLIC_ORIGIN, '反馈公网域名');
  const adminOrigins = String(env.CALCULATOR_SUPPORT_ADMIN_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean).map(value => httpsOrigin(value, '反馈管理别名'));
  if (adminOrigins.some(value => !publicOrigin || new URL(value).hostname !== new URL(publicOrigin).hostname)) throw new Error('反馈管理别名必须与公网域名相同');
  const apiUrl = httpsOrigin(env.BIXIA_PAYMENT_API_URL, '支付网关');
  const dataDir = path.resolve(env.CALCULATOR_SUPPORT_DATA_DIR || path.join(root, 'data', 'calculator-support'));
  const qqData = path.resolve(root, 'data');
  if (dataDir === qqData || fs.existsSync(path.join(dataDir, 'state.json'))) throw new Error('必须选择独立捐赠数据目录，不能复用 QQ 状态目录');
  const feeRate = Number(env.BIXIA_PAYMENT_FEE_RATE || 0);
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate > 0.2) throw new Error('支付费率无效');
  const payment = { apiUrl, pid: env.BIXIA_PAYMENT_PID || '', merchantPrivateKey: env.BIXIA_PAYMENT_PRIVATE_KEY || '', merchantPrivateKeyFile: env.BIXIA_PAYMENT_PRIVATE_KEY_FILE || '', platformPublicKey: env.BIXIA_PAYMENT_PLATFORM_PUBLIC_KEY || '', feeRate, notifyUrl: publicOrigin ? publicOrigin + '/api/support/payment/notify' : '', returnUrl: publicOrigin ? publicOrigin + '/return' : '' };
  if (apiUrl && (!publicOrigin || !payment.pid || !payment.platformPublicKey || !(payment.merchantPrivateKey || payment.merchantPrivateKeyFile))) throw new Error('支付配置不完整：需要公网 HTTPS 域名、商户 ID、私钥和平台公钥');
  const port = Number(env.CALCULATOR_SUPPORT_PORT || 10003);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('反馈服务端口无效');
  return { username, password, secret, publicOrigin, adminOrigins, dataDir, payment, host: '127.0.0.1', port, trustProxy: env.CALCULATOR_SUPPORT_TRUST_PROXY === 'true' };
}
export function startSupportServer(env = process.env) {
  const config = supportConfig(env);
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const store = new StateStore(path.join(config.dataDir, 'support-state.json'), undefined, { persistDelayMs: 0 });
  const payment = new DonationPaymentService({ store, ...config.payment, fetchImpl: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(20000) }) });
  const service = new SupportService({ store, payment, attachmentDir: path.join(config.dataDir, 'attachments') });
  const auth = new AuthService({ store, username: config.username, password: config.password, secret: config.secret });
  const server = createSupportHttpServer({ service, auth, publicOrigin: config.publicOrigin, adminOrigins: config.adminOrigins, secureCookies: Boolean(config.publicOrigin), trustProxy: config.trustProxy });
  const timer = setInterval(() => payment.reconcilePendingOrders().catch(() => { console.error('捐赠查单失败；未变更反馈权限，请检查支付网关可用性'); }), 30000);
  timer.unref();
  server.on('close', () => { clearInterval(timer); store.persist(); });
  server.listen(config.port, config.host, () => console.log(`calculator-support listening on ${config.host}:${config.port}; payment=${Boolean(config.payment.apiUrl) ? 'configured' : 'disabled'}`));
  return { server, store, service };
}
// Resolve the release symlink used by systemd before comparing the entry point.
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const runtime = startSupportServer();
  const stop = () => { runtime.server.close(); runtime.server.closeIdleConnections(); runtime.store.persist(); };
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
}
