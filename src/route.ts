import type { Mode } from '@/core/types'

export interface Route {
  view: 'host' | 'presenter' | 'launcher'
  mode: Mode
  preview: boolean
  single: boolean
}

/** 路由用 hash：#/host?mode=rehearsal、#/presenter?mode=live&preview=1 */
export function parseRoute(hash = location.hash): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  const q = new URLSearchParams(query)
  const view = path === '/host' ? 'host' : path === '/presenter' ? 'presenter' : 'launcher'
  return {
    view,
    mode: q.get('mode') === 'rehearsal' ? 'rehearsal' : 'live',
    preview: q.get('preview') === '1',
    single: q.get('single') === '1',
  }
}

export function routeUrl(view: Route['view'], mode: Mode, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams({ mode, ...extra })
  return `${location.pathname}#/${view === 'launcher' ? '' : view}?${q}`
}
