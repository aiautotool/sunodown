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
# Bundle Latin extended (Pinyin, Vietnamese) and CJK rather than depending on system/browser fonts.
mkdir -p assets/fonts
font_base="https://raw.githubusercontent.com/google/fonts/main/ofl"
fetch_font() {
  if [ ! -s "$2" ]; then
    curl --fail --location --retry 3 --max-time 120 "$1" -o "$2.tmp"
    mv "$2.tmp" "$2"
  fi
}
fetch_font "$font_base/notosans/NotoSans%5Bwdth,wght%5D.ttf" assets/fonts/NotoSans.ttf
fetch_font "$font_base/notosanssc/NotoSansSC%5Bwght%5D.ttf" assets/fonts/NotoSansSC.ttf
fetch_font "$font_base/notosans/OFL.txt" assets/fonts/OFL-NotoSans.txt
fetch_font "$font_base/notosanssc/OFL.txt" assets/fonts/OFL-NotoSansSC.txt
python3 - <<'FONT'
from pathlib import Path
for f in Path('assets/fonts').glob('*.ttf'):
    assert f.stat().st_size < 25*1024*1024 and f.stat().st_size > 10000
    with f.open('rb') as p: assert p.read(4) in (b'\x00\x01\x00\x00',b'OTTO')
FONT
flutter pub get
