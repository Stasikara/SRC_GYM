import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'

import { App } from './App'
import './index.css'

registerSW({ immediate: true })

// Apply saved theme before paint where possible
const savedTheme = localStorage.getItem('srcgym-theme')
if (savedTheme === 'light' || savedTheme === 'dark') {
  document.documentElement.dataset.theme = savedTheme
}

const container = document.getElementById('root')
if (container) {
  createRoot(container).render(<App />)
}
