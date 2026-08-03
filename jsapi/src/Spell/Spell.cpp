#include "Spell/Spell.h"
#include "Spell/DictData.h"
#include <sstream>
#include <vector>
#include <algorithm>
#include <iostream>
#include <cctype>
#include <unordered_set>
#include <unordered_map>

// 标准拼音集合（用于输入串切分），来源: spell/ime.js 的 PY 键
static const char* kValidPinyins[] = {
    "a","ai","an","ang","ao","ba","bai","ban","bang","bao","bei","ben","beng","bi",
    "bian","biao","bie","bin","bing","bo","bu","ca","cai","can","cang","cao","ce",
    "cen","ceng","cha","chai","chan","chang","chao","che","chen","cheng","chi",
    "chong","chou","chu","chuai","chuan","chuang","chui","chun","chuo","ci","cong",
    "cou","cu","cuan","cui","cun","cuo","da","dai","dan","dang","dao","de","dei",
    "den","deng","di","dian","diao","die","ding","diu","dong","dou","du","duan",
    "dui","dun","duo","e","ei","en","eng","er","fa","fan","fang","fei","fen","feng",
    "fo","fou","fu","ga","gai","gan","gang","gao","ge","gei","gen","geng","gong",
    "gou","gu","gua","guai","guan","guang","gui","gun","guo","ha","hai","han","hang",
    "hao","he","hei","hen","heng","hong","hou","hu","hua","huai","huan","huang",
    "hui","hun","huo","ji","jia","jian","jiang","jiao","jie","jin","jing","jiong",
    "jiu","ju","juan","jue","jun","ka","kai","kan","kang","kao","ke","ken","keng",
    "kong","kou","ku","kua","kuai","kuan","kuang","kui","kun","kuo","la","lai","lan",
    "lang","lao","le","lei","leng","li","lia","lian","liang","liao","lie","lin",
    "ling","liu","long","lou","lu","lv","luan","lve","lun","luo","ma","mai","man",
    "mang","mao","me","mei","men","meng","mi","mian","miao","mie","min","ming","miu",
    "mo","mou","mu","na","nai","nan","nang","nao","ne","nei","nen","neng","ni",
    "nian","niang","niao","nie","nin","ning","niu","nong","nou","nu","nv","nuan",
    "nve","nuo","o","ou","pa","pai","pan","pang","pao","pei","pen","peng","pi",
    "pian","piao","pie","pin","ping","po","pou","pu","qi","qia","qian","qiang",
    "qiao","qie","qin","qing","qiong","qiu","qu","quan","que","qun","ran","rang",
    "rao","re","ren","reng","ri","rong","rou","ru","ruan","rui","run","ruo","sa",
    "sai","san","sang","sao","se","sen","seng","sha","shai","shan","shang","shao",
    "she","shei","shen","sheng","shi","shou","shu","shua","shuai","shuan","shuang",
    "shui","shun","shuo","si","song","sou","su","suan","sui","sun","suo","ta","tai",
    "tan","tang","tao","te","teng","ti","tian","tiao","tie","ting","tong","tou",
    "tu","tuan","tui","tun","tuo","wa","wai","wan","wang","wei","wen","weng","wo",
    "wu","xi","xia","xian","xiang","xiao","xie","xin","xing","xiong","xiu","xu",
    "xuan","xue","xun","ya","yan","yang","yao","ye","yi","yin","ying","yo","yong",
    "you","yu","yuan","yue","yun","za","zai","zan","zang","zao","ze","zei","zen",
    "zeng","zha","zhai","zhan","zhang","zhao","zhe","zhei","zhen","zheng","zhi",
    "zhong","zhou","zhu","zhua","zhuai","zhuan","zhuang","zhui","zhun","zhuo","zi",
    "zong","zou","zu","zuan","zui","zun","zuo"
};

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

    bool LoadDictionary() {
        if (loaded) return true;
        std::string content = kSpellDictData;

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
            LoadDictionary();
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
            // 【新增】前缀匹配无结果时，尝试按拼音切分组合（如 "wode" 切为 wo+de）
            if (!isT9) {
                results = SearchSegmented(searchInput, limit);
                if (!results.empty()) break;
            }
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

    // 【新增】拼音集合与单字索引（用于切分组合搜索）
    std::unordered_set<std::string> validSet_;
    std::unordered_map<std::string, const DictEntry*> singleCharBest_;

    void EnsurePinyinData() {
        if (!validSet_.empty()) return;
        size_t n = sizeof(kValidPinyins) / sizeof(kValidPinyins[0]);
        for (size_t i = 0; i < n; i++) {
            validSet_.insert(kValidPinyins[i]);
        }
        for (const auto& e : entries) {
            if (e.charCount == 1) {
                auto it = singleCharBest_.find(e.pinyin);
                if (it == singleCharBest_.end() || e.freq > it->second->freq) {
                    singleCharBest_[e.pinyin] = &e;
                }
            }
        }
    }

    // 【新增】DP 拼音切分组合：输入串切分为多个合法拼音，逐音节取最高频单字拼接
    std::vector<std::string> SearchSegmented(const std::string& input, int limit) {
        EnsurePinyinData();
        int n = (int)input.size();
        if (n < 2) return {};

        // dp[i] 记录从起点切分到 i 的所有音节组合
        std::vector<std::vector<std::vector<std::string> > > dp(n + 1);
        dp[0].push_back({});
        for (int i = 0; i < n; i++) {
            if (dp[i].empty()) continue;
            int maxJ = std::min(i + 6, n);
            for (int j = i + 1; j <= maxJ; j++) {
                std::string sub = input.substr(i, j - i);
                if (validSet_.count(sub) == 0) continue;
                for (size_t si = 0; si < dp[i].size() && dp[j].size() < 40; si++) {
                    std::vector<std::string> nsegs = dp[i][si];
                    nsegs.push_back(sub);
                    dp[j].push_back(nsegs);
                }
            }
        }
        if (dp[n].empty()) return {};

        std::vector<std::string> out;
        std::unordered_set<std::string> seen;
        for (size_t si = 0; si < dp[n].size() && (int)out.size() < limit; si++) {
            const std::vector<std::string>& segs = dp[n][si];
            if (segs.size() < 2) continue;  // 单音节交给前缀匹配处理
            std::string combined;
            bool ok = true;
            for (size_t k = 0; k < segs.size(); k++) {
                auto it = singleCharBest_.find(segs[k]);
                if (it == singleCharBest_.end()) { ok = false; break; }
                combined += it->second->word;
            }
            if (ok && !combined.empty() && seen.count(combined) == 0) {
                seen.insert(combined);
                out.push_back(combined);
            }
        }
        return out;
    }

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
    bool success = SpellEngine::Instance().LoadDictionary();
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
