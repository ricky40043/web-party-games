<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { loadSession } from '@/stores/socket'
import { BEAUTY_BY_ID, type BeautyPlayerView } from './logic'
import { putPracticePhoto, renderSampleSelfieBlob } from './practice-photos'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const view = computed(() => (props.state.beautyView as BeautyPlayerView | undefined) ?? null)
const exampleSvg = computed(() => (view.value ? BEAUTY_BY_ID.get(view.value.questionId)?.exampleSvg ?? '' : ''))
const selfieInput = ref<HTMLInputElement>()
const galleryInput = ref<HTMLInputElement>()
const uploading = ref(false)
const uploadError = ref('')

async function compressToJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const maxSide = 1280
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('瀏覽器不支援圖片壓縮')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('壓縮照片失敗'))
      },
      'image/jpeg',
      0.82,
    )
  })
}

async function uploadBlob(blob: Blob) {
  if (!view.value || !props.sender) return
  uploading.value = true
  uploadError.value = ''
  try {
    let photoId = ''
    let url = ''
    if (view.value.practice) {
      const saved = putPracticePhoto(blob)
      photoId = saved.photoId
      url = saved.url
    } else {
      const session = loadSession()
      if (!session?.roomId || !session.playerId || !session.playerToken) {
        throw new Error('找不到房間登入憑證，請重新加入房間')
      }
      const fd = new FormData()
      fd.append('photo', blob, 'selfie.jpg')
      const res = await fetch(`/api/rooms/${encodeURIComponent(session.roomId)}/photos`, {
        method: 'POST',
        headers: {
          'X-Player-Id': session.playerId,
          'X-Player-Token': session.playerToken,
        },
        body: fd,
      })
      const json = (await res.json().catch(() => ({}))) as { photoId?: string; url?: string; error?: string }
      if (!res.ok || !json.photoId || !json.url) {
        throw new Error(json.error || `上傳失敗（HTTP ${res.status}）`)
      }
      photoId = json.photoId
      url = json.url
    }
    props.sender.discrete('photo_submit', {
      questionId: view.value.questionId,
      photoId,
      url,
    })
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : '照片上傳失敗，請再試一次'
  } finally {
    uploading.value = false
  }
}

async function onFilePicked(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || props.disabled || uploading.value) return
  try {
    const compressed = await compressToJpeg(file)
    await uploadBlob(compressed)
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : '讀取照片失敗'
  }
}

async function sendSamplePhoto() {
  if (!view.value || props.disabled || uploading.value) return
  try {
    const blob = await renderSampleSelfieBlob('試玩玩家', '#ec4899', view.value.questionText)
    await uploadBlob(blob)
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : '產生測試照失敗'
  }
}
</script>

<template>
  <div class="flex h-full w-full flex-col gap-3 overflow-y-auto bg-gradient-to-b from-[#3b0764] via-[#1f1638] to-[#0f172a] p-4 text-white">
    <div v-if="!view" class="grid flex-1 place-items-center text-base font-bold text-white/70">正在準備題目…</div>
    <template v-else>
      <div class="flex items-center justify-between text-xs font-black">
        <span class="rounded-full bg-pink-500/30 px-3 py-1 text-pink-200">
          第 {{ view.questionIndex }}/{{ view.totalQuestions }} 題・{{ view.questionMode === 'group' ? '團體合體' : '單人挑戰' }}
        </span>
        <span class="rounded-full bg-amber-400/20 px-3 py-1 text-amber-200">{{ view.score }} 分</span>
        <span v-if="view.phase === 'capturing'" class="rounded-full px-3 py-1" :class="view.remainingSec <= 10 ? 'bg-rose-500 text-white' : 'bg-cyan-500/25 text-cyan-200'">
          {{ view.remainingSec }}s
        </span>
      </div>

      <div class="rounded-3xl border border-pink-300/40 bg-pink-500/15 p-4 text-center">
        <div class="text-xl font-black leading-snug">{{ view.questionText }}</div>
        <div v-if="exampleSvg && view.phase === 'capturing'" class="mx-auto mt-3 max-w-[260px] rounded-2xl bg-slate-900/70 p-2" v-html="exampleSvg"></div>
      </div>

      <input ref="selfieInput" data-testid="beauty-selfie-input" type="file" accept="image/*" capture="user" class="hidden" @change="onFilePicked" />
      <input ref="galleryInput" data-testid="beauty-gallery-input" type="file" accept="image/*" class="hidden" @change="onFilePicked" />

      <div v-if="view.phase === 'capturing'" class="flex flex-1 flex-col gap-3">
        <div v-if="view.submittedUrl" class="flex flex-col items-center gap-2 rounded-2xl bg-white/10 p-3">
          <img :src="view.submittedUrl" alt="已上傳照片" class="max-h-[210px] rounded-xl object-contain shadow-lg" />
          <div class="text-sm font-black text-emerald-300">✅ 已送出！等待其他人（{{ view.submittedCount }}/{{ view.totalPlayers }}）</div>
        </div>

        <button
          type="button"
          data-testid="beauty-selfie-btn"
          class="rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 py-5 text-xl font-black shadow-lg active:scale-[0.98] disabled:opacity-50"
          :disabled="disabled || uploading"
          @click="selfieInput?.click()"
        >
          {{ uploading ? '⏳ 上傳中…' : view.submittedUrl ? '🔄 重拍一張' : '🤳 開相機自拍' }}
        </button>

        <button
          type="button"
          class="rounded-2xl border border-white/25 bg-white/10 py-3.5 text-base font-black disabled:opacity-50"
          :disabled="disabled || uploading"
          @click="galleryInput?.click()"
        >
          📷 拍照 / 從相簿選擇
        </button>

        <button
          v-if="view.practice"
          type="button"
          class="rounded-2xl border border-amber-300/60 bg-amber-400/20 py-3 text-sm font-black text-amber-100 disabled:opacity-50"
          :disabled="disabled || uploading"
          @click="sendSamplePhoto"
        >
          ✨ 一鍵拍貼測試照（免相機）
        </button>

        <div v-if="uploadError" class="rounded-xl bg-rose-500/35 px-3 py-2 text-center text-sm font-bold text-rose-100">
          ⚠️ {{ uploadError }}
        </div>
      </div>

      <div v-else-if="view.phase === 'judging'" class="grid flex-1 place-items-center rounded-2xl bg-white/10 p-6 text-center">
        <div>
          <div class="text-4xl">🏆</div>
          <div class="mt-2 text-xl font-black text-amber-200">房主正在大螢幕評選！</div>
          <div class="mt-1 text-sm text-white/75">快抬頭看看自己有沒有上榜</div>
        </div>
      </div>

      <div v-else class="grid flex-1 place-items-center rounded-2xl bg-white/10 p-6 text-center">
        <div>
          <div class="text-4xl">👑</div>
          <div class="mt-2 text-2xl font-black text-amber-200">今日我最美得獎牆</div>
          <div class="mt-1 text-lg font-bold">你的總分：{{ view.score }} 分（奪冠 {{ view.wins }} 次）</div>
        </div>
      </div>
    </template>
  </div>
</template>
