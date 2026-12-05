#!/usr/bin/env python3
"""Measure rhythmic pulse from decoded audio; no prompt BPM used. Requires ffmpeg, numpy, scipy."""
import argparse, hashlib, json, pathlib, subprocess
import numpy as np
from scipy import signal, ndimage, optimize
SR=22050; H=110; N=1024; DT=H/SR
POOLS={'018':['B','C'],'019':['A','D'],'020':['D'],'033':['B'],'034':['C'],'035':['A','D'],'036':['A','D'],'250':['D','A'],'251':['C'],'265':['A','B']}
def decode(p):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(p),'-f','f32le','-ac','1','-ar',str(SR),'-']),dtype=np.float32)
def flux(y):
 f,t,z=signal.stft(y,SR,nperseg=N,noverlap=N-H); a=np.abs(z); bands=[]
 for lo,hi in [(35,150),(150,400),(400,1800),(1800,6000),(6000,10000)]:
  m=a[(f>=lo)&(f<hi)]; x=np.log1p(m/(np.quantile(m,.85)+1e-7)*5); d=np.maximum(0,np.diff(x,axis=1,prepend=x[:,:1])).mean(axis=0); d=ndimage.gaussian_filter1d(d,.9); d/=np.quantile(d,.95)+1e-8; bands.append(d)
 return np.array(bands)
def analyze(p):
 y=decode(p); duration=len(y)/SR; bands=flux(y); e=np.average(bands,axis=0,weights=[2,1,1,1,1]); t=np.arange(len(e))*DT
 ac=signal.correlate(e-e.mean(),e-e.mean(),mode='full')[len(e)-1:]; ac/=ac[0]; lag=np.arange(len(ac))
 def corr(period):return np.interp(period/DT,lag,ac)
 peaks=signal.find_peaks(ac)[0]; cand=[k for k in peaks if 60/160<=k*DT<=60/80]
 def score(period):return .50*corr(period)+.30*corr(2*period)+.20*corr(4*period)
 k=max(cand,key=lambda k:score(k*DT)); per=optimize.minimize_scalar(lambda x:-score(x),bounds=((k-1.5)*DT,(k+1.5)*DT),method='bounded').x
 def coherence(period):
  w=np.exp(-2j*np.pi*t/period); return (abs(np.dot(e,w))/np.sum(e) + .65*abs(np.dot(e,w*w))/np.sum(e) + .5*abs(np.dot(bands[0],w))/np.sum(bands[0]))
 per=optimize.minimize_scalar(lambda x:-coherence(x),bounds=(per*.994,per*1.006),method='bounded',options={'xatol':1e-9}).x
 phases=np.arange(0,per,DT/4); grid=np.arange(0,duration,per); phase_env=.55*e+.45*bands[0]; fold=np.array([np.mean(np.interp(grid[grid+q<duration]+q,t,phase_env)) for q in phases]); phase=phases[np.argmax(fold)]
 nominal=np.arange(phase-per,duration+per,per); nominal=nominal[(nominal>=-.045)&(nominal<duration-.015)]
 beat=[]; errs=[]; strength=[]; low_errors=[]
 for g in nominal:
  idx=np.flatnonzero((t>=max(0,g-.065))&(t<=min(duration,g+.065)))
  if not len(idx):continue
  j=idx[np.argmax(phase_env[idx])]; q=float(t[j]); v=phase_env[j]; strength.append(float(v)); errs.append(q-g)
  low=idx[np.argmax(bands[0,idx])]; low_errors.append(float(t[low]-q))
  beat.append(q)
 err=np.array(errs); st=np.array(strength); strong=st>=max(.25,np.median(st)*.25); weak=[]; refined=[]
 for i,(g,q,ok) in enumerate(zip(nominal,beat,strong)):
  if not ok:weak.append(i)
  refined.append(round(max(0,q if ok else g),4))
 blocks=[]
 for start in range(0,int(duration),10):
  sel=(nominal>=start)&(nominal<start+10)&strong
  blocks.append({'start':start,'medianResidualMs':round(float(np.median(err[sel])*1000),1) if sel.any() else None,'p95AbsResidualMs':round(float(np.quantile(np.abs(err[sel]),.95)*1000),1) if sel.any() else None,'weakBeats':int(np.sum((nominal>=start)&(nominal<start+10)&~strong))})
 p95=float(np.quantile(np.abs(err[strong]),.95))*1000 if strong.any() else 999
 alt=[{'bpm':round(60/(k*DT),2),'correlation':round(float(ac[k]),3)} for k in sorted([k for k in peaks if .23<k*DT<1.6],key=lambda k:ac[k],reverse=True)[:8]]
 octave={'halfBpmCorrelation':round(float(corr(2*per)),3),'doubleBpmCorrelation':round(float(corr(per/2)),3),'beatCorrelation':round(float(corr(per)),3)}
 flags=[]
 if corr(per/2)>corr(per)*.75:flags.append('subdivision ambiguity: double tempo also plausible')
 if corr(2*per)>corr(per)*1.12:flags.append('strong two-beat accents: half tempo also plausible')
 if p95>35 or weak:flags.append('weak or shifted onsets: inspect listed indices and segment residuals')
 if coherence(per)<.12:flags.append('weak whole-track phase coherence')
 if refined and (refined[0]<.035 or 0 in weak):flags.append('first beat at boundary or weak: offset inferred / uncertain')
 return dict(id=p.stem,group=p.stem[0],file=p.name,duration=round(duration,5),sha256=hashlib.sha256(p.read_bytes()).hexdigest(),bpm=round(60/per,3),offset=refined[0],beats=refined,gridOffset=round(float(max(0,nominal[0])),4),period=round(float(per),7),phaseCoherence=round(float(coherence(per)),3),p95ResidualMs=round(p95,1),weakBeatIndices=weak,segments=blocks,octaveCheck=octave,alternatives=alt,flags=flags,confidence='review' if flags else 'strong-auto',medianBassAgreementMs=round(float(np.median(np.abs(low_errors)))*1000,1))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('audio_dir',type=pathlib.Path);ap.add_argument('output',type=pathlib.Path);a=ap.parse_args();tracks=[analyze(p) for p in sorted(a.audio_dir.glob('*.mp3'))]; assert {x['id'] for x in tracks}=={f'{g}{i:02}' for g in 'ABCD' for i in range(1,6)}; out={'version':1,'timeUnit':'seconds','method':'multiband spectral flux / autocorrelation / global phase / local onset peaks','tracks':tracks,'gamePools':{k:[x['id'] for x in tracks if x['group'] in v] for k,v in POOLS.items()}};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(out,indent=2)+'\n')
 for x in tracks:print(x['id'],x['bpm'],x['offset'],len(x['beats']),x['p95ResidualMs'],x['phaseCoherence'],x['flags'],x['segments'])
if __name__=='__main__':main()
