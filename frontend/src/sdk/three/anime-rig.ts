import * as THREE from 'three'
import type { AnimeStyle } from '@/anime-characters'

type Rig = { body: THREE.Group; head: THREE.Group; leftArm: THREE.Group; rightArm: THREE.Group; leftLeg: THREE.Group; rightLeg: THREE.Group; tail: THREE.Group }
const material = (color: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color, roughness: .64, flatShading: true })
function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, mat: THREE.Material, x=0, y=0, z=0) {
  const mesh = new THREE.Mesh(geometry, mat)
  mesh.position.set(x,y,z); parent.add(mesh); return mesh
}
function ball(parent: THREE.Object3D, mat: THREE.Material, x:number,y:number,z:number, sx:number,sy=sx,sz=sx) {
  const m=part(parent,new THREE.SphereGeometry(1,16,12),mat,x,y,z);m.scale.set(sx,sy,sz);return m
}
function box(parent:THREE.Object3D,mat:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number) {
  return part(parent,new THREE.BoxGeometry(w,h,d),mat,x,y,z)
}
function cone(parent:THREE.Object3D,mat:THREE.Material,x:number,y:number,z:number,r:number,h:number,angle=0,tilt=0) {
  const m=part(parent,new THREE.ConeGeometry(r,h,7),mat,x,y,z);m.rotation.z=angle;m.rotation.x=tilt;return m
}
function ring(parent:THREE.Object3D,mat:THREE.Material,x:number,y:number,z:number,r:number,t=.018) {
  return part(parent,new THREE.TorusGeometry(r,t,6,20),mat,x,y,z)
}
function hairLock(parent:THREE.Group,mat:THREE.Material,x:number,y:number,z:number,length:number,angle=0) {
  const m=ball(parent,mat,x,y,z,.13,length,.13);m.rotation.z=angle;return m
}

