/**
 * 五張程式畫的原創圖：每張都有「上天下地」的漸層，讓每一塊都看得出哪邊朝上。
 */
type Draw = (g: CanvasRenderingContext2D, S: number) => void

function vgrad(g: CanvasRenderingContext2D, S: number, stops: [number, string][]) {
  const gr = g.createLinearGradient(0, 0, 0, S)
  stops.forEach(([t, c]) => gr.addColorStop(t, c))
  g.fillStyle = gr
  g.fillRect(0, 0, S, S)
}

function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fillStyle = fill
  g.fill()
}

function poly(g: CanvasRenderingContext2D, pts: number[][], S: number, fill: string) {
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S)))
  g.closePath()
  g.fillStyle = fill
  g.fill()
}

/** 小房子與太陽 */
const house: Draw = (g, S) => {
  vgrad(g, S, [
    [0, '#5ec8ff'],
    [0.62, '#d6f3ff'],
    [0.62, '#5fd068'],
    [1, '#2f9e44'],
  ])
  circle(g, S * 0.8, S * 0.18, S * 0.1, '#ffd23f')
  circle(g, S * 0.2, S * 0.15, S * 0.06, '#fff')
  circle(g, S * 0.27, S * 0.13, S * 0.07, '#fff')
  circle(g, S * 0.33, S * 0.16, S * 0.05, '#fff')
  // 牆與屋頂
  g.fillStyle = '#ffe0b3'
  g.fillRect(S * 0.25, S * 0.45, S * 0.5, S * 0.35)
  poly(g, [[0.18, 0.47], [0.5, 0.22], [0.82, 0.47]], S, '#e8590c')
  g.fillStyle = '#8d5524'
  g.fillRect(S * 0.44, S * 0.6, S * 0.12, S * 0.2)
  g.fillStyle = '#74c0fc'
  g.fillRect(S * 0.3, S * 0.52, S * 0.1, S * 0.1)
  g.fillRect(S * 0.6, S * 0.52, S * 0.1, S * 0.1)
  g.fillStyle = '#c92a2a'
  g.fillRect(S * 0.64, S * 0.26, S * 0.06, S * 0.12)
  // 小路
  poly(g, [[0.46, 0.8], [0.54, 0.8], [0.62, 1], [0.38, 1]], S, '#e9c46a')
  // 花
  ;[0.1, 0.18, 0.84, 0.92].forEach((x, i) => circle(g, S * x, S * 0.86, S * 0.025, i % 2 ? '#ff5ca8' : '#ffe14d'))
}

/** 夜空火箭 */
const rocket: Draw = (g, S) => {
  vgrad(g, S, [
    [0, '#0b1d51'],
    [0.75, '#3b2a7a'],
    [0.75, '#8d99ae'],
    [1, '#5c677d'],
  ])
  const stars = [
    [0.1, 0.1], [0.3, 0.2], [0.85, 0.08], [0.7, 0.3], [0.15, 0.45], [0.9, 0.5], [0.55, 0.06], [0.25, 0.62], [0.8, 0.65],
  ]
  stars.forEach(([x, y]) => circle(g, S * x, S * y, S * 0.012, '#fff6a8'))
  // 月亮（左上，缺一角）
  circle(g, S * 0.18, S * 0.22, S * 0.09, '#ffe8a3')
  circle(g, S * 0.22, S * 0.19, S * 0.08, '#13245c')
  // 火箭（直立）
  g.fillStyle = '#f1f3f5'
  g.beginPath()
  g.moveTo(S * 0.6, S * 0.12)
  g.quadraticCurveTo(S * 0.72, S * 0.3, S * 0.68, S * 0.62)
  g.lineTo(S * 0.52, S * 0.62)
  g.quadraticCurveTo(S * 0.48, S * 0.3, S * 0.6, S * 0.12)
  g.fill()
  poly(g, [[0.6, 0.12], [0.665, 0.24], [0.535, 0.24]], S, '#e03131')
  circle(g, S * 0.6, S * 0.36, S * 0.045, '#4dabf7')
  poly(g, [[0.52, 0.5], [0.44, 0.66], [0.52, 0.62]], S, '#e03131')
  poly(g, [[0.68, 0.5], [0.76, 0.66], [0.68, 0.62]], S, '#e03131')
  // 火焰往下
  poly(g, [[0.53, 0.62], [0.6, 0.86], [0.67, 0.62]], S, '#ff922b')
  poly(g, [[0.56, 0.62], [0.6, 0.76], [0.64, 0.62]], S, '#ffe066')
  // 地面發射台
  g.fillStyle = '#495057'
  g.fillRect(S * 0.4, S * 0.86, S * 0.4, S * 0.04)
  g.fillRect(S * 0.05, S * 0.9, S * 0.2, S * 0.1)
}

