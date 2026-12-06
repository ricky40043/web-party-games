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
            <h2 id="home-join-title"><span class="home-num">01</span>加入派對</h2>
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
            <h2 id="home-host-title"><span class="home-num">02</span>建立房間</h2>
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
.home-music-error { grid-column: 1 / -1; }

@media (min-width: 900px) and (min-aspect-ratio: 6/5) {
  .home-panel { grid-area: panel; overflow-y: auto; border-right: 3px solid #120b2e; box-shadow: 4px 0 0 rgba(255,193,46,.35); }
  .home-content { padding: max(1.5rem, env(safe-area-inset-top)) 1.5rem max(1.5rem, env(safe-area-inset-bottom)); }
}
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (min-height: 820px) {
  .home-content { padding-top: max(2.5rem, env(safe-area-inset-top)); }
  .home-section, .home-footer { margin-top: 1.375rem; padding-top: 1rem; }
}
</style>
