import pathlib,zipfile,hashlib,struct,json
d=pathlib.Path('artifacts/vulpek-intake')
p=d/'source.zip'
with zipfile.ZipFile(p) as z:
    files=z.infolist()
    if len(files)>200 or sum(f.file_size for f in files)>400*1024*1024: raise ValueError('archive budget')
    matches=[f for f in files if f.filename.lower().endswith('.vrm') and 'vulpek' in pathlib.PurePosixPath(f.filename).stem.lower()]
    if len(matches)!=1: raise ValueError('ambiguous named VRM: '+str([f.filename for f in matches]))
    f=matches[0]
    if not 100000<f.file_size<40*1024*1024: raise ValueError('VRM budget')
    b=z.read(f)
if struct.unpack_from('<III',b)!=(0x46546c67,2,len(b)):raise ValueError('VRM header')
g=json.loads(b[20:20+struct.unpack_from('<I',b,12)[0]])
e=g.get('extensions',{})
v0=e.get('VRM',{}).get('meta')
v1=e.get('VRMC_vrm',{}).get('meta')
meta=v0 or v1
if not meta:raise ValueError('missing VRM metadata')
if v0:
    if v0.get('licenseName')!='CC0' or v0.get('allowedUserName')!='Everyone' or v0.get('commercialUssageName')!='Allow' or v0.get('violentUssageName')!='Allow' or v0.get('otherLicenseUrl'):raise ValueError('embedded terms require review')
else:
    if v1.get('allowRedistribution') is not True or v1.get('modification')!='allowModificationRedistribution' or v1.get('avatarPermission')!='everyone' or v1.get('commercialUsage')!='corporation':raise ValueError('embedded terms require review')
sha=hashlib.sha256(b).hexdigest()
rows=[]
for n in ['first-batch','next-thirty','third-batch','fourth-batch','fifth-batch','sixth-batch','seventh-batch']:
    rows.extend(json.loads(pathlib.Path(f'docs/vroid-{n}-report.json').read_text())['accepted'])
if len(rows)!=100 or any(x['sourceSHA']==sha or 'vulpek' in (x['id']+' '+x['name']).lower() for x in rows):raise ValueError('existing identity')
report=dict(name='Vulpek',creator='華鈴堂。',publisher='https://karindou.itch.io/vroid',sourceSHA256=sha,archiveSHA256=hashlib.sha256(p.read_bytes()).hexdigest(),member=f.filename,bytes=len(b),embedded=meta,skins=len(g.get('skins',[])),status='source acquired; requires independent license/visual and game review',accepted=False)
(d/'source-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False))
# Do not publish the full archive: another character has NSFW textures.
(d/'vulpek.vrm').write_bytes(b)
