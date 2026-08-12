#include "RimeIme/RimeIme.h"

#include <rime_api.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <dlfcn.h>
#include <fcntl.h>
#include <filesystem>
#include <fstream>
#include <map>
#include <mutex>
#include <random>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>
#include <array>
#include <sys/stat.h>
#include <unistd.h>

namespace fs = std::filesystem;

namespace {

constexpr const char* kDataVersion = "wanxiang-pure-17.2.5+loli.1";
constexpr const char* kFullSchema = "loli_wanxiang_pure";
constexpr const char* kT9Schema = "loli_wanxiang_t9";

enum class EngineState { Idle, Starting, Ready, Error };

struct SessionRecord {
    RimeSessionId nativeId = 0;
    std::string schema;
};

std::string stateName(EngineState state) {
    switch (state) {
        case EngineState::Starting: return "starting";
        case EngineState::Ready: return "ready";
        case EngineState::Error: return "error";
        default: return "idle";
    }
}

std::string jsString(JSContext* ctx, JSValueConst value) {
    if (!JS_IsString(value)) return {};
    const char* raw = JS_ToCString(ctx, value);
    std::string result = raw ? raw : "";
    if (raw) JS_FreeCString(ctx, raw);
    return result;
}

std::string objectString(JSContext* ctx, JSValueConst object, const char* key) {
    if (!JS_IsObject(object)) return {};
    JSValue value = JS_GetPropertyStr(ctx, object, key);
    std::string result = jsString(ctx, value);
    JS_FreeValue(ctx, value);
    return result;
}

int objectInt(JSContext* ctx, JSValueConst object, const char* key, int fallback) {
    if (!JS_IsObject(object)) return fallback;
    JSValue value = JS_GetPropertyStr(ctx, object, key);
    int32_t result = fallback;
    if (JS_IsNumber(value)) JS_ToInt32(ctx, &result, value);
    JS_FreeValue(ctx, value);
    return result;
}

void setString(JSContext* ctx, JSValue object, const char* key, const std::string& value) {
    JS_SetPropertyStr(ctx, object, key, JS_NewStringLen(ctx, value.data(), value.size()));
}

void setBool(JSContext* ctx, JSValue object, const char* key, bool value) {
    JS_SetPropertyStr(ctx, object, key, JS_NewBool(ctx, value));
}

void setInt(JSContext* ctx, JSValue object, const char* key, int value) {
    JS_SetPropertyStr(ctx, object, key, JS_NewInt32(ctx, value));
}

class Sha256 {
public:
    Sha256() { Reset(); }
    void Update(const unsigned char* data, size_t length) {
        total_ += length;
        while (length) {
            size_t take = std::min(length, block_.size() - used_);
            std::memcpy(block_.data() + used_, data, take);
            used_ += take; data += take; length -= take;
            if (used_ == block_.size()) { Transform(block_.data()); used_ = 0; }
        }
    }
    std::string Finish() {
        uint64_t bitLength = static_cast<uint64_t>(total_) * 8;
        block_[used_++] = 0x80;
        if (used_ > 56) {
            std::fill(block_.begin() + used_, block_.end(), 0);
            Transform(block_.data()); used_ = 0;
        }
        std::fill(block_.begin() + used_, block_.begin() + 56, 0);
        for (int i = 0; i < 8; ++i) block_[63 - i] = static_cast<unsigned char>(bitLength >> (i * 8));
        Transform(block_.data());
        static const char* digits = "0123456789abcdef";
        std::string out; out.reserve(64);
        for (uint32_t word : state_) {
            for (int shift = 28; shift >= 0; shift -= 4) out.push_back(digits[(word >> shift) & 15]);
        }
        return out;
    }
private:
    static uint32_t Rotate(uint32_t x, int n) { return (x >> n) | (x << (32 - n)); }
    void Reset() {
        state_ = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
        used_ = total_ = 0;
    }
    void Transform(const unsigned char* input) {
        static const uint32_t constants[64] = {
            0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
            0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
            0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
            0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
            0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
            0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
            0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
            0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
        uint32_t words[64] = {};
        for (int i = 0; i < 16; ++i)
            words[i] = (uint32_t(input[i*4]) << 24) | (uint32_t(input[i*4+1]) << 16) |
                       (uint32_t(input[i*4+2]) << 8) | uint32_t(input[i*4+3]);
        for (int i = 16; i < 64; ++i) {
            uint32_t s0 = Rotate(words[i-15],7) ^ Rotate(words[i-15],18) ^ (words[i-15] >> 3);
            uint32_t s1 = Rotate(words[i-2],17) ^ Rotate(words[i-2],19) ^ (words[i-2] >> 10);
            words[i] = words[i-16] + s0 + words[i-7] + s1;
        }
        uint32_t a=state_[0],b=state_[1],c=state_[2],d=state_[3],e=state_[4],f=state_[5],g=state_[6],h=state_[7];
        for (int i = 0; i < 64; ++i) {
            uint32_t s1=Rotate(e,6)^Rotate(e,11)^Rotate(e,25), ch=(e&f)^((~e)&g);
            uint32_t temp1=h+s1+ch+constants[i]+words[i];
            uint32_t s0=Rotate(a,2)^Rotate(a,13)^Rotate(a,22), maj=(a&b)^(a&c)^(b&c);
            uint32_t temp2=s0+maj;
            h=g; g=f; f=e; e=d+temp1; d=c; c=b; b=a; a=temp1+temp2;
        }
        state_[0]+=a; state_[1]+=b; state_[2]+=c; state_[3]+=d;
        state_[4]+=e; state_[5]+=f; state_[6]+=g; state_[7]+=h;
    }
    std::array<uint32_t,8> state_{};
    std::array<unsigned char,64> block_{};
    size_t used_ = 0, total_ = 0;
};

std::string fileSha256(const fs::path& path) {
    std::ifstream input(path, std::ios::binary);
    if (!input) return {};
    Sha256 hash;
    std::array<unsigned char, 64 * 1024> buffer{};
    while (input) {
        input.read(reinterpret_cast<char*>(buffer.data()), buffer.size());
        std::streamsize count = input.gcount();
        if (count > 0) hash.Update(buffer.data(), static_cast<size_t>(count));
    }
    return hash.Finish();
}

bool isHanWord(const std::string& text) {
    if (text.empty() || text.size() > 96) return false;
    for (size_t i = 0; i < text.size();) {
        unsigned char c = static_cast<unsigned char>(text[i]);
        if (c < 0x80) return false;
        size_t n = c < 0xE0 ? 2 : (c < 0xF0 ? 3 : 4);
        if (i + n > text.size()) return false;
        for (size_t j = 1; j < n; ++j) {
            if ((static_cast<unsigned char>(text[i + j]) & 0xC0) != 0x80) return false;
        }
        i += n;
    }
    return true;
}

bool isPinyinCode(const std::string& code) {
    if (code.empty() || code.size() > 128) return false;
    for (char c : code) {
        if (!((c >= 'a' && c <= 'z') || c == '\'' || c == ' ')) return false;
    }
    return true;
}

std::string makeOpaqueId() {
    unsigned char bytes[16] = {};
    int fd = ::open("/dev/urandom", O_RDONLY | O_CLOEXEC);
    ssize_t count = fd >= 0 ? ::read(fd, bytes, sizeof(bytes)) : -1;
    if (fd >= 0) ::close(fd);
    if (count != static_cast<ssize_t>(sizeof(bytes))) {
        std::random_device rd;
        for (auto& byte : bytes) byte = static_cast<unsigned char>(rd());
    }
    static const char* hex = "0123456789abcdef";
    std::string id;
    id.reserve(sizeof(bytes) * 2);
    for (unsigned char byte : bytes) {
        id.push_back(hex[byte >> 4]);
        id.push_back(hex[byte & 15]);
    }
    return id;
}

class RimeEngine {
public:
    static RimeEngine& Instance() {
        static RimeEngine engine;
        return engine;
    }

