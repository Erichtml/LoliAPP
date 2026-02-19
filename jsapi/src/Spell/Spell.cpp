#include "Spell/Spell.h"
#include <fstream>
#include <sstream>
#include <vector>
#include <algorithm>
#include <iostream>
#include <cctype>

struct DictEntry {
    std::string pinyin;
    std::string t9;
    std::string word;
    int freq;
    size_t charCount;  // 【新增】汉字数量
};

class SpellEngine {
public:
    static SpellEngine& Instance() {
        static SpellEngine instance;
        return instance;
    }

    bool LoadDictionary(const std::string& path) {
        if (loaded) return true;
        
        std::ifstream file(path, std::ios::in | std::ios::binary);
        if (!file.is_open()) {
            lastError = "Failed to open: " + path;
            return false;
        }

        std::stringstream buffer;
        buffer << file.rdbuf();
        std::string content = buffer.str();
        file.close();

        // 跳过 UTF-8 BOM
        size_t start = 0;
        if (content.size() >= 3 && 
            (unsigned char)content[0] == 0xEF && 
            (unsigned char)content[1] == 0xBB && 
            (unsigned char)content[2] == 0xBF) {
            start = 3;
        }

        size_t pos = start;
        
        while (pos < content.size()) {
            size_t lineEnd = content.find('\n', pos);
            if (lineEnd == std::string::npos) lineEnd = content.size();
            
            std::string line = content.substr(pos, lineEnd - pos);
            pos = lineEnd + 1;
            
            if (!line.empty() && line.back() == '\r') {
                line.pop_back();
            }
            
            if (line.empty()) continue;
            if (line[0] == '#' || line[0] == '%') continue;
            
            size_t tab1 = line.find('\t');
            if (tab1 == std::string::npos) continue;
            
            std::string word = line.substr(0, tab1);
            
            size_t tab2 = line.find('\t', tab1 + 1);
            std::string pinyinPart;
            int freq = 0;
            
            if (tab2 != std::string::npos) {
                pinyinPart = line.substr(tab1 + 1, tab2 - tab1 - 1);
                std::string freqStr = line.substr(tab2 + 1);
                size_t freqEnd = freqStr.find_first_not_of("0123456789");
                if (freqEnd != 0) {
                    freq = std::atoi(freqStr.substr(0, freqEnd).c_str());
                }
            } else {
                pinyinPart = line.substr(tab1 + 1);
            }
            
            std::string fullPinyin;
            for (unsigned char c : pinyinPart) {
                if (c >= 'a' && c <= 'z') fullPinyin += c;
                else if (c >= 'A' && c <= 'Z') fullPinyin += (c + 32);
            }

            if (word.empty() || fullPinyin.empty()) continue;
            
            // 【新增】计算汉字数量
            size_t charCount = countChars(word);
            
            entries.push_back({fullPinyin, convertToT9(fullPinyin), word, freq, charCount});
            
            if (entries.size() == 1) {
                firstWord = word;
                firstPinyin = fullPinyin;
            }
        }
        
        // 不再在这里排序，搜索时动态排序
        loaded = true;
        lastError = "";
        return true;
    }

    std::vector<std::string> Search(const std::string& input, bool isT9, int limit = 50) {
        std::vector<std::string> results;
        
        if (!loaded) {
            LoadDictionary("asset/dict.yaml");
        }
        
        if (input.empty()) return results;
        
        std::string cleanInput;
        for (unsigned char c : input) {
            if (c >= 'a' && c <= 'z') cleanInput += c;
            else if (c >= 'A' && c <= 'Z') cleanInput += (c + 32);
            else if (c >= '0' && c <= '9') cleanInput += c;
        }
        
        if (cleanInput.empty()) return results;

        // 【修复2】尝试搜索，如果没有结果则回退
        std::string searchInput = cleanInput;
        while (!searchInput.empty()) {
            results = SearchInternal(searchInput, isT9, limit);
            if (!results.empty()) break;
            searchInput.pop_back();  // 去掉最后一个字符重试
        }
        
        return results;
    }
    
    std::string GetDebugInfo() {
        std::stringstream ss;
        ss << "Loaded:" << (loaded ? "Y" : "N");
        ss << " Count:" << entries.size();
        if (!lastError.empty()) {
            ss << " Err:" << lastError;
        }
        if (!firstWord.empty()) {
            ss << " First:[" << firstPinyin << "]";
        }
        return ss.str();
    }

private:
    SpellEngine() : loaded(false) {}
    
