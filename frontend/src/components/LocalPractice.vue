<script setup lang="ts">
import { computed,nextTick,onBeforeUnmount,onMounted,ref,shallowRef,watch } from 'vue'
import { useRouter } from 'vue-router'
import { coreCategories,controllerLabel } from '@/catalog'
import { loadGame,playableGames } from '@/games/registry'
import { GameRuntime } from '@/sdk/runtime'
import { InputSender } from '@/sdk/input'
import { isRhythmGame } from '@/sdk/rhythm-clock'
import { CUSTOM_TRACK_RANDOM,musicTrackLabel,sortMusicTrackValues } from '@/sdk/custom-tracks'
import { directTypes,practiceAxis,practiceChoice,practicePress,practiceRelease,practiceRoster,practiceSender } from '@/sdk/local-practice'
import type { ControllerState,GameResult,ResolvedGame,RosterPlayer } from '@/sdk/types'
import ControllerPanel from '@/controllers/ControllerPanel.vue'
import { preloadPhoneControllers } from '@/controllers/async-phone-controllers'
import Joystick from '@/controllers/Joystick.vue'
import GameCover from './GameCover.vue'
import { CHARACTERS, SELECTABLE_CHARACTERS, SELECTABLE_GROUPS, characterGroup, isSelectableCharacter } from '@/players'
import PhoneVisualPanel from '@/controllers/PhoneVisualPanel.vue'
import { hostArtStyle, getDetailedAvailability, type ArtStyle } from '@/sdk/three/art-style'

