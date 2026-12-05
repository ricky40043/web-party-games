"""Independent onsets from captured browser PCM; never treats grid markers as audio peaks."""
import argparse, csv, json
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import stft, find_peaks
from scipy.ndimage import median_filter, gaussian_filter1d


def peaks_pcm(path, mask_path, variant):
    sr, x = wavfile.read(path)
    x = x.astype(np.float64) / 32768
    if x.ndim == 1:
        x = x[:, None]
    valid = np.fromfile(mask_path, dtype=np.uint8)
    if len(valid) != len(x):
        raise ValueError('PCM and coverage sizes differ')
    prefix = np.r_[0, np.cumsum(valid, dtype=np.int64)]
    def coverage(lo, hi):
        lo = np.clip(lo, 0, len(valid)); hi = np.clip(hi, lo, len(valid))
        return (prefix[hi] - prefix[lo]) / np.maximum(1, hi-lo)
    if variant == 'A':
        # The original cue has no backing track: first sustained rise above -54 dBFS.
        hop = 256
        n = len(x)//hop
        rms = np.sqrt(np.mean(x[:n*hop].reshape(n, hop, -1)**2, axis=(1,2)))
        start = np.arange(n)*hop
        good = coverage(start, start+hop) >= .98
        active = rms >= .002
        candidates = np.flatnonzero(active[1:] & ~active[:-1] & good[1:] & good[:-1])+1
        ts = start[candidates]/sr
        strength = rms[candidates]
    else:
        # Same target-independent 3-band flux detector used for original C02 WAV.
        f,t,z = stft(x.T,fs=sr,nperseg=1024,noverlap=768,boundary='zeros',padded=True,axis=-1)
        mag = np.sqrt(np.mean(abs(z)**2,axis=0)); hop=t[1]-t[0]
        features=[]
        for lo,hi in [(40,180),(180,2000),(2000,10000)]:
            a=mag[(f>=lo)&(f<hi)]
            floor=max(np.percentile(a,75)*.15,1e-7)
            flux=np.maximum(0,np.diff(np.log1p(a/floor),axis=1,prepend=np.log1p(a[:,:1]/floor))).mean(axis=0)
            flux=gaussian_filter1d(flux,.7)
            residual=np.maximum(0,flux-median_filter(flux,size=171,mode='nearest'))
            features.append(residual/max(np.percentile(residual,95),1e-9))
        low,mid,high=features; strength=.55*low+.30*mid+.15*high
        ix,_=find_peaks(strength,height=.38,prominence=.25,distance=round(.075/hop))
        ix=ix[(low[ix]>=.35)|((mid[ix]>=.85)&(strength[ix]>=.60))]
        centers=np.round(t[ix]*sr).astype(int)
        ix=ix[coverage(centers-1024,centers+1024)>=.98]
        ts=t[ix];strength=strength[ix]
    return sr,valid,ts,strength


def stats(values):
    a=np.asarray(values,dtype=float)
    a=a[np.isfinite(a)]
    if not len(a):return {'n':0,'median_abs_ms':None,'p95_abs_ms':None,'max_abs_ms':None,'median_signed_ms':None}
    return {'n':len(a),'median_abs_ms':round(float(np.median(abs(a))),3), 'p95_abs_ms':round(float(np.percentile(abs(a),95)),3),'max_abs_ms':round(float(max(abs(a))),3),'median_signed_ms':round(float(np.median(a)),3)}


def write(path,rows):
    with path.open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)


