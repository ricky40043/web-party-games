import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder} from '@/sdk/expansion-round'
import {Logic} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private objects:{g:THREE.Group;coin:THREE.Mesh;bag:THREE.Mesh;cake:THREE.Group}[]=[];private bands:THREE.Mesh[][]=[[],[]]
 constructor(ctx:GameContext){super(ctx,'雙層輸送帶淘金','逆向走位｜撿幣｜避開甜點障礙')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.spawnMs ?? 680) / 1000);for(let level=0;level<2;level++){const width=level?this.logic.wide:2.4,h=level?0:3.3,z=level?1.8:-4;box(this.field,width*2,.55,8,0x526274,0,h-.27,z);for(let i=0;i<16;i++)this.bands[level].push(box(this.field,width*2,.045,.19,0x8298ae,0,h+.025,z-4+i*.5));for(const x of [-width,width]){box(this.field,.1,.08,8,0xfacc15,x,h+.04,z);for(const zz of [-3.8,3.8])cylinder(this.field,.16,h+.7,0x687480,x,(h-.7)/2,z+zz)}}for(const id of this.logic.ids)this.character(id).root.scale.setScalar(.76);for(let i=0;i<64;i++){const g=new THREE.Group();this.field.add(g);const coin=cylinder(g,.27,.1,0xfacc15,0,.18,0),bag=ball(g,.34,0xf4b72c,0,.32,0),cake=new THREE.Group();g.add(cake);cylinder(cake,.42,.24,0xd79357,0,.12,0);cylinder(cake,.43,.13,0xeab8c5,0,.3,0);ball(cake,.1,0xff7878,0,.43,0);this.objects.push({g,coin,bag,cake})}this.camPos.set(0,21,20);this.camLook.set(0,1.1,-1)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){this.logic.step(dt,now)}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){for(let level=0;level<2;level++)this.bands[level].forEach((m,i)=>m.position.z=(level?1.8:-4)-4+(i*.5+now*2.6)%8);for(const id of this.logic.ids){const p=this.logic.players[id],c=this.chars.get(id)!;c.root.visible=!p.outUntil;c.root.position.set(p.x,p.level?0:3.3,(p.level?1.8:-4)-p.y);this.faceMove(c,p.dx,-p.dy);c.setAnimation(Math.hypot(p.dx,p.dy)>.1?'run':'idle')}this.objects.forEach((m,i)=>{const o=this.logic.items[i];m.g.visible=!!o;if(o){m.g.position.set(o.x,(o.level?0:3.3)+.04,(o.level?1.8:-4)-o.y);m.coin.visible=o.kind===1;m.bag.visible=o.kind===5;m.cake.visible=o.kind===0;m.coin.rotation.y=now*5}});this.engine.canvas.dataset.previewBelt=JSON.stringify({players:this.logic.ids.map(id=>this.logic.players[id]),items:this.logic.items})}
 protected scores(){return this.logic.scores()}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'普通金幣 1 ｜ 錢袋 5 ｜ 掉落停2秒',960,126,28,'#fef08a')}
}
export default defineGame({gameId:"173-belt-bounty",thumbnail:"🪙",instructions:["搖桿控制玩家在輸送帶上移動，普通幣1分、錢袋5分。","甜點障礙會推擠，掉下帶子暫時失去操作，兩秒後返回。","30秒依各自金幣量排名。"],controller:{"type":"joystick"},scoring:{unit:"金幣"},create:ctx=>new Game(ctx)})
