import { useCallback, useEffect, useMemo, useState } from 'react'

import { BlockRow, SessionCard, type Runner } from '../WorkoutRows'
import { ExercisePicker } from '../components/ExercisePicker'
import {
  StoreError,
  createBlock,
  createDay,
  createMicrocycle,
  createSession,
  cycleTree,
  deleteCycleRun,
  deleteDay,
  deleteMicrocycle,
  getOrCreateActiveRun,
  getSetting,
  listCycleRuns,
  listRunCompletions,
  setBlockCompletion,
  setSetting,
  startNewCycleRun,
  updateDay,
} from '../store'
import type {
  CycleRun,
  CycleTree,
  CycleViewMode,
  DayWithRelations,
  Exercise,
  ExerciseBlock,
  MicrocycleWithDays,
} from '../types'

const DAYS_OF_WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const MODE_STORAGE_KEY = 'srcgym-cycle-view-mode'

function readStoredMode(): CycleViewMode {
  try {
    const raw = localStorage.getItem(MODE_STORAGE_KEY)
    return raw === 'advanced' ? 'advanced' : 'simple'
  } catch {
    return 'simple'
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof StoreError || err instanceof Error) return err.message
  return 'Неизвестная ошибка'
}

function formatBlockPrescription(block: ExerciseBlock): string | null {
  const parts: string[] = []
  if (block.sets_count != null && block.reps != null) {
    parts.push(`${block.sets_count} × ${block.reps}`)
  } else if (block.sets_count != null) {
    parts.push(`${block.sets_count} подх.`)
  } else if (block.reps != null) {
    parts.push(`${block.reps} повт.`)
  }
  if (block.weight_kg != null) parts.push(`${block.weight_kg} кг`)
  if (block.percent != null) parts.push(`${block.percent}%`)
  return parts.length > 0 ? parts.join(' · ') : null
}

