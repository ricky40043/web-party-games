// Disposable QA checkout ONLY. Never publish unreviewed source as approved on main.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
if(process.env.GITHUB_ACTIONS!=='true'&&process.env.PARTY_DISPOSABLE_CHECKOUT!=='yes')throw Error('requires disposable checkout')
const dir=path.resolve(process.argv[2]||'artifacts/anime150')
const r=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8')),rows=r.accepted
if(r.state!=='converted'||rows.length!==150||new Set(rows.map(x=>x.id)).size!==150||new Set(rows.map(x=>x.sha256)).size!==150)throw Error('150 independent models required')
const catalog=Object.fromEntries(rows.map(x=>[x.id,{emoji:'✨',label:x.name,series:x.group}]))
const manifest=Object.fromEntries(rows.map(x=>[x.id,{file:x.id+'.glb',front:x.front,portrait:x.id+'.webp'}]))
for(const x of rows){
 const name=x.id+'.glb',src=path.join(dir,'models',name)
 if(createHash('sha256').update(fs.readFileSync(src)).digest('hex')!==x.sha256)throw Error('hash mismatch '+x.id)
 fs.copyFileSync(src,'frontend/public/character-models/'+name)
}
const playerPath='frontend/src/players.ts',player=fs.readFileSync(playerPath,'utf8')
const start=player.indexOf('export const CHARACTERS:'),end=player.indexOf('export const characterGroup')
if(start<0||end<start)throw Error('player anchors')
fs.writeFileSync(playerPath,player.slice(0,start).replace("import { ANIME_CHARACTERS } from './anime-characters'\n",'')+'export const CHARACTERS: Record<string, { emoji: string; label: string; series?: string; swatch?: string }> = '+JSON.stringify(catalog,null,2)+'\nexport const CHARACTER_GROUPS = [...new Set(Object.values(CHARACTERS).map(c => c.series!))]\n'+player.slice(end))
const manifestPath='frontend/src/sdk/three/approved-character-models.ts',m=fs.readFileSync(manifestPath,'utf8'),offset=m.indexOf('export const APPROVED_CHARACTER_MODELS')
if(offset<0)throw Error('manifest anchor')
fs.writeFileSync(manifestPath,m.slice(0,offset)+'// Unreviewed candidate overlay only.\nexport const APPROVED_CHARACTER_MODELS: Readonly<Record<string, ApprovedCharacterModel>> = '+JSON.stringify(manifest,null,2)+'\n')
const goPath='backend/internal/room/room.go',go=fs.readFileSync(goPath,'utf8'),a=go.indexOf('var Characters ='),b=go.indexOf('// Player 玩家')
if(a<0||b<a)throw Error('Go anchors')
fs.writeFileSync(goPath,go.slice(0,a)+'var Characters = []string{'+rows.map(x=>JSON.stringify(x.id)).join(',')+'}\n\nvar CharacterNames = map[string]string{\n'+rows.map(x=>'\t'+JSON.stringify(x.id)+': '+JSON.stringify(x.name)+',').join('\n')+'\n}\n\n'+go.slice(b))
console.log('Candidate roster: 150 actual GLBs; frontend/backend IDs match. NOT production.')
