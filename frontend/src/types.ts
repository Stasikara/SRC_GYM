/** Domain types — mirror backend SQLAlchemy models (minus user_id). */

export interface Exercise {
  id: number
  name: string
  is_multi_joint: boolean
  category?: string
}

export interface Cycle {
  id: number
  name: string
  pct_protocol: string
  pct_correction: number | null
  created_at: string
  updated_at: string
}

export interface Microcycle {
  id: number
  cycle_id: number
  number: number
  created_at: string
  updated_at: string
}

export interface TrainingDay {
  id: number
  microcycle_id: number
  day_of_week: string
  is_hidden: boolean
  created_at: string
  updated_at: string
}

export interface ExerciseBlock {
  id: number
  training_day_id: number
  exercise_id: number
  weight_kg: number | null
  reps: number | null
  sets_count: number | null
  percent: number | null
  created_at: string
  updated_at: string
}

export interface TrainingResult {
  id: number
  session_id: number
  exercise_id: number
  weight_kg: number | null
  reps: number | null
  sets_count: number | null
  created_at: string
  updated_at: string
}

export interface TrainingSession {
  id: number
  training_day_id: number
  is_completed: boolean
  completed_at: string | null
  created_at: string
  updated_at: string
}

/** Read views with nested relations — equivalent to backend tree endpoints. */
export interface SessionWithResults extends TrainingSession {
  results: TrainingResult[]
}

export interface DayWithRelations extends TrainingDay {
  exercise_blocks: ExerciseBlock[]
  sessions: SessionWithResults[]
}

export interface MicrocycleWithDays extends Microcycle {
  training_days: DayWithRelations[]
}

export interface CycleTree extends Cycle {
  microcycles: MicrocycleWithDays[]
}

export interface AppSettings {
  key: string
  value: unknown
}

/** Aggregate stats used by Dashboard / Analytics. */
export interface SessionSummary {
  session: TrainingSession
  day: TrainingDay
  microcycle: Microcycle
  cycle: Cycle
  results: TrainingResult[]
}
