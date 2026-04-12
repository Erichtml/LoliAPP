#pragma once
#include "jqutil_v2/jqutil.h"
#include "loli_log.h"
#include <string>
#include <vector>
#include <mutex>

// 封装 curl 同步 GET，返回响应体
std::string fq_http_get(const std::string& url,
                        const std::vector<std::string>& extra_headers = {},
                        int timeout_sec = 15);

class FanqieBridge : public JQUTIL_NS::JQBaseObject {
public:
    FanqieBridge() = default;
    ~FanqieBridge() override = default;

    // search(keyword, pageIndex) → [ { book_id, book_name, author, description, chapter_count, finished }, ... ]
    void search(JQUTIL_NS::JQFunctionInfo& info);

    // getBookInfo(bookId) → { book_name, author, description, chapter_count, finished }
    void getBookInfo(JQUTIL_NS::JQFunctionInfo& info);

    // getChapterList(bookId) → [ { id, title }, ... ]
    void getChapterList(JQUTIL_NS::JQFunctionInfo& info);

    // getChapterContent(itemId, batchFullEndpoint) → string (plain text)
    void getChapterContent(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    // HTML 解析辅助
    static std::string extractNextData(const std::string& html);
    static std::string extractInitialState(const std::string& html);

    // JSON key 提取（简单线性扫描，无需第三方库）
    static std::string jsonFindString(const std::string& json,
                                      const std::vector<std::string>& keys);
    static int         jsonFindInt(const std::string& json,
                                   const std::vector<std::string>& keys);
    static bool        jsonFindBool(const std::string& json,
                                    const std::vector<std::string>& keys,
                                    bool* found);

    // 章节列表解析
    struct ChapterRef { std::string id; std::string title; };
    static std::vector<ChapterRef> parseChapterList(const std::string& json_str);

    // 章节内容提取
    static std::string extractContent(const std::string& json_str, const std::string& item_id);
    static std::string cleanText(const std::string& raw);
};
