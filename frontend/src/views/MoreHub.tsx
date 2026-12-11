import { IconChart, IconHistory, IconSettings } from '../icons'

const ITEMS = [
  {
    path: 'history',
    title: 'История',
    desc: 'Выполненные тренировки и результаты подходов',
    Icon: IconHistory,
  },
  {
    path: 'analytics',
    title: 'Аналитика',
    desc: 'Динамика весов, объёмы и прогресс по упражнениям',
    Icon: IconChart,
  },
  {
    path: 'settings',
    title: 'Настройки',
    desc: 'Резервные копии, импорт, тема оформления',
    Icon: IconSettings,
  },
]

export function MoreHub({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <>
      <div className="header-row">
        <span className="muted">Разделы приложения</span>
      </div>
      <div className="hub-grid">
        {ITEMS.map(({ path, title, desc, Icon }) => (
          <button key={path} className="hub-card" onClick={() => onNavigate(path)}>
            <Icon />
            <span className="hub-title">{title}</span>
            <span className="hub-desc">{desc}</span>
          </button>
        ))}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head" style={{ marginBottom: 8 }}>
          <span>О приложении</span>
        </div>
        <div className="muted">
          SRC_GYM v{__APP_VERSION__} — данные хранятся локально на устройстве,
          приложение работает офлайн.
        </div>
      </div>
    </>
  )
}
