import { survivalLabel } from '../result-labels'
import { DragonRig } from '@/sdk/three/dragon-rig'
import { DragonBreath } from '@/sdk/three/dragon-breath'
import * as THREE from 'three'
import {defineGame,draw,type GameContext,type PlayerInput} from '@/sdk'
import {ExpansionRound,ball,mesh,mat,cylinder} from '@/sdk/expansion-round'
import {Logic, CONTACT_RADIUS, FIRE_RANGE, FIRE_COS, CHARGE_SPEED, CHARGE_SECONDS} from './logic'
class Game extends ExpansionRound{
 private logic!:Logic;private dragon=new THREE.Group();private flame=new THREE.Group();private classic = new THREE.Group()
 private body = new THREE.Group()
 private rig?: DragonRig
 private breath?: DragonBreath
 private warningStart?: number
 private sector!: THREE.Mesh
 private lane!: THREE.Mesh
 private laneEnd!: THREE.Mesh
 private danger = new THREE.MeshBasicMaterial({ color: 0xff922b, transparent: true, opacity: .4, depthWrite: false })

 private setupDragon(floor: THREE.Mesh) {
   this.dragon.add(this.body)
   this.body.add(this.classic)
   const half = Math.acos(FIRE_COS)
   const contact = mesh(this.dragon, new THREE.RingGeometry(CONTACT_RADIUS-.1, CONTACT_RADIUS, 64),
     new THREE.MeshBasicMaterial({ color: 0xff5351, transparent: true, opacity: .9, depthTest: false, depthWrite: false }), 0, .048, 0)
   contact.renderOrder = 5
   contact.rotation.x = -Math.PI/2
   this.sector = mesh(this.dragon, new THREE.CircleGeometry(FIRE_RANGE, 48, -half, 2*half), this.danger, 0, .03, 0)
   this.sector.rotation.x = -Math.PI/2
   const length = CHARGE_SPEED * CHARGE_SECONDS
   this.lane = mesh(this.dragon, new THREE.PlaneGeometry(length, CONTACT_RADIUS*2), this.danger, length/2, .03, 0)
   this.lane.rotation.x = -Math.PI/2
   this.laneEnd = mesh(this.dragon, new THREE.CircleGeometry(CONTACT_RADIUS, 24, -Math.PI/2, Math.PI), this.danger, length, .03, 0)
   this.laneEnd.rotation.x = -Math.PI/2
   if (this.artStyle !== 'detailed' || !this.assets) return
   const data = this.engine.canvas.dataset
   data.detailedScene = 'loading'
   void Promise.all([
    this.assets.loadPbrMaterial('material.volcanic_tiles.01', { repeat: [5,5], color: new THREE.Color(1.35,1.7,2.3), roughness: .8 }).then(m => {
      if (!this.destroyed) floor.material = m
    }),
    DragonRig.load(this.assets,'night').then(rig => {
     if (this.destroyed) { rig.dispose(); return }
     const rim = new THREE.PointLight(0xffcf97, 96, 8)
     rim.position.set(2.2, 4.6, 2)
     this.dragon.add(rim)
     this.rig = rig
     this.breath = new DragonBreath()
     this.dragon.add(this.breath)
     this.body.add(rig.root)
     data.bossRig = 'wyrm'
     this.classic.visible = false
     data.bossModel = 'shadow-dragon'
    })
   ]).then(() => {
     if (!this.destroyed) data.detailedScene = 'loaded'
   }).catch(() => { if (!this.destroyed) data.detailedScene = 'partial' })
 }

 private updateDragon(dt:number, now:number) {
   const b = this.logic.boss
   this.dragon.position.set(b.x,0,b.y)
   this.dragon.rotation.y = -b.angle
   this.body.visible = !this.started || b.phase !== 'roam'
   const firing = b.phase === 'fire'
   if (b.phase !== 'warning') this.warningStart = undefined
   if (this.rig && this.breath) {
     const pose = b.phase === 'roam' ? 'fly' : b.phase === 'warning'
       ? (b.attack === 'fire' ? 'inhale' : 'brace') : b.phase
     let progress = 1
     if (b.phase === 'warning') {
       this.warningStart ??= now
       progress = (now-this.warningStart)/Math.max(.01,b.until-this.warningStart)
     }
     this.rig.update(dt,pose,progress)
     this.breath.visible = firing
     if (firing) this.breath.emit(this.rig.mouth, now, FIRE_RANGE, 0)
     this.engine.canvas.dataset.dragonAnimation = pose
   }
   this.flame.visible = firing && !this.rig
   this.flame.scale.setScalar(.96+.04*Math.sin(now*28))
   this.sector.visible = firing || (b.phase === 'warning' && b.attack === 'fire')
   this.lane.visible = b.phase === 'warning' && b.attack === 'charge'
   this.laneEnd.visible = this.lane.visible
   if (this.lane.visible) {
     const distance = this.logic.chargeDistance()
     this.lane.scale.x = distance / (CHARGE_SPEED * CHARGE_SECONDS)
     this.lane.position.x = distance / 2
     this.laneEnd.position.x = distance
   }
   this.danger.color.setHex(firing ? 0xff3322 : 0xff922b)
   this.danger.opacity = .39 + .09*Math.sin(now*16)
 }

