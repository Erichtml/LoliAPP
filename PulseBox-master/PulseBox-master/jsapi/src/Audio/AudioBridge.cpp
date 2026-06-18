#include "AudioBridge.hpp"

#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>

AudioBridge::AudioBridge() = default;

AudioBridge::~AudioBridge() {
    std::lock_guard<std::mutex> lock(mutex);
    cleanupAudioInternal();
}

bool AudioBridge::isHttpUrl(const std::string& path) const {
    return path.rfind("http://", 0) == 0 || path.rfind("https://", 0) == 0;
}

std::string AudioBridge::escapePipelineValue(const std::string& input) const {
    std::string escaped;
    escaped.reserve(input.size());
    for (char ch : input) {
        if (ch == '\\' || ch == '"') {
            escaped.push_back('\\');
        }
        escaped.push_back(ch);
    }
    return escaped;
}

bool AudioBridge::isBluetoothOutput() const {
    return audioSinkDevice.find("bluealsa") != std::string::npos;
}

std::string AudioBridge::escapeShellSingleQuoted(const std::string& input) const {
    std::string escaped;
    escaped.reserve(input.size() + 8);
    for (char ch : input) {
        if (ch == '\'') {
            escaped += "'\\''";
        } else {
            escaped.push_back(ch);
        }
    }
    return escaped;
}

std::string AudioBridge::getAudioSinkDevice() const {
    return audioSinkDevice.empty() ? "default" : audioSinkDevice;
}

std::string AudioBridge::discoverBluetoothMac() const {
    FILE* pipe = popen("dbus-send --system --dest=org.bluealsa --print-reply /org/bluealsa org.bluealsa.Manager1.GetPCMs 2>/dev/null | grep -o 'dev_[0-9A-F_]*' | head -1 | sed 's/dev_//;s/_/./g'", "r");
    if (!pipe) {
        return "";
    }
    char buffer[128] = {0};
    std::string mac;
    if (fgets(buffer, sizeof(buffer), pipe)) {
        mac = buffer;
    }
    pclose(pipe);
    while (!mac.empty() && (mac.back() == '\n' || mac.back() == '\r' || mac.back() == ' ' || mac.back() == '\t')) {
        mac.pop_back();
    }
    for (auto& ch : mac) {
        if (ch == '.') ch = ':';
    }
    return mac;
}

bool AudioBridge::ensureBluealsaRunning() const {
    FILE* ps = popen("ps | grep bluealsa | grep -v grep | awk '{print $1}'", "r");
    bool running = false;
    if (ps) {
        char buffer[64] = {0};
        running = fgets(buffer, sizeof(buffer), ps) != nullptr;
        pclose(ps);
    }
    if (running) {
        return true;
    }
    system("/usr/bin/bluealsa --profile=a2dp-source --sbc-quality=0 >/tmp/pulsebox-bluealsa.log 2>&1 &");
    sleep(2);
    return true;
}

bool AudioBridge::startBluetoothProcess(const std::string& path, const std::string& mac, int startMs) {
    const pid_t pid = fork();
    if (pid < 0) {
        return false;
    }
    if (pid == 0) {
        const std::string seekArg = startMs > 0 ? "-ss " + std::to_string(startMs / 1000.0) + " " : "";
        const std::string command = "ffmpeg " + seekArg + "-i '" + escapeShellSingleQuoted(path) + "' -f s16le -ar 48000 -ac 2 -acodec pcm_s16le - 2>/dev/null | gst-launch-1.0 fdsrc ! capsfilter caps=\"audio/x-raw, rate=48000, channels=2, format=S16LE\" ! alsasink device=\"bluealsa:DEV=" + escapeShellSingleQuoted(mac) + ",PROFILE=a2dp\" >/tmp/pulsebox-bt-audio.log 2>&1";
        execl("/bin/sh", "sh", "-c", command.c_str(), static_cast<char*>(nullptr));
        _exit(127);
    }
    audioProcessPid = pid;
    bluetoothBasePositionMs = startMs > 0 ? startMs : 0;
    bluetoothStartedAt = std::chrono::steady_clock::now();
    bluetoothPaused = false;
    return true;
}

