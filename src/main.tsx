import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startSync } from './sync/runtime.ts'
import { pendingWriteCount } from './storage/index.ts'

window.__whiteboardStorage = { pendingWrites: pendingWriteCount }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

startSync()
