import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFlujo, useRqs } from '../api/hooks'
import { useFasesDe, useSoportes } from '../api/hooksTrabajo'
import type { Fase, KpiCarga, RqResumen, Soporte } from '../api/tipos'
import { fechaCorta } from '../ui/formato'
import { estadoCarga, plazo } from '../ui/carga'
import { COLOR_FASE, duracion, ETIQUETA_FASE } from '../ui/fases'
import { Modal } from '../ui/Modal'
import { urlApi } from '../ui/rutas'
import { FotoUsuario } from './FotoUsuario'
import { ModalAsignar } from './ModalAsignar'
import { ModalAsignarFase } from './ModalAsignarFase'
import { ModalDetalleSoporte } from './ModalDetalleSoporte'

/** Avatar con anillo de capacidad (se llena según los RQs activos frente al límite) y punto de estado en la esquina. */
export function AvatarCarga({ c, limite, tam = 88 }: { c: Pick<KpiCarga, 'usuarioId' | 'nombre' | 'activos'>; limite: number; tam?: number }) {
  const e = estadoCarga(c, limite)
  const R = 44
  const largo = 2 * Math.PI * R
  const llenado = Math.min(c.activos / limite, 1)
  return (
    <span className="relative inline-block shrink-0" style={{ width: tam, height: tam }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--color-elevado)" strokeWidth="7" />
        {c.activos > 0 && (
          <circle cx="50" cy="50" r={R} fill="none" stroke={e.color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${largo * llenado} ${largo}`} />
        )}
      </svg>
      <span className="absolute flex items-center justify-center" style={{ inset: 0 }}>
        <FotoUsuario usuarioId={c.usuarioId} nombre={c.nombre} tam={tam * 0.76} />
      </span>
      <span
        className="absolute rounded-full border-2 border-tarjeta"
        style={{ width: tam * 0.24, height: tam * 0.24, right: tam * 0.02, bottom: tam * 0.02, backgroundColor: e.color }}
        title={e.texto}
      />
    </span>
  )
}

export function InsigniaCarga({ c, limite }: { c: Pick<KpiCarga, 'activos'>; limite: number }) {
  const e = estadoCarga(c, limite)
  return (
    <span className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" style={{ background: e.color }}>
      {e.texto}
    </span>
  )
}

/** Tarjeta de una persona: al pulsarla se abre el detalle de su trabajo. */
export function TarjetaPersona({ c, limite, onAbrir }: { c: KpiCarga; limite: number; onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      className="tarjeta flex flex-col items-center gap-2 p-4 text-center transition-colors hover:border-primario/60"
      aria-label={`Ver el trabajo de ${c.nombre}`}
    >
      <AvatarCarga c={c} limite={limite} />
      <span className="font-display text-sm font-bold leading-tight">{c.nombre}</span>
      <span className="text-xs text-suave">
        {c.activos} {c.activos === 1 ? 'activo' : 'activos'}
        {c.fasesActivas > 0 && <span> ({c.fasesActivas} {c.fasesActivas === 1 ? 'fase' : 'fases'})</span>}
        {c.vencidos > 0 && <span className="text-error"> · {c.vencidos} vencido{c.vencidos > 1 ? 's' : ''}</span>}
      </span>
      <InsigniaCarga c={c} limite={limite} />
      {c.soporteEnCurso > 0 && <span className="animate-pulse rounded-full bg-error/15 px-2 py-0.5 text-[11px] font-medium text-error">Atendiendo un soporte</span>}
      {c.soportesEstancados > 0 && <span className="rounded-full bg-error px-2 py-0.5 text-[11px] font-medium text-white">Soporte estancado</span>}
    </button>
  )
}

const ORDEN_ESTADOS = ['EN_DESARROLLO', 'ASIGNADO', 'CALIDAD', 'TERMINADO']

type Pestana = 'trabajo' | 'todos' | 'soportes'

/** Ventana con todo lo que tiene una persona: para decidir si darle más trabajo o reasignar. */
export function ModalPersona({ c, limite, onCerrar }: { c: KpiCarga; limite: number; onCerrar: () => void }) {
  const e = estadoCarga(c, limite)
  const { data } = useRqs({ responsableId: c.usuarioId, pagina: 0, tamano: 200, orden: 'fechaFin', dir: 'asc' })
  const { data: fasesDe = [] } = useFasesDe(c.usuarioId)
  const desde30 = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  const { data: soportes } = useSoportes({ usuarioId: c.usuarioId, desde: desde30, limite: 100 })
  const { data: flujo } = useFlujo()
  const pendienteId = flujo?.estados.find((s) => s.esInicial)?.id
  const { data: pendientes } = useRqs({ estadoId: pendienteId ? [pendienteId] : undefined, pagina: 0, tamano: 50, orden: 'creadoEn', dir: 'asc' })
  const [pestana, setPestana] = useState<Pestana>('trabajo')
  const [reasignando, setReasignando] = useState<RqResumen | null>(null)
  const [reasignandoFase, setReasignandoFase] = useState<Fase | null>(null)
  const [eligiendo, setEligiendo] = useState(false)
  const [viendoSoporte, setViendoSoporte] = useState<Soporte | null>(null)

  const listaPendientes = pendienteId ? (pendientes?.contenido ?? []) : []
  const rqs = data?.contenido ?? []
  const inicioMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()
  const completadosMes = rqs.filter((r) => r.terminadoEn && r.terminadoEn >= inicioMes).length + fasesDe.filter((f) => f.terminadoEn && f.terminadoEn >= inicioMes).length
  const grupos = useMemo(() => {
    const hace30 = new Date(Date.now() - 30 * 86_400_000).toISOString()
    return ORDEN_ESTADOS.map((codigo) => ({
      codigo,
      filas: rqs.filter((r) => r.estado.codigo === codigo && (codigo !== 'TERMINADO' || (r.terminadoEn ?? '') >= hace30)),
    })).filter((g) => g.filas.length > 0)
  }, [rqs])
  const fasesActivas = fasesDe.filter((f) => f.estado !== 'FINALIZADO')
  const lista = soportes ?? []
  const minutosSoportes = lista.reduce((s, x) => s + x.minutos, 0)
  const sinNada = data && grupos.length === 0 && fasesActivas.length === 0

  return (
    <Modal titulo={`Trabajo de ${c.nombre}`} onCerrar={onCerrar} ancho="max-w-2xl">
      <div className="mb-4 flex items-center gap-4">
        <AvatarCarga c={c} limite={limite} tam={80} />
        <div>
          <p className="font-display text-lg font-bold leading-tight">{c.nombre}</p>
          <p className="mb-1 text-xs text-suave">{e.detalle}</p>
          <InsigniaCarga c={c} limite={limite} />
          {c.soporteEnCurso > 0 && <span className="ml-2 animate-pulse rounded-full bg-error/15 px-2 py-0.5 text-xs font-medium text-error">Atendiendo un soporte ahora</span>}
          {c.soportesEstancados > 0 && <span className="ml-2 rounded-full bg-error px-2 py-0.5 text-xs font-medium text-white">Soporte estancado (8 h o más)</span>}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metrica etiqueta="Activos (RQs + fases)" valor={`${c.activos} / ${limite}`} color={e.color} />
        <Metrica etiqueta="Completados este mes" valor={String(completadosMes)} color="var(--color-ok)" />
        <Metrica etiqueta="Vencidos" valor={String(c.vencidos)} color={c.vencidos > 0 ? 'var(--color-error)' : 'var(--color-ok)'} />
        <Metrica etiqueta="Soportes este mes" valor={c.soportesMes === 0 ? '0' : `${c.soportesMes} · ${duracion(c.minutosSoporteMes)}`} color={c.soportesMes > 0 ? 'var(--color-error)' : 'var(--color-suave)'} />
      </div>

      <div className="mb-3 flex gap-1 border-b border-borde" role="tablist">
        {(
          [
            ['trabajo', `RQs y fases (${rqs.filter((r) => !r.estado.esFinal).length + fasesActivas.length})`],
            ['todos', `Todos los RQs (${data?.totalElementos ?? rqs.length})`],
            ['soportes', `Soportes (${lista.length})`],
          ] as [Pestana, string][]
        ).map(([id, texto]) => (
          <button
            key={id}
            role="tab"
            aria-selected={pestana === id}
            onClick={() => setPestana(id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm font-medium ${pestana === id ? 'border-primario text-texto' : 'border-transparent text-suave hover:text-texto'}`}
          >
            {texto}
          </button>
        ))}
      </div>

      {pestana === 'trabajo' && (
        <>
          {!data && <p className="py-4 text-sm text-suave">Cargando…</p>}
          {sinNada && <p className="py-4 text-sm text-suave">No tiene RQs ni fases asignados.</p>}
          <div className="space-y-3">
            {fasesActivas.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-borde">
                <p className="flex items-center gap-2 bg-elevado px-3 py-1.5 text-xs font-semibold">Fases ({fasesActivas.length})</p>
                <ul className="divide-y divide-borde">
                  {fasesActivas.map((f) => {
                    const p = plazo(f.fechaFin)
                    return (
                      <li key={f.id} className="flex items-center gap-3 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-[13px]">
                            <span className="font-mono text-xs font-medium text-codigo">{f.codigo}</span>
                            <span className="truncate">{f.titulo}</span>
                            <span className="shrink-0 rounded-full px-1.5 text-[10px] font-medium text-white" style={{ background: COLOR_FASE[f.estado] }}>{ETIQUETA_FASE[f.estado]}</span>
                          </p>
                          <p className="truncate text-xs text-suave">
                            de {f.rqTitulo}
                            {p ? <span style={{ color: p.color }}> · {p.texto}{f.fechaFin ? ` (${fechaCorta(f.fechaFin)})` : ''}</span> : null}
                          </p>
                        </div>
                        <Link to={`/?rq=${f.rqId}`} className="btn" onClick={onCerrar}>Ver</Link>
                        <button className="btn" onClick={() => setReasignandoFase(f)}>Reasignar</button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
            {grupos.map((g) => (
              <div key={g.codigo} className="overflow-hidden rounded-lg border border-borde">
                <p className="flex items-center gap-2 bg-elevado px-3 py-1.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full" style={{ background: g.filas[0]!.estado.color }} />
                  {g.filas[0]!.estado.nombre} ({g.filas.length})
                </p>
                <ul className="divide-y divide-borde">
                  {g.filas.map((r) => {
                    const p = r.estado.esFinal ? null : plazo(r.fechaFin)
                    return (
                      <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-[13px]">
                            <span className="font-mono text-xs font-medium text-codigo">{r.codigo}</span>
                            <span className="truncate">{r.titulo}</span>
                            {r.fasesTotal > 0 && <span className="shrink-0 text-[11px] text-suave">· {r.fasesFinalizadas}/{r.fasesTotal} fases</span>}
                          </p>
                          <p className="text-xs text-suave">
                            {r.herramientas.map((h) => h.nombre).join(', ') || 'Sin herramienta'}
                            {p ? <span style={{ color: p.color }}> · {p.texto}{r.fechaFin ? ` (${fechaCorta(r.fechaFin)})` : ''}</span> : null}
                          </p>
                        </div>
                        <Link to={`/?rq=${r.id}`} className="btn" onClick={onCerrar}>
                          Ver
                        </Link>
                        {!r.estado.esFinal && (
                          <button className="btn" onClick={() => setReasignando(r)}>
                            Reasignar
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-borde pt-4">
            <button className="btn btn-primario" onClick={() => setEligiendo((v) => !v)} aria-expanded={eligiendo}>
              Asignarle un RQ pendiente
            </button>
            {eligiendo && (
              <ul className="mt-3 max-h-52 divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
                {listaPendientes.length === 0 && <li className="px-3 py-3 text-sm text-suave">No hay RQs pendientes por asignar.</li>}
                {listaPendientes.map((r) => (
                  <li key={r.id}>
                    <button className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-elevado" onClick={() => setReasignando(r)}>
                      <span className="font-mono text-xs font-medium text-codigo">{r.codigo}</span>
                      <span className="truncate text-[13px]">{r.titulo}</span>
                      <span className="ml-auto shrink-0 text-xs text-suave">registrado {fechaCorta(r.creadoEn.slice(0, 10))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {pestana === 'todos' && (
        <div>
          <p className="mb-2 text-xs text-suave">
            Todos los RQs en los que {c.nombre} figura como responsable, de cualquier estado y fecha
            {rqs.length > 0 ? ` · ${[...ORDEN_ESTADOS, 'PENDIENTE'].map((cod) => [cod, rqs.filter((r) => r.estado.codigo === cod).length] as const).filter(([, n]) => n > 0).map(([cod, n]) => `${n} ${rqs.find((r) => r.estado.codigo === cod)!.estado.nombre.toLowerCase()}`).join(', ')}` : ''}.
          </p>
          {!data && <p className="py-4 text-sm text-suave">Cargando…</p>}
          {data && rqs.length === 0 && <p className="rounded-lg border border-dashed border-borde px-3 py-6 text-center text-sm text-suave">No figura como responsable en ningún RQ.</p>}
          {rqs.length > 0 && (
            <ul className="max-h-[26rem] divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
              {[...rqs]
                .sort((a, b) => b.codigo.localeCompare(a.codigo))
                .map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.estado.color }} title={r.estado.nombre} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-[13px]">
                        <span className="font-mono text-xs font-medium text-codigo">{r.codigo}</span>
                        <span className="truncate">{r.titulo}</span>
                      </p>
                      <p className="truncate text-xs text-suave">
                        {r.estado.nombre} · {[r.cliente?.nombre, r.herramientas.map((h) => h.nombre).join(', ')].filter(Boolean).join(' · ') || 'Sin cliente'}
                        {r.terminadoEn ? ` · terminado ${fechaCorta(r.terminadoEn.slice(0, 10))}` : r.fechaFin ? ` · fin ${fechaCorta(r.fechaFin)}` : ''}
                      </p>
                    </div>
                    <Link to={`/?rq=${r.id}`} className="btn" onClick={onCerrar}>
                      Ver
                    </Link>
                  </li>
                ))}
            </ul>
          )}
          {data && data.totalElementos > rqs.length && <p className="mt-2 text-xs text-suave">Se muestran los primeros {rqs.length} de {data.totalElementos}.</p>}
        </div>
      )}

      {pestana === 'soportes' && (
        <div>
          <p className="mb-2 text-xs text-suave">Últimos 30 días{lista.length > 0 ? ` · ${lista.length} soporte${lista.length > 1 ? 's' : ''} · ${duracion(minutosSoportes)} en total` : ''}. Los registra la propia persona.</p>
          {!soportes && <p className="py-4 text-sm text-suave">Cargando…</p>}
          {soportes && lista.length === 0 && <p className="rounded-lg border border-dashed border-borde px-3 py-6 text-center text-sm text-suave">No hay soportes reportados ni registrados.</p>}
          {lista.length > 0 && (
            <ul className="divide-y divide-borde overflow-hidden rounded-lg border border-borde">
              {lista.map((s) => (
                <li
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  title="Ver el detalle completo del soporte"
                  onClick={() => setViendoSoporte(s)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setViendoSoporte(s)
                    }
                  }}
                  className="flex cursor-pointer items-center gap-3 border-l-4 border-l-error px-3 py-2 transition-colors hover:bg-elevado focus-visible:bg-elevado focus-visible:outline-none"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{s.titulo}</p>
                    <p className="truncate text-xs text-suave">
                      {[s.herramienta?.nombre, s.cliente?.nombre].filter(Boolean).join(' · ') || 'Sin herramienta ni cliente'} ·{' '}
                      {new Date(s.inicio).toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit' })}
                    </p>
                  </div>
                  {s.enCurso ? (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.estancado ? 'bg-error text-white' : 'animate-pulse bg-error/15 text-error'}`}>
                      {s.estancado ? 'Estancado' : 'En curso'} · {duracion(s.minutos)}
                    </span>
                  ) : (
                    <span className="shrink-0 text-sm font-medium">{duracion(s.minutos)}</span>
                  )}
                  {s.evidenciaUrl && (
                    <a href={urlApi(s.evidenciaUrl)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="shrink-0 text-xs text-primario underline" title="Imagen del correo que concluye el soporte">
                      correo
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {viendoSoporte && <ModalDetalleSoporte soporte={viendoSoporte} onCerrar={() => setViendoSoporte(null)} />}
      {reasignando && (
        <ModalAsignar
          rq={reasignando}
          responsableInicial={reasignando.estado.esInicial ? c.usuarioId : undefined}
          onCerrar={() => setReasignando(null)}
        />
      )}
      {reasignandoFase && <ModalAsignarFase fase={reasignandoFase} onCerrar={() => setReasignandoFase(null)} />}
    </Modal>
  )
}

function Metrica({ etiqueta, valor, color }: { etiqueta: string; valor: string; color: string }) {
  return (
    <div className="rounded-lg border border-borde p-3">
      <p className="text-[11px] text-suave">{etiqueta}</p>
      <p className="font-display text-xl font-bold" style={{ color }}>
        {valor}
      </p>
    </div>
  )
}