bool AudioBridge::isBluetoothProcessRunning() const {
    if (audioProcessPid <= 0) {
        return false;
    }
    int status = 0;
    const pid_t result = waitpid(audioProcessPid, &status, WNOHANG);
    return result == 0;
}

int AudioBridge::getBluetoothPositionMs() const {
    if (audioProcessPid <= 0) {
        return 0;
    }
    if (bluetoothPaused) {
        return bluetoothBasePositionMs;
    }
    const auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - bluetoothStartedAt).count();
    return bluetoothBasePositionMs + static_cast<int>(elapsed);
}

bool AudioBridge::checkAudioEOSInternal() {
    if (audioProcessPid > 0) {
        int status = 0;
        const pid_t result = waitpid(audioProcessPid, &status, WNOHANG);
        if (result == 0) {
            return false;
        }
        audioProcessPid = -1;
        bluetoothBasePositionMs = 0;
        bluetoothPaused = false;
        return true;
    }
    if (!audioPipeline) {
        return true;
    }

    auto& gst = GstLib::get();
    if (!gst.gst_element_get_bus || !gst.gst_bus_timed_pop_filtered || !gst.gst_object_unref) {
        return false;
    }

    GstBus* bus = gst.gst_element_get_bus(audioPipeline);
    if (!bus) {
        return false;
    }

    GstMessage* msg = gst.gst_bus_timed_pop_filtered(bus, 0, static_cast<GstMessageType>(GST_MESSAGE_EOS | GST_MESSAGE_ERROR));
    if (msg) {
        cleanupAudioInternal();
        if (gst.gst_message_unref) {
            gst.gst_message_unref(msg);
        }
        gst.gst_object_unref(bus);
        return true;
    }

    gst.gst_object_unref(bus);
    return false;
}

void AudioBridge::cleanupAudioInternal() {
    if (audioProcessPid > 0) {
        kill(audioProcessPid, SIGTERM);
        waitpid(audioProcessPid, nullptr, 0);
        audioProcessPid = -1;
        bluetoothBasePositionMs = 0;
        bluetoothPaused = false;
    }
    if (!audioPipeline) {
        return;
    }

    auto& gst = GstLib::get();
    if (gst.gst_element_set_state) {
        gst.gst_element_set_state(audioPipeline, GST_STATE_NULL);
    }
    if (gst.gst_object_unref) {
        gst.gst_object_unref(audioPipeline);
    }
    audioPipeline = nullptr;
}

void AudioBridge::playAudio(JQFunctionInfo& info) {
    if (info.Length() != 1) {
        info.GetReturnValue().ThrowInternalError("Expected 1 string argument");
        return;
    }

    const char* pathCStr = JS_ToCString(info.GetContext(), info[0]);
    if (!pathCStr) {
        info.GetReturnValue().ThrowInternalError("Expected 1 string argument");
        return;
    }

    std::lock_guard<std::mutex> lock(mutex);
    currentAudioPath = pathCStr;
    JS_FreeCString(info.GetContext(), pathCStr);
    cleanupAudioInternal();

    auto& gst = GstLib::get();
    if (!gst.loaded) {
        info.GetReturnValue().ThrowInternalError("GStreamer not loaded");
        return;
    }

    const std::string escapedPath = escapePipelineValue(currentAudioPath);
    if (isBluetoothOutput()) {
        ensureBluealsaRunning();
        std::string mac = btDeviceMac;
        if (mac.empty()) mac = discoverBluetoothMac();
        if (mac.empty() || isHttpUrl(currentAudioPath)) {
            info.GetReturnValue().Set(false);
            return;
        }
        info.GetReturnValue().Set(startBluetoothProcess(currentAudioPath, mac, 0));
        return;
    }
    const std::string sinkDevice = audioSinkDevice.empty() || audioSinkDevice == "default" ? "default" : audioSinkDevice;
    const std::string sink = "alsasink device=" + sinkDevice;
    const std::string source = isHttpUrl(currentAudioPath)
        ? "souphttpsrc location=\"" + escapedPath + "\""
        : "filesrc location=\"" + escapedPath + "\"";
    const std::string pipe = source + " ! decodebin ! audioconvert ! audioresample ! " + sink;

    GError* err = nullptr;
    audioPipeline = gst.gst_parse_launch ? gst.gst_parse_launch(pipe.c_str(), &err) : nullptr;

    if (err || !audioPipeline) {
        std::fprintf(stderr, "[Audio] Pipeline error\n");
        if (err && gst.g_error_free) {
            gst.g_error_free(err);
        }
        info.GetReturnValue().Set(false);
        return;
    }

    const GstStateChangeReturn ret = gst.gst_element_set_state(audioPipeline, GST_STATE_PLAYING);
    info.GetReturnValue().Set(ret != GST_STATE_CHANGE_FAILURE);
}

