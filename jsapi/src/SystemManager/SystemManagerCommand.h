#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace system_manager {

struct CapturedCommandResult {
    int exitCode = -1;
    bool timedOut = false;
    std::string output;
    std::string error;
};

CapturedCommandResult runCapturedCommand(const std::string& executable,
                                         const std::vector<std::string>& arguments,
                                         int timeoutMs,
                                         size_t maxOutputBytes);

}  // namespace system_manager
