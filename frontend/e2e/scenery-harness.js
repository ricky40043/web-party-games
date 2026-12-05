// Dev-only test harness; never included in the production app bundle.
import * as THREE from 'three'
const modules=import.meta.glob('../src/games/*/index.ts')
const entries=Object.entries(modules).map(([path,load])=>({id:path.split('/').at(-2),load})).filter(x=>Number(x.id.split('-')[0])>=113&&Number(x.id.split('-')[0])<=295).sort((a,b)=>Number(a.id.split('-')[0])-Number(b.id.split('-')[0]))
const stage=document.getElementById('stage')
let active
window.sceneryGames=entries.map(x=>x.id)
window.renderSceneryGame=async(id,count,cover=false)=>{
  if(active){active.destroy();active=undefined}
  stage.replaceChildren()
  const def=(await entries.find(x=>x.id===id).load()).default
  const n=Math.max(def.meta.minPlayers,Math.min(count,def.meta.maxPlayers))
  const colors=['#ea666f','#5ca5e7','#e6c34f','#6cc69a','#a68fe4','#e5a567','#65c7cf','#d589ad']
  const players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+(i+1),avatar:'🐻',color:['red','blue','yellow','green','purple','orange','cyan','pink'][i],hex:colors[i],character:'bear',emoji:'🐻'}))
  let t=0,seed=12345
  const noop=()=>{}
  const ctx={gameId:id,roundId:'scenery-check',practice:true,players,stage,duration:def.meta.duration,random:()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296},player:id=>players.find(p=>p.id===id),inputTime:()=>t*1000,now:()=>t*1000,gameTime:()=>t,
    createCanvas(){const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';stage.append(canvas);return {canvas,g:canvas.getContext('2d'),width:1920,height:1080}},
    sendToPlayers:noop,after:()=>noop,setTimeout:()=>0,setInterval:()=>0,addListener:noop,requestFrame:()=>0,audio:new Proxy({},{get:()=>noop}),end:noop}
  const game=def.create(ctx)
  active=game
  await game.initialize()
  game.start()
  t=.05
  game.update(.05,t)
  // Covers show a real running round, after a short deterministic warm-up.
  // No fake input, scores, sprites or hand-authored cover images.
  if(cover)for(let frame=2;frame<=16;frame++){t=frame*.05;game.update(.05,t)}
  const engine=game.engine
  if(!engine?.renderer||!engine.scenery)throw Error(id+': no WebGL scenery layer')
  const layer=engine.scenery
  const gl=engine.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const read=()=>{const p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return p}
  engine.render()
  const withModel=read()
  const actors=game.chars??game.arena?.chars
  const actorHeights=[]
  const p=new THREE.Vector3()
  if(actors)for(const actor of actors.values()){
    if(!actor.root.visible)continue
    const b=new THREE.Box3().setFromObject(actor.root)
    if(b.isEmpty())continue
    let lo=Infinity,hi=-Infinity
    for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){p.set(x,y,z).project(engine.camera);lo=Math.min(lo,p.y);hi=Math.max(hi,p.y)}
    actorHeights.push(Math.max(0,(hi-lo)*h/2))
  }
  actorHeights.sort((a,b)=>a-b)
  const medianActorHeight=actorHeights.length?actorHeights[Math.floor(actorHeights.length/2)]:null
  const composition={environment:engine.canvas.dataset.environment,instances:Number(engine.canvas.dataset.environmentInstances),cameraZoom:engine.camera.zoom,medianActorHeight}
  if(cover){
    // Measure structures separately: flat ground and the sky do not count as a scene.
    const content=layer.root.children[0],environment=content.children.find(o=>o.name.startsWith('environment:'))
    const props=environment?[...environment.children.filter(o=>!o.userData.environmentTerrain),...content.children.filter(o=>o!==environment),game.sceneryDressing].filter(o=>o?.visible):[]
    for(const o of props)o.visible=false
    let withoutProps
    try{engine.render();withoutProps=read()}finally{for(const o of props)o.visible=true;engine.render()}
    let propPixels=0
    for(let i=0;i<withModel.length;i+=4)if(Math.abs(withModel[i]-withoutProps[i])+Math.abs(withModel[i+1]-withoutProps[i+1])+Math.abs(withModel[i+2]-withoutProps[i+2])>24)propPixels++
    const scenicPropRatio=propPixels/(w*h)
    const colors=new Set();let nonDark=0,samples=0
    for(let i=0;i<withModel.length;i+=4*47){
      const r=withModel[i],g=withModel[i+1],b=withModel[i+2]
      colors.add((r>>4)*256+(g>>4)*16+(b>>4));if(r+g+b>36)nonDark++;samples++
    }
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    return {...composition,scenicPropRatio,id,n,theme:engine.canvas.dataset.visualWorld,pass:engine.canvas.dataset.sceneryPass,width:w,height:h,colorBins:colors.size,nonDarkRatio:nonDark/samples,seconds:t,renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}
  }
  const models=[layer.root.children[0],game.sceneryDressing].filter(Boolean)
  const previous=models.map(m=>m.visible)
  models.forEach(m=>m.visible=false)
  let withoutModel
  try{engine.render();withoutModel=read()}finally{models.forEach((m,i)=>m.visible=previous[i]);engine.render()}
  let changed=0
  for(let i=0;i<withModel.length;i+=4){
    if(Math.abs(withModel[i]-withoutModel[i])+Math.abs(withModel[i+1]-withoutModel[i+1])+Math.abs(withModel[i+2]-withoutModel[i+2])>24)changed++
  }
  return {...composition,id,n,theme:engine.canvas.dataset.visualWorld,pass:engine.canvas.dataset.sceneryPass,changed,ratio:changed/(w*h)}
}
