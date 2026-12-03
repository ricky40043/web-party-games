import { botJoystick, roundOver, sleep, type Bot } from '../helpers'

type Tile = { x: number; y: number; col: number; row: number; state: 'intact' | 'cracking' | 'gone'; crackTimer: number }
type Floor = { players: ({ x: number; y: number; tile: number } | null)[]; tiles: Tile[] }
const adjacent = (a: Tile, b: Tile) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1

const bot: Bot = async (page, index, host) => {
  const stick = await botJoystick(page)
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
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
        .sort((a, b) => a.exits - b.exits || a.distance - b.distance)
      const next = route[0]?.tile ?? exits[0] ?? current
      const goal = current.crackTimer < (index % 2 ? 0.56 : 0.36) ? next : current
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
