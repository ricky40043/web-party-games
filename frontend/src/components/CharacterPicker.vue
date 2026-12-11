<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { CHARACTERS, SELECTABLE_CHARACTERS, SELECTABLE_GROUPS, characterGroup, characterSeries, isSelectableCharacter } from '@/players'
import CharacterPortrait from './CharacterPortrait.vue'
import { SUNSHINE_ID } from '@/sdk/character-usage'

const props = withDefaults(defineProps<{ modelValue: string; allowRandom?: boolean; testPrefix?: string; canQueueJoin?: boolean; joinQueued?: boolean; autoJoinOnConfirm?: boolean; lobbySwap?: boolean; disabled?: boolean }>(), {
  allowRandom: false,
  testPrefix: 'character',
})
const emit = defineEmits<{ 'update:modelValue': [value: string]; transition: [active: boolean]; 'queue-join': []; 'confirm-intent': []; 'preview-open': [open: boolean] }>()
const PORTAL_MS = 2000
const absorbing = ref(false)
const previewScene = ref<{ capturePortalImage: (id: string) => string; isPreviewReady: (id: string) => boolean } | null>(null)
const portalImage = ref('')
const preparing = ref(false)
const portalVideo = ref<HTMLVideoElement | null>(null)
const mediaAllowed = ref(!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
let timer: ReturnType<typeof setTimeout> | undefined
let attempt = 0
onBeforeUnmount(() => { attempt++; clearTimeout(timer); portalVideo.value?.pause() })
const assetBase = import.meta.env.BASE_URL
const initialGroup = (id: string) => isSelectableCharacter(id) ? characterGroup(id) : (SELECTABLE_GROUPS[0] ?? characterGroup(id))
const group = ref(initialGroup(props.modelValue))
const query = ref('')
// Category and character cards always use the closer face portrait.
const CharacterScene = defineAsyncComponent(() => import('./CharacterScene.vue'))
const categories = SELECTABLE_GROUPS.map(series => ({
  series,
  ids: SELECTABLE_CHARACTERS.filter(id => characterGroup(id) === series).sort((a, b) => {
    // Put the most recognizable lead character first in series cards and the expanded list.
    const lead: Record<string, string> = {
      '女生・學院制服': 'vroid-cis-meimi',
      火影忍者: 'naruto', 航海王: 'zoro', 七龍珠: 'goku', 寶可夢: 'pikachu',
      '葬送的芙莉蓮': 'frieren', '進擊的巨人': 'eren', 'BLEACH 死神': 'ichigo',
      '鬼滅之刃': 'nezuko', '咒術迴戰': 'yuji', 獵人: 'gon',
    }
    const preferred = lead[series]
    return a === preferred ? -1 : b === preferred ? 1 : 0
  }),
}))
const dialog = ref<HTMLDialogElement | null>(null)
const title = ref<HTMLHeadingElement | null>(null)
const sequence = ref<string[]>([])
const index = ref(0)
const pending = computed(() => sequence.value[index.value] ?? '')
const swapModelReady = computed(() => !props.lobbySwap || pending.value === props.modelValue || !!previewScene.value?.isPreviewReady(pending.value))
const swapNotice = ref('')
let origin: HTMLElement | null = null

const visible = computed(() => Object.entries(CHARACTERS).filter(([id]) => isSelectableCharacter(id)).filter(([id, c]) => {
  const q = query.value.trim().toLowerCase()
  return q ? [id, c.label, characterGroup(id), characterSeries(id)].some(s => s.toLowerCase().includes(q)) : characterGroup(id) === group.value
}))
/** Category currently expanded in the accordion ('' = all collapsed). In the lobby the current character's
 *  category starts open so players see who they are; the join page starts with every category folded. */
const expanded = ref(props.lobbySwap && isSelectableCharacter(props.modelValue) ? characterGroup(props.modelValue) : '')
async function openPreview(ids: string[], start: string, event: MouseEvent) {
  if (props.disabled) return
  swapNotice.value = ''
  const position = ids.indexOf(start)
  if (position < 0) return
  origin = event.currentTarget as HTMLElement
  index.value = position
  sequence.value = ids
  await nextTick()
  if (dialog.value && !dialog.value.open) { dialog.value.showModal(); emit('preview-open', true) }
  title.value?.focus()
}
// Tapping a category only unfolds its characters below it (two per row); tapping a character opens the
// large 3D preview, where the arrows browse that same category.
function chooseSeries(category: (typeof categories)[number]) {
  query.value = ''
  expanded.value = expanded.value === category.series ? '' : category.series
  if (expanded.value) group.value = category.series
}
function advance(step: number) {
  const count = sequence.value.length
  if (!preparing.value && !absorbing.value && count > 1) index.value = (index.value + step + count) % count
}
async function closePreview() {
  emit('preview-open', false)
  clearTimeout(timer)
  attempt++
  portalVideo.value?.pause()
  if (absorbing.value || preparing.value) emit('transition', false)
  preparing.value = false
  absorbing.value = false
  portalImage.value = ''
  dialog.value?.close()
  sequence.value = []
  await nextTick()
  origin?.focus()
  origin = null
}
function finishSelection(token: number) {
  if (token !== attempt || (!preparing.value && !absorbing.value) || !pending.value) return
  if (props.disabled) { void closePreview(); return }
  emit('update:modelValue', pending.value)
  void closePreview()
}
function confirmSelection() {
  if (!pending.value || preparing.value || absorbing.value || props.disabled) return
  const id = pending.value
  if (props.lobbySwap && id === props.modelValue) { void closePreview(); return }
  if (!swapModelReady.value) return
  if (props.autoJoinOnConfirm && props.canQueueJoin) emit('confirm-intent')
  const video = portalVideo.value
  if (props.lobbySwap && mediaAllowed.value && (!video || video.error)) {
    swapNotice.value = '漩渦影片無法載入，原角色未更改。'
    return
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !mediaAllowed.value || !video || video.error) {
    emit('update:modelValue', id)
    void closePreview()
    return
  }
  const token = ++attempt
  preparing.value = true
  emit('transition', true)
  // Keep the existing preview visible until a real decoded video frame is ready.
  // No radial CSS placeholder, even on slow mobile networks or failed playback.
  timer = setTimeout(() => failPortal(token), 2500)
  try {
    if (video.readyState >= 1) { video.currentTime = 0; paceVideo(video) }
    void video.play().catch(() => failPortal(token))
  } catch { failPortal(token) }
}
function portalPlaying(event: Event) {
  const video = event.currentTarget as HTMLVideoElement
  if (!preparing.value || video !== portalVideo.value) return
  const token = attempt
  const reveal = () => {
    if (token !== attempt || !preparing.value || video !== portalVideo.value || video.readyState < 2) return
    clearTimeout(timer)
    portalImage.value = previewScene.value?.capturePortalImage?.(pending.value) || ''
    absorbing.value = true
    preparing.value = false
    timer = setTimeout(() => finishSelection(token), PORTAL_MS)
  }
  // A playing event can precede compositing on iOS. Wait for the first frame
  // where supported, otherwise require HAVE_CURRENT_DATA before revealing.
  if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(reveal)
  else reveal()
}
function failPortal(token: number) {
  if (token !== attempt || (!preparing.value && !absorbing.value)) return
  if (!props.lobbySwap) { finishSelection(token); return }
  swapNotice.value = '漩渦影片無法播放，原角色未更改。'
  void closePreview() // Cancel a failed swap; never send SET_APPEARANCE.
}
function portalError() {
  if (preparing.value || absorbing.value) failPortal(attempt)
}
watch(() => props.disabled, disabled => { if (disabled && pending.value) void closePreview() })
function paceVideo(video: HTMLVideoElement) {
  if (Number.isFinite(video.duration) && video.duration > 0) video.playbackRate = video.duration / (PORTAL_MS / 1000)
}
function pacePortalVideo(event: Event) {
  const video = event.currentTarget as HTMLVideoElement
  paceVideo(video)
}
watch(() => props.modelValue, id => {
  if (!id || !isSelectableCharacter(id)) return
  group.value = characterGroup(id)
  if (props.lobbySwap && !expanded.value) expanded.value = group.value
})
</script>

<template>
  <fieldset class="min-w-0" :disabled="disabled">
    <legend class="picker-title"><span aria-hidden="true"></span>選擇角色</legend>
    <button
      v-if="allowRandom"
      type="button"
      :data-testid="testPrefix + '-random'"
      :aria-pressed="!modelValue"
      class="mb-2 w-full rounded-xl border px-3 py-2 text-sm font-bold"
      :class="!modelValue ? 'border-party-300 bg-party-400 text-[#2a1a00]' : 'border-white/20 bg-white/10'"
      @click="emit('update:modelValue', '')"
    >隨機分配</button>
    <div class="mb-3 flex items-center gap-2">
      <input v-model="query" type="search" class="field min-w-0 flex-1 text-sm" aria-label="搜尋角色或系列" placeholder="搜尋角色或動漫系列" :data-testid="testPrefix + '-search'" />
    </div>
    <p v-if="swapNotice && !pending" role="status" class="mb-2 text-xs text-white/80">{{ swapNotice }}</p>
    <p v-if="modelValue && CHARACTERS[modelValue]" class="mb-2 text-xs text-white/75">已選擇：{{ CHARACTERS[modelValue].label }}</p>
    <div v-if="!query.trim()" class="series-list" :data-testid="testPrefix + '-series-list'" aria-label="角色分類">
      <section v-for="category in categories" :key="category.series" class="series-item">
        <button type="button"
          :data-testid="testPrefix + '-group-' + category.series"
          :aria-pressed="group === category.series"
          :aria-expanded="expanded === category.series"
          class="series-card"
          @click="chooseSeries(category)">
          <CharacterPortrait :character="category.ids[0]" view="head" class="series-portrait" />
          <span class="series-copy">
            <strong>{{ category.series }}</strong>
            <small>{{ category.ids.length }} 位角色</small>
          </span>
          <span class="series-chevron" aria-hidden="true">{{ expanded === category.series ? '⌃' : '⌄' }}</span>
        </button>
        <div v-if="expanded === category.series" class="character-grid" :data-testid="testPrefix + '-character-list'">
          <button v-for="id in category.ids" :key="id" type="button"
            :data-testid="testPrefix + '-' + id" :aria-pressed="modelValue === id"
            class="character-card" @click="openPreview(category.ids, id, $event)">
            <CharacterPortrait :character="id" view="head" class="character-card-portrait" />
            <span>{{ CHARACTERS[id]?.label }}</span>
          </button>
        </div>
      </section>
    </div>
    <template v-else>
      <p v-if="!visible.length" class="py-4 text-center text-sm text-white/60">沒有符合的角色</p>
      <div class="character-grid" :data-testid="testPrefix + '-character-list'">
        <button v-for="[id, c] in visible" :key="id" type="button"
          :data-testid="testPrefix + '-' + id" :aria-pressed="modelValue === id"
          class="character-card" @click="openPreview(visible.map(([character]) => character), id, $event)">
          <CharacterPortrait :character="id" class="character-card-portrait" />
          <span>{{ c.label }}</span>
        </button>
      </div>
    </template>
    <p class="mt-2 text-right text-[10px] text-white/45"><a :href="assetBase + 'character-models/fourth-batch-credits.html'" target="_blank" rel="noopener noreferrer" data-testid="character-asset-credits" class="underline">素材授權與作者</a> · <a :href="assetBase + 'character-models/drive-vrm-credits.html'" target="_blank" rel="noopener noreferrer" class="underline">Drive 角色授權</a></p>
    <Teleport to="body">
      <dialog v-if="pending" ref="dialog" aria-label="角色詳細預覽" data-testid="character-preview"
        class="preview-shell" :class="{ 'portal-shell': absorbing }" @cancel.prevent="closePreview" @keydown.left.prevent="advance(-1)" @keydown.right.prevent="advance(1)">
        <video v-if="mediaAllowed" ref="portalVideo" class="portal-video" :class="{ visible: absorbing }" data-testid="portal-video"
          :src="assetBase + 'portal/portal-in-bg.mp4'" muted playsinline preload="auto" aria-hidden="true"
          @loadedmetadata="pacePortalVideo" @playing="portalPlaying" @error="portalError" />
        <section v-if="absorbing" class="portal-in" data-testid="portal-in" :data-character="pending" :data-duration-ms="PORTAL_MS" :style="{'--portal-duration': PORTAL_MS + 'ms'}" aria-label="角色穿越漩渦">
          <img v-if="portalImage" :src="portalImage" :data-character="pending" data-testid="portal-character-image" data-source="preview" alt="" class="portal-avatar portal-cutout" @error="portalImage = ''" />
          <CharacterPortrait v-else :character="pending" class="portal-avatar" data-testid="portal-character-image" data-source="portrait" :data-character="pending" />
          <div class="portal-actions"><button v-if="canQueueJoin || joinQueued" type="button" data-testid="portal-queue-join" class="btn-primary" :disabled="joinQueued" @click="emit('queue-join')">{{ joinQueued ? '傳送中…' : '加入遊戲' }}</button><button type="button" class="btn-ghost" @click="closePreview">取消</button></div>
        </section>
        <section v-else-if="pending" class="preview-panel">
          <header class="preview-head">
            <p>{{ characterGroup(pending) }}</p>
            <h2 ref="title" tabindex="-1" data-testid="preview-character-name" aria-live="polite">{{ CHARACTERS[pending]?.label }}</h2>
            <output data-testid="preview-character-position">{{ index + 1 }} / {{ sequence.length }}</output>
          </header>
          <div class="preview-stage">
            <CharacterScene ref="previewScene" :preview="pending" class="preview-world" />
            <button type="button" class="preview-arrow prev" data-testid="preview-previous" aria-label="上一位角色"
              :disabled="preparing || sequence.length <= 1" @click="advance(-1)">‹</button>
            <button type="button" class="preview-arrow next" data-testid="preview-next" aria-label="下一位角色"
              :disabled="preparing || sequence.length <= 1" @click="advance(1)">›</button>
          </div>
          <p class="preview-tip">點一下角色會隨機做動作，也可以拖曳轉向。</p>
          <p v-if="pending===SUNSHINE_ID" class="text-center text-xs text-white/80" data-testid="sunshine-credits">Sunshine — <a class="underline" href="https://github.com/DGdev91/SharpCompanion/tree/main/vrm_samples" target="_blank" rel="noopener noreferrer">DgDev91 原始來源</a> · <a class="underline" href="https://vrm.dev/en/licenses/1.0/" target="_blank" rel="noopener noreferrer">VRM Public License 1.0</a> · <a class="underline" :href="assetBase+'character-models/vroid-sunshine-license.html'" target="_blank" rel="noopener noreferrer">改作及免責說明</a><br>僅極速連打及大廳和平互動；其餘遊戲暫以兔子代替。</p>
          <p v-if="lobbySwap && !swapModelReady" role="status" data-testid="swap-model-wait" class="text-center text-xs text-white/80">等待正確 3D 模型；若無法載入，可返回保留原角色。</p>
          <p v-if="swapNotice" role="status" class="text-center text-xs text-white/80">{{ swapNotice }}</p>
          <button type="button" data-testid="confirm-character" class="btn-primary min-h-11 py-3" :disabled="preparing || disabled || !swapModelReady" @click="confirmSelection">{{ preparing ? '影片載入中…' : lobbySwap ? '確認換角' : autoJoinOnConfirm && canQueueJoin ? '確認選角並加入' : '確認選角' }}</button>
          <button type="button" data-testid="cancel-character" class="btn-ghost min-h-11 py-2" @click="closePreview">返回，不更改</button>
        </section>
      </dialog>
    </Teleport>
  </fieldset>
</template>

<style scoped>
.roster-status { color:#ddd1f0; font-size:.7rem; margin-bottom:.65rem; }
.character-group-title { margin:.7rem 0 .4rem; color:#e7defa; font-size:.78rem; font-weight:800; }
.picker-title { display:flex; align-items:center; gap:.55rem; margin-bottom:.65rem; color:#f8f5ff; font-weight:900; font-size:1.1rem; letter-spacing:.09em; }
.picker-title span { display:block; width:.3rem; height:1.05rem; border-radius:999px; background:#ffce72; box-shadow:0 0 .8rem #ffca6050; }
.series-list { display:flex; flex-direction:column; gap:.42rem; margin-bottom:.75rem; }
.series-item { min-width:0; }
.character-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.5rem; padding:.5rem .1rem .3rem; }
.character-card { min-width:0; display:flex; flex-direction:column; align-items:center; gap:.35rem; padding:.5rem .4rem .6rem; border:1px solid transparent; border-radius:.8rem; background:#ffffff14; color:#fff; font-size:.8rem; font-weight:800; line-height:1.2; text-align:center; transition:transform .12s; }
.character-card:active { transform:scale(.96); }
.character-card:hover { background:#ffffff24; }
.character-card[aria-pressed="true"] { border-color:#ffcd70; background:#ffca6033; }
.character-card-portrait { width:min(100%,8.5rem); }
.series-card { width:100%; min-width:0; display:grid; grid-template-columns:clamp(2.4rem,10vw,3rem) minmax(0,1fr) 1rem; align-items:center; gap:.4rem; padding:.34rem; min-height:3rem; border:1px solid #a299cd44; border-radius:.7rem; text-align:left; background:linear-gradient(125deg,#484065,#30294e); color:#fff; }
.series-card[aria-pressed="true"] { border-color:#ffcd70; background:linear-gradient(135deg,#554572,#3c3158); }
.series-card:hover { border-color:#f0c695; }
.series-portrait { min-width:0; }
.series-copy { min-width:0; display:flex; flex-direction:column; justify-content:center; }
.series-copy strong { font-weight:900; font-size:clamp(.7rem,2.9vw,.91rem); letter-spacing:.025em; line-height:1.18; overflow-wrap:anywhere; }
.series-copy small { color:#ddd1f0; font-size:.64rem; margin-top:.18rem; }
.series-chevron { color:#ffd482; font-size:1rem; }
.preview-shell { margin:auto; width:min(29rem,calc(100% - 1.2rem)); max-height:calc(100dvh - 1.2rem); overflow:auto; border:1px solid #a89cd351; border-radius:1.35rem; background:linear-gradient(165deg,#282444,#141329); color:white; }
.preview-shell::backdrop { background:#0b0917db; }
.preview-panel { display:grid; gap:.6rem; padding:clamp(.64rem,3.5vw,1.2rem); }
.preview-head { text-align:center; }
.preview-head p { color:#ffd58f; font-size:.72rem; font-weight:800; letter-spacing:.12em; }
.preview-head h2 { font-size:clamp(1.4rem,6vw,2.1rem); font-weight:900; line-height:1.18; margin:.18rem 0; }
.preview-head output { color:#d1c7e8; font-size:.75rem; font-variant-numeric:tabular-nums; }
.preview-stage { position:relative; min-width:0; }
.preview-world { height:clamp(10rem,37dvh,18rem); border-radius:1rem; }
.preview-arrow { position:absolute; top:50%; transform:translateY(-50%); z-index:1; display:grid; place-items:center; width:2.75rem; height:2.75rem; color:white; border:1px solid #a79ac688; border-radius:50%; background:#161226e6; font-size:2.1rem; line-height:1; }
.preview-arrow:hover:not(:disabled) { border-color:#ffce72; color:#ffce72; }
.preview-arrow:disabled { opacity:.3; }
.preview-arrow.prev { left:.45rem; }
.preview-arrow.next { right:.45rem; }
.preview-tip { color:#d8cdee; text-align:center; font-size:.73rem; }
.preview-arrow:focus-visible, .series-card:focus-visible { outline:2px solid #ffce72; outline-offset:-2px; }
@media (max-width: 600px) {
  /* Avoid a clipped native dialog in mobile browsers with dynamic browser bars. */
  .preview-shell:not(.portal-shell) { position:fixed; inset:0; margin:0; width:100%; height:100%; height:100dvh; max-width:none; max-height:none; border:0; border-radius:0; overflow-y:auto; overscroll-behavior:contain; }
  .preview-panel { box-sizing:border-box; min-height:100%; min-height:100dvh; display:flex; flex-direction:column; gap:.5rem; padding: max(.65rem,env(safe-area-inset-top)) .8rem max(.65rem,env(safe-area-inset-bottom)); }
  .preview-stage { flex:1 1 auto; display:flex; min-height:10rem; }
  .preview-world { flex:1; width:100%; height:auto; min-height:10rem; }
  .preview-head,.preview-tip,.preview-panel>button { flex-shrink:0; }
}
 .portal-shell { width:100vw; height:100dvh; max-width:none; max-height:none; margin:0; border:0; border-radius:0; overflow:hidden; }
 .portal-in { position:fixed; inset:0; overflow:hidden; z-index:1; }
.portal-video { position:fixed; inset:0; width:100%; height:100%; object-fit:cover; opacity:0; pointer-events:none; }
.portal-video.visible { opacity:1; }
.portal-avatar { position:absolute; left:50%; top:50%; width:min(48vw,220px); animation:portal-swallow var(--portal-duration,2000ms) cubic-bezier(.35,.04,.83,.88) forwards; }
.portal-cutout { height:min(42dvh,300px); width:min(60vw,260px); object-fit:contain; }
.portal-actions { display:flex; gap:.5rem; white-space:nowrap; position:absolute; bottom:max(1rem,env(safe-area-inset-bottom)); left:50%; transform:translateX(-50%); }
@keyframes portal-swallow {
  0% { transform:translate(-50%,-50%) rotate(0deg) scale(1); opacity:1; }
  30% { transform:translate(-50%,-50%) rotate(120deg) scale(.85); opacity:1; }
  65% { transform:translate(-50%,-50%) rotate(450deg) scale(.44); opacity:1; }
  90% { transform:translate(-50%,-50%) rotate(670deg) scale(.10); opacity:.75; }
  100% { transform:translate(-50%,-50%) rotate(720deg) scale(.02); opacity:0; }
}
</style>
