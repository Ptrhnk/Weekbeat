import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './app/App'
import { watchForUpdates } from './app/pwaUpdate'
import { initShade } from './app/shade'
import { TooltipLayer } from './ui/common/Tooltip'
import './index.css'

initShade()
watchForUpdates(registerSW)

// Chromium fires this once, usually before React has mounted, and a missed
// event cannot be asked for again. Stash it so About can offer the install.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  ;(window as { __installPrompt?: Event }).__installPrompt = event
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <TooltipLayer />
  </StrictMode>,
)
