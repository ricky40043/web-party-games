<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSocketStore } from '@/stores/socket'
import { playableGames } from '@/games/registry'
import RoomCodeInput from '@/components/RoomCodeInput.vue'
import HomeIntro from '@/components/HomeIntro.vue'
import { isValidRoomCode } from '@/utils/roomCode'
import { checkRoom } from '@/utils/roomCheck'
import { computeJoinCardScrollTop, evaluateKeyboardViewport } from '@/utils/mobileKeyboardAlign'

// 相機掃描只在按下按鈕時才載入（連 QR 解碼庫一起延後載入）
const QrScanner = defineAsyncComponent(() => import('@/components/QrScanner.vue'))

const socket = useSocketStore()
const router = useRouter()
const hostName = ref('')
const code = ref('')
const scanning = ref(false)
const checking = ref(false)
const roomError = ref('')
let checkCtrl: AbortController | null = null
let checkSeq = 0

const canJoin = computed(() => isValidRoomCode(code.value) && !checking.value)

async function verifyCode(roomCode: string) {
  checkCtrl?.abort()
  const ctrl = new AbortController()
  checkCtrl = ctrl
  const seq = ++checkSeq
  checking.value = true
  const res = await checkRoom(roomCode, ctrl.signal)
  if (seq !== checkSeq || ctrl.signal.aborted) return null
  checking.value = false
  if (res.status === 'not_found' || res.status === 'full') {
    roomError.value = res.message
    return false
  }
  roomError.value = ''
  return true
}

watch(code, (val) => {
  roomError.value = ''
  checkCtrl?.abort()
  checking.value = false
  if (isValidRoomCode(val)) void verifyCode(val)
})
onBeforeUnmount(() => {
  checkCtrl?.abort()
  editing = false
  clearFollow()
  window.clearTimeout(restoreTimer)
  window.removeEventListener('resize', onKeyboardViewport)
  window.visualViewport?.removeEventListener('resize', onKeyboardViewport)
  window.visualViewport?.removeEventListener('scroll', onKeyboardViewport)
})

// iOS can shrink only the visual viewport while the homepage's own scroll
// container keeps its original height. Align the whole join card, not just
// the transparent native input, and leave enough scroll range below it.
const joinSection = ref<HTMLElement | null>(null)
const keyboardPad = ref(0)
let scrollRoot: HTMLElement | null = null
let savedScroll = 0
let baselineHeight = 0
let keyboardSeen = false
let editing = false
let frame = 0
let restoreTimer = 0
let followTimers: number[] = []
const viewportHeight = () => window.visualViewport?.height ?? window.innerHeight
const compact = () => window.matchMedia('(max-width: 600px)').matches

