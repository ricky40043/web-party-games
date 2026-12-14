import { roundOver, sleep, tap, type Bot } from '../helpers'

type Star = {
  phase: string
  holder: number
  boss: number
  spot: [number, number]
  items?: { k: string; x: number; y: number }[]
  radius: number
  players: { x: number; y: number; f: number; d: number; on: boolean; s: number }[]
}

const diff = (a: number, b: number) => {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

/** 舞台搶鏡王：看主畫面的舞台狀態，轉到想去的方向才按住；持燈者往中央躲 */
const bot: Bot = async (page, index, host) => {
  const canvas = host.getByTestId('stage-star-3d')
  let holding = false
  const set = async (on: boolean) => {
    if (on === holding) return
    holding = on
    if (on) await tap(page, 'btn-hold').catch(() => {})
    else
      await page
        .getByTestId('btn-hold')
        .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
        .catch(() => {})
  }
  while (!(await roundOver(page))) {
    const raw = await canvas.getAttribute('data-stage-star', { timeout: 1000 }).catch(() => null)
    const st = raw ? (JSON.parse(raw) as Star) : null
    const me = st?.players[index]
    if (!st || !me || !me.on || st.phase !== 'act') {
      await set(false)
      await sleep(200)
      continue
    }
    let tx: number
    let ty: number
    if (st.holder === index) {
      tx = 960
      ty = 540
    } else if (st.holder >= 0) {
      tx = st.players[st.holder].x
      ty = st.players[st.holder].y
    } else {
      ;[tx, ty] = st.spot
    }
    // 沒拿燈的機器人：道具比目標近很多就先去撿（偶數號比較愛撿）
    if (st.holder !== index && st.items?.length) {
      const near = st.items
        .map((it) => ({ it, d: Math.hypot(it.x - me.x, it.y - me.y) }))
        .sort((a, b) => a.d - b.d)[0]
      if (near && near.d < Math.hypot(tx - me.x, ty - me.y) * (index % 2 === 0 ? 1.4 : 0.7)) {
        tx = near.it.x
        ty = near.it.y
      }
    }
    const far = Math.hypot(tx - me.x, ty - me.y)
    // 持燈者離中央夠近就站著不動；其他人：面向目標 ±0.45 rad 內才衝（部分機器人比較莽撞）
    const want = Math.atan2(ty - me.y, tx - me.x)
    const tol = 0.35 + (index % 3) * 0.1
    const go = st.holder === index ? far > st.radius * 0.35 && Math.abs(diff(me.f, want)) < tol : Math.abs(diff(me.f, want)) < tol
    await set(go)
    await sleep(60)
  }
  await set(false)
}

export default bot
