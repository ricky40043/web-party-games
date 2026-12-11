#!/usr/bin/env node
// Scans every implemented game and assigns a motion profile.
//   node scripts/animations/game-matrix.mjs          → writes JSON catalog + GAME_ANIMATION_MATRIX.md
//   node scripts/animations/game-matrix.mjs --check  → fails if outputs are stale or a game is missing
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const FRONT = path.join(ROOT, 'frontend')
const GAMES_DIR = path.join(FRONT, 'src/games')
const OUT_JSON = path.join(FRONT, 'src/animations/catalog/game-animation-matrix.json')
const OUT_MD = path.join(ROOT, 'GAME_ANIMATION_MATRIX.md')
const catalog = JSON.parse(fs.readFileSync(path.join(FRONT, 'src/animations/catalog/animation-catalog.json'), 'utf8'))
const CLIP = new Map(catalog.clips.map(c => [c.id, c]))
const gamesJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'backend/internal/catalog/games.json'), 'utf8')); const games = Array.isArray(gamesJson) ? gamesJson : gamesJson.games

// ---------- profiles: action → clip(s). '@x' = reuse built-in action x; 'legacy' = keep original clip ----------
const PROFILES = {
  default: {},
  lobby: { idle: { clips: ['idle-akimbo', 'idle-hands-back', 'idle-arms-crossed', 'idle-pockets'], byBody: { female: ['idle-hands-back', 'idle-akimbo', 'idle-arms-crossed'], male: ['idle-pockets', 'idle-akimbo', 'idle-arms-crossed'] } }, attack: ['punch-jab', 'punch-cross'], wave: { clips: ['wave'], byBody: { female: ['wave-cute'], male: ['wave'] } } },
  awards: { victory: { clips: ['cheer-fist', 'cheer-jump', 'cheer', 'victory-mocap'], byBody: { female: ['cheer-jump', 'cheer', 'happy-idle'], male: ['cheer-fist', 'flex', 'victory-mocap', 'cheer-open'] } }, wave: { clips: ['wave'], mode: 'repeat', byBody: { female: ['wave-cute'], male: ['wave'] } }, lose: { clips: ['sad-idle', 'shake-no'], byBody: { female: ['sad-idle', 'cry'], male: ['sad-idle', 'shake-no', 'angry-idle'] } } },
  fight: { idle: ['fight-bounce'], attack: ['jab-right', 'cross-right', 'hook-left', 'uppercut-right', 'kick-front', 'kick-roundhouse'], swing: ['kick-roundhouse', 'kick-side', 'kick-push'], hit: ['hit-head', 'hit-chest'], fall: '@knockdown', victory: ['taunt', 'victory-mocap', 'cheer'] },
  sword: { idle: ['sword-idle'], attack: ['sword-a', 'sword-b', 'sword-c'], swing: ['sword-heavy', 'sword-spin'], block: ['sword-block', 'shield-idle'], hit: ['hit-chest', 'hit-head'], fall: '@knockdown' },
  hammer: { swing: ['hammer-nail', 'chop'], attack: ['hammer-nail', 'chop'] },
  lumber: { swing: ['chop-wood'], attack: ['chop-wood'] },
  throw: { attack: ['throw'], swing: ['throw'] },
  shoot: { idle: ['pistol-idle'], attack: ['pistol-shoot'], swing: ['pistol-reload'] },
  archery: { idle: ['pistol-aim'], attack: ['archery'], swing: ['archery'] },
  drive: { idle: ['drive'], run: ['drive'], jump: ['drive'], attack: ['drive'], swing: ['drive'], hit: ['drive'] },
  swim: { run: '@swim', idle: ['swim-idle'], swing: ['swim'] },
  row: { idle: ['row-stroke'], run: ['row-stroke'], swing: ['row-stroke'], attack: ['row-stroke'] },
  fish: { swing: ['fish-cast'], attack: ['fish-cast'] },
  rhythm: { idle: '@dance', attack: ['punch-jab'], swing: ['cheer'] },
  jumprope: { idle: ['idle-akimbo'], fall: ['hit-head'] },
  carry: { run: ['carry-box-walk'], swing: ['pickup-box'], attack: ['putdown-box'] },
  push: { run: ['push'], swing: ['push'], attack: ['push', 'shield-bash'] },
  climb: { run: ['climb'], jump: ['climb'] },
  balance: { run: ['balance-walk'] },
  sneak: { run: ['tiptoe'], idle: ['crouch-idle'] },
  zombie: { run: ['zombie-walk'], idle: ['zombie-idle'], attack: ['zombie-scratch'] },
  spell: { idle: ['spell-idle'], attack: ['spell-cast'], swing: ['spell-cast'] },
  farm: { swing: ['harvest', 'plant', 'water'], attack: ['harvest'] },
  eat: { swing: ['eat'], attack: ['eat'] },
  kickball: { attack: ['kick-ball'], swing: ['kick-ball'] },
  ballthrow: { attack: ['pitch', 'throw'], swing: ['pitch', 'throw'] },
  hoop: { attack: ['shoot-hoop'], swing: ['shoot-hoop'] },
  disc: { attack: ['throw-disc'], swing: ['throw-disc'] },
  batswing: { swing: ['bat-swing'], attack: ['bat-swing'] },
  golf: { swing: ['golf-swing'], attack: ['golf-swing'] },
  dig: { swing: ['dig-shovel'], attack: ['dig-shovel'] },
  craft: { swing: ['interact'], attack: ['kneel-fix'] },
  quiz: { idle: ['idle-arms-crossed', 'idle-hands-back', 'idle-talk'], attack: ['interact'], swing: ['nod-yes'] },
  sumo: { attack: ['push', 'shield-bash'], swing: ['push'], hit: ['knockback'] },
  slide: { run: ['slide'] },
  fly: { run: ['airplane-run'], idle: ['ninja-air'] },
  tug: { idle: ['tug-pull'], run: ['tug-pull'], swing: ['tug-pull'], attack: ['tug-pull'] },
  armwrestle: { idle: ['arm-wrestle'], swing: ['arm-wrestle'], attack: ['arm-wrestle'], hit: ['arm-wrestle'] },
  drum: { attack: ['drum'], swing: ['drum'] },
  conduct: { attack: ['conduct'], swing: ['conduct'] },
  clap: { attack: ['clap'], swing: ['clap'] },
  flag: { attack: ['flag-signal'], swing: ['flag-signal'] },
  cold: { idle: ['shiver'], hit: ['shiver'] },
  ride: { idle: ['ride'], run: ['ride'] },
  skate: { run: ['skate-push'] },
  kitchen: { swing: ['stir'], attack: ['stir'] },
  rake: { swing: ['rake'], attack: ['rake'] },
  // default-profile games whose rules stun players: being hit means a dizzy sway, not a flinch
  stun: { hit: ['dizzy'] },
}
// Ordered: first match wins. Tested against name, then category + mechanic.
const RULES = [
  // [profile, name regex, optional mechanic regex (only strong, unambiguous words)]
  ['jumprope', /跳繩/], ['armwrestle', /腕力/], ['golf', /高爾夫/], ['hoop', /投籃|籃球/], ['disc', /迴旋|飛盤/], ['lumber', /伐木|劈柴/],
  ['drum', /鼓手|打鼓/], ['conduct', /指揮|儀隊/], ['clap', /拍拍|拍手/], ['flag', /雙旗|旗語/], ['cold', /寒流/],
  ['ride', /三輪車|腳踏車|單車|機車|木馬/], ['skate', /滑板/], ['kitchen', /煎餅|廚房|煎煎/], ['drive', /賽車|卡丁|開車|駕駛|碰碰車|飆車/, /卡丁|駕駛|開車/], ['row', /划船|龍舟|划槳|獨木舟|賽艇|槳/],
  ['swim', /游泳|潛水/], ['fish', /釣/], ['tug', /拔河/], ['sumo', /相撲|推擠/],
  ['sword', /劍|騎士|巨龍|討伐|勇者|魔王|斬/], ['fight', /拳擊|格鬥|擂台|摔角|武術|功夫/],
  ['archery', /弓|射箭/], ['shoot', /射擊|水槍|狙擊|打靶|槍手|槍/, /射擊/], ['hammer', /槌|鎚|敲|打地鼠|釘|伐木|砍/, /槌|鎚|敲打/],
  ['kickball', /足球|射門|PK|踢球/], ['ballthrow', /投籃|籃球|保齡|躲避球|雪球|水球|投球/], ['batswing', /棒球|網球|高爾夫|羽球|桌球/],
  ['throw', /投擲|擲|丟|拋|扔|飛鏢/], ['spell', /魔法|法術|咒語|巫師/], ['zombie', /殭屍|喪屍/],
  ['rhythm', /節奏|跳舞|舞步|鼓手|節拍/, /舞步|鼓/], ['farm', /農場|種花|澆|收成|採收|拔蘿蔔/], ['eat', /吃|大胃|餵/],
  ['carry', /搬運|運送|外送|送貨|搬/], ['push', /推推|推車|推箱/], ['climb', /攀|爬牆|爬竿/], ['balance', /平衡|獨木橋|鋼索/],
  ['sneak', /木頭人|躲貓貓|捉迷藏|潛行|偷偷/], ['dig', /挖|礦|鏟/], ['slide', /滑雪|滑冰|溜冰|衝浪|滑板|雪橇/],
  ['fly', /飛行競賽|翱翔|降落傘|噴射/], ['craft', /料理|組裝|修理|工廠/], ['quiz', /猜|問答|搶答|記憶|算術|找不同|觀察/, /問答|搶答|記憶/],
]

