<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSocketStore } from '@/stores/socket'
import { playableGames } from '@/games/registry'
import RoomCodeInput from '@/components/RoomCodeInput.vue'
import HomeIntro from '@/components/HomeIntro.vue'
import { isValidRoomCode } from '@/utils/roomCode'

// 相機掃描只在按下按鈕時才載入（連 QR 解碼庫一起延後載入）
const QrScanner = defineAsyncComponent(() => import('@/components/QrScanner.vue'))

const socket = useSocketStore()
const router = useRouter()
const hostName = ref('')
const code = ref('')
const scanning = ref(false)
const canJoin = computed(() => isValidRoomCode(code.value))

const create = () => socket.createRoom(hostName.value.trim())
const go = (roomCode: string) => router.push(`/join/${roomCode}`)
const join = () => canJoin.value && go(code.value)
function onScanned(roomCode: string) {
  scanning.value = false
  go(roomCode)
}
</script>

<template>
  <HomeIntro>
    <template #default="{ musicPlaying, musicError, toggleMusic }">
      <main class="home-panel" data-testid="home-panel">
        <div class="home-content">
          <header class="home-heading">
            <p class="home-kicker">WEB PARTY GAMES</p>
            <h1>派對遊戲機</h1>
            <p class="home-description">大螢幕開房，手機掃碼就能玩。</p>
            <p class="home-meta">2～8 人・{{ playableGames.length }} 款小遊戲</p>
          </header>

          <section class="home-section" aria-labelledby="home-join-title">
            <h2 id="home-join-title">加入派對</h2>
            <p>輸入大螢幕上的 4 碼房號。</p>
            <div class="home-code">
              <RoomCodeInput v-model="code" testid="room-code" @submit="join" />
            </div>
            <div class="home-actions">
              <button data-testid="join-room" class="home-action home-action-primary" :disabled="!canJoin" @click="join">加入房間</button>
              <button data-testid="open-scanner" class="home-action home-action-secondary" @click="scanning = true">掃描 QR Code</button>
            </div>
          </section>

          <section class="home-section" aria-labelledby="home-host-title">
            <h2 id="home-host-title">建立房間</h2>
            <p>用電腦或電視當主畫面，玩家用手機加入。</p>
            <input v-model="hostName" data-testid="host-name" class="home-field" maxlength="16"
              aria-label="主持人名字（選填）" placeholder="主持人名字（選填）" />
            <button data-testid="create-room" class="home-action home-action-secondary w-full" :disabled="!socket.isConnected" @click="create">開一間房</button>
            <p v-if="!socket.isConnected" class="home-connection" role="status">正在連線…</p>
          </section>

          <div class="home-footer">
            <button data-testid="open-practice" class="home-action home-action-secondary" @click="router.push('/practice')">單人試玩</button>
            <button type="button" data-testid="home-intro-music-toggle" class="home-action home-action-secondary"
              :aria-pressed="musicPlaying" @click="toggleMusic">
              {{ musicPlaying ? '關閉音樂' : '開啟音樂' }}
            </button>
            <p v-if="musicError" class="home-music-error" role="status">音樂無法播放，仍可正常遊玩。</p>
          </div>
        </div>
      </main>
    </template>
  </HomeIntro>
  <QrScanner v-if="scanning" @code="onScanned" @close="scanning = false" />
</template>

<style scoped>
.home-panel { min-width: 0; background: #11192a; color: #fff; }
.home-content {
  box-sizing: border-box;
  width: 100%;
  max-width: 32rem;
  margin-inline: auto;
  padding: 1.125rem max(1.25rem, env(safe-area-inset-right)) calc(1.5rem + env(safe-area-inset-bottom)) max(1.25rem, env(safe-area-inset-left));
}
.home-kicker { color: #9fcbff; font-size: .66rem; font-weight: 800; letter-spacing: .2em; }
.home-heading h1 { margin-top: .25rem; font-size: clamp(1.95rem, 4vw, 2.65rem); font-weight: 900; line-height: 1.15; letter-spacing: -.045em; }
.home-description { margin-top: .45rem; font-size: .86rem; color: #d9e3f3; }
.home-meta { margin-top: .3rem; font-size: .75rem; color: #b8c6db; }
.home-section, .home-footer { margin-top: 1rem; padding-top: .875rem; border-top: 1px solid #344156; }
.home-section { display: grid; gap: .5rem; }
.home-section h2 { font-size: 1.15rem; font-weight: 800; }
.home-section p, .home-music-error { color: #c3cfe1; font-size: .8rem; }
.home-code { width: min(100%, 12.25rem); }
.home-code :deep([aria-hidden="true"]) { gap: .5rem; }
.home-code :deep([aria-hidden="true"] > div) { aspect-ratio: 1; border-radius: .65rem; font-size: 1.55rem; }
.home-actions, .home-footer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
.home-action, .home-field {
  min-width: 0;
  min-height: 44px;
  border-radius: .6rem;
  border: 1px solid transparent;
  padding: .45rem .5rem;
}
.home-action { font-size: .85rem; font-weight: 750; line-height: 1.25; text-align: center; }
.home-action-primary { background: #ffd273; color: #261805; }
.home-action-primary:hover:not(:disabled) { background: #ffe1a1; }
.home-action-secondary, .home-field { border-color: #465570; background: #1b273d; color: #f3f7ff; }
.home-action-secondary:hover:not(:disabled) { background: #263751; }
.home-action:disabled { opacity: .53; cursor: not-allowed; }
.home-action:focus-visible, .home-field:focus-visible { outline: 2px solid #a9cbff; outline-offset: 2px; }
.home-field { display: block; width: 100%; padding-inline: .75rem; font-size: 1rem; }
.home-field::placeholder { color: #bdc9db; }
.home-music-error { grid-column: 1 / -1; }

@media (min-width: 900px) and (min-aspect-ratio: 6/5) {
  .home-panel { grid-area: panel; overflow-y: auto; border-right: 1px solid #344156; }
  .home-content { padding: max(1.5rem, env(safe-area-inset-top)) 1.5rem max(1.5rem, env(safe-area-inset-bottom)); }
}
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (min-height: 820px) {
  .home-content { padding-top: max(2.5rem, env(safe-area-inset-top)); }
  .home-section, .home-footer { margin-top: 1.375rem; padding-top: 1rem; }
}
</style>
