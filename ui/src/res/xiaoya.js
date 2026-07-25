import {
  XIAOYA_PERSONA_VERSION,
  XIAOYA_SYSTEM_PROMPT,
  getXiaoyaSystemPrompt,
  buildXiaoyaPersonaMessages,
  containsXiaoyaImageContent
} from './xiaoya-persona.js';

export {
  XIAOYA_PERSONA_VERSION,
  XIAOYA_SYSTEM_PROMPT,
  getXiaoyaSystemPrompt,
  buildXiaoyaPersonaMessages,
  containsXiaoyaImageContent
};

export const XIAOYA_MANAGED_BASE_URL = 'https://43.162.107.52:8443/v1';
export const XIAOYA_DEFAULT_MODEL = 'gpt-5.4';
export const XIAOYA_CHANNEL_ID = 'xiaoya';
export const XIAOYA_MODE_MANAGED = 'managed';
export const XIAOYA_MODE_CUSTOM = 'custom';
export const XIAOYA_DEVICE_SESSION_STORAGE_KEY = 'xiaoya_device_session';
export const XIAOYA_MAX_REQUEST_CHARS = 524288;

var cachedVoiceBridgeAvailable = null;

function safeString(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : String(value);
}

function normalizeMode(value) {
  return value === XIAOYA_MODE_CUSTOM ? XIAOYA_MODE_CUSTOM : XIAOYA_MODE_MANAGED;
}

function validateBearerValue(value, label) {
  var token = safeString(value).trim();
  if (!token) throw new Error(label + ' is required');
  if (/\r|\n/.test(token)) throw new Error(label + ' is invalid');
  return token;
}

export function normalizeXiaoyaBaseUrl(value) {
  var url = safeString(value).trim().replace(/\/+$/, '');
  if (!url) throw new Error('Xiaoya API Base is required');
  if (!/^https:\/\//i.test(url)) throw new Error('Xiaoya API Base must use HTTPS');
  if (/\s/.test(url) || /[?#]/.test(url)) throw new Error('Xiaoya API Base is invalid');
  if (/\/chat\/completions$/i.test(url)) url = url.replace(/\/chat\/completions$/i, '');
  return url;
}

function joinUrl(baseUrl, path) {
  return baseUrl.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
}

export function validateXiaoyaCustomConfig(config) {
  config = config || {};
  return {
    mode: XIAOYA_MODE_CUSTOM,
    baseUrl: normalizeXiaoyaBaseUrl(config.baseUrl),
    apiKey: validateBearerValue(config.apiKey, 'Xiaoya API key'),
    model: safeString(config.model).trim() || XIAOYA_DEFAULT_MODEL
  };
}

export function maskXiaoyaApiKey(apiKey) {
  var value = safeString(apiKey);
  if (!value) return '';
  if (value.length <= 8) return '********';
  return value.slice(0, 3) + '****' + value.slice(-4);
}

export function detectXiaoyaVoiceBridgeAvailable(bridgeModule) {
  if (cachedVoiceBridgeAvailable !== null) return Promise.resolve(cachedVoiceBridgeAvailable);
  var root = bridgeModule && bridgeModule.default ? bridgeModule.default : bridgeModule;
  cachedVoiceBridgeAvailable = !!(root && (root.Video || root.TTS || root.Audio));
  return Promise.resolve(cachedVoiceBridgeAvailable);
}

export function buildXiaoyaHeaders(options) {
  options = options || {};
  var mode = normalizeMode(options.mode);
  var bearer = mode === XIAOYA_MODE_CUSTOM
    ? validateBearerValue(options.apiKey, 'Xiaoya API key')
    : validateBearerValue(options.deviceToken, 'Xiaoya device token');
  var headers = {
    Authorization: 'Bearer ' + bearer,
    'Content-Type': 'application/json',
    Accept: options.accept || 'application/json'
  };
  if (options.requestId) headers['X-Request-Id'] = safeString(options.requestId);
  return headers;
}

export function buildXiaoyaRequestConfig(options) {
  options = options || {};
  var mode = normalizeMode(options.mode);
  var baseUrl = mode === XIAOYA_MODE_CUSTOM
    ? normalizeXiaoyaBaseUrl(options.baseUrl)
    : XIAOYA_MANAGED_BASE_URL;
  var model = safeString(options.model).trim() || XIAOYA_DEFAULT_MODEL;
  var body = {
    model: model,
    messages: buildXiaoyaPersonaMessages(options.messages),
    stream: options.stream !== false
  };
  var extra = options.extraBody;
  if (extra && typeof extra === 'object') {
    var allowed = ['max_tokens', 'max_completion_tokens', 'temperature', 'top_p', 'reasoning', 'reasoning_effort', 'seed', 'stop'];
    for (var i = 0; i < allowed.length; i++) {
      var key = allowed[i];
      if (extra[key] !== undefined) body[key] = extra[key];
    }
  }
  if (mode === XIAOYA_MODE_MANAGED && options.taskId) body.task_id = safeString(options.taskId);
  if (JSON.stringify(body).length > XIAOYA_MAX_REQUEST_CHARS) throw new Error('Xiaoya request is too large');
  return {
    mode: mode,
    baseUrl: baseUrl,
    url: joinUrl(baseUrl, '/chat/completions'),
    headers: buildXiaoyaHeaders({
      mode: mode,
      apiKey: options.apiKey,
      deviceToken: options.deviceToken,
      requestId: options.requestId,
      accept: body.stream ? 'text/event-stream' : 'application/json'
    }),
    body: body
  };
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  var expected = name.toLowerCase();
  for (var key in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, key) && key.toLowerCase() === expected) return safeString(headers[key]);
  }
  return '';
}

function attachErrorPayload(error, data) {
  if (!error || !data || typeof data !== 'object') return error;
  error.payload = data;
  if (data.dimension || data.limits || data.usage || data.remaining || data.reset_at) {
    error.quota = {
      dimension: safeString(data.dimension),
      limits: data.limits || null,
      usage: data.usage || null,
      remaining: data.remaining || null,
      resetAt: data.reset_at || null
    };
  }
  return error;
}

function createHttpError(status, headers, message, payload) {
  var error = new Error(message || ('HTTP ' + String(status || 0)));
  error.status = Number(status || 0);
  var retryAfter = getHeader(headers, 'retry-after');
  if (retryAfter) error.retryAfter = retryAfter;
  return attachErrorPayload(error, payload);
}

function normalizeDelta(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    var parts = [];
    for (var i = 0; i < value.length; i++) {
      var item = value[i];
      if (typeof item === 'string') parts.push(item);
      else if (item && typeof item.text === 'string') parts.push(item.text);
      else if (item && typeof item.content === 'string') parts.push(item.content);
    }
    return parts.join('');
  }
  if (value && typeof value.text === 'string') return value.text;
  if (value && typeof value.content === 'string') return value.content;
  return '';
}

