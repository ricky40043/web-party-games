import {describe,it,expect} from 'vitest'
import {BALL,ChipLogic,HOLE,ISLAND,MIN_POWER,TEE} from './logic'
describe('島嶼短桿高爾夫',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new ChipLogic(Array.from({length:n},(_,i)=>'p'+i));expect(Object.keys(l.players)).toHaveLength(n)})
it('一次擊球，正確力道方向進洞',()=>{const l=new ChipLogic(['a','b']);Object.assign(l.players.a,{angle:0,power:.6});expect(l.shoot('a',1)).toBe(true);expect(l.shoot('a',2)).toBe(false);expect(l.players.a.distance).toBe(0);expect(l.scores().a).toBe(1000)})
it('落水零分，留島上按距洞計分',()=>{const l=new ChipLogic(['a','b']);l.players.a.power=0;l.shoot('a',1);l.players.b.power=.7;l.shoot('b',1);expect(l.players.a.miss).toBe(true);expect(l.scores().a).toBe(0);expect(l.scores().b).toBeGreaterThan(0);expect(l.scores().b).toBeLessThan(1000)})
it('力量拉到最小，球仍飛離發球島，落點在兩島之間的水面',()=>{for(const turn of [-1,0,1]){const l=new ChipLogic(['a','b']);l.set('a',turn,-1);for(let t=0;t<11;t+=.1)l.step(.1,t);const p=l.players.a;expect(p.power).toBe(MIN_POWER);l.shoot('a',11);expect(Math.hypot(p.landingX,p.landingY)).toBeGreaterThan(TEE+BALL);expect(p.miss).toBe(true);expect(l.scores().a).toBe(0)}
 // 下限遠低於上岸所需力量，不會讓人躺著得分
 expect(MIN_POWER*20).toBeLessThan(HOLE-ISLAND)})
it('12秒自動擊球且不可修改已擊球',()=>{const l=new ChipLogic(['a','b']);l.step(0,12);expect(l.players.a.shotAt).toBe(12);const old=l.players.a.angle;l.set('a',1,1);l.step(.1,13);expect(l.players.a.angle).toBe(old)})
})
