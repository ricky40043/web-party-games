import { defineGame,draw,three,type Canvas2D,type GameContext,type MiniGame,type PlayerInput } from '@/sdk'
import { ARENA,DragonLogic,FIRE_WARN,FIRE_ZONES,PART_NAME,WEAK_POINTS,DEFEAT_BONUS,inFire } from './logic'
import { DragonScene } from './scene3d'
class DragonRaid implements MiniGame {
  private logic!:DragonLogic
  private c!:Canvas2D
  private scene?:DragonScene
  private now=0
  private over=false
  private started=false
  private hitFlash=-9
  private sent=new Map<string,string>()
  private lastSync=-1
  constructor(private ctx:GameContext){}
  initialize(){
    this.logic=new DragonLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.random, this.ctx.options?.weakPointSeconds)
    this.scene=new DragonScene(this.ctx)
    this.c=this.ctx.createCanvas();this.c.canvas.style.pointerEvents='none'
  }
  start(){this.started=true;this.ctx.sendToPlayers({prompt:'搖桿走位，按 ⚔️ 攻擊弱點、按 🛡️ 防禦噴火',locked:false})}
  onPlayerInput(input:PlayerInput){
    if(!this.started||this.over)return
    if(input.inputType==='axis'){this.logic.setStick(input.playerId,Number(input.inputData?.x),Number(input.inputData?.y));return}
    if(input.inputType!=='press')return
    const btnId=input.inputData?.id
    const h=this.logic.heroes.get(input.playerId);if(!h)return
    if(btnId==='b'){
      if(this.logic.shield(input.playerId,this.now))this.ctx.audio.beep(660,0.08)
      else this.ctx.audio.beep(260,0.06,'triangle',0.08)
      return
    }
    if(btnId!=='a')return
    const result=this.logic.attack(input.playerId,this.now)
    if(result.kind==='hit'){
      this.hitFlash=this.now
      const ty=result.part==='wing'?2.8:result.part==='head'?3.1:1.8
      if(result.ranged){
        this.scene?.spawnArrow(h.x,h.z,result.targetX*0.55,ty,result.targetZ*0.55,result.glow,input.playerId)
        this.ctx.audio.whoosh()
      }else this.scene?.strike(input.playerId,{x:result.targetX*0.55,y:ty,z:result.targetZ*0.55})
      this.ctx.audio.hit()
      if(result.killed)this.ctx.audio.success()
    }
    else if(result.kind==='miss'){this.scene?.strike(input.playerId);this.ctx.audio.beep(180,0.08,'triangle',0.1)}
  }
  update(dt:number,now:number){
    this.now=now
    if(this.started&&!this.over){
      this.logic.move(dt,now)
      if(this.logic.tick(now).length)this.ctx.audio.fail()
      if(this.logic.isOver(now)){
        this.over=true;this.ctx.sendToPlayers({prompt:this.logic.hp===0?'討伐成功！':'時間到',locked:true})
        // Keep the defeat animation on screen briefly before results.
        if(this.logic.hp===0)this.ctx.after(1.35,()=>this.ctx.end());else this.ctx.end()
      }else if(now-this.lastSync>=0.25){this.lastSync=now;this.sync()}
    }
    this.scene?.update(dt,now,this.logic,this.over,this.hitFlash);this.render()
  }
  private sync(){
    const f=this.logic.warningAt(this.now),lit=this.logic.glowAt(this.now)
    for(const [id,h] of this.logic.heroes){
      const q=this.logic.nearest(h,lit)
      const dx=q.x-h.x,dz=q.z-h.z
      const dir=Math.abs(dx)>Math.abs(dz)?(dx>0?'右':'左'):(dz>0?'下':'上')
      const prompt=this.logic.isStunned(id,this.now)?'被火擊中，稍候恢復':f&&inFire(h,f)?(this.logic.hasShield(id,f)?'🛡️ 已舉盾防禦！可撤出火區':'🔥 噴火預警！按 🛡️ 防禦或跑出紅區'):this.logic.target(h)?'⚔️ 範圍內！按 ⚔️ 攻擊 '+PART_NAME[this.logic.target(h)!.part]:'往'+dir+'靠近 '+PART_NAME[lit]+'，按 ⚔️ 攻擊'
      const state={prompt,score:'傷害 '+Math.round(h.damage),locked:false}
      const key=JSON.stringify(state);if(this.sent.get(id)!==key){this.sent.set(id,key);this.ctx.sendToPlayers(state,[id])}
    }
  }
  private render(){
    const {g,width,height}=this.c
    const f=this.over?null:this.logic.warningAt(this.now),breath=this.over?null:this.logic.breathingAt(this.now)
    const lit=this.logic.glowAt(this.now)
    g.clearRect(0,0,width,height)
    if(!this.scene?.engine.renderer){
      draw.clear(g,'#182a35','#343934')
      const x=(n:number)=>960+n*38,z=(n:number)=>540+n*38
      g.fillStyle='#52645a';g.fillRect(x(-ARENA),z(-ARENA),ARENA*76,ARENA*76)
      const active=f??breath
      if(active){const q=FIRE_ZONES[active.dir];g.fillStyle='rgba(255,64,28,.65)';g.fillRect(x(q.x-q.w/2),z(q.z-q.d/2),q.w*38,q.d*38)}
      g.fillStyle='#293d3d';g.beginPath();g.arc(960,540,82,0,Math.PI*2);g.fill()
      for(const q of WEAK_POINTS){g.strokeStyle=q.part===lit?'#ffe36a':'#91b3b8';g.lineWidth=4;g.beginPath();g.arc(x(q.x),z(q.z),2.4*38,0,Math.PI*2);g.stroke();draw.text(g,PART_NAME[q.part],x(q.x),z(q.z),26,'#fff')}
      for(const [id,h] of this.logic.heroes){const p=this.ctx.player(id);if(!p)continue;g.fillStyle=p.hex;g.beginPath();g.arc(x(h.x),z(h.z),16,0,Math.PI*2);g.fill();g.strokeStyle='#fff';g.beginPath();g.moveTo(x(h.x),z(h.z));g.lineTo(x(h.x+h.fx*.65),z(h.z+h.fz*.65));g.stroke();draw.text(g,p.name,x(h.x),z(h.z)-26,20,'#fff')}
    }
    draw.timerBar(g,this.ctx.duration-this.now,this.ctx.duration)
    draw.roundRect(g,600,82,720,38,18,'rgba(25,37,45,.9)')
    draw.roundRect(g,604,86,Math.max(0,712*this.logic.hp/this.logic.maxHp),30,14,'#d85d39')
    draw.text(g,'🐉 巨龍 HP  '+Math.ceil(this.logic.hp)+' / '+this.logic.maxHp,960,101,23,'#fff')
    draw.roundRect(g,620,128,680,48,20,'rgba(15,24,30,.85)')
    draw.text(g,f?'噴火預警！撤出紅區 '+Math.max(0,f.warnAt+FIRE_WARN-this.now).toFixed(1)+'s':'弱點：'+PART_NAME[lit]+' ×3 · '+(this.logic.weakPointSeconds-this.now%this.logic.weakPointSeconds).toFixed(1)+'s',960,152,27,f?'#ff8760':'#ffe36a')
    if(this.scene?.engine.canvas.dataset.dragonAsset==='vinish-shadow-dragon')draw.text(g,'Shadow Dragon · vinish.dev · CC BY 4.0',40,968,16,'#b8acbd','left')
    const scores:Record<string,number>={},stats:Record<string,string>={}
    this.logic.heroes.forEach((h,id)=>{scores[id]=h.damage;stats[id]='傷害 '+Math.round(h.damage)})
    three.drawHudRankBar(g,this.ctx.players,three.rankByScores(this.ctx.players,scores,stats),width,height)
    if(this.over)draw.text(g,this.logic.hp===0?'討伐成功！':'時間到',960,230,60,'#ffe36a')
  }
  pause(){for(const id of this.logic.heroes.keys())this.logic.setStick(id,0,0)}
  resume(){}
  onPlayerDisconnected(id:string){this.logic.setStick(id,0,0)}
  getResult(){return this.logic.isOver(this.now)?{scores:this.logic.scores(),details:this.logic.details()}:null}
  destroy(){this.scene?.dispose()}
}
export default defineGame({
  gameId:'101-dragon-raid',thumbnail:'🐉',
  instructions:['搖桿走到巨龍頭、翼、尾的地面圓圈，按 ⚔️ 攻擊（翅膀與遠處自動射光箭）。','亮起的弱點傷害三倍；不需連打，抓準節奏輸出。','紅色地面是噴火區，跑出或直接按 🛡️ 舉盾防禦即可擋下！','合作討伐，成功全員加 '+DEFEAT_BONUS+' 分。'],
  controller:{type:'joystick',actionButton:'⚔️\n攻擊',secondaryActionButton:'🛡️\n防禦'},scoring:{unit:'傷害'},create:ctx=>new DragonRaid(ctx)
})
