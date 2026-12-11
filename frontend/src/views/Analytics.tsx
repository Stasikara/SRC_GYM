import { useMemo, useState } from 'react'

import { exerciseProgression, maxWeightByExercise, sessionVolumeKg, weightDelta } from '../analytics'
import type { Exercise, SessionSummary } from '../types'

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const w = 560
  const h = 90
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const step = w / (values.length - 1)
  const y = (v: number) => h - ((v - min) / range) * (h - 8) - 4
  const coords = values.map((v, i) => `${i * step},${y(v)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="sparkline" preserveAspectRatio="none" aria-hidden>
      <polyline points={coords} fill="none" stroke="var(--accent)" strokeWidth="2" />
      <circle cx={w} cy={y(values[values.length - 1])} r="3.5" fill="var(--accent)" />
    </svg>
  )
}

export function Analytics({
  history,
  exercises,
}: {
  history: SessionSummary[]
  exercises: Exercise[]
}) {
  const trainedIds = useMemo(() => {
    const set = new Set<number>()
    for (const s of history) for (const r of s.results) set.add(r.exercise_id)
    return set
  }, [history])

  const trainedExercises = useMemo(
    () => exercises.filter((e) => trainedIds.has(e.id)),
    [exercises, trainedIds],
  )

  const [exerciseId, setExerciseId] = useState<number | ''>('')
  const selectedId = exerciseId === '' ? trainedExercises[0]?.id ?? null : exerciseId

  const progression = useMemo(
    () => (selectedId != null ? exerciseProgression(history, selectedId) : []),
    [history, selectedId],
  )

  const maxWeight = useMemo(
    () => (selectedId != null ? maxWeightByExercise(history).get(selectedId) ?? 0 : 0),
    [history, selectedId],
  )

  const delta = useMemo(() => weightDelta(progression), [progression])

  const weeklyVolume = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of history) {
      const date = (s.session.completed_at ?? s.session.created_at).slice(0, 10)
      map.set(date, (map.get(date) ?? 0) + sessionVolumeKg(s.results))
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14)
  }, [history])

  const maxWeekly = Math.max(...weeklyVolume.map(([, v]) => v), 1)

  if (history.length === 0) {
    return (
      <div className="card empty center" style={{ padding: '32px 12px' }}>
        Нет данных для аналитики — сначала завершите хотя бы одну тренировку.
      </div>
    )
  }

  return (
    <>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <span>Динамика по упражнению</span>
        </div>
        {trainedExercises.length === 0 ? (
          <div className="empty">Нет выполненных упражнений в истории.</div>
        ) : (
          <>
            <div className="row" style={{ marginBottom: 10 }}>
              <select
                className="input"
                value={selectedId ?? ''}
                onChange={(e) => setExerciseId(Number(e.target.value))}
              >
                {trainedExercises.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.name}</option>
                ))}
              </select>
              {maxWeight > 0 && <span className="badge">max {maxWeight} кг</span>}
              {delta != null && (
                <span className={`badge ${delta >= 0 ? 'ok' : 'warn'}`}>
                  {delta >= 0 ? '+' : ''}{delta} кг
                </span>
              )}
            </div>

            {progression.length === 0 ? (
              <div className="empty">Нет данных по этому упражнению.</div>
            ) : (
              <>
                <Sparkline values={progression.map((p) => p.weight_kg)} />
                <div className="chart-caption muted">Рабочий вес по тренировкам (кг)</div>
                <table className="table">
                  <thead>
                    <tr><th>Дата</th><th>Вес, кг</th><th>Объём, кг</th><th>Повторы</th></tr>
                  </thead>
                  <tbody>
                    {progression.map((p) => (
                      <tr key={p.date}>
                        <td>{p.date}</td>
                        <td>{p.weight_kg || '—'}</td>
                        <td>{Math.round(p.volume_kg).toLocaleString('ru-RU')}</td>
                        <td>{p.total_reps}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
      </div>

      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <span>Объём по тренировкам</span>
        </div>
        {weeklyVolume.length === 0 ? (
          <div className="empty">Нет данных.</div>
        ) : (
          <div className="bars">
            {weeklyVolume.map(([date, vol]) => (
              <div className="bar-col" key={date} title={`${date}: ${Math.round(vol).toLocaleString('ru-RU')} кг`}>
                <div className="bar" style={{ height: `${Math.max((vol / maxWeekly) * 100, 3)}%` }} />
                <span className="bar-label">{date.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
