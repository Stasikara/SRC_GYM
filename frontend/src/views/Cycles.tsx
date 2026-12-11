import { useState } from 'react'

import { StoreError, createCycle, deleteCycle, updateCycle } from '../store'
import type { Cycle, Exercise } from '../types'

export function Cycles({
  cycles,
  onOpen,
  onChanged,
  onError,
}: {
  cycles: Cycle[]
  exercises: Exercise[]
  onOpen: (id: number) => void
  onChanged: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    onError(null)
    try {
      await fn()
      await onChanged()
    } catch (err) {
      onError(err instanceof StoreError || err instanceof Error ? err.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    void run(async () => {
      await createCycle(name)
      setNewName('')
    })
  }

  const handleRename = (cycle: Cycle) => {
    const name = editName.trim()
    if (!name || name === cycle.name) {
      setEditingId(null)
      return
    }
    void run(async () => {
      await updateCycle(cycle.id, { name })
      setEditingId(null)
    })
  }

  return (
    <div className="card">
      <div className="card-head" style={{ marginBottom: 10 }}>
        <span>Тренировочные циклы</span>
        <span className="badge">{cycles.length}</span>
      </div>

      {cycles.length === 0 ? (
        <div className="empty">Циклов пока нет. Создайте первый ниже.</div>
      ) : (
        <ul className="list">
          {cycles.map((cycle) => (
            <li key={cycle.id} className="cycle-row">
              {editingId === cycle.id ? (
                <form
                  className="row"
                  style={{ flex: 1 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleRename(cycle)
                  }}
                >
                  <input
                    className="input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    autoFocus
                    maxLength={128}
                  />
                  <button className="btn small" type="submit" disabled={busy}>OK</button>
                  <button className="btn ghost small" type="button" onClick={() => setEditingId(null)}>✕</button>
                </form>
              ) : (
                <>
                  <button className="linklike cycle-name-btn" onClick={() => onOpen(cycle.id)}>
                    {cycle.name}
                  </button>
                  <span className="row">
                    <button
                      className="btn secondary small"
                      onClick={() => onOpen(cycle.id)}
                    >
                      Открыть
                    </button>
                    <button
                      className="btn ghost small"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(cycle.id)
                        setEditName(cycle.name)
                      }}
                    >
                      ✎
                    </button>
                    <button
                      className="btn danger"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(`Удалить цикл «${cycle.name}» со всеми микроциклами, днями, тренировками и результатами?`)) return
                        void run(() => deleteCycle(cycle.id))
                      }}
                    >
                      Удалить
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleCreate} style={{ marginTop: 12 }}>
        <div className="row">
          <input
            className="input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Название нового цикла"
            maxLength={128}
            required
          />
          <button className="btn" type="submit" disabled={busy || !newName.trim()}>
            Создать цикл
          </button>
        </div>
      </form>
    </div>
  )
}
