/** Data-access layer over IndexedDB (Dexie).

Semantics mirror the legacy FastAPI backend:
- microcycle.number is unique within a cycle and must be 1..12
- training_day.day_of_week is unique within a microcycle
- deletes cascade down the hierarchy
- nested "tree" reads match backend response shapes
*/

import { db } from './db'
import { EXERCISE_CATALOG } from './data/exerciseCatalog'
import type {
  Cycle,
  CycleRun,
  CycleTree,
  DayWithRelations,
  Exercise,
  ExerciseBlock,
  ExerciseCompletion,
  ExerciseType,
  Microcycle,
  MicrocycleWithDays,
  SessionWithResults,
  TrainingDay,
  TrainingResult,
  TrainingSession,
} from './types'

export class StoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StoreError'
  }
}

const now = () => new Date().toISOString()

function requireId<T>(entity: T | undefined, what: string): T {
  if (entity === undefined) throw new StoreError(`${what} не найден`)
  return entity
}

// ---------- Exercises ----------

export interface ExerciseInput {
  name: string
  category?: string
  muscle?: string
  muscles_secondary?: string[]
  equipment?: string
  exercise_type: ExerciseType
}

function optionalText(value?: string): string | undefined {
  return value?.trim() || undefined
}

function normalizeExerciseInput(input: ExerciseInput): Omit<Exercise, 'id'> {
  const name = input.name.trim()
  if (!name) throw new StoreError('Название упражнения не может быть пустым')
  const muscles_secondary = input.muscles_secondary
    ?.map((muscle) => muscle.trim())
    .filter(Boolean)
  const timestamp = now()

  return {
    name,
    is_multi_joint: input.exercise_type === 'base',
    category: optionalText(input.category),
    muscle: optionalText(input.muscle),
    muscles_secondary: muscles_secondary?.length ? muscles_secondary : undefined,
    equipment: optionalText(input.equipment),
    exercise_type: input.exercise_type,
    builtin: false,
    created_at: timestamp,
    updated_at: timestamp,
  }
}

export async function listExercises(): Promise<Exercise[]> {
  return db.exercises.orderBy('name').toArray()
}

export async function createExercise(input: ExerciseInput): Promise<Exercise> {
  const id = await db.exercises.add(normalizeExerciseInput(input) as Exercise)
  return requireId(await db.exercises.get(id), 'Упражнение')
}

export async function updateExercise(
  id: number,
  patch: Partial<Pick<
    Exercise,
    | 'name'
    | 'category'
    | 'muscle'
    | 'muscles_secondary'
    | 'equipment'
    | 'exercise_type'
    | 'is_multi_joint'
  >>,
): Promise<Exercise> {
  const existing = requireId(await db.exercises.get(id), 'Упражнение')
  if (existing.builtin) throw new StoreError('Встроенные упражнения нельзя редактировать')
  const next = { ...existing, ...patch, updated_at: now() }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim()
    if (!trimmed) throw new StoreError('Название упражнения не может быть пустым')
    next.name = trimmed
  }
  if (patch.category !== undefined) next.category = optionalText(patch.category)
  if (patch.muscle !== undefined) next.muscle = optionalText(patch.muscle)
  if (patch.equipment !== undefined) next.equipment = optionalText(patch.equipment)
  if (patch.muscles_secondary !== undefined) {
    const muscles = patch.muscles_secondary.map((muscle) => muscle.trim()).filter(Boolean)
    next.muscles_secondary = muscles.length ? muscles : undefined
  }
  if (patch.exercise_type !== undefined) {
    next.is_multi_joint = patch.exercise_type === 'base'
  }
  await db.exercises.put(next)
  return next
}

export async function setExerciseHidden(id: number, hidden: boolean): Promise<void> {
  const exercise = requireId(await db.exercises.get(id), 'Упражнение')
  if (!exercise.builtin) throw new StoreError('Скрывать можно только встроенные упражнения')
  await db.exercises.update(id, { hidden, updated_at: now() })
}

