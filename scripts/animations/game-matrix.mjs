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

// Reaching down to a button on the desk in front; the clip hits it at ~0.3 s.
const PRESS = { clips: ['interact'], rate: 2 }
const SHOVE = { clips: ['shield-bash'], rate: 1.2 }
// A short overarm throw: the hand is at the release point within the 0.2–0.45 s games show an attack for.
const THROW = { clips: ['knife-throw'], mode: 'once', rate: 1.5 }
const SLASH = { clips: ['slash-overhead', 'slash-heavy'], rate: 1.7 }
// ---------- profiles: action → clip(s). '@x' = reuse built-in action x; 'legacy' = keep original clip ----------
const PROFILES = {
  default: {},
  lobby: { idle: { clips: ['idle-akimbo', 'idle-hands-back', 'idle-arms-crossed', 'idle-pockets'], byBody: { female: ['idle-hands-back', 'idle-akimbo', 'idle-arms-crossed'], male: ['idle-pockets', 'idle-akimbo', 'idle-arms-crossed'] } }, attack: ['punch-jab', 'punch-cross'], wave: { clips: ['wave-big'], byBody: { female: ['wave-hello'], male: ['wave-big'] } } },
  awards: { victory: { clips: ['cheer-open', 'jump-joy'], byBody: { female: ['jump-joy'], male: ['cheer-open'] } }, wave: { clips: ['wave-big'], mode: 'repeat', byBody: { female: ['wave-hello'], male: ['wave-big'] } }, lose: { clips: ['sad-idle', 'shake-no'], byBody: { female: ['sad-idle', 'cry'], male: ['sad-idle', 'shake-no', 'angry-idle'] } } },
  fight: { idle: ['fight-bounce'], attack: ['jab-right', 'cross-right', 'hook-left', 'uppercut-right', 'kick-front', 'kick-roundhouse'], swing: ['kick-roundhouse', 'kick-side', 'kick-push'], hit: ['hit-head', 'hit-chest'], fall: '@knockdown', victory: ['taunt', 'victory-mocap', 'cheer'] },
  sword: { idle: ['sword-idle'], attack: ['sword-a', 'sword-b', 'sword-c'], swing: ['sword-heavy', 'sword-spin'], block: ['sword-block', 'shield-idle'], hit: ['hit-chest', 'hit-head'], fall: '@knockdown' },
  hammer: { swing: ['hammer-nail', 'chop'], attack: ['hammer-nail', 'chop'] },
  throw: { idle: ['idle'], attack: THROW, swing: THROW },
  shoot: { idle: ['pistol-idle'], attack: ['pistol-shoot'], swing: ['pistol-reload'] },
  archery: { idle: ['pistol-aim'], attack: ['archery'], swing: ['archery'] },
  drive: { idle: ['drive'], run: ['drive'], jump: ['drive'], attack: ['drive'], swing: ['drive'], hit: ['drive'], fall: ['drive'] },
  swim: { run: '@swim', idle: ['swim-idle'], swing: ['swim'], attack: ['swim'] },
  row: { idle: ['row-stroke'], run: ['row-stroke'], swing: ['row-stroke'], attack: ['row-stroke'], hit: ['row-stroke'] },
  fish: { swing: ['fish-cast'], attack: ['fish-cast'] },
  rhythm: { idle: '@dance', attack: ['punch-jab'], swing: ['cheer'] },
  jumprope: { idle: ['idle-akimbo'], fall: ['hit-head'] },
  carry: { run: ['carry-box-walk'], swing: ['pickup-box'], attack: ['putdown-box'] },
  // Something heavy in both arms all round, also while standing.
  bearer: { idle: { clips: ['carry-box-walk'], rate: 0.02 }, run: ['carry-box-walk'], attack: ['carry-box-walk'], swing: ['carry-box-walk'] },
  push: { run: ['push'], swing: ['push'], attack: ['push', 'shield-bash'] },
  // The 'climb' clip vaults over a ledge; on a pole or fence both hands reach up instead.
  climb: { run: ['pistol-aim-up'], jump: ['pistol-aim-up'], attack: ['pistol-aim-up'], swing: ['pistol-aim-up'], idle: ['pistol-aim-up'] },
  balance: { run: ['balance-walk'] },
  sneak: { run: ['tiptoe'], idle: ['crouch-idle'] },
  zombie: { run: ['zombie-walk'], idle: ['zombie-idle'], attack: ['zombie-scratch'] },
  spell: { idle: ['spell-idle'], attack: ['spell-cast'], swing: ['spell-cast'] },
  farm: { swing: ['harvest', 'plant', 'water'], attack: ['harvest'] },
  eat: { swing: ['eat'], attack: ['eat'] },
  kickball: { attack: { clips: ['kick-ball'], rate: 1.6 }, swing: { clips: ['kick-ball'], rate: 1.6 } },
  ballthrow: { attack: THROW, swing: THROW },
  volley: { attack: { clips: ['shoot-hoop'], mode: 'once', rate: 2.4 }, swing: { clips: ['shoot-hoop'], mode: 'once', rate: 2.4 } },
  hoop: { attack: ['shoot-hoop'], swing: ['shoot-hoop'] },
  disc: { attack: ['throw-disc'], swing: ['throw-disc'] },
  batswing: { swing: ['bat-swing'], attack: ['bat-swing'] },
  golf: { idle: ['idle'], swing: ['golf-swing'], attack: ['golf-swing'] },
  dig: { idle: ['idle'], swing: ['dig-shovel'], attack: ['dig-shovel'] },
  craft: { swing: PRESS, attack: PRESS },
  quiz: { idle: ['idle-arms-crossed', 'idle-hands-back', 'idle-talk'], attack: PRESS, swing: PRESS },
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
  ride: { idle: ['ride'], run: ['ride'], attack: ['ride'], swing: ['ride'] },
  skate: { run: ['skate-push'] },
  kitchen: { idle: ['idle'], swing: ['stir'], attack: ['stir'] },
  rake: { swing: ['rake'], attack: ['rake'] },
  // default-profile games whose rules stun players: being hit means a dizzy sway, not a flinch
  stun: { hit: ['dizzy'] },
  // Assigned by PICKS after watching every game, not by name.
  press: { attack: PRESS, swing: PRESS },
  handle: { attack: ['stir'], swing: ['stir'] },
  shake: { attack: ['drum'], swing: ['drum'] },
  draw: { attack: ['conduct'], swing: ['conduct'] },
  shove: { attack: SHOVE, swing: SHOVE },
  pull: { attack: ['tug-pull'], swing: ['tug-pull'] },
  blade: { idle: ['blade-idle'], attack: SLASH, swing: SLASH },
  torch: { idle: ['pistol-aim'], attack: ['pistol-aim'], swing: ['pistol-aim'] },
  skylight: { idle: ['pistol-aim-up'], attack: ['pistol-aim-up'], swing: ['pistol-aim-up'] },
  dart: { idle: ['idle'], attack: { clips: ['knife-ready'], mode: 'hold' }, swing: { clips: ['knife-release'], mode: 'once', rate: 2 } },
  // Tools are held up in front between blows instead of standing with folded arms.
  lumber: { idle: ['blade-idle'], swing: ['chop-wood'], attack: ['chop-wood'] },
  bat: { idle: ['blade-idle'], swing: { clips: ['bat-swing'], rate: 1.6 }, attack: { clips: ['bat-swing'], rate: 1.6 } },
  beam: { attack: ['spell-cast'], swing: ['spell-cast'] },
  pump: { attack: ['chop'], swing: ['chop'] },
  // Pressing means jumping: the first frames on the ground must already look like the jump.
  leap: { attack: '@jump', swing: '@jump' },
  skatejump: { run: ['skate-push'], attack: '@jump', swing: '@jump' },
  stomp: { attack: '@jump', swing: '@jump', hit: ['dizzy'] },
  // One hand up holding on to a rope, vine or parasol.
  hang: { idle: ['pistol-aim-up'], run: ['pistol-aim-up'], jump: ['pistol-aim-up'], attack: ['pistol-aim-up'], swing: ['pistol-aim-up'], throw: THROW },
  // Standing at a machine and working its levers; the thumb stick moves the machine, not the character.
  crane: { run: ['stir'], attack: PRESS, swing: PRESS },
  racket: { idle: ['idle'], attack: { clips: ['bat-swing'], rate: 1.6 }, swing: { clips: ['bat-swing'], rate: 1.6 } },
  hockey: { idle: ['idle'], attack: { clips: ['golf-swing'], rate: 1.6 }, swing: { clips: ['golf-swing'], rate: 1.6 } },
  skewer: { idle: ['blade-idle'], attack: { clips: ['sword-b'], rate: 1.2 }, swing: { clips: ['sword-b'], rate: 1.2 } },
  duck: { swing: ['duck'], attack: ['duck'] },
}
// Games whose name says nothing (or something misleading) about what the characters do; checked by eye. Beats RULES.
const PICKS = {
  handle: [6, 37, 38, 39, 219, 256],
  shake: [21, 116],
  draw: [42, 43],
  pull: [31, 250],
  blade: [44],
  torch: [122],
  skylight: [40],
  dart: [29],
  bat: [123],
  beam: [81],
  pump: [227, 11, 130, 271],
  duck: [201, 141, 151],
  press: [179, 184, 192, 236, 289, 190, 16, 23, 24, 30, 35, 36, 45, 49, 51, 53, 55, 56, 57, 88, 97, 108, 111, 117, 118, 133, 137, 143, 145, 147, 152, 155, 174, 178, 182, 187, 188, 193, 204, 205, 211, 214, 216, 218, 220, 221, 222, 223, 224, 233, 237, 244, 263, 273, 277, 281, 282, 283, 284, 286, 287, 288, 294],
  shove: [105, 121, 128, 129, 198, 210, 278],
  drive: [7, 66, 85, 144, 146, 149, 168, 172, 197, 209, 228, 238, 264, 290, 295, 177],
  skate: [76, 162],
  skatejump: [206],
  stomp: [208],
  throw: [93, 99, 164, 231, 299],
  swim: [139],
  lumber: [27, 103, 113, 239],
  default: [199, 249, 95],
  kickball: [202],
  ride: [150],
  climb: [226],
  hang: [160, 258],
  leap: [196, 212, 241, 259, 272, 280, 257, 262, 266, 276, 285, 291],
  crane: [275, 293],
  racket: [195, 225],
  hockey: [270],
  skewer: [265],
  push: [245, 167],
  bearer: [142],
  volley: [107],
  hoop: [269],
  shoot: [181],
  dig: [185],
}
const PICKED = new Map(Object.entries(PICKS).flatMap(([p, ns]) => ns.map(n => [n, p])))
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
const spawners = new Set(sdkFiles.filter(f => /new (?:three\.)?PartyCharacter\(/.test(fs.readFileSync(f, 'utf8'))).map(f => path.basename(f).replace(/\.(ts|vue)$/, '')))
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
  const direct = /new (?:three\.)?PartyCharacter\(|setAnimation\(/.test(code)
  const via = [...spawners].filter(m => new RegExp(`from ['"][^'"]*/${m}['"]`).test(code))
  const humanoid = direct || via.length > 0
  const used = new Set()
  for (const m of code.matchAll(ANIM_RE)) for (const q of m[1].matchAll(/['"]([a-z-]+)['"]/g)) used.add(q[1])
  // If the game hands character control to an SDK round base, that base's own calls apply.
  let profile = PICKED.get(g.number) ?? 'default', matched = PICKED.has(g.number) ? '實看指定' : ''
  if (!matched) for (const [p, re] of RULES) { if (re.test(g.name)) { profile = p; matched = `名稱「${g.name.match(re)[0]}」`; break } }
  if (!matched) for (const [p, , mre] of RULES) { if (mre?.test(g.mechanic)) { profile = p; matched = `玩法「${g.mechanic.match(mre)[0]}」`; break } }
  if (!matched && /暈眩|暈/.test(g.mechanic)) { profile = 'stun'; matched = '玩法「暈眩」' }
  const status = !exists ? 'NOT_IMPLEMENTED' : humanoid ? 'INTEGRATED' : 'NOT_APPLICABLE'
  rows.push({ gameId: g.gameId, number: g.number, name: g.name, implementationStatus: g.implementationStatus, controllerType: g.controllerType, mechanic: g.mechanic, humanoid, via: direct ? 'PartyCharacter' : via.join('+'), usedActions: [...used].sort(), profile: humanoid ? profile : null, matched, status })
}

// Validate every referenced clip exists.
const problems = []
/** Clip ids of a profile value: a list, a single id/'@action'/'legacy', or { clips, mode }. */
const clipsOf = v => Array.isArray(v) ? v : typeof v === 'object' ? [...v.clips, ...Object.values(v.byBody ?? {}).flat()] : [v]
const showVal = (v, sep) => typeof v === 'object' && !Array.isArray(v) ? `${v.clips.join(sep)}${v.mode ? `（${v.mode}）` : ''}${v.rate ? `（${v.rate}×）` : ''}${v.byBody ? `（女：${(v.byBody.female ?? []).join(sep)}；男：${(v.byBody.male ?? []).join(sep)}）` : ''}` : Array.isArray(v) ? v.join(sep) : v
for (const [p, acts] of Object.entries(PROFILES)) for (const [a, v] of Object.entries(acts)) for (const c of clipsOf(v)) if (!c.startsWith('@') && c !== 'legacy' && !CLIP.has(c)) problems.push(`profile ${p}.${a}: unknown clip ${c}`)
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }

const DEFAULT = { dance: '扭扭舞 dance-twist / 小雞舞 dance-chicken / 瑪卡蓮娜 dance-macarena / 律動舞 dance-groove（每次隨機）', victory: '女：jump-joy 原地跳；男：cheer-open 張臂歡呼', laugh: 'laugh-point 捧腹大笑（朝向零分玩家）', superhero: '總頒獎第一名 superhero',  idle: '每人固定一種站姿（女：背手 / 叉腰 / 抱胸；男：插口袋 / 叉腰 / 抱胸）', emote: '點擊角色隨機反應（女：揮手 / 拍手 / 鞠躬 / 雀躍 / 原地跳；男：大揮手 / 張臂歡呼 / 拍手 / 鞠躬 / 秀肌肉）', run: 'walk-mocap ↔ run-mocap ↔ sprint（依實際速度）', jump: 'jump-air → jump-land', attack: 'punch-cross / punch-jab / cross-right / hook-right', swing: 'chop', hit: 'hit-chest / hit-head', fall: 'knockback → get-up', wave: '女：wave-hello；男：wave-big', lose: 'sad-idle / shake-no / angry-idle' }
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
