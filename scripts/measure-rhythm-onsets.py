"""DEPRECATED: Use `node scripts/measure-rhythm-onsets.mjs` instead.

This legacy numpy script mixed low-frequency kick delay with snare peaks and
searched ±38ms per beat independently, which introduced 45–81ms artificial
jitter into strict-grid tracks. Kept only for historical reference.
"""
raise SystemExit("Use `node scripts/measure-rhythm-onsets.mjs` instead.")
import numpy as np,glob,subprocess,re,json
tracks=re.findall(r"file: '(custom/.*?.mp3)', bpm: (\d+), offset: ([.0-9]+)",open('frontend/src/sdk/custom-tracks.ts').read())
out={}
for path,bpm,offset in tracks:
 x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i','frontend/public/media/music/'+path,'-ar','12000','-ac','1','-f','f32le','-']),dtype=np.float32)
 f=np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x,384)[::36]*np.hanning(384)))
 # positive flux by bass, snare and high-frequency bands, 3ms hop
 bands=[]
 for lo,hi in [(1,6),(7,48),(64,175)]:
  a=np.maximum(0,np.diff(f[:,lo:hi],n=1,axis=0)).sum(axis=1)
  bands.append(a/np.percentile(a,98))
 strength=np.maximum(bands[0],np.sqrt(bands[1]*bands[2]))
 t=np.arange(len(strength))*3+13
 period=60000/int(bpm)
 grid=np.arange(float(offset)*1000,39990,period)
 def peak(t0):
  i=np.where(abs(t-t0)<75)[0]; j=i[strength[i].argmax()]
  return t[j]-t0,strength[j]

 # Estimate phase robustly, then only move individual beats to a nearby attack.
 phase=float(np.median([peak(b)[0] for b in grid]))
 def onset(b):
  idx=np.where(abs(t-b-phase)<=38)[0]
  if not len(idx):return None
  j=idx[strength[idx].argmax()]
  return int(t[j]) if strength[j]>=.73 else None
 hits=[onset(b) for b in grid]
 times=[h if h is not None else round(b+phase) for h,b in zip(hits,grid)]
 weak=[i for i in range(1,len(grid)-1,2) if all(hits[i-1:i+2])]
 halves={i:onset(b+period/2) for i,b in enumerate(grid[:-1]) if hits[i] and hits[i+1] and onset(b+period/2)}
 out[path]=dict(ms=times,weak=weak,halves=halves)
 print(path,len(times),len(weak),len(halves))
with open('frontend/src/sdk/beat-evidence.json','w') as f:
 f.write('{\n'+',\n'.join('  '+json.dumps(k)+': '+json.dumps(v) for k,v in out.items())+'\n}\n')
