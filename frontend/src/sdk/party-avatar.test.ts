import { afterEach, describe, expect, it } from 'vitest'
import { characterPortraitUrl, escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from './party-avatar'
import { ensurePartyStageStyles } from './party-stage'

afterEach(() => {
  document.getElementById('wpg-party-stage-css')?.remove()
})

describe('party-avatar & party-stage', () => {
  it('解析有 3D 模型角色的大頭貼與全身立繪 URL，未收錄角色回傳空字串', () => {
    expect(characterPortraitUrl('drive-red', 'head')).toBe('/character-models/drive-red.webp')
    expect(characterPortraitUrl('drive-red', 'full')).toBe('/character-models/drive-red-full.webp')
    expect(characterPortraitUrl('vroid-vivi', 'head')).toBe('/character-models/vroid-vivi.webp')
    expect(characterPortraitUrl('vroid-vivi', 'full')).toBe('/character-models/vroid-vivi-full.webp')
    expect(characterPortraitUrl('bunny', 'head')).toBe('/character-models/bunny.webp')
    expect(characterPortraitUrl('bunny', 'full')).toBe('/character-models/bunny-full.webp')
    expect(characterPortraitUrl('non-existent-char', 'head')).toBe('')
    expect(characterPortraitUrl(undefined, 'full')).toBe('')
  })

  it('renderAvatarHtml 會標記 data-role-avatar 並正確轉義名稱與提供 fallback', () => {
    const html = renderAvatarHtml({ name: '<b>主角</b>', character: 'drive-red', color: 'red' }, { size: 52, view: 'full', glow: true, badge: 'VIP' })
    expect(html).toContain('data-role-avatar="1"')
    expect(html).toContain('/character-models/drive-red-full.webp')
    expect(html).toContain('data-fallback-src="/character-models/drive-red.webp"')
    expect(html).toContain('&lt;b&gt;主角&lt;/b&gt;')
    expect(html).toContain('pa-glow')
    expect(html).toContain('VIP')
    expect(document.getElementById('wpg-party-stage-css')).not.toBeNull()

    const bunnyHtml = renderAvatarHtml({ name: '跳跳兔', character: 'bunny', color: 'blue' })
    expect(bunnyHtml).toContain('data-role-avatar="1"')
    expect(bunnyHtml).toContain('/character-models/bunny.webp')

    const fallback = renderAvatarHtml({ name: '路人', character: 'sasuke', color: 'blue' })
    expect(fallback).toContain('data-role-avatar="1"')
    expect(fallback).toContain('data-avatar-fallback="emoji"')
    expect(fallback).toContain('🥷')
  })

  it('renderSpotlightCardHtml 支援 row 與 hero 兩種佈局並帶入標籤與副標', () => {
    const row = renderSpotlightCardHtml(
      { name: '紅髮劍士', character: 'drive-red', color: 'red' },
      { label: '本題主角', subtitle: '等待投票揭曉', badge: '2 票', layout: 'row' },
    )
    expect(row).toContain('pa-spotlight-row')
    expect(row).toContain('data-role-avatar="1"')
    expect(row).toContain('本題主角')
    expect(row).toContain('等待投票揭曉')
    expect(row).toContain('2 票')

    const hero = renderSpotlightCardHtml(
      { name: 'Victoria', character: 'vroid-victoria', color: 'purple' },
      { label: '目前領先', layout: 'hero', size: 'lg' },
    )
    expect(hero).toContain('pa-spotlight-hero')
    expect(hero).toContain('vroid-victoria-full.webp')
  })

  it('ensurePartyStageStyles 具備冪等性且包含防重疊 container query 規則', () => {
    ensurePartyStageStyles()
    ensurePartyStageStyles()
    const styles = document.querySelectorAll('#wpg-party-stage-css')
    expect(styles).toHaveLength(1)
    const text = styles[0].textContent ?? ''
    expect(text).toContain('container-type: size')
    expect(text).toContain('margin: auto 0')
    expect(text).toContain('@container party-stage (max-height: 580px)')
    expect(text).toContain('@container party-stage (max-width: 560px)')
    expect(escapePartyHtml(`"a"&'b'`)).toBe('&quot;a&quot;&amp;&#39;b&#39;')
  })
})