    void Start() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ == EngineState::Starting || state_ == EngineState::Ready) return;
        if (worker_.joinable()) worker_.join();
        errorCategory_.clear();
        state_ = EngineState::Starting;
        worker_ = std::thread([this]() { Initialize(); });
    }

    EngineState State() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return state_;
    }

    std::string ErrorCategory() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return errorCategory_;
    }

    int ActiveSessions() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return static_cast<int>(sessions_.size());
    }

    bool CreateSession(const std::string& kind, std::string* opaqueId, std::string* error) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ != EngineState::Ready || !api_) {
            if (error) *error = state_ == EngineState::Starting ? "starting" : "engine_unavailable";
            return false;
        }
        RimeSessionId id = api_->create_session();
        const char* schema = kind == "t9" ? kT9Schema : kFullSchema;
        if (!id || !api_->select_schema(id, schema)) {
            if (id) api_->destroy_session(id);
            if (error) *error = "schema_unavailable";
            return false;
        }
        std::string token;
        do token = makeOpaqueId(); while (sessions_.count(token));
        sessions_[token] = {id, kind == "t9" ? "t9" : "full"};
        if (opaqueId) *opaqueId = token;
        return true;
    }

    JSValue StateObject(JSContext* ctx, const std::string& token, bool handled,
                        const std::string& forcedError = {}) {
        std::lock_guard<std::mutex> lock(mutex_);
        return StateObjectLocked(ctx, token, handled, forcedError);
    }

    JSValue ProcessKey(JSContext* ctx, const std::string& token, int keyCode, int modifiers) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it)) return StateObjectLocked(ctx, token, false, "invalid_session");
        bool handled = api_->process_key(it->second.nativeId, keyCode, modifiers);
        return StateObjectLocked(ctx, token, handled, {});
    }

    JSValue SelectCandidate(JSContext* ctx, const std::string& token, int index) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it) || index < 0 || index >= 20)
            return StateObjectLocked(ctx, token, false, "invalid_candidate");
        bool handled = api_->select_candidate_on_current_page
            ? api_->select_candidate_on_current_page(it->second.nativeId, static_cast<size_t>(index))
            : api_->select_candidate(it->second.nativeId, static_cast<size_t>(index));
        return StateObjectLocked(ctx, token, handled, handled ? "" : "candidate_rejected");
    }

    JSValue ChangePage(JSContext* ctx, const std::string& token, bool backward) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it)) return StateObjectLocked(ctx, token, false, "invalid_session");
        bool handled = api_->change_page && api_->change_page(it->second.nativeId, backward);
        return StateObjectLocked(ctx, token, handled, handled ? "" : "page_boundary");
    }

    JSValue ClearComposition(JSContext* ctx, const std::string& token) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it)) return StateObjectLocked(ctx, token, false, "invalid_session");
        api_->clear_composition(it->second.nativeId);
        return StateObjectLocked(ctx, token, true, {});
    }

    bool DestroySession(const std::string& token) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (it == sessions_.end()) return false;
        bool ok = api_ && api_->destroy_session(it->second.nativeId);
        sessions_.erase(it);
        return ok;
    }

    bool Sync() {
        std::lock_guard<std::mutex> lock(mutex_);
        return state_ == EngineState::Ready && api_ && api_->sync_user_data();
    }

    struct ImportResult { bool ok = false; int imported = 0; int skipped = 0; bool already = false; };

    ImportResult ImportLegacy(const std::string& migrationId,
                              const std::vector<std::tuple<std::string, std::string, int>>& entries) {
        std::lock_guard<std::mutex> lock(mutex_);
        ImportResult result;
        if (state_ != EngineState::Ready || !api_ || migrationId.empty()) return result;
        fs::path marker = userDir_ / ("." + migrationId + ".applied");
        if (fs::exists(marker)) { result.ok = true; result.already = true; return result; }

        RimeSessionId session = api_->create_session();
        if (!session || !api_->select_schema(session, kFullSchema)) {
            if (session) api_->destroy_session(session);
            return result;
        }
        for (const auto& entry : entries) {
            const std::string& text = std::get<0>(entry);
            const std::string& code = std::get<1>(entry);
            int weight = std::get<2>(entry);
            if (!isHanWord(text) || !isPinyinCode(code)) { ++result.skipped; continue; }
            api_->clear_composition(session);
            if (!api_->set_input || !api_->set_input(session, code.c_str())) { ++result.skipped; continue; }
            RimeCandidateListIterator iterator = {};
            bool selected = false;
            int index = 0;
            if (api_->candidate_list_begin(session, &iterator)) {
                while (index < 200 && api_->candidate_list_next(&iterator)) {
                    if (iterator.candidate.text && text == iterator.candidate.text) {
                        int repeats = std::max(1, std::min(4, static_cast<int>(std::log2(weight + 2.0))));
                        api_->candidate_list_end(&iterator);
                        for (int n = 0; n < repeats; ++n) {
                            if (n > 0) api_->set_input(session, code.c_str());
                            if (!api_->select_candidate(session, static_cast<size_t>(index))) break;
                            RimeCommit commit = {};
                            RIME_STRUCT_INIT(RimeCommit, commit);
                            if (api_->get_commit(session, &commit)) api_->free_commit(&commit);
                        }
                        selected = true;
                        break;
                    }
                    ++index;
                }
                if (!selected) api_->candidate_list_end(&iterator);
            }
            selected ? ++result.imported : ++result.skipped;
        }
        api_->destroy_session(session);
        result.ok = true;
        std::ofstream out(marker, std::ios::trunc);
        out << kDataVersion << "\n";
        out.close();
        ::chmod(marker.c_str(), 0600);
        return result;
    }

    bool ClearLearning() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ != EngineState::Ready || !api_) return false;
        for (const auto& pair : sessions_) api_->destroy_session(pair.second.nativeId);
        sessions_.clear();
        std::error_code ec;
        for (const char* name : {"loli_wanxiang_pure.userdb", "loli_wanxiang_t9.userdb"})
            fs::remove_all(userDir_ / name, ec);
        for (const auto& item : fs::directory_iterator(userDir_, ec)) {
            std::string name = item.path().filename().string();
            if (name.find("rime_legacy_import_") != std::string::npos) fs::remove(item.path(), ec);
        }
        std::ofstream marker(userDir_ / ".learning_cleared", std::ios::trunc);
        marker << kDataVersion << "\n";
        marker.close();
        return true;
    }

    void ReleaseAll() {
        std::thread joiner;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (worker_.joinable()) joiner = std::move(worker_);
        }
        if (joiner.joinable()) joiner.join();
        std::lock_guard<std::mutex> lock(mutex_);
        if (api_) {
            for (const auto& pair : sessions_) api_->destroy_session(pair.second.nativeId);
            sessions_.clear();
            if (state_ == EngineState::Ready) api_->sync_user_data();
            api_->finalize();
            api_ = nullptr;
        }
        state_ = EngineState::Idle;
        errorCategory_.clear();
    }

