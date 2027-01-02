import { roundOver, sleep, type Bot } from '../helpers'

const PALETTES: [string, string, string][] = [
  ['#ec4899', '#f43f5e', '#fde047'],
  ['#06b6d4', '#3b82f6', '#a7f3d0'],
  ['#8b5cf6', '#d946ef', '#fbcfe8'],
  ['#f59e0b', '#f97316', '#fef08a'],
  ['#10b981', '#14b8a6', '#ccfbf1'],
  ['#6366f1', '#ec4899', '#e0e7ff'],
  ['#e11d48', '#fb7185', '#ffe4e6'],
  ['#0ea5e9', '#6366f1', '#bae6fd'],
]

/** 在瀏覽器端用 canvas 產生一張 320×240 彩色漸層 JPEG，確保可通過 createImageBitmap 與後端 magic bytes 驗證 */
async function buildGradientJpeg(page: Parameters<Bot>[0], index: number, roundTag: number): Promise<Buffer> {
  const [c1, c2, c3] = PALETTES[index % PALETTES.length]!
  const b64 = await page.evaluate(
    ({ c1, c2, c3, label }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 240
      const ctx = canvas.getContext('2d')!

      const grad = ctx.createLinearGradient(0, 0, 320, 240)
      grad.addColorStop(0, c1)
      grad.addColorStop(0.55, c2)
      grad.addColorStop(1, '#1e1b4b')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 320, 240)

      // 裝飾泡泡與光暈
      ctx.fillStyle = 'rgba(255,255,255,0.22)'
      ctx.beginPath()
      ctx.arc(64, 58, 34, 0, Math.PI * 2)
      ctx.arc(266, 186, 46, 0, Math.PI * 2)
      ctx.fill()

      // 簡單可愛角色臉孔
      ctx.fillStyle = c3
      ctx.beginPath()
      ctx.arc(160, 114, 52, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(142, 106, 6, 0, Math.PI * 2)
      ctx.arc(178, 106, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(160, 120, 18, 0.2, Math.PI - 0.2)
      ctx.stroke()

      // 標籤文字
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 20px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(label, 160, 206)

      return canvas.toDataURL('image/jpeg', 0.85).split(',')[1] ?? ''
    },
    { c1, c2, c3, label: `PLAYER ${index + 1} #${roundTag}` },
  )
  return Buffer.from(b64, 'base64')
}

/** 錯開上傳時間：Bot 0/1 先上傳、Bot 2 延遲 5s、Bot 3 延遲 8s，確保 capturing 階段 >10s 都有真實照片陸續彈出 */
function delayForPlayer(index: number): number {
  if (index === 0) return 900
  if (index === 1) return 2200
  if (index === 2) return 5000
  if (index === 3) return 8000
  return 9000 + (index - 3) * 1500
}

/** 評選階段沒有倒數，要主持人在大螢幕點照片頒名次再確認；第一支手機的機器人順便代按 */
async function hostJudge(page: Parameters<Bot>[0], host: Parameters<Bot>[2]) {
  const confirm = host.locator('[data-act="confirm"]')
  while (!(await roundOver(page))) {
    if (await confirm.isVisible().catch(() => false)) {
      await sleep(1500)
      const cards = host.locator('[data-pick]')
      const n = Math.min(5, await cards.count().catch(() => 0))
      for (let i = 0; i < n; i++) await cards.nth(i).locator('.bty-photo-img').click({ timeout: 1500 }).catch(() => {})
      await sleep(1500)
      await confirm.click({ timeout: 1500 }).catch(() => {})
    }
    await sleep(600)
  }
}

/** 今日我最美：產生 320×240 彩色漸層 JPEG 並透過 beauty-gallery-input 走真實 HTTP 上傳 */
const bot: Bot = async (page, index, host) => {
  if (index === 0) void hostJudge(page, host)
  let uploadCount = 0
  let uploadedThisCapture = false

  while (!(await roundOver(page))) {
    const selfieBtn = page.getByTestId('beauty-selfie-btn')
    const inCapturing = await selfieBtn.isVisible({ timeout: 350 }).catch(() => false)

    if (!inCapturing) {
      // 已進入評選／照片牆，重設旗標準備下一題
      uploadedThisCapture = false
      await sleep(500)
      continue
    }

    if (uploadedThisCapture) {
      await sleep(600)
      continue
    }

    // 依玩家序號錯開上傳，防止 4 人局剛開局就因全員交件立刻結束 capturing
    await sleep(delayForPlayer(index))
    if (await roundOver(page)) break
    if (!(await selfieBtn.isVisible({ timeout: 300 }).catch(() => false))) continue

    const galleryInput = page.getByTestId('beauty-gallery-input')
    if ((await galleryInput.count().catch(() => 0)) === 0) {
      await sleep(400)
      continue
    }

    try {
      uploadCount++
      const buffer = await buildGradientJpeg(page, index, uploadCount)
      await galleryInput.setInputFiles({
        name: `bot-${index + 1}-q${uploadCount}.jpg`,
        mimeType: 'image/jpeg',
        buffer,
      })
      uploadedThisCapture = true
    } catch {
      // 若頁面正在換題，稍後重試
    }

    await sleep(700)
  }
}

export default bot
