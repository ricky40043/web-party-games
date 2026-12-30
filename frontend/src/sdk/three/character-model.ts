import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { APPROVED_CHARACTER_MODELS } from './approved-character-models'
import { PLAYABLE_CHARACTER_MODELS } from './playable-character-models'
import type { CharacterAnim } from './characters'
import { detectBoneMap } from '@/animations/core/humanoid'
import { restrainOwnClips } from '@/animations/core/restraint'

export type ModelQuality = 'fallback' | 'loading' | 'glb'
export const REQUIRED_CLIPS: readonly CharacterAnim[] = ["idle","run","jump","attack","swing","hit","fall","wave","victory","lose"]
export function hasApprovedModel(id:string){return Object.prototype.hasOwnProperty.call(APPROVED_CHARACTER_MODELS,id)}
export function hasPlayableModel(id:string){return Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS,id)}
export const MAX_BYTES=5*1024*1024
const MAX_CACHE=24*1024*1024
const buffers=new Map<string,ArrayBuffer>()
const pending=new Map<string,Promise<ArrayBuffer>>()
let cachedBytes=0
async function modelBytes(url:string){
  const cached=buffers.get(url)
  if(cached){buffers.delete(url);buffers.set(url,cached);return cached}
  const request=pending.get(url)
  if(request)return request
  const job=(async()=>{
    const response=await fetch(url,{credentials:'same-origin'})
    if(!response.ok)throw new Error('model unavailable')
    const declared=Number(response.headers.get('content-length')||0)
    if(declared>MAX_BYTES)throw new Error('model exceeds size budget')
    const data=await response.arrayBuffer()
    if(data.byteLength>MAX_BYTES||data.byteLength<20||new DataView(data).getUint32(0,true)!==0x46546c67)throw new Error('invalid GLB')
    buffers.set(url,data);cachedBytes+=data.byteLength
    while(cachedBytes>MAX_CACHE){
      const key=buffers.keys().next().value
      if(key===undefined)break
      cachedBytes-=buffers.get(key)!.byteLength;buffers.delete(key)
    }
    return data
  })()
  pending.set(url,job)
  try{return await job}finally{pending.delete(url)}
}

// Per-player parsing isolates geometry, materials, textures and skeletons from other
// players. Existing scene disposal can therefore safely dispose one actor.
export function disposeCharacterModel(root:THREE.Object3D){
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
  root.traverse(o=>{
    if(o instanceof THREE.Mesh){
      geometries.add(o.geometry)
      for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m)
    }
    if(o instanceof THREE.SkinnedMesh)o.skeleton.dispose()
  })
  for(const m of materials){
    for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v)
    m.dispose()
  }
  for(const t of textures)t.dispose()
  for(const g of geometries)g.dispose()
  root.removeFromParent()
}
export function normalizeCharacterModel(model:THREE.Object3D,front:'+Z'|'+X'|'-Z'|'-X',fix:{scale?:number;lift?:number;back?:number}={}){
  const pivot=new THREE.Group()
  const rotated=new THREE.Group()
  rotated.rotation.y=front==='+X'?-Math.PI/2:front==='-X'?Math.PI/2:front==='-Z'?Math.PI:0
  rotated.add(model);pivot.add(rotated);pivot.updateMatrixWorld(true)
  const bounds=new THREE.Box3().setFromObject(rotated)
  const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3())
  if(bounds.isEmpty()||!Number.isFinite(size.y)||size.y<.01)throw new Error('empty character')
  const scale=Math.min(2.35/size.y,2.2/Math.max(size.x,size.z,.01))*(fix.scale??1)
  pivot.scale.setScalar(scale)
  rotated.position.set(-center.x,-bounds.min.y+(fix.lift??0)/scale,-center.z-(fix.back??0)/scale)
  pivot.updateMatrixWorld(true)
  return pivot
}
/**
 * Imported toon textures carry thin black ink lines, and most files ask for no mipmaps. Seen from
 * the host camera those lines were hit by only a few pixels and showed up as black specks, so every
 * character texture is minified through mipmaps. `ink` recolours modelled black outline shells that
 * are thinner than a pixel, which mipmaps cannot help.
 */
export function removeCharacterSpecks(model:THREE.Object3D,ink?:number){
  model.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      for(const t of Object.values(m))if(t instanceof THREE.Texture){
        t.minFilter=THREE.LinearMipmapLinearFilter
        t.generateMipmaps=true
        t.anisotropy=8
        t.needsUpdate=true
      }
      if(ink!==undefined&&m instanceof THREE.MeshBasicMaterial&&!m.map&&m.color.getHex()===0)m.color.setHex(ink)
    }
  })
}
/**
 * 這 7 位單圖重建模型的 GLB 缺少 KHR_materials_unlit，在遊戲內強光與冷色底光下會被
 * 凹凸法線照出灰暗髒污感。載入時轉成與其餘 165 位角色一致的 MeshBasicMaterial，
 * 並依原始貼圖高光程度逐角色微調線性亮度倍率（toneMapped 維持與 naruto 一致的 true），
 * 不改動其他角色、不改動場景燈光，也不修改原始 GLB 或立繪。
 */
