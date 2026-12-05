import * as THREE from 'three'
import type { AnimeStyle } from '@/anime-characters'
type Rig={body:THREE.Group;head:THREE.Group;leftArm:THREE.Group;rightArm:THREE.Group;leftLeg:THREE.Group;rightLeg:THREE.Group;tail:THREE.Group}
const mat=(color:THREE.ColorRepresentation)=>new THREE.MeshStandardMaterial({color,roughness:.64,flatShading:true})
function mesh(p:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x=0,y=0,z=0){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o}
function oval(p:THREE.Object3D,m:THREE.Material,x:number,y:number,z:number,a:number,b=a,c=a){const o=mesh(p,new THREE.SphereGeometry(1,14,10),m,x,y,z);o.scale.set(a,b,c);return o}
function box(p:THREE.Object3D,m:THREE.Material,x:number,y:number,z:number,a:number,b:number,c:number){return mesh(p,new THREE.BoxGeometry(a,b,c),m,x,y,z)}
function cone(p:THREE.Object3D,m:THREE.Material,x:number,y:number,z:number,r:number,h:number,angle=0,tilt=0){const o=mesh(p,new THREE.ConeGeometry(r,h,7),m,x,y,z);o.rotation.z=angle;o.rotation.x=tilt;return o}
function ring(p:THREE.Object3D,m:THREE.Material,x:number,y:number,z:number,r:number,t=.025){return mesh(p,new THREE.TorusGeometry(r,t,6,20),m,x,y,z)}
function segment(p:THREE.Object3D,m:THREE.Material,a:THREE.Vector3,b:THREE.Vector3,w:number,d:number){const v=b.clone().sub(a),o=box(p,m,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,w,v.length(),d);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return o}
/** Creature-specific shapes, attached to the shared animated pivots. */
export function buildCreatureRig(s:AnimeStyle,r:Rig,coat:THREE.MeshStandardMaterial,playerColor:string){
 const {body,head,leftArm,rightArm,leftLeg,rightLeg,tail}=r
 const has=(f:string)=>s.features.includes(f)
 const fur=mat(s.hair),accent=mat(s.accent),white=mat(0xfff6e6),dark=mat(0x302a34),pink=mat(0xf09aa8),eye=mat(s.eyes),gold=mat(0xe9be53),red=mat(0xe94e45)
 const round=has('roundBody'),quad=has('quadruped'),lizard=has('lizard'),bird=has('bird'),boar=has('boarMask')
 const bw=round?.57:quad?.48:lizard?.40:.43
 head.position.set(0,round?1.31:1.43,quad?.15:0)
 leftArm.position.set(-bw,1.09,quad?.23:0);rightArm.position.set(bw,1.09,quad?.23:0)
 leftLeg.position.set(-.24,.48,quad?-.27:0);rightLeg.position.set(.24,.48,quad?-.27:0)
 tail.position.set(0,.70,-.35);body.add(head,leftArm,rightArm,leftLeg,rightLeg,tail)
 oval(body,coat,0,.91,quad?-.08:0,bw,round?.69:.53,quad?.62:.40)
 if(has('belly')||has('pandaPatches')||lizard||bird)oval(body,white,0,.87,.32,bw*.74,.43,.10)
 if(boar){oval(body,mat(0xf2c8a5),0,.98,0,.38,.48,.30);oval(body,fur,0,.55,0,.44,.20,.34)}
 const hw=round?.49:has('beetle')?.43:.48
 oval(head,has('hood')||has('jester')?coat:fur,0,.24,0,hw,.43,.39)
 if(has('hood')||has('jester'))oval(head,white,0,.19,.25,.40,.33,.19)
 if(lizard||has('bigJaw'))oval(head,fur,0,.09,.27,.39,.22,.29)
 if(boar){oval(head,accent,0,.07,.34,.28,.18,.19);for(const side of [-1,1])cone(head,fur,side*.31,.57,0,.13,.27,-side*.3)}
 for(const side of [-1,1]){
  if(has('pandaPatches'))oval(head,dark,side*.18,.26,.34,.14,.17,.055)
  if(has('sleepEyes'))box(head,dark,side*.18,.26,.36,.14,.024,.032)
  else{oval(head,has('blueEyes')?mat(0x5d9fd5):eye,side*.17,.27,.36,.071,.088,.040);oval(head,white,side*.17-.018,.302,.397,.020)}
  if(has('redCheeks')||has('blush'))oval(head,has('redCheeks')?red:pink,side*.29,.10,.33,.086,.051,.035)
  if(has('catEars')||has('foxEars')||has('longEars')||has('bearEars')||has('jester')){
   if(has('bearEars')){oval(head,has('pandaPatches')?dark:fur,side*.34,.57,0,.15);oval(head,accent,side*.34,.57,.11,.085,.085,.035)}
   else if(has('longEars')||has('jester')){
    const m=oval(head,has('hood')||has('jester')?coat:fur,side*.27,.73,0,.11,.34,.105);m.rotation.z=side*-.23
    if(has('blackTips')||has('jester')){const tip=oval(head,dark,side*.34,.96,0,.10,.13,.10);tip.rotation.z=side*-.23}
    else if(!has('hood'))oval(head,pink,side*.27,.73,.08,.055,.24,.035)
   }else{cone(head,has('capPatch')?accent:fur,side*.31,.60,0,has('foxEars')?.17:.15,.38,-side*.35);cone(head,pink,side*.31,.61,.075,.073,.19,-side*.35)}
  }
  if(has('floppyEars')||has('wideEars')||has('batEars')){const wide=has('wideEars')||has('batEars');const m=oval(head,has('blackEars')?dark:fur,side*(wide?.50:.42),wide?.32:.16,0,wide?.39:.14,wide?.12:.34,.13);m.rotation.z=side*(wide?-.22:-.16)}
  if(has('whiskers'))for(let i=0;i<3;i++){const m=box(head,dark,side*.37,.12-i*.05,.31,.15,.013,.02);m.rotation.z=side*(i-1)*.22}
  const arm=side<0?leftArm:rightArm,leg=side<0?leftLeg:rightLeg,limb=has('pandaPatches')?dark:fur
  oval(arm,limb,0,-.18,0,quad?.13:.16,quad?.31:.24,.14);oval(leg,limb,0,-.20,0,.16,.23,.17);oval(leg,has('webFeet')?accent:limb,0,-.39,.075,.20,.105,.24)
  if(has('gloves'))oval(arm,accent,0,-.35,0,.17,.12,.16)
  if(has('claws'))for(let i=0;i<3;i++){cone(leg,white,(i-1)*.08,-.37,.27,.035,.10,0,Math.PI/2);cone(arm,white,(i-1)*.065,-.38,.09,.03,.10,0,Math.PI/2)}
  if(has('wingArms')){const m=oval(arm,fur,side*.07,-.17,0,.14,.30,.09);m.rotation.z=side*.6;oval(arm,has('blueTips')?mat(0x79b5dc):accent,side*.14,-.35,0,.11,.11,.08)}
 }
 if(has('duckBill')||bird){oval(head,accent,0,.10,.41,.22,.095,.18);box(head,dark,0,.09,.54,.25,.012,.02)}
 else if(!has('noMouth')&&!has('sleepEyes')){
  if(has('grin')){oval(head,white,0,.07,.35,.32,.11,.065);for(let i=0;i<5;i++)box(head,dark,(i-2)*.09,.06,.416,.014,.12,.015)}
  else {const smile=mesh(head,new THREE.TorusGeometry(.09,.012,5,14,Math.PI),dark,0,.06,.37);smile.rotation.z=Math.PI}
 }
 if(!has('grin')&&!bird&&!has('duckBill'))oval(head,has('blueNose')?mat(0x569ee6):has('noMouth')?gold:dark,0,.14,.40,.049,.037,.036)
 if(has('tuft')||has('spikes'))for(let i=0;i<(has('spikes')?5:3);i++)cone(head,has('spikes')?fur:dark,(i-(has('spikes')?2:1))*.13,.69,-.03,.07,.24,(1-i)*.23)
 if(has('horn'))cone(head,white,0,.70,.17,.085,.30,0,-.25)
 if(has('antlers'))for(const side of [-1,1]){const m=box(head,accent,side*.44,.67,0,.08,.36,.08);m.rotation.z=side*-.40;box(head,accent,side*.51,.73,0,.23,.07,.08)}
 if(has('hatCross')){mesh(head,new THREE.CylinderGeometry(.38,.43,.25,14),accent,0,.65,0);box(head,white,0,.65,.42,.10,.20,.025);box(head,white,0,.65,.43,.20,.10,.025)}
 if(has('beret'))oval(head,accent,0,.64,-.06,.29,.11,.25)
 if(has('earBow')||has('bowtie')){const parent=has('earBow')?head:body,x=has('earBow')?-.31:0,y=has('earBow')?.55:1.24;for(const side of [-1,1])oval(parent,accent,x+side*.105,y,.35,.12,.08,.05);oval(parent,pink,x,y,.40,.055)}
 if(has('skull')){oval(head,pink,0,.52,.36,.15,.11,.04);for(const side of [-1,1])oval(head,dark,side*.053,.53,.40,.029,.034,.015)}
 if(has('capPatch'))oval(head,accent,0,.48,.015,.44,.22,.38)
 if(has('ruff')||has('mane'))for(let i=0;i<10;i++){const a=i*Math.PI/5;oval(body,has('mane')?accent:white,Math.cos(a)*.35,1.28,Math.sin(a)*.30,.15,.20,.15)}
 if(has('shell')){oval(body,accent,0,.94,-.39,.45,.51,.24);oval(body,white,0,.94,-.48,.36,.43,.18);oval(body,accent,0,.94,-.53,.31,.38,.15);for(let i=0;i<6;i++){const a=i*Math.PI/3;box(body,dark,Math.cos(a)*.22,.94+Math.sin(a)*.25,-.65,.13,.025,.015).rotation.z=a}}
 if(has('bulb')){oval(body,accent,0,1.26,-.29,.40,.46,.40);for(let i=0;i<5;i++){const a=i*Math.PI*2/5;cone(body,mat(0x70ac63),Math.sin(a)*.22,1.57,-.29+Math.cos(a)*.22,.15,.35,-Math.sin(a)*.6)}}
 if(has('spots')||has('blueStripes'))for(let i=0;i<5;i++){const x=(i%2?1:-1)*(.20+(i%3)*.06);oval(body,accent,x,.64+i*.12,.31,.085,.045,.023)}
 if(has('furHood')){oval(head,accent,0,.46,-.08,.48,.24,.40);for(const side of [-1,1])cone(head,accent,side*.35,.66,-.01,.12,.28,-side*.3)}
 if(has('wings')||has('shellWings'))for(const side of [-1,1]){const m=oval(body,has('shellWings')?accent:white,side*.37,1.19,-.34,.32,.14,.08);m.rotation.z=side*.30}
 if(has('greenEyes'))oval(head,eye,0,.25,.36,.31,.18,.07)
 if(has('overalls')||has('shirt')){box(body,has('shirt')?accent:coat,0,.91,.35,.49,.35,.06);if(has('overalls'))for(const side of [-1,1])box(body,coat,side*.18,1.14,.34,.08,.34,.06)}
 if(has('longTail')||has('fireTail')||has('bushTail')||has('devilTail')||has('tailRing')||has('swirlTail')){
  const m=oval(tail,fur,0,.11,-.31,has('bushTail')?.23:.10,has('bushTail')?.28:.10,.42);m.rotation.x=-.38
  if(has('fireTail')){cone(tail,red,0,.40,-.58,.17,.39);cone(tail,gold,0,.38,-.54,.11,.24)}
  if(has('tailRing'))ring(tail,gold,0,.15,-.54,.12)
  if(has('devilTail'))cone(tail,accent,0,.22,-.67,.13,.22,Math.PI)
  if(has('swirlTail'))ring(tail,fur,0,.21,-.58,.14,.06)
 }
 if(has('zigzagTail')){const pts=[[0,0,0],[0,.25,-.23],[.27,.25,-.35],[.08,.51,-.38],[.47,.76,-.42]].map(v=>new THREE.Vector3(v[0],v[1],v[2]));for(let i=1;i<pts.length;i++)segment(tail,i===1?accent:fur,pts[i-1],pts[i],i===4?.25:.14,.09)}
 if(has('swords'))for(const side of [-1,1])box(side<0?leftArm:rightArm,mat(0xbfc7cc),0,-.48,.13,.055,.68,.055)
 if(has('furWaist'))oval(body,fur,0,.59,0,.42,.18,.34)
 oval(body,mat(playerColor),-.24,1.11,.40,.082,.082,.035)
}