def main():
    p=argparse.ArgumentParser();p.add_argument('directory',type=Path);args=p.parse_args();root=args.directory
    result=json.loads((root/'results.json').read_text())
    rows=[];summary=[];detected=[];clock=[];by_client={}
    for label,init,run,cap in zip(['A1','A2','B1','B2'],result['init'],result['full'],result['captures']):
        assert cap['client']==label
        sr,mask,ts,ss=peaks_pcm(root/(label+'-render.wav'),root/(label+'-coverage.bin'),label[0])
        for t,s in zip(ts,ss):detected.append({'client':label,'onset_s':round(float(t),6),'strength':round(float(s),6)})
        used=set();local=[]
        for e,s in zip(run['events'],run['scores']):
            assert e['i']==s['i'];target=e['target'];ix=int(round(target*sr));win=round(.1*sr)
            coverage=float(mask[max(0,ix-win):min(len(mask),ix+win)].mean())
            choices=[int(k) for k in np.flatnonzero(abs(ts-target)<=.1) if k not in used]
            # Keep unobserved windows separate from actual no-onset matches.
            k=min(choices,key=lambda k:abs(ts[k]-target)) if choices and coverage>=.95 else None
            t=float(ts[k]) if k is not None else None
            if k is not None:used.add(k)
            onset_context=e['scheduledContextSec']+t-target if t is not None else None
            output_wall=None
            if t is not None and (e.get('outputContextSec') or 0)>0 and (e.get('outputPerformanceMs') or 0)>0:
                # Browser output timestamp extrapolation, not hardware/acoustic measurement.
                output_wall=init['timeOrigin']+e['outputPerformanceMs']+1000*(onset_context-e['outputContextSec'])
            target_wall=s['wallMs']-1000*(s['judgeSec']-target)
            row={'client':label,'beat':e['i']+1,'accent':int(e['i']%4==0),'target_s':target,'window_coverage_pct':round(coverage*100,3),'status':'matched' if k is not None else 'capture_gap' if coverage<.95 else 'no_onset','onset_s':t,'onset_error_ms':(t-target)*1000 if t is not None else None,'onset_strength':float(ss[k]) if k is not None else None,'candidates':len(choices),'callback_audio_minus_judge_ms':(e['audioSec']-e['judgeSec'])*1000,'input_planned_offset_ms':(s['plannedInput']-target)*1000,'input_actual_offset_ms':s['hit']['offsetMs'],'input_jitter_ms':(s['judgeSec']-s['plannedInput'])*1000,'grade':s['hit']['grade'],'points':s['hit']['points'],'output_timestamp_est_wall_ms':output_wall,'output_est_minus_judge_target_ms':output_wall-target_wall if output_wall is not None else None,'input_minus_output_est_ms':s['wallMs']-output_wall if output_wall is not None else None,'input_minus_output_minus_planned_ms':s['wallMs']-output_wall-1000*(s['plannedInput']-target) if output_wall is not None else None}
            local.append(row);rows.append(row)
        by_client[label]=local
        for scope,rr in [('all',local),('accent4',[r for r in local if r['accent']])]:
            matches=[r for r in rr if r['status']=='matched'];missing=[r for r in rr if r['status']!='matched']
            summary.append({'client':label,'scope':scope,'capture_pct':round(cap['covered']/cap['frames']*100,3),'expected':len(rr),'matched':len(matches),'match_pct':round(len(matches)/len(rr)*100,2),'capture_gaps':sum(r['status']=='capture_gap' for r in rr),'no_onset':sum(r['status']=='no_onset' for r in rr),'within80':sum(abs(r['onset_error_ms'])<=80 for r in matches),**stats([r['onset_error_ms'] for r in matches]),'missing_beats':';'.join(str(r['beat']) for r in missing),'detected_onsets':len(ts)})
        for metric in ['callback_audio_minus_judge_ms','input_jitter_ms','output_est_minus_judge_target_ms','input_minus_output_minus_planned_ms']:
            clock.append({'client':label,'metric':metric,**stats([r[metric] for r in local if r[metric] is not None])})
    pair=[]
    for variant in ['A','B']:
        for x,y in zip(by_client[variant+'1'],by_client[variant+'2']):
            pair.append({'variant':variant,'beat':x['beat'],'target_s':x['target_s'],'both_matched':int(x['status']==y['status']=='matched'),'pcm_onset_delta_ms':(y['onset_s']-x['onset_s'])*1000 if x['onset_s'] is not None and y['onset_s'] is not None else None,'estimated_output_delta_ms':y['output_timestamp_est_wall_ms']-x['output_timestamp_est_wall_ms'] if x['output_timestamp_est_wall_ms'] is not None and y['output_timestamp_est_wall_ms'] is not None else None,'score_offset_delta_ms':y['input_actual_offset_ms']-x['input_actual_offset_ms']})
    for name,data in [('onset_events.csv',rows),('onset_summary.csv',summary),('onset_pairs.csv',pair),('detected_onsets.csv',detected),('clock_summary.csv',clock)]:write(root/name,data)
    for r in summary:print(r)
    for variant in ['A','B']:
        rr=[r for r in pair if r['variant']==variant]
        for metric in ['pcm_onset_delta_ms','estimated_output_delta_ms','score_offset_delta_ms']:
            print(variant,metric,stats([r[metric] for r in rr if r[metric] is not None]))

if __name__=='__main__':main()
