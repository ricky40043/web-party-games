<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { setActiveMotionGame } from '@/animations/actions'
import { clipMeta } from '@/animations/catalog'
import * as THREE from 'three'
import { PartyCharacter } from '@/sdk/three/characters'
import { HeldWeapon, isNinja, type WeaponKind } from '@/sdk/three/weapons'
import { THROW_RELEASE } from '@/animations/loadout'
import { hasPlayableModel } from '@/sdk/three/character-model'
import { CHARACTERS, characterEmoji, colorHex } from '@/players'
import { useRoomStore, type LobbyPose, type LobbyProjectile, type PlayerView } from '@/stores/room'
import { serverClock } from '@/sdk/clock'
import { getPortrait, rememberPortrait } from '@/sdk/lobby-portraits'
import { buildLobbyVenue, createLobbyPropMesh, normalizeLobbyVenue, type BuiltLobbyVenue, type LobbyVenueId } from '@/sdk/three/lobby-venues'
import { advancePreviewPhase, computeAdaptiveFrameIntervalMs, detectSoftwareRenderer, isSoftwareRenderer, resolveLobbyPixelRatio } from '@/sdk/three/lobby-frame-pacing'
import { tuneLobbyAnimalMaterials } from '@/sdk/three/lobby-pbr-tune'
import type { RosterPlayer } from '@/sdk/types'
import CharacterPortrait from './CharacterPortrait.vue'

const props=defineProps<{preview?:string; venue?:LobbyVenueId}>()
const room=useRoomStore()
const activeVenue=computed<LobbyVenueId>(()=>props.venue ?? normalizeLobbyVenue(room.settings?.lobbyVenue))
let currentVenue:BuiltLobbyVenue|undefined
type PropVisual={group:THREE.Group; mesh:THREE.Group; ring:THREE.Mesh; kind:string}
const propVisuals=new Map<string,PropVisual>()
type ProjVisual={mesh:THREE.Group; ring:THREE.Mesh; flash:THREE.Mesh; kind:string; localStart:number; dur:number; from?:THREE.Vector3}
const projVisuals=new Map<string,ProjVisual>()
const mount=ref<HTMLElement|null>(null), fallback=ref(false), cached=ref(''), reduce=ref(false)
const players=computed(()=>room.players), poses=computed(()=>room.lobby.poses)
const media=typeof window==='undefined'?null:window.matchMedia('(prefers-reduced-motion: reduce)')
let renderer:THREE.WebGLRenderer|undefined, scene:THREE.Scene|undefined, camera:THREE.PerspectiveCamera|undefined
const renderedPreviewId = ref('')
let previewPedestal: THREE.Mesh | undefined
let observer:ResizeObserver|undefined, frame=0, frameTimer:ReturnType<typeof setTimeout>|undefined, previous=0, portraitCaptured=false
let softwareRenderer=false, minFrameIntervalMs=30
const GREET_HOLD_MS=2200, HIGHFIVE_HOLD_MS=1500
/** A wave plays to the end (the men's big wave lasts about 5 s); GREET_HOLD_MS covers characters without mocap. */
const greetHoldMs=(c:PartyCharacter)=>Math.max(GREET_HOLD_MS,Math.min(6000,(c.actionSeconds('wave')??0)*1000))
const PREVIEW_ARC=Math.PI/4, PREVIEW_PERIOD=7, EMOTE_MAX_MS=8000, EMOTE_LOOP_MS=6500, DRAG_THRESHOLD=7
const previewAngle=ref(0), previewAnimation=ref<'idle'|'emote'>('idle'), previewClip=ref('')
const canAnimatePreview=computed(()=>!!props.preview&&previewCanvasVisible.value&&!reduce.value)
let previewPhase=0, angle=0, waveUntil=0, emoteStart=0, emoteFrom='', emoteSized=false, idleAfter=0, nextAngleReport=0
let gesture:{id:number;target:HTMLElement;startX:number;startY:number;fromAngle:number;dragged:boolean}|undefined
type Vortex = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
type Actor={character:PartyCharacter; key:string; portal?:Vortex; dust:THREE.Group; ready:THREE.Mesh; heldMesh?:THREE.Group; heldKind?:string; weapon?:HeldWeapon; aimAt?:THREE.Vector3; lastActUntil?:number; localActStart?:number; localActKind?:string; first:boolean; greetSeen?:number; greetUntil?:number; greetKind?:'wave'|'highfive'; tunedForLobby?:boolean}
const actors=new Map<string,Actor>()
// Per confirmed server entry, not per render or actor allocation. A late GLB
// gets its full original arrival sequence once ready; replayed snapshots do not.
type Arrival = { entryAt:number; start:number; duration:number }
const arrivals=new Map<string,Arrival>()
const arrivalCounts=new Map<string,number>()
const renderAudit=ref<Record<string,{character:string;quality:string;phase:string;count:number;portal:boolean;visible:boolean}>>({})
watch(() => room.lobbyReplayEpoch, () => { arrivals.clear() }, {flush:'sync'})
function updateArrival(p:PlayerView,q:LobbyPose,a:Actor,now:number){
  let event=arrivals.get(p.id)
  if(event && event.entryAt!==q.entryAt){ arrivals.delete(p.id);event=undefined }
  if(!event && q.entryAt>0 && q.entryEnd>now && room.claimLobbyEntry(p.id,q.entryAt)){
    event={entryAt:q.entryAt,start:0,duration:q.entryEnd-q.entryAt}
    arrivals.set(p.id,event)
  }
  if(!event)return
  if(reduce.value || !q.entryAt || (!event.start && hasPlayableModel(p.character) && a.character.modelQuality==='fallback')){
    arrivals.delete(p.id);return
  }
  if(!event.start && (!hasPlayableModel(p.character)||a.character.modelQuality==='glb')){
    event.start=Math.max(now,q.entryAt)
    arrivalCounts.set(p.id,(arrivalCounts.get(p.id)??0)+1)
  }
  if(event.start && now>=event.start+event.duration)arrivals.delete(p.id)
}
function arrivalPose(id:string,q:LobbyPose):LobbyPose{
  const event=arrivals.get(id)
  return {...q,entryAt:event?.start??0,entryEnd:event?.start?event.start+event.duration:0}
}
function auditActor(p:PlayerView,a:Actor){
  const event=arrivals.get(p.id)
  const quality=a.character.modelQuality
  const phase=event?(event.start?'entering':'loading'):(hasPlayableModel(p.character)&&quality!=='glb'?'unavailable':'landed')
  const next={character:a.character.player.character,quality,phase,count:arrivalCounts.get(p.id)??0,portal:!!a.portal?.visible && a.portal.material.uniforms.uOpacity.value>.05,visible:a.character.root.visible && (!hasPlayableModel(p.character)||quality==='glb')}
  const old=renderAudit.value[p.id]
  if(!old||Object.keys(next).some(key=>next[key as keyof typeof next]!==old[key as keyof typeof next]))renderAudit.value[p.id]=next
}
const modelQuality=ref<'fallback'|'loading'|'glb'>('fallback')
const previewHasModel=computed(()=>!!props.preview&&hasPlayableModel(props.preview))
const previewTimedOut=ref(false)
let previewTimer:ReturnType<typeof setTimeout>|undefined
// A WebGL canvas can retain the previous frame after a selection change.
// Keep it invisible until the current ID and the actual model have rendered.
const previewState=computed<'loading'|'ready'|'portrait'>(()=> {
  if(!props.preview)return 'ready'
  if(fallback.value)return 'portrait'
  if(renderedPreviewId.value!==props.preview)return previewTimedOut.value?'portrait':'loading'
  if(!previewHasModel.value||modelQuality.value==='glb')return 'ready'
  if(modelQuality.value==='fallback'||previewTimedOut.value)return 'portrait'
  return 'loading'
})
const previewCanvasVisible=computed(()=>!fallback.value&&(!props.preview||previewState.value==='ready'))
function resetPreviewDeadline(id?:string){
  clearTimeout(previewTimer)
  previewTimedOut.value=false
  if(id&&hasPlayableModel(id))previewTimer=setTimeout(()=>{if(props.preview===id&&previewState.value==='loading')previewTimedOut.value=true},15000)
}
const arrivingNames=ref<string[]>([])
const highfiveNames=ref<string[]>([])
let highfiveCaptionTimer: ReturnType<typeof setTimeout>|undefined
watch(poses, (updated, previous)=>{
  if(props.preview)return
  const active=players.value.filter(p=>{
    const q=updated[p.id]
    return q?.action==='highfive' && q.actionUntil>serverClock.now() && q.actionUntil!==previous[p.id]?.actionUntil
  })
  if(active.length<2)return
  highfiveNames.value=active.map(p=>p.name)
  clearTimeout(highfiveCaptionTimer)
  highfiveCaptionTimer=setTimeout(()=>{highfiveNames.value=[]},1700)
})
const arrivalTarget=new THREE.Vector3(), cameraFocus=new THREE.Vector3()
let arrivalZoom=1

