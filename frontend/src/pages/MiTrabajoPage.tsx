import { useState } from 'react'
import { DragDropContext, Draggable, Droppable, type DraggableProvided, type DropResult } from '@hello-pangea/dnd'
import { useSearchParams } from 'react-router-dom'
import { useFlujo, useRqs } from '../api/hooks'
import { useFaseAcciones, useFasesDe, useSoportes } from '../api/hooksTrabajo'
import type { Fase, RqResumen, Soporte } from '../api/tipos'
import { useAuth } from '../auth/AuthContext'
import { ClienteChip, HerramientaChip } from '../componentes/Chips'
import { Contadores } from '../componentes/Contadores'
import { ModalAyudaSoporte, ModalCerrarSoporte, ModalSoporte, useMinutosDesde } from '../componentes/ModalSoporte'
import { PanelRq, type Pestana } from '../componentes/PanelRq'
import { usePublicarVista } from '../componentes/Presencia'
import { useCambioEstado } from '../componentes/useCambioEstado'
import { plazo } from '../ui/carga'
import { duracion, siguienteFase } from '../ui/fases'
import { destinosPermitidos, fechaCorta } from '../ui/formato'
import { usePermisos } from '../ui/permisos'
import { mensajeDeError, toast } from '../ui/toast'

const LIMITE_CARGA = 5

/**
 * «Mi trabajo»: lo que me asignaron, en tres columnas. Es la misma información de Requerimientos filtrada a mi persona (no hay otra base):
 *   Por hacer = Asignado · En desarrollo · Entregado = En Calidad (espera al coordinador) + Terminado de los últimos 30 días.
 * Además de mis RQs aparecen mis FASES (partes de un RQ grande asignadas a mí) y mis SOPORTES (los registro yo mismo, en rojo:
 * son interrupciones no planificadas). Lo usan los desarrolladores y también el coordinador cuando trabaja RQs.
 */
const COLUMNAS = [
  { id: 'ASIGNADO', titulo: 'Por hacer', ayuda: 'Asignados a mí, aún sin empezar', destino: 'ASIGNADO' },
  { id: 'EN_DESARROLLO', titulo: 'En desarrollo', ayuda: 'Lo que estoy haciendo, incluidos los soportes en curso', destino: 'EN_DESARROLLO' },
  { id: 'ENTREGADO', titulo: 'Entregado', ayuda: 'En Calidad (falta que el coordinador confirme), terminados y soportes cerrados recientes', destino: 'CALIDAD' },
] as const

type ColumnaId = (typeof COLUMNAS)[number]['id']

type Item =
  | { clave: string; tipo: 'RQ'; col: ColumnaId; rq: RqResumen }
  | { clave: string; tipo: 'FASE'; col: ColumnaId; fase: Fase }
  | { clave: string; tipo: 'SOPORTE'; col: ColumnaId; soporte: Soporte }

const columnaDeRq = (rq: RqResumen): ColumnaId => (rq.estado.codigo === 'CALIDAD' || rq.estado.codigo === 'TERMINADO' ? 'ENTREGADO' : (rq.estado.codigo as ColumnaId))
const columnaDeFase = (f: Fase): ColumnaId => (f.estado === 'FINALIZADO' ? 'ENTREGADO' : f.estado === 'EN_DESARROLLO' ? 'EN_DESARROLLO' : 'ASIGNADO')

