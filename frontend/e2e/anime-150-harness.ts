import * as THREE from 'three'
import { loadCharacterModel, REQUIRED_CLIPS } from '@/sdk/three/character-model'
import { CHARACTERS } from '@/players'
const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
renderer.setSize(256,256,false);renderer.setClearColor(0x000000,0)
const scene=new THREE.Scene()
scene.add(new THREE.HemisphereLight(0xffffff,0x8ba4cc,2))
const light=new THREE.DirectionalLight(0xfff5e4,2.2);light.position.set(3,4,6);scene.add(light)
const camera=new THREE.OrthographicCamera(-1.55,1.55,1.55,-1.55,.1,20)
camera.position.set(0,1.175,6);camera.lookAt(0,1.175,0)
async function render(id:string){
 const model=await loadCharacterModel(id)
 if(!model)throw Error('no actual model '+id)
 scene.add(model.root)
 try{
  for(const clip of REQUIRED_CLIPS)for(let i=0;i<6;i++)model.update(clip,1,.05)
  for(let i=0;i<6;i++)model.update('idle',1,.05)
  renderer.render(scene,camera)
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256
  const ctx=canvas.getContext('2d')!;ctx.drawImage(renderer.domElement,0,0)
  const pixels=ctx.getImageData(0,0,256,256).data
  let solid=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>200)solid++
  if(solid<500||solid>60000)throw Error('blank or clipped render '+id+' '+solid)
  return {data:canvas.toDataURL('image/webp',.9),solid}
 }finally{model.dispose()}
}
declare global{interface Window{anime150Ids:string[];anime150Render:(id:string)=>Promise<{data:string;solid:number}>}}
window.anime150Ids=Object.keys(CHARACTERS);window.anime150Render=render
