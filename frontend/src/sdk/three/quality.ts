export type QualityTier = 'low' | 'medium' | 'high' | 'ultra'
export type QualityMode = 'auto' | QualityTier
export type DeviceRole = 'host' | 'phone'

export interface QualityProfile {
  tier: QualityTier
  label: string
  maxDpr: number
  shadows: boolean
  shadowMapSize: number
  particleScale: number
  envReflections: boolean
  envIntensity: number
  bloom: boolean
  bloomStrength: number
  antialias: boolean
}

export const QUALITY_PROFILES: Readonly<Record<QualityTier, QualityProfile>> = {
  low: {
    tier: 'low',
    label: '輕量',
    maxDpr: 1,
    shadows: false,
    shadowMapSize: 512,
    particleScale: 0.45,
    envReflections: false,
    envIntensity: 0,
    bloom: false,
    bloomStrength: 0,
    antialias: false,
  },
  medium: {
    tier: 'medium',
    label: '標準',
    maxDpr: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    particleScale: 0.75,
    envReflections: false,
    envIntensity: 0,
    bloom: false,
    bloomStrength: 0,
    antialias: true,
  },
  high: {
    tier: 'high',
    label: '高畫質',
    maxDpr: 1.75,
    shadows: true,
    shadowMapSize: 2048,
    particleScale: 1.0,
    envReflections: true,
    envIntensity: 0.55,
    bloom: false,
    bloomStrength: 0,
    antialias: true,
  },
  ultra: {
    tier: 'ultra',
    label: '極致',
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    particleScale: 1.25,
    envReflections: true,
    envIntensity: 0.75,
    bloom: true,
    bloomStrength: 0.28,
    antialias: true,
  },
}

const TIER_ORDER: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra']
const STORAGE_PREFIX = 'wpg_quality_'

/** 依硬體能力偵測初始建議畫質（低配 / 軟體繪圖 / 手機端自動偏輕量） */
export function detectHardwareTier(role: DeviceRole, rendererName = ''): QualityTier {
  if (role === 'phone') return 'low'
  const lower = rendererName.toLowerCase()
  if (/swiftshader|llvmpipe|software|basic render/.test(lower)) return 'low'

  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined
  const cores = nav?.hardwareConcurrency ?? 4
  const mem = nav?.deviceMemory ?? 8
  const isMobile = typeof navigator !== 'undefined' && /iphone|ipad|android|mobile/i.test(navigator.userAgent)

  if (isMobile) return mem <= 4 ? 'low' : 'medium'
  if (/apple m[1-9]|rtx|radeon rx|geforce gtx 16|geforce gtx 20|geforce rtx/.test(lower)) {
    // 預設以標準畫質（1.25x DPR、1024 陰影、關閉昂貴 PMREM）兼顧高流暢度與防卡頓；玩家仍可手動切高畫質/極致
    return 'medium'
  }
  if (cores <= 2 || mem <= 4) return 'low'
  return 'medium'
}

export interface QualitySnapshot {
  mode: QualityMode
  activeTier: QualityTier
  profile: QualityProfile
  fps: number
  autoReason: string | null
}

type Listener = (snap: QualitySnapshot) => void

/**
 * 全域畫質與自動降級管理器（支援主持人／手機端獨立設定）。
 * - 支援 Low / Medium / High / Ultra / Auto 五段切換，切換即時生效不重啟遊戲。
 * - Auto 模式下：
 *   1. 監測實際 Frame Time（連續低於 30fps 自動降級一檔，流暢一段時間後可保守回升一檔）。
 *   2. 監測資源載入時間（若載入超過 3.5 秒，立即自動切換至輕量模式，避免裝置卡頓或等待過久）。
 */
export class QualityManager {
  private mode: QualityMode = 'auto'
  private activeTier: QualityTier
  private fps = 60
  private autoReason: string | null = null
  private listeners = new Set<Listener>()
  private lowFpsStreak = 0
  private highFpsStreak = 0
  private lastAdjustAt = 0
  private readonly storageKey: string

  constructor(private readonly role: DeviceRole) {
    this.storageKey = STORAGE_PREFIX + role
    this.activeTier = detectHardwareTier(role)
    this.restore()
  }

