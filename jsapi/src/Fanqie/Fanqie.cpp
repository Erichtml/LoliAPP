/**
 * Fanqie.cpp  —  番茄小说 jsapi 模块（S6 版）
 *
 * 移植自 Tomato-Novel-Downloader 核心逻辑：
 *   - 书籍信息：抓 fanqienovel.com/page/{id} HTML，解析 __NEXT_DATA__ / __INITIAL_STATE__
 *   - 章节目录：fanqienovel.com/api/reader/directory/detail?bookId={id}
 *   - 章节正文：用户配置的第三方 batch_full 端点（与 Tomato content_client.rs 一致）
 *
 * 全部接口返回 Promise（async），不阻塞 JS 主线程。
 * 需在 initBridge 时 setInterval($fanqie.__update, 16) 驱动回调派发。
 */

#include "Fanqie.h"
#include "../Fetch/CurlRuntime.hpp"

#include <thread>
#include <mutex>
#include <queue>
#include <atomic>
#include <string>
#include <vector>
#include <sstream>
#include <cstring>
#include <cstdio>
#include <cctype>

// ============================================================
//  结果队列（与 FetchAsyncManager 相同模式）
// ============================================================

struct FanqieTaskResult {
    JSContext*  ctx;
    JSValue     resolveFunc;
    JSValue     rejectFunc;
    bool        success;
    std::string payload;   // JSON string on success, error message on failure
};

static std::mutex            g_queue_mtx;
static std::queue<FanqieTaskResult> g_queue;

static void fq_push_ok(JSContext* ctx, JSValue resolve, JSValue reject, const std::string& payload) {
    std::lock_guard<std::mutex> lk(g_queue_mtx);
    g_queue.push({ctx, resolve, reject, true, payload});
}
static void fq_push_err(JSContext* ctx, JSValue resolve, JSValue reject, const std::string& msg) {
    std::lock_guard<std::mutex> lk(g_queue_mtx);
    g_queue.push({ctx, resolve, reject, false, msg});
}

// ============================================================
//  curl 同步 GET（在 worker thread 内调用，不阻塞主线程）
// ============================================================

static bool ensure_fanqie_curl(std::string* error_out = nullptr) {
    CurlRuntime& curl = CurlRuntime::Instance();
    if (curl.EnsureLoaded()) {
        return true;
    }
    if (error_out) {
        *error_out = curl.GetLoadError().empty() ? "Failed to load libcurl.so" : curl.GetLoadError();
    }
    return false;
}

#ifdef curl_easy_setopt
#undef curl_easy_setopt
#endif
#define curl_easy_init CurlRuntime::Instance().EasyInit
#define curl_easy_cleanup CurlRuntime::Instance().EasyCleanup
#define curl_easy_perform CurlRuntime::Instance().EasyPerform
#define curl_easy_strerror CurlRuntime::Instance().EasyStrerror
#define curl_easy_setopt CurlRuntime::Instance().EasySetopt
#define curl_slist_append CurlRuntime::Instance().SlistAppend
#define curl_slist_free_all CurlRuntime::Instance().SlistFreeAll

static size_t fq_write_cb(char* ptr, size_t size, size_t nmemb, void* ud) {
    ((std::string*)ud)->append(ptr, size * nmemb);
    return size * nmemb;
}

