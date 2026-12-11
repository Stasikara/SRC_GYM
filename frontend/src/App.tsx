import { useCallback, useEffect, useState } from 'react'

import { StoreError, ensureExerciseCatalog, listCycles, listExercises, listSessionHistory } from './store'
import { useHashRoute } from './router'
import type { Cycle, Exercise, SessionSummary } from './types'
import { IconCycles, IconDumbbell, IconGrid, IconHome } from './icons'
import { Dashboard } from './views/Dashboard'
import { Cycles } from './views/Cycles'
import { CycleDetail } from './views/CycleDetail'
import { ExerciseLibrary, ExerciseDetail } from './views/ExerciseLibrary'
import { History } from './views/History'
import { Analytics } from './views/Analytics'
import { Settings } from './views/Settings'
import { MoreHub } from './views/MoreHub'

const PATTERNS = [
  '',
  'cycles',
  'cycles/:id',
  'exercises',
  'exercises/:id',
  'history',
  'analytics',
  'settings',
  'more',
]

const NAV = [
  { path: '', label: 'Обзор', Icon: IconHome, match: (p: string) => p === '' },
  { path: 'cycles', label: 'Циклы', Icon: IconCycles, match: (p: string) => p.startsWith('cycles') },
  { path: 'exercises', label: 'Упражнения', Icon: IconDumbbell, match: (p: string) => p.startsWith('exercises') },
  {
    path: 'more',
    label: 'Ещё',
    Icon: IconGrid,
    match: (p: string) => ['more', 'history', 'analytics', 'settings'].includes(p),
  },
]

function errorMessage(err: unknown): string {
  if (err instanceof StoreError) return err.message
  if (err instanceof Error) return err.message
  return 'Неизвестная ошибка'
}

export function App() {
  const { route, navigate } = useHashRoute(PATTERNS)
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const [cycles, setCycles] = useState<Cycle[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [history, setHistory] = useState<SessionSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const reloadAll = useCallback(async () => {
    setError(null)
    try {
      await ensureExerciseCatalog()
      const [c, e, h] = await Promise.all([listCycles(), listExercises(), listSessionHistory()])
      setCycles(c)
      setExercises(e)
      setHistory(h)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reloadAll()
  }, [reloadAll])

  const path = route?.path ?? ''
  const cycleId = route?.params.id ? Number(route.params.id) : null
  const exerciseId = path.startsWith('exercises/') ? Number(route?.params.id) : null

  const go = (p: string) => navigate(p === '' ? '/' : p)

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => go('')} title="SRC_GYM">
          SRC<span className="brand-accent">_</span>GYM
        </button>
        <span className="muted">{new Date().toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
      </header>

      {!online && <div className="offline-banner">Офлайн — данные сохраняются локально</div>}

      {error && <div className="banner error">{error}</div>}

      <main>
        {loading ? (
          <div className="empty center">Загрузка…</div>
        ) : path === '' ? (
          <Dashboard cycles={cycles} exercises={exercises} history={history} onNavigate={go} />
        ) : path === 'cycles' ? (
          <Cycles cycles={cycles} exercises={exercises} onOpen={(id) => go(`cycles/${id}`)} onChanged={reloadAll} onError={setError} />
        ) : path.startsWith('cycles/') && cycleId !== null ? (
          <CycleDetail
            key={cycleId}
            cycleId={cycleId}
            exercises={exercises}
            onBack={() => go('cycles')}
            onChanged={reloadAll}
            onError={setError}
          />
        ) : path === 'exercises' ? (
          <ExerciseLibrary exercises={exercises} onOpen={(id) => go(`exercises/${id}`)} onChanged={reloadAll} onError={setError} />
        ) : path.startsWith('exercises/') && exerciseId !== null ? (
          <ExerciseDetail
            exerciseId={exerciseId}
            exercises={exercises}
            onBack={() => go('exercises')}
            onChanged={reloadAll}
            onError={setError}
          />
        ) : path === 'history' ? (
          <History history={history} exercises={exercises} />
        ) : path === 'analytics' ? (
          <Analytics history={history} exercises={exercises} />
        ) : path === 'settings' ? (
          <Settings onChanged={reloadAll} onError={setError} />
        ) : path === 'more' ? (
          <MoreHub onNavigate={go} />
        ) : (
          <Dashboard cycles={cycles} exercises={exercises} history={history} onNavigate={go} />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Основная навигация">
        <div className="bottom-nav-inner">
          {NAV.map(({ path: navPath, label, Icon, match }) => (
            <button
              key={navPath}
              className={`nav-item ${match(path) ? 'active' : ''}`}
              onClick={() => go(navPath)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}
