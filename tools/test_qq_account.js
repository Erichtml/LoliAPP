const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const source = fs.readFileSync(path.join(__dirname, '../ui/src/res/qq-account.js'), 'utf8');
  const account = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
  const values = {};
  const dbase = {
    read(key) { return values[key]; },
    write(key, value) { values[key] = value; }
  };

  assert.equal(account.accountQrImage('data:image/png;base64,abc'), 'data:image/png;base64,abc');
  assert.equal(account.accountQrImage('https://example.com/qr.png?token=1'), 'https://example.com/qr.png?token=1');
  assert.equal(account.accountQrImage('https://example.com/qr.webp#image'), 'https://example.com/qr.webp#image');
  assert.equal(account.accountQrImage('https://example.com/login?token=1'), '');
  assert.equal(account.isAccountSessionExpired({ expiresAt: 100 }, 100), true);
  assert.equal(account.isAccountSessionExpired({ expiresAt: 101 }, 100), false);
  assert.match(account.buildAccountWsUrl('https://example.com', 'instance-1', 'secret'), /[?&]sync=1(?:&|$)/);

  values[account.QQ_ACCOUNT_DEVICE_TOKEN_KEY] = 'stale-device-token';
  const result = account.saveAccountLogin(dbase, {
    device: { id: 'device-1' }, account: { id: 'account-1', qqUin: '123456' },
    sessionToken: 'fresh-session-token', sessionExpiresAt: Date.now() + 60000
  }, { serial: 'serial-1', connectionId: 'x'.repeat(43) }, account.QQ_ACCOUNT_BASE_URL);
  assert.equal(result.session.expiresAt > Date.now(), true);
  assert.equal(account.accountCredential(dbase), 'fresh-session-token');
  assert.equal(values[account.QQ_ACCOUNT_DEVICE_TOKEN_KEY], null);
  values[account.QQ_CONNECTION_KEY] = { wsUrl: 'ws://old.example', selfId: '999999', selfNick: 'old', source: 'custom' };
  const newConnection = account.saveAccountConnection(dbase, 'https://example.com', 'instance-1', 'fresh-session-token');
  assert.equal(newConnection.selfId, '123456');
  assert.equal(newConnection.selfNick, '');
  assert.equal(values[account.QQ_CUSTOM_CONNECTION_KEY].selfId, '999999');
  values[account.QQ_ACCOUNT_SESSION_KEY].expiresAt = Date.now() - 1;
  assert.equal(account.accountCredential(dbase), '');

  values[account.QQ_CONNECTION_KEY] = { wsUrl: 'wss://example.com/i/1/ws', source: 'account' };
  values[account.QQ_CUSTOM_CONNECTION_KEY] = { wsUrl: 'wss://custom.example/ws', source: 'custom' };
  account.clearAccountSession(dbase);
  assert.equal(values[account.QQ_CONNECTION_KEY].wsUrl, 'wss://custom.example/ws');
  values[account.QQ_CONNECTION_KEY] = { wsUrl: 'wss://example.com/i/1/ws', source: 'account' };
  values[account.QQ_CUSTOM_CONNECTION_KEY] = null;
  account.clearAccountSession(dbase);
  assert.equal(values[account.QQ_CONNECTION_KEY].wsUrl, '');
  console.log('QQ account checks passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
