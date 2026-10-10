import { nowVersion } from './version.js';
export const CALCULATOR_UPDATE_POLICY_URL = 'https://qq.tesbin.top:10002/api/v1/calculator/update-policy';
export function automaticUpdatesEnabled(store) {
  try { return !store || store.read('auto_update_enabled') !== false; } catch (e) { return true; }
}
export async function queryCalculatorUpdatePolicy(Fetch) {
  const response = await Fetch.fetch(CALCULATOR_UPDATE_POLICY_URL + '?current_version=' + encodeURIComponent(nowVersion), { method: 'GET', timeout: 5000 });
  if (!response || !response.ok) throw new Error('更新策略查询失败');
  let body = response.body || response.data;
  if (!body && typeof response.text === 'function') body = await response.text();
  const policy = typeof body === 'string' ? JSON.parse(body) : body;
  if (!policy || policy.ok !== true || policy.appid !== '8001687764241342' || typeof policy.force !== 'boolean') throw new Error('更新策略无效');
  if (policy.force && !/^\d+(?:\.\d+){1,4}$/.test(policy.version)) throw new Error('更新版本无效');
  return policy;
}