static std::string fq_get(const std::string& url,
                           const std::vector<std::string>& hdrs = {},
                           int timeout = 15) {
    std::string loadError;
    if (!ensure_fanqie_curl(&loadError)) {
        LOGE("[Fanqie] %s", loadError.c_str());
        return "";
    }

    CURL* c = curl_easy_init();
    if (!c) return "";
    std::string body;
    curl_easy_setopt(c, CURLOPT_URL,            url.c_str());
    curl_easy_setopt(c, CURLOPT_TIMEOUT,        (long)timeout);
    curl_easy_setopt(c, CURLOPT_FOLLOWLOCATION, 1L);
    curl_easy_setopt(c, CURLOPT_SSL_VERIFYPEER, 0L);
    curl_easy_setopt(c, CURLOPT_SSL_VERIFYHOST, 0L);
    curl_easy_setopt(c, CURLOPT_NOSIGNAL,       1L);
    curl_easy_setopt(c, CURLOPT_WRITEFUNCTION,  fq_write_cb);
    curl_easy_setopt(c, CURLOPT_WRITEDATA,      &body);
    curl_easy_setopt(c, CURLOPT_USERAGENT,
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36");

    struct curl_slist* slist = nullptr;
    slist = curl_slist_append(slist, "Accept-Encoding: identity");
    slist = curl_slist_append(slist, "Connection: keep-alive");
    for (const auto& h : hdrs)
        slist = curl_slist_append(slist, h.c_str());
    curl_easy_setopt(c, CURLOPT_HTTPHEADER, slist);

    CURLcode rc = curl_easy_perform(c);
    curl_slist_free_all(slist);
    curl_easy_cleanup(c);
    if (rc != CURLE_OK) {
        LOGE("[Fanqie] curl失败 %s: %s", url.c_str(), curl_easy_strerror(rc));
        return "";
    }
    return body;
}

// ============================================================
//  JSON 字段提取（轻量实现，无第三方库依赖）
// ============================================================

static std::string json_unescape(const std::string& s) {
    std::string o; o.reserve(s.size());
    for (size_t i = 0; i < s.size(); ++i) {
        if (s[i] == '\\' && i + 1 < s.size()) {
            char c = s[++i];
            if      (c == '"')  o += '"';
            else if (c == '\\') o += '\\';
            else if (c == 'n')  o += '\n';
            else if (c == 'r')  o += '\r';
            else if (c == 't')  o += '\t';
            else if (c == 'u' && i + 4 < s.size()) {
                unsigned cp = 0;
                sscanf(s.c_str() + i + 1, "%4x", &cp); i += 4;
                if      (cp < 0x80)  o += (char)cp;
                else if (cp < 0x800) { o += (char)(0xC0|(cp>>6)); o += (char)(0x80|(cp&0x3F)); }
                else                 { o += (char)(0xE0|(cp>>12)); o += (char)(0x80|((cp>>6)&0x3F)); o += (char)(0x80|(cp&0x3F)); }
            } else o += c;
        } else o += s[i];
    }
    return o;
}

// 从 json 文本里找第一个匹配 keys 的字符串值，
// 同时兼容整数值（book_id 在番茄API里是 number 不是 string）
static std::string jfind_str(const std::string& j, const std::vector<std::string>& keys) {
    for (const auto& key : keys) {
        std::string pat = "\"" + key + "\"";
        size_t pos = 0;
        while ((pos = j.find(pat, pos)) != std::string::npos) {
            size_t p = pos + pat.size();
            while (p < j.size() && (j[p]==' '||j[p]=='\t'||j[p]=='\n'||j[p]=='\r')) ++p;
            if (p < j.size() && j[p] == ':') {
                ++p;
                while (p < j.size() && (j[p]==' '||j[p]=='\t')) ++p;
                if (p < j.size() && j[p] == '"') {
                    // 字符串值
                    ++p;
                    std::string val;
                    while (p < j.size()) {
                        if (j[p]=='\\' && p+1<j.size()) { val+=j[p]; val+=j[p+1]; p+=2; }
                        else if (j[p]=='"') break;
                        else val+=j[p++];
                    }
                    val = json_unescape(val);
                    if (!val.empty()) return val;
                } else if (p < j.size() && (isdigit((unsigned char)j[p]) || j[p] == '-')) {
                    // 整数值（book_id 等字段在番茄 API 里是 number）
                    size_t ns = p;
                    while (p < j.size() && (isdigit((unsigned char)j[p]) || j[p]=='-')) ++p;
                    std::string val = j.substr(ns, p - ns);
                    if (!val.empty() && val != "-1" && val != "0") return val;
                }
            }
            ++pos;
        }
    }
    return "";
}

static int jfind_int(const std::string& j, const std::vector<std::string>& keys) {
    for (const auto& key : keys) {
        std::string pat = "\"" + key + "\"";
        size_t pos = j.find(pat);
        if (pos == std::string::npos) continue;
        size_t p = pos + pat.size();
        while (p < j.size() && (j[p]==' '||j[p]=='\t')) ++p;
        if (p < j.size() && j[p] == ':') {
            ++p;
            while (p < j.size() && (j[p]==' '||j[p]=='\t')) ++p;
            if (p < j.size() && (isdigit((unsigned char)j[p]) || j[p] == '-'))
                return atoi(j.c_str() + p);
        }
    }
    return -1;
}

// 找 bool，found 指针表示是否命中
static bool jfind_bool(const std::string& j, const std::vector<std::string>& keys, bool* found) {
    if (found) *found = false;
    for (const auto& key : keys) {
        std::string pat = "\"" + key + "\"";
        size_t pos = j.find(pat);
        if (pos == std::string::npos) continue;
        size_t p = pos + pat.size();
        while (p < j.size() && (j[p]==' '||j[p]=='\t')) ++p;
        if (p < j.size() && j[p] == ':') {
            ++p;
            while (p < j.size() && (j[p]==' '||j[p]=='\t')) ++p;
            if (j.compare(p,4,"true") ==0) { if(found)*found=true; return true;  }
            if (j.compare(p,5,"false")==0) { if(found)*found=true; return false; }
            if (p<j.size()&&j[p]=='1')    { if(found)*found=true; return true;  }
            if (p<j.size()&&j[p]=='0')    { if(found)*found=true; return false; }
        }
    }
    return false;
}

// ============================================================
//  HTML 提取 __NEXT_DATA__ / __INITIAL_STATE__
// ============================================================

static std::string extract_next_data(const std::string& html) {
    size_t pos = html.find("__NEXT_DATA__");
    if (pos == std::string::npos) return "";
    size_t gt = html.find('>', pos);
    if (gt == std::string::npos) return "";
    size_t end = html.find("</script>", gt + 1);
    if (end == std::string::npos) return "";
    return html.substr(gt + 1, end - gt - 1);
}

static std::string extract_initial_state(const std::string& html) {
    size_t pos = html.find("__INITIAL_STATE__");
    if (pos == std::string::npos) return "";
    size_t eq = html.find('=', pos + 17);
    if (eq == std::string::npos) return "";
    ++eq;
    while (eq < html.size() && html[eq] == ' ') ++eq;
    if (eq >= html.size() || html[eq] != '{') return "";
    int depth = 0; size_t i = eq;
    for (; i < html.size(); ++i) {
        if (html[i]=='{') ++depth;
        else if (html[i]=='}') { --depth; if (depth==0) break; }
    }
    return html.substr(eq, i - eq + 1);
}

// ============================================================
//  简单 JSON 转义（用于构造返回给 JS 的 JSON 字符串）
// ============================================================

static std::string json_escape(const std::string& s) {
    std::string o; o.reserve(s.size() + 8);
    for (unsigned char c : s) {
        if      (c == '"')  o += "\\\"";
        else if (c == '\\') o += "\\\\";
        else if (c == '\n') o += "\\n";
        else if (c == '\r') o += "\\r";
        else if (c == '\t') o += "\\t";
        else if (c < 0x20)  { char buf[8]; snprintf(buf,8,"\\u%04x",c); o += buf; }
        else                 o += (char)c;
    }
    return o;
}

// ============================================================
//  书籍信息：抓 fanqienovel.com/page/{book_id}
//  策略：__NEXT_DATA__ → __INITIAL_STATE__ → HTML 兜底
//  返回 JSON: { book_id, book_name, author, description, chapter_count, finished }
// ============================================================

static std::string task_get_book_info(const std::string& book_id) {
    std::string url = "https://fanqienovel.com/page/" + book_id;
    std::string html = fq_get(url,
        {"Accept: text/html,application/xhtml+xml,*/*;q=0.8",
         "Referer: " + url});
    if (html.empty()) return "";

    std::string json_src = extract_next_data(html);
    if (json_src.empty()) json_src = extract_initial_state(html);

    std::string book_name   = jfind_str(json_src, {"bookName","book_name","title","name"});
    std::string author      = jfind_str(json_src, {"author","authorName","author_name"});
    std::string description = jfind_str(json_src, {"abstract","description","intro","introduce"});
    int  chapter_count      = jfind_int(json_src, {"chapterCount","chapter_count","chapterTotal"});

    // HTML 兜底
    if (book_name.empty()) {
        size_t t1 = html.find("<title>"), t2 = html.find("</title>");
        if (t1 != std::string::npos && t2 != std::string::npos) {
            book_name = html.substr(t1 + 7, t2 - t1 - 7);
            size_t bar = book_name.rfind('_');
            if (bar != std::string::npos) book_name = book_name.substr(0, bar);
        }
    }

    bool fin_found = false;
    bool finished  = jfind_bool(json_src, {"finished","is_finished","isFinished","completed"}, &fin_found);
    if (!fin_found) {
        if (html.find("完结") != std::string::npos) { finished = true;  fin_found = true; }
        else if (html.find("连载") != std::string::npos) { finished = false; fin_found = true; }
    }

    // 构造 JSON 字符串返回
    std::string fin_str = fin_found ? (finished ? "true" : "false") : "null";
    char buf[32]; snprintf(buf, sizeof(buf), "%d", chapter_count > 0 ? chapter_count : 0);

    return "{\"book_id\":\"" + json_escape(book_id)
         + "\",\"book_name\":\""   + json_escape(book_name)
         + "\",\"author\":\""      + json_escape(author)
         + "\",\"description\":\"" + json_escape(description)
         + "\",\"chapter_count\":" + buf
         + ",\"finished\":"        + fin_str + "}";
}

// ============================================================
//  章节目录：fanqienovel.com/api/reader/directory/detail
//  返回 JSON array: [{id,title},...]
// ============================================================

// 从 JSON 数组文本中提取纯字符串元素（allItemIds: ["7xxx","7xxx",...]）
static std::vector<std::string> extract_string_array(const std::string& arr_text) {
    std::vector<std::string> result;
    for (size_t i = 0; i < arr_text.size(); ++i) {
        if (arr_text[i] == '"') {
            size_t start = i + 1;
            std::string val;
            for (size_t j = start; j < arr_text.size(); ++j) {
                if (arr_text[j] == '\\' && j+1 < arr_text.size()) { val += arr_text[++j]; continue; }
                if (arr_text[j] == '"') { i = j; break; }
                val += arr_text[j];
            }
            if (!val.empty()) result.push_back(val);
        }
    }
    return result;
}

static std::string task_get_chapter_list(const std::string& book_id) {
    std::string url = "https://fanqienovel.com/api/reader/directory/detail?bookId=" + book_id;
    std::string referer = "https://fanqienovel.com/page/" + book_id;
    std::string body = fq_get(url,
        {"Accept: application/json, text/plain, */*",
         "Referer: " + referer,
         "Content-Type: application/json"});
    if (body.empty()) return "[]";

    // ── 策略1：新版 API 返回 data.allItemIds（纯 ID 数组，无标题） ──
    // 参考 fanqie-reader 项目：_parse_chapter_data 提取 data.allItemIds
    {
        size_t key_pos = body.find("\"allItemIds\"");
        if (key_pos == std::string::npos) key_pos = body.find("\"all_item_ids\"");
        if (key_pos != std::string::npos) {
            size_t arr_start = body.find('[', key_pos);
            if (arr_start != std::string::npos) {
                int d = 0; size_t i = arr_start;
                for (; i < body.size(); ++i) {
                    if (body[i]=='[') ++d; else if (body[i]==']') { --d; if(d==0) break; }
                }
                std::string arr_text = body.substr(arr_start, i - arr_start + 1);
                auto ids = extract_string_array(arr_text);
                if (!ids.empty()) {
                    std::string out = "[";
                    for (size_t n = 0; n < ids.size(); ++n) {
                        if (n > 0) out += ",";
                        std::string title = "第" + std::to_string(n + 1) + "章";
                        out += "{\"id\":\"" + json_escape(ids[n]) + "\",\"title\":\"" + json_escape(title) + "\"}";
                    }
                    out += "]";
                    return out;
                }
            }
        }
    }

    // ── 策略2：旧版 API 返回带对象的章节列表（有 title+id） ──
    const std::vector<std::string> arr_keys = {
        "\"chapterList\"","\"chapter_list\"","\"chapters\"",
        "\"item_list\"","\"items\"","\"list\""
    };
    std::string arr_text;
    size_t data_pos = body.find("\"data\"");
    std::string search_src = body;
    if (data_pos != std::string::npos) {
        size_t brace = body.find('{', body.find(':', data_pos + 6));
        if (brace != std::string::npos) {
            int d = 0; size_t i = brace;
            for (; i < body.size(); ++i) {
                if (body[i]=='{') ++d; else if (body[i]=='}') { --d; if(d==0) break; }
            }
            search_src = body.substr(brace, i - brace + 1);
        }
    }
    for (const auto& ak : arr_keys) {
        size_t pos = search_src.find(ak);
        if (pos == std::string::npos) continue;
        size_t start = search_src.find('[', pos + ak.size());
        if (start == std::string::npos) continue;
        int d = 0; size_t i = start;
        for (; i < search_src.size(); ++i) {
            if (search_src[i]=='[') ++d; else if (search_src[i]==']') { --d; if(d==0) break; }
        }
        arr_text = search_src.substr(start, i - start + 1);
        if (!arr_text.empty()) break;
    }
    // 顶层兜底
    if (arr_text.empty()) {
        size_t s = body.find('['), e = body.rfind(']');
        if (s!=std::string::npos && e!=std::string::npos && e>s)
            arr_text = body.substr(s, e - s + 1);
    }
    if (arr_text.empty()) return "[]";

    // 解析对象数组
    std::string out = "[";
    bool first = true;
    int depth = 0;
    size_t obj_start = std::string::npos;
    int ch_idx = 0;
    for (size_t i = 0; i < arr_text.size(); ++i) {
        if (arr_text[i] == '{') {
            if (depth == 0) obj_start = i;
            ++depth;
        } else if (arr_text[i] == '}') {
            --depth;
            if (depth == 0 && obj_start != std::string::npos) {
                std::string obj = arr_text.substr(obj_start, i - obj_start + 1);
                std::string id = jfind_str(obj, {"item_id","itemId","chapter_id","chapterId","catalog_id","id"});
                if (id.empty()) {
                    int n = jfind_int(obj, {"item_id","itemId","chapter_id","chapterId","id"});
                    if (n > 0) id = std::to_string(n);
                }
                std::string title = jfind_str(obj, {"title","chapter_title","chapterTitle","name","chapter_name"});
                if (!id.empty()) {
                    if (title.empty()) title = "第" + std::to_string(++ch_idx) + "章";
                    if (!first) out += ",";
                    out += "{\"id\":\"" + json_escape(id) + "\",\"title\":\"" + json_escape(title) + "\"}";
                    first = false;
                }
                obj_start = std::string::npos;
            }
        }
    }
    out += "]";
    return out;
}

// ============================================================
//  章节正文：第三方 batch_full 端点
//  与 Tomato ThirdPartyContentClient::get_contents_unthrottled 完全一致
//  返回纯文本字符串
// ============================================================

static std::string task_get_chapter_content(const std::string& item_id,
                                             const std::string& endpoint_in) {
    std::string ep = endpoint_in;
    // 末尾去斜杠
    while (!ep.empty() && ep.back() == '/') ep.pop_back();
    // 如果没有 batch_full 路径则补全
    if (ep.find("/reading/reader/batch_full") == std::string::npos)
        ep += "/reading/reader/batch_full/v";

    // 拼参数（item_ids 逗号不 encode，与 Tomato join_params 一致）
    std::string sep = (ep.find('?') != std::string::npos) ? "&" : "?";
    std::string url = ep + sep
        + "item_ids="          + item_id
        + "&update_version_code=0"
        + "&aid=1967"
        + "&key_register_ts=0"
        + "&device_platform=android"
        + "&iid=0"
        + "&epub=0";

    std::string body = fq_get(url, {"Accept: application/json, text/plain, */*"}, 20);
    if (body.empty()) return "ERR:章节获取失败（空响应）";

    // 找 "data" 对象
    std::string data_src = body;
    size_t dp = body.find("\"data\"");
    if (dp != std::string::npos) {
        size_t colon = body.find(':', dp + 6);
        size_t brace = body.find('{', colon);
        if (brace != std::string::npos) {
            int d = 0; size_t i = brace;
            for (; i < body.size(); ++i) {
                if (body[i]=='{') ++d; else if (body[i]=='}') { --d; if(d==0) break; }
            }
            data_src = body.substr(brace, i - brace + 1);
        }
    }

    // 先精确找 item_id 对应的 content
    auto extract_content_from = [&](const std::string& src) -> std::string {
        std::string key = "\"" + item_id + "\"";
        size_t kp = src.find(key);
        if (kp != std::string::npos) {
            size_t colon = src.find(':', kp + key.size());
            size_t brace = src.find('{', colon);
            if (brace != std::string::npos) {
                int d = 0; size_t i = brace;
                for (; i < src.size(); ++i) {
                    if (src[i]=='{') ++d; else if (src[i]=='}') { --d; if(d==0) break; }
                }
                std::string obj = src.substr(brace, i - brace + 1);
                std::string c = jfind_str(obj, {"content"});
                if (!c.empty()) return c;
            }
        }
        // 兜底：扫描所有子对象找 content
        int depth = 0; size_t os = std::string::npos;
        for (size_t i = 0; i < src.size(); ++i) {
            if (src[i]=='{') { if(depth==0) os=i; ++depth; }
            else if (src[i]=='}') {
                --depth;
                if (depth==0 && os!=std::string::npos) {
                    std::string obj = src.substr(os, i-os+1);
                    std::string c = jfind_str(obj, {"content"});
                    if (!c.empty()) return c;
                    os = std::string::npos;
                }
            }
        }
        return "";
    };

    std::string raw = extract_content_from(data_src);
    if (raw.empty()) raw = extract_content_from(body);
    if (raw.empty()) return "ERR:章节内容为空（API返回无content字段）";

    // 清理正文：去 HTML 标签、还原实体、规范换行
    std::string out; out.reserve(raw.size());
    bool in_tag = false;
    for (size_t i = 0; i < raw.size(); ++i) {
        if (raw[i]=='<') { in_tag=true; continue; }
        if (raw[i]=='>') { in_tag=false; continue; }
        if (in_tag) continue;
        if (raw[i]=='&') {
            if (raw.compare(i,5,"&amp;") ==0) { out+='&'; i+=4; continue; }
            if (raw.compare(i,4,"&lt;") ==0)  { out+='<'; i+=3; continue; }
            if (raw.compare(i,4,"&gt;") ==0)  { out+='>'; i+=3; continue; }
            if (raw.compare(i,6,"&nbsp;")==0)  { out+=' '; i+=5; continue; }
        }
        out += raw[i];
    }
    // \r\n → \n，连续3+空行压缩为2
    std::string result; result.reserve(out.size());
    int nl = 0;
    for (size_t i = 0; i < out.size(); ++i) {
        if (out[i]=='\r'&&i+1<out.size()&&out[i+1]=='\n') { ++i; result+='\n'; nl++; continue; }
        if (out[i]=='\n') { nl++; if(nl<=2) result+='\n'; continue; }
        nl=0; result+=out[i];
    }
    size_t s=result.find_first_not_of(" \t\r\n");
    if (s==std::string::npos) return "ERR:章节内容为空";
    size_t e=result.find_last_not_of(" \t\r\n");
    return result.substr(s, e-s+1);
}

// ============================================================
//  搜索：fanqienovel 搜索接口
//  返回 JSON array: [{book_id, book_name, author, description, chapter_count, finished}, ...]
// ============================================================

static std::string url_encode_simple(const std::string& s) {
    std::string out;
    for (unsigned char c : s) {
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
            (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~') {
            out += (char)c;
        } else {
            char buf[8];
            snprintf(buf, sizeof(buf), "%%%02X", c);
            out += buf;
        }
    }
    return out;
}

static std::string task_search(const std::string& keyword, int page_index) {
    // 尝试两个已知可用的搜索端点
    const std::string encoded = url_encode_simple(keyword);
    // 优先用新版 SDK 端点（返回 data.ret_data 数组，参考 fanqie-reader 项目）
    const std::vector<std::string> urls = {
        "https://api-lf.fanqiesdk.com/api/novel/channel/homepage/search/search/v1/?offset=0&aid=1967&q=" + encoded,
        "https://api.fanqienovel.com/api/author/search/search_book_info/v1?query=" + encoded
            + "&count=10&page_index=" + std::to_string(page_index),
        "https://fanqienovel.com/api/reader/search/book_list?query=" + encoded
            + "&count=10&page_index=" + std::to_string(page_index),
    };
    const std::vector<std::string> hdrs = {
        "Accept: application/json, text/plain, */*",
        "Cookie: install_id=1229734607899353;",
        "Referer: https://fanqienovel.com/",
        "Content-Type: application/json"
    };

    std::string body;
    for (const auto& url : urls) {
        body = fq_get(url, hdrs, 20);
        if (body.empty()) continue;
        // 新版端点：尝试从 data.ret_data 提取
        if (body.find("ret_data") != std::string::npos) {
            size_t rp = body.find("\"ret_data\"");
            size_t arr_s = body.find('[', rp);
            if (arr_s != std::string::npos) {
                int d = 0; size_t i = arr_s;
                for (; i < body.size(); ++i) {
                    if (body[i]=='[') ++d; else if (body[i]==']') { --d; if(d==0) break; }
                }
                std::string arr = body.substr(arr_s, i - arr_s + 1);
                if (arr.size() > 4) {
                    // ret_data 里的对象字段：book_name/book_id/author/word_count等
                    std::string out = "[";
                    bool first2 = true; int dep2 = 0; size_t os2 = std::string::npos;
                    for (size_t j = 0; j < arr.size(); ++j) {
                        if (arr[j]=='{') { if(dep2==0) os2=j; ++dep2; }
                        else if (arr[j]=='}') {
                            --dep2;
                            if (dep2==0 && os2!=std::string::npos) {
                                std::string obj = arr.substr(os2, j-os2+1);
                                std::string bid  = jfind_str(obj, {"book_id","bookId","id"});
                                std::string bname= jfind_str(obj, {"book_name","bookName","title","name"});
                                std::string auth = jfind_str(obj, {"author","author_name","authorName","pen_name"});
                                std::string desc = jfind_str(obj, {"description","abstract","intro","summary"});
                                int cnt = jfind_int(obj, {"chapter_count","chapterCount","total_chapter","serial_count"});
                                if (desc.size() > 200) desc = desc.substr(0, 200);
                                if (!bid.empty() && !bname.empty()) {
                                    if (!first2) out += ",";
                                    char buf[32]; snprintf(buf, sizeof(buf), "%d", cnt > 0 ? cnt : 0);
                                    out += "{\"book_id\":\"" + json_escape(bid)
                                         + "\",\"book_name\":\"" + json_escape(bname)
                                         + "\",\"author\":\"" + json_escape(auth)
                                         + "\",\"description\":\"" + json_escape(desc)
                                         + "\",\"chapter_count\":" + buf
                                         + ",\"finished\":null}";
                                    first2 = false;
                                }
                                os2 = std::string::npos;
                            }
                        }
                    }
                    out += "]";
                    if (out.size() > 3) return out;
                }
            }
        }
        if (body.find("book_name") != std::string::npos || body.find("bookName") != std::string::npos) break;
        body.clear();
    }
    if (body.empty()) return "[]";

    // 定位搜索结果数组（多种键名兼容）
    const std::vector<std::string> arr_keys = {
        "\"book_list\"", "\"books\"", "\"data\"", "\"items\"", "\"results\"", "\"list\""
    };
    std::string arr_text;
    for (const auto& ak : arr_keys) {
        size_t pos = body.find(ak);
        if (pos == std::string::npos) continue;
        size_t start = body.find('[', pos + ak.size());
        if (start == std::string::npos) continue;
        int d = 0; size_t i = start;
        for (; i < body.size(); ++i) {
            if (body[i] == '[') ++d;
            else if (body[i] == ']') { --d; if (d == 0) break; }
        }
        arr_text = body.substr(start, i - start + 1);
        if (!arr_text.empty() && arr_text.size() > 4) break;
    }
    if (arr_text.empty()) {
        // 顶层兜底
        size_t s = body.find('['), e = body.rfind(']');
        if (s != std::string::npos && e != std::string::npos && e > s)
            arr_text = body.substr(s, e - s + 1);
    }
    if (arr_text.empty()) return "[]";

    // 逐对象解析
    std::string out = "[";
    bool first = true;
    int depth = 0;
    size_t obj_start = std::string::npos;
    for (size_t i = 0; i < arr_text.size(); ++i) {
        if (arr_text[i] == '{') {
            if (depth == 0) obj_start = i;
            ++depth;
        } else if (arr_text[i] == '}') {
            --depth;
            if (depth == 0 && obj_start != std::string::npos) {
                std::string obj = arr_text.substr(obj_start, i - obj_start + 1);
                std::string book_id   = jfind_str(obj, {"book_id","bookId","id","novel_id"});
                std::string book_name = jfind_str(obj, {"book_name","bookName","title","novel_name","name"});
                std::string author    = jfind_str(obj, {"author","author_name","authorName","pen_name"});
                std::string desc      = jfind_str(obj, {"description","abstract","intro","summary","desc"});
                int  cnt              = jfind_int(obj, {"chapter_count","chapterCount","total_chapter","chapter_num"});
                bool fin_found = false;
                bool finished  = jfind_bool(obj, {"finished","is_finished","isFinished","serial_status"}, &fin_found);
                // serial_status: 0=连载, 1=完结
                if (!fin_found) {
                    int st = jfind_int(obj, {"serial_status","serialStatus","status"});
                    if (st == 1) { finished = true; fin_found = true; }
                    else if (st == 0) { finished = false; fin_found = true; }
                }
                if (book_id.empty() || book_name.empty()) { obj_start = std::string::npos; continue; }
                // 截断描述
                if (desc.size() > 200) desc = desc.substr(0, 200);
                std::string fin_str = fin_found ? (finished ? "true" : "false") : "null";
                char buf[32]; snprintf(buf, sizeof(buf), "%d", cnt);
                if (!first) out += ",";
                out += "{\"book_id\":\"" + json_escape(book_id)
                     + "\",\"book_name\":\"" + json_escape(book_name)
                     + "\",\"author\":\"" + json_escape(author)
                     + "\",\"description\":\"" + json_escape(desc)
                     + "\",\"chapter_count\":" + buf
                     + ",\"finished\":" + fin_str + "}";
                first = false;
                obj_start = std::string::npos;
            }
        }
    }
    out += "]";
    return out;
}

// ============================================================
//  JS 接口（全部返回 Promise）
// ============================================================

static JSValue js_search(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
    JSValue funcs[2];
    JSValue promise = JS_NewPromiseCapability(ctx, funcs);
    if (argc < 1) {
        JSValue err = JS_NewString(ctx, "search: 需要 keyword");
        JS_Call(ctx, funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);
        return promise;
    }
    const char* kw_c = JS_ToCString(ctx, argv[0]);
    std::string keyword = kw_c ? kw_c : "";
    if (kw_c) JS_FreeCString(ctx, kw_c);
    int page_index = 0;
    if (argc >= 2) {
        int32_t p = 0;
        JS_ToInt32(ctx, &p, argv[1]);
        page_index = (int)p;
    }

    JSValue resolve = JS_DupValue(ctx, funcs[0]);
    JSValue reject  = JS_DupValue(ctx, funcs[1]);
    JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);

    std::thread([ctx, resolve, reject, keyword, page_index]() {
        std::string payload = task_search(keyword, page_index);
        fq_push_ok(ctx, resolve, reject, payload);
    }).detach();

    return promise;
}