function dispose(root:THREE.Object3D){
  const materials=new Set<THREE.Material>(), geometries=new Set<THREE.BufferGeometry>(), textures=new Set<THREE.Texture>()
  root.traverse(o=>{
    if(o instanceof THREE.Mesh||o instanceof THREE.LineSegments){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m)}
    if(o instanceof THREE.Sprite)materials.add(o.material)
  })
  for(const m of materials){
    const std=m as THREE.MeshStandardMaterial
    for(const tex of [std.map,std.normalMap,std.roughnessMap]){if(tex&&!tex.userData?.shared)textures.add(tex)}
    m.dispose()
  }
  for(const t of textures)t.dispose()
  for(const g of geometries)g.dispose()
  root.removeFromParent()
}
const mat=(color:number)=>new THREE.MeshStandardMaterial({color,roughness:.8})
function mesh(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x=0,y=0,z=0){
  const o=new THREE.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o
}
function applyVenue(venueId:LobbyVenueId){
  if(!scene||props.preview)return
  if(currentVenue){currentVenue.dispose();dispose(currentVenue.group);currentVenue=undefined}
  currentVenue=buildLobbyVenue(scene,venueId)
}
watch(activeVenue,(v)=>{applyVenue(v)})

/** Lobby props held with the same grip as the weapons in the games. */
const HELD_WEAPON:Record<string,WeaponKind>={hammer:'rifle',shuriken:'kunai'}
/** How long (ms) a shot or throw is shown: the server's action only lasts as long as its input cooldown. */
const ACT_SHOW:Record<string,number>={shoot:420,throw_kunai:480,throw_grenade:520}
/** Length of the tracer mesh, and the height shots are aimed at. */
const TRACER=2.7, SHOT_HEIGHT=1.25
const RELEASE_MS=THROW_RELEASE*1000
const shotDir=new THREE.Vector3(), shotEnd=new THREE.Vector3(), FORWARD=new THREE.Vector3(0,0,1)
/** Where a throw leaves from: the thrower's hand at the moment of release, read once. */
function handStart(vis:ProjVisual,pr:LobbyProjectile):THREE.Vector3{
  if(!vis.from){
    const c=actors.get(pr.fromId)?.character
    vis.from=c?(c.grips?.right.position(new THREE.Vector3())??c.handWorld(new THREE.Vector3())):new THREE.Vector3(pr.startX,1.4,pr.startZ)
  }
  return vis.from
}
function syncLobbyPropsAndProjectiles(now:number, tSec:number){
  if(!scene||props.preview)return
  const list=room.lobby.props??[]
  const activePropIds=new Set(list.map(p=>p.id))
  for(const [id,vis] of propVisuals){
    if(!activePropIds.has(id)){dispose(vis.group);propVisuals.delete(id)}
  }
  for(const p of list){
    const ready=!p.respawnAt||now>=p.respawnAt
    let vis=propVisuals.get(p.id)
    if(vis && vis.kind!==p.kind){dispose(vis.group);propVisuals.delete(p.id);vis=undefined}
    if(!vis){
      const group=new THREE.Group()
      const m=createLobbyPropMesh(p.kind)
      const ring=new THREE.Mesh(
        new THREE.RingGeometry(0.42,0.58,24),
        new THREE.MeshBasicMaterial({color:0xfef08a,transparent:true,opacity:0.75,side:THREE.DoubleSide}),
      )
      ring.rotation.x=-Math.PI/2
      ring.position.y=0.04
      group.add(ring,m)
      scene.add(group)
      vis={group,mesh:m,ring,kind:p.kind}
      propVisuals.set(p.id,vis)
    }
    vis.group.position.set(p.x,0,p.z)
    vis.mesh.visible=ready
    vis.ring.visible=ready
    if(ready){
      vis.mesh.position.y=0.65+Math.sin(tSec*3.2+p.x)*0.14
      vis.mesh.rotation.y=tSec*2.4
      const pulse=1+Math.sin(tSec*4+p.z)*0.08
      vis.ring.scale.setScalar(pulse)
    }
  }

  const projs=room.lobby.projectiles??[]
  const activeProjIds=new Set(projs.map(pr=>pr.id))
  for(const [id,vis] of projVisuals){
    if(!activeProjIds.has(id)){dispose(vis.mesh);dispose(vis.ring);dispose(vis.flash);projVisuals.delete(id)}
  }
  for(const pr of projs){
    let vis=projVisuals.get(pr.id)
    if(!vis){
      const m=createLobbyPropMesh(pr.kind)
      const ringColor=pr.kind==='grenade'?0xff5722:pr.kind==='slam'?0xfbbf24:pr.kind==='kunai'?0x38bdf8:0xfef08a
      const ring=new THREE.Mesh(
        new THREE.RingGeometry(0.28,0.62,24),
        new THREE.MeshBasicMaterial({color:ringColor,transparent:true,opacity:0.95,side:THREE.DoubleSide}),
      )
      ring.rotation.x=-Math.PI/2
      ring.visible=false
      const flash=new THREE.Mesh(
        new THREE.SphereGeometry(pr.kind==='grenade'?0.72:0.38,12,10),
        new THREE.MeshBasicMaterial({color:pr.kind==='grenade'?0xff4500:0xff6b00,transparent:true,opacity:0.95}),
      )
      flash.visible=false
      scene.add(m,ring,flash)
      const dur=Math.max(120,pr.landAt-pr.launchedAt)
      vis={mesh:m,ring,flash,kind:pr.kind,localStart:performance.now(),dur}
      projVisuals.set(pr.id,vis)
    }
    const elapsed=performance.now()-vis.localStart
    const u=elapsed/vis.dur
    const afterLand=elapsed-vis.dur
    const yaw=Math.atan2(pr.endX-pr.startX,pr.endZ-pr.startZ)
    if(pr.kind==='slash'){
      vis.mesh.visible=u>=0&&u<1
      vis.ring.visible=false
      vis.flash.visible=false
      if(vis.mesh.visible){
        vis.mesh.position.set(pr.startX+Math.sin(yaw)*0.35,1.08,pr.startZ+Math.cos(yaw)*0.35)
        vis.mesh.rotation.set(0,yaw-1.0+u*2.2,0)
        vis.mesh.scale.setScalar(0.85+u*0.35)
        vis.mesh.traverse(o=>{if(o instanceof THREE.Mesh)(o.material as THREE.MeshBasicMaterial).opacity=0.95*(1-u)})
      }
    }else if(pr.kind==='slam'){
      vis.mesh.visible=u>=0&&u<1.4
      vis.ring.visible=false
      vis.flash.visible=false
      if(vis.mesh.visible){
        const p=Math.min(1,Math.max(0,u/1.4))
        vis.mesh.position.set(pr.endX,0.06,pr.endZ)
        vis.mesh.scale.set(0.6+p*3.2,1-p*0.7,0.6+p*3.2)
        vis.mesh.traverse(o=>{if(o instanceof THREE.Mesh)(o.material as THREE.MeshBasicMaterial).opacity=0.9*(1-p)})
      }
    }else if(pr.kind==='bullet'){
      // Muzzle flash on the barrel's end, then a tracer that grows out of the muzzle toward the target
      const gun=actors.get(pr.fromId)?.weapon, muzzle=gun?.kind==='rifle'&&gun.root.visible?gun.tip(shotDir):undefined
      if(muzzle&&!vis.from)vis.from=muzzle.clone()
      const from=vis.from??shotDir.set(pr.startX+Math.sin(yaw)*0.85,1.4,pr.startZ+Math.cos(yaw)*0.85)
      const flashU=elapsed/160
      vis.flash.visible=flashU>=0&&flashU<1
      if(vis.flash.visible){
        vis.flash.position.copy(muzzle??from)
        vis.flash.scale.setScalar(0.62-flashU*0.35)
        ;(vis.flash.material as THREE.MeshBasicMaterial).opacity=0.95*(1-flashU)
      }
      if(u<1){
        const start=vis.from??from.clone()
        shotEnd.set(pr.endX,SHOT_HEIGHT,pr.endZ).sub(start)
        const reach=shotEnd.length(),head=Math.max(0,u)*(reach+TRACER),tail=Math.max(0,head-TRACER),tip=Math.min(reach,head)
        shotEnd.normalize()
        vis.mesh.visible=tip-tail>0.02
        vis.ring.visible=false
        vis.mesh.position.copy(start).addScaledVector(shotEnd,(tail+tip)/2)
        vis.mesh.quaternion.setFromUnitVectors(FORWARD,shotEnd)
        vis.mesh.scale.set(0.6,0.6,(tip-tail)/TRACER)
      }else{
        vis.mesh.visible=false
        const impact=afterLand/320
        vis.ring.visible=impact>=0&&impact<1
        if(vis.ring.visible){
          vis.ring.position.set(pr.endX,SHOT_HEIGHT,pr.endZ)
          vis.ring.scale.setScalar(0.5+impact*1.8)
          ;(vis.ring.material as THREE.MeshBasicMaterial).opacity=0.95*(1-impact)
        }
      }
    }else if(pr.kind==='kunai'){
      // Leaves the hand at the end of the swing and flies straight, point first
      vis.flash.visible=false
      if(elapsed<RELEASE_MS){vis.mesh.visible=vis.ring.visible=false}
      else if(u<1){
        const start=handStart(vis,pr),t=(elapsed-RELEASE_MS)/Math.max(1,vis.dur-RELEASE_MS)
        shotEnd.set(pr.endX,SHOT_HEIGHT,pr.endZ).sub(start)
        const flown=shotEnd.length()*t
        shotEnd.normalize()
        vis.mesh.visible=true
        vis.ring.visible=false
        vis.mesh.position.copy(start).addScaledVector(shotEnd,flown)
        vis.mesh.quaternion.setFromUnitVectors(FORWARD,shotEnd)
        // The streak only reaches back to where the kunai left the hand.
        const streak=vis.mesh.children[0],k=Math.min(1,flown/2)
        streak.scale.set(0.6,Math.max(0.001,k),0.6);streak.position.z=-k
      }else{
        vis.mesh.visible=false
        const impact=afterLand/380
        vis.ring.visible=impact>=0&&impact<1
        if(vis.ring.visible){
          vis.ring.position.set(pr.endX,0.9,pr.endZ)
          vis.ring.scale.setScalar(0.5+impact*1.9)
          ;(vis.ring.material as THREE.MeshBasicMaterial).opacity=0.9*(1-impact)
        }
      }
    }else{
      // Parabolic grenade throw + fireball explosion
      if(elapsed<RELEASE_MS){vis.mesh.visible=vis.ring.visible=vis.flash.visible=false}
      else if(u<1){
        const start=handStart(vis,pr),t=(elapsed-RELEASE_MS)/Math.max(1,vis.dur-RELEASE_MS)
        vis.mesh.visible=true
        vis.ring.visible=false
        vis.flash.visible=false
        vis.mesh.position.set(
          THREE.MathUtils.lerp(start.x,pr.endX,t),
          THREE.MathUtils.lerp(start.y,0.3,t)+Math.sin(t*Math.PI)*2.2,
          THREE.MathUtils.lerp(start.z,pr.endZ,t),
        )
        vis.mesh.rotation.set(t*10,yaw,0)
      }else{
        vis.mesh.visible=false
        const impact=afterLand/480
        vis.ring.visible=impact>=0&&impact<1
        vis.flash.visible=impact>=0&&impact<1
        if(vis.ring.visible){
          vis.ring.position.set(pr.endX,0.08,pr.endZ)
          vis.ring.scale.setScalar(0.8+impact*4.2)
          ;(vis.ring.material as THREE.MeshBasicMaterial).opacity=0.95*(1-impact)
          vis.flash.position.set(pr.endX,0.65+impact*0.5,pr.endZ)
          vis.flash.scale.setScalar(0.9+impact*2.6)
          ;(vis.flash.material as THREE.MeshBasicMaterial).opacity=0.9*(1-impact)
        }
      }
    }
  }
}
// One billboard and one draw call per visible arrival. Its asymmetric arms
// curl inward; rotating uniform rings alone would look nearly stationary.
function createVortex(): Vortex {
  const material = new THREE.ShaderMaterial({
    uniforms: { uPhase: { value: 0 }, uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uPhase;
      uniform float uOpacity;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float angle = atan(p.y, p.x + 0.0001);
        float envelope = smoothstep(0.07, 0.26, r) * (1.0 - smoothstep(0.76, 0.99, r));
        float curve = angle * 3.0 + 14.0 * sqrt(r) + uPhase;
        float ribbon = pow(0.5 + 0.5 * cos(curve), 7.0) * envelope;
        float glow = pow(0.5 + 0.5 * cos(curve), 2.0) * envelope;
        float rim = 1.0 - smoothstep(0.025, 0.095, abs(r - 0.84));
        float core = 1.0 - smoothstep(0.18, 0.80, r);
        vec3 purple = vec3(0.27, 0.04, 0.61);
        vec3 cyan = vec3(0.08, 0.74, 0.91);
        vec3 color = mix(vec3(0.03, 0.008, 0.11), purple, 0.72 * glow + 0.2 * rim);
        color = mix(color, cyan, clamp(0.8 * ribbon + 0.52 * rim, 0.0, 1.0));
        color = mix(color, vec3(0.86, 0.96, 1.0), 0.55 * ribbon);
        float alpha = max(0.62 * core, max(0.83 * glow, 0.64 * rim));
        gl_FragColor = vec4(color, alpha * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const vortex = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 4.3), material)
  vortex.visible = false
  return vortex
}
function createActor(p:RosterPlayer,key:string,index:number):Actor{
  const c=new PartyCharacter(p,index)
  if(props.preview)c.setLabelVisible(false)
  const portal=props.preview?undefined:createVortex(),dust=new THREE.Group()
  const ready=new THREE.Mesh(new THREE.RingGeometry(.70,.84,32),new THREE.MeshBasicMaterial({color:0x86efac,side:THREE.DoubleSide,transparent:true,opacity:.9}))
  ready.rotation.x=-Math.PI/2
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6
    mesh(dust,new THREE.IcosahedronGeometry(.15,0),new THREE.MeshBasicMaterial({color:0xf6dfbb,transparent:true,opacity:.6}),Math.cos(a),.1,Math.sin(a))
  }
  scene!.add(c.root,dust,ready)
  if(portal)scene!.add(portal)
  dust.visible=ready.visible=false
  return {character:c,key,portal,dust,ready,first:true}
}
function roster(p:PlayerView):RosterPlayer{return {...p,hex:colorHex(p.color),emoji:characterEmoji(p.character)}}
function syncActor(p:RosterPlayer,i:number){
  const key=[p.character,p.name,p.hex].join('|')
  let a=actors.get(p.id)
  if(!a||a.key!==key){if(a)removeActor(p.id,a);a=createActor(p,key,i);actors.set(p.id,a)}
  return a
}
function removeActor(id:string,a:Actor){a.character.disposeModel();dispose(a.character.root);if(a.portal)dispose(a.portal);if(a.heldMesh)dispose(a.heldMesh);a.weapon?.dispose();dispose(a.dust);dispose(a.ready);actors.delete(id)}
const vortexViewDirection=new THREE.Vector3()
const handPosVec=new THREE.Vector3()
const handQuat=new THREE.Quaternion()
const gripOffsetQuat=new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2, 0, 0))
const meleeHandleOffset=new THREE.Vector3()
function renderActor(p:PlayerView,q:LobbyPose,a:Actor,dt:number,now:number){
  const c=a.character
  const entering=!reduce.value&&q.entryEnd>now&&q.entryEnd>q.entryAt
  const progress=entering?Math.max(0,Math.min(1,(now-q.entryAt)/(q.entryEnd-q.entryAt))):1
  const fall=Math.max(0,Math.min(1,(progress-.12)/.64))
  const height=entering?4.6*(1-fall*fall):0
  const scale=entering?THREE.MathUtils.lerp(.02,1,THREE.MathUtils.smoothstep(progress,.08,.27)):1
  c.root.visible=!entering||progress>=.08
  // Central exit is visual only. Preserve server-assigned landing slot and collisions.
  let movingNow=false
  if(a.first||entering){
    const travel=entering?THREE.MathUtils.smoothstep(progress,.14,.76):1
    c.root.position.set(q.x*travel,height,q.z*travel);a.first=false
  }
  else{
    const prevX=c.root.position.x,prevZ=c.root.position.z
    c.root.position.x=THREE.MathUtils.lerp(prevX,q.x,Math.min(1,dt*16))
    c.root.position.z=THREE.MathUtils.lerp(prevZ,q.z,Math.min(1,dt*16))
    c.root.position.y=0
    const movedDist=Math.hypot(c.root.position.x-prevX,c.root.position.z-prevZ)
    const remainDist=Math.hypot(q.x-c.root.position.x,q.z-c.root.position.z)
    movingNow=movedDist>0.008||remainDist>0.04
  }
  c.root.scale.setScalar(scale)
  c.setFacing(q.facing)
  const isRunning=q.moveUntil>now||movingNow
  for(const pr of room.lobby.projectiles??[])if(pr.kind==='bullet'&&pr.fromId===p.id)(a.aimAt??=new THREE.Vector3()).set(pr.endX,SHOT_HEIGHT,pr.endZ)
  // The server keeps a wave/high five for only ~0.4–0.65 s (input cooldown); a mocap greeting needs about two
  // seconds to raise the hand, wave and lower it, so the lobby holds it locally unless the player starts moving.
  const greeting=q.actionUntil>now&&(q.action==='wave'||q.action==='highfive')
  if(greeting&&a.greetSeen!==q.actionUntil){a.greetSeen=q.actionUntil;a.greetKind=q.action==='highfive'?'highfive':'wave';a.greetUntil=now+(a.greetKind==='highfive'?HIGHFIVE_HOLD_MS:greetHoldMs(c))}
  if(isRunning||q.hitUntil>now)a.greetUntil=0
  const greetHeld=greeting||(a.greetUntil??0)>now
  const newAct=!!q.actionUntil&&q.actionUntil!==a.lastActUntil
  // Pressing dance again while already dancing switches to another dance from the pool; a new throw starts its swing over.
  if(newAct&&q.actionUntil>now&&(q.action==='dance'&&c.currentAction==='dance'||q.action.startsWith('throw')&&c.currentAction==='throw'))c.restartAction()
  if(newAct){
    a.lastActUntil=q.actionUntil
    if(q.actionUntil>now){a.localActStart=performance.now();a.localActKind=q.action} // not one that ended before this screen loaded
  }
  const actElapsed=a.localActStart?performance.now()-a.localActStart:9999
  const ranged=actElapsed<(ACT_SHOW[a.localActKind??'']??0)?a.localActKind:''
  const actionAnim=ranged?(ranged==='shoot'?'shoot':'throw'):q.actionUntil>now?(
    q.action==='slash'?'sword'
    :q.action==='slam'?'slam'
    :q.action==='pickup'?'pickup'
    :q.action==='dance'?'dance'
    :'punch'
  ):''
  const idleAnim=q.heldProp==='hammer'?'aim':'idle'
  // Portal exit: airborne pose while falling; the jump action's exit clip (landing) adds weight on touchdown.
  c.setAnimation(entering?(height>.05&&progress>.14?'jump':'idle'):q.hitUntil>now?'hit':greetHeld?(a.greetKind==='highfive'?'highfive':'wave'):actionAnim?actionAnim:isRunning?'run':idleAnim,isRunning?1.2:1)
  // The weapon stays in the hands until its last shot has been shown, even after the server has cleared heldProp.
  const gear=ranged==='shoot'?'rifle':ranged==='throw_kunai'?'kunai':HELD_WEAPON[q.heldProp??'']
  if(a.weapon?.kind!==gear){a.weapon?.dispose();a.weapon=gear?new HeldWeapon(scene!,c,gear):undefined}
  if(!gear)c.setLoadout(q.heldProp==='bomb'||ranged==='throw_grenade'?(isNinja(p.character)?'ninja':'thrower'):null)
  a.weapon?.aim(ranged==='shoot'&&a.aimAt?a.aimAt:null)
  c.update(dt)
  if(!props.preview&&!a.tunedForLobby&&c.modelQuality==='glb'){a.tunedForLobby=true;tuneLobbyAnimalMaterials(c.root,p.character)}
  a.weapon?.update(!entering&&(ranged!=='throw_kunai'||actElapsed<RELEASE_MS))
  if(hasPlayableModel(p.character)&&c.modelQuality!=='glb')c.root.visible=false
  if(a.portal){
    a.portal.visible=entering&&progress<.68
    if(a.portal.visible&&camera){
      // Offset slightly away from the viewer so the emerging avatar draws in front.
      a.portal.position.set(0,4.6,0)
      a.portal.position.addScaledVector(camera.getWorldDirection(vortexViewDirection),.42)
      a.portal.quaternion.copy(camera.quaternion)
      a.portal.scale.setScalar(.86+Math.sin(Math.min(1,progress/.68)*Math.PI)*.30)
      const phase=a.portal.material.uniforms.uPhase, opacity=a.portal.material.uniforms.uOpacity
      phase.value=-progress*32
      opacity.value=THREE.MathUtils.smoothstep(progress,0,.09)*(1-THREE.MathUtils.smoothstep(progress,.48,.68))
    }
  }
  a.dust.visible=entering&&progress>.73&&progress<.99
  a.dust.position.set(q.x,.12,q.z)
  const dustTime=Math.max(0,Math.min(1,(progress-.73)/.26))
  a.dust.scale.setScalar(.35+dustTime*1.3)
  for(const o of a.dust.children)if(o instanceof THREE.Mesh)(o.material as THREE.MeshBasicMaterial).opacity=.65*(1-dustTime)
  a.ready.visible=!entering;a.ready.position.set(q.x,.035,q.z)
  const ringHex=q.hitUntil>now?0xff2a2a:q.action==='dance'&&q.actionUntil>now?0xe879f9:p.connected?(p.ready?0x86efac:0xfbbf24):0x64748b
  ;(a.ready.material as THREE.MeshBasicMaterial).color.setHex(ringHex)
  const meleeActive=(a.localActKind==='slash'||a.localActKind==='slam')&&actElapsed<480
  // Keep melee weapon mesh alive during the final swing even after server clears heldProp
  const held=gear?'':q.heldProp||(ranged==='throw_grenade'&&actElapsed<RELEASE_MS?'bomb':'')||(meleeActive?(a.localActKind==='slash'?'snowball':'pie'):'')
  if(held!==(a.heldKind??'')){
    if(a.heldMesh){dispose(a.heldMesh);a.heldMesh=undefined}
    a.heldKind=held
    if(held&&scene){
      a.heldMesh=createLobbyPropMesh(held)
      a.heldMesh.scale.setScalar(held==='snowball'||held==='pie'?1.05:0.88)
      scene.add(a.heldMesh)
    }
  }
  if(a.heldMesh){
    a.heldMesh.visible=!entering
    c.root.updateWorldMatrix(true,true)
    c.handWorld(handPosVec)
    c.handWorldQuaternion(handQuat)
    if(a.heldKind==='snowball'){
      // Saber: back-sheathed upside-down when idle/running; locked to rightHand bone quaternion during real mocap 'sword' slash!
      if(a.localActKind==='slash'&&actElapsed<480){
        a.heldMesh.quaternion.copy(handQuat).multiply(gripOffsetQuat)
        meleeHandleOffset.set(0, 0.48, 0).applyQuaternion(a.heldMesh.quaternion)
        a.heldMesh.position.copy(handPosVec).add(meleeHandleOffset)
      }else{
        a.heldMesh.rotation.order='YXZ'
        const backDist=-0.28
        a.heldMesh.position.set(q.x+Math.sin(q.facing)*backDist, 1.26, q.z+Math.cos(q.facing)*backDist)
        a.heldMesh.rotation.set(0.15, q.facing, Math.PI + 0.68)
      }
    }else if(a.heldKind==='pie'){
      // Heavy Sledgehammer: back-sheathed when idle/moving; locked to rightHand bone quaternion during real mocap 'sword-heavy' slam!
      if(a.localActKind==='slam'&&actElapsed<480){
        a.heldMesh.quaternion.copy(handQuat).multiply(gripOffsetQuat)
        meleeHandleOffset.set(0, 0.52, 0).applyQuaternion(a.heldMesh.quaternion)
        a.heldMesh.position.copy(handPosVec).add(meleeHandleOffset)
      }else{
        a.heldMesh.rotation.order='YXZ'
        const backDist=-0.28
        a.heldMesh.position.set(q.x+Math.sin(q.facing)*backDist, 1.26, q.z+Math.cos(q.facing)*backDist)
        a.heldMesh.rotation.set(0.15, q.facing, Math.PI + 0.68)
      }
    }else{
      // Stick Grenade: locked directly to rightHand bone position + rotation so they swing 100% with the hand!
      a.heldMesh.position.copy(handPosVec)
      a.heldMesh.quaternion.copy(handQuat).multiply(gripOffsetQuat)
    }
  }
}
function frameArrivals(now:number,dt:number){
  if(!camera)return
  const active=reduce.value?[]:players.value.filter(p=>{
    const q=poses.value[p.id]
    const event=arrivals.get(p.id)
    return q && !!event?.start && event.start<=now && event.start+event.duration>now
  })
  const names=active.map(p=>p.name)
  if(names.length!==arrivingNames.value.length||names.some((name,i)=>name!==arrivingNames.value[i])){
    arrivingNames.value=names
  }
  arrivalTarget.set(0,.5,0)
  let targetZoom=1
  if(active.length){
    arrivalTarget.set(0,2.8,0)
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity,weight=0
    for(const p of active){
      const q=arrivalPose(p.id,poses.value[p.id])
      const travel=THREE.MathUtils.smoothstep((now-q.entryAt)/(q.entryEnd-q.entryAt),.14,.76)
      arrivalTarget.x+=q.x*travel/active.length;arrivalTarget.z+=q.z*travel/active.length
      minX=Math.min(minX,q.x);maxX=Math.max(maxX,q.x)
      minZ=Math.min(minZ,q.z);maxZ=Math.max(maxZ,q.z)
      const progress=(now-q.entryAt)/(q.entryEnd-q.entryAt)
      weight=Math.max(weight,1-THREE.MathUtils.smoothstep(progress,.75,1))
    }
    const spread=Math.max(maxX-minX,maxZ-minZ)
    targetZoom=1+(.80-Math.min(.42,spread*.055))*weight
    arrivalTarget.x*=weight;arrivalTarget.z*=weight
    arrivalTarget.y=THREE.MathUtils.lerp(.5,2.8,weight)
  }
  const blend=reduce.value?1:1-Math.exp(-dt*8)
  cameraFocus.lerp(arrivalTarget,blend)
  arrivalZoom=THREE.MathUtils.lerp(arrivalZoom,targetZoom,blend)
  const f=lobbyFrame(camera.aspect)
  camera.position.set(cameraFocus.x+f.x,f.height,f.distance+cameraFocus.z)
  camera.lookAt(cameraFocus.x+f.x,cameraFocus.y,cameraFocus.z+f.z)
  if(Math.abs(camera.zoom-arrivalZoom)>.001){camera.zoom=arrivalZoom;camera.updateProjectionMatrix()}
}
// Wide host screens: the plaza fills the view and the control panel sits top-right,
// so frame closer and shift right to centre the plaza in the free area.
function lobbyFrame(aspect:number){
  return aspect>=1.4?{x:2.4,height:14.2,distance:13.2,z:.9}:{x:0,height:19,distance:Math.max(19,19/aspect),z:0}
}
function resize(){
  if(!mount.value||!renderer||!camera)return
  const w=Math.max(1,mount.value.clientWidth),h=Math.max(1,mount.value.clientHeight)
  renderer.setSize(w,h,false);camera.aspect=w/h
  if(props.preview){camera.position.set(0,2.0,Math.max(4.4,4.4/camera.aspect));camera.lookAt(0,1.12,0)}
  else{const f=lobbyFrame(camera.aspect);camera.position.set(f.x,f.height,f.distance);camera.lookAt(f.x,.5,f.z)}
  camera.updateProjectionMatrix()
}
function stopLoop(){
  if(frame){cancelAnimationFrame(frame);frame=0}
  if(frameTimer!==undefined){clearTimeout(frameTimer);frameTimer=undefined}
}
function scheduleNextFrame(){
  if(fallback.value||!renderer||!scene||!camera)return
  if(softwareRenderer){
    if(frameTimer===undefined&&!frame){
      frameTimer=setTimeout(()=>{
        frameTimer=undefined
        if(!fallback.value&&renderer&&scene&&camera)frame=requestAnimationFrame(loop)
      },minFrameIntervalMs)
    }
    return
  }
  if(!frame)frame=requestAnimationFrame(loop)
}
function lose(e:Event){e.preventDefault();fallback.value=true;stopLoop()}
function loop(t:number){
  frame=0
  if(fallback.value||!renderer||!scene||!camera)return
  if(!softwareRenderer&&previous&&t-previous<minFrameIntervalMs){scheduleNextFrame();return}
  const frameStart=performance.now()
  const rawDt=previous?Math.max(0,(t-previous)/1000):.033
  const dt=Math.min(.06,rawDt);previous=t
  if(props.preview){
    const id=props.preview, a=syncActor({id:'preview',name:CHARACTERS[id]?.label??id,avatar:'',character:id,color:'blue',hex:'#3a86ff',emoji:characterEmoji(id)},0)
    if(previewAnimation.value==='emote'&&t>=waveUntil)previewAnimation.value='idle'
    if(canAnimatePreview.value&&!gesture&&previewAnimation.value==='idle'&&t>=idleAfter){
      previewPhase=advancePreviewPhase(previewPhase,rawDt,PREVIEW_PERIOD)
      angle=PREVIEW_ARC*Math.sin(previewPhase)
    }
    if(t>=nextAngleReport){
      previewAngle.value=Math.round(angle*180/Math.PI)
      nextAngleReport=t+120
    }
    a.character.setFacing(angle);a.character.setAnimation(previewAnimation.value);a.character.update(reduce.value?0:dt)
    // Tap reaction: hold the emote for the length of the clip that was picked (random per tap), then back to the ready pose.
    const clip=a.character.motionClip??''
    if(previewAnimation.value==='emote'&&!emoteSized&&clip&&clip!==emoteFrom){emoteSized=true;const m=clipMeta(clip);waveUntil=emoteStart+Math.min(m?.loop?EMOTE_LOOP_MS:EMOTE_MAX_MS,(m?.duration??1.5)*1000)}
    if(previewClip.value!==clip)previewClip.value=clip
    if(modelQuality.value!==a.character.modelQuality){modelQuality.value=a.character.modelQuality;portraitCaptured=false}
    // Never draw the generated stand-in for a registered GLB, even while hidden.
    a.character.root.visible=!hasPlayableModel(id)||a.character.modelQuality==='glb'
  }else{
    const ids=new Set(players.value.map(p=>p.id))
    for(const [id,a] of actors)if(!ids.has(id)){removeActor(id,a);arrivals.delete(id);arrivalCounts.delete(id);delete renderAudit.value[id]}
    const now=serverClock.now()
    players.value.forEach((p,i)=>{const q=poses.value[p.id];if(q)updateArrival(p,q,syncActor(roster(p),i),now)})
    frameArrivals(now,dt)
    players.value.forEach(p=>{const q=poses.value[p.id],a=actors.get(p.id);if(q&&a)renderActor(p,arrivalPose(p.id,q),a,dt,now)})
    currentVenue?.update(t*0.001)
    syncLobbyPropsAndProjectiles(now,t*0.001)
    // Update audit only after the real WebGL draw below succeeds.

  }
  try{renderer.render(scene,camera); renderedPreviewId.value=props.preview??''}catch{fallback.value=true;stopLoop();return}
  minFrameIntervalMs=computeAdaptiveFrameIntervalMs(performance.now()-frameStart,softwareRenderer,!!props.preview)
  if(!props.preview)players.value.forEach(p=>{const a=actors.get(p.id);if(a)auditActor(p,a)})
  if(props.preview&&!previewHasModel.value&&previewState.value==='ready'&&!portraitCaptured){portraitCaptured=true;try{cached.value=renderer.domElement.toDataURL('image/png');if(cached.value.startsWith('data:image/png'))rememberPortrait(props.preview,cached.value)}catch{/* emoji fallback */}}
  scheduleNextFrame()
}