function clearFollow() {
  cancelAnimationFrame(frame)
  followTimers.forEach(t => window.clearTimeout(t))
  followTimers = []
}
function alignJoin() {
  if (!editing || !scrollRoot || !joinSection.value || !compact()) return
  const rootRect = scrollRoot.getBoundingClientRect()
  const cardRect = joinSection.value.getBoundingClientRect()
  const top = computeJoinCardScrollTop({
    rootScrollTop: scrollRoot.scrollTop,
    rootTop: rootRect.top,
    cardTop: cardRect.top,
    visualViewportOffsetTop: window.visualViewport?.offsetTop ?? 0,
  })
  if (top !== null) scrollRoot.scrollTo({ top, behavior: 'instant' })
}
function followJoin() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(alignJoin)
}
function finishEditing() {
  if (!editing) return
  editing = false
  clearFollow()
  window.clearTimeout(restoreTimer)
  const root = scrollRoot
  keyboardPad.value = 0
  void nextTick(() => {
    if (!editing && root) root.scrollTo({ top: savedScroll, behavior: 'instant' })
  })
}
function onKeyboardViewport() {
  if (!editing) return
  if (!compact()) {
    finishEditing()
    return
  }
  const result = evaluateKeyboardViewport({
    baselineHeight,
    currentHeight: viewportHeight(),
    keyboardSeen,
  })
  keyboardSeen = result.keyboardSeen
  if (result.shouldFinish) {
    finishEditing()
    return
  }
  followJoin()
}
function onCodeFocus() {
  if (!compact() || !joinSection.value) return
  window.clearTimeout(restoreTimer)
  if (!editing) {
    scrollRoot = joinSection.value.closest<HTMLElement>('.home-intro-layout')
    if (!scrollRoot) return
    savedScroll = scrollRoot.scrollTop
    baselineHeight = viewportHeight()
    keyboardSeen = false
    editing = true
    keyboardPad.value = scrollRoot.clientHeight
  }
  clearFollow()
  void nextTick(followJoin)
  // Native keyboard animation can run after focus, even without a resize event.
  followTimers = [80, 200, 400, 650].map(ms => window.setTimeout(followJoin, ms))
}
function onCodeBlur() {
  if (!editing) return
  clearFollow()
  // Do not move the button before its click event completes.
  window.clearTimeout(restoreTimer)
  restoreTimer = window.setTimeout(finishEditing, 350)
}
onMounted(() => {
  window.addEventListener('resize', onKeyboardViewport)
  window.visualViewport?.addEventListener('resize', onKeyboardViewport)
  window.visualViewport?.addEventListener('scroll', onKeyboardViewport)
})

const create = () => socket.createRoom(hostName.value.trim())
async function go(roomCode: string) {
  if (!isValidRoomCode(roomCode)) return
  const ok = await verifyCode(roomCode)
  if (ok) await router.push(`/join/${roomCode}`)
}
const join = () => canJoin.value && void go(code.value)
function onScanned(roomCode: string) {
  scanning.value = false
  code.value = roomCode
  void go(roomCode)
}
</script>

