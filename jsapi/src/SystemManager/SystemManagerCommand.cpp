#include "SystemManagerCommand.h"

#include <algorithm>
#include <cerrno>
#include <chrono>
#include <csignal>
#include <fcntl.h>
#include <poll.h>
#include <sys/syscall.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

namespace system_manager {
namespace {

constexpr int kSupervisorWaitStatus = 1;
constexpr int kSupervisorError = 2;

struct SupervisorStatus {
    int kind = kSupervisorError;
    int value = 0;
};

void closePipe(int pipeFd[2]) {
    close(pipeFd[0]);
    close(pipeFd[1]);
}

bool createCloseOnExecPipe(int pipeFd[2]) {
#ifdef SYS_pipe2
    if (syscall(SYS_pipe2, pipeFd, O_CLOEXEC) == 0) return true;
    if (errno != ENOSYS) return false;
#endif
    if (pipe(pipeFd) != 0) return false;
    for (int index = 0; index < 2; ++index) {
        const int fd = pipeFd[index];
        const int flags = fcntl(fd, F_GETFD, 0);
        if (flags < 0 || fcntl(fd, F_SETFD, flags | FD_CLOEXEC) != 0) {
            closePipe(pipeFd);
            return false;
        }
    }
    return true;
}

void writeSupervisorStatus(int fd, const SupervisorStatus& status) {
    const char* data = reinterpret_cast<const char*>(&status);
    size_t remaining = sizeof(status);
    while (remaining > 0) {
        const ssize_t written = write(fd, data, remaining);
        if (written > 0) {
            data += written;
            remaining -= static_cast<size_t>(written);
            continue;
        }
        if (written < 0 && errno == EINTR) continue;
        break;
    }
}

void reapSupervisor(pid_t supervisor) {
    int status = 0;
    while (waitpid(supervisor, &status, 0) < 0 && errno == EINTR) {}
}

void terminateCommandGroup(pid_t supervisor) {
    if (kill(-supervisor, SIGKILL) != 0 && errno == ESRCH) {
        kill(supervisor, SIGKILL);
    }
}

bool setNonBlocking(int fd) {
    const int flags = fcntl(fd, F_GETFL, 0);
    return flags >= 0 && fcntl(fd, F_SETFL, flags | O_NONBLOCK) == 0;
}

}  // namespace

CapturedCommandResult runCapturedCommand(const std::string& executable,
                                         const std::vector<std::string>& arguments,
                                         int timeoutMs,
                                         size_t maxOutputBytes) {
    CapturedCommandResult result;
    if (executable.empty() || timeoutMs <= 0) {
        result.error = "Invalid command options";
        return result;
    }

    std::vector<char*> argv;
    argv.reserve(arguments.size() + 2);
    argv.push_back(const_cast<char*>(executable.c_str()));
    for (const std::string& argument : arguments) {
        argv.push_back(const_cast<char*>(argument.c_str()));
    }
    argv.push_back(nullptr);

    int outputPipe[2];
    int statusPipe[2];
    if (!createCloseOnExecPipe(outputPipe)) {
        result.error = "Cannot create command output pipe";
        return result;
    }
    if (!createCloseOnExecPipe(statusPipe)) {
        closePipe(outputPipe);
        result.error = "Cannot create command status pipe";
        return result;
    }

    const pid_t supervisor = fork();
    if (supervisor < 0) {
        closePipe(outputPipe);
        closePipe(statusPipe);
        result.error = "Cannot start command supervisor";
        return result;
    }
    if (supervisor == 0) {
        close(outputPipe[0]);
        close(statusPipe[0]);

        if (setpgid(0, 0) != 0) {
            writeSupervisorStatus(statusPipe[1], {kSupervisorError, errno});
            _exit(126);
        }

        struct sigaction defaultAction = {};
        defaultAction.sa_handler = SIG_DFL;
        sigemptyset(&defaultAction.sa_mask);
        if (sigaction(SIGCHLD, &defaultAction, nullptr) != 0) {
            writeSupervisorStatus(statusPipe[1], {kSupervisorError, errno});
            _exit(126);
        }
        sigset_t unblockedSignals;
        sigemptyset(&unblockedSignals);
        sigaddset(&unblockedSignals, SIGCHLD);
        if (sigprocmask(SIG_UNBLOCK, &unblockedSignals, nullptr) != 0) {
            writeSupervisorStatus(statusPipe[1], {kSupervisorError, errno});
            _exit(126);
        }

        const pid_t command = fork();
        if (command < 0) {
            writeSupervisorStatus(statusPipe[1], {kSupervisorError, errno});
            _exit(126);
        }
        if (command == 0) {
            close(statusPipe[1]);
            if (dup2(outputPipe[1], STDOUT_FILENO) < 0 ||
                dup2(outputPipe[1], STDERR_FILENO) < 0) {
                _exit(126);
            }
            close(outputPipe[1]);
            execv(executable.c_str(), argv.data());
            _exit(127);
        }

        close(outputPipe[1]);
        int commandStatus = 0;
        pid_t waited = -1;
        do {
            waited = waitpid(command, &commandStatus, 0);
        } while (waited < 0 && errno == EINTR);
        if (waited == command) {
            writeSupervisorStatus(statusPipe[1], {kSupervisorWaitStatus, commandStatus});
        } else {
            writeSupervisorStatus(statusPipe[1], {kSupervisorError, errno});
        }
        close(statusPipe[1]);
        _exit(0);
    }

    close(outputPipe[1]);
    close(statusPipe[1]);
    setpgid(supervisor, supervisor);
    if (!setNonBlocking(outputPipe[0]) || !setNonBlocking(statusPipe[0])) {
        terminateCommandGroup(supervisor);
        close(outputPipe[0]);
        close(statusPipe[0]);
        reapSupervisor(supervisor);
        result.error = "Cannot monitor command pipes";
        return result;
    }

    const auto deadline = std::chrono::steady_clock::now() +
                          std::chrono::milliseconds(timeoutMs);
    SupervisorStatus supervisorStatus;
    size_t statusBytes = 0;
    bool statusReceived = false;
    bool statusEof = false;
    bool outputEof = false;
    char outputBuffer[4096];

    while (!statusReceived || !outputEof) {
        while (!outputEof) {
            const ssize_t count = read(outputPipe[0], outputBuffer, sizeof(outputBuffer));
            if (count > 0) {
                if (result.output.size() < maxOutputBytes) {
                    const size_t copy = std::min(static_cast<size_t>(count),
                                                 maxOutputBytes - result.output.size());
                    result.output.append(outputBuffer, copy);
                }
                continue;
            }
            if (count < 0 && errno == EINTR) continue;
            if (count == 0) outputEof = true;
            break;
        }

        while (!statusReceived && !statusEof) {
            char* destination = reinterpret_cast<char*>(&supervisorStatus) + statusBytes;
            const ssize_t count = read(
                statusPipe[0], destination, sizeof(supervisorStatus) - statusBytes);
            if (count > 0) {
                statusBytes += static_cast<size_t>(count);
                statusReceived = statusBytes == sizeof(supervisorStatus);
                continue;
            }
            if (count < 0 && errno == EINTR) continue;
            if (count == 0) statusEof = true;
            break;
        }

        if (statusReceived && outputEof) break;
        if (statusEof && !statusReceived) break;
        if (std::chrono::steady_clock::now() >= deadline) {
            result.timedOut = true;
            break;
        }

        struct pollfd descriptors[2] = {
            {outputPipe[0], POLLIN | POLLHUP | POLLERR, 0},
            {statusPipe[0], POLLIN | POLLHUP | POLLERR, 0}
        };
        poll(descriptors, 2, 100);
    }

    const bool cleanupGroup = result.timedOut || !statusReceived ||
                              supervisorStatus.kind != kSupervisorWaitStatus;
    if (cleanupGroup) terminateCommandGroup(supervisor);
    close(outputPipe[0]);
    close(statusPipe[0]);
    reapSupervisor(supervisor);

    if (result.timedOut) {
        result.error = "Command timed out";
        return result;
    }
    if (!statusReceived) {
        result.error = "Command status is unavailable";
        return result;
    }
    if (supervisorStatus.kind != kSupervisorWaitStatus) {
        result.error = "Command supervisor failed";
        return result;
    }

    const int commandStatus = supervisorStatus.value;
    if (WIFEXITED(commandStatus)) {
        result.exitCode = WEXITSTATUS(commandStatus);
        if (result.exitCode != 0) result.error = "Command failed";
    } else {
        result.error = "Command was interrupted";
    }
    return result;
}

}  // namespace system_manager
