import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, sleep } from './helpers'

for (const [gameId, dir] of [['012-quick-draw', 'up']] as const) for (const direct of [false, true]) {
  test(`${gameId} 手機感測器單次揮動 → ${direct ? '直連' : 'WebSocket'} → 主畫面`, async ({ browser }) => {
    const gaps: string[] = [], log: string[] = []; let begun = 0
    const seen: { dir: string; power: number }[] = []
    const party = await createParty(browser, 2, { width: 960, height: 540 }, async host => {
      host.on('console', m => { if (/^(GAP|SHOW)/.test(m.text())) gaps.push(m.text()) })
      await host.addInitScript(() => {
        let want = 0
        const P = WebGL2RenderingContext.prototype as any
        for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const o = P[k]; P[k] = function (...a: any[]) {
          if (want) { const w = want, gl = this; want = 0; queueMicrotask(() => { const sub = Date.now(), s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush()
            const poll = () => { if (gl.isContextLost() || Date.now() - w > 30000) return console.log('SHOW lost@' + w); if (gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED) console.log('SHOW 送出' + (sub - w) + ' 畫完' + (Date.now() - w) + '@' + w); else setTimeout(poll, 4) }; poll() }) }
          return o.apply(this, a) } }
        const send = WebSocket.prototype.send
        WebSocket.prototype.send = function (d: any) { if (typeof d === 'string' && d.includes('拔槍！快揮')) want ||= Date.now(); return send.call(this, d) }
      })
      await host.addInitScript(() => { let l = performance.now(); const f = () => { const n = performance.now(); if (n - l > 700) console.log('GAP ' + Math.round(n - l) + '@' + Date.now()); l = n; requestAnimationFrame(f) }; requestAnimationFrame(f) })
      host.on('websocket', ws => ws.on('framereceived', frame => {
        try {
          const msg = JSON.parse(frame.payload.toString())
          if (msg.type === 'PLAYER_INPUT' && msg.data?.gameId === gameId && msg.data?.inputType === 'swing') seen.push(msg.data.inputData)
        } catch { /* ignore other frames */ }
      }))
    })
    try {
      const page = party.players[0]
      // createParty 的手機預設選觸控；這裡改成進場時選了體感的玩家
      await page.addInitScript(off => {
        sessionStorage.setItem('wpg.phonePreferences', JSON.stringify({ motion: true, vibration: false, confirmed: true }))
        if (off) localStorage.setItem('wpg.direct', 'off')
      }, !direct)
      // 直連時只把伺服器那份輸入延後 1 秒：低於 1 秒收到的必定是直連那一份，CI 畫面再慢也分得出來
      if (direct) await page.routeWebSocket(/\/ws$/, ws => {
        const server = ws.connectToServer()
        ws.onMessage(m => {
          if (JSON.parse(m.toString()).type === 'GAME_INPUT') setTimeout(() => server.send(m), 1000)
          else server.send(m)
        })
        server.onMessage(m => ws.send(m))
      })
      page.on('console', m => { if (m.text().startsWith('P ')) log.push(m.text()) })
      await page.addInitScript(() => { let o = ''; setInterval(() => { const t = document.querySelector('[data-testid=controller-prompt]')?.textContent ?? ''; if (t !== o) { o = t; console.log('P ' + Date.now() + ' ' + t) } }, 20) })
      await page.reload()
      await expect(page.getByTestId('ready')).toBeVisible()
      const linked = () => party.host.evaluate(() =>
        (document.querySelector('#app') as any).__vue_app__.config.globalProperties.$pinia._s.get('socket').directCount() as number)
      if (direct) await expect.poll(linked, { timeout: 30_000 }).toBe(2)
      const handled = () => party.host.evaluate(() => (window as any).__handled as number[])
      await startWithPlaylist(party, [gameId])
      await party.host.evaluate(() => {
        const w = window as any
        w.__handled = []
        const add = w.__partyLatency.add.bind(w.__partyLatency)
        w.__partyLatency.add = (ms: number) => (w.__handled.push(ms), add(ms))
      })
      begun = Date.now()
      await party.host.getByTestId('begin-round').click()
      await expect(party.host.getByTestId('countdown')).toBeHidden()
      const feed = async (y: number) => page.evaluate(y => {
        const e = new Event('devicemotion')
        Object.defineProperties(e, {
          acceleration: { value: { x: 0, y, z: 0 } },
          accelerationIncludingGravity: { value: { x: 0, y: y + 9.8, z: 0 } },
          rotationRate: { value: { alpha: 0, beta: 0, gamma: 0 } },
        })
        window.dispatchEvent(e)
      }, y)
      // Simulate a continuously reporting sensor, not one event racing Vue mount or the watchdog.
      await page.evaluate(() => {
        const emit = () => {
          const e = new Event('devicemotion')
          Object.defineProperties(e, {
            acceleration: { value: { x: 0, y: 0, z: 0 } },
            accelerationIncludingGravity: { value: { x: 0, y: 9.8, z: 0 } },
          })
          window.dispatchEvent(e)
        }
        const timer = window.setInterval(emit, 30)
        window.addEventListener('party-test-stop-neutral', () => clearInterval(timer), { once: true })
      })
      // 重新整理後瀏覽器要再點一次才給感測器權限
      const enable = page.getByRole('button', { name: /^(改用體感|啟用體感)$/ })
      const feedback = page.getByTestId('swing-feedback')
      await expect(enable.or(feedback).first()).toBeVisible()
      if (!(await feedback.isVisible())) await enable.first().click()
      await expect(feedback).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('party-test-stop-neutral')))
      await feed(0)
      const prompt = page.getByTestId('controller-prompt')
      if (gameId === '012-quick-draw') await expect(prompt).toContainText('拔槍', { timeout: 12_000 })
      else await expect(prompt).toContainText('剩下')
      const before = await prompt.textContent()
      const sign = dir === 'up' ? 1 : -1
      const linkedAtSwing = linked()
      log.push('P ' + Date.now() + ' <<SWING>>')
      await feed(sign * 11)
      await sleep(35)
      await feed(-sign * 22)
      await feed(0)
      await sleep(60)
      // 手機回彈：落在 350ms 冷卻內，不能算成第二下。不等伺服器那份，直連測試裡它會晚 1 秒才到
      await feed(-sign * 25)
      await feed(0)
      if (gameId === '012-quick-draw') await expect(prompt).toContainText('砰！')
      else await expect(prompt).not.toHaveText(before ?? '')
      await expect.poll(() => seen.length).toBe(1)
      expect(seen[0].dir).toBe(dir)
      expect(seen[0].power).toBeGreaterThan(0)
      await expect(page.getByTestId('swing-feedback')).toContainText('1')
      await sleep(400)
      expect(seen).toHaveLength(1)
      const got = await handled()
      expect(got).toHaveLength(1) // 直連與伺服器兩份只算一次
      console.log(`${gameId} ${direct ? '直連' : '伺服器'} 延遲 ${Math.round(got[0])} ms，揮動時直連 ${await linkedAtSwing} 支`)
      // CI 卡到直連心跳逾時會退回伺服器：那時只要求收到且只算一次
      if (await linkedAtSwing === 2) expect(got[0]).toBeLessThan(1000)
    } finally {
      const r = (x: string) => x.replace(/(\d{13})/, v => ((+v - begun) / 1000).toFixed(1))
      console.log('T ' + process.env.TAG + ' ' + (direct ? '直連' : '伺服器') + ' ' + (test.info().errors.length ? '' : '') + log.map(r).join(' | ') + ' || ' + gaps.filter(g => +g.split('@')[1] > begun).map(r).join(' '))
      await Promise.allSettled(party.contexts.map(c => c.close()))
    }
  })
}
