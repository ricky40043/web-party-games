import { GAME_DETAILED_PROFILES } from './detailed-themes'

export type ArtStyle = 'classic' | 'detailed'
export type DetailedAvailability = 'ready' | 'wip'

export interface ArtStyleSnapshot {
  globalStyle: ArtStyle
  overrides: Readonly<Record<string, ArtStyle>>
}

const STORAGE_KEY = 'wpg_art_style_v1'
const VALID_STYLES: readonly ArtStyle[] = ['classic', 'detailed']

/**
 * 已完成「精細模式（Detailed）」正式 3D 美術資產整合之遊戲清單（含專屬客製化代表作與分批完成審核的遊戲）。
 * 未列於此清單的遊戲會明確標記為「精細版未完成（wip）」，不得以舊版幾何模型冒充精細版。
 */
export const DETAILED_READY_GAMES = new Set<string>([
  '101-dragon-raid',
  '114-returning-disc',
  '129-snowball-arena',
  '067-kart-dash',
  '068-obstacle-run',
  ...Object.keys(GAME_DETAILED_PROFILES),
])

export function getDetailedAvailability(gameId?: string | null): DetailedAvailability {
  if (!gameId) return 'wip'
  return DETAILED_READY_GAMES.has(gameId) ? 'ready' : 'wip'
}

export function getArtStyleLabel(style: ArtStyle): string {
  return style === 'detailed' ? '精細版' : 'Q 版'
}

function readUrlOverride(): ArtStyle | null {
  try {
    if (typeof window === 'undefined' || !window.location?.search) return null
    const val = new URLSearchParams(window.location.search).get('artStyle')
    if (val === 'classic' || val === 'detailed') return val
  } catch {
    /* ignore */
  }
  return null
}

type Listener = (snap: ArtStyleSnapshot) => void

/**
 * 全平台雙版本 3D 美術風格管理器（與 QualityManager 完全解耦）。
 * - 支援全域預設風格（預設 classic）與單一遊戲覆寫。
 * - 支援 LocalStorage 持久化，以及 URL 參數 `?artStyle=detailed|classic`（供測試與截圖驗證）。
 * - 切換不會強制綁定畫質，可自由組合：Q 版 + 高畫質、精細版 + 低畫質等。
 */
export class ArtStyleManager {
  private globalStyle: ArtStyle = 'detailed'
  private overrides: Record<string, ArtStyle> = {}
  private listeners = new Set<Listener>()

  constructor(private readonly storageKey = STORAGE_KEY) {
    this.restore()
  }

  private restore() {
    try {
      const raw = localStorage.getItem(this.storageKey)
      if (!raw) return
      const parsed = JSON.parse(raw) as { globalStyle?: unknown; overrides?: Record<string, unknown> }
      if (parsed.globalStyle === 'classic' || parsed.globalStyle === 'detailed') {
        this.globalStyle = parsed.globalStyle
      }
      if (parsed.overrides && typeof parsed.overrides === 'object') {
        const clean: Record<string, ArtStyle> = {}
        for (const [k, v] of Object.entries(parsed.overrides)) {
          if (v === 'classic' || v === 'detailed') clean[k] = v
        }
        this.overrides = clean
      }
    } catch {
      /* ignore */
    }
  }

  private persist() {
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({ globalStyle: this.globalStyle, overrides: this.overrides }),
      )
    } catch {
      /* ignore */
    }
  }

  getSnapshot(): ArtStyleSnapshot {
    return {
      globalStyle: this.globalStyle,
      overrides: { ...this.overrides },
    }
  }

  get currentGlobalStyle(): ArtStyle {
    return this.globalStyle
  }

  setGlobalStyle(style: ArtStyle) {
    if (!VALID_STYLES.includes(style)) return
    this.globalStyle = style
    this.persist()
    this.notify()
  }

  setGameOverride(gameId: string, style: ArtStyle | null) {
    if (!gameId) return
    if (style === null) {
      delete this.overrides[gameId]
    } else if (VALID_STYLES.includes(style)) {
      this.overrides[gameId] = style
    }
    this.persist()
    this.notify()
  }

  getGameOverride(gameId?: string | null): ArtStyle | null {
    if (!gameId) return null
    return this.overrides[gameId] ?? null
  }

  /**
   * 取得指定遊戲實際生效的美術風格（優先順序：URL 覆寫 > 單一遊戲覆寫 > 全域預設）。
   * 若該遊戲精細版尚未完成（wip），仍回傳使用者設定偏好供 UI 顯示，
   * 實際載入時請透過 resolveEffective(gameId) 確認是否啟用精細資產。
   */
  resolvePreference(gameId?: string | null): ArtStyle {
    const urlStyle = readUrlOverride()
    if (urlStyle) return urlStyle
    if (gameId && this.overrides[gameId]) return this.overrides[gameId]
    return this.globalStyle
  }

  /**
   * 取得指定遊戲實際可執行的美術風格：
   * 只有當使用者選擇 detailed 且該遊戲已列於 DETAILED_READY_GAMES 時回傳 detailed，
   * 否則回傳 classic（避免尚未升級的遊戲假裝成精細版）。
   */
  resolveEffective(gameId?: string | null): ArtStyle {
    const pref = this.resolvePreference(gameId)
    if (pref === 'detailed' && getDetailedAvailability(gameId) === 'ready') {
      return 'detailed'
    }
    return 'classic'
  }

  reset() {
    this.globalStyle = 'detailed'
    this.overrides = {}
    this.persist()
    this.notify()
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private notify() {
    const snap = this.getSnapshot()
    this.listeners.forEach((fn) => fn(snap))
  }
}

export const hostArtStyle = new ArtStyleManager()
