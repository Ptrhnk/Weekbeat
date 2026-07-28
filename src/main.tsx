import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './index.css'

// Chromium fires this once, usually before React has mounted, and a missed
// event cannot be asked for again. Stash it so About can offer the install.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  ;(window as { __installPrompt?: Event }).__installPrompt = event
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
