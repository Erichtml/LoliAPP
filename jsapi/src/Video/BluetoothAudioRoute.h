#ifndef LOLIAPP_BLUETOOTH_AUDIO_ROUTE_H
#define LOLIAPP_BLUETOOTH_AUDIO_ROUTE_H

#include <algorithm>
#include <cctype>
#include <sstream>
#include <string>

namespace loli_audio {

// BlueALSA's PCM plugin accepts an omitted DEV parameter and then selects the
// most recently connected device for the requested profile.  Keeping the
// runtime device string independent from a MAC address avoids stale routing
// after reconnects and keeps addresses out of application logs.
inline bool HasA2dpPlaybackPcm(const std::string& listing) {
    std::istringstream stream(listing);
    std::string line;
    while (std::getline(stream, line)) {
        const auto first = line.find_first_not_of(" \t\r\n");
        if (first == std::string::npos) continue;
        line.erase(0, first);
        std::string lower = line;
        std::transform(lower.begin(), lower.end(), lower.begin(), [](unsigned char ch) {
            return static_cast<char>(std::tolower(ch));
        });
        if (lower.rfind("bluealsa:", 0) == 0 &&
            lower.find("profile=a2dp") != std::string::npos) {
            return true;
        }
    }
    return false;
}

inline const char* CanonicalA2dpPcm() {
    return "bluealsa:PROFILE=a2dp";
}

inline bool IsBluetoothPcm(const std::string& device) {
    return device.rfind("bluealsa:", 0) == 0;
}

inline const char* RedactedRouteKind(const std::string& device) {
    if (IsBluetoothPcm(device)) return "bluetooth_a2dp";
    if (device == "tc_digital") return "typec_digital";
    if (device == "tc_analog" || device == "speaker") return "typec_analog";
    return "local";
}

}  // namespace loli_audio

#endif  // LOLIAPP_BLUETOOTH_AUDIO_ROUTE_H
