import { roundOver, sleep, type Bot } from '../helpers'

const SAMPLE_GUESSES = [
  '蘋果',
  '太陽',
  '貓咪',
  '雨傘',
  '腳踏車',
  '起司蛋糕',
  '火箭',
  '彩虹',
  '熱氣球',
  '企鵝',
]

/** 在畫布 boundingBox 內用 page.mouse 畫出一段連續折線筆畫 */
async function drawStroke(
  page: Parameters<Bot>[0],
  box: { x: number; y: number; width: number; height: number },
  points: [number, number][],
) {
  if (points.length < 2) return
  const [sx, sy] = points[0]!
  await page.mouse.move(box.x + sx * box.width, box.y + sy * box.height)
  await page.mouse.down()
  for (let i = 1; i < points.length; i++) {
    const [px, py] = points[i]!
    await page.mouse.move(box.x + px * box.width, box.y + py * box.height, { steps: 6 })
    await sleep(35)
  }
  await page.mouse.up()
}

/** 依畫家編號與回合步數產生豐富的多段幾何圖案 */
function patternPoints(index: number, strokeIdx: number): [number, number][] {
  const cx = 0.5
  const cy = 0.5
  const phase = (strokeIdx + index) % 4
  if (phase === 0) {
    // 圓弧／太陽外框
    const pts: [number, number][] = []
    const r = 0.24 + (strokeIdx % 2) * 0.06
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    return pts
  }
  if (phase === 1) {
    // 三角屋頂／山峰
    return [
      [0.2, 0.7],
      [0.5, 0.22],
      [0.8, 0.7],
      [0.2, 0.7],
    ]
  }
  if (phase === 2) {
    // 波浪線
    const pts: [number, number][] = []
    for (let i = 0; i <= 8; i++) {
      const t = i / 8
      const y = 0.35 + (index % 2) * 0.25 + Math.sin(t * Math.PI * 3) * 0.1
      pts.push([0.16 + t * 0.68, y])
    }
    return pts
  }
  // 閃電／對角星折線
  return [
    [0.22, 0.25],
    [0.72, 0.35],
    [0.32, 0.55],
    [0.78, 0.78],
  ]
}

/** 代替主持人每隔一段時間按一位玩家的「判對」，才驗得到得分與名次 */
async function hostAward(page: Parameters<Bot>[0], host: Parameters<Bot>[2]) {
  for (let k = 0; !(await roundOver(page)); k++) {
    await sleep(18_000)
    const awards = host.locator('[data-award]:visible')
    const n = await awards.count().catch(() => 0)
    if (n) await awards.nth(k % Math.min(n, 3)).click({ timeout: 1500 }).catch(() => {})
  }
}

/** 你畫我猜：畫家在 dg-canvas 上連續拖曳作畫並定期送出猜題；描述者停頓等待 */
const bot: Bot = async (page, index, host) => {
  if (index === 0) void hostAward(page, host)
  let strokeIdx = 0
  let guessIdx = 0

  while (!(await roundOver(page))) {
    const canvas = page.getByTestId('dg-canvas')
    const hasCanvas = await canvas.isVisible({ timeout: 300 }).catch(() => false)

    // 描述者模式：畫面沒有畫布，停頓等待大家作畫與猜題，不主動提早揭曉以維持畫面豐富度
    if (!hasCanvas) {
      await sleep(700)
      continue
    }

    const box = await canvas.boundingBox({ timeout: 600 }).catch(() => null)
    if (box && box.width > 24 && box.height > 24) {
      // 偶爾切換調色盤顏色增加畫面層次
      const swatch = page.locator('button[aria-label^="顏色 "]').nth((index + strokeIdx) % 6)
      if (await swatch.isVisible({ timeout: 150 }).catch(() => false)) {
        await swatch.click({ timeout: 400 }).catch(() => {})
      }

      await drawStroke(page, box, patternPoints(index, strokeIdx))
      strokeIdx++
      await sleep(450 + index * 120)
    }

    // 每畫兩筆就嘗試輸入一次猜題，讓大螢幕右側即時猜題動態持續滾動
    if (strokeIdx % 2 === 0) {
      const input = page.getByTestId('dg-guess-input')
      const submit = page.getByTestId('dg-guess-submit')
      if (await input.isVisible({ timeout: 250 }).catch(() => false)) {
        const guess = SAMPLE_GUESSES[(index * 3 + guessIdx) % SAMPLE_GUESSES.length]!
        guessIdx++
        await input.fill(guess, { timeout: 600 }).catch(() => {})
        await sleep(180)
        if (await submit.isEnabled({ timeout: 300 }).catch(() => false)) {
          await submit.click({ timeout: 600 }).catch(() => {})
        }
      }
    }

    await sleep(650)
  }
}

export default bot
