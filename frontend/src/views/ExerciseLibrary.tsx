import { useMemo, useState, type FormEvent } from 'react'

import { EXERCISE_CATEGORIES } from '../data/exerciseCatalog'
import {
  StoreError,
  createExercise,
  deleteExercise,
  restoreExercise,
  setExerciseHidden,
  updateExercise,
  type ExerciseInput,
} from '../store'
import type { Exercise, ExerciseType } from '../types'

const TYPE_LABELS: Record<ExerciseType, string> = {
  base: 'Базовое',
  isolation: 'Изолирующее',
  cardio: 'Кардио',
  other: 'Другое',
}

type EditableExerciseType = Exclude<ExerciseType, 'other'>

function editableType(exercise?: Exercise): EditableExerciseType {
  if (exercise?.exercise_type === 'cardio' || exercise?.exercise_type === 'isolation') {
    return exercise.exercise_type
  }
  return exercise?.is_multi_joint === false ? 'isolation' : 'base'
}

function ExerciseForm({
  initial,
  categories,
  muscles,
  busy,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial?: Exercise
  categories: string[]
  muscles: string[]
  busy: boolean
  submitLabel: string
  onSave: (input: ExerciseInput) => void
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [category, setCategory] = useState(initial?.category ?? '')
  const [muscle, setMuscle] = useState(initial?.muscle ?? initial?.category ?? '')
  const [secondary, setSecondary] = useState(initial?.muscles_secondary?.join(', ') ?? '')
  const [equipment, setEquipment] = useState(initial?.equipment ?? '')
  const [type, setType] = useState<EditableExerciseType>(editableType(initial))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSave({
      name,
      category,
      muscle,
      muscles_secondary: secondary.split(','),
      equipment,
      exercise_type: type,
    })
  }

  return (
    <form className="exercise-form" onSubmit={handleSubmit}>
      <label className="exercise-field exercise-field-wide">
        <span>Название *</span>
        <input
          className="input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Например, жим гантелей лёжа"
          maxLength={128}
          required
        />
      </label>
      <label className="exercise-field">
        <span>Категория</span>
        <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Без категории</option>
          {categories.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </label>
      <label className="exercise-field">
        <span>Основная мышца</span>
        <select className="input" value={muscle} onChange={(event) => setMuscle(event.target.value)}>
          <option value="">Не указана</option>
          {muscles.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </label>
      <label className="exercise-field exercise-field-wide">
        <span>Дополнительные мышцы</span>
        <input
          className="input"
          value={secondary}
          onChange={(event) => setSecondary(event.target.value)}
          placeholder="Через запятую"
          maxLength={256}
        />
      </label>
      <label className="exercise-field">
        <span>Оборудование</span>
        <input
          className="input"
          value={equipment}
          onChange={(event) => setEquipment(event.target.value)}
          placeholder="Например, гантели"
          maxLength={128}
        />
      </label>
      <label className="exercise-field">
        <span>Тип упражнения</span>
        <select
          className="input"
          value={type}
          onChange={(event) => setType(event.target.value as EditableExerciseType)}
        >
          <option value="base">Базовое</option>
          <option value="isolation">Изолирующее</option>
          <option value="cardio">Кардио</option>
        </select>
      </label>
      <div className="row exercise-form-actions">
        <button className="btn secondary" type="submit" disabled={busy || !name.trim()}>
          {submitLabel}
        </button>
        {onCancel && (
          <button className="btn ghost" type="button" onClick={onCancel} disabled={busy}>
            Отмена
          </button>
        )}
      </div>
    </form>
  )
}

export function ExerciseLibrary({
  exercises,
  onOpen,
  onChanged,
  onError,
}: {
  exercises: Exercise[]
  onOpen: (id: number) => void
  onChanged: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Все')
  const [muscle, setMuscle] = useState('Все')
  const [source, setSource] = useState<'all' | 'builtin' | 'custom'>('all')
  const [visibility, setVisibility] = useState<'active' | 'hidden'>('active')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)

  const categories = useMemo(
    () => Array.from(new Set([...EXERCISE_CATEGORIES, ...exercises.map((item) => item.category).filter((value): value is string => !!value)])).sort(),
    [exercises],
  )
  const muscles = useMemo(
    () => Array.from(new Set([
      ...EXERCISE_CATEGORIES,
      ...exercises.flatMap((item) => [item.muscle, ...(item.muscles_secondary ?? [])].filter((value): value is string => !!value)),
    ])).sort(),
    [exercises],
  )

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

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    return exercises.filter((exercise) => {
      if (visibility === 'active' ? exercise.hidden || exercise.archived : !exercise.hidden && !exercise.archived) return false
      if (source === 'builtin' && !exercise.builtin) return false
      if (source === 'custom' && exercise.builtin) return false
      if (category !== 'Все' && exercise.category !== category) return false
      if (muscle !== 'Все' && exercise.muscle !== muscle && !exercise.muscles_secondary?.includes(muscle)) return false
      if (q) {
        const searchable = [
          exercise.name,
          exercise.category,
          exercise.muscle,
          exercise.equipment,
          ...(exercise.muscles_secondary ?? []),
        ].join(' ').toLocaleLowerCase()
        if (!searchable.includes(q)) return false
      }
      return true
    })
  }, [exercises, query, category, muscle, source, visibility])

  const builtinCount = exercises.filter((exercise) => exercise.builtin).length
  const handleCreate = (input: ExerciseInput) => {
    void run(async () => {
      await createExercise(input)
      setAdding(false)
    })
  }

  return (
    <>
      <div className="header-row exercise-library-heading">
        <span className="muted">{exercises.length} упражнений · {builtinCount} встроенных</span>
        <button className="btn secondary" type="button" onClick={() => setAdding((value) => !value)}>
          {adding ? 'Закрыть' : 'Добавить упражнение'}
        </button>
      </div>

      {adding && (
        <div className="card">
          <div className="card-head" style={{ marginBottom: 12 }}>Новое упражнение</div>
          <ExerciseForm
            categories={categories}
            muscles={muscles}
            busy={busy}
            submitLabel="Сохранить"
            onSave={handleCreate}
          />
        </div>
      )}

      <div className="card">
        <div className="exercise-filters">
          <input
            className="input exercise-filter-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по названию, мышцам, оборудованию"
            autoComplete="off"
          />
          <select className="input" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Категория">
            <option value="Все">Все категории</option>
            {categories.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
          <select className="input" value={muscle} onChange={(event) => setMuscle(event.target.value)} aria-label="Мышечная группа">
            <option value="Все">Все мышечные группы</option>
            {muscles.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
          <select
            className="input"
            value={source}
            onChange={(event) => setSource(event.target.value as typeof source)}
            aria-label="Источник упражнения"
          >
            <option value="all">Все упражнения</option>
            <option value="builtin">Встроенные</option>
            <option value="custom">Мои упражнения</option>
          </select>
          <select
            className="input"
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as typeof visibility)}
            aria-label="Видимость упражнений"
          >
            <option value="active">Доступные</option>
            <option value="hidden">Скрытые</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="empty">Ничего не найдено. Измените фильтры.</div>
        ) : (
          <div className="exercise-grid">
            {filtered.map((exercise) => (
              <button key={exercise.id} className="exercise-card" onClick={() => onOpen(exercise.id)}>
                <span className="exercise-card-heading">
                  <span className="exercise-name">{exercise.name}</span>
                  <span className="exercise-badges">
                    <span className="badge">{exercise.builtin ? 'Встроенное' : 'Моё'}</span>
                    {(exercise.hidden || exercise.archived) && <span className="badge">Скрыто</span>}
                    {exercise.archived && <span className="badge">Архив</span>}
                  </span>
                </span>
                <span className="exercise-meta">
                  {[exercise.category, exercise.muscle, exercise.exercise_type && TYPE_LABELS[exercise.exercise_type], exercise.equipment]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

export function ExerciseDetail({
  exerciseId,
  exercises,
  onBack,
  onChanged,
  onError,
}: {
  exerciseId: number
  exercises: Exercise[]
  onBack: () => void
  onChanged: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const exercise = exercises.find((item) => item.id === exerciseId)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const categories = useMemo(
    () => Array.from(new Set([...EXERCISE_CATEGORIES, ...exercises.map((item) => item.category).filter((value): value is string => !!value)])).sort(),
    [exercises],
  )
  const muscles = useMemo(
    () => Array.from(new Set([
      ...EXERCISE_CATEGORIES,
      ...exercises.flatMap((item) => [item.muscle, ...(item.muscles_secondary ?? [])].filter((value): value is string => !!value)),
    ])).sort(),
    [exercises],
  )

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

  if (!exercise) {
    return (
      <div className="card empty center" style={{ padding: '32px 12px' }}>
        Упражнение не найдено. <button className="linklike" onClick={onBack}>← Назад</button>
      </div>
    )
  }

  const handleSave = (input: ExerciseInput) => {
    void run(async () => {
      await updateExercise(exercise.id, {
        ...input,
        is_multi_joint: input.exercise_type === 'base',
      })
      setEditing(false)
    })
  }

  return (
    <>
      <div className="header-row">
        <button className="btn ghost small" onClick={onBack}>← Упражнения</button>
      </div>

      {editing ? (
        <div className="card">
          <div className="card-head" style={{ marginBottom: 12 }}>Редактирование упражнения</div>
          <ExerciseForm
            key={exercise.id}
            initial={exercise}
            categories={categories}
            muscles={muscles}
            busy={busy}
            submitLabel="Сохранить"
            onSave={handleSave}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <div className="card">
          <div className="card-head exercise-detail-heading">
            <span>{exercise.name}</span>
            <span className="exercise-badges">
              <span className="badge">{exercise.builtin ? 'Встроенное' : 'Моё'}</span>
              {(exercise.hidden || exercise.archived) && <span className="badge">Скрыто</span>}
              {exercise.archived && <span className="badge">Архив</span>}
            </span>
          </div>

          <dl className="kv">
            {exercise.category && <><dt>Категория</dt><dd>{exercise.category}</dd></>}
            {(exercise.muscle || exercise.category) && <><dt>Основная мышца</dt><dd>{exercise.muscle ?? exercise.category}</dd></>}
            {!!exercise.muscles_secondary?.length && <><dt>Доп. мышцы</dt><dd>{exercise.muscles_secondary.join(', ')}</dd></>}
            {exercise.equipment && <><dt>Оборудование</dt><dd>{exercise.equipment}</dd></>}
            {exercise.exercise_type && <><dt>Тип</dt><dd>{TYPE_LABELS[exercise.exercise_type]}</dd></>}
          </dl>

          <div className="row exercise-detail-actions">
            {exercise.builtin ? (
              exercise.hidden ? (
                <button className="btn secondary" disabled={busy} onClick={() => void run(() => setExerciseHidden(exercise.id, false))}>
                  Восстановить
                </button>
              ) : (
                <button className="btn ghost" disabled={busy} onClick={() => void run(() => setExerciseHidden(exercise.id, true))}>
                  Скрыть
                </button>
              )
            ) : (
              <>
                {!exercise.hidden && !exercise.archived && (
                  <button className="btn secondary" disabled={busy} onClick={() => setEditing(true)}>
                    Изменить
                  </button>
                )}
                {exercise.hidden || exercise.archived ? (
                  <button className="btn secondary" disabled={busy} onClick={() => void run(() => restoreExercise(exercise.id))}>
                    Восстановить
                  </button>
                ) : (
                  <button
                    className="btn danger"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm(`Удалить упражнение «${exercise.name}»? Используемое в планах упражнение будет архивировано без удаления истории.`)) return
                      void run(async () => {
                        await deleteExercise(exercise.id)
                        onBack()
                      })
                    }}
                  >
                    Удалить
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
