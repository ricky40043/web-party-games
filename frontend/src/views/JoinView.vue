<script setup lang="ts">
import { CHARACTERS, characterGroup, isSelectableCharacter, randomSelectableCharacter, type RandomGender } from '@/players'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import RoomCodeInput from '@/components/RoomCodeInput.vue'
import CharacterPicker from '@/components/CharacterPicker.vue'
import { useSocketStore } from '@/stores/socket'
import { useUIStore } from '@/stores/ui'
import { on } from '@/utils/bus'
import { isValidRoomCode, sanitizeRoomCode } from '@/utils/roomCode'
import { checkRoom, type RoomCheckResult } from '@/utils/roomCheck'
import { isTouchDevice, phonePreferences, phoneSetupRequested } from '@/controllers/phone-preferences'

const QrScanner = defineAsyncComponent(() => import('@/components/QrScanner.vue'))
const CharacterScene = defineAsyncComponent(() => import('@/components/CharacterScene.vue'))

const props = defineProps<{ roomId?: string }>()
const socket = useSocketStore()
const router = useRouter()
const ui = useUIStore()
const touchDevice = isTouchDevice()
const code = ref(sanitizeRoomCode(props.roomId ?? ''))
const name = ref('')
// Start with a random 3D character so the phone shows a model immediately. Players can ask for a random
// woman or man; the choice is remembered so the next visit starts with the same kind of character.
const GENDER_KEY = 'wpg.randomGender'
const readGender = (): RandomGender => { try { const v = localStorage.getItem(GENDER_KEY); return v === 'female' || v === 'male' ? v : 'any' } catch { return 'any' } }
const randomGender = ref<RandomGender>(readGender())
const character = ref(randomSelectableCharacter(Math.random, randomGender.value))
const pickerOpen = ref(false)
function reroll(gender: RandomGender = randomGender.value) {
  randomGender.value = gender
  try { localStorage.setItem(GENDER_KEY, gender) } catch { /* private mode */ }
  let next = randomSelectableCharacter(Math.random, gender)
  for (let i = 0; i < 4 && next === character.value; i++) next = randomSelectableCharacter(Math.random, gender)
  character.value = next
}
const nameInput = ref<HTMLInputElement | null>(null)
const needName = ref(false)
const joining = ref(false)
const absorbing = ref(false)
const queuedJoin = ref(false)
const setupModalOpen = computed(
  () => touchDevice && !socket.blockingDialog && (!phonePreferences.value?.confirmed || phoneSetupRequested.value),
)
function selectionChanged(id: string) {
  character.value = id || randomSelectableCharacter()
  if (queuedJoin.value) {
    queuedJoin.value = false
    absorbing.value = false
    join()
  }
}
function confirmIntent() {
  if (canJoin.value) queuedJoin.value = true
}
function transitionChanged(active: boolean) {
  absorbing.value = active
  if (!active) queuedJoin.value = false
}
const scanning = ref(false)
const errorText = ref('')
const roomMissingText = ref('')
const roomVerified = ref(false)
let roomCheckCtrl: AbortController | null = null
let roomCheckSeq = 0
const badLink = Boolean(props.roomId) && !isValidRoomCode(code.value)
// 從連結、QR code 或舊的控制器網址「再加入」時帶進來的房號：房間存在就照常加入，不存在就直接回首頁。
const linkCode = isValidRoomCode(code.value) ? code.value : ''
/** 已經按了加入但還沒連上伺服器：連上後自動完成，不必再按一次 */
const waiting = ref(false)
let connectTimer: ReturnType<typeof setTimeout> | undefined
const canJoin = computed(() => isValidRoomCode(code.value) && !joining.value && !waiting.value)

async function verifyRoomCode(roomCode: string): Promise<RoomCheckResult['status'] | undefined> {
  roomCheckCtrl?.abort()
  roomMissingText.value = ''
  roomVerified.value = false
  if (!isValidRoomCode(roomCode)) return
  const ctrl = new AbortController()
  roomCheckCtrl = ctrl
  const seq = ++roomCheckSeq
  const res = await checkRoom(roomCode, ctrl.signal)
  if (seq !== roomCheckSeq || ctrl.signal.aborted) return
  if (res.status === 'not_found' && linkCode && roomCode === linkCode) {
    ui.showWarning(`房間 ${roomCode} 已經不存在，已回到首頁`)
    void router.replace('/')
    return res.status
  }
  if (res.status === 'not_found' || res.status === 'full') {
    roomMissingText.value = res.message
    errorText.value = res.message
  } else if (res.status === 'ok') {
    roomVerified.value = true
  }
  return res.status
}

