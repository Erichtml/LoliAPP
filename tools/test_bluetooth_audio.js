const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const music = fs.readFileSync(path.join(root, 'ui/src/res/music.js'), 'utf8');
const x7 = fs.readFileSync(path.join(root, 'jsapi/src/Video/Video.cpp'), 'utf8');
const s6 = fs.readFileSync(path.join(root, 'jsapi/src_s6/Video/Video.cpp'), 'utf8');
const manager = fs.readFileSync(path.join(root, 'jsapi/src_s6/Video/AudioOutputManager.cpp'), 'utf8');

assert(!music.includes('lastPlayingState && lastPosition > 10000'),
  'an output failure must not be treated as an end-of-track event');
assert(music.includes('info.ended === true'),
  'queue advancement must consume the native ended flag');
assert(music.includes("audioRouteState: 'idle'"),
  'route recovery state must be visible to the player UI');
assert(x7.includes('audioRecoveryPending_') && s6.includes('audioRecoveryPending_'),
  'both native backends need bounded A2DP recovery');
assert(x7.includes('mediaKeyNextScanMs_') && s6.includes('mediaKeyNextScanMs_'),
  'AVRCP devices connected after startup must be rescanned');
assert(manager.includes('CanonicalA2dpPcm'),
  'S6 must use the reconnect-safe canonical BlueALSA PCM');
assert(s6.includes('audioOutputNextScanMs_ = scanNow + 1500'),
  'S6 route discovery must be throttled instead of spawning a scan every UI tick');
assert(!manager.includes('"BT: " + mac'),
  'Bluetooth addresses must not be exposed in labels or logs');

console.log('bluetooth audio state tests passed');
