import { Link } from 'react-router-dom'
import { useAtencion } from '../api/hooksTrabajo'
import { useAuth } from '../auth/AuthContext'
import { IcAdvertencia } from '../ui/Iconos'

/** Cuenta de pendientes de la bandeja «Por atender» (solo coordinador/administrador; para los demás siempre 0). */
export function usePendientesAtencion(): number {
  const { puede } = useAuth()
  const { data } = useAtencion(puede('ADMIN', 'COORDINADOR'))
  return data?.total ?? 0
}

/**
 * Aviso que NO se puede descartar: se queda mientras haya algo que espera una acción del coordinador (una fase por asignar,
 * un RQ por confirmar…). Una notificación se lee y se olvida; esto desaparece solo cuando se resuelve.
 */
export function AvisoAtencion() {
  const { puede } = useAuth()
  const { data } = useAtencion(puede('ADMIN', 'COORDINADOR'))
  if (!data || data.total === 0) return null
  const partes = [
    data.fasesSinAsignar.length > 0 && `${data.fasesSinAsignar.length} ${data.fasesSinAsignar.length === 1 ? 'fase por asignar' : 'fases por asignar'}`,
    data.porConfirmar.length > 0 && `${data.porConfirmar.length} por confirmar como Terminado`,
    data.fasesCompletas.length > 0 && `${data.fasesCompletas.length} con todas las fases listas`,
    data.sinAsignar.length > 0 && `${data.sinAsignar.length} ${data.sinAsignar.length === 1 ? 'RQ sin asignar' : 'RQs sin asignar'}`,
  ].filter(Boolean)
  return (
    <div className="tarjeta mb-4 flex flex-wrap items-center gap-3 border-l-4 !border-l-primario px-4 py-3 text-sm" role="status">
      <IcAdvertencia size={20} className="shrink-0 text-primario" />
      <p className="min-w-0 flex-1">
        <b>Requiere tu atención:</b> {partes.join(' · ')}
      </p>
      <Link to="/atencion" className="btn btn-primario">
        Ver y resolver
      </Link>
    </div>
  )
}
