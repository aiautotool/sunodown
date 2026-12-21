#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Flutter creates missing platform scaffolds only; shared app code is committed.
flutter create --platforms=android,ios,web --project-name emusic --org com.aiautotool --no-pub .
# Mobile app network permission and TTS service visibility.
python3 - <<'PY'
from pathlib import Path
p=Path('android/app/src/main/AndroidManifest.xml')
s=p.read_text()
if 'android.permission.INTERNET' not in s:
    s=s.replace('<application','<uses-permission android:name="android.permission.INTERNET" />\n    <application',1)
if 'android.intent.action.TTS_SERVICE' not in s:
    s=s.replace('<queries>','<queries>\n        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>',1)
p.write_text(s)
p=Path('ios/Runner/Info.plist')
s=p.read_text()
p.write_text(s.replace('<string>Emusic</string>','<string>eMusic</string>'))
PY
flutter pub get
