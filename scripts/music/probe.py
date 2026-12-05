#!/usr/bin/env python3
"""Reproduce QA measurements/optional audition WAVs. Does not edit the catalog."""
import argparse, array, hashlib, json, math, pathlib, subprocess, sys, wave
p=argparse.ArgumentParser(); p.add_argument("music",type=pathlib.Path)
p.add_argument("--auditions",type=pathlib.Path); a=p.parse_args()
hz=16000
catalog=json.loads((a.music/"catalog.json").read_text())
tracks={t["id"]:t for t in catalog["tracks"]}
def raw(t):
    path=a.music/t["file"]
    assert hashlib.sha256(path.read_bytes()).hexdigest()==t["sha256"],path
    result=array.array("h",subprocess.check_output([
        "ffmpeg","-nostdin","-v","error","-xerror","-i",str(path),"-map","0:a:0",
        "-ac","1","-ar",str(hz),"-f","s16le","-"]))
    if sys.byteorder!="little": result.byteswap()
    assert len(result)==40*hz,(path,len(result))
    return result
def rms(x): return math.sqrt(sum(v*v for v in x)/max(1,len(x)))
def db(x): return 20*math.log10(max(x,0.01))
def amp(x,start,end): return db(rms(x[round(start*hz):round(end*hz)]))
def onset(x):
    step=hz//100
    return next(i/hz for i in range(0,len(x),step)
                if rms(x[i:i+step])>=32768*10**(-50/20))
def wav(name,x):
    dst=a.auditions/name
    with wave.open(str(dst),"wb") as w:
        w.setparams((1,2,hz,0,"NONE","not compressed"))
        if sys.byteorder!="little": x.byteswap()
        w.writeframes(x.tobytes())
def clamp(x): return min(32767,max(-32768,round(x)))
def aud_intro(x,b,omit):
    x=x[:hz*6]
    for beat in b[omit:]:
        i=round(beat*hz)
        if i>=len(x): break
        for j in range(min(hz//25,len(x)-i)):
            x[i+j]=clamp(x[i+j]*0.8+7300*math.sin(2*math.pi*1000*j/hz)*math.exp(-j/(hz*.009)))
    return x
def aud_seam(x,left,right):
    i,j=round(left*hz),round(right*hz)
    fade=int(hz*.025)
    segment=x[i-hz*2:i]+x[j:j+hz*3]
    for k in range(fade):
        v=(k+1)/fade
        segment[2*hz-fade+k]=clamp(segment[2*hz-fade+k]*(1-v)+x[j-fade+k]*v)
    return segment
if a.auditions: a.auditions.mkdir(parents=True,exist_ok=True)
for name,t in tracks.items():
    x=raw(t)
    b=t["beats"]
    actual=onset(x)
    if name in ("A03","A05"):
        count=sum(v+0.015<actual for v in b)
        print(f"{name}: audible onset≈{actual:.2f}s, clear pre-audio {b[:count]}, first retained {b[count]:.4f}s")
        if a.auditions:
            wav(f"{name}-original-click.wav",aud_intro(x,b,0))
            wav(f"{name}-post-silence-click.wav",aud_intro(x,b,count))
    if name in ("D03","D05"):
        cur=(int((len(b)-4)/4)*4,4)
        pairs=(cur,(64,32),(60,24)) if name=="D03" else (cur,(64,20))
        for i,j in pairs:
            l,r=b[i],b[j]
            assert i%4==j%4 and r+(45-l)<=t["duration"],(name,i,j)
            pre=abs(amp(x,l-.1,l)-amp(x,r-.1,r))
            post=abs(amp(x,l,l+.1)-amp(x,r,r+.1))
            print(f"{name} [{i}] {l:.4f}s ⇢ [{j}] {r:.4f}s | pre={pre:.1f} dB, post={post:.1f} dB | max output={l+t['duration']-r:.3f}s")
            if a.auditions: wav(f"{name}-seam-{i}-to-{j}.wav",aud_seam(x,l,r))
print(f"All {len(tracks)} MP3s match catalog SHA-256 and decode to 40.000 s.")