function formatDayProgress(done: number, total: number): string {
  const mod100 = total % 100
  const mod10 = total % 10
  const word = mod10 === 1 && mod100 !== 11 ? 'упражнения' : 'упражнений'
  return `${done} из ${total} ${word} выполнено`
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
  const [mode, setMode] = useState<CycleViewMode>(readStoredMode)
  const [runs, setRuns] = useState<CycleRun[]>([])
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
  const [completedBlockIds, setCompletedBlockIds] = useState<Set<number>>(new Set())
  const [editMode, setEditMode] = useState(false)
  const [editModeInitialized, setEditModeInitialized] = useState(false)

  const exerciseById = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises],
  )

  useEffect(() => {
    void getSetting<CycleViewMode>('cycle_view_mode', readStoredMode()).then((saved) => {
      if (saved === 'simple' || saved === 'advanced') {
        setMode(saved)
        try {
          localStorage.setItem(MODE_STORAGE_KEY, saved)
        } catch {
          // ignore storage errors
        }
      }
    })
  }, [])

  const handleModeChange = (nextMode: CycleViewMode) => {
    setMode(nextMode)
    try {
      localStorage.setItem(MODE_STORAGE_KEY, nextMode)
    } catch {
      // ignore
    }
    void setSetting('cycle_view_mode', nextMode).catch(() => undefined)
  }

  const loadCompletions = useCallback(async (runId: number | null) => {
    if (runId == null) {
      setCompletedBlockIds(new Set())
      return
    }
    const list = await listRunCompletions(runId)
    setCompletedBlockIds(new Set(list.filter((c) => c.completed).map((c) => c.exercise_block_id)))
  }, [])

  const reload = useCallback(
    async (ensureRun = mode === 'advanced', preferRunId?: number | null) => {
      const data = await cycleTree(cycleId)
      setTree(data)

      if (!editModeInitialized) {
        const hasBlocks = data.microcycles.some((m) =>
          m.training_days.some((d) => d.exercise_blocks.length > 0),
        )
        setEditMode(!hasBlocks)
        setEditModeInitialized(true)
      }

      let cycleRuns = await listCycleRuns(cycleId)
      if (ensureRun && !cycleRuns.some((r) => r.is_active)) {
        await getOrCreateActiveRun(cycleId)
        cycleRuns = await listCycleRuns(cycleId)
      }
      setRuns(cycleRuns)

      const activeRun = cycleRuns.find((r) => r.is_active) ?? cycleRuns[0] ?? null
      const targetId =
        preferRunId !== undefined
          ? preferRunId
          : selectedRunId && cycleRuns.some((r) => r.id === selectedRunId)
            ? selectedRunId
            : activeRun?.id ?? null
      setSelectedRunId(targetId)
      await loadCompletions(targetId)
    },
    [cycleId, mode, editModeInitialized, selectedRunId, loadCompletions],
  )

  useEffect(() => {
    onError(null)
    reload(mode === 'advanced')
      .catch((err) => onError(errorMessage(err)))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleId, mode])

  const handleSelectRun = async (runId: number) => {
    setSelectedRunId(runId)
    try {
      await loadCompletions(runId)
    } catch (err) {
      onError(errorMessage(err))
    }
  }

  const run: Runner = (fn) => {
    if (busy) return
    setBusy(true)
    onError(null)
    fn()
      .then(() => reload(mode === 'advanced'))
      .then(() => onChanged())
      .catch((err) => onError(errorMessage(err)))
      .finally(() => setBusy(false))
  }

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? null,
    [runs, selectedRunId],
  )
  const activeRun = useMemo(
    () => runs.find((r) => r.is_active) ?? null,
    [runs],
  )

  const handleToggleBlock = async (dayId: number, blockId: number) => {
    if (busy) return
    onError(null)
    let targetRun = selectedRun
    if (!targetRun) {
      targetRun = await getOrCreateActiveRun(cycleId)
      setRuns(await listCycleRuns(cycleId))
      setSelectedRunId(targetRun.id)
    }
    if (!targetRun.is_active) return

    const currentlyDone = completedBlockIds.has(blockId)
    const nextDone = !currentlyDone
    setCompletedBlockIds((prev) => {
      const next = new Set(prev)
      if (nextDone) next.add(blockId)
      else next.delete(blockId)
      return next
    })
    try {
      await setBlockCompletion(targetRun.id, dayId, blockId, nextDone)
    } catch (err) {
      setCompletedBlockIds((prev) => {
        const next = new Set(prev)
        if (currentlyDone) next.add(blockId)
        else next.delete(blockId)
        return next
      })
      onError(errorMessage(err))
    }
  }

  const handleStartNewRun = async () => {
    if (busy) return
    const hasProgress = completedBlockIds.size > 0
    if (
      hasProgress &&
      !window.confirm(
        'Начать новое прохождение цикла? Предыдущие отметки выполнения и вся история тренировок сохранятся.',
      )
    ) {
      return
    }
    setBusy(true)
    onError(null)
    try {
      const fresh = await startNewCycleRun(cycleId)
      await reload(true, fresh.id)
      await onChanged()
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteRun = async () => {
    if (busy || !selectedRun) return
    const suffix = selectedRun.is_active
      ? ' Текущим снова станет предыдущее прохождение, если оно есть.'
      : ''
    if (
      !window.confirm(
        `Удалить прохождение #${selectedRun.run_number}? Все отметки выполнения этого прохождения будут удалены. История тренировок сохранится.${suffix}`,
      )
    ) {
      return
    }
    setBusy(true)
    onError(null)
    try {
      await deleteCycleRun(selectedRun.id)
      await reload(mode === 'advanced')
      await onChanged()
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="header-row cycle-top-header">
        <button className="btn ghost small" onClick={onBack}>
          ← Циклы
        </button>
        <div className="mode-switch" role="tablist" aria-label="Режим просмотра цикла">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'simple'}
            className={`mode-switch-btn ${mode === 'simple' ? 'active' : ''}`}
            onClick={() => handleModeChange('simple')}
          >
            Простой
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'advanced'}
            className={`mode-switch-btn ${mode === 'advanced' ? 'active' : ''}`}
            onClick={() => handleModeChange('advanced')}
          >
            Продвинутый
          </button>
        </div>
      </div>

      {loading ? (
        <div className="empty">Загрузка цикла…</div>
      ) : !tree ? (
        <div className="card empty">Цикл не найден.</div>
      ) : mode === 'simple' ? (
        <SimpleCycleView
          tree={tree}
          exerciseById={exerciseById}
          onSwitchToAdvanced={() => handleModeChange('advanced')}
        />
      ) : (
        <AdvancedCycleView
          tree={tree}
          exercises={exercises}
          exerciseById={exerciseById}
          runs={runs}
          selectedRun={selectedRun}
          activeRun={activeRun}
          completedBlockIds={completedBlockIds}
          editMode={editMode}
          busy={busy}
          run={run}
          onToggleEditMode={() => setEditMode((v) => !v)}
          onSelectRun={handleSelectRun}
          onStartNewRun={handleStartNewRun}
          onDeleteRun={handleDeleteRun}
          onToggleBlock={handleToggleBlock}
          onError={onError}
        />
      )}
    </>
  )
}

