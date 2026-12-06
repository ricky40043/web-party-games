// Only candidate branch; append to verified first batch without changing legacy.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const report=JSON.parse(fs.readFileSync('artifacts/vroid-seventh-batch/report.json','utf8')),rows=report.accepted
if(!rows.length||rows.length!==15)throw Error('no actual assets or over target')
const base=p=>execFileSync('git',['show','HEAD:'+p],{encoding:'utf8'})
const dp='frontend/src/downloaded-vroid.ts',d=base(dp),start=d.indexOf(' = [')+3,prior=JSON.parse(d.slice(start))
if(prior.length!==85)throw Error('expected 85 existing characters')
const newRows=rows.map(x=>({id:x.id,label:x.name,series:x.collection,emoji:'✨'}))
const all=[...prior,...newRows];if(new Set(all.map(x=>x.id)).size!==all.length)throw Error('duplicate ID')
fs.writeFileSync(dp,d.slice(0,start)+JSON.stringify(all,null,2)+'\n')
const mp='frontend/src/sdk/three/playable-character-models.ts',m=base(mp),i=m.indexOf(' = {',m.indexOf('export const TRIAL_CHARACTER_MODELS'))+3,j=m.indexOf('\nexport const PLAYABLE_CHARACTER_MODELS',i)
const manifest=JSON.parse(m.slice(i,j));for(const x of rows)manifest[x.id]={file:x.id+'.glb',front:x.front,portrait:x.id+'.webp'}
fs.writeFileSync(mp,m.slice(0,i)+JSON.stringify(manifest,null,2)+m.slice(j))
const pp='frontend/src/players.ts',p=base(pp)
fs.writeFileSync(pp,p.replace("['VRoid 新角色', '原創動物',","[...new Set(DOWNLOADED_VROID.map(c=>c.series)), '原創動物',"))
const gp='backend/internal/room/room.go',g=base(gp),a=g.indexOf('var Characters = []string{'),b=g.indexOf('}',a)
fs.writeFileSync(gp,(g.slice(0,b)+','+rows.map(x=>JSON.stringify(x.id)).join(',')+g.slice(b)).replace('var CharacterNames = map[string]string{','var CharacterNames = map[string]string{\n'+rows.map(x=>'\t'+JSON.stringify(x.id)+': '+JSON.stringify(x.name)+',').join('\n')))
const tests=[['frontend/src/sdk/character-portraits.test.ts','expect(newIds).toHaveLength(85)','expect(newIds).toHaveLength('+all.length+')'],['frontend/src/sdk/three/characters.test.ts','expect(charKeys.length).toBe(233)','expect(charKeys.length).toBe('+(148+all.length)+')'],['backend/internal/room/room_test.go','len(Characters) != 233','len(Characters) != '+(148+all.length)]]
for(const [p,a,b] of tests){let v=base(p);if(!v.includes(a))throw Error('test anchor '+p);v=v.replace(a,b);if(p.endsWith('.go'))v=v.replace('233 個唯一角色',(148+all.length)+' 個唯一角色');fs.writeFileSync(p,v)}
console.log('ACTUAL ROSTER '+all.length+' new trial, '+(148+all.length)+' total')