function extractChoiceParts(data, messageMode) {
  var choice = data && data.choices && data.choices.length ? data.choices[0] : null;
  var source = choice && (messageMode ? choice.message : choice.delta);
  if (!source) source = {};
  return {
    content: normalizeDelta(source.content !== undefined ? source.content : data && data.content),
    reasoning: normalizeDelta(source.reasoning_content !== undefined ? source.reasoning_content : (source.reasoning !== undefined ? source.reasoning : data && (data.reasoning_content || data.reasoning)))
  };
}

function responseText(response) {
  try {
    if (response && typeof response.text === 'function') return Promise.resolve(response.text());
    return Promise.resolve(response && (response.body !== undefined ? response.body : response._body) || '');
  } catch (error) {
    return Promise.reject(error);
  }
}

function parseJsonText(text, fallbackMessage) {
  try { return JSON.parse(safeString(text)); }
  catch (error) { throw new Error(fallbackMessage || 'Invalid Xiaoya response'); }
}

function extractApiError(data, fallback) {
  if (!data || !data.error) return null;
  var value = data.error;
  var message = value && typeof value === 'object' ? value.message || value.detail || value.code : value;
  var error = new Error(safeString(message) || fallback || 'Xiaoya API error');
  if (value && typeof value === 'object' && value.code !== undefined) error.code = value.code;
  if (safeString(message) === 'quota_exceeded') error.status = 429;
  return attachErrorPayload(error, data);
}

function extractApiErrorMessage(data, fallback) {
  if (!data || typeof data !== 'object') return fallback || '';
  var apiError = extractApiError(data);
  if (apiError && apiError.message) return apiError.message;
  var value = data.detail !== undefined ? data.detail : data.message;
  if (value && typeof value === 'object') value = value.message || value.detail || value.code;
  return safeString(value) || fallback || '';
}

function createStreamHttpError(status, headers, bodyText) {
  var data = null;
  var message = '';
  var text = safeString(bodyText).trim();
  if (text) {
    try { data = JSON.parse(text); } catch (error) {}
  }
  if (data && typeof data === 'object') {
    message = extractApiErrorMessage(data);
  }
  return createHttpError(status, headers, message, data);
}

