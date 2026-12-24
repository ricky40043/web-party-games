import { characterEmoji, colorHex } from '@/players'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'
import { ensurePartyStageStyles } from './party-stage'

export interface PartyAvatarPlayer {
  id?: string
  name: string
  color?: string
  hex?: string
  character?: string
  emoji?: string
  avatar?: string
}

export interface RenderAvatarOptions {
  size?: number
  view?: 'head' | 'full'
  ringColor?: string
  glow?: boolean
  grayscale?: boolean
  badge?: string
  rounded?: 'full' | 'xl' | '2xl'
  className?: string
}

export interface RenderSpotlightOptions {
  label?: string
  subtitle?: string
  badge?: string
  view?: 'head' | 'full'
  size?: 'sm' | 'md' | 'lg'
  layout?: 'row' | 'hero'
  accentColor?: string
  glow?: boolean
  grayscale?: boolean
  className?: string
}

export function escapePartyHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getBaseUrl(): string {
  const raw = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? String(import.meta.env.BASE_URL) : '/'
  return raw.endsWith('/') ? raw : `${raw}/`
}

/**
 * 依角色 ID 取得大頭貼（`<id>.webp`）或全身立繪（`<id>-full.webp`）URL。
 * 若該角色未收錄 3D 立繪檔則回傳空字串，由上層退回 emoji。
 */
export function characterPortraitUrl(characterId: string | undefined, view: 'head' | 'full' = 'head'): string {
  if (!characterId) return ''
  const entry = Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, characterId)
    ? PLAYABLE_CHARACTER_MODELS[characterId]
    : undefined
  if (!entry?.portrait) return ''
  const file = view === 'full' ? entry.portrait.replace(/\.webp$/, '-full.webp') : entry.portrait
  return `${getBaseUrl()}character-models/${file}`
}

function resolveRingColor(player: PartyAvatarPlayer, explicit?: string): string {
  if (explicit) return explicit
  if (player.hex) return player.hex
  if (player.color) return colorHex(player.color)
  return '#fbbf24'
}

function resolveEmoji(player: PartyAvatarPlayer): string {
  if (player.emoji) return player.emoji
  if (player.avatar) return player.avatar
  if (player.character) return characterEmoji(player.character)
  return '🙂'
}

/**
 * 產生玩家真實 3D 角色大頭貼／全身立繪 HTML（含自動 fallback 至大頭貼與 emoji）。
 * 外層必帶 `data-role-avatar="1"` 供自動稽核驗證。
 */
export function renderAvatarHtml(player: PartyAvatarPlayer, opts: RenderAvatarOptions = {}): string {
  ensurePartyStageStyles()
  const size = Math.max(20, Math.round(opts.size ?? 44))
  const view = opts.view ?? 'head'
  const rounded = opts.rounded ?? (view === 'full' ? 'xl' : 'full')
  const ring = resolveRingColor(player, opts.ringColor)
  const charId = player.character ?? ''
  const emoji = resolveEmoji(player)
  const primaryUrl = characterPortraitUrl(charId, view)
  const headUrl = view === 'full' ? characterPortraitUrl(charId, 'head') : ''
  const safeName = escapePartyHtml(player.name)
  const safeChar = escapePartyHtml(charId)
  const safeEmoji = escapePartyHtml(emoji)
  const classes = [
    'pa-avatar',
    `pa-round-${rounded}`,
    opts.glow ? 'pa-glow' : '',
    opts.grayscale ? 'pa-grayscale' : '',
    opts.className ?? '',
  ].filter(Boolean).join(' ')
  const emojiFontSize = Math.max(12, Math.round(size * 0.56))
  const badgeHtml = opts.badge ? `<span class="pa-avatar-badge">${escapePartyHtml(opts.badge)}</span>` : ''

  if (!primaryUrl) {
    return `<span class="${classes}" data-role-avatar="1" data-avatar-fallback="emoji" data-character="${safeChar}" title="${safeName}" style="width:${size}px;height:${size}px;--pa-ring:${escapePartyHtml(ring)};"><span class="pa-fallback-emoji" style="display:grid;font-size:${emojiFontSize}px;">${safeEmoji}</span>${badgeHtml}</span>`
  }

  const fitClass = view === 'full' ? 'pa-fit-contain' : 'pa-fit-cover'
  const triedHeadAttr = view === 'full' ? '' : ' data-tried-head="1"'
  const fallbackSrcAttr = headUrl ? ` data-fallback-src="${escapePartyHtml(headUrl)}"` : ''
  const onError =
    "if(!this.dataset.triedHead&&this.dataset.fallbackSrc){this.dataset.triedHead='1';this.src=this.dataset.fallbackSrc;this.classList.remove('pa-fit-contain');this.classList.add('pa-fit-cover');}else{this.style.display='none';var e=this.nextElementSibling;if(e)e.style.display='grid';}"

  return `<span class="${classes}" data-role-avatar="1" data-character="${safeChar}" title="${safeName}" style="width:${size}px;height:${size}px;--pa-ring:${escapePartyHtml(ring)};"><img class="pa-avatar-img ${fitClass}" src="${escapePartyHtml(primaryUrl)}" alt="${safeName}" loading="eager" decoding="async" draggable="false"${triedHeadAttr}${fallbackSrcAttr} onerror="${onError}" /><span class="pa-fallback-emoji" style="display:none;font-size:${emojiFontSize}px;">${safeEmoji}</span>${badgeHtml}</span>`
}

/**
 * 產生「輪到誰／本題主角／搶答首位／領先者」角色登場聚光卡 HTML。
 * `layout: 'row'` 適合頂部或揭曉橫條；`layout: 'hero'` 適合主舞台立繪登場，窄寬會自動轉緊湊橫排。
 */
export function renderSpotlightCardHtml(player: PartyAvatarPlayer, opts: RenderSpotlightOptions = {}): string {
  ensurePartyStageStyles()
  const layout = opts.layout ?? 'row'
  const size = opts.size ?? 'md'
  const view = opts.view ?? (layout === 'hero' ? 'full' : 'head')
  const accent = opts.accentColor ?? resolveRingColor(player)
  const avatarSize =
    layout === 'hero'
      ? size === 'lg' ? 160 : size === 'sm' ? 96 : 132
      : size === 'lg' ? 56 : size === 'sm' ? 36 : 46

  const avatarHtml = renderAvatarHtml(player, {
    size: avatarSize,
    view,
    ringColor: accent,
    glow: opts.glow ?? true,
    grayscale: opts.grayscale,
    rounded: view === 'full' ? 'xl' : 'full',
  })

  const classes = [
    'pa-spotlight',
    `pa-spotlight-${layout}`,
    `pa-spotlight-${size}`,
    opts.className ?? '',
  ].filter(Boolean).join(' ')

  const labelHtml = opts.label ? `<span class="pa-spotlight-label">${escapePartyHtml(opts.label)}</span>` : ''
  const subHtml = opts.subtitle ? `<div class="pa-spotlight-sub">${escapePartyHtml(opts.subtitle)}</div>` : ''
  const badgeHtml = opts.badge ? `<div class="pa-spotlight-badge">${escapePartyHtml(opts.badge)}</div>` : ''

  return `<div class="${classes}" data-role-spotlight="1" style="--pa-accent:${escapePartyHtml(accent)};"><div class="pa-spotlight-portrait">${avatarHtml}</div><div class="pa-spotlight-meta">${labelHtml}<div class="pa-spotlight-name">${escapePartyHtml(player.name)}</div>${subHtml}</div>${badgeHtml}</div>`
}
