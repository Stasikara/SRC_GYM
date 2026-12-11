import { useEffect, useMemo, useRef, useState } from 'react'

import type { Exercise } from '../types'

/** Searchable exercise picker dropdown — used inside cycle builder forms
 * and session result forms. Shows name + category, filters by query. */
export function ExercisePicker({
  exercises,
  value,
  onChange,
  placeholder = 'Упражнение…',
}: {
  exercises: Exercise[]
  value: number | null
  onChange: (id: number | null) => void
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)

  const selected = useMemo(() => exercises.find((e) => e.id === value) ?? null, [exercises, value])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const available = exercises.filter((e) => !e.hidden && !e.archived)
    const list = q
      ? available.filter((e) =>
          `${e.name} ${e.category ?? ''} ${e.muscle ?? ''} ${e.equipment ?? ''}`.toLowerCase().includes(q),
        )
      : available
    return list.slice(0, 150)
  }, [exercises, query])

  useEffect(() => {
    if (!open) return
    const onDoc = (ev: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div className="picker-wrap" ref={wrapRef}>
      <button
        type="button"
        className="input picker-trigger"
        onClick={() => {
          setOpen((v) => !v)
          setQuery('')
        }}
      >
        {selected ? (
          <span className="picker-selected">
            <span className="picker-selected-name">{selected.name}</span>
          </span>
        ) : (
          <span className="muted">{placeholder}</span>
        )}
      </button>
      {open && (
        <div className="picker-panel">
          <input
            className="input"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск упражнения…"
            style={{ marginBottom: 4 }}
          />
          <div style={{ maxHeight: 240, overflowY: 'auto' }}>
            {filtered.length === 0 && <div className="empty">Не найдено</div>}
            {filtered.map((ex) => (
              <button
                key={ex.id}
                type="button"
                className="picker-item"
                onClick={() => {
                  onChange(ex.id)
                  setOpen(false)
                }}
              >
                <span className="picker-item-main">{ex.name}</span>
                {ex.category && <span className="picker-cat">{ex.category}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