export async function restoreExercise(id: number): Promise<void> {
  requireId(await db.exercises.get(id), 'Упражнение')
  await db.exercises.update(id, {
    hidden: false,
    archived: false,
    updated_at: now(),
  })
}

/** Unused custom entries are deleted; referenced entries are archived in place. */
export async function deleteExercise(id: number): Promise<'deleted' | 'archived'> {
  return db.transaction('rw', [db.exercises, db.exercise_blocks, db.training_results], async () => {
    const exercise = requireId(await db.exercises.get(id), 'Упражнение')
    if (exercise.builtin) throw new StoreError('Встроенные упражнения нельзя удалить')

    const [blocks, results] = await Promise.all([
      db.exercise_blocks.where('exercise_id').equals(id).count(),
      db.training_results.where('exercise_id').equals(id).count(),
    ])
    if (blocks > 0 || results > 0) {
      await db.exercises.update(id, {
        hidden: true,
        archived: true,
        updated_at: now(),
      })
      return 'archived'
    }

    await db.exercises.delete(id)
    return 'deleted'
  })
}

/** Seed the built-in catalog once. User exercises are never touched;
 * re-running is a no-op thanks to the settings flag. */
export async function ensureExerciseCatalog(): Promise<void> {
  const seeded = await getSetting('catalog_seed_v2', false)
  const existing = new Set(
    (await db.exercises.toArray()).map((x) => `${x.category ?? ''}|${x.name}`),
  )
  if (!seeded) {
    const rows = EXERCISE_CATALOG.filter(
      (c) => !existing.has(`${c.category}|${c.name}`),
    ).map((c) => ({
      name: c.name,
      is_multi_joint: c.type === 'base',
      category: c.category,
      muscle: c.category,
      muscles_secondary: c.secondary,
      equipment: c.equipment,
      exercise_type: c.type ?? 'other',
      builtin: true,
      created_at: now(),
      updated_at: now(),
    }))
    if (rows.length) await db.exercises.bulkAdd(rows as never)
    await setSetting('catalog_seed_v2', true)
  }
}

// ---------- Cycles ----------

export async function listCycles(): Promise<Cycle[]> {
  return db.cycles.orderBy('created_at').reverse().toArray()
}

export async function createCycle(name: string): Promise<Cycle> {
  const trimmed = name.trim()
  if (!trimmed) throw new StoreError('Название цикла не может быть пустым')
  const id = await db.cycles.add({
    name: trimmed,
    pct_protocol: 'none',
    pct_correction: null,
    created_at: now(),
    updated_at: now(),
  } as unknown as Cycle)
  return requireId(await db.cycles.get(id), 'Цикл')
}

export async function updateCycle(
  id: number,
  patch: Partial<Pick<Cycle, 'name' | 'pct_protocol' | 'pct_correction'>>,
): Promise<Cycle> {
  const existing = requireId(await db.cycles.get(id), 'Цикл')
  const next = { ...existing, ...patch, updated_at: now() }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim()
    if (!trimmed) throw new StoreError('Название цикла не может быть пустым')
    next.name = trimmed
  }
  await db.cycles.put(next)
  return next
}

