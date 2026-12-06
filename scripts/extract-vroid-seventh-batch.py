"""Read the publisher's archive safely; record exact original source bytes."""
import hashlib,json,pathlib,re,zipfile,sys
root=pathlib.Path('artifacts/vroid-seventh-batch')
cfg=next(x for x in json.loads(pathlib.Path('scripts/vroid-seventh-batch-sources.json').read_text()) if x['key']==sys.argv[1])
d=root/cfg['key']
zpath=d/'source.zip'
digest=hashlib.sha256(zpath.read_bytes()).hexdigest()
if cfg.get('expectedSHA') and digest != cfg['expectedSHA']: raise ValueError('publisher ZIP changed since first verified acquisition')
with zipfile.ZipFile(zpath) as z:
    entries=z.infolist()
    if len(entries)>300 or sum(x.file_size for x in entries)>400*1024*1024: raise ValueError('unexpected archive size')
    readmes=[x for x in entries if pathlib.PurePosixPath(x.filename).name.lower()=='readme.txt' and x.file_size<200000]
    if len(readmes)!=1: raise ValueError('missing unique publisher README.txt')
    terms=z.read(readmes[0]).decode('utf-8-sig')
    (d/'publisher-readme.txt').write_text(terms)
    if not re.search(r'\bCC0\b|Creative Commons Zero',terms,re.I): raise ValueError('archive licence not CC0')
    if not all(re.search(r'\b'+re.escape(n)+r'\b',terms,re.I) for n,_ in cfg['characters']): raise ValueError('archive README lacks full named source list')
    files=[x for x in entries if x.filename.lower().endswith('.vrm')]
    if len(files)!=16: raise ValueError('unexpected VRM count '+str(len(files)))
    rows=[]; used=set(); hashes=set()
    for name,num in cfg['characters']:
        def matching(x):
            stem=pathlib.PurePosixPath(x.filename).stem
            return bool(re.search(r'(?<![A-Za-z0-9])'+re.escape(name)+r'(?![A-Za-z0-9])',stem,re.I) or re.search(r'(?<!\d)'+str(num)+r'(?!\d)',stem))
        m=[x for x in files if matching(x)]
        if len(m)!=1 or m[0].filename in used: raise ValueError('ambiguous archive member '+name+': '+str([x.filename for x in m]))
        f=m[0]
        if f.file_size<100000 or f.file_size>30*1024*1024: raise ValueError('unexpected VRM size')
        raw=z.read(f); sha=hashlib.sha256(raw).hexdigest()
        if sha in hashes: raise ValueError('duplicate raw model')
        used.add(f.filename);hashes.add(sha)
        id='broadside-'+str(num)
        (d/(id+'.vrm')).write_bytes(raw)
        rows.append(dict(id=id,name=name,number=num,source=cfg['page'],archive=cfg['archive'],archiveSHA256=digest,member=f.filename,size=len(raw),sourceSHA256=sha,creator=cfg['creator'],license=cfg['license'],officialModel=cfg['page'],kind='broadside-cc0',collection=cfg['collection'],pack=cfg['key']))
    (d/'sources.json').write_text(json.dumps(rows,indent=2)+'\n')
print('VERIFIED ZIP',digest,'16 distinct original files')