private:
    using SessionIterator = std::unordered_map<std::string, SessionRecord>::iterator;

    bool ReadySession(const SessionIterator& it) const {
        return state_ == EngineState::Ready && api_ && it != sessions_.end() &&
               api_->find_session(it->second.nativeId);
    }

    void Initialize() {
        std::string error;
        fs::path slotRoot = ResolveSlotRoot(error);
        fs::path shared = slotRoot / "rime" / "shared";
        fs::path prebuilt = slotRoot / "rime" / "build";
        fs::path manifest = slotRoot / "rime" / "manifest.json";
        fs::path user = "/userdisk/loliapp/rime/user";
        fs::path staging = "/userdisk/loliapp/rime/staging";

        if (error.empty() && !ValidateResources(shared, prebuilt, manifest)) error = "resource_invalid";
        std::error_code ec;
        if (error.empty()) {
            fs::create_directories(user, ec);
            if (ec) error = "user_directory";
            fs::create_directories(staging, ec);
            if (ec) error = "staging_directory";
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
            std::string sharedStr = shared.string();
            std::string prebuiltStr = prebuilt.string();
            std::string userStr = user.string();
            std::string stagingStr = staging.string();
            traits.shared_data_dir = sharedStr.c_str();
            traits.prebuilt_data_dir = prebuiltStr.c_str();
            traits.user_data_dir = userStr.c_str();
            traits.staging_dir = stagingStr.c_str();
            traits.distribution_name = "LoliAPP";
            traits.distribution_code_name = "LoliAPP";
            traits.distribution_version = "1.12.93";
            traits.app_name = "rime.loliapp";
            traits.min_log_level = 3;
            traits.log_dir = "";
            api->setup(&traits);
            api->initialize(&traits);
            RimeSessionId probe = api->create_session();
            if (!probe || !api->select_schema(probe, kFullSchema)) error = "schema_unavailable";
            if (probe) api->destroy_session(probe);
            if (!error.empty()) api->finalize();
        }

        std::lock_guard<std::mutex> lock(mutex_);
        if (error.empty()) {
            api_ = api;
            userDir_ = user;
            state_ = EngineState::Ready;
        } else {
            api_ = nullptr;
            errorCategory_ = error;
            state_ = EngineState::Error;
        }
    }

    fs::path ResolveSlotRoot(std::string& error) const {
        Dl_info info = {};
        if (!dladdr(reinterpret_cast<void*>(rime_get_api), &info) || !info.dli_fname) {
            error = "slot_path";
            return {};
        }
        fs::path library = fs::weakly_canonical(info.dli_fname);
        fs::path root = library.parent_path().parent_path();
        if (root.empty()) error = "slot_path";
        return root;
    }

    bool ValidateResources(const fs::path& shared, const fs::path& prebuilt,
                           const fs::path& manifest) const {
        std::ifstream input(manifest);
        std::string contents((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
        if (contents.find(kDataVersion) == std::string::npos) return false;
        struct Required { fs::path path; uintmax_t size; const char* sha256; };
        const std::vector<Required> required = {
            {shared / "default.yaml", 318, "b6a47fb6a0a963c64121fdbaf4d34769d4db47e8597ef402706cecc1b5c225f9"},
            {prebuilt / "loli_wanxiang_pure.schema.yaml", 4384, "79c29c2ffde128a05b0513e8c8338aecd6ae2571ec71df8d05506c94654b8ed4"},
            {prebuilt / "loli_wanxiang_pure.prism.bin", 177384, "dfe295cb43165e0ee03b6c43d677fac084b007534cdfd40566e00c3a33a419ab"},
            {prebuilt / "loli_wanxiang_t9.schema.yaml", 1573, "0e5c0fd8328a8cc85fbfb0c3dc2eb33fe69966c0900ac12f665f175a7dd03112"},
            {prebuilt / "loli_wanxiang_t9.prism.bin", 57520, "cdee6b1bad3e2ff15655cccb9c4f4b3e8c7f44b0bdfbcf5caee888c6783033b9"},
            {prebuilt / "wanxiang_pure.table.bin", 76639900, "eba387e405e5aff8c2f92a7c78e0167af336ebe7b14e5d56a01ace9c8066b57f"},
            {prebuilt / "wanxiang_pure.reverse.bin", 275120, "0bb700b9b5ef339ca35e29d9086c02e70d19aa6d9a93f750592dc9082ea3e66d"},
        };
        std::error_code ec;
        for (const auto& item : required) {
            if (!fs::is_regular_file(item.path, ec) || fs::file_size(item.path, ec) != item.size) return false;
            if (fileSha256(item.path) != item.sha256) return false;
        }
        return true;
    }

    JSValue StateObjectLocked(JSContext* ctx, const std::string& token, bool handled,
                              const std::string& forcedError) {
        JSValue object = JS_NewObject(ctx);
        setBool(ctx, object, "handled", handled);
        auto it = sessions_.find(token);
        if (!forcedError.empty() || !ReadySession(it)) {
            setString(ctx, object, "composition", "");
            setInt(ctx, object, "cursor", 0);
            JS_SetPropertyStr(ctx, object, "candidates", JS_NewArray(ctx));
            setInt(ctx, object, "page", 0);
            setBool(ctx, object, "isLastPage", true);
            setInt(ctx, object, "highlightedIndex", -1);
            setString(ctx, object, "schema", it == sessions_.end() ? "" : it->second.schema);
            if (!forcedError.empty()) setString(ctx, object, "errorCategory", forcedError);
            return object;
        }

        RimeCommit commit = {};
        RIME_STRUCT_INIT(RimeCommit, commit);
        if (api_->get_commit(it->second.nativeId, &commit)) {
            if (commit.text) setString(ctx, object, "commit", std::string(commit.text).substr(0, 1024));
            api_->free_commit(&commit);
        }

        RimeContext context = {};
        RIME_STRUCT_INIT(RimeContext, context);
        JSValue candidates = JS_NewArray(ctx);
        if (api_->get_context(it->second.nativeId, &context)) {
            std::string composition = context.composition.preedit ? context.composition.preedit : "";
            setString(ctx, object, "composition", composition.substr(0, 256));
            setInt(ctx, object, "cursor", std::max(0, context.composition.cursor_pos));
            int count = std::max(0, std::min(20, context.menu.num_candidates));
            for (int index = 0; index < count; ++index) {
                JSValue candidate = JS_NewObject(ctx);
                std::string text = context.menu.candidates[index].text ? context.menu.candidates[index].text : "";
                std::string comment = context.menu.candidates[index].comment ? context.menu.candidates[index].comment : "";
                setString(ctx, candidate, "text", text.substr(0, 256));
                setString(ctx, candidate, "comment", comment.substr(0, 128));
                setInt(ctx, candidate, "index", index);
                JS_SetPropertyUint32(ctx, candidates, static_cast<uint32_t>(index), candidate);
            }
            setInt(ctx, object, "page", std::max(0, context.menu.page_no));
            setBool(ctx, object, "isLastPage", context.menu.is_last_page);
            setInt(ctx, object, "highlightedIndex", context.menu.highlighted_candidate_index);
            api_->free_context(&context);
        } else {
            setString(ctx, object, "composition", "");
            setInt(ctx, object, "cursor", 0);
            setInt(ctx, object, "page", 0);
            setBool(ctx, object, "isLastPage", true);
            setInt(ctx, object, "highlightedIndex", -1);
        }
        JS_SetPropertyStr(ctx, object, "candidates", candidates);
        setString(ctx, object, "schema", it->second.schema);
        return object;
    }

    mutable std::mutex mutex_;
    EngineState state_ = EngineState::Idle;
    std::string errorCategory_;
    RimeApi* api_ = nullptr;
    std::thread worker_;
    fs::path userDir_;
    std::unordered_map<std::string, SessionRecord> sessions_;
};

JSValue statusObject(JSContext* ctx) {
    RimeEngine& engine = RimeEngine::Instance();
    JSValue object = JS_NewObject(ctx);
    EngineState state = engine.State();
    setString(ctx, object, "state", stateName(state));
    setString(ctx, object, "dataVersion", kDataVersion);
    setInt(ctx, object, "activeSessions", engine.ActiveSessions());
    std::string error = engine.ErrorCategory();
    if (!error.empty()) setString(ctx, object, "errorCategory", error);
    return object;
}

}  // namespace

