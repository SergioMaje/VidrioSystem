import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Entrada } from './Entrada'
import './index.css'
import { iniciarTema } from '@/lib/tema'

iniciarTema()

// Tras publicar una versión nueva, una pestaña vieja pide archivos que ya no existen: se recarga
// una vez para tomar los nuevos.
window.addEventListener('vite:preloadError', (e) => {
  try {
    const ultima = Number(sessionStorage.getItem('recarga-version') ?? 0)
    if (Date.now() - ultima < 30_000) return
    sessionStorage.setItem('recarga-version', String(Date.now()))
  } catch {
    return
  }
  e.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Deriva del `base` de Vite ('/' salvo que se defina VITE_BASE_PATH). */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Entrada />
    </BrowserRouter>
  </StrictMode>,
)
