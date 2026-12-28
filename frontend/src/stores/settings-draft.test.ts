import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { Settings } from './room'
import { useSettingsDraft } from './settings-draft'

describe('主持人快速改設定', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  function setup(online = true) {
    const server = ref({ playlist: [] as string[], practice: true } as Settings)
    const sent: Partial<Settings>[] = []
    const scope = effectScope()
    const draft = scope.run(() => useSettingsDraft(() => server.value, (p) => (sent.push(p), online)))!
    const pick = (id: string) => draft.update({ playlist: [...draft.settings.value.playlist, id] })
    return { server, sent, pick, ...draft }
  }

  it('伺服器還沒回覆就連點三款，三款都在', async () => {
    const s = setup()
    s.pick('001')
    s.pick('002')
    s.pick('003')
    expect(s.sent[2]).toEqual({ playlist: ['001', '002', '003'] })
    s.server.value = { ...s.server.value, playlist: ['001'] } // 第一下的回覆晚到，不能把畫面拉回去
    await nextTick()
    expect(s.settings.value.playlist).toEqual(['001', '002', '003'])
    s.server.value = { ...s.server.value, playlist: ['001', '002', '003'] }
    await nextTick()
    s.server.value = { ...s.server.value, playlist: ['009'] } // 確認過後，一律以伺服器為準
    expect(s.settings.value.playlist).toEqual(['009'])
  })

  it('伺服器不接受時，3 秒後改回伺服器的版本', () => {
    const s = setup()
    s.pick('bad')
    vi.advanceTimersByTime(3000)
    expect(s.settings.value.playlist).toEqual([])
  })

  it('沒連線時不假裝成功', () => {
    const s = setup(false)
    s.pick('001')
    expect(s.settings.value.playlist).toEqual([])
  })
})
