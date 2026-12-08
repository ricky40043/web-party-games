import { describe, expect, it, beforeEach } from 'vitest'
import {
  ArtStyleManager,
  DETAILED_READY_GAMES,
  getDetailedAvailability,
  getArtStyleLabel,
} from './art-style'

describe('ArtStyleManager', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults to detailed and persists global style + per-game override', () => {
    const mgr = new ArtStyleManager('test_art_style')
    expect(mgr.currentGlobalStyle).toBe('detailed')
    expect(mgr.resolveEffective('101-dragon-raid')).toBe('detailed')

    mgr.setGlobalStyle('classic')
    expect(mgr.resolveEffective('101-dragon-raid')).toBe('classic')

    mgr.setGlobalStyle('detailed')
    mgr.setGameOverride('101-dragon-raid', 'classic')
    expect(mgr.resolveEffective('101-dragon-raid')).toBe('classic')
    expect(mgr.resolveEffective('114-returning-disc')).toBe('detailed')

    const restored = new ArtStyleManager('test_art_style')
    expect(restored.currentGlobalStyle).toBe('detailed')
    expect(restored.getGameOverride('101-dragon-raid')).toBe('classic')
  })

  it('does not pretend wip games are detailed even when detailed is selected', () => {
    const mgr = new ArtStyleManager('test_art_style_wip')
    mgr.setGlobalStyle('detailed')
    expect(getDetailedAvailability('999-unbuilt-game')).toBe('wip')
    expect(mgr.resolvePreference('999-unbuilt-game')).toBe('detailed')
    expect(mgr.resolveEffective('999-unbuilt-game')).toBe('classic')
  })

  it('marks all phase-1 representative games as detailed ready', () => {
    for (const id of ['101-dragon-raid', '114-returning-disc', '129-snowball-arena', '067-kart-dash', '068-obstacle-run']) {
      expect(DETAILED_READY_GAMES.has(id)).toBe(true)
      expect(getDetailedAvailability(id)).toBe('ready')
    }
    expect(getArtStyleLabel('classic')).toBe('Q 版')
    expect(getArtStyleLabel('detailed')).toBe('精細版')
  })
})
