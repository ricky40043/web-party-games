// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick, provide, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHUNK_RELOAD_STORAGE_KEY,
  PHONE_CONTROLLER_LOADERS,
  RETRY_CONTROLLER_KEY,
  clearPreloadCache,
  createResilientAsyncController,
  isChunkLoadError,
  preloadPhoneControllers,
  trySafeChunkReload,
} from './async-phone-controllers'

async function flushAsync(turns = 16) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

async function waitForEl<T extends Element = Element>(root: ParentNode, selector: string, maxMs = 400): Promise<T | null> {
  const start = Date.now()
  while (Date.now() - start < maxMs) {
    await flushAsync(4)
    const found = root.querySelector<T>(selector)
    if (found) return found
    await new Promise((r) => setTimeout(r, 5))
  }
  return root.querySelector<T>(selector)
}

describe('async-phone-controllers', () => {
  beforeEach(() => {
    clearPreloadCache()
    sessionStorage.clear()
  })

  it('涵蓋全部 19 款專用控制器並支援預載去重與失敗清除快取', async () => {
    expect(Object.keys(PHONE_CONTROLLER_LOADERS)).toHaveLength(19)
    const okLoader = vi.fn(async () => defineComponent({ render: () => h('div', 'ok') }))
    const failThenOk = vi
      .fn<[], Promise<any>>()
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValueOnce(defineComponent({ render: () => h('div', 'recovered') }))

    await preloadPhoneControllers(['g-ok', 'g-ok', 'g-unknown'], { 'g-ok': okLoader })
    await preloadPhoneControllers(['g-ok'], { 'g-ok': okLoader })
    expect(okLoader).toHaveBeenCalledTimes(1)

    const r1 = await preloadPhoneControllers(['g-flaky'], { 'g-flaky': failThenOk })
    expect(r1[0].status).toBe('rejected')
    const r2 = await preloadPhoneControllers(['g-flaky'], { 'g-flaky': failThenOk })
    expect(r2[0].status).toBe('fulfilled')
    expect(failThenOk).toHaveBeenCalledTimes(2)
  })

  it('正確辨識部署後動態模組載入失敗，不誤判一般錯誤', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Foo-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true)
    const chunkErr = new Error('Loading chunk 42 failed.')
    chunkErr.name = 'ChunkLoadError'
    expect(isChunkLoadError(chunkErr)).toBe(true)
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
  })

  it('trySafeChunkReload 冷卻內僅重載一次以防止無限重整', () => {
    const reload = vi.fn()
    expect(trySafeChunkReload({ storage: sessionStorage, reload, now: 10_000, cooldownMs: 60_000 })).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe('10000')

    // 60 秒內不再重載
    expect(trySafeChunkReload({ storage: sessionStorage, reload, now: 30_000, cooldownMs: 60_000 })).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)

    // 超過 60 秒後允許再次重載
    expect(trySafeChunkReload({ storage: sessionStorage, reload, now: 75_000, cooldownMs: 60_000 })).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('暫時失敗會自動重試並成功顯示操作介面，不觸發重整', async () => {
    const reload = vi.fn()
    const loader = vi
      .fn<[], Promise<any>>()
      .mockRejectedValueOnce(new Error('timeout 1'))
      .mockRejectedValueOnce(new Error('timeout 2'))
      .mockResolvedValueOnce(defineComponent({ render: () => h('div', { 'data-testid': 'pad-ok' }, '控制器就緒') }))

    const AsyncComp = createResilientAsyncController('g-retry', loader, {
      retryDelaysMs: [0, 0],
      delay: 0,
      reload,
      storage: sessionStorage,
      useCache: false,
    })

    const el = document.createElement('div')
    const app = createApp({ render: () => h(AsyncComp) })
    app.mount(el)
    const okEl = await waitForEl(el, '[data-testid="pad-ok"]')

    expect(loader).toHaveBeenCalledTimes(3)
    expect(reload).not.toHaveBeenCalled()
    expect(okEl?.textContent).toBe('控制器就緒')
    app.unmount()
  })

  it('舊檔名失效首次安全重載一次；冷卻內再失敗則顯示錯誤提示與按鈕且不再重載', async () => {
    const reload = vi.fn()
    const chunkFail = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: old.js'))

    // 首次：觸發一次安全重載，不顯示錯誤畫面
    const FirstComp = createResilientAsyncController('g-chunk', chunkFail, {
      retryDelaysMs: [0, 0],
      delay: 0,
      reload,
      storage: sessionStorage,
      now: () => 1_000,
      useCache: false,
    })
    const el1 = document.createElement('div')
    const app1 = createApp({ render: () => h(FirstComp) })
    app1.mount(el1)
    await flushAsync()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(el1.querySelector('[data-testid="phone-controller-error"]')).toBeNull()
    app1.unmount()

    // 冷卻內第二次：絕不重載，顯示清楚提示與按鈕
    const SecondComp = createResilientAsyncController('g-chunk', chunkFail, {
      retryDelaysMs: [0, 0],
      delay: 0,
      reload,
      storage: sessionStorage,
      now: () => 5_000,
      useCache: false,
    })
    const el2 = document.createElement('div')
    const app2 = createApp({ render: () => h(SecondComp) })
    app2.mount(el2)
    const errEl = await waitForEl(el2, '[data-testid="phone-controller-error"]')
    expect(reload).toHaveBeenCalledTimes(1)
    expect(errEl?.textContent).toContain('操作介面載入失敗')
    expect(el2.querySelector('[data-testid="phone-controller-retry"]')).not.toBeNull()
    expect(el2.querySelector('[data-testid="phone-controller-reload"]')).not.toBeNull()
    app2.unmount()
  })

  it('進入錯誤畫面後點擊「重新嘗試」可重新載入並恢復操作介面', async () => {
    let shouldFail = true
    const loader = vi.fn(async () => {
      if (shouldFail) throw new Error('temporary error')
      return defineComponent({ render: () => h('div', { 'data-testid': 'pad-restored' }, '已恢復') })
    })
    const AsyncComp = createResilientAsyncController('g-manual', loader, {
      retryDelaysMs: [0, 0],
      delay: 0,
      reload: vi.fn(),
      storage: sessionStorage,
    })

    const el = document.createElement('div')
    const Host = defineComponent({
      setup() {
        const epoch = ref(0)
        provide(RETRY_CONTROLLER_KEY, (id: string) => {
          clearPreloadCache(id)
          epoch.value++
        })
        return () => h(AsyncComp, { key: epoch.value })
      },
    })
    const app = createApp(Host)
    app.mount(el)
    const errEl = await waitForEl(el, '[data-testid="phone-controller-error"]')
    expect(errEl).not.toBeNull()

    shouldFail = false
    el.querySelector<HTMLButtonElement>('[data-testid="phone-controller-retry"]')?.click()
    const restoredEl = await waitForEl(el, '[data-testid="pad-restored"]')
    expect(restoredEl?.textContent).toBe('已恢復')
    app.unmount()
  })
})
