#include "Spell/Spell.h"
#include "Spell/DictData.h"
#include "Spell/RimeResources.h"
#include <sstream>
#include <vector>
#include <algorithm>
#include <iostream>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <unordered_set>
#include <unordered_map>
#include <rime_api.h>
#include <experimental/filesystem>
#include <atomic>
#include <thread>
#include <mutex>
#include <cstring>
#include <dlfcn.h>
#include <sys/stat.h>
#include <unistd.h>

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

// 本地词库文件查找路径（按优先级）。
// /userdisk 为设备持久化分区：更新应用（替换 amr/.so）不会清除该目录，
// 因此大词库只需部署一次，安装包不再附带词库文件。
// 文件格式：TSV「词\t拼音\t词频」每行一条；'#'/'%' 开头为注释；
// 拼音中的空格/隔音符会被忽略（"ni hao" 与 "nihao" 等价）；
// 词频为可选整数（取前导数字）。Rime .dict.yaml 正文（"..." 之后）可直接使用。
// 文件缺失/为空/解析不出词条时回退内嵌词库，保证零配置首启可用。
static const char* kDictFilePaths[] = {
    "/userdisk/loliapp/spell/dict.txt",
    "/userdisk/loli/spell_dict.txt",
};

struct DictEntry {
    std::string pinyin;
    std::string t9;
    std::string word;
    int freq;
    size_t charCount;  // 汉字数量
};

// ---- Rime 引擎封装（内化到 Spell，不暴露给 JS 层）----
// 精简自 rimeKey/jsapi/src/RimeIme/RimeIme.cpp 的 RimeEngine，
// 去掉 session 管理，只提供 search(input, isT9) → 候选词列表。
namespace {
namespace rfs = std::experimental::filesystem;

constexpr const char* kRimeDataVersion = "wanxiang-pure-17.2.5+loli.1";
constexpr const char* kRimeFullSchema = "loli_wanxiang_pure";
constexpr const char* kRimeT9Schema = "loli_wanxiang_t9";

class RimeEngineWrapper {
public:
    static RimeEngineWrapper& Instance() {
        static RimeEngineWrapper instance;
        return instance;
    }

    void Start() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (started_ || ready_ || error_) return;
        started_ = true;
        worker_ = std::thread([this]() { Initialize(); });
    }

    bool IsReady() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return ready_;
    }

    bool HasError() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return error_;
    }

    std::string Status() const {
        std::lock_guard<std::mutex> lock(mutex_);
        if (ready_) return "ready";
        if (error_) return "error:" + errorCategory_;
        if (started_) return "starting";
        return "idle";
    }

    std::vector<std::string> Search(const std::string& input, bool isT9, int limit = 50) {
        std::vector<std::string> results;
        std::lock_guard<std::mutex> lock(mutex_);
        if (!ready_ || !api_) return results;
        if (input.empty()) return results;

        RimeSessionId session = api_->create_session();
        if (!session) return results;

        const char* schema = isT9 ? kRimeT9Schema : kRimeFullSchema;
        if (!api_->select_schema(session, schema)) {
            api_->destroy_session(session);
            return results;
        }

        // 用 set_input 一次性输入整个拼音串
        if (!api_->set_input || !api_->set_input(session, input.c_str())) {
            // 回退：逐字符模拟按键
            for (unsigned char c : input) {
                if (c >= 'a' && c <= 'z') api_->process_key(session, c, 0);
                else if (c >= '0' && c <= '9') api_->process_key(session, c, 0);
            }
        }

        RimeContext context = {};
        RIME_STRUCT_INIT(RimeContext, context);
        if (api_->get_context(session, &context)) {
            int count = std::max(0, std::min(limit, context.menu.num_candidates));
            for (int i = 0; i < count; ++i) {
                if (context.menu.candidates[i].text) {
                    results.push_back(context.menu.candidates[i].text);
                }
            }
            api_->free_context(&context);
        }

        api_->destroy_session(session);
        return results;
    }

    void Reload() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (worker_.joinable()) worker_.join();
            if (api_ && ready_) {
                api_->finalize();
                api_ = nullptr;
            }
            ready_ = false;
            error_ = false;
            started_ = false;
            errorCategory_.clear();
        }
        Start();
    }

    void Release() {
        cancelRequested_.store(true);
        std::thread joiner;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (worker_.joinable()) joiner = std::move(worker_);
        }
        if (joiner.joinable()) joiner.join();
        std::lock_guard<std::mutex> lock(mutex_);
        if (api_) {
            api_->finalize();
            api_ = nullptr;
        }
        ready_ = false;
        started_ = false;
        error_ = false;
    }

