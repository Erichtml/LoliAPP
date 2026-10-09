// Linux: g++ -std=c++11 -Wall -Wextra -Werror tools/test_shared_clipboard.cpp -o /tmp/loli-clipboard-test && /tmp/loli-clipboard-test
#include "../jsapi/src/Datas/SharedClipboardFile.h"
#include <sys/wait.h>
#include <cassert>
#include <iostream>

int main() {
    char temporary[] = "/tmp/loli-clipboard-test.XXXXXX";
    const char* created = ::mkdtemp(temporary);
    assert(created);
    const std::string directory = std::string(created) + "/";
    const std::string path = directory + "tools_clipboard_history.db";
    {
        SharedClipboardFile file(directory);
        assert(file.read() == "[]");
        file.write("[\"中文\\nsecond line\"]");
    }
    {
        SharedClipboardFile file(directory);
        assert(file.read() == "[\"中文\\nsecond line\"]");
        file.remove();
    }
    { SharedClipboardFile file(directory); assert(file.read() == "[]"); file.write("0"); }

    // Separate processes increment the same file under the stable lock. Each
    // iteration rereads the last committed file even though rename changes its inode.
    const int workers = 4, iterations = 50;
    for (int worker = 0; worker < workers; ++worker) {
        const pid_t child = ::fork();
        assert(child >= 0);
        if (child == 0) {
            for (int iteration = 0; iteration < iterations; ++iteration) {
                SharedClipboardFile file(directory);
                file.write(std::to_string(std::stoi(file.read()) + 1));
            }
            _exit(0);
        }
    }
    for (int worker = 0; worker < workers; ++worker) {
        int status = 0; assert(::wait(&status) > 0); assert(WIFEXITED(status) && WEXITSTATUS(status) == 0);
    }
    {
        SharedClipboardFile file(directory);
        assert(file.read() == std::to_string(workers * iterations));
        const std::string confirmed = file.read();
        bool rejected = false;
        try { file.write(std::string(1024 * 1024 + 1, 'x')); } catch (const std::exception&) { rejected = true; }
        assert(rejected && file.read() == confirmed);
        file.remove();
    }
    // A symlink must never make reads follow an arbitrary target.
    const std::string target = directory + "target";
    FILE* output = ::fopen(target.c_str(), "w"); assert(output);
    assert(::fputs("unchanged", output) >= 0); assert(::fclose(output) == 0);
    assert(::symlink(target.c_str(), path.c_str()) == 0);
    {
        SharedClipboardFile file(directory);
        bool rejected = false;
        try { file.read(); } catch (const std::exception&) { rejected = true; }
        assert(rejected);
        file.remove();
    }
    char content[10] = {};
    FILE* input = ::fopen(target.c_str(), "r"); assert(input);
    assert(::fread(content, 1, 9, input) == 9); assert(::fclose(input) == 0);
    assert(std::string(content) == "unchanged");
    // Only remove paths in our own mkdtemp directory.
    assert(::unlink(target.c_str()) == 0);
    assert(::unlink((directory + ".cloudbrowser-keyboard.lock").c_str()) == 0);
    assert(::rmdir(created) == 0);
    std::cout << "shared clipboard: fresh reads, atomic commits, 200 concurrent increments, size bound and symlink guard passed\n";
}
