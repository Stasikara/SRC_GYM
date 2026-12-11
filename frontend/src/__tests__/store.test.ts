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
  deleteCycle,
  deleteExercise,
  listSessionHistory,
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
    db.settings.clear(),
  ])
})

describe('exercises', () => {
  it('creates and lists exercises sorted by name', async () => {
    await createExercise('Присед', false, 'Ноги')
    await createExercise('Жим', true)
    const list = await db.exercises.orderBy('name').toArray()
    expect(list.map((e) => e.name)).toEqual(['Жим', 'Присед'])
    expect(list[0].is_multi_joint).toBe(true)
  })

  it('rejects empty name', async () => {
    await expect(createExercise('   ')).rejects.toThrow(StoreError)
  })

  it('deleteExercise removes related blocks and results', async () => {
    const ex = await createExercise('X')
    const ex2 = await createExercise('Y')
    const cycle = await createCycle('C')
    const micro = await createMicrocycle(cycle.id, 1)
    const day = await createDay(micro.id, 'Пн')
    await createBlock(day.id, { exercise_id: ex.id })
    const session = await createSession(day.id, true)
    await createResult(session.id, { exercise_id: ex.id })
    await createResult(session.id, { exercise_id: ex2.id })

    await deleteExercise(ex.id)
    expect(await db.exercises.count()).toBe(1)
    expect(await db.exercise_blocks.count()).toBe(0)
    expect(await db.training_results.count()).toBe(1)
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
    const ex = await createExercise('Жим')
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
    const ex = await createExercise('Жим')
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
    const ex = await createExercise('Жим')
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
