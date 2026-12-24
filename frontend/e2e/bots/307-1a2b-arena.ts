import { roundOver, sleep, tap, type Bot } from '../helpers'

function pickRandomGuess(digits: number, allowDup: boolean, used: Set<string>): string {
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = ''
    if (allowDup) {
      for (let i = 0; i < digits; i++) {
        code += String(Math.floor(Math.random() * 10))
      }
    } else {
      const pool = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
      for (let i = 0; i < digits; i++) {
        const idx = Math.floor(Math.random() * pool.length)
        code += pool[idx]
        pool.splice(idx, 1)
      }
    }
    if (!used.has(code)) {
      used.add(code)
      return code
    }
  }
  return allowDup ? '0'.repeat(digits) : '0123456789'.slice(0, digits)
}

/** 1A2B 猜數字競技場機器人：setup 一鍵隨機設密碼，guessing 每 1.5s 送出合法隨機猜測 */
const bot: Bot = async (page, _index, _host) => {
  const used = new Set<string>()
  const root = page.getByTestId('a1b-phase')

  while (!(await roundOver(page))) {
    const phase = await root.getAttribute('data-phase', { timeout: 1000 }).catch(() => null)
    if (!phase || phase === 'loading') {
      await sleep(200)
      continue
    }

    if (phase === 'setup') {
      const ready = await root.getAttribute('data-ready', { timeout: 800 }).catch(() => 'false')
      if (ready !== 'true') {
        await tap(page, 'a1b-random-secret').catch(() => {})
        await sleep(500)
      } else {
        await sleep(300)
      }
      continue
    }

    if (phase === 'guessing') {
      const solved = await root.getAttribute('data-solved', { timeout: 800 }).catch(() => 'false')
      if (solved === 'true') {
        await sleep(350)
        continue
      }
      const digitsRaw = await root.getAttribute('data-digits', { timeout: 800 }).catch(() => '4')
      const dupRaw = await root.getAttribute('data-allow-dup', { timeout: 800 }).catch(() => '0')
      const digits = Number(digitsRaw) === 3 ? 3 : 4
      const allowDup = dupRaw === '1'
      const guess = pickRandomGuess(digits, allowDup, used)

      for (const ch of guess) {
        if (await roundOver(page)) return
        await tap(page, `a1b-key-${ch}`).catch(() => {})
        await sleep(70)
      }
      await sleep(80)
      await tap(page, 'a1b-submit').catch(() => {})
      await sleep(1500)
      continue
    }

    await sleep(300)
  }
}

export default bot
