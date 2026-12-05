import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { defaultOutput, gamesInCatalog, inspectMedia, manifestPath, root } from './media-inventory.mjs'

const source = resolve(process.argv[2] || join(root, 'frontend/test-results/expansion-cover-media'))
const games = gamesInCatalog().filter(game => game.number >= 113 && game.number <= 295)
if (games.length !== 183 || games.some((game,i) => game.number !== 113+i)) throw new Error('Expected exactly games 113–295')
const report = JSON.parse(readFileSync(join(source,'capture-report.json'),'utf8'))
const revision = execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
if(report.revision !== revision || report.captured !== 183 || report.expected !== 183 || report.failures.length) throw new Error('Incomplete or stale capture report')
const items = games.map(game => inspectMedia(game,source))
for(const item of items){
  if(!item.hasCover || item.cover.sourceRevision !== revision || item.cover.captureMode !== 'playwright-real-game-frame') throw new Error('Invalid cover: '+item.game.gameId)
  if(!existsSync(item.files.coverProof)) throw new Error('Missing cover proof: '+item.game.gameId)
}
mkdirSync(join(defaultOutput,'covers'),{recursive:true})
mkdirSync(join(defaultOutput,'recordings'),{recursive:true})
for(const item of items){
  const id=item.game.gameId
  copyFileSync(item.files.cover,join(defaultOutput,'covers',id+'.jpg'))
  copyFileSync(item.files.coverProof,join(defaultOutput,'recordings',id+'.cover.json'))
}
execFileSync(process.execPath,[join(root,'scripts/gen-game-media.mjs')],{cwd:root,stdio:'inherit'})
const manifest = JSON.parse(readFileSync(manifestPath,'utf8'))
if(games.some(game=>!manifest[game.gameId]?.cover)) throw new Error('Manifest missing an expansion cover')
console.log('Installed 183 verified game covers; existing preview files were not touched.')
