import asyncio, json, csv, time, os, hashlib, base64, wave
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parent
async def main():
    html=(ROOT/'preview.html').read_text().replace('/*__LOGIC__*/',(ROOT/'compiled/logic.js').read_text())
    encoded=base64.b64encode((ROOT/'C02-034-qa.wav').read_bytes()).decode()
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
        version=browser.version;pages=[];errors=[]
        for mode in ['A','A','B','B']:
            c=await browser.new_context();page=await c.new_page();page.on('pageerror',lambda e:errors.append(str(e)));await page.set_content(html);await page.wait_for_function('!!window.qa');pages.append(page)
        async def call_all(expr,arg=None):return await asyncio.gather(*(x.evaluate(expr,arg) for x in pages))
        init=await asyncio.gather(*(x.evaluate('([m,bytes])=>qa.init(m,bytes)',[m,encoded if m=='B' else None]) for x,m in zip(pages,['A','A','B','B'])))
        assert [x['actual'] for x in init]==['A','A','B','B'],init
        await call_all('t=>qa.start(t)',time.time()*1000+500)
        await asyncio.sleep(7)
        await call_all('()=>qa.pause()')
        before=await call_all('()=>qa.read()');await asyncio.sleep(1.2);after=await call_all('()=>qa.read()')
        for a,b in zip(before,after):assert a['position']==b['position'] and a['judge']==b['judge'] and len(a['events'])==len(b['events']) and len(a['scores'])==len(b['scores'])
        await call_all('t=>qa.resume(t)',time.time()*1000+500)
        await asyncio.gather(*(x.wait_for_function('!qa.read().running && qa.read().scores.length===68',timeout=55000) for x in pages))
        full=await call_all('()=>qa.read()')
        (ROOT/'full_raw.json').write_text(json.dumps(dict(init=init,full=full,errors=errors),indent=2))
        captures=[]
        for label,page in zip(['A1','A2','B1','B2'],pages):
            cap=await page.evaluate('()=>qa.pack()');raw=base64.b64decode(cap.pop('pcm'));cap['client']=label
            (ROOT/(label+'-coverage.bin')).write_bytes(base64.b64decode(cap.pop('mask')))
            with wave.open(str(ROOT/(label+'-render.wav')),'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(cap['sampleRate']);w.writeframes(raw)
            cap['sha256']=hashlib.sha256((ROOT/(label+'-render.wav')).read_bytes()).hexdigest();captures.append(cap)
            cap['coverage_ok']=cap['covered']/cap['frames']>.95;cap['nonzero_pcm']=any(raw)
        (ROOT/'captures.json').write_text(json.dumps(captures,indent=2))

        await call_all('t=>qa.start(t)',time.time()*1000+400);await asyncio.sleep(1.9);restart=await call_all('()=>qa.read()')
        assert all(1<=len(x['events'])<=2 and x['events'][0]['i']==0 and x['scores'][0]['i']==0 for x in restart),restart
        fallback=await pages[2].evaluate("()=>qa.init('B',null)");assert fallback['actual']=='A' and 'missing candidate bytes' in fallback['reason']
        await pages[2].evaluate('()=>qa.start()');await pages[2].wait_for_function('qa.read().events.length>=1 && qa.read().scores.length>=1');fb=await pages[2].evaluate('()=>qa.read()');assert fb['scores'][0]['hit']['grade']=='perfect'
        corrupt=await pages[3].evaluate("()=>qa.init('B','bm90IGEgd2F2')");assert corrupt['actual']=='A' and corrupt['reason']
        await pages[3].evaluate('()=>qa.start()');await pages[3].wait_for_function('qa.read().events.length>=1 && qa.read().scores.length>=1');cb=await pages[3].evaluate('()=>qa.read()');assert cb['scores'][0]['hit']['grade']=='perfect'
        closed=await call_all('()=>qa.close()');assert closed==['closed']*4;await browser.close()
    assert not errors,errors
    rows=[];pairs=[];score_rows=[]
    for label,x in zip(['A1','A2','B1','B2'],full):
        assert [e['i'] for e in x['events']]==list(range(68)),(label,len(x['events']))
        assert [e['i'] for e in x['scores']]==list(range(68)) and all(e['hit'] and e['hit']['beat']==e['i'] for e in x['scores']),label
        assert [e['hit']['grade'] for e in x['scores']]==['perfect','good','ok','perfect']*17 and x['finalScore']=={'p':212},label
        for e,s in zip(x['events'],x['scores']):rows.append({'client':label,**e,'input_wall_ms':s['wallMs'],'input_judge_sec':s['judgeSec'],'input_planned_sec':s['plannedInput'],'hit_grade':s['hit']['grade'],'hit_offset_ms':s['hit']['offsetMs'],'hit_points':s['hit']['points'],'render_minus_input_receipt_ms':e['wallMs']-s['wallMs']})
    for label,a,b in [('A',full[0],full[1]),('B',full[2],full[3])]:
        for x,y,s,t in zip(a['events'],b['events'],a['scores'],b['scores']):pairs.append(dict(variant=label,beat=x['i'],target=x['target'],render_receipt_delta_ms=y['wallMs']-x['wallMs'],render_judge_delta_ms=(y['judgeSec']-x['judgeSec'])*1000,input_receipt_delta_ms=t['wallMs']-s['wallMs'],score_offset_delta_ms=t['hit']['offsetMs']-s['hit']['offsetMs']))
    for name,data in [('events.csv',rows),('pairs.csv',pairs)]:
        with (ROOT/name).open('w',newline='') as f:w=csv.DictWriter(f,fieldnames=list(data[0]));w.writeheader();w.writerows(data)
    (ROOT/'results.json').write_text(json.dumps(dict(browser=version,wav_sha256=hashlib.sha256((ROOT/'C02-034-qa.wav').read_bytes()).hexdigest(),init=init,full=full,pause_before=before,pause_after=after,restart=restart,fallback=fallback,fallback_first=fb,corrupt=corrupt,corrupt_first=cb,captures=captures,closed=closed,errors=errors),indent=2))
    assert all(c['coverage_ok'] and c['nonzero_pcm'] for c in captures),captures
    print('PASS',[(x['actual'],len(x['events']),x['finalScore']) for x in full],fallback)
if __name__=='__main__':asyncio.run(main())
