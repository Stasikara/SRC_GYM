import { useMemo, useState } from 'react'

import {
  createResult,
  deleteBlock,
  deleteResult,
  deleteSession,
  updateBlock,
  updateResult,
  updateSession,
} from './store'
import type { Exercise, ExerciseBlock, TrainingResult, TrainingSession } from './types'

export type Runner = (fn: () => Promise<unknown>) => void

/** Inline editing of a planned exercise block (sets × reps, kg, planned %). */
export function BlockRow({
  block,
  name,
  run,
  busy,
}: {
  block: ExerciseBlock
  name: string
  run: Runner
  busy: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [setsCount, setSetsCount] = useState(block.sets_count != null ? String(block.sets_count) : '')
  const [reps, setReps] = useState(block.reps != null ? String(block.reps) : '')
  const [weight, setWeight] = useState(block.weight_kg != null ? String(block.weight_kg) : '')
  const [percent, setPercent] = useState(block.percent != null ? String(block.percent) : '')

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    run(() =>
      updateBlock(block.id, {
        sets_count: setsCount ? Number(setsCount) : null,
        reps: reps ? Number(reps) : null,
        weight_kg: weight ? Number(weight) : null,
        percent: percent ? Number(percent) : null,
      }),
    )
    setEditing(false)
  }

  if (editing) {
    return (
      <li>
        <form onSubmit={handleSave} className="row" style={{ flex: 1 }}>
          <span className="muted" style={{ flex: '0 0 100%' }}>
            {name}
          </span>
          <input className="input narrow" value={setsCount} onChange={(e) => setSetsCount(e.target.value)} placeholder="Подх." inputMode="numeric" />
          <input className="input narrow" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="Повт." inputMode="numeric" />
          <input className="input narrow" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Кг" inputMode="decimal" />
          <input className="input narrow" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="План %" inputMode="decimal" />
          <button className="btn small" type="submit" disabled={busy}>Сохранить</button>
          <button className="btn ghost small" type="button" onClick={() => setEditing(false)}>Отмена</button>
        </form>
      </li>
    )
  }

  return (
    <li>
      <span>
        {name}
        <span className="muted">
          {' · '}
          {block.sets_count ?? '—'}×{block.reps ?? '—'}
          {block.weight_kg != null ? ` · ${block.weight_kg} кг` : ''}
          {block.percent != null ? ` · ${block.percent}%` : ''}
        </span>
      </span>
      <span className="row">
        <button className="btn ghost small" disabled={busy} onClick={() => setEditing(true)}>Изменить</button>
        <button className="btn danger" disabled={busy} onClick={() => run(() => deleteBlock(block.id))}>✕</button>
      </span>
    </li>
  )
}

