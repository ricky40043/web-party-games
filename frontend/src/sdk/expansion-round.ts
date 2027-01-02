import { catalogById } from '@/catalog'
import * as THREE from 'three'
import { worldForGame } from './expansion-world-designs'
import { buildWorldDressing, buildComposedWorldLayer, improveWorldCamera, WorldFeedback, worldSky } from './expansion-world'
import { buildVisualBackdrop, enableVisualShadows, ComposedGameplayFraming, FieldFraming, visualSky, visualTheme } from './expansion-visual'
import { isRhythmGame } from './rhythm-clock'
import { draw, three, type Canvas2D, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'

/** Input kinds that are single moments (judged at press time); joystick axes stay on arrival time. */
const TIMED_INPUTS=new Set(['press','tap','swipe','shake','swing','release'])
const MAX_REWIND=0.5

function crossProduct(shares: number[], otherSize: number) {
  let sum = 0
  for (const raw of shares) {
    const value = Math.round(raw * shares.length)
    if (value / shares.length !== raw || !Number.isSafeInteger(value) || !Number.isSafeInteger(sum + value)) return undefined
    sum += value
  }
  const product = sum * otherSize
  return Number.isSafeInteger(product) ? product : undefined
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const power = (v: unknown) => Number.isFinite(Number(v)) ? clamp(Number(v), 0, 1) : 0
export const mat = (color: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, flatShading: true })
export function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x=0,y=0,z=0) {
  const m = new THREE.Mesh(geo,material); m.position.set(x,y,z); parent.add(m); return m
}
export function box(parent: THREE.Object3D, w:number,h:number,d:number, color: THREE.ColorRepresentation,x=0,y=0,z=0) {
  return mesh(parent,new THREE.BoxGeometry(w,h,d),mat(color),x,y,z)
}
export function ball(parent: THREE.Object3D,r:number,color: THREE.ColorRepresentation,x=0,y=0,z=0) {
  return mesh(parent,new THREE.SphereGeometry(r,12,8),mat(color),x,y,z)
}
export function cylinder(parent: THREE.Object3D,r:number,h:number,color: THREE.ColorRepresentation,x=0,y=0,z=0) {
  return mesh(parent,new THREE.CylinderGeometry(r,r,h,12),mat(color),x,y,z)
}
export abstract class ExpansionRound implements MiniGame {
  protected engine!: three.PartyThreeEngine
  protected hud!: Canvas2D
  protected field = new THREE.Group()
  protected chars = new Map<string,three.PartyCharacter>()
  protected podium!: three.PodiumRig
  protected particles!: three.ParticleSystem
  protected artStyle: three.ArtStyle = 'classic'
  protected assets?: three.AssetManager
  protected groupCamera?: three.GroupCameraController
  protected now=0
  protected started=false
  protected paused=false
  protected destroyed=false
  private endedAt:number|null=null
  private result:GameResult|null=null
  protected camPos=new THREE.Vector3(0,18,24)
  protected camLook=new THREE.Vector3(0,1,0)
  protected lastFx=new Map<string,number>()
  private prevPos=new Map<string,THREE.Vector3>()
  private baseY=new Map<string,number>()
  private lastInput=new Map<string,{at:number;type:string}>()
  private autoDriven=new Set<string>()
  private namePlates=new three.LabelStack()
  private framing!:ComposedGameplayFraming|FieldFraming
  /** Set by a game whose backdrop would end up behind the timer if the camera moved in. */
  protected keepsFraming=false
  private backdrop?: ReturnType<typeof buildVisualBackdrop> & { dispose?: () => void }
  private worldFeedback?:WorldFeedback
  private sceneryDressing?:THREE.Group
  protected get polishedVisuals(){return Number(this.ctx.gameId.split('-')[0])>=113}
  constructor(protected ctx:GameContext, private title:string, private hint:string) {}
  protected abstract setup():void
  protected abstract play(input:PlayerInput):void
  protected abstract simulate(dt:number,now:number):void
  protected abstract renderGame(dt:number,now:number):void
  /** Runs once the characters have taken this frame's pose: place anything they hold here. */
  protected afterCharacters(_dt:number,_now:number){}
  protected abstract scores():Record<string,number>
  protected details():Record<string,string> {return Object.fromEntries(Object.entries(this.scores()).map(([id,s])=>[id,s.toFixed(0)+' 分']))}
  protected teams():Record<string,string>|undefined {return undefined}
  protected isOver():boolean {return this.now>=this.ctx.duration}
  protected begin():void {}
  protected disconnect(_id:string):void {}
  protected reconnect(_id:string):void {}
  protected extraHud(_g:CanvasRenderingContext2D):void {}
  protected cameraTargets():three.CameraTarget[]|null {return null}
  /** Faces the camera (+Z of its parent) unless the game turns it; vehicles model their nose along +Z too. */
  protected character(id:string,parent:THREE.Object3D=this.field,x=0,y=0,z=0) {
    const i=this.ctx.players.findIndex(p=>p.id===id)
    const c=new three.PartyCharacter(this.ctx.players[i],i)
    c.setFacing(0); c.root.position.set(x,y,z); parent.add(c.root); this.chars.set(id,c); return c
  }
  /** Turn a character the way it is travelling; standing still it keeps its heading, or takes `rest`. */
  protected faceMove(c:three.PartyCharacter,dx:number,dz:number,rest?:number) {
    if(Math.hypot(dx,dz)>.1)c.setFacing(Math.atan2(dx,dz))
    else if(rest!==undefined)c.setFacing(rest)
  }
  protected stationGrid(spacing=5,depth=7) {
    const n=this.ctx.players.length,cols=Math.min(4,n),rows=Math.ceil(n/cols)
    return this.ctx.players.map((p,i)=>{
      const row=Math.floor(i/cols),count=Math.min(cols,n-row*cols)
      const x=(i%cols-(count-1)/2)*spacing,z=rows===1?0:(row===0?-depth/2:depth/2),y=rows===2&&row===0?1.5:0
      const group=new THREE.Group(); group.position.set(x,y,z); this.field.add(group)
      box(group,spacing-0.25,0.24,depth-0.4,0x24354b,0,-0.12,0)
      box(group,spacing-0.2,0.08,depth-0.35,p.hex,0,-0.27,0)
      if(y) box(group,spacing-0.4,y,depth-0.6,0x475569,0,-y/2-0.28,0)
      return {p,i,group}
    })
  }
  protected cameraForStations() {
    const n=this.ctx.players.length,cols=Math.min(4,n),rows=Math.ceil(n/cols)
    this.camLook.set(0,rows===2?1.9:1.2,0)
    const d=rows===2?26:Math.max(12,cols*5.6)
    // Single-row stations benefit from a lower eye-level view. Preserve the rear-row visibility in two-row games.
    if(this.polishedVisuals&&rows===1)this.camPos.set(0,4.5+Math.max(0,cols-2)*.65,Math.max(12,cols*4.4+3.3))
    else this.camPos.set(0,d*0.65+1,d*0.88)
  }
  protected spark(id:string,x:number,y:number,z:number,color=0xffd23f,count=4) {
    if(this.now-(this.lastFx.get(id)??-Infinity)<0.15)return
    this.lastFx.set(id,this.now);this.particles.spawnSparks(x,y,z,color,count)
  }
  protected prompt(id:string,prompt:string,score?:string,locked=false) {this.ctx.sendToPlayers({prompt,score,locked},[id])}
  initialize() {
    const theme=visualTheme(this.ctx.gameId,this.title)
    const world=worldForGame(this.ctx.gameId)
    // Rhythm games keep the framing their lanes were laid out for.
    this.framing=isRhythmGame(this.ctx.gameId)||this.keepsFraming?new ComposedGameplayFraming():new FieldFraming()
    this.engine=new three.PartyThreeEngine(this.ctx.stage,{skyTop:0x38bdf8,skyBottom:0xfff2cf,fogColor:0xe0f2fe,...(world?worldSky(world):this.polishedVisuals?visualSky(theme):{}),fogNear:60,fogFar:180,fov:43})
    if(this.engine.renderer){
      this.engine.renderer.setPixelRatio(this.polishedVisuals?Math.min(window.devicePixelRatio||1,this.ctx.players.length>4?1.25:1.5):1)
      this.engine.renderer.shadowMap.enabled=this.polishedVisuals
      if(this.polishedVisuals)this.engine.sun.shadow.mapSize.set(1024,1024)
      this.engine.resize()
    }
    this.engine.scene.add(this.field)
    this.artStyle=three.hostArtStyle.resolveEffective(this.ctx.gameId)
    this.assets=new three.AssetManager(this.artStyle)
    this.field.add(this.assets.root)
    this.engine.canvas.dataset.artStyle=this.artStyle
    this.particles=new three.ParticleSystem();this.engine.scene.add(this.particles.group)
    this.podium=new three.PodiumRig();this.engine.scene.add(this.podium.group)
    this.setup()
    const initTargets=this.groupCamera?this.cameraTargets():null
    if(this.groupCamera&&initTargets&&initTargets.length){
      const d=this.groupCamera.update(this.engine.camera,initTargets,0.016,{snap:true})
      this.camPos.set(...d.cameraPosition);this.camLook.set(...d.lookAtTarget)
      this.engine.canvas.dataset.cameraDistance=String(d.distance)
      this.engine.canvas.dataset.cameraState=d.state
    }
    if(this.polishedVisuals){
      enableVisualShadows(this.field)
      if(world){
        improveWorldCamera(world,this.engine.camera,this.field,this.camPos,this.camLook)
        const id=Number(this.ctx.gameId.split('-')[0])
        this.sceneryDressing=buildWorldDressing(world,id,this.ctx.players.length)
        const layer=buildComposedWorldLayer(world,id,this.field,this.camPos,this.camLook,!!this.sceneryDressing,this.artStyle==='detailed')
        this.backdrop=layer
        this.engine.setScenery(layer)
        if(this.sceneryDressing)this.engine.scene.add(this.sceneryDressing)
        this.engine.canvas.dataset.environment=layer.habitat
        this.engine.canvas.dataset.environmentInstances=String(layer.instances)
        this.worldFeedback=new WorldFeedback(world)
        this.engine.canvas.dataset.visualWorld=world.name
      }else this.backdrop=buildVisualBackdrop(theme,this.field,this.camPos,this.camLook.clone())
      if(!world)this.engine.scene.add(this.backdrop.root)
    }
    this.hud=this.ctx.createCanvas();this.hud.canvas.style.pointerEvents='none'
    this.engine.camera.position.copy(this.camPos);this.engine.camera.lookAt(this.camLook)
    let first=0,last=0
    const frame=(t:number)=>{
      if(this.started||this.destroyed)return
      if(!first)first=t
      const dt=last?clamp((t-last)/1000,0,.05):0;last=t
      if(!this.paused){
        this.engine.camera.position.copy(this.camPos).sub(this.camLook).multiplyScalar(1+.1*Math.max(0,1-(t-first)/2200)).add(this.camLook)
        this.engine.camera.lookAt(this.camLook)
        this.renderGame(dt,0);this.chars.forEach(c=>c.update(dt));this.afterCharacters(dt,0);this.updateVisuals(dt,(t-first)/1000)
        // 初始化的 update(0,0) 還沒排好角色，第一張倒數畫面要直接套用新位置。
        this.namePlates.update(this.engine.camera,this.chars,dt,t===first)
        this.engine.render();this.paint()
      }
      this.ctx.requestFrame(frame)
    }
    this.ctx.requestFrame(frame)
  }
  private updateVisuals(dt:number,t:number){
    if(this.groupCamera){
      const targets=this.cameraTargets()
      if(targets&&targets.length){
        const diag=this.groupCamera.update(this.engine.camera,targets,dt)
        this.engine.canvas.dataset.cameraDistance=String(diag.distance)
        this.engine.canvas.dataset.cameraState=diag.state
      }
      this.backdrop?.update(t)
      return
    }
    if(!this.polishedVisuals)return
    this.framing.update(this.engine.camera,this.field,dt,[...this.chars.values()].map(c=>c.root),this.camPos);this.backdrop?.update(t)
  }
  start() {
    this.started=true;this.engine.camera.position.copy(this.camPos);this.engine.camera.lookAt(this.camLook)
    this.ctx.audio.go();if(!this.ctx.music&&!isRhythmGame(this.ctx.gameId))this.ctx.audio.startBgm(138);this.ctx.sendToPlayers({prompt:this.hint,locked:false});this.begin()
  }
  onPlayerInput(input:PlayerInput) {
    // Some players control a reticle or prop without a character (e.g. 247).
    if(this.started&&!this.paused&&!this.result&&!this.isOver()&&this.ctx.players.some(p=>p.id===input.playerId)){
      this.lastInput.set(input.playerId,{at:this.now,type:input.inputType})
      // Discrete actions are judged at the moment the player pressed (phone clock, synced to the server),
      // not when the message arrived: play() sees `now` rewound by that player's network delay.
      if(!TIMED_INPUTS.has(input.inputType)){this.play(input);return}
      const arrived=this.now
      this.now=this.pressTime(input)
      try{this.play(input)}finally{this.now=arrived}
    }
  }
  private lastPress=new Map<string,number>()
  /** Game time (s) at which the player pressed: arrival time minus that input's delay (≤0.5 s), never earlier than the player's previous press. */
  protected pressTime(input:PlayerInput){
    const lag=Math.min(MAX_REWIND,Math.max(0,(this.ctx.now()-this.ctx.inputTime(input))/1000))
    const base=isRhythmGame(this.ctx.gameId)?this.ctx.gameTime():this.now
    const t=Math.max(this.lastPress.get(input.playerId)??0,base-lag,0)
    this.lastPress.set(input.playerId,t)
    return t
  }
  private driveAutoMotion(dt:number,now:number){
    if(dt<=0.0001)return
    const id=this.ctx.gameId
    const isPullGame=/(^|-)(tug|pull|pump|row|paddle|reel|rope|drill|saw|windup|climb|swing)/i.test(id)
    for(const [pid,ch] of this.chars){
      const cur=ch.root.position
      const prev=this.prevPos.get(pid)
      if(!prev){
        this.prevPos.set(pid,cur.clone())
        this.baseY.set(pid,cur.y)
        continue
      }
      const dx=cur.x-prev.x, dz=cur.z-prev.z
      const horizSpeed=Math.hypot(dx,dz)/dt
      const lifted=cur.y-(this.baseY.get(pid)??0)
      prev.copy(cur)
      // 只在角色未由遊戲自行指定特殊動畫（或上一幀是自動驅動）時介入，完全不干擾既有遊戲邏輯
      // currentAction, not currentAnim: semantic actions such as 'aim' or 'drive' fall back to legacy 'idle'
      if(ch.currentAction!=='idle'&&!this.autoDriven.has(pid))continue
      const inp=this.lastInput.get(pid)
      const recent=inp!==undefined&&now-inp.at<0.45
      let next:'idle'|'run'|'jump'|'attack'|'swing'='idle'
      let spd=1
      if(lifted>0.42){
        next='jump'
      }else if(horizSpeed>0.45){
        next='run'
        spd=Math.min(2.2,Math.max(0.9,horizSpeed/4.5))
      }else if(recent){
        if(inp.type==='shake'||inp.type==='swing'||isPullGame){
          next='swing'
          spd=1.45
        }else if(inp.type==='press'||inp.type==='swipe'){
          next='attack'
          spd=1.25
        }
      }
      if(next!=='idle'){
        this.autoDriven.add(pid)
        ch.setAnimation(next,spd)
      }else if(this.autoDriven.has(pid)){
        this.autoDriven.delete(pid)
        ch.setAnimation('idle',1)
      }
    }
  }
  protected fastNamePlates() { return false }

