#pragma once

#include "jqutil_v2/jqutil.h"
#include "Video/Video.h"

class AudioBridge : public JQUTIL_NS::JQBaseObject {
public:
    AudioBridge();
    ~AudioBridge() override;

    void play(JQUTIL_NS::JQFunctionInfo& info);
    void pause(JQUTIL_NS::JQFunctionInfo& info);
    void resume(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void seek(JQUTIL_NS::JQFunctionInfo& info);
    
    void getState(JQUTIL_NS::JQFunctionInfo& info);
    void poll(JQUTIL_NS::JQFunctionInfo& info);
    
    void setVolume(JQUTIL_NS::JQFunctionInfo& info);
    void setAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void getAudioOutput(JQUTIL_NS::JQFunctionInfo& info);
    void listAudioDevices(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    VideoBridge* video;
};
