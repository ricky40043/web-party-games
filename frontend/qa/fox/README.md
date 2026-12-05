# Fox candidate local QA — 草稿，先不要合併

No asset is approved by this change. Do not copy the candidate into public/character-models or update the approved manifest. Use the V2 GLB from the project chat only.

## Reproduce
1. With existing frontend dependencies installed, run `cd frontend && npx vite --host 127.0.0.1`.
2. Open `http://127.0.0.1:5173/qa/fox/index.html` (adjust port to Vite output). Select fox-wave-refined.glb with the file picker. No upload or persistent asset path is needed.
3. Use 390×844 browser viewport, record wave at 0/.25/.5/.75/1s, then fall ending and +.6s. Confirm visually the gesture is readable, floor contact and idle transitions are natural. Viewer uses existing three dependency, adapted from the offline viewer; not the room renderer.
4. In DevTools run the following deterministic smoke check:
```js
const q=window.foxQA; q.setManual();
if(q.state().actions.length!==10) throw Error('clip count');
for(const name of ['wave','fall']){
  q.play(name);
  const d=q.state().duration;
  if(name==='wave' && Math.abs(d-1)>1e-5) throw Error('wave duration');
  q.step(d+.2);
  const a=q.state();
  q.step(.6);
  const b=q.state();
  if(!a.finished || !a.paused || a.finishCount!==1 || Math.abs(a.time-d)>1e-5 || b.time!==a.time || b.finishCount!==1) throw Error(name+' hold');
  q.play('idle'); q.step(.12);
  if(q.state().name!=='idle') throw Error('idle state');
}
```
Capture canvas pixels at the two held samples as well; state checks alone do not establish visual continuity.
5. Optional local-only production playback experiment from repository root: `git apply --check frontend/qa/fox/fall-local.patch`, then `git apply frontend/qa/fox/fall-local.patch`. Revert with `git apply -R frontend/qa/fox/fall-local.patch`. Do not commit the experiment before room regression review.

## Prior measured results (project chat)
- Original GLB 10 clips, 12,814 triangles, embedded texture and skin; candidate wave 1 second; other nine clips unchanged. V2 CPU left shoulder max edge stretch 2.231→1.905; left arm proximity count 30→8 (not triangle collision proof).
- Fall original last frame 1.458333s, min Y -0.023260 vs idle -0.021254 (model coordinates).
- Offline Chromium 144/Playwright actually attempted: HTTP/default and SwiftShader, file URL all ERR_BLOCKED_BY_ADMINISTRATOR; WebGL2 probe null. No foxQA playback assertions passed.
- This adapted viewer and smoke checks are NEW, not yet run in Vite/Three. Crossfade is an experimental change relative to offline stopAllAction viewer; visual review required.
- Pending: real GLB phone selection, tap wave, idle continuity, host vortex/fall/landing, full room and game regression, real phone, asset rights and visual approval. No release gate changes, deployment or merge.
