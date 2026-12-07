"""Create an *unreviewed* VRoid game-animation pilot from the pinned CC0 VRM0 source.
Only standard glTF is exported. VRM-specific spring bones/MToon settings are not preserved.
No source or production manifest is changed.
"""
import hashlib, json, math, struct, sys
from pathlib import Path

SOURCE_SHA = 'eaf902e041a7a810f1423599ae75682f61184ab6ef0206da9a8ed9caa8ec3a9d'
CLIPS = ('idle','run','jump','attack','swing','hit','fall','wave','victory','lose')
I=(0.,0.,0.,1.)
def mul(a,b):
    x,y,z,w=a; X,Y,Z,W=b
    return (w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z)
def inv(q): return (-q[0],-q[1],-q[2],q[3])
def norm(q):
    d=math.sqrt(sum(x*x for x in q))
    if not d: raise ValueError('zero quaternion')
    return tuple(x/d for x in q)
def axis(n, degrees):
    a=math.radians(degrees)/2
    q=[0.,0.,0.,math.cos(a)];q[n]=math.sin(a)
    return tuple(q)
def vec(q,v): return mul(mul(q,(*v,0)),inv(q))[:3]
def read_glb(p):
    b=p.read_bytes()
    if len(b)<20 or struct.unpack_from('<III',b)!=(0x46546c67,2,len(b)):raise ValueError('invalid GLB')
    off=12;chunks={}
    while off<len(b):
        n,t=struct.unpack_from('<II',b,off);off+=8
        if off+n>len(b) or t in chunks:raise ValueError('invalid chunk')
        chunks[t]=b[off:off+n];off+=n
    return json.loads(chunks[0x4e4f534a]),bytearray(chunks[0x004e4942])
def write_glb(p,g,b):
    while len(b)%4:b.append(0)
    g['buffers'][0]['byteLength']=len(b)
    j=json.dumps(g,separators=(',',':')).encode()
    j+=b' '*(-len(j)%4)
    p.write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b)
