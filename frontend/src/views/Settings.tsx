import { useEffect, useRef, useState } from 'react'

import { downloadBackup, exportBackup, importBackup, parseBackup } from '../backup'
import { StoreError, getSetting, setSetting } from '../store'

export function Settings({
  onChanged,
  onError,
}: {
  onChanged: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    (localStorage.getItem('srcgym-theme') as 'dark' | 'light') || 'dark',
  )

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    onError(null)
    setNotice(null)
    try {
      await fn()
      await onChanged()
    } catch (err) {
      onError(err instanceof StoreError || err instanceof Error ? err.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const handleExport = () => {
    void run(async () => {
      const backup = await exportBackup()
      downloadBackup(backup)
      setNotice(`Экспортировано: ${new Date(backup.exported_at).toLocaleString('ru-RU')}`)
    })
  }

  const handleImportFile = async (file: File) => {
    await run(async () => {
      const text = await file.text()
      const backup = parseBackup(text)
      const ok = window.confirm(
        `Импорт заменит ВСЕ текущие данные (${backup.exported_at}). Продолжить?`,
      )
      if (!ok) return
      await importBackup(backup)
      setNotice('Данные успешно импортированы')
    })
  }

  const handleWipe = () => {
    const ok = window.confirm(
      'УДАЛИТЬ ВСЕ ДАННЫЕ SRC_GYM? Это действие необратимо. Рекомендуется сначала сделать экспорт.',
    )
    if (!ok) return
    void run(async () => {
      await importBackup({
        app: 'srcgym',
        version: 1,
        exported_at: new Date().toISOString(),
        data: {
          exercises: [],
          cycles: [],
          microcycles: [],
          training_days: [],
          exercise_blocks: [],
          training_sessions: [],
          training_results: [],
          cycle_runs: [],
          exercise_completions: [],
          settings: [],
        },
      })
      setNotice('Все данные удалены')
    })
  }

  const handleTheme = (value: 'dark' | 'light') => {
    setTheme(value)
    localStorage.setItem('srcgym-theme', value)
    document.documentElement.dataset.theme = value
    void setSetting('theme', value).catch(() => undefined)
  }

  // restore saved theme on mount
  useEffect(() => {
    void getSetting('theme', 'dark').then((t) => {
      const themeValue = t === 'light' ? 'light' : 'dark'
      setTheme(themeValue)
      document.documentElement.dataset.theme = themeValue
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <span>Данные</span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Все данные хранятся локально в браузере (IndexedDB). Регулярно делайте резервную копию.
        </p>
        <div className="row">
          <button className="btn" onClick={handleExport} disabled={busy}>
            Экспорт backup (.json)
          </button>
          <button className="btn secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
            Импорт backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void handleImportFile(file)
            }}
          />
          <button className="btn danger" onClick={handleWipe} disabled={busy}>
            Удалить все данные
          </button>
        </div>
        {notice && <div className="banner info" style={{ marginTop: 10, marginBottom: 0 }}>{notice}</div>}
      </div>

      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <span>Оформление</span>
        </div>
        <div className="row">
          <button
            className={`btn small ${theme === 'dark' ? '' : 'ghost'}`}
            onClick={() => handleTheme('dark')}
          >
            Тёмная
          </button>
          <button
            className={`btn small ${theme === 'light' ? '' : 'ghost'}`}
            onClick={() => handleTheme('light')}
          >
            Светлая
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <span>О приложении</span>
        </div>
        <div className="muted">
          <p>Версия: {__APP_VERSION__}</p>
          <p>
            SRC_GYM — планировщик силовых тренировочных циклов. Работает офлайн после первой загрузки,
            данные хранятся на устройстве. Установка как PWA поддерживается на Android, Windows и других платформах.
          </p>
        </div>
      </div>
    </>
  )
}
