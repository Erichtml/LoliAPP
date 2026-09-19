// rimelink_test.cpp — 最小 librime 直调测试（把 QuickJS bridge 排除在外）
//
// 用途：在设备上 A/B 验证「初始化崩溃」是否与**线程栈大小**有关
//   · uClibc 的 pthread 默认栈只有 2MB（glibc 是 8MB）；
//   · librime 的 initialize/建表调用很深，2MB 可能不够 → 溢出后表现为野指针/SIGSEGV。
//
// 用法（设备上）：
//   ./rimelink_test            # 用默认线程栈（实测 2MB）
//   ./rimelink_test 8192       # 用 8192KB = 8MB 线程栈
//
// 交叉编译（rka, uclibc）：
//   TC=toolchains/rka/armv7-eabihf--uclibc--bleeding-edge-2018.11-1/bin/arm-linux-
//   R=jsapi/deps/a6/rime/lib
//   ${TC}g++ -std=c++17 -O2 -I jsapi/deps/a6/rime/include -o rimelink_test \
//     jsapi/tests/rimelink_test.cpp \
//     $R/librime.a $R/libboost_regex.a $R/libleveldb.a $R/libmarisa.a $R/libopencc.a \
//     $R/libyaml-cpp.a $R/libminiz.a $R/libglog.a -lstdc++fs -lpthread -ldl

#include <rime_api.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <pthread.h>
#include <string>
#include <sys/stat.h>

static bool dir_exists(const char* p) {
    struct stat st;
    return stat(p, &st) == 0;
}

static void* run_rime(void* arg) {
    size_t stackKb = (size_t)(uintptr_t)arg;
    (void)stackKb;

    const std::string base = "/userdisk/loliapp/rime/resources/wanxiang-pure-17.2.5-loli.1";
    const std::string shared = base + "/shared";
    const std::string prebuilt = base + "/build";
    const std::string user = "/userdisk/loliapp/rime/user";
    const std::string staging = "/userdisk/loliapp/rime/staging";

    printf("  [thread] shared exists=%d prebuilt exists=%d\n",
           (int)dir_exists(shared.c_str()), (int)dir_exists(prebuilt.c_str()));
    fflush(stdout);

    RimeApi* api = rime_get_api();
    printf("  [thread] api=%p\n", (void*)api); fflush(stdout);
    if (!api) { printf("  FAIL: rime_get_api\n"); return (void*)2; }

    RimeTraits traits = {};
    RIME_STRUCT_INIT(RimeTraits, traits);
    traits.shared_data_dir = shared.c_str();
    traits.prebuilt_data_dir = prebuilt.c_str();
    traits.user_data_dir = user.c_str();
    traits.staging_dir = staging.c_str();
    traits.distribution_name = "LoliAPP";
    traits.distribution_code_name = "LoliAPP";
    traits.distribution_version = "test";
    traits.app_name = "rime.loliapp";
    traits.min_log_level = 3;
    traits.log_dir = "";
    printf("  [thread] sizeof(RimeTraits)=%d data_size=%d\n",
           (int)sizeof(RimeTraits), (int)traits.data_size);
    fflush(stdout);

    printf("  >>> setup()\n"); fflush(stdout);
    api->setup(&traits);
    printf("  setup OK\n"); fflush(stdout);

    printf("  >>> initialize()\n"); fflush(stdout);
    api->initialize(&traits);
    printf("  initialize OK\n"); fflush(stdout);

    RimeSessionId s = api->create_session();
    printf("  create_session -> %u\n", (unsigned)s); fflush(stdout);
    if (s) {
        bool ok = api->select_schema(s, "loli_wanxiang_pure");
        printf("  select_schema(full) -> %d\n", (int)ok); fflush(stdout);
        api->destroy_session(s);
    }
    api->finalize();
    printf("  === ALL OK ===\n");
    return (void*)0;
}

int main(int argc, char** argv) {
    size_t stackKb = 0;   // 0 = 用系统默认（uClibc 实测 2MB）
    if (argc > 1) stackKb = (size_t)atoi(argv[1]);

    pthread_attr_t attr;
    pthread_attr_init(&attr);
    if (stackKb > 0) {
        pthread_attr_setstacksize(&attr, stackKb * 1024);
        printf("=== 线程栈 = %zu KB ===\n", stackKb);
    } else {
        printf("=== 线程栈 = 默认 ===\n");
    }
    fflush(stdout);

    pthread_t t;
    int rc = pthread_create(&t, &attr, run_rime, (void*)(uintptr_t)stackKb);
    if (rc != 0) { printf("pthread_create failed: %d\n", rc); return 3; }

    void* ret = nullptr;
    pthread_join(t, &ret);
    printf("=== 结果: %ld ===\n", (long)(intptr_t)ret);
    return (int)(intptr_t)ret;
}
