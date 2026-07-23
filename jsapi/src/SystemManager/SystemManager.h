#pragma once

#include "jqutil_v2/jqutil.h"

#include <memory>
#include <string>

class SystemManagerBridge : public JQUTIL_NS::JQBaseObject {
public:
    SystemManagerBridge(const std::string& ownerAppId, JSContext* ownerContext);
    ~SystemManagerBridge() override;

    void getSnapshotAsync(JQUTIL_NS::JQAsyncInfo& info);
    void setPowerMode(JQUTIL_NS::JQAsyncInfo& info);
    void notifyCalculatorVisibility(JQUTIL_NS::JQFunctionInfo& info);
    void requestAction(JQUTIL_NS::JQAsyncInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    class Impl;
    bool hasOwnerAccess() const;

    const std::string ownerAppId_;
    JSContext* const ownerContext_;
    std::shared_ptr<Impl> impl_;
};