/** Snapshot the current actor on the existing renderer, before the picker unmounts it.
 * No second WebGL context, no cached image of a previous selection. */
function capturePortalImage(id:string):string {
  if(!id||id!==props.preview||id!==renderedPreviewId.value||!previewCanvasVisible.value||fallback.value||!renderer||!scene||!camera||!actors.has('preview'))return ''
  const oldBackground=scene.background
  const oldAlpha=renderer.getClearAlpha()
  const oldPedestal=previewPedestal?.visible
  try {
    scene.background=null
    renderer.setClearAlpha(0)
    if(previewPedestal)previewPedestal.visible=false
    renderer.render(scene,camera)
    const source=renderer.domElement
    // Use only a bounded 2D canvas to validate and crop transparent margins.
    const canvas=document.createElement('canvas')
    const ratio=Math.min(1,512/Math.max(source.width,source.height))
    canvas.width=Math.max(1,Math.round(source.width*ratio))
    canvas.height=Math.max(1,Math.round(source.height*ratio))
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    if(!ctx)return ''
    ctx.drawImage(source,0,0,canvas.width,canvas.height)
    const {width:w,height:h}=canvas
    const pixels=ctx.getImageData(0,0,w,h).data
    let left=w,top=h,right=-1,bottom=-1
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(pixels[(y*w+x)*4+3]<12)continue
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
    }
    // Reject empty, opaque or clipped captures rather than animating a broken image.
    if(right<left||bottom<top||left===0||top===0||right===w-1||bottom===h-1)return ''
    const crop=document.createElement('canvas')
    const pad=6
    crop.width=right-left+1+pad*2;crop.height=bottom-top+1+pad*2
    const out=crop.getContext('2d')
    if(!out)return ''
    out.drawImage(canvas,left,top,right-left+1,bottom-top+1,pad,pad,right-left+1,bottom-top+1)
    const image=crop.toDataURL('image/png')
    return image.startsWith('data:image/png;base64,')?image:''
  }catch{return ''}
  finally{
    scene.background=oldBackground
    renderer.setClearAlpha(oldAlpha)
    if(previewPedestal&&oldPedestal!==undefined)previewPedestal.visible=oldPedestal
    try{renderer.render(scene,camera)}catch{/* picker still has its portrait fallback */}
  }
}
function isPreviewReady(id:string){return !!id && props.preview===id && renderedPreviewId.value===id && previewState.value==='ready' && modelQuality.value==='glb'}
defineExpose({capturePortalImage,isPreviewReady})

