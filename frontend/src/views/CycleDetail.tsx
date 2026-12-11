import { useCallback, useEffect, useMemo, useState } from 'react'

import { BlockRow, SessionCard, type Runner } from '../WorkoutRows'
import {
  StoreError,
  createBlock,
  createDay,
  createMicrocycle,
  createSession,
  cycleTree,
  deleteDay,
  deleteMicrocycle,
  updateDay,
} from '../store'
import type { CycleTree, Exercise, MicrocycleWithDays, TrainingDay } from '../types'

const DAYS_OF_WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

function errorMessage(err: unknown): string {
  if (err instanceof StoreError || err instanceof Error) return err.message
  return 'Неизвестная ошибка'
}

export function CycleDetail({
  cycleId,
  exercises,
  onBack,
  onChanged,
  onError,
}: {
  cycleId: number
  exercises: Exercise[]
  onBack: () => void
  onChanged: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const [tree, setTree] = useState<CycleTree | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [nextNumber, setNextNumber] = useState('1')

  const reload = useCallback(async () => {
    const data = await cycleTree(cycleId)
    setTree(data)
  }, [cycleId])

  useEffect(() => {
    onError(null)
    reload()
      .catch((err) => onError(errorMessage(err)))
      .finally(() => setLoading(false))
  }, [reload, onError])

  const run: Runner = (fn) => {
    if (busy) return
    setBusy(true)
    onError(null)
    fn()
      .then(() => reload())
      .then(() => onChanged())
      .catch((err) => onError(errorMessage(err)))
      .finally(() => setBusy(false))
  }

  const freeNumbers = useMemo(() => {
    const used = new Set((tree?.microcycles ?? []).map((m) => m.number))
    return Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => !used.has(n))
  }, [tree])

  const handleAddMicrocycle = (e: React.FormEvent) => {
    e.preventDefault()
    const number = Number(nextNumber)
    if (!Number.isInteger(number) || number < 1 || number > 12) return
    run(() => createMicrocycle(cycleId, number))
  }

  return (
    <>
      <div className="header-row">
        <button className="btn ghost small" onClick={onBack}>← Циклы</button>
        <span className="muted">{tree?.name ?? 'Загрузка…'}</span>
      </div>

      <div className="card">
        <form onSubmit={handleAddMicrocycle}>
          <div className="row">
            <span className="muted">Добавить микроцикл</span>
            <select
              className="input narrow"
              value={nextNumber}
              onChange={(e) => setNextNumber(e.target.value)}
              disabled={freeNumbers.length === 0}
            >
              {freeNumbers.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            <button className="btn secondary" type="submit" disabled={busy || freeNumbers.length === 0}>
              Добавить
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="empty">Загрузка цикла…</div>
      ) : tree && tree.microcycles.length === 0 ? (
        <div className="card empty">В цикле ещё нет микроциклов.</div>
      ) : (
        tree?.microcycles.map((micro) => (
          <MicrocycleCard
            key={micro.id}
            microcycle={micro}
            exercises={exercises}
            run={run}
            busy={busy}
            onError={onError}
          />
        ))
      )}
    </>
  )
}