export async function deleteCycle(id: number): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.cycles,
      db.microcycles,
      db.training_days,
      db.exercise_blocks,
      db.training_sessions,
      db.training_results,
      db.cycle_runs,
      db.exercise_completions,
    ],
    async () => {
      const microcycles = await db.microcycles.where('cycle_id').equals(id).toArray()
      const microIds = microcycles.map((m) => m.id)
      const days = microIds.length
        ? await db.training_days.where('microcycle_id').anyOf(microIds).toArray()
        : []
      const dayIds = days.map((d) => d.id)
      if (dayIds.length) {
        await db.exercise_blocks.where('training_day_id').anyOf(dayIds).delete()
        await db.exercise_completions.where('training_day_id').anyOf(dayIds).delete()
        const sessions = await db.training_sessions.where('training_day_id').anyOf(dayIds).toArray()
        const sessionIds = sessions.map((s) => s.id)
        if (sessionIds.length) {
          await db.training_results.where('session_id').anyOf(sessionIds).delete()
        }
        await db.training_sessions.where('training_day_id').anyOf(dayIds).delete()
        await db.training_days.where('microcycle_id').anyOf(microIds).delete()
      }
      const runs = await db.cycle_runs.where('cycle_id').equals(id).toArray()
      const runIds = runs.map((r) => r.id)
      if (runIds.length) {
        await db.exercise_completions.where('run_id').anyOf(runIds).delete()
        await db.cycle_runs.where('cycle_id').equals(id).delete()
      }
      await db.microcycles.where('cycle_id').equals(id).delete()
      await db.cycles.delete(id)
    },
  )
}

// ---------- Microcycles ----------

export async function createMicrocycle(cycleId: number, number: number): Promise<Microcycle> {
  if (!Number.isInteger(number) || number < 1 || number > 12) {
    throw new StoreError('Номер микроцикла должен быть от 1 до 12')
  }
  await requireId(await db.cycles.get(cycleId), 'Цикл')
  const dup = await db.microcycles.where('[cycle_id+number]').equals([cycleId, number]).first()
  if (dup) throw new StoreError(`Микроцикл ${number} уже существует в этом цикле`)
  const id = await db.microcycles.add({
    cycle_id: cycleId,
    number,
    created_at: now(),
    updated_at: now(),
  } as unknown as Microcycle)
  return requireId(await db.microcycles.get(id), 'Микроцикл')
}

export async function deleteMicrocycle(id: number): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.microcycles,
      db.training_days,
      db.exercise_blocks,
      db.training_sessions,
      db.training_results,
      db.exercise_completions,
    ],
    async () => {
      const days = await db.training_days.where('microcycle_id').equals(id).toArray()
      const dayIds = days.map((d) => d.id)
      if (dayIds.length) {
        await db.exercise_blocks.where('training_day_id').anyOf(dayIds).delete()
        await db.exercise_completions.where('training_day_id').anyOf(dayIds).delete()
        const sessions = await db.training_sessions.where('training_day_id').anyOf(dayIds).toArray()
        const sessionIds = sessions.map((s) => s.id)
        if (sessionIds.length) {
          await db.training_results.where('session_id').anyOf(sessionIds).delete()
        }
        await db.training_sessions.where('training_day_id').anyOf(dayIds).delete()
        await db.training_days.where('microcycle_id').equals(id).delete()
      }
      await db.microcycles.delete(id)
    },
  )
}

// ---------- Training days ----------

export async function createDay(microcycleId: number, day_of_week: string): Promise<TrainingDay> {
  const trimmed = day_of_week.trim()
  if (!trimmed) throw new StoreError('День недели не может быть пустым')
  await requireId(await db.microcycles.get(microcycleId), 'Микроцикл')
  const dup = await db.training_days
    .where('[microcycle_id+day_of_week]')
    .equals([microcycleId, trimmed])
    .first()
  if (dup) throw new StoreError(`День «${trimmed}» уже есть в этом микроцикле`)
  const id = await db.training_days.add({
    microcycle_id: microcycleId,
    day_of_week: trimmed,
    is_hidden: false,
    created_at: now(),
    updated_at: now(),
  } as unknown as TrainingDay)
  return requireId(await db.training_days.get(id), 'День')
}

export async function updateDay(
  id: number,
  patch: Partial<Pick<TrainingDay, 'day_of_week' | 'is_hidden'>>,
): Promise<TrainingDay> {
  const existing = requireId(await db.training_days.get(id), 'День')
  const next = { ...existing, ...patch, updated_at: now() }
  await db.training_days.put(next)
  return next
}

