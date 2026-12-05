import * as THREE from 'three'
import { type GameContext, type PlayerInput } from '@/sdk'
import { ExpansionRound, box, mat, mesh } from './expansion-round'
import type { Round } from './round-176-base'
import { PhoneVisualSync, type PhoneVisual } from './phone-visual'

/** Common host lifecycle, not a common gameplay engine: individual modules own their rules and scenes. */
export abstract class BatchStage<L extends Round> extends ExpansionRound {
 protected abstract logic: L
 private syncAt=-1
 private previewAt=-1
 private phone?:PhoneVisualSync
 private lastPrompt=new Map<string,string>()
 private shownHit=new Map<string,number>()
 private fxPoint=new THREE.Vector3()
 constructor(ctx:GameContext,title:string,hint:string){super(ctx,title,hint)}
 protected arena(w=14,d=14,color:THREE.ColorRepresentation=0x68b8a3){box(this.field,w,.42,d,color,0,-.25,0);box(this.field,w+.25,.15,d+.25,0x34495e,0,-.48,0)}
 protected characters(scale=.76){for(const id of this.logic.ids)this.character(id).root.scale.setScalar(scale)}
 protected actor(id:string,x:number,y:number,z:number,now:number){const p=this.logic.players[id],c=this.chars.get(id)!;c.root.visible=!p.out||now-p.hit<.45;c.root.position.set(x,y,z);const moving=Math.hypot(p.dx,p.dz)>.12;c.setAnimation(p.out?'fall':now-p.last<.2?'attack':now-p.hit<.2?'hit':moving?'run':'idle');if(moving)c.setFacing(Math.atan2(p.fx,p.fz));if(this.started&&this.polishedVisuals&&now-p.hit>=0&&now-p.hit<.25&&this.shownHit.get(id)!==p.hit){this.shownHit.set(id,p.hit);c.root.getWorldPosition(this.fxPoint);this.spark(id,this.fxPoint.x,this.fxPoint.y+.7,this.fxPoint.z,0xfb923c,5)}}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),-Number(i.inputData?.y));if(i.inputType==='press'&&this.logic.press(i.playerId,this.ctx.music ? Math.max(0,this.ctx.gameTime()-Math.max(0,(this.ctx.now()-this.ctx.inputTime(i))/1000)) : this.now)){this.ctx.audio.hit();const c=this.chars.get(i.playerId);if(this.polishedVisuals&&c?.root.visible){c.root.getWorldPosition(this.fxPoint);this.spark(i.playerId,this.fxPoint.x,this.fxPoint.y+.55,this.fxPoint.z,0xffe7a3,3)}}}
 protected simulate(dt:number,now:number){this.logic.step(dt,now);if(now>=this.syncAt){this.syncAt=now+.35;for(const id of this.logic.ids)this.syncPrompt(id)}if(this.started)(this.phone??=new PhoneVisualSync(this.ctx,.2)).update(now,id=>this.visual(id))}
 protected visual(_id:string):PhoneVisual|null{return null}
 protected status(_id:string):string{return '依主畫面提示操作'}
 private syncPrompt(id:string,force=false){const p=this.logic.players[id];if(!p)return;const status=this.status(id),score=String(Math.round(p.score)),key=JSON.stringify([status,score,p.out]);if(force||this.lastPrompt.get(id)!==key){this.lastPrompt.set(id,key);this.prompt(id,status,score,p.out)}}
 protected reconnect(id:string){this.syncPrompt(id,true);(this.phone??=new PhoneVisualSync(this.ctx,.2)).update(this.now,i=>this.visual(i),[id])}
 protected disconnect(id:string){this.logic.disconnect(id)}
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over()||super.isOver()}
 protected snapshot(now:number,extra:Record<string,unknown>={}){if(now<this.previewAt)return;this.previewAt=now+.09;this.engine.canvas.dataset.previewBatch=JSON.stringify({now,players:this.logic.ids.map(id=>({...this.logic.players[id],id})),...extra})}
}
export function star(parent:THREE.Object3D,r:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
 const s=new THREE.Shape();for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,v=i%2?r*.43:r;const px=Math.cos(a)*v,py=Math.sin(a)*v;if(i===0)s.moveTo(px,py);else s.lineTo(px,py)}s.closePath();return mesh(parent,new THREE.ExtrudeGeometry(s,{depth:.07,bevelEnabled:false}),mat(color),x,y,z)
}
export function heart(parent:THREE.Object3D,r:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
 const s=new THREE.Shape();s.moveTo(0,-r*.88);s.bezierCurveTo(-r*1.8,r*.2,-r*.75,r*1.35,0,r*.48);s.bezierCurveTo(r*.75,r*1.35,r*1.8,r*.2,0,-r*.88);return mesh(parent,new THREE.ExtrudeGeometry(s,{depth:.12,bevelEnabled:false}),mat(color),x,y,z)
}