export const UNLIT_OVERRIDE_BRIGHTNESS: Readonly<Record<string, number>> = {
  'cc-sakura': 0.55,
  usagi: 0.66,
  anya: 0.68,
  luffy: 0.72,
  conan: 0.86,
  rimuru: 0.88,
  tanjiro: 1.0,
}

export const UNLIT_OVERRIDE_CHARACTERS: ReadonlySet<string> = new Set(Object.keys(UNLIT_OVERRIDE_BRIGHTNESS))

export function applyUnlitCharacterOverride(id: string, model: THREE.Object3D): boolean {
  if (!UNLIT_OVERRIDE_CHARACTERS.has(id)) return false
  const brightness = UNLIT_OVERRIDE_BRIGHTNESS[id] ?? 1
  const converted = new Map<THREE.Material, THREE.MeshBasicMaterial>()
  const toUnlit = (m: THREE.Material): THREE.Material => {
    if (m instanceof THREE.MeshBasicMaterial) return m
    const existing = converted.get(m)
    if (existing) return existing
    const src = m as THREE.MeshStandardMaterial
    const color = src.color ? src.color.clone() : new THREE.Color(0xffffff)
    if (brightness !== 1) color.multiplyScalar(brightness)
    const next = new THREE.MeshBasicMaterial({
      name: m.name,
      color,
      map: src.map ?? null,
      alphaMap: src.alphaMap ?? null,
      transparent: m.transparent,
      opacity: m.opacity,
      alphaTest: m.alphaTest,
      side: m.side,
      depthWrite: m.depthWrite,
      depthTest: m.depthTest,
      vertexColors: m.vertexColors,
      fog: src.fog ?? true,
      toneMapped: m.toneMapped,
    })
    converted.set(m, next)
    return next
  }
  model.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    o.material = Array.isArray(o.material) ? o.material.map(toUnlit) : toUnlit(o.material)
  })
  for (const oldMat of converted.keys()) oldMat.dispose()
  return converted.size > 0
}
export class AnimatedCharacterModel {
  readonly mixer:THREE.AnimationMixer
  private actions=new Map<CharacterAnim,THREE.AnimationAction>()
  private current?:THREE.AnimationAction
  constructor(readonly root:THREE.Group,model:THREE.Object3D,clips:THREE.AnimationClip[]){
    this.mixer=new THREE.AnimationMixer(model)
    for(const name of REQUIRED_CLIPS){
      const clip=clips.find(c=>c.name===name&&c.duration>0&&c.tracks.length>0)
      if(!clip)throw new Error('missing animation '+name)
      const action=this.mixer.clipAction(clip)
      // All existing SDK animations are state-driven. Preserve that contract.
      action.setLoop(THREE.LoopRepeat,Infinity)
      this.actions.set(name,action)
    }
  }
  /** Another animator (mocap) took over the mixer; the next legacy update fades back in. */
  releaseLegacy(){if(this.current){this.current.fadeOut(.15);this.current=undefined}}
  update(anim:CharacterAnim,speed:number,dt:number){
    const next=this.actions.get(anim)!
    if(next!==this.current){
      this.current?.fadeOut(.12)
      for(const a of (this.mixer as any)._actions as THREE.AnimationAction[])if(a!==next&&a.isRunning()&&!this.isLegacy(a))a.fadeOut(.15)
      next.reset().fadeIn(.12).play()
      this.current=next
    }
    next.setEffectiveTimeScale(speed)
    this.mixer.update(Math.max(0,Math.min(.1,dt)))
  }
  private isLegacy(a:THREE.AnimationAction){for(const v of this.actions.values())if(v===a)return true;return false}
  dispose(){this.mixer.stopAllAction();this.mixer.uncacheRoot(this.mixer.getRoot());disposeCharacterModel(this.root)}
}
export async function loadCharacterModel(id:string):Promise<AnimatedCharacterModel|null>{
  if(!hasPlayableModel(id))return null
  const entry=PLAYABLE_CHARACTER_MODELS[id]
  const url=import.meta.env.BASE_URL+'character-models/'+entry.file
  const data=await modelBytes(url)
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf=await loader.parseAsync(data.slice(0),'')
  try{
    let skinned=false
    gltf.scene.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skinned=true;if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true}})
    if(!skinned)throw new Error('model has no skeleton')
    applyUnlitCharacterOverride(id,gltf.scene)
    removeCharacterSpecks(gltf.scene,entry.ink)
    const clips=restrainOwnClips(id,gltf.scene,gltf.animations,()=>detectBoneMap(gltf.scene))
    const root=normalizeCharacterModel(gltf.scene,entry.front,entry)
    return new AnimatedCharacterModel(root,gltf.scene,clips)
  }catch(error){disposeCharacterModel(gltf.scene);throw error}
}
