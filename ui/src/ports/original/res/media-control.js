// 音乐和听书共用桌面的原生 HTTP 播控服务，不用文件/数据库传递命令或快照。
export function createMediaControl(Fetch) {
  function request(payload) {
    if (!Fetch || typeof Fetch.fetch !== 'function') return Promise.reject(new Error('网络模块未就绪'));
    return Promise.resolve(Fetch.fetch('http://127.0.0.1:18090/mc', {
      method: 'POST', timeout: 5, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })).then(function (res) {
      var body = res && res.data && typeof res.data === 'object' ? res.data : null;
      if (!body) {
        var text = res && (typeof res.text === 'function' ? res.text() : res.text || res.body || res._body || res.data);
        body = JSON.parse(text || '{}');
      }
      if (!res || !res.ok || body.ok !== 1) throw new Error(body.error || '桌面播控暂不可用');
      return body.data || body;
    });
  }
  return { command: request, state: function () { return request({ action: 'state' }); } };
}