<template>
  <HomeIntro>
    <template #default="{ musicPlaying, musicError, toggleMusic }">
      <main class="home-panel" data-testid="home-panel" :style="keyboardPad ? { paddingBottom: `${keyboardPad}px` } : undefined">
        <div class="home-content">
          <header class="home-heading">
            <p class="home-kicker">WEB PARTY GAMES</p>
            <h1>派對遊戲機</h1>
            <p class="home-description"><span class="home-copy-original">大螢幕開房，手機掃碼就能玩。</span><span class="home-copy-gold">一個大螢幕，所有人一起玩。</span></p>
            <p class="home-meta"><span class="home-copy-original">2～8 人・{{ playableGames.length }} 款小遊戲</span><span class="home-copy-gold">{{ playableGames.length }} 款遊戲・2–8 人同樂</span></p>
          </header>

          <section ref="joinSection" class="home-section" data-testid="home-join-section" aria-labelledby="home-join-title">
            <h2 id="home-join-title"><span class="home-num">01</span><svg class="home-gold-icon" viewBox="0 0 28 28" fill="currentColor" aria-hidden="true"><circle cx="10" cy="8" r="4.5"/><circle cx="21" cy="9" r="3.5"/><path d="M2 25v-4a8 8 0 0 1 16 0v4zM20 25v-4a10 10 0 0 0-2-6 6.5 6.5 0 0 1 9 6v4z"/></svg>加入派對</h2>
            <p class="home-helper">輸入大螢幕上的 4 碼房號。</p>
            <div class="home-code" @focusin="onCodeFocus" @focusout="onCodeBlur" @click="onCodeFocus">
              <RoomCodeInput v-model="code" testid="room-code" @submit="join" />
            </div>
            <p v-if="roomError" class="home-join-error" role="alert" data-testid="home-join-error">{{ roomError }}</p>
            <div class="home-actions">
              <button data-testid="join-room" class="home-action home-action-primary" :disabled="!canJoin" @click="join">{{ checking ? '確認中…' : '加入房間' }}</button>
              <button data-testid="open-scanner" class="home-action home-action-secondary" aria-label="掃描 QR Code" title="掃描 QR Code" @click="scanning = true"><svg class="home-qr-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="7" height="7" rx="1"/><rect x="15" y="2" width="7" height="7" rx="1"/><rect x="2" y="15" width="7" height="7" rx="1"/><path d="M15 15h3v3h4v4h-4m-3 0v-4m4-6h3M12 4v4m-8 4h4m4 2v-3h3"/></svg><span class="home-qr-label">掃描 QR Code</span></button>
            </div>
          </section>

          <section class="home-section" aria-labelledby="home-host-title">
            <h2 id="home-host-title"><span class="home-num">02</span><svg class="home-gold-icon" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7h12c3 0 5 3 6 8l1 5c.4 3-2 5-4 3l-5-5h-8l-5 5c-2 2-4.4 0-4-3l1-5c1-5 3-8 6-8zM7 12v6m-3-3h6"/><circle cx="20" cy="12" r="1" fill="currentColor"/><circle cx="23" cy="15" r="1" fill="currentColor"/></svg><span class="home-host-original">建立房間</span><span class="home-host-gold">建立你的派對</span></h2>
            <p class="home-helper">用電腦或電視當主畫面，玩家用手機加入。</p>
            <input v-model="hostName" data-testid="host-name" class="home-field" maxlength="16"
              aria-label="主持人名字（選填）" placeholder="主持人名字（選填）" />
            <button data-testid="create-room" class="home-action home-action-secondary w-full" :disabled="!socket.isConnected" @click="create">開一間房</button>
            <p v-if="!socket.isConnected" class="home-connection" role="status">正在連線…</p>
          </section>

          <div class="home-footer">
            <button data-testid="open-solo-party" class="home-action home-action-primary col-span-2" @click="router.push('/solo')">🎲 單機／聚會直玩（免掃碼）</button>
            <button data-testid="open-practice" class="home-action home-action-secondary" @click="router.push('/practice')">單人試玩</button>
            <button type="button" data-testid="home-intro-music-toggle" class="home-action home-action-secondary"
              :aria-pressed="musicPlaying" @click="toggleMusic">
              {{ musicPlaying ? '關閉音樂' : '開啟音樂' }}
            </button>
            <p v-if="musicError" class="home-music-error" role="status">音樂無法播放，仍可正常遊玩。</p>
            <a href="/credits" data-testid="open-credits" class="home-credits">素材與授權</a>
          </div>
        </div>
      </main>
    </template>
  </HomeIntro>
  <QrScanner v-if="scanning" @code="onScanned" @close="scanning = false" />
</template>

