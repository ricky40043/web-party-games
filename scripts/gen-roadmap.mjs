// 由 backend/internal/catalog/games.json 產生 GAME_ROADMAP.md。
// 目錄是唯一來源：改狀態就改 games.json，再跑這支腳本，不要手改表格。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderExpansion } from './render-game-expansion.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { games } = JSON.parse(readFileSync(join(root, 'backend/internal/catalog/games.json'), 'utf8'))

const tiers = {
  P0: '簡單按鍵、體感、節奏類',
  P1: '觸控、傾斜、益智類',
  P2: '角色移動、競速、碰撞及生存類',
  P3: '團隊、非對稱對戰、魔王及複合類',
}
const statusLabel = { done: '✅ 完成', 'in-progress': '🚧 開發中', planned: '⬜ 規劃' }
const controllerLabel = {
  'single-button': '單鍵', 'multi-button': '多鍵', swing: '揮動', shake: '搖晃', tilt: '傾斜',
  joystick: '搖桿', 'hold-release': '按住放開', rhythm: '節奏', touchpad: '觸控板',
}
const done = games.filter((g) => g.implementationStatus === 'done').length

let md = `# GAME_ROADMAP

> 由 \`scripts/gen-roadmap.mjs\` 依 \`backend/internal/catalog/games.json\` 與 \`docs/game-expansion.json\` 產生，請勿手動編輯表格。

現有執行目錄 **${games.length}** 款，已標記實作完成 **${done}** 款（不代表全部通過實機視覺驗收）。

所有遊戲名稱與機制皆為原創設計，只參考派對遊戲常見的玩法類型與分類比例，
不使用任何既有作品的角色、名稱、美術、音效或關卡。

所有遊戲都支援 2～8 人；社交桌遊系列（303–317）支援 2～20 人；「人數擴充方式」欄說明無法等比放大的玩法如何處理（分組、輪替、平行賽道、動態難度）。

## 里程碑

| 里程碑 | 範圍 | 狀態 |
|---|---|---|
| M1 | 核心平台 + 第一批 10 款（001–010） | ${games.slice(0, 10).every((g) => g.implementationStatus === 'done') ? '✅' : '🚧'} |
| M2 | P0 全部 36 款 | ${games.slice(0,112).filter((g) => g.tier === 'P0').every((g) => g.implementationStatus === 'done') ? '✅' : '⬜'} |
| M3 | P0 + P1 = 58 款 | ${games.slice(0,112).filter((g) => ["P0","P1"].includes(g.tier)).every((g) => g.implementationStatus === 'done') ? '✅' : '⬜'} |
| M4 | + P2 = 82 款 | ${games.slice(0,112).filter((g) => ["P0","P1","P2"].includes(g.tier)).every((g) => g.implementationStatus === 'done') ? '✅' : '⬜'} |
| M5 | + P3 = 112 款 | ${games.slice(0,112).filter((g) => ["P0","P1","P2","P3"].includes(g.tier)).every((g) => g.implementationStatus === 'done') ? '✅' : '⬜'} |

`
const categories = [...new Set(games.map(g => g.category))]
md += '## 核心玩法分類統計\n\n'
md += '| 主類別 | 正式版 | 測試版 | 規劃 | 合計 |\n|---|---:|---:|---:|---:|\n'
for (const category of categories) {
  const list = games.filter(g => g.category === category)
  md += '| ' + category + ' | ' + list.filter(g => g.implementationStatus === 'done').length + ' | ' + list.filter(g => g.implementationStatus === 'in-progress').length + ' | ' + list.filter(g => g.implementationStatus === 'planned').length + ' | ' + list.length + ' |\n'
}
md += '| **總計** | ' + done + ' | ' + games.filter(g => g.implementationStatus === 'in-progress').length + ' | ' + games.filter(g => g.implementationStatus === 'planned').length + ' | ' + games.length + ' |\n\n'
for (const [tier, label] of Object.entries(tiers)) {
  const list = games.filter((g) => g.tier === tier)
  const n = list.filter((g) => g.implementationStatus === 'done').length
  md += `## ${tier}：${label}（${n}/${list.length}）\n\n`
  md += '| # | gameId | 名稱 | 分類 | 控制器 | 秒數 | 玩法 | 人數擴充方式 | 狀態 |\n|---|---|---|---|---|---|---|---|---|\n'
  for (const g of list) {
    md += `| ${String(g.number).padStart(3, '0')} | \`${g.gameId}\` | ${g.name} | ${g.category} | ${controllerLabel[g.controllerType]} | ${g.duration} | ${g.mechanic} | ${g.scaling} | ${statusLabel[g.implementationStatus]} |\n`
  }
  md += '\n'
}
md += renderExpansion(JSON.parse(readFileSync(join(root, 'docs/game-expansion.json'), 'utf8')))
writeFileSync(join(root, 'GAME_ROADMAP.md'), md)
console.log(`GAME_ROADMAP.md 已更新（${done}/${games.length} 完成）`)
