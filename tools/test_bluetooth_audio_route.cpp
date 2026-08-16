#include "Video/BluetoothAudioRoute.h"

#include <cassert>
#include <cstring>
#include <string>

int main() {
    using namespace loli_audio;
    assert(!HasA2dpPlaybackPcm(""));
    assert(!HasA2dpPlaybackPcm("default\n  Default ALSA Output\n"));
    assert(HasA2dpPlaybackPcm(
        "  bluealsa:SRV=org.bluealsa,DEV=01:23:45:67:89:AB,PROFILE=a2dp\n"));
    assert(HasA2dpPlaybackPcm(
        "BLUEALSA:DEV=01:23:45:67:89:AB,PROFILE=A2DP\n"));
    assert(std::string(CanonicalA2dpPcm()) == "bluealsa:PROFILE=a2dp");
    assert(IsBluetoothPcm(CanonicalA2dpPcm()));
    assert(std::string(RedactedRouteKind(CanonicalA2dpPcm())) == "bluetooth_a2dp");
    assert(std::strstr(RedactedRouteKind(CanonicalA2dpPcm()), "01:23") == nullptr);
    return 0;
}
