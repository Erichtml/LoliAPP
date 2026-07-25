#define LOG_MODULE "PageContext"
#include "loli_log.h"
#include "PageContext.h"
#include <algorithm>
#include <sstream>

// ── 全部已知页面 key（来自 app.json，编译时硬编码） ──
// 只有这些页面身份能被 bridge 接受
static const char* kKnownPageKeys[] = {
    // Upstream app.json.
    "index", "desktop",
    "tools_files", "tools_video", "tools_camera", "tools_keyboard",
    "tools_settings", "tools_reader", "tools_gallery",
    "tools_admin",
    "apps_browser", "apps_webui", "apps_fanqie", "apps_assis",
    "apps_chaty", "apps_music", "apps_chats", "apps_bilis",
    "apps_qqbot", "apps_xvids", "apps_comic", "apps_iwara",
    "apps_games",
    "apps_games_action", "apps_games_puzzle", "apps_games_board",
    "apps_games_react", "apps_games_math", "apps_games_creative",
    "apps_games_full", "apps_shop", "apps_tools", "apps_wyyyy",
    "apps_onion",
    "game_wuziq", "game_gamer", "game_snake", "game_tetris",
    "game_flappybird", "game_breakout", "game_spaceshooter",
    "game_pong", "game_catchfruit", "game_dodge", "game_balloon",
    "game_platformer", "game_puzzle2048", "game_minesweeper",
    "game_sudoku", "game_sliding15", "game_sokoban",
    "game_lightsout", "game_maze", "game_nonogram", "game_gobang",
    "game_blackjack", "game_match3", "game_slots", "game_tictactoe",
    "game_connectfour", "game_reversi", "game_highlow",
    "game_solitaire", "game_stonepaper", "game_dice",
    "game_numberlink", "game_whackamole", "game_whackmole",
    "game_memory", "game_simonsays", "game_reactiontest",
    "game_numbertap", "game_matchpairs", "game_flipcard",
    "game_quickmath", "game_guessnumber", "game_twentyfour",
    "game_mathfill", "game_colormix", "game_trivia", "game_hangman",
    "game_typing", "game_pixelart", "game_wordchain",
    "game_pathfinder", "game_counter", "game_fortune",
    "game_gravity", "game_colorswitch", "game_flippuzzle",
    "game_piano", "game_wordsearch",

    // Preserved local pages and hidden routes.
    "tools_settings_legacy", "tools_files_legacy",
    "tools_audio", "tools_image",
};

static bool isKnownPage(const char* pageKey) {
    if (!pageKey || pageKey[0] == '\0') return false;
    for (auto& kp : kKnownPageKeys) {
        if (strcmp(kp, pageKey) == 0) return true;
    }
    return false;
}

// ── 可信应用包内的路由约束 ──────────────────────────
//   - 已知页面（在 app.json 注册过的）可以调所有桥接方法
//   - 未知页面（unknown / 空）拒绝桥接调用
// setPageId 由应用 JS 调用，不能用来隔离恶意或被替换的页面代码。
// ───────────────────────────────────────────────────
bool PageContext::CheckMethodCall(JSContext* ctx, const char* module, const char* method) const {
    std::lock_guard<std::mutex> lock(mutex_);
    const auto current = currentPages_.find(ctx);
    const char* pageKey = current == currentPages_.end() ? "" : current->second.c_str();
    if (!pageKey || pageKey[0] == '\0') {
        LOG_W("[PageContext] 未设置页面身份, 拒绝 %s.%s", module, method);
        return false;
    }
    if (isKnownPage(pageKey)) {
        return true; // 已知页面 → 全放行
    }
    LOG_W("[PageContext] 未知页面 '%s' 尝试调用 %s.%s, 已拒绝", pageKey, module, method);
    return false;
}

// ── 单例 ───────────────────────────────────────────
PageContext& PageContext::Instance() {
    static PageContext inst;
    return inst;
}

void PageContext::SetCurrentPage(JSContext* ctx, const char* pageKey) {
    std::lock_guard<std::mutex> lock(mutex_);
    std::string& currentPage = currentPages_[ctx];
    currentPage = pageKey ? pageKey : "";
    LOG_I("[PageContext] 当前页面设置为: %s (%s)",
        currentPage.c_str(),
        isKnownPage(currentPage.c_str()) ? "已知" : "未知");
}

std::string PageContext::GetCurrentPage(JSContext* ctx) const {
    std::lock_guard<std::mutex> lock(mutex_);
    const auto current = currentPages_.find(ctx);
    return current == currentPages_.end() ? std::string() : current->second;
}

bool PageContext::IsCurrentPage(JSContext* ctx, const char* pageKey) const {
    std::lock_guard<std::mutex> lock(mutex_);
    const auto current = currentPages_.find(ctx);
    return pageKey && current != currentPages_.end() && current->second == pageKey;
}

// ── bridge 绑定 ────────────────────────────────────

static JSValue js_setPageId(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    (void)this_val;
    if (argc < 1 || !JS_IsString(argv[0])) {
        return JS_ThrowTypeError(ctx, "setPageId: 需要字符串参数");
    }
    const char* id = JS_ToCString(ctx, argv[0]);
    if (id) {
        PageContext::Instance().SetCurrentPage(ctx, id);
        JS_FreeCString(ctx, id);
    }
    const std::string page = PageContext::Instance().GetCurrentPage(ctx);
    return JS_NewString(ctx, page.c_str());
}

static JSValue js_getPageId(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    (void)this_val; (void)argc; (void)argv;
    const std::string page = PageContext::Instance().GetCurrentPage(ctx);
    return JS_NewString(ctx, page.c_str());
}

JSValue PageContext::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JSContext* ctx = env->getContext();
    PageContext::Instance().SetCurrentPage(ctx, "");
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "setPageId",
        JS_NewCFunction(ctx, js_setPageId, "setPageId", 1));
    JS_SetPropertyStr(ctx, obj, "getPageId",
        JS_NewCFunction(ctx, js_getPageId, "getPageId", 0));
    return obj;
}
