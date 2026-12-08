import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'
import './style.css'
import { installNoZoom } from './utils/noZoom'

installNoZoom()

const app = createApp(App).use(createPinia()).use(router)
// The initial screen may be lazy-loaded. App's socket policy needs the settled route.
void router.isReady().then(() => { app.mount('#app') })