export async function deleteDay(id: number): Promise<void> {
  await db.transaction(
    'rw',
    [db.training_days, db.exercise_blocks, db.training_sessions, db.training_results, db.exercise_completions],
    async () => {
      await db.exercise_blocks.where('training_day_id').equals(id).delete()
      await db.exercise_completions.where('training_day_id').equals(id).delete()
      const sessions = await db.training_sessions.where('training_day_id').equals(id).toArray()
      const sessionIds = sessions.map((s) => s.id)
      if (sessionIds.length) {
        await db.training_results.where('session_id').anyOf(sessionIds).delete()
      }
      await db.training_sessions.where('training_day_id').equals(id).delete()
      await db.training_days.delete(id)
    },
  )
}

// ---------- Exercise blocks (planned work) ----------

export interface BlockInput {
  exercise_id: number
  sets_count?: number | null
  reps?: number | null
  weight_kg?: number | null
  percent?: number | null
}

export async function createBlock(dayId: number, input: BlockInput): Promise<ExerciseBlock> {
  await requireId(await db.training_days.get(dayId), 'День')
  await requireId(await db.exercises.get(input.exercise_id), 'Упражнение')
  const id = await db.exercise_blocks.add({
    training_day_id: dayId,
    exercise_id: input.exercise_id,
    weight_kg: input.weight_kg ?? null,
    reps: input.reps ?? null,
    sets_count: input.sets_count ?? null,
    percent: input.percent ?? null,
    created_at: now(),
    updated_at: now(),
  } as unknown as ExerciseBlock)
  return requireId(await db.exercise_blocks.get(id), 'Блок')
}

export type BlockPatch = Partial<Omit<BlockInput, 'exercise_id'>> & { exercise_id?: number }

export async function updateBlock(id: number, patch: BlockPatch): Promise<ExerciseBlock> {
  const existing = requireId(await db.exercise_blocks.get(id), 'Блок')
  const next = { ...existing, ...patch, updated_at: now() }
  await db.exercise_blocks.put(next)
  return next
}

export async function deleteBlock(id: number): Promise<void> {
  await db.transaction('rw', [db.exercise_blocks, db.exercise_completions], async () => {
    await db.exercise_completions.where('exercise_block_id').equals(id).delete()
    await db.exercise_blocks.delete(id)
  })
}

// ---------- Sessions & results ----------

export async function createSession(
  dayId: number,
  is_completed = false,
): Promise<TrainingSession> {
  await requireId(await db.training_days.get(dayId), 'День')
  const id = await db.training_sessions.add({
    training_day_id: dayId,
    is_completed,
    completed_at: is_completed ? now() : null,
    created_at: now(),
    updated_at: now(),
  } as unknown as TrainingSession)
  return requireId(await db.training_sessions.get(id), 'Тренировка')
}

export async function updateSession(id: number, is_completed: boolean): Promise<TrainingSession> {
  const existing = requireId(await db.training_sessions.get(id), 'Тренировка')
  const next: TrainingSession = {
    ...existing,
    is_completed,
    completed_at: is_completed ? existing.completed_at ?? now() : null,
    updated_at: now(),
  }
  await db.training_sessions.put(next)
  return next
}

export async function deleteSession(id: number): Promise<void> {
  await db.transaction('rw', [db.training_sessions, db.training_results], async () => {
    await db.training_results.where('session_id').equals(id).delete()
    await db.training_sessions.delete(id)
  })
}

export interface ResultInput {
  exercise_id: number
  sets_count?: number | null
  reps?: number | null
  weight_kg?: number | null
}

export async function createResult(sessionId: number, input: ResultInput): Promise<TrainingResult> {
  await requireId(await db.training_sessions.get(sessionId), 'Тренировка')
  await requireId(await db.exercises.get(input.exercise_id), 'Упражнение')
  const id = await db.training_results.add({
    session_id: sessionId,
    exercise_id: input.exercise_id,
    weight_kg: input.weight_kg ?? null,
    reps: input.reps ?? null,
    sets_count: input.sets_count ?? null,
    created_at: now(),
    updated_at: now(),
  } as unknown as TrainingResult)
  return requireId(await db.training_results.get(id), 'Результат')
}