<style scoped>
.home-panel {
  min-width: 0; color: #fff;
  background:
    repeating-linear-gradient(135deg, rgba(255,255,255,.025) 0 2px, transparent 2px 12px),
    radial-gradient(40rem 26rem at 0% 0%, rgba(255,193,46,.16), transparent 60%),
    radial-gradient(36rem 26rem at 100% 100%, rgba(76,201,240,.14), transparent 60%),
    #150e34;
}
.home-content {
  box-sizing: border-box;
  width: 100%;
  max-width: 32rem;
  margin-inline: auto;
  padding: 1.125rem max(1.25rem, env(safe-area-inset-right)) calc(1.5rem + env(safe-area-inset-bottom)) max(1.25rem, env(safe-area-inset-left));
}
.home-kicker {
  display: inline-block; transform: rotate(-3deg);
  border: 2px solid #120b2e; border-radius: 6px; background: #4cc9f0; color: #062033;
  padding: .1rem .5rem; font-size: .66rem; font-weight: 900; letter-spacing: .22em;
  box-shadow: 3px 3px 0 #120b2e;
}
.home-heading h1 {
  margin-top: .55rem; font-size: clamp(2.2rem, 5vw, 3rem); font-weight: 900; line-height: 1.05; letter-spacing: -.02em;
  color: #ffd25e; -webkit-text-stroke: 2px #120b2e; paint-order: stroke fill;
  text-shadow: 0 4px 0 #a35d00, 0 7px 0 #120b2e, 0 12px 22px rgba(0,0,0,.45);
}
.home-description { margin-top: .6rem; font-size: .9rem; font-weight: 700; color: #e6e0ff; }
.home-meta { margin-top: .3rem; display: inline-block; font-size: .72rem; font-weight: 800; color: #120b2e; background: #ff70c6; border: 2px solid #120b2e; border-radius: 6px; padding: .05rem .45rem; box-shadow: 2px 2px 0 #120b2e; }
.home-section, .home-footer {
  margin-top: 1rem; padding: .9rem; position: relative;
  border: 2px solid rgba(255,255,255,.14); border-radius: 12px;
  background: rgba(36, 26, 82, .72);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.1), 0 8px 20px rgba(0,0,0,.3);
}
.home-credits { grid-column: 1 / -1; text-align: center; font-size: .8rem; opacity: .7; text-decoration: underline; }
.home-footer { background: transparent; border-style: dashed; box-shadow: none; }
.home-section { display: grid; gap: .55rem; }
.home-section h2 { display: flex; align-items: center; gap: .5rem; font-size: 1.2rem; font-weight: 900; letter-spacing: .02em; }
.home-num {
  display: inline-grid; place-items: center; min-width: 2rem; height: 1.6rem; transform: rotate(-4deg);
  border: 2px solid #120b2e; border-radius: 5px; background: #ffc12e; color: #2a1600;
  font-size: .8rem; font-weight: 900; box-shadow: 2px 2px 0 #120b2e;
}
.home-section p, .home-music-error { color: #cfc8ef; font-size: .8rem; }
.home-code { width: min(100%, 12.25rem); }
.home-code :deep([aria-hidden="true"]) { gap: .5rem; }
.home-code :deep([aria-hidden="true"] > div) { aspect-ratio: 1; border-radius: .5rem; font-size: 1.55rem; }
.home-actions, .home-footer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .6rem; }
.home-action, .home-field { min-width: 0; min-height: 46px; }
.home-action {
  --edge: rgba(0,0,0,.55);
  position: relative; border: 2px solid #120b2e; border-radius: 10px; padding: .45rem .5rem;
  font-size: .9rem; font-weight: 900; letter-spacing: .03em; line-height: 1.25; text-align: center;
  box-shadow: 0 5px 0 var(--edge), 0 9px 16px rgba(0,0,0,.35);
  transition: transform .08s ease, box-shadow .08s ease, filter .15s ease;
  background-image: linear-gradient(180deg, var(--top), var(--base));
  overflow: hidden;
}
.home-action::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(105deg, transparent 38%, rgba(255,255,255,.5) 50%, transparent 62%);
  transform: translateX(-130%); animation: home-glint 4.5s ease-in-out infinite;
}
.home-action:disabled::after { animation: none; opacity: 0; }
@keyframes home-glint { 0%, 72% { transform: translateX(-130%); } 100% { transform: translateX(130%); } }
@media (prefers-reduced-motion: reduce) { .home-action::after { animation: none; opacity: 0; } }
.home-action:hover:not(:disabled) { filter: brightness(1.08); }
.home-action:active:not(:disabled) { transform: translateY(4px); box-shadow: 0 1px 0 var(--edge), 0 3px 8px rgba(0,0,0,.3); }
.home-action-primary { --top: #ffe27a; --base: #ffb81f; --edge: #a35d00; color: #2a1600; }
.home-action-secondary { --top: #3a2c7a; --base: #251a57; --edge: #0d0826; color: #f3f0ff; border-color: #120b2e; }
.home-field {
  display: block; width: 100%; border: 2px solid rgba(255,255,255,.2); border-radius: 10px; padding: .45rem .75rem; font-size: 1rem;
  background: rgba(12,7,34,.7); color: #f3f7ff; box-shadow: inset 0 3px 0 rgba(0,0,0,.35);
}
.home-field:focus { border-color: #ffc12e; outline: none; }
.home-action:disabled { opacity: .5; cursor: not-allowed; filter: grayscale(.6); box-shadow: 0 3px 0 var(--edge); }
.home-action:focus-visible, .home-field:focus-visible { outline: 3px solid #fff3b0; outline-offset: 3px; }
.home-field::placeholder { color: #a99fd0; }
.home-join-error {
  margin: 0; padding: .5rem .75rem; border-radius: 10px;
  border: 1px solid rgba(251, 113, 133, .65); background: rgba(244, 63, 94, .22);
  color: #fecdd3 !important; font-size: .85rem !important; font-weight: 800; text-align: center;
}
.home-music-error { grid-column: 1 / -1; }

@media (min-width: 900px) and (min-aspect-ratio: 6/5) {
  .home-panel { grid-area: panel; overflow-y: auto; border-right: 3px solid #120b2e; box-shadow: 4px 0 0 rgba(255,193,46,.35); }
  .home-content { padding: max(1.5rem, env(safe-area-inset-top)) 1.5rem max(1.5rem, env(safe-area-inset-bottom)); }
}
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (min-height: 820px) {
  .home-content { padding-top: max(2.5rem, env(safe-area-inset-top)); }
  .home-section, .home-footer { margin-top: 1.375rem; padding-top: 1rem; }
}
.home-gold-icon, .home-qr-icon, .home-host-gold, .home-copy-gold { display:none; }

/* Compact portrait launcher: reserve the first screen for joining and hosting. */
@media (max-width: 600px) {
  .home-content {
    padding: .65rem max(.75rem, env(safe-area-inset-right)) calc(1rem + env(safe-area-inset-bottom)) max(.75rem, env(safe-area-inset-left));
  }
  .home-heading { text-align: center; }
  .home-kicker { transform: none; font-size: .62rem; padding: 0 .5rem; }
  .home-heading h1 { margin-top: .25rem; font-size: clamp(1.85rem, 8vw, 2.45rem); line-height: 1.1; }
  .home-description, .home-section .home-helper { display: none; }
  .home-meta { margin-top: .35rem; font-size: .72rem; }
  .home-section {
    margin-top: .65rem; padding: .65rem; gap: .45rem;
    border-color: rgba(162, 137, 255, .35); border-radius: 14px;
    background: linear-gradient(145deg, #2c205e, #201747);
  }
  .home-section h2 { font-size: 1.08rem; line-height: 1.25; }
  .home-num { display: none; }
  .home-gold-icon { display: inline-block; width: 1.35rem; height: 1.35rem; color: #8ce8ff; flex-shrink: 0; }
  .home-code { width: 100%; }
  .home-code :deep(> div) { max-width: none; }
  .home-code :deep([aria-hidden="true"]) { gap: .55rem; }
  .home-code :deep([aria-hidden="true"] > div) {
    aspect-ratio: auto; height: clamp(54px, 16vw, 72px);
    border-radius: .65rem; font-size: clamp(1.8rem, 8vw, 2.5rem);
  }
  .home-actions { gap: .5rem; }
  .home-action { min-height: 46px; padding: .4rem .35rem; font-size: .88rem; }
  .home-qr-icon { display: inline-block; width: 1.05rem; height: 1.05rem; vertical-align: -.15em; margin-right: .25rem; }
  .home-field { min-height: 42px; padding: .35rem .65rem; font-size: 16px; }
  [data-testid="create-room"] { --top: #ffe27a; --base: #ffb81f; --edge: #a35d00; color: #2a1600; }
  .home-footer { margin-top: .65rem; padding: .55rem 0; border: 0; gap: .45rem; }
  .home-footer .home-action { min-height: 44px; }
}
</style>
