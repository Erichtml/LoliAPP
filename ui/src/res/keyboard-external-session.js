// External keyboard request lifecycle. Transport and UI are injected; never log input.
const ACTIVE_MS = 300000;
const RETAIN_MS = 60000;
const MAX_RESULTS = 32;
const MAX_WAITERS = 8;
const MODES = ['text', 'chinese', 'english', 'number', 'password'];
const MODE_ALIASES = {cn:'chinese',en:'english',url:'english',email:'english',numeric:'number',tel:'number'};
export function validateKeyboardRequest(raw) {
  if (!raw || typeof raw.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw.id)) return {error:'invalid_request',status:400};
  const p = {id:raw.id,text:raw.text === undefined ? '' : raw.text,
    placeholder:raw.placeholder === undefined ? '' : raw.placeholder,
    inputMode:raw.inputMode === undefined ? 'text' : raw.inputMode,caller:raw.caller === undefined ? '' : raw.caller};
  if(typeof p.inputMode==='string') {const mode=p.inputMode.toLowerCase();p.inputMode=Object.prototype.hasOwnProperty.call(MODE_ALIASES,mode)?MODE_ALIASES[mode]:mode;}
  if (typeof p.text !== 'string' || typeof p.placeholder !== 'string' || MODES.indexOf(p.inputMode) < 0) return {error:'invalid_request',status:400};
  if(typeof p.caller!=='string' || p.caller.length>128 || (p.caller && !/^falcon:\/\/[0-9]{16}\/[A-Za-z0-9_/-]+$/.test(p.caller)))return {error:'invalid_request',status:400};
  if (p.text.length > 4096 || p.placeholder.length > 256) return {error:'input_too_large',status:413};
  return {params:p};
}
export function createKeyboardSessions({now = () => Date.now(), onOpen, onClose = () => {}}) {
  const results = new Map();
  let active = null, disposed = false;
  const noop = () => {};
  const send = (reply,status,payload) => { try {reply(status,payload);} catch (_) {} };
  const signature = p => JSON.stringify([p.text,p.placeholder,p.inputMode,p.caller]);
  function close(id,details) { try { onClose(id,details); } catch (_) {} }
  function end(status,payload) {
    const current = active; active = null;
    if (!current) return;
    close(current.params.id,{status,payload});
    for (const reply of current.waiters) send(reply,status,payload);
  }
  function expire() {
    const time = now();
    for (const [id,result] of results) if (time >= result.until) results.delete(id);
    if (active && time >= active.until) end(504,{error:'input_timeout'});
  }
  function request(raw,reply) {
    if (typeof reply !== 'function') throw new TypeError('reply callback required');
    expire();
    if (disposed) {send(reply,503,{error:'server_stopped'});return noop;}
    const validation = validateKeyboardRequest(raw);
    if (validation.error) {send(reply,validation.status,{error:validation.error});return noop;}
    const params = validation.params, key = signature(params), cached = results.get(params.id);
    if (cached) {
      if (cached.key !== key) send(reply,409,{error:'request_conflict'});
      else send(reply,200,{...cached.payload});
      return noop;
    }
    if (active) {
      if (active.params.id !== params.id) {send(reply,409,{error:'busy'});return noop;}
      if (active.key !== key) {send(reply,409,{error:'request_conflict'});return noop;}
      if (active.waiters.length >= MAX_WAITERS) {send(reply,503,{error:'too_many_pending'});return noop;}
    } else {
      active = {params,key,until:now()+ACTIVE_MS,waiters:[reply]};
      const opening = active;
      try {onOpen({...params});} catch (_) {if(active===opening)end(503,{error:'keyboard_unavailable'});return noop;}
      return () => {const at=opening.waiters.indexOf(reply);if(at>=0)opening.waiters.splice(at,1);};
    }
    const current = active;
    current.waiters.push(reply);
    return () => {const at=current.waiters.indexOf(reply);if(at>=0)current.waiters.splice(at,1);};
  }
  function complete(id,result) {
    expire();
    if (!active || active.params.id !== id || disposed || !result || typeof result.value !== 'string' || result.value.length > 4096) return false;
    const payload = {value:result.cancelled === true ? '' : result.value,cancelled:result.cancelled === true,ts:now()};
    const current = active;
    results.set(id,{key:current.key,payload,until:now()+RETAIN_MS});
    while(results.size > MAX_RESULTS) results.delete(results.keys().next().value);
    end(200,payload);
    return true;
  }
  function dispose() {disposed=true;results.clear();end(503,{error:'server_stopped'});}
  function result(id) {expire();const cached=results.get(id);return cached ? {...cached.payload} : null;}
  return {request,complete,expire,dispose,result};
}
