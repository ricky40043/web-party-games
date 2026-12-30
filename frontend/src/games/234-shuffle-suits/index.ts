import * as THREE from 'three'
import {defineGame,draw,type GameContext} from '@/sdk'
import {box} from '@/sdk/expansion-round'
import {BatchStage} from '@/sdk/batch-176-stage'
import {Logic} from './logic'
class Game extends BatchStage<Logic>{
protected logic!:Logic
constructor(ctx:GameContext){super(ctx,"花色換位記憶","記住六張牌的位置及手機指定花色。")}
private cards:THREE.Group[]=[];private faces:THREE.Group[][]=[];private back:THREE.Mesh[]=[];private suits=['♥','♦','♣','♠','■','▲'];private colors=[0xdd6b78,0xe19366,0x35495e,0x425e7a,0x7bb6a2,0xb19bd8]
private pos(i:number){return new THREE.Vector3((i%3-1)*2.6,.35,Math.floor(i/3)*3.1-2.0)}
protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,this.ctx.options?.requiredResults);this.arena(15,12,0x638775);box(this.field,9.3,.44,7.8,0x9a7956,0,.06,-.5);for(let i=0;i<6;i++){const g=new THREE.Group();this.field.add(g);box(g,2.05,.13,2.7,0xf7edda);const b=box(g,1.8,.028,2.45,0x536c9a,0,.095,0);this.back.push(b);const arr:THREE.Group[]=[];for(let k=0;k<6;k++){const f=new THREE.Group();g.add(f);const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;const c=canvas.getContext('2d')!;c.fillStyle='#f7edda';c.fillRect(0,0,128,128);c.font='bold 82px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#'+this.colors[k].toString(16).padStart(6,'0');c.fillText(this.suits[k],64,67);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(new THREE.PlaneGeometry(1.7,1.7),new THREE.MeshBasicMaterial({map:texture}));f.add(m);m.rotation.x=-Math.PI/2;m.position.y=.087;arr.push(f)}this.faces.push(arr);this.cards.push(g)}for(const [i,id] of this.logic.ids.entries())this.character(id,this.field,(i-(this.logic.ids.length-1)/2)*1.4,.1,4.5).root.scale.setScalar(.65);this.camPos.set(0,20,18);this.camLook.set(0,.3,0)}
protected renderGame(_dt:number,now:number){const t=this.logic.phase(now),initial=this.logic.initial,middle=this.logic.middle,final=this.logic.final;let from=initial,to=initial,f=0;if(t>=3&&t<4){from=initial;to=middle;f=t-3}else if(t>=4&&t<5){from=middle;to=final;f=t-4}else if(t>=5){from=final;to=final}for(let k=0;k<6;k++){const a=from.indexOf(k),b=to.indexOf(k),m=this.cards[k];m.position.copy(this.pos(a).lerp(this.pos(b),f));if(a!==b)m.position.y+=Math.sin(f*Math.PI)*(k%2===0?.6:.24);const show=t<3||t>=9;this.back[k].visible=!show;this.faces[k].forEach((g,i)=>g.visible=show&&i===k)}for(const id of this.logic.ids)this.chars.get(id)!.setAnimation(id in this.logic.choices?'attack':'idle');this.snapshot(now,{round:this.logic.round,phase:t,initial:t<3?initial:[],swaps:t>=3?this.logic.swaps.slice(0,t>=4?2:1):[],target:this.logic.target,choices:this.logic.choices,good:this.logic.good,bad:this.logic.bad})}
 protected details() {
  const text = `全隊成功 ${this.logic.good}/${this.logic.requiredResults}`
  return Object.fromEntries(this.logic.ids.map(id => [id, text]))
 }
protected status(id:string){const t=this.logic.phase();return '目標 '+this.suits[this.logic.target[id]]+'｜'+(t<3?'記住位置':t<5?'追蹤換位':id in this.logic.choices?'已鎖定':t<9?'選擇牌':'揭曉')}
protected visual(id:string){const t=this.logic.phase(),a=t<3?this.logic.initial:t>=9?this.logic.final:null;return {kind:'grid' as const,title:this.status(id),rows:2,cols:3,cells:Array.from({length:6},(_,i)=>({text:a?this.suits[a[i]]:String(i+1),color:a?'#f5e9cf':'#536c9a',selected:this.logic.players[id].cursor===i}))}}
protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'成功 '+this.logic.good+'/'+this.logic.requiredResults+'｜失誤 '+this.logic.bad+'/'+this.logic.requiredResults+'｜'+(this.logic.phase()<3?'記住牌面':this.logic.phase()<5?'換位中':'翻牌'))}

}
export default defineGame({gameId:"234-shuffle-suits",thumbnail:"🃏",instructions:({requiredResults})=>["記住六張牌的位置及手機指定花色。","觀察兩次換位後，用搖桿選位置並翻牌。","全員正確算成功，"+(requiredResults?"成功或失誤滿 "+requiredResults+" 次":"成功或失誤達指定次數")+"就結束。"],controller:{"type":"joystick","actionButton":"翻牌"},scoring:{unit:'分'},create:ctx=>new Game(ctx)})
