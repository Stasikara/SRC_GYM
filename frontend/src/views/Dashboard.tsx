import { dashboardStats, sessionVolumeKg } from '../analytics'
import type { Cycle, Exercise, SessionSummary } from '../types'

function fmt(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 0 })
}

export function Dashboard({
  cycles,
  exercises,
  history,
  onNavigate,
}: {
  cycles: Cycle[]
  exercises: Exercise[]
  history: SessionSummary[]
  onNavigate: (path: string) => void
}) {
  const stats = dashboardStats(history, cycles.length, exercises.length)
  const recent = history.slice(0, 5)
  const activeCycle = cycles[0]

  return (
    <>
      <section className="stats-grid">
        <div className="stat-card">
          <span className="stat-value">{stats.completedSessions}</span>
          <span className="stat-label">тренировок выполнено</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{fmt(stats.totalVolumeKg)}</span>
          <span className="stat-label">кг · общий объём</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{fmt(stats.totalReps)}</span>
          <span className="stat-label">повторений</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats.uniqueExercisesTrained}</span>
          <span className="stat-label">упражнений в работе</span>
        </div>
      </section>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <span>Активный цикл</span>
            <button className="btn ghost small" onClick={() => onNavigate('cycles')}>Все циклы</button>
          </div>
          {activeCycle ? (
            <div className="cycle-teaser" onClick={() => onNavigate(`cycles/${activeCycle.id}`)}>
              <div>
                <div className="cycle-name">{activeCycle.name}</div>
                <div className="muted">Последний созданный цикл</div>
              </div>
              <span className="badge">открыть →</span>
            </div>
          ) : (
            <div className="empty">
              Циклов пока нет.{' '}
              <button className="linklike" onClick={() => onNavigate('cycles')}>Создать первый →</button>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <span>Быстрые действия</span>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" onClick={() => onNavigate('cycles')}>+ Цикл</button>
            <button className="btn secondary" onClick={() => onNavigate('exercises')}>+ Упражнение</button>
            <button className="btn secondary" onClick={() => onNavigate('history')}>История</button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head" style={{ marginBottom: 8 }}>
          <span>Последние тренировки</span>
        </div>
        {recent.length === 0 ? (
          <div className="empty">Завершённых тренировок пока нет — отметьте первую в цикле.</div>
        ) : (
          <ul className="list">
            {recent.map((s) => (
              <li key={s.session.id}>
                <span>
                  {s.cycle.name} · МК{s.microcycle.number} · {s.day.day_of_week}
                  <span className="muted"> · {(s.session.completed_at ?? '').slice(0, 10)}</span>
                </span>
                <span className="badge">{fmt(sessionVolumeKg(s.results))} кг</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
