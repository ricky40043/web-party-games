import { expect, test } from '@playwright/test'

async function practice(page: import('@playwright/test').Page, id: string, musicTrack?: string) {
  await page.goto('/practice', { waitUntil: 'domcontentloaded' })
  const search = page.getByTestId('practice-search')
  await search.waitFor({ state: 'visible', timeout: 30_000 })
  await search.fill(id.slice(0, 3), { timeout: 15_000 })
  await page.getByTestId('practice-pick-' + id).click({ timeout: 15_000 })
  if (musicTrack !== undefined) {
    await page.getByTestId('practice-music-track').selectOption(musicTrack, { timeout: 15_000 })
  }
  await page.getByTestId('practice-start').click({ timeout: 15_000 })
  const unlock = page.getByTestId('rhythm-unlock')
  const rail = page.getByTestId('phone-rhythm-canvas')
  await expect.poll(async () => await unlock.isVisible() || await rail.isVisible(), { timeout: 60_000 }).toBe(true)
  if (await unlock.isVisible()) await unlock.click({ timeout: 15_000 })
  await expect(rail).toBeVisible({ timeout: 15_000 })
  return rail
}

test('fruit skewer accepts a forward phone thrust on the beat and rejects sideways and backwards motion', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('wpg.phonePreferences', JSON.stringify({ motion: true, vibration: false, confirmed: true }))
    sessionStorage.setItem('wpg.sensorGranted.motion', '1')
    Object.defineProperty(DeviceMotionEvent, 'requestPermission', { configurable: true, value: async () => 'granted' })
    const w = window as unknown as { __testBgStop?: boolean; __testBgLastTs?: number }
    w.__testBgStop = false
    w.__testBgLastTs = 0
    // 維持低頻背景靜止訊號，避免高負載進場超過 3.5s 誤觸發「讀不到感測器資料」watchdog
    const bgTimer = window.setInterval(() => {
      if (w.__testBgStop) {
        window.clearInterval(bgTimer)
        return
      }
      const ev = new DeviceMotionEvent('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } })
      w.__testBgLastTs = ev.timeStamp
      window.dispatchEvent(ev)
    }, 200)
  })
  const rail = await practice(page, '265-fruit-skewer-beat')
  const retry = page.getByRole('button', { name: '改用體感' })
  if (await retry.isVisible()) await retry.click({ timeout: 15_000 })
  await page.evaluate(() => {
    const w = window as unknown as { __testBgStop?: boolean; __testBgLastTs?: number }
    // 立即停掉背景 timer，避免其當下時間戳與後續拍點回溯時間戳交錯導致 quietSince 變成負值
    w.__testBgStop = true
    let lastTs = w.__testBgLastTs ?? 0
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="phone-rhythm-canvas"]')
    if (!canvas) return
    let step = 0 // 0: 側向(拒), 1: 後拉(拒), 2: 前推(收), 3: 完成
    let observer: MutationObserver | null = null
    const sent = new Set<number>()

    // 模擬真實手機獨立硬體 IMU 時間戳（嚴格單調遞增且 0 <= performance.now() - ts <= 1000）
    function sample(x: number, z: number, ts: number) {
      const ev = new DeviceMotionEvent('devicemotion', { acceleration: { x, y: 0, z } })
      Object.defineProperty(ev, 'timeStamp', { configurable: true, value: ts })
      window.dispatchEvent(ev)
    }

    function cleanup() {
      if (observer) {
        observer.disconnect()
        observer = null
      }
      w.__testBgStop = true
    }

    function inspect() {
      if (!canvas?.isConnected || step >= 3) return
      const now = Number(canvas.dataset.songMs)
      const beat = Number(canvas.dataset.beatAt)
      if (!(beat > 0) || sent.has(beat)) return
      const age = now - beat
      // 無論 60 FPS 或 SwiftShader 慢幀（單幀 150–400ms），只要剛跨過拍點 0..450ms 即同步重現該拍點之 60Hz 硬體雙樣本
      if (age < 0 || age > 450) return
      const t2 = performance.now() - age
      const t1 = t2 - 20
      // 確保所有樣本嚴格單調遞增，不早於上一次已送出之時間戳
      if (t1 - 120 <= lastTs) return
      sent.add(beat)
      // 前置 6 筆 60Hz 安靜樣本累積 100ms 安靜期（滿足 quietSince >= 45ms 與 lastFire >= 175ms）
      for (let i = 6; i >= 1; i--) sample(0, 0, t1 - i * 20)
      const x = step === 0 ? 14 : 0
      const z = step === 0 ? 0 : step === 1 ? 12 : -12
      sample(x, z, t1)
      sample(x, z, t2)
      lastTs = t2
      step += 1
      if (step >= 3) cleanup()
    }

    observer = new MutationObserver(inspect)
    observer.observe(canvas, { attributes: true, attributeFilter: ['data-song-ms', 'data-beat-at'] })
    inspect()
  })
  // rhythm-feedback 僅停留 650ms，先斷言 data-grade="perfect" 再確認 swing-feedback 避免慢幀下錯過
  await expect(page.getByTestId('rhythm-feedback')).toHaveAttribute('data-grade', 'perfect', { timeout: 15_000 })
  await expect(page.getByTestId('swing-feedback')).toHaveText('已偵測 1 次穿刺', { timeout: 15_000 })
  await expect(rail).toBeVisible()
  await expect(page.getByTestId('btn-swing')).toHaveCount(0)
})

test('conductor shows one of the classical repertoire pieces with playable beats', async ({ page }) => {
  // 預設曲目為隨機 10 首新歌 MP3（-1），切換 musicTrack='0' 驗證 5 首古典交響曲庫仍完整可玩
  const rail = await practice(page, '034-conductor', '0')
  await expect(page.getByTestId('controller-prompt')).toHaveText(/《.+》/)
  await expect(rail).toHaveAttribute('data-beat-at', /\d+/)
})