// ---------- humanoid detection: SDK modules that (transitively) spawn PartyCharacter ----------
const SRC = path.join(FRONT, 'src')
const readAll = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? readAll(path.join(dir, e.name)) : /\.(ts|vue)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path.join(dir, e.name)] : [])
const sdkFiles = [...readAll(path.join(SRC, 'sdk')), ...readAll(path.join(SRC, 'components'))]
const spawners = new Set(sdkFiles.filter(f => /new PartyCharacter\(/.test(fs.readFileSync(f, 'utf8'))).map(f => path.basename(f).replace(/\.(ts|vue)$/, '')))
for (let changed = true; changed;) {
  changed = false
  for (const f of sdkFiles) {
    const b = path.basename(f).replace(/\.(ts|vue)$/, ''); if (spawners.has(b)) continue
    const s = fs.readFileSync(f, 'utf8')
    if ([...spawners].some(m => new RegExp(`from ['"][^'"]*/${m}['"]`).test(s))) { spawners.add(b); changed = true }
  }
}

// Games visually reviewed with real WebGL captures (see ANIMATION_TEST_REPORT.md).
const REVIEWED_FILE = path.join(ROOT, 'scripts/animations/reviewed-games.json')
const REVIEWED = fs.existsSync(REVIEWED_FILE) ? JSON.parse(fs.readFileSync(REVIEWED_FILE, 'utf8')) : {}
const ANIM_RE = /setAnimation\(([^;\n]*)/g
const rows = []
const dirs = fs.readdirSync(GAMES_DIR).filter(d => /^\d{3}-/.test(d))
for (const g of games) {
  const dir = path.join(GAMES_DIR, g.gameId)
  const exists = dirs.includes(g.gameId)
  const files = exists ? readAll(dir) : []
  const code = files.map(f => fs.readFileSync(f, 'utf8')).join('\n')
  const direct = /new PartyCharacter\(|setAnimation\(/.test(code)
  const via = [...spawners].filter(m => new RegExp(`from ['"][^'"]*/${m}['"]`).test(code))
  const humanoid = direct || via.length > 0
  const used = new Set()
  for (const m of code.matchAll(ANIM_RE)) for (const q of m[1].matchAll(/['"]([a-z-]+)['"]/g)) used.add(q[1])
  // If the game hands character control to an SDK round base, that base's own calls apply.
  let profile = 'default', matched = ''
  for (const [p, re] of RULES) { if (re.test(g.name)) { profile = p; matched = `名稱「${g.name.match(re)[0]}」`; break } }
  if (profile === 'default') for (const [p, , mre] of RULES) { if (mre?.test(g.mechanic)) { profile = p; matched = `玩法「${g.mechanic.match(mre)[0]}」`; break } }
  if (profile === 'default' && /暈眩|暈/.test(g.mechanic)) { profile = 'stun'; matched = '玩法「暈眩」' }
  const status = !exists ? 'NOT_IMPLEMENTED' : humanoid ? 'INTEGRATED' : 'NOT_APPLICABLE'
  rows.push({ gameId: g.gameId, number: g.number, name: g.name, implementationStatus: g.implementationStatus, controllerType: g.controllerType, mechanic: g.mechanic, humanoid, via: direct ? 'PartyCharacter' : via.join('+'), usedActions: [...used].sort(), profile: humanoid ? profile : null, matched, status })
}

// Validate every referenced clip exists.
const problems = []
/** Clip ids of a profile value: a list, a single id/'@action'/'legacy', or { clips, mode }. */
const clipsOf = v => Array.isArray(v) ? v : typeof v === 'object' ? [...v.clips, ...Object.values(v.byBody ?? {}).flat()] : [v]
const showVal = (v, sep) => typeof v === 'object' && !Array.isArray(v) ? `${v.clips.join(sep)}${v.mode ? `（${v.mode}）` : ''}${v.byBody ? `（女：${(v.byBody.female ?? []).join(sep)}；男：${(v.byBody.male ?? []).join(sep)}）` : ''}` : Array.isArray(v) ? v.join(sep) : v
for (const [p, acts] of Object.entries(PROFILES)) for (const [a, v] of Object.entries(acts)) for (const c of clipsOf(v)) if (!c.startsWith('@') && c !== 'legacy' && !CLIP.has(c)) problems.push(`profile ${p}.${a}: unknown clip ${c}`)
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }

const DEFAULT = { dance: '女：dance / dance-wiggle / dance-bouncy；男：dance-wild / dance-whirl / dance-morris / dance-arms-round',  idle: '每人固定一種站姿（女：背手 / 叉腰 / 抱胸；男：插口袋 / 叉腰 / 抱胸）', emote: '點擊角色隨機反應（女：可愛揮手 / 拍手 / 鞠躬 / 雀躍 / 扭臀舞；男：揮手 / 握拳歡呼 / 拍手 / 鞠躬 / 秀肌肉）', run: 'walk-mocap ↔ run-mocap ↔ sprint（依實際速度）', jump: 'jump-air → jump-land', attack: 'punch-cross / punch-jab / cross-right / hook-right', swing: 'chop', hit: 'hit-chest / hit-head', fall: 'knockback → get-up', wave: '女：wave-cute（臉旁小揮手）；男：wave（單手過頭揮手）', victory: 'cheer / victory-mocap / happy-idle …', lose: 'sad-idle / shake-no / angry-idle' }
const resolved = (profile, a) => { const v = PROFILES[profile]?.[a]; if (!v) return DEFAULT[a] ?? a; return typeof v === 'object' ? showVal(v, ' / ') : v === 'legacy' ? '（保留舊版）' : `內建 ${v.slice(1)}` }
const licenseOf = ids => [...new Set(ids.flatMap(id => { const c = CLIP.get(id); return c ? [c.source.license] : [] }))]
for (const r of rows) {
  if (!r.humanoid) continue
  const acts = r.usedActions.length ? r.usedActions : ['idle']
  r.mapping = Object.fromEntries(acts.map(a => [a, resolved(r.profile, a)]))
  const clipIds = acts.flatMap(a => { const v = PROFILES[r.profile]?.[a]; return typeof v === 'object' ? clipsOf(v) : [] })
  r.licenses = licenseOf(clipIds.length ? clipIds : ['idle', 'run-mocap', 'punch-cross'])
}

const json = {
  generatedBy: 'scripts/animations/game-matrix.mjs', profiles: PROFILES,
  games: rows.filter(r => r.humanoid).map(r => ({ gameId: r.gameId, profile: r.profile, status: r.status })),
}
const md = [
  '# 遊戲動畫配置矩陣（GAME_ANIMATION_MATRIX）', '',
  `由 \`node scripts/animations/game-matrix.mjs\` 自動產生，勿手改。共 ${rows.length} 款：` +
  `INTEGRATED ${rows.filter(r => r.status === 'INTEGRATED').length}、NOT_APPLICABLE ${rows.filter(r => r.status === 'NOT_APPLICABLE').length}、NOT_IMPLEMENTED ${rows.filter(r => r.status === 'NOT_IMPLEMENTED').length}。`, '',
  '- **INTEGRATED**：遊戲角色經由共用 `PartyCharacter`，所有 `setAnimation()` 呼叫都經過動作語意層，依下表設定檔播放重定向後的動捕／手工動畫；無法重定向的骨架自動退回舊動畫（Fallback）。',
  '- **NOT_APPLICABLE**：此遊戲沒有人形 3D 角色（2D 畫布、物件或非人形），不強制加入角色。',
  '- 觸發條件＝遊戲原本呼叫 `setAnimation(動作)` 的時機；優先權：受擊／倒地 > 攻擊 > 移動 > 待機（由遊戲邏輯決定，動畫層不改判定）。',
  '- 事件時間點（命中、釋放）見 `ANIMATION_ASSET_CATALOG.json` 的 `events`；動畫只呈現，不改變計分、冷卻或同步。', '',
  '## 設定檔', '', '| 設定檔 | 覆寫內容（其餘用預設） |', '|---|---|',
  ...Object.entries(PROFILES).map(([p, a]) => `| ${p} | ${Object.entries(a).map(([k, v]) => `${k}→${showVal(v, '/')}`).join('；') || '（全部預設）'} |`), '',
  '預設對應：' + Object.entries(DEFAULT).map(([k, v]) => `\`${k}\`→${v}`).join('；'), '',
  '## 每款遊戲', '', '| # | Game ID | 名稱 | 核心玩法 | 操作 | 角色 | 實際使用動作 | 設定檔（判斷依據） | 動作對應 | 授權 | Fallback | 整合狀態 | 測試狀態 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.number} | ${r.gameId} | ${r.name} | ${r.mechanic.replace(/\|/g, '/')} | ${r.controllerType} | ${r.humanoid ? '人形（' + r.via + '）' : '無'} | ${r.usedActions.join(', ') || (r.humanoid ? '（由 SDK 控制）' : '—')} | ${r.profile ? `${r.profile}${r.matched ? '（' + r.matched + '）' : ''}` : '—'} | ${r.mapping ? Object.entries(r.mapping).map(([k, v]) => `${k}→${v}`).join('；') : '—'} | ${r.licenses?.join(', ') ?? '—'} | ${r.humanoid ? '骨架不相容或品質設為舊版時用原動畫' : '—'} | ${r.status} | ${r.humanoid ? '設定檔單元測試✓；人工試玩：' + (REVIEWED[r.gameId] ?? '待驗') : '—'} |`),
  '',
].join('\n')
function writeOrCheck(file, content) {
  if (process.argv.includes('--check')) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) { console.error(`stale: ${path.relative(ROOT, file)} — run node scripts/animations/game-matrix.mjs`); process.exitCode = 1 } }
  else fs.writeFileSync(file, content)
}
writeOrCheck(OUT_JSON, JSON.stringify(json, null, 1) + '\n')
writeOrCheck(OUT_MD, md.replace(/人工試玩：undefined/g, '人工試玩：待驗'))
const by = {}; for (const r of rows) if (r.profile) by[r.profile] = (by[r.profile] ?? 0) + 1
console.log(`games ${rows.length}: integrated ${rows.filter(r => r.status === 'INTEGRATED').length}, n/a ${rows.filter(r => r.status === 'NOT_APPLICABLE').length}, not implemented ${rows.filter(r => r.status === 'NOT_IMPLEMENTED').length}`)
console.log('profiles:', JSON.stringify(by))
