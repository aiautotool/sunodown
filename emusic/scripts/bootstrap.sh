#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Flutter creates missing platform scaffolds only; shared app code is committed.
if [ ! -d android ] || [ ! -d ios ] || [ ! -f web/manifest.json ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  flutter create --platforms=android,ios,web --project-name emusic --org com.aiautotool --no-pub "$tmp/emusic"
  for platform in android ios web; do
    mkdir -p "$platform"
    # Do not overwrite authored entrypoints or user-edited platform settings.
    python3 - "$tmp/emusic/$platform" "$platform" <<'COPY'
from pathlib import Path
import shutil,sys
src,dst=map(Path,sys.argv[1:])
for p in src.rglob('*'):
    r=dst/p.relative_to(src)
    if p.is_dir():
        r.mkdir(parents=True,exist_ok=True)
    elif not r.exists():
        r.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(p,r)
COPY
  done
  if [ ! -f .metadata ]; then cp "$tmp/emusic/.metadata" .metadata; fi
fi
# Mobile app network permission and TTS service visibility.
python3 - <<'PY'
from pathlib import Path
p=Path('android/app/src/main/AndroidManifest.xml')
s=p.read_text()
if 'android.permission.INTERNET' not in s:
    s=s.replace('<application','<uses-permission android:name="android.permission.INTERNET" />\n    <application',1)
if 'android.intent.action.TTS_SERVICE' not in s:
    s=s.replace('<queries>','<queries>\n        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>',1)
p.write_text(s.replace('android:label="emusic"','android:label="eMusic"'))
p=Path('ios/Runner/Info.plist')
s=p.read_text()
p.write_text(s.replace('<string>Emusic</string>','<string>eMusic</string>'))
PY
flutter pub get
