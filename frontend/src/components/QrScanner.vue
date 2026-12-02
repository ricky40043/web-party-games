<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { parseRoomCode } from '@/utils/roomCode'

/**
 * 全螢幕相機掃描。相機只在這個元件存在時開著；掃到房間 QR Code、關閉或離開頁面都會立刻關掉鏡頭。
 * getUserMedia 只能在 HTTPS（或 localhost）使用；掃描用 jsQR（動態載入，不影響首頁載入速度）。
 */
const emit = defineEmits<{ code: [code: string]; close: [] }>()

const video = ref<HTMLVideoElement | null>(null)
const status = ref<'starting' | 'scanning' | 'error'>('starting')
const errorMsg = ref('')
const hint = ref('')

type Decoder = (data: Uint8ClampedArray, width: number, height: number, opts?: { inversionAttempts?: 'dontInvert' }) => { data: string } | null
let decoder: Decoder | null = null
let stream: MediaStream | null = null
let raf = 0
let lastScan = 0
let stopped = false
let hintTimer: ReturnType<typeof setTimeout> | undefined
const work = document.createElement('canvas')

function fail(msg: string) {
  status.value = 'error'
  errorMsg.value = msg
}

function stopCamera() {
  stopped = true
  cancelAnimationFrame(raf)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  if (video.value) video.value.srcObject = null
}

async function start() {
  if (!navigator.mediaDevices?.getUserMedia) {
    fail(window.isSecureContext ? '這個瀏覽器不支援相機掃描，請直接輸入房號。' : '需要 HTTPS 連線才能使用相機，請直接輸入房號。')
    return
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
  } catch (err) {
    const name = (err as DOMException)?.name
    if (name === 'NotAllowedError' || name === 'SecurityError') fail('沒有相機權限。請在瀏覽器設定裡允許使用相機，或直接輸入房號。')
    else if (name === 'NotFoundError' || name === 'OverconstrainedError') fail('找不到可用的相機，請直接輸入房號。')
    else fail('無法開啟相機，請直接輸入房號。')
    return
  }
  if (stopped) {
    stream.getTracks().forEach((t) => t.stop())
    return
  }
  const v = video.value
  if (!v) return
  v.srcObject = stream
  await v.play().catch(() => {})
  decoder = (await import('jsqr')).default as unknown as Decoder
  if (stopped) return
  status.value = 'scanning'
  raf = requestAnimationFrame(tick)
}

function showHint(msg: string) {
  hint.value = msg
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => (hint.value = ''), 2200)
}

function tick(t: number) {
  if (stopped) return
  raf = requestAnimationFrame(tick)
  if (t - lastScan < 110 || !decoder) return
  lastScan = t
  const v = video.value
  if (!v || v.readyState < 2 || !v.videoWidth) return
  const scale = Math.min(1, 640 / v.videoWidth)
  const w = Math.round(v.videoWidth * scale)
  const h = Math.round(v.videoHeight * scale)
  work.width = w
  work.height = h
  const g = work.getContext('2d', { willReadFrequently: true })
  if (!g) return
  g.drawImage(v, 0, 0, w, h)
  const img = g.getImageData(0, 0, w, h)
  const found = decoder(img.data, w, h, { inversionAttempts: 'dontInvert' })
  if (!found?.data) return
  const code = parseRoomCode(found.data)
  if (code) {
    navigator.vibrate?.(30)
    stopCamera()
    emit('code', code)
  } else {
    showHint('這不是派對遊戲的 QR Code，請掃大螢幕上的那個')
  }
}

onMounted(start)
onBeforeUnmount(() => {
  stopCamera()
  clearTimeout(hintTimer)
})
</script>

<template>
  <div class="fixed inset-0 z-[90] overflow-hidden bg-black" data-testid="qr-scanner">
    <video ref="video" class="absolute inset-0 h-full w-full object-cover" playsinline muted autoplay />

    <!-- 取景框：框外壓暗，四個角用主色，中間一條掃描線 -->
    <div v-if="status !== 'error'" class="pointer-events-none absolute inset-0 grid place-items-center">
      <div class="relative aspect-square w-[68vmin] max-w-[22rem] rounded-[2rem] shadow-[0_0_0_100vmax_rgba(10,6,30,0.62)]">
        <span class="absolute -left-1 -top-1 h-12 w-12 rounded-tl-[2rem] border-l-[6px] border-t-[6px] border-party-400" />
        <span class="absolute -right-1 -top-1 h-12 w-12 rounded-tr-[2rem] border-r-[6px] border-t-[6px] border-party-400" />
        <span class="absolute -bottom-1 -left-1 h-12 w-12 rounded-bl-[2rem] border-b-[6px] border-l-[6px] border-party-400" />
        <span class="absolute -bottom-1 -right-1 h-12 w-12 rounded-br-[2rem] border-b-[6px] border-r-[6px] border-party-400" />
        <span v-if="status === 'scanning'" class="scan-line absolute inset-x-4 h-0.5 rounded bg-party-300 shadow-[0_0_14px_3px_rgba(255,193,46,0.7)]" />
      </div>
    </div>

    <header class="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pb-6 pt-[max(1rem,env(safe-area-inset-top))] bg-gradient-to-b from-black/70 to-transparent">
      <h2 class="text-lg font-black">📷 掃描 QR Code</h2>
      <button data-testid="qr-close" class="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-xl backdrop-blur active:scale-90" aria-label="關閉相機" @click="emit('close')">✕</button>
    </header>

    <footer class="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10 text-center bg-gradient-to-t from-black/80 to-transparent">
      <p v-if="status === 'starting'" class="text-sm text-white/80">正在開啟相機…（請按「允許」使用相機）</p>
      <p v-else-if="status === 'scanning' && !hint" class="text-sm text-white/85">把大螢幕上的 QR Code 放進框裡</p>
      <p v-if="hint" class="rounded-full bg-rose-500/80 px-4 py-1.5 text-sm font-bold" data-testid="qr-hint">{{ hint }}</p>
      <button v-if="status !== 'error'" class="btn-ghost bg-black/40 px-6 py-2.5 text-sm backdrop-blur" @click="emit('close')">改用手動輸入房號</button>
    </footer>

    <div v-if="status === 'error'" class="absolute inset-0 grid place-items-center bg-[#1b1340] p-6" data-testid="qr-error">
      <div class="w-full max-w-sm rounded-[2rem] border border-white/15 bg-white/10 p-6 text-center">
        <div class="text-5xl">📵</div>
        <p class="mt-3 text-base font-bold leading-relaxed">{{ errorMsg }}</p>
        <button class="btn-primary mt-5 w-full py-3.5 text-lg" @click="emit('close')">輸入房號加入</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scan-line {
  animation: scan 2.2s ease-in-out infinite;
}
@keyframes scan {
  0%,
  100% {
    top: 8%;
  }
  50% {
    top: 92%;
  }
}
</style>
