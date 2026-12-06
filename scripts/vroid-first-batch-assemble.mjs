import fs from 'node:fs'
const report=JSON.parse(fs.readFileSync('artifacts/vroid-first-batch/report.json','utf8')), rows=report.accepted
if(!rows.length)throw Error('no real assets')
const json=JSON.stringify(rows.map(x=>({id:x.id,label:x.name,series:'VRoid 新角色',emoji:'✨'})),null,2)
fs.writeFileSync('frontend/src/downloaded-vroid.ts','// Generated from actual CC0 downloads; candidate batch, not 150.\nexport const DOWNLOADED_VROID = '+json+'\n')
const mp='frontend/src/sdk/three/approved-character-models.ts',m=fs.readFileSync(mp,'utf8'),i=m.indexOf('export const APPROVED_CHARACTER_MODELS'),j=m.indexOf(' = {',i)
if(i<0||j<0)throw Error('manifest anchors')
const legacy=JSON.parse(m.slice(j+3))
for(const x of rows)legacy[x.id]={file:x.id+'.glb',front:'-Z',portrait:x.id+'.webp'}
fs.writeFileSync(mp,m.slice(0,j+3)+JSON.stringify(legacy,null,2)+'\n')
const pp='frontend/src/players.ts',p=fs.readFileSync(pp,'utf8')
if(!p.includes('export const CHARACTER_GROUPS ='))throw Error('roster anchor')
fs.writeFileSync(pp,"import { DOWNLOADED_VROID } from './downloaded-vroid'\n"+p.replace("export const CHARACTER_GROUPS = ['原創動物',", "for (const c of DOWNLOADED_VROID) CHARACTERS[c.id] = { emoji: c.emoji, label: c.label, series: c.series }\nexport const CHARACTER_GROUPS = ['VRoid 新角色', '原創動物',"))
const gp='backend/internal/room/room.go',g=fs.readFileSync(gp,'utf8')
const gs=g.indexOf('var Characters = []string{'),ge=g.indexOf('}',gs),gn=g.indexOf('var CharacterNames = map[string]string{')
if(gs<0||ge<0||gn<0)throw Error('backend anchors')
const changed=g.slice(0,ge)+','+rows.map(x=>JSON.stringify(x.id)).join(',')+g.slice(ge)
fs.writeFileSync(gp,changed.replace('var CharacterNames = map[string]string{','var CharacterNames = map[string]string{\n'+rows.map(x=>'\t'+JSON.stringify(x.id)+': '+JSON.stringify(x.name)+',').join('\n')))
console.log('Candidate roster adds '+rows.length+' real assets; legacy retained')
