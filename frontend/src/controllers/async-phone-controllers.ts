import { defineAsyncComponent, defineComponent, h, inject, type Component, type InjectionKey } from 'vue'

export const CHUNK_RELOAD_STORAGE_KEY = 'wpg.phoneChunkReloadAt'
export const DEFAULT_RELOAD_COOLDOWN_MS = 60_000
export const DEFAULT_RETRY_DELAYS_MS = [400, 1000] as const

export type AsyncControllerLoader = () => Promise<Component | { default: Component }>
export type RetryControllerFn = (gameId: string) => void

export const RETRY_CONTROLLER_KEY: InjectionKey<RetryControllerFn> = Symbol('retryPhoneController')

/** 19 款專用手機控制器懶載入表（gameId → 動態 import） */
export const PHONE_CONTROLLER_LOADERS: Record<string, AsyncControllerLoader> = {
  '296-laundry-rhythm': () => import('@/games/296-laundry-rhythm/LaundryPhone.vue'),
  '297-star-voyage': () => import('@/games/297-star-voyage/VoyagePhone.vue'),
  '299-snowcraft': () => import('@/games/299-snowcraft/SnowPhone.vue'),
  '302-bubble-kart': () => import('@/games/302-bubble-kart/KartPhone.vue'),
  '303-two-types-online': () => import('@/games/303-two-types-online/TwoTypesPhone.vue'),
  '304-who-is-spy': () => import('@/games/304-who-is-spy/SpyPhone.vue'),
  '305-draw-and-guess': () => import('@/games/305-draw-and-guess/DrawGuessPhone.vue'),
  '306-todays-beauty': () => import('@/games/306-todays-beauty/BeautyPhone.vue'),
  '307-1a2b-arena': () => import('@/games/307-1a2b-arena/Arena1A2BPhone.vue'),
  '308-party-bingo': () => import('@/games/308-party-bingo/PartyBingoPhone.vue'),
  '309-memory-flash': () => import('@/games/309-memory-flash/MemoryFlashPhone.vue'),
  '310-trivia-king': () => import('@/games/310-trivia-king/TriviaKingPhone.vue'),
  '311-ultimate-code': () => import('@/games/311-ultimate-code/UltimateCodePhone.vue'),
  '312-battle-2048': () => import('@/games/312-battle-2048/Battle2048Phone.vue'),
  '313-qa-duel': () => import('@/games/313-qa-duel/QADuelPhone.vue'),
  '314-time-bomb-topic': () => import('@/games/314-time-bomb-topic/TimeBombPhone.vue'),
  '315-rhythm-word-chain': () => import('@/games/315-rhythm-word-chain/RhythmChainPhone.vue'),
  '316-bopomofo-blitz': () => import('@/games/316-bopomofo-blitz/BopomofoPhone.vue'),
  '317-word-chain-arena': () => import('@/games/317-word-chain-arena/WordChainPhone.vue'),
}

const preloadCache = new Map<string, Promise<Component | { default: Component }>>()

export function clearPreloadCache(gameId?: string) {
  if (gameId) preloadCache.delete(gameId)
  else preloadCache.clear()
}

function loadWithCache(gameId: string, loader: AsyncControllerLoader): Promise<Component | { default: Component }> {
  let promise = preloadCache.get(gameId)
  if (!promise) {
    promise = Promise.resolve()
      .then(() => loader())
      .catch((err) => {
        preloadCache.delete(gameId)
        throw err
      })
    preloadCache.set(gameId, promise)
  }
  return promise
}

/** 依 gameId 預先下載對應的手機控制器（去重快取，失敗自動清快取以便後續重試） */
export function preloadPhoneControllers(
  gameIds: readonly string[],
  loaders: Record<string, AsyncControllerLoader> = PHONE_CONTROLLER_LOADERS,
): Promise<PromiseSettledResult<Component | { default: Component }>[]> {
  const unique = [...new Set(gameIds)].filter((id) => Object.prototype.hasOwnProperty.call(loaders, id))
  return Promise.allSettled(unique.map((id) => loadWithCache(id, loaders[id])))
}