/** 魚缸 */
const fishTank: Draw = (g, S) => {
  vgrad(g, S, [
    [0, '#a5f3ff'],
    [0.8, '#1c7ed6'],
    [0.8, '#f4d58d'],
    [1, '#e0b04f'],
  ])
  // 水草
  g.strokeStyle = '#2b8a3e'
  g.lineWidth = S * 0.025
  ;[0.12, 0.2, 0.85].forEach((x) => {
    g.beginPath()
    g.moveTo(S * x, S * 0.9)
    g.quadraticCurveTo(S * (x + 0.06), S * 0.7, S * x, S * 0.5)
    g.stroke()
  })
  // 魚（朝右）
  const fish = (x: number, y: number, r: number, c: string) => {
    g.fillStyle = c
    g.beginPath()
    g.ellipse(S * x, S * y, S * r, S * r * 0.6, 0, 0, Math.PI * 2)
    g.fill()
    poly(g, [[x - r * 0.8, y], [x - r * 1.6, y - r * 0.6], [x - r * 1.6, y + r * 0.6]], S, c)
    circle(g, S * (x + r * 0.5), S * (y - r * 0.15), S * r * 0.15, '#fff')
    circle(g, S * (x + r * 0.55), S * (y - r * 0.15), S * r * 0.08, '#000')
  }
  fish(0.62, 0.35, 0.13, '#ff922b')
  fish(0.3, 0.62, 0.08, '#f06595')
  fish(0.75, 0.7, 0.06, '#ffd43b')
  // 泡泡往上
  ;[
    [0.7, 0.2, 0.02],
    [0.74, 0.12, 0.015],
    [0.78, 0.05, 0.01],
    [0.35, 0.3, 0.018],
    [0.33, 0.2, 0.012],
  ].forEach(([x, y, r]) => {
    g.strokeStyle = '#fff'
    g.lineWidth = S * 0.006
    g.beginPath()
    g.arc(S * x, S * y, S * r, 0, Math.PI * 2)
    g.stroke()
  })
  // 沙裡的貝殼與石頭
  circle(g, S * 0.45, S * 0.9, S * 0.04, '#adb5bd')
  circle(g, S * 0.58, S * 0.92, S * 0.03, '#868e96')
  poly(g, [[0.88, 0.95], [0.94, 0.86], [1, 0.95]], S, '#ffa8a8')
}