private:
    RimeEngineWrapper() = default;

    void Initialize() {
        std::string error;
        rfs::path slotRoot = ResolveSlotRoot(error);

        loli::rime::ResourcePaths resources;
        if (error.empty()) {
            bool prepared = loli::rime::PrepareBundledResources(
                slotRoot, kRimeDataVersion, cancelRequested_,
                [](const loli::rime::ResourceStatus& status) {
                    std::fprintf(stderr,
                        "[Spell/Rime] source=%s state=%s progress=%d\n",
                        status.source.c_str(), status.state.c_str(), status.progress);
                },
                &resources, &error);
            if (!prepared && error.empty()) error = "resource_unavailable";
        }

        rfs::path user = "/userdisk/loliapp/rime/user";
        rfs::path staging = "/userdisk/loliapp/rime/staging";
        std::error_code ec;
        if (error.empty()) {
            rfs::create_directories(user, ec);
            rfs::create_directories(staging, ec);
            ::chmod(user.c_str(), 0700);
            ::chmod(staging.c_str(), 0700);
        }

        RimeApi* api = nullptr;
        if (error.empty()) {
            api = rime_get_api();
            if (!api) error = "api_unavailable";
        }
        if (error.empty()) {
            RimeTraits traits = {};
            RIME_STRUCT_INIT(RimeTraits, traits);
            std::string sharedStr = resources.shared.string();
            std::string prebuiltStr = resources.prebuilt.string();
            std::string userStr = user.string();
            std::string stagingStr = staging.string();
            traits.shared_data_dir = sharedStr.c_str();
            traits.prebuilt_data_dir = prebuiltStr.c_str();
            traits.user_data_dir = userStr.c_str();
            traits.staging_dir = stagingStr.c_str();
            traits.distribution_name = "LoliAPP";
            traits.distribution_code_name = "LoliAPP";
            traits.distribution_version = "1.12.117";
            traits.app_name = "rime.loliapp";
            traits.min_log_level = 3;
            traits.log_dir = "";
            api->setup(&traits);
            api->initialize(&traits);
            RimeSessionId probe = api->create_session();
            if (!probe || !api->select_schema(probe, kRimeFullSchema)) error = "schema_unavailable";
            if (probe) api->destroy_session(probe);
            if (!error.empty()) api->finalize();
        }

        std::lock_guard<std::mutex> lock(mutex_);
        if (error.empty()) {
            api_ = api;
            ready_ = true;
        } else {
            api_ = nullptr;
            error_ = true;
            errorCategory_ = error;
        }
        started_ = false;
    }

    rfs::path ResolveSlotRoot(std::string& error) const {
        Dl_info info = {};
        if (!dladdr(reinterpret_cast<void*>(rime_get_api), &info) || !info.dli_fname) {
            error = "slot_path";
            return {};
        }
        rfs::path library = rfs::absolute(info.dli_fname);
        std::error_code ec;
        if (rfs::is_symlink(library, ec)) {
            rfs::path resolved = rfs::read_symlink(library, ec);
            if (!resolved.empty()) library = resolved;
        }
        rfs::path root = library.parent_path().parent_path();
        if (root.empty()) error = "slot_path";
        return root;
    }

    mutable std::mutex mutex_;
    std::atomic<bool> cancelRequested_{false};
    bool started_ = false;
    bool ready_ = false;
    bool error_ = false;
    std::string errorCategory_;
    RimeApi* api_ = nullptr;
    std::thread worker_;
};
}  // namespace

class SpellEngine {
public:
    static SpellEngine& Instance() {
        static SpellEngine instance;
        return instance;
    }

