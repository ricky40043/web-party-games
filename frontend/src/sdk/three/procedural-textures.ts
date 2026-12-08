import * as THREE from 'three'

export type SurfacePattern =
  | 'grass'
  | 'sand'
  | 'water'
  | 'snow'
  | 'stone'
  | 'lava'
  | 'wood'
  | 'metal'

function makeCanvas(size = 256): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  return { canvas, ctx }
}

function seededNoise(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * 產生灰階/微色調程序化細節貼圖，與 MeshStandardMaterial.color 或 InstancedMesh instanceColor 相乘，
 * 讓地面、水面、牆面與建築呈現更自然逼真的質感，擺脫純色塑膠感。
 */
export function createSurfaceTexture(pattern: SurfacePattern, repeat = 1): THREE.CanvasTexture | null {
  const created = makeCanvas(256)
  if (!created) return null
  const { canvas, ctx } = created
  const size = canvas.width
  const rand = seededNoise(pattern.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17))

  // 基底中灰白，讓材質本身色彩與 instanceColor 能完整呈現
  ctx.fillStyle = '#efefef'
  ctx.fillRect(0, 0, size, size)

  if (pattern === 'grass') {
    // 細膩草地斑駁與草葉筆觸
    for (let i = 0; i < 420; i++) {
      const x = rand() * size
      const y = rand() * size
      const r = 6 + rand() * 20
      const v = 212 + Math.floor(rand() * 38)
      ctx.fillStyle = `rgba(${v - 10}, ${v + 4}, ${v - 14}, 0.22)`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.lineWidth = 1.4
    for (let i = 0; i < 650; i++) {
      const x = rand() * size
      const y = rand() * size
      const len = 4 + rand() * 7
      const tilt = (rand() - 0.5) * 4
      const v = 185 + Math.floor(rand() * 65)
      ctx.strokeStyle = `rgba(${v - 12}, ${v + 8}, ${v - 16}, 0.35)`
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + tilt, y - len)
      ctx.stroke()
    }
  } else if (pattern === 'sand') {
    // 沙丘風吹波紋與細沙顆粒
    for (let y = 0; y < size; y += 3) {
      const wave = Math.sin((y / size) * Math.PI * 10) * 14
      const v = 228 + Math.floor(wave)
      ctx.fillStyle = `rgba(${v}, ${v - 6}, ${v - 16}, 0.45)`
      ctx.fillRect(0, y, size, 3)
    }
    for (let i = 0; i < 900; i++) {
      const x = rand() * size
      const y = rand() * size
      const v = 195 + Math.floor(rand() * 60)
      ctx.fillStyle = `rgba(${v}, ${v - 8}, ${v - 18}, 0.32)`
      ctx.fillRect(x, y, 2, 2)
    }
  } else if (pattern === 'water') {
    // 水面波光焦散與柔和水紋
    ctx.fillStyle = '#dceef6'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * size
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.42)' : 'rgba(170,215,235,0.34)'
      ctx.lineWidth = 2 + rand() * 3
      ctx.beginPath()
      for (let x = 0; x <= size; x += 16) {
        const dy = Math.sin((x / size) * Math.PI * 4 + i * 0.9) * 4.5
        if (x === 0) ctx.moveTo(x, y + dy)
        else ctx.lineTo(x, y + dy)
      }
      ctx.stroke()
    }
    for (let i = 0; i < 90; i++) {
      const x = rand() * size
      const y = rand() * size
      const r = 4 + rand() * 14
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.ellipse(x, y, r, r * 0.38, (rand() - 0.5) * 0.4, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (pattern === 'snow') {
    // 雪地柔和起伏與結晶微光
    ctx.fillStyle = '#f5f9fc'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 120; i++) {
      const x = rand() * size
      const y = rand() * size
      const r = 10 + rand() * 28
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(205,224,240,0.26)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 240; i++) {
      const x = rand() * size
      const y = rand() * size
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.fillRect(x, y, 2, 2)
    }
  } else if (pattern === 'lava') {
    // 火山岩與熾熱裂縫脈絡
    ctx.fillStyle = '#c8bab8'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 160; i++) {
      const x = rand() * size
      const y = rand() * size
      const r = 8 + rand() * 22
      ctx.fillStyle = `rgba(95, 80, 88, ${0.15 + rand() * 0.2})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(255, 220, 160, 0.55)'
    ctx.lineWidth = 2.2
    for (let i = 0; i < 14; i++) {
      let x = rand() * size
      let y = rand() * size
      ctx.beginPath()
      ctx.moveTo(x, y)
      for (let s = 0; s < 6; s++) {
        x += (rand() - 0.5) * 44
        y += (rand() - 0.5) * 44
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  } else if (pattern === 'wood') {
    // 溫潤木紋與接縫
    for (let y = 0; y < size; y += 2) {
      const n = Math.sin(y * 0.14) * 10 + (rand() - 0.5) * 12
      const v = Math.max(185, Math.min(250, Math.floor(228 + n)))
      ctx.fillStyle = `rgb(${v}, ${v - 6}, ${v - 14})`
      ctx.fillRect(0, y, size, 2)
    }
    ctx.fillStyle = 'rgba(90,70,55,0.22)'
    for (let y = 0; y < size; y += 64) ctx.fillRect(0, y, size, 2)
  } else if (pattern === 'metal') {
    // 細拉絲金屬面板接縫
    ctx.fillStyle = '#e5e9ef'
    ctx.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 2) {
      const v = 220 + Math.floor(rand() * 26)
      ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v + 6}, 0.35)`
      ctx.fillRect(0, y, size, 1)
    }
    ctx.strokeStyle = 'rgba(110,125,145,0.28)'
    ctx.lineWidth = 2
    ctx.strokeRect(4, 4, size - 8, size - 8)
    ctx.strokeRect(size / 2, 4, size / 2 - 4, size - 8)
  } else {
    // stone: 石磚/鋪面與自然微噪點
    const step = 64
    for (let row = 0; row < size / step; row++) {
      const offset = (row % 2) * (step / 2)
      for (let col = -1; col <= size / step; col++) {
        const v = 214 + Math.floor(rand() * 34)
        ctx.fillStyle = `rgb(${v}, ${v}, ${v - 4})`
        ctx.fillRect(col * step + offset + 2, row * step + 2, step - 4, step - 4)
      }
    }
    for (let i = 0; i < 650; i++) {
      const x = rand() * size
      const y = rand() * size
      const v = 180 + Math.floor(rand() * 70)
      ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.25)`
      ctx.fillRect(x, y, 2, 2)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}
