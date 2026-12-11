import { useMemo, useState } from 'react'

import { sessionTotalReps, sessionVolumeKg } from '../analytics'
import type { Exercise, SessionSummary } from '../types'

export function History({
  history,
  exercises,
}: {
  history: SessionSummary[]
  exercises: Exercise[]
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises])

  if (history.length === 0) {
    return (
      <div className="card empty center" style={{ padding: '32px 12px' }}>
        История пуста. Отметьте выполненную тренировку в цикле — она появится здесь.
      </div>
    )
  }

  return (
    <div className="card">
      <div className="card-head" style={{ marginBottom: 10 }}>
        <span>История тренировок</span>
        <span className="badge">{history.length}</span>
      </div>
      <ul className="list">
        {history.map((s) => {
          const open = expandedId === s.session.id
          const volume = sessionVolumeKg(s.results)
          const reps = sessionTotalReps(s.results)
          return (
            <li key={s.session.id} className="history-item">
              <button className="linklike history-head" onClick={() => setExpandedId(open ? null : s.session.id)}>
                <span>
                  <strong>{s.day.day_of_week}</strong> · {s.cycle.name} / МК{s.microcycle.number}
                  <span className="muted"> · {(s.session.completed_at ?? '').slice(0, 10)}</span>
                </span>
                <span className="badge">{volume > 0 ? `${Math.round(volume).toLocaleString('ru-RU')} кг` : `${s.results.length} рез.`}</span>
              </button>
              {open && (
                <div className="history-detail">
                  {s.results.length === 0 ? (
                    <div className="empty">Результаты не записаны.</div>
                  ) : (
                    <table className="table">
                      <thead>
                        <tr><th>Упражнение</th><th>Подх.</th><th>Повт.</th><th>Кг</th><th>Объём</th></tr>
                      </thead>
                      <tbody>
                        {s.results.map((r) => (
                          <tr key={r.id}>
                            <td>{names.get(r.exercise_id) ?? `#${r.exercise_id}`}</td>
                            <td>{r.sets_count ?? '—'}</td>
                            <td>{r.reps ?? '—'}</td>
                            <td>{r.weight_kg ?? '—'}</td>
                            <td>{sessionVolumeKg([r]) > 0 ? Math.round(sessionVolumeKg([r])).toLocaleString('ru-RU') : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {reps > 0 && <div className="muted" style={{ marginTop: 6 }}>Всего повторов: {reps.toLocaleString('ru-RU')}</div>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
