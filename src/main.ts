import '@fontsource/noto-sans-tc/400.css'
import '@fontsource/noto-sans-tc/700.css'
import '@fontsource/noto-sans-tc/900.css'
import '@fontsource/cinzel/700.css'
import './styles/base.css'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { parseRoute } from './route'
import { loadAssetManifest } from './assets-registry'

async function boot() {
  const route = parseRoute()
  document.documentElement.dataset.view = route.view
  await loadAssetManifest()
  const mod =
    route.view === 'host'
      ? await import('./host/HostApp.vue')
      : route.view === 'presenter'
        ? await import('./presenter/PresenterApp.vue')
        : await import('./Launcher.vue')
  const app = createApp(mod.default, { route })
  app.use(createPinia())
  app.mount('#app')
}
window.addEventListener('hashchange', () => location.reload())
boot()