/** 辨識部署換版或動態 ESM 載入失敗錯誤（避免誤判一般元件執行期錯誤） */
export function isChunkLoadError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : ''
  const message = err instanceof Error ? err.message : String(err ?? '')
  const text = `${name} ${message}`.toLowerCase()
  return (
    text.includes('failed to fetch dynamically imported module') ||
    text.includes('importing a module script failed') ||
    text.includes('error loading dynamically imported module') ||
    text.includes('loading chunk') ||
    text.includes('chunkloaderror')
  )
}

export interface SafeReloadOptions {
  storage?: Storage | null
  reload?: () => void
  now?: number
  cooldownMs?: number
}

function defaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** 部署後舊檔名失效時最多在冷卻時間內安全重載一次，嚴格防止無限重整 */
export function trySafeChunkReload(opts: SafeReloadOptions = {}): boolean {
  const storage = opts.storage === undefined ? defaultSessionStorage() : opts.storage
  const reload = opts.reload ?? (() => window.location.reload())
  const now = opts.now ?? Date.now()
  const cooldownMs = opts.cooldownMs ?? DEFAULT_RELOAD_COOLDOWN_MS
  try {
    const raw = storage?.getItem(CHUNK_RELOAD_STORAGE_KEY)
    const lastAt = raw ? Number(raw) : 0
    if (Number.isFinite(lastAt) && lastAt > 0 && now - lastAt < cooldownMs) return false
    storage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now))
  } catch {
    // 隱私模式無法讀寫 sessionStorage 時仍只嘗試執行一次
  }
  reload()
  return true
}

const LoadingController = defineComponent({
  name: 'PhoneControllerLoading',
  setup() {
    return () =>
      h(
        'div',
        {
          'data-testid': 'phone-controller-loading',
          class: 'flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-white/85',
        },
        [
          h('div', { class: 'h-9 w-9 animate-spin rounded-full border-4 border-white/20 border-t-amber-300' }),
          h('p', { class: 'text-base font-bold' }, '正在載入操作介面…'),
        ],
      )
  },
})

function createErrorComponent(gameId: string, reload: () => void) {
  return defineComponent({
    name: `PhoneControllerError-${gameId}`,
    setup() {
      const retryFromParent = inject(RETRY_CONTROLLER_KEY, undefined)
      const onRetry = () => {
        clearPreloadCache(gameId)
        retryFromParent?.(gameId)
      }
      return () =>
        h(
          'div',
          {
            'data-testid': 'phone-controller-error',
            class: 'flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-center text-white',
          },
          [
            h('p', { class: 'text-lg font-black' }, '操作介面載入失敗，可能是網路不穩或遊戲剛更新'),
            h('div', { class: 'flex flex-wrap items-center justify-center gap-3' }, [
              h(
                'button',
                {
                  type: 'button',
                  'data-testid': 'phone-controller-retry',
                  class: 'rounded-2xl bg-amber-400 px-5 py-3 text-base font-black text-slate-900 active:scale-95',
                  onClick: onRetry,
                },
                '重新嘗試',
              ),
              h(
                'button',
                {
                  type: 'button',
                  'data-testid': 'phone-controller-reload',
                  class: 'rounded-2xl border border-white/30 bg-white/10 px-5 py-3 text-base font-bold text-white active:scale-95',
                  onClick: reload,
                },
                '重新整理頁面',
              ),
            ]),
          ],
        )
    },
  })
}

export interface ResilientAsyncOptions {
  retryDelaysMs?: readonly number[]
  delay?: number
  cooldownMs?: number
  storage?: Storage | null
  reload?: () => void
  now?: () => number
  useCache?: boolean
}

