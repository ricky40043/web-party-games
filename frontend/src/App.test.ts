import { createPinia, setActivePinia } from 'pinia'
import { createApp, defineComponent, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.vue'
import { useSocketStore } from './stores/socket'

const page = defineComponent({ render: () => h('div') })
const routes = [['/', 'home'], ['/practice', 'practice'], ['/solo', 'solo-party'], ['/credits', 'credits']] as const
let app: ReturnType<typeof createApp> | undefined

async function open(path: string) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const socket = useSocketStore()
  const connect = vi.spyOn(socket, 'connect').mockImplementation(() => {}), disconnect = vi.spyOn(socket, 'disconnect').mockImplementation(() => {})
  const router = createRouter({ history: createMemoryHistory(), routes: routes.map(([path, name]) => ({ path, name, component: page })) })
  await router.push(path)
  app = createApp(App).use(pinia).use(router)
  app.mount(document.createElement('div'))
  return { connect, disconnect, go: async (to: string) => { await router.push(to); await nextTick() } }
}

describe('App 的伺服器連線', () => {
  beforeEach(() => { document.body.innerHTML = '' })
  afterEach(() => { app?.unmount(); app = undefined; vi.restoreAllMocks() })

  it.each(['/solo', '/practice'])('直開 %s 不連線，回首頁才連', async (path) => {
    const { connect, go } = await open(path)
    expect(connect).not.toHaveBeenCalled()
    await go('/')
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('首頁會連線；進單機頁斷線，兩個單機頁之間不連', async () => {
    const { connect, disconnect, go } = await open('/')
    expect(connect).toHaveBeenCalledTimes(1)
    await go('/solo')
    expect(disconnect).toHaveBeenCalled()
    await go('/practice')
    expect(connect).toHaveBeenCalledTimes(1)
    await go('/credits')
    expect(connect).toHaveBeenCalledTimes(2)
  })
})