export type ResultPatch = Partial<Omit<ResultInput, 'exercise_id'>> & { exercise_id?: number }

export async function updateResult(id: number, patch: ResultPatch): Promise<TrainingResult> {
  const existing = requireId(await db.training_results.get(id), 'Результат')
  const next = { ...existing, ...patch, updated_at: now() }
  await db.training_results.put(next)
  return next
}

export async function deleteResult(id: number): Promise<void> {
  await db.training_results.delete(id)
}

// ---------- Tree reads (nested, like backend /tree) ----------

export async function cycleTree(cycleId: number): Promise<CycleTree> {
  const cycle = requireId(await db.cycles.get(cycleId), 'Цикл')
  const microcycles = await db.microcycles.where('cycle_id').equals(cycleId).sortBy('number')
  const tree: CycleTree = { ...cycle, microcycles: [] }
  for (const micro of microcycles) {
    tree.microcycles.push(await microcycleTree(micro))
  }
  return tree
}

export async function microcycleTree(microcycle: Microcycle): Promise<MicrocycleWithDays> {
  const days = await db.training_days.where('microcycle_id').equals(microcycle.id).toArray()
  const result: MicrocycleWithDays = { ...microcycle, training_days: [] }
  for (const day of days) {
    result.training_days.push(await dayTree(day))
  }
  return result
}

export async function dayTree(day: TrainingDay): Promise<DayWithRelations> {
  const [exercise_blocks, sessionsRaw] = await Promise.all([
    db.exercise_blocks.where('training_day_id').equals(day.id).sortBy('id'),
    db.training_sessions.where('training_day_id').equals(day.id).sortBy('id'),
  ])
  const sessions: SessionWithResults[] = []
  for (const session of sessionsRaw) {
    const results = await db.training_results.where('session_id').equals(session.id).sortBy('id')
    sessions.push({ ...session, results })
  }
  return { ...day, exercise_blocks, sessions }
}

/** All completed sessions flattened with cycle/microcycle/day context. */
export async function listSessionHistory(): Promise<import('./types').SessionSummary[]> {
  const sessions = await db.training_sessions.filter((s) => s.is_completed).toArray()
  const [days, micros, cycles, results] = await Promise.all([
    db.training_days.toArray(),
    db.microcycles.toArray(),
    db.cycles.toArray(),
    db.training_results.toArray(),
  ])
  const dayMap = new Map(days.map((d) => [d.id, d]))
  const microMap = new Map(micros.map((m) => [m.id, m]))
  const cycleMap = new Map(cycles.map((c) => [c.id, c]))
  const resultsBySession = new Map<number, TrainingResult[]>()
  for (const r of results) {
    const list = resultsBySession.get(r.session_id) ?? []
    list.push(r)
    resultsBySession.set(r.session_id, list)
  }
  const summaries = sessions
    .map((session) => {
      const day = dayMap.get(session.training_day_id)
      const micro = day ? microMap.get(day.microcycle_id) : undefined
      const cycle = micro ? cycleMap.get(micro.cycle_id) : undefined
      if (!day || !micro || !cycle) return null
      return { session, day, microcycle: micro, cycle, results: resultsBySession.get(session.id) ?? [] }
    })
    .filter((s): s is NonNullable<typeof s> => s !== null)
  summaries.sort((a, b) => (b.session.completed_at ?? '').localeCompare(a.session.completed_at ?? ''))
  return summaries
}

// ---------- Cycle runs & per-day exercise completions (Advanced mode) ----------

export async function listCycleRuns(cycleId: number): Promise<CycleRun[]> {
  const runs = await db.cycle_runs.where('cycle_id').equals(cycleId).toArray()
  return runs.sort((a, b) => b.run_number - a.run_number)
}

