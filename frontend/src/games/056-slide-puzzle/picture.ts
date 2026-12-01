/**
 * 程式產生的原創圖：山丘上的熱氣球。配色依亂數變化，每一塊都有不同特徵。
 */
const BALLOONS: [string, string][] = [
  ['#ff5ca8', '#ffd43b'],
  ['#4c6ef5', '#ff922b'],
  ['#12b886', '#fa5252'],
  ['#7950f2', '#ffe066'],
]

export function drawBalloonScene(g: CanvasRenderingContext2D, S: number, random: () => number) {
  const [c1, c2] = BALLOONS[Math.floor(random() * BALLOONS.length)]
  const sunset = random() < 0.5
  const sky = g.createLinearGradient(0, 0, 0, S)
  sky.addColorStop(0, sunset ? '#ff8787' : '#339af0')
  sky.addColorStop(0.6, sunset ? '#ffe8cc' : '#d0ebff')
  g.fillStyle = sky
  g.fillRect(0, 0, S, S)
  // 太陽（右上）
  g.fillStyle = sunset ? '#ff6b6b' : '#ffd43b'
  g.beginPath()
  g.arc(S * 0.84, S * 0.16, S * 0.09, 0, Math.PI * 2)
  g.fill()
  // 雲（左上、中右）
  g.fillStyle = 'rgba(255,255,255,0.95)'
  ;[
    [0.12, 0.14, 0.06],
    [0.2, 0.12, 0.07],
    [0.27, 0.15, 0.05],
    [0.72, 0.42, 0.05],
    [0.79, 0.4, 0.06],
  ].forEach(([x, y, r]) => {
    g.beginPath()
    g.arc(S * x, S * y, S * r, 0, Math.PI * 2)
    g.fill()
  })
  // 遠山與近丘
  g.fillStyle = sunset ? '#9c6fb6' : '#748ffc'
  g.beginPath()
  g.moveTo(0, S * 0.72)
  g.lineTo(S * 0.22, S * 0.5)
  g.lineTo(S * 0.42, S * 0.7)
  g.lineTo(S * 0.66, S * 0.46)
  g.lineTo(S, S * 0.72)
  g.lineTo(S, S)
  g.lineTo(0, S)
  g.closePath()
  g.fill()
  // 雪頂
  g.fillStyle = '#fff'
  g.beginPath()
  g.moveTo(S * 0.66, S * 0.46)
  g.lineTo(S * 0.6, S * 0.53)
  g.lineTo(S * 0.72, S * 0.53)
  g.closePath()
  g.fill()
  g.fillStyle = '#51cf66'
  g.beginPath()
  g.moveTo(0, S * 0.82)
  g.quadraticCurveTo(S * 0.3, S * 0.7, S * 0.6, S * 0.84)
  g.quadraticCurveTo(S * 0.8, S * 0.92, S, S * 0.8)
  g.lineTo(S, S)
  g.lineTo(0, S)
  g.closePath()
  g.fill()
  // 樹（左下）與小屋（右下）
  g.fillStyle = '#8d5524'
  g.fillRect(S * 0.13, S * 0.82, S * 0.03, S * 0.08)
  g.fillStyle = '#2b8a3e'
  g.beginPath()
  g.moveTo(S * 0.145, S * 0.66)
  g.lineTo(S * 0.22, S * 0.84)
  g.lineTo(S * 0.07, S * 0.84)
  g.closePath()
  g.fill()
  g.fillStyle = '#fff4e6'
  g.fillRect(S * 0.74, S * 0.86, S * 0.12, S * 0.08)
  g.fillStyle = '#e8590c'
  g.beginPath()
  g.moveTo(S * 0.72, S * 0.86)
  g.lineTo(S * 0.8, S * 0.8)
  g.lineTo(S * 0.88, S * 0.86)
  g.closePath()
  g.fill()
  // 熱氣球（正中偏上）
  const bx = S * 0.48
  const by = S * 0.32
  const r = S * 0.17
  // 氣球外形：上圓下尖，用直條紋填色
  g.save()
  g.beginPath()
  g.arc(bx, by, r, Math.PI * 0.85, Math.PI * 0.15)
  g.quadraticCurveTo(bx + r * 0.55, by + r * 0.95, bx + r * 0.25, by + r * 1.15)
  g.lineTo(bx - r * 0.25, by + r * 1.15)
  g.quadraticCurveTo(bx - r * 0.55, by + r * 0.95, bx + Math.cos(Math.PI * 0.85) * r, by + Math.sin(Math.PI * 0.85) * r)
  g.closePath()
  g.clip()
  for (let i = 0; i < 6; i++) {
    g.fillStyle = i % 2 ? c1 : c2
    g.fillRect(bx - r + (i * r * 2) / 6, by - r, (r * 2) / 6 + 1, r * 2.3)
  }
  g.restore()
  g.strokeStyle = '#5c3d1e'
  g.lineWidth = S * 0.006
  g.beginPath()
  g.moveTo(bx - r * 0.25, by + r * 1.15)
  g.lineTo(bx - r * 0.2, by + r * 1.55)
  g.moveTo(bx + r * 0.25, by + r * 1.15)
  g.lineTo(bx + r * 0.2, by + r * 1.55)
  g.stroke()
  g.fillStyle = '#a0522d'
  g.fillRect(bx - r * 0.25, by + r * 1.55, r * 0.5, r * 0.32)
}