void AudioBridge::pauseAudio(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (audioProcessPid > 0) {
        bluetoothBasePositionMs = getBluetoothPositionMs();
        bluetoothPaused = true;
        kill(audioProcessPid, SIGSTOP);
    } else if (audioPipeline) {
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_PAUSED);
    }
    info.GetReturnValue().SetUndefined();
}

void AudioBridge::resumeAudio(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (audioProcessPid > 0) {
        bluetoothStartedAt = std::chrono::steady_clock::now();
        bluetoothPaused = false;
        kill(audioProcessPid, SIGCONT);
    } else if (audioPipeline) {
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_PLAYING);
    }
    info.GetReturnValue().SetUndefined();
}

void AudioBridge::stopAudio(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    cleanupAudioInternal();
    info.GetReturnValue().SetUndefined();
}

void AudioBridge::seekAudio(JQFunctionInfo& info) {
    if (info.Length() != 1) {
        info.GetReturnValue().ThrowInternalError("Expected 1 number argument");
        return;
    }

    std::lock_guard<std::mutex> lock(mutex);
    int32_t posMs = 0;
    JS_ToInt32(info.GetContext(), &posMs, info[0]);
    if (audioProcessPid > 0) {
        const std::string mac = btDeviceMac.empty() ? discoverBluetoothMac() : btDeviceMac;
        if (mac.empty() || currentAudioPath.empty() || isHttpUrl(currentAudioPath)) {
            info.GetReturnValue().Set(false);
            return;
        }
        kill(audioProcessPid, SIGTERM);
        waitpid(audioProcessPid, nullptr, 0);
        audioProcessPid = -1;
        info.GetReturnValue().Set(startBluetoothProcess(currentAudioPath, mac, posMs));
        return;
    }
    if (!audioPipeline) {
        info.GetReturnValue().Set(false);
        return;
    }

    const gboolean ok = GstLib::get().gst_element_seek_simple(
        audioPipeline,
        GST_FORMAT_TIME,
        static_cast<GstSeekFlags>(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_ACCURATE),
        static_cast<gint64>(posMs) * GST_MSECOND
    );
    info.GetReturnValue().Set(ok != 0);
}

void AudioBridge::getPosition(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (audioProcessPid > 0) {
        info.GetReturnValue().Set(getBluetoothPositionMs());
        return;
    }
    if (!audioPipeline || !GstLib::get().gst_element_query_position) {
        info.GetReturnValue().Set(0);
        return;
    }

    gint64 position = 0;
    const gboolean ok = GstLib::get().gst_element_query_position(audioPipeline, GST_FORMAT_TIME, &position);
    info.GetReturnValue().Set(ok ? static_cast<int>(position / GST_MSECOND) : 0);
}

void AudioBridge::getDuration(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (!audioPipeline || !GstLib::get().gst_element_query_duration) {
        info.GetReturnValue().Set(0);
        return;
    }

    gint64 duration = 0;
    const gboolean ok = GstLib::get().gst_element_query_duration(audioPipeline, GST_FORMAT_TIME, &duration);
    info.GetReturnValue().Set(ok ? static_cast<int>(duration / GST_MSECOND) : 0);
}

void AudioBridge::isPlaying(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    if (audioProcessPid > 0) {
        info.GetReturnValue().Set(isBluetoothProcessRunning());
        return;
    }
    if (!audioPipeline || !GstLib::get().gst_element_get_state) {
        info.GetReturnValue().Set(false);
        return;
    }

    GstState state = GST_STATE_NULL;
    GstState pending = GST_STATE_VOID_PENDING;
    GstLib::get().gst_element_get_state(audioPipeline, &state, &pending, 0);
    info.GetReturnValue().Set(state == GST_STATE_PLAYING);
}

