#!/usr/bin/env bash
set -euo pipefail
out="$1"
mkdir -p "$out"
xcrun simctl list devices available -j >"$out/devices.json"
udid=$(python3 - "$out/devices.json" <<'PY'
import json, sys
r=json.load(open(sys.argv[1]))["devices"]
phones=[d for ds in reversed(list(r.values())) for d in ds if d["isAvailable"] and d["name"].startswith("iPhone")]
assert phones, "No iPhone simulator"
phone=next((d for d in phones if d["name"] in ("iPhone 16","iPhone 17")), phones[0])
print(phone["udid"])
PY
)
trap 'xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true' EXIT
xcrun simctl boot "$udid" || true
xcrun simctl bootstatus "$udid" -b >"$out/boot.log" 2>&1
xcrun simctl status_bar "$udid" override --time "9:41" --batteryState charged --batteryLevel 100 || true
xcrun simctl install "$udid" build/ios/iphonesimulator/Runner.app
id=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' build/ios/iphonesimulator/Runner.app/Info.plist)
xcrun simctl launch "$udid" "$id" | tee "$out/launch.txt"
sleep 5
xcrun simctl io "$udid" screenshot "$out/home-en.png"
