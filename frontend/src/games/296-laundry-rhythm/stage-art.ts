import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitStaticProp } from '@/sdk/three/static-props'

export const LAUNDRY_ART_URL='/game-assets/laundry-296/'
export const LAUNDRY_ART_IDS=['laundry.room','laundry.hero-washer','laundry.photo'] as const
const normalize=(name:string)=>name.replace(/_/g,' ').toLowerCase()

function disposeObject(root:THREE.Object3D){
 const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
 root.traverse(o=>{
  if(!(o instanceof THREE.Mesh))return
  geometries.add(o.geometry)
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   materials.add(m)
   for(const value of Object.values(m))if(value instanceof THREE.Texture)textures.add(value)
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
 private closed=false
 async load(){
  const loader=new GLTFLoader()
  // Adopt each resolved asset immediately so disposal also works after partial failure.
  const jobs=await Promise.allSettled([
   loader.loadAsync(LAUNDRY_ART_URL+'self-service-laundromat.glb').then(({scene:room})=>{
    if(this.closed){disposeObject(room);return}
    room.name='laundry-room'
    // Original room is x=[0,12], z=[-7,0], y floor=.1. Open its front for the stage camera.
    room.scale.setScalar(1.9);room.position.set(-11.4,-.19,5.3)
    room.traverse(o=>{
     if(!(o instanceof THREE.Mesh))return
     const name=normalize(o.name)
     if(name.includes('shopfront frames')||name.includes('shopfront - door glass')||name.includes('bench seats'))o.visible=false
     // Move the middle bank rearward, leaving an unobstructed dance area and hero-machine gap.
     if(name.includes('washers back to back'))o.position.z-=.92
    })
    meshShadows(room)
    this.root.add(room);this.loadedIds.push(LAUNDRY_ART_IDS[0])
   }),
   loader.loadAsync(LAUNDRY_ART_URL+'front-load-washing-machine.glb').then(({scene})=>{
    if(this.closed){disposeObject(scene);return}
    const hero=fitStaticProp(scene,3.4)
    hero.name='laundry-hero-washer';hero.position.set(0,0,1.15)
    meshShadows(hero);this.root.add(hero);this.loadedIds.push(LAUNDRY_ART_IDS[1])
   }),
   new THREE.TextureLoader().loadAsync(LAUNDRY_ART_URL+'296-laundry-background.jpg').then(tex=>{
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace
    // The photographed distant bank sits inside the back wall, behind the actual dryers.
    // Real 3D props and characters occlude it normally; never screen-overlay the playfield.
    const width=21.4,height=width*800/1473
    const material=new THREE.MeshBasicMaterial({map:tex,color:0xc8beb4,toneMapped:false})
    const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material)
    backdrop.name='laundry-photographic-depth';backdrop.position.set(0,3.0,-7.8)
    this.root.add(backdrop);this.loadedIds.push(LAUNDRY_ART_IDS[2])
   })
  ])
  if(this.closed)return
  this.meshCount=0;this.root.traverse(o=>{if(o instanceof THREE.Mesh&&o.visible)this.meshCount++})
  const failures=jobs.filter(x=>x.status==='rejected')
  if(failures.length)throw new Error('Laundry assets failed: '+failures.map(x=>x.status==='rejected'?String(x.reason):'').join('; '))
  if(this.loadedIds.length!==3||this.meshCount<20)throw new Error('Incomplete laundry stage')
 }
 dispose(){this.closed=true;disposeObject(this.root);this.root.clear()}
}
