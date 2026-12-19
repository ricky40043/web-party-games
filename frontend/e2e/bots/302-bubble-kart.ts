import { roundOver, sleep, tap, type Bot } from '../helpers'

type NavItem = { steer: number; drift: boolean; item: boolean; nitro: boolean; fin: boolean }

/** 3D 泡泡卡丁車 Bot：讀取賽道導航提示，操作手機專屬 3D 追尾視角的左右轉、甩尾、氮氣與道具鍵 */
const bot: Bot = async (page, index, host) => {
  const hud = host.locator('[data-testid="game-layer"] canvas[data-kart-nav]').first()
  let dir: 'left' | 'right' | null = null
  let drifting = false
  let tick = index

  const setDir = async (next: 'left' | 'right' | null) => {
    if (dir === next) return
    if (dir) {
      await page
        .getByTestId(`btn-${dir}`)
        .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 600 })
        .catch(() => {})
    }
    dir = next
    if (dir) {
      await page
        .getByTestId(`btn-${dir}`)
        .dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 600 })
        .catch(() => {})
    }
  }

  const setDrift = async (on: boolean) => {
    if (drifting === on) return
    drifting = on
    await page
      .getByTestId('btn-drift')
      .dispatchEvent(on ? 'pointerdown' : 'pointerup', { pointerId: 2, isPrimary: false, button: 0 }, { timeout: 600 })
      .catch(() => {})
  }

  while (!(await roundOver(page))) {
    const raw = await hud.getAttribute('data-kart-nav', { timeout: 1000 }).catch(() => null)
    const navs = raw ? (JSON.parse(raw) as NavItem[]) : null
    const me = navs?.[index]
    if (!me || me.fin) {
      await setDir(null)
      await setDrift(false)
      await sleep(160)
      continue
    }

    if (me.steer < -0.14) await setDir('left')
    else if (me.steer > 0.14) await setDir('right')
    else await setDir(null)

    await setDrift(me.drift)

    if (me.item && tick % 5 === 0) {
      await tap(page, 'btn-item').catch(() => {})
    } else if (me.nitro && tick % 4 === 0) {
      await tap(page, 'btn-nitro').catch(() => {})
    }

    tick++
    await sleep(220)
  }

  await setDir(null)
  await setDrift(false)
}

export default bot
