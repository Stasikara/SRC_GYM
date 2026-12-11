import { useCallback, useEffect, useState } from 'react'

import { StoreError, listCycles, listExercises, listSessionHistory } from './store'
import { useHashRoute } from './router'
import type { Cycle, Exercise, SessionSummary } from './types'
import { Dashboard } from './views/Dashboard'
import { Cycles } from './views/Cycles'
import { CycleDetail } from './views/CycleDetail'
import { ExerciseLibrary } from './views/ExerciseLibrary'
import { History } from './views/History'
import { Analytics } from './views/Analytics'
import { Settings } from './views/Settings'

const PATTERNS = ['', 'cycles', 'cycles/:id', 'exercises', 'history', 'analytics', 'settings']

const NAV: { path: string; label: string }[] = [
  { path: '', label: 'Обзор' },
  { path: 'cycles', label: 'Циклы' },
  { path: 'exercises', label: 'Упражнения' },
  { path: 'history', label: 'История' },
  { path: 'analytics', label: 'Аналитика' },
  { path: 'settings', label: 'Настройки' },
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
  const activeNav =
    path === '' ? '' : path.startsWith('cycles') ? 'cycles' : path.split('/')[0]

  const go = (p: string) => navigate(p === '' ? '/' : p)

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => go('')} title="SRC_GYM">
          SRC<span className="brand-accent">_</span>GYM
        </button>
        <nav className="nav">
          {NAV.map((item) => (
            <button
              key={item.path}
              className={`nav-item ${activeNav === (item.path || '') || (item.path === 'cycles' && activeNav === 'cycles') ? 'active' : ''}`}
              onClick={() => go(item.path)}
            >
              {item.label}
            </button>
          ))}
        </nav>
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
          <ExerciseLibrary exercises={exercises} onChanged={reloadAll} onError={setError} />
        ) : path === 'history' ? (
          <History history={history} exercises={exercises} />
        ) : path === 'analytics' ? (
          <Analytics history={history} exercises={exercises} />
        ) : path === 'settings' ? (
          <Settings onChanged={reloadAll} onError={setError} />
        ) : (
          <Dashboard cycles={cycles} exercises={exercises} history={history} onNavigate={go} />
        )}
      </main>
    </div>
  )
}
