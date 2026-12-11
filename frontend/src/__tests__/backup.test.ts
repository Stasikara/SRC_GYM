import { describe, expect, it } from 'vitest'

import { BACKUP_APP, BACKUP_VERSION, parseBackup, validateBackup, type BackupFile } from '../backup'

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
