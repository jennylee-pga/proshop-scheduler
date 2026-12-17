import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'
import { reloadForUpdate } from './lib/excel.js'

// After a new version goes live, a page left open may ask for files that no longer exist. Reload it once.
window.addEventListener('vite:preloadError', () => { reloadForUpdate() })

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
