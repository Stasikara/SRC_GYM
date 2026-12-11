/** Versioned JSON backup export/import.

Format:
{
  "app": "srcgym",
  "version": 1,
  "exported_at": "ISO-8601",
  "data": { exercises, cycles, microcycles, training_days, exercise_blocks,
            training_sessions, training_results, settings }
}
*/

import { db } from './db'
import type { Table } from 'dexie'
import type { AppSettings } from './types'

export const BACKUP_VERSION = 1
export const BACKUP_APP = 'srcgym'

export interface BackupFile {
  app: string
  version: number
  exported_at: string
  data: Record<string, unknown[]>
}

const TABLES = [
  'exercises',
  'cycles',
  'microcycles',
  'training_days',
  'exercise_blocks',
  'training_sessions',
  'training_results',
] as const

const OPTIONAL_TABLES = ['cycle_runs', 'exercise_completions'] as const

export async function exportBackup(): Promise<BackupFile> {
  const data: Record<string, unknown[]> = {}
  for (const table of TABLES) {
    data[table] = await (db.table(table) as Table<unknown, number>).toArray()
  }
  for (const table of OPTIONAL_TABLES) {
    data[table] = await (db.table(table) as Table<unknown, number>).toArray()
  }
  data.settings = await db.settings.toArray()
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exported_at: new Date().toISOString(),
    data,
  }
}

export function downloadBackup(backup: BackupFile): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `srcgym-backup-${backup.exported_at.slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Validate structure. Returns a human-readable error or null. */
export function validateBackup(raw: unknown): string | null {
  if (!isRecord(raw)) return 'Файл не является JSON-объектом'
  if (raw.app !== BACKUP_APP) return 'Это не резервная копия SRC_GYM'
  if (raw.version !== BACKUP_VERSION) {
    return `Неподдерживаемая версия резервной копии: ${String(raw.version)} (ожидается ${BACKUP_VERSION})`
  }
  if (!isRecord(raw.data)) return 'Отсутствует секция data'
  for (const table of [...TABLES, 'settings']) {
    if (!Array.isArray(raw.data[table])) return `Секция data.${table} отсутствует или не массив`
  }
  for (const table of OPTIONAL_TABLES) {
    if (raw.data[table] !== undefined && !Array.isArray(raw.data[table])) {
      return `Секция data.${table} должна быть массивом`
    }
  }
  return null
}

/** Parse + validate a backup file (string or object). Throws Error with message. */
export function parseBackup(input: string | unknown): BackupFile {
  let raw: unknown = input
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input)
    } catch {
      throw new Error('Файл не является корректным JSON')
    }
  }
  const err = validateBackup(raw)
  if (err) throw new Error(err)
  return raw as BackupFile
}

/** Replace ALL local data with the backup content (transactional). */
export async function importBackup(backup: BackupFile): Promise<void> {
  const d = backup.data
  const exercisesWithoutLegacyMedia = (d.exercises as Array<Record<string, unknown>>).map(
    (exercise) =>
      Object.fromEntries(Object.entries(exercise).filter(([key]) => key !== 'media')),
  )
  await db.transaction(
    'rw',
    [
      db.exercises,
      db.cycles,
      db.microcycles,
      db.training_days,
      db.exercise_blocks,
      db.training_sessions,
      db.training_results,
      db.cycle_runs,
      db.exercise_completions,
      db.settings,
    ],
    async () => {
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
      await db.exercises.bulkPut(exercisesWithoutLegacyMedia as never)
      await db.cycles.bulkPut(d.cycles as never)
      await db.microcycles.bulkPut(d.microcycles as never)
      await db.training_days.bulkPut(d.training_days as never)
      await db.exercise_blocks.bulkPut(d.exercise_blocks as never)
      await db.training_sessions.bulkPut(d.training_sessions as never)
      await db.training_results.bulkPut(d.training_results as never)
      await db.cycle_runs.bulkPut((d.cycle_runs ?? []) as never)
      await db.exercise_completions.bulkPut((d.exercise_completions ?? []) as never)
      await db.settings.bulkPut((d.settings ?? []) as AppSettings[])
    },
  )
}
