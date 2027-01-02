import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,cylinder,mesh,mat} from '@/sdk/expansion-round'
import {BlasterLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:BlasterLogic;private turrets=new Map<string,{root:THREE.Group;hearts:THREE.Mesh[]}>();private bolts:THREE.Mesh[]=[];private finishAt:number|null=null
 constructor(ctx:GameContext){super(ctx,'旋轉砲台大亂鬥','對準時按發射｜注意砲管會擋彈')}
 protected setup(){this.logic=new BlasterLogic(this.ctx.players.map(p=>p.id),this.ctx.duration, (this.ctx.options?.reloadMs ?? 1500) / 1000);const r=this.logic.radius
 mesh(this.field,new THREE.CylinderGeometry(r+2,r+2,.55,64),mat(0x38556c),0,-.35,0);mesh(this.field,new THREE.CylinderGeometry(r-1,r-1,.1,48),mat(0x20334c),0,-.02,0)
 for(let i=0;i<16;i++){const a=i*Math.PI/8;const stripe=box(this.field,.12,.04,1.2,0x38bdf8,Math.sin(a)*(r-2),.05,Math.cos(a)*(r-2));stripe.rotation.y=a}
 for(const p of this.ctx.players){const t=this.logic.turrets[p.id],g=new THREE.Group();g.position.set(t.x,0,t.y);this.field.add(g);cylinder(g,1.25,.48,p.hex,0,.24,0);const cannon=cylinder(g,.27,.94,0x475569,0,.84,.82);cannon.rotation.x=Math.PI/2;const muzzle=cylinder(g,.39,.18,0x17212f,0,.84,1.26);muzzle.rotation.x=Math.PI/2;const c=this.character(p.id,g,0,.5,-.3);c.root.scale.setScalar(.95);c.setFacing(0);const hearts=[-.55,0,.55].map(x=>ball(g,.16,0xfb7185,x,3.35,0));this.turrets.set(p.id,{root:g,hearts})}
 for(let i=0;i<24;i++){const b=ball(this.field,.25,0xfbbf24);b.scale.set(1,1,1.6);b.visible=false;this.bolts.push(b)}
 this.camPos.set(0,r*2.9+4,r*2.45+5);this.camLook.set(0,.6,0)}
 protected play(i:PlayerInput){if(i.inputType==='press'&&this.finishAt===null&&this.logic.fire(i.playerId,this.now)){this.ctx.audio.hit();const p=this.logic.turrets[i.playerId];this.spark(i.playerId,p.x+Math.sin(p.angle),.85,p.y+Math.cos(p.angle),0xfbbf24,6)}}
 protected simulate(dt:number,now:number){if(this.finishAt!==null)return;const e=this.logic.step(dt,now);for(const id of e.hits){const p=this.logic.turrets[id];this.ctx.audio.fail();this.spark(id,p.x,1,p.y,0xff6644,10);this.prompt(id,p.hp?'剩餘 '+p.hp+' 次':'已淘汰',p.hp+' / 3',p.hp===0)}for(const [i,b] of e.clashes.entries())this.spark('clash'+i,b.x,.85,b.y,0xffd966,5);if(e.blocked.length)this.ctx.audio.tick();if(this.logic.over(now)){this.finishAt=now;this.ctx.sendToPlayers({locked:true,prompt:'比賽結束'})}}
 protected renderGame(_dt:number,now:number){for(const [id,r] of this.turrets){const p=this.logic.turrets[id],c=this.chars.get(id)!;r.root.rotation.y=p.angle;r.hearts.forEach((h,i)=>h.visible=i<p.hp);c.setAnimation(p.hp===0?'lose':now-p.lastFire<.25?'attack':'idle');r.root.visible=p.outAt===null||now-p.outAt<1.15}
 this.bolts.forEach((m,i)=>{const b=this.logic.bolts[i];m.visible=!!b;if(b){m.position.set(b.x,.85,b.y);m.rotation.y=Math.atan2(b.dx,b.dy)}})
 this.engine.canvas.dataset.previewBlasters=JSON.stringify({players:this.ctx.players.map(p=>this.logic.turrets[p.id]),now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(this.ctx.players.map(p=>[p.id,this.logic.turrets[p.id].hp>0?'存活（'+this.logic.turrets[p.id].hp+' / 3 生命）':'存活 '+this.logic.turrets[p.id].outAt!.toFixed(2)+' 秒']))}
 protected isOver(){return this.finishAt!==null&&this.now-this.finishAt>=1.15}
 protected reconnect(id:string){const p=this.logic.turrets[id];this.prompt(id,'對準時發射',p.hp+' / 3',!p.hp||this.finishAt!==null)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘 '+this.logic.alive.length+' 人｜發射間隔 '+this.logic.reloadMs+' 秒',30)}
}
export default defineGame({gameId:'137-spinner-blasters',thumbnail:'💥',instructions:({reloadMs})=>['砲台自動旋轉，對準其他玩家時按下發射。','發射後短暫停止旋轉，'+(reloadMs?'須等待 '+reloadMs/1000+' 秒再發射':'裝填好才能再發射')+'。砲管可擋彈、兩彈相撞會消失。','受擊三次淘汰；最後存活者勝，60秒仍有多人則平手。'],controller:{type:'single-button',label:'發射！'},scoring:{unit:'生存分'},create:ctx=>new Game(ctx)})
