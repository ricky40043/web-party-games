import { COLORS,CHARACTERS,SELECTABLE_CHARACTERS,isSelectableCharacter } from '@/players'
import type { CatalogEntry } from '@/catalog'
import { InputSender } from './input'
import type { ControllerConfig,ControllerState,PlayerInput,RosterPlayer } from './types'

export function practiceRoster(meta:Pick<CatalogEntry,'minPlayers'|'maxPlayers'>,requested:number,name='你',selectedCharacter=''):RosterPlayer[]{
 const count=Math.max(meta.minPlayers,Math.min(meta.maxPlayers,Number.isFinite(requested)?Math.trunc(requested):meta.minPlayers))
 const colors=Object.keys(COLORS),characters=SELECTABLE_CHARACTERS.length?SELECTABLE_CHARACTERS:Object.keys(CHARACTERS)
 return Array.from({length:count},(_,i)=>{
  const color=colors[i%colors.length],character=i===0&&isSelectableCharacter(selectedCharacter)?selectedCharacter:characters[i%characters.length]
  return {id:'local-'+(i+1),name:i===0?name:'P'+(i+1)+'（虛擬）',color,hex:COLORS[color].hex,character,avatar:CHARACTERS[character].emoji,emoji:CHARACTERS[character].emoji}
 })
}

/** Reject stale controller events (including unmount-time neutral updates) before they can restart a sender timer. */
class LocalInputSender extends InputSender {
 constructor(gameId:string,roundId:string,send:ConstructorParameters<typeof InputSender>[2],private allowed:()=>boolean){super(gameId,roundId,send)}
 override discrete(type:string,data:Record<string,unknown>={},eventTime?:number){if(this.allowed())super.discrete(type,data,eventTime)}
 override continuous(type:string,data:Record<string,unknown>){if(this.allowed())super.continuous(type,data)}
 override flush(force=false){if(this.allowed())super.flush(force)}
}
/** Same input envelope as a phone, delivered directly to the local GameRuntime. */
export function practiceSender(gameId:string,roundId:string,playerId:string,deliver:(input:PlayerInput)=>void,allowed:()=>boolean){
 return new LocalInputSender(gameId,roundId,(_type,data)=>{
  if(!allowed())return
  deliver({playerId,gameId,roundId,sequenceNumber:Number(data.sequenceNumber),timestamp:Number(data.timestamp),serverTs:Number(data.timestamp),inputType:String(data.inputType),continuous:Boolean(data.continuous),inputData:data.inputData})
 },allowed)
}
export const directTypes=new Set<ControllerConfig['type']>(['single-button','hold-release','swing','shake','joystick','tilt'])
export function practicePress(config:ControllerConfig,sender:InputSender){
 if(config.type==='single-button'||config.type==='hold-release')sender.discrete('press')
 else if(config.type==='shake')sender.discrete('shake',{power:.6,fallback:true})
 else if(config.type==='joystick'&&config.actionButton)sender.discrete('press',{id:'a'})
}
export function practiceRelease(config:ControllerConfig,sender:InputSender,ms:number){
 if(config.type==='hold-release')sender.discrete('release')
 if(config.type==='swing')sender.discrete('swing',{dir:config.swingDirection==='forward'?'forward':config.swingDirection==='up'?'up':'down',power:Math.round(Math.max(.05,Math.min(1,ms/900))*100)/100,fallback:true})
}
export function practiceAxis(config:ControllerConfig,sender:InputSender,x:number,y:number,flush=false){
 const len=Math.max(1,Math.hypot(x,y))
 sender.continuous(config.type==='tilt'?'tilt':'axis',{x:Math.round(x/len*100)/100,y:Math.round(y/len*100)/100})
 if(flush)sender.flush(true)
}
export function practiceChoice(config:ControllerConfig,state:ControllerState,sender:InputSender,index:number){
 if(config.type==='rhythm'){
  const lanes=Number(state.lanes??config.lanes??2)
  if(index>=0&&index<lanes)sender.discrete('beat',{lane:index})
 }else if(config.type==='multi-button'){
  const button=(state.buttons??config.buttons??[])[index]
  if(button&&(!state.enabled||state.enabled.includes(button.id)))sender.discrete('press',{id:button.id})
 }
}
