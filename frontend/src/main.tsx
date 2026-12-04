import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { ApiError } from './api/cliente'
import { AuthProvider } from './auth/AuthContext'
import './index.css'
import { BASE, MODO_PHP } from './ui/rutas'
import { aplicarTemaInicial } from './ui/tema'

aplicarTemaInicial()

// En hosting PHP simple las pantallas van tras un "#" (…/MintakaRQ/#/documentos): recargar no depende de reescrituras del servidor.
const Enrutador = MODO_PHP ? HashRouter : BrowserRouter

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
})

async function arrancar() {
  // Demo en vivo (build con VITE_DEMO=1): primero se levanta la API PHP dentro del navegador. En el build normal esta
  // condición es falsa al compilar y Vite elimina el import: el código de la demo no viaja.
  if (import.meta.env.VITE_DEMO === '1') await (await import('./demo/arranque')).iniciarDemo()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <Enrutador basename={MODO_PHP ? undefined : BASE || undefined}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </Enrutador>
      </QueryClientProvider>
    </StrictMode>,
  )
}

arrancar().catch((e) => console.error(e))