function MicrocycleCard({
  microcycle,
  exercises,
  run,
  busy,
  onError,
}: {
  microcycle: MicrocycleWithDays
  exercises: Exercise[]
  run: Runner
  busy: boolean
  onError: (message: string | null) => void
}) {
  const freeDays = useMemo(() => {
    const used = new Set(microcycle.training_days.map((d) => d.day_of_week))
    return DAYS_OF_WEEK.filter((d) => !used.has(d))
  }, [microcycle.training_days])
  const [day, setDay] = useState(freeDays[0] ?? '')

  useEffect(() => {
    if (!freeDays.includes(day)) setDay(freeDays[0] ?? '')
  }, [day, freeDays])

  const handleAddDay = (e: React.FormEvent) => {
    e.preventDefault()
    if (!day) return
    run(() => createDay(microcycle.id, day))
  }

  const totalSessions = microcycle.training_days.reduce((n, d) => n + d.sessions.filter((s) => s.is_completed).length, 0)

  return (
    <div className="card">
      <div className="card-head">
        <span>
          Микроцикл {microcycle.number}
          <span className="muted"> · {microcycle.training_days.length} дн. · {totalSessions} тр.</span>
        </span>
        <button
          className="btn danger"
          disabled={busy}
          onClick={() => {
            if (!window.confirm(`Удалить микроцикл ${microcycle.number} со всеми днями и тренировками?`)) return
            run(() => deleteMicrocycle(microcycle.id))
          }}
        >
          Удалить
        </button>
      </div>

      {microcycle.training_days.map((trainingDay) => (
        <DayCard
          key={trainingDay.id}
          day={trainingDay}
          exercises={exercises}
          run={run}
          busy={busy}
          onError={onError}
        />
      ))}

      <form onSubmit={handleAddDay} style={{ marginTop: 10 }}>
        <div className="row">
          <select
            className="input narrow"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            disabled={freeDays.length === 0}
          >
            {freeDays.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <button className="btn secondary small" type="submit" disabled={busy || !day}>
            Добавить день
          </button>
        </div>
      </form>
    </div>
  )
}

function DayCard({
  day,
  exercises,
  run,
  busy,
  onError,
}: {
  day: TrainingDay & { exercise_blocks: import('../types').ExerciseBlock[]; sessions: import('../types').SessionWithResults[] }
  exercises: Exercise[]
  run: Runner
  busy: boolean
  onError: (message: string | null) => void
}) {
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises])
  const [exerciseId, setExerciseId] = useState('')
  const [setsCount, setSetsCount] = useState('3')
  const [reps, setReps] = useState('8')
  const [weight, setWeight] = useState('')
  const [percent, setPercent] = useState('')

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault()
    const exercise = Number(exerciseId)
    if (!exercise) {
      onError('Выберите упражнение')
      return
    }
    run(() =>
      createBlock(day.id, {
        exercise_id: exercise,
        sets_count: Number(setsCount) || null,
        reps: Number(reps) || null,
        weight_kg: weight ? Number(weight) : null,
        percent: percent ? Number(percent) : null,
      }),
    )
  }

  const completed = day.sessions.filter((s) => s.is_completed).length

  return (
    <div className="nested">
      <div className="sub-head">
        <span>
          {day.day_of_week} {day.is_hidden && <span className="muted">(скрыт)</span>}
        </span>
        <span className="row">
          <span className="badge ok">{completed} тр.</span>
          <button
            className="btn ghost small"
            disabled={busy}
            onClick={() => run(() => updateDay(day.id, { is_hidden: !day.is_hidden }))}
          >
            {day.is_hidden ? 'Показать' : 'Скрыть'}
          </button>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Удалить день ${day.day_of_week} вместе с упражнениями и тренировками?`)) return
              run(() => deleteDay(day.id))
            }}
          >
            Удалить
          </button>
        </span>
      </div>

      {day.exercise_blocks.length === 0 ? (
        <div className="empty">Упражнений нет.</div>
      ) : (
        <ul className="list">
          {day.exercise_blocks.map((block) => (
            <BlockRow
              key={block.id}
              block={block}
              name={names.get(block.exercise_id) ?? `Упражнение #${block.exercise_id}`}
              run={run}
              busy={busy}
            />
          ))}
        </ul>
      )}

      <form onSubmit={handleAddBlock} style={{ marginTop: 8 }}>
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
          <input className="input narrow" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="%" inputMode="decimal" />
          <button className="btn secondary small" type="submit" disabled={busy}>+</button>
        </div>
      </form>

      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn small" disabled={busy} onClick={() => run(() => createSession(day.id, true))}>
          Отметить тренировку
        </button>
        <button className="btn ghost small" disabled={busy} onClick={() => run(() => createSession(day.id, false))}>
          + Запланировать
        </button>
      </div>

      {day.sessions.map((trainingSession) => (
        <SessionCard
          key={trainingSession.id}
          session={trainingSession}
          exercises={exercises}
          run={run}
          busy={busy}
          onError={onError}
        />
      ))}
    </div>
  )
}
