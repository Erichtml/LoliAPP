#ifndef LOLI_FALCON_SURFACE_PROBE_BRIDGE_H
#define LOLI_FALCON_SURFACE_PROBE_BRIDGE_H

#include "jqutil_v2/jqutil.h"

class FalconSurfaceProbeBridge : public JQUTIL_NS::JQBaseObject {
public:
    FalconSurfaceProbeBridge() = default;
    ~FalconSurfaceProbeBridge() override = default;

    void arm(JQUTIL_NS::JQFunctionInfo& info);
    void postPatternFrame(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void getStatus(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif
