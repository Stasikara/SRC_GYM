/** Data-access layer over IndexedDB (Dexie).

Semantics mirror the legacy FastAPI backend:
- microcycle.number is unique within a cycle and must be 1..12
- training_day.day_of_week is unique within a microcycle
- deletes cascade down the hierarchy
- nested "tree" reads match backend response shapes
*/

import { db } from './db'
import type {
  Cycle,
  CycleTree,
  DayWithRelations,
  Exercise,
  ExerciseBlock,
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

export async function listExercises(): Promise<Exercise[]> {
  return db.exercises.orderBy('name').toArray()
}

export async function createExercise(
  name: string,
  is_multi_joint = false,
  category?: string,
): Promise<Exercise> {
  const trimmed = name.trim()
  if (!trimmed) throw new StoreError('Название упражнения не может быть пустым')
  const id = await db.exercises.add({
    name: trimmed,
    is_multi_joint,
    category: category?.trim() || undefined,
    created_at: now(),
    updated_at: now(),
  } as unknown as Exercise)
  return requireId(await db.exercises.get(id), 'Упражнение')
}

export async function updateExercise(
  id: number,
  patch: Partial<Pick<Exercise, 'name' | 'is_multi_joint' | 'category'>>,
): Promise<Exercise> {
  const existing = requireId(await db.exercises.get(id), 'Упражнение')
  const next = { ...existing, ...patch, updated_at: now() }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim()
    if (!trimmed) throw new StoreError('Название упражнения не может быть пустым')
    next.name = trimmed
  }
  await db.exercises.put(next)
  return next
}

export async function deleteExercise(id: number): Promise<void> {
  await db.transaction(
    'rw',
    [db.exercises, db.exercise_blocks, db.training_results],
    async () => {
      await db.exercise_blocks.where('exercise_id').equals(id).delete()
      await db.training_results.where('exercise_id').equals(id).delete()
      await db.exercises.delete(id)
    },
  )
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
    [db.cycles, db.microcycles, db.training_days, db.exercise_blocks, db.training_sessions, db.training_results],
    async () => {
      const microcycles = await db.microcycles.where('cycle_id').equals(id).toArray()
      const microIds = microcycles.map((m) => m.id)
      const days = microIds.length
        ? await db.training_days.where('microcycle_id').anyOf(microIds).toArray()
        : []
      const dayIds = days.map((d) => d.id)
      if (dayIds.length) {
        await db.exercise_blocks.where('training_day_id').anyOf(dayIds).delete()
        const sessions = await db.training_sessions.where('training_day_id').anyOf(dayIds).toArray()
        const sessionIds = sessions.map((s) => s.id)
        if (sessionIds.length) {
          await db.training_results.where('session_id').anyOf(sessionIds).delete()
        }
        await db.training_sessions.where('training_day_id').anyOf(dayIds).delete()
        await db.training_days.where('microcycle_id').anyOf(microIds).delete()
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
  await db.transaction('rw', [db.microcycles, db.training_days, db.exercise_blocks, db.training_sessions, db.training_results], async () => {
    const days = await db.training_days.where('microcycle_id').equals(id).toArray()
    const dayIds = days.map((d) => d.id)
    if (dayIds.length) {
      await db.exercise_blocks.where('training_day_id').anyOf(dayIds).delete()
      const sessions = await db.training_sessions.where('training_day_id').anyOf(dayIds).toArray()
      const sessionIds = sessions.map((s) => s.id)
      if (sessionIds.length) {
        await db.training_results.where('session_id').anyOf(sessionIds).delete()
      }
      await db.training_sessions.where('training_day_id').anyOf(dayIds).delete()
      await db.training_days.where('microcycle_id').equals(id).delete()
    }
    await db.microcycles.delete(id)
  })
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
  await db.transaction('rw', [db.training_days, db.exercise_blocks, db.training_sessions, db.training_results], async () => {
    await db.exercise_blocks.where('training_day_id').equals(id).delete()
    const sessions = await db.training_sessions.where('training_day_id').equals(id).toArray()
    const sessionIds = sessions.map((s) => s.id)
    if (sessionIds.length) {
      await db.training_results.where('session_id').anyOf(sessionIds).delete()
    }
    await db.training_sessions.where('training_day_id').equals(id).delete()
    await db.training_days.delete(id)
  })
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
  await db.exercise_blocks.delete(id)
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

// ---------- Settings ----------

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row === undefined ? fallback : (row.value as T)
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value })
}
