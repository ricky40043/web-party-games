import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitStaticProp } from '@/sdk/three/static-props'
import { HERO_HEIGHT,HERO_Z } from './stage-layout'

export const LAUNDRY_ART_URL='/game-assets/laundry-296/'
export const LAUNDRY_ART_IDS=['laundry.room','laundry.hero-washer','laundry.photo'] as const
const normalize=(name:string)=>name.replace(/_/g,' ').toLowerCase()
const compact=(name:string)=>normalize(name).replace(/[^a-z0-9]/g,'')

function disposeObject(root:THREE.Object3D){
 const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
 root.traverse(o=>{
  if(!(o instanceof THREE.Mesh))return
  geometries.add(o.geometry)
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   materials.add(m)
   for(const value of Object.values(m))if(value instanceof THREE.Texture&&value!== (m as THREE.MeshStandardMaterial).envMap)textures.add(value)
  }
 })
 textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose())
 root.removeFromParent()
}
function meshShadows(root:THREE.Object3D){
 root.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true}})
}

/** Real imported room, hero prop and photographic depth layer. No generated prop geometry. */
export class LaundryStageArt{
 readonly root=new THREE.Group()
 readonly loadedIds:string[]=[]
 meshCount=0
 heroHeight=0
 sideMachines=0
 private closed=false
 async load(){
  const loader=new GLTFLoader()
  // Adopt each resolved asset immediately so disposal also works after partial failure.
  const jobs=await Promise.allSettled([
   loader.loadAsync(LAUNDRY_ART_URL+'self-service-laundromat.glb').then(({scene:room})=>{
    if(this.closed){disposeObject(room);return}
    room.name='laundry-room'
    // Original room is x=[0,12], z=[-7,0], y floor=.1. Open its front for the stage camera.
    room.scale.setScalar(1.9);room.position.set(-11.4,0,5.3)
    room.traverse(o=>{
     if(!(o instanceof THREE.Mesh))return
     const name=normalize(o.name)
     const materials=Array.isArray(o.material)?o.material:[o.material]
     const names=materials.map(m=>normalize(m.name))
     // GLTFLoader sanitizes punctuation. Match exact imported materials as well as node names.
     if(name.startsWith('floor ')||names.includes('floor, tiles')||names.includes('bench seats, orange')||names.includes('tv, black')||name.includes('folding tables')&&(names.includes('displays, blank')||names.includes('panels and frames, grey')||names.includes('table and counter tops, light laminate')))o.visible=false
     // Reuse the real shopfront framing at the distant wall. No invented architectural prop.
     if(names.includes('shopfront frames, anthracite')||compact(o.name).includes('shopfrontframes')){o.visible=true;o.position.z-=6.8;for(const m of materials)if(m instanceof THREE.MeshStandardMaterial){m.color.set(0x26343b);m.roughness=.42}}
     if(compact(o.name).includes('wallsandshopfrontdoorglass'))o.visible=false
     if(name.includes('washers back to back'))o.visible=false
     for(const m of materials){
      if(!(m instanceof THREE.MeshStandardMaterial))continue
      const materialName=normalize(m.name)
      if(materialName.includes('door glass')){m.color.set(0x324552);m.roughness=.19;m.metalness=.25;m.opacity=.9;m.transparent=true;m.depthWrite=false}
      else if(materialName.includes('stainless steel')){m.color.set(0xb6b9ba);m.metalness=.94;m.roughness=.27}
      else if(materialName.includes('chrome')){m.metalness=1;m.roughness=.17}
      else if(materialName.includes('walls, painted'))m.color.set(0xbdb6a9)
      else if(materialName.includes('indicator')){m.emissive.set(0x45dbb0);m.emissiveIntensity=.65}
     }
    })
    meshShadows(room)
    this.root.add(room);this.loadedIds.push(LAUNDRY_ART_IDS[0])
   }),
   loader.loadAsync(LAUNDRY_ART_URL+'front-load-washing-machine.glb').then(({scene})=>{
    if(this.closed){disposeObject(scene);return}
    const hero=fitStaticProp(scene,HERO_HEIGHT)
    hero.name='laundry-hero-washer';hero.position.set(0,0,HERO_Z)
    meshShadows(hero);this.root.add(hero)
    this.heroHeight=new THREE.Box3().setFromObject(hero).getSize(new THREE.Vector3()).y
    // Four additional real appliances with shared geometry, textures and material.
    // Keep them on the side walls, outside the actor lane.
    for(const side of [-1,1])for(const z of [-2.2,-4.65]){
     const machine=hero.clone(true);machine.name='laundry-side-washer'
     machine.scale.multiplyScalar(2.65/HERO_HEIGHT);machine.position.set(side*10.05,0,z);machine.rotation.y=-side*Math.PI*.42
     meshShadows(machine);this.root.add(machine);this.sideMachines++
    }
    this.loadedIds.push(LAUNDRY_ART_IDS[1])
   }),
   new THREE.TextureLoader().loadAsync(LAUNDRY_ART_URL+'296-laundry-background.jpg').then(tex=>{
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace
    // The photographed distant bank sits inside the back wall, behind the actual dryers.
    // Real 3D props and characters occlude it normally; never screen-overlay the playfield.
    // A narrow inset at the height of the actual back wall, not a giant backdrop.
    // Keep the entire photograph aspect ratio; its edges are bounded by the real wood panel.
    const width=8.3,height=width*800/1473
    const material=new THREE.MeshStandardMaterial({map:tex,color:0xddd1c7,roughness:.94,metalness:0,emissive:0x332922,emissiveIntensity:.13})
    const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material)
    backdrop.name='laundry-photographic-depth';backdrop.position.set(0,4.15,-7.69)
    this.root.add(backdrop);this.loadedIds.push(LAUNDRY_ART_IDS[2])
   })
  ])
  if(this.closed)return
  this.meshCount=0;this.root.traverse(o=>{if(o instanceof THREE.Mesh&&o.visible)this.meshCount++})
  const failures=jobs.filter(x=>x.status==='rejected')
  if(failures.length)throw new Error('Laundry assets failed: '+failures.map(x=>x.status==='rejected'?String(x.reason):'').join('; '))
  if(this.loadedIds.length!==3||this.meshCount<12)throw new Error('Incomplete laundry stage')
 }
 setReflection(texture:THREE.Texture){
  // Assign the real studio HDRI to reflective imported surfaces; the shared quality manager may reset scene.environment.
  this.root.traverse(o=>{
   if(!(o instanceof THREE.Mesh))return
   let ancestor:THREE.Object3D|null=o;let hero=false
   while(ancestor){if(ancestor.name==='laundry-hero-washer'||ancestor.name==='laundry-side-washer'){hero=true;break}ancestor=ancestor.parent}
   for(const m of Array.isArray(o.material)?o.material:[o.material]){
    if(!(m instanceof THREE.MeshStandardMaterial))continue
    if(hero||/chrome|stainless|door glass/i.test(m.name)){
     m.envMap=texture;m.envMapIntensity=hero?1.75:1.4
     if(hero){m.color.set(0xb4bdc3);m.metalnessMap=null;m.metalness=.72;m.roughness=.54}
     m.needsUpdate=true
    }
   }
  })
 }
 dispose(){this.closed=true;disposeObject(this.root);this.root.clear()}
}
