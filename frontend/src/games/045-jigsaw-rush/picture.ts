/**
 * 程式產生的原創拼圖圖案：幾何花園（天空、太陽、雲、大花、草地、小花）。
 * 每回合依亂數換配色與左右鏡像，九塊都要有可辨識的特徵。
 */
export interface SceneStyle {
  petal: string
  petal2: string
  center: string
  skyTop: string
  skyBottom: string
  ground: string
  mirror: boolean
  petals: number
}

const PETALS: [string, string][] = [
  ['#ff5ca8', '#ffb3d6'],
  ['#ff8a3d', '#ffd08a'],
  ['#9b5cff', '#d4b8ff'],
  ['#ff4d4d', '#ffb0a8'],
  ['#3d8bff', '#a8d0ff'],
]
const SKIES: [string, string][] = [
  ['#4cc9f0', '#c9f2ff'],
  ['#7b6cff', '#ffd1f0'],
  ['#2fb8a8', '#d8fff2'],
]

export function pickStyle(random: () => number): SceneStyle {
  const [petal, petal2] = PETALS[Math.floor(random() * PETALS.length)]
  const [skyTop, skyBottom] = SKIES[Math.floor(random() * SKIES.length)]
  return {
    petal,
    petal2,
    center: '#ffc12e',
    skyTop,
    skyBottom,
    ground: random() < 0.5 ? '#3ddc84' : '#6cc644',
    mirror: random() < 0.5,
    petals: 6 + Math.floor(random() * 4),
  }
}

function smallFlower(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.strokeStyle = '#2f7d32'
  g.lineWidth = r * 0.35
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x, y + r * 3)
  g.stroke()
  g.fillStyle = color
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5
    g.beginPath()
    g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#fff3a0'
  g.beginPath()
  g.arc(x, y, r * 0.6, 0, Math.PI * 2)
  g.fill()
}

