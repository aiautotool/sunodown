#!/usr/bin/env bash
set -euo pipefail
out="$1"
mkdir -p "$out"
export ANDROID_AVD_HOME="$RUNNER_TEMP/rubic-design-avd"
mkdir -p "$ANDROID_AVD_HOME"
test -e /dev/kvm
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
printf 'no\n' > "$RUNNER_TEMP/avd-answer"
avdmanager create avd --force --name rubic-design --package 'system-images;android-35;google_apis;x86_64' <"$RUNNER_TEMP/avd-answer"
"$ANDROID_HOME/emulator/emulator" -avd rubic-design -port 5554 -accel on -gpu swiftshader_indirect -no-window -no-audio -no-boot-anim -no-snapshot >"$out/emulator.log" 2>&1 &
emu=$!
trap 'adb -s emulator-5554 logcat -d >"$out/logcat.txt" 2>&1 || true; kill "$emu" 2>/dev/null || true' EXIT
a() { adb -s emulator-5554 "$@"; }
timeout 240 adb -s emulator-5554 wait-for-device
deadline=$((SECONDS+240))
until [[ "$(a shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; do
  test "$SECONDS" -lt "$deadline"; sleep 3
done
a shell input keyevent 82
a shell svc power stayon true
a shell wm size 780x1200
a shell wm density 320
a install -g build/app/outputs/flutter-apk/app-debug.apk
a shell am start -W -n com.aiautotool.rubic/.MainActivity
dump() {
  timeout 15 adb -s emulator-5554 shell uiautomator dump /sdcard/rubic-view.xml >/dev/null 2>&1 &&
    a exec-out cat /sdcard/rubic-view.xml >"$out/current.xml"
}
point() {
  python3 - "$out/current.xml" "$1" <<'PY'
import re,sys,xml.etree.ElementTree as ET
try:
    nodes=list(ET.parse(sys.argv[1]).iter("node"))
except (ET.ParseError, OSError):
    sys.exit(1)
needle=sys.argv[2]
matches=lambda n: (n.get("text",""),n.get("content-desc",""),n.get("resource-id",""))
for node in sorted(nodes,key=lambda n:(needle not in matches(n),n.get("clickable")!="true")):
    if any(needle in label for label in matches(node)):
        left,top,right,bottom=map(int,re.findall(r"\d+",node.get("bounds","")))
        if right>left and bottom>top:
            print((left+right)//2,(top+bottom)//2)
            break
else:
    sys.exit(1)
PY
}
wait_point() {
  for _ in $(seq 1 6); do
    if dump && point "$1"; then return 0; fi
    sleep 2
  done
  return 1
}
tap() {
  local p
  p=$(wait_point "$1")
  read -r x y <<< "$p"
  a shell input tap "$x" "$y"
  sleep 1
}
capture() {
  a exec-out screencap -p >"$out/$1.png"
  cp "$out/current.xml" "$out/$1.xml"
}
wait_point 'Choose a video lesson' >/dev/null
capture home
if [[ "${2:-}" == language-only ]]; then
  echo "Opening native language settings from the achievements tab"
  tap 'Achievements'
  wait_point 'PLAYER PROFILE' >/dev/null
  wait_point 'rubic_language_selector' >/dev/null
  capture settings-en
  tap 'rubic_language_selector'
  wait_point 'rubic_language_vi' >/dev/null
  capture language-options
  tap 'rubic_language_vi'
  wait_point 'Trang chủ' >/dev/null
  capture vietnamese-option
  a exec-out run-as com.aiautotool.rubic cat shared_prefs/rubic.xml > "$out/language-preference.xml"
  grep -q '<string name="language">vi</string>' "$out/language-preference.xml"
  a shell am force-stop com.aiautotool.rubic
  a shell am start -W -n com.aiautotool.rubic/.MainActivity
  wait_point 'Chọn bài video' >/dev/null
  capture vietnamese-after-relaunch
  echo "Vietnamese remained selected after app process restart"
  exit 0
fi
tap 'Choose a video lesson'
wait_point 'Practice Sune patterns' >/dev/null
capture library
if ! point 'Misaligned white cross' >/dev/null; then
  a shell input swipe 400 890 400 470 400
  sleep 1
fi
tap 'Misaligned white cross'
wait_point 'Video lesson' >/dev/null
wait_point 'Move 1/1' >/dev/null
capture lesson
wait_point 'Next move' >/dev/null
tap 'Next move'
wait_point 'Completed' >/dev/null
capture lesson-complete
tap 'Export MP4'
for _ in $(seq 1 45); do
  if dump && point 'The MP4 video is ready on this device.' >/dev/null; then break; fi
  sleep 2
done
wait_point 'The MP4 video is ready on this device.' >/dev/null
capture export-ready
file=$(a shell run-as com.aiautotool.rubic ls -1 cache/rubic_exports | tr -d '\r' | tail -n 1)
[[ "$file" == Rubic-*.mp4 ]]
a exec-out run-as com.aiautotool.rubic cat "cache/rubic_exports/$file" >"$out/Rubic-English-demo.mp4"
ffprobe -v error -show_entries stream=codec_name,codec_type,width,height,duration -of json "$out/Rubic-English-demo.mp4" >"$out/english-video.json"
python3 - "$out/english-video.json" <<'PY'
import json,sys
streams=json.load(open(sys.argv[1]))['streams']
v=next(x for x in streams if x['codec_type']=='video')
a=next(x for x in streams if x['codec_type']=='audio')
assert v['codec_name']=='h264' and (v['width'],v['height'])==(432,768)
assert a['codec_name']=='aac' and abs(float(v['duration'])-float(a['duration']))<.10
PY
a shell input keyevent 4
a shell input keyevent 4
tap 'Your cube'
tap 'Scan six cube faces'
wait_point '0/6 faces · 0/54 stickers' >/dev/null
wait_point 'Capture this face' >/dev/null
wait_point 'Nine-sticker alignment grid' >/dev/null
capture scanner
tap 'Capture this face'
wait_point 'Use this face' >/dev/null
capture scanner-sample
tap 'Use this face'
wait_point '1/6 faces · 9/54 stickers' >/dev/null
capture scanner-progress
tap 'Enter colors by hand'
wait_point 'Check all 54 stickers' >/dev/null
wait_point 'Confirm and solve' >/dev/null
wait_point 'Sticker 9: White' >/dev/null
capture color-review
a shell input keyevent 4
tap 'Settings'
if ! point 'Language · English' >/dev/null; then
  a shell input swipe 400 915 400 460 350
  sleep 1
fi
tap 'Language · English'
tap 'Tiếng Việt'
wait_point 'Trang chủ' >/dev/null
capture vietnamese-option
a shell am force-stop com.aiautotool.rubic
a shell am start -W -n com.aiautotool.rubic/.MainActivity
wait_point 'Chọn bài video' >/dev/null
capture vietnamese-after-relaunch
