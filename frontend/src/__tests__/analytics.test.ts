import { describe, expect, it } from 'vitest'

import {
  dashboardStats,
  exerciseProgression,
  maxWeightByExercise,
  resultVolumeKg,
  sessionTotalReps,
  sessionVolumeKg,
  weightDelta,
} from '../analytics'
import type { SessionSummary, TrainingResult } from '../types'

function result(partial: Partial<TrainingResult>): TrainingResult {
  return {
    id: 1,
    session_id: 1,
    exercise_id: 1,
    weight_kg: null,
    reps: null,
    sets_count: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...partial,
  }
}

function summary(
  sessionId: number,
  date: string,
  results: TrainingResult[],
): SessionSummary {
  return {
    session: {
      id: sessionId,
      training_day_id: 1,
      is_completed: true,
      completed_at: `${date}T10:00:00Z`,
      created_at: `${date}T10:00:00Z`,
      updated_at: `${date}T10:00:00Z`,
    },
    day: {
      id: 1,
      microcycle_id: 1,
      day_of_week: 'Пн',
      is_hidden: false,
      created_at: '',
      updated_at: '',
    },
    microcycle: { id: 1, cycle_id: 1, number: 1, created_at: '', updated_at: '' },
    cycle: {
      id: 1,
      name: 'C',
      pct_protocol: 'none',
      pct_correction: null,
      created_at: '',
      updated_at: '',
    },
    results,
  }
}

describe('resultVolumeKg', () => {
  it('computes weight × reps × sets', () => {
    expect(resultVolumeKg(result({ weight_kg: 100, reps: 5, sets_count: 3 }))).toBe(1500)
  })
  it('returns 0 when any field missing', () => {
    expect(resultVolumeKg(result({ weight_kg: 100, reps: 5 }))).toBe(0)
    expect(resultVolumeKg(result({ reps: 5, sets_count: 3 }))).toBe(0)
    expect(resultVolumeKg(result({}))).toBe(0)
  })
})

describe('sessionVolumeKg / sessionTotalReps', () => {
  it('sums across results', () => {
    const results = [
      result({ weight_kg: 100, reps: 5, sets_count: 3 }),
      result({ weight_kg: 50, reps: 10, sets_count: 2 }),
      result({ weight_kg: null, reps: 10, sets_count: 2 }), // unknown → 0 volume, but reps count
    ]
    expect(sessionVolumeKg(results)).toBe(1500 + 1000)
    expect(sessionTotalReps(results)).toBe(5 * 3 + 10 * 2 + 10 * 2)
  })
})

describe('maxWeightByExercise', () => {
  it('tracks per-exercise max', () => {
    const sessions = [
      summary(1, '2026-01-01', [result({ exercise_id: 1, weight_kg: 80 }), result({ exercise_id: 2, weight_kg: 20 })]),
      summary(2, '2026-01-08', [result({ exercise_id: 1, weight_kg: 90 }), result({ exercise_id: 2, weight_kg: 25 })]),
    ]
    const map = maxWeightByExercise(sessions)
    expect(map.get(1)).toBe(90)
    expect(map.get(2)).toBe(25)
  })
})

describe('exerciseProgression', () => {
  it('builds chronological points and merges same-day entries', () => {
    const sessions = [
      summary(2, '2026-01-08', [result({ exercise_id: 1, weight_kg: 90, reps: 5, sets_count: 3 })]),
      summary(1, '2026-01-01', [
        result({ exercise_id: 1, weight_kg: 80, reps: 5, sets_count: 3 }),
        result({ exercise_id: 1, weight_kg: 82, reps: 5, sets_count: 1 }),
      ]),
    ]
    const points = exerciseProgression(sessions, 1)
    expect(points).toHaveLength(2)
    expect(points[0].date).toBe('2026-01-01')
    expect(points[0].weight_kg).toBe(82)
    expect(points[1].date).toBe('2026-01-08')
    expect(points[1].weight_kg).toBe(90)
  })

  it('skips exercises without results', () => {
    const sessions = [summary(1, '2026-01-01', [result({ exercise_id: 2 })])]
    expect(exerciseProgression(sessions, 1)).toHaveLength(0)
  })
})

describe('weightDelta', () => {
  it('returns last minus first weight', () => {
    const points = [
      { date: 'a', weight_kg: 80, volume_kg: 0, total_reps: 0 },
      { date: 'b', weight_kg: 90, volume_kg: 0, total_reps: 0 },
    ]
    expect(weightDelta(points)).toBe(10)
  })
  it('returns null with <2 weighted points', () => {
    expect(weightDelta([{ date: 'a', weight_kg: 80, volume_kg: 0, total_reps: 0 }])).toBeNull()
    expect(weightDelta([])).toBeNull()
  })
})

describe('dashboardStats', () => {
  it('aggregates totals', () => {
    const sessions = [
      summary(1, '2026-01-01', [result({ exercise_id: 1, weight_kg: 100, reps: 5, sets_count: 3 })]),
      summary(2, '2026-01-08', [result({ exercise_id: 2, weight_kg: 50, reps: 10, sets_count: 2 })]),
    ]
    const stats = dashboardStats(sessions, 3, 10)
    expect(stats.completedSessions).toBe(2)
    expect(stats.totalCycles).toBe(3)
    expect(stats.totalExercises).toBe(10)
    expect(stats.totalVolumeKg).toBe(1500 + 1000)
    expect(stats.uniqueExercisesTrained).toBe(2)
    expect(stats.lastSessionAt).toBe('2026-01-08T10:00:00Z')
  })
})