  update(dt:number,now:number) {
    this.now=now
    if(this.started&&!this.result){
      this.simulate(dt,now);this.renderGame(dt,now)
      this.driveAutoMotion(dt,now)
      this.worldFeedback?.update(now,this.chars,this.particles)
      if(this.isOver()){
        this.result={scores:this.scores(),details:this.details(),teams:this.teams()}
        this.endedAt=now
        this.ctx.music?.stop();this.ctx.audio.stopBgm();this.ctx.audio.setRhythmTrack?.([]);this.ctx.audio.finish()
        this.ctx.sendToPlayers({prompt:'回合結束！',locked:true})
      }
    }
    if(this.endedAt!==null){
      const age=now-this.endedAt
      if(age>=.65&&!this.podium.group.visible){
        this.chars.forEach(c=>{this.engine.scene.add(c.root);c.root.visible=true;c.root.scale.setScalar(1);c.root.rotation.set(0,0,0);c.undress();c.zoomLabel(1);c.liftLabel(0);c.shiftLabel(0,0)})
        this.field.visible=false
        if(this.polishedVisuals){this.framing.reset(this.engine.camera);if(this.backdrop)this.backdrop.root.visible=false;if(this.sceneryDressing)this.sceneryDressing.visible=false}
        this.podium.placeCharacters(this.ranks(),this.chars,this.particles);this.ctx.audio.victory()
        this.engine.sun.position.set(16,36,98);this.engine.sun.target.position.set(0,0,80)
      }
      if(this.podium.group.visible)this.podium.updateCamera(this.engine.camera,dt,age,this.particles)
    }
    this.chars.forEach(c=>c.update(dt));this.afterCharacters(dt,now);this.particles.update(dt);if(this.endedAt===null){this.updateVisuals(dt,now);this.namePlates.update(this.engine.camera,this.chars,dt,this.fastNamePlates() ? "fast" : false)}this.engine.render();this.paint()
  }
  private ranks(){
    const scores=this.result?.scores??this.scores(),details=this.result?.details??this.details()
    const teams=this.result?.teams??this.teams()
    if(!teams)return three.rankByScores(this.ctx.players,scores,details)
    const totals:Record<string,number>={}
    for(const p of this.ctx.players){const t=teams[p.id]??p.id;totals[t]=(totals[t]??0)+(scores[p.id]??0)}
    // 只用交叉乘積排兩隊名次，HUD 仍顯示原分數。
    if (catalogById[this.ctx.gameId]?.integerTeamAverage && Object.keys(totals).length === 2) {
      const [a, b] = Object.keys(totals)
      const shares = (team: string) => this.ctx.players
        .filter(p => (teams[p.id] ?? p.id) === team).map(p => scores[p.id] ?? 0)
      const left = shares(a), right = shares(b)
      const x = crossProduct(left, right.length), y = crossProduct(right, left.length)
      if (x !== undefined && y !== undefined) {
        const keys = Object.fromEntries(this.ctx.players.map(({ id }) => [id, (teams[id] ?? id) === a ? x : y]))
        const ranks = three.rankByScores(this.ctx.players, keys, details)
        for (const item of ranks) item.score = totals[teams[item.id] ?? item.id]
        return three.rankTeams(ranks, teams)
      }
    }
    return three.rankTeams(three.rankByScores(this.ctx.players,Object.fromEntries(this.ctx.players.map(p=>[p.id,totals[teams[p.id]??p.id]])),details),teams)
  }
  private paint(){
    const {g,width,height}=this.hud;if(!g)return
    g.clearRect(0,0,width,height)
    if(this.podium.group.visible){three.drawPodiumHud(g,this.title,this.ctx.players,this.ranks(),width,height);return}
    draw.timerBar(g,Math.max(0,this.ctx.duration-this.now),this.ctx.duration)
    draw.hintPill(g,this.hint)
    this.extraHud(g);three.drawHudRankBar(g,this.ctx.players,this.ranks(),width,height)
  }
  pause(){this.paused=true;this.ctx.audio.pauseBgm()}
  resume(){this.paused=false;if(this.started&&!this.result)this.ctx.audio.resumeBgm()}
  onPlayerDisconnected(id:string){this.disconnect(id)}
  onPlayerReconnected(id:string){if(this.result)this.prompt(id,'回合結束',undefined,true);else this.reconnect(id)}
  getResult(){return this.result&&this.endedAt!==null&&this.now-this.endedAt>=6.2?this.result:null}
  destroy(){this.destroyed=true;this.ctx.audio.stopBgm();this.podium?.releaseCharacters();this.chars.forEach(c=>c.disposeModel());this.chars.clear();this.backdrop?.dispose?.();this.assets?.dispose();this.particles?.dispose();this.engine?.dispose()}
}
