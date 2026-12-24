<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CANVAS_SIZE, MAX_CHUNK_INTS, type InkStroke } from './logic'

const props = defineProps<{
  strokes: InkStroke[]
  tick: number
  editable?: boolean
  color?: string
  width?: number
}>()

const emit = defineEmits<{
  chunk: [payload: { id: number; c: string; w: number; pts: number[] }]
  localChange: []
}>()

const canvas = ref<HTMLCanvasElement>()
let ctx: CanvasRenderingContext2D | null = null
let scale = 1
let drawnList: InkStroke[] | null = null
let drawnStrokes = 0
let drawnPts = 0
let frame = 0
let observer: ResizeObserver | undefined
let drawing = false
let strokeSeq = 0
let pendingStroke: { id: number; c: string; w: number; pts: number[] } | null = null
let flushTimer: ReturnType<typeof setInterval> | null = null

function styleFor(s: InkStroke) {
  ctx!.strokeStyle = s.c
  ctx!.fillStyle = s.c
  ctx!.lineWidth = s.w * scale
}

function segment(s: InkStroke, from: number) {
  const p = s.pts
  if (from === 0) {
    if (p.length === 2) {
      ctx!.beginPath()
      ctx!.arc(p[0] * scale, p[1] * scale, (s.w * scale) / 2, 0, Math.PI * 2)
      ctx!.fill()
      return
    }
    from = 2
  }
  if (from >= p.length) return
  ctx!.beginPath()
  ctx!.moveTo(p[from - 2] * scale, p[from - 1] * scale)
  for (let i = from; i < p.length; i += 2) ctx!.lineTo(p[i] * scale, p[i + 1] * scale)
  ctx!.stroke()
}

function paint() {
  frame = 0
  if (!ctx || !canvas.value) return
  const list = props.strokes
  if (list !== drawnList || list.length < drawnStrokes) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.value.width, canvas.value.height)
    drawnList = list
    drawnStrokes = 0
    drawnPts = 0
  }
  for (let i = Math.max(0, drawnStrokes - 1); i < list.length; i++) {
    const s = list[i]
    const from = i === drawnStrokes - 1 ? drawnPts : 0
    styleFor(s)
    segment(s, from)
    drawnPts = s.pts.length
  }
  drawnStrokes = list.length
}

function schedule(full = false) {
  if (full) drawnList = null
  if (!frame) frame = requestAnimationFrame(paint)
}

function resize() {
  const el = canvas.value
  if (!el) return
  const size = Math.round(Math.min(el.clientWidth || 300, el.clientHeight || 300) * Math.min(2, devicePixelRatio || 1))
  if (size > 0 && (el.width !== size || el.height !== size)) {
    el.width = el.height = size
    scale = size / CANVAS_SIZE
    ctx = el.getContext('2d')
    if (ctx) {
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }
    schedule(true)
  }
}

watch(() => props.tick, () => schedule())
watch(() => props.strokes, () => schedule(true))

function preventTouch(e: TouchEvent) {
  if (props.editable) e.preventDefault()
}

function flushPending() {
  if (!pendingStroke || pendingStroke.pts.length === 0) return
  const pts = pendingStroke.pts
  for (let i = 0; i < pts.length; i += MAX_CHUNK_INTS) {
    emit('chunk', {
      id: pendingStroke.id,
      c: pendingStroke.c,
      w: pendingStroke.w,
      pts: pts.slice(i, i + MAX_CHUNK_INTS),
    })
  }
  pendingStroke.pts = []
}

function point(e: PointerEvent): [number, number] {
  const r = canvas.value!.getBoundingClientRect()
  const clamp = (v: number) => Math.max(0, Math.min(CANVAS_SIZE, Math.round(v)))
  return [
    clamp(((e.clientX - r.left) * CANVAS_SIZE) / Math.max(1, r.width)),
    clamp(((e.clientY - r.top) * CANVAS_SIZE) / Math.max(1, r.height)),
  ]
}

function down(e: PointerEvent) {
  if (!props.editable || (e.pointerType === 'mouse' && e.button !== 0)) return
  e.preventDefault()
  drawing = true
  try { canvas.value?.setPointerCapture(e.pointerId) } catch {}
  const [x, y] = point(e)
  const id = ++strokeSeq
  const c = props.color ?? '#1f2a24'
  const w = Math.round(props.width ?? 12)
  props.strokes.push({ id, c, w, pts: [x, y] })
  pendingStroke = { id, c, w, pts: [x, y] }
  emit('localChange')
  schedule()
}

function move(e: PointerEvent) {
  if (!drawing || !pendingStroke) return
  e.preventDefault()
  const current = props.strokes[props.strokes.length - 1]
  if (!current || current.id !== pendingStroke.id) return
  const events = e.getCoalescedEvents?.() ?? [e]
  for (const ev of events.length ? events : [e]) {
    const [x, y] = point(ev)
    const n = current.pts.length
    if (n >= 2 && Math.abs(current.pts[n - 2] - x) + Math.abs(current.pts[n - 1] - y) < 3) continue
    current.pts.push(x, y)
    pendingStroke.pts.push(x, y)
  }
  if (pendingStroke.pts.length >= MAX_CHUNK_INTS) flushPending()
  schedule()
}

function up(e?: PointerEvent) {
  if (e && e.cancelable) e.preventDefault()
  if (!drawing) return
  drawing = false
  flushPending()
  pendingStroke = null
}

onMounted(() => {
  resize()
  observer = new ResizeObserver(resize)
  if (canvas.value) {
    observer.observe(canvas.value)
    canvas.value.addEventListener('touchstart', preventTouch, { passive: false })
    canvas.value.addEventListener('touchmove', preventTouch, { passive: false })
    canvas.value.addEventListener('touchend', preventTouch, { passive: false })
  }
  flushTimer = setInterval(flushPending, 60)
})

onBeforeUnmount(() => {
  if (flushTimer) clearInterval(flushTimer)
  flushPending()
  observer?.disconnect()
  cancelAnimationFrame(frame)
  if (canvas.value) {
    canvas.value.removeEventListener('touchstart', preventTouch)
    canvas.value.removeEventListener('touchmove', preventTouch)
    canvas.value.removeEventListener('touchend', preventTouch)
  }
})
</script>

<template>
  <canvas
    ref="canvas"
    data-testid="dg-canvas"
    class="aspect-square h-full max-h-full w-full max-w-full touch-none select-none rounded-2xl bg-white shadow-inner"
    :class="editable ? 'cursor-crosshair' : ''"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @lostpointercapture="up"
  />
</template>
