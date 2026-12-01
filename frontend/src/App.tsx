import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { LoginPage } from './auth/LoginPage'
import { AppLayout } from './componentes/AppLayout'
import { AdminPage } from './pages/AdminPage'
import { AtencionPage } from './pages/AtencionPage'
import { DocumentosPage } from './pages/DocumentosPage'
import { KpisPage } from './pages/KpisPage'
import { MiTrabajoPage } from './pages/MiTrabajoPage'
import { RqsPage } from './pages/RqsPage'
import { Toaster } from './ui/toast'

function Protegida({ roles, children }: { roles?: string[]; children: React.ReactNode }) {
  const { usuario, cargando, puede } = useAuth()
  if (cargando) return <p className="p-8 text-suave">Cargando…</p>
  if (!usuario) return <Navigate to="/login" replace />
  if (roles && !puede(...roles)) return <Navigate to="/" replace />
  return <>{children}</>
}

/**
 * Pantalla de inicio según el rol: quien SOLO es desarrollador entra, al abrir la aplicación, en «Mi trabajo» (sus RQs).
 * Solo la primera vez de cada sesión y sin parámetros (un enlace a un RQ se respeta), para poder volver a Requerimientos desde el menú.
 */
/** ¿La aplicación se abrió en la pantalla de inicio («/»)? Si se abrió directamente en otra (un enlace, «Mi trabajo»…), no se redirige nada. */
let abiertaEnInicio = false

function Inicio() {
  const { usuario } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  useEffect(() => {
    if (!usuario || !abiertaEnInicio) return
    const clave = `mintaka.inicio.${usuario.id}`
    try {
      if (sessionStorage.getItem(clave)) return
      sessionStorage.setItem(clave, '1')
    } catch {
      return
    }
    const soloDesarrollador = usuario.roles.includes('DESARROLLADOR') && !usuario.roles.some((r) => ['ADMIN', 'COORDINADOR', 'ANALISTA', 'COMERCIAL'].includes(r))
    if (soloDesarrollador && params.toString() === '') navigate('/mi-trabajo', { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id])
  return <RqsPage />
}

export default function App() {
  const ubicacion = useLocation()
  const primera = useRef(true)
  if (primera.current) {
    primera.current = false
    abiertaEnInicio = ubicacion.pathname === '/'
  }
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <Protegida>
              <AppLayout />
            </Protegida>
          }
        >
          <Route path="/" element={<Inicio />} />
          <Route
            path="/mi-trabajo"
            element={
              <Protegida roles={['ADMIN', 'COORDINADOR', 'DESARROLLADOR']}>
                <MiTrabajoPage />
              </Protegida>
            }
          />
          <Route path="/documentos" element={<DocumentosPage />} />
          <Route
            path="/atencion"
            element={
              <Protegida roles={['ADMIN', 'COORDINADOR']}>
                <AtencionPage />
              </Protegida>
            }
          />
          <Route
            path="/indicadores"
            element={
              <Protegida roles={['ADMIN', 'COORDINADOR']}>
                <KpisPage />
              </Protegida>
            }
          />
          <Route path="/documentos/:id" element={<DocumentosPage />} />
          <Route
            path="/admin"
            element={
              <Protegida roles={['ADMIN', 'COORDINADOR']}>
                <AdminPage />
              </Protegida>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
    </>
  )
}
