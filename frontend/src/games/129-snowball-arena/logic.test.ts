import {describe,it,expect} from 'vitest'
import {SnowArenaLogic,BUILD_PRESSES,snowRadius} from './logic'
function build(l:SnowArenaLogic,id:string){for(let i=0;i<BUILD_PRESSES;i++)expect(l.action(id,i*.15)).toBe('build')}
describe('雪球攻防淘汰賽',()=>{
 it.each([2,3,8])('%i 人出生、淘汰及計分',n=>{const l=new SnowArenaLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.survivors.length).toBe(n);l.players.p0.x=l.radius+1;expect(l.step(.02,2).falls).toContain('p0');expect(l.scores().p0).toBe(2);expect(l.scores().p1).toBe(1000);expect(l.action('p0',3)).toBeNull()})
 it('連按造球、冷卻、移動養大、推射後重新造球',()=>{const l=new SnowArenaLogic(['a','b']);build(l,'a');const p=l.players.a,initial=snowRadius(p);expect(l.action('a',.7)).toBeNull();l.setStick('a',0,-1);for(let i=0;i<20;i++)l.step(.02,1+i*.02);expect(snowRadius(p)).toBeGreaterThan(initial);expect(l.action('a',2)).toBe('throw');expect(l.shots).toHaveLength(1);expect(p.charge).toBe(0)})
 it('兩顆雪球抵消而非擊飛玩家',()=>{const l=new SnowArenaLogic(['a','b']);l.shots=[{owner:'a',x:0,y:0,vx:0,vy:0,r:1,born:1},{owner:'b',x:.3,y:0,vx:0,vy:0,r:1,born:1}];expect(l.step(.02,1).hits).toHaveLength(0);expect(l.shots).toHaveLength(0)})
 it('雪球碰撞造成擊退並清空目標的雪球',()=>{const l=new SnowArenaLogic(['a','b']);const b=l.players.b;Object.assign(b,{x:2,y:0,charge:2});l.shots=[{owner:'a',x:1,y:0,vx:5,vy:0,r:1,born:1}];b.dirX=1;b.dirY=0;expect(l.step(.02,1).hits[0]?.id).toBe('b');expect(b.vx).toBeGreaterThan(0);expect(b.charge).toBe(0);expect(l.shots).toHaveLength(0)})
 it('時間到存活者同分，斷線停止搖桿',()=>{const l=new SnowArenaLogic(['a','b','c']);l.setStick('a',1,0);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0});expect(l.over(60)).toBe(true);expect(l.scores().a).toBe(l.scores().b)})
})