export function createResilientAsyncController(
  gameId: string,
  loader: AsyncControllerLoader,
  opts: ResilientAsyncOptions = {},
): Component {
  const retryDelays = opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS
  const reload = opts.reload ?? (() => window.location.reload())
  const nowFn = opts.now ?? (() => Date.now())
  const useCache = opts.useCache ?? true
  return defineAsyncComponent({
    loader: () => (useCache ? loadWithCache(gameId, loader) : Promise.resolve().then(() => loader())),
    loadingComponent: LoadingController,
    errorComponent: createErrorComponent(gameId, reload),
    delay: opts.delay ?? 150,
    onError(error, retry, fail, attempts) {
      if (attempts <= retryDelays.length) {
        const wait = retryDelays[attempts - 1] ?? 0
        if (wait <= 0) retry()
        else setTimeout(retry, wait)
        return
      }
      clearPreloadCache(gameId)
      if (isChunkLoadError(error)) {
        const reloaded = trySafeChunkReload({
          storage: opts.storage,
          reload,
          now: nowFn(),
          cooldownMs: opts.cooldownMs,
        })
        if (reloaded) return
      }
      fail()
    },
  })
}

/** 供 ControllerPanel.vue 直接使用的 19 款具預載快取、重試與防無限重載元件 */
export const asyncPhoneControllers = {
  LaundryPhone: createResilientAsyncController('296-laundry-rhythm', PHONE_CONTROLLER_LOADERS['296-laundry-rhythm']),
  VoyagePhone: createResilientAsyncController('297-star-voyage', PHONE_CONTROLLER_LOADERS['297-star-voyage']),
  SnowPhone: createResilientAsyncController('299-snowcraft', PHONE_CONTROLLER_LOADERS['299-snowcraft']),
  KartPhone: createResilientAsyncController('302-bubble-kart', PHONE_CONTROLLER_LOADERS['302-bubble-kart']),
  TwoTypesPhone: createResilientAsyncController('303-two-types-online', PHONE_CONTROLLER_LOADERS['303-two-types-online']),
  SpyPhone: createResilientAsyncController('304-who-is-spy', PHONE_CONTROLLER_LOADERS['304-who-is-spy']),
  DrawGuessPhone: createResilientAsyncController('305-draw-and-guess', PHONE_CONTROLLER_LOADERS['305-draw-and-guess']),
  BeautyPhone: createResilientAsyncController('306-todays-beauty', PHONE_CONTROLLER_LOADERS['306-todays-beauty']),
  Arena1A2BPhone: createResilientAsyncController('307-1a2b-arena', PHONE_CONTROLLER_LOADERS['307-1a2b-arena']),
  PartyBingoPhone: createResilientAsyncController('308-party-bingo', PHONE_CONTROLLER_LOADERS['308-party-bingo']),
  MemoryFlashPhone: createResilientAsyncController('309-memory-flash', PHONE_CONTROLLER_LOADERS['309-memory-flash']),
  TriviaKingPhone: createResilientAsyncController('310-trivia-king', PHONE_CONTROLLER_LOADERS['310-trivia-king']),
  UltimateCodePhone: createResilientAsyncController('311-ultimate-code', PHONE_CONTROLLER_LOADERS['311-ultimate-code']),
  Battle2048Phone: createResilientAsyncController('312-battle-2048', PHONE_CONTROLLER_LOADERS['312-battle-2048']),
  QADuelPhone: createResilientAsyncController('313-qa-duel', PHONE_CONTROLLER_LOADERS['313-qa-duel']),
  TimeBombPhone: createResilientAsyncController('314-time-bomb-topic', PHONE_CONTROLLER_LOADERS['314-time-bomb-topic']),
  RhythmChainPhone: createResilientAsyncController('315-rhythm-word-chain', PHONE_CONTROLLER_LOADERS['315-rhythm-word-chain']),
  BopomofoPhone: createResilientAsyncController('316-bopomofo-blitz', PHONE_CONTROLLER_LOADERS['316-bopomofo-blitz']),
  WordChainPhone: createResilientAsyncController('317-word-chain-arena', PHONE_CONTROLLER_LOADERS['317-word-chain-arena']),
}
