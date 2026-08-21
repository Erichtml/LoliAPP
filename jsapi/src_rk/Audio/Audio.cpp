#include "Audio.hpp"
#include "loli_log.h"

AudioBridge::AudioBridge() {
    video = new VideoBridge();
}

AudioBridge::~AudioBridge() {
    delete video;
}

void AudioBridge::play(JQUTIL_NS::JQFunctionInfo& info) {
    video->playAudio(info);
}

void AudioBridge::pause(JQUTIL_NS::JQFunctionInfo& info) {
    video->pauseAudio(info);
}

void AudioBridge::resume(JQUTIL_NS::JQFunctionInfo& info) {
    video->resumeAudio(info);
}

void AudioBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    video->stopAudio(info);
}

void AudioBridge::seek(JQUTIL_NS::JQFunctionInfo& info) {
    video->seekAudio(info);
}

void AudioBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    video->getAudioInfo(info);
}

void AudioBridge::poll(JQUTIL_NS::JQFunctionInfo& info) {
    // x7 的音频播放暂未实现完善的事件轮询，先返回空数组
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_NewArray(ctx));
}

void AudioBridge::setVolume(JQUTIL_NS::JQFunctionInfo& info) {
    video->setAudioVolume(info);
}

void AudioBridge::setAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    // x7 GStreamer 实现暂未支持动态切换设备
}

void AudioBridge::getAudioOutput(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_NewString(ctx, "default"));
}

void AudioBridge::listAudioDevices(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    info.GetReturnValue().Set(JS_NewArray(ctx));
}

JSValue AudioBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl =
        JQUTIL_NS::JQFunctionTemplate::New(env, "Audio");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new AudioBridge();
    });

    tpl->SetProtoMethod("play", &AudioBridge::play);
    tpl->SetProtoMethod("pause", &AudioBridge::pause);
    tpl->SetProtoMethod("resume", &AudioBridge::resume);
    tpl->SetProtoMethod("stop", &AudioBridge::stop);
    tpl->SetProtoMethod("seek", &AudioBridge::seek);
    
    tpl->SetProtoMethod("getState", &AudioBridge::getState);
    tpl->SetProtoMethod("poll", &AudioBridge::poll);
    
    tpl->SetProtoMethod("setVolume", &AudioBridge::setVolume);
    tpl->SetProtoMethod("setAudioOutput", &AudioBridge::setAudioOutput);
    tpl->SetProtoMethod("getAudioOutput", &AudioBridge::getAudioOutput);
    tpl->SetProtoMethod("listAudioDevices", &AudioBridge::listAudioDevices);

    return tpl->CallConstructor();
}
