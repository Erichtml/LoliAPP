#pragma once

#include "GstLib.hpp"
#include <jqutil_v2/jqutil.h>
#include <chrono>
#include <memory>
#include <mutex>
#include <string>
#include <sys/types.h>

using namespace JQUTIL_NS;

class AudioBridge : public JQPublishObject {
private:
    GstElement* audioPipeline = nullptr;
    pid_t audioProcessPid = -1;
    std::string currentAudioPath;
    std::string audioSinkDevice = "default";
    std::string btDeviceMac;
    int bluetoothBasePositionMs = 0;
    std::chrono::steady_clock::time_point bluetoothStartedAt;
    bool bluetoothPaused = false;
    std::mutex mutex;

    bool isHttpUrl(const std::string& path) const;
    bool isBluetoothOutput() const;
    std::string escapePipelineValue(const std::string& input) const;
    std::string escapeShellSingleQuoted(const std::string& input) const;
    std::string getAudioSinkDevice() const;
    std::string discoverBluetoothMac() const;
    bool ensureBluealsaRunning() const;
    bool startBluetoothProcess(const std::string& path, const std::string& mac, int startMs = 0);
    bool isBluetoothProcessRunning() const;
    int getBluetoothPositionMs() const;
    bool checkAudioEOSInternal();
    void cleanupAudioInternal();

public:
    AudioBridge();
    ~AudioBridge();

    void playAudio(JQFunctionInfo& info);
    void pauseAudio(JQFunctionInfo& info);
    void resumeAudio(JQFunctionInfo& info);
    void stopAudio(JQFunctionInfo& info);
    void seekAudio(JQFunctionInfo& info);
    void getPosition(JQFunctionInfo& info);
    void getDuration(JQFunctionInfo& info);
    void isPlaying(JQFunctionInfo& info);
    void checkAudioEOS(JQFunctionInfo& info);
    void setAudioDevice(JQFunctionInfo& info);
    void getAudioDevice(JQFunctionInfo& info);
    void listAudioDevices(JQFunctionInfo& info);
};

JSValue createAudioBridge(JQModuleEnv* env);