void RimeImeBridge::start(JQUTIL_NS::JQFunctionInfo& info) {
    RimeEngine::Instance().Start();
    info.GetReturnValue().Set(statusObject(info.GetContext()));
}

void RimeImeBridge::getStatus(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(statusObject(info.GetContext()));
}

void RimeImeBridge::createSession(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string schema = info.Length() > 0 ? objectString(ctx, info[0], "schema") : "full";
    std::string id, error;
    bool ok = RimeEngine::Instance().CreateSession(schema, &id, &error);
    JSValue object = JS_NewObject(ctx);
    setBool(ctx, object, "ok", ok);
    if (ok) setString(ctx, object, "sessionId", id);
    else {
        setString(ctx, object, "state", stateName(RimeEngine::Instance().State()));
        setString(ctx, object, "errorCategory", error);
    }
    info.GetReturnValue().Set(object);
}

void RimeImeBridge::processKey(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    int32_t key = 0, modifiers = 0;
    if (info.Length() > 1) JS_ToInt32(ctx, &key, info[1]);
    if (info.Length() > 2) JS_ToInt32(ctx, &modifiers, info[2]);
    info.GetReturnValue().Set(RimeEngine::Instance().ProcessKey(ctx, id, key, modifiers));
}

void RimeImeBridge::selectCandidate(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    int32_t index = -1;
    if (info.Length() > 1) JS_ToInt32(ctx, &index, info[1]);
    info.GetReturnValue().Set(RimeEngine::Instance().SelectCandidate(ctx, id, index));
}