 destroy() {
   this.rig?.dispose()
   super.destroy()
 }
 constructor(ctx:GameContext){super(ctx,'暗夜火龍求生','預警亮起就往側邊閃｜避開紅圈')}
 protected setup(){this.logic=new Logic(this.ctx.players.map(p=>p.id),this.ctx.random,this.ctx.duration,(this.ctx.options?.warningMs ?? 700) / 1000);const r=this.logic.radius;const floor=mesh(this.field,new THREE.CylinderGeometry(r,r*.87,.6,64),mat(0x182336),0,-.31,0);const edge=mesh(this.field,new THREE.TorusGeometry(r,.065,6,64),mat(0x566a86),0,.025,0);edge.rotation.x=Math.PI/2;for(let i=0;i<4;i++){const a=i*Math.PI/2,x=Math.cos(a)*r,z=Math.sin(a)*r;cylinder(this.field,.16,1.5,0x4b5563,x,.75,z);ball(this.field,.25,0xe6a85a,x,1.62,z)}
 this.field.add(this.dragon);const body=ball(this.classic,.78,0x273047,0,.72,0);body.scale.set(1.3,.8,.9);ball(this.classic,.57,0x3f5066,1.02,.98,0);for(const z of [-.25,.25]){ball(this.classic,.08,0xf59e0b,1.46,1.12,z);const wing=mesh(this.classic,new THREE.ConeGeometry(.7,1.55,3),mat(0x303a52),-.25,1.18,z*4);wing.rotation.z=Math.PI/2}this.dragon.add(this.flame);for(let i=0;i<10;i++){const f=ball(this.flame,.31+i*.045,i%2?0xf97316:0xfbbf24,1.05+i*.42,.46,Math.sin(i*2.3)*i*.10);f.scale.y=.65}
 this.setupDragon(floor)
 for(const p of this.ctx.players){const s=this.logic.players[p.id];this.character(p.id,this.field,s.x,0,s.y)}this.camPos.set(0,23,23);this.camLook.set(0,0,0)}
 protected play(i:PlayerInput){if(i.inputType==='axis')this.logic.axis(i.playerId,Number(i.inputData?.x),Number(i.inputData?.y))}
 protected simulate(dt:number,now:number){for(const id of this.logic.step(dt,now)){this.ctx.audio.fail();this.prompt(id,'淘汰',undefined,true)}}
 protected disconnect(id:string){this.logic.axis(id,0,0)}
 protected renderGame(_dt:number,now:number){this.updateDragon(_dt,now);const b=this.logic.boss;for(const [id,c] of this.chars){const p=this.logic.players[id];c.root.position.set(p.x,p.outAt===null?0:-Math.max(0,now-p.outAt)*2,p.y);c.root.visible=p.outAt===null||now-p.outAt<.6;this.faceMove(c,p.dx,p.dy);c.setAnimation(p.outAt!==null?'fall':Math.hypot(p.dx,p.dy)>.1?'run':'idle')}this.engine.canvas.dataset.previewNight=JSON.stringify({players:this.ctx.players.map(p=>this.logic.players[p.id]),boss:b,radius:this.logic.radius,now})}
 protected details() {
  return Object.fromEntries(Object.entries(this.logic.players).map(([id, p]) => [id, survivalLabel(p.outAt)]))
 }
 protected scores(){return this.logic.scores()}
 protected isOver(){return this.logic.over(this.now)}
 protected extraHud(g:CanvasRenderingContext2D){draw.statusLine(g,'剩餘 '+this.logic.alive().length+' 人｜暗夜求生')}
}
export default defineGame({gameId:"159-night-dragon",thumbnail:"🐉",instructions:["用搖桿移動。碰到紅圈、被火焰擊中或掉出平台就淘汰。","扇形是噴火，長條是衝撞。橘色預警一亮，方向就鎖定，快往側邊閃！","最後一人存活即勝。30 秒到時仍存活的玩家並列獲勝。"],controller:{"type":"joystick"},scoring:{unit:"生存分"},create:ctx=>new Game(ctx)})
