import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMarcarLeidas, useNoLeidas, useNotificaciones } from '../api/hooks'
import { useActividad } from '../api/hooksExtra'
import { useAuth } from '../auth/AuthContext'
import { fechaHora } from '../ui/formato'
import { IcCampana } from '../ui/Iconos'

type Pestana = 'notificaciones' | 'actividad'

/**
 * Campana: "Notificaciones" = cambios de OTROS en los RQs donde participas (nunca tus propios cambios);
 * "Actividad" = todo lo que pasa en la plataforma, incluido lo que haces tú.
 */
export function Campana() {
  const [abierta, setAbierta] = useState(false)
  const [pestana, setPestana] = useState<Pestana>('notificaciones')
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { puede } = useAuth()
  const { data: contador } = useNoLeidas()
  const { data: lista = [], isLoading } = useNotificaciones(abierta && pestana === 'notificaciones')
  const { data: actividad = [], isLoading: cargandoActividad } = useActividad(abierta && pestana === 'actividad')
  const { una, todas } = useMarcarLeidas()
  const pendientes = contador?.cantidad ?? 0

  useEffect(() => {
    if (!abierta) return
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierta(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierta])

  const ir = (rqId: number | null, tipo?: string) => {
    setAbierta(false)
    if (rqId) navigate(`/?rq=${rqId}`)
    else if (tipo?.startsWith('SOPORTE')) navigate(puede('ADMIN', 'COORDINADOR') ? '/indicadores' : '/mi-trabajo')
  }

  return (
    <div ref={ref} className="relative">
      <button
        className="btn-icono relative"
        onClick={() => setAbierta((a) => !a)}
        aria-label={pendientes > 0 ? `Notificaciones: ${pendientes} sin leer` : 'Notificaciones'}
        aria-expanded={abierta}
      >
        <IcCampana width={18} height={18} />
        {pendientes > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primario px-1 text-[10px] font-bold text-white">
            {pendientes > 99 ? '99+' : pendientes}
          </span>
        )}
      </button>

      {abierta && (
        <div className="tarjeta absolute left-0 top-full z-50 mt-2 w-96 shadow-panel">
          <header className="flex items-center gap-1 border-b border-borde px-3 pt-2">
            {(['notificaciones', 'actividad'] as Pestana[]).map((p) => (
              <button
                key={p}
                role="tab"
                aria-selected={pestana === p}
                onClick={() => setPestana(p)}
                className={`border-b-2 px-3 py-2 text-sm font-medium capitalize ${pestana === p ? 'border-primario text-texto' : 'border-transparent text-suave hover:text-texto'}`}
              >
                {p}
                {p === 'notificaciones' && pendientes > 0 && <span className="ml-1.5 rounded-full bg-primario px-1.5 text-[10px] font-bold text-white">{pendientes}</span>}
              </button>
            ))}
            {pestana === 'notificaciones' && (
              <button className="ml-auto pb-1 text-xs text-primario hover:underline disabled:text-suave disabled:no-underline" disabled={pendientes === 0} onClick={() => todas.mutate()}>
                Marcar leídas
              </button>
            )}
          </header>

          {pestana === 'notificaciones' ? (
            <ul className="max-h-96 overflow-y-auto">
              {isLoading && <li className="p-4 text-sm text-suave">Cargando…</li>}
              {lista.map((n) => (
                <li key={n.id}>
                  <button
                    className={`flex w-full gap-3 border-b border-borde/60 px-4 py-3 text-left transition-colors hover:bg-elevado ${n.leida ? '' : 'bg-primario/5'}`}
                    onClick={() => {
                      if (!n.leida) una.mutate(n.id)
                      ir(n.rqId, n.tipo)
                    }}
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.leida ? 'bg-transparent' : 'bg-primario'}`} />
                    <span className="min-w-0">
                      <span className="block text-[13px] leading-snug">{n.mensaje}</span>
                      <span className="mt-0.5 block text-[11px] text-suave">{fechaHora(n.creadoEn)}</span>
                    </span>
                  </button>
                </li>
              ))}
              {!isLoading && lista.length === 0 && (
                <li className="p-6 text-center text-sm text-suave">
                  Aún no tienes notificaciones.
                  <span className="mt-1 block text-xs">Te avisamos cuando otra persona cambia un RQ donde participas. Tus propios cambios están en «Actividad».</span>
                </li>
              )}
            </ul>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {cargandoActividad && <li className="p-4 text-sm text-suave">Cargando…</li>}
              {actividad.map((a) => (
                <li key={a.id}>
                  <button className="flex w-full gap-3 border-b border-borde/60 px-4 py-2.5 text-left transition-colors hover:bg-elevado" onClick={() => ir(a.rqId)}>
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-suave/50" />
                    <span className="min-w-0">
                      <span className="block text-[13px] leading-snug">{a.mensaje}</span>
                      <span className="mt-0.5 block text-[11px] text-suave">{fechaHora(a.creadoEn)}</span>
                    </span>
                  </button>
                </li>
              ))}
              {!cargandoActividad && actividad.length === 0 && <li className="p-6 text-center text-sm text-suave">Sin actividad todavía.</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
