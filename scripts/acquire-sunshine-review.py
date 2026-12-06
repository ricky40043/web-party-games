"""Reacquire the publicly distributed source and require exact uploaded VRM hash."""
import hashlib,json,pathlib,struct,sys
d=pathlib.Path('artifacts/sunshine-review')
p=d/'vroid-sunshine.vrm'
b=p.read_bytes()
sha=hashlib.sha256(b).hexdigest()
if sha!='4a34ca87bda2e368e2159597e4351c9906d9c6c67dd3c5154d844184a1cba0c2' or len(b)!=15957680 or hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()!='9de6d6b41cba0e49f5b5d3ae54c632e462bf8c34':raise ValueError('source bytes differ from conversation attachment')
if struct.unpack_from('<III',b)!=(0x46546c67,2,len(b)):raise ValueError('not a GLB')
g=json.loads(b[20:20+struct.unpack_from('<I',b,12)[0]])
meta=g['extensions']['VRMC_vrm']['meta']
row=dict(id='vroid-sunshine',name='Sunshine',collection='VRoid 男性角色',creator='DgDev91',source='https://github.com/DGdev91/SharpCompanion/tree/main/vrm_samples',officialModel='https://github.com/DGdev91/SharpCompanion/blob/main/vrm_samples/Sunshine.vrm',kind='vroid-public-license-1.0',license='https://vrm.dev/licenses/1.0/',size=len(b),sourceSHA256=sha,usage='001-mash-sprint only; peaceful lobby interaction',sourceMeta=meta)
(d/'sources.json').write_text(json.dumps([row],ensure_ascii=False,indent=2)+'\n')
print('PINNED ORIGINAL',sha, len(b))
