import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'

import { db } from '../db'
import {
  StoreError,
  createBlock,
  createCycle,
  createDay,
  createExercise,
  createMicrocycle,
  createResult,
  createSession,
  cycleTree,
  deleteBlock,
  deleteCycle,
  deleteCycleRun,
  deleteDay,
  deleteExercise,
  ensureExerciseCatalog,
  getOrCreateActiveRun,
  listCycleRuns,
  listRunCompletions,
  listSessionHistory,
  restoreExercise,
  setExerciseHidden,
  setBlockCompletion,
  startNewCycleRun,
  updateExercise,
} from '../store'

beforeEach(async () => {
  await Promise.all([
    db.exercises.clear(),
    db.cycles.clear(),
    db.microcycles.clear(),
    db.training_days.clear(),
    db.exercise_blocks.clear(),
    db.training_sessions.clear(),
    db.training_results.clear(),
    db.cycle_runs.clear(),
    db.exercise_completions.clear(),
    db.settings.clear(),
  ])
})

describe('exercises', () => {
  it('creates and lists exercises sorted by name', async () => {
    await createExercise({ name: 'Присед', category: 'Ноги', muscle: 'Ноги', exercise_type: 'isolation' })
    await createExercise({ name: 'Жим', exercise_type: 'base' })
    const list = await db.exercises.orderBy('name').toArray()
    expect(list.map((e) => e.name)).toEqual(['Жим', 'Присед'])
    expect(list[0].is_multi_joint).toBe(true)
  })

  it('rejects empty name', async () => {
    await expect(createExercise({ name: '   ', exercise_type: 'base' })).rejects.toThrow(StoreError)
  })

  it('creates and updates custom exercise details', async () => {
    const exercise = await createExercise({
      name: '  Жим гантелей  ',
      category: 'Грудь',
      muscle: 'Грудь',
      muscles_secondary: ['Трицепс', ' '],
      equipment: 'Гантели',
      exercise_type: 'base',
    })
    expect(exercise.name).toBe('Жим гантелей')
    expect(exercise.muscles_secondary).toEqual(['Трицепс'])

    const updated = await updateExercise(exercise.id, {
      name: 'Жим на наклонной',
      category: 'Плечи',
      muscle: 'Передняя дельта',
      muscles_secondary: ['Трицепс'],
      equipment: 'Штанга',
      exercise_type: 'isolation',
    })
    expect(updated).toMatchObject({
      name: 'Жим на наклонной',
      category: 'Плечи',
      muscle: 'Передняя дельта',
      muscles_secondary: ['Трицепс'],
      equipment: 'Штанга',
      exercise_type: 'isolation',
      is_multi_joint: false,
    })
  })

  it('deletes unused custom exercises but archives referenced ones without touching training data', async () => {
    const unused = await createExercise({ name: 'Без использования', exercise_type: 'base' })
    expect(await deleteExercise(unused.id)).toBe('deleted')
    expect(await db.exercises.get(unused.id)).toBeUndefined()

    const ex = await createExercise({ name: 'Моё упражнение', exercise_type: 'isolation' })
    const cycle = await createCycle('C')
    const micro = await createMicrocycle(cycle.id, 1)
    const day = await createDay(micro.id, 'Пн')
    const block = await createBlock(day.id, { exercise_id: ex.id })
    const session = await createSession(day.id, true)
    await createResult(session.id, { exercise_id: ex.id })
    const run = await getOrCreateActiveRun(cycle.id)
    await setBlockCompletion(run.id, day.id, block.id, true)

    expect(await deleteExercise(ex.id)).toBe('archived')
    expect(await db.exercises.get(ex.id)).toMatchObject({ hidden: true, archived: true })
    expect(await db.exercise_blocks.get(block.id)).toBeDefined()
    expect(await db.training_results.where('exercise_id').equals(ex.id).count()).toBe(1)
    expect(await db.exercise_completions.count()).toBe(1)
    expect((await listSessionHistory())[0].results).toHaveLength(1)

    await restoreExercise(ex.id)
    expect(await db.exercises.get(ex.id)).toMatchObject({ hidden: false, archived: false })
  })
})