export function MiTrabajoPage() {
  usePublicarVista('otra')
  const { usuario } = useAuth()
  const permisos = usePermisos()
  const { data: flujo } = useFlujo()
  const [pedirCambio, modalEstado] = useCambioEstado()
  const [params, setParams] = useSearchParams()
  const [arrastrando, setArrastrando] = useState<RqResumen | null>(null)
  const [registrando, setRegistrando] = useState(false)
  const [editando, setEditando] = useState<Soporte | null>(null)
  const [cerrando, setCerrando] = useState<Soporte | null>(null)
  const [pidiendoAyuda, setPidiendoAyuda] = useState<Soporte | null>(null)
  const { data, isLoading } = useRqs({ responsableId: usuario?.id, pagina: 0, tamano: 200, orden: 'fechaFin', dir: 'asc' })
  const { data: fases = [] } = useFasesDe()
  const hace7 = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)
  const { data: recientes = [] } = useSoportes({ usuarioId: usuario?.id, desde: hace7 }, permisos.puedeSoportes)
  // un soporte olvidado abierto de hace más de 7 días también debe verse (es justo el que hay que cerrar)
  const { data: abiertosAntiguos = [] } = useSoportes({ usuarioId: usuario?.id, abiertos: true }, permisos.puedeSoportes)
  const soportes = [...recientes, ...abiertosAntiguos.filter((a) => !recientes.some((r) => r.id === a.id))]

  const hace30 = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const rqs = (data?.contenido ?? []).filter(
    (r) => ['ASIGNADO', 'EN_DESARROLLO', 'CALIDAD'].includes(r.estado.codigo) || (r.estado.codigo === 'TERMINADO' && (r.terminadoEn ?? '') >= hace30),
  )
  const items: Item[] = [
    ...soportes.map((s): Item => ({ clave: `sop-${s.id}`, tipo: 'SOPORTE', col: s.enCurso ? 'EN_DESARROLLO' : 'ENTREGADO', soporte: s })),
    ...rqs.map((r): Item => ({ clave: `rq-${r.id}`, tipo: 'RQ', col: columnaDeRq(r), rq: r })),
    ...fases.map((f): Item => ({ clave: `fase-${f.id}`, tipo: 'FASE', col: columnaDeFase(f), fase: f })),
  ]
  // los soportes abiertos primero (son lo urgente); el resto, por plazo
  const peso = (i: Item) => (i.tipo === 'SOPORTE' ? (i.soporte.enCurso ? 0 : 2) : 1)
  const fin = (i: Item) => (i.tipo === 'RQ' ? i.rq.fechaFin : i.tipo === 'FASE' ? i.fase.fechaFin : null) ?? '9999'
  const ordenados = [...items].sort((a, b) => peso(a) - peso(b) || fin(a).localeCompare(fin(b)))

  const activos = rqs.filter((r) => ['ASIGNADO', 'EN_DESARROLLO'].includes(r.estado.codigo)).length + fases.filter((f) => f.estado !== 'FINALIZADO').length
  const soportesAbiertos = soportes.filter((s) => s.enCurso).length

  const rqAbierto = params.get('rq') ? Number(params.get('rq')) : null
  const pestana = (params.get('pestana') as Pestana | null) ?? 'detalle'
  const abrirRq = (id: number) => setParams({ rq: String(id) })

  const estadoPorCodigo = (codigo: string) => flujo?.estados.find((e) => e.codigo === codigo)

  /** ¿Puedo mover esta tarjeta de RQ a esa columna? Lo decide la matriz de transiciones (igual que en el Kanban general). */
  function puedeIr(rq: RqResumen, columnaId: string): boolean {
    const col = COLUMNAS.find((c) => c.id === columnaId)
    const destino = col && estadoPorCodigo(col.destino)
    if (!destino) return false
    return destinosPermitidos(flujo, rq.estado.id, permisos.rolesParaEstado(rq)).some((e) => e.id === destino.id)
  }

  function alSoltar(r: DropResult) {
    const rq = arrastrando
    setArrastrando(null)
    if (!rq || !r.destination) return
    const destinoCol = r.destination.droppableId
    if (destinoCol === columnaDeRq(rq)) return
    if (!puedeIr(rq, destinoCol)) {
      toast.error(`No puedes mover ${rq.codigo} ahí: ${destinoCol === 'ENTREGADO' ? 'solo se entrega desde «En desarrollo»' : 'ese paso no está permitido'}`)
      return
    }
    const destino = estadoPorCodigo(COLUMNAS.find((c) => c.id === destinoCol)!.destino)
    if (destino) pedirCambio(rq, destino)
  }

  const vacio = !isLoading && ordenados.length === 0

  return (
    <div className="flex h-full flex-col p-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Mi trabajo</h1>
          <p className="text-sm text-suave">Lo que me asignaron y los soportes que atiendo. Arrastra un RQ o usa los botones para avanzar; el coordinador confirma el cierre.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {soportesAbiertos > 0 && <span className="rounded-full bg-error/15 px-3 py-1 text-xs font-medium text-error">{soportesAbiertos} soporte{soportesAbiertos > 1 ? 's' : ''} en curso</span>}
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${activos > LIMITE_CARGA ? 'bg-error/15 text-error' : 'bg-elevado text-suave'}`}
            title="RQs y fases en Asignado o En desarrollo"
          >
            {activos} {activos === 1 ? 'activo' : 'activos'} · límite cómodo {LIMITE_CARGA}
          </span>
          {permisos.puedeSoportes && (
            <button className="btn btn-primario" onClick={() => setRegistrando(true)}>
              + Soporte
            </button>
          )}
        </div>
      </header>

      {soportes.some((s) => s.estancado) && (
        <div role="alert" className="tarjeta mb-4 border-l-4 !border-l-error p-3 text-sm">
          <b>
            Tienes {soportes.filter((s) => s.estancado).length} soporte{soportes.filter((s) => s.estancado).length > 1 ? 's' : ''} abierto{soportes.filter((s) => s.estancado).length > 1 ? 's' : ''} hace más de 8 horas.
          </b>{' '}
          Si ya terminó, ciérralo (sube la imagen del correo de cierre). Si sigues trabado, usa «Pedir ayuda» para avisar al coordinador.
        </div>
      )}

      {isLoading && <p className="p-6 text-center text-suave">Cargando…</p>}
      {vacio && (
        <div className="tarjeta mx-auto mt-10 max-w-md p-8 text-center">
          <p className="font-display text-lg font-bold">No tienes trabajo asignado</p>
          <p className="mt-1 text-sm text-suave">Cuando el coordinador te asigne un RQ o una fase, te llegará un aviso en la campana y aparecerá aquí. Si atiendes un soporte, regístralo con «+ Soporte».</p>
        </div>
      )}

      {ordenados.length > 0 && (
        <DragDropContext
          onDragStart={(s) => setArrastrando(rqs.find((r) => `rq-${r.id}` === s.draggableId) ?? null)}
          onDragEnd={alSoltar}
        >
          <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-3">
            {COLUMNAS.map((col) => {
              const filas = ordenados.filter((i) => i.col === col.id)
              return (
                <Droppable key={col.id} droppableId={col.id}>
                  {(prov, snap) => (
                    <section
                      className={`flex min-h-0 flex-col rounded-2xl border bg-elevado/60 ${snap.isDraggingOver && (!arrastrando || puedeIr(arrastrando, col.id) || columnaDeRq(arrastrando) === col.id) ? 'border-primario' : 'border-borde'}`}
                    >
                      <div className="px-4 pb-1 pt-3">
                        <h2 className="flex items-center justify-between font-display text-sm font-bold">
                          {col.titulo}
                          <span className="rounded-full bg-tarjeta px-2 text-xs font-medium text-suave">{filas.length}</span>
                        </h2>
                        <p className="text-[11px] text-suave">{col.ayuda}</p>
                      </div>
                      <div ref={prov.innerRef} {...prov.droppableProps} className="flex min-h-24 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
                        {filas.map((it, i) => (
                          <Draggable key={it.clave} draggableId={it.clave} index={i} isDragDisabled={it.tipo !== 'RQ' || it.rq.estado.codigo === 'TERMINADO'}>
                            {(p, s) =>
                              it.tipo === 'RQ' ? (
                                <TarjetaRq
                                  rq={it.rq}
                                  prov={p}
                                  arrastrandose={s.isDragging}
                                  onAbrir={() => abrirRq(it.rq.id)}
                                  onAvanzar={() => {
                                    const sig = it.rq.estado.codigo === 'ASIGNADO' ? estadoPorCodigo('EN_DESARROLLO') : estadoPorCodigo('CALIDAD')
                                    if (sig) pedirCambio(it.rq, sig)
                                  }}
                                />
                              ) : it.tipo === 'FASE' ? (
                                <TarjetaFase fase={it.fase} prov={p} onAbrir={() => abrirRq(it.fase.rqId)} />
                              ) : (
                                <TarjetaSoporte soporte={it.soporte} prov={p} onCerrar={() => setCerrando(it.soporte)} onEditar={() => setEditando(it.soporte)} onAyuda={() => setPidiendoAyuda(it.soporte)} />
                              )
                            }
                          </Draggable>
                        ))}
                        {prov.placeholder}
                      </div>
                    </section>
                  )}
                </Droppable>
              )
            })}
          </div>
        </DragDropContext>
      )}

      {modalEstado}
      {registrando && <ModalSoporte onCerrar={() => setRegistrando(false)} />}
      {editando && <ModalSoporte soporte={editando} onCerrar={() => setEditando(null)} />}
      {cerrando && <ModalCerrarSoporte soporte={cerrando} onCerrar={() => setCerrando(null)} />}
      {pidiendoAyuda && <ModalAyudaSoporte soporte={pidiendoAyuda} onCerrar={() => setPidiendoAyuda(null)} />}
      {rqAbierto && <PanelRq id={rqAbierto} pestanaInicial={pestana} onCerrar={() => setParams({})} />}
    </div>
  )
}

const claseTarjeta = (arrastrandose: boolean, extra = '') =>
  `shrink-0 cursor-pointer rounded-xl border bg-tarjeta p-3.5 text-[13px] ${arrastrandose ? 'border-primario shadow-panel' : 'border-borde shadow-[0_1px_2px_var(--c-sombra)] hover:border-primario/50'} ${extra}`

function TarjetaRq({ rq, prov, arrastrandose, onAbrir, onAvanzar }: { rq: RqResumen; prov: DraggableProvided; arrastrandose: boolean; onAbrir: () => void; onAvanzar: () => void }) {
  const p = rq.estado.esFinal ? null : plazo(rq.fechaFin)
  const accion = rq.estado.codigo === 'ASIGNADO' ? 'Empezar' : rq.estado.codigo === 'EN_DESARROLLO' ? 'Entregar a Calidad' : null
  return (
    <article ref={prov.innerRef} {...prov.draggableProps} {...prov.dragHandleProps} onClick={onAbrir} className={claseTarjeta(arrastrandose)}>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {rq.herramientas.map((h) => (
          <HerramientaChip key={h.id} herramienta={h} compacto />
        ))}
        {rq.cliente && <ClienteChip cliente={rq.cliente} compacto />}
      </div>
      <div className="mb-1 flex items-center justify-between">
        <span className="font-mono text-xs font-medium text-codigo">{rq.codigo}</span>
        {rq.estado.codigo === 'CALIDAD' && <span className="rounded-full bg-primario/15 px-2 text-[11px] font-medium text-primario">Falta confirmar</span>}
        {rq.estado.codigo === 'TERMINADO' && <span className="rounded-full bg-ok/15 px-2 text-[11px] font-medium text-ok">Terminado</span>}
      </div>
      <p className="mb-2 line-clamp-2 font-display text-[15px] font-bold leading-snug">{rq.titulo}</p>
      <p className="mb-2 text-xs text-suave">
        {rq.fechaInicio ? `${fechaCorta(rq.fechaInicio)} → ${fechaCorta(rq.fechaFin)}` : 'Sin fechas'}
        {p && (
          <span className="font-medium" style={{ color: p.color }}>
            {' '}
            · {p.texto}
          </span>
        )}
      </p>
      {rq.checklistTotal > 0 && (
        <div className="mb-2" title={`${rq.checklistHechos} de ${rq.checklistTotal} pasos`}>
          <div className="h-1.5 overflow-hidden rounded-full bg-elevado">
            <div className="h-full rounded-full bg-ok" style={{ width: `${(rq.checklistHechos / rq.checklistTotal) * 100}%` }} />
          </div>
          <p className="mt-0.5 text-[11px] text-suave">
            Checklist {rq.checklistHechos}/{rq.checklistTotal}
          </p>
        </div>
      )}
      {rq.fasesTotal > 0 && (
        <p className="mb-2 text-[11px] text-suave" title="Este RQ está dividido en fases: cada una la hace una persona">
          Dividido en fases: {rq.fasesFinalizadas}/{rq.fasesTotal} finalizadas
        </p>
      )}
      <div className="flex items-center justify-between">
        <Contadores rq={rq} />
        {accion && (
          <button
            className="btn btn-primario"
            onClick={(e) => {
              e.stopPropagation()
              onAvanzar()
            }}
          >
            {accion}
          </button>
        )}
      </div>
    </article>
  )
}

function TarjetaFase({ fase, prov, onAbrir }: { fase: Fase; prov: DraggableProvided; onAbrir: () => void }) {
  const { mover } = useFaseAcciones(fase.rqId)
  const p = fase.estado === 'FINALIZADO' ? null : plazo(fase.fechaFin)
  const sig = siguienteFase(fase.estado)
  return (
    <article ref={prov.innerRef} {...prov.draggableProps} {...prov.dragHandleProps} onClick={onAbrir} className={claseTarjeta(false, 'border-l-4 !border-l-primario')}>
      <div className="mb-1 flex items-center justify-between">
        <span className="rounded bg-primario/15 px-1.5 text-[11px] font-semibold uppercase tracking-wide text-primario">Fase</span>
        {fase.estado === 'FINALIZADO' && <span className="rounded-full bg-ok/15 px-2 text-[11px] font-medium text-ok">Finalizada</span>}
      </div>
      <p className="font-mono text-xs font-medium text-codigo">{fase.codigo}</p>
      <p className="mb-0.5 line-clamp-2 font-display text-[15px] font-bold leading-snug">{fase.titulo}</p>
      <p className="mb-2 line-clamp-1 text-xs text-suave">de {fase.rqTitulo}</p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {fase.herramienta && <HerramientaChip herramienta={fase.herramienta} compacto />}
        {fase.cliente && <ClienteChip cliente={fase.cliente} compacto />}
      </div>
      <p className="mb-2 text-xs text-suave">
        {fase.fechaInicio ? `${fechaCorta(fase.fechaInicio)} → ${fechaCorta(fase.fechaFin)}` : 'Sin fechas'}
        {p && (
          <span className="font-medium" style={{ color: p.color }}>
            {' '}
            · {p.texto}
          </span>
        )}
      </p>
      {sig && (
        <div className="flex justify-end">
          <button
            className="btn btn-primario"
            disabled={mover.isPending}
            onClick={(e) => {
              e.stopPropagation()
              mover.mutate({ id: fase.id, estado: sig.destino }, { onError: (err) => toast.error(mensajeDeError(err)) })
            }}
          >
            {sig.texto}
          </button>
        </div>
      )}
    </article>
  )
}

function TarjetaSoporte({ soporte, prov, onCerrar, onEditar, onAyuda }: { soporte: Soporte; prov: DraggableProvided; onCerrar: () => void; onEditar: () => void; onAyuda: () => void }) {
  const transcurridos = useMinutosDesde(soporte.enCurso ? soporte.inicio : null)
  const hora = new Date(soporte.inicio).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })
  const dia = new Date(soporte.inicio).toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit' })
  return (
    <article ref={prov.innerRef} {...prov.draggableProps} {...prov.dragHandleProps} onClick={onEditar} className={claseTarjeta(false, 'border-l-4 !border-l-error')}>
      <div className="mb-1 flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <span className="rounded bg-error px-1.5 text-[11px] font-bold uppercase tracking-wide text-white">Soporte</span>
          {soporte.estancado && <span className="rounded bg-error/15 px-1.5 text-[11px] font-bold uppercase tracking-wide text-error">{soporte.critico ? 'Más de 1 día' : 'Estancado'}</span>}
        </span>
        {soporte.enCurso ? <span className="animate-pulse text-[11px] font-medium text-error">En curso · {duracion(transcurridos)}</span> : <span className="text-[11px] text-suave">{duracion(soporte.minutos)}</span>}
      </div>
      <p className="mb-1 line-clamp-2 font-display text-[15px] font-bold leading-snug">{soporte.titulo}</p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {soporte.herramienta && <HerramientaChip herramienta={soporte.herramienta} compacto />}
        {soporte.cliente && <ClienteChip cliente={soporte.cliente} compacto />}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-suave">Inicio {dia} {hora}</span>
        {soporte.enCurso && (
          <span className="flex gap-1.5">
            <button
              className="btn"
              title="Avisa al coordinador de que estás atascado con este soporte"
              onClick={(e) => {
                e.stopPropagation()
                onAyuda()
              }}
            >
              Pedir ayuda
            </button>
            <button
              className="btn btn-primario"
              onClick={(e) => {
                e.stopPropagation()
                onCerrar()
              }}
            >
              Cerrar soporte
            </button>
          </span>
        )}
      </div>
    </article>
  )
}