function clearGesture(){
  const current=gesture
  gesture=undefined
  if(current?.target.hasPointerCapture(current.id))current.target.releasePointerCapture(current.id)
}
function resetPreviewMotion(){
  clearGesture()
  previewPhase=angle=waveUntil=idleAfter=nextAngleReport=0
  previewAngle.value=0
  previewAnimation.value='idle'
}
watch(()=>props.preview,id=>{
  renderedPreviewId.value=''
  resetPreviewMotion()
  portraitCaptured=false
  cached.value=id&&!hasPlayableModel(id)?getPortrait(id):''
  modelQuality.value=id&&hasPlayableModel(id)?'loading':'fallback'
  resetPreviewDeadline(id)
},{flush:'sync',immediate:true})
function wavePreview(){
  if(!canAnimatePreview.value||previewAnimation.value==='emote')return
  emoteStart=performance.now();waveUntil=emoteStart+1500;emoteFrom=previewClip.value;emoteSized=false
  previewAnimation.value='emote'
}
function keyWave(event:KeyboardEvent){
  if(!event.repeat)wavePreview()
}
function accessibleClick(event:MouseEvent){
  if(event.detail===0)wavePreview()
}
function down(e:PointerEvent){
  if(!canAnimatePreview.value||gesture||e.button!==0)return
  const target=e.currentTarget as HTMLElement
  target.setPointerCapture(e.pointerId)
  gesture={id:e.pointerId,target,startX:e.clientX,startY:e.clientY,fromAngle:angle,dragged:false}
}
function move(e:PointerEvent){
  if(!gesture||e.pointerId!==gesture.id)return
  const dx=e.clientX-gesture.startX,dy=e.clientY-gesture.startY
  if(!gesture.dragged&&Math.hypot(dx,dy)<DRAG_THRESHOLD)return
  gesture.dragged=true
  angle=THREE.MathUtils.clamp(gesture.fromAngle+dx*.013,-PREVIEW_ARC,PREVIEW_ARC)
}
function finishGesture(e:PointerEvent,tapAllowed:boolean){
  if(!gesture||e.pointerId!==gesture.id)return
  if(tapAllowed)move(e)
  const dragged=gesture.dragged
  clearGesture()
  if(dragged){
    // Continue from the manually selected angle rather than snapping to the old idle phase.
    const point=Math.asin(THREE.MathUtils.clamp(angle/PREVIEW_ARC,-1,1))
    previewPhase=Math.cos(previewPhase)<0?Math.PI-point:point
    idleAfter=performance.now()+650
  }else if(tapAllowed)wavePreview()
}
function motion(){
  reduce.value=media?.matches??false
  if(props.preview&&reduce.value)resetPreviewMotion()
}
onMounted(()=>{
  setActiveMotionGame(null)
  motion();media?.addEventListener('change',motion)
  if(props.preview&&!previewHasModel.value)cached.value=getPortrait(props.preview)
  try{
    scene=new THREE.Scene();scene.background=new THREE.Color(props.preview?0x201b3c:0x24395e)
    if(!props.preview)scene.fog=new THREE.Fog(0x24395e,29,70)
    camera=new THREE.PerspectiveCamera(props.preview?36:48,1,.1,110)
    softwareRenderer=detectSoftwareRenderer()
    renderer=new THREE.WebGLRenderer({antialias:!softwareRenderer,alpha:!!props.preview,powerPreference:'low-power'})
    let rendererName=''
    try{
      const gl=renderer.getContext()
      const dbg=gl.getExtension('WEBGL_debug_renderer_info')
      rendererName=String(gl.getParameter(dbg?dbg.UNMASKED_RENDERER_WEBGL:gl.RENDERER)??'')
    }catch{/* ignore renderer probe failure */}
    softwareRenderer=softwareRenderer||isSoftwareRenderer(rendererName)
    minFrameIntervalMs=computeAdaptiveFrameIntervalMs(0,softwareRenderer,!!props.preview)
    renderer.setPixelRatio(resolveLobbyPixelRatio(window.devicePixelRatio||1,softwareRenderer,!!props.preview))
    renderer.domElement.style.width='100%';renderer.domElement.style.height='100%';renderer.domElement.style.display='block'
    renderer.domElement.addEventListener('webglcontextlost',lose)
    mount.value!.appendChild(renderer.domElement)
    scene.add(new THREE.HemisphereLight(0xfff5e9,0x4a5c8a,2.0))
    const light=new THREE.DirectionalLight(0xfff0d9,2.2);light.position.set(5,10,7);scene.add(light)
    if(props.preview)previewPedestal=mesh(scene,new THREE.CylinderGeometry(.99,1.09,.16,40),mat(0x6655a5),0,-.10,0)
    else applyVenue(activeVenue.value)
    observer=new ResizeObserver(resize);observer.observe(mount.value!);resize()
    frame=requestAnimationFrame(loop)
  }catch{fallback.value=true}
})
onBeforeUnmount(()=>{
  clearTimeout(highfiveCaptionTimer)
  clearTimeout(previewTimer)
  media?.removeEventListener('change',motion);stopLoop();observer?.disconnect()
  for(const [id,a] of actors)removeActor(id,a)
  for(const [,v] of propVisuals)dispose(v.group);propVisuals.clear()
  for(const [,v] of projVisuals){dispose(v.mesh);dispose(v.ring);dispose(v.flash)};projVisuals.clear()
  if(currentVenue){currentVenue.dispose();dispose(currentVenue.group);currentVenue=undefined}
  if(scene)dispose(scene)
  if(renderer){renderer.domElement.removeEventListener('webglcontextlost',lose);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()}
})
</script>
<template>
  <div class="relative isolate overflow-hidden bg-[#201b3c]" :class="canAnimatePreview?'touch-none cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300':''" :data-testid="preview?'preview-scene':'lobby-scene'" :data-renderer="fallback?'fallback':'webgl'"
    :data-preview-state="preview?previewState:undefined" :data-preview-id="preview" :data-rendered-preview-id="preview?renderedPreviewId:undefined"
    :data-preview-animation="preview?previewAnimation:undefined" :data-preview-clip="preview?previewClip:undefined" :data-preview-angle-deg="preview?previewAngle:undefined"
    :role="canAnimatePreview?'button':undefined" :tabindex="canAnimatePreview?0:undefined"
    :aria-label="canAnimatePreview?'讓'+(CHARACTERS[preview??'']?.label??'角色')+'揮手':undefined"
    @pointerdown="down" @pointermove="move" @pointerup="finishGesture($event,true)" @pointercancel="finishGesture($event,false)"
    @lostpointercapture="finishGesture($event,false)" @click="accessibleClick"
    @keydown.enter.prevent="keyWave" @keydown.space.prevent="keyWave">
    <div ref="mount" class="absolute inset-0" :class="previewCanvasVisible?'':'invisible'" />
    <div v-if="preview&&!fallback" class="pointer-events-none absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-xs" data-testid="character-model-quality">{{previewState==='loading'?'模型載入中…':previewState==='portrait'?'3D 未就緒・角色頭像':modelQuality==='glb'?'高品質模型':'原始備援造型・高品質素材未就緒'}}</div>
    <div v-if="preview&&previewState==='loading'" class="pointer-events-none absolute inset-0 grid place-items-center" role="status" aria-live="polite" data-testid="preview-loading">
      <div class="flex flex-col items-center gap-3 text-sm text-indigo-100">
        <span aria-hidden="true" class="h-10 w-10 rounded-full border-4 border-indigo-300/25 border-t-amber-300 motion-safe:animate-spin"></span>
        <span>角色載入中…</span>
      </div>
    </div>
    <div v-if="preview&&previewState==='portrait'" class="absolute inset-0 grid place-items-center" data-testid="preview-fallback">
      <img v-if="cached&&!previewHasModel" :src="cached" :alt="CHARACTERS[preview]?.label" class="h-full w-full object-contain" />
      <div v-else class="text-center"><div class="mx-auto mb-2 w-32"><CharacterPortrait :character="preview" /></div><p>{{CHARACTERS[preview]?.label}}</p><p class="text-xs text-white/60">3D 未就緒，顯示角色頭像</p></div>
    </div>
    <div v-if="fallback&&!preview" class="absolute inset-3 rounded-xl border border-teal-200/40 bg-teal-900/70" data-testid="lobby-fallback">
      <div v-for="p in players" :key="p.id" class="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-xs"
        :style="{left:((poses[p.id]?.x??0)+8)/16*100+'%',top:((poses[p.id]?.z??0)+8)/16*100+'%'}">
        <span class="rounded-full border-2 p-1 text-xl" :style="{borderColor:colorHex(p.color)}">{{characterEmoji(p.character)}}</span>
        <span>{{p.name}} {{p.ready?'✔':''}}</span>
      </div>
    </div>
    <div v-if="!preview" class="pointer-events-none absolute left-2 top-2 rounded-lg bg-black/50 px-2 py-1 text-xs font-bold">傳送門廣場 · {{players.length}} 人</div>
    <div v-if="!preview&&!fallback&&arrivingNames.length" data-testid="lobby-arrival-caption"
      class="pointer-events-none absolute bottom-3 left-1/2 max-w-[85%] -translate-x-1/2 truncate rounded-full border border-cyan-200/30 bg-slate-950/75 px-4 py-2 text-center text-sm font-bold text-cyan-100">
      {{ arrivingNames.join('、') }}正在穿越漩渦
    </div>
    <div v-if="!preview&&highfiveNames.length" data-testid="lobby-highfive-caption"
      class="pointer-events-none absolute right-2 top-2 max-w-[70%] truncate rounded-full bg-amber-300 px-3 py-2 text-sm font-bold text-slate-950">
      🙌 {{highfiveNames.join('、')}} 擊掌成功！
    </div>
    <div v-if="!preview&&!fallback&&players.some(p=>renderAudit[p.id]?.phase==='loading')" role="status" class="pointer-events-none absolute bottom-12 left-2 rounded bg-black/65 px-2 py-1 text-xs">正在載入玩家選定的角色模型…</div>
    <div v-if="!preview&&!fallback&&players.some(p=>renderAudit[p.id]?.phase==='unavailable')" role="status" class="pointer-events-none absolute bottom-12 left-2 rounded bg-black/65 px-2 py-1 text-xs">部分角色模型未就緒，玩家可重新選角或離開房間。</div>
    <div v-if="!preview" class="sr-only">
      <span v-for="p in players" :key="p.id" :data-testid="'lobby-pose-'+p.id"
        :data-x="poses[p.id]?.x" :data-z="poses[p.id]?.z" :data-hit="poses[p.id]?.hitUntil" :data-entry="poses[p.id]?.entryEnd" :data-entry-start="poses[p.id]?.entryAt" :data-appearance-version="poses[p.id]?.appearanceVersion" :data-rendered-character="renderAudit[p.id]?.character" :data-model-quality="renderAudit[p.id]?.quality" :data-arrival-phase="renderAudit[p.id]?.phase" :data-arrival-count="renderAudit[p.id]?.count" :data-portal-active="renderAudit[p.id]?.portal" :data-actor-visible="renderAudit[p.id]?.visible" :data-action="poses[p.id]?.actionUntil" :data-action-type="poses[p.id]?.action" :data-character="p.character" :data-ready="p.ready">{{p.name}} {{p.ready?'已準備':'等候'}}</span>
    </div>
  </div>
</template>
