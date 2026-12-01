import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAtencion } from '../api/hooksTrabajo'
import type { AtencionRq } from '../api/tipos'
import { ModalAsignarFase, type FaseAsignable } from '../componentes/ModalAsignarFase'
import { usePublicarVista } from '../componentes/Presencia'
import { fechaHora } from '../ui/formato'
import { mensajeDeError } from '../ui/toast'

/** Bandeja «Por atender»: lo que espera una acción del coordinador/administrador. No se vacía leyendo: solo resolviendo. */
export function AtencionPage() {
  usePublicarVista('otra')
  const { data, isLoading, error } = useAtencion(true)
  const [asignando, setAsignando] = useState<FaseAsignable | null>(null)

  if (isLoading) return <p className="p-8 text-suave">Cargando…</p>
  if (error || !data) return <p className="p-8 text-error">{mensajeDeError(error)}</p>

  const fila = (r: AtencionRq, accion: string) => (
    <li key={r.id} className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[13px]">
          <span className="font-mono text-xs font-medium text-codigo">{r.codigo}</span>
          <span className="truncate">{r.titulo}</span>
        </p>
        <p className="text-xs text-suave">desde {fechaHora(r.desde)}</p>
      </div>
      <Link to={`/?rq=${r.id}`} className="btn">
        {accion}
      </Link>
    </li>
  )

  return (
    <div className="h-full overflow-y-auto p-6">
      <h1 className="font-display text-2xl font-bold">Por atender</h1>
      <p className="mb-5 text-sm text-suave">Lo que está esperando una decisión tuya. Cada punto desaparece solo cuando se resuelve.</p>

      {data.total === 0 && (
        <div className="tarjeta mx-auto mt-10 max-w-md p-8 text-center">
          <p className="font-display text-lg font-bold text-ok">Todo al día</p>
          <p className="mt-1 text-sm text-suave">No hay fases por asignar ni RQs esperando confirmación.</p>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {data.fasesSinAsignar.length > 0 && (
          <Bloque titulo={`Fases por asignar (${data.fasesSinAsignar.length})`} nota="Alguien dividió un RQ y falta decidir quién hace cada parte (con inicio y fin).">
            {data.fasesSinAsignar.map((f) => (
              <li key={f.faseId} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-[13px]">
                    <span className="font-mono text-xs font-medium text-codigo">{f.codigo}</span>
                    <span className="truncate font-medium">{f.titulo}</span>
                  </p>
                  <p className="truncate text-xs text-suave">
                    de {f.rqTitulo} · propuesta por {f.propuestaPor} · {fechaHora(f.desde)}
                  </p>
                </div>
                <Link to={`/?rq=${f.rqId}`} className="btn">
                  Ver RQ
                </Link>
                <button className="btn btn-primario" onClick={() => setAsignando({ id: f.faseId, rqId: f.rqId, codigo: f.codigo, titulo: f.titulo })}>
                  Asignar
                </button>
              </li>
            ))}
          </Bloque>
        )}
        {data.porConfirmar.length > 0 && (
          <Bloque titulo={`Por confirmar como Terminado (${data.porConfirmar.length})`} nota="Entregados a Calidad: revísalos y confirma (o devuélvelos a En desarrollo).">
            {data.porConfirmar.map((r) => fila(r, 'Revisar'))}
          </Bloque>
        )}
        {data.fasesCompletas.length > 0 && (
          <Bloque titulo={`Con todas las fases finalizadas (${data.fasesCompletas.length})`} nota="Faltan por entregarse a Calidad.">
            {data.fasesCompletas.map((r) => fila(r, 'Abrir'))}
          </Bloque>
        )}
        {data.sinAsignar.length > 0 && (
          <Bloque titulo={`RQs sin asignar (${data.sinAsignar.length})`} nota="Pendientes: falta responsable y fechas.">
            {data.sinAsignar.map((r) => fila(r, 'Asignar'))}
          </Bloque>
        )}
      </div>
      {asignando && <ModalAsignarFase fase={asignando} onCerrar={() => setAsignando(null)} />}
    </div>
  )
}

function Bloque({ titulo, nota, children }: { titulo: string; nota: string; children: ReactNode }) {
  return (
    <section className="tarjeta p-4">
      <h2 className="font-display text-base font-bold">{titulo}</h2>
      <p className="mb-2 text-xs text-suave">{nota}</p>
      <ul className="divide-y divide-borde">{children}</ul>
    </section>
  )
}