/** One workout session: status toggle and actual per-exercise results. */
export function SessionCard({
  session,
  exercises,
  run,
  busy,
  onError,
}: {
  session: TrainingSession
  exercises: Exercise[]
  run: Runner
  busy: boolean
  onError: (message: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [exerciseId, setExerciseId] = useState('')
  const [setsCount, setSetsCount] = useState('3')
  const [reps, setReps] = useState('8')
  const [weight, setWeight] = useState('')

  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises])

  const handleAddResult = (event: React.FormEvent) => {
    event.preventDefault()
    const exercise = Number(exerciseId)
    if (!exercise) {
      onError('Выберите упражнение для результата')
      return
    }
    run(() =>
      createResult(session.id, {
        exercise_id: exercise,
        sets_count: Number(setsCount) || null,
        reps: Number(reps) || null,
        weight_kg: weight ? Number(weight) : null,
      }),
    )
  }

  const sessionResults = (session as TrainingSession & { results?: TrainingResult[] }).results ?? []

  return (
    <div className="nested session">
      <div className="sub-head">
        <span>
          Тренировка #{session.id}{' '}
          <span className={session.is_completed ? 'badge ok' : 'badge'}>
            {session.is_completed ? 'выполнена' : 'запланирована'}
          </span>
          {session.completed_at && <span className="muted"> · {session.completed_at.slice(0, 10)}</span>}
        </span>
        <span className="row">
          <button className="btn ghost small" onClick={() => setOpen((v) => !v)}>
            Результаты ({sessionResults.length})
          </button>
          <button
            className="btn ghost small"
            disabled={busy}
            onClick={() => run(() => updateSession(session.id, !session.is_completed))}
          >
            {session.is_completed ? 'Снять отметку' : 'Отметить'}
          </button>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => {
              if (!window.confirm('Удалить тренировку вместе с результатами?')) return
              run(() => deleteSession(session.id))
            }}
          >
            ✕
          </button>
        </span>
      </div>

      {open && (
        <>
          {sessionResults.length === 0 ? (
            <div className="empty">Результатов пока нет.</div>
          ) : (
            <ul className="list">
              {sessionResults.map((result) => (
                <ResultRow
                  key={result.id}
                  result={result}
                  name={names.get(result.exercise_id) ?? `Упражнение #${result.exercise_id}`}
                  run={run}
                  busy={busy}
                />
              ))}
            </ul>
          )}

          <form onSubmit={handleAddResult} style={{ marginTop: 8 }}>
            <div className="row">
              <select className="input" value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
                <option value="">Упражнение…</option>
                {exercises.map((exercise) => (
                  <option key={exercise.id} value={exercise.id}>{exercise.name}</option>
                ))}
              </select>
              <input className="input narrow" value={setsCount} onChange={(e) => setSetsCount(e.target.value)} placeholder="Подх." inputMode="numeric" />
              <input className="input narrow" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="Повт." inputMode="numeric" />
              <input className="input narrow" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Кг" inputMode="decimal" />
              <button className="btn secondary small" type="submit" disabled={busy}>Записать</button>
            </div>
          </form>
        </>
      )}
    </div>
  )
}

/** One actual result inside a session: inline edit and delete. */
function ResultRow({
  result,
  name,
  run,
  busy,
}: {
  result: TrainingResult
  name: string
  run: Runner
  busy: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [setsCount, setSetsCount] = useState(result.sets_count != null ? String(result.sets_count) : '')
  const [reps, setReps] = useState(result.reps != null ? String(result.reps) : '')
  const [weight, setWeight] = useState(result.weight_kg != null ? String(result.weight_kg) : '')

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    run(() =>
      updateResult(result.id, {
        sets_count: setsCount ? Number(setsCount) : null,
        reps: reps ? Number(reps) : null,
        weight_kg: weight ? Number(weight) : null,
      }),
    )
    setEditing(false)
  }

  if (editing) {
    return (
      <li>
        <form onSubmit={handleSave} className="row" style={{ flex: 1 }}>
          <span className="muted" style={{ flex: '0 0 100%' }}>{name}</span>
          <input className="input narrow" value={setsCount} onChange={(e) => setSetsCount(e.target.value)} placeholder="Подх." inputMode="numeric" />
          <input className="input narrow" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="Повт." inputMode="numeric" />
          <input className="input narrow" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Кг" inputMode="decimal" />
          <button className="btn small" type="submit" disabled={busy}>Сохранить</button>
          <button className="btn ghost small" type="button" onClick={() => setEditing(false)}>Отмена</button>
        </form>
      </li>
    )
  }

  return (
    <li>
      <span>
        {name}
        <span className="muted">
          {' · '}
          {result.sets_count ?? '—'}×{result.reps ?? '—'}
          {result.weight_kg != null ? ` · ${result.weight_kg} кг` : ''}
        </span>
      </span>
      <span className="row">
        <button className="btn ghost small" disabled={busy} onClick={() => setEditing(true)}>Изменить</button>
        <button className="btn danger" disabled={busy} onClick={() => run(() => deleteResult(result.id))}>✕</button>
      </span>
    </li>
  )
}