describe('cycle hierarchy', () => {
  it('enforces unique microcycle number per cycle and range 1..12', async () => {
    const c1 = await createCycle('A')
    const c2 = await createCycle('B')
    await createMicrocycle(c1.id, 1)
    await expect(createMicrocycle(c1.id, 1)).rejects.toThrow(/уже существует/)
    await expect(createMicrocycle(c1.id, 13)).rejects.toThrow(/от 1 до 12/)
    await expect(createMicrocycle(c1.id, 0)).rejects.toThrow(/от 1 до 12/)
    // same number allowed in another cycle
    await createMicrocycle(c2.id, 1)
    expect(await db.microcycles.count()).toBe(2)
  })

  it('enforces unique day_of_week per microcycle', async () => {
    const cycle = await createCycle('A')
    const micro = await createMicrocycle(cycle.id, 1)
    await createDay(micro.id, 'Пн')
    await expect(createDay(micro.id, 'Пн')).rejects.toThrow(/уже есть/)
    await createDay(micro.id, 'Ср')
    expect(await db.training_days.count()).toBe(2)
  })

  it('cycleTree returns nested structure', async () => {
    const ex = await createExercise({ name: 'Жим', exercise_type: 'base' })
    const cycle = await createCycle('Цикл 1')
    const micro = await createMicrocycle(cycle.id, 1)
    const day = await createDay(micro.id, 'Пн')
    await createBlock(day.id, { exercise_id: ex.id, sets_count: 3, reps: 8, weight_kg: 60 })
    const session = await createSession(day.id, true)
    await createResult(session.id, { exercise_id: ex.id, sets_count: 3, reps: 8, weight_kg: 62.5 })

    const tree = await cycleTree(cycle.id)
    expect(tree.name).toBe('Цикл 1')
    expect(tree.microcycles).toHaveLength(1)
    const d = tree.microcycles[0].training_days[0]
    expect(d.day_of_week).toBe('Пн')
    expect(d.exercise_blocks).toHaveLength(1)
    expect(d.sessions[0].results).toHaveLength(1)
    expect(d.sessions[0].is_completed).toBe(true)
  })

  it('deleteCycle cascades everything', async () => {
    const ex = await createExercise({ name: 'Жим', exercise_type: 'base' })
    const cycle = await createCycle('A')
    const micro = await createMicrocycle(cycle.id, 1)
    const day = await createDay(micro.id, 'Пн')
    await createBlock(day.id, { exercise_id: ex.id })
    const s = await createSession(day.id, true)
    await createResult(s.id, { exercise_id: ex.id })

    await deleteCycle(cycle.id)
    expect(await db.cycles.count()).toBe(0)
    expect(await db.microcycles.count()).toBe(0)
    expect(await db.training_days.count()).toBe(0)
    expect(await db.exercise_blocks.count()).toBe(0)
    expect(await db.training_sessions.count()).toBe(0)
    expect(await db.training_results.count()).toBe(0)
    // exercises are global — must survive
    expect(await db.exercises.count()).toBe(1)
  })

  it('listSessionHistory only returns completed sessions with context', async () => {
    const ex = await createExercise({ name: 'Жим', exercise_type: 'base' })
    const cycle = await createCycle('A')
    const micro = await createMicrocycle(cycle.id, 2)
    const day = await createDay(micro.id, 'Пт')
    const done = await createSession(day.id, true)
    await createSession(day.id, false) // planned, not completed
    await createResult(done.id, { exercise_id: ex.id, weight_kg: 100, reps: 5, sets_count: 3 })

    const history = await listSessionHistory()
    expect(history).toHaveLength(1)
    expect(history[0].cycle.name).toBe('A')
    expect(history[0].microcycle.number).toBe(2)
    expect(history[0].results).toHaveLength(1)
  })
})