static JSValue js_get_book_info(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
    JSValue funcs[2];
    JSValue promise = JS_NewPromiseCapability(ctx, funcs);
    if (argc < 1) {
        JSValue err = JS_NewString(ctx, "getBookInfo: 需要 bookId");
        JS_Call(ctx, funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);
        return promise;
    }
    const char* id_c = JS_ToCString(ctx, argv[0]);
    std::string book_id = id_c ? id_c : "";
    if (id_c) JS_FreeCString(ctx, id_c);

    JSValue resolve = JS_DupValue(ctx, funcs[0]);
    JSValue reject  = JS_DupValue(ctx, funcs[1]);
    JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);

    std::thread([ctx, resolve, reject, book_id]() {
        std::string payload = task_get_book_info(book_id);
        if (payload.empty())
            fq_push_err(ctx, resolve, reject, "书籍信息获取失败");
        else
            fq_push_ok(ctx, resolve, reject, payload);
    }).detach();

    return promise;
}

static JSValue js_get_chapter_list(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
    JSValue funcs[2];
    JSValue promise = JS_NewPromiseCapability(ctx, funcs);
    if (argc < 1) {
        JSValue err = JS_NewString(ctx, "getChapterList: 需要 bookId");
        JS_Call(ctx, funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);
        return promise;
    }
    const char* id_c = JS_ToCString(ctx, argv[0]);
    std::string book_id = id_c ? id_c : "";
    if (id_c) JS_FreeCString(ctx, id_c);

    JSValue resolve = JS_DupValue(ctx, funcs[0]);
    JSValue reject  = JS_DupValue(ctx, funcs[1]);
    JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);

    std::thread([ctx, resolve, reject, book_id]() {
        std::string payload = task_get_chapter_list(book_id);
        fq_push_ok(ctx, resolve, reject, payload);
    }).detach();

    return promise;
}

