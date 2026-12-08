import hashlib, json, sys
from pathlib import Path
p=Path(sys.argv[1])
source=Path(sys.argv[2])
catalog=json.loads(source.read_text())
m=json.loads((p/'manifest.json').read_text())
expected=set(catalog['clips'])
assert len(expected)>=229 and m['version']==catalog['version']
assert m['approved'] is False and set(m['clips'])==expected
assert {f.stem for f in p.glob('*.mp3')}==expected
for k in sorted(expected):
    entry=m['clips'][k]
    assert .5<=entry['duration']<=40 and entry['approved'] is False
    assert hashlib.sha256(catalog['clips'][k]['text'].encode()).hexdigest()==entry['sha256']
    data=(p/(k+'.mp3')).read_bytes()
    assert len(data)>1000 and hashlib.sha256(data).hexdigest()==entry['audio_sha256']
print(f'PASS: {len(expected)} MP3, IDs, script/audio hashes and durations; draft-only.')
