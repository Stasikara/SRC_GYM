import Dexie, { type Table } from 'dexie'

import type {
  AppSettings,
  Cycle,
  CycleRun,
  Exercise,
  ExerciseBlock,
  ExerciseCompletion,
  Microcycle,
  TrainingDay,
  TrainingResult,
  TrainingSession,
} from './types'

export class SrcGymDB extends Dexie {
  exercises!: Table<Exercise, number>
  cycles!: Table<Cycle, number>
  microcycles!: Table<Microcycle, number>
  training_days!: Table<TrainingDay, number>
  exercise_blocks!: Table<ExerciseBlock, number>
  training_sessions!: Table<TrainingSession, number>
  training_results!: Table<TrainingResult, number>
  cycle_runs!: Table<CycleRun, number>
  exercise_completions!: Table<ExerciseCompletion, number>
  settings!: Table<AppSettings, string>

  constructor() {
    super('srcgym')
    this.version(1).stores({
      exercises: '++id, name, is_multi_joint, category',
      cycles: '++id, name, created_at',
      microcycles: '++id, cycle_id, number, [cycle_id+number]',
      training_days: '++id, microcycle_id, day_of_week, [microcycle_id+day_of_week]',
      exercise_blocks: '++id, training_day_id, exercise_id',
      training_sessions: '++id, training_day_id, is_completed',
      training_results: '++id, session_id, exercise_id',
      settings: 'key',
    })
    this.version(2).stores({
      exercises: '++id, name, is_multi_joint, category',
      cycles: '++id, name, created_at',
      microcycles: '++id, cycle_id, number, [cycle_id+number]',
      training_days: '++id, microcycle_id, day_of_week, [microcycle_id+day_of_week]',
      exercise_blocks: '++id, training_day_id, exercise_id',
      training_sessions: '++id, training_day_id, is_completed',
      training_results: '++id, session_id, exercise_id',
      cycle_runs: '++id, cycle_id, run_number, is_active, [cycle_id+is_active]',
      exercise_completions:
        '++id, run_id, training_day_id, exercise_block_id, [run_id+exercise_block_id], [run_id+training_day_id]',
      settings: 'key',
    })
    this.version(3)
      .stores({
        exercises: '++id, name, is_multi_joint, category',
        cycles: '++id, name, created_at',
        microcycles: '++id, cycle_id, number, [cycle_id+number]',
        training_days: '++id, microcycle_id, day_of_week, [microcycle_id+day_of_week]',
        exercise_blocks: '++id, training_day_id, exercise_id',
        training_sessions: '++id, training_day_id, is_completed',
        training_results: '++id, session_id, exercise_id',
        cycle_runs: '++id, cycle_id, run_number, is_active, [cycle_id+is_active]',
        exercise_completions:
          '++id, run_id, training_day_id, exercise_block_id, [run_id+exercise_block_id], [run_id+training_day_id]',
        settings: 'key',
      })
      .upgrade(async (transaction) => {
        await transaction.table('exercises').toCollection().modify((exercise: Exercise) => {
          delete (exercise as Exercise & { media?: string }).media
        })
      })
  }
}

export const db = new SrcGymDB()
