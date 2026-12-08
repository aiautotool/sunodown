from pathlib import Path
import json
import os
import re
import shutil
import sys

base = Path(__file__).resolve().parent
source = base / 'voice-drafts/vi-rubi-001/hai-dang'
manifest = json.loads((source / 'manifest.json').read_text())
assert manifest['version'] == 'vi-rubi-001' and manifest['approved'] is False
catalog = json.loads((base / 'voice-handoff/catalog.json').read_text())
assert manifest['voice'] == 'Hải Đăng' and set(manifest['clips']) == set(catalog['clips']) and len(manifest['clips']) >= 229
public = base / 'public'
target = public / 'voice-bank/vi-rubi-001'
target.mkdir(parents=True, exist_ok=False)
for key in manifest['clips']:
    assert re.fullmatch(r'[A-Za-z0-9-]+', key)
    shutil.copyfile(source / (key + '.mp3'), target / (key + '.mp3'))
assert sys.argv[1:] in ([], ['--production'])
production = sys.argv[1:] == ['--production']
sha = os.environ['GITHUB_SHA']
assert re.fullmatch(r'[0-9a-f]{40}', sha)
if production:
    manifest['release'] = sha
else:
    manifest['preview'] = True
(target / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False) + '\n', encoding='utf-8')
p = public / 'index.html'
html = p.read_text(encoding='utf-8')
assert html.count('<head>') == 1 and 'name="rubic-release"' not in html
stamp = '<meta name="rubic-voice-release" content="hai-dang">' if production else '<meta name="robots" content="noindex,nofollow"><meta name="rubic-voice-preview" content="hai-dang">'
p.write_text(html.replace('<head>', '<head>' + stamp + '<meta name="rubic-release" content="' + sha + '">', 1), encoding='utf-8')