const off = on('error', (e: { code: string; message?: string }) => {
  joining.value = false
  if (e.code === 'NAME_REQUIRED') {
    needName.value = true
    errorText.value = ''
    setTimeout(() => nameInput.value?.focus(), 50)
  } else {
    errorText.value = e.message || '加入失敗，請確認房號'
  }
})
onBeforeUnmount(() => {
  clearTimeout(joinTimer)
  stopWaiting()
  off()
  roomCheckCtrl?.abort()
})
watch(code, (val) => {
  errorText.value = ''
  queuedJoin.value = false
  stopWaiting()
  void verifyRoomCode(val)
}, { immediate: true })
// 連線還在但伺服器一直沒回應時，別讓玩家永遠卡在「加入中」。
const JOIN_TIMEOUT_MS = 8000
let joinTimer: ReturnType<typeof setTimeout> | undefined
watch(joining, waiting => {
  clearTimeout(joinTimer)
  if (waiting) joinTimer = setTimeout(() => {
    joining.value = false
    errorText.value = '等太久沒有回應，請再按一次加入'
  }, JOIN_TIMEOUT_MS)
})
// 還沒連上就按了加入：等連線，逾時就取消，之後連上也不會自己加入。
const CONNECT_TIMEOUT_MS = 15000
function startWaiting() {
  waiting.value = true
  clearTimeout(connectTimer)
  connectTimer = setTimeout(() => {
    stopWaiting()
    errorText.value = '一直連不上伺服器，請檢查網路後再按一次加入'
  }, CONNECT_TIMEOUT_MS)
}
function stopWaiting() {
  waiting.value = false
  clearTimeout(connectTimer)
}
async function completeWaitingJoin() {
  const status = await verifyRoomCode(code.value)
  // 等待期間已取消、斷線，或有較新的查詢接手：這次不做事。
  if (!status || !waiting.value || !socket.isConnected) return
  stopWaiting()
  if (status === 'not_found' || status === 'full') return
  join()
}
watch(() => socket.isConnected, connected => {
  if (connected) { if (waiting.value) void completeWaitingJoin(); return }
  if (joining.value) errorText.value = '連線中斷，請再按一次加入'
  joining.value = false
})

function join() {
  if (!canJoin.value) return
  if (absorbing.value) { queuedJoin.value = true; return }
  errorText.value = ''
  if (!socket.isConnected) { startWaiting(); return }
  joining.value = true
  socket.joinRoom(code.value, name.value.trim(), isSelectableCharacter(character.value) ? character.value : randomSelectableCharacter())
}

