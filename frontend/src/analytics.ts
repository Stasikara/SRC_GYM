/** Pure analytics helpers — no DB access, fully unit-testable.

Volume convention (matches common strength-tracking practice):
  volume_kg = weight_kg * reps * sets_count for each result row.
Rows missing any of the three fields contribute 0 (unknown ≠ zero volume).
*/

import type { SessionSummary, TrainingResult } from './types'

export interface ExercisePoint {
  date: string
  weight_kg: number
  volume_kg: number
  total_reps: number
}

export function resultVolumeKg(r: TrainingResult): number {
  if (r.weight_kg == null || r.reps == null || r.sets_count == null) return 0
  return r.weight_kg * r.reps * r.sets_count
}

export function sessionVolumeKg(results: TrainingResult[]): number {
  return results.reduce((sum, r) => sum + resultVolumeKg(r), 0)
}

export function sessionTotalReps(results: TrainingResult[]): number {
  return results.reduce((sum, r) => sum + (r.reps ?? 0) * (r.sets_count ?? 0), 0)
}

/** Max weight actually lifted per exercise across all sessions. */
export function maxWeightByExercise(sessions: SessionSummary[]): Map<number, number> {
  const map = new Map<number, number>()
  for (const s of sessions) {
    for (const r of s.results) {
      if (r.weight_kg == null) continue
      map.set(r.exercise_id, Math.max(map.get(r.exercise_id) ?? 0, r.weight_kg))
    }
  }
  return map
}

/** Chronological per-exercise progression points (for charts/tables). */
export function exerciseProgression(
  sessions: SessionSummary[],
  exerciseId: number,
): ExercisePoint[] {
  const points: ExercisePoint[] = []
  const sorted = [...sessions].sort((a, b) =>
    (a.session.completed_at ?? '').localeCompare(b.session.completed_at ?? ''),
  )
  for (const s of sorted) {
    const rows = s.results.filter((r) => r.exercise_id === exerciseId)
    if (rows.length === 0) continue
    const date = (s.session.completed_at ?? s.session.created_at).slice(0, 10)
    const weight = Math.max(...rows.map((r) => r.weight_kg ?? 0))
    const volume = rows.reduce((sum, r) => sum + resultVolumeKg(r), 0)
    const reps = rows.reduce((sum, r) => sum + (r.reps ?? 0) * (r.sets_count ?? 0), 0)
    const last = points[points.length - 1]
    if (last && last.date === date) {
      last.weight_kg = Math.max(last.weight_kg, weight)
      last.volume_kg += volume
      last.total_reps += reps
    } else {
      points.push({ date, weight_kg: weight, volume_kg: volume, total_reps: reps })
    }
  }
  return points
}

export interface DashboardStats {
  totalSessions: number
  completedSessions: number
  totalCycles: number
  totalExercises: number
  totalVolumeKg: number
  totalReps: number
  uniqueExercisesTrained: number
  lastSessionAt: string | null
}

export function dashboardStats(
  sessions: SessionSummary[],
  cyclesCount: number,
  exercisesCount: number,
): DashboardStats {
  let volume = 0
  let reps = 0
  const trained = new Set<number>()
  for (const s of sessions) {
    for (const r of s.results) {
      volume += resultVolumeKg(r)
      reps += (r.reps ?? 0) * (r.sets_count ?? 0)
      trained.add(r.exercise_id)
    }
  }
  let lastSessionAt: string | null = null
  for (const s of sessions) {
    const at = s.session.completed_at ?? s.session.created_at
    if (at && (lastSessionAt === null || at > lastSessionAt)) lastSessionAt = at
  }
  return {
    totalSessions: sessions.length,
    completedSessions: sessions.length,
    totalCycles: cyclesCount,
    totalExercises: exercisesCount,
    totalVolumeKg: volume,
    totalReps: reps,
    uniqueExercisesTrained: trained.size,
    lastSessionAt,
  }
}

/** Weight delta between first and last known point for an exercise. */
export function weightDelta(points: ExercisePoint[]): number | null {
  const withWeight = points.filter((p) => p.weight_kg > 0)
  if (withWeight.length < 2) return null
  return withWeight[withWeight.length - 1].weight_kg - withWeight[0].weight_kg
}
