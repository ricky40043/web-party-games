import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,box,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {BurrowLogic} from './logic'
class Game extends ExpansionRound{
 private logic!:BurrowLogic;private enemies:{root:THREE.Group;hammer:THREE.Group}[]=[];private rings:THREE.Mesh[]=[]
 constructor(ctx:GameContext){super(ctx,'地洞反擊戰','探頭累計秒數｜敵人舉槌就縮回')}
 protected setup(){this.logic=new BurrowLogic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.stunMs ?? 1300) / 1000)
 box(this.field,16,.4,13,0xc5a573,0,-.22,0)
 for(const h of this.logic.holes){const dark=cylinder(this.field,.95,.045,0x342820,h.x,.025,h.y);dark.scale.y=.5;const ring=mesh(this.field,new THREE.TorusGeometry(.93,.16,8,28),mat(0x88683f),h.x,.07,h.y);ring.rotation.x=Math.PI/2;const warn=mesh(this.field,new THREE.RingGeometry(.98,1.18,32),mat(0xfb503f),h.x,.10,h.y);warn.rotation.x=-Math.PI/2;warn.visible=false;this.rings.push(warn)}
 for(const p of this.ctx.players){const h=this.logic.holes[this.logic.players[p.id].hole];this.character(p.id,this.field,h.x,-1.1,h.y)}
 for(const h of this.logic.hunters){const root=new THREE.Group();root.position.set(h.x,0,h.y);this.field.add(root);ball(root,.58,0x896149,0,.7,0);ball(root,.43,0xba8b5d,0,1.36,0);for(const x of [-.17,.17])ball(root,.065,0x191919,x,1.42,.4);const hammer=new THREE.Group();hammer.position.set(.48,1,0);root.add(hammer);cylinder(hammer,.08,.85,0x6c4c38,0,.42,0);box(hammer,.8,.36,.4,0x4b5563,0,.88,0);this.enemies.push({root,hammer})}
 this.camPos.set(0,24,23);this.camLook.set(0,.3,0)}
 protected play(i:PlayerInput){const id=i.playerId;if(i.inputType==='axis'&&this.logic.move(id,Number(i.inputData?.x),Number(i.inputData?.y),this.now)){this.prompt(id,'已移至空洞，按鍵探頭');this.ctx.audio.tick()}if(i.inputType==='press'&&this.logic.toggle(id,this.now)){this.ctx.audio.whoosh();this.prompt(id,this.logic.players[id].shown?'探頭中！再次按下躲藏':'躲藏中')}}
 protected simulate(dt:number,now:number){for(const id of this.logic.step(dt,now)){this.ctx.audio.fail();const h=this.logic.holes[this.logic.players[id].hole];this.spark(id,h.x,1,h.y,0xffc44f,12);this.prompt(id,'被打中！稍後再探頭')}}
 protected renderGame(dt:number,now:number){for(const [id,c] of this.chars){const p=this.logic.players[id],h=this.logic.holes[p.hole];c.root.position.lerp(new THREE.Vector3(h.x,p.shown?.03:-1.25,h.y),Math.min(1,dt*18));c.root.visible=p.shown||c.root.position.y>-.95;c.setAnimation(now<p.stunUntil?'hit':p.shown?'idle':'run')}
 this.rings.forEach((r,i)=>{r.visible=this.logic.hunters.some(h=>h.target===i);r.scale.setScalar(.95+.07*Math.sin(now*12))})
 this.enemies.forEach((e,i)=>{const h=this.logic.hunters[i];e.root.position.set(h.x,0,h.y);if(h.target>=0){const q=this.logic.holes[h.target];e.root.rotation.y=Math.atan2(q.x-h.x,q.y-h.y)}e.hammer.rotation.x=h.target<0?.3:now<h.impact-.15?-1.2:1.5})
 this.engine.canvas.dataset.previewBurrow=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),hunters:this.logic.hunters,holes:this.logic.holes,now})}
 protected scores(){return this.logic.scores()}
 protected details(){return Object.fromEntries(Object.entries(this.logic.scores()).map(([id,s])=>[id,s.toFixed(2)+' 秒']))}
 protected disconnect(id:string){this.logic.hide(id)}
 protected reconnect(id:string){this.prompt(id,'按鍵切換探頭／縮回')}
 protected extraHud(g:CanvasRenderingContext2D){draw.text(g,'紅圈 = 敵人即將落槌',960,126,30,'#fef08a')}
}
export default defineGame({gameId:'141-burrow-revenge',thumbnail:'🕳️',instructions:['搖桿移動到相鄰空洞，移動時自動縮回。','按動作鍵探頭，再按一次縮回，探頭才累計時間。','紅圈表示敵人鎖定，趕快躲藏或換洞。30秒探頭最久者勝。'],controller:{type:'joystick',actionButton:'探頭／躲藏'},scoring:{unit:'秒'},create:ctx=>new Game(ctx)})