/** Build actual low-poly meshes into the same animation pivots as the original animals. */
export function buildAnimeRig(s:AnimeStyle,r:Rig,outfit:THREE.MeshStandardMaterial,playerColor:string) {
  const {body,head,leftArm,rightArm,leftLeg,rightLeg,tail}=r
  const has=(feature:string)=>s.features.includes(feature)
  const hair=material(s.hair), accent=material(s.accent), skin=material(0xffd7b3)
  const white=material(0xfff8ef), dark=material(0x20212d), iris=material(s.eyes)
  const gold=material(0xe7b947), team=material(playerColor), red=material(0xc83345)
  const robot=has('robotcat')
  head.position.set(0,1.48,0)
  leftArm.position.set(-.45,1.23,0);rightArm.position.set(.45,1.23,0)
  leftLeg.position.set(-.19,.50,0);rightLeg.position.set(.19,.50,0)
  tail.position.set(0,.72,-.36)
  body.add(head,leftArm,rightArm,leftLeg,rightLeg,tail)
  if(robot){
    ball(body,outfit,0,.91,0,.48,.56,.39)
    ball(body,white,0,.89,.30,.34,.40,.12)
    ball(body,white,0,.81,.41,.24,.14,.035)
    box(body,accent,0,1.29,0,.82,.09,.69)
    ball(body,gold,0,1.24,.41,.09)
    ball(head,hair,0,.32,0,.54,.53,.48)
    ball(head,white,0,.25,.29,.46,.42,.24)
    for(const side of [-1,1]){
      ball(head,white,side*.115,.53,.40,.123,.18,.09)
      ball(head,dark,side*.065,.53,.482,.037,.064,.022)
      if(s.id==='doraemon')for(let i=0;i<3;i++){const m=box(head,dark,side*.30,.30-i*.07,.485,.24,.014,.016);m.rotation.z=side*(.20-i*.2)}
    }
    ball(head,red,0,.39,.53,.073)
    box(head,dark,0,.28,.526,.016,.16,.016)
    const smile=part(head,new THREE.TorusGeometry(.22,.015,6,24,Math.PI),dark,0,.24,.49);smile.rotation.z=Math.PI
    if(has('bow')) {ball(head,red,-.33,.76,0,.19,.12,.09);ball(head,red,.33,.76,0,.19,.12,.09);ball(head,red,0,.76,0,.16,.1,.1)}
    for(const arm of [leftArm,rightArm]){ball(arm,outfit,0,-.18,0,.13,.22,.13);ball(arm,white,0,-.38,0,.14)}
    for(const leg of [leftLeg,rightLeg]){ball(leg,outfit,0,-.17,0,.14,.22,.14);ball(leg,white,0,-.40,.08,.20,.105,.23)}
    ball(tail,red,0,0,-.11,.085)
  }else{
    const width=has('stout')?.48:.36
    part(body,new THREE.CylinderGeometry(width,width+.045,.80,12),outfit,0,.94,0)
    part(body,new THREE.CylinderGeometry(width+.03,width-.01,.24,12),has('robe')?outfit:dark,0,.55,0)
    ball(body,skin,0,1.34,0,.14,.13,.14)
    // Face: independent human geometry (not an animal palette swap).
    ball(head,skin,0,.30,0,.44,.46,.39)
    for(const side of [-1,1]){
      const ear=ball(head,skin,side*.42,.25,0,.085,.13,.08)
      if(has('elf')){ear.scale.set(.19,.075,.07);ear.rotation.z=side*.32}
      ball(head,white,side*.16,.32,.351,.105,.115,.042)
      ball(head,iris,side*.16,.32,.389,.067,.09,.027)
      ball(head,dark,side*.16,.32,.412,.039,.061,.016)
      ball(head,white,side*.16-.018,.358,.427,.019)
      const brow=box(head,hair,side*.16,.472,.348,.16,.026,.036);brow.rotation.z=-side*.10
      if(has('earring'))ball(head,gold,side*.49,.13,.03,.05)
    }
    ball(head,skin,0,.22,.39,has('pointnose')?.11:.06,.055,has('pointnose')?.13:.05)
    box(head,material(0x9b6559),0,.09,.35,.13,.019,.025)
    // Crown/back hair plus distinct silhouette and front locks.
    ball(head,hair,0,.54,-.06,.46,.30,.41)
    ball(head,hair,0,.33,-.22,.40,.39,.24)
    if(s.haircut==='spiky'||s.haircut==='longspike'){
      for(let i=0;i<7;i++){const a=(i-3)*.28;cone(head,hair,Math.sin(a)*.40,.73+Math.cos(a)*.08,-.04,.12,.30,-a)}
      for(let i=0;i<3;i++)cone(head,hair,(i-1)*.19,.54,.28,.105,.23,(1-i)*.38,2.5)
    }else if(s.haircut==='swept'||s.haircut==='undercut'){
      for(let i=0;i<4;i++)hairLock(head,hair,-.26+i*.15,.57+(i*.018),.26,.21,-.72)
    }else if(s.haircut==='short'){
      for(let i=0;i<4;i++)hairLock(head,hair,-.26+i*.17,.55,.29,.12,-.25)
    }else{
      for(let i=0;i<5;i++)hairLock(head,hair,-.30+i*.15,.56,.26,.16,i===2?.35:-.20)
    }
    if(['long','longspike','bob'].includes(s.haircut)){
      const length=s.haircut==='bob'?.28:.58
      for(const side of [-1,1]){hairLock(head,hair,side*.34,.20-length*.25,-.08,length,side*.10);hairLock(head,hair,side*.34,.24,.18,length*.55,side*.12)}
      ball(head,hair,0,.04-length*.22,-.29,.36,length,.16)
    }
    if(s.haircut==='twintail')for(const side of [-1,1]){
      ball(head,accent,side*.40,.54,-.05,.085)
      hairLock(head,hair,side*.47,.12,-.13,.49,side*.17)
      hairLock(head,hair,side*.52,-.17,-.15,.22,-side*.12)
    }
    if(s.haircut==='pony'){ball(head,accent,0,.60,-.37,.09);hairLock(head,hair,0,.22,-.45,.49,.1)}
    for(const side of [-1,1]){
      const arm=side<0?leftArm:rightArm,leg=side<0?leftLeg:rightLeg
      part(arm,new THREE.CapsuleGeometry(.115,.23,4,8),outfit,0,-.13,0)
      ball(arm,has('gloves')?dark:skin,0,-.36,0,.11,.12,.11)
      const pants=has('scout')?white:has('idol')||has('skirt')?skin:has('robe')?outfit:accent
      part(leg,new THREE.CapsuleGeometry(.12,.24,4,8),pants,0,-.20,0)
      box(leg,has('idol')?accent:dark,0,-.41,.08,.24,.17,.34)
      if(has('scout')){box(leg,dark,0,-.13,.10,.23,.055,.06);box(leg,dark,0,-.30,.1,.24,.08,.06)}
      if(has('idol'))box(leg,white,0,-.27,0,.23,.11,.23)
    }
    if(has('robe')||has('idol')||has('skirt')){
      const skirt=part(body,new THREE.CylinderGeometry(width*.83,width+.12,has('robe')?.41:.25,12),outfit,0,.48,0)
      if(has('idol')||has('skirt')){skirt.position.y=.60;part(body,new THREE.CylinderGeometry(width+.09,width+.13,.06,12),accent,0,.46,0)}
      for(const side of [-1,1]){const m=box(body,accent,side*.13,1.04,.34,.08,.51,.035);m.rotation.z=side*.42}
    }
    if(has('sash')||has('idol'))part(body,new THREE.CylinderGeometry(width+.06,width+.06,.10,12),accent,0,.82,0)
    if(has('vest'))for(const side of [-1,1]){box(body,accent,side*.19,1.03,.29,.25,.52,.10);box(body,outfit,side*.19,.94,.35,.15,.10,.045)}
    if(has('collar')||has('scarf')||has('cravat')){
      part(body,new THREE.CylinderGeometry(.25,.30,.13,12),accent,0,1.30,0)
      if(has('scarf')||has('cravat'))box(body,accent,.13,1.08,.36,.18,.36,.055)
    }
    if(has('cape')||has('haori')||has('scout')){
      const m=box(body,has('scout')?material(0x3e6148):accent,0,.88,-.39,.76,.86,.075);m.rotation.x=.12
    }
    if(has('scout')){
      for(const side of [-1,1]){const strap=box(body,dark,side*.18,.99,.34,.06,.69,.035);strap.rotation.z=side*.16;box(body,material(0x89939c),side*.41,.64,-.04,.18,.44,.30)}
      box(body,white,0,1.12,.402,.16,.13,.025)
    }
    if(has('band')||has('slantband')||has('neckband')){
      const parent=has('neckband')?body:head,y=has('neckband')?1.32:.52,z=has('neckband')?.24:.36
      const m=box(parent,dark,0,y,z,.79,.13,.09)
      const plate=box(parent,material(0xbfc7ce),0,y,z+.06,.30,.11,.04)
      if(has('slantband')){m.rotation.z=-.22;plate.rotation.z=-.22;m.position.y=.45;plate.position.y=.45}
    }
    if(has('mask'))ball(head,dark,0,.13,.29,.42,.23,.15)
    if(has('whiskers'))for(const side of [-1,1])for(let i=0;i<3;i++){const m=box(head,dark,side*.28,.23-i*.055,.356,.13,.012,.026);m.rotation.z=side*(.18-i*.18)}
    if(has('redmarks'))for(const side of [-1,1])box(head,red,side*.18,.17,.385,.032,.21,.025)
    if(has('mark'))box(head,red,.22,.53,.357,.06,.065,.025)
    if(has('cloud'))for(const x of [-.18,.18]){ball(body,red,x,.98,.35,.15,.09,.045);ball(body,red,x-.07,1.04,.36,.075)}
    if(has('gourd')){ball(tail,accent,0,.15,-.23,.27,.38,.24);ball(tail,accent,0,.52,-.22,.16,.19,.15)}
    if(has('horns'))for(const side of [-1,1])cone(head,white,side*.27,.78,.15,.095,.30,-side*.18)
    if(has('helmet')){ball(head,accent,0,.62,-.05,.48,.25,.42);for(const side of [-1,1])cone(head,white,side*.40,.76,0,.11,.37,-side*.6)}
    if(has('beard'))ball(head,hair,0,-.02,.26,.36,.31,.19)
    if(has('glasses')||has('roundglasses')){for(const side of [-1,1])ring(head,dark,side*.16,.32,.433,.13);box(head,dark,0,.35,.43,.10,.025,.025)}
    if(has('eyepatch')){ball(head,dark,.16,.32,.39,.13,.12,.07);box(head,dark,0,.40,.39,.75,.035,.025)}
    if(has('clips'))for(let i=0;i<3;i++)box(head,white,.30,.47+i*.06,.29,.12,.028,.055)
    if(has('bow')){ball(head,accent,-.26,.68,.14,.15,.10,.07);ball(head,accent,.03,.68,.14,.15,.10,.07);ball(head,white,-.115,.68,.20,.055)}
    if(has('redstreak'))hairLock(head,red,-.20,.62,.30,.18,-.4)
    if(has('tie')){box(body,white,0,1.17,.35,.22,.24,.04);box(body,red,0,1.00,.39,.075,.34,.04)}
    if(has('stripe'))part(body,new THREE.CylinderGeometry(width+.014,width+.014,.16,12),accent,0,.97,0)
    if(has('pearl')||has('brooch')){ball(body,gold,0,1.18,.365,.095);ball(body,accent,0,1.18,.445,.059)}
    if(has('cross')){box(body,gold,0,1.09,.36,.055,.24,.04);box(body,gold,0,1.12,.37,.16,.05,.04)}
    if(has('staff')){box(tail,material(0x805b43),.30,.42,-.14,.045,1.14,.045);ring(tail,gold,.30,1.04,-.14,.12,.035);ball(tail,accent,.30,1.04,-.14,.065)}
    if(has('idol')){ball(rightArm,white,0,-.39,.12,.08,.11,.08);ball(rightArm,accent,0,-.29,.12,.10)}
  }
  // A visible team-color badge keeps identical skins distinguishable.
  ball(body,team,-.24,1.12,.43,.085,.085,.035)
}
