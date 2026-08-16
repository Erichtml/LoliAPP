#ifndef LOLI_RIME_RESOURCES_H
#define LOLI_RIME_RESOURCES_H

#include <atomic>
#include <filesystem>
#include <functional>
#include <string>
#include <vector>

namespace loli::rime {

struct ResourcePaths {
    std::filesystem::path shared;
    std::filesystem::path prebuilt;
};

struct ResourceStatus {
    std::string state = "checking";
    std::string source = "none";
    std::string repairReason;
    std::string errorCategory;
    int progress = 0;
};

struct ResourceFileDescriptor {
    std::string path;
    uint64_t size = 0;
    std::string sha256;
};

struct ResourcePackageDescriptor {
    std::string source;
    std::string packageId;
    std::string dataVersion;
    std::filesystem::path archivePath;
    uint64_t archiveSize = 0;
    std::string archiveSha256;
    uint64_t unpackedSize = 0;
    std::vector<ResourceFileDescriptor> files;
};

using StatusCallback = std::function<void(const ResourceStatus&)>;

class ResourcePackageProvider {
public:
    virtual ~ResourcePackageProvider() = default;
    virtual const char* SourceName() const = 0;
    virtual bool Discover(const std::filesystem::path& slotRoot,
                          const std::string& expectedDataVersion,
                          ResourcePackageDescriptor* descriptor,
                          std::string* errorCategory) const = 0;
};

// Reserved interface for a future verified archive downloaded into
// /userdisk/loliapp/rime/packages. It is intentionally not registered in
// v1.12.94 and contains no URL or network implementation.
class DownloadedArchiveProvider : public ResourcePackageProvider {
public:
    const char* SourceName() const override { return "downloaded"; }
    bool Discover(const std::filesystem::path&, const std::string&,
                  ResourcePackageDescriptor*, std::string* errorCategory) const override {
        if (errorCategory) *errorCategory = "download_provider_unavailable";
        return false;
    }
};

bool PrepareBundledResources(const std::filesystem::path& slotRoot,
                             const std::string& expectedDataVersion,
                             std::atomic<bool>& cancelled,
                             const StatusCallback& callback,
                             ResourcePaths* paths,
                             std::string* errorCategory);

// Shared in-process digest helper for trusted bundled resources. Keeping this
// in the bridge avoids fork/exec/waitpid edge cases inside Falcon's
// multi-threaded runtime while retaining the same SHA-256 implementation used
// to validate the bundled Rime archive.
std::string ComputeFileSha256(const std::filesystem::path& path);

}  // namespace loli::rime

#endif