// ---------- Mode 1: Simple (minimalist read-only plan overview) ----------

function SimpleCycleView({
  tree,
  exerciseById,
  onSwitchToAdvanced,
}: {
  tree: CycleTree
  exerciseById: Map<number, Exercise>
  onSwitchToAdvanced: () => void
}) {
  const [showHidden, setShowHidden] = useState(false)
  const hiddenCount = tree.microcycles.reduce(
    (sum, m) => sum + m.training_days.filter((d) => d.is_hidden).length,
    0,
  )

  return (
    <>
      <div className="card simple-cycle-header">
        <div>
          <h1 className="cycle-title">{tree.name}</h1>
          <div className="muted">
            Простой режим · {tree.microcycles.length} микроцикл.
          </div>
        </div>
        {hiddenCount > 0 && (
          <button
            className="btn ghost small"
            onClick={() => setShowHidden((v) => !v)}
          >
            {showHidden ? 'Скрыть скрытые дни' : `Показать скрытые (${hiddenCount})`}
          </button>
        )}
      </div>

      {tree.microcycles.length === 0 ? (
        <div className="card empty">
          В цикле ещё нет микроциклов.{' '}
          <button className="linklike" onClick={onSwitchToAdvanced}>
            Настроить в продвинутом режиме →
          </button>
        </div>
      ) : (
        tree.microcycles.map((micro) => {
          const days = showHidden
            ? micro.training_days
            : micro.training_days.filter((d) => !d.is_hidden)
          return (
            <section key={micro.id} className="card simple-micro-card">
              <div className="simple-micro-head">
                <span>Микроцикл {micro.number}</span>
                <span className="muted">{days.length} дн.</span>
              </div>

              {days.length === 0 ? (
                <div className="empty">Нет активных тренировочных дней.</div>
              ) : (
                <div className="simple-days-stack">
                  {days.map((day) => (
                    <div key={day.id} className="simple-day-card">
                      <div className="simple-day-head">
                        <span className="simple-day-title">
                          {day.day_of_week}
                          {day.is_hidden && <span className="muted"> (скрыт)</span>}
                        </span>
                        <span className="muted">{day.exercise_blocks.length} упр.</span>
                      </div>

                      {day.exercise_blocks.length === 0 ? (
                        <div className="empty">Упражнений нет.</div>
                      ) : (
                        <ul className="simple-exercise-list">
                          {day.exercise_blocks.map((block) => {
                            const ex = exerciseById.get(block.exercise_id)
                            const name = ex?.name ?? `Упражнение #${block.exercise_id}`
                            const prescription = formatBlockPrescription(block)
                            return (
                              <li key={block.id} className="simple-exercise-item">
                                <div className="simple-exercise-info">
                                  <span className="simple-exercise-name">{name}</span>
                                  {prescription && (
                                    <span className="simple-exercise-meta">{prescription}</span>
                                  )}
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )
        })
      )}
    </>
  )
}

// ---------- Mode 2: Advanced (interactive workout tracking + cycle runs + builder) ----------

function AdvancedCycleView({
  tree,
  exercises,
  exerciseById,
  runs,
  selectedRun,
  activeRun,
  completedBlockIds,
  editMode,
  busy,
  run,
  onToggleEditMode,
  onSelectRun,
  onStartNewRun,
  onDeleteRun,
  onToggleBlock,
  onError,
}: {
  tree: CycleTree
  exercises: Exercise[]
  exerciseById: Map<number, Exercise>
  runs: CycleRun[]
  selectedRun: CycleRun | null
  activeRun: CycleRun | null
  completedBlockIds: Set<number>
  editMode: boolean
  busy: boolean
  run: Runner
  onToggleEditMode: () => void
  onSelectRun: (runId: number) => void
  onStartNewRun: () => void
  onDeleteRun: () => void
  onToggleBlock: (dayId: number, blockId: number) => void
  onError: (message: string | null) => void
}) {
  const [nextNumber, setNextNumber] = useState('1')

  const freeNumbers = useMemo(() => {
    const used = new Set(tree.microcycles.map((m) => m.number))
    return Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => !used.has(n))
  }, [tree.microcycles])

  useEffect(() => {
    if (freeNumbers.length > 0 && !freeNumbers.includes(Number(nextNumber))) {
      setNextNumber(String(freeNumbers[0]))
    }
  }, [freeNumbers, nextNumber])

  const handleAddMicrocycle = (e: React.FormEvent) => {
    e.preventDefault()
    const number = Number(nextNumber)
    if (!Number.isInteger(number) || number < 1 || number > 12) return
    run(() => createMicrocycle(tree.id, number))
  }

  const allVisibleBlocks = tree.microcycles.flatMap((m) =>
    m.training_days.filter((d) => !d.is_hidden).flatMap((d) => d.exercise_blocks),
  )
  const totalCycleBlocks = allVisibleBlocks.length
  const totalCycleDone = allVisibleBlocks.filter((b) => completedBlockIds.has(b.id)).length
  const cyclePct = totalCycleBlocks > 0 ? Math.round((totalCycleDone / totalCycleBlocks) * 100) : 0
  const viewingArchive = selectedRun !== null && !selectedRun.is_active

  return (
    <>
      <div className="card adv-cycle-header">
        <div className="card-head">
          <div>
            <h1 className="cycle-title">{tree.name}</h1>
            <div className="muted">
              Продвинутый режим
              {selectedRun && ` · Прохождение #${selectedRun.run_number}`}
              {selectedRun && ` (с ${selectedRun.started_at.slice(0, 10)})`}
            </div>
          </div>
          <button
            type="button"
            className={`btn small ${editMode ? '' : 'ghost'}`}
            onClick={onToggleEditMode}
          >
            {editMode ? 'Готово' : 'Редактировать'}
          </button>
        </div>

        {totalCycleBlocks > 0 && (
          <div className="progress-block" style={{ marginTop: 12 }}>
            <div className="progress-label-row">
              <span className="muted">Общий прогресс цикла</span>
              <span className="progress-count">
                {formatDayProgress(totalCycleDone, totalCycleBlocks)} ({cyclePct}%)
              </span>
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill ${totalCycleDone === totalCycleBlocks ? 'complete' : ''}`}
                style={{ width: `${cyclePct}%` }}
              />
            </div>
          </div>
        )}

        <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <div className="row">
            <button
              type="button"
              className="btn secondary small"
              disabled={busy}
              onClick={onStartNewRun}
            >
              Начать новое прохождение
            </button>
            {selectedRun && (
              <button
                type="button"
                className="btn danger small"
                disabled={busy}
                onClick={onDeleteRun}
              >
                Удалить прохождение
              </button>
            )}
            {runs.length > 1 && selectedRun && (
              <select
                className="input run-select"
                value={selectedRun.id}
                onChange={(e) => onSelectRun(Number(e.target.value))}
                aria-label="Выбрать прохождение цикла"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    Прохождение #{r.run_number}
                    {r.is_active ? ' (текущее)' : ` · ${r.started_at.slice(0, 10)}`}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {viewingArchive && activeRun && (
          <div className="banner info row" style={{ marginTop: 10, marginBottom: 0, justifyContent: 'space-between' }}>
            <span>Архивное прохождение #{selectedRun.run_number} (только просмотр).</span>
            <button className="btn small" onClick={() => onSelectRun(activeRun.id)}>
              К текущему (#{activeRun.run_number})
            </button>
          </div>
        )}
      </div>

      {editMode && (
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
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button className="btn secondary" type="submit" disabled={busy || freeNumbers.length === 0}>
                Добавить
              </button>
            </div>
          </form>
        </div>
      )}

      {tree.microcycles.length === 0 ? (
        <div className="card empty">
          В цикле ещё нет микроциклов.{' '}
          {!editMode && (
            <button className="linklike" onClick={onToggleEditMode}>
              Добавить микроцикл →
            </button>
          )}
        </div>
      ) : (
        tree.microcycles.map((micro) => (
          <AdvancedMicrocycleCard
            key={micro.id}
            microcycle={micro}
            exercises={exercises}
            exerciseById={exerciseById}
            completedBlockIds={completedBlockIds}
            isReadOnlyRun={viewingArchive}
            editMode={editMode}
            run={run}
            busy={busy}
            onToggleBlock={onToggleBlock}
            onError={onError}
          />
        ))
      )}
    </>
  )
}

function AdvancedMicrocycleCard({
  microcycle,
  exercises,
  exerciseById,
  completedBlockIds,
  isReadOnlyRun,
  editMode,
  run,
  busy,
  onToggleBlock,
  onError,
}: {
  microcycle: MicrocycleWithDays
  exercises: Exercise[]
  exerciseById: Map<number, Exercise>
  completedBlockIds: Set<number>
  isReadOnlyRun: boolean
  editMode: boolean
  run: Runner
  busy: boolean
  onToggleBlock: (dayId: number, blockId: number) => void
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

  const totalSessions = microcycle.training_days.reduce(
    (n, d) => n + d.sessions.filter((s) => s.is_completed).length,
    0,
  )

  return (
    <div className="card">
      <div className="card-head">
        <span>
          Микроцикл {microcycle.number}
          <span className="muted">
            {' '}
            · {microcycle.training_days.length} дн. · {totalSessions} тр.
          </span>
        </span>
        {editMode && (
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Удалить микроцикл ${microcycle.number} со всеми днями и тренировками?`))
                return
              run(() => deleteMicrocycle(microcycle.id))
            }}
          >
            Удалить
          </button>
        )}
      </div>

      {microcycle.training_days.map((trainingDay) => (
        <AdvancedDayCard
          key={trainingDay.id}
          day={trainingDay}
          exercises={exercises}
          exerciseById={exerciseById}
          completedBlockIds={completedBlockIds}
          isReadOnlyRun={isReadOnlyRun}
          editMode={editMode}
          run={run}
          busy={busy}
          onToggleBlock={onToggleBlock}
          onError={onError}
        />
      ))}

      {editMode && (
        <form onSubmit={handleAddDay} style={{ marginTop: 10 }}>
          <div className="row">
            <select
              className="input narrow"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              disabled={freeDays.length === 0}
            >
              {freeDays.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button className="btn secondary small" type="submit" disabled={busy || !day}>
              Добавить день
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function AdvancedDayCard({
  day,
  exercises,
  exerciseById,
  completedBlockIds,
  isReadOnlyRun,
  editMode,
  run,
  busy,
  onToggleBlock,
  onError,
}: {
  day: DayWithRelations
  exercises: Exercise[]
  exerciseById: Map<number, Exercise>
  completedBlockIds: Set<number>
  isReadOnlyRun: boolean
  editMode: boolean
  run: Runner
  busy: boolean
  onToggleBlock: (dayId: number, blockId: number) => void
  onError: (message: string | null) => void
}) {
  const [exerciseId, setExerciseId] = useState<number | null>(null)
  const [setsCount, setSetsCount] = useState('3')
  const [reps, setReps] = useState('8')
  const [weight, setWeight] = useState('')
  const [percent, setPercent] = useState('')
  const [showSessions, setShowSessions] = useState(day.sessions.length > 0)

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault()
    if (!exerciseId) {
      onError('Выберите упражнение')
      return
    }
    run(() =>
      createBlock(day.id, {
        exercise_id: exerciseId,
        sets_count: Number(setsCount) || null,
        reps: Number(reps) || null,
        weight_kg: weight ? Number(weight) : null,
        percent: percent ? Number(percent) : null,
      }),
    )
    setExerciseId(null)
  }

  const totalBlocks = day.exercise_blocks.length
  const doneBlocks = day.exercise_blocks.filter((b) => completedBlockIds.has(b.id)).length
  const dayPct = totalBlocks > 0 ? Math.round((doneBlocks / totalBlocks) * 100) : 0
  const completedSessions = day.sessions.filter((s) => s.is_completed).length

  return (
    <div className="nested adv-day-card">
      <div className="sub-head">
        <span>
          {day.day_of_week} {day.is_hidden && <span className="muted">(скрыт)</span>}
        </span>
        <span className="row">
          {totalBlocks > 0 && doneBlocks === totalBlocks && <span className="badge ok">Готово ✓</span>}
          {editMode && (
            <>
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
                  if (!window.confirm(`Удалить день ${day.day_of_week} вместе с упражнениями и тренировками?`))
                    return
                  run(() => deleteDay(day.id))
                }}
              >
                Удалить
              </button>
            </>
          )}
        </span>
      </div>

      {totalBlocks > 0 && (
        <div className="progress-block">
          <div className="progress-label-row">
            <span className="progress-count">{formatDayProgress(doneBlocks, totalBlocks)}</span>
            <span className="muted">{dayPct}%</span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${doneBlocks === totalBlocks ? 'complete' : ''}`}
              style={{ width: `${dayPct}%` }}
            />
          </div>
        </div>
      )}

      {totalBlocks === 0 ? (
        <div className="empty">Упражнений нет.</div>
      ) : (
        <ul className="adv-exercise-list">
          {day.exercise_blocks.map((block) => {
            const ex = exerciseById.get(block.exercise_id)
            const name = ex?.name ?? `Упражнение #${block.exercise_id}`
            if (editMode) {
              return (
                <BlockRow
                  key={block.id}
                  block={block}
                  name={name}
                  run={run}
                  busy={busy}
                />
              )
            }
            const isDone = completedBlockIds.has(block.id)
            const prescription = formatBlockPrescription(block)
            return (
              <li key={block.id} className={`adv-exercise-item ${isDone ? 'done' : ''}`}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isDone}
                  aria-label={`Отметить выполнение: ${name}`}
                  className={`check-btn ${isDone ? 'checked' : ''}`}
                  disabled={isReadOnlyRun || busy}
                  onClick={() => onToggleBlock(day.id, block.id)}
                >
                  {isDone ? '✓' : ''}
                </button>
                <div
                  className="adv-exercise-body"
                  onClick={() => !isReadOnlyRun && !busy && onToggleBlock(day.id, block.id)}
                >
                  <span className="adv-exercise-name">{name}</span>
                  {prescription && <span className="adv-exercise-meta">{prescription}</span>}
                </div>
                {isDone && <span className="badge ok adv-done-badge">выполнено</span>}
              </li>
            )
          })}
        </ul>
      )}

      {editMode && (
        <form onSubmit={handleAddBlock} style={{ marginTop: 10 }}>
          <div className="row">
            <ExercisePicker exercises={exercises} value={exerciseId} onChange={setExerciseId} />
            <input
              className="input narrow"
              value={setsCount}
              onChange={(e) => setSetsCount(e.target.value)}
              placeholder="Подх."
              inputMode="numeric"
            />
            <input
              className="input narrow"
              value={reps}
              onChange={(e) => setReps(e.target.value)}
              placeholder="Повт."
              inputMode="numeric"
            />
            <input
              className="input narrow"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="Кг"
              inputMode="decimal"
            />
            <input
              className="input narrow"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
              placeholder="%"
              inputMode="decimal"
            />
            <button className="btn secondary small" type="submit" disabled={busy}>
              +
            </button>
          </div>
        </form>
      )}

      <div className="day-sessions-section">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setShowSessions((v) => !v)}
          >
            {showSessions ? '▾' : '▸'} Тренировки и результаты ({day.sessions.length})
            {completedSessions > 0 && <span className="badge ok">{completedSessions}</span>}
          </button>
          <div className="row">
            <button
              className="btn small"
              disabled={busy}
              onClick={() => {
                setShowSessions(true)
                run(() => createSession(day.id, true))
              }}
            >
              Отметить тренировку
            </button>
            <button
              className="btn ghost small"
              disabled={busy}
              onClick={() => {
                setShowSessions(true)
                run(() => createSession(day.id, false))
              }}
            >
              + Запланировать
            </button>
          </div>
        </div>

        {showSessions &&
          day.sessions.map((trainingSession) => (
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
    </div>
  )
}