void AudioBridge::checkAudioEOS(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    info.GetReturnValue().Set(checkAudioEOSInternal());
}

void AudioBridge::setAudioDevice(JQFunctionInfo& info) {
    if (info.Length() != 1) {
        info.GetReturnValue().ThrowInternalError("Expected 1 string argument");
        return;
    }
    const char* deviceCStr = JS_ToCString(info.GetContext(), info[0]);
    if (!deviceCStr) {
        info.GetReturnValue().ThrowInternalError("Expected 1 string argument");
        return;
    }
    std::string device = deviceCStr;
    JS_FreeCString(info.GetContext(), deviceCStr);

    std::lock_guard<std::mutex> lock(mutex);
    audioSinkDevice = device.empty() ? "default" : device;
    if (device.find("bluealsa:") != std::string::npos) {
        const auto devPos = device.find("DEV=");
        if (devPos != std::string::npos) {
            std::string mac = device.substr(devPos + 4);
            const auto commaPos = mac.find(',');
            if (commaPos != std::string::npos) mac = mac.substr(0, commaPos);
            btDeviceMac = mac;
        }
    } else if (device.find("bluealsa") == std::string::npos) {
        btDeviceMac.clear();
    }
    info.GetReturnValue().Set(true);
}

void AudioBridge::getAudioDevice(JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lock(mutex);
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_NewString(ctx, audioSinkDevice.c_str()));
}

void AudioBridge::listAudioDevices(JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewArray(ctx);
    uint32_t index = 0;

    JSValue def = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, def, "name", JS_NewString(ctx, "default"));
    JS_SetPropertyStr(ctx, def, "description", JS_NewString(ctx, "系统默认"));
    JS_SetPropertyStr(ctx, def, "isBluetooth", JS_NewBool(ctx, false));
    JS_DefinePropertyValueUint32(ctx, result, index++, def, JS_PROP_C_W_E);

    ensureBluealsaRunning();
    const std::string macPart = discoverBluetoothMac();
    if (!macPart.empty()) {
        std::string bluealsaName = "bluealsa:DEV=" + macPart + ",PROFILE=a2dp";
        std::string desc = "蓝牙音频 " + macPart;
        JSValue bt = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, bt, "name", JS_NewString(ctx, bluealsaName.c_str()));
        JS_SetPropertyStr(ctx, bt, "description", JS_NewString(ctx, desc.c_str()));
        JS_SetPropertyStr(ctx, bt, "isBluetooth", JS_NewBool(ctx, true));
        JS_SetPropertyStr(ctx, bt, "mac", JS_NewString(ctx, macPart.c_str()));
        JS_DefinePropertyValueUint32(ctx, result, index++, bt, JS_PROP_C_W_E);
    }

    info.GetReturnValue().Set(result);
}

JSValue createAudioBridge(JQModuleEnv* env) {
    JQFunctionTemplateRef tpl = JQFunctionTemplate::New(env, "AudioBridge");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new AudioBridge();
    });

    tpl->SetProtoMethod("playAudio", &AudioBridge::playAudio);
    tpl->SetProtoMethod("pauseAudio", &AudioBridge::pauseAudio);
    tpl->SetProtoMethod("resumeAudio", &AudioBridge::resumeAudio);
    tpl->SetProtoMethod("stopAudio", &AudioBridge::stopAudio);
    tpl->SetProtoMethod("seekAudio", &AudioBridge::seekAudio);
    tpl->SetProtoMethod("getPosition", &AudioBridge::getPosition);
    tpl->SetProtoMethod("getDuration", &AudioBridge::getDuration);
    tpl->SetProtoMethod("isPlaying", &AudioBridge::isPlaying);
    tpl->SetProtoMethod("checkAudioEOS", &AudioBridge::checkAudioEOS);
    tpl->SetProtoMethod("setAudioDevice", &AudioBridge::setAudioDevice);
    tpl->SetProtoMethod("getAudioDevice", &AudioBridge::getAudioDevice);
    tpl->SetProtoMethod("listAudioDevices", &AudioBridge::listAudioDevices);

    return tpl->CallConstructor();
}