function requestJson(Fetch, url, requestOptions) {
  if (!Fetch || typeof Fetch.fetch !== 'function') return Promise.reject(new Error('Fetch bridge is unavailable'));
  var pending;
  try { pending = Fetch.fetch(url, requestOptions); }
  catch (error) { return Promise.reject(error); }
  return Promise.resolve(pending).then(function (response) {
    var status = response && response.status !== undefined ? Number(response.status) : 0;
    return responseText(response).then(function (text) {
      var data = text ? parseJsonText(text, 'Invalid Xiaoya API response') : {};
      if (!response || response.ok === false || status >= 400) {
        throw createHttpError(status, response && response.headers, extractApiErrorMessage(data), data);
      }
      var embeddedError = extractApiError(data);
      if (embeddedError) throw embeddedError;
      return data;
    });
  });
}

function buildXiaoyaDevicePayload(options) {
  options = options || {};
  var identity = options.identity || {};
  if (!identity.deviceId || !identity.installId) throw new Error('Xiaoya device identity is incomplete');
  return {
    device_id: safeString(identity.deviceId),
    hardware_id: safeString(identity.hardwareId),
    install_id: safeString(identity.installId),
    identity_source: safeString(identity.source),
    app_id: safeString(options.appId),
    app_version: safeString(options.appVersion)
  };
}

function normalizeXiaoyaDeviceTokenResponse(data, action) {
  var token = data && (data.device_token || data.access_token || data.token);
  if (!token) throw new Error('Xiaoya ' + action + ' response has no device token');
  var result = {};
  for (var key in data) if (Object.prototype.hasOwnProperty.call(data, key)) result[key] = data[key];
  result.deviceToken = safeString(token);
  return result;
}

function validateXiaoyaRecoveryCode(value) {
  var code = safeString(value).trim();
  if (code.length < 24 || code.length > 160 || !/^xyr_[A-Za-z0-9_-]+$/.test(code)) {
    throw new Error('Xiaoya recovery code is invalid');
  }
  return code;
}

export function registerXiaoyaDevice(options) {
  options = options || {};
  var body;
  try { body = buildXiaoyaDevicePayload(options); }
  catch (error) { return Promise.reject(error); }
  var headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (safeString(options.deviceToken).trim()) {
    headers.Authorization = 'Bearer ' + validateBearerValue(options.deviceToken, 'Xiaoya device token');
  }
  return requestJson(options.Fetch, joinUrl(XIAOYA_MANAGED_BASE_URL, '/devices/register'), {
    method: 'POST',
    timeout: options.timeout || 30,
    headers: headers,
    body: JSON.stringify(body)
  }).then(function (data) { return normalizeXiaoyaDeviceTokenResponse(data, 'registration'); });
}

export function recoverXiaoyaDevice(options) {
  options = options || {};
  var body;
  try {
    body = buildXiaoyaDevicePayload(options);
    body.recovery_code = validateXiaoyaRecoveryCode(options.recoveryCode);
  } catch (error) {
    return Promise.reject(error);
  }
  return requestJson(options.Fetch, joinUrl(XIAOYA_MANAGED_BASE_URL, '/devices/recover'), {
    method: 'POST',
    timeout: options.timeout || 30,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  }).then(function (data) { return normalizeXiaoyaDeviceTokenResponse(data, 'recovery'); });
}

export function getXiaoyaQuota(options) {
  options = options || {};
  return requestJson(options.Fetch, joinUrl(XIAOYA_MANAGED_BASE_URL, '/quota'), {
    method: 'GET',
    timeout: options.timeout || 20,
    headers: buildXiaoyaHeaders({ mode: XIAOYA_MODE_MANAGED, deviceToken: options.deviceToken })
  });
}

export function cancelXiaoyaTask(options) {
  options = options || {};
  var taskId = safeString(options.taskId).trim();
  if (!taskId) return Promise.resolve({ cancelled: false });
  return requestJson(options.Fetch, joinUrl(XIAOYA_MANAGED_BASE_URL, '/tasks/' + encodeURIComponent(taskId) + '/cancel'), {
    method: 'POST',
    timeout: options.timeout || 15,
    headers: buildXiaoyaHeaders({ mode: XIAOYA_MODE_MANAGED, deviceToken: options.deviceToken }),
    body: '{}'
  });
}

