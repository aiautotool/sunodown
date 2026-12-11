from pathlib import Path
import json
import os
import re
import shutil
import sys
import hashlib
import io
import tarfile
from urllib.request import urlopen

base = Path(__file__).resolve().parent
source = base / 'voice-drafts/vi-rubi-001/hai-dang'
manifest = json.loads((source / 'manifest.json').read_text())
assert manifest['version'] == 'vi-rubi-001' and manifest['approved'] is False
catalog = json.loads((base / 'voice-handoff/catalog.json').read_text())
assert manifest['voice'] == 'Hải Đăng' and set(manifest['clips']) == set(catalog['clips']) and len(manifest['clips']) >= 229
public = base / 'public'
# Unmodified MPL-2.0 library. Verify the package before publishing it.
vendor = public / 'vendor'
vendor.mkdir(exist_ok=True)
with urlopen('https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.5.tgz', timeout=20) as response:
    archive = response.read(16 * 1024 * 1024)
expected = '8361fe4dd03470ab3333864a69ef49b33c5628b5299ad7b525efc5f5363912dd2e3bd6ba93cd95ec71ab2375fd453e882c538add58b69c1f528e27d69f9cb23f'
if hashlib.sha512(archive).hexdigest() != expected:
    raise RuntimeError('Unexpected Mediabunny package digest')
with tarfile.open(fileobj=io.BytesIO(archive), mode='r:gz') as package:
    for source_name, target_name in [
        ('package/dist/bundles/mediabunny.min.mjs', 'mediabunny.min.mjs'),
        ('package/LICENSE', 'MEDIABUNNY-LICENSE.txt'),
    ]:
        (vendor / target_name).write_bytes(package.extractfile(source_name).read())
(vendor / 'MEDIABUNNY-SOURCE.txt').write_text(
    'Mediabunny 1.66.5 by Vanilagy, MPL-2.0; unmodified.\n'
    'Source code: https://github.com/Vanilagy/mediabunny/tree/52ca0157194bad6ae3f2a4238cf7cffaa7b8449a\n',
    encoding='utf-8',
)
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
    # Bind an open page to the approved audio bytes, not to unrelated UI deploys.
    audio_hashes = [[key, manifest['clips'][key]['audio_sha256']] for key in sorted(manifest['clips'])]
    assert all(re.fullmatch(r'[0-9a-f]{64}', digest) for _, digest in audio_hashes)
    voice_fingerprint = hashlib.sha256(json.dumps(audio_hashes, separators=(',', ':')).encode('ascii')).hexdigest()
else:
    manifest['preview'] = True
(target / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False) + '\n', encoding='utf-8')
p = public / 'index.html'
html = p.read_text(encoding='utf-8')
assert html.count('<head>') == 1 and 'name="rubic-release"' not in html
stamp = ('<meta name="rubic-voice-release" content="hai-dang"><meta name="rubic-voice-fingerprint" content="' + voice_fingerprint + '">') if production else '<meta name="robots" content="noindex,nofollow"><meta name="rubic-voice-preview" content="hai-dang">'
p.write_text(html.replace('<head>', '<head>' + stamp + '<meta name="rubic-release" content="' + sha + '">', 1), encoding='utf-8')
