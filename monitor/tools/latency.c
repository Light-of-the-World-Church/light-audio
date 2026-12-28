// latency.c: asks macOS what delay it reports for every audio device. Only reads properties; opens no stream, changes nothing.
// Build: clang -O1 tools/latency.c -framework CoreAudio -framework CoreFoundation -o ~/.local/share/audiosystem/bin/audio-latency
#include <CoreAudio/CoreAudio.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
static UInt32 u32(AudioObjectID d, AudioObjectPropertySelector s, AudioObjectPropertyScope sc) { AudioObjectPropertyAddress a = { s, sc, kAudioObjectPropertyElementMain }; UInt32 v = 0, n = sizeof v; return AudioObjectGetPropertyData(d, &a, 0, NULL, &n, &v) == noErr ? v : 0; }
static void side(AudioObjectID d, AudioObjectPropertyScope sc) { AudioObjectPropertyAddress a = { kAudioDevicePropertyStreams, sc, kAudioObjectPropertyElementMain }; AudioObjectID st[64]; UInt32 n = sizeof st; UInt32 c = AudioObjectGetPropertyData(d, &a, 0, NULL, &n, st) == noErr ? n / sizeof *st : 0;
  printf("{\"device\":%u,\"safety\":%u,\"stream\":%u,\"streams\":%u}", u32(d, kAudioDevicePropertyLatency, sc), u32(d, kAudioDevicePropertySafetyOffset, sc), c ? u32(st[0], kAudioStreamPropertyLatency, kAudioObjectPropertyScopeGlobal) : 0, c); }
int main(void) {
  AudioObjectPropertyAddress a = { kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain }; AudioObjectID d[128]; UInt32 n = sizeof d; if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &a, 0, NULL, &n, d) != noErr) return 1;
  printf("["); for (UInt32 i = 0; i < n / sizeof *d; i++) { AudioObjectPropertyAddress na = { kAudioObjectPropertyName, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain }; CFStringRef s = NULL; UInt32 sn = sizeof s; char b[256] = ""; if (AudioObjectGetPropertyData(d[i], &na, 0, NULL, &sn, &s) == noErr && s) { CFStringGetCString(s, b, sizeof b, kCFStringEncodingUTF8); CFRelease(s); } for (char *p = b; *p; p++) if (*p == '"' || *p == '\\' || (unsigned char)*p < 32) *p = ' ';
    AudioObjectPropertyAddress ra = { kAudioDevicePropertyNominalSampleRate, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain }; Float64 r = 0; UInt32 rn = sizeof r; AudioObjectGetPropertyData(d[i], &ra, 0, NULL, &rn, &r);
    printf("%s{\"name\":\"%s\",\"rate\":%.0f,\"buffer\":%u,\"in\":", i ? "," : "", b, r, u32(d[i], kAudioDevicePropertyBufferFrameSize, kAudioObjectPropertyScopeGlobal)); side(d[i], kAudioObjectPropertyScopeInput); printf(",\"out\":"); side(d[i], kAudioObjectPropertyScopeOutput); printf("}"); }
  printf("]\n"); return 0; }
