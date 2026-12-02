import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles/tokens.css'
import './styles/base.css'
import './styles/studio.css'
import './styles/modes.css'

const studioRoot = createRoot(document.querySelector('#root'))
studioRoot.render(<StrictMode><App /></StrictMode>)

if (import.meta.env.PROD && navigator.serviceWorker) {
  const registerOfflineStudio = () => navigator.serviceWorker.register('./sw.js').catch(() => undefined)
  if (document.readyState === 'complete') registerOfflineStudio()
  else window.addEventListener('load', registerOfflineStudio, { once: true })
}