/** 蘋果樹 */
const appleTree: Draw = (g, S) => {
  vgrad(g, S, [
    [0, '#ffd8a8'],
    [0.7, '#fff4e6'],
    [0.7, '#94d82d'],
    [1, '#5c940d'],
  ])
  g.fillStyle = '#8d5524'
  g.fillRect(S * 0.44, S * 0.45, S * 0.12, S * 0.4)
  circle(g, S * 0.5, S * 0.32, S * 0.26, '#2f9e44')
  circle(g, S * 0.32, S * 0.4, S * 0.15, '#37b24d')
  circle(g, S * 0.68, S * 0.4, S * 0.15, '#37b24d')
  ;[
    [0.4, 0.25], [0.6, 0.2], [0.3, 0.45], [0.7, 0.48], [0.52, 0.42],
  ].forEach(([x, y]) => {
    circle(g, S * x, S * y, S * 0.035, '#e03131')
    g.fillStyle = '#5c3d1e'
    g.fillRect(S * x - S * 0.004, S * y - S * 0.05, S * 0.008, S * 0.02)
  })
  // 掉在地上的蘋果與籃子
  circle(g, S * 0.22, S * 0.86, S * 0.035, '#e03131')
  g.fillStyle = '#b5651d'
  g.beginPath()
  g.moveTo(S * 0.68, S * 0.8)
  g.lineTo(S * 0.9, S * 0.8)
  g.lineTo(S * 0.86, S * 0.94)
  g.lineTo(S * 0.72, S * 0.94)
  g.closePath()
  g.fill()
  // 鳥（右上）
  g.strokeStyle = '#495057'
  g.lineWidth = S * 0.01
  g.beginPath()
  g.moveTo(S * 0.82, S * 0.1)
  g.quadraticCurveTo(S * 0.86, S * 0.06, S * 0.88, S * 0.11)
  g.quadraticCurveTo(S * 0.9, S * 0.06, S * 0.94, S * 0.1)
  g.stroke()
  circle(g, S * 0.12, S * 0.12, S * 0.07, '#ff922b')
}

/** 帆船與海 */
const sailboat: Draw = (g, S) => {
  vgrad(g, S, [
    [0, '#ff8fab'],
    [0.55, '#ffe5b4'],
    [0.55, '#4dabf7'],
    [1, '#1864ab'],
  ])
  circle(g, S * 0.22, S * 0.5, S * 0.12, '#ffd23f')
  g.fillStyle = '#4dabf7'
  g.fillRect(0, S * 0.55, S, S * 0.45)
  // 浪
  g.strokeStyle = '#d0ebff'
  g.lineWidth = S * 0.012
  for (let row = 0; row < 3; row++) {
    g.beginPath()
    for (let x = 0; x <= S; x += S / 20) g.lineTo(x, S * (0.7 + row * 0.1) + Math.sin(x / (S * 0.05) + row) * S * 0.01)
    g.stroke()
  }
  // 船
  poly(g, [[0.45, 0.66], [0.9, 0.66], [0.82, 0.76], [0.52, 0.76]], S, '#8d5524')
  g.fillStyle = '#5c3d1e'
  g.fillRect(S * 0.66, S * 0.2, S * 0.015, S * 0.46)
  poly(g, [[0.68, 0.22], [0.68, 0.62], [0.9, 0.62]], S, '#ffffff')
  poly(g, [[0.655, 0.28], [0.655, 0.62], [0.5, 0.62]], S, '#ff6b6b')
  poly(g, [[0.675, 0.2], [0.675, 0.14], [0.74, 0.17]], S, '#fab005')
  // 海鷗
  g.strokeStyle = '#343a40'
  g.lineWidth = S * 0.008
  ;[
    [0.35, 0.15],
    [0.45, 0.25],
  ].forEach(([x, y]) => {
    g.beginPath()
    g.moveTo(S * (x - 0.04), S * y)
    g.quadraticCurveTo(S * (x - 0.02), S * (y - 0.03), S * x, S * y)
    g.quadraticCurveTo(S * (x + 0.02), S * (y - 0.03), S * (x + 0.04), S * y)
    g.stroke()
  })
  // 海星
  circle(g, S * 0.15, S * 0.9, S * 0.03, '#ff922b')
}

export const SCENES: { name: string; draw: Draw }[] = [
  { name: '小房子', draw: house },
  { name: '火箭', draw: rocket },
  { name: '魚缸', draw: fishTank },
  { name: '蘋果樹', draw: appleTree },
  { name: '帆船', draw: sailboat },
]
