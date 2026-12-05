// Original synthetic rig, no third-party assets. Test only.
import {writeFileSync} from 'node:fs'
const chunks=[], views=[], accessors=[]
let offset=0
function accessor(array,type,componentType,count,min,max){
 const b=Buffer.from(array.buffer,array.byteOffset,array.byteLength)
 const pad=(4-b.length%4)%4
 const index=views.length;views.push({buffer:0,byteOffset:offset,byteLength:b.length})
 chunks.push(b,Buffer.alloc(pad));offset+=b.length+pad
 const i=accessors.length;accessors.push({bufferView:index,componentType,count,type,...(min?{min,max}:{})});return i
}
const f=(a,t,n,min,max)=>accessor(new Float32Array(a),t,5126,n,min,max)
const positions=f([-.35,0,0,.35,0,0,-.35,1,0,.35,1,0,-.35,2,0,.35,2,0],'VEC3',6,[-.35,0,0],[.35,2,0])
const joints=accessor(new Uint16Array([0,0,0,0,0,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0]),'VEC4',5123,6)
const weights=f(Array.from({length:6},()=>[1,0,0,0]).flat(),'VEC4',6)
const indices=accessor(new Uint16Array([0,1,2,1,3,2,2,3,4,3,5,4]),'SCALAR',5123,12)
const ibm=f([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1,1,0,0,0,0,1,0,0,0,0,1,0,0,-1,0,1],'MAT4',2)
const times=f([0,.5,1],'SCALAR',3,[0],[1])
const q=a=>[0,0,Math.sin(a/2),Math.cos(a/2)]
const animations=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose'].map(name=>{
 const angles=name==='fall'?[0,.4,.9]:name==='idle'?[0,0,0]:[0,.75,0]
 const output=f(angles.flatMap(q),'VEC4',3)
 return {name,samplers:[{input:times,output,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:2,path:'rotation'}}]}
})
const g={asset:{version:'2.0',generator:'original synthetic QA fixture'},scene:0,scenes:[{nodes:[0,1]}],nodes:[{mesh:0,skin:0},{name:'root',children:[2]},{name:'arm',translation:[0,1,0]}],skins:[{joints:[1,2],inverseBindMatrices:ibm,skeleton:1}],meshes:[{primitives:[{attributes:{POSITION:positions,JOINTS_0:joints,WEIGHTS_0:weights},indices,material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.2,.8,.4,1],metallicFactor:0,roughnessFactor:1}}],animations,buffers:[{byteLength:offset}],bufferViews:views,accessors}
let json=Buffer.from(JSON.stringify(g));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
const bin=Buffer.concat(chunks)
const h=Buffer.alloc(12);h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(12+8+json.length+8+bin.length,8)
function chunk(b,t){const h=Buffer.alloc(8);h.writeUInt32LE(b.length);h.writeUInt32LE(t,4);return Buffer.concat([h,b])}
writeFileSync(process.argv[2]||'qa-fixture.glb',Buffer.concat([h,chunk(json,0x4e4f534a),chunk(bin,0x004e4942)]))
