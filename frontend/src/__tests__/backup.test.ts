import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'

import { db } from '../db'
import { BACKUP_APP, BACKUP_VERSION, exportBackup, importBackup, parseBackup, validateBackup, type BackupFile } from '../backup'
import {
  createBlock,
  createCycle,
  createDay,
  createExercise,
  createMicrocycle,
  ensureExerciseCatalog,
  getOrCreateActiveRun,
  setBlockCompletion,
  setExerciseHidden,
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

const valid: BackupFile = {
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  exported_at: '2026-01-01T00:00:00Z',
  data: {
    exercises: [],
    cycles: [],
    microcycles: [],
    training_days: [],
    exercise_blocks: [],
    training_sessions: [],
    training_results: [],
    settings: [],
  },
}

describe('validateBackup', () => {
  it('accepts valid backup', () => {
    expect(validateBackup(valid)).toBeNull()
  })
  it('rejects non-object', () => {
    expect(validateBackup('x')).toMatch(/не является/)
    expect(validateBackup(null)).toMatch(/не является/)
    expect(validateBackup([1, 2])).toMatch(/не является/)
  })
  it('rejects wrong app', () => {
    expect(validateBackup({ ...valid, app: 'other' })).toMatch(/не резервная копия/)
  })
  it('rejects wrong version', () => {
    expect(validateBackup({ ...valid, version: 99 })).toMatch(/версия/)
  })
  it('rejects missing sections', () => {
    const bad = { ...valid, data: { ...valid.data, cycles: 'nope' } }
    expect(validateBackup(bad)).toMatch(/cycles/)
  })
})

describe('parseBackup', () => {
  it('parses JSON string', () => {
    expect(parseBackup(JSON.stringify(valid))).toEqual(valid)
  })
  it('throws on invalid JSON', () => {
    expect(() => parseBackup('{oops')).toThrow(/JSON/)
  })
  it('throws on invalid structure', () => {
    expect(() => parseBackup('{}')).toThrow()
  })
})

describe('exportBackup / importBackup with cycle runs', () => {
  it('round-trips cycle_runs and exercise_completions', async () => {
    const ex = await createExercise({
      name: 'Моё упражнение',
      category: 'Грудь',
      muscle: 'Грудь',
      muscles_secondary: ['Трицепс'],
      equipment: 'Гантели',
      exercise_type: 'base',
    })
    const cycle = await createCycle('Цикл')
    const micro = await createMicrocycle(cycle.id, 1)
    const day = await createDay(micro.id, 'Пн')
    const block = await createBlock(day.id, { exercise_id: ex.id })
    const run = await getOrCreateActiveRun(cycle.id)
    await setBlockCompletion(run.id, day.id, block.id, true)

    const exported = await exportBackup()
    expect(exported.data.cycle_runs).toHaveLength(1)
    expect(exported.data.exercise_completions).toHaveLength(1)
    expect(exported.data.exercises[0]).toMatchObject({
      name: 'Моё упражнение',
      muscles_secondary: ['Трицепс'],
    })

    await db.cycle_runs.clear()
    await db.exercise_completions.clear()
    await importBackup(exported)

    expect(await db.cycle_runs.count()).toBe(1)
    expect(await db.exercise_completions.count()).toBe(1)
    expect(await db.exercises.get(ex.id)).toMatchObject({
      name: 'Моё упражнение',
      muscles_secondary: ['Трицепс'],
    })
  })

  it('backs up hidden built-ins and imports legacy exercises without media fields', async () => {
    await ensureExerciseCatalog()
    const bench = await db.exercises.where('name').equals('Жим штанги лёжа').first()
    await setExerciseHidden(bench!.id, true)
    const exported = await exportBackup()

    await db.exercises.clear()
    await importBackup(exported)
    expect(await db.exercises.get(bench!.id)).toMatchObject({ hidden: true, builtin: true })

    const legacy = {
      ...valid,
      data: {
        ...valid.data,
        exercises: [{
          id: 700,
          name: 'Старое упражнение',
          is_multi_joint: false,
          media: 'exercises/old.svg',
        }],
      },
    } as BackupFile
    await importBackup(legacy)
    expect(await db.exercises.get(700)).toMatchObject({ name: 'Старое упражнение' })
    expect(await db.exercises.get(700)).not.toHaveProperty('media')
  })
})