static JSValue js_get_chapter_content(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
    JSValue funcs[2];
    JSValue promise = JS_NewPromiseCapability(ctx, funcs);
    if (argc < 2) {
        JSValue err = JS_NewString(ctx, "getChapterContent: 需要 itemId, endpoint");
        JS_Call(ctx, funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);
        return promise;
    }
    const char* id_c = JS_ToCString(ctx, argv[0]);
    const char* ep_c = JS_ToCString(ctx, argv[1]);
    std::string item_id  = id_c ? id_c : "";
    std::string endpoint = ep_c ? ep_c : "";
    if (id_c) JS_FreeCString(ctx, id_c);
    if (ep_c) JS_FreeCString(ctx, ep_c);

    if (endpoint.empty()) {
        JSValue err = JS_NewString(ctx, "ERR:未配置正文API地址");
        JS_Call(ctx, funcs[0], JS_UNDEFINED, 1, &err);   // resolve with error string
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);
        return promise;
    }

    JSValue resolve = JS_DupValue(ctx, funcs[0]);
    JSValue reject  = JS_DupValue(ctx, funcs[1]);
    JS_FreeValue(ctx, funcs[0]); JS_FreeValue(ctx, funcs[1]);

    std::thread([ctx, resolve, reject, item_id, endpoint]() {
        std::string content = task_get_chapter_content(item_id, endpoint);
        fq_push_ok(ctx, resolve, reject, content);
    }).detach();

    return promise;
}

