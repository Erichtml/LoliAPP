#ifndef SPELL_H
#define SPELL_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <vector>

// 桥接类
class SpellBridge : public JQUTIL_NS::JQBaseObject {
public:
    // 初始化词库 (可选，首次搜索会自动初始化)
    void init(JQUTIL_NS::JQFunctionInfo &info);

    // 全拼搜索: search("nihao")
    void search(JQUTIL_NS::JQFunctionInfo &info);

    // 九键搜索: searchT9("64426")
    void searchT9(JQUTIL_NS::JQFunctionInfo &info);

    void debug(JQUTIL_NS::JQFunctionInfo &info);  // 【新增】

    // 静态创建方法
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif