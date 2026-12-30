<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { consumeInterval, createAwardTimeline, type AwardTimeline } from '@/sdk/three/award-timeline'
import { detectSoftwareRenderer } from '@/sdk/three/lobby-frame-pacing'

const props = withDefaults(defineProps<{ mode?: 'round' | 'grand'; timeline?: AwardTimeline }>(), { mode: 'round' })
const canvasRef = ref<HTMLCanvasElement | null>(null)

interface Confetti {
  x: number
  y: number
  vx: number
  vy: number
  w: number
  h: number
  color: string
  rot: number
  vRot: number
  tilt: number
  vTilt: number
  life: number
  maxLife: number
}

interface FireworkSpark {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  size: number
  alpha: number
  decay: number
  trail: { x: number; y: number }[]
}

interface Rocket {
  x: number
  y: number
  vx: number
  vy: number
  targetY: number
  color: string
}

const COLORS = ['#ffd23f', '#ff4d6d', '#38bdf8', '#4ade80', '#c084fc', '#fb923c', '#f472b6', '#ffffff']

let rafId = 0
let frameTimer: ReturnType<typeof setTimeout> | undefined
let detachVisibility: (() => void) | null = null
let disposed = false
let resizeObs: ResizeObserver | null = null

onMounted(() => {
  disposed = false
  rafId = 0
  frameTimer = undefined
  const activeTimeline = props.timeline ?? createAwardTimeline()
  detachVisibility = props.timeline ? null : activeTimeline.attachVisibility()
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const soft = detectSoftwareRenderer()
  const scale = (n: number) => (soft ? Math.max(4, Math.round(n * 0.3)) : n)
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  let width = 1280
  let height = 720
  const resize = () => {
    const rect = canvas.getBoundingClientRect()
    const dpr = soft ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    width = Math.max(300, rect.width || window.innerWidth)
    height = Math.max(200, rect.height || window.innerHeight)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  resize()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(resize)
    resizeObs.observe(canvas)
  }

  const confetti: Confetti[] = []
  const sparks: FireworkSpark[] = []
  const rockets: Rocket[] = []

  const spawnCannon = (fromLeft: boolean, count: number) => {
    const ox = fromLeft ? width * 0.08 : width * 0.92
    const oy = height * 0.85
    for (let i = 0; i < count; i++) {
      const angle = (fromLeft ? -Math.PI * 0.34 : -Math.PI * 0.66) + (Math.random() - 0.5) * 0.55
      const speed = 380 + Math.random() * 440
      confetti.push({
        x: ox + (Math.random() - 0.5) * 24,
        y: oy + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: 7 + Math.random() * 7,
        h: 4 + Math.random() * 5,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        tilt: Math.random() * Math.PI * 2,
        vTilt: 5 + Math.random() * 7,
        life: 0,
        maxLife: 3.4 + Math.random() * 2.2,
      })
    }
  }

  const spawnRain = (count: number) => {
    for (let i = 0; i < count; i++) {
      confetti.push({
        x: Math.random() * width,
        y: -15 - Math.random() * height * 0.25,
        vx: (Math.random() - 0.5) * 65,
        vy: 95 + Math.random() * 145,
        w: 7 + Math.random() * 8,
        h: 4 + Math.random() * 5,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 8,
        tilt: Math.random() * Math.PI * 2,
        vTilt: 4 + Math.random() * 7,
        life: 0,
        maxLife: 5.5 + Math.random() * 2.5,
      })
    }
  }

  const launchRocket = () => {
    rockets.push({
      x: width * (0.14 + Math.random() * 0.72),
      y: height + 10,
      vx: (Math.random() - 0.5) * 90,
      vy: -(height * (0.85 + Math.random() * 0.35)),
      targetY: height * (0.12 + Math.random() * 0.32),
      color: COLORS[Math.floor(Math.random() * (COLORS.length - 1))],
    })
  }

  const explode = (x: number, y: number, baseColor: string) => {
    const count = scale(props.mode === 'grand' ? 54 : 28)
    const altColor = COLORS[Math.floor(Math.random() * COLORS.length)]
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16
      const speed = 90 + Math.random() * (props.mode === 'grand' ? 280 : 180)
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? baseColor : altColor,
        size: 2.2 + Math.random() * 2.6,
        alpha: 1,
        decay: 0.65 + Math.random() * 0.55,
        trail: [],
      })
    }
  }

  // 初始大爆發
  spawnCannon(true, scale(props.mode === 'grand' ? 55 : 34))
  spawnCannon(false, scale(props.mode === 'grand' ? 55 : 34))
  if (props.mode === 'grand') {
    spawnRain(scale(65))
    explode(width * 0.25, height * 0.24, '#ffd23f')
    explode(width * 0.75, height * 0.22, '#ff4d6d')
    explode(width * 0.5, height * 0.18, '#38bdf8')
  } else {
    explode(width * 0.22, height * 0.25, '#ffd23f')
    explode(width * 0.78, height * 0.25, '#38bdf8')
  }

  const stepper = activeTimeline.createStepper()
  let rocketAcc = 0
  let rainAcc = 0
  let cannonAcc = 0

  const tick = () => {
    rafId = 0
    if (disposed) return
    const step = stepper.step()
    const elapsed = step.elapsedSec

    ctx.clearRect(0, 0, width, height)

    // 舞台雙側掃射聚光燈束（grand 模式更華麗）
    const beamCount = props.mode === 'grand' ? 4 : 2
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < beamCount; i++) {
      const baseX = width * ((i + 0.5) / beamCount)
      const sway = Math.sin(elapsed * (0.9 + i * 0.25) + i * 1.7) * (props.mode === 'grand' ? 0.42 : 0.28)
      const beamColor = i % 2 === 0 ? '255, 215, 80' : '96, 195, 255'
      const grad = ctx.createLinearGradient(baseX, height, baseX + Math.sin(sway) * height * 1.1, 0)
      grad.addColorStop(0, `rgba(${beamColor}, ${props.mode === 'grand' ? 0.16 : 0.08})`)
      grad.addColorStop(0.65, `rgba(${beamColor}, ${props.mode === 'grand' ? 0.06 : 0.03})`)
      grad.addColorStop(1, `rgba(${beamColor}, 0)`)
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.moveTo(baseX - 24, height)
      ctx.lineTo(baseX + 24, height)
      ctx.lineTo(baseX + Math.sin(sway) * height * 1.1 + 140, 0)
      ctx.lineTo(baseX + Math.sin(sway) * height * 1.1 - 140, 0)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()

    if (!reduced) {
      const rainEmit = consumeInterval(rainAcc, step.deltaSec, props.mode === 'grand' ? 0.14 : 0.32, 3)
      rainAcc = rainEmit.nextAcc
      for (let i = 0; i < rainEmit.count; i++) spawnRain(scale(props.mode === 'grand' ? 5 : 2))
      if (props.mode === 'grand') {
        const rocketEmit = consumeInterval(rocketAcc, step.deltaSec, 0.65, 2)
        rocketAcc = rocketEmit.nextAcc
        for (let i = 0; i < rocketEmit.count; i++) launchRocket()
        const cannonEmit = consumeInterval(cannonAcc, step.deltaSec, 3.8, 1)
        cannonAcc = cannonEmit.nextAcc
        for (let i = 0; i < cannonEmit.count; i++) {
          spawnCannon(true, scale(26))
          spawnCannon(false, scale(26))
        }
      }
    }

    // 物理推進採用有限次小步，繪製維持每幀一次
    for (const subDt of step.subSteps) {
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]
        r.x += r.vx * subDt
        r.y += r.vy * subDt
        r.vy += 460 * subDt
        if (r.y <= r.targetY || r.vy >= -40) {
          explode(r.x, r.y, r.color)
          rockets.splice(i, 1)
        }
      }

      const sparkDrag = Math.pow(0.97, subDt * 60)
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.trail.push({ x: s.x, y: s.y })
        if (s.trail.length > 6) s.trail.shift()
        s.vx *= sparkDrag
        s.vy = s.vy * sparkDrag + 165 * subDt
        s.x += s.vx * subDt
        s.y += s.vy * subDt
        s.alpha -= s.decay * subDt
        if (s.alpha <= 0) sparks.splice(i, 1)
      }

      const confettiDrag = Math.pow(0.985, subDt * 60)
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i]
        c.life += subDt
        c.vx *= confettiDrag
        c.vy += 320 * subDt
        c.vy = Math.min(c.vy, 280)
        c.x += c.vx * subDt + Math.sin(c.tilt) * 28 * subDt
        c.y += c.vy * subDt
        c.rot += c.vRot * subDt
        c.tilt += c.vTilt * subDt
        if (c.life >= c.maxLife || c.y > height + 30) confetti.splice(i, 1)
      }
    }

    // 繪製煙火火箭
    for (const r of rockets) {
      ctx.save()
      ctx.fillStyle = '#ffffff'
      if (!soft) {
        ctx.shadowColor = r.color
        ctx.shadowBlur = 12
      }
      ctx.beginPath()
      ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // 繪製煙火火花
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const s of sparks) {
      if (s.trail.length > 1) {
        ctx.strokeStyle = s.color
        ctx.globalAlpha = s.alpha * 0.55
        ctx.lineWidth = s.size * 0.7
        ctx.beginPath()
        ctx.moveTo(s.trail[0].x, s.trail[0].y)
        for (let k = 1; k < s.trail.length; k++) ctx.lineTo(s.trail[k].x, s.trail[k].y)
        ctx.stroke()
      }
      ctx.globalAlpha = s.alpha
      ctx.fillStyle = s.color
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // 繪製彩帶紙花
    for (const c of confetti) {
      const alpha = c.life > c.maxLife - 0.6 ? Math.max(0, (c.maxLife - c.life) / 0.6) : 1
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(c.x, c.y)
      ctx.rotate(c.rot)
      ctx.scale(1, Math.max(0.2, Math.abs(Math.cos(c.tilt))))
      ctx.fillStyle = c.color
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h)
      ctx.restore()
    }

    if (soft) {
      frameTimer = setTimeout(() => {
        frameTimer = undefined
        if (!disposed) rafId = requestAnimationFrame(tick)
      }, 100)
    } else {
      rafId = requestAnimationFrame(tick)
    }
  }

  rafId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  disposed = true
  detachVisibility?.()
  detachVisibility = null
  if (frameTimer !== undefined) {
    clearTimeout(frameTimer)
    frameTimer = undefined
  }
  cancelAnimationFrame(rafId)
  rafId = 0
  resizeObs?.disconnect()
  resizeObs = null
})
</script>

<template>
  <canvas ref="canvasRef" class="pointer-events-none fixed inset-0 z-10 h-full w-full" aria-hidden="true" />
</template>