    bool LoadDictionary() {
        if (loaded) return true;
        entries.clear();
        dictSource_ = "embedded";

        // 1) 优先从本地文件导入词库（与安装包解耦）
        for (const char* path : kDictFilePaths) {
            std::ifstream f(path, std::ios::binary | std::ios::ate);
            if (!f.is_open()) continue;
            std::streamoff sz = f.tellg();
            if (sz < 64) continue;  // 空文件/损坏文件不采用
            f.seekg(0, std::ios::beg);
            std::string data((size_t)sz, '\0');
            if (!f.read(&data[0], sz)) continue;
            size_t before = entries.size();
            ParseDictionary(data);
            if (entries.size() > before) {
                dictSource_ = path;
                break;
            }
            // 解析不出词条：继续尝试下一个来源
        }

        // 2) 回退内嵌词库
        if (dictSource_ == "embedded") {
            ParseDictionary(std::string(kSpellDictData));
        }

        BuildIndexes();
        loaded = entries.size() > 0;
        lastError = loaded ? "" : "no entries";
        // 词库加载后异步启动 Rime 引擎（万象词库）
        RimeEngineWrapper::Instance().Start();
        return loaded;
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

        // 优先使用 Rime 引擎（万象词库），未就绪或无结果时回退内嵌词库
        if (RimeEngineWrapper::Instance().IsReady()) {
            results = RimeEngineWrapper::Instance().Search(cleanInput, isT9, limit);
            if (!results.empty()) return results;
        }

        // 回退：完整前缀 → 词级组合 → 去尾字符重试
        std::string searchInput = cleanInput;
        while (!searchInput.empty()) {
            results = SearchInternal(searchInput, isT9, limit);
            if (!results.empty()) break;
            if (!isT9) {
                results = SearchSegmented(searchInput, limit);
                if (!results.empty()) break;
            }
            searchInput.pop_back();
        }

        return results;
    }

    std::string GetDebugInfo() {
        std::stringstream ss;
        ss << "Loaded:" << (loaded ? "Y" : "N");
        ss << " Count:" << entries.size();
        ss << " Source:" << dictSource_;
        ss << " WordKeys:" << wordByPinyin_.size();
        ss << " Rime:" << RimeEngineWrapper::Instance().Status();
        if (!lastError.empty()) {
            ss << " Err:" << lastError;
        }
        if (!firstWord.empty()) {
            ss << " First:[" << firstPinyin << "]";
        }
        return ss.str();
    }

    // 把当前词库导出为 TSV 文件。用于首次部署：在设备上把内嵌词库引导成
    // 本地词库文件（或备份当前词库），之后直接替换该文件即可更新词库，
    // 无需重新打包安装包。
    bool DumpToFile(const std::string& path, size_t* count) {
        if (!loaded && !LoadDictionary()) return false;
        if (path.empty()) return false;
        std::ofstream f(path, std::ios::binary | std::ios::trunc);
        if (!f.is_open()) return false;
        for (const auto& e : entries) {
            f << e.word << '\t' << e.pinyin << '\t' << e.freq << '\n';
            if (!f.good()) { f.close(); return false; }
        }
        f.flush();
        if (count) *count = entries.size();
        return f.good();
    }

    // 丢弃当前词库并重新加载。本地词库文件被替换（如启动时自动下载新版）
    // 后调用；JS 单线程调用，与 search 无并发问题。
    bool Reload() {
        loaded = false;
        entries.clear();
        validSet_.clear();
        singleCharBest_.clear();
        // 重启 Rime 引擎（词库可能已更新）
        RimeEngineWrapper::Instance().Reload();
        return LoadDictionary();
    }

private:
    SpellEngine() : loaded(false) {}

    std::vector<DictEntry> entries;
    bool loaded;
    std::string lastError;
    std::string dictSource_;
    std::string firstWord;
    std::string firstPinyin;

    // ---- 索引（参考 Rime Prism/Table 的思路，用排序数组 + 哈希替代全表扫描）----
    std::vector<uint32_t> sortedByPinyin_;  // 按拼音排序的条目下标（前缀二分）
    std::vector<uint32_t> sortedByT9_;      // 按 T9 串排序的条目下标（前缀二分）
    // 完整拼音 → 该拼音下词频最高的多字整词下标，供词级 DP 整词查找
    std::unordered_map<std::string, uint32_t> wordByPinyin_;

    // 拼音集合与单字索引（用于切分组合搜索）
    std::unordered_set<std::string> validSet_;
    std::unordered_map<std::string, const DictEntry*> singleCharBest_;

