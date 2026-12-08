from pathlib import Path
import json
import os
import re
import shutil

base = Path(__file__).resolve().parent
source = base / 'voice-drafts/vi-rubi-001/hai-dang'
manifest = json.loads((source / 'manifest.json').read_text())
assert manifest['version'] == 'vi-rubi-001' and manifest['approved'] is False
assert manifest['voice'] == 'Hải Đăng' and len(manifest['clips']) == 229
public = base / 'public'
target = public / 'voice-bank/vi-rubi-001'
target.mkdir(parents=True, exist_ok=False)
for key in manifest['clips']:
    assert re.fullmatch(r'[A-Za-z0-9-]+', key)
    shutil.copyfile(source / (key + '.mp3'), target / (key + '.mp3'))
manifest['preview'] = True
(target / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False) + '\n', encoding='utf-8')
sha = os.environ['GITHUB_SHA']
assert re.fullmatch(r'[0-9a-f]{40}', sha)
p = public / 'index.html'
html = p.read_text(encoding='utf-8')
assert html.count('<head>') == 1 and 'name="rubic-release"' not in html
p.write_text(html.replace('<head>', '<head><meta name="robots" content="noindex,nofollow"><meta name="rubic-voice-preview" content="hai-dang"><meta name="rubic-release" content="' + sha + '">', 1), encoding='utf-8')