const props=withDefaults(defineProps<{embedded?:boolean;initialGame?:string;hostName?:string}>(),{embedded:false,hostName:'你'})
const emit=defineEmits<{close:[]}>()
const router=useRouter()
const chosen=ref(playableGames.find(g=>g.gameId===props.initialGame)?.gameId??playableGames[0]?.gameId??'')
const query=ref(!props.embedded && props.initialGame===chosen.value ? chosen.value : ''),category=ref('')
const filtered=computed(()=>playableGames.filter(g=>(!category.value||g.category===category.value)&&(!query.value.trim()||[g.name,g.gameId,String(g.number).padStart(3,'0'),g.mechanic].some(s=>s.toLowerCase().includes(query.value.trim().toLowerCase())))))
const meta=computed(()=>playableGames.find(g=>g.gameId===chosen.value))
const artStyleTick=ref(0)
const unsubArtStyle=hostArtStyle.subscribe(()=>{artStyleTick.value++})
const practiceArtStyle=computed<ArtStyle>(()=>{void artStyleTick.value;return hostArtStyle.resolvePreference(chosen.value)})
const practiceDetailedReady=computed(()=>getDetailedAvailability(chosen.value)==='ready')
function switchPracticeArt(style:ArtStyle){
 hostArtStyle.setGlobalStyle(style)
 if(chosen.value)hostArtStyle.setGameOverride(chosen.value,style)
 if(phase.value==='playing'||phase.value==='paused')void start()
}
const requested=ref(meta.value?.minPlayers??2)
const character=ref(SELECTABLE_CHARACTERS[0] ?? 'bunny')
const musicTrackOption=computed(()=>meta.value?.options?.find(o=>o.key==='musicTrack'))
const selectedTrack=ref<number>(musicTrackOption.value?.default??CUSTOM_TRACK_RANDOM)
watch(chosen,()=>{selectedTrack.value=musicTrackOption.value?.default??CUSTOM_TRACK_RANDOM})
const counts=computed(()=>meta.value?Array.from(new Set([meta.value.minPlayers,2,4,6,8,meta.value.maxPlayers].filter(n=>n>=meta.value!.minPlayers&&n<=meta.value!.maxPlayers))).sort((a,b)=>a-b):[])
const count=computed(()=>meta.value?practiceRoster(meta.value,requested.value).length:0)
watch(counts,values=>{if(values.length&&!values.includes(requested.value))requested.value=values[0]})
const phase=ref<'select'|'loading'|'playing'|'paused'|'result'|'error'>('select')
const stage=ref<HTMLElement|null>(null)
const game=shallowRef<ResolvedGame|null>(null)
const roster=ref<RosterPlayer[]>([])
const activeId=ref('local-1')
const states=ref<Record<string,ControllerState>>({})
const state=computed(()=>states.value[activeId.value]??{})
const sender=shallowRef<InputSender|null>(null)
const result=ref<GameResult|null>(null),error=ref('')
const inputCount=ref(0)
let runtime:GameRuntime|null=null
const localSong=()=>runtime?.ctx.music?.position()
const senders=new Map<string,InputSender>()
let generation=0,disposed=false
const rhythmGame=computed(()=>!!game.value&&isRhythmGame(game.value.gameId))
const customController=computed(()=>Boolean(game.value?.controller.snowSling||game.value?.controller.voyageRoll||game.value?.controller.laundryRing||game.value?.controller.kartChase||game.value?.controller.twoTypesPad||game.value?.controller.spyPad||game.value?.controller.drawGuessPad||game.value?.controller.beautyCam||game.value?.controller.arena1a2bPad||game.value?.controller.partyBingoPad||game.value?.controller.memoryFlashPad||game.value?.controller.triviaKingPad||game.value?.controller.ultimateCodePad||game.value?.controller.battle2048Pad||game.value?.controller.qaDuelPad||game.value?.controller.timeBombPad||game.value?.controller.rhythmChainPad||game.value?.controller.bopomofoPad||game.value?.controller.wordChainPad))
const direct=computed(()=>!!game.value&&!rhythmGame.value&&!customController.value&&directTypes.has(game.value.controller.type))
const axis=computed(()=>game.value?.controller.type==='joystick'||game.value?.controller.type==='tilt')
const simple=computed(()=>direct.value&&!axis.value)
const enabled=computed(()=>phase.value==='playing'&&!state.value.locked&&!!sender.value)
const help=computed(()=>{
 if(game.value?.controller.snowSling)return '左手搖桿或方向鍵 WASD 移動；右邊按住蓄力（越久越遠）、往後拉瞄準，放開丟雪球'
 if(game.value?.controller.voyageRoll)return '雙手橫握，隕石到外圈時點擊或長按，轉動手機對準綠色航道'
 if(game.value?.controller.laundryRing)return '音符抵達判定點時觸碰圓盤'
 if(game.value?.controller.twoTypesPad)return '在下方手機面板選 A／B；主角可換題，也可點大螢幕「電腦作答」加速試玩'
 if(game.value?.controller.spyPad)return '點擊底牌偷看詞彙，依序發言與投票淘汰可疑對象'
 if(game.value?.controller.drawGuessPad)return '描述者看答案口述；畫家於下方畫布作畫並輸入猜題'
 if(game.value?.controller.beautyCam)return '開相機自拍上傳（試玩可點「一鍵拍貼測試照」），再到主畫面評選 1–5 名'
 if(game.value?.controller.arena1a2bPad)return '先設定秘密密碼，再猜對手的 xAyB 數字密碼'
 if(game.value?.controller.partyBingoPad)return '開號後點擊盤面上的號碼格劃線，比拚最快賓果連線'
 if(game.value?.controller.memoryFlashPad)return '記住大螢幕場景細節，再於手機四選一搶答'
 if(game.value?.controller.triviaKingPad)return '限時四選一搶答台灣冷知識，連擊越長分數越高'
 if(game.value?.controller.ultimateCodePad)return '輪流輸入安全區間內整數縮圈，千萬別踩中炸彈數字'
 if(game.value?.controller.battle2048Pad)return '滑動或點方向鍵合併相同數字方塊衝高分'
 if(game.value?.controller.qaDuelPad)return '同步搶答四選一對決，首位答對享閃電加分'
 if(game.value?.controller.timeBombPad)return '依話題口頭回答後交棒（或切打字模式），別讓炸彈在手上爆掉'
 if(game.value?.controller.rhythmChainPad)return '跟著 BPM 鼓點節拍輪流接龍，單機可直接點大螢幕主持按鈕'
 if(game.value?.controller.bopomofoPad)return '看注音聲母搶答或輸入中文詞彙，單機可直接點大螢幕判分'
 if(game.value?.controller.wordChainPad)return '依分類主題限時接出不重複詞彙，單機可直接點大螢幕主持按鈕'
 if(game.value?.controller.swingDirection==='forward')return '螢幕朝自己，水果到線時把手機向前短推。電腦可按空白鍵模擬。'
 if(rhythmGame.value&&game.value?.controller.type==='swing')return '依拍點揮動手機，電腦可按空白鍵模擬'
 if(rhythmGame.value&&game.value?.controller.type==='joystick')return '搖桿或方向鍵推對方向，再按動作鍵或空白鍵'
 if(rhythmGame.value&&game.value?.controller.rhythmTap)return '音符到線時點下方按鈕，或按空白鍵'
 switch(game.value?.controller.type){
  case 'single-button':return '點遊戲畫面或按空白鍵'
  case 'shake':return '連點畫面或空白鍵，模擬搖晃'
  case 'hold-release':return '按住畫面或空白鍵，放開觸發'
  case 'swing':return '按住蓄力、放開揮動（不需要感測器）'
  case 'joystick':case 'tilt':return '拖曳遊戲畫面／方向鍵 WASD／下方搖桿'
  case 'multi-button':return '下方按鍵，或數字鍵 1–9；方向滑動依原控制器操作'
  case 'rhythm':return '下方節奏鍵，或數字鍵 1–9'
  default:return '使用下方原版觸控面板'
 }
})
let pointer:number|null=null,anchorX=0,anchorY=0,heldAt=0,spaceHeld=false
const keys=new Set<string>()
const charging=ref(false)
function neutral(cancel=false){
 const cfg=game.value?.controller,s=sender.value
 if(cfg&&s){
  if(axis.value)practiceAxis(cfg,s,0,0,true)
  if(cfg.type==='hold-release'&&(pointer!==null||spaceHeld))practiceRelease(cfg,s,0)
  if(cancel)s.stop()
 }
 pointer=null;spaceHeld=false;charging.value=false;keys.clear()
}
function stop(){
 generation++
 neutral(true)
 for(const s of senders.values())s.stop()
 senders.clear();sender.value=null
 runtime?.destroy();runtime=null
}
async function start(){
 if(!meta.value||phase.value==='loading')return
 stop()
 const token=generation
 phase.value='loading';error.value='';result.value=null;inputCount.value=0
 const id=chosen.value
 try{
  // 先備妥手機畫面，否則它的下載時間會吃掉 297 校正等限時階段
  const [def,phone]=await Promise.all([loadGame(id),preloadPhoneControllers([id])])
  if(disposed||token!==generation)return
  if(phone.some(r=>r.status==='rejected'))throw new Error('操作介面載入失敗，請檢查網路後按「重來」')
  game.value=def;roster.value=practiceRoster(def.meta,requested.value,props.hostName||'你',character.value)
  activeId.value=roster.value[0].id;states.value={}
  await nextTick()
  if(disposed||token!==generation||!stage.value)return
  const rid='practice-'+Date.now()+'-'+token
  const rt=new GameRuntime({game:def,roundId:rid,practice:true,players:roster.value,stage:stage.value,
   options:musicTrackOption.value?{musicTrack:selectedTrack.value}:undefined,
   sendToPlayers:(patch,targets)=>{
    if(token!==generation)return
    for(const p of roster.value)if(!targets?.length||targets.includes(p.id))states.value[p.id]={...states.value[p.id],...patch}
   },
   onResult:r=>{
    if(token!==generation)return
    result.value=r
    neutral(true)
    for(const s of senders.values())s.stop()
    phase.value='result';rt.pause()
   }
  })
  runtime=rt
  for(const p of roster.value)senders.set(p.id,practiceSender(def.gameId,rid,p.id,input=>{inputCount.value++;rt.input(input)},()=>token===generation&&phase.value==='playing'&&activeId.value===p.id))
  sender.value=senders.get(activeId.value)??null
  await rt.init()
  if(disposed||token!==generation)return
  phase.value='playing';rt.start()
 }catch(e){
  if(disposed||token!==generation)return
  stop();error.value=e instanceof Error?e.message:String(e);phase.value='error'
 }
}
function selectPlayer(id:string){
 if(state.value.rhythmCalibrate||id===activeId.value||phase.value!=='playing')return
 neutral(true);activeId.value=id;sender.value=senders.get(id)??null
}
function selectGames(){stop();phase.value='select';game.value=null;result.value=null}
function nextGame(){
 const list=playableGames,i=list.findIndex(g=>g.gameId===chosen.value)
 const next=list[(i+1)%list.length]
 chosen.value=next.gameId;requested.value=next.minPlayers;start()
}
function exit(){stop();if(props.embedded)emit('close');else router.push('/')}
function pause(){
 if(phase.value==='playing'){neutral(true);runtime?.pause();phase.value='paused'}
 else if(phase.value==='paused'){runtime?.resume();phase.value='playing'}
}
function pointerDown(e:PointerEvent){
 if(!enabled.value||!direct.value||pointer!==null||spaceHeld||e.button!==0)return
 e.preventDefault()
 const el=e.currentTarget as HTMLElement
 try{el.setPointerCapture(e.pointerId)}catch{}
 pointer=e.pointerId;anchorX=e.clientX;anchorY=e.clientY;heldAt=performance.now()
 if(axis.value){practiceAxis(game.value!.controller,sender.value!,0,0,true);return}
 practicePress(game.value!.controller,sender.value!)
 charging.value=['hold-release','swing'].includes(game.value!.controller.type)
}
function pointerMove(e:PointerEvent){
 if(pointer!==e.pointerId||!enabled.value||!axis.value)return
 practiceAxis(game.value!.controller,sender.value!,(e.clientX-anchorX)/65,(anchorY-e.clientY)/65)
}
function pointerUp(e:PointerEvent){
 if(pointer!==e.pointerId)return
 const cfg=game.value?.controller,s=sender.value
 if(cfg&&s){
  if(axis.value)practiceAxis(cfg,s,0,0,true)
  else if(cfg.type==='hold-release'||enabled.value&&cfg.type==='swing'&&e.type==='pointerup')practiceRelease(cfg,s,performance.now()-heldAt)
 }
 pointer=null;charging.value=false
}
const directionKeys=new Set(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'])
function keyboardAxis(){
 if(!axis.value||!sender.value||!game.value)return
 const x=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))
 const y=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'))
 practiceAxis(game.value.controller,sender.value,x,y,true)
}
function keydown(e:KeyboardEvent){
 if(!enabled.value||state.value.rhythmCalibrate||e.ctrlKey||e.metaKey||e.altKey||/^(INPUT|SELECT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName??'')||(e.target as HTMLElement)?.isContentEditable)return
 const k=e.key.toLowerCase(),cfg=game.value!.controller,s=sender.value!
 if(axis.value&&directionKeys.has(k)){e.preventDefault();keys.add(k);keyboardAxis();return}
 if(k===' '&&rhythmGame.value&&(cfg.type==='swing'||cfg.type==='joystick')){
  e.preventDefault()
  if(!e.repeat){
   if(cfg.type==='swing')practiceRelease(cfg,s,100)
   else{ s.flush(true);practicePress(cfg,s) }
  }
  return
 }
 if(k===' '&&direct.value){
  e.preventDefault();if(e.repeat||spaceHeld||pointer!==null)return
  spaceHeld=true;heldAt=performance.now();practicePress(cfg,s)
  charging.value=['hold-release','swing'].includes(cfg.type);return
 }
 if(/^[1-9]$/.test(k)&&(cfg.type==='multi-button'||cfg.type==='rhythm'&&!cfg.voyageRoll&&!cfg.laundryRing)){e.preventDefault();if(!e.repeat)practiceChoice(cfg,state.value,s,Number(k)-1)}
}
function keyup(e:KeyboardEvent){
 const k=e.key.toLowerCase()
 if(keys.delete(k)){e.preventDefault();keyboardAxis()}
 if(k===' '&&spaceHeld){
  e.preventDefault();spaceHeld=false;charging.value=false
  if(game.value&&sender.value&&enabled.value)practiceRelease(game.value.controller,sender.value,performance.now()-heldAt)
 }
}
function blur(){neutral(true)}
function visibility(){if(document.hidden)blur()}
watch(()=>state.value.locked,locked=>{if(locked)neutral(true)})
onMounted(()=>{
 window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup)
 window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
 disposed=true;stop();unsubArtStyle()
 window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup)
 window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility)
})
</script>