    void ParseDictionary(const std::string& content) {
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

            size_t charCount = countChars(word);

            entries.push_back({fullPinyin, convertToT9(fullPinyin), word, freq, charCount});

            if (entries.size() == 1) {
                firstWord = word;
                firstPinyin = fullPinyin;
            }
        }
    }

    void BuildIndexes() {
        EnsurePinyinData();

        sortedByPinyin_.clear();
        sortedByT9_.clear();
        wordByPinyin_.clear();
        sortedByPinyin_.reserve(entries.size());
        sortedByT9_.reserve(entries.size());

        for (uint32_t i = 0; i < (uint32_t)entries.size(); i++) {
            sortedByPinyin_.push_back(i);
            sortedByT9_.push_back(i);
            const DictEntry& e = entries[i];
            if (e.charCount >= 2) {
                // 每个拼音只保留词频最高的整词（词级 DP 每段只用最优词条）
                auto it = wordByPinyin_.find(e.pinyin);
                if (it == wordByPinyin_.end() || e.freq > entries[it->second].freq) {
                    wordByPinyin_[e.pinyin] = i;
                }
            }
        }

        std::sort(sortedByPinyin_.begin(), sortedByPinyin_.end(),
            [this](uint32_t a, uint32_t b) { return entries[a].pinyin < entries[b].pinyin; });
        std::sort(sortedByT9_.begin(), sortedByT9_.end(),
            [this](uint32_t a, uint32_t b) { return entries[a].t9 < entries[b].t9; });
    }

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

    // 计算 UTF-8 字符串中的字符数量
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

    // 前缀匹配搜索（排序数组 + 二分定位前缀区间，替代旧版全表线性扫描）。
    // 排序规则与旧版一致：完全匹配 > 字数少 > 词频高。
    std::vector<std::string> SearchInternal(const std::string& cleanInput, bool isT9, int limit) {
        struct MatchResult {
            const DictEntry* entry;
            bool exactMatch;
        };
        std::vector<MatchResult> matches;

        const std::vector<uint32_t>& sorted = isT9 ? sortedByT9_ : sortedByPinyin_;
        if (!sorted.empty() && !cleanInput.empty()) {
            auto keyOf = [this, isT9](uint32_t idx) -> const std::string& {
                return isT9 ? entries[idx].t9 : entries[idx].pinyin;
            };
            // 所有以 cleanInput 为前缀的键 ∈ [lo, hi)：
            // 下界 = 第一个 >= cleanInput 的键；上界 = 第一个 >= 末字符+1 的键
            // （键仅含 [a-z0-9]，末字符 +1 即为开边界）
            auto lo = std::lower_bound(sorted.begin(), sorted.end(), cleanInput,
                [&](uint32_t idx, const std::string& q) { return keyOf(idx) < q; });
            std::string upperKey = cleanInput;
            upperKey.back() = (char)(upperKey.back() + 1);
            auto hi = std::lower_bound(sorted.begin(), sorted.end(), upperKey,
                [&](uint32_t idx, const std::string& q) { return keyOf(idx) < q; });

            matches.reserve((size_t)std::min<size_t>(
                (size_t)std::distance(lo, hi), (size_t)256));
            for (auto it = lo; it != hi; ++it) {
                const DictEntry& e = entries[*it];
                matches.push_back({&e, keyOf(*it).size() == cleanInput.size()});
            }
        }

        auto rankLess = [](const MatchResult& a, const MatchResult& b) {
            // 完全匹配优先
            if (a.exactMatch != b.exactMatch) {
                return a.exactMatch;
            }
            // 字数少的优先
            if (a.entry->charCount != b.entry->charCount) {
                return a.entry->charCount < b.entry->charCount;
            }
            // 频率高的优先
            return a.entry->freq > b.entry->freq;
        };

        size_t k = (size_t)limit < matches.size() ? (size_t)limit : matches.size();
        std::partial_sort(matches.begin(), matches.begin() + (std::ptrdiff_t)k, matches.end(), rankLess);

        std::vector<std::string> results;
        for (size_t i = 0; i < k; i++) {
            results.push_back(matches[i].entry->word);
        }
        return results;
    }

    // ---- 词级组合搜索（参考 Rime script_translator 的词图思路）----

    // 对一种音节切分求最优覆盖串：连续音节段优先用词典中的多字整词覆盖
    // （整词拼音精确匹配），剩余单音节用最高频单字兜底。
    // 路径择优：整词覆盖的音节数最多者优先；并列时 Σlog2(词频+2) 大者优先。
    // （旧版只会逐音节拼最高频单字，如 "geiwo" → "给我" 靠词典前缀命中，
    //  而 "woyaochi" 这类无整词前缀的输入只能得到单字拼接。）
    struct WordDpNode {
        bool valid = false;
        int uncovered = 0;               // 未被整词覆盖的音节数
        double score = 0.0;              // Σlog2(freq+2)
        const DictEntry* choice = nullptr;
        size_t fromSyl = 0;
    };

    std::string SearchSegmentedBest(const std::string& input, const std::vector<std::string>& segs) {
        size_t n = segs.size();
        std::vector<size_t> pre(n + 1, 0);
        for (size_t i = 0; i < n; i++) pre[i + 1] = pre[i] + segs[i].size();

        std::vector<WordDpNode> dp(n + 1);
        dp[0].valid = true;
        auto better = [](const WordDpNode& a, const WordDpNode& b) {
            if (!b.valid) return true;
            if (a.uncovered != b.uncovered) return a.uncovered < b.uncovered;
            return a.score > b.score;
        };

        for (size_t j = 1; j <= n; j++) {
            for (size_t i = j; i >= 1; i--) {
                if (!dp[i - 1].valid) continue;
                std::string span = input.substr(pre[i - 1], pre[j] - pre[i - 1]);

                // a) 词典整词（可跨多个音节）
                auto wit = wordByPinyin_.find(span);
                if (wit != wordByPinyin_.end()) {
                    const DictEntry* e = &entries[wit->second];
                    WordDpNode cand;
                    cand.valid = true;
                    cand.uncovered = dp[i - 1].uncovered;
                    cand.score = dp[i - 1].score + std::log2((double)e->freq + 2.0);
                    cand.choice = e;
                    cand.fromSyl = i - 1;
                    if (better(cand, dp[j])) dp[j] = cand;
                }

                // b) 单音节：最高频单字兜底
                if (j == i) {
                    auto cit = singleCharBest_.find(span);
                    if (cit != singleCharBest_.end() && cit->second) {
                        const DictEntry* e = cit->second;
                        WordDpNode cand;
                        cand.valid = true;
                        cand.uncovered = dp[i - 1].uncovered + 1;
                        cand.score = dp[i - 1].score + std::log2((double)e->freq + 2.0);
                        cand.choice = e;
                        cand.fromSyl = i - 1;
                        if (better(cand, dp[j])) dp[j] = cand;
                    }
                }
            }
        }

        if (!dp[n].valid) return "";

        std::string out;
        size_t j = n;
        while (j > 0) {
            const WordDpNode& node = dp[j];
            if (!node.choice) return "";
            out.insert(0, node.choice->word);
            j = node.fromSyl;
        }
        return out;
    }

    // DP 音节切分 + 词级组合：每种切分产出一条最优覆盖候选
    std::vector<std::string> SearchSegmented(const std::string& input, int limit) {
        EnsurePinyinData();
        int n = (int)input.size();
        if (n < 2) return {};

        // dp[i] 记录从起点切分到 i 的音节组合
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
            std::string combined = SearchSegmentedBest(input, segs);
            if (!combined.empty() && seen.count(combined) == 0) {
                seen.insert(combined);
                out.push_back(combined);
            }
        }
        return out;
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

// --- SpellBridge 桥接层 ---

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

// reload()：丢弃当前词库并重新加载（本地词库文件更新后调用），返回是否成功
void SpellBridge::reload(JQUTIL_NS::JQFunctionInfo &info) {
    bool success = SpellEngine::Instance().Reload();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), success));
}

// dumpDict(path)：把当前已加载词库导出为 TSV 文件，返回写入条数，失败返回 -1。
// 用途：在设备上把内嵌词库引导为本地词库文件（之后可离线替换/扩充，
// 安装包更新不再附带词库）。
void SpellBridge::dumpDict(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewInt32(ctx, -1));
        return;
    }
    const char* cstr = JS_ToCString(ctx, info[0]);
    std::string path = cstr ? cstr : "";
    JS_FreeCString(ctx, cstr);

    size_t count = 0;
    bool ok = SpellEngine::Instance().DumpToFile(path, &count);
    info.GetReturnValue().Set(JS_NewInt32(ctx, ok ? (int32_t)count : -1));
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
    tpl->SetProtoMethod("dumpDict", &SpellBridge::dumpDict);
    tpl->SetProtoMethod("reload", &SpellBridge::reload);

    return tpl->CallConstructor();
}
