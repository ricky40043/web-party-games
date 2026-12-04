import { computed, type Ref } from 'vue'
import type { Art } from '@/sdk/phone-visual'
import { drawScene } from '@/games/045-jigsaw-rush/picture'
import { drawBalloonScene } from '@/games/056-slide-puzzle/picture'
import { SCENES } from '@/games/053-rotate-fit/scenes'

/** 重用大螢幕原有繪圖函式，在手機只生成一次 2D 靜態圖。 */
export function usePhoneArtwork(art: Ref<Art | undefined>) {
  const key = computed(() => JSON.stringify(art.value ?? null))
  let cachedKey = '', cachedImage = ''
  return computed(() => {
    if (key.value === cachedKey) return cachedImage
    cachedKey = key.value
    const a = art.value
    if (!a) return cachedImage = ''
    const c = document.createElement('canvas')
    c.width = c.height = 360
    const g = c.getContext('2d')
    if (!g) return cachedImage = ''
    if (a.kind === 'jigsaw') drawScene(g, 360, a.style)
    else if (a.kind === 'slide') { let i = 0; drawBalloonScene(g, 360, () => a.samples[i++] ?? .5) }
    else SCENES.find(s => s.name === a.name)?.draw(g, 360)
    return cachedImage = c.toDataURL('image/png')
  })
}