<template>
 <main class="mx-auto flex h-[100dvh] w-full max-w-5xl min-h-0 flex-col overflow-hidden bg-[#17102f] text-white" data-testid="local-practice">
  <header class="flex shrink-0 flex-wrap items-center gap-2 px-3 pb-2 pt-[max(.5rem,env(safe-area-inset-top))]">
   <button class="btn-ghost px-3 py-2 text-sm" data-testid="practice-exit" @click="exit">← {{ embedded?'回房間':'首頁' }}</button>
   <h1 class="mr-auto text-lg font-black">單人試玩 <span class="text-sm text-emerald-300">不計分</span></h1>
   <div class="flex items-center gap-1 rounded-xl bg-black/35 p-1 text-xs" data-testid="practice-art-toggle">
    <button
      type="button"
      class="rounded-lg px-2.5 py-1 font-bold transition"
      :class="practiceArtStyle==='classic'?'bg-amber-400 text-slate-950':'text-white/80 hover:bg-white/10'"
      @click="switchPracticeArt('classic')"
    >Q 版</button>
    <button
      type="button"
      class="rounded-lg px-2.5 py-1 font-bold transition"
      :class="practiceArtStyle==='detailed'?'bg-emerald-400 text-slate-950':'text-white/80 hover:bg-white/10'"
      @click="switchPracticeArt('detailed')"
    >精細版{{ practiceDetailedReady ? '' : '(未完成)' }}</button>
   </div>
   <template v-if="phase!=='select'">
    <button class="btn-ghost px-3 py-2 text-sm" :disabled="phase==='loading'" data-testid="practice-select" @click="selectGames">選遊戲</button>
    <button class="btn-ghost px-3 py-2 text-sm" :disabled="phase==='loading'" data-testid="practice-restart" @click="start">重來</button>
    <button v-if="phase==='playing'||phase==='paused'" class="btn-ghost px-3 py-2 text-sm" @click="pause">{{phase==='paused'?'繼續':'暫停'}}</button>
    <button class="btn-blue px-3 py-2 text-sm" :disabled="phase==='loading'" data-testid="practice-next" @click="nextGame">下一款</button>
   </template>
  </header>
  <section v-if="phase==='select'" class="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3 p-3">
   <p class="text-sm text-white/75">不需掃碼或建立房間。你是 P1，其餘是可切換控制的虛擬玩家（不會自動操作）。</p>
   <div class="flex flex-wrap items-center gap-2">
    <input v-model="query" data-testid="practice-search" class="field min-w-0 flex-1" placeholder="遊戲名稱、編號或玩法" />
    <select v-model="category" class="field max-w-full"><option value="">全部類別</option><option v-for="c in coreCategories" :key="c">{{c}}</option></select>
   </div>
   <div class="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 lg:grid-cols-5">
    <button v-for="g in filtered" :key="g.gameId" :data-testid="'practice-pick-'+g.gameId" class="rounded-xl border p-2 text-left" :class="chosen===g.gameId?'border-party-300 bg-white/15':'border-white/15 bg-white/5'" @click="chosen=g.gameId">
     <GameCover :id="g.gameId"/>
     <div class="mt-1 text-sm font-bold">{{String(g.number).padStart(3,'0')}} {{g.name}}</div>
     <div class="text-xs text-white/60">{{controllerLabel[g.controllerType]}} · {{g.minPlayers}}–{{g.maxPlayers}} 人 <span v-if="g.implementationStatus==='in-progress'" class="text-amber-300">測試版</span></div>
    </button>
   </div>
   <div class="shrink-0 rounded-xl bg-white/10 p-3">
    <div class="font-bold">{{meta?.name}}</div><p class="text-sm text-white/70">{{meta?.mechanic}}</p>
    <div class="mt-2 flex items-center gap-2">
     <label for="practice-character" class="shrink-0 text-sm">我的角色</label>
     <select id="practice-character" v-model="character" data-testid="practice-character" class="field min-w-0 flex-1">
      <optgroup v-for="series in SELECTABLE_GROUPS" :key="series" :label="series">
       <option v-for="[id,c] in Object.entries(CHARACTERS).filter(([id])=>isSelectableCharacter(id)&&characterGroup(id)===series)" :key="id" :value="id">{{c.emoji}} {{c.label}}</option>
      </optgroup>
     </select>
    </div>
    <div v-if="musicTrackOption" class="mt-2 flex items-center gap-2">
     <label for="practice-music-track" class="shrink-0 text-sm">{{musicTrackOption.label}}</label>
     <select id="practice-music-track" v-model.number="selectedTrack" data-testid="practice-music-track" class="field min-w-0 flex-1">
      <option v-for="v in sortMusicTrackValues(musicTrackOption.values)" :key="v" :value="v">{{musicTrackLabel(chosen,v)}}</option>
     </select>
    </div>
    <div class="mt-2 flex flex-wrap items-center gap-2">
     <span class="text-sm">場內人數（含自己）</span>
     <button v-for="n in counts" :key="n" :data-testid="'practice-count-'+n" class="rounded-lg border px-3 py-2" :class="requested===n?'border-party-300 bg-party-400 text-black':'border-white/30'" @click="requested=n">{{n}} 人</button>
     <button class="btn-primary ml-auto px-5 py-2" :disabled="!meta" data-testid="practice-start" @click="start">{{chosen==='297-star-voyage'?'橫握開始試玩':'開始試玩'}}</button>
    </div><p class="mt-1 text-xs text-white/60">實際場內 {{count}} 人；只需你一個人操作。</p>
   </div>
  </section>
  <template v-else>
   <section class="flex shrink-0 flex-col items-center overflow-hidden bg-black" data-testid="practice-upper">
    <div class="relative aspect-video w-full max-w-[min(100vw,calc(46dvh*16/9))] overflow-hidden" data-testid="practice-stage">
     <div ref="stage" class="absolute inset-0"/>
     <div v-if="phase==='playing'&&direct" class="absolute inset-0 touch-none select-none" data-testid="practice-direct" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @lostpointercapture="pointerUp" @contextmenu.prevent/>
     <div v-if="phase==='loading'" class="absolute inset-0 grid place-items-center bg-black/70">載入遊戲中…</div>
     <div v-if="phase==='paused'" class="absolute inset-0 grid place-items-center bg-black/60"><button class="btn-primary" @click="pause">繼續試玩</button></div>
     <div v-if="phase==='error'" class="absolute inset-0 grid place-items-center bg-black/80 p-4 text-center">{{error}}</div>
     <div v-if="phase==='result'" class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75" data-testid="practice-result">
      <h2 class="text-2xl font-black">試玩結束</h2>
      <div v-for="p in roster" :key="p.id" class="text-sm">{{p.name}}：{{result?.details?.[p.id]??result?.scores[p.id]??'—'}}</div>
      <button class="btn-primary" @click="start">再玩一次</button>
     </div>
    </div>
   </section>
   <section class="practice-panel flex min-h-0 flex-1 flex-col overflow-hidden border-t border-white/15 bg-[#211643] pb-[env(safe-area-inset-bottom)]" data-testid="practice-controls">
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-1 px-2 py-1 text-xs">
     <span>{{game?.meta.name??meta?.name}} · {{roster.length}} 人</span>
     <span v-if="state.score" data-testid="practice-score" class="font-bold text-party-300">{{state.score}}</span>
     <span data-testid="practice-input-count">輸入 {{inputCount}}</span>
    </div>
    <div class="flex shrink-0 gap-1 overflow-x-auto px-2 pb-1">
     <button v-for="(p,i) in roster" :key="p.id" :data-testid="'practice-player-'+(i+1)" class="shrink-0 rounded-lg border px-2 py-1 text-xs font-bold" :style="{borderColor:p.hex}" :class="activeId===p.id?'bg-white/25':'bg-black/20'" :disabled="phase!=='playing'||!!state.rhythmCalibrate" @click="selectPlayer(p.id)">{{i===0?'P1 你':'P'+(i+1)}} {{activeId===p.id?'操作中':''}}</button>
    </div>
    <p class="shrink-0 px-2 text-center text-xs text-white/80">{{help}}</p>
    <p v-if="direct&&state.prompt" class="shrink-0 px-2 text-center text-sm font-bold">{{state.prompt}}</p>
    <PhoneVisualPanel v-if="direct&&state.phoneVisual" :visual="state.phoneVisual" class="max-h-[30%] shrink-0 overflow-y-auto"/>
    <div v-if="game&&simple" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 p-2">
     <button data-testid="practice-main-button" class="btn-primary w-full max-w-xl min-h-12 flex-1 text-xl touch-none select-none" :disabled="!enabled" @pointerdown="pointerDown" @pointerup="pointerUp" @pointercancel="pointerUp" @lostpointercapture="pointerUp" @contextmenu.prevent>{{charging?'放開！':game.controller.type==='swing'?'按住蓄力':game.controller.label??'按！'}}</button>
    </div>
    <Joystick v-else-if="game&&axis&&!rhythmGame&&!customController" :key="activeId+'-'+generation" :config="game.controller" :state="state" :sender="sender" :disabled="!enabled" :input-type="game.controller.type==='tilt'?'tilt':'axis'" class="min-h-0 flex-1"/>
    <div v-else-if="game" class="min-h-0 flex-1 overflow-y-auto" :class="{ 'voyage-practice voyage-screen': game.controller.voyageRoll && (state.rhythmClock || state.voyageGate) && phase==='playing' }">
     <button v-if="game.controller.voyageRoll" class="voyage-pause" data-testid="voyage-practice-pause" aria-label="暫停試玩" @click="pause">Ⅱ</button>
     <ControllerPanel :local-song="localSong" :key="activeId+'-'+generation" :config="game.controller" :state="state" :sender="sender" :disabled="!enabled"/>
    </div>
   </section>
  </template>
 </main>
