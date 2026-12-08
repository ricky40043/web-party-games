import {describe,it,expect} from 'vitest'
import {DragonLogic,WEAK_POINTS,FIRE_ZONES,FIRE_WARN,MIN_GAP,RANGE,DEFEAT_BONUS} from './logic'
const make=(n=1)=>new DragonLogic(Array.from({length:n},(_,i)=>String(i)),90,()=>0)
describe('101 arena raid',()=>{
 it('rejects distant and backwards attacks; accepts nearby facing attack',()=>{
  const g=make(),h=g.heroes.get('0')!,q=WEAK_POINTS[0],hp=g.hp
  expect(g.attack('0',1).kind).toBe('miss');expect(g.hp).toBe(hp)
  h.x=q.x;h.z=q.z+RANGE*.7;h.fx=0;h.fz=1
  expect(g.attack('0',2).kind).toBe('miss');expect(g.hp).toBe(hp)
  h.fz=-1;expect(g.attack('0',3)).toMatchObject({kind:'hit',glow:true});expect(g.hp).toBeLessThan(hp)
  expect(g.attack('0',3+MIN_GAP/2).kind).toBe('ignored')
 })
 it('hits wing weak point with ranged arrow when standing inside wing ring facing the dragon',()=>{
  const g=make(),h=g.heroes.get('0')!,wing=WEAK_POINTS.find(w=>w.part==='wing'&&w.x>0)!
  // 站在右側翅膀圈內（略偏圓心內側）並朝向左側巨龍本體看
  h.x=wing.x-0.9;h.z=wing.z;h.fx=-1;h.fz=0
  const res=g.attack('0',1)
  expect(res).toMatchObject({kind:'hit',part:'wing',ranged:true})
 })
 it('continuous movement and release, facing persists',()=>{
  const g=make(),h=g.heroes.get('0')!;g.setStick('0',0,1)
  for(let i=0;i<5;i++)g.move(.1,1+i*.1)
  expect(h.z).toBeCloseTo(5.25);expect(h.fz).toBe(-1)
  g.setStick('0',0,0);g.move(.1,2);expect(h.z).toBeCloseTo(5.25);expect(h.fz).toBe(-1)
 })
 it('eight players: only inside unshielded heroes burn; exiting avoids damage',()=>{
  const g=make(8),f=g.fires[0],q=FIRE_ZONES[f.dir]
  for(const h of g.heroes.values()){h.x=9;h.z=-9}
  for(const id of ['0','1','2']){const h=g.heroes.get(id)!;h.x=q.x;h.z=q.z}
  g.shield('1',f.warnAt+1)
  const h=g.heroes.get('2')!;h.x=q.x+q.w/2-.1
  g.setStick('2',1,0);g.move(.1,f.warnAt+1.5)
  expect(g.tick(f.warnAt+FIRE_WARN)).toEqual(['0'])
  expect(g.tick(f.warnAt+FIRE_WARN+1)).toEqual([])
  expect(g.heroes.get('0')!.burned).toBe(1)
  expect(g.heroes.get('2')!.burned).toBe(0)
 })
 it('single and eight share damage and victory bonus',()=>{
  for(const n of [1,8]){const g=make(n);g.hp=10;const h=g.heroes.get('0')!;h.x=0;h.z=5;h.fz=-1
   expect(g.attack('0',1)).toMatchObject({kind:'hit',killed:true,dmg:10})
   expect(g.scores()['0']).toBe(DEFEAT_BONUS+10)
   expect(Object.keys(g.scores())).toHaveLength(n)
  }
 })
})
