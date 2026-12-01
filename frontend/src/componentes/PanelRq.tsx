import { useEffect, useState } from 'react'
import { ApiError } from '../api/cliente'
import { useActualizarRq, useClientes, useFlujo, useRq } from '../api/hooks'
import { usePaginas } from '../api/hooksExtra'
import type { CamposEditables, RqResumen } from '../api/tipos'
import { destinosPermitidos, fechaCorta } from '../ui/formato'
import { IcCerrar } from '../ui/Iconos'
import { usePermisos } from '../ui/permisos'
import { mensajeDeError, toast } from '../ui/toast'
import { AdjuntosTab } from './AdjuntosTab'
import { CeldaEditable } from './CeldaEditable'
import { ChecklistSeccion } from './ChecklistSeccion'
import { ClienteChip } from './Chips'
import { ComentariosTab } from './ComentariosTab'
import { Contadores } from './Contadores'
import { EspecificacionRq } from './EspecificacionRq'
import { HistorialTab } from './HistorialTab'
import { MenuEstado } from './MenuEstado'
import { ModalAsignar } from './ModalAsignar'
import { ModalEliminarRq } from './ModalEliminarRq'
import { NotasTab } from './NotasTab'
import { Portada, SelectorPortada } from './SelectorPortada'
import { SelectorHerramientas } from './SelectorHerramientas'
import { SeccionFases } from './SeccionFases'
import { useCambioEstado } from './useCambioEstado'

export type Pestana = 'detalle' | 'notas' | 'comentarios' | 'adjuntos' | 'historial'