void RimeImeBridge::changePage(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    bool backward = info.Length() > 1 && JS_ToBool(ctx, info[1]);
    info.GetReturnValue().Set(RimeEngine::Instance().ChangePage(ctx, id, backward));
}

void RimeImeBridge::clearComposition(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    info.GetReturnValue().Set(RimeEngine::Instance().ClearComposition(ctx, id));
}

void RimeImeBridge::destroySession(JQUTIL_NS::JQFunctionInfo& info) {
    std::string id = info.Length() > 0 ? jsString(info.GetContext(), info[0]) : "";
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), RimeEngine::Instance().DestroySession(id)));
}

void RimeImeBridge::syncUserData(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), RimeEngine::Instance().Sync()));
}

void RimeImeBridge::importLegacyWords(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string migrationId = info.Length() > 0 ? objectString(ctx, info[0], "migrationId") : "";
    std::vector<std::tuple<std::string, std::string, int>> entries;
    if (info.Length() > 0 && JS_IsObject(info[0])) {
        JSValue array = JS_GetPropertyStr(ctx, info[0], "entries");
        uint32_t length = 0;
        JSValue lengthValue = JS_GetPropertyStr(ctx, array, "length");
        JS_ToUint32(ctx, &length, lengthValue);
        JS_FreeValue(ctx, lengthValue);
        length = std::min<uint32_t>(length, 500);
        for (uint32_t index = 0; index < length; ++index) {
            JSValue entry = JS_GetPropertyUint32(ctx, array, index);
            std::string text = objectString(ctx, entry, "text");
            std::string code = objectString(ctx, entry, "code");
            int weight = objectInt(ctx, entry, "weight", 1);
            entries.emplace_back(text, code, std::max(1, std::min(100000, weight)));
            JS_FreeValue(ctx, entry);
        }
        JS_FreeValue(ctx, array);
    }
    auto result = RimeEngine::Instance().ImportLegacy(migrationId, entries);
    JSValue object = JS_NewObject(ctx);
    setBool(ctx, object, "ok", result.ok);
    setInt(ctx, object, "imported", result.imported);
    setInt(ctx, object, "skipped", result.skipped);
    setBool(ctx, object, "alreadyApplied", result.already);
    info.GetReturnValue().Set(object);
}