export function testXiaoyaCustomConnection(options) {
  options = options || {};
  var config;
  try { config = validateXiaoyaCustomConfig(options); }
  catch (error) { return Promise.reject(error); }
  return requestJson(options.Fetch, joinUrl(config.baseUrl, '/models'), {
    method: 'GET',
    timeout: options.timeout || 20,
    headers: buildXiaoyaHeaders({ mode: XIAOYA_MODE_CUSTOM, apiKey: config.apiKey })
  }).then(function (data) {
    var models = data && Array.isArray(data.data) ? data.data : [];
    var found = false;
    for (var i = 0; i < models.length; i++) if (models[i] && models[i].id === config.model) { found = true; break; }
    return { ok: true, modelFound: found, model: config.model, response: data };
  });
}

export function xiaoyaChatStream(options) {
  options = options || {};
  var Fetch = options.Fetch;
  var ended = false;
  var aborted = false;
  var timer = null;
  var handle = null;
  var lineBuffer = '';
  var eventData = [];
  var receivedDelta = false;
  var taskId = safeString(options.taskId).trim();
  var requestConfig = null;
  var responseStatus = 0;
  var responseHeaders = null;
  var httpErrorBody = '';

  function clearResources(shouldAbort) {
    if (timer) { clearInterval(timer); timer = null; }
    if (handle) {
      if (shouldAbort && typeof handle.abort === 'function') {
        try { handle.abort(); } catch (error) {}
      }
      if (typeof handle.destroy === 'function') {
        try { handle.destroy(); } catch (error2) {}
      }
      handle = null;
    }
  }

  function finish(error) {
    if (ended) return;
    ended = true;
    clearResources(false);
    if (aborted) return;
    if (error) {
      if (typeof options.onError === 'function') options.onError(error);
    } else if (typeof options.onDone === 'function') {
      options.onDone();
    }
  }

  function updateTaskId(value) {
    var next = safeString(value).trim();
    if (!next || next === taskId) return;
    taskId = next;
    if (typeof options.onTaskId === 'function') options.onTaskId(taskId);
  }

  function emitParts(parts) {
    if (!parts || ended || aborted) return;
    if (parts.reasoning) {
      receivedDelta = true;
      if (typeof options.onReasoningDelta === 'function') options.onReasoningDelta(parts.reasoning);
    }
    if (parts.content) {
      receivedDelta = true;
      if (typeof options.onDelta === 'function') options.onDelta(parts.content);
    }
  }

  function completeStream() {
    if (ended || aborted) return;
    if (!receivedDelta) finish(new Error('Xiaoya returned an empty response'));
    else finish(null);
  }

  function finishHttpError() {
    finish(createStreamHttpError(responseStatus, responseHeaders, httpErrorBody));
  }

  function dispatchPayload(payload) {
    if (ended || aborted || !payload) return;
    if (payload === '[DONE]') { completeStream(); return; }
    var data;
    try { data = JSON.parse(payload); }
    catch (error) { finish(new Error('Invalid Xiaoya stream payload')); return; }
    var apiError = extractApiError(data);
    if (apiError) { finish(apiError); return; }
    updateTaskId(data.task_id || data.taskId || data.request_id || data.requestId);
    if (data.usage && typeof options.onUsage === 'function') options.onUsage(data.usage);
    if (typeof options.onMeta === 'function' && (data.usage || data.quota || data.id)) {
      options.onMeta({ id: data.id || '', taskId: taskId, usage: data.usage || null, quota: data.quota || null });
    }
    emitParts(extractChoiceParts(data, false));
  }

  function dispatchEvent() {
    if (!eventData.length) return;
    var payload = eventData.join('\n').trim();
    eventData = [];
    dispatchPayload(payload);
  }

  function processLine(line) {
    if (ended || aborted) return;
    if (line === '') { dispatchEvent(); return; }
    if (line.charAt(0) === ':') return;
    var separator = line.indexOf(':');
    var field = separator >= 0 ? line.slice(0, separator) : line;
    var value = separator >= 0 ? line.slice(separator + 1) : '';
    if (value.charAt(0) === ' ') value = value.slice(1);
    if (field === 'data') eventData.push(value);
  }

  function consumeChunk(chunk) {
    if (chunk === undefined || chunk === null || ended || aborted) return;
    lineBuffer += safeString(chunk);
    var newline;
    while ((newline = lineBuffer.indexOf('\n')) >= 0) {
      var line = lineBuffer.slice(0, newline);
      lineBuffer = lineBuffer.slice(newline + 1);
      if (line.charAt(line.length - 1) === '\r') line = line.slice(0, -1);
      processLine(line);
      if (ended || aborted) return;
    }
  }

  function flushStreamEnd() {
    if (ended || aborted) return;
    if (lineBuffer) {
      var finalLine = lineBuffer;
      lineBuffer = '';
      if (finalLine.charAt(finalLine.length - 1) === '\r') finalLine = finalLine.slice(0, -1);
      processLine(finalLine);
    }
    dispatchEvent();
    if (!ended && !aborted) completeStream();
  }

  var controller = {
    abort: function () {
      if (ended) return;
      aborted = true;
      ended = true;
      clearResources(true);
      if (requestConfig && requestConfig.mode === XIAOYA_MODE_MANAGED && taskId && Fetch && typeof Fetch.fetch === 'function') {
        cancelXiaoyaTask({ Fetch: Fetch, deviceToken: options.deviceToken, taskId: taskId }).catch(function () {});
      }
    },
    destroy: function () {
      if (ended) return;
      ended = true;
      clearResources(false);
    },
    getTaskId: function () { return taskId; }
  };

  if (!Fetch || (typeof Fetch.fetchStream !== 'function' && typeof Fetch.fetch !== 'function')) {
    finish(new Error('Fetch bridge is unavailable'));
    return controller;
  }
  if (normalizeMode(options.mode) === XIAOYA_MODE_MANAGED && typeof Fetch.fetchStream !== 'function') {
    finish(new Error('小娅托管服务需要流式 Fetch bridge（stream）'));
    return controller;
  }
  try {
    requestConfig = buildXiaoyaRequestConfig(options);
  } catch (error) {
    finish(error);
    return controller;
  }

  var requestOptions = {
    method: 'POST',
    timeout: options.timeout || 120,
    headers: requestConfig.headers,
    body: JSON.stringify(requestConfig.body)
  };

  if (typeof Fetch.fetchStream === 'function') {
    try {
      handle = Fetch.fetchStream(requestConfig.url, requestOptions);
      if (!handle || typeof handle.poll !== 'function') {
        handle = null;
        finish(new Error('Xiaoya stream handle is unavailable'));
        return controller;
      }
      timer = setInterval(function () {
        if (!handle || ended || aborted) return;
        try {
          var events = handle.poll();
          if (events && events.length) {
            for (var i = 0; i < events.length; i++) {
              var event = events[i] || {};
              if (event.type === 'header') {
                var status = Number(event.status || 0);
                responseStatus = status;
                responseHeaders = event.headers || event.data || null;
                updateTaskId(
                  getHeader(responseHeaders, 'x-task-id') ||
                  getHeader(responseHeaders, 'x-request-id')
                );
              } else if (event.type === 'data') {
                if (responseStatus >= 400) {
                  if (httpErrorBody.length < 65536) httpErrorBody += safeString(event.data || '').slice(0, 65536 - httpErrorBody.length);
                } else {
                  consumeChunk(event.data || '');
                }
              } else if (event.type === 'error') {
                if (responseStatus >= 400) { finishHttpError(); return; }
                finish(new Error(safeString(event.data || event.error) || 'Xiaoya stream error'));
                return;
              } else if (event.type === 'done') {
                if (responseStatus >= 400) finishHttpError();
                else flushStreamEnd();
                return;
              }
              if (ended || aborted) return;
            }
          } else if (handle && typeof handle.isFinished === 'function' && handle.isFinished()) {
            if (responseStatus >= 400) finishHttpError();
            else flushStreamEnd();
          }
        } catch (error) {
          finish(error);
        }
      }, options.pollInterval || 30);
    } catch (error2) {
      finish(error2);
    }
    return controller;
  }

  requestConfig.body.stream = false;
  requestOptions.headers.Accept = 'application/json';
  requestOptions.body = JSON.stringify(requestConfig.body);
  var pending;
  try { pending = Fetch.fetch(requestConfig.url, requestOptions); }
  catch (error3) { finish(error3); return controller; }
  Promise.resolve(pending).then(function (response) {
    if (ended || aborted) return null;
    var status = response && response.status !== undefined ? Number(response.status) : 0;
    return responseText(response).then(function (text) {
      if (ended || aborted) return;
      var data = parseJsonText(text, 'Invalid Xiaoya response');
      var apiError = extractApiError(data);
      if (!response || response.ok === false || status >= 400) {
        finish(createHttpError(status, response && response.headers, extractApiErrorMessage(data), data));
        return;
      }
      if (apiError) { finish(apiError); return; }
      updateTaskId(data.task_id || data.taskId);
      if (data.usage && typeof options.onUsage === 'function') options.onUsage(data.usage);
      emitParts(extractChoiceParts(data, true));
      if (!receivedDelta) finish(new Error('Xiaoya returned an empty response'));
      else finish(null);
    });
  }).catch(function (error4) { finish(error4); });
  return controller;
}
