import { useCallback, useEffect, useState } from 'react'

export interface Route {
  path: string
  params: Record<string, string>
}

/** Hash router: '#/cycles/3' → { path: 'cycles/3', params: { id: '3' } }
 * Route patterns are matched positionally; ':name' segments become params.
 */
export function useHashRoute(patterns: string[]): { route: Route | null; navigate: (to: string) => void } {
  const [hash, setHash] = useState(() => window.location.hash)

  useEffect(() => {
    const onChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const raw = hash.replace(/^#\/?/, '')
  const segments = raw.split('/').filter(Boolean)

  let route: Route | null = null
  for (const pattern of patterns) {
    const pSegs = pattern.split('/').filter(Boolean)
    if (pSegs.length !== segments.length) continue
    const params: Record<string, string> = {}
    let ok = true
    for (let i = 0; i < pSegs.length; i++) {
      if (pSegs[i].startsWith(':')) params[pSegs[i].slice(1)] = segments[i]
      else if (pSegs[i] !== segments[i]) {
        ok = false
        break
      }
    }
    if (ok) {
      route = { path: raw, params }
      break
    }
  }

  const navigate = useCallback((to: string) => {
    window.location.hash = to.startsWith('#') ? to : `#${to}`
  }, [])

  return { route, navigate }
}