/** 在 (0,0)-(S,S) 畫整張圖 */
export function drawScene(g: CanvasRenderingContext2D, S: number, st: SceneStyle) {
  g.save()
  if (st.mirror) {
    g.translate(S, 0)
    g.scale(-1, 1)
  }
  // 天空
  const sky = g.createLinearGradient(0, 0, 0, S * 0.7)
  sky.addColorStop(0, st.skyTop)
  sky.addColorStop(1, st.skyBottom)
  g.fillStyle = sky
  g.fillRect(0, 0, S, S)
  // 太陽（左上）
  g.fillStyle = '#ffd23f'
  g.strokeStyle = '#ffb000'
  g.lineWidth = S * 0.012
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    g.beginPath()
    g.moveTo(S * 0.17 + Math.cos(a) * S * 0.1, S * 0.17 + Math.sin(a) * S * 0.1)
    g.lineTo(S * 0.17 + Math.cos(a) * S * 0.145, S * 0.17 + Math.sin(a) * S * 0.145)
    g.stroke()
  }
  g.beginPath()
  g.arc(S * 0.17, S * 0.17, S * 0.08, 0, Math.PI * 2)
  g.fill()
  // 雲（右上）
  g.fillStyle = '#ffffff'
  ;[
    [0.76, 0.16, 0.07],
    [0.84, 0.13, 0.08],
    [0.91, 0.17, 0.06],
    [0.82, 0.2, 0.07],
  ].forEach(([x, y, r]) => {
    g.beginPath()
    g.arc(S * x, S * y, S * r, 0, Math.PI * 2)
    g.fill()
  })
  // 彩虹弧（上中，讓中上塊有特徵）
  ;['#ff4d4d', '#ffc12e', '#3ddc84', '#4c7bf0'].forEach((c, i) => {
    g.strokeStyle = c
    g.lineWidth = S * 0.02
    g.beginPath()
    g.arc(S * 0.5, S * 0.3, S * (0.24 - i * 0.022), Math.PI * 1.15, Math.PI * 1.85)
    g.stroke()
  })
  // 草地（波浪）
  g.fillStyle = st.ground
  g.beginPath()
  g.moveTo(0, S)
  g.lineTo(0, S * 0.72)
  for (let x = 0; x <= S; x += S / 40) g.lineTo(x, S * 0.72 + Math.sin((x / S) * Math.PI * 3) * S * 0.025)
  g.lineTo(S, S)
  g.closePath()
  g.fill()
  // 地面石頭格紋（底部分塊特徵）
  g.fillStyle = 'rgba(0,0,0,0.1)'
  for (let i = 0; i < 7; i++) {
    g.beginPath()
    g.ellipse(S * (0.08 + i * 0.14), S * 0.94, S * 0.04, S * 0.018, 0, 0, Math.PI * 2)
    g.fill()
  }
  // 莖與葉
  g.strokeStyle = '#2f7d32'
  g.lineWidth = S * 0.03
  g.beginPath()
  g.moveTo(S * 0.5, S * 0.5)
  g.quadraticCurveTo(S * 0.47, S * 0.75, S * 0.5, S * 0.98)
  g.stroke()
  g.fillStyle = '#43a047'
  g.beginPath()
  g.ellipse(S * 0.4, S * 0.72, S * 0.09, S * 0.035, -0.5, 0, Math.PI * 2)
  g.fill()
  g.beginPath()
  g.ellipse(S * 0.6, S * 0.8, S * 0.09, S * 0.035, 0.5, 0, Math.PI * 2)
  g.fill()
  // 大花
  const cx = S * 0.5
  const cy = S * 0.46
  for (let ring = 0; ring < 2; ring++) {
    const r = ring === 0 ? S * 0.21 : S * 0.13
    g.fillStyle = ring === 0 ? st.petal : st.petal2
    for (let i = 0; i < st.petals; i++) {
      const a = (i * Math.PI * 2) / st.petals + ring * (Math.PI / st.petals)
      g.save()
      g.translate(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6)
      g.rotate(a)
      g.beginPath()
      g.ellipse(0, 0, r * 0.55, r * 0.26, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  }
  g.fillStyle = st.center
  g.beginPath()
  g.arc(cx, cy, S * 0.075, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#b5651d'
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    g.beginPath()
    g.arc(cx + Math.cos(a) * S * 0.04, cy + Math.sin(a) * S * 0.04, S * 0.008, 0, Math.PI * 2)
    g.fill()
  }
  // 左下、右下的小花與蝴蝶（左中）
  smallFlower(g, S * 0.14, S * 0.8, S * 0.035, '#ffffff')
  smallFlower(g, S * 0.86, S * 0.78, S * 0.035, '#ffe14d')
  g.fillStyle = '#ff9f1c'
  g.save()
  g.translate(S * 0.15, S * 0.5)
  g.rotate(-0.3)
  ;[-1, 1].forEach((side) => {
    g.beginPath()
    g.ellipse(side * S * 0.035, -S * 0.015, S * 0.035, S * 0.025, side * 0.5, 0, Math.PI * 2)
    g.fill()
    g.beginPath()
    g.ellipse(side * S * 0.025, S * 0.02, S * 0.022, S * 0.017, -side * 0.5, 0, Math.PI * 2)
    g.fill()
  })
  g.fillStyle = '#3b2a7a'
  g.fillRect(-S * 0.005, -S * 0.035, S * 0.01, S * 0.07)
  g.restore()
  // 右中：小鳥（簡單的 V 形）
  g.strokeStyle = '#3b2a7a'
  g.lineWidth = S * 0.008
  ;[
    [0.82, 0.45],
    [0.9, 0.52],
  ].forEach(([x, y]) => {
    g.beginPath()
    g.moveTo(S * x - S * 0.03, S * y - S * 0.015)
    g.quadraticCurveTo(S * x - S * 0.012, S * y - S * 0.02, S * x, S * y)
    g.quadraticCurveTo(S * x + S * 0.012, S * y - S * 0.02, S * x + S * 0.03, S * y - S * 0.015)
    g.stroke()
  })
  g.restore()
}