    std::vector<DictEntry> entries;
    bool loaded;
    std::string lastError;
    std::string firstWord;
    std::string firstPinyin;

    // 【新增】计算UTF-8字符串中的字符数量
    size_t countChars(const std::string& str) {
        size_t count = 0;
        for (size_t i = 0; i < str.size(); ) {
            unsigned char c = str[i];
            if ((c & 0x80) == 0) { i += 1; }
            else if ((c & 0xE0) == 0xC0) { i += 2; }
            else if ((c & 0xF0) == 0xE0) { i += 3; }
            else { i += 4; }
            count++;
        }
        return count;
    }

    // 【修复1】内部搜索函数，带智能排序
    std::vector<std::string> SearchInternal(const std::string& cleanInput, bool isT9, int limit) {
        // 匹配结果结构
        struct MatchResult {
            const DictEntry* entry;
            bool exactMatch;  // 拼音是否完全匹配
        };
        
        std::vector<MatchResult> matches;
        
        for (const auto& entry : entries) {
            const std::string& target = isT9 ? entry.t9 : entry.pinyin;
            
            if (target.length() >= cleanInput.length() &&
                target.compare(0, cleanInput.length(), cleanInput) == 0) {
                
                bool exact = (target.length() == cleanInput.length());
                matches.push_back({&entry, exact});
            }
        }
        
        // 【关键排序】
        // 1. 完全匹配优先（拼音长度正好等于输入）
        // 2. 字数少的优先（单字 > 双字 > 多字）
        // 3. 频率高的优先
        std::sort(matches.begin(), matches.end(), 
            [](const MatchResult& a, const MatchResult& b) {
                // 完全匹配优先
                if (a.exactMatch != b.exactMatch) {
                    return a.exactMatch > b.exactMatch;
                }
                // 字数少的优先
                if (a.entry->charCount != b.entry->charCount) {
                    return a.entry->charCount < b.entry->charCount;
                }
                // 频率高的优先
                return a.entry->freq > b.entry->freq;
            });
        
        std::vector<std::string> results;
        for (const auto& match : matches) {
            results.push_back(match.entry->word);
            if (static_cast<int>(results.size()) >= limit) break;
        }
        
        return results;
    }

    char charToDigit(char c) {
        if (c >= 'a' && c <= 'c') return '2';
        if (c >= 'd' && c <= 'f') return '3';
        if (c >= 'g' && c <= 'i') return '4';
        if (c >= 'j' && c <= 'l') return '5';
        if (c >= 'm' && c <= 'o') return '6';
        if (c >= 'p' && c <= 's') return '7';
        if (c >= 't' && c <= 'v') return '8';
        if (c >= 'w' && c <= 'z') return '9';
        return '0'; 
    }

    std::string convertToT9(const std::string& pinyin) {
        std::string res;
        res.reserve(pinyin.length());
        for (char c : pinyin) {
            res.push_back(charToDigit(c));
        }
        return res;
    }
};

// --- SpellBridge 实现保持不变 ---

void SpellBridge::init(JQUTIL_NS::JQFunctionInfo &info) {
    bool success = SpellEngine::Instance().LoadDictionary("/userdisk/My/dict.yaml");
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), success));
}

void SpellBridge::search(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewArray(ctx));
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    std::string key = cstr ? cstr : "";
    JS_FreeCString(ctx, cstr);

    std::vector<std::string> cands = SpellEngine::Instance().Search(key, false);

    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < cands.size(); i++) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, JS_NewString(ctx, cands[i].c_str()));
    }
    info.GetReturnValue().Set(arr);
}

void SpellBridge::searchT9(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewArray(ctx));
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    std::string key = cstr ? cstr : "";
    JS_FreeCString(ctx, cstr);

    std::vector<std::string> cands = SpellEngine::Instance().Search(key, true);

    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < cands.size(); i++) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, JS_NewString(ctx, cands[i].c_str()));
    }
    info.GetReturnValue().Set(arr);
}

void SpellBridge::debug(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    std::string debugInfo = SpellEngine::Instance().GetDebugInfo();
    info.GetReturnValue().Set(JS_NewString(ctx, debugInfo.c_str()));
}

JSValue SpellBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Spell");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new SpellBridge();
    });

    tpl->SetProtoMethod("init", &SpellBridge::init);
    tpl->SetProtoMethod("search", &SpellBridge::search);
    tpl->SetProtoMethod("searchT9", &SpellBridge::searchT9);
    tpl->SetProtoMethod("debug", &SpellBridge::debug);
    
    return tpl->CallConstructor();
}