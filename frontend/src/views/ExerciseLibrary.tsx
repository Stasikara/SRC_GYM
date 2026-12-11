import { useMemo, useState } from 'react'

import { StoreError, createExercise, deleteExercise, updateExercise } from '../store'
import type { Exercise } from '../types'

const CATEGORIES = ['Все', 'Без категории', 'Грудь', 'Спина', 'Ноги', 'Плечи', 'Руки', 'Пресс', 'Кардио']

export function ExerciseLibrary({
  exercises,
  onChanged,
  onError,
}: {
  exercises: Exercise[]
  onChanged: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Все')
  const [multiOnly, setMultiOnly] = useState(false)
  const [name, setName] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [multiJoint, setMultiJoint] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editCategory, setEditCategory] = useState('')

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

  const categories = useMemo(() => {
    const set = new Set(exercises.map((e) => e.category || 'Без категории'))
    return ['Все', ...Array.from(set).sort()]
  }, [exercises])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return exercises.filter((e) => {
      if (q && !e.name.toLowerCase().includes(q)) return false
      if (category !== 'Все' && (e.category || 'Без категории') !== category) return false
      if (multiOnly && !e.is_multi_joint) return false
      return true
    })
  }, [exercises, query, category, multiOnly])

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    void run(async () => {
      await createExercise(trimmed, multiJoint, newCategory)
      setName('')
      setNewCategory('')
      setMultiJoint(false)
    })
  }

  const startEdit = (ex: Exercise) => {
    setEditingId(ex.id)
    setEditName(ex.name)
    setEditCategory(ex.category ?? '')
  }

  const saveEdit = (ex: Exercise) => {
    const trimmed = editName.trim()
    if (!trimmed) return
    void run(async () => {
      await updateExercise(ex.id, {
        name: trimmed,
        category: editCategory.trim() || undefined,
      })
      setEditingId(null)
    })
  }

  return (
    <>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <span>Библиотека упражнений</span>
          <span className="badge">{exercises.length}</span>
        </div>

        <div className="row" style={{ marginBottom: 10 }}>
          <input
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по названию…"
          />
          <select className="input narrow" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <label className="muted row" style={{ flex: '0 0 auto' }}>
            <input type="checkbox" checked={multiOnly} onChange={(e) => setMultiOnly(e.target.checked)} />
            многосуставные
          </label>
        </div>

        {filtered.length === 0 ? (
          <div className="empty">Упражнения не найдены.</div>
        ) : (
          <ul className="list">
            {filtered.map((ex) =>
              editingId === ex.id ? (
                <li key={ex.id}>
                  <form
                    className="row"
                    style={{ flex: 1 }}
                    onSubmit={(e) => {
                      e.preventDefault()
                      saveEdit(ex)
                    }}
                  >
                    <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus />
                    <input className="input narrow" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} placeholder="Категория" />
                    <button className="btn small" type="submit" disabled={busy}>OK</button>
                    <button className="btn ghost small" type="button" onClick={() => setEditingId(null)}>✕</button>
                  </form>
                </li>
              ) : (
                <li key={ex.id}>
                  <span>
                    {ex.name}
                    {ex.category && <span className="badge">{ex.category}</span>}
                    {ex.is_multi_joint && <span className="badge multi">многосуст.</span>}
                  </span>
                  <span className="row">
                    <button className="btn ghost small" disabled={busy} onClick={() => startEdit(ex)}>✎</button>
                    <button
                      className="btn danger"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(`Удалить упражнение «${ex.name}»? Оно будет убрано и из исторических результатов.`)) return
                        void run(() => deleteExercise(ex.id))
                      }}
                    >
                      ✕
                    </button>
                  </span>
                </li>
              ),
            )}
          </ul>
        )}

        <form onSubmit={handleCreate} style={{ marginTop: 12 }}>
          <div className="row">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Новое упражнение"
              maxLength={128}
            />
            <input
              className="input narrow"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Категория"
              list="exercise-categories"
              maxLength={64}
            />
            <datalist id="exercise-categories">
              {CATEGORIES.filter((c) => c !== 'Все' && c !== 'Без категории').map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <label className="muted row" style={{ flex: '0 0 auto' }}>
              <input type="checkbox" checked={multiJoint} onChange={(e) => setMultiJoint(e.target.checked)} />
              многосуст.
            </label>
            <button className="btn secondary" type="submit" disabled={busy || !name.trim()}>
              Добавить
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
