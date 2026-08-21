#ifndef LOLI_RIME_IME_H
#define LOLI_RIME_IME_H

#include "jqutil_v2/jqutil.h"

class RimeImeBridge : public JQUTIL_NS::JQBaseObject {
public:
    void start(JQUTIL_NS::JQFunctionInfo& info);
    void getStatus(JQUTIL_NS::JQFunctionInfo& info);
    void createSession(JQUTIL_NS::JQFunctionInfo& info);
    void processKey(JQUTIL_NS::JQFunctionInfo& info);
    void selectCandidate(JQUTIL_NS::JQFunctionInfo& info);
    void changePage(JQUTIL_NS::JQFunctionInfo& info);
    void clearComposition(JQUTIL_NS::JQFunctionInfo& info);
    void destroySession(JQUTIL_NS::JQFunctionInfo& info);
    void syncUserData(JQUTIL_NS::JQFunctionInfo& info);
    void importLegacyWords(JQUTIL_NS::JQFunctionInfo& info);
    void clearLearning(JQUTIL_NS::JQFunctionInfo& info);

    static void ForceReleaseAll();
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif
