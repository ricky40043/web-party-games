#!/usr/bin/env node
// Regenerates ANIMATION_ASSET_CATALOG.json and ANIMATION_CREDITS.md from the converter output.
import fs from 'node:fs'
import path from 'node:path'
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/src/animations/catalog/animation-catalog.json'), 'utf8'))
const recipes = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/tools/animations/clips.json'), 'utf8'))
const matrix = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/src/animations/catalog/game-animation-matrix.json'), 'utf8'))
// Which games may use each clip (through their profile or the defaults).
const usedBy = new Map()
const defaults = ['idle','idle-sway','walk-mocap','run-mocap','sprint','jump-air','jump-land','punch-cross','punch-jab','cross-right','hook-right','chop','hit-chest','hit-head','knockback','get-up','wave-idle','wave','cheer','victory-mocap','happy-idle','victory-mocap-2','proud-idle','dance','sad-idle','shake-no','angry-idle']
for (const g of matrix.games) {
  const prof = matrix.profiles[g.profile] ?? {}
  const ids = new Set([...defaults, ...Object.values(prof).flatMap(v => Array.isArray(v) ? v : [])])
  for (const id of ids) { if (!usedBy.has(id)) usedBy.set(id, []); usedBy.get(id).push(g.gameId) }
}
const clips = cat.clips.map(c => ({
  animationId: c.id, name: c.name, category: c.category, pack: c.pack, loop: c.loop, duration: c.duration, fps: c.fps, frames: c.frames,
  locomotionSpeedHipHeightsPerSec: c.speed, events: c.events,
  sourceFile: c.source.file, sourceTake: c.source.take, sourceUrl: c.source.url, author: c.source.author, license: c.source.license, licenseUrl: c.source.licenseUrl,
  sourceSha256: c.source.sha256, convertedSha256: c.convertedSha256, motionCapture: c.source.mocap, modifications: c.modifications,
  supportedSkeletons: ['VRM 0.x / 1.0 (VRoid J_Bip)', 'Mixamo-style', 'Unreal/Quaternius', 'Rigify-lite (project)', 'MMD/CATS-named VRM', 'BVH (ACCAD, 100STYLE)'],
  usedByGames: usedBy.get(c.id)?.length ?? 0, notes: c.notes,
}))
const summary = { total: clips.length, motionCapture: clips.filter(c => c.motionCapture).length, handKeyed: clips.filter(c => !c.motionCapture).length,
  byLicense: Object.fromEntries([...new Set(clips.map(c => c.license))].map(l => [l, clips.filter(c => c.license === l).length])) }
fs.writeFileSync(path.join(ROOT, 'ANIMATION_ASSET_CATALOG.json'), JSON.stringify({ generatedBy: 'scripts/animations/write-docs.mjs', summary, rejected: recipes.rejected ?? [], clips }, null, 1) + '\n')
const bySrc = new Map()
for (const c of clips) { const k = c.author + '|' + c.sourceUrl; if (!bySrc.has(k)) bySrc.set(k, []); bySrc.get(k).push(c) }
const md = ['# 角色動畫素材授權（ANIMATION_CREDITS）', '',
  `共 ${summary.total} 段動畫：真人動作捕捉 ${summary.motionCapture} 段、手工動畫 ${summary.handKeyed} 段。遊戲內可在首頁「素材與授權」或主持端齒輪選單「動作素材授權」（/credits）查看。`, '',
  '**修改聲明**：所有動畫皆經本專案修改——重定向至標準人形骨架與各角色骨架、重新取樣為 30 FPS、移除根位移（原地化）、接地校正，部分裁切片段、擷取並混合循環接縫、修補動捕跳點。原作者未對本專案背書。', '',
  ...[...bySrc.values()].flatMap(list => { const c = list[0]; return [`## ${c.author}`, '', `- 來源：${c.sourceUrl}`, `- 授權：${c.license}（${c.licenseUrl}）`, `- 類型：${c.motionCapture ? '真人動作捕捉' : '手工動畫'}`, ...(c.license === 'CMU-free' ? ['- 授權原文：CMU 表示「This data is free for use in research and commercial projects worldwide.」；BVH 轉檔者 B. Hahne 聲明不另加限制。', '- 致謝：The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'] : []), `- 使用 ${list.length} 段：${list.map(x => `${x.name}（${x.animationId}，${x.sourceTake ?? x.sourceFile}）`).join('、')}`, ''] }),
  '## 未收錄／去重', '', ...(recipes.rejected ?? []).map(r => `- ${r.source} ${r.take}：${r.reason}`), '',
  '> CC BY 3.0：https://creativecommons.org/licenses/by/3.0/ ・ CC BY 4.0：https://creativecommons.org/licenses/by/4.0/ ・ CC0 1.0：https://creativecommons.org/publicdomain/zero/1.0/', '']
fs.writeFileSync(path.join(ROOT, 'ANIMATION_CREDITS.md'), md.join('\n'))
console.log(summary)
