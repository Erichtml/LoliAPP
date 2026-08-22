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

    void debug(JQUTIL_NS::JQFunctionInfo &info);

    // 导出词库: dumpDict("/userdisk/loliapp/spell/dict.txt")
    // 返回写入条数（用于把内嵌词库引导为本地词库文件），失败返回 -1
    void dumpDict(JQUTIL_NS::JQFunctionInfo &info);

    // 热重载词库（本地词库文件被替换后调用），返回是否成功
    void reload(JQUTIL_NS::JQFunctionInfo &info);

    // 静态创建方法
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif