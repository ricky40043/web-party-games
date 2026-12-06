"""Extract only the named male character; never export unrelated pack content."""
import hashlib,json,pathlib,zipfile,re
d=pathlib.Path('artifacts/vroid-male-pilot')
zpath=d/'source.zip'
digest=hashlib.sha256(zpath.read_bytes()).hexdigest()
with zipfile.ZipFile(zpath) as z:
    members=z.infolist()
    if len(members)>200 or sum(f.file_size for f in members)>400*1024*1024: raise ValueError('archive budget')
    matches=[f for f in members if f.filename.lower().endswith('.vrm') and re.search(r'vulpek',pathlib.PurePosixPath(f.filename).stem,re.I)]
    if len(matches)!=1: raise ValueError('ambiguous Vulpek source: '+str([f.filename for f in matches]))
    f=matches[0]
    if not 100000<f.file_size<40*1024*1024: raise ValueError('VRM size')
    b=z.read(f); sha=hashlib.sha256(b).hexdigest()
    id='vroid-karindou-vulpek'
    (d/(id+'.vrm')).write_bytes(b)
    row=dict(id=id,name='Vulpek',collection='VRoid 男性角色',source='https://karindou.itch.io/vroid',officialModel='https://karindou.itch.io/vroid',kind='karindou-cc0',creator='華鈴堂。',license='https://creativecommons.org/publicdomain/zero/1.0/',archiveSHA256=digest,member=f.filename,size=len(b),sourceSHA256=sha)
    (d/'sources.json').write_text(json.dumps([row],ensure_ascii=False,indent=2)+'\n')
