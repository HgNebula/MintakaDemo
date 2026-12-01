import { useState } from 'react'
import { useEliminacionAcciones, usePapelera, useSolicitudes, type Solicitud } from '../api/hooksExtra'
import { fechaHora } from '../ui/formato'
import { mensajeDeError, toast } from '../ui/toast'
import { ModalEliminarRq } from './ModalEliminarRq'

/** Solicitudes de eliminación pendientes + papelera de RQs (solo administradores). */
export function SolicitudesAdmin() {
  const { data: pendientes = [] } = useSolicitudes('PENDIENTE')
  const { data: resueltas = [] } = useSolicitudes('RESUELTAS')
  const { data: papelera = [] } = usePapelera()
  const { restaurar } = useEliminacionAcciones()
  const [revisando, setRevisando] = useState<Solicitud | null>(null)

  return (
    <div className="mb-6 grid gap-6 lg:grid-cols-2">
      <section className="tarjeta p-5">
        <h2 className="mb-1 font-display text-lg font-bold">
          Solicitudes de eliminación
          {pendientes.length > 0 && <span className="ml-2 rounded-full bg-primario px-2 py-0.5 text-xs font-bold text-white">{pendientes.length}</span>}
        </h2>
        <p className="mb-4 text-xs text-suave">Los administradores y coordinadores eliminan RQs. Al revisar una solicitud verás qué documentación contiene.</p>
        <ul className="space-y-2">
          {pendientes.map((s) => (
            <li key={s.id} className="rounded-lg border border-borde p-3 text-[13px]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p>
                    <span className="font-mono text-xs font-medium text-codigo">{s.rqCodigo}</span> <span className="font-medium">{s.rqTitulo}</span>
                  </p>
                  <p className="mt-1 text-xs text-suave">
                    {s.solicitante} · {fechaHora(s.creadoEn)}
                  </p>
                  <p className="mt-1">«{s.motivo}»</p>
                </div>
                <button className="btn btn-primario shrink-0" onClick={() => setRevisando(s)}>
                  Revisar
                </button>
              </div>
            </li>
          ))}
          {pendientes.length === 0 && <li className="py-4 text-center text-sm text-suave">No hay solicitudes pendientes.</li>}
        </ul>
        {resueltas.length > 0 && (
          <details className="mt-4 text-xs text-suave">
            <summary className="cursor-pointer hover:text-texto">Resueltas recientemente ({resueltas.length})</summary>
            <ul className="mt-2 space-y-1.5">
              {resueltas.slice(0, 10).map((s) => (
                <li key={s.id}>
                  <span className="font-mono">{s.rqCodigo}</span> — {s.estado === 'APROBADA' ? 'aprobada' : 'rechazada'} por {s.resueltoPor}
                  {s.comentarioAdmin ? ` («${s.comentarioAdmin}»)` : ''}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="tarjeta p-5">
        <h2 className="mb-1 font-display text-lg font-bold">Papelera</h2>
        <p className="mb-4 text-xs text-suave">RQs eliminados. Al restaurar vuelven con todo: especificación, notas, adjuntos y comentarios.</p>
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {papelera.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-borde p-3 text-[13px]">
              <div className="min-w-0">
                <p className="truncate">
                  <span className="font-mono text-xs font-medium text-codigo">{r.codigo}</span> <span className="font-medium">{r.titulo}</span>
                </p>
                <p className="text-xs text-suave">Eliminado {fechaHora(r.eliminadoEn)} · estaba en {r.estado}</p>
              </div>
              <button
                className="btn shrink-0"
                disabled={restaurar.isPending}
                onClick={() => restaurar.mutate(r.id, { onSuccess: () => toast.ok(`${r.codigo} restaurado`), onError: (e) => toast.error(mensajeDeError(e)) })}
              >
                Restaurar
              </button>
            </li>
          ))}
          {papelera.length === 0 && <li className="py-4 text-center text-sm text-suave">La papelera está vacía.</li>}
        </ul>
      </section>

      {revisando && <ModalEliminarRq rqId={revisando.rqId} modo="resolver" solicitud={revisando} onCerrar={() => setRevisando(null)} onHecho={() => setRevisando(null)} />}
    </div>
  )
}
