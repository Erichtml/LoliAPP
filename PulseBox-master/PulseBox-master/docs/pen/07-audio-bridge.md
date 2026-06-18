# AudioBridge 原生音频 API（C++ 源码提取）

原生模块 `sixi.AudioBridge`，从 `jsapi/src/Audio/AudioBridge.cpp` 导出。
基于 GStreamer。**所有方法均为同步**（`JQFunctionInfo`）。

## 方法注册

```cpp
JSValue createAudioBridge(JQModuleEnv* env) {
    JQFunctionTemplateRef tpl = JQFunctionTemplate::New(env, "AudioBridge");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new AudioBridge();
    });

    tpl->SetProtoMethod("playAudio", &AudioBridge::playAudio);       // 同步
    tpl->SetProtoMethod("pauseAudio", &AudioBridge::pauseAudio);
    tpl->SetProtoMethod("resumeAudio", &AudioBridge::resumeAudio);
    tpl->SetProtoMethod("stopAudio", &AudioBridge::stopAudio);
    tpl->SetProtoMethod("seekAudio", &AudioBridge::seekAudio);
    tpl->SetProtoMethod("getPosition", &AudioBridge::getPosition);
    tpl->SetProtoMethod("getDuration", &AudioBridge::getDuration);
    tpl->SetProtoMethod("isPlaying", &AudioBridge::isPlaying);
    tpl->SetProtoMethod("checkAudioEOS", &AudioBridge::checkAudioEOS);

    return tpl->CallConstructor();
}
```

---

## playAudio — 同步

```cpp
void AudioBridge::playAudio(JQFunctionInfo& info) {
    auto& gst = GstLib::get();
    const char* pathCStr = JS_ToCString(info.GetContext(), info[0]);

    std::lock_guard<std::mutex> lock(mutex);
    currentAudioPath = pathCStr;
    cleanupAudioInternal();  // 清理旧管线

    // 根据 URL 前缀选择 source
    const std::string source = isHttpUrl(currentAudioPath)
        ? "souphttpsrc location=\"" + escapedPath + "\""
        : "filesrc location=\"" + escapedPath + "\"";

    // 构建 GStreamer 管线
    const std::string pipe = source
        + " ! decodebin ! audioconvert ! audioresample ! alsasink device=default";

    audioPipeline = gst.gst_parse_launch(pipe.c_str(), &err);
    const GstStateChangeReturn ret = gst.gst_element_set_state(audioPipeline, GST_STATE_PLAYING);
    info.GetReturnValue().Set(ret != GST_STATE_CHANGE_FAILURE);
}
```

**JS**：`AudioBridge.playAudio('/userdisk/Music/song.mp3')` → `true`/`false`

---

## pauseAudio / resumeAudio / stopAudio — 同步

```cpp
void AudioBridge::pauseAudio(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (audioPipeline)
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_PAUSED);
}

void AudioBridge::resumeAudio(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (audioPipeline)
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_PLAYING);
}

void AudioBridge::stopAudio(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    cleanupAudioInternal();  // GST_STATE_NULL + unref + nullptr
}
```

---

## seekAudio — 同步（参数单位：毫秒）

```cpp
void AudioBridge::seekAudio(JQFunctionInfo& info) {
    int32_t posMs = 0;
    JS_ToInt32(info.GetContext(), &posMs, info[0]);

    const gboolean ok = GstLib::get().gst_element_seek_simple(
        audioPipeline,
        GST_FORMAT_TIME,
        static_cast<GstSeekFlags>(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_ACCURATE),
        static_cast<gint64>(posMs) * GST_MSECOND  // 毫秒 → 纳秒
    );
    info.GetReturnValue().Set(ok != 0);
}
```

---

## getPosition / getDuration — 同步（返回值单位：毫秒）

```cpp
void AudioBridge::getPosition(JQFunctionInfo& info) {
    gint64 position = 0;
    const gboolean ok = GstLib::get().gst_element_query_position(
        audioPipeline, GST_FORMAT_TIME, &position);
    info.GetReturnValue().Set(ok ? static_cast<int>(position / GST_MSECOND) : 0);
}

void AudioBridge::getDuration(JQFunctionInfo& info) {
    gint64 duration = 0;
    const gboolean ok = GstLib::get().gst_element_query_duration(
        audioPipeline, GST_FORMAT_TIME, &duration);
    info.GetReturnValue().Set(ok ? static_cast<int>(duration / GST_MSECOND) : 0);
}
```

---

## isPlaying — 同步

```cpp
void AudioBridge::isPlaying(JQFunctionInfo& info) {
    GstState state = GST_STATE_NULL;
    GstState pending = GST_STATE_VOID_PENDING;
    GstLib::get().gst_element_get_state(audioPipeline, &state, &pending, 0);
    info.GetReturnValue().Set(state == GST_STATE_PLAYING);
}
```

---

## checkAudioEOS — 同步

```cpp
bool AudioBridge::checkAudioEOSInternal() {
    GstBus* bus = gst.gst_element_get_bus(audioPipeline);
    GstMessage* msg = gst.gst_bus_timed_pop_filtered(bus, 0,
        static_cast<GstMessageType>(GST_MESSAGE_EOS | GST_MESSAGE_ERROR));
    if (msg) {
        cleanupAudioInternal();  // 到达末尾，自动清理管线
        gst.gst_message_unref(msg);
        gst.gst_object_unref(bus);
        return true;
    }
    gst.gst_object_unref(bus);
    return false;
}
```

---

## 单位对照

| API | 单位 |
|-----|------|
| `$falcon.soundPlayer.getPosition()` | 秒 |
| `$falcon.soundPlayer.getDuration()` | 秒 |
| `$falcon.soundPlayer.seek()` | 秒 |
| `AudioBridge.getPosition()` | **毫秒** |
| `AudioBridge.getDuration()` | **毫秒** |
| `AudioBridge.seekAudio()` | **毫秒** |

---

## JS 调用示例

```ts
import { AudioBridge } from 'sixi';

// 播放本地文件
AudioBridge.playAudio('/userdisk/Music/song.mp3');

// 播放 HTTP 流
AudioBridge.playAudio('https://example.com/stream.mp3');

// 控制
AudioBridge.pauseAudio();
AudioBridge.resumeAudio();
AudioBridge.stopAudio();

// 跳转（毫秒）
AudioBridge.seekAudio(30500);  // 跳转到 30.5 秒

// 查询（毫秒）
const posMs = AudioBridge.getPosition();
const durMs = AudioBridge.getDuration();
const posSec = posMs / 1000;

// 状态
if (AudioBridge.isPlaying()) { /* ... */ }
if (AudioBridge.checkAudioEOS()) { /* 播放结束 */ }
```
