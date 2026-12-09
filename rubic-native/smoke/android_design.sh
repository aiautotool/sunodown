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
nodes=list(ET.parse(sys.argv[1]).iter("node"))
needle=sys.argv[2]
matches=lambda n: (n.get("text",""),n.get("content-desc",""))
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
wait_point 'Chọn bài video' >/dev/null
capture home
tap 'Chọn bài video'
wait_point 'Bắt đầu luyện Cá vàng' >/dev/null
capture library
if ! point 'Dấu cộng trắng lệch tâm' >/dev/null; then
  a shell input swipe 400 890 400 470 400
  sleep 1
fi
tap 'Dấu cộng trắng lệch tâm'
wait_point 'Video hướng dẫn' >/dev/null
wait_point 'Nước 1/1' >/dev/null
capture lesson
wait_point 'Nước tiếp theo' >/dev/null
tap 'Nước tiếp theo'
wait_point 'Đã hoàn thành' >/dev/null
capture lesson-complete
a shell input keyevent 4
tap 'Rubik thật'
tap 'Quét sáu mặt Rubik'
wait_point '0/6 mặt · 0/54 ô' >/dev/null
wait_point 'Chụp mặt này' >/dev/null
wait_point 'Khung căn đủ 9 ô' >/dev/null
capture scanner
tap 'Chụp mặt này'
wait_point 'Dùng mặt này' >/dev/null
capture scanner-sample
tap 'Dùng mặt này'
wait_point '1/6 mặt · 9/54 ô' >/dev/null
capture scanner-progress
tap 'Về nhập tay'
wait_point 'Kiểm tra 54 ô màu' >/dev/null
wait_point 'Xác nhận & giải nhanh' >/dev/null
wait_point 'Ô 9: Trắng' >/dev/null
capture color-review