/** Panel lateral con la ficha completa del RQ (estilo Smartsheet/Notion). */
export function PanelRq({ id, onCerrar, pestanaInicial = 'detalle' }: { id: number; onCerrar: () => void; pestanaInicial?: Pestana }) {
  const permisos = usePermisos()
  const { data, isLoading, error } = useRq(id)
  const { data: flujo } = useFlujo()
  const { data: clientes = [] } = useClientes()
  const actualizar = useActualizarRq()
  const { data: notas } = usePaginas({ ambito: 'RQ', rqId: id })
  const [eliminando, setEliminando] = useState<'eliminar' | 'solicitar' | null>(null)
  const [pedirCambio, modalEstado] = useCambioEstado()
  const [asignando, setAsignando] = useState(false)
  const [pestana, setPestana] = useState<Pestana>(pestanaInicial)

  // Si alguien elimina el RQ mientras lo tienes abierto, el panel se cierra con un aviso.
  useEffect(() => {
    if (error instanceof ApiError && error.status === 404) {
      toast.info('Este RQ fue eliminado o ya no existe')
      onCerrar()
    }
  }, [error, onCerrar])

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target instanceof HTMLInputElement) && onCerrar()
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [onCerrar])

  async function guardar(rq: RqResumen, cambios: Partial<CamposEditables>) {
    const base: CamposEditables = {
      titulo: rq.titulo,
      clienteId: rq.cliente?.id ?? null,
      herramientaIds: rq.herramientas.map((h) => h.id),
      fechaInicio: rq.fechaInicio,
      fechaFin: rq.fechaFin,
    }
    try {
      await actualizar.mutateAsync({ ...base, ...cambios, id: rq.id, version: rq.version })
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  const rq = data?.rq
  // Qué puede hacer ESTA persona con ESTE RQ (ver ui/permisos.ts)
  const puedeEditar = !!rq && permisos.puedeEditar(rq)
  const puedeAtender = !!rq && permisos.puedeAtender(rq)

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-overlay" onMouseDown={onCerrar}>
      <aside
        className="flex h-full w-full max-w-3xl flex-col border-l border-borde bg-lateral shadow-panel"
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Detalle del requerimiento"
      >
        {isLoading && <p className="p-8 text-suave">Cargando…</p>}
        {error && (
          <div className="p-8">
            <p className="text-error">{mensajeDeError(error)}</p>
            <button className="btn mt-4" onClick={onCerrar}>
              Cerrar
            </button>
          </div>
        )}

        {rq && data && (
          <>
            <Portada rq={rq} alto="h-32" />
            <header className="border-b border-borde px-6 pb-3 pt-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-xs font-medium text-codigo">{rq.codigo}</span>
                <div className="flex items-center gap-1">
                  {puedeEditar && <SelectorPortada rq={rq} />}
                  {permisos.puedeEliminarDirecto && (
                    <button className="btn btn-peligro" onClick={() => setEliminando('eliminar')}>
                      Eliminar
                    </button>
                  )}
                  {permisos.puedeSolicitarEliminar(rq) && (
                    <button className="btn btn-peligro" onClick={() => setEliminando('solicitar')} title="Solo quien está asignado a este RQ puede pedirlo">
                      Solicitar eliminación
                    </button>
                  )}
                  <button className="btn-icono" onClick={onCerrar} aria-label="Cerrar panel">
                    <IcCerrar size={18} />
                  </button>
                </div>
              </div>
              <div className="font-display text-xl font-bold leading-snug">
                <CeldaEditable tipo="texto" valor={rq.titulo} deshabilitado={!puedeEditar} onGuardar={(v) => void guardar(rq, { titulo: v })} />
              </div>
              <div className="mt-3 flex items-center gap-3">
                <MenuEstado
                  rq={rq}
                  destinos={destinosPermitidos(flujo, rq.estado.id, permisos.rolesParaEstado(rq))}
                  onElegir={(d) => pedirCambio(rq, d)}
                />
                <span className="text-xs text-suave">Solicitado por {data.creadoPor}</span>
                <span className="ml-auto">
                  <Contadores rq={rq} />
                </span>
              </div>
              <nav className="mt-4 flex gap-1" role="tablist">
                {(['detalle', 'notas', 'comentarios', 'adjuntos', 'historial'] as Pestana[]).map((p) => (
                  <button
                    key={p}
                    role="tab"
                    aria-selected={pestana === p}
                    onClick={() => setPestana(p)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${
                      pestana === p ? 'bg-elevado text-texto' : 'text-suave hover:text-texto'
                    }`}
                  >
                    {p}
                    {p === 'notas' && notas && notas.length > 0 && <span className="ml-1.5 rounded-full bg-primario/15 px-1.5 text-[11px] text-primario">{notas.length}</span>}
                  </button>
                ))}
              </nav>
            </header>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {pestana === 'detalle' && (
                <div className="space-y-6">
                  <section className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                    <Campo etiqueta="Cliente">
                      <CeldaEditable
                        tipo="select"
                        valor={rq.cliente?.id ?? null}
                        opciones={clientes}
                        mostrar={<ClienteChip cliente={rq.cliente} />}
                        deshabilitado={!puedeEditar}
                        onGuardar={(v) => void guardar(rq, { clienteId: v })}
                      />
                    </Campo>
                    <Campo etiqueta="Herramientas / repositorios">
                      <SelectorHerramientas
                        seleccion={rq.herramientas.map((h) => h.id)}
                        deshabilitado={!puedeEditar}
                        onCambiar={(ids) => void guardar(rq, { herramientaIds: ids })}
                      />
                    </Campo>
                    <Campo etiqueta="Duración">
                      <span className={rq.enCurso ? 'text-aviso' : ''}>
                        {rq.duracionDias === null ? '—' : `${rq.duracionDias} días${rq.enCurso ? ' (en curso)' : ''}`}
                      </span>
                    </Campo>
                    <Campo etiqueta="Solicitado por">
                      <span>{data.creadoPor ?? '—'}</span>
                    </Campo>
                    <Campo etiqueta="Dirección">
                      <span>{rq.direccion ?? '—'}</span>
                    </Campo>
                    <Campo etiqueta="Fecha de registro">
                      <span>{fechaCorta(rq.creadoEn.slice(0, 10))}</span>
                    </Campo>
                    <Campo etiqueta="Inicio">
                      <CeldaEditable
                        tipo="fecha"
                        valor={rq.fechaInicio}
                        deshabilitado={!permisos.puedeFechar}
                        onGuardar={(v) => void guardar(rq, { fechaInicio: v })}
                      />
                    </Campo>
                    <Campo etiqueta="Fin">
                      <CeldaEditable tipo="fecha" valor={rq.fechaFin} deshabilitado={!permisos.puedeFechar} onGuardar={(v) => void guardar(rq, { fechaFin: v })} />
                    </Campo>
                    {rq.terminadoEn && (
                      <Campo etiqueta="Terminado el">
                        <span>{fechaCorta(rq.terminadoEn.slice(0, 10))}</span>
                      </Campo>
                    )}
                  </section>

                  <section>
                    <p className="etiqueta">Responsables</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {rq.responsables.length === 0 && <span className="text-xs text-suave">Sin responsables</span>}
                      {rq.responsables.map((r) => (
                        <span key={r.usuarioId} className="rounded-full bg-primario/15 px-2 py-0.5 text-xs text-primario-suave">{r.nombre}</span>
                      ))}
                      {permisos.puedeAsignar && (
                        <button type="button" className="rounded-full border border-dashed border-borde px-2 py-0.5 text-xs text-suave hover:text-texto" onClick={() => setAsignando(true)}>
                          {rq.responsables.length === 0 ? 'Asignar' : 'Cambiar asignación'}
                        </button>
                      )}
                    </div>
                  </section>

                  <SeccionFases rq={rq} />

                  <section>
                    <ChecklistSeccion rqId={rq.id} puedeEditar={puedeAtender} responsables={rq.responsables} />
                  </section>

                  <section>
                    <p className="etiqueta">Especificación</p>
                    <EspecificacionRq key={rq.id} rqId={rq.id} contenido={data.contenido} version={data.contenidoVersion} editable={puedeEditar} />
                  </section>
                </div>
              )}
              {pestana === 'notas' && <NotasTab rqId={rq.id} />}
              {pestana === 'comentarios' && <ComentariosTab rqId={rq.id} />}
              {pestana === 'adjuntos' && <AdjuntosTab rqId={rq.id} puedeSubir={puedeEditar && permisos.puedeAdjuntar} />}
              {pestana === 'historial' && <HistorialTab rqId={rq.id} />}
            </div>
          </>
        )}
      </aside>
      {modalEstado}
      {asignando && rq && <ModalAsignar rq={rq} onCerrar={() => setAsignando(false)} />}
      {eliminando && rq && (
        <ModalEliminarRq
          rqId={rq.id}
          modo={eliminando}
          onCerrar={() => setEliminando(null)}
          onHecho={() => {
            setEliminando(null)
            if (eliminando === 'eliminar') onCerrar()
          }}
        />
      )}
    </div>
  )
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="etiqueta">{etiqueta}</p>
      <div className="text-[13px]">{children}</div>
    </div>
  )
}
