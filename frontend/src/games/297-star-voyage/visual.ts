import { wrap, stats, type Note, type Grade } from './logic'
export const geometry=(w:number,h:number)=>({cx:w*.5,cy:h*.46,r:Math.max(12,Math.min(w*.43,h*.40))})
export const palette:Record<Note['kind'],string>={tap:'#79d9ff',slide:'#ffc873',miniSlide:'#ffc873',catch:'#53f8c1',flick:'#e3a6ff',rotate:'#f0baff',avoid:'#ff725e'}
export const labels:Record<Note['kind'],string>={tap:'擊破',slide:'持觸',miniSlide:'小型持觸',catch:'接收',flick:'掃擊',rotate:'旋轉',avoid:'閃避'}
const rad=Math.PI/180
const polar=(cx:number,cy:number,r:number,a:number)=>({x:cx+r*Math.cos(a*rad),y:cy+r*Math.sin(a*rad)})
const hash=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)}
const clamp=(n:number)=>Math.max(0,Math.min(1,n))
function text(g:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,color='#fff',align:CanvasTextAlign='center'){
 g.font='800 '+size+'px system-ui,sans-serif';g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;g.fillText(s,x,y)
}
function poly(g:CanvasRenderingContext2D,pts:number[][],fill:string,stroke?:string,lw=1){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}}
function ring(g:CanvasRenderingContext2D,x:number,y:number,r:number,color:string,lw:number){g.beginPath();g.arc(x,y,Math.max(0,r),0,Math.PI*2);g.strokeStyle=color;g.lineWidth=lw;g.stroke()}
function rock(g:CanvasRenderingContext2D,x:number,y:number,r:number,id:number,hazard:boolean){
 const pts=Array.from({length:9},(_,i)=>{const a=i*2*Math.PI/9;const z=r*(.74+.24*hash(i+id*31));return [x+Math.cos(a)*z,y+Math.sin(a)*z]})
 poly(g,pts,hazard?'#743b45':'#4e7489',hazard?'#ffad8d':'#b8eeff',Math.max(1,r*.08))
 for(let i=0;i<pts.length;i++){poly(g,[[x-r*.19,y-r*.26],pts[i],pts[(i+1)%pts.length]],(hazard?['#f3a080','#9f5056','#613642','#ce705c']:['#b1d5e1','#678d9f','#385b76','#83afc1'])[i%4])}
}
function ship(g:CanvasRenderingContext2D,x:number,y:number,r:number,roll:number,t:number){
 g.save();g.translate(x,y);g.rotate(Math.sin(roll*rad)*.48)
 const s=r*.19,flame=g.createLinearGradient(0,s*.5,0,s*2.3)
 flame.addColorStop(0,'#d9ffff');flame.addColorStop(.35,'#51ecff');flame.addColorStop(1,'#2855ff00')
 poly(g,[[-s*.25,s*.55],[0,s*(1.75+.3*Math.sin(t/53))],[s*.25,s*.55]],'#4de2ff')
 g.fillStyle=flame;g.beginPath();g.ellipse(0,s*1.03,s*.32,s*.84,0,0,Math.PI*2);g.fill()
 poly(g,[[0,-s*1.3],[-s*.9,s*.56],[-s*.35,s*.35],[-s*.16,s*.65],[s*.16,s*.65],[s*.35,s*.35],[s*.9,s*.56]],'#b6d4e9','#e8f8ff',s*.045)
 poly(g,[[0,-s*1.3],[0,s*.55],[s*.9,s*.56],[s*.35,s*.35]],'#5379a3')
 poly(g,[[0,-s*.8],[-s*.21,-s*.1],[0,s*.12],[s*.21,-s*.1]],'#35ddff','#d3ffff',s*.035)
 g.restore()
}
export interface SpaceFrame {notes:Note[];judged:ReadonlyMap<number,Grade>;song:number;roll:number;name?:string;accent?:string;effect?:{grade:Grade;note:Note;at:number}}
/** Same perspective-projected cockpit for phone and each host viewport. No WebGL context per player. */
export function renderSpace(g:CanvasRenderingContext2D,w:number,h:number,f:SpaceFrame){
 const {cx,cy,r}=geometry(w,h),t=f.song
 const bg=g.createRadialGradient(cx,cy,r*.08,cx,cy,Math.max(w,h)*.72)
 bg.addColorStop(0,'#183a5f');bg.addColorStop(.43,'#0a1933');bg.addColorStop(1,'#030714')
 g.fillStyle=bg;g.fillRect(0,0,w,h)
 // Project stars down a forward-moving tunnel; deterministic positions across all views.
 for(let i=0;i<74;i++){
  const a=hash(i*3+2)*360-f.roll*.32,z=((hash(i*7+1)+t*.00016)%1+1)%1
  const d=z*z*Math.max(w,h)*.72,p=polar(cx,cy,d,a),q=polar(cx,cy,Math.max(0,d-z*z*18),a)
  g.strokeStyle='rgba(153,208,255,'+(.18+z*.58)+')';g.lineWidth=.5+z*1.8
  g.beginPath();g.moveTo(q.x,q.y);g.lineTo(p.x,p.y);g.stroke()
 }
 // Planet and distant horizon.
 const planet=polar(cx,cy,r*.78,-114-f.roll*.32)
 const pg=g.createRadialGradient(planet.x-r*.15,planet.y-r*.12,0,planet.x,planet.y,r*.34)
 pg.addColorStop(0,'#7795c8');pg.addColorStop(.55,'#2c5678');pg.addColorStop(1,'#0b2344')
 g.fillStyle=pg;g.beginPath();g.arc(planet.x,planet.y,r*.29,0,Math.PI*2);g.fill()
 for(let k=1;k<=3;k++)ring(g,cx,cy,r*k/3,'#67b8e31e',1)
 ring(g,cx,cy,r,'#96dcffb0',Math.max(1,r*.012))
 for(const a of [0,180]){
  g.beginPath();g.arc(cx,cy,r,(a-32)*rad,(a+32)*rad);g.strokeStyle='#54f3b7';g.lineWidth=r*.053;g.stroke()
  const p=polar(cx,cy,r*1.10,a);text(g,'⌖',p.x,p.y,r*.12,'#a7ffe1')
 }
 const shipX=cx+Math.sin(f.roll*rad)*r*.28,shipY=cy+r*.55
 ship(g,shipX,shipY,r,f.roll,t)
 for(const n of f.notes){
  if(f.judged.has(n.id)||n.t-t>1500||t-n.t>160)continue
  const p=clamp(1-(n.t-t)/1500),a=wrap(n.angle-f.roll),c=palette[n.kind]
  if(n.kind==='rotate'){
   const radius=r*(.42+.58*p)
   g.beginPath();g.arc(cx,cy,radius,n.dir===1?-.8:Math.PI-.8,n.dir===1?1.2:Math.PI+1.2)
   g.strokeStyle=n.dir===1?'#ff917c':'#6dafff';g.lineWidth=r*.035;g.stroke()
   text(g,n.dir===1?'↻ 順時針':'↺ 逆時針',cx,cy-r*.19,r*.105,n.dir===1?'#ffad98':'#a2d0ff');continue
  }
  const target=polar(cx,cy,r,a),pos=polar(cx,cy,r*p*p,a)
  const size=r*(n.kind==='avoid'?.15:n.kind==='miniSlide'?.045:.075)*(.38+.62*p)
  g.globalAlpha=.37+.63*p
  ring(g,target.x,target.y,r*(n.kind==='avoid'?.13:.065),c,Math.max(1,r*.008))
  if(n.kind==='tap'||n.kind==='avoid')rock(g,pos.x,pos.y,size,n.id,n.kind==='avoid')
  else if(n.kind==='flick'){poly(g,[[pos.x,pos.y-size],[pos.x+size,pos.y],[pos.x,pos.y+size],[pos.x-size,pos.y]],c,'#fff',1);text(g,'↗',pos.x,pos.y,size*1.3,'#15243c')}
  else {g.fillStyle=c;g.beginPath();g.arc(pos.x,pos.y,size,0,Math.PI*2);g.fill();ring(g,pos.x,pos.y,size,'#fff',Math.max(1,r*.008));if(n.kind==='catch')text(g,'◆',pos.x,pos.y,size,'#154c49')}
  if(n.combined)ring(g,pos.x,pos.y,size*1.5,'#63ffca',r*.012)
  if(n.kind==='avoid')text(g,'閃避',pos.x,pos.y-size*1.6,r*.09,'#ffb2a4')
  g.globalAlpha=1
 }
 if(f.effect&&t-f.effect.at>=0&&t-f.effect.at<460){
  const e=f.effect,fade=1-(t-e.at)/460,c=e.grade==='miss'?'#ff7b72':e.grade==='perfect+'?'#fff4ab':'#79eaff'
  g.globalAlpha=fade;const p=polar(cx,cy,r,wrap(e.note.angle-f.roll))
  if(e.grade!=='miss'&&e.note.kind!=='avoid'&&e.note.kind!=='rotate'){
   g.strokeStyle=c;g.lineWidth=r*.02;g.beginPath();g.moveTo(shipX,shipY);g.lineTo(p.x,p.y);g.stroke()
   ring(g,p.x,p.y,r*(.08+.17*(1-fade)),c,r*.016)
   for(let i=0;i<9;i++){const q=polar(p.x,p.y,r*(.08+.22*(1-fade)),i*40);ring(g,q.x,q.y,r*.012,c,1)}
  }
  text(g,e.grade.toUpperCase(),cx,cy+r*.22,r*.13,c);g.globalAlpha=1
 }
 const s=stats(f.notes,f.judged),font=Math.max(10,r*.095)
 text(g,f.name??'STAR VOYAGE',w*.04,h*.055,font,'#d9efff','left')
 text(g,s.score.toLocaleString(),w*.96,h*.055,font*1.14,'#fff2ba','right')
 text(g,'COMBO '+s.combo,cx,h*.94,font,'#a9edff')
 text(g,'護盾 '+s.shield+'%',w*.04,h*.94,font,'#98efc6','left')
 text(g,'閃避 '+s.evaded,w*.96,h*.94,font,'#ffd4a5','right')
 g.fillStyle='#273b52';g.fillRect(w*.12,h*.985,w*.76,Math.max(2,h*.009));g.fillStyle='#70e8ff';g.fillRect(w*.12,h*.985,w*.76*clamp(t/40000),Math.max(2,h*.009))
}