export async function getOrCreateActiveRun(cycleId: number): Promise<CycleRun> {
  await requireId(await db.cycles.get(cycleId), 'Цикл')
  const runs = await db.cycle_runs.where('cycle_id').equals(cycleId).toArray()
  const active = runs.find((r) => r.is_active)
  if (active) return active
  const nextNumber = runs.reduce((m, r) => Math.max(m, r.run_number), 0) + 1
  const id = await db.cycle_runs.add({
    cycle_id: cycleId,
    run_number: nextNumber,
    started_at: now(),
    completed_at: null,
    is_active: true,
  } as unknown as CycleRun)
  return requireId(await db.cycle_runs.get(id), 'Прохождение цикла')
}

/** Start a fresh cycle run while preserving all previous runs, checkmarks,
 * training sessions, and training results. */
export async function startNewCycleRun(cycleId: number): Promise<CycleRun> {
  return db.transaction('rw', [db.cycles, db.cycle_runs], async () => {
    await requireId(await db.cycles.get(cycleId), 'Цикл')
    const runs = await db.cycle_runs.where('cycle_id').equals(cycleId).toArray()
    const ts = now()
    for (const r of runs) {
      if (r.is_active) {
        await db.cycle_runs.update(r.id, {
          is_active: false,
          completed_at: r.completed_at ?? ts,
        })
      }
    }
    const nextNumber = runs.reduce((m, r) => Math.max(m, r.run_number), 0) + 1
    const id = await db.cycle_runs.add({
      cycle_id: cycleId,
      run_number: nextNumber,
      started_at: ts,
      completed_at: null,
      is_active: true,
    } as unknown as CycleRun)
    return requireId(await db.cycle_runs.get(id), 'Прохождение цикла')
  })
}

/** Delete a cycle run together with its completion marks. If the deleted run
 * was the active one, the most recent remaining run becomes active again.
 * Training sessions and results are independent history and are never touched. */
export async function deleteCycleRun(runId: number): Promise<void> {
  await db.transaction('rw', [db.cycle_runs, db.exercise_completions], async () => {
    const run = requireId(await db.cycle_runs.get(runId), 'Прохождение цикла')
    await db.exercise_completions.where('run_id').equals(runId).delete()
    await db.cycle_runs.delete(runId)
    if (!run.is_active) return

    const remaining = await db.cycle_runs.where('cycle_id').equals(run.cycle_id).toArray()
    const previous = remaining.sort((a, b) => b.run_number - a.run_number)[0]
    if (previous) {
      await db.cycle_runs.update(previous.id, { is_active: true, completed_at: null })
    }
  })
}

export async function listRunCompletions(runId: number): Promise<ExerciseCompletion[]> {
  return db.exercise_completions.where('run_id').equals(runId).toArray()
}

export async function setBlockCompletion(
  runId: number,
  dayId: number,
  blockId: number,
  completed: boolean,
): Promise<ExerciseCompletion> {
  await requireId(await db.cycle_runs.get(runId), 'Прохождение цикла')
  await requireId(await db.training_days.get(dayId), 'День')
  const block = requireId(await db.exercise_blocks.get(blockId), 'Блок')
  if (block.training_day_id !== dayId) {
    throw new StoreError('Упражнение не принадлежит выбранному дню')
  }
  const existing = await db.exercise_completions
    .where('[run_id+exercise_block_id]')
    .equals([runId, blockId])
    .first()
  const ts = now()
  if (existing) {
    const next: ExerciseCompletion = {
      ...existing,
      completed,
      completed_at: completed ? existing.completed_at ?? ts : null,
    }
    await db.exercise_completions.put(next)
    return next
  }
  const id = await db.exercise_completions.add({
    run_id: runId,
    training_day_id: dayId,
    exercise_block_id: blockId,
    completed,
    completed_at: completed ? ts : null,
  } as unknown as ExerciseCompletion)
  return requireId(await db.exercise_completions.get(id), 'Отметка выполнения')
}

// ---------- Settings ----------

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row === undefined ? fallback : (row.value as T)
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value })
}
