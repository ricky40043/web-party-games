import { botJoystick, roundOver, sleep, type Bot } from '../helpers'

type Tile = { x: number; y: number; col: number; row: number; state: 'intact' | 'cracking' | 'gone'; crackTimer: number }
type Floor = { players: ({ x: number; y: number; tile: number } | null)[]; tiles: Tile[] }
// 四人的出生位置固定。先選分離的路線，避免機器人同時走到對方剛踩過的方格。
const routes = [
  [13, 4, 5, 14, 15, 6, 7, 8, 17, 26, 25, 24, 23, 22, 21, 12, 3, 2, 1, 0, 9, 18, 19, 10, 11],
  [33, 34, 35],
  [40, 49, 50, 51, 52, 53, 44, 43, 42, 41, 32, 31, 30, 39, 48, 47, 38, 37, 36, 45, 46],
  [29, 28, 27],
]
const adjacent = (a: Tile, b: Tile) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  const mirror = await host.locator('html').getAttribute('data-preview-take') === '2'
  const routeIndex = mirror && index % 2 ? 4 - index : index
  const plannedRoute = routes[routeIndex]?.map(tile => mirror ? tile - tile % 9 + 8 - tile % 9 : tile)
  let angle = index * 1.1
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-floor', { timeout: 1000 }).catch(() => null)
    const board = data ? JSON.parse(data) as Floor : null
    const player = board?.players[index]
    const current = player ? board?.tiles[player.tile] : undefined
    if (player && current && board) {
      const intact = board.tiles.filter(tile => tile.state === 'intact')
      const exits = intact.filter(tile => adjacent(tile, current))
      const route = exits.map(tile => ({
        tile,
        exits: intact.filter(next => adjacent(tile, next)).length,
        distance: Math.hypot(tile.x - player.x, tile.y - player.y),
      })).filter(choice => choice.exits > 0)
        // 四人走固定路線的備案沿用原規則；其他人數先往出路多的格子走，免得一開始就走進死路。
        .sort((a, b) => (board.players.length === 4 ? a.exits - b.exits : b.exits - a.exits) || a.distance - b.distance)
      const plan = board.players.length === 4 ? plannedRoute : undefined
      const position = plan?.indexOf(player.tile) ?? -1
      const planned = plan && position >= 0 ? board.tiles[plan[position + 1]] : undefined
      const next = planned?.state === 'intact' ? planned : route[0]?.tile ?? exits[0] ?? current
      // 八人時取樣較慢，站著等地板快裂完才走會來不及；非四人固定路線一律馬上離開。
      const leave = !plan || position === 0 || current.crackTimer < (index % 2 ? 0.56 : 0.41)
      const goal = leave ? next : current
      const dx = goal.x - player.x
      const dy = goal.y - player.y
      const length = Math.max(62, Math.hypot(dx, dy))
      await stick.move(dx / length, dy / length)
    } else if (!board) {
      await stick.move(Math.cos(angle) * 0.80, Math.sin(angle) * 0.80)
      angle += (index % 2 ? -1 : 1) * 0.65
    }
    await sleep(board ? 45 : 220 + index * 22)
  }
  await stick.release()
}

export default bot