void RimeImeBridge::clearLearning(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue object = JS_NewObject(ctx);
    bool ok = RimeEngine::Instance().ClearLearning();
    setBool(ctx, object, "ok", ok);
    setInt(ctx, object, "removedDictionaries", ok ? 2 : 0);
    info.GetReturnValue().Set(object);
}

void RimeImeBridge::ForceReleaseAll() {
    RimeEngine::Instance().ReleaseAll();
}

JSValue RimeImeBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "RimeIme");
    tpl->InstanceTemplate()->setObjectCreator([]() { return new RimeImeBridge(); });
    tpl->SetProtoMethod("start", &RimeImeBridge::start);
    tpl->SetProtoMethod("getStatus", &RimeImeBridge::getStatus);
    tpl->SetProtoMethod("createSession", &RimeImeBridge::createSession);
    tpl->SetProtoMethod("processKey", &RimeImeBridge::processKey);
    tpl->SetProtoMethod("selectCandidate", &RimeImeBridge::selectCandidate);
    tpl->SetProtoMethod("changePage", &RimeImeBridge::changePage);
    tpl->SetProtoMethod("clearComposition", &RimeImeBridge::clearComposition);
    tpl->SetProtoMethod("destroySession", &RimeImeBridge::destroySession);
    tpl->SetProtoMethod("syncUserData", &RimeImeBridge::syncUserData);
    tpl->SetProtoMethod("importLegacyWords", &RimeImeBridge::importLegacyWords);
    tpl->SetProtoMethod("clearLearning", &RimeImeBridge::clearLearning);
    return tpl->CallConstructor();
}