</template>
<style scoped>
.voyage-pause{display:none}
@media (orientation:portrait), (pointer:coarse), (max-height:540px) {
 .voyage-practice{z-index:20;overflow:hidden}
 .voyage-practice .voyage-pause{display:block;position:absolute;z-index:3;left:50%;transform:translateX(-50%);top:0;padding:2px 22px 8px;color:#d5e9ff;font-size:13px}
}
.practice-panel :deep(.pad-surface){max-height:100%;min-height:0}
.practice-panel :deep([data-testid="joystick"]){width:min(45vw,26dvh,200px);height:min(45vw,26dvh,200px);flex-shrink:0}
.practice-panel :deep([data-testid="crank"]){width:min(60vw,30dvh,240px);height:min(60vw,30dvh,240px)}
.practice-panel :deep([data-testid="btn-action"]){width:min(25vw,15dvh,100px);height:min(25vw,15dvh,100px);flex-shrink:0}
.practice-panel :deep([data-testid="controller-prompt"]){font-size:.9rem;padding-top:.25rem}
.practice-panel :deep([data-testid^="btn-"]){font-size:clamp(.8rem,2.4vw,1.1rem);min-height:36px}
.practice-panel :deep([data-testid^="lane-"]){font-size:1rem;min-height:36px}
</style>