def generate(src,out,expected_sha=SOURCE_SHA):
    if hashlib.sha256(src.read_bytes()).hexdigest()!=expected_sha:raise ValueError('unpinned source')
    g,b=read_glb(src)
    ext=g['extensions']; v1='VRMC_vrm' in ext
    # The caller checks the pinned source and its exact license before conversion.
    vrm=ext['VRMC_vrm' if v1 else 'VRM']
    bones={k:v['node'] for k,v in vrm['humanoid']['humanBones'].items()} if v1 else {x['bone']:x['node'] for x in vrm['humanoid']['humanBones']}
    nodes=g['nodes'];parents={}
    for i,n in enumerate(nodes):
        for c in n.get('children',[]):parents[c]=i
    def rest(i):
        n=nodes[i]
        if 'matrix' in n:raise ValueError('matrix rest transform needs explicit review')
        q=norm(n.get('rotation',I));t=n.get('translation',[0,0,0]);s=n.get('scale',[1,1,1])
        if len(s)!=3 or any(not math.isfinite(x) or x<=0 for x in s):raise ValueError('invalid bone scale')
        if i not in parents:return q,t,tuple(s)
        pq,pt,ps=rest(parents[i]);scaled=tuple(a*b for a,b in zip(t,ps))
        return mul(pq,q),tuple(a+c for a,c in zip(pt,vec(pq,scaled))),tuple(a*b for a,b in zip(ps,s))
    def world(i):
        q,t,_=rest(i)
        return q,t
    names=['hips','spine','head','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg']
    if not all(n in bones for n in names):raise ValueError('missing required bone')
    side={}
    for k in ('left','right'):
        _,a=world(bones[k+'UpperArm']);_,e=world(bones[k+'LowerArm'])
        if abs(e[0]-a[0])<.04:raise ValueError('not a horizontal T pose')
        side[k]=1 if e[0]>a[0] else -1
    if side['left']==side['right']:raise ValueError('ambiguous arm orientation')
    # Authored skeletal test motions, not motion capture; visual review still required.
    # Angles: torso pitch, head pitch, L/R shoulder pitch, L/R arm elevation,
    # L/R elbow bend, L/R thigh pitch, L/R knee bend.
    neutral=[0,0,0,0,12,12,12,12,0,0,4,4]
    def pose(**kw):
        p=neutral.copy()
        for k,v in kw.items():p[int(k[1:])]=v
        return p
    def sample(name,u):
        w=math.sin(2*math.pi*u); c=math.cos(2*math.pi*u); h=math.sin(math.pi*u)
        if name=='idle':return pose(a0=2*w,a1=3*w,a2=4*w,a3=-4*w)
        if name=='run':return pose(a0=12,a2=-42*w,a3=42*w,a6=65,a7=65,a8=47*w,a9=-47*w,a10=65*max(0,w),a11=65*max(0,-w))
        if name=='jump':return pose(a0=-8*h,a2=35*h,a3=35*h,a4=75*h+12,a5=75*h+12,a8=25*h,a9=25*h,a10=40*h,a11=40*h)
        if name=='attack':return pose(a0=15*h,a3=95*h,a7=70*(1-h)+12,a8=20*h,a9=-15*h)
        if name=='swing':return pose(a0=10*h,a2=65*w,a3=65*w,a4=35*h+12,a5=35*h+12,a6=45,a7=45)
        if name=='hit':return pose(a0=-24*h,a1=15*h,a2=-35*h,a3=-35*h,a4=45*h+12,a5=45*h+12)
        if name=='fall':return pose(a0=70*h,a1=15*h,a2=35*w,a3=-35*w,a4=50*h+12,a5=50*h+12,a8=25*w,a9=-25*w,a10=35*h,a11=35*h)
        if name=='wave':return pose(a5=95*h+12,a7=65*h+12,a3=18*w*h)
        if name=='victory':return pose(a4=120*h+12,a5=120*h+12,a6=20+15*w,a7=20-15*w,a0=-5*h)
        if name=='lose':return pose(a0=18*h,a1=25*h,a2=12*h,a3=12*h)
        raise ValueError(name)
    def append(values,typ):
        width={'SCALAR':1,'VEC4':4}[typ]
        while len(b)%4:b.append(0)
        off=len(b);b.extend(struct.pack('<'+'f'*len(values),*values))
        v=len(g['bufferViews']);g['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(values)*4})
        a=len(g['accessors']);entry={'bufferView':v,'componentType':5126,'count':len(values)//width,'type':typ}
        if typ=='SCALAR':entry.update(min=[min(values)],max=[max(values)])
        g['accessors'].append(entry);return a
    def delta(name,p):
        if name=='hips':return axis(0,p[0]*.45)
        if name=='spine':return axis(0,p[0]*.55)
        if name=='head':return axis(0,p[1])
        k='left' if name.startswith('left') else 'right';i=0 if k=='left' else 1
        if name.endswith('UpperArm'):return mul(axis(0,p[2+i]),axis(2,side[k]*(p[4+i]-90)))
        if name.endswith('LowerArm'):return axis(1,side[k]*p[6+i])
        if name.endswith('UpperLeg'):return axis(0,p[8+i])
        if name.endswith('LowerLeg'):return axis(0,-p[10+i])
        return I
    g['animations']=[]
    for clip in CLIPS:
        duration={'run':.7,'attack':.55,'hit':.45,'jump':.8,'fall':1.,'wave':1.4}.get(clip,1.2)
        times=[i*duration/16 for i in range(17)]
        time=append(times,'SCALAR');samplers=[];channels=[]
        for name in names:
            n=bones[name];q=norm(nodes[n].get('rotation',I));pq=world(parents[n])[0] if n in parents else I
            vals=[]
            for i in range(17):
                d=delta(name,sample(clip,i/16))
                # Keep local bone rotations in the model's humanoid basis for VRM 1.0 too.
                # A world-facing 180-degree correction here inverted the shoulder axis on VRM 1.0 avatars.
                result=norm(mul(mul(mul(inv(pq),d),pq),q))
                if vals and sum(a*c for a,c in zip(vals[-4:],result))<0:result=tuple(-x for x in result)
                vals.extend(result)
            output=append(vals,'VEC4')
            channels.append({'sampler':len(samplers),'target':{'node':n,'path':'rotation'}})
            samplers.append({'input':time,'output':output,'interpolation':'LINEAR'})
        g['animations'].append({'name':clip,'samplers':samplers,'channels':channels})
    # Export standard glTF; ignore VRM runtime-only spring bones and MToon.
    def strip(obj):
        if isinstance(obj,dict):
            if 'extensions' in obj:
                obj['extensions']={k:v for k,v in obj['extensions'].items() if k!='VRM' and not k.startswith('VRMC_')}
                if not obj['extensions']:obj.pop('extensions')
            for v in obj.values():strip(v)
        elif isinstance(obj,list):
            for v in obj:strip(v)
    strip(g)
    for k in ('extensionsUsed','extensionsRequired'):
        if k in g:g[k]=[e for e in g[k] if e!='VRM' and not e.startswith('VRMC_')]
    g.setdefault('extras',{})['pilotSourceSHA256']=expected_sha
    write_glb(out,g,b)
    print(json.dumps({'source':expected_sha,'clips':list(CLIPS),'animatedBones':names,'front':'-Z','reviewed':False}))
if __name__=='__main__':
    generate(Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3] if len(sys.argv)>3 else SOURCE_SHA)