  private restore() {
    try {
      const saved = localStorage.getItem(this.storageKey) as QualityMode | null
      if (saved && (saved === 'auto' || TIER_ORDER.includes(saved))) {
        this.mode = saved
        if (saved !== 'auto') this.activeTier = saved
      }
    } catch {
      /* ignore */
    }
  }

  getSnapshot(): QualitySnapshot {
    return {
      mode: this.mode,
      activeTier: this.activeTier,
      profile: QUALITY_PROFILES[this.activeTier],
      fps: Math.round(this.fps),
      autoReason: this.autoReason,
    }
  }

  get profile(): QualityProfile {
    return QUALITY_PROFILES[this.activeTier]
  }

  get currentMode(): QualityMode {
    return this.mode
  }

  setMode(next: QualityMode) {
    this.mode = next
    this.autoReason = null
    if (next === 'auto') {
      this.activeTier = detectHardwareTier(this.role)
    } else {
      this.activeTier = next
    }
    try {
      localStorage.setItem(this.storageKey, next)
    } catch {
      /* ignore */
    }
    this.notify()
  }

  /** 在 WebGL Context 建立後回報真實 GPU 名稱，供 Auto 模式精準判定 */
  reportRenderer(rendererName: string) {
    if (this.mode !== 'auto') return
    const detected = detectHardwareTier(this.role, rendererName)
    if (TIER_ORDER.indexOf(detected) < TIER_ORDER.indexOf(this.activeTier)) {
      this.activeTier = detected
      this.autoReason = detected === 'low' ? '偵測到輕量顯示卡，已自動切換輕量模式' : null
      this.notify()
    }
  }

  /**
   * 載入超時保護：若遊戲初始化或 3D 資源載入超過 thresholdMs（預設 3500ms），
   * Auto 模式下自動切換至輕量模式，避免弱效裝置載入過久。
   */
  reportLoadDuration(durationMs: number, thresholdMs = 3500) {
    if (this.mode !== 'auto' || durationMs < thresholdMs) return
    if (this.activeTier !== 'low') {
      this.activeTier = 'low'
      this.autoReason = `載入耗時 ${(durationMs / 1000).toFixed(1)} 秒，已自動切換輕量模式`
      this.notify()
    }
  }

  /** 每幀回報真實 Frame Time（ms），在 Auto 模式下動態維持流暢幀率 */
  reportFrameTime(frameMs: number, nowMs = performance.now()) {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 2000) return
    const instFps = Math.min(120, 1000 / frameMs)
    this.fps = this.fps * 0.9 + instFps * 0.1

    if (this.mode !== 'auto') return
    if (nowMs - this.lastAdjustAt < 2500) return

    if (frameMs > 34) {
      this.lowFpsStreak++
      this.highFpsStreak = 0
      if (this.lowFpsStreak >= 20) {
        this.lowFpsStreak = 0
        const idx = TIER_ORDER.indexOf(this.activeTier)
        if (idx > 0) {
          this.activeTier = TIER_ORDER[idx - 1]
          this.autoReason = `偵測到幀率偏低（${Math.round(this.fps)} FPS），自動調整為${QUALITY_PROFILES[this.activeTier].label}`
          this.lastAdjustAt = nowMs
          this.notify()
        }
      }
    } else if (frameMs < 18.5) {
      this.highFpsStreak++
      this.lowFpsStreak = 0
      // 連續穩定 60 FPS 約 8 秒才嘗試微幅回升（不主動衝到 ultra，最高自動回到 high）
      if (this.highFpsStreak >= 480) {
        this.highFpsStreak = 0
        const idx = TIER_ORDER.indexOf(this.activeTier)
        const maxAutoIdx = TIER_ORDER.indexOf('high')
        if (idx < maxAutoIdx && !this.autoReason?.includes('載入耗時')) {
          this.activeTier = TIER_ORDER[idx + 1]
          this.autoReason = null
          this.lastAdjustAt = nowMs
          this.notify()
        }
      }
    } else {
      this.lowFpsStreak = Math.max(0, this.lowFpsStreak - 1)
    }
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

export const hostQuality = new QualityManager('host')
export const phoneQuality = new QualityManager('phone')
