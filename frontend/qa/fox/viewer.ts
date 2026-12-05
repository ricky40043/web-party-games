import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const status = document.querySelector<HTMLElement>('#status')!
const input = document.querySelector<HTMLInputElement>('#model')!
const target = document.querySelector<HTMLElement>('#stage')!
const names = ['idle','wave','fall'] as const
type Name = typeof names[number]
const buttons = names.map(n => document.querySelector<HTMLButtonElement>('#'+n)!)
const required = ['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
async function initialize(file: File) {
  const scene = new THREE.Scene()
  const renderer = new THREE.WebGLRenderer({ antialias:true, preserveDrawingBuffer:true })
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  target.appendChild(renderer.domElement)
  scene.background = new THREE.Color(0x334155)
  const gltf = await new GLTFLoader().parseAsync(await file.arrayBuffer(), '')
  const pivot = new THREE.Group()
  scene.add(pivot); pivot.add(gltf.scene)
  pivot.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(pivot)
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3())
  if (!(size.y > 0)) throw Error('invalid bounds')
  gltf.scene.position.sub(new THREE.Vector3(center.x,box.min.y,center.z))
  pivot.scale.setScalar(2/size.y)
  scene.add(new THREE.HemisphereLight(0xffffff,0x6a5a4c,2.4))
  const key = new THREE.DirectionalLight(0xffeed8,2)
  key.position.set(3,6,4); scene.add(key,new THREE.GridHelper(8,16))
  const camera = new THREE.PerspectiveCamera(32,1,.02,30)
  camera.position.set(.8,1.35,5); camera.lookAt(0,1,0)
  const mixer = new THREE.AnimationMixer(gltf.scene)
  const clips = new Map(gltf.animations.map(c=>[c.name,c]))
  if (clips.size !== 10 || required.some(n=>!clips.has(n))) throw Error('expected ten named clips')
  let action: THREE.AnimationAction, name: Name, finished=false, manual=false, finishCount=0
  function play(n: Name) {
    const next = mixer.clipAction(clips.get(n)!)
    if (action === next) { next.stop(); }
    else if (action) action.fadeOut(.12)
    name=n; finished=false; finishCount=0
    action=next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
    action.setLoop(n==='idle'?THREE.LoopRepeat:THREE.LoopOnce,n==='idle'?Infinity:1)
    action.clampWhenFinished=n!=='idle'
    action.fadeIn(.12).play()
    renderer.render(scene,camera)
  }
  mixer.addEventListener('finished',e=>{if(e.action===action){finished=true;finishCount++}})
  function resize(){const w=target.clientWidth,h=target.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  new ResizeObserver(resize).observe(target); resize()
  const state=()=>({name,time:action.time,duration:clips.get(name)!.duration,finished,paused:action.paused,finishCount,actions:[...clips.keys()],canvas:[renderer.domElement.width,renderer.domElement.height]})
  Object.assign(window,{foxQA:{setManual:()=>{manual=true},play,step:(seconds:number)=>{if(!Number.isFinite(seconds)||seconds<0)throw Error('invalid delta');manual=true;mixer.update(seconds);renderer.render(scene,camera);return state()},state}})
  buttons.forEach((b,i)=>{b.disabled=false;b.onclick=()=>{manual=false;play(names[i])}})
  let last=performance.now()
  function frame(now:number){const dt=Math.min(.05,(now-last)/1000);last=now;if(!manual)mixer.update(dt);renderer.render(scene,camera);requestAnimationFrame(frame)}
  play('idle');requestAnimationFrame(frame);status.textContent='Loaded — '+clips.size+' animations'
}
input.addEventListener('change',async()=>{
  const file=input.files?.[0];if(!file)return
  input.disabled=true
  try{await initialize(file)}catch(e){status.textContent='ERROR: '+String(e);console.error(e)}
})
