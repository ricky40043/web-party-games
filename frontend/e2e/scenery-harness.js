// Dev-only test harness; never included in the production app bundle.
const modules=import.meta.glob('../src/games/*/index.ts')
const entries=Object.entries(modules).map(([path,load])=>({id:path.split('/').at(-2),load})).filter(x=>Number(x.id.split('-')[0])>=113&&Number(x.id.split('-')[0])<=295).sort((a,b)=>Number(a.id.split('-')[0])-Number(b.id.split('-')[0]))
const stage=document.getElementById('stage')
let active
window.sceneryGames=entries.map(x=>x.id)
window.renderSceneryGame=async(id,count)=>{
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
  const engine=game.engine
  if(!engine?.renderer||!engine.scenery)throw Error(id+': no WebGL scenery layer')
  const layer=engine.scenery
  const gl=engine.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const read=()=>{const p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return p}
  engine.render()
  const withModel=read()
  const models=[layer.root.children[0],game.sceneryDressing].filter(Boolean)
  const previous=models.map(m=>m.visible)
  models.forEach(m=>m.visible=false)
  let withoutModel
  try{engine.render();withoutModel=read()}finally{models.forEach((m,i)=>m.visible=previous[i]);engine.render()}
  let changed=0
  for(let i=0;i<withModel.length;i+=4){
    if(Math.abs(withModel[i]-withoutModel[i])+Math.abs(withModel[i+1]-withoutModel[i+1])+Math.abs(withModel[i+2]-withoutModel[i+2])>24)changed++
  }
  return {id,n,theme:engine.canvas.dataset.visualWorld,pass:engine.canvas.dataset.sceneryPass,changed,ratio:changed/(w*h)}
}