// __update：在 setInterval 里调用，派发 Promise 回调到 JS 主线程
static JSValue js_fanqie_update(JSContext* ctx, JSValueConst, int, JSValueConst*) {
    std::lock_guard<std::mutex> lk(g_queue_mtx);
    while (!g_queue.empty()) {
        FanqieTaskResult r = g_queue.front(); g_queue.pop();

        if (r.success) {
            // 根据内容判断：JSON 对象/数组 → ParseJSON，纯文本直接 NewString
            const std::string& p = r.payload;
            bool is_json = !p.empty() && (p[0] == '{' || p[0] == '[');
            JSValue val;
            if (is_json)
                val = JS_ParseJSON(r.ctx, p.c_str(), p.size(), "<fanqie>");
            else
                val = JS_NewString(r.ctx, p.c_str());
            JS_Call(r.ctx, r.resolveFunc, JS_UNDEFINED, 1, &val);
            JS_FreeValue(r.ctx, val);
        } else {
            JSValue err = JS_NewString(r.ctx, r.payload.c_str());
            JS_Call(r.ctx, r.rejectFunc, JS_UNDEFINED, 1, &err);
            JS_FreeValue(r.ctx, err);
        }
        JS_FreeValue(r.ctx, r.resolveFunc);
        JS_FreeValue(r.ctx, r.rejectFunc);
    }
    return JS_UNDEFINED;
}

// ============================================================
//  模块注册
// ============================================================

JSValue FanqieBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JSContext* ctx = env->getContext();
    JSValue obj = JS_NewObject(ctx);

    JS_SetPropertyStr(ctx, obj, "search",
        JS_NewCFunction(ctx, js_search, "search", 2));
    JS_SetPropertyStr(ctx, obj, "getBookInfo",
        JS_NewCFunction(ctx, js_get_book_info, "getBookInfo", 1));
    JS_SetPropertyStr(ctx, obj, "getChapterList",
        JS_NewCFunction(ctx, js_get_chapter_list, "getChapterList", 1));
    JS_SetPropertyStr(ctx, obj, "getChapterContent",
        JS_NewCFunction(ctx, js_get_chapter_content, "getChapterContent", 2));
    JS_SetPropertyStr(ctx, obj, "__update",
        JS_NewCFunction(ctx, js_fanqie_update, "__update", 0));

    return obj;
}
