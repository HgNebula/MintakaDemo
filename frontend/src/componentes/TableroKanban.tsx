import { useRef, useState } from 'react'
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd'
import { useFlujo, useTablero } from '../api/hooks'
import type { FiltrosRq, RqResumen } from '../api/tipos'
import { usePermisos } from '../ui/permisos'
import { IcMas } from '../ui/Iconos'
import { destinosPermitidos, fechaCorta } from '../ui/formato'
import { toast } from '../ui/toast'
import { Avatares } from './Avatares'
import { ClienteChip, HerramientaChip } from './Chips'
import { Contadores } from './Contadores'
import { CursoresKanban, usePresencia } from './Presencia'
import { Portada } from './SelectorPortada'
import { useCambioEstado } from './useCambioEstado'

interface Props {
  filtros: FiltrosRq
  onAbrir: (id: number) => void
  /** Si se entrega, la columna del estado inicial muestra "Añadir tarjeta". */
  onNuevo?: () => void
}

/** Kanban para reuniones de seguimiento. Solo se pueden soltar tarjetas en columnas que la matriz permite. */
export function TableroKanban({ filtros, onAbrir, onNuevo }: Props) {
  const permisos = usePermisos()
  const { data: flujo } = useFlujo()
  const { data: columnas, isLoading } = useTablero(filtros, true)
  const [pedirCambio, modalEstado] = useCambioEstado()
  const [arrastrando, setArrastrando] = useState<RqResumen | null>(null)
  const { publicarCursor, publicarArrastre } = usePresencia()
  const zona = useRef<HTMLDivElement>(null)
  const [desplazamientoX, setDesplazamientoX] = useState(0)

  function puedeSoltarEn(estadoId: number): boolean {
    if (!arrastrando) return true
    if (arrastrando.estado.id === estadoId) return true
    return destinosPermitidos(flujo, arrastrando.estado.id, permisos.rolesParaEstado(arrastrando)).some((e) => e.id === estadoId)
  }

  function alSoltar(r: DropResult) {
    const rq = arrastrando
    setArrastrando(null)
    if (!rq || !r.destination) return
    const destinoId = Number(r.destination.droppableId)
    if (destinoId === rq.estado.id) return
    const destino = flujo?.estados.find((e) => e.id === destinoId)
    if (!destino) return
    if (!puedeSoltarEn(destinoId)) {
      toast.error(`No puedes mover ${rq.codigo} de ${rq.estado.nombre} a ${destino.nombre}`)
      return
    }
    pedirCambio(rq, destino)
  }

  if (isLoading) return <p className="p-6 text-center text-suave">Cargando tablero…</p>

  return (
    <>
      <DragDropContext
        onDragStart={(s) => {
          const rq = columnas?.flatMap((c) => c.items).find((i) => String(i.id) === s.draggableId) ?? null
          setArrastrando(rq)
          publicarArrastre(rq?.codigo ?? null) // los demás ven qué tarjeta estás moviendo
        }}
        onDragEnd={(r) => {
          publicarArrastre(null)
          alSoltar(r)
        }}
      >
        {/* Los cursores de los demás se dibujan sobre el tablero; las posiciones son del CONTENIDO (no de la ventana). */}
        <div
          className="relative flex min-h-0 flex-1 flex-col"
          onMouseMove={(e) => {
            const z = zona.current
            if (!z) return
            const r = z.getBoundingClientRect()
            publicarCursor(e.clientX - r.left + z.scrollLeft, e.clientY - r.top)
          }}
        >
        <div ref={zona} onScroll={(e) => setDesplazamientoX(e.currentTarget.scrollLeft)} className="flex min-h-0 flex-1 gap-4 overflow-x-auto pb-2">
          {columnas?.map((col) => (
            <Droppable key={col.estado.id} droppableId={String(col.estado.id)} isDropDisabled={!puedeSoltarEn(col.estado.id)}>
              {(prov, snap) => (
                <section
                  className={`flex w-88 shrink-0 flex-col rounded-xl border bg-elevado/90 transition ${
                    arrastrando && !puedeSoltarEn(col.estado.id) ? 'opacity-40' : ''
                  } ${snap.isDraggingOver ? 'border-primario' : 'border-borde'}`}
                >
                  <header className="flex items-center justify-between px-3.5 py-3">
                    <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: col.estado.color }} />
                      {col.estado.nombre}
                    </h3>
                    <span className="rounded-full bg-tarjeta px-2 py-0.5 text-xs font-medium text-suave ring-1 ring-borde">{col.total}</span>
                  </header>
                  <div ref={prov.innerRef} {...prov.droppableProps} className="flex min-h-24 flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 pb-2.5">
                    {col.items.map((rq, i) => (
                      <Draggable key={rq.id} draggableId={String(rq.id)} index={i}>
                        {(p, s) => (
                          <article
                            ref={p.innerRef}
                            {...p.draggableProps}
                            {...p.dragHandleProps}
                            onClick={() => onAbrir(rq.id)}
                            className={`shrink-0 cursor-pointer overflow-hidden rounded-xl border bg-tarjeta text-[13px] ${
                              s.isDragging ? 'border-primario shadow-panel' : 'border-borde shadow-[0_1px_2px_var(--c-sombra)] hover:border-primario/50'
                            }`}
                          >
                            <Portada rq={rq} alto={rq.portadaUrl ? 'h-28' : 'h-8'} />
                            <div className="p-3.5">
                            <div className="mb-2 flex flex-wrap gap-1.5">
                              {rq.herramientas.map((h) => (
                                <HerramientaChip key={h.id} herramienta={h} compacto />
                              ))}
                              {rq.cliente && <ClienteChip cliente={rq.cliente} compacto />}
                            </div>
                            <div className="mb-1 flex items-center justify-between">
                              <span className="font-mono text-xs font-medium text-codigo">{rq.codigo}</span>
                              {rq.duracionDias !== null && (
                                <span className={`text-xs font-medium ${rq.enCurso ? 'text-aviso' : 'text-suave'}`}>{rq.duracionDias} d</span>
                              )}
                            </div>
                            <p className="mb-1 line-clamp-2 font-display text-[15px] font-bold leading-snug">{rq.titulo}</p>
                            {rq.extracto && <p className="mb-2.5 line-clamp-2 text-xs leading-relaxed text-suave">{rq.extracto}</p>}
                            <div className="mt-2.5 flex items-center justify-between">
                              <Contadores rq={rq} />
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-suave">{fechaCorta(rq.fechaInicio)}</span>
                                <Avatares responsables={rq.responsables} max={3} />
                              </div>
                            </div>
                            </div>
                          </article>
                        )}
                      </Draggable>
                    ))}
                    {prov.placeholder}
                    {col.total > col.items.length && (
                      <p className="py-1 text-center text-xs text-suave">
                        Mostrando {col.items.length} de {col.total}. Usa los filtros para acotar.
                      </p>
                    )}
                  </div>
                  {col.estado.esInicial && onNuevo && (
                    <button
                      onClick={onNuevo}
                      className="m-2.5 mt-0 flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-suave transition-colors hover:bg-tarjeta hover:text-texto"
                    >
                      <IcMas width={16} height={16} /> Añadir tarjeta
                    </button>
                  )}
                </section>
              )}
            </Droppable>
          ))}
        </div>
        <CursoresKanban desplazamientoX={desplazamientoX} />
        </div>
      </DragDropContext>
      {modalEstado}
    </>
  )
}