describe('cycle runs & exercise completions', () => {
  it('tracks completions per day and run, allows toggling off, and isolates new runs without deleting history', async () => {
    const ex1 = await createExercise({ name: 'Жим', exercise_type: 'base' })
    const ex2 = await createExercise({ name: 'Присед', exercise_type: 'base' })
    const cycle = await createCycle('Силовой цикл')
    const micro = await createMicrocycle(cycle.id, 1)
    const day1 = await createDay(micro.id, 'Пн')
    const day2 = await createDay(micro.id, 'Ср')
    const b1 = await createBlock(day1.id, { exercise_id: ex1.id, sets_count: 4, reps: 6 })
    const b2 = await createBlock(day1.id, { exercise_id: ex2.id, sets_count: 3, reps: 8 })
    const b3 = await createBlock(day2.id, { exercise_id: ex1.id, sets_count: 3, reps: 10 })

    // Also record a workout session + result to ensure it is never touched by runs
    const session = await createSession(day1.id, true)
    await createResult(session.id, { exercise_id: ex1.id, sets_count: 4, reps: 6, weight_kg: 100 })

    const run1 = await getOrCreateActiveRun(cycle.id)
    expect(run1.run_number).toBe(1)
    expect(run1.is_active).toBe(true)
    expect((await getOrCreateActiveRun(cycle.id)).id).toBe(run1.id)

    await setBlockCompletion(run1.id, day1.id, b1.id, true)
    await setBlockCompletion(run1.id, day1.id, b2.id, true)
    await setBlockCompletion(run1.id, day1.id, b2.id, false) // undo accidental check

    let run1Completions = await listRunCompletions(run1.id)
    expect(run1Completions.filter((c) => c.completed).map((c) => c.exercise_block_id)).toEqual([b1.id])

    // Reject block belonging to another day
    await expect(setBlockCompletion(run1.id, day1.id, b3.id, true)).rejects.toThrow(StoreError)

    // Start a fresh run for next week
    const run2 = await startNewCycleRun(cycle.id)
    expect(run2.run_number).toBe(2)
    expect(run2.is_active).toBe(true)

    const allRuns = await listCycleRuns(cycle.id)
    expect(allRuns).toHaveLength(2)
    expect(allRuns.find((r) => r.id === run1.id)?.is_active).toBe(false)

    // Run 2 starts completely fresh
    expect(await listRunCompletions(run2.id)).toHaveLength(0)

    // Run 1 checkmarks and session history remain intact
    run1Completions = await listRunCompletions(run1.id)
    expect(run1Completions.filter((c) => c.completed)).toHaveLength(1)
    const history = await listSessionHistory()
    expect(history).toHaveLength(1)
    expect(history[0].results[0].weight_kg).toBe(100)
  })

  it('deletes a run with its completions, restores the previous active run, and keeps training history', async () => {
    const ex = await createExercise({ name: 'Жим', exercise_type: 'base' })
    const cycle = await createCycle('Удаление прохождения')
    const micro = await createMicrocycle(cycle.id, 1)
    const day = await createDay(micro.id, 'Пн')
    const block = await createBlock(day.id, { exercise_id: ex.id })
    await createSession(day.id, true)

    const run1 = await getOrCreateActiveRun(cycle.id)
    await setBlockCompletion(run1.id, day.id, block.id, true)
    const run2 = await startNewCycleRun(cycle.id)
    await setBlockCompletion(run2.id, day.id, block.id, true)

    await deleteCycleRun(run2.id)

    const runs = await listCycleRuns(cycle.id)
    expect(runs.map((r) => r.id)).toEqual([run1.id])
    expect(runs[0].is_active).toBe(true)
    expect(await listRunCompletions(run2.id)).toHaveLength(0)
    expect((await listRunCompletions(run1.id)).filter((c) => c.completed)).toHaveLength(1)
    expect(await listSessionHistory()).toHaveLength(1)

    await deleteCycleRun(run1.id)
    expect(await listCycleRuns(cycle.id)).toHaveLength(0)
    expect(await db.exercise_completions.count()).toBe(0)
    expect(await listSessionHistory()).toHaveLength(1)
    await expect(deleteCycleRun(run1.id)).rejects.toThrow(StoreError)
  })

  it('cascades completion deletions when deleting block, day, or cycle', async () => {
    const ex = await createExercise({ name: 'Тяга', exercise_type: 'base' })
    const cycle = await createCycle('C')
    const micro = await createMicrocycle(cycle.id, 1)
    const day1 = await createDay(micro.id, 'Пн')
    const day2 = await createDay(micro.id, 'Вт')
    const b1 = await createBlock(day1.id, { exercise_id: ex.id })
    const b2 = await createBlock(day1.id, { exercise_id: ex.id })
    const b3 = await createBlock(day2.id, { exercise_id: ex.id })

    const run = await getOrCreateActiveRun(cycle.id)
    await setBlockCompletion(run.id, day1.id, b1.id, true)
    await setBlockCompletion(run.id, day1.id, b2.id, true)
    await setBlockCompletion(run.id, day2.id, b3.id, true)

    await deleteBlock(b1.id)
    expect(await db.exercise_completions.count()).toBe(2)

    await deleteDay(day1.id)
    expect(await db.exercise_completions.count()).toBe(1)

    await deleteCycle(cycle.id)
    expect(await db.cycle_runs.count()).toBe(0)
    expect(await db.exercise_completions.count()).toBe(0)
  })

  it('ensureExerciseCatalog seeds built-ins without resetting hidden state', async () => {
    await ensureExerciseCatalog()
    const bench = await db.exercises.where('name').equals('Жим штанги лёжа').first()
    expect(bench?.builtin).toBe(true)
    await setExerciseHidden(bench!.id, true)
    await ensureExerciseCatalog()
    const updated = await db.exercises.get(bench!.id)
    expect(updated?.hidden).toBe(true)
    await restoreExercise(bench!.id)
    expect((await db.exercises.get(bench!.id))?.hidden).toBe(false)
  })
})