function onScanned(roomCode: string) {
  scanning.value = false
  code.value = roomCode
  // 掃碼只填入房號，讓新玩家先選角色再加入。
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <main class="mx-auto flex min-h-full max-w-md flex-col px-3 sm:px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <RouterLink to="/" class="self-start rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-white/80 active:scale-95">‹ 首頁</RouterLink>

      <div class="flex flex-1 flex-col gap-3 py-3 sm:gap-6 sm:py-6">
        <header class="join-heading text-center">
          <span class="join-kicker">JOIN THE PARTY</span>
          <h1>加入派對</h1>
        </header>

        <button v-if="touchDevice" type="button" class="self-center px-2 py-1 text-sm font-bold text-white/80 underline" @click="phoneSetupRequested = true">手機控制器設定</button>

        <!-- Hero: the currently chosen character, shown in 3D straight away -->
        <section class="card !p-2" data-testid="join-hero" :data-character="character">
          <div class="relative">
            <CharacterScene v-if="!pickerOpen && !setupModalOpen" :key="character" :preview="character" class="h-[min(42vh,20rem)] w-full rounded-[10px]" />
            <div v-else class="h-[min(42vh,20rem)] w-full rounded-[10px] bg-[#201b3c]" />
            <div class="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1">
              <span class="join-series">{{ characterGroup(character) }}</span>
              <span class="join-name" data-testid="join-hero-name">{{ CHARACTERS[character]?.label }}</span>
            </div>
            <div class="absolute right-2 top-2 flex flex-col items-end gap-1.5" role="group" aria-label="隨機選角">
              <button type="button" class="btn-ghost !px-3 !py-1.5 text-sm" data-testid="join-reroll-female" :aria-pressed="randomGender === 'female'" :class="randomGender === 'female' ? 'reroll-on' : ''" @click="reroll('female')">♀ 隨機女生</button>
              <button type="button" class="btn-ghost !px-3 !py-1.5 text-sm" data-testid="join-reroll-male" :aria-pressed="randomGender === 'male'" :class="randomGender === 'male' ? 'reroll-on' : ''" @click="reroll('male')">♂ 隨機男生</button>
            </div>
          </div>
        </section>

        <section class="card flex flex-col gap-3 !p-3 sm:gap-5 sm:!p-6">
          <p v-if="badLink" class="rounded-2xl bg-amber-400/20 px-4 py-2.5 text-center text-sm font-bold text-amber-200">這個連結的房號不正確，請重新輸入 4 碼房號</p>
          <div>
            <label class="mb-2 block text-center text-sm font-bold text-white/70">房號</label>
            <RoomCodeInput v-model="code" testid="join-code" :autofocus="!code" @submit="join" />
            <p v-if="roomMissingText" class="mt-2 rounded-2xl border border-rose-400/60 bg-rose-500/20 px-4 py-2 text-center text-sm font-bold text-rose-200" role="alert" data-testid="join-room-missing">{{ roomMissingText }}</p>
            <p v-else-if="roomVerified" class="mt-1.5 text-center text-xs font-bold text-emerald-300" data-testid="join-room-ok">✓ 已找到房間</p>
          </div>
          <div>
            <label class="mb-2 block text-sm font-bold text-white/70">暱稱</label>
            <input
              ref="nameInput"
              v-model="name"
              data-testid="join-name"
              class="field text-center text-lg"
              :class="needName ? 'border-rose-400 ring-2 ring-rose-400/30' : ''"
              maxlength="16"
              :placeholder="needName ? '這個房間要先輸入暱稱' : '留空會自動取名'"
              @keyup.enter="join"
            />
          </div>
          <CharacterPicker :model-value="character" @preview-open="pickerOpen = $event" test-prefix="join-character" @update:model-value="selectionChanged" @transition="transitionChanged" :can-queue-join="canJoin" :join-queued="queuedJoin" auto-join-on-confirm @confirm-intent="confirmIntent" @queue-join="join" />
          <p class="text-center text-xs text-white/60">可以和其他玩家選相同角色，加入後也能在大廳更換。</p>
          <p v-if="errorText" class="rounded-2xl bg-rose-500/20 px-4 py-2.5 text-center text-sm font-bold text-rose-200" data-testid="join-error">{{ errorText }}</p>
          <button data-testid="join-btn" class="btn-primary py-4 text-xl" :disabled="!canJoin" @click="join">
            {{ joining ? '加入中…' : waiting ? '連線中…' : '加入遊戲' }}
          </button>
          <div class="flex items-center gap-3 text-xs text-white/40">
            <span class="h-px flex-1 bg-white/15" />或<span class="h-px flex-1 bg-white/15" />
          </div>
          <button data-testid="open-scanner" class="btn-ghost py-3.5 text-base" @click="scanning = true">📷 掃描 QR Code</button>
        </section>
      </div>
    </main>

    <p v-if="waiting" role="status" data-testid="join-waiting" class="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border-2 border-party-300 bg-[#201b3c] px-4 py-3 text-center text-base font-black text-white shadow-2xl">連線中…連上後會自動加入</p>

    <QrScanner v-if="scanning" @code="onScanned" @close="scanning = false" />
  </div>
</template>

<style scoped>
.join-kicker {
  display: inline-block; transform: rotate(-3deg);
  border: 2px solid #120b2e; border-radius: 6px; background: #4cc9f0; color: #062033;
  padding: .05rem .5rem; font-size: .62rem; font-weight: 900; letter-spacing: .22em; box-shadow: 3px 3px 0 #120b2e;
}
.join-heading h1 {
  margin-top: .35rem; font-size: clamp(1.8rem, 8vw, 2.4rem); font-weight: 900; line-height: 1.05;
  color: #ffd25e; -webkit-text-stroke: 2px #120b2e; paint-order: stroke fill;
  text-shadow: 0 3px 0 #a35d00, 0 6px 0 #120b2e, 0 10px 18px rgba(0,0,0,.45);
}
.join-series {
  border: 2px solid #120b2e; border-radius: 5px; background: #ffc12e; color: #2a1600;
  padding: 0 .35rem; font-size: .65rem; font-weight: 900; box-shadow: 2px 2px 0 #120b2e; transform: rotate(-2deg);
}
.join-name { font-size: 1.35rem; font-weight: 900; color: #fff; -webkit-text-stroke: 1.5px #120b2e; paint-order: stroke fill; text-shadow: 0 3px 0 #120b2e; }
.reroll-on { border-color:#ffcd70 !important; background:#ffca6033 !important; }
</style>
